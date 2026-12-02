// Two-wheelers (with riders) and bicycles / cycle-rickshaw. x forward (nose +x), y up, z across (+z = right side); metres.
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE, Kit, GLASS, TYRE, CHROME, LAMP, TAIL, SKIN, HAIR, W1, EMIT, DARK, PLASTIC, AMBER, DRLC, PLATE, hi, slab, alloy, plate, rider, tyreT } from './common.js';

const PI = Math.PI, D = PI / 180;
const SILVER = [0.6, 0.61, 0.64], BRIGHT = [0.78, 0.8, 0.83], GREY = [0.24, 0.24, 0.26], RUB = [0.035, 0.035, 0.04], BROWN = [0.22, 0.13, 0.07];
const plt = (k, x, y, w, h, col) => rb(k, 0.025, h, w, 0.01, x - 0.012, y, 0, col);   // rear number plate
const v3 = a => new THREE.Vector3(a[0], a[1], a[2] || 0);
// rounded box in the gallery, plain box in the district (cheap)
const rb = (k, sx, sy, sz, r, x, y, z, col, tint = 0) => k.add(hi() ? new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(r, sx / 2.05, sy / 2.05, sz / 2.05)).translate(x, y, z) : new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), col, tint);

// round tube between two points (radius r at a, r2 at b)
function tube(k, a, b, r, col, tint = 0, r2 = r, n) {
  const A = v3(a), B = v3(b), d = B.clone().sub(A), L = d.length();
  const g = new THREE.CylinderGeometry(r2, r, L, n || (hi() ? 8 : 4), 1, !hi());
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); return k.add(g, col, tint);
}
const path = (k, pts, r, col, tint = 0, n) => { for (let i = 1; i < pts.length; i++) tube(k, pts[i - 1], pts[i], r, col, tint, r, n);
  if (hi()) for (let i = 1; i < pts.length - 1; i++) k.add(new THREE.SphereGeometry(r, 6, 4).translate(...v3(pts[i]).toArray()), col, tint); };
// ellipsoid
const ell = (k, rx, ry, rz, x, y, z, col, tint = 0, ws, hs) =>
  k.add(new THREE.SphereGeometry(1, ws || (hi() ? 16 : 6), hs || (hi() ? 10 : 3)).scale(rx, ry, rz).translate(x, y, z), col, tint);
// flat bar between two side points (x, y), height h, thickness dz, at z
function bar(k, a, b, h, dz, z, col, tint = 0) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return k.add(new THREE.BoxGeometry(L, h, dz).rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z), col, tint); }
// side profile (x, y; [cx, cy, x, y] = curve) extruded across width w, rounded edges, centred on z
function prof(k, pts, w, col, tint = 0, bevel = 0.05, z = 0) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
  for (const q of pts.slice(1)) { if (q.length === 4) sh.quadraticCurveTo(q[0], q[1], q[2], q[3]); else sh.lineTo(q[0], q[1]); } sh.closePath();
  const H = hi(), bv = H ? bevel : 0, d = Math.max(0.01, w - 2 * bv);
  if (!H && bevel) { const o = sh.getPoints(2); sh.curves = []; sh.setFromPoints(o); }
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bv > 0, bevelThickness: bv, bevelSize: bv * 0.8, bevelSegments: 2, curveSegments: H ? 8 : 2 });
  g.translate(0, 0, z - d / 2);
  if (H && bv) { g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = mergeVertices(g, 1e-4); m.computeVertexNormals(); return k.add(m, col, tint); }
  return k.add(g, col, tint);
}
// fender / mudguard: annular arc around (cx, cy), inner radius R, thickness t, from angle a0 to a1 (degrees, 0 = forward, 90 = up)
function arc(k, cx, cy, R, t, a0, a1, w, col, tint = 0, z = 0, cs) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, R + t, a0 * D, a1 * D, false); sh.absarc(0, 0, R, a1 * D, a0 * D, true);
  const H = hi(), b = Math.min(0.012, w / 4), g = new THREE.ExtrudeGeometry(sh, { depth: w - 2 * b, bevelEnabled: H, bevelThickness: b, bevelSize: b * 0.6, bevelSegments: 1, curveSegments: cs || (H ? 18 : 4) });
  g.translate(cx, cy, z - (w - 2 * b) / 2); return k.add(g, col, tint);
}
// wheel: tyre (outer radius R, section tr), rim, hub and spokes (wire) or cast spokes (o.cast = count)
function wheel(k, x, R, tr, o = {}) {
  const H = hi(), rr = R - tr, z = o.z || 0, rim = rr - tr * 0.85, hub = o.hub || 0.055, hw = o.hubW || 0.1;
  k.add(tyreT(rr, tr).translate(x, R, z), TYRE);
  k.add(new THREE.CylinderGeometry(hub, hub, hw, H ? 16 : 6).rotateX(PI / 2).translate(x, R, z), o.hubCol || SILVER);
  if (!H) { if (o.cast) k.add(new THREE.CylinderGeometry(rim, rim, 0.03, 8).rotateX(PI / 2).translate(x, R, z), o.rim || GREY); return; }
  k.add(new THREE.TorusGeometry(rim, o.cast ? 0.018 : 0.011, 5, 28).scale(1, 1, o.cast ? 2.2 : 1.6).translate(x, R, z), o.rim || BRIGHT);
  if (o.cast) { for (let i = 0; i < o.cast; i++) { const a = i / o.cast * PI * 2 + 0.3;
      for (const s of [-1, 1]) { const b = a + s * 0.12;
        tube(k, [x + Math.cos(a) * hub, R + Math.sin(a) * hub, z], [x + Math.cos(b) * rim, R + Math.sin(b) * rim, z], 0.012, o.rim || GREY, 0, 0.008, 5); } }
    return; }
  const N = o.spokes || 36;
  for (let i = 0; i < N; i++) { const a = i / N * PI * 2, s = i % 2 ? 1 : -1, a2 = a + s * 0.5;
    tube(k, [x + Math.cos(a2) * hub * 0.9, R + Math.sin(a2) * hub * 0.9, z + s * hw * 0.42], [x + Math.cos(a) * rim, R + Math.sin(a) * rim, z], 0.0025, BRIGHT, 0, 0.0025, 3); }
}
// coil-over shock absorber
function shock(k, a, b, z) { tube(k, [...a, z], [...b, z], 0.016, SILVER);
  if (hi()) { const A = v3([...a, z]), B = v3([...b, z]); for (let i = 1; i < 7; i++) { const p = A.clone().lerp(B, 0.12 + i * 0.09);
      k.add(new THREE.TorusGeometry(0.028, 0.007, 3, 8).rotateX(PI / 2).rotateZ(Math.atan2(B.y - A.y, B.x - A.x) - PI / 2).translate(p.x, p.y, p.z), CHROME); } }
  else tube(k, v3([...a, z]).lerp(v3([...b, z]), 0.2).toArray(), v3([...a, z]).lerp(v3([...b, z]), 0.75).toArray(), 0.028, CHROME); }
