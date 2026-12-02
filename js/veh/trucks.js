// Trucks: Tata LPT style semi-forward cab shared by the decorated lorry (LPT 1613, 2 axles) and the tipper (LPK 2518, 3 axles).
// x forward (nose at +x), y up, z across (+z = kerb / left side); metres; origin at ground centre.
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { THREE, Kit, GLASS, TYRE, CHROME, LAMP, TAIL, SKIN, HAIR, W1, EMIT, DARK, PLASTIC, AMBER, DRLC, PLATE, hi, slab, alloy, plate, rider, tyreT } from './common.js';

const RED = [0.78, 0.1, 0.08], YEL = [0.97, 0.76, 0.08], GRN = [0.08, 0.45, 0.22], BLU = [0.1, 0.3, 0.62], WHT = [0.92, 0.92, 0.88];
const WOOD = [0.46, 0.31, 0.17], WOODD = [0.3, 0.19, 0.1], ALU = [0.62, 0.64, 0.67], RIM = [0.7, 0.72, 0.74], RUB = [0.04, 0.04, 0.045];

// small parts: rounded in the gallery, plain boxes at district detail (a rounded box costs ~9x the triangles)
// (2 segments per edge here: a third of the kit's 3-segment rounded box, still smooth at this size)
const rb = (k, sx, sy, sz, r, x, y, z, col, tint) => hi() ? k.add(new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(r, sx / 2.05, sy / 2.05, sz / 2.05)).translate(x, y, z), col, tint || 0)
  : k.box(sx, sy, sz, x, y, z, col, tint);
// flat panel drawn in the x-y plane (side boards), thickness d across z, centred on zc
function xyPanel(k, pts, d, zc, col, tint) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) sh.lineTo(p[0], p[1]); sh.closePath();
  return k.add(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }).translate(0, 0, zc - d / 2), col, tint);
}
// straight bar between two side-profile points, offset to z
const bar = (k, x0, y0, x1, y1, th, w, z, col) => k.add(new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0), th, w).rotateZ(Math.atan2(y1 - y0, x1 - x0)).translate((x0 + x1) / 2, (y0 + y1) / 2, z), col);
// cylinder with its axis along x / y / z
const cyl = (k, r, len, ax, x, y, z, col, n) => { const g = new THREE.CylinderGeometry(r, r, len, n || (hi() ? 16 : 7));
  if (ax === 'x') g.rotateZ(Math.PI / 2); else if (ax === 'z') g.rotateX(Math.PI / 2); return k.add(g.translate(x, y, z), col); };
// flat panel whose outline is drawn in the z-y plane (front / rear boards), extruded d along x starting at x
function zyPanel(k, pts, d, x, col) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) sh.lineTo(p[0], p[1]); sh.closePath();
  return k.add(new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 2 }).rotateY(Math.PI / 2).translate(x, 0, 0), col);
}

// truck wheel: tyre, painted steel disc, raised hub with nut ring; dual = twin tyres (one wide tyre at district detail)
function tWheel(k, x, s, zOut, { r = 0.52, dual = false } = {}) {
  const w = 0.27;
  if (dual && !hi()) { k.wheel(r, 0.56, x, r, s * (zOut - 0.28)); return; }
  k.wheel(r, w, x, r, s * (zOut - w / 2));
  if (dual) cyl(k, r, w, 'z', x, r, s * (zOut - w * 1.5 - 0.02), TYRE);
  if (!hi()) return;
  const zf = s * (zOut + 0.008);
  cyl(k, r * 0.68, 0.02, 'z', x, r, zf - s * 0.02, RIM, 20);                       // painted disc
  cyl(k, r * 0.26, 0.09, 'z', x, r, zf + s * 0.02, DARK, 14);                     // hub
  cyl(k, r * 0.14, 0.03, 'z', x, r, zf + s * 0.075, CHROME, 12);                  // hub cap
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; k.box(0.035, 0.035, 0.04, x + Math.cos(a) * r * 0.36, r + Math.sin(a) * r * 0.36, zf + s * 0.01, CHROME); }
}

// stroke lettering (bars) on a board facing -x (dir 1, rear) or +x (dir -1, front); reads left to right for the viewer
const SEGS = { t: [0, 1, 1, 1], m: [0, .5, 1, .5], b: [0, 0, 1, 0], ul: [0, .5, 0, 1], lr: [1, 0, 1, .5], L: [0, 0, 0, 1], R: [1, 0, 1, 1], d: [0, 1, 1, 0],
  ku: [0, .5, 1, 1], kd: [0, .5, 1, 0], rl: [.35, .5, 1, 0], ur: [1, .5, 1, 1], c: [.5, 0, .5, 1], ma: [0, 1, .5, .45], mb: [.5, .45, 1, 1] };
