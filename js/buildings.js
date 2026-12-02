// Buildings: real footprint polygons (bldp.bin, v2) or bld.bin rectangles (v1), extruded and merged per chunk.
// Small houses / huts get pitched or hip tin / terracotta roofs; larger blocks flat roofs, some with water tanks.
// Heights are NOT exaggerated: the vertex shader undoes world.scale.y above each building's base.
import * as THREE from 'three';
import { GLSL_NOISE, freeOnUpload } from './util.js?v=8';

const lin = c => c.map(v => Math.pow(v, 2.2));
const WALL = [
  [[0.86, 0.82, 0.70], [0.92, 0.82, 0.52], [0.68, 0.80, 0.88], [0.92, 0.72, 0.70], [0.94, 0.93, 0.90], [0.72, 0.86, 0.68], [0.82, 0.78, 0.72],
   [0.95, 0.76, 0.60], [0.78, 0.74, 0.88], [0.62, 0.84, 0.80], [0.96, 0.88, 0.66], [0.88, 0.66, 0.74], [0.80, 0.88, 0.92]], // 0 house
  [[0.88, 0.85, 0.78], [0.82, 0.79, 0.73], [0.91, 0.89, 0.84], [0.87, 0.80, 0.66], [0.88, 0.79, 0.74], [0.78, 0.80, 0.80], [0.82, 0.84, 0.76], [0.92, 0.86, 0.74], [0.74, 0.74, 0.72]],   // 1 apartments
  [[0.82, 0.82, 0.80], [0.88, 0.86, 0.82], [0.76, 0.78, 0.80], [0.86, 0.82, 0.74]],   // 2 commercial
  [[0.72, 0.72, 0.70], [0.64, 0.66, 0.68], [0.76, 0.74, 0.70]],                       // 3 industrial
  [[0.92, 0.84, 0.62], [0.90, 0.90, 0.86], [0.86, 0.76, 0.60]],                       // 4 public
  [[0.96, 0.94, 0.90], [0.96, 0.72, 0.42]],                                           // 5 religious
  [[0.66, 0.55, 0.40], [0.58, 0.48, 0.36], [0.70, 0.62, 0.48]],                       // 6 hut / kutcha
  [[0.86, 0.87, 0.88], [0.80, 0.82, 0.84], [0.92, 0.92, 0.90]],                       // 7 storage tank / silo
].map(l => l.map(lin));
const PITCH = [[0.55, 0.60, 0.66], [0.70, 0.72, 0.74], [0.62, 0.33, 0.23], [0.30, 0.48, 0.38], [0.58, 0.24, 0.19], [0.50, 0.37, 0.29], [0.62, 0.66, 0.70]].map(lin);
const FLATR = [[0.66, 0.64, 0.60], [0.72, 0.70, 0.66], [0.58, 0.57, 0.55], [0.62, 0.60, 0.58]].map(lin);
const IND_ROOF = [[0.47, 0.55, 0.63], [0.66, 0.68, 0.70], [0.55, 0.58, 0.60]].map(lin);

class GB {   // growable geometry builder
  constructor() { this.n = 0; this.cap = 4096; this.alloc(); this.I = []; }
  alloc() { const o = this; const P = new Float32Array(o.cap * 3), N = new Int8Array(o.cap * 3), C = new Uint8Array(o.cap * 3), F = new Int16Array(o.cap * 4);
    if (o.P) { P.set(o.P); N.set(o.N); C.set(o.C); F.set(o.F); } Object.assign(o, { P, N, C, F }); }
  v(x, y, z, nx, ny, nz, c, u, h, kind, seed) {
    if (this.n >= this.cap) { this.cap *= 2; this.alloc(); }
    const k = this.n++; this.P[k * 3] = x; this.P[k * 3 + 1] = y; this.P[k * 3 + 2] = z;
    this.N[k * 3] = nx * 127; this.N[k * 3 + 1] = ny * 127; this.N[k * 3 + 2] = nz * 127;
    this.C[k * 3] = c[0] * 255; this.C[k * 3 + 1] = c[1] * 255; this.C[k * 3 + 2] = c[2] * 255;
    this.F[k * 4] = Math.round(u * 4) % 32000; this.F[k * 4 + 1] = Math.round(h * 4); this.F[k * 4 + 2] = kind; this.F[k * 4 + 3] = seed;
    return k;
  }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 3), 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(this.C.slice(0, n * 3), 3, true));
    g.setAttribute('aInfo', new THREE.BufferAttribute(this.F.slice(0, n * 4), 4));
    g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.I), 1) : new THREE.BufferAttribute(new Uint16Array(this.I), 1));
    g.computeBoundingSphere(); g.computeBoundingBox(); this.P = this.N = this.C = this.F = this.I = null; return freeOnUpload(g);
  }
}

