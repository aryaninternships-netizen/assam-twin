// Three-wheelers: Bajaj RE auto-rickshaw, e-rickshaw (toto).
import { THREE, Kit, GLASS, TYRE, CHROME, LAMP, TAIL, SKIN, HAIR, W1, EMIT, DARK, PLASTIC, AMBER, DRLC, PLATE, hi, slab, alloy, plate, rider, tyreT } from './common.js';

// ---------------------------------------------------------------- local shape helpers
// closed rings of points [x, y, z] (same count each) skinned into a smooth tube; caps: 'fan' (convex ring) or 'strip' (U-shaped shell ring)
function loft(k, R, fn, cap = 'fan') {
  const N = R.length, M = R[0].length, P = [], I = [];
  for (const r of R) for (const p of r) P.push(...p);
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M, c = (i + 1) * M + (j + 1) % M, d = (i + 1) * M + j; I.push(a, b, c, a, c, d); }
  const V = i => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  const cen = r => r.reduce((s, p) => s.add(new THREE.Vector3(...p).multiplyScalar(1 / r.length)), new THREE.Vector3());
  // outward check on the middle ring: flip the winding if the faces point inward
  const mi = Math.floor((N - 1) / 2), mc = cen(R[mi]).lerp(cen(R[mi + 1]), 0.5); let s = 0;
  for (let t = mi * M * 6; t < (mi + 1) * M * 6; t += 3) { const A = V(I[t]), B = V(I[t + 1]), C = V(I[t + 2]);
    s += B.clone().sub(A).cross(C.clone().sub(A)).dot(A.clone().add(B).add(C).multiplyScalar(1 / 3).sub(mc)); }
  if (s < 0) for (let t = 0; t < I.length; t += 3) [I[t + 1], I[t + 2]] = [I[t + 2], I[t + 1]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  k.addFaces(g, fn);
  // end caps (own vertices, flat)
  const dir = cen(R[N - 1]).sub(cen(R[0]));
  for (const [r, sg] of [[R[0], -1], [R[N - 1], 1]]) { const Q = [], c = cen(r), T = [];
    if (cap === 'fan') for (let j = 0; j < M; j++) T.push([c.toArray(), r[j], r[(j + 1) % M]]);
    else for (let j = 0; j < M / 2 - 1; j++) T.push([r[j], r[j + 1], r[M - 2 - j]], [r[j], r[M - 2 - j], r[M - 1 - j]]);
    let tot = 0; for (const [a, b, d] of T) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), D = new THREE.Vector3(...d); tot += B.sub(A).cross(D.sub(A)).dot(dir) * sg; }
    for (const [a, b, d] of T) tot >= 0 ? Q.push(...a, ...b, ...d) : Q.push(...a, ...d, ...b);
    const gc = new THREE.BufferGeometry(); gc.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3)); gc.computeVertexNormals(); k.addFaces(gc, fn); }
}
// vertical stack of superellipse rings [y, front x, back x, half width]: egg / pointed noses. pf, pb: front / back roundness (2 = ellipse)
function nose(k, rings, pf, pb, M, fn) {
  loft(k, rings.map(([y, fx, bx, b]) => { const xc = (fx + bx) / 2, a = (fx - bx) / 2, r = [];
    for (let j = 0; j < M; j++) { const t = j / M * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), p = c >= 0 ? pf : pb;
      r.push([xc + a * Math.sign(c) * Math.abs(c) ** (2 / p), y, b * Math.sign(s) * Math.abs(s) ** (2 / p)]); } return r; }), fn);
}
// canvas hood: arch-section shell lofted along x. sections [x, top y, bottom y, half width]; th shell thickness, rc top corner radius
function hood(k, secs, th, rc0, n, fn) {
  loft(k, secs.map(([x, yt, yb, hw]) => { const rc = Math.min(rc0, (yt - yb) * 0.9), ri = Math.max(0.004, rc - th);
    const arc = (w, r, ytop) => { const o = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; o.push([w - r + Math.cos(a) * r, ytop - r + Math.sin(a) * r]); }
      for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + i / n * Math.PI / 2; o.push([-w + r + Math.cos(a) * r, ytop - r + Math.sin(a) * r]); } return o; };
    const O = [[hw, yb], [hw, yb], ...arc(hw, rc, yt), [-hw, yb], [-hw, yb]], In = [[hw - th, yb], [hw - th, yb], ...arc(hw - th, ri, yt - th), [-hw + th, yb], [-hw + th, yb]];
    return [...O, ...In.reverse()].map(([z, y]) => [x, y, z]); }), fn, 'strip');
}
// side profile [x, y] (or quadratic [cx, cy, x, y]) extruded between z0 and z1 with rounded edges
function ext(k, pts, z0, z1, col, tint, bev = 0.03) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
  for (const q of pts.slice(1)) q.length === 4 ? sh.quadraticCurveTo(q[0], q[1], q[2], q[3]) : sh.lineTo(q[0], q[1]);
  const d = Math.max(0.01, z1 - z0 - 2 * bev), g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: hi() ? 2 : 1, curveSegments: hi() ? 8 : 3 });
  return k.add(g.translate(0, 0, (z0 + z1) / 2 - d / 2), col, tint);
}
// mudguard: annular arc in side view (angles from +x, counter-clockwise), across width w
function fender(k, x, y, r0, r1, a0, a1, w, col, tint) {
  const n = hi() ? 12 : 5, o = [], i = [];
  for (let j = 0; j <= n; j++) { const a = a0 + (a1 - a0) * j / n; o.push([x + Math.cos(a) * r1, y + Math.sin(a) * r1]); i.unshift([x + Math.cos(a) * r0, y + Math.sin(a) * r0]); }
  return ext(k, [...o, ...i], -w / 2, w / 2, col, tint, 0.008);
}
// tube between two points
function bar(k, a, b, r, col, n) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  const g = new THREE.CylinderGeometry(r, r, d.length(), n || (hi() ? 8 : 4), 1, !hi());
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return k.add(g, col);
}
const ell = (k, rx, ry, rz, x, y, z, col, tint) => k.add(new THREE.SphereGeometry(1, hi() ? 14 : 7, hi() ? 9 : 4).scale(rx, ry, rz).translate(x, y, z), col, tint);
const paint = { col: W1, tint: 1 };
// small parts: rounded in the gallery, plain boxes at district detail (a rounded box costs ~108 triangles even at its lowest setting)
const rb = (k, sx, sy, sz, r, x, y, z, col, tint) => hi() ? k.rbox(sx, sy, sz, r, x, y, z, col, tint) : k.box(sx, sy, sz, x, y, z, col, tint);
const plateL = (k, x, y, w, h, col, rear) => hi() ? plate(k, x, y, w, h, col, rear) : k.box(0.025, h, w, x + (rear ? -0.012 : 0.012), y, 0, col);