// indicator on a short stalk
function blinker(k, x, y, z, s) { if (hi()) tube(k, [x + 0.04 * s, y, z * 0.6], [x, y, z], 0.008, DARK);
  if (hi()) ell(k, 0.03, 0.022, 0.022, x, y, z, AMBER, 0, 10, 6); else k.box(0.05, 0.035, 0.04, x, y, z, AMBER); }   // amber, no steady night glow
// mirror on a stalk from the bar
function mirror(k, x, y, z, round) { if (!hi()) return; tube(k, [x, y, z], [x - 0.03, y + 0.15, z * 1.2], 0.006, DARK);
  ell(k, 0.01, round ? 0.04 : 0.032, round ? 0.04 : 0.055, x - 0.035, y + 0.17, z * 1.2, DARK, 0, 12, 8); }
// handlebar: centre clamp at (x, y), grips back to (gx, gy, +-gz)
function bars(k, x, y, gx, gy, gz, col) {
  path(k, [[gx, gy, -gz + 0.08], [x, y, -0.12], [x, y, 0.12], [gx, gy, gz - 0.08]], 0.013, col);
  for (const s of [1, -1]) { tube(k, [gx + (x - gx) * 0.1, gy, s * (gz - 0.1)], [gx, gy, s * (gz + 0.03)], 0.019, RUB);
    if (hi()) tube(k, [gx + 0.02, gy, s * (gz - 0.1)], [gx + 0.12, gy - 0.01, s * (gz - 0.02)], 0.007, SILVER); }   // levers
}

