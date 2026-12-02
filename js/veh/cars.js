// Cars: lofted lower body (section with a shoulder and a character crease) + greenhouse (skin over a rounded side
// profile, ruled side walls, separate inset glass). Lamps, grilles and trim are conforming patches laid on the skin by
// ray casting, so each model gets its own face. x forward, y up, z across (kerb side +z); metres; origin at ground centre.
import { THREE, Kit, GLASS, TYRE, CHROME, LAMP, TAIL, W1, EMIT, DARK, PLASTIC, AMBER, DRLC, PLATE, hi, regMat, matOf } from './common.js';

const V3 = THREE.Vector3;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// CHR: grille / garnish chrome, darker than the kit's CHROME so it still reads against white paint
const CHR = regMat([0.32, 0.34, 0.38], 2), SILVER = regMat([0.66, 0.68, 0.71], 2), GUN = [0.22, 0.23, 0.25], GREYB = [0.3, 0.31, 0.32], REDK = [0.22, 0.03, 0.03], STEEL = [0.1, 0.1, 0.11];

function curve(pts) {   // monotone-x Catmull-Rom (Hermite) through control points, clamped at the ends
  return x => { if (x <= pts[0][0]) return pts[0][1]; if (x >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
    let i = 0; while (x > pts[i + 1][0]) i++;
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)], t = (x - p1[0]) / (p2[0] - p1[0]);
    const m1 = (p2[1] - p0[1]) / Math.max(1e-6, p2[0] - p0[0]) * (p2[0] - p1[0]), m2 = (p3[1] - p1[1]) / Math.max(1e-6, p3[0] - p1[0]) * (p2[0] - p1[0]);
    const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2; };
}
// rounded corner at P between neighbours A and B (quadratic Bezier), n + 1 points
function fillet(A, P, B, rad, n) {
  const la = Math.hypot(A[0] - P[0], A[1] - P[1]) || 1e-6, lb = Math.hypot(B[0] - P[0], B[1] - P[1]) || 1e-6, ra = Math.min(rad, la * 0.45), rb = Math.min(rad, lb * 0.45);
  const s = [P[0] + (A[0] - P[0]) / la * ra, P[1] + (A[1] - P[1]) / la * ra], e = [P[0] + (B[0] - P[0]) / lb * rb, P[1] + (B[1] - P[1]) / lb * rb], out = [];
  for (let i = 0; i <= n; i++) { const t = i / n, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; out.push([a * s[0] + b * P[0] + c * e[0], a * s[1] + b * P[1] + c * e[1]]); }
  return out;
}
// clip a polygon [[x, y], ...] to the half-plane f(p) >= 0 (f linear)
function clip(poly, f) { const out = [];
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a); if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }
  return out; }
// make every triangle face away from an interior point (inside(centroid) -> Vector3), then smooth normals
const _a = new V3(), _b = new V3(), _c = new V3(), _n = new V3(), _m = new V3(), _e = new V3(), _f = new V3();
function orient(g, inside) {
  const p = g.attributes.position, ix = g.index ? Array.from(g.index.array) : [...Array(p.count).keys()];
  for (let t = 0; t < ix.length; t += 3) { _a.fromBufferAttribute(p, ix[t]); _b.fromBufferAttribute(p, ix[t + 1]); _c.fromBufferAttribute(p, ix[t + 2]);
    _n.crossVectors(_e.subVectors(_b, _a), _f.subVectors(_c, _a)); _m.copy(_a).add(_b).add(_c).multiplyScalar(1 / 3);
    if (_n.dot(_m.clone().sub(inside(_m))) < 0) { const s = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = s; } }
  g.setIndex(ix); g.computeVertexNormals(); return g; }
function geo(P, I) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g; }
// add an oriented indexed geometry with a colour per triangle: fn(triIndex, centroid, normal) -> { col, tint }
// quad = true: triangles come in pairs (one grid quad) and both take the colour of the quad centre (no sawtooth edges)
function painted(k, g, fn, quad = false) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, ix = g.index.array, b0 = k.P.length / 3, c = new V3(), fn3 = new V3();
  let r = {};
  for (let t = 0; t < ix.length / 3; t++) {
    if (!quad || !(t & 1) || t * 3 + 3 > ix.length) { const ts = quad && t * 3 + 6 <= ix.length ? [t, t + 1] : [t], w = 1 / (3 * ts.length);
      c.set(0, 0, 0); fn3.set(0, 0, 0); for (const tt of ts) for (let v = 0; v < 3; v++) { const i = ix[tt * 3 + v]; c.x += p[i * 3] * w; c.y += p[i * 3 + 1] * w; c.z += p[i * 3 + 2] * w; fn3.x += n[i * 3]; fn3.y += n[i * 3 + 1]; fn3.z += n[i * 3 + 2]; }
      fn3.normalize(); r = fn(t, c, fn3) || {}; }
    const col = r.col || W1, tint = r.tint ?? 0, mt = r.m ?? matOf(col, tint, k.tm);
    for (let v = 0; v < 3; v++) { const i = ix[t * 3 + v]; k.P.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); k.N.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]); k.C.push(...col); k.T.push(tint); k.Q.push(0); k.E.push(0); k.M.push(mt); k.I.push(b0 + t * 3 + v); }
  } }