// quad helper: 4 corners [x,y(up),z] in order around the face, normal computed
function quad(B, a, b, c, d, col, us, hs, kind, seed) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
  const i = B.v(...a, nx, ny, nz, col, us[0], hs[0], kind, seed), j = B.v(...b, nx, ny, nz, col, us[1], hs[1], kind, seed),
    k = B.v(...c, nx, ny, nz, col, us[2], hs[2], kind, seed), l = B.v(...d, nx, ny, nz, col, us[3], hs[3], kind, seed);
  B.I.push(i, j, k, i, k, l);
}
function tri(B, a, b, c, col, us, hs, kind, seed) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz) || 1;
  const i = B.v(...a, nx / L, ny / L, nz / L, col, us[0], hs[0], kind, seed), j = B.v(...b, nx / L, ny / L, nz / L, col, us[1], hs[1], kind, seed),
    k = B.v(...c, nx / L, ny / L, nz / L, col, us[2], hs[2], kind, seed);
  B.I.push(i, j, k);
}

// Storeys for apartment / commercial blocks whose height the package only guessed (untagged footprints: 12-24 m everywhere).
// Assam: mid-rise is a Guwahati thing; regional cities reach about 5 floors in their cores, district towns 3-4, the rest 2.
// Each town's reach fades with distance from its centre (OSM place point). Real OSM heights (> 24.5 m) are kept.
const TIER = { guwahati: [8, 3000, 9000], silchar: [5, 1000, 3500], dibrugarh: [5, 1000, 3500], jorhat: [5, 1000, 3500], nagaon: [5, 1000, 3500],
  tezpur: [5, 1000, 3500], tinsukia: [5, 1000, 3500] };
function storeyCap(towns) {
  const T = (towns || []).map(t => { const k = (t.n || '').toLowerCase().replace(/[^a-z]/g, '');
    return [t.x, t.y, ...(TIER[k] || (t.c === 'city' ? [4, 700, 2500] : [3, 400, 1800]))]; });
  return (x, y) => { let f = 2; for (const [tx, ty, mx, r0, fd] of T) { const d = Math.hypot(x - tx, y - ty); if (d > r0 + fd) continue;
    f = Math.max(f, 2 + (mx - 2) * Math.min(1, Math.max(0, 1 - (d - r0) / fd))); } return f; };
}

