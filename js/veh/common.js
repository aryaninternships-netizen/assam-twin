// Shared vehicle parts and constants (colours, plates, wheels, riders). x forward, y up, z across; metres.
import * as THREE from 'three';
import { Kit, GLASS, TYRE, CHROME, LAMP, TAIL, SKIN, HAIR, W1, DETAIL, regMat, matOf } from '../kit.js?v=6';
import { EMIT } from '../vlights.js?v=2';

export const DARK = [0.07, 0.07, 0.08], PLASTIC = regMat([0.13, 0.13, 0.14], 3), AMBER = [1.0, 0.55, 0.1], DRLC = [0.9, 0.95, 1.0];
export const PLATE = { white: [0.92, 0.92, 0.9], yellow: [0.95, 0.78, 0.12], green: [0.1, 0.55, 0.25] };
export const hi = () => DETAIL >= 0.75;
// paint palettes (repeats = more common: white and silver dominate Indian cars)
export const P_CAR = [0xf2f2f2, 0xf2f2f2, 0xf2f2f2, 0xc9ccd1, 0xc9ccd1, 0x8a8f96, 0xb3261e, 0x2a4d8f, 0x1d1f24, 0x6e2a1f];
export const P_SUV = [0xf2f2f2, 0xf2f2f2, 0xf2f2f2, 0x1d1f24, 0xc9ccd1, 0x5a5f66];

// a straight slab between two side-profile points (pillars), across width w
export function slab(k, x0, y0, x1, y1, th, w, col, tint) {
  const L = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0);
  return k.add(new THREE.BoxGeometry(L, th, w).rotateZ(a).translate((x0 + x1) / 2, (y0 + y1) / 2, 0), col, tint);
}
export function alloy(k, r, x, y, z) {   // tyre + rim + 5 spokes on the outer face
  k.wheel(r, 0.2, x, y, z); if (!hi()) return;
  const s = z >= 0 ? 1 : -1;
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2;
    k.add(new THREE.BoxGeometry(r * 0.5, 0.035, 0.02).translate(r * 0.27, 0, 0).rotateZ(a).translate(x, y, z + s * 0.115), [0.72, 0.74, 0.77]); }
}
export function plate(k, x, y, w, h, col, rear) { k.rbox(0.025, h, w, 0.01, x + (rear ? -0.012 : 0.012), y, 0, col); }

