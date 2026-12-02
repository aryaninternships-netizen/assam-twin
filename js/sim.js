// GPU 2D shallow-water flood engine (Bates 2010 local-inertial, same scheme as ~/assam-closeup/src/swe.py).
// State texture RGBA32F: R = depth h (m), G = qx on east face (m2/s), B = qy on north face (m2/s).
// Static texture RGBA32F: R = bed z (m), G = Manning n, B = 1 if permanent water (river rise applies), A = 1 inside district.
// Texture row 0 = SOUTH (JS flips the contract's north-first rows on upload).
import * as THREE from 'three';

const G = 9.81;
const MAX_SRC = 16;

const VS = `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const COMMON = `
precision highp float;
uniform sampler2D uState; uniform sampler2D uStatic;
uniform vec2 uTexel; uniform float uDx; uniform float uDt;
in vec2 vUv; out vec4 outC;
vec4 S(vec2 o){ return texture(uState, vUv + o*uTexel); }
vec4 Z(vec2 o){ return texture(uStatic, vUv + o*uTexel); }
`;

// pass 1: face fluxes
const FLUX = COMMON + `
const float g = ${G.toFixed(2)};
const float TH = 0.7;   // de Almeida et al. 2012 theta: damps the checkerboard instability of plain Bates
float face(float q, float qa, float qb, float zi, float hi, float zj, float hj, float ni, float nj){
  float ei = zi + hi, ej = zj + hj;
  float hf = max(ei, ej) - max(zi, zj);
  if (hf <= 1e-3) return 0.0;
  float nf = 0.5*(ni + nj);
  float qs = TH*q + 0.5*(1.0 - TH)*(qa + qb);
  float qn = (qs - g*hf*uDt*(ej - ei)/uDx) / (1.0 + g*uDt*nf*nf*abs(q)/pow(hf, 7.0/3.0));
  // never take more than a quarter of the donor cell's water in one step (keeps h >= 0)
  if (qn > 0.0) qn = min(qn, hi*uDx/(4.0*uDt)); else qn = max(qn, -hj*uDx/(4.0*uDt));
  return qn;
}
void main(){
  vec4 c = S(vec2(0)), e = S(vec2(1,0)), n = S(vec2(0,1)), w = S(vec2(-1,0)), s = S(vec2(0,-1));
  vec4 zc = Z(vec2(0)), ze = Z(vec2(1,0)), zn = Z(vec2(0,1));
  float qx = vUv.x + uTexel.x > 1.0 ? 0.0 : face(c.g, w.g, e.g, zc.r, c.r, ze.r, e.r, zc.g, ze.g);
  float qy = vUv.y + uTexel.y > 1.0 ? 0.0 : face(c.b, s.b, n.b, zc.r, c.r, zn.r, n.r, zc.g, zn.g);
  outC = vec4(c.r, qx, qy, c.a);
}`;

// pass 2: continuity + rain + point inflows + river rise + open-edge outflow
const DEPTH = COMMON + `
uniform float uRain;          // m/s
uniform sampler2D uRainTex; uniform float uRainK;   // spatial rain map (m/s) x weight, for IMD events
uniform float uLoss;          // m/s infiltration
uniform float uRise;          // m above normal on permanent-water cells
uniform float uDrain;         // m/s storm drainage on built-up cells (b = 0.35), backs up when the river is high
uniform float uEdgeSlope;     // outflow slope at domain edge
uniform int uNsrc; uniform vec2 uSrcPos[${MAX_SRC}]; uniform float uSrcQ[${MAX_SRC}];
uniform vec2 uSize;
void main(){
  vec4 c = S(vec2(0)), w = S(vec2(-1,0)), s = S(vec2(0,-1));
  vec4 zc = Z(vec2(0));
  float qW = vUv.x - uTexel.x < 0.0 ? 0.0 : w.g;
  float qS = vUv.y - uTexel.y < 0.0 ? 0.0 : s.b;
  float div = (c.g - qW + c.b - qS) / uDx;
  float h = c.r + uDt*(uRain + uRainK*texture(uRainTex, vUv).r - div);
  h -= uDt*uLoss*step(0.55, 1.0 - zc.b);
  h -= uDt*uDrain*(1.0 - step(0.06, abs(zc.b - 0.35)));
  vec2 ij = floor(vUv*uSize);
  for (int k = 0; k < ${MAX_SRC}; k++){ if (k >= uNsrc) break;
    if (all(equal(ij, uSrcPos[k]))) h += uDt*uSrcQ[k]/(uDx*uDx); }
  bool edge = ij.x < 0.5 || ij.y < 0.5 || ij.x > uSize.x - 1.5 || ij.y > uSize.y - 1.5;
  if (edge && h > 0.0) h -= uDt*pow(h, 5.0/3.0)*sqrt(uEdgeSlope)/max(zc.g, 0.01)/uDx;
  h = max(h, 0.0);
  if (zc.b > 0.75) h = max(h, uRise);   // river rise only on large connected water (b = 1), not ponds (b = 0.5)
  outC = vec4(h, c.g, c.b, max(c.a, h));   // A = max depth so far
}`;

export class FloodSim {
  // dykes: embankment polylines [[x, y, x, y...] metres, y north from the south edge]; burned into the bed (+dykeH) on every build
  // channels: river / stream / canal / drain polylines; they pass through the embankments (sluices, bridges) instead of being dammed
  // main: main-stem river polylines (e.g. the Brahmaputra); when given, only water within mainR (2.5 km) of them takes the river rise
  // (6 km also caught tributary water behind the embankment and put a river source inside Dibrugarh town)
  constructor(renderer, meta, dem, lc, mask, dykes = null, dykeH = 4, channels = null, main = null) {
    this.r = renderer; this.meta = meta; this.dem = dem; this.lc = lc; this.mask = mask; this.dykes = dykes; this.dykeH = dykeH; this.channels = channels; this.main = main;
    this.NX = meta.nx; this.NY = meta.ny; this.f = 0;
    this.build(1);
  }
  // f = cells merged per side (1 = 30 m package grid, 3 = 90 m): fewer cells and a longer stable step, for multi-day events
  // bed = block mean, but the block minimum where it holds permanent water so channels stay connected
  build(f) {
    if (f === this.f) return; this.f = f;
    const { NX, NY, dem, lc, mask } = this, nx = this.nx = Math.ceil(NX / f), ny = this.ny = Math.ceil(NY / f);
    // package uv (0..1, v up from south) -> sim texture uv: the coarse grid is anchored at the north-west corner and may overhang
    const sx = NX / (nx * f), sy = NY / (ny * f); (this.uvU ||= { value: new THREE.Vector4() }).value.set(sx, sy, 0, 1 - sy);
    this.dx = this.meta.res * f;
    const st = new Float32Array(nx * ny * 4);
    const nFor = c => ({ 10: 0.10, 20: 0.07, 30: 0.045, 40: 0.05, 50: 0.10, 60: 0.03, 80: 0.03, 90: 0.06, 95: 0.10 })[c] ?? 0.05;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let zs = 0, zmin = 1e9, ns = 0, wet = 0, inD = 0, c = 0, urb = 0;
      for (let b = j * f; b < Math.min(NY, j * f + f); b++) for (let a = i * f; a < Math.min(NX, i * f + f); a++) {
        const k = b * NX + a, cl = lc ? lc[k] : 40; zs += dem[k]; ns += nFor(cl); c++;
        if (cl === 80) { wet++; zmin = Math.min(zmin, dem[k]); } if (cl === 50) urb++; if (!mask || mask[k]) inD = 1; }
      const dst = ((ny - 1 - j) * nx + i) * 4;   // flip north-first -> south-first
      const w = wet * 2 >= c;
      st[dst] = wet ? (w ? zmin : Math.min(zs / c, zmin + 1)) : zs / c; st[dst + 1] = ns / c; st[dst + 2] = w ? 1 : urb * 2 >= c ? 0.35 : 0; st[dst + 3] = inD;
    }
    // permanent water: only connected bodies >= 3 km2 (the river system) take the river rise; ponds and small beels get b = 0.5
    { const lab = new Int32Array(nx * ny), minC = Math.ceil(3e6 / (this.dx * this.dx)); let id = 0;
      for (let s0 = 0; s0 < nx * ny; s0++) { if (lab[s0] || st[s0 * 4 + 2] < 0.5) continue; const q = [s0], comp = []; lab[s0] = ++id;
        while (q.length) { const c = q.pop(); comp.push(c); const ci = c % nx, cj = (c / nx) | 0;
          for (const [a, b] of [[ci + 1, cj], [ci - 1, cj], [ci, cj + 1], [ci, cj - 1]]) { if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const n = b * nx + a; if (!lab[n] && st[n * 4 + 2] > 0.5) { lab[n] = id; q.push(n); } } }
        if (comp.length < minC) for (const c of comp) st[c * 4 + 2] = 0.5; }
      if (this.main) { const H = NY * this.meta.res, cs = this.dx, seg = [];
        for (const p of this.main) for (let k = 0; k + 3 < p.length; k += 2) seg.push([p[k], p[k + 1], p[k + 2], p[k + 3]]);
        const near = (x, y) => { for (const [ax, ay, bx, by] of seg) { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
          if (Math.hypot(ax + dx * t - x, ay + dy * t - y) < (this.mainR ?? 2500)) return true; } return false; };
        for (let c = 0; c < nx * ny; c++) if (st[c * 4 + 2] > 0.75) { const i = c % nx, j = ny - 1 - ((c / nx) | 0); if (!near((i + 0.5) * cs, H - (j + 0.5) * cs)) st[c * 4 + 2] = 0.5; } } }
    // embankments: raise the bed along each dyke (two cells wide so 4-neighbour flow cannot slip through diagonal steps)
    const chan = new Set(); if (this.channels) { const H = NY * this.meta.res, cs = this.meta.res * f;
      for (const p of this.channels) for (let k = 0; k + 3 < p.length; k += 2) { const L = Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]), n = Math.max(1, Math.ceil(L / (cs / 3)));
        for (let q = 0; q <= n; q++) { const i = Math.floor((p[k] + (p[k + 2] - p[k]) * q / n) / cs), j = Math.floor((H - (p[k + 1] + (p[k + 3] - p[k + 1]) * q / n)) / cs);
          if (i >= 0 && j >= 0 && i < nx && j < ny) chan.add(((ny - 1 - j) * nx + i) * 4); } } }
    this.sluices = []; this.sluiceShut = false;
    if (this.dykes) { const H = NY * this.meta.res, cs = this.meta.res * f, done = new Set();
      const lift = (i, j) => { if (i < 0 || j < 0 || i >= nx || j >= ny) return; const d = ((ny - 1 - j) * nx + i) * 4; if (done.has(d) || st[d + 2] > 0.45) return; done.add(d);
        if (chan.has(d)) { this.sluices.push({ d, base: st[d] }); return; } st[d] += this.dykeH; };   // channel through the dyke = gated sluice (open by default)
      for (const p of this.dykes) for (let k = 0; k + 3 < p.length; k += 2) { const L = Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]), n = Math.max(1, Math.ceil(L / (cs / 3)));
        for (let q = 0; q <= n; q++) { const x = p[k] + (p[k + 2] - p[k]) * q / n, y = p[k + 1] + (p[k + 3] - p[k + 1]) * q / n, i = Math.floor(x / cs), j = Math.floor((H - y) / cs); lift(i, j); lift(i + 1, j); } } }
    if (this.staticTex) { this.staticTex.dispose(); for (const rt of this.rt) rt.dispose(); }
    this.staticArr = st;
    this.staticTex = new THREE.DataTexture(st, nx, ny, THREE.RGBAFormat, THREE.FloatType);
    this.staticTex.needsUpdate = true;
    const rtOpt = { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false };
    this.rt = [new THREE.WebGLRenderTarget(nx, ny, rtOpt), new THREE.WebGLRenderTarget(nx, ny, rtOpt)];
    this.cur = 0;
    if (this.fluxMat) {   // rebuild: point the existing materials at the new grid
      for (const m of [this.fluxMat, this.depthMat]) { m.uniforms.uStatic.value = this.staticTex; m.uniforms.uTexel.value.set(1 / nx, 1 / ny); m.uniforms.uDx.value = this.dx; }
      this.depthMat.uniforms.uSize.value.set(nx, ny); this.setSources(this.sources); this.reset(); return;
    }
    const common = {
      uState: { value: null }, uStatic: { value: this.staticTex },
      uTexel: { value: new THREE.Vector2(1 / this.nx, 1 / this.ny) }, uDx: { value: this.dx }, uDt: { value: 1 },
    };
    const mk = (fs, extra = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'in vec3 position; in vec2 uv;\n' + VS, fragmentShader: fs, uniforms: { ...common, ...extra } });
    this.fluxMat = mk(FLUX);
    this.depthMat = mk(DEPTH, {
      uRain: { value: 0 }, uLoss: { value: 0 }, uRise: { value: 0 }, uDrain: { value: 0 }, uEdgeSlope: { value: 1e-3 },
      uNsrc: { value: 0 }, uSrcPos: { value: Array.from({ length: MAX_SRC }, () => new THREE.Vector2(-9, -9)) },
      uSrcQ: { value: new Array(MAX_SRC).fill(0) }, uSize: { value: new THREE.Vector2(this.nx, this.ny) },
      uRainTex: { value: new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType) }, uRainK: { value: 0 },
    });
    this.depthMat.uniforms.uRainTex.value.needsUpdate = true;
    // shared uniform objects so uState updates hit both
    this.depthMat.uniforms.uState = this.fluxMat.uniforms.uState = { value: null };
    this.depthMat.uniforms.uDt = this.fluxMat.uniforms.uDt;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.fluxMat);
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.cam = new THREE.Camera();
    this.t = 0; this.hmax = 0; this.sinceRead = 0; this.sources = [];
    this.reset();
  }
  get stateTex() { return this.rt[this.cur].texture; }
  reset() {
    const z = new Float32Array(this.nx * this.ny * 4);
    for (const rt of this.rt) {
      const tex = new THREE.DataTexture(z, this.nx, this.ny, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
      this._copy(tex, rt); tex.dispose();
    }
    this.t = 0; this.hmax = 0;
  }
  _copy(tex, rt) {
    const m = new THREE.MeshBasicMaterial({ map: tex });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: 'in vec3 position; in vec2 uv;\n' + VS,
      fragmentShader: 'precision highp float; uniform sampler2D t; in vec2 vUv; out vec4 o; void main(){ o = texture(t, vUv); }',
      uniforms: { t: { value: tex } } }));
    const s = new THREE.Scene(); s.add(q);
    this.r.setRenderTarget(rt); this.r.render(s, this.cam); this.r.setRenderTarget(null);
    q.geometry.dispose(); q.material.dispose(); m.dispose();
  }
  // stable step from CFL on the deepest water seen at the last readback
  // headroom x1.5 because depth can grow between readbacks
  dt() { return Math.min(20, 0.5 * this.dx / Math.sqrt(G * Math.max(1.5 * this.hmax, this.rise + 6, 2))); }
  set rainMmH(v) { this.depthMat.uniforms.uRain.value = v / 3.6e6; }
  set lossMmH(v) { this.depthMat.uniforms.uLoss.value = v / 3.6e6; }
  set rise(v) { this.depthMat.uniforms.uRise.value = v; }
  set drain(v) { this.depthMat.uniforms.uDrain.value = v; }
  // sluice gates in the embankments: shut = bed raised to the dyke crest (river kept out, but inside water cannot leave either)
  sluice(shut) { if (shut === this.sluiceShut || !this.sluices.length) return; this.sluiceShut = shut;
    for (const s of this.sluices) this.staticArr[s.d] = s.base + (shut ? this.dykeH : 0); this.staticTex.needsUpdate = true; }
  get rise() { return this.depthMat.uniforms.uRise.value; }
  setSources(list) {   // [{i, j(north-first row), q}]
    this.sources = list.slice(0, MAX_SRC);
    const u = this.depthMat.uniforms; u.uNsrc.value = this.sources.length;
    const f = this.f; this.sources.forEach((s, k) => { u.uSrcPos.value[k].set(Math.floor(s.i / f), this.ny - 1 - Math.floor(s.j / f)); u.uSrcQ.value[k] = s.q; });
  }
  step(n) {
    const dt = this.dt(); this.fluxMat.uniforms.uDt.value = dt;
    for (let k = 0; k < n; k++) {
      for (const mat of [this.fluxMat, this.depthMat]) {
        mat.uniforms.uState.value = this.rt[this.cur].texture;
        this.quad.material = mat;
        this.r.setRenderTarget(this.rt[1 - this.cur]); this.r.render(this.scene, this.cam);
        this.cur = 1 - this.cur;
      }
      this.t += dt; this.sinceRead++;
    }
    this.r.setRenderTarget(null);
  }
  // spatial rain (m/s per texel, north-first rows over the package bbox); null clears it
  setRainMap(arr, w, h) {
    const u = this.depthMat.uniforms;
    if (!arr) { u.uRainK.value = 0; return; }
    const t = u.uRainTex.value;
    if (t.image.width !== w || t.image.height !== h) { t.dispose(); u.uRainTex.value = new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType);
      u.uRainTex.value.minFilter = u.uRainTex.value.magFilter = THREE.NearestFilter; }
    const d = u.uRainTex.value.image.data;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d[((h - 1 - j) * w + i) * 4] = arr[j * w + i];
    u.uRainTex.value.needsUpdate = true; u.uRainK.value = 1;
  }
  // read depth grid back at the PACKAGE resolution (north-first rows, like the contract) -> {h, hmaxEver}
  read() {
    const buf = new Float32Array(this.nx * this.ny * 4);
    this.r.readRenderTargetPixels(this.rt[this.cur], 0, 0, this.nx, this.ny, buf);
    const { NX, NY, f } = this, h = new Float32Array(NX * NY), hm = new Float32Array(NX * NY);
    let mx = 0;
    for (let j = 0; j < NY; j++) { const row = (this.ny - 1 - Math.floor(j / f)) * this.nx;
      for (let i = 0; i < NX; i++) { const k = (row + Math.floor(i / f)) * 4, d = j * NX + i;
        h[d] = buf[k]; hm[d] = buf[k + 3];
        if (buf[k] > mx) mx = buf[k]; } }
    this.hmax = mx; this.sinceRead = 0;
    return { h, hm };
  }
  // lower the bed around a cell (embankment breach); i, j north-first
  breach(i, j, radiusCells, depth) {
    const f = this.f; i = Math.floor(i / f); j = Math.floor(j / f); radiusCells = Math.max(1, Math.round(radiusCells / f));
    for (let dj = -radiusCells; dj <= radiusCells; dj++) for (let di = -radiusCells; di <= radiusCells; di++) {
      if (di * di + dj * dj > radiusCells * radiusCells) continue;
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= this.nx || jj >= this.ny) continue;
      const k = ((this.ny - 1 - jj) * this.nx + ii) * 4;
      // cut down to the lowest neighbour ring level so the gap actually opens
      this.staticArr[k] -= depth;
    }
    this.staticTex.needsUpdate = true;
  }
}