export function splendor() {   // Hero Splendor+: 18" spoke wheels, round headlamp cowl, slim tank, forward-pointing finned cylinder, long bench seat
  const k = new Kit(), H = hi(), R = 0.31, fx = 0.62, rx = -0.615;
  wheel(k, fx, R, 0.044, { spokes: 36, hub: 0.07 }); wheel(k, rx, R, 0.048, { spokes: 36, hub: 0.08, hubW: 0.12 });
  arc(k, fx, R, 0.33, 0.012, 15, 125, 0.1, DARK);                                                // front mudguard
  arc(k, rx, R, 0.335, 0.012, 55, 165, 0.12, DARK);                                              // rear mudguard
  // fork: silver sliders + chrome stanchions, raked
  for (const s of [1, -1]) { tube(k, [fx, R, s * 0.075], [0.53, 0.57, s * 0.075], 0.024, SILVER); tube(k, [0.53, 0.57, s * 0.075], [0.42, 0.9, s * 0.075], 0.017, CHROME); }
  tube(k, [0.43, 0.76], [0.39, 0.92], 0.035, DARK);                                              // steering head
  // headlamp cowl (painted), round lens, visor
  ell(k, 0.1, 0.105, 0.115, 0.5, 0.87, 0, W1, 1); ell(k, 0.025, 0.08, 0.085, 0.585, 0.87, 0, LAMP);
  if (H) k.add(new THREE.TorusGeometry(0.083, 0.008, 6, 24).rotateY(PI / 2).translate(0.585, 0.87, 0), CHROME);
  prof(k, [[0.47, 0.94], [0.58, 0.955], [0.62, 0.955, 0.6, 0.93], [0.47, 0.96]], 0.16, DARK, 0, 0.01);   // visor
  for (const s of [1, -1]) blinker(k, 0.49, 0.86, s * 0.17, 1);
  k.box(0.03, 0.1, 0.18, 0.88, 0.54, 0, DARK); k.rbox(0.012, 0.09, 0.17, 0.005, 0.9, 0.54, 0, PLATE.white);   // front mudguard plate
  ell(k, 0.065, 0.05, 0.11, 0.43, 0.99, 0, DARK); if (H) ell(k, 0.01, 0.035, 0.08, 0.385, 1.02, 0, GLASS);   // speedo console
  bars(k, 0.41, 0.97, 0.31, 0.99, 0.32, CHROME);
  for (const s of [1, -1]) mirror(k, 0.37, 0.99, s * 0.2);
  // frame down tube, fuel tank with fuel cap and knee graphic
  tube(k, [0.42, 0.8], [0.22, 0.42], 0.024, DARK); tube(k, [0.4, 0.86], [-0.12, 0.66], 0.022, DARK);
  prof(k, [[0.37, 0.83], [0.37, 0.9], [0.36, 0.95, 0.27, 0.95], [0.06, 0.93], [-0.03, 0.92, -0.03, 0.86], [-0.01, 0.81], [0.15, 0.79, 0.37, 0.83]], 0.3, W1, 1, 0.07);
  k.add(new THREE.CylinderGeometry(0.035, 0.035, 0.015, H ? 14 : 6).translate(0.22, 1.015, 0), CHROME);
  for (const s of [1, -1]) { bar(k, [0.34, 0.9], [-0.01, 0.855], 0.03, 0.004, s * 0.153, SILVER); if (H) { bar(k, [0.31, 0.875], [0.03, 0.835], 0.012, 0.004, s * 0.155, [0.8, 0.1, 0.1]); bar(k, [0.3, 0.905], [0.06, 0.875], 0.008, 0.004, s * 0.155, [0.95, 0.6, 0.1]); } }
  // engine: light-alloy crankcase, grey side covers, forward finned barrel with a silver head
  rb(k, 0.36, 0.24, 0.22, 0.06, 0.0, 0.38, 0, [0.46, 0.47, 0.49]);
  ell(k, 0.1, 0.09, 0.025, 0.03, 0.37, 0.11, GREY); ell(k, 0.09, 0.08, 0.025, -0.02, 0.38, -0.11, GREY);
  const cyl = (t, w) => [0.12 + t * 0.22, 0.44 + t * 0.08];
  if (H) { for (let i = 0; i < 6; i++) { const [cx, cy] = cyl(i / 5); k.add(new THREE.BoxGeometry(0.014, 0.18, 0.14).rotateZ(-0.35).translate(cx, cy, 0), i % 2 ? SILVER : BRIGHT); }
    tube(k, [0.1, 0.43], [0.36, 0.53], 0.055, GREY); }
  else k.add(new THREE.BoxGeometry(0.24, 0.17, 0.16).rotateZ(0.35).translate(0.24, 0.48, 0), SILVER);
  rb(k, 0.09, 0.12, 0.15, 0.03, 0.385, 0.545, 0, SILVER);                                        // cylinder head
  // side panels (painted) and dark air box below the seat
  k.box(0.22, 0.16, 0.2, -0.17, 0.52, 0, DARK);
  prof(k, [[-0.04, 0.6], [-0.06, 0.74], [-0.36, 0.75], [-0.3, 0.6]], 0.27, W1, 1, 0.035);
  // bench seat, tail cowl, tail lamp, grab rail
  prof(k, [[0.03, 0.78], [0.05, 0.82, -0.02, 0.83], [-0.3, 0.82], [-0.6, 0.83], [-0.66, 0.83, -0.65, 0.79], [-0.6, 0.76], [0.02, 0.76]], 0.25, DARK, 0, 0.055);
  prof(k, [[-0.38, 0.69], [-0.38, 0.76], [-0.7, 0.78], [-0.76, 0.78, -0.76, 0.73], [-0.7, 0.66]], 0.22, W1, 1, 0.035);
  rb(k, 0.05, 0.065, 0.13, 0.02, -0.785, 0.735, 0, TAIL);
  for (const s of [1, -1]) { path(k, [[-0.4, 0.8, s * 0.14], [-0.64, 0.82, s * 0.13], [-0.7, 0.83, s * 0.08]], 0.012, CHROME); blinker(k, -0.73, 0.69, s * 0.15, -1); }
  tube(k, [-0.7, 0.83, -0.08], [-0.7, 0.83, 0.08], 0.012, CHROME);
  plt(k, -0.86, 0.6, 0.2, 0.11, PLATE.white); k.box(0.02, 0.2, 0.08, -0.84, 0.66, 0, DARK);
  // swingarm, twin shocks, chain guard (left), exhaust (right)
  for (const s of [1, -1]) { tube(k, [-0.1, 0.38, s * 0.1], [rx, R, s * 0.1], 0.02, DARK); shock(k, [rx + 0.06, R + 0.05], [-0.42, 0.74], s * 0.12); }
  bar(k, [0.04, 0.4], [rx + 0.02, R + 0.03], 0.08, 0.02, -0.12, DARK);
  path(k, [[0.34, 0.47, 0.05], [0.3, 0.26, 0.09], [0.05, 0.21, 0.14], [-0.05, 0.23, 0.15]], 0.02, GREY);
  tube(k, [-0.05, 0.23, 0.15], [-0.78, 0.44, 0.15], 0.048, DARK, 0, 0.056);
  tube(k, [-0.13, 0.275, 0.175], [-0.47, 0.375, 0.175], 0.036, CHROME, 0, 0.04);                 // chrome heat shield (upper front)
  tube(k, [-0.78, 0.44, 0.15], [-0.83, 0.455, 0.15], 0.04, CHROME, 0, 0.022);
  for (const s of [1, -1]) tube(k, [0.03, 0.33, s * 0.09], [0.03, 0.33, s * 0.22], 0.018, RUB);   // footpegs
  rider(k, -0.2, 0.825, true, false, { hands: [[0.31, 0.99, 0.29], [0.31, 0.99, -0.29]], feet: [[0.1, 0.33, 0.16], [0.1, 0.33, -0.16]] });
  return k.build();
}