const FONT = { H: 'L R m', O: 'L R t b', R: 'L t m ur rl', N: 'L R d', K: 'L ku kd', P: 'L t m ur', L: 'L b', E: 'L t m b', A: 'L R t m', S: 't m b ul lr', T: 't c', I: 'c', U: 'L R b', D: 'L R t b', G: 'L t b lr', M: 'L R ma mb' };
function letters(k, str, x, y, zc, lh, col, dir = 1) {
  const lw = lh * 0.62, t = lh * 0.17, pitch = lw + lh * 0.34, n = str.length, z0 = zc - dir * (n * pitch - lh * 0.34) / 2;
  [...str].forEach((ch, i) => { const f = FONT[ch]; if (!f) return; const zl = z0 + dir * i * pitch;
    for (const s of f.split(' ')) { const [u0, v0, u1, v1] = SEGS[s], dz = dir * (u1 - u0) * lw, dy = (v1 - v0) * lh, len = Math.hypot(dz, dy);
      k.add(new THREE.BoxGeometry(0.012, len + t, t).rotateX(Math.atan2(dz, dy)).translate(x, y - lh / 2 + (v0 + v1) / 2 * lh, zl + dir * (u0 + u1) / 2 * lw), col); } });
}

// ---------------------------------------------------------------- Tata LPT cab (xf = front of bumper)
// semi-forward cab: flat face with a slightly raked split windscreen, wide chrome grille between round lamps, front axle under the door
export function truckCab(k, Wd, xf, { crown = true, deco = true } = {}) {
  const Wc = Math.min(Wd, 2.3), h = Wc / 2, xc = xf - 0.12, xb = xc - 1.8, xa = xc - 1.08, b = 0.06;
  // side profile, inset by the bevel so the finished faces land on xc / xb / roof 2.74 / sill 0.9; wheel arch cut over the front wheel
  const n = hi() ? 10 : 5, R = 0.74, yc = 0.62, a0 = Math.asin((0.96 - yc) / R), arch = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (Math.PI - 2 * a0) * i / n; arch.push([xa + R * Math.cos(a), yc + R * Math.sin(a)]); }
  k.profile([[xb + b, 0.98], [xb + b, 2.5], [xb + b, 2.68, xb + 0.28, 2.68], [xc - 0.5, 2.68], [xc - 0.22, 2.68, xc - 0.2, 2.42],
    [xc - 0.2, 1.06], [xc - 0.2, 0.96, xc - 0.3, 0.96], ...arch, [xb + 0.12, 0.96]], Wc, W1, 1, b);
  // the face: two rounded blocks (lower vertical, upper raked) give the LPT its soft vertical corners and roof-to-face radius
  const rake = Math.atan2(0.09, 0.74), fx = y => xc - 0.09 * (y - 1.8) / 0.74, sg = hi() ? 3 : 1;
  k.rbox(0.42, 1.05, Wc, 0.2, xc - 0.21, 1.425, 0, W1, 1);
  k.add(new RoundedBoxGeometry(0.42, 1.09, Wc, sg, 0.2).rotateZ(rake).translate(fx(2.195) - 0.21, 2.195, 0), W1, 1);
  // black wheel-arch lining (mudguard) and a rubber flap behind the front wheel
  for (const s of [1, -1]) {
    const sh = new THREE.Shape(); sh.absarc(0, 0, 0.76, a0, Math.PI - a0, false); sh.absarc(0, 0, 0.7, Math.PI - a0, a0, true);
    k.add(new THREE.ExtrudeGeometry(sh, { depth: 0.36, bevelEnabled: false, curveSegments: hi() ? 12 : 5 }).translate(xa, yc, s > 0 ? h - 0.36 : -h), RUB);
    k.box(0.03, 0.6, 0.34, xb + 0.06, 0.62, s * (h - 0.2), RUB);
  }
  // split windscreen on the raked upper face (black rubber surround, centre pillar in body colour)
  for (const s of [1, -1]) {
    if (hi()) k.add(new THREE.BoxGeometry(0.02, 0.66, Wc * 0.41).rotateZ(rake).translate(fx(2.17) + 0.004, 2.17, s * Wc * 0.215), RUB);
    k.add(new THREE.BoxGeometry(0.02, 0.58, Wc * 0.38).rotateZ(rake).translate(fx(2.17) + 0.012, 2.17, s * Wc * 0.215), GLASS);
    if (hi()) k.add(new THREE.BoxGeometry(0.02, 0.025, 0.55).rotateY(s * 0.25).translate(fx(1.93) + 0.03, 1.93, s * Wc * 0.2), DARK);   // wiper
  }
  // face: painted band, TATA letters, chrome grille with horizontal slats, round lamps in chrome bezels, amber indicators
  const gw = Wc * 0.52;
  k.box(0.03, 0.5, gw + 0.08, xc + 0.01, 1.3, 0, CHROME);                                       // grille surround
  k.box(0.03, 0.42, gw, xc + 0.02, 1.3, 0, DARK);
  for (let i = 0, m = hi() ? 6 : 3; i < m; i++) k.box(0.03, hi() ? 0.03 : 0.05, gw - 0.04, xc + 0.035, 1.14 + i * 0.32 / (m - 1), 0, CHROME);
  if (hi()) { k.add(new THREE.TorusGeometry(0.06, 0.012, 6, 16).scale(1, 0.75, 1).rotateY(Math.PI / 2).translate(xc + 0.05, 1.3, 0), CHROME);   // Tata badge
    letters(k, 'TATA', xc + 0.012, 1.67, 0, 0.08, CHROME, -1); }
  if (!deco) k.box(0.02, 0.55, Wc * 0.86, xc + 0.005, 1.25, 0, DARK);                           // black lower face panel (plain cab)
  else k.box(0.02, 0.5, Wc * 0.9, xc + 0.006, 1.2, 0, DARK);                                     // black band tying grille and lamps together
  for (const s of [1, -1]) {
    const zl = s * (h - 0.29);
    if (deco) k.box(0.02, 0.46, 0.46, xc + 0.025, 1.16, zl, DARK);                                // black lamp panel
    if (hi()) {                                                                                  // deep chrome cup, lens set back from the rim
      k.add(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 22, 1, true).rotateZ(Math.PI / 2).translate(xc + 0.06, 1.16, zl), CHROME);
      k.add(new THREE.TorusGeometry(0.157, 0.022, 6, 22).rotateY(Math.PI / 2).translate(xc + 0.1, 1.16, zl), CHROME);
      cyl(k, 0.15, 0.03, 'x', xc + 0.065, 1.16, zl, LAMP, 20);
      k.em(EMIT.DRL, kk => cyl(kk, 0.05, 0.03, 'x', xc + 0.03, 1.47, zl, DRLC, 12));                  // parking lamp
    } else { cyl(k, 0.165, 0.08, 'x', xc + 0.05, 1.16, zl, CHROME, 8); cyl(k, 0.14, 0.02, 'x', xc + 0.095, 1.16, zl, LAMP, 8); }
    k.em(EMIT.MARKER, kk => rb(kk, 0.08, 0.09, 0.13, 0.03, xc + 0.0, 1.47, s * (h - 0.13), AMBER));  // indicator above the lamp
  }
  // bumper (painted stripes on a decorated lorry), number plate, tow hooks
  rb(k, 0.22, 0.26, Wc + 0.12, 0.05, xf - 0.11, 0.72, 0, deco ? DARK : [0.2, 0.2, 0.22]);
  if (deco) for (let i = 0; i < 10; i++) { if (i === 4 || i === 5) continue; k.box(0.012, 0.2, (Wc + 0.06) / 10 - 0.01, xf + 0.002, 0.72, -(Wc + 0.06) / 2 + (i + 0.5) * (Wc + 0.06) / 10, i % 2 ? YEL : RED); }
  else for (const s of [1, -1]) k.box(0.012, 0.2, 0.4, xf + 0.002, 0.72, s * (h - 0.15), YEL);
  plate(k, xf, 0.73, 0.5, 0.13, PLATE.yellow, false);
  if (hi()) for (const s of [1, -1]) k.box(0.1, 0.06, 0.06, xf + 0.02, 0.56, s * 0.55, RED);
  // steps ahead of the front wheel, grab handle, door seams, handle, door glass
  for (const s of [1, -1]) {
    const zs = s * (h - 0.16);
    k.box(0.32, 0.04, 0.3, xc - 0.2, 0.55, zs, deco ? CHROME : DARK);
    k.box(0.32, 0.02, 0.3, xc - 0.2, 0.92, zs, DARK);
    k.box(0.03, 0.42, 0.03, xc - 0.04, 0.74, zs, DARK);
    k.add(new THREE.BoxGeometry(0.66, 0.6, 0.02).translate(xc - 0.72, 2.18, s * (h + 0.004)), GLASS);
    k.add(new THREE.BoxGeometry(0.2, 0.6, 0.02).translate(xc - 1.3, 2.18, s * (h + 0.004)), GLASS);   // rear quarter glass
    if (hi()) {
      for (const [x, ht, y] of [[xc - 0.22, 1.62, 1.81], [xc - 1.16, 1.62, 1.81]]) k.box(0.02, ht, 0.01, x, y, s * (h + 0.004), DARK);
      k.box(0.96, 0.012, 0.006, xc - 0.68, 2.6, s * (h + 0.004), DARK);
      k.box(0.12, 0.03, 0.03, xc - 1.0, 1.72, s * (h + 0.015), CHROME);
      k.box(0.02, 0.62, 0.02, xc - 0.415, 2.18, s * (h + 0.006), DARK);                          // vent pane divider
      k.cap(0.015, 0.7, xc - 0.12, 1.75, s * (h + 0.03), CHROME);                                 // grab rail
    }
    if (deco) { k.box(1.4, 0.07, 0.006, xc - 0.72, 1.36, s * (h + 0.004), YEL).box(1.4, 0.05, 0.006, xc - 0.72, 1.26, s * (h + 0.004), RED);
      if (hi()) { for (let i = 0; i < 4; i++) k.add(new THREE.BoxGeometry(0.11, 0.11, 0.008).rotateZ(Math.PI / 4).translate(xc - 0.3 - i * 0.26, 1.55, s * (h + 0.006)), i % 2 ? GRN : RED);
        const fy = 1.74, fx0 = xc - 0.69, zf = s * (h + 0.008);                                      // painted flower on the door
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; k.add(new THREE.CylinderGeometry(0.045, 0.045, 0.006, 10).rotateX(Math.PI / 2).translate(fx0 + Math.cos(a) * 0.06, fy + Math.sin(a) * 0.06, zf), i % 2 ? RED : [0.95, 0.45, 0.6]); }
        k.add(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 10).rotateX(Math.PI / 2).translate(fx0, fy, zf + s * 0.003), YEL); } }
    else { k.box(1.0, 0.1, 0.008, xc - 0.68, 1.4, s * (h + 0.004), BLU); if (hi()) k.box(1.0, 0.025, 0.008, xc - 0.68, 1.31, s * (h + 0.004), YEL); }
    // west-coast mirror on a tubular arm
    k.cap(0.014, 0.28, xc - 0.24, 2.42, s * (h + 0.16), CHROME, 0, 0, 0, Math.PI / 2);
    if (hi()) k.cap(0.014, 0.25, xc - 0.24, 2.06, s * (h + 0.13), CHROME, 0, 0, 0, Math.PI / 2);
    rb(k, 0.04, 0.5, 0.2, 0.04, xc - 0.22, 2.22, s * (h + 0.32), CHROME);                        // mirror back shell
    k.box(0.02, 0.44, 0.16, xc - 0.245, 2.22, s * (h + 0.32), DARK);                              // mirror glass (faces rearward)
    if (hi()) { k.add(new THREE.SphereGeometry(0.065, 10, 8).scale(0.6, 1, 1).translate(xc - 0.22, 1.86, s * (h + 0.3)), DARK);   // convex spotter
      k.cap(0.01, 0.12, xc - 0.22, 1.96, s * (h + 0.3), CHROME); }
  }
  if (crown) {                   // decorated crown board over the windscreen: temple-arch top, bands, a row of amber bulbs
    const w = Wc * 0.52;
    const xk = xc - 0.24;
    zyPanel(k, [[-w, 2.7], [-w, 2.98], [-0.45, 3.0], [0, 3.13], [0.45, 3.0], [w, 2.98], [w, 2.7]], 0.08, xk, RED);
    k.box(0.012, 0.06, w * 2, xk + 0.085, 2.95, 0, YEL).box(0.012, 0.05, w * 2, xk + 0.085, 2.75, 0, GRN);
    k.box(0.012, 0.1, w * 1.3, xk + 0.086, 2.85, 0, WHT);
    if (hi()) { k.sph(0.07, xk + 0.09, 2.99, 0, YEL); k.sph(0.04, xk + 0.11, 2.99, 0, RED);
      letters(k, 'NATIONAL PERMIT', xk + 0.092, 2.85, 0, 0.06, BLU, -1); }
    k.em(EMIT.MARKER, kk => { for (let i = 0; i < 7; i++) { const z = -w * 0.9 + i * w * 0.3, y = Math.abs(z) < 0.45 ? 3.0 + (0.45 - Math.abs(z)) * 0.29 : 2.99;
      if (hi()) kk.add(new THREE.SphereGeometry(0.035, 8, 6).translate(xk + 0.04, y + 0.03, z), AMBER); else kk.box(0.06, 0.06, 0.06, xk + 0.04, y + 0.03, z, AMBER); } });
  } else {                       // plain sun visor and two roof marker lamps
    k.box(0.28, 0.04, Wc * 0.94, xc - 0.02, 2.66, 0, W1, 1);
    k.em(EMIT.MARKER, kk => { for (const s of [1, -1]) kk.box(0.06, 0.06, 0.14, xc - 0.2, 2.77, s * (h - 0.25), AMBER); });
  }
}

