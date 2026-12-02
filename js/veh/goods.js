// Light goods: Tata Ace, Mahindra Bolero Pickup.
import { THREE, Kit, GLASS, TYRE, CHROME, LAMP, TAIL, SKIN, HAIR, W1, EMIT, DARK, PLASTIC, AMBER, DRLC, PLATE, hi, slab, alloy, plate, rider, tyreT } from './common.js';

// ---------------------------------------------------------------- shared helpers (x forward, y up, z across; metres)
// rounded box in the gallery, plain box at district detail (rounded boxes cost ~9x the triangles)
const bx = (k, sx, sy, sz, r, x, y, z, col, tint) => hi() ? k.rbox(sx, sy, sz, r, x, y, z, col, tint) : k.box(sx, sy, sz, x, y, z, col, tint);
const outline = pts => { const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
  for (const q of pts.slice(1)) { if (q.length === 4) sh.quadraticCurveTo(q[0], q[1], q[2], q[3]); else sh.lineTo(q[0], q[1]); } return sh; };
// body shell: side profile (inner outline; the bevel rounds every edge and grows the outline by bev) extruded across width W.
// Faces that look down (floor) or into a wheel arch (arches: [[cx, cy, reach]]) are painted dark, the rest takes the instance paint.
function shell(k, pts, W, bev, archTop, arches = []) {
  const d = W - 2 * bev, g = new THREE.ExtrudeGeometry(outline(pts), { depth: d, bevelEnabled: true, bevelThickness: bev, bevelSize: bev,
    bevelSegments: hi() ? 3 : 1, curveSegments: hi() ? 8 : 3 });
  g.translate(0, 0, -d / 2);
  // the whole bevel ring inside an arch goes dark (only the flat side cap keeps the paint), so the arch lip reads as one clean edge
  const inArch = (c, n) => Math.abs(n.z) < 0.97 && arches.some(([x, y, r]) => { const dx = x - c.x, dy = y - c.y, l = Math.hypot(dx, dy);
    return l < r + bev && (n.x * dx + n.y * dy) / l > 0.1; });
  return k.addFaces(g, (c, n) => ((n.y < -0.25 && c.y < archTop) || inArch(c, n)) ? { col: DARK } : { col: W1, tint: 1 });
}
// flat panel lying in the side plane (window, decal) at z, outline in (x, y)
function pane(k, pts, z, th, col, tint = 0) {
  const g = new THREE.ExtrudeGeometry(outline(pts), { depth: th, bevelEnabled: false, curveSegments: hi() ? 5 : 2 });
  return k.add(g.translate(0, 0, z - th / 2), col, tint);
}
// glass on a sloped profile edge a (top) -> b (bottom), pushed out by off along the edge normal, between heights y0 and y1
function screen(k, a, b, off, y0, y1, w, col = GLASS) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
  const at = y => { const t = (y - a[1] - off * ny) / dy; return [a[0] + t * dx + off * nx, y]; };
  const p0 = at(y0), p1 = at(y1); slab(k, p0[0], p0[1], p1[0], p1[1], 0.02, w, col);
  return at;
}
// tyre: rounded torus tyre + dished steel rim + hub in the gallery; plain cylinder wheel at district detail
function wheelS(k, r, w, x, z, rim) {
  if (!hi()) { k.wheel(r, w, x, r, z); return; }
  const rr = w / 2.3, s = z >= 0 ? 1 : -1, hole = r - 2 * rr;
  k.add(tyreT(r - rr, rr).translate(x, r, z), TYRE);
  k.add(new THREE.CylinderGeometry(hole + 0.02, hole + 0.02, w * 0.7, 16).rotateX(Math.PI / 2).translate(x, r, z), rim);
  k.add(new THREE.CylinderGeometry(hole * 0.42, hole * 0.5, 0.05, 12).rotateX(Math.PI / 2).translate(x, r, z + s * w * 0.36), CHROME);
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4;    // ventilation holes in the steel disc
    k.add(new THREE.CylinderGeometry(hole * 0.13, hole * 0.13, 0.01, 6).rotateX(Math.PI / 2).translate(x + Math.cos(a) * hole * 0.66, r + Math.sin(a) * hole * 0.66, z + s * w * 0.351), DARK); }
}