export function activa() {     // Honda Activa 6G: step-through scooter, apron headlamp with chrome V, body-colour bar cowl, bulbous rear, 12" / 10" wheels
  const k = new Kit(), H = hi(), fx = 0.62, rx = -0.62, Rf = 0.235, Rr = 0.215;
  wheel(k, fx, Rf, 0.055, { cast: 5, hub: 0.06, rim: GREY }); wheel(k, rx, Rr, 0.06, { cast: 5, hub: 0.07, rim: GREY, hubW: 0.14 });
  arc(k, fx, Rf, 0.26, 0.015, 10, 150, 0.13, W1, 1);                                            // front mudguard
  for (const s of [1, -1]) tube(k, [fx, Rf, s * 0.07], [0.5, 0.6, s * 0.07], 0.022, SILVER);   // fork
  // front apron / leg shield (painted), headlamp on its top face, chrome V garnish, indicators
  prof(k, [[0.2, 0.33], [0.3, 0.42], [0.36, 0.52], [0.47, 0.6, 0.48, 0.76], [0.49, 0.9, 0.41, 0.95], [0.36, 0.95], [0.31, 0.56], [0.23, 0.42], [0.16, 0.33]], 0.44, W1, 1, 0.1);
  if (H) ell(k, 0.05, 0.075, 0.15, 0.528, 0.9, 0, CHROME, 0, 18, 8);
  ell(k, 0.045, 0.065, 0.135, 0.54, 0.9, 0, LAMP);
  for (const s of [1, -1]) tube(k, [0.572, 0.84, s * 0.08], [0.553, 0.64, 0], 0.011, CHROME);   // chrome V garnish
  for (const s of [1, -1]) ell(k, 0.025, 0.018, 0.03, 0.505, 0.88, s * 0.19, AMBER);
  // handlebar cowl, speedo, grips, mirrors
  ell(k, 0.12, 0.07, 0.2, 0.33, 1.06, 0, W1, 1); ell(k, 0.08, 0.05, 0.11, 0.3, 1.1, 0, DARK);
  if (H) ell(k, 0.01, 0.035, 0.07, 0.24, 1.12, 0, GLASS);
  for (const s of [1, -1]) { tube(k, [0.32, 1.05, s * 0.18], [0.3, 1.05, s * 0.34], 0.02, RUB); mirror(k, 0.33, 1.08, s * 0.2, true); }
  // floorboard with painted skirt
  rb(k, 0.52, 0.04, 0.34, 0.015, 0.0, 0.33, 0, DARK);
  rb(k, 0.58, 0.13, 0.32, 0.05, 0.0, 0.25, 0, W1, 1);
  // rear body (painted, bulbous), seat, grab rail
  prof(k, [[-0.26, 0.32], [-0.28, 0.58], [-0.78, 0.6], [-0.88, 0.6, -0.86, 0.53], [-0.82, 0.5, -0.72, 0.52], [-0.44, 0.55], [-0.36, 0.5, -0.34, 0.32]], 0.42, W1, 1, 0.13);
  ell(k, 0.3, 0.13, 0.2, -0.6, 0.5, 0, W1, 1);                                                    // swollen rear panel
  if (H) for (const s of [1, -1]) bar(k, [-0.36, 0.56], [-0.8, 0.6], 0.012, 0.004, s * 0.211, CHROME);   // side moulding
  prof(k, [[-0.22, 0.68], [-0.22, 0.72, -0.3, 0.73], [-0.56, 0.72], [-0.86, 0.74], [-0.91, 0.74, -0.89, 0.7], [-0.22, 0.66]], 0.31, DARK, 0, 0.05);
  for (const s of [1, -1]) path(k, [[-0.52, 0.7, s * 0.2], [-0.86, 0.73, s * 0.17], [-0.95, 0.72, s * 0.08]], 0.013, SILVER);
  tube(k, [-0.95, 0.72, -0.08], [-0.95, 0.72, 0.08], 0.013, SILVER);
  // tail lamp cluster, plate, rear mudguard
  rb(k, 0.07, 0.07, 0.3, 0.03, -0.95, 0.6, 0, TAIL);
  for (const s of [1, -1]) rb(k, 0.05, 0.04, 0.05, 0.015, -0.93, 0.6, s * 0.19, AMBER);
  arc(k, rx, Rr, 0.24, 0.012, 60, 165, 0.12, DARK);
  plt(k, -0.9, 0.42, 0.18, 0.1, PLATE.white);
  // engine unit (left), muffler (right)
  rb(k, 0.48, 0.16, 0.08, 0.04, -0.42, 0.3, -0.14, GREY);
  if (H) ell(k, 0.14, 0.07, 0.02, -0.45, 0.3, -0.18, SILVER);
  tube(k, [-0.32, 0.26, 0.15], [-0.84, 0.34, 0.15], 0.05, DARK, 0, 0.05); tube(k, [-0.42, 0.29, 0.19], [-0.76, 0.35, 0.19], 0.03, CHROME);
  rider(k, -0.4, 0.715, Math.random() < 0.6, Math.random() < 0.45, { hands: [[0.3, 1.05, 0.3], [0.3, 1.05, -0.3]], feet: [[0.0, 0.36, 0.11], [0.0, 0.36, -0.11]] });
  return k.build();
}

