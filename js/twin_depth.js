// Flood depth look, from observations only: water seen by Sentinel-1 radar on each 2022 pass (src/s1_water.py), depth by the FwDET
// method on FABDEM 30 m (src/twin_s1_depth.py: water surface = ground height at the nearest flood edge), people and buildings in it,
// and each river's GloFAS level that day. Districts without radar water maps say so; nothing is filled in by assumption.
import * as THREE from 'three';
import { fetchBytes, fetchJSON } from './gzfetch.js?v=3';

const DMAX = 3, STOPS = [[0, [52, 112, 196]], [0.5, [140, 186, 228]], [1.0, [238, 238, 226]], [2.0, [247, 166, 96]], [3.0, [205, 42, 36]]];
const ramp = d => { for (let k = 1; k < STOPS.length; k++) if (d <= STOPS[k][0]) { const [a, ca] = STOPS[k - 1], [b, cb] = STOPS[k], t = (d - a) / (b - a); return ca.map((v, i) => v + (cb[i] - v) * t); } return STOPS[STOPS.length - 1][1]; };
const GRAD = `linear-gradient(90deg,${STOPS.map(([d, c]) => `rgb(${c}) ${d / DMAX * 100}%`).join(',')})`;
const CN = ['below 2-year', '2-year', '5-year', '10-year'], CC = ['#7f8fa0', '#ffd43b', '#ff922b', '#fa5252'];
const fmtD = s => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const SRC = `<div class="tw-note"><b>Sources and who did what.</b> Water: Sentinel-1 radar (ESA, via Microsoft Planetary Computer), mapped by Claude with src/s1_water.py (dark radar = water, threshold per pass; low ground only). Depth: FwDET method (Cohen et al. 2018) applied by Claude to that water map and FABDEM 30 m ground. People: MoHFW 2025 population grid. Buildings: Google / Microsoft / OSM footprint centres. River level: GloFAS v4 flow against each river point's own 2, 5 and 10-year levels (fitted by Omkar). Depth on a 30 m DEM is rough: read it as shallow, waist deep or deeper, not to the centimetre.</div>`;

