// District deep dive for the guided tour (district.html?d=<slug>&deep=YYYY-MM-DD[&tour=1]): inside the district's 3D model, the
// forecast replay plays day by day. Low ground beside each forecast river cell floods (water blue) on the days its river is above
// its 2/5/10-year level (Floods POD classes); roads on that ground glow red; named places and facilities there are pinned; a HUD
// counts people, homes, road km and bridges in the water's way, with a forecast timeline. Model / forecast impact, not a flood map.
import * as THREE from 'three';
import { injectHud, hudEl, lakhs, CLASS_COL, showQR } from './hud.js?v=4';
import { fetchBytes, fetchPkg } from './gzfetch.js?v=3';
import { BU } from './buildings.js?v=31';

const fmt = d => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
const smooth = t => t * t * (3 - 2 * t);
const HC3 = 'rgb(250,82,82)';

export async function deepDive() {
  const qs = new URLSearchParams(location.search), slug = qs.get('d'), PEAK = qs.get('deep') || '2022-06-17', fromTour = qs.has('tour');
  for (let i = 0; i < 300 && !window.__app; i++) await new Promise(r => setTimeout(r, 100));
  const A = window.__app; if (!A) return;
  const { world, camera, controls, zAt, meta, T } = A;
  const base = `${window.DIST_BASE || 'districts/'}${slug}/`;
  const [IMP, RPD, DD, LIX, LAB, LAY, FC] = await Promise.all([
    fetch('overview/tour/impact_2022.json').then(r => r.json()), fetch('overview/tour/rp_2022.json').then(r => r.json()),
    fetch(`overview/tour/dd/${slug}.json`).then(r => r.json()), fetch('overview/lowground/index.json').then(r => r.json()),
    fetchBytes(`overview/lowground/${slug}.u16`).then(b => new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))),
    (meta.gz && meta.gz.includes('layers.json') ? fetchPkg(base, 'layers.json', null, meta.gz) : fetch(base + 'layers.json').then(r => r.json())), fetch('overview/forecast_skill.json').then(r => r.json()).catch(() => null)]);
  const BLD = await fetchPkg(base, 'bld.bin', Float32Array, meta.gz).catch(() => null);
  const V = IMP.districts[slug], G = LIX[slug]; if (!V || !G) return;
  const days = RPD.days, dayIx = s => days.indexOf(s), kP = dayIx(PEAK);
  const name = (document.getElementById('title') || {}).textContent || slug;
  const lead = V.lead;

  // ---------- geometry helpers: local metres <-> lon/lat <-> drape canvas
  const kx = 111320 * Math.cos(meta.latc * Math.PI / 180), ky = 110574, [b0, b1] = meta.bbox, [w, s, e, n] = G.bbox;
  const toXY = (lon, lat) => [(lon - b0) * kx, (lat - b1) * ky];
  const CW = 2048, CH = Math.round(CW * G.h / G.w), cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
  const cx = cv.getContext('2d'), px = (x, y) => [((b0 + x / kx) - w) / (e - w) * CW, (n - (b1 + y / ky)) / (n - s) * CH];
  const cellAtXY = (x, y) => { const lon = b0 + x / kx, lat = b1 + y / ky, c = Math.floor((lon - w) / (e - w) * G.w), r = Math.floor((n - lat) / (n - s) * G.h); return c < 0 || r < 0 || c >= G.w || r >= G.h ? 0 : LAB[r * G.w + c]; };
  // cell id -> position in each day's class string (rp_2022.json ids)
  const idRow = {}; RPD.ids.forEach((c, i) => idRow[c] = i);
  const clsOf = (k, c) => { const r = idRow[c]; return r == null ? 0 : RPD.cls[k].charCodeAt(r) - 48; };

  // ---------- water + roads drape on the terrain chunks
  const small = document.createElement('canvas'); small.width = G.w; small.height = G.h; const sx = small.getContext('2d'), simg = sx.createImageData(G.w, G.h);
  const roads = []; for (const r of LAY.roads || []) { const p = r.p; for (let i = 0; i + 3 < p.length; i += 2) { const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2, c = cellAtXY(mx, my); if (c) { const lon = b0 + mx / kx, lat = b1 + my / ky, gi = Math.floor((n - lat) / (n - s) * G.h) * G.w + Math.floor((lon - w) / (e - w) * G.w); roads.push([...px(p[i], p[i + 1]), ...px(p[i + 2], p[i + 3]), c, gi]); } } }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  const grp = new THREE.Group(); for (const c of T.chunks) { const m = new THREE.Mesh(c.geo, mat); m.renderOrder = 6; grp.add(m); } world.add(grp);
  // depth proxy per low-ground pixel: how far the ground sits above its river's surface (0 = at river level, 3 m = edge of low ground)
  const DEP = new Float32Array(LAB.length); for (let p = 0; p < LAB.length; p++) { const c = LAB[p]; if (!c) continue; const lv = (DD.cells[c] || {}).level; if (lv == null) { DEP[p] = 0.5; continue; }
    const col = p % G.w, row = Math.floor(p / G.w), [x, y] = toXY(w + (col + .5) / G.w * (e - w), n - (row + .5) / G.h * (n - s)); DEP[p] = Math.min(1, Math.max(0, 1 - (zAt(x, y) - lv) / 3.5)); }
  // distance from each low-ground pixel to the nearest mapped river / stream (chamfer transform on the low-ground grid), so water
  // hugs the channels instead of filling the 3 km circle: full near the river, fading out by ~2.8 km
  { const rc_ = document.createElement('canvas'); rc_.width = G.w; rc_.height = G.h; const rx_ = rc_.getContext('2d'); rx_.strokeStyle = '#fff'; rx_.lineWidth = 2;
    for (const r of LAY.waterways || []) { const p = r.p; rx_.beginPath(); for (let i = 0; i < p.length; i += 2) { const lon = b0 + p[i] / kx, lat = b1 + p[i + 1] / ky, X = (lon - w) / (e - w) * G.w, Y = (n - lat) / (n - s) * G.h; i ? rx_.lineTo(X, Y) : rx_.moveTo(X, Y); } rx_.stroke(); }
    const m = rx_.getImageData(0, 0, G.w, G.h).data, Dd = new Float32Array(G.w * G.h).fill(1e9), px_m = G.px_m || 90;
    for (let p = 0; p < Dd.length; p++) if (m[p * 4 + 3] > 40) Dd[p] = 0;
    const a1 = 1, a2 = Math.SQRT2;
    for (let r = 0; r < G.h; r++) for (let c = 0; c < G.w; c++) { const p = r * G.w + c; let v = Dd[p];
      if (c > 0) v = Math.min(v, Dd[p - 1] + a1); if (r > 0) { v = Math.min(v, Dd[p - G.w] + a1); if (c > 0) v = Math.min(v, Dd[p - G.w - 1] + a2); if (c < G.w - 1) v = Math.min(v, Dd[p - G.w + 1] + a2); } Dd[p] = v; }
    for (let r = G.h - 1; r >= 0; r--) for (let c = G.w - 1; c >= 0; c--) { const p = r * G.w + c; let v = Dd[p];
      if (c < G.w - 1) v = Math.min(v, Dd[p + 1] + a1); if (r < G.h - 1) { v = Math.min(v, Dd[p + G.w] + a1); if (c < G.w - 1) v = Math.min(v, Dd[p + G.w + 1] + a2); if (c > 0) v = Math.min(v, Dd[p + G.w - 1] + a2); } Dd[p] = v; }
    for (let p = 0; p < DEP.length; p++) if (LAB[p]) { const dm = Dd[p] * px_m, f = dm <= 250 ? 1 : dm >= 1800 ? 0 : 1 - (dm - 250) / 1550; DEP[p] *= f * f * (3 - 2 * f); } }
  // buildings: each footprint centre -> its low-ground pixel; in water on day k when its cell's river is high and DEP > 0.12 (deep > 0.6)
  const bGi = [], bXY = []; if (BLD) for (let i = 0; i < BLD.length; i += 6) { const x = BLD[i], y = BLD[i + 1], lon = b0 + x / kx, lat = b1 + y / ky, c = Math.floor((lon - w) / (e - w) * G.w), r = Math.floor((n - lat) / (n - s) * G.h); if (c >= 0 && r >= 0 && c < G.w && r < G.h) { const gi = r * G.w + c; if (LAB[gi]) { bGi.push(gi); bXY.push(x, y); } } }
  const bwC = new Map(); const bWet = k => { if (bwC.has(k)) return bwC.get(k); let a = 0, b = 0; for (const gi of bGi) if (clsOf(k, LAB[gi]) > 0) { const q = DEP[gi]; if (q > 0.12) { a++; if (q > 0.6) b++; } } bwC.set(k, [a, b]); return [a, b]; };
  // depth (m) over the district on a 60 m grid: walls darken below the waterline (building shader flood hook), and realWater() feeds the water surface
  const WR = 60, TW = Math.ceil(meta.width_m / WR), TH = Math.ceil(meta.height_m / WR), wdat = new Float32Array(TW * TH), wgi = new Int32Array(TW * TH).fill(-1);
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) { const lon = b0 + (i + .5) * WR / kx, lat = b1 + (j + .5) * WR / ky, c = Math.floor((lon - w) / (e - w) * G.w), r = Math.floor((n - lat) / (n - s) * G.h); if (c >= 0 && r >= 0 && c < G.w && r < G.h && LAB[r * G.w + c]) wgi[j * TW + i] = r * G.w + c; }
  const wtex = new THREE.DataTexture(wdat, TW, TH, THREE.RedFormat, THREE.FloatType); wtex.magFilter = wtex.minFilter = THREE.NearestFilter;
  const wetBld = k => { for (let t = 0; t < wgi.length; t++) { const gi = wgi[t]; wdat[t] = gi < 0 || clsOf(k, LAB[gi]) === 0 ? 0 : DEP[gi] > 0.12 ? DEP[gi] * 2.6 : 0; } wtex.needsUpdate = true;
    BU.uState.value = wtex; BU.uSimOn.value = 1; BU.uSimUV.value.set(meta.width_m / (TW * WR), meta.height_m / (TH * WR), 0, 0); realWater(); };
  // real water: the flood engine's own water surface fed with this view's depth (m) on the simulation grid, silt-brown;
  // traffic stalls / drowns and people turn back where it stands (agents.js reads state.wet)
  const wetAt = (x, y) => { const i = Math.floor(x / WR), j = Math.floor(y / WR); return i < 0 || j < 0 || i >= TW || j >= TH ? 0 : wdat[j * TW + i]; };
  const SIM = A.sim, WM = A.waterMat, WMESH = A.waterMesh; let sdat = null, stex = null, sIdx = null, snx = 0, sny = 0;
  if (SIM && WM && WMESH) { snx = SIM.nx; sny = SIM.ny; const uv = WM.uniforms.uSimUV.value;
    sdat = new Float32Array(snx * sny * 4); sIdx = new Int32Array(snx * sny).fill(-1);
    for (let j = 0; j < sny; j++) for (let i = 0; i < snx; i++) { const x = ((i + .5) / snx / uv.x) * meta.width_m, y = (((j + .5) / sny - uv.w) / uv.y) * meta.height_m;
      const ti = Math.floor(x / WR), tj = Math.floor(y / WR); if (ti >= 0 && tj >= 0 && ti < TW && tj < TH) sIdx[j * snx + i] = tj * TW + ti; }
    stex = new THREE.DataTexture(sdat, snx, sny, THREE.RGBAFormat, THREE.FloatType); stex.magFilter = stex.minFilter = THREE.NearestFilter; }
  function realWater() {
    if (A.AG && A.AG.state) A.AG.state.wet = wetAt;
    if (!stex) return; const tmp = new Float32Array(snx * sny);
    for (let t = 0; t < tmp.length; t++) { const q = sIdx[t]; tmp[t] = q < 0 ? 0 : wdat[q]; }
    for (let j = 0; j < sny; j++) for (let i = 0; i < snx; i++) { let a = 0, c = 0;   // 3x3 soften: no 60 m steps in the surface
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const jj = j + dj, ii = i + di; if (jj < 0 || ii < 0 || jj >= sny || ii >= snx) continue; a += tmp[jj * snx + ii]; c++; }
      sdat[(j * snx + i) * 4] = tmp[j * snx + i] > 0 ? a / c : 0; }
    stex.needsUpdate = true; WM.uniforms.uState.value = stex; WM.uniforms.uMud.value = 1; WMESH.visible = true; }
  // rivers: OSM waterway segments, each tied to the low-ground cell it runs through, glowing in its cell's class colour
  const rseg = []; for (const r of LAY.waterways || []) { const p = r.p; for (let i = 0; i + 3 < p.length; i += 2) { const c = cellAtXY((p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2); rseg.push([...px(p[i], p[i + 1]), ...px(p[i + 2], p[i + 3]), c]); } }
  const paint = (k, thin = false) => { const _t0 = performance.now(); const d = simg.data; d.fill(0);
    if (!stex) for (let p = 0; p < LAB.length; p++) { const c = LAB[p]; if (!c) continue; const v = clsOf(k, c); if (v > 0) { const o = p * 4, q = DEP[p]; d[o] = 20 + 30 * (1 - q); d[o + 1] = 95 + 60 * (1 - q) - 10 * v; d[o + 2] = 225; d[o + 3] = q < 0.03 ? 0 : (70 + 35 * v) * q + 60 * q; } }
    sx.putImageData(simg, 0, 0); cx.clearRect(0, 0, CW, CH); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high'; cx.drawImage(small, 0, 0, CW, CH);
    const pth = new Path2D(); if (!stex) for (const r of roads) if (clsOf(k, r[4]) > 0 && DEP[r[5]] > 0.3) { pth.moveTo(r[0], r[1]); pth.lineTo(r[2], r[3]); }
    cx.lineCap = 'round'; cx.shadowColor = '#ff4d4d'; cx.shadowBlur = thin ? 1.5 : 8; cx.strokeStyle = '#ff5c5c'; cx.lineWidth = thin ? 1.4 : 3; cx.stroke(pth); cx.shadowBlur = 0; cx.strokeStyle = '#ffd6d6'; cx.lineWidth = 1; cx.stroke(pth);
    const byC = [new Path2D(), new Path2D(), new Path2D(), new Path2D()]; for (const r of rseg) { const v = r[4] ? clsOf(k, r[4]) : 0; byC[v].moveTo(r[0], r[1]); byC[v].lineTo(r[2], r[3]); }
    for (let v = 0; v < 4; v++) { const [R_, G_, B_] = CLASS_COL[v]; cx.shadowColor = `rgb(${R_},${G_},${B_})`; cx.shadowBlur = v ? 10 + 4 * v : 4; cx.strokeStyle = `rgba(${R_},${G_},${B_},${v ? 1 : .7})`; cx.lineWidth = v ? 3 + v : 2; cx.stroke(byC[v]); }
    cx.shadowBlur = 0; tex.needsUpdate = true; wetBld(k); hydro(k); (window.__paintMs ||= []).push(performance.now() - _t0); };

  // ---------- HUD
  injectHud();
  for (const id of ['left', 'hover', 'info', 'bottom', 'floodToggle']) { const el = document.getElementById(id); if (el) el.style.display = 'none'; }
  // compact layout: panels hug the corners (no letterbox bars), small type, sources on demand, one key to hide them all;
  // the 3D view is shifted right (camera view offset) so the subject sits in the open area, not under the panels
  { const st_ = document.createElement('style'); st_.textContent = `
    .hud-vig{background:radial-gradient(ellipse at 58% 50%,transparent 62%,rgba(2,5,10,.45) 100%)}
    .dd-panel{transition:opacity .35s}.dd-hide .dd-panel{opacity:0;pointer-events:none}
    .dd-m{left:18px;top:18px;width:290px;padding:10px 12px}.dd-m .hud-big{font-size:30px;margin:2px 0 0}
    .dd-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px 12px;margin-top:9px;padding-top:8px;border-top:1px solid rgba(92,200,255,.14)}
    .dd-grid div{display:flex;flex-direction:column;min-width:0}.dd-grid span{font-size:9.5px;color:#8ea3b8;letter-spacing:.08em;text-transform:uppercase}.dd-grid b{font:600 15px var(--mono);color:#fff}
    .dd-grid b small{font:500 10.5px var(--mono);color:#ff8a8a}
    .hud-cap.dd-cap{left:18px;bottom:18px;max-width:min(480px,42vw);padding:11px 14px}
    .hud-cap.dd-cap h2{font-size:clamp(17px,1.5vw,21px)}.hud-cap.dd-cap p{font-size:clamp(12.5px,.95vw,14px);line-height:1.45;margin-top:.35em}
    .hud-cap.dd-cap .src{display:none}.hud-cap.dd-cap.src-on .src{display:block}
    .dd-srcbtn{margin-top:6px;background:none;border:0;padding:0;color:#5cc8ff;font:500 10px var(--mono);letter-spacing:.08em;cursor:pointer;opacity:.8}
    .hud-tl.dd-tl{left:auto;right:18px;bottom:18px;transform:none;background:rgba(6,12,20,.6);padding:0 4px}
    .dd-ctl{right:18px;top:18px;display:flex;gap:6px;padding:6px}.dd-ctl .hud-btn{padding:6px 10px;font-size:10.5px}
    .dd-h{right:18px;top:66px;width:270px;padding:9px 12px}
    @media (max-width:900px){.dd-h{display:none!important}.hud-tl.dd-tl{display:none}}
    @media (max-width:700px){.dd-ctl{left:8px;right:8px;top:auto;bottom:8px;justify-content:space-between;gap:4px;padding:4px}.dd-ctl .hud-btn{flex:1;padding:9px 4px}.dd-ctl .dl,.dd-ctl [data-a=qr]{display:none}
      .dd-m{left:8px;right:8px;top:8px;width:auto;padding:6px 10px;cursor:pointer}.dd-m>.hud-k{font-size:8.5px}
      .dd-m .hud-big{display:inline;font-size:19px!important;margin-right:6px}.dd-m .dd-ppl{font-size:10.5px}.dd-m .dd-more{float:right;color:#5cc8ff;font:600 9px var(--mono);margin-top:6px}
      .dd-m .dd-grid{display:none}.dd-m.open .dd-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:5px 8px;margin-top:6px;padding-top:6px}.dd-grid b{font-size:12.5px}.dd-grid b small{display:block;font-size:9.5px}.dd-grid span{font-size:8.5px}
      .hud-cap.dd-cap{left:8px;right:8px;bottom:48px;max-width:none;padding:7px 10px;cursor:pointer}.hud-cap.dd-cap .hud-k{display:none}.hud-cap.dd-cap h2{font-size:14.5px!important}
      .hud-cap.dd-cap p{font-size:11.5px!important;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.hud-cap.dd-cap.open p{display:block;max-height:40vh;overflow-y:auto}.dd-srcbtn{display:none}
      .dd-ctl{padding:3px!important}.dd-ctl .hud-btn{padding:6px 3px!important;font-size:9.5px!important}
      .hud-nm.village{font-size:10.5px}.hud-nm.town{font-size:12.5px}.hud-nm.river{font-size:11px}}`; document.head.appendChild(st_); }
  hudEl('hud-vig');
  const cap = hudEl('hud-p hud-cap dd-cap dd-panel'), pM = hudEl('hud-p dd-m dd-panel'), tl = hudEl('hud-tl dd-tl dd-panel'), ctl = hudEl('hud-p dd-ctl');
  ctl.innerHTML = `<button class="hud-btn" data-a="pause">❚❚</button><button class="hud-btn" data-a="hide" title="Hide or show the info panels (H)">Hide info</button><button class="hud-btn" data-a="qr" title="Open this district on a phone">QR</button><button class="hud-btn" data-a="pick"><span class="dl">Other </span>districts</button><button class="hud-btn" data-a="free">Explore<span class="dl"> freely</span></button>`;
  const setHide = h => { document.body.classList.toggle('dd-hide', h); const b = ctl.querySelector('[data-a=hide]'); if (b) b.textContent = h ? 'Show info' : 'Hide info'; };
  addEventListener('keydown', ev => { if ((ev.key === 'h' || ev.key === 'H') && !ev.target.closest('input,textarea,select')) setHide(!document.body.classList.contains('dd-hide')); });
  const VOFF = innerWidth > 700 ? 0.07 : 0, setOff = on => { if (on) camera.setViewOffset(innerWidth, innerHeight, -innerWidth * VOFF, 0, innerWidth, innerHeight); else camera.clearViewOffset(); camera.updateProjectionMatrix(); };
  let offOn = true; setOff(true); addEventListener('resize', () => setTimeout(() => offOn && setOff(true), 50));
  const TL = [-10, -7, -5, -3, -1, 0, 2]; tl.innerHTML = TL.map(d => `<span data-d="${d}">${d === 0 ? 'FLOOD DAY' : d < 0 ? `D${d}` : `D+${d}`}</span>`).join('');
  const setTL = off => { for (const sp of tl.children) { const d = +sp.dataset.d; sp.className = d === 0 && off >= 0 ? 'fl' : (off >= d && (TL[TL.indexOf(d) + 1] ?? 99) > off) ? 'on' : ''; } };
  const hud = k => { const off = k - kP, [ba, bb] = bGi.length ? bWet(k) : [null, null], wv = V.worst[k] || 0;
    pM.innerHTML = `<span class="hud-k">${name.toUpperCase()} · ${fmt(days[k]).toUpperCase()} 2022 · ${off < 0 ? `FORECAST D${off}` : off === 0 ? 'FLOOD DAY' : `D+${off}`}</span>
      <span class="hud-big">${lakhs(V.people[k])}</span><span class="dd-ppl" style="font-size:11.5px">people in the water's way</span>${innerWidth <= 700 ? `<span class="dd-more">${pM.classList.contains('open') ? 'LESS ▴' : 'MORE ▾'}</span>` : ''}
      <div class="dd-grid"><div><span>Homes, low ground</span><b>${lakhs(V.homes[k])}</b></div>${ba != null ? `<div><span>Buildings in water</span><b>${lakhs(ba)} <small>${lakhs(bb)} deep</small></b></div>` : ''}
        <div><span>Roads under water</span><b>${Math.round(V.roads_km[k])} km</b></div><div><span>Bridges at risk</span><b>${V.bridges[k]}</b></div>
        <div><span>Worst river</span><b style="color:rgb(${CLASS_COL[wv]})">${['normal', '2-year', '5-year', '10-year'][wv]}</b></div>${lead != null ? `<div><span>Warning time</span><b>${lead >= 14 ? '14+' : lead} days</b></div>` : ''}</div>`; setTL(off); };
  // hydrograph: the hot stretch's daily river flow against its own 2 / 5 / 10-year levels
  pM.onclick = () => { if (innerWidth > 700) return; pM.classList.toggle('open'); const m = pM.querySelector('.dd-more'); if (m) m.textContent = pM.classList.contains('open') ? 'LESS ▴' : 'MORE ▾'; };
  cap.addEventListener('click', ev => { if (innerWidth <= 700 && !ev.target.closest('button')) cap.classList.toggle('open'); });
  const pH = hudEl('hud-p dd-h dd-panel'); pH.style.display = 'none'; let hFull = false;
  let hCell = null; const hydro = k => { if (!hCell || !DD.flow || !DD.flow[hCell]) { pH.style.display = 'none'; return; } pH.style.display = '';
    const F = DD.flow[hCell], Q = DD.q[hCell], a = Math.max(0, kP - 24), b = Math.min(days.length - 1, kP + 8), Wd = 246, Hd = 72;
    const top = Math.max(Q[2] * 1.12, ...F.slice(a, b + 1)) * 1.04, bot = Math.min(...F.slice(a, b + 1)) * 0.85, X = i => (i - a) / (b - a) * Wd, Y = v => Hd - (v - bot) / (top - bot) * Hd;
    const line = F.slice(a, Math.min(k, b) + 1).map((v, i) => `${i ? 'L' : 'M'}${X(a + i).toFixed(1)},${Y(v).toFixed(1)}`).join(''), cl = clsOf(k, +hCell), cc = `rgb(${CLASS_COL[cl]})`;
    const lv = Q.map((q, i) => `<line x1="0" x2="${Wd}" y1="${Y(q)}" y2="${Y(q)}" stroke="rgb(${CLASS_COL[i + 1]})" stroke-dasharray="4 4" stroke-width="1"/><text x="${Wd - 2}" y="${Y(q) - 3}" fill="rgb(${CLASS_COL[i + 1]})" font-size="9" text-anchor="end">${[2, 5, 10][i]}-YR</text>`).join('');
    const kk = Math.min(k, b), c = DD.cells[hCell] || {};
    pH.innerHTML = `<span class="hud-k">RIVER · ${(c.river || 'stretch').toUpperCase()} · FLOW (m³/s)</span>
      <div style="display:flex;align-items:baseline;gap:10px"><span class="hud-big" style="font-size:22px;color:${cc}">${F[k].toLocaleString('en-IN')}</span><span style="color:${cc};font-size:11px">${['below its 2-year level', 'above its 2-year level', 'above its 5-year level', 'above its 10-year level'][cl]}</span></div>
      ${hFull ? '' : '<!--'}<svg width="${Wd}" height="${Hd + 14}" style="display:block;margin-top:8px;overflow:visible;font-family:var(--mono)">${lv}
        <path d="${line}" fill="none" stroke="#e8f4ff" stroke-width="2"/><circle cx="${X(kk)}" cy="${Y(F[kk])}" r="4" fill="${cc}" stroke="#fff"/>
        <text x="0" y="${Hd + 12}" fill="#8ea3b8" font-size="9">${fmt(days[a]).toUpperCase()}</text><text x="${Wd}" y="${Hd + 12}" fill="#8ea3b8" font-size="9" text-anchor="end">${fmt(days[b]).toUpperCase()}</text></svg>
      <div class="src" style="font:400 9px/1.4 var(--mono);color:#8ea3b8;margin-top:2px">GloFAS v4 reanalysis · Gumbel levels 1995-2022</div>${hFull ? '' : '-->'}`; };
  const say = (k, t, l, src) => { cap.classList.remove('src-on', 'open'); cap.innerHTML = `<span class="hud-k">${k}</span><h2>${t}</h2><p>${l}</p><button class="dd-srcbtn">ⓘ SOURCES</button><div class="src">SOURCE · ${src}</div>`;
    cap.querySelector('.dd-srcbtn').onclick = () => cap.classList.toggle('src-on'); };
  // pins: named places and facilities on flooded low ground
  const pins = [], v3 = new THREE.Vector3(), ex = () => world.scale.y;
  const addPin = (lon, lat, cell, label, color) => { const [x, y] = toXY(lon, lat); const p = hudEl('hud-pin'); p.style.color = color; p.style.background = color; p.style.left = p.style.top = '0'; p.style.willChange = 'transform'; const l = hudEl('hud-lab'); l.style.left = l.style.top = '0'; l.style.willChange = 'transform'; l.textContent = label; l.style.borderColor = color; pins.push({ x, y, cell, p, l, nm: label.split(' · ')[0] }); };
  for (const [nm, lon, lat, c, cls] of DD.villages) addPin(lon, lat, c, nm.toUpperCase(), '#dbe7f3');
  for (const [cls, nm, lon, lat, c] of DD.facilities) addPin(lon, lat, c, `${((nm || cls).length > 30 ? (nm || cls).slice(0, 28) + '…' : (nm || cls)).toUpperCase()} · ${cls.toUpperCase()}`, /school|college|univ/.test(cls) ? '#ffd43b' : /hosp|clinic/.test(cls) ? '#ff6b9d' : '#5cc8ff');
  let pinDay = -1;
  // ---------- name labels: rivers (OSM waterways), revenue circles, towns, villages (GeoNames + OSM); greedy de-cluttering each frame
  { const st_ = document.createElement('style'); st_.textContent = `.hud-nm{position:fixed;left:0;top:0;z-index:47;pointer-events:none;white-space:nowrap;will-change:transform;text-shadow:0 1px 3px #000,0 0 10px rgba(0,0,0,.85)}
    .hud-nm.town{font:700 14.5px system-ui,sans-serif;color:#fff}.hud-nm.village{font:500 11.5px system-ui,sans-serif;color:#dbe5ee}
    .hud-nm.circle{font:600 11px ui-monospace,Menlo,monospace;letter-spacing:.32em;color:rgba(255,255,255,.6)}
    .hud-nm.river{font:italic 600 12.5px system-ui,sans-serif;letter-spacing:.2em;color:#8fd3ff}`; document.head.appendChild(st_); }
  const NL = [], addName = (x, y, text, kind, pri, wpx) => { const e = hudEl('hud-nm ' + kind); e.textContent = text; e.style.display = 'none'; NL.push({ x, y, e, kind, pri, w: wpx, on: false }); };
  for (const [nm, lon, lat, k] of DD.names || []) { const [x, y] = toXY(lon, lat); addName(x, y, k === 'circle' ? nm.toUpperCase() : nm, k, k === 'town' ? 3 : k === 'circle' ? 1 : 2, nm.length * (k === 'town' ? 8.5 : k === 'circle' ? 10.5 : 6.8) + 8); }
  { const byN = {}; for (const r of LAY.waterways || []) if (r.n) (byN[r.n] ||= []).push(r.p);
    for (const [nm, ls] of Object.entries(byN)) { const t = nm.replace(/ Nadi$/i, '').toUpperCase(); for (const p of ls) { let acc = 4500; for (let i = 2; i < p.length; i += 2) { acc += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); if (acc >= 9000) { acc = 0; addName(p[i], p[i + 1], t, 'river', 4, t.length * 10 + 10); } } } } }
  NL.sort((a, b) => b.pri - a.pri);
  { const g = world.getObjectByName('labels'); if (g) for (const c of [...g.children]) if ((c.userData.pri ?? 9) <= 4) g.remove(c); }
  // screen areas the labels must keep clear of: every visible panel (district side panel, buttons, tour HUD)
  let obst = [], obstAt = 0; const OBS = '#left,#floodToggle,#bottom,#hover,#info,.hud-p,.hud-tl,.dd-ctl';
  const wp3 = new THREE.Vector3();
  const pinNames = new Set();
  const placeNames = () => { const now = performance.now();
    if (now - obstAt > 250) { obstAt = now; obst = []; for (const el of document.querySelectorAll(OBS)) { if (!el.isConnected || el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.1) continue; const r = el.getBoundingClientRect(); if (r.width > 2 && r.height > 2) obst.push([r.left - 6, r.top - 6, r.right + 6, r.bottom + 6]); } }
    const dCam = camera.position.distanceTo(controls.target), boxes = obst.slice();
    let nv = 0; const seen = {}; for (const L of NL) { let vis = L.kind === 'village' ? dCam < 14000 && nv < (innerWidth > 700 ? 28 : 12) : L.kind === 'circle' ? dCam > 8000 : true;
      if (vis && pinNames.has(L.e.textContent.toUpperCase())) vis = false;
      let X = 0, Y = 0; if (vis) { wp3.set(L.x, zAt(L.x, L.y) * ex() + 20, -L.y); const dd_ = camera.position.distanceTo(wp3); if (dd_ > (L.kind === 'village' ? 9000 : Math.max(L.kind === 'town' ? 22000 : 30000, dCam * 1.7))) vis = false; }
      if (vis) { v3.copy(wp3).project(camera); vis = v3.z < 1 && Math.abs(v3.x) < 1 && Math.abs(v3.y) < 1; X = (v3.x + 1) / 2 * innerWidth; Y = (1 - v3.y) / 2 * innerHeight; }
      if (vis && L.kind === 'river') { const t = L.e.textContent, q = seen[t] ||= []; if (q.some(([a, b]) => Math.hypot(a - X, b - Y) < 340)) vis = false; else q.push([X, Y]); }
      if (vis) { const b = [X - L.w / 2 - 6, Y - 20, X + L.w / 2 + 6, Y + 2]; if (boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) vis = false; else { boxes.push(b); if (L.kind === 'village') nv++; } }
      if (vis !== L.on) { L.on = vis; L.e.style.display = vis ? '' : 'none'; }
      if (vis) L.e.style.transform = `translate3d(${X.toFixed(1)}px,${Y.toFixed(1)}px,0) translate(-50%,-100%)`; } };
  const placePins = k => { pinNames.clear(); for (const P of pins) { const on = clsOf(k, P.cell) > 0; v3.set(P.x, zAt(P.x, P.y) * ex() + 25, -P.y).project(camera);
      const vis = on && v3.z < 1 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05 && camera.position.distanceTo(new THREE.Vector3(P.x, 0, -P.y)) < 30000;
      P.p.style.display = P.l.style.display = vis ? '' : 'none'; if (!vis) continue; pinNames.add(P.nm); const sx_ = (v3.x + 1) / 2 * innerWidth, sy_ = (1 - v3.y) / 2 * innerHeight;
      P.p.style.transform = `translate3d(${sx_.toFixed(1)}px,${sy_.toFixed(1)}px,0)`; P.l.style.transform = `translate3d(${sx_.toFixed(1)}px,${(sy_ - 10).toFixed(1)}px,0) translate(-50%,-100%)`; } };

  // ---------- camera tweens
  const W = meta.width_m, H = meta.height_m, ctr = [W / 2, H / 2];
  const camAt = (x, y, dist, tilt = 50, head = 0) => { const t = tilt * Math.PI / 180, h = head * Math.PI / 180, z = zAt(x, y) * ex();
    return [new THREE.Vector3(x, z, -y), new THREE.Vector3(x - Math.sin(t) * dist * Math.sin(h), z + Math.cos(t) * dist, -y + Math.sin(t) * dist * Math.cos(h))]; };
  let tw = null, goal = null, lastF = 0; const fly = (p, ms) => { tw = { t0: performance.now(), ms, T0: controls.target.clone(), C0: camera.position.clone(), T1: p[0], C1: p[1] }; };
  // hot spot: the flooded cell with most people on the peak day
  const hot = Object.entries(DD.cells).filter(([c]) => clsOf(kP, +c) > 0).sort((a, b) => b[1].people - a[1].people)[0];
  let hotXY = ctr; if (hot) { let sxs = 0, sys = 0, cnt = 0; for (let p = 0; p < LAB.length; p += 3) if (LAB[p] === +hot[0]) { const c = p % G.w, r = Math.floor(p / G.w), lon = w + (c + .5) / G.w * (e - w), lat = n - (r + .5) / G.h * (n - s); const [x, y] = toXY(lon, lat); sxs += x; sys += y; cnt++; } if (cnt) hotXY = [sxs / cnt, sys / cnt]; }
  const size = Math.max(W, H);
  hCell = hot ? hot[0] : (Object.keys(DD.flow || {})[0] || null);
  // river flight path: the mapped channel (same river name as the hot stretch if possible) passing closest to the hot spot, +-9 km of it
  let rPath = null; { const want = hot && hot[1].river; let best = null;
    for (const r of LAY.waterways || []) { const p = r.p; for (let i = 0; i < p.length; i += 2) { const d = Math.hypot(p[i] - hotXY[0], p[i + 1] - hotXY[1]) + (want && r.n !== want ? 4000 : 0); if (!best || d < best.d) best = { d, r, i }; } }
    if (best) { const p = best.r.p, pts = []; for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]]); const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const m = L[best.i / 2], lo = Math.max(0, m - 9000), hi = Math.min(L[L.length - 1], m + 9000);
      if (hi - lo > 3000) { // resample evenly, then low-pass position, heading and ground height so the camera glides instead of following every bend
        const N = 400, step = (hi - lo) / (N - 1), at = t => { let j = 1; while (j < L.length - 1 && L[j] < t) j++; const f = (t - L[j - 1]) / Math.max(1, L[j] - L[j - 1]); return [pts[j - 1][0] + f * (pts[j][0] - pts[j - 1][0]), pts[j - 1][1] + f * (pts[j][1] - pts[j - 1][1])]; };
        const box = (a, rad, pass) => { for (let q = 0; q < pass; q++) { const b = a.slice(); for (let i = 0; i < N; i++) { let sm = 0, c = 0; for (let j = Math.max(0, i - rad); j <= Math.min(N - 1, i + rad); j++) { sm += b[j]; c++; } a[i] = sm / c; } } return a; };
        const raw = Array.from({ length: N }, (_, i) => at(lo + i * step)), PX = box(raw.map(p => p[0]), Math.round(900 / step), 3), PY = box(raw.map(p => p[1]), Math.round(900 / step), 3);
        const hd = []; const dk = Math.max(1, Math.round(1200 / step)); for (let i = 0; i < N; i++) { const a = Math.max(0, i - dk), b = Math.min(N - 1, i + dk); hd.push(Math.atan2(PX[b] - PX[a], PY[b] - PY[a])); }
        for (let i = 1; i < N; i++) { while (hd[i] - hd[i - 1] > Math.PI) hd[i] -= 2 * Math.PI; while (hd[i] - hd[i - 1] < -Math.PI) hd[i] += 2 * Math.PI; } box(hd, Math.round(1500 / step), 3);
        const ZS = box(raw.map(p => zAt(p[0], p[1])), Math.round(2500 / step), 3);
        const S_ = u => { const f = Math.min(N - 1.0001, Math.max(0, u * (N - 1))), i = Math.floor(f), t = f - i, l = (A_) => A_[i] + t * (A_[i + 1] - A_[i]); return [l(PX), l(PY), l(hd), l(ZS)]; };
        rPath = { S: S_, len: hi - lo, name: best.r.n }; } } }
  let bldXY = hotXY; { const B_ = 600, cnt = new Map(); let bk = null, bv = 0;
    for (let i = 0; i < bGi.length; i++) { const gi = bGi[i]; if (clsOf(kP, LAB[gi]) > 0 && DEP[gi] > 0.12) { const key = Math.floor(bXY[2 * i] / B_) + ',' + Math.floor(bXY[2 * i + 1] / B_), v = (cnt.get(key) || 0) + (DEP[gi] > 0.6 ? 2 : 1); cnt.set(key, v); if (v > bv) { bv = v; bk = key; } } }
    if (bk) { const [i, j] = bk.split(',').map(Number); bldXY = [(i + .5) * B_, (j + .5) * B_]; } }
  const rCam = u => { const [x, y, h, z0] = rPath.S(u), t = 62 * Math.PI / 180, z = z0 * ex(), d = 2600;
    return [new THREE.Vector3(x, z, -y), new THREE.Vector3(x - Math.sin(t) * d * Math.sin(h), z + Math.cos(t) * d, -y + Math.sin(t) * d * Math.cos(h))]; };

  // ---------- beats
  const k0 = Math.max(0, kP - 10), kEnd = Math.min(days.length - 1, kP + 2);
  const B = [
    { dur: 9, enter() { fly(camAt(ctr[0], ctr[1], size * 0.95, 48, -12), 3500); paint(k0); hud(k0);
        say(`Deep dive · ${name}`, `${name}, ten days out`, `${fmt(days[k0])}: the rivers are at normal levels. Brown water will fill the low ground beside each river as it passes its flood level; rivers glow yellow, orange or red by how high they run.`, 'District 3D model (FABDEM, WorldCover, OpenStreetMap, Google/Microsoft buildings). River classes: Floods POD method on the GloFAS reanalysis.'); } },
    { dur: 15, enter() { fly(camAt(ctr[0], ctr[1], size * 0.75, 52, 8), 14000);
        say(`Deep dive · ${name}`, 'The river rises', `Day by day, river stretches pass their 2 and 5-year levels and the low ground beside them fills. The counters show who and what stands in the water's way.`, 'Forecast impact replay: people (WorldPop scaled to MoHFW 2025), homes (building footprints), roads (OpenStreetMap) on low ground beside high rivers. Model, not a measured flood map.'); },
      tick(st) { const k = Math.round(k0 + Math.min(1, st / 0.85) * (kP - k0)); if (k !== this._k) { this._k = k; paint(k); hud(k); pinDay = k; } } },
    { dur: 20, enter() { const k = kP; if (rPath) fly(rCam(0), 5000); else fly(camAt(hotXY[0], hotXY[1], 5000, 58, 0), 3500); paint(k); hud(k); pinDay = k;
        const c = hot && hot[1], F = DD.flow && DD.flow[hCell], Q = DD.q && DD.q[hCell];
        say(`Deep dive · ${name}`, `Follow the river${rPath && rPath.name ? `: the ${rPath.name}` : ''}`, F ? `The flow on this stretch climbs from ${F[k0].toLocaleString('en-IN')} m³/s to a peak of ${Math.max(...F.slice(k0, kP + 1)).toLocaleString('en-IN')}, against its own 2-year level of ${Q[0].toLocaleString('en-IN')} and 5-year level of ${Q[1].toLocaleString('en-IN')}. Every river cell is judged against its own history, not one number for the state. The channel glows in its flood class: yellow 2-year, orange 5-year, red 10-year.` : 'The channel glows in its flood class: yellow 2-year, orange 5-year, red 10-year.', 'River flow: GloFAS v4 reanalysis, 5 km river cells. Flood levels: each cell\'s own 2/5/10-year return levels (Gumbel, 1995-2022, Floods POD). Channels: OpenStreetMap.'); },
      tick(st) { const secs = st * 20; if (rPath && secs > 5) { tw = null; goal = rCam(smooth(Math.min(1, (secs - 5) / 15))); } } },
    { dur: 12, enter() { fly(camAt(hotXY[0], hotXY[1], 6500, 58, 25), 5000); paint(kP); hud(kP); pinDay = kP; const c = hot && hot[1];
        say(`Deep dive · ${name}`, 'Where it hurts most', c ? `On this stretch of the ${c.river || 'river'}, about ${lakhs(c.people)} people and ${lakhs(c.homes)} homes sit on the low ground. Roads under the brown water are cut; pins mark named places and facilities in the water's way.` : 'Pins mark named places and facilities in the water\'s way.', 'Low ground: within 3 km of the river cell and no more than 3 m above its surface. Place names and facilities: OpenStreetMap (incomplete in rural Assam).'); } },
    { dur: 13, enter() { fly(camAt(bldXY[0], bldXY[1], 750, 63, 35), 4500); paint(kP, true); hud(kP); pinDay = kP; const [a, b] = bWet(kP);
        say(`Deep dive · ${name}`, 'Building by building', `Every building in the 3D model is checked against the water. The brown water stands where the river level reaches the low ground: walls darken below the waterline, roads and yards go under, cars stall and people turn back at its edge. Across ${name}: about ${lakhs(a)} buildings in water, ${lakhs(b)} of them in water deeper than 1.5 m.`, 'Buildings: Google + Microsoft footprints in the district 3D model. Depth class from ground height (FABDEM) against the river cell\'s surface and distance to the channel. Model, not a measured flood map.'); },
      tick(st) { const secs = st * 13; if (secs > 4.5) { tw = null; goal = camAt(bldXY[0], bldXY[1], 750, 63, 35 + 4.5 * (secs - 4.5)); } } },
    { dur: 12, enter() { fly(camAt(ctr[0], ctr[1], size * 0.85, 46, -20), 5000); paint(kP); hud(kP);
        const ppl = lakhs(V.people[kP]), hm = lakhs(V.homes[kP]), rd = Math.round(V.roads_km[kP]);
        say(`Deep dive · ${name}`, 'What the alert would say', `GET READY · ${name}: rivers expected above their 5-year level around ${fmt(PEAK)}. About ${ppl} people and ${hm} homes on low ground, ${rd} km of roads and ${V.bridges[kP]} bridges at risk. Move boats and food stocks to high ground; open relief camps; warn villages along the river.`, 'Illustrative alert built from the forecast replay; the live system will issue it from each day\'s GloFAS forecast.'); } },
  ];
  // traffic + people agents re-upload thousands of instances every frame: off during the guided beats (back on for Explore freely)
  const agents = on => { const ag = A.AG; if (ag && ag.state) ag.state.traffic = ag.state.people = on; };
  let cur = -1, t0 = 0, paused = false, pausedAt = 0, done = false;
  const go = i => { if (i >= B.length) { done = true; ctl.querySelector('[data-a=pause]').style.display = 'none'; return; } cur = i; goal = null; hFull = i === 1 || i === 2; agents(false); delete B[i]._k; B[i].enter(); t0 = performance.now(); };
  ctl.onclick = ev => { const bt = ev.target.closest('[data-a]'); if (!bt) return; const a = bt.dataset.a; if (a === 'pause') { paused = !paused; const now = performance.now(); if (paused) pausedAt = now; else t0 += now - pausedAt; bt.textContent = paused ? '▶ PLAY' : '❚❚'; }
    if (a === 'qr') showQR(location.href, 'Scan to open this district on your phone');
    if (a === 'hide') setHide(!document.body.classList.contains('dd-hide'));
    if (a === 'pick') location.href = 'index.html?tour&pick'; if (a === 'free') { done = true; agents(true); goal = null; tw = null; controls.enabled = true; offOn = false; setOff(false); setHide(false); [cap, pM, tl, ctl, pH].forEach(x => x.remove()); for (const P of pins) { P.p.remove(); P.l.remove(); } document.querySelectorAll('.hud-vig,.hud-bar').forEach(x => x.remove()); for (const id of ['left', 'bottom', 'floodToggle']) { const l = document.getElementById(id); if (l) l.style.display = ''; } } };
  const loop = now => { const dt = Math.min(0.1, (now - (lastF || now)) / 1000); lastF = now;
    if (goal && !tw) { const a = 1 - Math.exp(-dt / 0.45); controls.target.lerp(goal[0], a); camera.position.lerp(goal[1], a); controls.update && controls.update(); }
    if (tw) { const k = Math.min(1, (now - tw.t0) / tw.ms), q = smooth(k); controls.target.lerpVectors(tw.T0, tw.T1, q); camera.position.lerpVectors(tw.T0.clone().add(tw.C0.clone().sub(tw.T0)), tw.C1, q); controls.update && controls.update(); if (k >= 1) tw = null; }
    if (!done && cur >= 0) { const b = B[cur], secs = ((paused ? pausedAt : now) - t0) / 1000, st = Math.min(1, secs / b.dur); b.tick && b.tick(st); if (!paused && st >= 1) go(cur + 1); }
    camera.updateMatrixWorld(); if (pinDay >= 0 && cap.isConnected) placePins(pinDay); else pinNames.clear(); placeNames(); requestAnimationFrame(loop); };
  window.__deep = { go, get beat() { return cur; }, n: B.length, pause: () => { if (!paused) { paused = true; pausedAt = performance.now(); } } };
  controls.enabled = false;   // the tour drives the camera alone (no damping pass fighting it); Explore freely hands it back
  requestAnimationFrame(loop); go(0);
}
