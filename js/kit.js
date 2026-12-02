// Model kit: merged low-poly parts with vertex colour, tint flag (instance paint), part id (walk cycle) and emit type (night lamps).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EMIT } from './vlights.js?v=2';

// ---------------------------------------------------------------- model kit: merged parts with colour, tint flag and part id
// colour: fixed vertex colour; tint 1 = multiplied by the instance colour (body paint, clothes); part: 0 static, 1/2 legs, 3/4 arms (walk animation)
export const GLASS = [0.035, 0.045, 0.06], TYRE = [0.05, 0.05, 0.06], CHROME = [0.55, 0.57, 0.6], LAMP = [0.58, 0.63, 0.7], TAIL = [0.6, 0.05, 0.04];
export const SKIN = [[0.55, 0.38, 0.27], [0.45, 0.30, 0.21], [0.62, 0.45, 0.33]], HAIR = [0.06, 0.05, 0.05];
// detail level: 1 = gallery (smooth), < 1 = district (thousands of instances, fewer curve segments)
export let DETAIL = 1; export function setDetail(d) { DETAIL = d; }
export const seg = (hi, lo) => DETAIL >= 0.75 ? hi : lo;
// surface class per vertex (aMat): 0 default, 1 glass (glossy, dark), 2 bright metal / chrome, 3 matte rubber / plastic, 4 paint (glossy)
const MAT = new Map([[GLASS, 1], [CHROME, 2], [TYRE, 3]]);
export const regMat = (col, m) => { MAT.set(col, m); return col; };
export const matOf = (col, tint, tm = 0) => MAT.get(col) ?? (tint ? tm : 0);
export class Kit {
  constructor() { this.P = []; this.N = []; this.C = []; this.T = []; this.Q = []; this.I = []; this.E = []; this.M = []; this.e = 0; this.m = null; this.tm = 0; this.lamps = []; }   // tm: surface class of tinted parts (4 = glossy paint)
  // parts added inside mt(type, fn) get that surface class instead of the one looked up from their colour
  mt(type, fn) { const o = this.m; this.m = type; fn(this); this.m = o; return this; }
  // parts added inside em(type, fn) glow at night (EMIT types); LAMP / TAIL colours are head / tail lamps automatically
  em(type, fn) { const o = this.e; this.e = type; fn(this); this.e = o; return this; }
  add(g, col, tint = 0, part = 0) {
    const b = this.P.length / 3, p = g.attributes.position.array, n = g.attributes.normal.array;
    const e = this.e || (col === LAMP ? EMIT.HEAD : col === TAIL ? EMIT.TAIL : 0), mt = this.m ?? matOf(col, tint, this.tm);
    for (let k = 0; k < p.length / 3; k++) { this.P.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]); this.N.push(n[k * 3], n[k * 3 + 1], n[k * 3 + 2]); this.C.push(...col); this.T.push(tint); this.Q.push(part); this.E.push(e); this.M.push(mt); }
    if (e && e !== EMIT.CABIN && e !== EMIT.BOARD) { g.computeBoundingBox(); const bb = g.boundingBox, c = bb.getCenter(new THREE.Vector3());
      this.lamps.push({ c: [bb.max.x > 0 ? bb.max.x : bb.min.x, c.y, c.z], e, w: bb.max.z - bb.min.z }); }
    const ix = g.index ? g.index.array : [...Array(p.length / 3).keys()]; for (const i of ix) this.I.push(i + b); return this; }
  box(sx, sy, sz, x, y, z, col, tint, part) { return this.add(new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z), col, tint, part); }
  // box whose top face is shorter in x (cabin / windscreen slope): bottom length a, top length b, top shifted by off
  taper(a, b, h, w, x, y, off, col, tint) {
    const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const top = p.getY(k) > 0; p.setX(k, p.getX(k) * (top ? b : a) + (top ? off : 0)); p.setY(k, p.getY(k) * h); p.setZ(k, p.getZ(k) * w); }
    g.translate(x, y, z0(y)); g.computeVertexNormals(); return this.add(g.toNonIndexed(), col, tint); }
  wheel(r, w, x, y, z) {   // tyre + lighter hubcap on the outer face
    this.add(new THREE.CylinderGeometry(r, r, w, seg(18, 9)).rotateX(Math.PI / 2).translate(x, y, z), TYRE);
    const side = z >= 0 ? 1 : -1; return this.add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.02, seg(14, 6)).rotateX(Math.PI / 2).translate(x, y, z + side * (w / 2 + 0.005)), CHROME); }
  rbox(sx, sy, sz, r, x, y, z, col, tint, part) { return this.add(new RoundedBoxGeometry(sx, sy, sz, seg(3, 1), Math.min(r, sx / 2.05, sy / 2.05, sz / 2.05)).translate(x, y, z), col, tint, part); }
  cap(r, len, x, y, z, col, tint, part, rotZ = 0, rotX = 0) { const g = new THREE.CapsuleGeometry(r, len, seg(4, 1), seg(10, 6)); if (rotZ) g.rotateZ(rotZ); if (rotX) g.rotateX(rotX); return this.add(g.translate(x, y, z), col, tint, part); }
  sph(r, x, y, z, col, tint, part, sy = 1) { return this.add(new THREE.SphereGeometry(r, seg(16, 8), seg(12, 6)).scale(1, sy, 1).translate(x, y, z), col, tint, part); }
  lathe(pts, x, y, z, col, tint, part, sz = 1) { return this.add(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg(18, 8)).scale(1, 1, sz).translate(x, y, z), col, tint, part); }
  // side profile (x forward, y up) extruded across the width with rounded (bevelled) edges
  profile(pts, width, col, tint, bevel = 0.06) {
    const sh = new THREE.Shape(); sh.moveTo(pts[0][0], pts[0][1]);
    for (const q of pts.slice(1)) { if (q.length === 4) sh.quadraticCurveTo(q[0], q[1], q[2], q[3]); else sh.lineTo(q[0], q[1]); } sh.closePath();
    const d = Math.max(0.02, width - 2 * bevel), g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: seg(3, 1), curveSegments: seg(10, 4) });
    g.translate(0, 0, -d / 2); return this.add(g, col, tint); }
  // per-face colouring: fn(centroid, faceNormal) -> { col, tint, e } paints regions (glass, lamps, grille...) onto a smooth surface
  addFaces(g, fn) {
    if (g.index) g = g.toNonIndexed();
    const p = g.attributes.position.array, n = g.attributes.normal.array, b0 = this.P.length / 3;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), c = new THREE.Vector3(), fnrm = new THREE.Vector3();
    for (let t = 0; t < p.length / 9; t++) {
      A.fromArray(p, t * 9); B.fromArray(p, t * 9 + 3); C.fromArray(p, t * 9 + 6);
      c.copy(A).add(B).add(C).multiplyScalar(1 / 3); fnrm.subVectors(C, B).cross(new THREE.Vector3().subVectors(A, B)).normalize();
      const r = fn(c, fnrm) || {}, col = r.col || W1, tint = r.tint ?? 0, e = r.e || 0, mt = r.m ?? matOf(col, tint, this.tm);
      for (let v = 0; v < 3; v++) { const k = t * 9 + v * 3; this.P.push(p[k], p[k + 1], p[k + 2]); this.N.push(n[k], n[k + 1], n[k + 2]); this.C.push(...col); this.T.push(tint); this.Q.push(0); this.E.push(e); this.M.push(mt); }
    }
    for (let i = 0; i < p.length / 3; i++) this.I.push(b0 + i);
    return this; }
  ball(r, x, y, z, col, tint, part) { return this.add(new THREE.SphereGeometry(r, 8, 6).translate(x, y, z), col, tint, part); }
  build() { const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3)); g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.T, 1));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.Q, 1)); g.setAttribute('aEmit', new THREE.Float32BufferAttribute(this.E, 1));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.M, 1));
    g.setIndex(this.I); g.userData.lamps = this.lamps; return g; }
}
function z0() { return 0; }
export const W1 = [1, 1, 1];
