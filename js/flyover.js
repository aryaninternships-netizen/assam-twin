// Cinematic flyover: scripted camera tour over the district (establishing orbit, town passes, river run, pull-back).
// Shots come from the package itself: city/town names (fallback villages, POIs) and the longest river line.
import * as THREE from 'three';

export function setupFlyover({ camera, controls, world, zAt, W, H, span, places, waterways, roads, home, inside, $, name }) {
  const T = controls.target, ex = () => world.scale.y;
  const gY = (x, y) => zAt(Math.min(Math.max(x, 0), W), Math.min(Math.max(y, 0), H)) * ex();   // district x,y (north-up) -> world height
  const V = (x, y, up = 0) => new THREE.Vector3(x, gY(x, y) + up, -y);
  // camera placed around a ground target: dist d (m), tilt (deg from vertical), heading (deg, 0 = looking north)
  const camAt = (tg, d, tilt, head) => { const t = THREE.MathUtils.degToRad(tilt), h = THREE.MathUtils.degToRad(head);
    return new THREE.Vector3(tg.x - Math.sin(t) * d * Math.sin(h), tg.y + Math.cos(t) * d, tg.z + Math.sin(t) * d * Math.cos(h)); };
  const headTo = (a, b) => (THREE.MathUtils.radToDeg(Math.atan2(b.x - a.x, -(b.z - a.z))) + 360) % 360;   // compass heading a -> b

  // ---------------------------------------------------------------------------------------------- shot list
  function stops() {
    const rank = { city: 0, town: 1 };
    let s = places.filter(p => p.kind in rank).sort((a, b) => rank[a.kind] - rank[b.kind]);
    if (s.length < 3) s = s.concat(places.filter(p => p.kind === 'village'));
    if (s.length < 3) s = s.concat(places.filter(p => p.close));
    // keep spread-out stops (>= 1/8 of the district apart), at most 4
    const out = [];
    for (const p of s) { if (out.length >= 4) break; if (out.every(q => Math.hypot(q.x - p.x, q.y - p.y) > span / 8)) out.push(p); }
    return out;
  }
  function riverRun() {   // middle ~40% of the longest river line inside the district, at most 14 km
    let best = null, bestL = 0;
    for (const w of waterways || []) { if (w.c !== 'river' || !w.p || w.p.length < 8) continue;
      let L = 0; for (let k = 2; k < w.p.length; k += 2) L += Math.hypot(w.p[k] - w.p[k - 2], w.p[k + 1] - w.p[k - 1]);
      if (L > bestL) { bestL = L; best = w; } }
    if (!best || bestL < 3000) return null;
    const pts = []; for (let k = 0; k < best.p.length; k += 2) pts.push([best.p[k], best.p[k + 1]]);
    const cum = [0]; for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const run = Math.min(14000, bestL * 0.4), a = (bestL - run) / 2;
    const at = s => { let k = 1; while (k < cum.length - 1 && cum[k] < s) k++; const f = (s - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]);
      return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * f, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * f]; };
    const path = []; for (let i = 0; i <= 4; i++) path.push(at(a + run * i / 4));
    if (path.some(p => !inside(p[0], p[1]))) return null;
    return { n: best.n || 'River', path, len: run };
  }

  // street pass: ~700 m of the most official road near a town (OSM trunk = National Highway, primary = State Highway,
  // then secondary / tertiary), so the traffic and people show. Returns 4 points along it + a label, or null.
  const RANK = { trunk: 0, primary: 1, secondary: 2, tertiary: 3 }, LABEL = ['National Highway', 'State Highway', 'main road', 'road'];
  function streetRun(tx, ty) {
    let best = null;
    for (const r of roads || []) { const rk = RANK[r.c]; if (rk === undefined || r.b) continue;
      const p = r.p; let dmin = 1e9, kmin = 0;
      for (let k = 0; k < p.length; k += 2) { const d = Math.hypot(p[k] - tx, p[k + 1] - ty); if (d < dmin) { dmin = d; kmin = k; } }
      if (dmin > 1500) continue;
      const score = rk * 1500 + dmin;                     // more official first, then nearer
      if (!best || score < best.score) best = { r, kmin, score, rk }; }
    if (!best) return null;
    // walk ~700 m from the nearest vertex (forward, else backward)
    const p = best.r.p, walk = dir => { const pts = [[p[best.kmin], p[best.kmin + 1]]]; let L = 0;
      for (let k = best.kmin + 2 * dir; k >= 0 && k < p.length; k += 2 * dir) { L += Math.hypot(p[k] - pts.at(-1)[0], p[k + 1] - pts.at(-1)[1]); pts.push([p[k], p[k + 1]]); if (L > 700) break; }
      return { pts, L }; };
    let w = walk(1); if (w.L < 400) { const b = walk(-1); if (b.L > w.L) w = b; }
    if (w.L < 250) return null;
    const cum = [0]; for (let k = 1; k < w.pts.length; k++) cum.push(cum[k - 1] + Math.hypot(w.pts[k][0] - w.pts[k - 1][0], w.pts[k][1] - w.pts[k - 1][1]));
    const at = s => { let k = 1; while (k < cum.length - 1 && cum[k] < s) k++; const f = (s - cum[k - 1]) / Math.max(1e-6, cum[k] - cum[k - 1]);
      return [w.pts[k - 1][0] + (w.pts[k][0] - w.pts[k - 1][0]) * f, w.pts[k - 1][1] + (w.pts[k][1] - w.pts[k - 1][1]) * f]; };
    return { pts: [0, 1, 2, 3].map(i => at(w.L * i / 3)), len: w.L, label: best.r.n || LABEL[best.rk] };
  }

  // keyframes: { t (s), cam, tgt, cap, clr (min clearance above ground, m) }
  function plan() {
    const K = []; let t = 0;
    const add = (dt, cam, tgt, cap, clr = 120) => { t += dt; K.push({ t, cam, tgt, cap, clr }); };
    K.push({ t: 0, cam: camera.position.clone(), tgt: T.clone(), cap: name, clr: 120 });
    // 1. establishing: high and wide over the centre, slow quarter turn
    const c = home.target.clone(), D = span * 0.62;
    add(4, camAt(c, D, 52, 330), c.clone(), name);
    add(5, camAt(c, D * 0.95, 55, 20), c.clone(), name);
    add(5, camAt(c, D * 0.9, 57, 70), c.clone(), name);
    // 2. towns (nearest-neighbour order from the establishing view), river run slotted in where it is nearest
    let todo = stops().map(p => ({ kind: 'town', p, x: p.x, y: p.y }));
    const rv = riverRun(); if (rv) { const m = rv.path[2]; todo.push({ kind: 'river', rv, x: m[0], y: m[1] }); }
    let at = { x: c.x, y: -c.z }, head = 70;
    while (todo.length) {
      todo.sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y));
      const s = todo.shift(), hop = Math.hypot(s.x - at.x, s.y - at.y), dur = Math.min(11, Math.max(5, hop / 2500));
      if (s.kind === 'town') {
        const tg = V(s.x, s.y), h0 = headTo(V(at.x, at.y), tg), cap = `${s.p.n} · ${s.p.kind}`;
        add(dur, camAt(tg, 2600, 66, h0), tg.clone(), cap);             // approach from the direction of travel
        const st = streetRun(s.x, s.y);
        if (st) {                                                        // drop to ~45 m and glide along the road, looking ahead
          const P = st.pts.map(q => V(q[0], q[1])), sc = `${s.p.n} · ${st.label}`, ex_ = world.scale.y;
          const look = (k, back, up) => { const a = P[k], b = P[Math.min(k + 1, 3)], d = (k < 3 ? b.clone().sub(a) : a.clone().sub(P[2])).setY(0).normalize();
            const cam = a.clone().addScaledVector(d, -back); cam.y = gY(cam.x, -cam.z) + up * ex_;
            const tg2 = a.clone().addScaledVector(d, 260); tg2.y = gY(tg2.x, -tg2.z) + 4 * ex_; return [cam, tg2]; };
          let [ca, ta] = look(0, 260, 140); add(4.5, ca, ta, sc, 100);
          for (let k = 0; k < 4; k++) { [ca, ta] = look(k, 90, 45); add(k ? st.len / 3 / 75 : 2.5, ca, ta, sc, 30); }   // ~75 m/s
          head = headTo(P[0], P[3]);
          add(4.5, camAt(tg, 1500, 70, head + 60), tg.clone(), cap);   // climb out, circling the town
          head += 60;
        } else {
          add(4.5, camAt(tg, 1300, 72, h0 + 35), tg.clone(), cap);       // low close pass
          add(4.5, camAt(tg, 1500, 70, h0 + 80), tg.clone(), cap);       // keep circling
          head = h0 + 80;
        }
      } else {
        const P = s.rv.path.map(p => V(p[0], p[1])), cap = s.rv.n;
        const fly = (k, up) => { const a = P[k], b = P[Math.min(k + 1, P.length - 1)], dir = b.clone().sub(a).setY(0).normalize();
          const cam = a.clone().addScaledVector(dir, -900); cam.y = Math.max(gY(cam.x, -cam.z), a.y) + up;
          return [cam, a.clone().addScaledVector(dir, 1800)]; };
        const [c0, t0] = fly(0, 420); add(dur, c0, t0, cap);
        const per = Math.max(3, s.rv.len / 4 / 900);                        // ~900 m/s, low over the water
        for (let k = 1; k < P.length; k++) { const [ck, tk] = fly(k, 300); add(per, ck, tk, cap); }
        head = headTo(P[0], P[P.length - 1]);
      }
      at = { x: s.x, y: s.y };
    }
    // 3. pull back up to the overview
    add(7, camAt(c, span * 0.55, 50, head + 40), c.clone(), name);
    add(4, camAt(home.target, home.d, home.tilt, home.head), home.target.clone(), name);
    return K;
  }

  // ---------------------------------------------------------------------------------------------- playback
  // non-uniform Catmull-Rom on keyframe times: smooth speed through every keyframe
  function hermite(K, key, t) {
    let k = 0; while (k < K.length - 2 && K[k + 1].t < t) k++;
    const a = K[k], b = K[k + 1], s = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))), dt = b.t - a.t;
    const tan = i => { const p = K[Math.max(0, i - 1)], n = K[Math.min(K.length - 1, i + 1)];
      return n[key].clone().sub(p[key]).multiplyScalar(dt / Math.max(1e-6, n.t - p.t)); };
    const m0 = k === 0 ? new THREE.Vector3() : tan(k), m1 = k + 1 === K.length - 1 ? new THREE.Vector3() : tan(k + 1);
    const s2 = s * s, s3 = s2 * s;
    return a[key].clone().multiplyScalar(2 * s3 - 3 * s2 + 1).addScaledVector(m0, s3 - 2 * s2 + s)
      .addScaledVector(b[key], -2 * s3 + 3 * s2).addScaledVector(m1, s3 - s2);
  }
  let run = null;
  const btn = $('#flyover'), cap = $('#cineCap');
  function start() {
    if (run) return stop();
    document.querySelector('#walk.on')?.click();
    const K = plan(); run = { K, t0: performance.now(), lift: 0, last: performance.now() };
    controls.enabled = false; document.body.classList.add('cine'); btn.classList.add('on'); btn.textContent = 'Stop flyover';
  }
  function stop() {
    if (!run) return; run = null; controls.enabled = true; controls.update();
    document.body.classList.remove('cine'); btn.classList.remove('on'); btn.textContent = 'Flyover'; cap.textContent = '';
  }
  btn.onclick = e => { e.stopPropagation(); start(); };
  // any user input takes the camera back
  const el = controls.domElement;
  el.addEventListener('pointerdown', () => stop()); el.addEventListener('wheel', () => stop(), { passive: true });
  addEventListener('keydown', e => { if (run && e.target.tagName !== 'INPUT') stop(); });

  return function tick(now) {
    if (!run) return false;
    const t = (now - run.t0) / 1000, K = run.K, end = K[K.length - 1].t;
    if (t >= end) { stop(); return false; }
    const clrAt = tt => { let k = 0; while (k < K.length - 2 && K[k + 1].t < tt) k++; return Math.min(K[k].clr ?? 120, K[k + 1].clr ?? 120); };
    const cam = hermite(K, 'cam', t), tgt = hermite(K, 'tgt', t);
    // terrain clearance with look-ahead (hills arrive early, so the climb starts early), eased
    let need = 0;
    for (let k = 0; k <= 4; k++) { const p = k ? hermite(K, 'cam', Math.min(end, t + k * 0.5)) : cam;
      need = Math.max(need, gY(p.x, -p.z) + clrAt(t + k * 0.5) * ex() - p.y); }
    const dt = Math.min(0.1, (now - run.last) / 1000); run.last = now;
    run.lift += (Math.max(0, need) - run.lift) * Math.min(1, dt * 2.5);
    cam.y += Math.max(run.lift, gY(cam.x, -cam.z) + Math.min(40, clrAt(t)) * ex() - cam.y, 0);
    camera.position.copy(cam); T.copy(tgt); camera.lookAt(tgt);
    let k = 0; while (k < K.length - 1 && K[k + 1].t <= t) k++;
    const c = K[Math.min(K.length - 1, k + 1)].cap; if (cap.textContent !== c) cap.textContent = c;
    return true;
  };
}