// ---------------------------------------------------------------- Tata Ace (Gold): 3800 x 1500 x 1840, wheelbase 2100, 145R12 tyres
// short cab-forward cab with a big raked windscreen, wraparound lamps low at the corners, small black grille with the Tata badge,
// black bumper; open steel drop-side deck (body colour) with tall wooden side boards on top
export function tataAce() {
  const k = new Kit(), H = hi(), W = 1.5, hw = W / 2, b = 0.09;
  const WOOD = [0.5, 0.34, 0.18], WOOD2 = [0.33, 0.22, 0.12], RIM = [0.62, 0.64, 0.66];
  const XF = 1.25, XR = -0.85, R = 0.275;                                               // axles, tyre radius
  const wsT = [1.63, 1.62], wsB = [1.785, 1.07];                                       // windscreen edge (inner outline)
  // cab: front 1.905, rear 0.38, roof 1.84, floor 0.45 once the bevel is added
  shell(k, [[0.47, 0.54], [0.47, 1.75], [1.4, 1.75], [1.593, 1.75, wsT[0], wsT[1]], wsB, [1.815, 0.98, 1.815, 0.82], [1.815, 0.54],
    [1.7, 0.54], [1.7, 0.75, XF, 0.75], [0.8, 0.75, 0.8, 0.54]], W, b, 0.7, [[XF, 0.5, 0.55]]);
  const at = screen(k, wsT, wsB, b + 0.008, 1.12, 1.62, W - 0.22);                     // windscreen
  if (H) for (const z of [0.3, -0.32]) k.box(0.02, 0.02, 0.5, at(1.14)[0] + 0.02, 1.14, z, DARK);   // wipers
  for (const s of [1, -1]) {
    pane(k, [[0.6, 1.15], [1.665, 1.15], [1.53, 1.635], [0.7, 1.635], [0.6, 1.635, 0.6, 1.54]], s * (hw + 0.002), 0.012, GLASS);   // door window
    if (H) { k.box(0.012, 1.08, 0.006, 0.53, 1.12, s * (hw + 0.001), DARK); k.box(0.012, 0.3, 0.006, 1.7, 0.9, s * (hw + 0.001), DARK);   // door shut lines
      k.box(0.1, 0.025, 0.02, 0.72, 1.07, s * (hw + 0.008), DARK); }                                                                  // door handle
    // mirrors on short black stalks off the A-pillar
    k.box(0.03, 0.03, 0.16, 1.62, 1.36, s * (hw + 0.07), DARK); bx(k, 0.05, 0.21, 0.13, 0.02, 1.6, 1.43, s * (hw + 0.17), DARK);
    // swept headlamp: clear lens near flush on the front, amber indicator at its outer edge wrapping round onto the cab side
    if (H) k.box(0.08, 0.21, 0.4, 1.885, 0.92, s * 0.53, DARK);                       // black lamp housing
    bx(k, 0.1, 0.19, 0.27, 0.04, 1.9, 0.92, s * 0.48, LAMP);
    k.em(EMIT.MARKER, kk => { bx(kk, 0.08, 0.17, 0.1, 0.03, 1.885, 0.92, s * 0.665, AMBER);
      bx(kk, 0.2, 0.17, 0.03, 0.012, 1.76, 0.92, s * (hw + 0.008), AMBER); });
    if (H) k.add(new THREE.SphereGeometry(1, 12, 8).scale(0.02, 0.06, 0.06).translate(1.94, 0.93, s * 0.47), CHROME);   // reflector
  }
  bx(k, 0.05, 0.17, 0.56, 0.03, 1.9, 0.92, 0, DARK);                                    // grille
  if (H) { k.box(0.012, 0.02, 0.56, 1.928, 0.95, 0, CHROME); k.add(new THREE.SphereGeometry(1, 14, 8).scale(0.012, 0.042, 0.07).translate(1.93, 0.89, 0), CHROME); }
  else k.box(0.02, 0.06, 0.12, 1.925, 0.9, 0, CHROME);                                 // Tata badge
  bx(k, 0.18, 0.2, W + 0.03, 0.06, 1.86, 0.57, 0, PLASTIC);                            // black wraparound bumper
  plate(k, 1.95, 0.58, 0.4, 0.1, PLATE.yellow, false);
  k.box(1.05, 0.16, 1.1, 1.3, 0.44, 0, DARK);                                          // engine / floor under the cab
  k.box(0.04, 0.32, 1.0, 0.375, 1.48, 0, GLASS);                                       // small rear cab window
  // load deck: chassis rails, floor, body-colour drop sides (pressed ribs), wooden side boards on top
  k.box(3.0, 0.12, 0.74, -0.4, 0.62, 0, DARK);
  const BX = -0.79, BL = 2.22;                                                         // deck x -1.9 .. 0.32
  bx(k, BL, 0.07, W, 0.02, BX, 0.75, 0, W1, 1);
  for (const s of [1, -1]) {
    bx(k, BL, 0.34, 0.04, 0.015, BX, 0.95, s * (hw - 0.02), W1, 1);
    if (H) for (const y of [0.89, 1.01]) k.box(BL - 0.12, 0.035, 0.012, BX, y, s * (hw + 0.002), W1, 1);
    k.box(BL, 0.48, 0.035, BX, 1.36, s * (hw - 0.025), WOOD);                         // side board (rough planks)
    if (H) for (const y of [1.2, 1.36, 1.52]) k.box(BL - 0.02, 0.012, 0.006, BX, y, s * (hw - 0.006), WOOD2);
    for (const x of [0.29, -0.45, -1.17, -1.87]) k.box(0.06, 0.88, 0.04, x, 1.19, s * (hw - 0.0), WOOD2);   // stakes
    k.box(0.04, 0.4, 0.16, XR - 0.36, 0.52, s * 0.62, DARK);                           // mud flap (hangs from the deck floor)
    if (H) k.box(0.28, 0.03, 0.13, 0.64, 0.42, s * (hw - 0.03), DARK);                 // footstep under the door
  }
  bx(k, 0.04, 0.34, W, 0.015, 0.3, 0.95, 0, W1, 1);                                    // headboard
  k.box(0.035, 0.48, W - 0.05, 0.3, 1.36, 0, WOOD);
  bx(k, 0.04, 0.34, W, 0.015, -1.88, 0.95, 0, W1, 1);                                  // tailgate
  if (H) for (const y of [0.89, 1.01]) k.box(0.012, 0.035, W - 0.12, -1.902, y, 0, W1, 1);
  // rear lamps on brackets under the deck corners (red with amber indicator outboard), plate in between
  for (const s of [1, -1]) { bx(k, 0.06, 0.12, 0.16, 0.02, -1.9, 0.63, s * 0.52, TAIL);
    k.em(EMIT.MARKER, kk => bx(kk, 0.06, 0.12, 0.08, 0.02, -1.9, 0.63, s * 0.66, AMBER)); }
  k.box(0.04, 0.05, W - 0.1, -1.88, 0.69, 0, DARK);
  plate(k, -1.9, 0.62, 0.3, 0.16, PLATE.yellow, true);
  for (const s of [1, -1]) { wheelS(k, R, 0.155, XF, s * 0.65, RIM); wheelS(k, R, 0.155, XR, s * 0.66, RIM); }
  return k.build();
}