// smooth curve through control points [[x, y], ...] (Catmull-Rom in x order), clamped at the ends
export const SHIRTS = [[0.85, 0.85, 0.82], [0.2, 0.32, 0.55], [0.55, 0.12, 0.12], [0.25, 0.4, 0.3], [0.9, 0.75, 0.3], [0.35, 0.35, 0.38]];
export const HELMETS = [[0.08, 0.08, 0.1], [0.75, 0.1, 0.1], [0.9, 0.9, 0.9], [0.15, 0.25, 0.5]];
// seated rider: x = hip (seat contact) position, seatY = seat top. Joints are solved (2-bone IK) so hands reach the grips and feet
// rest on the pegs / floor. o (optional): { hands: [[x, y, z], [x, y, -z]], feet: [[x, y, z], [x, y, -z]], fem, lean }
export function rider(k, x, seatY, helmet, fem, o = {}) {   // clothes have their own colours (not the vehicle paint)
  const FEM = [[0.78, 0.22, 0.42], [0.55, 0.1, 0.2], [0.92, 0.7, 0.2], [0.2, 0.5, 0.45], [0.85, 0.5, 0.55]];
  const PI = Math.PI, H = hi(), rnd = a => a[(Math.random() * a.length) | 0], V = (a, b, c) => new THREE.Vector3(a, b, c);
  const sk = rnd(SKIN), SH = fem ? rnd(FEM) : rnd(SHIRTS), TR = fem ? [0.85, 0.82, 0.74] : rnd([[0.2, 0.22, 0.28], [0.14, 0.15, 0.18], [0.35, 0.3, 0.24]]), SHOE = [0.08, 0.06, 0.05];
  const n = H ? 10 : 5, Y = V(0, 1, 0);
  // tapered limb between two points (rounded joints in the gallery)
  const limb = (A, B, r0, r1, col, part = 0) => { const d = B.clone().sub(A), L = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, L + (H ? 0 : (r0 + r1) * 0.5), n, 1, !H);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize())); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); k.add(g, col, 0, part);
    if (H) k.add(new THREE.SphereGeometry(r1, 8, 6).translate(B.x, B.y, B.z), col, 0, part); };
  const ell = (rx, ry, rz, c, col, rot = 0, ws = H ? 16 : 6, hs = H ? 11 : 3) => k.add(new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz).rotateZ(rot).translate(c.x, c.y, c.z), col);
  // two-bone IK: joint between A and C (lengths l1, l2), bending toward hint
  const ik = (A, C, l1, l2, hint) => { const d = C.clone().sub(A); let L = d.length(); const u = d.clone().normalize();
    if (L > l1 + l2 - 0.005) { L = l1 + l2 - 0.005; C = A.clone().addScaledVector(u, L); }
    const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const p = hint.clone().addScaledVector(u, -hint.dot(u)).normalize(); return [A.clone().addScaledVector(u, a).addScaledVector(p, h), C]; };
  const hands = (o.hands || [[x + 0.5, seatY + 0.36, 0.29], [x + 0.5, seatY + 0.36, -0.29]]).map(p => V(...p));
  const feet = (o.feet || [[x + 0.34, seatY - 0.5, 0.15], [x + 0.34, seatY - 0.5, -0.15]]).map(p => V(...p));
  const hipY = seatY + 0.09, reach = (hands[0].x + hands[1].x) / 2 - x;
  let lean = o.lean ?? Math.max(0.04, Math.min(0.45, (reach - 0.3) * 0.75)); const TL = 0.5, AL = [0.3, 0.32];
  const shoulder = (S, up, s) => S.clone().add(V(-0.02, -0.06, s * 0.19)).addScaledVector(up, -0.03);
  // lean further forward until both hands reach the grips (arms never clamp short of the bars)
  for (let t = 0; t < 12; t++) { const S = V(x + Math.sin(lean) * TL, hipY + Math.cos(lean) * TL, 0), up = V(Math.sin(lean), Math.cos(lean), 0);
    if (hands.every(h => shoulder(S, up, Math.sign(h.z) || 1).distanceTo(h) < AL[0] + AL[1] - 0.03) || lean > 0.6) break; lean += 0.04; }
  const S = V(x + Math.sin(lean) * TL, hipY + Math.cos(lean) * TL, 0), up = V(Math.sin(lean), Math.cos(lean), 0);
  // pelvis, belly + chest (two stacked ellipsoids, broader at the chest), shoulder yoke, short neck, head
  ell(0.13, 0.1, 0.17, V(x - 0.01, hipY + 0.02, 0), TR);
  // torso: one lathe along the spine (waist -> chest -> rounded shoulders), elliptical section (wider than deep)
  { const pr = H ? [[0, -0.02], [0.12, 0], [0.128, 0.08], [0.122, 0.17], [0.138, 0.28], [0.145, 0.37], [0.135, 0.43], [0.1, 0.475], [0.045, 0.5], [0, 0.505]]
      : [[0, -0.02], [0.125, 0.02], [0.13, 0.22], [0.145, 0.38], [0.09, 0.48], [0, 0.505]];
    k.add(new THREE.LatheGeometry(pr.map(([r, h]) => new THREE.Vector2(r, h)), H ? 16 : 6).scale(0.74, 1, 1.32).rotateZ(-lean).translate(x - 0.01, hipY, 0), SH); }
  const hd = S.clone().addScaledVector(up, 0.17).add(V(0.035, 0, 0));
  limb(S.clone().addScaledVector(up, -0.03), S.clone().addScaledVector(up, 0.06), 0.05, 0.048, sk);
  ell(0.095, 0.11, 0.085, hd, sk);
  if (helmet) { const hc = hd.clone().add(V(-0.012, 0.025, 0)), hs = [0.135, 0.13, 0.118]; ell(...hs, hc, rnd(HELMETS));
    // visor: a thin dark window on the helmet face (part of a slightly larger shell), flush with the shell
    if (H) k.add(new THREE.SphereGeometry(1, 14, 6, PI - 0.95, 1.9, 1.08, 0.68).scale(hs[0] * 1.03, hs[1] * 1.03, hs[2] * 1.04).translate(hc.x, hc.y, hc.z), [0.05, 0.06, 0.08]);
    else ell(0.018, 0.04, 0.095, hc.clone().add(V(0.122, -0.015, 0)), [0.05, 0.06, 0.08]); }
  else { ell(0.1, 0.07, 0.09, hd.clone().add(V(-0.015, 0.055, 0)), HAIR);
    if (fem) ell(0.05, 0.05, 0.05, hd.clone().add(V(-0.1, 0.0, 0)), HAIR); }                              // bun
  // arms: shoulder -> elbow (out and down) -> hand on the grip
  for (let i = 0; i < 2; i++) { const s = Math.sign(hands[i].z) || 1, sh = shoulder(S, up, s);
    const [el, hn] = ik(sh, hands[i], AL[0], AL[1], V(-0.3, -0.8, s * 0.7));
    limb(sh, el, 0.06, 0.05, SH); limb(el, hn, 0.046, 0.036, sk);
    if (H) ell(0.04, 0.035, 0.035, hn, sk, 0, 8, 6); else k.add(new THREE.BoxGeometry(0.07, 0.06, 0.06).translate(hn.x, hn.y, hn.z), sk); }
  // legs: hip -> knee (forward and up) -> ankle on the peg, shoe pointing forward
  for (let i = 0; i < 2; i++) { const s = Math.sign(feet[i].z) || 1, hp = V(x + 0.02, hipY, s * 0.095);
    const [kn, an] = ik(hp, feet[i], 0.44, 0.44, V(1, 0.9, s * 0.22));
    limb(hp, kn, 0.072, 0.058, TR); limb(kn, an, 0.054, 0.042, TR);
    if (H) ell(0.12, 0.045, 0.05, an.clone().add(V(0.06, -0.02, 0)), SHOE, 0, 12, 7);
    else k.add(new THREE.BoxGeometry(0.2, 0.07, 0.08).translate(an.x + 0.06, an.y - 0.02, an.z), SHOE); }
}
export const tyreT = (r, rr) => new THREE.TorusGeometry(r, rr, hi() ? 8 : 4, hi() ? 26 : 10).scale(1, 1, 1.15);
regMat(LAMP, 1);
export { THREE, Kit, GLASS, TYRE, CHROME, LAMP, TAIL, SKIN, HAIR, W1, EMIT, regMat, matOf };