// ---------------------------------------------------------------- Bajaj RE auto-rickshaw (~2.64 x 1.30 x 1.71 m, wheelbase 2.0 m)
// green tub, yellow canvas hood, egg-shaped front cowl with one headlamp, open sides with rolled curtains, bench at the back
export function bajajAuto() {
  const k = new Kit(), H = hi(), Y = [0.93, 0.6, 0.02], Yd = [0.75, 0.47, 0.03], LIN = [0.16, 0.15, 0.13], SEAT = [0.08, 0.08, 0.09];
  // wheels: 4.00-8 tyres, one in front, two at the back under the arches
  k.wheel(0.2, 0.1, 1.02, 0.2, 0);
  for (const s of [1, -1]) k.wheel(0.21, 0.12, -0.95, 0.21, s * 0.575);
  // passenger tub sides: high rear quarter sweeping down along the entry, arch over the rear wheel
  const wall = [[0.14, 0.31], [-0.63, 0.31], [-0.63, 0.53, -0.95, 0.53], [-1.27, 0.53, -1.27, 0.31], [-1.3, 0.31], [-1.33, 0.31, -1.33, 0.4], [-1.33, 0.94],
    [-1.33, 0.99, -1.27, 0.99], [-0.98, 0.99], [-0.86, 0.99, -0.83, 0.88], [-0.79, 0.74, -0.64, 0.73], [-0.02, 0.7], [0.14, 0.69, 0.14, 0.56]];
  for (const s of [1, -1]) ext(k, wall, s > 0 ? 0.55 : -0.645, s > 0 ? 0.645 : -0.55, W1, 1);
  rb(k, 0.07, 0.66, 1.24, 0.03, -1.32, 0.65, 0, W1, 1);                                           // rear panel (engine cover)
  rb(k, 1.5, 0.12, 1.12, 0.04, -0.58, 0.4, 0, DARK);                                               // passenger floor
  rb(k, 0.72, 0.15, 0.74, 0.05, 0.48, 0.4, 0, W1, 1);                                              // driver footwell
  // front cowl: egg-shaped from the front (narrow above the wheel, widest under the dash), driver side and dash top dark
  nose(k, [[0.35, 1.1, 0.93, 0.13], [0.44, 1.22, 0.84, 0.26], [0.58, 1.28, 0.79, 0.37], [0.74, 1.3, 0.77, 0.45], [0.88, 1.29, 0.77, 0.5], [0.98, 1.25, 0.78, 0.51],
    [1.04, 1.16, 0.8, 0.48], [1.065, 1.06, 0.82, 0.42]], 2.4, 2.6, H ? 28 : 14,
    (c, n) => n.y > 0.85 && c.y > 1.06 ? { col: PLASTIC } : c.x < 0.9 && n.x < -0.2 ? { col: PLASTIC } : paint);
  // front fork + mudguard
  fender(k, 1.02, 0.2, 0.225, 0.245, -0.25, 2.5, 0.14, DARK);
  for (const s of H ? [1, -1] : [1]) bar(k, [1.02, 0.2, s * 0.08], [0.97, 0.5, s * 0.08], 0.022, DARK);
  // headlamp in a pod on the cowl, chrome rim; indicators high on the cowl flanks
  ell(k, 0.07, 0.1, 0.1, 1.29, 0.84, 0, W1, 1);
  ell(k, 0.03, 0.078, 0.078, 1.345, 0.84, 0, LAMP);
  if (H) k.add(new THREE.TorusGeometry(0.08, 0.011, 6, 20).rotateY(Math.PI / 2).translate(1.35, 0.84, 0), CHROME);
  k.em(EMIT.MARKER, kk => { for (const s of [1, -1]) ell(kk, 0.03, 0.028, 0.045, 1.18, 0.965, s * 0.42, AMBER); });
  plateL(k, 1.262, 0.56, 0.28, 0.11, PLATE.yellow, false);
  // windscreen in a black frame, top-hung wiper, round mirrors on stalks
  slab(k, 0.985, 1.04, 0.905, 1.6, 0.03, 1.08, DARK);
  slab(k, 0.997, 1.07, 0.917, 1.57, 0.03, 0.98, GLASS);
  if (H) bar(k, [1.0, 1.55, 0.12], [1.02, 1.2, 0.02], 0.007, DARK);
  for (const s of [1, -1]) { if (H) bar(k, [0.95, 1.22, s * 0.54], [0.98, 1.33, s * 0.68], 0.01, DARK); ell(k, 0.018, 0.055, 0.065, 0.98, 1.35, s * 0.7, DARK); }
  // handlebar + column behind the cowl
  bar(k, [0.72, 1.02, -0.34], [0.72, 1.02, 0.34], 0.014, DARK); if (H) bar(k, [0.72, 1.02, 0], [0.8, 0.88, 0], 0.025, DARK);
  // canvas hood: short valance over the open sides, skirt down to the body over the rear quarter, rounded back with a rear window
  hood(k, [[0.975, 1.62, 1.555, 0.6], [0.94, 1.7, 1.53, 0.645], [0.82, 1.725, 1.53, 0.665], [0.3, 1.745, 1.53, 0.67], [-0.5, 1.745, 1.53, 0.67], [-0.72, 1.74, 1.47, 0.67],
    [-0.84, 1.73, 1.26, 0.67], [-0.9, 1.72, 1.06, 0.67], [-0.98, 1.7, 0.99, 0.665], [-1.1, 1.65, 0.99, 0.66], [-1.2, 1.55, 0.99, 0.655], [-1.28, 1.4, 0.99, 0.645],
    [-1.33, 1.2, 0.99, 0.63], [-1.355, 1.05, 0.99, 0.6]], 0.025, 0.16, H ? 4 : 2,
    (c, n) => { const o = n.x * (c.x + 0.2) + n.y * (c.y - 1.2) + n.z * c.z; if (o < 0) return { col: LIN };
      if (n.x < -0.45 && c.y > 1.16 && c.y < 1.5 && Math.abs(c.z) < 0.38) return { col: [0.07, 0.08, 0.09] }; return { col: Y }; });
  // rolled side curtains under the valance, hood pillar behind the driver
  for (const s of [1, -1]) { bar(k, [0.76, 1.52, s * 0.655], [-0.7, 1.52, s * 0.655], 0.034, Yd, H ? 10 : 5); bar(k, [0.12, 0.7, s * 0.6], [0.12, 1.54, s * 0.63], 0.016, DARK); }
  if (H) bar(k, [0.1, 1.2, -0.6], [0.1, 1.2, 0.6], 0.013, CHROME);
  // driver seat, rear bench with a reclined backrest, spare wheel standing behind it
  rb(k, 0.3, 0.1, 0.48, 0.04, 0.3, 0.73, 0, SEAT); rb(k, 0.18, 0.22, 0.3, 0.03, 0.3, 0.57, 0, DARK);
  rb(k, 0.46, 0.12, 1.1, 0.05, -0.82, 0.7, 0, SEAT); rb(k, 0.44, 0.2, 1.1, 0.03, -0.82, 0.55, 0, DARK);
  k.add(new THREE.BoxGeometry(0.1, 0.46, 1.1).rotateZ(0.14).translate(-1.12, 1.0, 0), SEAT);
  if (H) { k.add(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 16).rotateZ(Math.PI / 2).translate(-1.24, 1.0, 0), TYRE); k.add(new THREE.CylinderGeometry(0.11, 0.11, 0.105, 12).rotateZ(Math.PI / 2).translate(-1.24, 1.0, 0), CHROME); }
  // rear: tall tail lamps at the corners, amber indicators, engine louvres, yellow plate, bumper bar
  for (const s of [1, -1]) rb(k, 0.04, 0.17, 0.08, 0.015, -1.365, 0.81, s * 0.52, TAIL);
  k.em(EMIT.MARKER, kk => { for (const s of [1, -1]) rb(kk, 0.035, 0.06, 0.08, 0.015, -1.365, 0.67, s * 0.52, AMBER); });
  if (H) for (let i = 0; i < 4; i++) rb(k, 0.02, 0.025, 0.56, 0.008, -1.362, 0.6 + i * 0.06, 0, DARK); else k.box(0.02, 0.2, 0.56, -1.362, 0.69, 0, DARK);
  plateL(k, -1.355, 0.45, 0.3, 0.14, PLATE.yellow, true);
  if (H) { bar(k, [-1.41, 0.34, -0.48], [-1.41, 0.34, 0.48], 0.02, DARK); for (const s of [1, -1]) bar(k, [-1.41, 0.34, s * 0.4], [-1.33, 0.38, s * 0.4], 0.015, DARK); }
  rider(k, 0.3, 0.78, false, false, { hands: [[0.72, 1.03, 0.3], [0.72, 1.03, -0.3]], feet: [[0.68, 0.5, 0.15], [0.68, 0.5, -0.15]] });
  return k.build();
}