// ---------------------------------------------------------------- the generator
// Body: L W H, wb wheelbase, fo front overhang, r wheel radius, gc sill height, belt window line, hood (nose to windscreen
// base), ws windscreen run, roofR (roof end from tail), back (rear glass base from tail), noseTop / tailTop end heights,
// sedan + deck (boot), nose / tailR end rounding lengths, endG end squash (1 = slab), box (0 round .. 1 boxy plan),
// crease (character line height), tumble, gr greenhouse edge radius, bx / cx pillar positions, look = per-model details.
export function car(sp) {
  const k = new Kit(), HI = hi(); k.tm = 4; const { L, W, H, r, wb, belt } = sp, box = sp.box ?? 0.3, gc = sp.gc ?? 0.2;
  const fo = sp.fo ?? (L - wb) * 0.55, ax = L / 2 - fo, bxw = ax - wb;
  const ytop = H - (sp.rails ? 0.07 : 0.012), xf = L / 2 - sp.hood, rf = xf - sp.ws, xr = -L / 2 + sp.roofR, xb = -L / 2 + sp.back;
  const paint = { col: W1, tint: 1 }, PC = sp.blackPillars ? { col: DARK } : paint, RC = sp.blackRoof ? { col: DARK } : paint;
  // plan view: corners pull in over the last pf / pr metres
  const pf = sp.planF ?? lerp(0.75, 0.3, box), pr = sp.planR ?? lerp(0.55, 0.25, box), cf = sp.cornerF ?? lerp(0.13, 0.04, box), cr = sp.cornerR ?? lerp(0.12, 0.05, box);
  const half = x => { if (x > L / 2 - pf) { const t = (x - L / 2 + pf) / pf; return W / 2 * (1 - cf * t * t); }
    if (x < -L / 2 + pr) { const t = (-L / 2 + pr - x) / pr; return W / 2 * (1 - cr * t * t); } return W / 2; };
  // side view of the lower body
  const noseTop = sp.noseTop, tailTop = sp.tailTop ?? belt - 0.07, deck = sp.deck ?? belt + 0.03;
  const top = curve(sp.sedan
    ? [[-L / 2, tailTop], [-L / 2 + 0.1, deck - 0.005], [xb, deck], [xb + 0.3, belt + 0.012], [xf, belt], [lerp(xf, L / 2, 0.62), lerp(belt, noseTop, sp.hoodC ?? 0.42)], [L / 2, noseTop]]
    : [[-L / 2, tailTop], [-L / 2 + 0.07, belt - 0.005], [xb + 0.15, belt], [xf, belt], [lerp(xf, L / 2, 0.62), lerp(belt, noseTop, sp.hoodC ?? 0.42)], [L / 2, noseTop]]);
  const bot = curve([[-L / 2, gc + (sp.dep ?? 0.16)], [-L / 2 + 0.45, gc + 0.01], [L / 2 - 0.5, gc + 0.01], [L / 2, gc + (sp.app ?? 0.14)]]);
  const eF = sp.nose ?? 0.26, eR = sp.tailR ?? 0.2, endG = sp.endG ?? 0.4, shoulder = sp.shoulder ?? lerp(0.1, 0.045, box);
  const secAt = x => { let yb = bot(x), yt = top(x); const e = x > 0 ? eF : eR, t = clamp((Math.abs(x) - (L / 2 - e)) / e, 0, 1), g = endG + (1 - endG) * Math.sqrt(1 - t * t), ym = (yb + yt) / 2 - 0.03;
    yt = ym + (yt - ym) * (0.25 + 0.75 * g); yb = ym - (ym - yb) * (0.55 + 0.45 * g); const w = half(x) * (0.93 + 0.07 * g), h = yt - yb;
    const yc = clamp(sp.crease ?? yb + h * 0.66, yb + h * 0.3, yt - h * 0.12);
    return { x, yb, yt, wc: w, wb: w - (sp.tuck ?? 0.05), wt: w - shoulder, yc, ys: clamp(sp.sill ?? (sp.clad || gc + 0.1), yb + h * 0.12, yc - h * 0.08), rb: Math.min(0.08, h * 0.2), rt: Math.min(sp.rt ?? lerp(0.12, 0.05, box), h * 0.3), crown: sp.crownB ?? 0.02 }; };
  const nB = HI ? 4 : 1, nT = HI ? 5 : 2;
  const ringOf = s => { const R = [[0, s.yb], ...fillet([0, s.yb], [s.wb, s.yb], [s.wc, s.yc], s.rb, nB), [lerp(s.wb, s.wc, (s.ys - s.yb) / (s.yc - s.yb)), s.ys], [s.wc, s.yc],
    ...fillet([s.wc, s.yc], [s.wt, s.yt], [0, s.yt], s.rt, nT)]; if (HI) R.push([s.wt * 0.5, s.yt + s.crown * 0.75]); R.push([0, s.yt + s.crown]);
    for (let i = R.length - 2; i >= 1; i--) R.push([-R[i][0], R[i][1]]); return R; };
  const NS = HI ? 64 : 16, st = [], rings = [];
  for (let i = 0; i <= NS; i++) { const u = i / NS, x = -L / 2 + L * (0.4 * u + 0.6 * (0.5 - 0.5 * Math.cos(Math.PI * u))); const s = secAt(x); st.push(s); rings.push(ringOf(s)); }
  const m = rings[0].length;
  { const P = [], I = []; rings.forEach((R, i) => { for (const [z, y] of R) P.push(st[i].x, y, z); });
    for (let i = 0; i < NS; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; I.push(a, a + m, b, b, a + m, b + m); }
    for (const [i, sx] of [[0, -1], [NS, 1]]) { const c = P.length / 3, s = st[i]; P.push(s.x, (s.yb + s.yt) / 2, 0); for (let j = 0; j < m; j++) I.push(c, i * m + j, i * m + (j + 1) % m); }
    const inside = c => { const x = clamp(c.x, -L / 2 + 0.55, L / 2 - 0.55), s = secAt(x); return new V3(x, (s.yb + s.yt) / 2, 0); };
    const bump = sp.bumper || PLASTIC, clad = sp.clad ?? 0;
    painted(k, orient(geo(P, I), inside), (t, c, n) => {
      if (n.y < -0.55) return { col: PLASTIC };
      if (clad && c.y < clad + 0.005 && Math.abs(n.z) > 0.25 && c.x > -L / 2 + 0.25 && c.x < L / 2 - 0.3) return { col: PLASTIC };
      if (c.x > L / 2 - Math.max(eF * 0.8, 0.16) && c.y < (sp.bumpF ?? 0)) return { col: bump };
      if (c.x < -L / 2 + Math.max(eR * 0.8, 0.16) && c.y < (sp.bumpR ?? 0)) return { col: bump };
      return paint; }, true); }
  // ray probe against the lower body: march from an interior point o along d until outside, then bisect
  const inBody = (x, y, z) => { if (x <= st[0].x || x >= st[NS].x) return false; let i = 0; while (i < NS - 1 && st[i + 1].x < x) i++;
    const t = (x - st[i].x) / (st[i + 1].x - st[i].x), A = rings[i], B = rings[i + 1]; let inside = false;
    for (let j = 0, q = m - 1; j < m; q = j++) { const zj = lerp(A[j][0], B[j][0], t), yj = lerp(A[j][1], B[j][1], t), zq = lerp(A[q][0], B[q][0], t), yq = lerp(A[q][1], B[q][1], t);
      if ((yj > y) !== (yq > y) && z < (zq - zj) * (y - yj) / (yq - yj) + zj) inside = !inside; }
    return inside; };
  const hit = (o, d) => { let a = 0, b = 0.05; while (b < 3 && inBody(o[0] + d[0] * b, o[1], o[2] + d[2] * b)) { a = b; b += 0.05; }
    for (let i = 0; i < 12; i++) { const c = (a + b) / 2; if (inBody(o[0] + d[0] * c, o[1], o[2] + d[2] * c)) a = c; else b = c; }
    return [o[0] + d[0] * b, o[1], o[2] + d[2] * b]; };
  // patch: grid laid on the skin. where 'F' / 'R' (front / rear: u = across, z metres from centre) or 'S' (side: u = x).
  // superellipse outline (p), taper = height shrink towards u1, skew = rise towards u1, trap = top wider than bottom
  const D0 = 1.3;
  const patch = (where, u0, u1, y0, y1, col, s2, o = {}) => {
    const nu = o.nu ?? (HI ? 10 : 4), nv = o.nv ?? (HI ? 6 : 2), p = o.p ?? 4, off = (o.off ?? 0.006) * (HI ? 1 : 1.8), ym = (y0 + y1) / 2, yh = (y1 - y0) / 2, P = [], I = [];
    const um = (u0 + u1) / 2, uh = (u1 - u0) / 2;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      let u = i / nu * 2 - 1, v = j / nv * 2 - 1; const mx = Math.max(Math.abs(u), Math.abs(v)), q = (Math.abs(u) ** p + Math.abs(v) ** p) ** (1 / p); if (q > 0) { u *= mx / q; v *= mx / q; }
      const t = (u + 1) / 2, uu = um + u * uh * (1 + (o.trap ?? 0) * v), y = ym + v * yh * (1 - (o.taper ?? 0) * t) + (o.skew ?? 0) * t + (o.bow ?? 0) * (1 - u * u);
      let O, d; if (where === 'S') { O = [uu, y, 0]; d = [0, 0, 1]; }
      else { const a = Math.atan2(uu, D0), sx = where === 'F' ? 1 : -1; O = [sx * (L / 2 - D0), y, 0]; d = [sx * Math.cos(a), 0, Math.sin(a)]; }
      const h = hit(O, d); P.push(h[0] + d[0] * off, y, (h[2] + d[2] * off) * s2); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + 1, c = a + nv + 1, e = c + 1; I.push(a, b, c, b, e, c); }
    const g = orient(geo(P, I), c => where === 'S' ? new V3(c.x, c.y, 0) : new V3((where === 'F' ? 1 : -1) * (L / 2 - D0), c.y, 0)); k.add(g, col, col === W1 ? 1 : 0); };
  const both = (fn) => { fn(1); fn(-1); };
  const F = (z0, z1, y0, y1, col, o) => z0 < 0 ? patch('F', z0, z1, y0, y1, col, 1, o) : both(s => patch('F', z0, z1, y0, y1, col, s, o));
  const R = (z0, z1, y0, y1, col, o) => z0 < 0 ? patch('R', z0, z1, y0, y1, col, 1, o) : both(s => patch('R', z0, z1, y0, y1, col, s, o));
  const S = (x0, x1, y0, y1, col, o) => both(s => patch('S', x0, x1, y0, y1, col, s, o));
  const em = (e, fn) => k.em(e, fn);

  // ------------------------------------------------ greenhouse
  const gr = sp.gr ?? 0.07, tumble = sp.tumble ?? 0.12;
  const wg = (x, y) => secAt(clamp(x, -L / 2 + 0.02, L / 2 - 0.02)).wt - (sp.gIn ?? 0.03) - tumble * clamp((y - belt) / (ytop - belt), 0, 1);
  const W0 = [xf, belt], W1p = [rf, ytop], R1 = [xr, ytop - (sp.roofDrop ?? 0)], B0 = [xb, sp.sedan ? deck : belt];
  const ext = (P, Q, d) => { const l = Math.hypot(P[0] - Q[0], P[1] - Q[1]); return [P[0] + (P[0] - Q[0]) / l * d, P[1] + (P[1] - Q[1]) / l * d]; };
  const E0 = ext(W0, W1p, 0.09), E1 = ext(B0, R1, 0.09), nF = HI ? 7 : 2, O = [{ p: E0, tag: 'low' }];
  const segTo = (B, tag) => { const A = O[O.length - 1].p, n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / (HI ? 0.09 : 0.7)));
    for (let i = 1; i <= n; i++) O.push({ p: [lerp(A[0], B[0], i / n), lerp(A[1], B[1], i / n)], tag }); };
  const fW = fillet(W0, W1p, R1, sp.wsR ?? 0.2, nF), fR = fillet(W1p, R1, B0, sp.rgR ?? 0.16, nF);
  segTo(W0, 'low'); segTo(fW[0], 'ws'); for (const p of fW.slice(1)) O.push({ p, tag: 'hdr' }); segTo(fR[0], 'roof'); for (const p of fR.slice(1)) O.push({ p, tag: 'hdr' });
  segTo(B0, 'rg'); segTo(E1, 'low');
  const nO = O.length;
  for (let i = 0; i < nO; i++) { const a = O[Math.max(0, i - 1)].p, b = O[Math.min(nO - 1, i + 1)].p, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l; O[i].n = [ty, -tx]; O[i].q = [O[i].p[0] - ty * gr, O[i].p[1] + tx * gr]; O[i].w = wg(O[i].q[0], O[i].q[1]); }
  const crown = sp.crown ?? 0.03, nA = HI ? 4 : 1, nFl = HI ? 8 : 2, cross = [];
  for (let a = nA; a >= 0; a--) cross.push([-1, a / nA]); for (let f = 1; f < nFl; f++) cross.push([0, -1 + 2 * f / nFl]); for (let a = 0; a <= nA; a++) cross.push([1, a / nA]);
  const nc = cross.length;
  { const P = [], I = [];
    for (const o of O) for (const [s, f] of cross) {
      if (s === 0) { const zf = o.w - gr; P.push(o.p[0], o.p[1] + crown * (1 - f * f) * Math.max(0, o.n[1]), f * zf); }
      else { const th = f * Math.PI / 2, c = Math.cos(th) * gr; P.push(o.q[0] + o.n[0] * c, o.q[1] + o.n[1] * c, s * (o.w - gr + Math.sin(th) * gr)); } }
    for (let i = 0; i < nO - 1; i++) for (let j = 0; j < nc - 1; j++) { const a = i * nc + j, b = a + 1, c = a + nc, d = c + 1; I.push(a, c, b, b, c, d); }
    const g = orient(geo(P, I), c => new V3(clamp(c.x, xb + 0.35, xf - 0.35), belt - 0.1, 0));
    painted(k, g, t => { const q = t >> 1, i = (q / (nc - 1)) | 0, j = q % (nc - 1), tag = O[i + 1].tag, arc = j < nA || j >= nA + nFl;
      if (arc) return tag === 'roof' || tag === 'hdr' ? (sp.blackRoofEdge ? { col: DARK } : RC) : PC;
      if (tag === 'ws') return { col: GLASS }; if (tag === 'rg') return O[i + 1].p[1] > (sp.sedan ? deck : belt) + (sp.rgLow ?? 0) ? { col: GLASS } : paint; if (tag === 'low') return PC; return RC; }); }
  // side walls: ruled strips from the inset outline down into the body
  { const nRw = HI ? 3 : 1;
    for (const s of [1, -1]) { const P = [], I = [];
      for (const o of O) { const y1 = o.q[1], y0 = Math.min(belt - 0.08, y1 - 0.02); for (let j = 0; j <= nRw; j++) { const y = lerp(y0, y1, j / nRw); P.push(o.q[0], y, s * (j === nRw ? o.w : wg(o.q[0], y))); } }
      for (let i = 0; i < nO - 1; i++) for (let j = 0; j < nRw; j++) { const a = i * (nRw + 1) + j, b = a + 1, c = a + nRw + 1, d = c + 1; I.push(a, c, b, b, c, d); }
      const g = orient(geo(P, I), c => new V3(c.x, c.y, 0)); k.add(g, PC.col, PC.tint ?? 0); } }
  // side glass: the outline inset by the pillar widths, split at the pillars
  const aW = sp.aW ?? 0.0, tW = sp.tW ?? 0.03, cW = sp.cW ?? 0.07, wy0 = belt + (sp.winY ?? 0.025);
    // window opening: half-planes behind the windscreen line, under the roof line, ahead of the rear glass line, corners chamfered
  const lineN = (A, B) => { const l = Math.hypot(B[0] - A[0], B[1] - A[1]); return [(B[1] - A[1]) / l, -(B[0] - A[0]) / l]; };
  const nWs = lineN(W0, W1p), nRf = lineN(W1p, R1), nRg = lineN(R1, B0), nrm = v => { const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; };
  // winLine: glass bottom rising along x [[x, y], ...]; winFront: front glass edge [[x, y] low, [x, y] high] (steeper than the screen)
  const wl = sp.winLine ? curve(sp.winLine) : null, wf = sp.winFront;
  const inset = (extra, grow = 0) => { const o = d => gr * 0.9 + d * extra - grow, half = (n, A, off) => p => n[0] * A[0] + n[1] * A[1] - off - (n[0] * p[0] + n[1] * p[1]);
    let poly = wl ? [...Array.from({ length: 25 }, (_, i) => { const x = -L / 2 + L * i / 24; return [x, wl(x) - grow]; }), [L, ytop + 1], [-L, ytop + 1]]
      : [[-L, wy0 - grow], [L, wy0 - grow], [L, ytop + 1], [-L, ytop + 1]];
    if (wf) { const [A, B] = wf, n = [B[1] - A[1], A[0] - B[0]], l = Math.hypot(n[0], n[1]); poly = clip(poly, p => (n[0] * (A[0] - p[0]) + n[1] * (A[1] - p[1])) / l + grow); }
    for (const f of [half(nWs, W0, o(aW)), half(nRf, W1p, o(tW)), half(nRg, B0, o(cW)),
      half(nrm([nWs[0] + nRf[0], nWs[1] + nRf[1]]), W1p, o((aW + tW) / 2) + (sp.wsR ?? 0.2) * 0.35 + 0.03),
      half(nrm([nRf[0] + nRg[0], nRf[1] + nRg[1]]), R1, o((tW + cW) / 2) + (sp.rgR ?? 0.16) * 0.35 + 0.03)]) poly = clip(poly, f);
    return poly; };
  const xB = sp.bx ?? lerp(xr, rf, 0.46), bw = sp.bw ?? 0.045, wins = [[xB + bw, 99]];
  if (sp.cx != null) wins.push([sp.cx + (sp.cw ?? bw), xB - bw], [-99, sp.cx - (sp.cw ?? bw)]); else wins.push([-99, xB - bw]);
  const flat = (poly, dz, col) => { if (poly.length < 3) return; let tri = THREE.ShapeUtils.triangulateShape(poly.map(p => new THREE.Vector2(p[0], p[1])), []).map(t => t.map(i => poly[i]));
    for (let it = 0; it < (HI ? 3 : 1); it++) tri = tri.flatMap(([a, b, c]) => { const m = (u, v) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2], ab = m(a, b), bc = m(b, c), ca = m(c, a); return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]; });
    for (const s of [1, -1]) { const P = [], I = []; tri.forEach((t, i) => { for (const p of t) P.push(p[0], p[1], s * (wg(p[0], p[1]) + dz)); I.push(i * 3, i * 3 + 1, i * 3 + 2); });
      k.add(orient(geo(P, I), c => new V3(c.x, c.y, 0)), col, col === W1 ? 1 : 0); } };
  const G = inset(1);
  // sash: black window frame round the whole glass area (rubber + door frames), under the glass
  if (sp.sash) flat(inset(1, sp.sash), 0.004, DARK);
  for (const [x0, x1] of wins) flat(clip(clip(G, p => p[0] - x0), p => x1 - p[0]), 0.006, GLASS);
  if (sp.bBlack !== false) { const Gb = inset(0.4); for (const xp of [xB, sp.cx].filter(v => v != null)) flat(clip(clip(clip(Gb, p => p[0] - xp + bw + 0.012), p => xp + bw + 0.012 - p[0]), p => p[1] - wy0 + 0.012), 0.004, DARK); }
  const wx0 = Math.min(...G.map(p => p[0])), wx1 = Math.max(...G.map(p => p[0]));
  if (sp.chromeLine && HI) for (const s of [1, -1]) { const P = [], I = [], n = 16;
    for (let i = 0; i <= n; i++) { const x = lerp(wx0 + 0.02, wx1 - 0.02, i / n); P.push(x, wy0 - 0.016, s * (wg(x, wy0) + 0.008), x, wy0 + 0.002, s * (wg(x, wy0) + 0.008)); if (i < n) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); }
    k.add(orient(geo(P, I), c => new V3(c.x, c.y, 0)), CHROME); }
  // rear corner of the greenhouse at height y (for pillar lamps): x on the rear glass line, z on the wall
  const rearAt = y => { const t = clamp((y - B0[1]) / (R1[1] - B0[1]), 0, 1); return [lerp(B0[0], R1[0], t), wg(lerp(B0[0], R1[0], t), y)]; };
  const pillarLamp = (y0, y1, wz, col, dx = 0) => { const lean = Math.atan2(R1[0] - B0[0], R1[1] - B0[1]), ym = (y0 + y1) / 2, [x, z] = rearAt(ym);
    for (const s of [1, -1]) k.add(new THREE.CapsuleGeometry(0.035, Math.max(0.01, y1 - y0 - 0.07), HI ? 3 : 1, HI ? 8 : 4).scale(1, 1, wz / 0.07).rotateZ(-lean).translate(x + 0.012 + dx, ym, s * (z - wz * 0.25)), col); };

  // ------------------------------------------------ wheels, arches, mirrors, plates
  const wheel = (x, s) => { const w = sp.tw ?? 0.19, sc = secAt(x), z = s * (sc.wc - w / 2 - (sp.wIn ?? -0.012)), N = HI ? 28 : 9, rim = r * (sp.rimF ?? 0.64);
    const prof = HI ? [[rim, -w / 2], [r * 0.86, -w / 2 - 0.012], [r * 0.97, -w / 2 + 0.012], [r, -w / 2 + 0.045], [r, w / 2 - 0.045], [r * 0.97, w / 2 - 0.012], [r * 0.86, w / 2 + 0.012], [rim, w / 2]]
      : [[rim, -w / 2], [r, -w / 2 + 0.03], [r, w / 2 - 0.03], [rim, w / 2]];
    const ty = new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), N).rotateX(Math.PI / 2).translate(x, r, z);
    k.add(orient(ty, () => new V3(x, r, z)), TYRE);
    const face = z + s * (w / 2 - 0.004), disc = (rad, dz, col, n = N) => k.add(orient(new THREE.CircleGeometry(rad, n).translate(0, 0, 0).rotateY(s > 0 ? 0 : Math.PI).translate(x, r, face + s * dz), c => new V3(c.x, c.y, face - s)), col);
    const style = sp.wheel || 'alloy';
    if (!HI) { disc(rim, 0, style === 'steel' ? STEEL : style === 'dual' ? GUN : SILVER, 8); return; }
    const spokes = (n, col, w0 = 0.05, twin = 0, dz = 0.008) => { for (let i = 0; i < n; i++) for (const tw of twin ? [-twin, twin] : [0]) { const a = i / n * Math.PI * 2 + tw;
      const g = new THREE.BoxGeometry(rim * 0.78, w0, 0.022).translate(rim * 0.55, 0, 0).rotateZ(a).translate(x, r, face + s * dz); k.add(orient(g, c => new V3(x, r, face - s * 0.2)), col); } };
    if (style === 'steel') { disc(rim, -0.003, STEEL); disc(rim * 0.97, 0.002, sp.steelCol || STEEL); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; k.add(orient(new THREE.CircleGeometry(0.022, 8).rotateY(s > 0 ? 0 : Math.PI).translate(x + Math.cos(a) * rim * 0.62, r + Math.sin(a) * rim * 0.62, face + s * 0.005), c => new V3(c.x, c.y, face - s)), DARK); }
      disc(rim * (sp.capF ?? 0.34), 0.008, sp.capCol || SILVER); }
    else if (style === 'cover') { disc(rim, -0.003, SILVER); disc(rim * 0.82, -0.004, GUN); spokes(8, SILVER, 0.06); disc(rim * 0.3, 0.012, SILVER); }
    else { disc(rim, -0.003, [0.04, 0.04, 0.05]); k.add(orient(new THREE.TorusGeometry(rim * 0.96, 0.014, 4, N).rotateY(s > 0 ? 0 : Math.PI).translate(x, r, face), c => { const d = new V3(c.x - x, c.y - r, 0).normalize().multiplyScalar(rim * 0.96); return new V3(x + d.x, r + d.y, face); }), style === 'dual' ? GUN : SILVER);
      if (style === 'dual') { spokes(5, GUN, 0.085, 0, 0.004); spokes(5, SILVER, 0.03, 0, 0.012); } else spokes(sp.spokes ?? 5, SILVER, 0.04, sp.twin ?? 0.13);
      disc(rim * 0.24, 0.016, style === 'dual' ? GUN : SILVER); disc(rim * 0.09, 0.018, CHROME, 8); } };
  for (const x of [ax, bxw]) { const sc = secAt(x), Ra = r + (sp.archGap ?? 0.06), wz = sc.wc + 0.003, lip = sp.archClad ? 0.05 : (sp.archLip?.[0] ?? 0.022), Rl = Ra + lip * 0.4;
    // the arch only spans the part of the circle above the body's lower edge: find the end angles where it meets the sill / bumper
    const endA = dir => { for (let a = -0.9; a < 1.2; a += 0.02) { const xx = x + dir * Rl * Math.cos(a), y = r + Rl * Math.sin(a); if (y >= secAt(clamp(xx, -L / 2 + 0.01, L / 2 - 0.01)).yb + lip * 0.6 + 0.01) return a; } return 0; };
    const a0 = endA(1), a1 = Math.PI - endA(-1), arc = a1 - a0;
    k.add(orient(new THREE.CylinderGeometry(Ra, Ra, 2 * wz, HI ? 30 : 10, 1, true, a0 + Math.PI / 2, arc).rotateX(Math.PI / 2).translate(x, r, 0), c => new V3(2 * c.x - x, 2 * c.y - r, c.z)), DARK);   // wheel well (faces the axle)
    for (const s of [1, -1]) k.add(orient(new THREE.RingGeometry(r * 0.9, Ra, HI ? 30 : 10, 1, a0, arc).translate(x, r, s * wz), c => new V3(c.x, c.y, 0)), DARK);
    const tg = new THREE.TorusGeometry(Rl, lip, HI ? 6 : 3, HI ? 22 : 7, arc).rotateZ(a0);
    for (const s of [1, -1]) k.add(orient(tg.clone().scale(1, 1, sp.archClad ? 0.7 : (sp.archLip?.[1] ?? 0.5)).translate(x, r, s * (wz - 0.012)), c => { const d = new V3(c.x - x, c.y - r, 0).normalize().multiplyScalar(Rl); return new V3(x + d.x, r + d.y, s * (wz - 0.012)); }), sp.archClad ? PLASTIC : W1, sp.archClad ? 0 : 1);
    for (const s of [1, -1]) wheel(x, s); }
  // door mirrors on the A-pillar base
  // housing: rounded box [x, y, z] sizes on a black stalk, mirror glass facing back
  { const mx = sp.mirrorX ?? xf - 0.16, my = sp.mirrorY ?? belt + 0.08, mc = sp.mirror === 'paint' ? W1 : DARK, [bx_, by_, bz_] = sp.mirrorBox ?? [0.075, 0.105, 0.17];
    for (const s of [1, -1]) { const w0 = wg(mx, my), z = s * (w0 + 0.045 + bz_ / 2);
      k.rbox(bx_, by_, bz_, 0.03, mx, my, z, mc, mc === W1 ? 1 : 0);
      k.box(0.06, 0.035, 0.07, mx + 0.005, my - by_ * 0.25, s * (w0 + 0.03), DARK);
      if (HI) k.rbox(0.01, by_ * 0.78, bz_ * 0.84, 0.004, mx - bx_ / 2 - 0.001, my, z, GLASS);
      if (HI && sp.mirrorInd) k.box(0.02, 0.012, bz_ * 0.6, mx + bx_ * 0.35, my - by_ * 0.4, z, AMBER); } }
  // door shut lines and handles (gallery only)
  const doorF = sp.doorF ?? ax - r - 0.06, doorR = sp.doorR ?? bxw + r + 0.08, yD0 = (sp.clad || gc + 0.1) + 0.03, yD1 = belt - 0.02;
  if (HI) { for (const x of [doorF, xB, doorR]) S(x - 0.004, x + 0.004, yD0, yD1, DARK, { nu: 1, nv: 4, p: 20, off: 0.0015 });
    const hy = sp.handleY ?? (sp.crease ?? belt - 0.15) - 0.05, hyR = sp.handleYR ?? hy, hc = sp.handle || (sp.blackPillars ? DARK : W1);
    S(xB + 0.12, xB + 0.25, hy - 0.018, hy + 0.018, hc, { nu: 3, nv: 1, p: 6, off: 0.004 });
    if (!sp.cHandle) S(doorR + 0.1, doorR + 0.23, hyR - 0.018, hyR + 0.018, hc, { nu: 3, nv: 1, p: 6, off: 0.004 }); }
  const plateF = sp.plateF ?? gc + 0.25, plateR = sp.plateR ?? gc + 0.48, pc = PLATE[sp.plate || 'white'];
  { const h = hit([L / 2 - 0.9, plateF, 0], [1, 0, 0]); k.rbox(0.03, 0.12, 0.5, 0.01, h[0] - 0.004, plateF, 0, pc); }
  { const h = hit([-L / 2 + 0.9, plateR, 0], [-1, 0, 0]); k.rbox(0.03, 0.16, 0.36, 0.01, h[0] + 0.004, plateR, 0, pc); }
  // side step (running board) between the arches on its brackets: step = [height above ground, colour]
  if (sp.step) { const [sy, sc] = sp.step, x0 = bxw + r + 0.12, x1 = ax - r - 0.12, zs = secAt((x0 + x1) / 2).wc;
    for (const s of [1, -1]) { k.rbox(x1 - x0, 0.04, 0.16, 0.02, (x0 + x1) / 2, sy, s * (zs - 0.02), sc);
      if (HI) for (const x of [x0 + 0.2, x1 - 0.2]) k.box(0.05, 0.08, 0.14, x, sy + 0.05, s * (zs - 0.1), DARK); } }
  if (sp.rails) { const y = ytop + 0.045, x0 = xr + 0.1, x1 = rf - 0.05, zr = wg((x0 + x1) / 2, ytop) - 0.1;
    for (const s of [1, -1]) { k.rbox(x1 - x0, 0.035, 0.045, 0.015, (x0 + x1) / 2, y, s * zr, sp.railCol || SILVER); for (const x of [x0 + 0.06, x1 - 0.06]) k.rbox(0.1, 0.06, 0.045, 0.015, x, y - 0.03, s * zr, DARK); } }
  // per-model face: grille, lamps, bumpers, signature details
  const GS = (poly, col, dz = 0.005) => flat(poly, dz, col);
  const api = { k, F, R, S, GS, em, hit, sp, secAt, wg, pillarLamp, L, W, H, gc, belt, noseTop, ytop, xf, rf, xr, xb, ax, bxw, r, HI, B0, R1 };
  (LOOKS[sp.look] || (() => {}))(api, sp);
  return k.build();
}