// ---------------------------------------------------------------- Mahindra Bolero Pik-Up: 5215 x 1700 x 1865, wheelbase ~3000, 215/75 R15
// Bolero bonnet and face (vertical chrome slat grille between square lamps, grey steel bumper), upright single cab,
// long flat deck with body-colour drop sides, vertical tail lamps on the rear corners, pipe guard behind the cab
export function boleroPickup() {
  const k = new Kit(), H = hi(), W = 1.7, hw = W / 2, b = 0.06, XN = 2.55;            // XN: front face (bumper reaches 2.607)
  const BUMP = [0.3, 0.31, 0.32], RIM = [0.66, 0.68, 0.7], PIPE = [0.2, 0.21, 0.23];
  const XF = 1.84, XR = -1.16, R = 0.35;
  const wsT = [1.02, 1.76], wsB = [1.33, 1.25];
  // cab + bonnet: roof 1.865, bonnet ~1.22 at the cowl falling to ~1.17 at the nose
  shell(k, [[-0.06, 0.6], [-0.06, 1.805], [0.9, 1.805], [0.993, 1.805, wsT[0], wsT[1]], wsB, [1.42, 1.215], [2.4, 1.17], [XN - b, 1.165, XN - b, 1.08],
    [XN - b, 0.6], [2.33, 0.6], [2.33, 0.84, XF, 0.84], [1.35, 0.84, 1.35, 0.6]], W, b, 0.9, [[XF, 0.55, 0.6]]);
  screen(k, wsT, wsB, b + 0.008, 1.3, 1.74, W - 0.2);
  if (H) for (const z of [0.36, -0.3]) k.box(0.02, 0.02, 0.55, 1.37, 1.3, z, DARK);      // wipers
  for (const s of [1, -1]) {
    pane(k, [[0.06, 1.3], [1.22, 1.3], [0.965, 1.72], [0.14, 1.72], [0.06, 1.72, 0.06, 1.64]], s * (hw + 0.002), 0.012, GLASS);   // door window
    if (H) { k.box(0.01, 0.45, 0.006, 1.28, 1.04, s * (hw + 0.001), DARK); k.box(0.01, 1.2, 0.006, 0.0, 1.2, s * (hw + 0.001), DARK);  // shut lines
      k.box(0.12, 0.03, 0.02, 0.22, 1.2, s * (hw + 0.008), DARK);                                                                     // handle
      k.em(EMIT.MARKER, kk => kk.box(0.07, 0.03, 0.01, 2.2, 1.02, s * (hw + 0.004), AMBER)); }                                         // side repeater
    k.box(0.03, 0.03, 0.14, 1.25, 1.36, s * (hw + 0.06), DARK); bx(k, 0.06, 0.2, 0.14, 0.02, 1.22, 1.43, s * (hw + 0.16), DARK);    // mirror
    // square headlamp in a chrome bezel, amber indicator below
    if (H) k.box(0.02, 0.22, 0.25, XN + 0.002, 0.99, s * 0.55, CHROME);
    bx(k, 0.04, 0.18, 0.21, 0.02, XN + 0.01, 0.99, s * 0.55, LAMP);
    k.em(EMIT.MARKER, kk => bx(kk, 0.03, 0.06, 0.17, 0.01, XN + 0.005, 0.84, s * 0.55, AMBER));
  }
  // grille: chrome surround, black backing, seven vertical chrome slats
  k.box(0.02, 0.27, 0.6, XN + 0.002, 0.98, 0, CHROME); k.box(0.02, 0.23, 0.54, XN + 0.008, 0.98, 0, DARK);
  for (let i = -3; i <= 3; i++) k.box(0.03, 0.22, 0.032, XN + 0.012, 0.98, i * 0.074, CHROME);
  if (H) k.box(0.015, 0.035, 0.08, XN + 0.003, 1.13, 0, CHROME);                         // badge on the nose lip
  bx(k, 0.12, 0.2, W + 0.04, 0.03, XN, 0.62, 0, BUMP);                                 // steel bumper
  plate(k, XN + 0.06, 0.62, 0.45, 0.1, PLATE.yellow, false);
  k.box(4.0, 0.16, 0.8, -0.3, 0.58, 0, DARK);                                          // chassis rails
  k.box(1.2, 0.22, 1.1, XF, 0.62, 0, DARK);                                            // engine bay underside (seen through the arches)
  k.box(0.03, 0.34, 1.1, -0.11, 1.52, 0, GLASS);                                       // rear cab window
  // load deck x -2.6 .. -0.2: floor, drop sides with pressed ribs, headboard, tailgate
  const BX = -1.4, BL = 2.4;
  bx(k, BL, 0.07, W, 0.02, BX, 0.835, 0, W1, 1);
  for (const s of [1, -1]) {
    bx(k, BL, 0.44, 0.045, 0.015, BX, 1.06, s * (hw - 0.0225), W1, 1);
    if (H) { for (const y of [0.97, 1.13]) k.box(BL - 0.14, 0.035, 0.012, BX, y, s * (hw + 0.002), W1, 1);
      k.box(BL, 0.03, 0.07, BX, 1.285, s * (hw - 0.03), W1, 1); }                    // top rail
    // rear corner: vertical tail lamp (red, amber at the top)
    bx(k, 0.05, 0.22, 0.12, 0.02, -2.61, 1.0, s * 0.77, TAIL);
    k.em(EMIT.MARKER, kk => bx(kk, 0.05, 0.08, 0.12, 0.01, -2.61, 1.16, s * 0.77, AMBER));
    k.box(0.04, 0.3, 0.2, XR - 0.45, 0.46, s * 0.7, DARK);                             // mud flap
    // pipe guard behind the cab
    k.box(0.045, 0.62, 0.045, -0.25, 1.58, s * 0.8, PIPE);
  }
  bx(k, 0.045, 0.44, W, 0.015, -0.22, 1.06, 0, W1, 1);                                 // headboard
  k.box(0.045, 0.045, 1.65, -0.25, 1.88, 0, PIPE);
  if (H) for (let i = -2; i <= 2; i++) k.box(0.025, 0.6, 0.025, -0.25, 1.57, i * 0.27, PIPE);
  bx(k, 0.045, 0.44, W - 0.04, 0.015, -2.585, 1.06, 0, W1, 1);                        // tailgate
  if (H) for (const y of [0.97, 1.13]) k.box(0.012, 0.035, W - 0.4, -2.61, y, 0, W1, 1);
  k.box(0.1, 0.1, 1.2, -2.6, 0.62, 0, BUMP);                                           // rear step bumper
  plate(k, -2.6, 0.75, 0.34, 0.15, PLATE.yellow, true);
  for (const s of [1, -1]) { wheelS(k, R, 0.215, XF, s * 0.72, RIM); wheelS(k, R, 0.215, XR, s * 0.72, RIM); }
  return k.build();
}