export function buildBuildings({ bld, bldp, zAt, W, H, chunkM, onWater, towns }) {
  const cap = storeyCap(towns);
  // parse footprints
  const items = [];
  if (bldp && bldp.length) {
    const N = bldp[0]; let p = 1;
    for (let k = 0; k < N && p < bldp.length; k++) { const h = bldp[p], type = bldp[p + 1] | 0, n = bldp[p + 2] | 0; items.push({ k, h, type, poly: bldp.subarray(p + 3, p + 3 + n * 2) }); p += 3 + n * 2; }
  } else if (bld) {
    for (let k = 0; k < bld.length / 6; k++) { const w = bld[k * 6 + 2], l = bld[k * 6 + 3], h = bld[k * 6 + 5], A = w * l;
      items.push({ k, h, type: A < 40 ? 6 : h >= 9 ? 1 : A > 600 ? 3 : 0, poly: null }); }
  }
  const nCx = Math.ceil(W / chunkM), nCy = Math.ceil(H / chunkM), builders = new Map();
  const getB = (x, y) => { const key = Math.min(nCy - 1, Math.max(0, Math.floor(y / chunkM))) * nCx + Math.min(nCx - 1, Math.max(0, Math.floor(x / chunkM)));
    let b = builders.get(key); if (!b) { builders.set(key, b = new GB()); b.far = new GB(); } return b; };
  let nPitched = 0, nFlat = 0;
  let dropped = 0;
  for (const it of items) {
    if (onWater) { const P = it.poly, k6 = it.k * 6;   // footprint centre on open water (river / beel): not drawn
      const cx = P ? P.reduce((a, v, i) => i % 2 ? a : a + v, 0) / (P.length / 2) : bld[k6], cy = P ? P.reduce((a, v, i) => i % 2 ? a + v : a, 0) / (P.length / 2) : bld[k6 + 1];
      if (onWater(cx, cy)) { dropped++; continue; } }
    const { k, type } = it, seed = (k * 2654435761 >>> 0) % 997, r = seed / 997;
    let h = Math.max(2.5, it.h || 3.5);
    if ((type === 1 || type === 2) && h <= 24.5 && it.poly) {                 // guessed height: storeys from the town it stands in
      const P = it.poly; let x = 0, y = 0; for (let q = 0; q < P.length; q += 2) { x += P[q]; y += P[q + 1]; } x /= P.length / 2; y /= P.length / 2;
      const fm = cap(x, y), lo = type === 1 ? 2 : 1, fl = Math.min(Math.max(lo, Math.round(fm)), lo + Math.floor(Math.pow((seed * 7 % 997) / 997, 1.3) * (fm - lo + 1)));
      h = fl * 3.15 + (type === 2 || type === 1 ? 0.6 : 0); }
    // rectangle (from bld.bin) for this building
    let rect = null;
    if (bld && k * 6 + 5 < bld.length) { const o = k * 6; rect = { cx: bld[o], cy: bld[o + 1], w: Math.max(bld[o + 2], 2), l: Math.max(bld[o + 3], 2), a: bld[o + 4] }; }
    let poly = it.poly;
    if (!poly && rect) { const c = Math.cos(rect.a), s = Math.sin(rect.a), hw = rect.w / 2, hl = rect.l / 2;
      poly = new Float32Array([rect.cx - c * hw + s * hl, rect.cy - s * hw - c * hl, rect.cx + c * hw + s * hl, rect.cy + s * hw - c * hl,
        rect.cx + c * hw - s * hl, rect.cy + s * hw + c * hl, rect.cx - c * hw - s * hl, rect.cy - s * hw + c * hl]); }
    if (!poly || poly.length < 6) continue;
    if (type === 7) {   // storage tank: 16-sided cylinder of the footprint's area at its centroid
      const m = poly.length / 2; let A = 0, X = 0, Y = 0;
      for (let a = 0, b = m - 1; a < m; b = a++) { A += poly[b * 2] * poly[a * 2 + 1] - poly[a * 2] * poly[b * 2 + 1]; X += poly[a * 2]; Y += poly[a * 2 + 1]; }
      const R = Math.sqrt(Math.abs(A / 2) / Math.PI) * 0.95; X /= m; Y /= m; poly = new Float32Array(32);
      for (let q = 0; q < 16; q++) { poly[q * 2] = X + R * Math.cos(q * Math.PI / 8); poly[q * 2 + 1] = Y + R * Math.sin(q * Math.PI / 8); }
    }
    const n = poly.length / 2;
    let area = 0, cx = 0, cy = 0; for (let a = 0, b = n - 1; a < n; b = a++) { area += poly[b * 2] * poly[a * 2 + 1] - poly[a * 2] * poly[b * 2 + 1]; cx += poly[a * 2]; cy += poly[a * 2 + 1]; }
    area /= 2; cx /= n; cy /= n;
    const ccw = area > 0; area = Math.abs(area);
    let zmin = Infinity, zsum = 0; for (let a = 0; a < n; a++) { const z = zAt(poly[a * 2], poly[a * 2 + 1]); zmin = Math.min(zmin, z); zsum += z; }
    zmin = Math.min(zmin, zAt(cx, cy));
    const base = zmin - 0.4, eave = Math.max(zsum / n, zmin) + h, B = getB(cx, cy);
    const pal = WALL[Math.min(type, 7)], j3 = [(seed * 7) % 11, (seed * 13) % 11, (seed * 17) % 11].map(q => 0.94 + 0.012 * q),
      wc = pal[(seed + (k >> 4)) % pal.length].map((v, c) => Math.min(1, v * j3[c] * (0.92 + 0.08 * ((seed >> 3) % 7) / 6)));
    const pitched = rect && (type === 6 || ((type === 0) && area < 160 && h <= 7.5) || (type === 5 && area < 80));
    const windowed = type !== 7 && (h >= 6.5 || type === 1 || type === 2 || type === 4);
    const wk = !windowed ? 0 : (type === 1 || type === 2) ? 6 : 1;
    // walls along the footprint (or the rectangle when pitched)
    let ring = poly, rn = n, rccw = ccw;
    if (pitched) { const c = Math.cos(rect.a), s = Math.sin(rect.a), hw = rect.w / 2, hl = rect.l / 2;
      ring = [rect.cx - c * hw + s * hl, rect.cy - s * hw - c * hl, rect.cx + c * hw + s * hl, rect.cy + s * hw - c * hl,
        rect.cx + c * hw - s * hl, rect.cy + s * hw + c * hl, rect.cx - c * hw - s * hl, rect.cy - s * hw + c * hl]; rn = 4; rccw = true; }
    // flat-roofed houses, apartments and shops: the walls run on 0.9 m above the roof as a parapet (inner face drawn too)
    const par = !pitched && type <= 2 && h >= 5 ? 0.9 : 0, ptop = eave + par;
    let u = 0;
    for (let a = 0; a < rn; a++) {
      const b = (a + 1) % rn, i0 = rccw ? a : b, i1 = rccw ? b : a;
      const x0 = ring[i0 * 2], y0 = ring[i0 * 2 + 1], x1 = ring[i1 * 2], y1 = ring[i1 * 2 + 1], L = Math.hypot(x1 - x0, y1 - y0);
      const eh = eave - base, th = ptop - base;
      quad(B, [x0, base, -y0], [x1, base, -y1], [x1, ptop, -y1], [x0, ptop, -y0], wc, [u, u + L, u + L, u], [0, 0, th, th], wk, seed);
      if (par) quad(B, [x1, eave, -y1], [x0, eave, -y0], [x0, ptop, -y0], [x1, ptop, -y1], wc.map(v => v * 0.8), [0, 0, 0, 0], [eh, eh, eh, eh], 5, seed);
      u += L;
    }
    const eh = eave - base;
    if (pitched) {
      nPitched++;
      const rc = type === 6 ? PITCH[[0, 1, 5, 0][seed % 4]] : PITCH[seed % PITCH.length];
      const c = Math.cos(rect.a), s = Math.sin(rect.a), oh = 0.35, hw = rect.w / 2 + oh, hl = rect.l / 2 + oh;
      const rise = Math.min(3.2, (rect.l / 2) * (type === 6 ? 0.45 : 0.5)), top = eave + rise, hip = r < 0.4 && rect.w > rect.l * 1.2;
      const P = (a, b, z) => [rect.cx + c * a - s * b, z, -(rect.cy + s * a + c * b)];
      const rx = hip ? hw - hl : hw;
      const e00 = P(-hw, -hl, eave - 0.15), e10 = P(hw, -hl, eave - 0.15), e11 = P(hw, hl, eave - 0.15), e01 = P(-hw, hl, eave - 0.15);
      const r0 = P(-rx, 0, top), r1 = P(rx, 0, top), kind = type === 6 || rc === PITCH[2] ? 4 : 3;
      const H0 = eh - 0.15, H1 = eh + rise;
      { const F = B.far, zm = eave + rise * 0.5, Hm = eh + rise * 0.5;
        quad(F, P(-hw, -hl, zm), P(hw, -hl, zm), P(hw, hl, zm), P(-hw, hl, zm), rc, [0, 0, 0, 0], [Hm, Hm, Hm, Hm], 5, seed); }
      quad(B, e00, e10, r1, r0, rc, [0, rect.w, rect.w, 0], [H0, H0, H1, H1], kind, seed);
      quad(B, e11, e01, r0, r1, rc, [0, rect.w, rect.w, 0], [H0, H0, H1, H1], kind, seed);
      if (hip) { tri(B, e10, e11, r1, rc, [0, rect.l, rect.l / 2], [H0, H0, H1], kind, seed); tri(B, e01, e00, r0, rc, [0, rect.l, rect.l / 2], [H0, H0, H1], kind, seed); }
      else { const g0 = P(-hw + oh, -hl + oh, eave), g1 = P(-hw + oh, hl - oh, eave), gt0 = P(-hw + oh, 0, top - 0.1);
        const g2 = P(hw - oh, hl - oh, eave), g3 = P(hw - oh, -hl + oh, eave), gt1 = P(hw - oh, 0, top - 0.1);
        tri(B, g1, g0, gt0, wc, [0, rect.l, rect.l / 2], [eh, eh, H1], 5, seed); tri(B, g3, g2, gt1, wc, [0, rect.l, rect.l / 2], [eh, eh, H1], 5, seed);
      }
    } else {
      nFlat++;
      const rc = type === 7 ? wc.map(v => v * 0.95) : type === 3 ? IND_ROOF[seed % IND_ROOF.length] : FLATR[seed % FLATR.length];
      const pts = []; for (let a = 0; a < n; a++) pts.push(new THREE.Vector2(poly[a * 2], poly[a * 2 + 1]));
      let tris; try { tris = THREE.ShapeUtils.triangulateShape(pts, []); } catch { tris = []; }
      const b0 = B.n;
      for (let a = 0; a < n; a++) B.v(poly[a * 2], eave, -poly[a * 2 + 1], 0, 1, 0, rc, poly[a * 2] - cx, eh, type === 3 ? 3 : 2, seed);
      for (const t of tris) B.I.push(b0 + t[0], b0 + t[1], b0 + t[2]);
      { const F = B.far, f0 = F.n;   // far LOD: roof, plus walls of tall blocks
        for (let a = 0; a < n; a++) F.v(poly[a * 2], eave, -poly[a * 2 + 1], 0, 1, 0, rc, 0, eh, 5, seed);
        for (const t of tris) F.I.push(f0 + t[0], f0 + t[1], f0 + t[2]);
        if (h >= 9) for (let a = 0; a < n; a++) { const b = (a + 1) % n, i0 = ccw ? a : b, i1 = ccw ? b : a;
          const x0 = poly[i0 * 2], y0 = poly[i0 * 2 + 1], x1 = poly[i1 * 2], y1 = poly[i1 * 2 + 1];
          quad(F, [x0, base, -y0], [x1, base, -y1], [x1, eave, -y1], [x0, eave, -y0], wc.map(v => v * 0.85), [0, 0, 0, 0], [0, 0, eh, eh], 5, seed); } }
      // parapet lip on blocks, water tank on many flat roofs (black Sintex tanks)
      const roofBox = (bx, by, bw, bd, bh, C) => { const p = (dx, dy, z) => [bx + dx, z, -(by + dy)], tz = eave;
        quad(B, p(-bw, -bd, tz), p(bw, -bd, tz), p(bw, -bd, tz + bh), p(-bw, -bd, tz + bh), C, [0, 0, 0, 0], [eh, eh, eh, eh], 5, seed);
        quad(B, p(bw, -bd, tz), p(bw, bd, tz), p(bw, bd, tz + bh), p(bw, -bd, tz + bh), C, [0, 0, 0, 0], [eh, eh, eh, eh], 5, seed);
        quad(B, p(bw, bd, tz), p(-bw, bd, tz), p(-bw, bd, tz + bh), p(bw, bd, tz + bh), C, [0, 0, 0, 0], [eh, eh, eh, eh], 5, seed);
        quad(B, p(-bw, bd, tz), p(-bw, -bd, tz), p(-bw, -bd, tz + bh), p(-bw, bd, tz + bh), C, [0, 0, 0, 0], [eh, eh, eh, eh], 5, seed);
        quad(B, p(-bw, -bd, tz + bh), p(bw, -bd, tz + bh), p(bw, bd, tz + bh), p(-bw, bd, tz + bh), C, [0, 0, 0, 0], [eh, eh, eh, eh], 5, seed); };
      const sq = Math.sqrt(area) * 0.28;
      if ((type === 0 || type === 1 || type === 2) && area > 60 && h >= 6 && r > 0.35) roofBox(cx + ((seed % 5) - 2) * sq * 0.3, cy - sq * 0.5, 1.3, 1.5, 2.4, wc.map(v => v * 0.9));   // stair cabin
      // Sintex-style water tanks: 1,000-2,000 litre cylinders, mostly black, on a low stand
      const tank = (bx, by, R, th, C) => { const p = (a, z) => [bx + R * Math.cos(a), z, -(by + R * Math.sin(a))], z0 = eave, z1 = z0 + th, top = [];   // 6-sided: reads round at roof distance, half the triangles
        for (let q = 0; q < 6; q++) { const a0 = q * Math.PI / 3, a1 = a0 + Math.PI / 3; quad(B, p(a0, z0), p(a1, z0), p(a1, z1), p(a0, z1), C, [0, 0, 0, 0], [eh, eh, eh, eh], 5, seed); top.push(p(a0, z1 + 0.06)); }
        for (let q = 1; q < 5; q++) tri(B, top[0], top[q + 1], top[q], C.map(v => v * 1.15), [0, 0, 0], [eh, eh, eh], 5, seed); };
      if ((type === 0 || type === 1) && area > 35 && area < 1500 && r < 0.7) {
        const nt = area > 220 ? 2 : 1, TC = [[0.07, 0.07, 0.08], [0.07, 0.07, 0.08], [0.07, 0.07, 0.08], [0.12, 0.26, 0.52], [0.86, 0.86, 0.82]][(seed >> 4) % 5].map(v => v * v);
        for (let q = 0; q < nt; q++) tank(cx + (((seed >> (q * 3)) % 7) - 3) / 3 * sq, cy + (((seed >> (q * 3 + 2)) % 7) - 3) / 3 * sq, 0.55, 1.4, TC);
      }
      if (false) {
        const tw = 0.7, th = 1.3, tx = cx + (r - 0.3) * 2, ty = cy + ((seed >> 2) % 5 - 2) * 0.6, tz = eave;
        const C = [0.08, 0.08, 0.09].map(v => v * v);
        const p = (dx, dy, z) => [tx + dx, z, -(ty + dy)];
        quad(B, p(-tw, -tw, tz), p(tw, -tw, tz), p(tw, -tw, tz + th), p(-tw, -tw, tz + th), C, [0, 0, 0, 0], [eh, eh, eh, eh], 5, seed);
        quad(B, p(tw, -tw, tz), p(tw, tw, tz), p(tw, tw, tz + th), p(tw, -tw, tz + th), C, [0, 0, 0, 0], [eh, eh, eh, eh], 5, seed);
        quad(B, p(tw, tw, tz), p(-tw, tw, tz), p(-tw, tw, tz + th), p(tw, tw, tz + th), C, [0, 0, 0, 0], [eh, eh, eh, eh], 5, seed);
        quad(B, p(-tw, tw, tz), p(-tw, -tw, tz), p(-tw, -tw, tz + th), p(-tw, tw, tz + th), C, [0, 0, 0, 0], [eh, eh, eh, eh], 5, seed);
        quad(B, p(-tw, -tw, tz + th), p(tw, -tw, tz + th), p(tw, tw, tz + th), p(-tw, tw, tz + th), C, [0, 0, 0, 0], [eh, eh, eh, eh], 5, seed);
      }
    }
  }
  const material = buildingMaterial(), depth = buildingDepthMaterial();
  const group = new THREE.Group(); group.name = 'buildings';
  const lods = [];
  for (const B of builders.values()) { if (!B.n) continue;
    const m = new THREE.Mesh(B.geometry(), material); m.castShadow = true; m.receiveShadow = true; m.customDepthMaterial = depth; m.matrixAutoUpdate = false; group.add(m);
    const f = B.far.n ? new THREE.Mesh(B.far.geometry(), material) : null; if (f) { f.matrixAutoUpdate = false; f.visible = false; group.add(f); }
    lods.push({ m, f, c: m.geometry.boundingSphere.center, r: m.geometry.boundingSphere.radius, far: false }); }
  // near chunks: full models; far chunks: roofs (+ tall block walls) only
  // beyond hideM chunks are dropped: a house is under a pixel there and the ground texture already shows the town
  const lod = (cam, ex, nearM = 2500, hideM = 15000) => { for (const L of lods) {
    const d = Math.hypot(L.c.x - cam.position.x, L.c.y * ex - cam.position.y, L.c.z - cam.position.z) - L.r;
    const far = d > nearM && !!L.f, gone = d > hideM; if (far !== L.far || gone !== L.gone) { L.far = far; L.gone = gone; L.m.visible = !far && !gone; if (L.f) L.f.visible = far && !gone; } } };
  group.userData = { material, depth, count: items.length, nPitched, nFlat, lod, source: bldp ? 'bldp.bin footprints (v2)' : 'bld.bin rectangles (v1)' };
  return group;
}