// ---------------------------------------------------------------- e-rickshaw "toto" (~2.75 x 1.05 x 1.8 m, wheelbase 2.0 m)
// low painted tub, pointed nose with one lamp, big chrome-framed windscreen, flat roof on thin posts, two benches facing each other
export function toto() {
  const k = new Kit(), H = hi(), SEAT = [0.42, 0.08, 0.08], LIN = [0.8, 0.8, 0.78];
  k.wheel(0.235, 0.09, 1.05, 0.235, 0);
  for (const s of [1, -1]) k.wheel(0.235, 0.09, -0.95, 0.235, s * 0.43);
  // tub sides: high under the two benches, step-in gap between them, low sill beside the driver, arch over the rear wheel
  const wall = [[0.6, 0.3], [-0.65, 0.3], [-0.65, 0.57, -0.95, 0.57], [-1.25, 0.57, -1.25, 0.3], [-1.33, 0.3], [-1.37, 0.3, -1.37, 0.38], [-1.37, 0.78],
    [-1.37, 0.82, -1.33, 0.82], [-0.84, 0.82], [-0.8, 0.82, -0.8, 0.77], [-0.8, 0.65], [-0.77, 0.61, -0.71, 0.61], [-0.36, 0.61], [-0.3, 0.61, -0.3, 0.67], [-0.3, 0.78],
    [-0.3, 0.82, -0.26, 0.82], [0.12, 0.82], [0.17, 0.82, 0.18, 0.76], [0.22, 0.6], [0.27, 0.56, 0.34, 0.56], [0.56, 0.56], [0.62, 0.56, 0.62, 0.5], [0.62, 0.34]];
  for (const s of [1, -1]) ext(k, wall, s > 0 ? 0.455 : -0.51, s > 0 ? 0.51 : -0.455, W1, 1, 0.025);
  rb(k, 0.06, 0.5, 1.0, 0.025, -1.36, 0.56, 0, W1, 1);                                          // rear panel
  rb(k, 1.98, 0.09, 0.92, 0.03, -0.38, 0.42, 0, DARK);                                           // floor
  rb(k, 1.0, 0.15, 0.7, 0.03, -0.88, 0.3, 0, DARK);                                              // battery box + rear axle
  rb(k, 0.36, 0.06, 0.44, 0.02, 0.74, 0.45, 0, DARK);                                            // driver footboard
  // pointed nose: narrow over the front wheel, ridge down the middle, dark back and dash top
  nose(k, [[0.46, 1.2, 0.86, 0.13], [0.56, 1.29, 0.78, 0.22], [0.72, 1.31, 0.72, 0.32], [0.88, 1.26, 0.7, 0.39], [0.98, 1.2, 0.7, 0.43], [1.04, 1.12, 0.71, 0.44],
    [1.075, 1.03, 0.73, 0.42]], 1.7, 2.6, H ? 28 : 14, (c, n) => n.y > 0.85 && c.y > 1.07 ? { col: DARK } : c.x < 0.84 && n.x < -0.2 ? { col: PLASTIC } : paint);
  // painted front mudguard, chrome telescopic fork
  fender(k, 1.05, 0.235, 0.255, 0.28, -0.35, 2.75, 0.13, W1, 1);
  for (const s of [1, -1]) bar(k, [1.05, 0.235, s * 0.065], [0.97, 0.6, s * 0.065], 0.02, CHROME);
  // round headlamp in a chrome bezel on the ridge, indicators on the nose flanks, green plate low on the nose
  ell(k, 0.06, 0.095, 0.095, 1.245, 0.86, 0, W1, 1);
  ell(k, 0.028, 0.075, 0.075, 1.295, 0.86, 0, LAMP);
  if (H) k.add(new THREE.TorusGeometry(0.077, 0.01, 6, 20).rotateY(Math.PI / 2).translate(1.3, 0.86, 0), CHROME);
  k.em(EMIT.MARKER, kk => { for (const s of [1, -1]) ell(kk, 0.03, 0.026, 0.04, 1.12, 0.96, s * 0.3, AMBER); });
  plateL(k, 1.22, 0.53, 0.2, 0.1, PLATE.green, false);
  // big windscreen in a chrome frame, wiper, mirrors on the frame
  slab(k, 1.02, 1.08, 0.95, 1.7, 0.02, 0.9, GLASS);
  for (const s of [1, -1]) { bar(k, [1.025, 1.06, s * 0.465], [0.95, 1.75, s * 0.465], 0.018, CHROME);
    if (H) bar(k, [0.99, 1.38, s * 0.47], [1.0, 1.42, s * 0.6], 0.008, CHROME); ell(k, 0.016, 0.05, 0.06, 1.0, 1.44, s * 0.62, DARK); }
  bar(k, [0.955, 1.71, -0.47], [0.955, 1.71, 0.47], 0.018, CHROME); bar(k, [1.025, 1.08, -0.47], [1.025, 1.08, 0.47], 0.016, CHROME);
  if (H) bar(k, [1.035, 1.12, 0.06], [1.0, 1.45, 0.2], 0.007, DARK);
  // handlebar
  bar(k, [0.8, 1.12, -0.34], [0.8, 1.12, 0.34], 0.014, CHROME); if (H) { bar(k, [0.8, 1.12, 0], [0.93, 0.92, 0], 0.025, DARK); for (const s of [1, -1]) bar(k, [0.8, 1.12, s * 0.26], [0.8, 1.12, s * 0.36], 0.022, DARK); }
  // flat roof: rounded corners in plan, thick rim, light lining
  { const r = 0.12, x0 = -1.42, x1 = 1.1, w = 0.545, sh = new THREE.Shape();
    sh.moveTo(x0 + r, -w); sh.lineTo(x1 - r, -w); sh.quadraticCurveTo(x1, -w, x1, -w + r); sh.lineTo(x1, w - r); sh.quadraticCurveTo(x1, w, x1 - r, w);
    sh.lineTo(x0 + r, w); sh.quadraticCurveTo(x0, w, x0, w - r); sh.lineTo(x0, -w + r); sh.quadraticCurveTo(x0, -w, x0 + r, -w);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1, curveSegments: H ? 5 : 2 });
    k.add(g.rotateX(-Math.PI / 2).translate(0, 1.76, 0), W1, 1);
    k.box(2.44, 0.012, 1.0, -0.16, 1.742, 0, LIN); }
  // posts and side rails (chrome tube)
  for (const s of [1, -1]) {
    for (const x of [0.14, -1.33]) bar(k, [x, 0.8, s * 0.485], [x, 1.75, s * 0.485], 0.016, CHROME);
    if (H) for (const x of [-0.3, -0.82]) bar(k, [x, 0.8, s * 0.485], [x, 1.05, s * 0.485], 0.014, CHROME);
    bar(k, [0.14, 1.05, s * 0.485], [-0.3, 1.05, s * 0.485], 0.014, CHROME); bar(k, [-0.82, 1.05, s * 0.485], [-1.33, 1.05, s * 0.485], 0.014, CHROME); }
  bar(k, [-1.33, 1.05, -0.485], [-1.33, 1.05, 0.485], 0.014, CHROME); if (H) bar(k, [-1.33, 1.3, -0.485], [-1.33, 1.3, 0.485], 0.014, CHROME);
  // driver seat; front bench faces back (backrest behind the driver), rear bench faces forward
  rb(k, 0.28, 0.09, 0.42, 0.04, 0.38, 0.8, 0, DARK);
  rb(k, 0.4, 0.1, 0.88, 0.04, -0.06, 0.8, 0, SEAT); rb(k, 0.36, 0.3, 0.86, 0.02, -0.06, 0.6, 0, DARK);
  rb(k, 0.08, 0.42, 0.88, 0.03, 0.15, 1.08, 0, SEAT);
  rb(k, 0.4, 0.1, 0.88, 0.04, -1.1, 0.8, 0, SEAT); rb(k, 0.36, 0.3, 0.86, 0.02, -1.1, 0.6, 0, DARK);
  k.add(new THREE.BoxGeometry(0.08, 0.42, 0.88).rotateZ(-0.12).translate(-1.3, 1.07, 0), SEAT);
  // rear: tail lamps at the corners, amber indicators, green EV plate, step bar
  for (const s of [1, -1]) rb(k, 0.04, 0.09, 0.14, 0.02, -1.395, 0.7, s * 0.36, TAIL);
  k.em(EMIT.MARKER, kk => { for (const s of [1, -1]) rb(kk, 0.035, 0.05, 0.08, 0.015, -1.395, 0.59, s * 0.36, AMBER); });
  plateL(k, -1.39, 0.5, 0.22, 0.13, PLATE.green, true);
  if (H) { bar(k, [-1.45, 0.34, -0.38], [-1.45, 0.34, 0.38], 0.018, CHROME); for (const s of [1, -1]) bar(k, [-1.45, 0.34, s * 0.32], [-1.37, 0.36, s * 0.32], 0.014, CHROME); }
  rider(k, 0.4, 0.84, false, false, { hands: [[0.8, 1.12, 0.3], [0.8, 1.12, -0.3]], feet: [[0.68, 0.5, 0.14], [0.68, 0.5, -0.14]] });
  return k.build();
}
