// Flood water for a district's 3D model, shared by the alert view (alerts3d.js) and the guided deep dive (deepdive.js):
// - depth field DEP on the low-ground raster (overview/lowground/<slug>.u16, ~90 m): how far the ground sits above its river cell's
//   surface (0 at river level .. 3.5 m), faded out with distance from the mapped channels (full <= 250 m, none past 1.8 km), so
//   water hugs the rivers instead of filling the 3 km low-ground circle;
// - setDay(clsOfCell): wet where the cell's river is at or above its 2-year level -> depth (m) on a 60 m grid that (a) darkens
//   building walls below the waterline (buildings.js BU flood hook) and (b) feeds the flood engine's own silt-brown water surface;
// - river glow lines (OSM waterways) coloured by forecast class: 2-yr yellow, 5-yr orange, 10-yr red (same palette as the tour).
// Model / forecast impact, not a measured flood map.
import * as THREE from 'three';
import { BU } from './buildings.js?v=31';

export const CLASS_COL = [[120, 170, 215], [255, 212, 59], [255, 146, 43], [250, 82, 82]];
export const CLASS_TXT = ['below its 2-year level', 'above its 2-year level', 'above its 5-year level', 'above its 10-year level'];

// A = window.__app; G = lowground index entry {bbox, w, h, px_m}; LAB = Uint16Array cell id per pixel; levelOf(cellId) = river
// surface (m) or null; waterways = layers.json waterways [{p:[x,y,...]}]
export function floodWater({ A, G, LAB, levelOf, waterways, glow = true, depthScale = 2.6 }) {
  const { meta, zAt, world, T } = A;
  const kx = 111320 * Math.cos(meta.latc * Math.PI / 180), ky = 110574, [b0, b1] = meta.bbox, [w, s, e, n] = G.bbox;
  const toXY = (lon, lat) => [(lon - b0) * kx, (lat - b1) * ky];
  const gidx = (x, y) => { const lon = b0 + x / kx, lat = b1 + y / ky, c = Math.floor((lon - w) / (e - w) * G.w), r = Math.floor((n - lat) / (n - s) * G.h); return c < 0 || r < 0 || c >= G.w || r >= G.h ? -1 : r * G.w + c; };
  const cellAtXY = (x, y) => { const q = gidx(x, y); return q < 0 ? 0 : LAB[q]; };
  // ---- depth proxy per low-ground pixel
  const DEP = new Float32Array(LAB.length), FD = new Float32Array(LAB.length);   // FD: channel-distance factor 0..1
  for (let p = 0; p < LAB.length; p++) { const c = LAB[p]; if (!c) continue; const lv = levelOf(c); if (lv == null) { DEP[p] = 0.5; continue; }
    const col = p % G.w, row = Math.floor(p / G.w), [x, y] = toXY(w + (col + .5) / G.w * (e - w), n - (row + .5) / G.h * (n - s)); DEP[p] = Math.min(1, Math.max(0, 1 - (zAt(x, y) - lv) / 3.5)); }
  { // chamfer distance to the mapped channels on the low-ground grid
    const rc_ = document.createElement('canvas'); rc_.width = G.w; rc_.height = G.h; const rx_ = rc_.getContext('2d'); rx_.strokeStyle = '#fff'; rx_.lineWidth = 2;
    for (const r of waterways || []) { const p = r.p; rx_.beginPath(); for (let i = 0; i < p.length; i += 2) { const lon = b0 + p[i] / kx, lat = b1 + p[i + 1] / ky, X = (lon - w) / (e - w) * G.w, Y = (n - lat) / (n - s) * G.h; i ? rx_.lineTo(X, Y) : rx_.moveTo(X, Y); } rx_.stroke(); }
    const m = rx_.getImageData(0, 0, G.w, G.h).data, Dd = new Float32Array(G.w * G.h).fill(1e9), px_m = G.px_m || 90, a2 = Math.SQRT2;
    for (let p = 0; p < Dd.length; p++) if (m[p * 4 + 3] > 40) Dd[p] = 0;
    for (let r = 0; r < G.h; r++) for (let c = 0; c < G.w; c++) { const p = r * G.w + c; let v = Dd[p];
      if (c > 0) v = Math.min(v, Dd[p - 1] + 1); if (r > 0) { v = Math.min(v, Dd[p - G.w] + 1); if (c > 0) v = Math.min(v, Dd[p - G.w - 1] + a2); if (c < G.w - 1) v = Math.min(v, Dd[p - G.w + 1] + a2); } Dd[p] = v; }
    for (let r = G.h - 1; r >= 0; r--) for (let c = G.w - 1; c >= 0; c--) { const p = r * G.w + c; let v = Dd[p];
      if (c < G.w - 1) v = Math.min(v, Dd[p + 1] + 1); if (r < G.h - 1) { v = Math.min(v, Dd[p + G.w] + 1); if (c < G.w - 1) v = Math.min(v, Dd[p + G.w + 1] + a2); if (c > 0) v = Math.min(v, Dd[p + G.w - 1] + a2); } Dd[p] = v; }
    for (let p = 0; p < DEP.length; p++) if (LAB[p]) { const dm = Dd[p] * px_m, f = dm <= 250 ? 1 : dm >= 1800 ? 0 : 1 - (dm - 250) / 1550; FD[p] = f * f * (3 - 2 * f); DEP[p] *= FD[p]; } }

  // ---- depth (m) on a 60 m district grid -> building walls + the engine's water surface
  const WR = 60, TW = Math.ceil(meta.width_m / WR), TH = Math.ceil(meta.height_m / WR), wdat = new Float32Array(TW * TH), wgi = new Int32Array(TW * TH).fill(-1);
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) { const q = gidx((i + .5) * WR, (j + .5) * WR); if (q >= 0 && LAB[q]) wgi[j * TW + i] = q; }
  const wtex = new THREE.DataTexture(wdat, TW, TH, THREE.RedFormat, THREE.FloatType); wtex.magFilter = wtex.minFilter = THREE.NearestFilter;
  const wetAt = (x, y) => { const i = Math.floor(x / WR), j = Math.floor(y / WR); return i < 0 || j < 0 || i >= TW || j >= TH ? 0 : wdat[j * TW + i]; };
  const SIM = A.sim, WM = A.waterMat, WMESH = A.waterMesh; let sdat = null, stex = null, sIdx = null, snx = 0, sny = 0;
  if (SIM && WM && WMESH) { snx = SIM.nx; sny = SIM.ny; const uv = WM.uniforms.uSimUV.value;
    sdat = new Float32Array(snx * sny * 4); sIdx = new Int32Array(snx * sny).fill(-1);
    for (let j = 0; j < sny; j++) for (let i = 0; i < snx; i++) { const x = ((i + .5) / snx / uv.x) * meta.width_m, y = (((j + .5) / sny - uv.w) / uv.y) * meta.height_m;
      const ti = Math.floor(x / WR), tj = Math.floor(y / WR); if (ti >= 0 && tj >= 0 && ti < TW && tj < TH) sIdx[j * snx + i] = tj * TW + ti; }
    stex = new THREE.DataTexture(sdat, snx, sny, THREE.RGBAFormat, THREE.FloatType); stex.magFilter = stex.minFilter = THREE.NearestFilter; }
  let on = true;
  function pushWater() {
    BU.uState.value = wtex; BU.uSimOn.value = on ? 1 : 0; BU.uSimUV.value.set(meta.width_m / (TW * WR), meta.height_m / (TH * WR), 0, 0);
    if (A.AG && A.AG.state) A.AG.state.wet = on ? wetAt : null;
    if (!stex) return; const tmp = new Float32Array(snx * sny);
    for (let t = 0; t < tmp.length; t++) { const q = sIdx[t]; tmp[t] = q < 0 ? 0 : wdat[q]; }
    for (let j = 0; j < sny; j++) for (let i = 0; i < snx; i++) { let a = 0, c = 0;   // 3x3 soften: no 60 m steps in the surface
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const jj = j + dj, ii = i + di; if (jj < 0 || ii < 0 || jj >= sny || ii >= snx) continue; a += tmp[jj * snx + ii]; c++; }
      sdat[(j * snx + i) * 4] = tmp[j * snx + i] > 0 ? a / c : 0; }
    stex.needsUpdate = true; WM.uniforms.uState.value = stex; if (WM.uniforms.uMud) WM.uniforms.uMud.value = 1; WMESH.visible = on; }

  // ---- river glow drape (canvas over the terrain chunks)
  const CW = 2048, CH = Math.round(CW * G.h / G.w), cv = document.createElement('canvas'); cv.width = CW; cv.height = CH; const cx = cv.getContext('2d');
  const px = (x, y) => [((b0 + x / kx) - w) / (e - w) * CW, (n - (b1 + y / ky)) / (n - s) * CH];
  const rseg = []; for (const r of waterways || []) { const p = r.p; for (let i = 0; i + 3 < p.length; i += 2) rseg.push([...px(p[i], p[i + 1]), ...px(p[i + 2], p[i + 3]), cellAtXY((p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2)]); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  const grp = new THREE.Group(); for (const c of T.chunks) { const mm = new THREE.Mesh(c.geo, mat); mm.renderOrder = 6; grp.add(mm); } grp.visible = glow; world.add(grp);
  const drawGlow = clsOf => { cx.clearRect(0, 0, CW, CH); const byC = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    for (const r of rseg) { const v = r[4] ? clsOf(r[4]) : 0; if (!v) continue; byC[v].moveTo(r[0], r[1]); byC[v].lineTo(r[2], r[3]); }
    cx.lineCap = 'round'; for (let v = 1; v < 4; v++) { const [R_, G_, B_] = CLASS_COL[v]; cx.shadowColor = `rgb(${R_},${G_},${B_})`; cx.shadowBlur = 8 + 4 * v; cx.strokeStyle = `rgb(${R_},${G_},${B_})`; cx.lineWidth = 2.5 + v; cx.stroke(byC[v]); }
    cx.shadowBlur = 0; tex.needsUpdate = true; };

  // clsOf(cellId) -> 0..3 for the day shown; depth grows a little with the class (2-yr x0.8, 5-yr x1, 10-yr x1.25)
  function setDay(clsOf) {
    const K = [0, 0.8, 1, 1.25];
    for (let t = 0; t < wgi.length; t++) { const q = wgi[t]; if (q < 0) { wdat[t] = 0; continue; } const v = clsOf(LAB[q]); wdat[t] = v > 0 && DEP[q] > 0.12 ? DEP[q] * depthScale * K[v] : 0; }
    wtex.needsUpdate = true; pushWater(); if (glow) drawGlow(clsOf); }
  const show = v => { on = v; grp.visible = v && glow; pushWater(); };
  return { DEP, FD, gidx, cellAtXY, toXY, wetAt, wdat, setDay, show, group: grp, canvas: cv, ctx: cx, tex, rseg, px, CW, CH };
}