const VS_FIX = `attribute vec4 aInfo; uniform float uExag; varying vec4 vInfo; varying vec3 vLoc;\n`;
const VS_BODY = `vInfo = aInfo; vLoc = transformed; transformed.y -= (aInfo.y*0.25)*(1.0 - 1.0/uExag);`;
export const BU = { uSimUV: { value: new THREE.Vector4(1, 1, 0, 0) }, uExag: { value: 1.5 }, uMask: { value: null }, uWH: { value: new THREE.Vector2() }, uGrid: { value: new THREE.Vector2() }, uRes: { value: 30 }, uCrop: { value: 1 },
  uHL: { value: new THREE.Vector4(-1, -1, 0, 0) }, uNight: { value: 0 }, uClay: { value: 0 } };
const CROP = `if ((uCrop > 0.5 || (uCrop > 0.25 && distance(vLoc.xz, cameraPosition.xz) > 3000.0)) && texelFetch(uMask, ivec2(clamp(floor(vec2(vLoc.x, uWH.y + vLoc.z)/uRes), vec2(0), uGrid-1.0)), 0).r == 0.0) discard;`;
const FS_HEAD = `uniform float uNight; uniform float uClay; uniform sampler2D uState; uniform vec4 uSimUV; uniform float uSimOn; uniform sampler2D uMask; uniform vec2 uWH; uniform vec2 uGrid; uniform float uRes; uniform float uCrop; varying vec4 vInfo; varying vec3 vLoc;\n`;

function buildingMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, envMapIntensity: 0.6 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, BU);
    sh.vertexShader = VS_FIX + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VS_BODY);
    sh.fragmentShader = FS_HEAD + GLSL_NOISE + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + CROP)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float bu = vInfo.x*0.25, bh = vInfo.y*0.25; int kind = int(vInfo.z + 0.5);
        float fwu = max(fwidth(bu), 1e-3), fade = 1.0 - smoothstep(0.25, 0.9, fwu);
        float sRough = 0.85, sMetal = 0.0; vec3 winGlow = vec3(0.0);
        if (kind <= 1 || kind == 6) {   // walls: Indian facade at real proportions: windows with frames, grills and chajjas, balconies, shops + signboards at street level
          float sd = vInfo.w, r1 = h21(vec2(sd, 3.1)), r2 = h21(vec2(sd, 7.7)), r3 = h21(vec2(sd, 11.3));
          float fh = 3.0 + 0.35*r1, gf = kind == 6 ? 3.7 : 0.0;              // floor height; tall shop floor at street level
          float bayW = (kind == 0 ? 3.8 : 3.0) + 1.1*r2, winW = mix(0.95, 1.55, r3), winH = 1.35, sill = 0.9;
          float hb = bh - gf, fl = floor(max(hb, 0.0)/fh), fy = fract(max(hb, 0.0)/fh)*fh;
          float bi = floor(bu/bayW), bx = (fract(bu/bayW) - 0.5)*bayW, ax = abs(bx);
          float cr = h21(vec2(bi, fl) + sd*1.37), col = h21(vec2(bi, sd*0.71));
          float fwF = max(fwu, max(fwidth(bh), 1e-3)), fine = 1.0 - smoothstep(0.03, 0.09, fwF);   // sub-metre detail fades out early
          vec3 wall = diffuseColor.rgb;
          // plaster: blotchy repaint patches, darker plinth, monsoon streaks under every sill and sunshade
          wall *= 0.93 + 0.10*vnoise(vec2(bu, bh)/2.7 + sd) - 0.05*vnoise(vec2(bu, bh)/0.9 + sd*3.0)*fade;
          wall *= 1.0 - 0.28*(1.0 - smoothstep(0.35, 0.5, bh));
          float below = hb > 0.0 ? clamp((sill - fy)/1.6, 0.0, 1.0) : 0.0;
          wall *= 1.0 - 0.22*below*step(ax, winW*0.55)*vnoise(vec2(bu*3.0, bh*0.4 + sd))*fade;
          wall *= 1.0 - 0.12*vnoise(vec2(bu*0.6, bh*0.05 + sd))*smoothstep(0.0, 6.0, bh)*fade;
          vec3 c = wall; float glassM = 0.0;
          bool upper = hb > 0.25 && (kind != 0 || bh < 7.5);
          bool balc = kind != 0 && col > 0.62 && hb > 0.0;                    // stacked balconies in some bays
          float slab = 1.0 - smoothstep(0.0, 0.14, fy);                       // projecting floor slab edge
          if (upper) {
            if (balc) {                                                       // recessed balcony: door + railing + slab
              float bw = bayW*0.42, inB = step(ax, bw);
              float door = step(abs(bx - bw*0.35), 0.48)*step(0.12, fy)*step(fy, 2.25);
              vec3 recess = wall*0.52;
              c = mix(c, recess, inB*step(0.12, fy)*fade);
              c = mix(c, mix(vec3(0.07,0.06,0.05), vec3(0.32,0.20,0.10), step(0.5, cr)), door*fade);
              float rail = step(abs(fy - 1.0), 0.04) + step(0.82, fract(bx/0.14))*step(0.15, fy)*step(fy, 1.0);
              c = mix(c, mix(vec3(0.12), vec3(0.82,0.80,0.74), step(0.6, col)), clamp(rail, 0.0, 1.0)*inB*fine);
              if (cr > 0.8) c = mix(c, vec3(0.75,0.25,0.30) + 0.2*vec3(h21(vec2(bi, fl+9.0))), step(fy, 0.95)*step(0.2, fy)*inB*step(fract(bx*1.3), 0.4)*fine*0.8);  // laundry
            } else {
              float inW = step(ax, winW*0.5)*step(sill, fy)*step(fy, sill + winH);
              float frame = inW*(1.0 - step(ax, winW*0.5 - 0.07)*step(sill + 0.07, fy)*step(fy, sill + winH - 0.07));
              float shut = step(cr, 0.10), curt = step(0.72, cr);
              vec3 glass = mix(vec3(0.05,0.065,0.08), vec3(0.20,0.25,0.30), smoothstep(sill, sill + winH, fy)*0.7 + 0.25*h21(vec2(bi, fl) + sd));
              glass = mix(glass, mix(vec3(0.55,0.30,0.20), vec3(0.75,0.68,0.45), h21(vec2(fl, bi) + sd))*0.55, curt*0.85);
              glass = mix(glass, mix(vec3(0.30,0.20,0.12), vec3(0.20,0.36,0.32), step(0.5, r1)), shut);
              float grill = step(0.80, fract(bx/0.13))*fine*0.75;
              vec3 fr = mix(vec3(0.86,0.85,0.80), vec3(0.20,0.36,0.40), step(0.55, r2));
              c = mix(c, glass, inW*fade); glassM = inW*(1.0 - shut)*fade;
              c = mix(c, vec3(0.10), grill*inW*(1.0 - shut));
              c = mix(c, fr, frame*fine);
              // chajja: concrete sunshade over the window and its shadow on the glass
              float ch = step(ax, winW*0.5 + 0.25)*step(sill + winH + 0.05, fy)*step(fy, sill + winH + 0.2);
              c = mix(c, wall*1.12 + 0.03, ch*fine);
              c *= 1.0 - 0.45*inW*smoothstep(sill + winH - 0.45, sill + winH, fy)*fade;
              c *= 1.0 - 0.25*step(ax, winW*0.5 + 0.25)*smoothstep(sill + winH + 0.5, sill + winH + 0.2, fy)*step(sill + winH + 0.2, fy)*fine;
            }
            c = mix(c, wall*1.10 + 0.02, slab*fine*0.8);
            c *= 1.0 - 0.18*smoothstep(0.14, 0.40, fy)*(1.0 - smoothstep(0.40, 0.6, fy))*fine;   // shadow under the slab
          } else if (kind == 6 && bh < gf) {                                  // street level: shops
            float sw = bayW*0.46, inS = step(ax, sw);
            float open = step(0.5, cr);
            if (bh > 2.75 && bh < 3.45) {                                     // signboard
              vec3 sc = vec3(h21(vec2(bi, 1.0) + sd), h21(vec2(bi, 2.0) + sd), h21(vec2(bi, 3.0) + sd));
              sc = mix(vec3(0.85,0.12,0.10), sc, 0.55); sc = cr > 0.75 ? vec3(0.95,0.85,0.20) : cr < 0.2 ? vec3(0.10,0.30,0.70) : sc;
              // lettering: one line of glyph cells (0.16 m), words of 3-8 letters, each glyph a few random strokes
              float gx = bu/0.16, word = step(0.18, h21(vec2(floor(gx/5.0), bi + sd)));
              float gl = step(0.25, h21(vec2(floor(gx), bi + sd*0.37)))*word;
              vec2 sub = vec2(floor(fract(gx)*3.0), floor((bh - 2.98)/0.09));
              float stroke = step(0.45, h21(sub + vec2(floor(gx)*3.1, bi*1.7 + sd)))*step(0.12, fract(gx))*step(fract(gx), 0.88);
              float txt = gl*stroke*step(2.98, bh)*step(bh, 3.25)*fine;
              c = mix(c, mix(sc, vec3(0.97), txt), inS*fade);
            } else if (bh < 2.75) {
              vec3 shutter = vec3(0.42,0.44,0.46)*(0.9 + 0.1*sin(bh*6.2831/0.09)*fine);
              shutter = mix(shutter, vec3(0.22,0.33,0.45), step(0.8, col));
              // open shop: dark interior, lit shelves with goods in soft colour patches, a counter in front
              float shelf = step(0.82, fract(bh/0.55))*step(0.6, bh)*step(bh, 2.5);
              vec3 goods = mix(vec3(0.45,0.20,0.12), vec3(0.75,0.62,0.30), vnoise(vec2(bu*1.8, bh*2.2) + sd*5.0));
              goods = mix(goods, vec3(0.20,0.35,0.55), smoothstep(0.6, 0.8, vnoise(vec2(bu*1.1, bh*1.3) + sd)));
              vec3 shop = mix(vec3(0.06,0.05,0.04), goods*0.75, smoothstep(0.55, 1.2, bh)*(1.0 - smoothstep(2.2, 2.7, bh))*0.85);
              shop = mix(shop, vec3(0.60,0.55,0.45), shelf*fine);
              shop = mix(shop, vec3(0.32,0.24,0.16), step(bh, 0.95));
              c = mix(c, open > 0.5 ? shop : shutter, inS*step(0.12, bh)*fade);
              glassM = 0.0;
            }
            c *= 1.0 - 0.3*smoothstep(gf - 0.5, gf, bh)*step(bh, gf);       // shade under the first-floor slab
          }
          diffuseColor.rgb = mix(wall*0.9, c, max(fade, 0.0)) ;
          diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(0.0, 2.2, bh));
          if (glassM > 0.5) sRough = 0.18;
          // night: some windows lit, warm tungsten or cool tube light; open shops glow
          float on = step(0.52, h21(vec2(bi, fl) + sd*1.7));
          vec3 lamp = mix(vec3(1.0, 0.72, 0.38), vec3(0.85, 0.92, 1.0), step(0.7, h21(vec2(fl, sd))));
          winGlow = lamp * glassM * on * uNight * 2.0;
          if (kind == 6 && bh < 2.75 && cr >= 0.5) winGlow += vec3(1.0, 0.78, 0.45) * uNight * 1.4 * step(abs(bx), bayW*0.46);
        } else if (kind == 2) { diffuseColor.rgb *= 0.9 + 0.18*vnoise(vLoc.xz/2.3); sRough = 0.9; }
        else if (kind == 3 || kind == 4) {    // tin: corrugations; terracotta tiles: courses
          float cor = kind == 3 ? sin(bu*6.2831/0.32) : sin(bh*6.2831/0.45);
          diffuseColor.rgb *= 1.0 - 0.10*cor*fade;
          diffuseColor.rgb *= 0.92 + 0.14*vnoise(vLoc.xz/1.7 + vInfo.w);
          sRough = kind == 3 ? 0.32 : 0.8; sMetal = kind == 3 ? 0.55 : 0.0;
          if (kind == 3) { float rust = smoothstep(0.62, 0.82, vnoise(vLoc.xz/3.1 + vInfo.w*3.0));   // old tin: rust patches go matte
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45,0.22,0.10), rust*0.7); sRough = mix(sRough, 0.85, rust); sMetal = mix(sMetal, 0.05, rust); }
        }
        if (uSimOn > 0.5) { float wd = texture2D(uState, vec2(vLoc.x/uWH.x*uSimUV.x, uSimUV.w - vLoc.z/uWH.y*uSimUV.y)).r;
          if (wd > 0.15) { float under = 1.0 - smoothstep(wd + 0.35, wd + 0.45, bh);   // wall below the water line (+ wicking): soaked, silt-stained
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(0.46,0.41,0.33), under*0.85);
            float mudline = 1.0 - smoothstep(0.0, 0.10, abs(bh - wd - 0.42)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28,0.22,0.14), mudline*0.55); } }
        if (uClay > 0.5) {   // clay massing model: matte off-white, faint per-building tone, soft contact shade at the foot of walls
          float tone = 0.97 + 0.04*h21(vec2(vInfo.w, 1.7)), foot = kind <= 1 || kind == 6 ? mix(0.72, 1.0, smoothstep(0.0, 3.0, vInfo.y*0.25)) : 1.0;
          diffuseColor.rgb = pow(vec3(0.91,0.905,0.89)*tone*foot, vec3(2.2)); sRough = 0.95; sMetal = 0.0; winGlow = vec3(0.0); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += winGlow;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;');
  };
  return m;
}
function buildingDepthMaterial() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, BU);
    sh.vertexShader = VS_FIX + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VS_BODY);
  };
  return m;
}
