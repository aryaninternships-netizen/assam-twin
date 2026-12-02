// "June 2022 flood" story for non-specialists (index.html?story=2022): real modelled flood water (ILDAS daily flooded area,
// above the dry-season level) spreads over the 3D map day by day; each district that floods first turns amber on the day the
// GloFAS forecast would have warned it (its tested useful lead time from forecast_skill.json), then shows how much warning it had.
// The warning days are tested averages over 2003-2022, NOT the forecast actually issued in June 2022; captions say so.
import * as THREE from 'three';
import { askRotate } from './rotate.js';

const dayTxt = n => n >= 14 ? '14+ days' : `${n} day${n === 1 ? '' : 's'}`;
const wait = ms => new Promise(r => setTimeout(r, ms));
const fmt = d => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export async function playFlood2022(ov) {
  await askRotate('The June 2022 flood story');
  const { world, g, makeDrape, meta, W, H, mask, zAt, dists, U, camera, flyTo, home, FC } = ov;
  const FL = await fetch('overview/ildas_flood_2022.json').then(r => r.json());
  const RAW = new Uint8Array(await fetch('overview/ildas_flood_2022.u8').then(r => r.arrayBuffer()));
  const { nx: gx, ny: gy, north, south, west, east, days } = FL, ND = days.length, frame = k => RAW.subarray(k * gx * gy, (k + 1) * gx * gy);
  const S0 = days.indexOf('2022-06-01'), E0 = days.indexOf('2022-07-05'), SECS_PER_DAY = 1.25;

  // ---- per district: onset of flooding in the window (district share >= 10 %), warning day = onset - tested useful lead
  const lead = s => { const r = FC && FC.districts[s] && FC.districts[s].B_qm && FC.districts[s].B_qm['S1>=0.2']; return r ? r[0] : null; };
  const D = dists.map((d, k) => { const ser = FL.districts[d.slug] || []; let on = -1;
    for (let i = S0; i <= E0; i++) if (ser[i] >= 100 && (i === S0 || ser[i - 1] < 100)) { on = i; break; }
    const L = lead(d.slug), warn = on < 0 || L == null || L < 1 ? null : Math.max(S0 - 3, on - Math.min(L, 14));
    return { d, k, ser, on, L, warn, peak: Math.max(...ser.slice(S0, E0 + 1).map(v => v || 0)) }; });
  const hit = D.filter(x => x.on >= 0).sort((a, b) => b.peak - a.peak);

  // ---- look: letterbox, caption, big date, legend; hide the panels
  const css = document.createElement('style');
  css.textContent = `.st-bar{position:fixed;left:0;right:0;height:8vh;background:#000;z-index:50}.st-top{top:0}.st-bot{bottom:0}
    .st-cap{position:fixed;left:0;right:0;bottom:0;padding:6vh 16px 2.4vh;background:linear-gradient(transparent,rgba(0,0,0,.8) 45%);z-index:51;text-align:center;color:#f1f3f5;font:500 19px/1.35 system-ui,sans-serif}
    .st-cap small{display:block;color:#ced4da;font-size:14px;font-weight:400;max-width:980px;margin:5px auto 0}
    .st-date{position:fixed;top:calc(8vh + 14px);right:22px;z-index:51;color:#fff;font:700 30px/1 system-ui;text-shadow:0 2px 8px #000;text-align:right}
    .st-date small{display:block;font:500 13px system-ui;color:#ced4da;margin-top:4px}
    .st-leg{position:fixed;top:calc(8vh + 14px);left:22px;z-index:51;color:#f1f3f5;font:500 14px/1.9 system-ui;text-shadow:0 1px 4px #000}
    .st-leg i{display:inline-block;width:14px;height:14px;border-radius:3px;margin-right:8px;vertical-align:-2px}
    .st-lab{position:fixed;z-index:49;transform:translate(-50%,-100%);padding:3px 8px;border-radius:12px;font:600 12px/1.3 system-ui;white-space:nowrap;pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.5)}
    .st-warn{background:#ffb000;color:#1a1300}.st-flood{background:#1c7ed6;color:#fff}.st-none{background:#495057;color:#fff}
    @media (max-width:600px){.st-date{font-size:22px;right:14px}.st-date small{font-size:11px}.st-leg{top:calc(8vh + 62px);left:14px;font-size:12px;line-height:1.7}.st-leg i{width:11px;height:11px}
      .st-cap{font-size:16px}.st-cap small{font-size:12px}}
    @media (max-height:500px){.st-bar{height:5vh}.st-date{top:calc(5vh + 10px);font-size:22px}.st-date small{font-size:11px}.st-leg{top:calc(5vh + 10px);font-size:12px;line-height:1.7}
      .st-cap{font-size:15px;padding:4vh 16px 1.6vh}.st-cap small{font-size:11.5px}.st-lab{font-size:10.5px;padding:2px 6px}}`;
  document.head.appendChild(css);
  const el = (cls, html = '') => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; document.body.appendChild(e); return e; };
  el('st-bar st-top'); el('st-bar st-bot');
  const cap = el('st-cap'), date = el('st-date'), leg = el('st-leg', `<div><i style="background:#ffb000"></i>Forecast warning: flood expected</div><div><i style="background:#1c7ed6"></i>Flood water</div>`);
  for (const id of ['left', 'info', 'hover', 'top']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; }
  const say = (main, sub = '') => { cap.innerHTML = `${main}${sub ? `<small>${sub}</small>` : ''}`; };

  // ---- water: canvas over the overview bbox, bilinear from the 0.1 deg grid, masked to Assam, blended between days
  const drape = makeDrape(g); drape.material.opacity = 1; drape.visible = true; drape.renderOrder = 3; world.add(drape);
  const [bw, bs, be, bn] = meta.bbox, cw = 760, ch = Math.round(cw * H / W), cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const cx = cv.getContext('2d'), img = cx.createImageData(cw, ch), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; drape.material.map = tex;
  const pix = []; for (let r = 0; r < ch; r++) for (let c = 0; c < cw; c++) {        // precompute grid coordinates + mask per pixel
    const lon = bw + (c + 0.5) / cw * (be - bw), lat = bn - (r + 0.5) / ch * (bn - bs);
    const mi = Math.floor((c + 0.5) / cw * meta.nx), mj = Math.floor((r + 0.5) / ch * meta.ny);
    pix.push((!mask || mask[mj * meta.nx + mi]) ? [(lon - west) / 0.1 - 0.5, (north - lat) / 0.1 - 0.5] : null); }
  const paint = t => { const k = Math.min(ND - 2, Math.floor(t)), f = t - k, A = frame(k), B = frame(k + 1), d = img.data;
    const v = (i, j) => { i = Math.min(gx - 1, Math.max(0, i)); j = Math.min(gy - 1, Math.max(0, j)); return (A[j * gx + i] * (1 - f) + B[j * gx + i] * f) / 250; };
    for (let p = 0; p < pix.length; p++) { const q = pix[p], o = p * 4; if (!q) { d[o + 3] = 0; continue; }
      const i = Math.floor(q[0]), j = Math.floor(q[1]), u = q[0] - i, w = q[1] - j;
      const x = v(i, j) * (1 - u) * (1 - w) + v(i + 1, j) * u * (1 - w) + v(i, j + 1) * (1 - u) * w + v(i + 1, j + 1) * u * w;
      const a = smooth(0.03, 0.4, x); d[o] = 28 - 10 * a; d[o + 1] = 110 + 10 * a; d[o + 2] = 214; d[o + 3] = a * 215; }
    cx.putImageData(img, 0, 0); tex.needsUpdate = true; };

  // ---- district tint (amber while warned, faint blue once flooded) through the terrain shader's district palette
  const pal = new Uint8Array(64 * 4), palTex = new THREE.DataTexture(pal, 64, 1); palTex.colorSpace = THREE.SRGBColorSpace; palTex.minFilter = palTex.magFilter = THREE.NearestFilter;
  U.uFc.value = palTex; U.uFcOn.value = 1;
  // ---- labels at district centres
  const labs = new Map(), v3 = new THREE.Vector3();
  const TOP = new Set(hit.slice(0, 9)), drop = x => { const e = labs.get(x); if (e) { e.remove(); labs.delete(x); } };
  const label = (x, cls, html) => { let e = labs.get(x); if (!e) { e = el('st-lab'); labs.set(x, e); } e.className = 'st-lab ' + cls; e.innerHTML = html; return e; };
  // place labels at district centres; warnings first, then by flood size; hide any that would overlap one already placed
  const place = () => { const boxes = [], list = [...labs].sort((a, b) => (b[1].classList.contains('st-warn') - a[1].classList.contains('st-warn')) || b[0].peak - a[0].peak);
    for (const [x, e] of list) { v3.set(x.d.cx, zAt(x.d.cx, x.d.cy) * world.scale.y + 2500, -x.d.cy).project(camera);
      const px = (v3.x + 1) / 2 * innerWidth, py = (1 - v3.y) / 2 * innerHeight, w = e.offsetWidth || 160, h = e.offsetHeight || 20, bx = [px - w / 2, py - h, px + w / 2, py];
      const ok = v3.z < 1 && !boxes.some(o => bx[0] < o[2] + 4 && bx[2] + 4 > o[0] && bx[1] < o[3] + 3 && bx[3] + 3 > o[1]);
      e.style.display = ok ? '' : 'none'; if (ok) boxes.push(bx); e.style.left = px + 'px'; e.style.top = py + 'px'; } };

  // ---- camera: whole state, then where the water is, then back
  const at = (s, dist, side = 0) => { const x = D.find(o => o.d.slug === s); if (!x) return null; const t = new THREE.Vector3(x.d.cx, zAt(x.d.cx, x.d.cy) * world.scale.y, -x.d.cy);
    return [t, t.clone().add(new THREE.Vector3(side * dist, dist * 0.62, dist * 0.78))]; };
  const SHOTS = [[S0, home.T.clone(), home.C.clone(), 4000], [days.indexOf('2022-06-11'), ...(at('barpeta', 160000, -0.2) || []), 7000],
    [days.indexOf('2022-06-20'), ...(at('cachar', 150000, 0.15) || []), 7000], [days.indexOf('2022-06-27'), home.T.clone(), home.C.clone(), 7000]].filter(s => s[1]);
  let shot = -1;

  // ---- captions: scripted beats + one per notable warning / flooding
  const inA = new Uint8Array(gx * gy); for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {   // grid cells whose centre lies in Assam
    const lon = west + (i + 0.5) * 0.1, lat = north - (j + 0.5) * 0.1, mi = Math.floor((lon - bw) / (be - bw) * meta.nx), mj = Math.floor((bn - lat) / (bn - bs) * meta.ny);
    inA[j * gx + i] = mi >= 0 && mj >= 0 && mi < meta.nx && mj < meta.ny && (!mask || mask[mj * meta.nx + mi]) ? 1 : 0; }
  const area = k => { const A = frame(k); let s = 0; for (let i = 0; i < A.length; i++) if (inA[i]) s += A[i] / 250; return s * 11.1 * 11.1 * Math.cos(26.3 * Math.PI / 180); };
  const beats = [];
  for (const x of hit.slice(0, 7)) { const n = x.d.name;
    if (x.warn != null && x.warn >= S0) beats.push([x.warn, `Forecast warns ${n}: flood expected`, `Tested on 20 years of floods, the forecast flags ${n} about ${dayTxt(Math.min(x.L, 14))} before the water arrives.`]);
    beats.push([x.on, `${n} floods`, x.warn != null ? `The forecast gives about ${dayTxt(Math.min(x.L, 14))} of warning here: time to move people, animals and grain.` : `Here the forecast gives little or no early warning (rivers rise too fast, or too few past floods to be sure).`]); }
  const PEAK = (() => { let b = S0; for (let k = S0; k <= E0; k++) if (area(k) > area(b)) b = k; return b; })();
  beats.push([PEAK, `${fmt(days[PEAK]).replace(' 2022', '')}: the worst day`, `About ${(Math.round(area(PEAK) / 500) * 500).toLocaleString()} km² of land under flood water across Assam (model estimate, beyond the normal rivers).`]);
  beats.sort((a, b) => a[0] - b[0]);

  // ---- run
  say('Assam, 1 June 2022', 'Monsoon rivers are rising. Amber shows where the flood forecast raises a warning; blue is the flood water itself.');
  date.innerHTML = `${fmt(days[S0])}<small>flood water: modelled (ILDAS)</small>`;
  paint(S0); await wait(3500);
  const t0 = performance.now(); let bi = 0;
  await new Promise(done => { const tick = now => {
    const t = Math.min(E0, S0 + (now - t0) / 1000 / SECS_PER_DAY), k = Math.floor(t);
    paint(t);
    while (shot + 1 < SHOTS.length && t >= SHOTS[shot + 1][0]) { shot++; flyTo(SHOTS[shot][1].clone(), SHOTS[shot][2].clone(), SHOTS[shot][3]); }
    while (bi < beats.length && k >= beats[bi][0]) { say(beats[bi][1], beats[bi][2]); bi++; }
    pal.fill(0); const pulse = 0.5 + 0.5 * Math.sin(now / 260);
    for (const x of D) { const st = x.on >= 0 && k >= x.on ? 'flood' : x.warn != null && k >= x.warn ? 'warn' : null;
      const big = TOP.has(x);
      if (st === 'warn') { pal.set([255, 176, 0, 120 + 100 * pulse], x.k * 4); label(x, 'st-warn', `${x.d.name}: warning`); }
      else if (st === 'flood') { pal.set([60, 140, 230, 60], x.k * 4); if (big) label(x, x.warn != null ? 'st-flood' : 'st-none', `${x.d.name} · ${x.warn != null ? dayTxt(Math.min(x.L, 14)) + ' warning' : 'no early warning'}`); else drop(x); } }
    palTex.needsUpdate = true; place();
    date.innerHTML = `${fmt(days[k])}<small>flood water: modelled (ILDAS)</small>`;
    if (t < E0) requestAnimationFrame(tick); else done(); };
    requestAnimationFrame(tick); });
  // ---- summary
  const warned = hit.filter(x => x.warn != null), early = warned.filter(x => x.L >= 7);
  say(`${hit.length} districts flooded in June 2022 · ${warned.length} would have had a forecast warning, ${early.length} of them a week or more ahead`,
    'Flood water: ILDAS daily model (IIT Delhi). Warning times: what the corrected GloFAS forecast achieved on average in 2003-2022 tests, not the forecast issued in June 2022. Press Esc to explore.');
  const end = e => { if (e.key !== 'Escape') return; removeEventListener('keydown', end); location.href = 'index.html'; }; addEventListener('keydown', end);
  setInterval(place, 100);
}