// chassis rails, fuel tank (kerb side), battery box (road side), spare wheel, axles, air tanks
// spare: 'flat' = lying flat in a cradle under the rear overhang (LPT), or [x, y, z] = upright crosswise behind the cab (LPK)
function chassis(k, Wd, x0, x1, xa, axles, { tankX, spare }) {
  for (const s of [1, -1]) k.box(x0 - x1, 0.24, 0.08, (x0 + x1) / 2, 0.86, s * 0.45, DARK);
  if (hi()) for (const x of [x1 + 0.1, ...axles, xa, (xa + axles[0]) / 2]) k.box(0.08, 0.16, 0.86, x, 0.86, 0, DARK);
  const z = Wd / 2 - 0.36;
  rb(k, 0.95, 0.5, 0.4, 0.14, tankX, 0.74, z, ALU);                                              // fuel tank
  if (hi()) { for (const dx of [-0.3, 0.3]) k.box(0.05, 0.52, 0.42, tankX + dx, 0.74, z, DARK); cyl(k, 0.06, 0.04, 'y', tankX + 0.3, 1.0, z, DARK, 10); }
  const sn = hi() ? 18 : 8;
  if (spare === 'flat') {                                                                        // spare lying flat, hung under the rear overhang
    const sx = x1 + 0.85, sy = 0.55;
    cyl(k, 0.5, 0.26, 'y', sx, sy, 0, TYRE, sn); cyl(k, 0.3, 0.27, 'y', sx, sy, 0, RIM, hi() ? 14 : 6);
    for (const dz of [-0.28, 0.28]) k.box(1.08, 0.04, 0.06, sx, sy - 0.15, dz, DARK);            // cradle straps
    if (hi()) for (const s of [1, -1]) k.box(0.06, 0.3, 0.06, sx, 0.69, s * 0.45, DARK);
  } else {                                                                                       // upright, axis along x, on a bracket behind the cab
    const [sx, sy, sz] = spare;
    cyl(k, 0.5, 0.24, 'x', sx, sy, sz, TYRE, sn); cyl(k, 0.31, 0.25, 'x', sx, sy, sz, RIM, hi() ? 14 : 6);
    if (hi()) cyl(k, 0.12, 0.27, 'x', sx, sy, sz, DARK, 10);
    k.box(0.3, 0.06, 0.6, sx, 1.0, sz, DARK);                                                    // carrier frame: base, two straps
    for (const dz of [-0.36, 0.36]) k.box(0.05, 0.9, 0.05, sx - 0.15, 1.45, sz + dz, DARK);
    if (hi()) k.box(0.05, 0.05, 0.78, sx - 0.15, 1.9, sz, DARK);
  }
  rb(k, 0.5, 0.4, 0.4, 0.04, tankX, 0.76, -(Wd / 2 - 0.36), DARK);                              // battery box
  if (hi()) { cyl(k, 0.13, 0.9, 'x', tankX - 0.75, 0.62, 0.15, [0.25, 0.27, 0.3]); cyl(k, 0.05, Math.abs(xa - axles[0]) - 0.6, 'x', (xa + axles[0]) / 2 - 0.4, 0.55, 0, DARK);
    for (const x of axles) { k.sph(0.22, x, 0.52, 0, DARK, 0, 0, 0.8); cyl(k, 0.07, Wd - 0.6, 'z', x, 0.52, 0, DARK); } }
}
// rear crossmember with tail lamps, indicators, reflective tape, plate, under-run guard and mud flaps
function truckRear(k, Wd, xr, axle, { flapArt = true } = {}) {
  k.box(0.14, 0.2, Wd * 0.94, xr + 0.07, 0.98, 0, DARK);
  if (hi()) for (let i = 0; i < 6; i++) for (const s of [1, -1]) k.box(0.01, 0.07, 0.11, xr - 0.003, 1.04, s * (0.28 + i * 0.13), i % 2 ? WHT : RED);
  for (const s of [1, -1]) { rb(k, 0.05, 0.15, 0.24, 0.03, xr - 0.01, 0.95, s * (Wd / 2 - 0.25), TAIL);
    k.em(EMIT.MARKER, kk => rb(kk, 0.05, 0.12, 0.12, 0.025, xr - 0.01, 0.95, s * (Wd / 2 - 0.47), AMBER)); }
  plate(k, xr - 0.005, 0.86, 0.34, 0.18, PLATE.yellow, true);
  k.box(0.1, 0.12, Wd * 0.86, xr + 0.25, 0.55, 0, RED);                                          // under-run guard
  if (hi()) { for (let i = 0; i < 6; i++) k.box(0.104, 0.124, Wd * 0.86 / 12, xr + 0.25, 0.55, -Wd * 0.43 + (i * 2 + 1.5) * Wd * 0.86 / 12, WHT);
    for (const s of [1, -1]) k.box(0.06, 0.4, 0.06, xr + 0.25, 0.78, s * 0.5, DARK); }
  for (const s of [1, -1]) {                                                                     // mud flaps behind the rear wheels
    const x = axle - 0.68, z = s * (Wd / 2 - 0.3);
    k.box(0.025, 0.66, 0.56, x, 0.66, z, RUB);
    if (flapArt) { k.box(0.006, 0.06, 0.5, x - 0.016, 0.42, z, RED); if (hi()) { k.add(new THREE.CylinderGeometry(0.07, 0.07, 0.006, 12).rotateZ(Math.PI / 2).translate(x - 0.016, 0.72, z), CHROME);
      for (let i = 0; i < 6; i++) k.box(0.006, 0.08, 0.02, x - 0.016, 0.3, z - 0.22 + i * 0.088, i % 2 ? YEL : RED); } }
  }
}