export async function setupDepth(A, ui) {
  const { meta, mask, nx, ny, res, H, world, T, camera, layers } = A;
  const IX = await fetchJSON(`overview/twin/${A.slug}/index.json`).catch(() => null);
  if (!IX || !IX.dates || !IX.dates.length) return { on() {
      ui.side.innerHTML = `<h3>Flood depth</h3><div class="tw-sub">No radar water maps for ${meta.name || A.slug} yet, so nothing is drawn here. Nalbari has them for June and July 2022: <a href="district.html?d=nalbari&look=depth">open Nalbari</a>.</div>${SRC}`; }, off() {} };

  // ---- drape: observed depth (DEM grid) + flow arrows on a finer canvas
  const S = innerWidth < 900 ? 1 : Math.min(1.6, 3600 / Math.max(nx, ny)), CW = Math.round(nx * S), CH = Math.round(ny * S);
  const small = document.createElement('canvas'); small.width = nx; small.height = ny; const sx = small.getContext('2d'), img = sx.createImageData(nx, ny);
  const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH; const cx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  const grp = new THREE.Group(); for (const c of T.chunks) { const m = new THREE.Mesh(c.geo, mat); m.renderOrder = 6; grp.add(m); } grp.visible = false; world.add(grp);
  const toC = (x, y) => [x / res * S, (H - y) / res * S];
  // river tags sit at each river's biggest river point (low-ground centre)
  const LG = await ui.lowground().catch(() => null), DD = await fetchJSON(`overview/tour/dd/${A.slug}.json`).catch(() => null);
  const kx = 111320 * Math.cos(meta.latc * Math.PI / 180), riverAt = new Map();
  if (LG && DD) for (const [c, at] of LG.centre) { const r = (DD.cells[c] || {}).river; if (!r) continue; const o = riverAt.get(r); if (!o || at[2] > o[2]) riverAt.set(r, at); }

  let cur = IX.dates.reduce((a, b) => b.flood_km2 > a.flood_km2 ? b : a), U = null, calls = [];
  async function load(row) {
    ui.status(`flood depth: ${row.date}…`); U = await fetchBytes(`overview/twin/${A.slug}/${row.date}.u8`); ui.status('');
    const d8 = img.data; d8.fill(0); const best = [];
    for (let k = 0; k < nx * ny; k++) { const v = U[k]; if (v < 2 || (mask && !mask[k])) continue;
      if (v === 2) { d8.set([58, 82, 108, 215], k * 4); continue; }
      const d = (v - 3) * 0.05, [r, g, b] = ramp(Math.min(d, DMAX)); d8.set([r, g, b, 205], k * 4); if (d > 0.5 && (k & 3) === 0) best.push([d, k]); }
    sx.putImageData(img, 0, 0);
    best.sort((a, b) => b[0] - a[0]); calls = []; const spots = [];
    for (const [d, k] of best) { const x = (k % nx + .5) * res, y = H - (Math.floor(k / nx) + .5) * res;
      if (spots.some(s => Math.hypot(s[0] - x, s[1] - y) < 3000)) continue; spots.push([x, y]); calls.push({ x, y, t: `Depth ${d.toFixed(1)} m` }); if (spots.length >= 4) break; }
    for (const [r, v] of row.rivers.filter(t => t[1] > 0)) { const at = riverAt.get(r); if (at) calls.push({ x: (at[0] - meta.bbox[0]) * kx, y: (at[1] - meta.bbox[1]) * 110574, t: `${r} · ${CN[v]} level` }); }
    paint(); drawCalls(); panel(); }
  function paint() {
    cx.clearRect(0, 0, CW, CH); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high'; cx.drawImage(small, 0, 0, CW, CH);
    // flow arrows along OSM waterways (lines are drawn downstream), only where this pass saw water within 300 m
    const step = 2400, len = 700, ah = 230, wetNear = (x, y) => { const i0 = Math.floor(x / res), j0 = Math.floor((H - y) / res);
      for (let dj = -10; dj <= 10; dj += 2) for (let di = -10; di <= 10; di += 2) { const i = i0 + di, j = j0 + dj; if (i >= 0 && j >= 0 && i < nx && j < ny && U[j * nx + i] >= 3) return true; } return false; };
    cx.strokeStyle = cx.fillStyle = 'rgba(18,40,72,.9)'; cx.lineWidth = Math.max(2, 3.4 * S); cx.lineCap = 'round';
    for (const r of (layers && layers.waterways) || []) { const p = r.p; let L = 0; for (let k = 0; k + 3 < p.length; k += 2) L += Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]); if (L < 2500) continue;
      let next = step * 0.6, a = 0;
      for (let k = 0; k + 3 < p.length; k += 2) { const x0 = p[k], y0 = p[k + 1], dx = p[k + 2] - x0, dy = p[k + 3] - y0, d = Math.hypot(dx, dy); if (!d) continue;
        while (next <= a + d && next + len <= L) { const t = (next - a) / d, x = x0 + dx * t, y = y0 + dy * t; next += step; if (!wetNear(x, y)) continue;
          const ux = dx / d, uy = dy / d, [ax, ay] = toC(x - ux * len / 2, y - uy * len / 2), [bx, by] = toC(x + ux * len / 2, y + uy * len / 2), hs = ah / res * S, px = -uy, py = ux;
          cx.beginPath(); cx.moveTo(ax, ay); cx.lineTo(bx, by); cx.stroke();
          const [hx, hy] = toC(x + ux * (len / 2 - ah), y + uy * (len / 2 - ah));
          cx.beginPath(); cx.moveTo(bx, by); cx.lineTo(hx + px * hs * 0.55, hy - py * hs * 0.55); cx.lineTo(hx - px * hs * 0.55, hy + py * hs * 0.55); cx.closePath(); cx.fill(); }
        a += d; } }
    tex.needsUpdate = true; }

  // ---- callouts: white tags with a leader line; a tag that would cover another is skipped for that frame
  const box = document.createElement('div'); box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9;display:none'; document.body.appendChild(box);
  const v3 = new THREE.Vector3(); let raf = 0, els = [];
  function drawCalls() { box.innerHTML = ''; els = calls.map(c => { const e = document.createElement('div');
    e.style.cssText = 'position:absolute;transform:translate(-50%,calc(-100% - 26px));background:#fff;color:#1d2833;border:1px solid #9aa7b4;border-radius:4px;padding:3px 7px;font:600 12px system-ui;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.25)';
    e.innerHTML = `${c.t}<i style="position:absolute;left:50%;top:100%;width:1.5px;height:26px;background:#1d2833;opacity:.75"></i>`; box.appendChild(e); return e; }); }
  function tick() { raf = requestAnimationFrame(tick); const ex = world.scale.y, placed = [];
    calls.forEach((c, k) => { const e = els[k]; if (!e) return; v3.set(c.x, A.zAt(c.x, c.y) * ex + 4, -c.y).project(camera);
      const X = (v3.x + 1) * innerWidth / 2, Y = (1 - v3.y) * innerHeight / 2, w = e.offsetWidth || 120, b = [X - w / 2, Y - 50, X + w / 2, Y];
      const on = v3.z < 1 && Math.abs(v3.x) < 1 && Math.abs(v3.y) < 1 && !placed.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
      e.style.visibility = on ? '' : 'hidden'; if (on) { placed.push(b); e.style.left = `${X}px`; e.style.top = `${Y}px`; } }); }

  function panel() {
    const r = cur, L = n => n == null ? '-' : Math.round(n).toLocaleString('en-IN'), mx = Math.max(...IX.dates.map(x => x.flood_km2), 1);
    ui.side.innerHTML = `<h3>Flood depth: seen from space</h3><div class="tw-sub">Water on each Sentinel-1 radar pass, ${IX.year}. Pick a date.</div>
      <div style="display:flex;align-items:flex-end;gap:2px;height:46px;margin:8px 0 2px">${IX.dates.map(x => `<button data-d="${x.date}" title="${fmtD(x.date)}: ${x.flood_km2} km²" style="flex:1;height:${Math.max(8, x.flood_km2 / mx * 100)}%;padding:0;border:0;border-radius:2px;cursor:pointer;background:${x.date === r.date ? '#e8eef5' : CC[x.max_class]}"></button>`).join('')}</div>
      <div style="display:flex;justify-content:space-between;color:#8496a8;font-size:10.5px"><span>${fmtD(IX.dates[0].date)}</span><span>bar colour = highest river level that day</span><span>${fmtD(IX.dates[IX.dates.length - 1].date)}</span></div>
      <div class="tw-k">${fmtD(r.date)} ${IX.year} · ${r.orbit} pass</div>
      <div class="tw-row"><span>Water on land</span><b>${r.flood_km2} km²</b></div><div class="tw-row"><span>Deeper than 1 m</span><b>${r.deep_km2} km²</b></div>
      <div class="tw-row"><span>People where water is over 30 cm</span><b>${L(r.people)}</b></div><div class="tw-row"><span>Buildings in water over 30 cm</span><b>${L(r.buildings)}</b></div>
      <div class="tw-row"><span>Share of the district the radar can judge</span><b>${Math.round(r.seen_frac * 100)} %</b></div>
      ${r.rivers.length ? `<div class="tw-k">River level that day (GloFAS)</div>` + r.rivers.map(([n, v]) => `<div class="tw-row"><span>${n}</span><b style="color:${CC[v]}">${CN[v]}</b></div>`).join('') : ''}
      <div class="tw-note">Radar misses water under trees and between houses, and only judges low ground, so these counts are a floor, not the full flood.</div>${SRC}`;
    ui.side.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { cur = IX.dates.find(x => x.date === b.dataset.d); load(cur); });
    ui.legend.innerHTML = `<div style="margin-bottom:4px">Flood depth (m), Sentinel-1 + FwDET</div><div style="height:10px;border-radius:2px;background:${GRAD}"></div>
      <div style="display:flex;justify-content:space-between;font-weight:500;margin-top:2px"><span>0</span><span>1</span><span>2</span><span>3+</span></div>
      <div style="display:flex;gap:12px;margin-top:6px;font-weight:500"><span><b style="color:#12284a">⟶</b> Flow (OSM)</span><span><i style="display:inline-block;width:12px;height:8px;background:rgb(58,82,108);vertical-align:0"></i> Permanent water</span></div>`; }

  let fwWas = null;
  return {
    async on() { const fw = window.__ald && window.__ald.FW; if (fw) { const cb = document.querySelector('#aldOn'); fwWas = cb ? cb.checked : true; fw.show(false); }
      grp.visible = true; box.style.display = ''; if (!U) await load(cur); else { drawCalls(); panel(); } tick(); },
    off() { grp.visible = false; cancelAnimationFrame(raf); box.style.display = 'none'; const fw = window.__ald && window.__ald.FW; if (fw && fwWas) fw.show(true); },
  };
}
