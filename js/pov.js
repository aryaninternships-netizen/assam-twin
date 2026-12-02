// Camera point-of-view controls: presets, compass facing, keyboard flying, go-to place, orbit, walk mode, saved views + link.
import * as THREE from 'three';

export function setupPOV({ camera, controls, world, zAt, pos, W, H, home, places, slug, $, openGround }) {
  const T = controls.target, ex = () => world.scale.y;
  const groundY = (x, z) => zAt(x, -z) * ex();
  // ground height averaged over a footprint of radius r (m): hides 30 m DEM bumps from the camera
  const groundAvg = (x, z, r) => { let h = groundY(x, z) * 2;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) h += groundY(x + a * r, z + b * r);
    return h / 6; };
  const vel = new THREE.Vector3(), rate = { head: 0, tilt: 0, zoom: 0 };   // eased key motion
  let walkY = null;
  let anim = null, orbit = false, walk = null;

  // spherical camera relative to target: dist (m), tilt (deg from vertical), heading (deg, 0 = looking north)
  function getSph() {
    const v = camera.position.clone().sub(T), d = v.length();
    return { d, tilt: THREE.MathUtils.radToDeg(Math.acos(Math.min(1, v.y / d))), head: (THREE.MathUtils.radToDeg(Math.atan2(-v.x, v.z)) + 360) % 360 };
  }
  function camFrom(target, d, tilt, head) {
    const t = THREE.MathUtils.degToRad(tilt), h = THREE.MathUtils.degToRad(head);
    return new THREE.Vector3(target.x - Math.sin(t) * d * Math.sin(h), target.y + Math.cos(t) * d, target.z + Math.sin(t) * d * Math.cos(h));
  }
  function flyTo(target, d, tilt, head, ms = 1200) {
    exitWalk(); const p0 = camera.position.clone(), t0 = T.clone(), p1 = camFrom(target, d, tilt, head), start = performance.now();
    anim = now => { const k = Math.min(1, (now - start) / ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      T.lerpVectors(t0, target, e); camera.position.lerpVectors(p0, p1, e); if (k >= 1) anim = null; };
  }
  const sphNow = () => getSph();
  document.querySelectorAll('[data-pov]').forEach(b => b.onclick = () => { const s = sphNow();
    const tilt = { top: 1, oblique: 45, low: 76 }[b.dataset.pov], d = b.dataset.pov === 'low' ? Math.min(s.d, 6000) : s.d;
    flyTo(T.clone(), d, tilt, s.head); });
  document.querySelectorAll('[data-face]').forEach(b => b.onclick = () => { const s = sphNow(); flyTo(T.clone(), s.d, Math.max(s.tilt, 20), +b.dataset.face); });
  $('#zin').onclick = () => { const s = sphNow(); flyTo(T.clone(), s.d * 0.5, s.tilt, s.head, 500); };
  $('#zout').onclick = () => { const s = sphNow(); flyTo(T.clone(), s.d * 2, s.tilt, s.head, 500); };
  $('#home').onclick = () => flyTo(home.target.clone(), home.d, home.tilt, home.head);
  $('#orbit').onclick = e => { orbit = !orbit; e.target.classList.toggle('on', orbit); };

  // go to place
  $('#gotoList').innerHTML = places.map(p => `<option value="${p.n}">${p.kind}</option>`).join('');
  $('#goto').onchange = e => { const p = places.find(q => q.n.toLowerCase() === e.target.value.trim().toLowerCase()); if (!p) return;
    const tg = pos(p.x, p.y, 0); tg.y = groundY(tg.x, tg.z); flyTo(tg, p.close ? 1500 : 5000, 55, sphNow().head); e.target.blur(); };

  // walk mode: eye 1.7 m above ground (x exaggeration), mouse-drag look, WASD
  let yaw = 0, pitch = 0;
  function enterWalk() {
    const s = sphNow(); walk = { speed: 6 }; yaw = THREE.MathUtils.degToRad(-s.head); pitch = 0;
    const p = T.clone();
    if (openGround) { const [ox, oy] = openGround(p.x, -p.z); p.x = ox; p.z = -oy; }   // start on open ground, not inside a building
    camera.position.set(p.x, groundY(p.x, p.z) + 1.7 * ex(), p.z); controls.enabled = false;
    $('#walk').classList.add('on');
  }
  function exitWalk() { if (!walk) return; walk = null; controls.enabled = true; $('#walk').classList.remove('on');
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(0, yaw, 0)); T.copy(camera.position).add(dir.multiplyScalar(300)); T.y = groundY(T.x, T.z); }
  $('#walk').onclick = () => walk ? exitWalk() : enterWalk();
  const el = controls.domElement; let drag = null;
  el.addEventListener('pointerdown', e => { if (walk) drag = [e.clientX, e.clientY]; });
  addEventListener('pointerup', () => drag = null);
  addEventListener('pointermove', e => { if (!walk || !drag) return;
    yaw -= (e.clientX - drag[0]) * 0.004; pitch = Math.max(-1.2, Math.min(1.2, pitch - (e.clientY - drag[1]) * 0.004)); drag = [e.clientX, e.clientY]; });
  el.addEventListener('wheel', e => { if (walk) { walk.speed = Math.max(1, Math.min(200, walk.speed * (e.deltaY > 0 ? 0.8 : 1.25))); e.preventDefault(); } }, { passive: false });

  // keyboard flying
  const keys = new Set();
  addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') return; keys.add(e.key.toLowerCase()); if (e.key === 'Escape') exitWalk(); });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

  // saved views (this browser) + link with view in the URL hash
  const KEY = 'assam3d.views.' + slug;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
  const store = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
  const cur = () => { const s = sphNow(); return { t: [T.x, T.y, T.z].map(Math.round), d: Math.round(s.d), tilt: +s.tilt.toFixed(1), head: +s.head.toFixed(1) }; };
  const apply = v => flyTo(new THREE.Vector3(...v.t), v.d, v.tilt, v.head);
  function renderViews() { const v = load();
    $('#views').innerHTML = v.map((x, k) => `<div><a data-k="${k}">${x.name}</a> <a data-del="${k}">✕</a></div>`).join('');
    $('#views').querySelectorAll('[data-k]').forEach(a => a.onclick = () => apply(load()[+a.dataset.k]));
    $('#views').querySelectorAll('[data-del]').forEach(a => a.onclick = () => { const v = load(); v.splice(+a.dataset.del, 1); store(v); renderViews(); }); }
  $('#saveView').onclick = () => { const name = prompt('Name this view', `View ${load().length + 1}`); if (!name) return; store([...load(), { name, ...cur() }]); renderViews(); };
  $('#shareView').onclick = async () => { const v = cur(); location.hash = `v=${v.t.join(',')},${v.d},${v.tilt},${v.head}`;
    try { await navigator.clipboard.writeText(location.href); $('#shareView').textContent = 'Copied'; } catch { $('#shareView').textContent = 'In URL'; }
    setTimeout(() => $('#shareView').textContent = 'Copy link', 1500); };
  renderViews();
  const m = location.hash.match(/v=([-\d.,]+)/);
  if (m) { const a = m[1].split(',').map(Number); if (a.length === 6) { const v = { t: a.slice(0, 3), d: a[3], tilt: a[4], head: a[5] };
    T.set(...v.t); camera.position.copy(camFrom(T, v.d, v.tilt, v.head)); } }

  // angle sliders: drive camera while dragged, follow camera otherwise
  const comp = h => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(h / 45) % 8];
  let sliding = false;
  for (const id of ['#camTilt', '#camHead']) { const el = $(id);
    el.addEventListener('pointerdown', () => sliding = true); el.addEventListener('pointerup', () => sliding = false);
    el.oninput = () => { exitWalk(); const s = sphNow(); camera.position.copy(camFrom(T, s.d, +$('#camTilt').value, +$('#camHead').value)); }; }
  $('#camFov').oninput = e => { camera.fov = +e.target.value; camera.updateProjectionMatrix(); $('#camFovV').textContent = e.target.value; };
  $('#camFov').value = camera.fov; $('#camFovV').textContent = camera.fov;
  function syncSliders() { const s = sphNow(), tilt = walk ? 90 - THREE.MathUtils.radToDeg(pitch) : s.tilt,
      head = walk ? (360 - THREE.MathUtils.radToDeg(yaw) % 360) % 360 : s.head;
    if (!sliding) { $('#camTilt').value = Math.round(Math.min(tilt, 85)); $('#camHead').value = Math.round(head) % 360; }
    $('#camTiltV').textContent = Math.round(tilt); $('#camHeadV').textContent = `${Math.round(head) % 360} ${comp(head)}`; }

  // per-frame update; returns nothing
  let last = performance.now(), fr = 0;
  return function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (anim) anim(now);
    if ((++fr & 3) === 0) syncSliders();
    if (walk) {
      const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const v = new THREE.Vector3(); const sp = walk.speed * (keys.has('shift') ? 5 : 1);
      if (keys.has('w')) v.add(f); if (keys.has('s')) v.sub(f); if (keys.has('d')) v.add(r); if (keys.has('a')) v.sub(r);
      if (v.lengthSq()) v.normalize().multiplyScalar(sp);
      vel.lerp(v, 1 - Math.exp(-dt * 8));
      rate.head += ((keys.has('q') ? 1.2 : 0) - (keys.has('e') ? 1.2 : 0) - rate.head) * (1 - Math.exp(-dt * 8)); yaw += rate.head * dt;
      camera.position.addScaledVector(vel, dt);
      camera.position.x = Math.min(Math.max(camera.position.x, 0), W); camera.position.z = Math.min(Math.max(camera.position.z, -H), 0);
      const gy = groundAvg(camera.position.x, camera.position.z, 4) + 1.7 * ex();
      walkY = walkY == null ? gy : walkY + (gy - walkY) * (1 - Math.exp(-dt * 10));
      camera.position.y = Math.max(walkY, groundY(camera.position.x, camera.position.z) + 0.8 * ex());
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      return;
    }
    walkY = null;
    // eased key flying: velocities ramp up/down (~0.15 s) instead of jumping, target height follows smoothed ground
    const s = sphNow(), ease = 1 - Math.exp(-dt * 7), k = n => (keys.has(n) ? 1 : 0);
    const fwd = new THREE.Vector3(Math.sin(THREE.MathUtils.degToRad(s.head)), 0, -Math.cos(THREE.MathUtils.degToRad(s.head)));
    const rt = new THREE.Vector3(-fwd.z, 0, fwd.x), want = new THREE.Vector3();
    want.addScaledVector(fwd, k('w') - k('s')).addScaledVector(rt, k('d') - k('a'));
    if (want.lengthSq()) want.normalize().multiplyScalar(s.d * 0.6);
    vel.lerp(want, ease);
    rate.head += ((k('e') - k('q')) * 60 - rate.head) * ease;
    rate.tilt += ((k('f') - k('r')) * 40 - rate.tilt) * ease;
    rate.zoom += ((k('x') - k('z')) - rate.zoom) * ease;
    const still = vel.lengthSq() < 1e-4 * s.d * s.d && Math.abs(rate.head) < 0.05 && Math.abs(rate.tilt) < 0.05 && Math.abs(rate.zoom) < 1e-3;
    if (still) { vel.set(0, 0, 0); rate.head = rate.tilt = rate.zoom = 0; }
    if (still && !orbit) return;
    const off = vel.clone().multiplyScalar(dt);
    let { d, tilt, head } = s;
    head += (rate.head + (orbit ? 6 : 0)) * dt;
    tilt = Math.min(84, Math.max(1, tilt + rate.tilt * dt));
    d *= 1 + rate.zoom * dt;
    if (off.lengthSq()) { T.add(off);
      const gy = groundAvg(T.x, T.z, Math.max(30, d * 0.04));
      T.y += (gy - T.y) * (1 - Math.exp(-dt * 4)); }
    camera.position.copy(camFrom(T, d, tilt, head));
  };
}