// ---------------------------------------------------------------- decorated lorry (Tata LPT 1613): 8.0 m, 2 axles, wooden high-sided body under a tarpaulin
export function lorry() {
  const k = new Kit(), Wd = 2.4, xf = 4.0, xc = xf - 0.12, xa = xc - 1.08, xr = -2.0, x0 = 2.0, x1 = -3.98, cx = (x0 + x1) / 2, L = x0 - x1, z = Wd / 2;
  truckCab(k, Wd, xf);
  chassis(k, Wd, xf - 0.2, x1 + 0.2, xa, [xr], { tankX: 1.25, spare: 'flat' });
  // body: sill, plank sides, headboard, tailgate
  k.box(L, 0.16, Wd, cx, 1.14, 0, WOODD);
  for (const s of [1, -1]) k.box(L, 1.26, 0.06, cx, 1.85, s * (z - 0.03), WOOD);
  k.box(0.08, 1.6, Wd, x0 - 0.04, 1.98, 0, WOOD);
  k.box(0.06, 1.26, Wd, x1 + 0.03, 1.85, 0, WOOD);
  k.box(x0 - xc + 0.2, 0.2, 2.2, (x0 + xc - 0.2) / 2, 2.84, 0, WOOD);                            // carrier over the cab roof
  k.box(x0 - xc + 0.2, 0.06, 2.22, (x0 + xc - 0.2) / 2, 2.9, 0, YEL);
  // side art: yellow top rail, painted panels with diamond motifs between posts, red sill band, amber markers
  const np = 7, pw = L / np;
  for (const s of [1, -1]) {
    const zs = s * (z + 0.002);
    rb(k, L + 0.04, 0.12, 0.1, 0.04, cx, 2.48, s * (z - 0.02), YEL);
    k.box(L, 0.1, 0.006, cx, 1.3, zs, RED).box(L, 0.04, 0.006, cx, 1.4, zs, YEL);
    k.box(L, 0.05, 0.006, cx, 2.3, zs, GRN);
    if (hi()) for (const y of [1.48, 1.62, 1.86, 2.1, 2.24, 2.4]) k.box(L, 0.015, 0.006, cx, y, s * z, WOODD);   // plank seams
    for (let i = 0; i <= np; i++) { const x = x0 - 0.05 - i * (L - 0.1) / np;
      k.box(0.1, 1.2, 0.05, x, 1.86, s * (z + 0.01), WOODD); if (hi()) k.box(0.06, 0.06, 0.02, x, 2.38, s * (z + 0.04), CHROME); }
    for (let i = 0; i < np; i++) { const x = x0 - pw * (i + 0.5);
      k.box(pw - 0.24, 0.72, 0.006, x, 1.86, zs, i % 2 ? BLU : GRN);
      if (hi()) { k.add(new THREE.BoxGeometry(0.36, 0.36, 0.008).rotateZ(Math.PI / 4).translate(x, 1.86, s * (z + 0.006)), i % 2 ? YEL : RED);
        k.add(new THREE.BoxGeometry(0.16, 0.16, 0.008).rotateZ(Math.PI / 4).translate(x, 1.86, s * (z + 0.01)), WHT);
        k.box(0.01, 0.05, 0.05, x, 1.86, s * (z + 0.014), CHROME);
        k.box(pw - 0.34, 0.025, 0.006, x, 2.16, zs, YEL).box(pw - 0.34, 0.025, 0.006, x, 1.56, zs, YEL); }
      else k.add(new THREE.BoxGeometry(0.28, 0.28, 0.008).rotateZ(Math.PI / 4).translate(x, 1.86, s * (z + 0.006)), i % 2 ? YEL : RED); }
    k.em(EMIT.MARKER, kk => { for (let i = 0; i < 4; i++) kk.box(0.08, 0.05, 0.03, x0 - 0.6 - i * 1.6, 1.13, s * (z + 0.01), AMBER); });
    if (hi()) for (let i = 0; i < 10; i++) k.box(0.03, 0.05, 0.04, x0 - 0.3 - i * 0.6, 1.08, s * (z + 0.01), DARK);   // rope hooks
  }
  // tarpaulin over the load, lashed with ropes
  const TARP = [0.2, 0.27, 0.11], TARPD = [0.13, 0.18, 0.07], ROPE = [0.85, 0.8, 0.6];
  k.rbox(L - 0.1, 0.45, Wd * 0.97, 0.15, cx - 0.02, 2.55, 0, TARP);
  for (const s of [1, -1]) k.box(L - 0.2, 0.16, 0.012, cx, 2.42, s * (z + 0.016), TARP);
  if (hi()) for (let i = 0; i < 6; i++) { const x = x0 - 0.4 - i * 1.02;
    k.box(0.025, 0.02, Wd * 0.9, x, 2.78, 0, ROPE);
    for (const s of [1, -1]) k.box(0.025, 0.42, 0.015, x, 2.56, s * (z + 0.03), ROPE);
    if (i < 5) k.box(0.42, 0.01, Wd * 0.82, x - 0.51, 2.774, 0, TARPD); }                       // sag between the rope lines
  // rear: yellow board with HORN OK PLEASE, blue strip, chains on the tailgate
  const xb = x1 - 0.012;
  k.box(0.02, 0.92, Wd * 0.94, xb, 1.92, 0, YEL);
  k.box(0.022, 0.08, Wd * 0.94, xb, 2.34, 0, RED).box(0.022, 0.08, Wd * 0.94, xb, 1.5, 0, RED);
  k.box(0.022, 0.12, Wd * 0.7, xb, 1.66, 0, BLU);
  if (hi()) { letters(k, 'HORN OK PLEASE', xb - 0.014, 2.06, 0, 0.12, RED, 1);
    for (const s of [1, -1]) { const zm = s * 0.96;                                               // painted lotus motifs either side
      k.add(new THREE.BoxGeometry(0.008, 0.26, 0.26).rotateX(Math.PI / 4).translate(xb - 0.014, 2.06, zm), GRN);
      cyl(k, 0.08, 0.008, 'x', xb - 0.02, 2.06, zm, [0.95, 0.45, 0.6], 14); cyl(k, 0.035, 0.008, 'x', xb - 0.026, 2.06, zm, YEL, 10); }
    for (let i = 0; i < 12; i++) k.box(0.01, 0.06, Wd * 0.9 / 12 - 0.012, xb - 0.016, 1.5, -Wd * 0.45 + (i + 0.5) * Wd * 0.9 / 12, i % 2 ? WHT : RED);   // reflector strip
    letters(k, 'USE DIPPER AT NIGHT', xb - 0.014, 1.66, 0, 0.07, WHT, 1);
    for (const s of [1, -1]) for (let i = 0; i < 5; i++) k.add(new THREE.TorusGeometry(0.03, 0.007, 4, 8).rotateY(i % 2 ? Math.PI / 2 : 0).translate(xb - 0.02, 2.36 - i * 0.05, s * (z - 0.1)), CHROME); }
  else k.box(0.022, 0.18, Wd * 0.8, xb - 0.002, 2.06, 0, RED);
  truckRear(k, Wd, x1, xr);
  rb(k, 0.6, 0.4, 0.4, 0.04, -3.25, 0.82, z - 0.36, [0.16, 0.22, 0.34]);                          // tool box (kerb side)
  if (hi()) { k.box(0.6, 0.03, 0.42, -3.25, 1.035, z - 0.36, CHROME); k.box(0.1, 0.06, 0.02, -3.25, 0.9, z - 0.15, CHROME);
    for (const s of [1, -1]) { k.box(1.2, 0.08, 0.1, xr, 0.72, s * 0.45, DARK); k.box(0.9, 0.05, 0.1, xr, 0.66, s * 0.45, DARK);   // leaf springs
      for (const dx of [-0.6, 0.6]) k.box(0.06, 0.16, 0.08, xr + dx, 0.78, s * 0.45, DARK); } }
  // wheels: single front, dual rear
  for (const s of [1, -1]) { tWheel(k, xa, s, 1.13); tWheel(k, xr, s, z - 0.02, { dual: true }); }
  for (const s of [1, -1]) k.box(0.04, 0.7, 0.66, xr + 0.62, 0.72, s * (z - 0.3), RUB);          // flap ahead of the rear wheels
  if (hi()) for (const s of [1, -1]) { k.box(0.06, 0.12, 0.06, 3.9, 0.5, s * 1.05, [0.1, 0.1, 0.1]);   // black tassels at the bumper ends
    for (let i = 0; i < 3; i++) k.box(0.015, 0.28, 0.025, 3.9, 0.32, s * (1.0 + i * 0.04), [RED, YEL, GRN][i]); }
  return k.build();
}