// ---------------------------------------------------------------- per-model faces (front patches: z across from the centre, y height)
const LOOKS = {
  alto({ F, R, S, GS, em, HI, gc, k, L }, sp) {
    // Alto 800 (2016-22): petal headlamps climbing the fenders, gloss-black band grille under them, trapezoid intake
    F(0.4, 0.71, 0.595, 0.725, DARK, { taper: -0.85, skew: 0.075, p: 2.4, off: 0.004 });
    F(0.415, 0.695, 0.605, 0.715, [0.82, 0.84, 0.86], { taper: -0.8, skew: 0.07, p: 2.4 });
    em(EMIT.HEAD, () => F(0.47, 0.58, 0.615, 0.705, LAMP, { p: 2, off: 0.009, nv: HI ? 4 : 2 }));
    if (HI) F(0.62, 0.69, 0.64, 0.69, AMBER, { p: 3, nv: 1, off: 0.008, skew: 0.02 });
    F(-0.44, 0.44, 0.585, 0.72, [0.03, 0.03, 0.035], { p: 6, bow: -0.015, nu: HI ? 10 : 4 });
    if (HI) { F(-0.36, 0.36, 0.645, 0.655, GUN, { p: 12, nv: 1, off: 0.01 }); F(-0.04, 0.04, 0.625, 0.68, CHROME, { p: 2.2, off: 0.012 }); }
    F(-0.42, 0.42, 0.24, 0.465, DARK, { p: 4, trap: -0.12, nu: HI ? 10 : 4 });
    if (HI) for (const y of [0.29, 0.34, 0.39]) F(-0.38, 0.38, y, y + 0.006, GUN, { p: 10, nv: 1, off: 0.008 });
    // black sail ahead of the front door glass (mirror mount)
    GS([[0.62, 0.975], [0.98, 0.975], [0.53, 1.28]], DARK);
    // tall rear lamps: red lens with a clear centre, black lower bumper band, plate lamp
    R(0.475, 0.715, 0.61, 0.96, DARK, { p: 3, trap: -0.12, off: 0.004 }); R(0.49, 0.7, 0.62, 0.95, TAIL, { p: 3, trap: -0.12 });
    R(0.51, 0.67, 0.665, 0.835, [0.86, 0.86, 0.88], { p: 2.2, off: 0.008, nv: HI ? 4 : 1 });
    R(-0.5, 0.5, gc + 0.03, gc + 0.12, DARK, { p: 6, nv: 1, off: 0.008 });
    em(EMIT.MARKER, () => R(-0.05, 0.05, 0.37, 0.385, [1, 1, 0.95], { p: 6, nv: 1, off: 0.01 }));
  },
  wagonr({ F, R, S, em, HI, k, wg, xr, ytop, xb, ax, pillarLamp, GS }, sp) {
    // ---- FRONT. Headlamps: rounded trapezoids butting the grille. Inner edge 0.66-0.84, outer 0.64-0.90, wrap to z 0.79.
    F(0.355, 0.79, 0.66, 0.84, DARK, { p: 3.2, taper: -0.44, skew: 0.02, off: 0.004 });
    F(0.365, 0.78, 0.667, 0.833, LAMP, { p: 3.2, taper: -0.44, skew: 0.02 });            // LAMP auto-emits HEAD (warm 1.0,0.92,0.78)
    if (HI) {
      F(0.405, 0.535, 0.705, 0.835, [0.3, 0.32, 0.36], { p: 2, nu: 6, nv: 4, off: 0.009 }); // round inner bowl, centre z 0.47 y 0.77
      F(0.56, 0.75, 0.70, 0.85, CHROME, { p: 4, skew: 0.02, off: 0.007 });                  // outer clear reflector
      F(0.40, 0.74, 0.672, 0.686, CHR, { p: 10, nv: 1, skew: -0.012, off: 0.008 });         // thin chrome strip along the lamp bottom
      F(0.66, 0.74, 0.675, 0.715, AMBER, { p: 6, nv: 1, off: 0.009 });                      // indicator, outer-lower corner (no em: not a DRL)
    }
    // grille: lamp to lamp, top wider, two full-width chrome bars, chrome S
    F(-0.36, 0.36, 0.665, 0.84, DARK, { p: 8, trap: 0.06, nu: HI ? 12 : 4 });
    for (const [y0, y1] of [[0.735, 0.75], [0.775, 0.795]]) F(-0.355, 0.355, y0, y1, CHR, { p: 10, nv: 1, nu: HI ? 10 : 3, off: 0.009 });
    if (HI) for (const y of [0.69, 0.715, 0.81]) F(-0.33, 0.33, y, y + 0.008, [0.13, 0.13, 0.14], { p: 10, nv: 1, off: 0.007 }); // wave ridges
    F(-0.05, 0.05, 0.715, 0.80, CHROME, { p: 2.2, nv: HI ? 4 : 1, off: 0.012 });
    // body-colour plate band 0.50-0.665 (plateF 0.565). Lower intake: black trapezoid, top wider, 4 slats.
    F(-0.38, 0.38, 0.30, 0.49, DARK, { p: 4, trap: 0.14 });
    if (HI) for (const y of [0.34, 0.38, 0.42, 0.46]) F(-0.34, 0.34, y, y + 0.008, GUN, { p: 10, nv: 1, off: 0.008 });
    // fog bezels: black triangles, flat top 0.47, point at the lower-inner end (blank on LXi/VXi; ZXi lens: F(0.50,0.565,0.37,0.435,[0.8,0.8,0.8],{p:2,nv:4,off:0.009}))
    F(0.43, 0.62, 0.42, 0.47, DARK, { p: 2.4, taper: -1.8, skew: -0.04 });
    // the chin lip comes from bumpF 0.28
  
    // ---- SIDE
    S(ax - 0.08, ax - 0.02, 0.965, 0.995, AMBER, { p: 3, nu: 2, nv: 1, off: 0.005 });     // fender repeater
    if (HI) { S(-1.52, -1.40, 0.89, 1.01, DARK, { p: 5, off: 0.002 }); S(-1.514, -1.406, 0.896, 1.004, W1, { p: 5, off: 0.003 }); } // fuel lid (both sides until S1 exists)
    S(-1.79, -1.56, 0.88, 1.07, TAIL, { p: 6, off: 0.005 });                                // tail lamp side wrap, below the belt
    if (HI) for (const y of [0.92, 0.97, 1.02]) S(-1.79, -1.66, y, y + 0.006, [0.45, 0.03, 0.03], { p: 10, nv: 1, off: 0.007 });
    if (GS) {
      GS([[0.57, 1.10], [0.98, 1.10], [0.42, 1.49]], DARK);                               // A-pillar sail under the mirror
      GS([[-1.54, 1.10], [-1.72, 1.10], [-1.67, 1.50], [-1.56, 1.52]], TAIL);             // tail lamp side wrap, above the belt
    }
  
    // ---- REAR. Tail lamps: wide lower block on the body (0.86-1.07), narrow bar up the pillar to 1.55.
    R(0.555, 0.79, 0.85, 1.075, DARK, { p: 5, off: 0.004 });
    R(0.565, 0.78, 0.86, 1.07, TAIL, { p: 5 });
    R(0.58, 0.69, 0.92, 1.06, [0.88, 0.88, 0.88], { p: 5, off: 0.009 });                    // white reverse / indicator lens (non-emissive)
    pillarLamp(1.05, 1.56, 0.17, DARK, 0.02);                                               // black housing; shows a 0.045 black strip inboard
    pillarLamp(1.06, 1.55, 0.11, TAIL, 0.008);                                              // narrow red upper bar
    R(-0.30, 0.30, 0.94, 1.00, CHR, { p: 6, nv: 1, nu: HI ? 10 : 3, bow: -0.01, off: 0.009 }); // chrome garnish
    R(-0.04, 0.04, 1.015, 1.07, CHROME, { p: 2.2, off: 0.01 });                             // S logo
    if (HI) R(-0.70, 0.70, 0.576, 0.584, DARK, { p: 20, nv: 1, off: 0.0015 });              // tailgate / bumper shut line
    R(0.58, 0.72, 0.42, 0.45, [0.55, 0.04, 0.04], { p: 8, nv: 1, off: 0.007 });             // bumper reflectors (non-emissive)
    R(-0.55, 0.55, 0.33, 0.41, DARK, { p: 6, nv: 1, off: 0.008 });                          // black lower valance
    // body-colour roof spoiler, HMSL under its lip, rear wiper parked at the glass base
    k.rbox(0.10, 0.035, 2 * (wg(xr, ytop) - 0.06), 0.016, xr - 0.01, ytop - 0.025, 0, W1, 1);
    if (HI) { k.box(0.01, 0.016, 0.24, xr - 0.05, ytop - 0.05, 0, REDK); k.box(0.012, 0.014, 0.36, xb - 0.005, 1.165, -0.12, DARK); }
  },
  swift({ F, R, S, em, HI, gc, k, xr, xb, ytop, wg, L, R1, ax, bxw }, sp) {
    // clamshell bonnet shut line: frames the 0.14 body-colour band above the grille
    if (HI) F(-0.62, 0.62, 0.785, 0.791, DARK, { p: 20, nv: 1, nu: 10, off: 0.0015, bow: -0.01 });
    // headlamp: swept wedge, inner tip low (0.615) rising to the outer corner (about 0.82)
    F(0.40, 0.92, 0.615, 0.745, DARK, { taper: 0.15, skew: 0.075, p: 2.6, off: 0.004, nu: HI ? 12 : 5 });
    F(0.415, 0.905, 0.622, 0.738, [0.62, 0.65, 0.70], { taper: 0.15, skew: 0.075, p: 2.6, nu: HI ? 12 : 5 }); // clear grey-blue lens, NOT white
    F(0.50, 0.60, 0.645, 0.715, LAMP, { p: 2, nu: HI ? 6 : 3, nv: HI ? 4 : 2, off: 0.009, skew: 0.01 });     // projector: the night emitter
    if (HI) F(0.66, 0.75, 0.68, 0.745, [0.72, 0.74, 0.78], { p: 2, nv: 4, off: 0.009 });                      // second reflector
    // side sweep along the fender: thin at the rear (x 1.28, y 0.85-0.87), 0.12 tall at the nose corner (y 0.68-0.80)
    S(L / 2 - 0.64, L / 2 - 0.10, 0.85, 0.87, DARK, { taper: -5, skew: -0.12, p: 3, nu: HI ? 8 : 2, nv: 2, off: 0.004 });
    S(L / 2 - 0.60, L / 2 - 0.12, 0.853, 0.867, [0.62, 0.65, 0.70], { taper: -6, skew: -0.115, p: 3, nu: HI ? 8 : 2, nv: 2, off: 0.006 });
    // L-shaped LED DRL under the lamp (ZXi+): pale by day, white at night
    em(EMIT.DRL, () => { F(0.42, 0.88, 0.622, 0.634, DRLC, { skew: 0.07, p: 8, nv: 1, off: 0.011 });
      F(0.415, 0.432, 0.624, 0.69, DRLC, { p: 8, nu: 1, off: 0.011 }); });
    // grille: big gloss-black hexagon, top just under the lamp inner tips, NO chrome (India 2018)
    F(-0.50, 0.50, 0.34, 0.645, DARK, { p: 3.2, trap: 0.03, nu: HI ? 12 : 4, nv: HI ? 6 : 2 });
    if (HI) { for (const y of [0.39, 0.44, 0.49, 0.54, 0.59]) F(-0.46, 0.46, y, y + 0.007, [0.16, 0.17, 0.19], { p: 10, nv: 1, off: 0.008 });
      for (let i = 0; i < 7; i++) { const u = -0.39 + 0.13 * i, y0 = i % 2 ? 0.395 : 0.445; F(u - 0.003, u + 0.003, y0, y0 + 0.045, [0.16, 0.17, 0.19], { p: 10, nu: 1, off: 0.008 }); } }
    F(-0.045, 0.045, 0.53, 0.61, CHROME, { p: 3, nu: 4, nv: 4, off: 0.013 });          // Suzuki S, above the plate
    // fog pods with a chrome C on the outer side, joined by a black lower band
    F(0.56, 0.77, 0.33, 0.47, DARK, { p: 2.4, skew: 0.015 });
    F(0.62, 0.70, 0.36, 0.44, [0.85, 0.86, 0.88], { p: 2, nu: 6, nv: 6, off: 0.009 });
    if (HI) F(0.72, 0.775, 0.335, 0.465, CHROME, { p: 2.2, nu: 2, nv: 4, off: 0.007 });
    F(-0.50, 0.50, 0.23, 0.30, DARK, { p: 6, trap: 0.1 });
    F(-0.70, 0.70, 0.195, 0.215, DARK, { p: 10, nv: 1 });
    
    // corner tail lamps on the quarters (outside the tailgate), dark rim + deep-red non-emissive fill
    R(0.55, 0.95, 0.76, 0.95, DARK, { p: 3, taper: 0.12, off: 0.004 });
    R(0.565, 0.94, 0.77, 0.94, [0.62, 0.06, 0.06], { p: 3, taper: 0.12 });
    if (HI) { R(0.58, 0.80, 0.86, 0.885, [0.88, 0.88, 0.88], { p: 8, nv: 1, off: 0.01 });   // reverse bar
      R(0.60, 0.84, 0.895, 0.935, REDK, { p: 6, off: 0.009 }); }                            // smoked block
    // night signature: red C light guide round the top and outer edge (only this glows)
    em(EMIT.TAIL, () => { R(0.57, 0.92, 0.93, 0.942, [1, 0.12, 0.1], { p: 10, nv: 1, off: 0.011 });
      R(0.90, 0.925, 0.78, 0.935, [1, 0.12, 0.1], { p: 10, nu: 1, off: 0.011 }); });
    // side wrap, 0.30 m forward; top rises forwards, stays inside the hip
    S(-L / 2 + 0.03, -L / 2 + 0.31, 0.80, 0.88, DARK, { skew: 0.07, taper: 0.2, p: 3, nu: HI ? 6 : 2, nv: 2, off: 0.004 });
    S(-L / 2 + 0.04, -L / 2 + 0.30, 0.81, 0.87, [0.62, 0.06, 0.06], { skew: 0.07, taper: 0.2, p: 3, nu: HI ? 6 : 2, nv: 2, off: 0.006 });
    // tailgate: shut lines at u +/-0.55 from 0.70 up, bottom line at 0.70, opener recess
    if (HI) { R(-0.552, -0.544, 0.70, 0.93, DARK, { p: 20, nu: 1, nv: 4, off: 0.0015 }); R(0.544, 0.552, 0.70, 0.93, DARK, { p: 20, nu: 1, nv: 4, off: 0.0015 });
      R(-0.55, 0.55, 0.697, 0.704, DARK, { p: 20, nv: 1, nu: 8, off: 0.0015 }); R(-0.07, 0.07, 0.675, 0.71, DARK, { p: 4 });
      R(0.36, 0.48, 0.90, 0.917, CHROME, { p: 10, nv: 1, off: 0.009 }); }                    // SWIFT badge
    // plate recess in the bumper, plate lamps, black diffuser and reflectors
    R(-0.27, 0.27, 0.36, 0.55, GREYB, { p: 6, off: 0.003 });
    em(EMIT.MARKER, () => R(0.10, 0.14, 0.555, 0.565, [1, 1, 0.95], { p: 4, nu: 1, nv: 1, off: 0.008 }));
    R(-0.60, 0.60, 0.25, 0.33, DARK, { p: 6, nv: 1, off: 0.008 });
    if (HI) R(0.57, 0.63, 0.325, 0.34, [0.7, 0.05, 0.05], { p: 4, nv: 1, off: 0.009 });
    // roof spoiler: flush with the roof's REAR height (R1[1], not ytop) and overhanging the rear glass
    { const z = wg(xr, R1[1]) - 0.10; k.rbox(0.22, 0.04, 2 * z, 0.015, xr - 0.04, R1[1] - 0.005, 0, W1, 1);
      em(EMIT.TAIL, () => k.box(0.02, 0.02, 0.22, xr - 0.145, R1[1] - 0.03, 0, TAIL)); }        // LED HMSL
    // chrome S on the painted tailgate band (greenhouse face, so a box, not a patch)
    k.rbox(0.012, 0.075, 0.08, 0.01, xb + 0.02 / 1.4 - 0.004, 1.02, 0, CHROME);
    // roof mast antenna, raked back about 40 deg
    if (HI) k.add(new THREE.CylinderGeometry(0.006, 0.006, 0.2, 5).rotateZ(0.7).translate(-1.20, R1[1] + 0.105, 0), DARK);
    
    // lower door swage rising rearward: 0.39 at the front door to 0.46 above the rear arch
    if (HI) S(bxw + 0.45, ax - 0.55, 0.46, 0.468, DARK, { p: 20, nv: 1, nu: 10, skew: -0.07, off: 0.0015 });
  },
  dzire({ F, R, S, em, HI, gc, belt, L }, sp) {
    const taxi = sp.plate === 'yellow', chr = taxi ? GUN : CHR;
    // swept wedge headlamps with a pointed outer tip, projector bowl, amber, LED DRL eyebrow (not on the Tour S taxi)
    F(0.46, 0.95, 0.665, 0.8, DARK, { taper: 0.1, skew: 0.09, trap: 0.05, p: 2.2, off: 0.004, nu: HI ? 12 : 5 });
    F(0.48, 0.93, 0.672, 0.792, LAMP, { taper: 0.1, skew: 0.09, trap: 0.05, p: 2.2, nu: HI ? 12 : 5 });
    if (HI) { F(0.6, 0.74, 0.7, 0.78, [0.3, 0.32, 0.36], { p: 2, nv: 4, off: 0.009, skew: 0.02 }); F(0.5, 0.6, 0.682, 0.7, AMBER, { p: 6, nv: 1, off: 0.008 }); }
    if (!taxi) em(EMIT.DRL, () => F(0.52, 0.9, 0.676, 0.688, DRLC, { taper: 0.1, skew: 0.085, p: 8, nv: 1, off: 0.01 }));
    // trapezoid grille (wider at the top) in a chrome frame, chrome wing across the top, black slats, S logo
    if (!taxi) F(-0.465, 0.465, 0.465, 0.74, CHR, { p: 6, trap: 0.14, off: 0.004 });
    F(-0.44, 0.44, 0.48, 0.725, DARK, { p: 6, trap: 0.14 });
    F(-0.47, 0.47, 0.715, 0.745, chr, { p: 12, nv: 1, nu: HI ? 10 : 3, off: 0.011, bow: -0.006 });
    if (HI) { for (const y of [0.505, 0.548, 0.591, 0.634, 0.677]) { const w = 0.4 - (0.725 - y) * 0.25; F(-w, w, y, y + 0.022, [0.03, 0.03, 0.035], { p: 10, nv: 1, off: 0.008 }); }
      F(-0.04, 0.04, 0.58, 0.66, CHROME, { p: 2.5, nv: 4, off: 0.013 }); }
    // wide black lower intake, triangular fog pods with a chrome strip
    F(-0.47, 0.47, 0.29, 0.42, DARK, { p: 5, trap: 0.06 });
    if (HI) for (const y of [0.32, 0.365]) F(-0.42, 0.42, y, y + 0.008, GUN, { p: 10, nv: 1, off: 0.008 });
    F(0.55, 0.8, 0.33, 0.47, DARK, { p: 3, taper: 0.35, skew: 0.02 });
    F(0.62, 0.71, 0.36, 0.445, taxi ? DARK : [0.8, 0.8, 0.8], { p: 2, nv: 4, off: 0.009 });
    if (!taxi) F(0.5, 0.82, 0.3, 0.318, CHR, { p: 10, nv: 1, skew: 0.015, off: 0.01 });
    // tail lamps: straight top at the garnish line, wrapping the boot corner; dark inner bowl and a bright bar
    R(0.42, 0.97, 0.75, 0.945, DARK, { p: 5, taper: 0.25, skew: 0.03, trap: 0.08, off: 0.004, nu: HI ? 12 : 5 });
    R(0.435, 0.955, 0.757, 0.938, TAIL, { p: 5, taper: 0.25, skew: 0.03, trap: 0.08, nu: HI ? 12 : 5 });
    if (HI) { R(0.5, 0.76, 0.84, 0.92, [0.22, 0.02, 0.03], { p: 5, off: 0.008 }); R(0.48, 0.72, 0.79, 0.81, [0.88, 0.88, 0.88], { p: 8, nv: 1, off: 0.009 }); }
    em(EMIT.TAIL, () => R(0.5, 0.78, 0.885, 0.9, [0.85, 0.08, 0.06], { p: 8, nv: 1, off: 0.011 }));
    // chrome garnish across the boot lid joining the lamps, logo above, body-colour bumper with a thin black lip
    R(-0.47, 0.47, 0.905, 0.935, chr, { p: 12, nv: 1, nu: HI ? 12 : 3, off: 0.01 });
    R(-0.035, 0.035, 0.945, 1.02, CHROME, { p: 2.5, off: 0.012 });
    if (HI) { R(-0.36, -0.22, 0.955, 0.975, GUN, { p: 10, nv: 1, off: 0.009 }); R(-0.42, 0.42, 0.598, 0.604, DARK, { p: 20, nv: 1, off: 0.0015 }); }
    R(-0.62, 0.62, 0.31, 0.33, DARK, { p: 10, nv: 1, off: 0.008 });
    R(0.58, 0.72, 0.36, 0.38, [0.5, 0.03, 0.03], { p: 8, nv: 1, off: 0.008 });
    // shoulder line under the belt
    if (HI) S(-L / 2 + 0.25, L / 2 - 0.4, 0.885, 0.889, DARK, { p: 20, nv: 1, nu: 16, off: 0.0015, skew: 0.02 });
  },
  bolero({ F, R, em, HI, gc, k, xf, L, belt, noseTop, secAt, hit }, sp) {
    // flat upright face: chrome-slat grille with a horizontal bar between square clear-lens headlamps, chunky grey bumper
    F(-0.31, 0.31, 0.83, 1.07, DARK, { p: 10, nu: HI ? 8 : 2, nv: HI ? 4 : 1 });
    const n = HI ? 7 : 5; for (let i = 0; i < n; i++) { const z = -0.26 + 0.52 * i / (n - 1); F(z - 0.024, z + 0.024, 0.85, 1.05, CHR, { p: 10, nu: 1, nv: HI ? 3 : 1, off: 0.01 }); }
    F(-0.32, 0.32, 1.06, 1.085, CHR, { p: 10, nu: HI ? 6 : 2, nv: 1, off: 0.011 }); F(-0.32, 0.32, 0.815, 0.835, CHR, { p: 10, nu: HI ? 6 : 2, nv: 1, off: 0.011 });
    F(-0.33, 0.33, 0.94, 0.965, CHR, { p: 10, nu: HI ? 6 : 2, nv: 1, off: 0.014 });
    if (HI) F(-0.06, 0.06, 0.925, 0.98, SILVER, { p: 2.5, nu: 4, nv: 3, off: 0.017 });
    F(0.33, 0.76, 0.815, 1.085, CHR, { p: 8, off: 0.004 }); F(0.35, 0.74, 0.83, 1.07, LAMP, { p: 8 });
    if (HI) { F(0.38, 0.54, 0.87, 1.03, [0.72, 0.74, 0.78], { p: 2, off: 0.009, nv: 5, nu: 5 }); F(0.42, 0.5, 0.91, 0.99, [0.25, 0.27, 0.3], { p: 2, off: 0.011, nv: 4, nu: 4 }); F(0.6, 0.72, 0.86, 1.0, [0.8, 0.82, 0.86], { p: 2, off: 0.009, nv: 4 }); }
    // separate grey bumper wrapping the nose, black centre intake, amber indicators
    F(-0.95, 0.95, gc + 0.12, 0.66, GREYB, { p: 8, nu: HI ? 12 : 4, nv: HI ? 3 : 1, off: 0.018 });
    F(-0.32, 0.32, 0.42, 0.56, DARK, { p: 8, off: 0.024 });
    if (HI) F(0.56, 0.72, 0.68, 0.75, AMBER, { p: 4, nv: 1, off: 0.008 });
    { const h = hit([L / 2 - 0.9, belt - 0.03, 0], [1, 0, 0]); k.rbox(h[0] - xf - 0.05, 0.045, 0.62, 0.02, (h[0] + xf) / 2 - 0.02, noseTop + 0.005, 0, W1, 1); }
    // tall corner tail lamps above the bumper, tailgate spare wheel with cover, grey bumper
    R(0.64, 0.87, 0.76, 1.12, DARK, { p: 8, off: 0.004 }); R(0.65, 0.86, 0.77, 1.11, TAIL, { p: 8 });
    if (HI) R(0.66, 0.85, 0.77, 0.84, AMBER, { p: 8, nv: 1, off: 0.009 });
    const tr = sp.r + 0.01, ys = 0.9, hs = hit([-L / 2 + 0.9, ys, 0], [-1, 0, 0]), N = HI ? 26 : 9;
    k.add(new THREE.CylinderGeometry(tr, tr, 0.22, N).rotateZ(Math.PI / 2).translate(hs[0] - 0.11, ys, 0), TYRE);
    k.add(new THREE.CylinderGeometry(tr * 0.92, tr * 0.92, 0.02, N).rotateZ(Math.PI / 2).translate(hs[0] - 0.225, ys, 0), DARK);
    if (HI) k.add(new THREE.CylinderGeometry(tr * 0.5, tr * 0.5, 0.012, N).rotateZ(Math.PI / 2).translate(hs[0] - 0.233, ys, 0), SILVER);
    R(-0.95, 0.95, gc + 0.04, gc + 0.3, GREYB, { p: 8, nu: HI ? 12 : 4, nv: 1, off: 0.016 });
  },
  scorpio({ F, R, em, HI, gc, k, xf, L, noseTop, hit, pillarLamp, belt, secAt }, sp) {
    // bold vertical chrome slats, big clear headlamps sweeping up into the fender, bonnet scoop, silver skid plate
    F(-0.4, 0.4, 0.8, 1.04, DARK, { p: 6, trap: 0.06 });
    const n = 6; for (let i = 0; i < n; i++) { const z = -0.32 + 0.64 * i / (n - 1); F(z - 0.035, z + 0.035, 0.82, 1.02, CHR, { p: 10, nu: 1, nv: HI ? 3 : 1, off: 0.011 }); }
    F(-0.41, 0.41, 1.03, 1.055, CHR, { p: 10, nu: HI ? 6 : 2, nv: 1, off: 0.012 });
    F(0.42, 0.93, 0.8, 1.04, DARK, { p: 3.2, taper: -0.2, skew: 0.09, off: 0.004 }); F(0.44, 0.91, 0.81, 1.03, LAMP, { p: 3.2, taper: -0.2, skew: 0.09 });
    if (HI) { F(0.47, 0.6, 0.85, 0.96, [0.2, 0.22, 0.25], { p: 2, nv: 4, off: 0.009, skew: 0.02 }); F(0.64, 0.76, 0.88, 1.0, [0.72, 0.74, 0.78], { p: 2, nv: 4, off: 0.009, skew: 0.02 }); }
    em(EMIT.DRL, () => F(0.46, 0.86, 1.005, 1.022, DRLC, { taper: 0.1, skew: 0.085, p: 8, nv: 1, off: 0.01 }));
    F(-0.42, 0.42, 0.44, 0.62, DARK, { p: 5, trap: -0.1 }); F(0.55, 0.76, 0.48, 0.6, DARK, { p: 3 });
    if (HI) F(0.6, 0.7, 0.51, 0.57, [0.85, 0.85, 0.85], { p: 2, nv: 4, off: 0.008 });
    F(-0.38, 0.38, gc + 0.08, gc + 0.22, SILVER, { p: 6, trap: -0.15 });
    { const x = xf + 0.32, y = secAt(x).yt + 0.02; k.rbox(0.46, 0.08, 0.48, 0.035, x, y, 0, W1, 1); k.rbox(0.03, 0.04, 0.38, 0.012, x + 0.225, y + 0.005, 0, DARK); }
    // signature: one tail lamp strip climbing the full height of each D-pillar
    R(0.7, 0.9, 0.84, belt - 0.005, DARK, { p: 8, off: 0.004 }); R(0.71, 0.89, 0.85, belt - 0.01, TAIL, { p: 8 });
    pillarLamp(belt - 0.05, sp.H - 0.2, 0.1, TAIL, 0.01);
    R(-0.45, 0.45, gc + 0.06, gc + 0.16, SILVER, { p: 8, nv: 1 });
  },
  innova({ F, R, em, HI, gc, pillarLamp, belt }, sp) {
    // the Crysta's big chrome trapezoid grille (wider at the bottom), angular headlamps meeting its top bar, vertical fog pods
    F(-0.56, 0.56, 0.48, 0.88, CHR, { p: 5, trap: -0.18, off: 0.004 });
    F(-0.52, 0.52, 0.5, 0.86, DARK, { p: 5, trap: -0.18 });
    for (const y of [0.58, 0.67, 0.76]) { const w = 0.5 - (y - 0.5) * 0.25; F(-w, w, y, y + 0.022, CHR, { p: 10, nv: 1, nu: HI ? 10 : 3, off: 0.01 }); }
    F(-0.5, 0.5, 0.855, 0.885, CHR, { p: 10, nv: 1, nu: HI ? 10 : 3, off: 0.011 });
    F(0.48, 0.98, 0.77, 0.95, DARK, { taper: 0.4, skew: 0.05, p: 2.4, off: 0.004, nu: HI ? 12 : 5 }); F(0.5, 0.96, 0.778, 0.942, LAMP, { taper: 0.4, skew: 0.05, p: 2.4, nu: HI ? 12 : 5 });
    if (HI) F(0.56, 0.7, 0.82, 0.91, [0.3, 0.32, 0.36], { p: 2, nv: 4, off: 0.009, skew: 0.012 });
    em(EMIT.DRL, () => F(0.54, 0.9, 0.795, 0.808, DRLC, { taper: 0.4, skew: 0.035, p: 8, nv: 1, off: 0.009 }));
    F(0.64, 0.82, 0.36, 0.56, DARK, { p: 4, taper: 0.2 }); if (HI) F(0.67, 0.77, 0.4, 0.48, [0.85, 0.85, 0.85], { p: 2, nv: 4, off: 0.008 });
    F(-0.42, 0.42, 0.3, 0.42, DARK, { p: 5, trap: -0.1 });
    // L-shaped tail lamps (vertical on the D-pillar, leg into the tailgate), chrome garnish between them
    R(0.62, 0.9, 0.78, belt - 0.075, DARK, { p: 6, taper: -0.3, off: 0.004 }); R(0.63, 0.89, 0.79, belt - 0.08, TAIL, { p: 6, taper: -0.3 });
    R(0.42, 0.66, 0.86, belt - 0.08, DARK, { p: 6, off: 0.004 }); R(0.43, 0.66, 0.87, belt - 0.09, TAIL, { p: 6 });
    pillarLamp(belt - 0.22, belt + 0.32, 0.1, TAIL, 0.012);
    R(-0.41, 0.41, 0.885, 0.915, CHR, { p: 10, nv: 1, nu: HI ? 8 : 2, off: 0.009 });
    R(-0.6, 0.6, gc + 0.04, gc + 0.16, DARK, { p: 8, nv: 1, off: 0.008 });
  },
  creta({ F, R, em, HI, gc, belt, noseTop }, sp) {
    // connected LED light bar across the nose, H-shaped DRL ends, quad-beam lamp blocks, big dark parametric grille
    F(-0.86, 0.86, 0.872, 0.912, DARK, { p: 12, nv: 1, nu: HI ? 16 : 4, off: 0.004 });
    em(EMIT.DRL, () => { F(-0.84, 0.84, 0.885, 0.9, DRLC, { p: 12, nv: 1, nu: HI ? 16 : 4, off: 0.008 });
      F(0.76, 0.84, 0.72, 0.9, DRLC, { p: 10, nu: 1, nv: HI ? 3 : 1, off: 0.008 }); });
    F(0.56, 0.84, 0.66, 0.87, DARK, { p: 8, off: 0.004 });
    F(0.58, 0.74, 0.68, 0.85, LAMP, { p: 8 });
    if (HI) for (const z of [0.62, 0.7]) for (const y of [0.72, 0.8]) F(z - 0.025, z + 0.025, y - 0.022, y + 0.022, [0.2, 0.22, 0.25], { p: 2.5, nu: 4, nv: 4, off: 0.01 });
    F(-0.52, 0.52, 0.42, 0.86, DARK, { p: 5, trap: 0.08 });
    if (HI) for (const y of [0.5, 0.58, 0.66, 0.74, 0.8]) F(-0.48, 0.48, y, y + 0.012, GUN, { p: 10, nv: 1, nu: 10, off: 0.009 });
    F(-0.42, 0.42, gc + 0.06, gc + 0.2, SILVER, { p: 6, trap: -0.15 });
    // connected tail light bar with inverted-L ends
    R(-0.8, 0.8, belt - 0.07, belt - 0.05, TAIL, { p: 12, nv: 1, nu: HI ? 16 : 4 });
    R(0.6, 0.86, belt - 0.2, belt - 0.03, DARK, { p: 8, off: 0.004 }); R(0.62, 0.85, belt - 0.19, belt - 0.04, REDK, { p: 8 });
    R(0.78, 0.84, belt - 0.19, belt - 0.05, TAIL, { p: 10, nu: 1, nv: HI ? 3 : 1, off: 0.009 });
    R(-0.45, 0.45, gc + 0.05, gc + 0.17, SILVER, { p: 8, nv: 1 });
  },
};