export function classic350() { // Royal Enfield Classic 350: round chrome headlamp + tiger-eye pilots, teardrop tank, valanced fenders, peashooter exhaust
  const k = new Kit(), H = hi(), fx = 0.695, rx = -0.695, Rf = 0.33, Rr = 0.325;
  wheel(k, fx, Rf, 0.045, { spokes: 32, hub: 0.075, rim: BRIGHT }); wheel(k, rx, Rr, 0.055, { spokes: 32, hub: 0.09, hubW: 0.13, rim: BRIGHT });
  arc(k, fx, Rf, 0.355, 0.014, 5, 150, 0.16, W1, 1);                                             // deep front fender
  arc(k, rx, Rr, 0.36, 0.014, 35, 178, 0.18, W1, 1);                                             // long rear fender
  if (H) for (const s of [1, -1]) { tube(k, [fx, Rf, s * 0.075], [fx + 0.22, Rf + 0.2, s * 0.075], 0.007, CHROME); tube(k, [fx, Rf, s * 0.075], [fx - 0.23, Rf + 0.18, s * 0.075], 0.007, CHROME); }
  // fork: chrome sliders, painted upper covers
  for (const s of [1, -1]) { tube(k, [fx, Rf, s * 0.085], [0.6, 0.6, s * 0.085], 0.026, SILVER); tube(k, [0.6, 0.6, s * 0.085], [0.5, 0.92, s * 0.085], 0.034, DARK); }
  // headlamp: painted casing, chrome bezel, lens; tiger-eye pilot lamps either side; round indicators
  k.add(new THREE.CylinderGeometry(0.1, 0.085, 0.14, H ? 22 : 9).rotateZ(PI / 2).translate(0.6, 0.93, 0), DARK);
  k.add(new THREE.CylinderGeometry(0.108, 0.108, 0.03, H ? 22 : 9).rotateZ(PI / 2).translate(0.675, 0.93, 0), CHROME);
  ell(k, 0.022, 0.092, 0.092, 0.69, 0.93, 0, LAMP);
  k.em(EMIT.DRL, kk => { for (const s of [1, -1]) { if (H) { kk.add(new THREE.CylinderGeometry(0.022, 0.019, 0.035, 12).rotateZ(PI / 2).translate(0.6, 0.93, s * 0.135), CHROME); ell(kk, 0.005, 0.018, 0.018, 0.613, 0.93, s * 0.135, DRLC, 0, 10, 6); } else kk.box(0.035, 0.035, 0.035, 0.6, 0.93, s * 0.135, DRLC); } });
  for (const s of [1, -1]) blinker(k, 0.56, 0.86, s * 0.2, 1);
  // round speedo pod, wide chrome bar, round mirrors
  k.add(new THREE.CylinderGeometry(0.055, 0.055, 0.05, H ? 18 : 6).rotateZ(0.5).translate(0.51, 1.06, 0), CHROME);
  if (H) ell(k, 0.01, 0.045, 0.045, 0.488, 1.09, 0, [0.85, 0.85, 0.8]);
  bars(k, 0.49, 1.03, 0.4, 1.07, 0.36, CHROME);
  for (const s of [1, -1]) mirror(k, 0.43, 1.06, s * 0.24, true);
  // frame, teardrop tank with rubber knee pads and badge
  tube(k, [0.5, 0.84], [0.28, 0.3], 0.026, DARK); tube(k, [0.48, 0.92], [-0.15, 0.74], 0.024, DARK);
  { const g = new THREE.LatheGeometry([[0, 0], [0.07, 0.01], [0.13, 0.05], [0.16, 0.13], [0.165, 0.24], [0.14, 0.36], [0.09, 0.44], [0, 0.47]].map(([r, h]) => new THREE.Vector2(r, h)), H ? 18 : 6);
    k.add(g.rotateZ(PI / 2).scale(1.08, 0.85, 1.02).translate(0.47, 0.93, 0), W1, 1); }
  if (H) for (const s of [1, -1]) { rb(k, 0.13, 0.08, 0.03, 0.02, 0.06, 0.9, s * 0.135, RUB); ell(k, 0.05, 0.03, 0.01, 0.25, 0.94, s * 0.158, CHROME); }
  k.add(new THREE.CylinderGeometry(0.04, 0.04, 0.02, H ? 14 : 6).translate(0.26, 1.04, 0), CHROME);
  // engine: tall finned barrel, black crankcase, round silver covers
  rb(k, 0.38, 0.22, 0.24, 0.06, 0.04, 0.37, 0, DARK);
  ell(k, 0.14, 0.12, 0.035, 0.06, 0.37, 0.12, SILVER); ell(k, 0.1, 0.1, 0.03, 0.0, 0.38, -0.12, SILVER);
  if (H) { for (let i = 0; i < 8; i++) k.add(new THREE.BoxGeometry(0.21 - i * 0.005, 0.012, 0.2 - i * 0.004).rotateZ(-0.12).translate(0.16 + i * 0.004, 0.52 + i * 0.033, 0), i % 2 ? SILVER : GREY);
    tube(k, [0.15, 0.48], [0.18, 0.78], 0.06, DARK); }
  else k.add(new THREE.BoxGeometry(0.2, 0.28, 0.18).rotateZ(-0.12).translate(0.17, 0.63, 0), GREY);
  // side boxes (painted): tool box left, battery box right
  for (const s of [1, -1]) { prof(k, [[-0.06, 0.74], [-0.4, 0.74], [-0.36, 0.52, -0.26, 0.5], [-0.14, 0.52]], 0.09, W1, 1, 0.03, s * 0.14);
    if (H) ell(k, 0.045, 0.026, 0.008, -0.24, 0.64, s * 0.19, CHROME, 0, 10, 6); }
  // split saddle (rider + pillion) in brown
  prof(k, [[0.0, 0.82], [0.02, 0.85, -0.05, 0.86], [-0.3, 0.85], [-0.42, 0.88, -0.44, 0.84], [-0.4, 0.8], [-0.02, 0.79]], 0.3, BROWN, 0, 0.055);
  prof(k, [[-0.5, 0.82], [-0.52, 0.86, -0.58, 0.86], [-0.76, 0.84], [-0.8, 0.84, -0.78, 0.8], [-0.52, 0.79]], 0.24, BROWN, 0, 0.04);
  for (const s of [1, -1]) path(k, [[-0.46, 0.79, s * 0.14], [-0.8, 0.8, s * 0.13], [-0.86, 0.8, s * 0.06]], 0.012, CHROME);
  tube(k, [-0.86, 0.8, -0.06], [-0.86, 0.8, 0.06], 0.012, CHROME);
  // tail lamp on the fender, plate, rear indicators
  const ta = 140 * D, tx = rx + Math.cos(ta) * 0.39, ty = Rr + Math.sin(ta) * 0.39;
  k.add(new THREE.CylinderGeometry(0.045, 0.05, 0.06, H ? 14 : 6).rotateZ(PI / 2 - 0.4).translate(tx - 0.01, ty + 0.02, 0), CHROME);
  ell(k, 0.012, 0.04, 0.045, tx - 0.045, ty + 0.03, 0, TAIL);
  plt(k, -1.06, 0.5, 0.2, 0.11, PLATE.white);
  for (const s of [1, -1]) blinker(k, -0.93, 0.66, s * 0.17, -1);
  // swingarm, shocks, chain guard, long chrome peashooter exhaust (right)
  for (const s of [1, -1]) { tube(k, [-0.1, 0.37, s * 0.11], [rx, Rr, s * 0.11], 0.024, DARK); shock(k, [rx + 0.04, Rr + 0.05], [-0.4, 0.8], s * 0.13); }
  bar(k, [0.06, 0.4], [rx + 0.03, Rr + 0.04], 0.09, 0.02, -0.13, DARK);
  path(k, [[0.24, 0.62, 0.06], [0.3, 0.4, 0.12], [0.18, 0.24, 0.15], [-0.25, 0.25, 0.16]], 0.024, CHROME);
  tube(k, [-0.25, 0.25, 0.16], [-0.98, 0.43, 0.17], 0.04, CHROME, 0, 0.052);
  k.add(new THREE.CylinderGeometry(0.052, 0.02, 0.07, H ? 14 : 6).rotateZ(PI / 2 - 0.24).translate(-1.01, 0.44, 0.17), CHROME);
  for (const s of [1, -1]) tube(k, [0.12, 0.33, s * 0.1], [0.12, 0.33, s * 0.24], 0.018, RUB);
  rider(k, -0.22, 0.855, true, false, { hands: [[0.4, 1.07, 0.32], [0.4, 1.07, -0.32]], feet: [[0.14, 0.35, 0.2], [0.14, 0.35, -0.2]] });
  return k.build();
}

