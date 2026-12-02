// Buses: ASTC electric (Tata Ultra / Starbus EV, low floor), ASTC pink (Tata Starbus), private city bus (front-engine
// high-floor Tata LP / Ashok Leyland body, open doorways, route colour strips) and the Traveller / Winger minibus.
// x forward (nose at +x), y up, z across (+z = kerb / left side, doors); metres; origin at ground centre.
import { THREE, Kit, GLASS, TYRE, CHROME, LAMP, TAIL, W1, EMIT, DARK, PLASTIC, AMBER, DRLC, PLATE, hi, plate } from './common.js';

const FRAME = [0.05, 0.05, 0.055], RIM = [0.6, 0.62, 0.65], HUB = [0.22, 0.23, 0.25], ALU = [0.7, 0.72, 0.75], WHITE = [0.92, 0.92, 0.9];
const INSIDE = [0.09, 0.09, 0.1], STEP = [0.32, 0.33, 0.35], BOARDC = [0.1, 0.07, 0.035], LED = [0.62, 0.36, 0.06], REV = [0.85, 0.86, 0.86];
const V3 = THREE.Vector3;

// small parts: rounded in the gallery, plain boxes at district detail
const rb = (k, sx, sy, sz, r, x, y, z, col, tint) => hi() ? k.rbox(sx, sy, sz, r, x, y, z, col, tint || 0) : k.box(sx, sy, sz, x, y, z, col, tint);
function shape(pts) {
  const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
  for (const q of pts.slice(1)) { if (q.length === 4) sh.quadraticCurveTo(q[0], q[1], q[2], q[3]); else sh.lineTo(q[0], q[1]); }
  sh.closePath(); return sh;
}
// side profile (x, y) extruded across width W with rounded edges (bevel b), painted per face: paint(centroid, normal) -> { col, tint, e }
function shell(k, pts, W, b, paint) {
  const d = W - 2 * b, g = new THREE.ExtrudeGeometry(shape(pts), { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b,
    bevelSegments: hi() ? 3 : 1, curveSegments: hi() ? 9 : 3 });
  g.translate(0, 0, -d / 2); k.addFaces(g, paint);
}
// cylinder between two points
const tube = (k, A, B, r, col, n) => { const d = new V3().subVectors(B, A), L = d.length();
  const g = new THREE.CylinderGeometry(r, r, L, n || (hi() ? 8 : 4), 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return k.add(g, col); };
// cylinder with its axis along x (round lamps) or z (wheels)
const cylX = (k, r, len, x, y, z, col, n) => k.add(new THREE.CylinderGeometry(r, r, len, n || (hi() ? 14 : 7)).rotateZ(Math.PI / 2).translate(x, y, z), col);
const cylZ = (k, r, len, x, y, z, col, n) => k.add(new THREE.CylinderGeometry(r, r, len, n || (hi() ? 20 : 9)).rotateX(Math.PI / 2).translate(x, y, z), col);
// box rotated about z (parts lying on a raked windscreen / face)
const tilt = (k, sx, sy, sz, a, x, y, z, col, tint = 0) => k.add(new THREE.BoxGeometry(sx, sy, sz).rotateZ(a).translate(x, y, z), col, tint);

// heavy vehicle wheel: tyre, painted steel disc, hub; rear = dual tyres (one wide tyre at district detail). zo = outer face, s = side
function bWheel(k, r, x, zo, s, dual, rim = RIM) {
  const w = r > 0.42 ? 0.28 : 0.2, HI = hi();
  if (dual && !HI) { cylZ(k, r, 2 * w + 0.02, x, r, s * (zo - w - 0.01), TYRE); cylZ(k, r * 0.6, 0.02, x, r, s * (zo + 0.002), rim, 8); return; }
  cylZ(k, r, w, x, r, s * (zo - w / 2), TYRE); if (dual) cylZ(k, r, w, x, r, s * (zo - w * 1.5 - 0.02), TYRE);
  if (!HI) { cylZ(k, r * 0.6, 0.02, x, r, s * (zo + 0.002), rim, 8); return; }
  const fz = s * zo;
  k.add(new THREE.TorusGeometry(r * 0.83, r * 0.13, 6, 22).scale(1, 1, 0.9).translate(x, r, fz - s * 0.04), TYRE);  // rounded sidewall
  cylZ(k, r * 0.62, 0.02, x, r, fz + (dual ? -s * 0.03 : s * 0.0), rim, 18);                                    // disc (dished for duals)
  cylZ(k, r * 0.66, 0.03, x, r, fz + (dual ? -s * 0.025 : s * 0.0), DARK, 18);
  cylZ(k, r * 0.6, 0.02, x, r, fz + (dual ? -s * 0.02 : s * 0.01), rim, 18);
  cylZ(k, r * 0.24, 0.08, x, r, fz + s * (dual ? 0.0 : 0.04), HUB, 12);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; cylZ(k, 0.022, 0.05, x + Math.cos(a) * r * 0.32, r + Math.sin(a) * r * 0.32, fz + s * (dual ? 0.0 : 0.035), CHROME, 6); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; k.add(new THREE.CylinderGeometry(r * 0.08, r * 0.08, 0.03, 8).rotateX(Math.PI / 2)   // vent holes
    .translate(x + Math.cos(a) * r * 0.47, r + Math.sin(a) * r * 0.47, fz + s * (dual ? -0.015 : 0.015)), DARK); }
}