// ---------------------------------------------------------------- construction tipper (Tata LPK 2518 style): 7.6 m, 3 axles, ribbed steel box
export function tipper() {
  const k = new Kit(), Wd = 2.45, xf = 3.8, xc = xf - 0.12, xa = xc - 1.08, r1 = -1.3, r2 = -2.65, x0 = 1.45, x1 = -3.72, cx = (x0 + x1) / 2, L = x0 - x1, z = Wd / 2;
  const STEEL = [0.9, 0.62, 0.05], RIB = [0.6, 0.4, 0.03], SAND = [0.66, 0.52, 0.34];
  truckCab(k, Wd, xf, { crown: false, deco: false });
  chassis(k, Wd, xf - 0.2, x1 + 0.05, xa, [r1, r2], { tankX: 1.1, spare: [1.76, 1.5, -0.6] });
  // tipping body: sub-frame, floor kicking up over the last 0.7 m (scoop end), sides cut to follow it, headboard, cab-protector canopy
  const xR = x1 + 0.7, yb = x => x > xR ? 1.35 : 1.35 + (xR - x) / 0.7 * 0.27;
  k.box(L, 0.16, 0.95, cx, 1.18, 0, DARK);
  k.box(x0 - xR, 0.1, Wd - 0.1, (x0 + xR) / 2, 1.31, 0, STEEL);
  bar(k, xR, 1.31, x1 + 0.02, 1.58, 0.1, Wd - 0.1, 0, STEEL);
  for (const s of [1, -1]) xyPanel(k, [[x0, 1.35], [x0, 2.41], [x1, 2.41], [x1, 1.62], [xR, 1.35]], 0.07, s * (z - 0.035), STEEL);
  k.box(0.08, 1.3, Wd, x0 - 0.04, 2.0, 0, STEEL);
  const cf = xc - 0.4, ca = Math.atan2(2.9 - 2.64, cf - x0 + 0.06);
  slab(k, x0 - 0.06, 2.64, cf, 2.9, 0.08, Wd * 0.96, STEEL);
  k.box(0.06, 0.14, Wd * 0.96, cf, 2.86, 0, RIB);
  for (const s of [1, -1]) {
    rb(k, L + 0.06, 0.13, 0.15, 0.04, cx, 2.43, s * (z - 0.02), RIB);                           // top rail
    k.box(x0 - xR + 0.02, 0.14, 0.12, (x0 + xR) / 2, 1.34, s * (z - 0.03), RIB);                 // bottom rail
    bar(k, xR, 1.34, x1 - 0.02, 1.62, 0.14, 0.12, s * (z - 0.03), RIB);                           // ... rising to the tail
    for (let i = 0; i < 8; i++) { const x = x0 - 0.3 - i * (L - 0.5) / 7, y0 = yb(x) + 0.02; k.box(0.09, 2.38 - y0, 0.06, x, (2.38 + y0) / 2, s * (z + 0.02), RIB); }
    k.box(0.12, 1.1, 0.08, x0 - 0.06, 1.95, s * (z + 0.02), RIB);
    k.em(EMIT.MARKER, kk => { for (const x of [x0 - 0.5, xR + 0.2]) kk.box(0.08, 0.05, 0.03, x, 1.3, s * (z + 0.045), AMBER); });
  }
  // canopy ribs (gallery only): transverse on top, three runners underneath
  if (hi()) { const L2 = Math.hypot(cf - x0 + 0.06, 0.26), mx = (x0 - 0.06 + cf) / 2;
    for (let i = 0; i < 5; i++) { const t = 0.1 + i * 0.2, x = x0 - 0.06 + t * (cf - x0 + 0.06), y = 2.64 + t * 0.26;
      k.add(new THREE.BoxGeometry(0.06, 0.05, Wd * 0.96).rotateZ(ca).translate(x - Math.sin(ca) * 0.06, y + Math.cos(ca) * 0.06, 0), RIB); }
    for (const zz of [-0.75, 0, 0.75]) k.add(new THREE.BoxGeometry(L2, 0.06, 0.06).rotateZ(ca).translate(mx + Math.sin(ca) * 0.07, 2.77 - Math.cos(ca) * 0.07, zz), RIB); }
  // sand heaped above the rails
  k.profile([[x1 + 0.12, 2.3], [x0 - 0.12, 2.3], [x0 - 0.12, 2.44], [x0 - 1.2, 2.7, (x0 + x1) / 2, 2.7], [x1 + 1.2, 2.7, x1 + 0.12, 2.42]], Wd - 0.42, SAND, 0, hi() ? 0.12 : 0.06);
  // tailgate: ribbed plate hung from top hinges, locking levers at the bottom
  const xt = x1 - 0.04;
  k.box(0.08, 0.84, Wd, xt, 2.0, 0, STEEL);
  for (const y of [1.72, 2.0, 2.3]) k.box(0.07, 0.09, Wd * 0.96, xt - 0.06, y, 0, RIB);
  for (const zz of [-0.75, 0.75]) k.box(0.07, 0.82, 0.09, xt - 0.06, 2.0, zz, RIB);
  if (hi()) for (let i = 0; i < 10; i++) k.box(0.01, 0.06, Wd * 0.9 / 10 - 0.012, xt - 0.1, 1.62, -Wd * 0.45 + (i + 0.5) * Wd * 0.9 / 10, i % 2 ? WHT : RED);   // conspicuity tape
  if (hi()) for (const s of [1, -1]) { cyl(k, 0.05, 0.2, 'z', xt, 2.44, s * (z + 0.06), DARK, 10); k.box(0.06, 0.3, 0.05, xt - 0.07, 1.72, s * (z - 0.15), DARK);
    k.box(0.12, 0.14, 0.14, x1 + 0.15, 1.12, s * 0.45, DARK); }                                  // hinge pins, levers, rear pivot
  // front-mounted telescopic hoist ram between the cab and the body
  // (set off to the kerb side so it shows in the gap past the cab corner; the spare stands on the road side)
  const xh = x0 + 0.15, zh = 0.32;
  cyl(k, 0.13, 0.6, 'y', xh, 1.2, zh, DARK, hi() ? 16 : 7);
  cyl(k, 0.105, 0.42, 'y', xh, 1.68, zh, CHROME, hi() ? 16 : 7);
  cyl(k, 0.085, 0.38, 'y', xh, 2.06, zh, CHROME, hi() ? 16 : 7);
  if (hi()) for (const y of [1.5, 1.89]) cyl(k, 0.118, 0.04, 'y', xh, y, zh, DARK, 16);     // stage collars
  k.box(0.22, 0.14, 0.36, xh - 0.06, 2.28, zh, DARK);                                            // top bracket on the headboard
  k.box(0.32, 0.12, 0.6, xh, 0.9, 0.2, DARK);
  // tandem bogie: trunnion between the axles, leaf springs spanning them
  k.box(0.3, 0.25, 0.9, (r1 + r2) / 2, 0.65, 0, DARK);
  if (hi()) for (const s of [1, -1]) { k.box(r1 - r2 + 0.3, 0.1, 0.1, (r1 + r2) / 2, 0.74, s * 0.45, DARK); k.box(r1 - r2 - 0.3, 0.06, 0.1, (r1 + r2) / 2, 0.67, s * 0.45, DARK); }
  // rear mudguards over the tandem, with curled front and rear lips
  for (const s of [1, -1]) { const zg = s > 0 ? z - 0.62 : -z;
    k.box(r1 - r2 + 0.7, 0.06, 0.62, (r1 + r2) / 2, 1.06, s * (z - 0.31), RUB);
    k.box(r1 - r2 + 0.7, 0.18, 0.02, (r1 + r2) / 2, 0.98, s * (z + 0.0), RUB);                   // side valance
    for (const [xq, a0, a1] of [[r1 + 0.35, 0, Math.PI / 2], [r2 - 0.35, Math.PI / 2, Math.PI]]) {
      const sh = new THREE.Shape(); sh.absarc(0, 0, 0.28, a0, a1, false); sh.absarc(0, 0, 0.24, a1, a0, true);
      k.add(new THREE.ExtrudeGeometry(sh, { depth: 0.62, bevelEnabled: false, curveSegments: hi() ? 6 : 2 }).translate(xq, 0.8, zg), RUB); } }
  truckRear(k, Wd, x1 + 0.05, r2, { flapArt: false });
  for (const s of [1, -1]) { tWheel(k, xa, s, 1.15); tWheel(k, r1, s, z - 0.02, { dual: true }); tWheel(k, r2, s, z - 0.02, { dual: true }); }
  return k.build();
}