// Indian roadster bicycle (Hero / Atlas): 28" wheels, painted frame, full chain cover, carrier, swept bars, sprung leather saddle
function roadster(k, o = {}) {
  const H = hi(), R = 0.355, fx = o.fx ?? 0.56, rx = o.rx ?? -0.56, B = [o.bx ?? 0.0, 0.3], S = [B[0] - 0.17, 0.88], HT = [fx - 0.2, 0.92], HB = [fx - 0.17, 0.74];
  wheel(k, fx, R, 0.022, { spokes: 36, hub: 0.03, hubW: 0.08 });
  if (!o.noRear) wheel(k, rx, R, 0.024, { spokes: 36, hub: 0.035, hubW: 0.1 });
  // frame (painted): top tube, down tube, seat tube, stays, fork
  tube(k, S, HT, 0.019, W1, 1); tube(k, B, HB, 0.021, W1, 1); tube(k, B, S, 0.019, W1, 1); tube(k, HB, HT, 0.025, W1, 1);
  if (H) tube(k, [S[0] + 0.02, S[1] - 0.12], [HB[0] + 0.01, HB[1] + 0.06], 0.014, W1, 1);              // second top tube (roadster)
  if (!o.noRear) for (const s of [1, -1]) { tube(k, [...B, s * 0.03], [rx, R, s * 0.05], 0.013, W1, 1); tube(k, [...S, s * 0.02], [rx, R, s * 0.05], 0.012, W1, 1); }
  for (const s of [1, -1]) path(k, [[HB[0], HB[1], s * 0.04], [fx - 0.02, R + 0.18, s * 0.05], [fx, R, s * 0.05]], 0.013, W1, 1);
  // mudguards
  arc(k, fx, R, 0.372, 0.006, 20, 150, 0.06, W1, 1);
  if (!o.noRear) arc(k, rx, R, 0.372, 0.006, 40, 175, 0.06, W1, 1);
  // stem, swept-back bars, bell, front reflector
  tube(k, HT, [HT[0] - 0.02, 1.06], 0.014, CHROME);
  path(k, [[HT[0] - 0.2, 1.04, -0.29], [HT[0] - 0.05, 1.06, -0.2], [HT[0] - 0.02, 1.06, 0], [HT[0] - 0.05, 1.06, 0.2], [HT[0] - 0.2, 1.04, 0.29]], 0.011, CHROME);
  for (const s of [1, -1]) tube(k, [HT[0] - 0.16, 1.04, s * 0.27], [HT[0] - 0.26, 1.04, s * 0.3], 0.017, BROWN);
  if (H) { k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 12).translate(HT[0] - 0.09, 1.08, -0.16), CHROME);
    for (const s of [1, -1]) tube(k, [HT[0] - 0.14, 1.04, s * 0.22], [fx - 0.05, R + 0.36, s * 0.05], 0.004, SILVER); }   // bell, rod brakes
  // small chrome headlamp on a bracket at the fork crown (front lens glows at night)
  const lx = HT[0] + 0.07, ly = 0.86; if (H) tube(k, [HB[0] + 0.01, ly, 0], [lx - 0.02, ly, 0], 0.006, DARK);
  k.add(new THREE.CylinderGeometry(0.035, 0.03, 0.05, H ? 14 : 6).rotateZ(PI / 2).translate(lx, ly, 0), CHROME);
  if (H) ell(k, 0.006, 0.03, 0.03, lx + 0.026, ly, 0, LAMP, 0, 12, 8); else k.box(0.01, 0.045, 0.045, lx + 0.026, ly, 0, LAMP);
  // saddle on a seat post, coil springs under it
  const sp = [S[0] - 0.03, S[1] + 0.1]; tube(k, S, sp, 0.013, CHROME);
  prof(k, [[sp[0] + 0.12, sp[1] + 0.03], [sp[0] + 0.12, sp[1] + 0.06, sp[0] + 0.06, sp[1] + 0.065], [sp[0] - 0.12, sp[1] + 0.07], [sp[0] - 0.15, sp[1] + 0.07, sp[0] - 0.14, sp[1] + 0.03]], 0.12, BROWN, 0, 0.04);
  if (H) for (const s of [1, -1]) k.add(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 8).translate(sp[0] - 0.1, sp[1] + 0.005, s * 0.05), CHROME);
  // chainwheel, cranks, pedals, full chain cover (right side, painted)
  const cz = o.noRear ? 0.128 : 0.1;   // enclosed in the full chain case on the roadster
  k.add(new THREE.CylinderGeometry(0.1, 0.1, 0.012, H ? 24 : 8).rotateX(PI / 2).translate(B[0], B[1], cz), SILVER);
  if (H && o.noRear) k.add(new THREE.TorusGeometry(0.1, 0.008, 4, 24).translate(B[0], B[1], cz + 0.002), CHROME);
  const ca = o.crank ?? 1.2, cr = 0.17, pd = [];
  for (const s of [1, -1]) { const a = ca + (s > 0 ? 0 : PI), px = B[0] + Math.cos(a) * cr, py = B[1] + Math.sin(a) * cr; pd.push([px, py, s * 0.15]);
    tube(k, [B[0], B[1], s * 0.14], [px, py, s * 0.145], 0.012, SILVER); k.box(0.09, 0.025, 0.08, px, py, s * 0.18, RUB); }
  if (!o.noRear) { const g = [[B[0] + 0.125, B[1]], [B[0] + 0.125, B[1] + 0.12, B[0], B[1] + 0.12], [rx + 0.02, R + 0.035], [rx - 0.015, R, rx + 0.02, R - 0.035], [B[0], B[1] - 0.12], [B[0] + 0.125, B[1] - 0.12, B[0] + 0.125, B[1]]];
    prof(k, g, 0.04, W1, 1, 0.012, 0.1); }
  // rear carrier and red reflector
  if (!o.noRear) { k.box(0.42, 0.015, 0.14, rx + 0.12, R + 0.42, 0, DARK);
    for (const s of [1, -1]) { tube(k, [rx + 0.3, R + 0.42, s * 0.06], [S[0], S[1] - 0.03, s * 0.02], 0.007, DARK); tube(k, [rx - 0.06, R + 0.42, s * 0.06], [rx, R, s * 0.05], 0.007, DARK); }
    rb(k, 0.015, 0.05, 0.08, 0.01, rx - 0.1, R + 0.38, 0, TAIL); }
  return { sp, pd, grips: [[HT[0] - 0.21, 1.04, 0.28], [HT[0] - 0.21, 1.04, -0.28]] };
}