// ---------------------------------------------------------------- full-size bus
// three looks share the builder: ev (ASTC Tata electric, low floor), livery without ev (ASTC pink Starbus), plain (private city bus)
export function cityBus({ L = 11, H = 3.2, lowFloor = false, livery = null, liveryTint = 1, stripe = [0.95, 0.95, 0.92], ev = false } = {}) {
  const EV = ev, PK = !ev && !!livery, PV = !EV && !PK, HI = hi();
  const k = new Kit(), Wd = 2.5, Z = Wd / 2, xF = L / 2, xB = -L / 2;
  // catalogue liveries are sRGB triplets; vertex colours are linear
  const body = livery ? livery.map(c => Math.pow(c, 2.2)) : W1, bt = livery ? 0 : liveryTint, BODY = { col: body, tint: bt };
  const r = EV ? 0.48 : 0.5, gc = EV ? 0.3 : PK ? 0.42 : 0.55;                  // wheel radius, skirt bottom
  const yR = EV ? H - 0.3 : H - 0.05;                                              // body roof (EV: battery / AC fairing above)
  const xfa = PV ? xF - 1.5 : xF - Math.max(2.25, 0.2 * L), xra = PV ? xB + 0.31 * L : xB + 0.265 * L;
  const ar = r + 0.12, b = PV ? 0.09 : 0.12;                                       // wheel arch radius, edge rounding
  const rk = EV ? 0.12 : PK ? 0.26 : 0.1, tr = EV ? 0.42 : PK ? 0.5 : 0.3, trR = PV ? 0.22 : 0.3, rbF = 0.16, rbR = 0.12;
  const ws0 = EV ? 0.82 : PK ? 1.12 : 1.56, yC = yR - tr;                           // windscreen bottom, start of the roof curve
  const ws1 = PV ? yC + 0.02 : yR - 0.12, rw0 = EV ? 1.85 : 1.75, rw1 = EV ? yR - 0.32 : yR - 0.5;
  const win0 = EV ? 1.14 : PK ? 1.58 : 1.72, win1 = EV ? yR - 0.2 : PK ? 2.72 : 2.66;
  const fx = y => y <= ws0 ? xF : xF - rk * (y - ws0) / (yC - ws0), ra = Math.atan(rk / (yC - ws0));
  // profile, shrunk so the bevel grows it back to the true outline
  const sx = (xF - b) / xF, sy = (yR - gc - 2 * b) / (yR - gc), Yf = y => gc + b + (y - gc) * sy;
  const P = (x, y) => [x * sx, Yf(y)], Q = (cx, cy, ex, ey) => [...P(cx, cy), ...P(ex, ey)];
  const pts = [P(xB + rbR, gc)];
  for (const xa of [xra, xfa]) { const a = ar + b, d0 = gc > r ? Math.sqrt(a * a - (gc - r) ** 2) : a;
    pts.push(P(xa - d0, gc)); if (gc < r) pts.push(P(xa - a, r));
    pts.push(Q(xa - a, r + a * 0.98, xa, r + a)); pts.push(gc < r ? Q(xa + a, r + a * 0.98, xa + a, r) : Q(xa + a, r + a * 0.98, xa + d0, gc));
    if (gc < r) pts.push(P(xa + a, gc)); }
  pts.push(P(xF - rbF, gc), Q(xF, gc, xF, gc + rbF));
  const fb = [ws0 - 0.07, ws0]; if (PV) fb.unshift(1.28, 1.46);
  for (const y of fb) pts.push(P(xF, y));
  pts.push(P(fx(yC), yC), Q(fx(yC) - 0.04, yR, fx(yC) - tr, yR), P(xB + trR, yR), Q(xB, yR, xB, yR - trR));
  for (const y of [rw1, rw0, rw0 - 0.07, ...(PV ? [1.46, 1.28] : [])]) pts.push(P(xB, y));
  pts.push(P(xB, gc + rbR));
  const A0 = { col: EV || PK ? FRAME : body, tint: EV || PK ? 0 : bt };          // A-pillar (black glazing surround on the ASTC buses)
  shell(k, pts, Wd, b, (c, n) => {
    if (n.y < -0.7 && c.y < Yf(gc) + 0.02) return { col: DARK };                                                   // underside
    for (const xa of [xfa, xra]) if (Math.abs(c.x - xa * sx) < ar + b && c.y < r + ar + b && Math.abs(n.z) < 0.75) return { col: INSIDE };   // arch liners
    if (n.x > 0.2 && c.x > 0) {
      if (c.y > Yf(ws0) && c.y < Yf(ws1)) return Math.abs(n.z) < 0.5 ? { col: GLASS } : A0;
      if (c.y > Yf(ws0 - 0.07) && c.y < Yf(ws0)) return { col: FRAME };
      if (PV && c.y > Yf(1.28) && c.y < Yf(1.46)) return { col: stripe };
    }
    if (n.x < -0.2 && c.x < 0) {
      if (c.y > Yf(rw0) && c.y < Yf(rw1)) return Math.abs(n.z) < 0.5 ? { col: GLASS } : A0;
      if (c.y > Yf(rw0 - 0.07) && c.y < Yf(rw0)) return { col: FRAME };
      if (PV && c.y > Yf(1.28) && c.y < Yf(1.46)) return { col: stripe };
    }
    return BODY; });

  // full-width strip (both sides at once), split around the wheel arches when it runs below the arch tops
  const segs = (x0, x1, cut) => { if (!cut) return [[x0, x1]]; const o = []; let a = x0;
    for (const xa of [xra, xfa]) { o.push([a, xa - ar - 0.03]); a = xa + ar + 0.03; } o.push([a, x1]); return o.filter(([p, q]) => q - p > 0.05); };
  const band = (y0, y1, col, tint = 0, dz = 0.005, x0 = xB + b, x1 = xF - b) => {
    for (const [p, q] of segs(x0, x1, y0 < r + ar + 0.02)) k.box(q - p, y1 - y0, Wd + 2 * dz, (p + q) / 2, (y0 + y1) / 2, 0, col, tint); };

  // ---- side glazing, pillars, frames
  const gx0 = xB + (EV ? 0.4 : 0.32), gx1 = xF - (EV ? 0.55 : PK ? 0.5 : 0.3);
  // lower glass stays dark (seat backs), the upper part glows with the tube lights at night
  const wm = win0 + (EV ? 0.62 : 0.34);
  k.box(gx1 - gx0, wm - win0, Wd + 0.012, (gx0 + gx1) / 2, (win0 + wm) / 2, 0, GLASS);
  k.em(EMIT.CABIN, kk => kk.box(gx1 - gx0, win1 - wm, Wd + 0.012, (gx0 + gx1) / 2, (wm + win1) / 2, 0, GLASS));
  // doors (kerb side): [centre x, width, leaves]
  const dW = EV ? 1.2 : PK ? 1.05 : 0.95;
  const doors = PV ? [[xfa - ar - 0.12 - dW / 2, dW], [xra + ar + 0.15 + dW / 2, dW]]
    : [[xfa + ar + 0.12 + dW / 2 > xF - 0.4 ? xF - 0.42 - dW / 2 : xfa + ar + 0.12 + dW / 2, dW], [(xfa + xra) / 2 + (EV ? 0.2 : 0), EV ? 1.25 : dW]];
  const inDoor = x => doors.some(([c, w]) => Math.abs(x - c) < w / 2 + 0.06);
  const pitch = EV ? 1.55 : PK ? 1.12 : 0.92, pw = EV ? 0.045 : PK ? 0.11 : 0.13;
  for (let x = gx0 + pitch * 0.85; x < gx1 - 0.3; x += pitch) k.box(pw, win1 - win0 + 0.01, Wd + (EV ? 0.016 : 0.026), x, (win0 + win1) / 2, 0, EV ? FRAME : body, EV ? 0 : bt);
  if (PV) {   // aluminium sliding-window frames: sill, header, mid rail; grab bars outside (gallery)
    band(win0 - 0.02, win0 + 0.03, ALU, 0, 0.016, gx0, gx1); band(win1 - 0.03, win1 + 0.02, ALU, 0, 0.016, gx0, gx1);
    band((win0 + win1) / 2 + 0.06, (win0 + win1) / 2 + 0.09, ALU, 0, 0.016, gx0, gx1);
    if (HI) for (const y of [win0 + 0.22, win0 + 0.4]) for (const s of [1, -1]) { let a = gx0;
      const cuts = s > 0 ? doors.map(([c, w]) => [c - w / 2 - 0.08, c + w / 2 + 0.08]).sort((p, q) => p[0] - q[0]) : [];
      for (const [p, q] of [...cuts, [gx1, gx1]]) { if (p - a > 0.2) k.box(p - a, 0.022, 0.022, (a + p) / 2, y, s * (Z + 0.055), ALU); a = q; } }
  }
  if (PK) { band(win0 - 0.03, win0 + 0.01, FRAME, 0, 0.014, gx0, gx1); band(win1 - 0.01, win1 + 0.03, FRAME, 0, 0.014, gx0, gx1); }
  // ---- livery bands
  if (EV) { band(gc, gc + 0.16, PLASTIC); band(win0 - 0.075, win0 - 0.035, WHITE, 0, 0.006); }
  if (PK) { band(1.25, 1.42, WHITE); band(1.46, 1.5, [0.55, 0.16, 0.36]); band(gc, gc + 0.13, PLASTIC); }
  if (PV) { band(1.28, 1.46, stripe); band(1.5, 1.54, DARK); band(win1 + 0.1, win1 + 0.2, stripe); band(gc, gc + 0.1, DARK);
    band(yR - 0.15, yR - 0.11, ALU, 0, 0.02, xB + trR, xF - 0.45); }                  // rain gutter
  // ---- doors (kerb side +z)
  const dy0 = EV ? gc + 0.04 : PK ? gc + 0.02 : 0.42, dy1 = EV ? win1 - 0.02 : PK ? 2.62 : 2.6;
  for (const [c, w] of doors) {
    if (PV) {   // open doorway: dark stairwell, two steps, chrome grab pole (private buses run with the doors open)
      k.box(w, dy1 - dy0, 0.012, c, (dy0 + dy1) / 2, Z + 0.02, INSIDE);
      k.box(w + 0.08, 0.06, 0.03, c, dy1 + 0.03, Z + 0.02, ALU); for (const s of [-1, 1]) k.box(0.04, dy1 - dy0, 0.03, c + s * (w / 2 + 0.02), (dy0 + dy1) / 2, Z + 0.02, ALU);
      for (const [y, d] of [[0.5, 0.2], [0.82, 0.08]]) k.box(w - 0.04, 0.05, d, c, y, Z + 0.02 - d / 2 + 0.03, STEP);
      tube(k, new V3(c - w / 2 + 0.12, dy0 + 0.35, Z + 0.06), new V3(c - w / 2 + 0.12, dy1 - 0.1, Z + 0.06), 0.02, CHROME);
      continue; }
    k.box(w, dy1 - dy0, 0.02, c, (dy0 + dy1) / 2, Z + 0.016, FRAME);
    const lw = w / 2;
    for (const s of [-1, 1]) { const cx = c + s * lw / 2;
      k.em(EMIT.CABIN, kk => kk.box(lw - 0.12, 0.95, 0.012, cx, dy1 - 0.55, Z + 0.028, GLASS));
      if (EV) k.box(lw - 0.12, dy1 - dy0 - 1.25, 0.012, cx, (dy0 + 0.1 + dy1 - 1.05) / 2, Z + 0.028, GLASS);
      else k.box(lw - 0.12, 0.5, 0.012, cx, dy0 + 0.45, Z + 0.028, GLASS); }
    if (HI) for (const s of [-1, 1]) k.box(0.025, 0.7, 0.03, c + s * 0.12, (dy0 + dy1) / 2 + 0.1, Z + 0.04, ALU);   // door handles / grab rails
  }
  // side destination board near the front door (gallery), wheel-chair sign on the EV middle door
  if (!PV) k.em(EMIT.BOARD, kk => kk.box(1.1, 0.2, 0.02, doors[0][0] - dW / 2 - 0.75, win1 - 0.2, Z + 0.016, BOARDC));
  if (EV && HI) k.box(0.22, 0.22, 0.01, doors[1][0] + 0.32, 1.55, Z + 0.032, [0.15, 0.35, 0.75]);

  // ---- front: destination board, wipers, lamps, bumper, plate
  const yb = PV ? yC - 0.2 : yC - 0.12, bh = PV ? 0.3 : 0.3;
  if (PV) tilt(k, 0.06, 0.07, Wd - 0.2, ra, fx(yb - bh / 2 - 0.05) - 0.005, yb - bh / 2 - 0.05, 0, body, bt);          // bar between screen and board
  k.em(EMIT.BOARD, kk => { tilt(kk, 0.03, bh, Wd * 0.8, ra, fx(yb) + 0.002, yb, 0, BOARDC); tilt(kk, 0.03, bh * 0.4, Wd * 0.62, ra, fx(yb) + 0.008, yb, 0, LED); });
  if (PV) tilt(k, 0.08, ws1 - ws0, 0.07, ra, fx((ws0 + ws1) / 2), (ws0 + ws1) / 2, 0, FRAME);                        // split windscreen
  for (const s of [1, -1]) {   // wipers parked along the bottom of the screen
    const y = ws0 + 0.12; k.add(new THREE.BoxGeometry(0.025, 0.03, 0.85).rotateX(s * 0.18).rotateZ(ra).translate(fx(y) + 0.025, y + 0.06, s * 0.42 - 0.05), FRAME);
    if (HI) cylX(k, 0.03, 0.06, fx(ws0) + 0.02, ws0 + 0.02, s * 0.8 - 0.05, FRAME, 8); }
  if (EV) {   // Tata Ultra EV face: black lamp band, slim wrap-round LED headlamps, DRL strip, low bumper
    rb(k, 0.07, 0.34, Wd - 0.2, 0.03, xF, 0.62, 0, FRAME);
    for (const s of [1, -1]) { rb(k, 0.06, 0.12, 0.46, 0.03, xF + 0.025, 0.66, s * 0.84, LAMP); k.em(EMIT.DRL, kk => kk.box(0.03, 0.03, 0.56, xF + 0.04, 0.75, s * 0.8, DRLC));
      k.em(EMIT.MARKER, kk => kk.box(0.03, 0.06, 0.16, xF + 0.04, 0.54, s * 0.98, AMBER)); if (HI) k.sph(0.045, xF + 0.02, 0.5, s * 0.6, LAMP, 0, 0, 0.8); }
    rb(k, 0.2, 0.17, Wd - 0.04, 0.06, xF - 0.04, gc + 0.07, 0, PLASTIC); plate(k, xF + 0.06, 0.36, 0.5, 0.12, PLATE.green, false);
    if (HI) k.box(0.02, 0.05, 0.3, xF + 0.03, 0.62, 0, CHROME);
  } else if (PK) {   // Starbus face: black lower mask with twin rectangular lamps each side, grille, bumper
    rb(k, 0.07, 0.42, Wd - 0.16, 0.04, xF, 0.79, 0, FRAME);
    for (const s of [1, -1]) { for (const z of [0.96, 0.72]) rb(k, 0.05, 0.16, 0.22, 0.03, xF + 0.03, 0.83, s * z, LAMP);
      k.em(EMIT.MARKER, kk => kk.box(0.03, 0.07, 0.2, xF + 0.04, 0.65, s * 0.96, AMBER)); }
    if (HI) for (let i = 0; i < 4; i++) k.box(0.02, 0.025, 0.9, xF + 0.04, 0.68 + i * 0.06, 0, [0.2, 0.2, 0.22]);
    rb(k, 0.2, 0.18, Wd, 0.06, xF - 0.02, gc + 0.07, 0, PLASTIC); plate(k, xF + 0.08, 0.5, 0.5, 0.12, PLATE.yellow, false);
  } else {   // front-engine bus: chrome grille, four round headlamps in chrome bezels, heavy bumper, indicators
    rb(k, 0.05, 0.4, 0.95, 0.04, xF + 0.01, 1.04, 0, CHROME); k.box(0.05, 0.32, 0.85, xF + 0.02, 1.04, 0, DARK);
    if (HI) for (let i = 0; i < 5; i++) k.box(0.02, 0.025, 0.85, xF + 0.045, 0.92 + i * 0.06, 0, ALU);
    for (const s of [1, -1]) { for (const z of [0.98, 0.74]) { cylX(k, 0.1, 0.05, xF + 0.01, 1.0, s * z, CHROME); cylX(k, 0.08, 0.03, xF + 0.03, 1.0, s * z, LAMP); }
      k.em(EMIT.MARKER, kk => kk.box(0.03, 0.08, 0.2, xF + 0.02, 1.2, s * 0.92, AMBER)); }
    rb(k, 0.22, 0.26, Wd + 0.06, 0.05, xF + 0.02, 0.66, 0, [0.12, 0.12, 0.13]); plate(k, xF + 0.13, 0.66, 0.5, 0.12, PLATE.yellow, false);
    if (HI) for (const s of [1, -1]) k.box(0.04, 0.1, 0.06, xF + 0.14, 0.68, s * 0.5, CHROME);
  }
  // clearance lamps on the roof corners
  for (const s of [1, -1]) { k.em(EMIT.MARKER, kk => kk.box(0.05, 0.05, 0.1, fx(yC) - tr * 0.55, yR - 0.06, s * (Z - 0.2), AMBER));
    k.box(0.05, 0.05, 0.1, xB - 0.005, yR - trR - 0.05, s * (Z - 0.2), TAIL); }
  // ---- mirrors
  for (const s of [1, -1]) {
    if (PV) {   // side arms from the front corner, mirror out beside the screen
      const head = new V3(xF + 0.05, 2.02, s * (Z + 0.36));
      tube(k, new V3(xF - 0.28, 2.32, s * (Z - 0.02)), head.clone().add(new V3(0, 0.2, 0)), 0.018, DARK);
      tube(k, new V3(xF - 0.28, 1.7, s * (Z - 0.02)), head.clone().add(new V3(0, -0.2, 0)), 0.018, DARK);
      rb(k, 0.05, 0.46, 0.26, 0.03, head.x, head.y, head.z, DARK);
      continue; }
    // "bunny ear" mirrors hanging forward of the screen corners on curved stalks
    const base = new V3(fx(yC) - 0.15, yR - 0.15, s * (Z - 0.12)), mid = new V3(xF + 0.2, yR - 0.05, s * (Z + 0.05)), end = new V3(xF + 0.38, 2.28, s * (Z + 0.06));
    tube(k, base, mid, 0.022, DARK); tube(k, mid, end, 0.022, DARK);
    rb(k, 0.05, 0.42, 0.24, 0.03, end.x, 2.06, end.z, DARK); k.box(0.012, 0.36, 0.2, end.x - 0.03, 2.06, end.z, [0.35, 0.4, 0.45]);
  }
  // ---- roof
  if (EV) {   // long battery / AC fairing
    const x0 = xB + 1.0, x1 = xF - 1.45;
    k.profile([[x0, yR - 0.04], [x1, yR - 0.04], [x1 - 0.05, H - 0.1, x1 - 0.6, H - 0.1], [x0 + 0.5, H - 0.1], [x0, H - 0.1, x0, yR - 0.04]], 2.2, body, bt, 0.1);
    for (const x of [x1 - 1.5, x0 + 1.3]) k.box(1.0, 0.03, 1.4, x, H + 0.005, 0, [0.2, 0.21, 0.22]);
    if (HI) for (let i = 0; i < 6; i++) k.box(0.05, 0.02, 1.2, x1 - 1.95 + i * 0.18, H + 0.02, 0, DARK);
  } else { for (const x of PK ? [L * 0.18, -L * 0.2] : [L * 0.1]) rb(k, 0.85, 0.1, 0.85, 0.04, x, yR + 0.03, 0, [0.8, 0.81, 0.82]); }
  // ---- rear: window paint is on the shell; lamps, bumper, plate, route board, ladder
  for (const s of [1, -1]) {
    if (PV) { for (const z of [1.0, 0.78]) { cylX(k, 0.085, 0.04, xB - 0.01, 0.98, s * z, CHROME, HI ? 12 : 6); cylX(k, 0.07, 0.03, xB - 0.025, 0.98, s * z, TAIL, HI ? 12 : 6); }
      k.em(EMIT.MARKER, kk => kk.box(0.03, 0.08, 0.18, xB - 0.02, 1.18, s * 0.92, AMBER)); continue; }
    rb(k, 0.05, EV ? 0.8 : 0.55, 0.13, 0.03, xB - 0.012, EV ? 1.1 : 0.98, s * 1.07, TAIL);
    k.em(EMIT.MARKER, kk => kk.box(0.03, 0.12, 0.13, xB - 0.02, EV ? 0.6 : 0.62, s * 1.07, AMBER));
    k.box(0.03, 0.1, 0.13, xB - 0.02, EV ? 0.47 : 0.5, s * 1.07, REV);
  }
  rb(k, 0.18, 0.2, Wd - 0.02, 0.06, xB + 0.03, gc + 0.06, 0, PV ? [0.12, 0.12, 0.13] : PLASTIC);
  plate(k, xB - 0.08, gc + 0.32, 0.34, 0.2, EV ? PLATE.green : PLATE.yellow, true);
  if (!PV) k.em(EMIT.BOARD, kk => kk.box(0.03, 0.22, 0.6, xB - 0.005, rw1 + 0.15, 0, BOARDC));
  if (EV && HI) for (let i = 0; i < 5; i++) k.box(0.02, 0.03, 1.2, xB - 0.01, 1.3 + i * 0.07, 0, DARK);   // battery cooling louvre
  if (PV && HI) { for (const z of [-0.95, -0.6]) k.box(0.03, yR - 1.25, 0.03, xB - 0.07, (yR + 1.25) / 2 + 0.05, z, ALU);    // roof ladder
    for (let y = 1.4; y < yR; y += 0.3) k.box(0.03, 0.025, 0.35, xB - 0.07, y, -0.775, ALU); }
  // side marker lamps along the skirt
  k.em(EMIT.MARKER, kk => { for (const s of [1, -1]) for (const x of [xfa + ar + 0.3, (xfa + xra) / 2 - 0.9, xra - ar - 0.3]) if (s < 0 || !inDoor(x)) kk.box(0.08, 0.05, 0.02, x, gc + 0.22, s * (Z + 0.012), AMBER); });
  // ---- wheels: single front, dual rear
  for (const s of [1, -1]) { bWheel(k, r, xfa, Z - 0.08, s, false); bWheel(k, r, xra, Z - 0.1, s, true); }
  return k.build();
}