export function bicycle(rickshaw) {
  if (rickshaw) return cycleRickshaw();
  const k = new Kit(), f = roadster(k, { crank: 1.2 });
  rider(k, f.sp[0] - 0.02, f.sp[1] + 0.07, false, false, { hands: f.grips, feet: f.pd.map(p => [p[0] - 0.04, p[1] + 0.06, Math.sign(p[2]) * 0.14]), lean: 0.22 });
  return k.build();
}

function cycleRickshaw() {     // Indian passenger cycle-rickshaw: puller's bicycle front, raised bench on a two-wheel rear axle, folding hood
  const k = new Kit(), H = hi(), R = 0.355, ax = -0.78, tw = 0.5;
  const f = roadster(k, { fx: 1.02, bx: 0.42, noRear: true, crank: 1.2 });
  for (const s of [1, -1]) wheel(k, ax, R, 0.024, { spokes: 32, hub: 0.035, hubW: 0.08, z: s * tw });
  tube(k, [ax, R, -tw], [ax, R, tw], 0.02, DARK);                                                         // rear axle
  // chassis rails from the puller's frame back to the carriage
  for (const s of [1, -1]) { tube(k, [0.42, 0.3, 0], [-0.25, 0.42, s * 0.3], 0.02, W1, 1); tube(k, [f.sp[0] + 0.03, 0.86, 0], [-0.3, 0.72, s * 0.3], 0.018, W1, 1); }
  // footboard (painted plank) with a lip
  rb(k, 0.42, 0.04, 0.84, 0.015, -0.32, 0.45, 0, [0.35, 0.24, 0.14]);
  rb(k, 0.03, 0.1, 0.84, 0.012, -0.11, 0.5, 0, W1, 1);
  // raised seat box over the axle (painted tin, decorated band), cushion, backrest, armrests
  rb(k, 0.58, 0.42, 0.92, 0.04, -0.82, 0.73, 0, W1, 1);
  k.box(0.585, 0.06, 0.925, -0.82, 0.86, 0, [0.85, 0.75, 0.2]);
  if (H) for (const s of [1, -1]) for (let i = 0; i < 4; i++) ell(k, 0.035, 0.035, 0.006, -1.0 + i * 0.12, 0.7, s * 0.462, [0.9, 0.85, 0.75], 0, 10, 6);
  rb(k, 0.56, 0.1, 0.9, 0.04, -0.8, 0.99, 0, [0.55, 0.08, 0.1]);
  prof(k, [[-1.02, 1.0], [-1.06, 1.42], [-1.12, 1.42], [-1.1, 1.0]], 0.88, [0.55, 0.08, 0.1], 0, 0.04);
  for (const s of [1, -1]) path(k, [[-1.05, 1.18, s * 0.46], [-0.66, 1.16, s * 0.46], [-0.6, 1.0, s * 0.46]], 0.013, CHROME);
  // folding hood: canvas over bows pivoting at the backrest sides
  const px = -1.0, py = 1.15, hr = 0.55, A0 = 25, A1 = 104, HOOD = [0.07, 0.07, 0.08];
  arc(k, px, py, hr, 0.018, A0, A1, 1.0, HOOD, 0, 0, H ? 24 : 5);
  if (H) for (const a of [45, 68, 90]) arc(k, px, py, hr + 0.015, 0.012, a - 1.5, a + 1.5, 1.02, [0.6, 0.12, 0.1], 0, 0, 1);
  // closed fabric back: from the hood's rear edge down to the backrest top
  { const ex = px + Math.cos(A1 * D) * hr, ey = py + Math.sin(A1 * D) * hr;
    prof(k, [[ex + 0.015, ey + 0.01], [ex - 0.005, ey + 0.01], [-1.125, 1.4], [-1.1, 1.4]], 0.99, HOOD, 0, 0.01); }
  for (const s of [1, -1]) {
    // pleated quarter-sail: fabric fills only the lower front of the side, thin bows run from the pivot
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.absarc(0, 0, hr, A0 * D, 68 * D, false); sh.lineTo(0, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.01, bevelEnabled: false, curveSegments: H ? 10 : 3 }).translate(px, py, s * 0.495 - 0.005);
    k.add(g, [0.1, 0.11, 0.18]);
    for (const a of H ? [A0, 68, 86, A1] : [A0, A1]) tube(k, [px, py, s * 0.5], [px + Math.cos(a * D) * hr, py + Math.sin(a * D) * hr, s * 0.5], a === A0 ? 0.01 : 0.007, a === A0 ? CHROME : DARK);
  }
  // rear mudguards, chain guard to the axle, red reflectors on the back of the box
  for (const s of [1, -1]) arc(k, ax, R, 0.372, 0.008, 20, 170, 0.07, W1, 1, s * tw);
  bar(k, [0.5, 0.32], [ax + 0.05, R + 0.02], 0.1, 0.02, 0.16, W1, 1);                                     // chain guard
  k.add(new THREE.CylinderGeometry(0.075, 0.075, 0.02, H ? 18 : 6).rotateX(PI / 2).translate(ax, R, 0.13), DARK);   // rear sprocket
  k.add(new THREE.CylinderGeometry(0.045, 0.045, 0.5, H ? 12 : 5).rotateX(PI / 2).translate(ax, R, -0.05), GREY);   // axle housing
  tube(k, [ax + 0.12, 0.5, -tw + 0.04], [ax + 0.12, 0.5, tw - 0.04], 0.018, DARK);                          // lower crossmember
  for (const s of [1, -1]) tube(k, [ax, R, s * (tw - 0.05)], [ax + 0.12, 0.5, s * (tw - 0.04)], 0.015, DARK);
  for (const s of [1, -1]) rb(k, 0.015, 0.06, 0.08, 0.01, -1.115, 0.72, s * 0.35, TAIL);
  // painted tin back panel (art), municipal licence tin below it, fabric over the back of the backrest
  k.box(0.01, 0.26, 0.58, -1.117, 0.76, 0, [0.92, 0.72, 0.12]);
  if (H) { k.box(0.006, 0.22, 0.54, -1.124, 0.76, 0, [0.12, 0.45, 0.25]); ell(k, 0.004, 0.08, 0.08, -1.128, 0.76, 0, [0.9, 0.2, 0.15], 0, 12, 6);
    for (const s of [1, -1]) ell(k, 0.004, 0.045, 0.07, -1.128, 0.76, s * 0.18, [0.95, 0.85, 0.6], 0, 10, 5); }
  k.box(0.01, 0.08, 0.16, -1.117, 0.57, 0, PLATE.white);
  if (H) bar(k, [-1.152, 1.03], [-1.172, 1.4], 0.012, 0.9, 0, HOOD);
  rider(k, f.sp[0] - 0.02, f.sp[1] + 0.07, false, false, { hands: f.grips, feet: f.pd.map(p => [p[0] - 0.04, p[1] + 0.06, Math.sign(p[2]) * 0.14]), lean: 0.25 });
  return k.build();
}