// ---------------------------------------------------------------- Force Traveller / Tata Winger minibus
// semi-forward van: short sloping bonnet, steeply raked screen, tall flat sides, sliding door on the kerb side, twin rear doors
export function minibus() {
  const k = new Kit(), Wd = 2.0, Z = Wd / 2, L = 5.5, xF = L / 2, xB = -L / 2, HI = hi();
  const r = 0.36, gc = 0.38, yR = 2.48, b = 0.09, xfa = xF - 0.98, xra = xB + 1.22, ar = r + 0.1;
  const sx = (xF - b) / xF, sy = (yR - gc - 2 * b) / (yR - gc), Yf = y => gc + b + (y - gc) * sy;
  const P = (x, y) => [x * sx, Yf(y)], Q = (cx, cy, ex, ey) => [...P(cx, cy), ...P(ex, ey)];
  // side profile key points: grille face, bonnet, cowl, screen (A pillar line), roof
  const g0 = 0.78, cw = [1.96, 1.3], top = [1.34, 2.3], aX = y => cw[0] + (top[0] - cw[0]) * (y - cw[1]) / (top[1] - cw[1]);
  const pts = [P(xB + 0.1, gc)];
  for (const xa of [xra, xfa]) { const a = ar + b, d0 = Math.sqrt(a * a - (gc - r) ** 2);
    pts.push(P(xa - d0, gc), Q(xa - a, r + a * 0.98, xa, r + a), Q(xa + a, r + a * 0.98, xa + d0, gc)); }
  pts.push(P(xF - 0.1, gc), Q(xF, gc, xF, gc + 0.12), P(xF, 0.74), P(xF - 0.02, g0), P(xF - 0.05, 1.06),
    Q(xF - 0.08, 1.17, xF - 0.32, 1.2), P(cw[0] + 0.1, 1.27), P(cw[0], cw[1]), P(aX(1.36), 1.36), P(top[0], top[1]),
    Q(top[0] - 0.12, yR, top[0] - 0.5, yR), P(xB + 0.18, yR), Q(xB, yR, xB, yR - 0.18), P(xB, 2.25), P(xB, 1.42), P(xB, gc + 0.1));
  const BODY = { col: W1, tint: 1 };
  shell(k, pts, Wd, b, (c, n) => {
    if (n.y < -0.7 && c.y < Yf(gc) + 0.02) return { col: DARK };
    for (const xa of [xfa, xra]) if (Math.abs(c.x - xa * sx) < ar + b && c.y < r + ar + b && Math.abs(n.z) < 0.75) return { col: INSIDE };
    if (n.x > 0.3 && c.x > 1.0 && c.y > Yf(1.36) && c.y < Yf(2.3) - 0.02) return Math.abs(n.z) < 0.5 ? { col: GLASS } : { col: FRAME };
    if (n.x > 0.3 && c.x > 1.0 && c.y > Yf(cw[1]) && c.y < Yf(1.36)) return { col: FRAME };                   // screen rubber / cowl
    if (n.x < -0.3 && c.x < 0 && c.y > Yf(1.42) && c.y < Yf(2.25) && Math.abs(n.z) < 0.5) return { col: GLASS };
    return BODY; });
  // ---- glazing: front door window follows the A pillar, passenger band behind the B pillar
  const wy0 = 1.44, wy1 = 2.2;
  k.em(EMIT.CABIN, kk => {
    const sh = shape([[0.98, wy0], [aX(wy0) - 0.1, wy0], [aX(wy1 - 0.06) - 0.1, wy1 - 0.06], [aX(wy1) - 0.18, wy1], [0.98, wy1]]);
    kk.add(new THREE.ExtrudeGeometry(sh, { depth: Wd + 0.012, bevelEnabled: false }).translate(0, 0, -Z - 0.006), GLASS);
    if (HI) kk.rbox(3.42, wy1 - wy0, Wd + 0.012, 0.05, -0.85, (wy0 + wy1) / 2, 0, GLASS); else kk.box(3.42, wy1 - wy0, Wd + 0.012, -0.85, (wy0 + wy1) / 2, 0, GLASS); });
  for (const x of [0.92, 0.0, -1.0, -1.85]) k.box(0.1, wy1 - wy0 + 0.02, Wd + 0.02, x, (wy0 + wy1) / 2, 0, FRAME);         // pillars
  // ---- door seams, sliding door rail, handles, side moulding
  const seam = (x0, y0, x1, y1, z) => k.add(new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0), 0.018, 0.012).rotateZ(Math.atan2(y1 - y0, x1 - x0)).translate((x0 + x1) / 2, (y0 + y1) / 2, z), FRAME);
  for (const s of [1, -1]) { const z = s * (Z + 0.004);
    seam(0.93, gc + 0.12, 0.93, wy1 + 0.04, z); seam(aX(1.36) - 0.02, 1.36, xfa - ar * 0.6, r + ar * 0.85, z);                // front door
    k.box(0.12, 0.035, 0.02, 1.08, 1.28, s * (Z + 0.012), DARK);
    if (s > 0) { seam(-0.06, gc + 0.12, -0.06, wy1 + 0.04, z); seam(-0.06, wy1 + 0.04, 0.93, wy1 + 0.04, z); seam(-0.06, gc + 0.12, 0.93, gc + 0.12, z);   // sliding door
      k.box(2.0, 0.035, 0.02, xB + 1.3 + 0.5, wy0 - 0.04, Z + 0.012, DARK); k.box(0.14, 0.035, 0.02, 0.76, 1.25, Z + 0.012, DARK); }
    k.box(xfa - xra - 2 * ar - 0.1, 0.07, 0.02, (xfa + xra) / 2, 0.98, s * (Z + 0.006), PLASTIC);                              // side moulding
  }
  k.em(EMIT.MARKER, kk => { for (const s of [1, -1]) kk.box(0.1, 0.04, 0.02, xfa + ar + 0.12, 1.02, s * (Z + 0.012), AMBER); });
  // ---- face: chrome grille, swept headlamps, bumper, plate, wipers, mirrors
  rb(k, 0.06, 0.26, 0.62, 0.04, xF - 0.02, 0.92, 0, CHROME); k.box(0.06, 0.19, 0.52, xF - 0.01, 0.92, 0, DARK);
  if (HI) for (let i = 0; i < 3; i++) k.box(0.02, 0.022, 0.5, xF + 0.02, 0.87 + i * 0.05, 0, CHROME);
  for (const s of [1, -1]) {
    // big swept-back lamp unit on the nose corner: lens, chrome reflector, amber indicator wrapping round the side
    k.add(new THREE.BoxGeometry(0.4, 0.22, 0.44).rotateY(-s * 0.32).translate(xF - 0.16, 0.97, s * 0.66), FRAME);
    k.add(new THREE.BoxGeometry(0.36, 0.18, 0.36).rotateY(-s * 0.32).translate(xF - 0.1, 0.975, s * 0.64), LAMP);
    if (HI) cylX(k, 0.055, 0.02, xF + 0.03, 0.975, s * 0.58, CHROME, 12);
    k.em(EMIT.MARKER, kk => kk.add(new THREE.BoxGeometry(0.2, 0.1, 0.06).rotateY(-s * 0.55).translate(xF - 0.32, 0.97, s * 0.9), AMBER));
  }
  rb(k, 0.18, 0.34, Wd + 0.02, 0.07, xF - 0.04, 0.56, 0, W1, 1); k.box(0.04, 0.08, 1.2, xF + 0.05, 0.47, 0, DARK);
  plate(k, xF + 0.05, 0.62, 0.45, 0.11, PLATE.yellow, false);
  const ra = Math.atan2(cw[0] - top[0], top[1] - cw[1]);
  for (const s of [1, -1]) { const y = 1.45; k.add(new THREE.BoxGeometry(0.02, 0.025, 0.7).rotateX(s * 0.2).rotateZ(ra).translate(aX(y) + 0.03, y, s * 0.36 - 0.05), FRAME); }
  for (const s of [1, -1]) { const h = new V3(cw[0] + 0.12, 1.58, s * (Z + 0.2));
    tube(k, new V3(cw[0] - 0.12, 1.42, s * (Z - 0.02)), h.clone().add(new V3(0, -0.12, 0)), 0.015, DARK);
    rb(k, 0.05, 0.3, 0.17, 0.03, h.x, h.y, h.z, DARK); }
  // ---- rear: twin doors, tall tail lamps, step bumper, plate, high stop lamp
  k.box(0.02, 0.86, 0.16, xB - 0.004, 1.835, 0, W1, 1); k.box(0.012, 2.25 - gc - 0.1, 0.02, xB - 0.016, (2.25 + gc + 0.1) / 2, 0, FRAME);   // twin rear doors
  for (const s of [1, -1]) { rb(k, 0.05, 0.6, 0.12, 0.03, xB - 0.01, 1.05, s * 0.88, TAIL);
    k.em(EMIT.MARKER, kk => kk.box(0.03, 0.12, 0.1, xB - 0.025, 0.85, s * 0.88, AMBER)); k.box(0.03, 0.1, 0.1, xB - 0.025, 1.3, s * 0.88, REV);
    k.box(0.03, 0.035, 0.14, xB - 0.012, 1.32, s * 0.18, DARK); }
  k.box(0.03, 0.04, 0.3, xB - 0.01, yR - 0.08, 0, TAIL);
  rb(k, 0.2, 0.18, Wd, 0.05, xB + 0.04, 0.5, 0, PLASTIC); plate(k, xB - 0.07, 0.75, 0.34, 0.18, PLATE.yellow, true);
  // roof rails (common on Travellers used as shared taxis)
  if (HI) for (const s of [1, -1]) { k.box(3.6, 0.04, 0.04, -0.6, yR + 0.1, s * (Z - 0.15), ALU);
    for (const x of [-2.3, -0.6, 1.1]) k.box(0.06, 0.1, 0.04, x, yR + 0.04, s * (Z - 0.15), ALU); }
  // ---- wheels
  for (const s of [1, -1]) for (const x of [xfa, xra]) bWheel(k, r, x, Z - 0.06, s, false, [0.72, 0.74, 0.76]);
  return k.build();
}
