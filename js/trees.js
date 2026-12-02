// Instanced trees by kind (0 broadleaf, 1 areca/coconut palm, 2 bamboo clump, 3 shrub), 2 LODs + distance culling.
// Trees are binned on a 500 m grid; each update copies the bins near the camera into 8 dynamic instance buffers.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const lin = c => c.map(v => Math.pow(v, 2.2));
function paint(g, c) { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3);
  const L = lin(c); for (let k = 0; k < n; k++) a.set(L, k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; }
// darken the underside of a crown for a modelled, shaded look
function shadeY(g, y0, y1, lo = 0.55) { const p = g.attributes.position, c = g.attributes.color;
  for (let k = 0; k < p.count; k++) { const t = Math.min(1, Math.max(0, (p.getY(k) - y0) / (y1 - y0))), f = lo + (1 - lo) * t; c.setXYZ(k, c.getX(k) * f, c.getY(k) * f, c.getZ(k) * f); } return g; }
const TRUNK = [0.36, 0.27, 0.19];

function leaf(len, wid, droop) {   // one palm frond: a bent strip, pointing +x from origin
  const P = [], segs = 2;
  for (let s = 0; s <= segs; s++) { const t = s / segs, x = t * len, y = -droop * t * t, w = wid * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.05));
    P.push([x, y, -w], [x, y + w * 0.25, 0], [x, y, w]); }
  const pos = []; for (let s = 0; s < segs; s++) { const a = P.slice(s * 3, s * 3 + 3), b = P.slice(s * 3 + 3, s * 3 + 6);
    pos.push(...a[0], ...b[0], ...a[1], ...a[1], ...b[0], ...b[1], ...a[1], ...b[1], ...a[2], ...a[2], ...b[1], ...b[2]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
function kindGeometries() {
  const T = (r0, r1, h, s = 5) => new THREE.CylinderGeometry(r1, r0, h, s, 1, true).translate(0, h / 2, 0);
  const I = (r, d) => new THREE.IcosahedronGeometry(r, d);
  // 0 broadleaf: trunk + clustered crown lobes
  const bl0 = mergeGeometries([paint(T(0.045, 0.03, 0.5), TRUNK),
    shadeY(paint(I(0.27, 1).scale(1, 0.8, 1).translate(0, 0.66, 0), [0.22, 0.40, 0.14]), 0.4, 0.9),
    shadeY(paint(I(0.21, 0).scale(1, 0.8, 1).translate(0.17, 0.55, 0.06), [0.26, 0.45, 0.16]), 0.38, 0.75),
    shadeY(paint(I(0.2, 0).scale(1, 0.8, 1).translate(-0.14, 0.57, -0.1), [0.20, 0.37, 0.13]), 0.38, 0.75),
    shadeY(paint(I(0.17, 0).translate(0.02, 0.84, 0.05), [0.30, 0.50, 0.18]), 0.7, 0.98)]);
  const bl1 = shadeY(paint(new THREE.OctahedronGeometry(0.33, 0).scale(1, 0.8, 1).translate(0, 0.62, 0), [0.23, 0.41, 0.15]), 0.35, 0.9);
  // 1 areca / coconut palm: slim trunk, drooping fronds
  const fr = []; for (let k = 0; k < 7; k++) fr.push(paint(leaf(0.26, 0.045, 0.12).rotateZ(0.35).rotateY(k * Math.PI * 2 / 7 + 0.2).translate(0, 0.9, 0), k % 2 ? [0.30, 0.48, 0.16] : [0.36, 0.52, 0.18]));
  const pa0 = mergeGeometries([paint(T(0.018, 0.013, 0.92, 5), [0.55, 0.50, 0.42]), ...fr]);
  const fr1 = []; for (let k = 0; k < 4; k++) fr1.push(paint(leaf(0.25, 0.05, 0.12).rotateZ(0.3).rotateY(k * Math.PI / 2).translate(0, 0.9, 0), [0.32, 0.50, 0.17]));
  const pa1 = mergeGeometries([paint(T(0.02, 0.015, 0.92, 3), [0.55, 0.50, 0.42]), ...fr1]);
  // 2 bamboo clump: splayed culms with feathery tops
  const cu = []; for (let k = 0; k < 6; k++) { const a = k * 2.4, tilt = 0.08 + (k % 3) * 0.06;
    cu.push(paint(T(0.012, 0.008, 1.0, 3).rotateX(tilt).rotateY(a).translate(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04), [0.55, 0.58, 0.30])); }
  const tops = []; for (let k = 0; k < 6; k++) { const a = k * 1.05; tops.push(shadeY(paint(I(0.12, 0).scale(0.8, 1.6, 0.8).translate(Math.cos(a) * 0.13, 0.72 + (k % 2) * 0.12, Math.sin(a) * 0.13), [0.45, 0.58, 0.22]), 0.5, 1.0)); }
  const ba0 = mergeGeometries([...cu, ...tops]);
  const ba1 = mergeGeometries([paint(T(0.04, 0.02, 0.5, 3), [0.5, 0.55, 0.3]), shadeY(paint(I(0.2, 0).scale(1, 1.9, 1).translate(0, 0.62, 0), [0.44, 0.57, 0.22]), 0.3, 1)]);
  // 3 shrub
  const sh0 = shadeY(paint(I(0.5, 1).scale(1, 0.7, 1).translate(0, 0.35, 0), [0.33, 0.45, 0.18]), 0, 0.7);
  const sh1 = shadeY(paint(I(0.5, 0).scale(1, 0.7, 1).translate(0, 0.35, 0), [0.33, 0.45, 0.18]), 0, 0.7);
  return [[bl0, bl1], [pa0, pa1], [ba0, ba1], [sh0, sh1]];
}
const WIDTH = [0.9, 1.0, 0.75, 1.1];   // crown width factor x height

export const TU = { uTime: { value: 0 }, uWind: { value: 1.0 }, uExag: { value: 1.5 }, uMask: { value: null }, uWH: { value: new THREE.Vector2() }, uGrid: { value: new THREE.Vector2() }, uRes: { value: 30 }, uCrop: { value: 1 }, uClay: { value: 0 } };
const VS_HEAD = `attribute vec4 iP; uniform float uTime; uniform float uWind; uniform float uExag; uniform float uWidth; uniform sampler2D uMask; uniform vec2 uWH; uniform vec2 uGrid; uniform float uRes; uniform float uCrop; varying float vTint;
  float th(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)))*43758.5453); }\n`;
const VS_XF = `
  float sd = th(iP.xz); float ang = sd*6.2831; float cs = cos(ang), sn = sin(ang);
  float wscale = iP.w*uWidth*(0.8 + 0.4*th(iP.xz+3.1));
  vec3 q = vec3(transformed.x*cs - transformed.z*sn, transformed.y, transformed.x*sn + transformed.z*cs);
  // wind: sway grows with height up the tree (q.y ~ 0 at the base, ~1 at the crown), gusts travel across the land
  float hN = clamp(q.y, 0.0, 1.2), gust = 0.6 + 0.4*sin(uTime*0.35 + iP.x*0.0021 - iP.z*0.0017);
  float sw = (sin(uTime*1.25 + sd*6.2831) * 0.7 + sin(uTime*2.9 + sd*17.0) * 0.3) * gust * uWind;
  vec2 bend = vec2(0.82, 0.57) * sw * hN * hN * 0.045;
  transformed = vec3((q.x + bend.x)*wscale + iP.x, q.y*iP.w/uExag + iP.y, (q.z + bend.y)*wscale + iP.z);
  bool outD = (uCrop > 0.5 || (uCrop > 0.25 && distance(iP.xz, cameraPosition.xz) > 3000.0)) && texelFetch(uMask, ivec2(clamp(floor(vec2(iP.x, uWH.y + iP.z)/uRes), vec2(0), uGrid-1.0)), 0).r == 0.0;
  if (outD) transformed = vec3(iP.x, -1e5, iP.z);
  vTint = sd;`;

function treeMaterial(width) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.5 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, TU, { uWidth: { value: width } });
    sh.vertexShader = VS_HEAD + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        { float a2 = th(iP.xz)*6.2831; float c2 = cos(a2), s2 = sin(a2); objectNormal = vec3(objectNormal.x*c2 - objectNormal.z*s2, objectNormal.y, objectNormal.x*s2 + objectNormal.z*c2); }`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VS_XF);
    sh.fragmentShader = 'varying float vTint; uniform float uClay;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= vec3(0.86 + 0.28*vTint, 0.9 + 0.2*fract(vTint*7.3), 0.85 + 0.2*fract(vTint*13.1));
      if (uClay > 0.5) diffuseColor.rgb = pow(mix(vec3(0.60,0.58,0.55), vec3(0.67,0.72,0.63)*(0.95 + 0.08*vTint), step(diffuseColor.r, diffuseColor.g)), vec3(2.2));   // clay: pale sage crowns, grey trunks`);
  };
  return m;
}
function treeDepth(width) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = sh => { Object.assign(sh.uniforms, TU, { uWidth: { value: width } });
    sh.vertexShader = VS_HEAD + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VS_XF).replace(/varying float vTint;/, 'varying float vTint;'); };
  m.onBeforeCompile.toString = () => 'treeDepth' + width;
  return m;
}

// trees: Float32Array stride 3 (v1: x,y,h) or 4 (v2: x,y,h,kind). kindOf(x,y,h,k) assigns kind for v1.
export function buildTrees({ trees, stride, zAt, W, H, kindOf, filler }) {
  const n = Math.floor(trees.length / stride), BIN = 500, bx = Math.ceil(W / BIN), by = Math.ceil(H / BIN), NB = bx * by;
  const kinds = new Uint8Array(n), hs = new Float32Array(n), bins = new Int32Array(n);
  const cnt = [0, 1, 2, 3].map(() => new Int32Array(NB + 1));
  for (let k = 0; k < n; k++) {
    const x = trees[k * stride], y = trees[k * stride + 1]; let h = trees[k * stride + 2];
    const kd = stride >= 4 ? Math.min(3, trees[k * stride + 3] | 0) : kindOf(x, y, h, k);
    if (stride < 4) { const r = ((k * 2654435761) >>> 0) / 4294967296; if (kd === 1) h = 9 + r * 7; else if (kd === 2) h = 8 + r * 6; else if (kd === 3) h = 2 + r * 2.5; }
    kinds[k] = kd; hs[k] = h;
    const b = Math.min(by - 1, Math.max(0, Math.floor(y / BIN))) * bx + Math.min(bx - 1, Math.max(0, Math.floor(x / BIN)));
    bins[k] = b; cnt[kd][b + 1]++;
  }
  const start = cnt.map(c => { for (let b = 0; b < NB; b++) c[b + 1] += c[b]; return c; });
  const data = [0, 1, 2, 3].map(kd => new Float32Array(start[kd][NB] * 4)), fill = start.map(s => s.slice(0, NB));
  for (let k = 0; k < n; k++) { const kd = kinds[k], q = fill[kd][bins[k]]++, x = trees[k * stride], y = trees[k * stride + 1];
    data[kd].set([x, zAt(x, y) - 0.3, -y, hs[k]], q * 4); }
  const geos = kindGeometries(), group = new THREE.Group(); group.name = 'trees';
  const CAP = [[60000, 400000], [40000, 200000], [30000, 150000], [20000, 100000]];
  const meshes = geos.map((pair, kd) => pair.map((g, lod) => {
    const cap = CAP[kd][lod];
    const ig = new THREE.InstancedBufferGeometry(); ig.index = g.index; for (const [k, a] of Object.entries(g.attributes)) ig.setAttribute(k, a);
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); attr.setUsage(THREE.DynamicDrawUsage); ig.setAttribute('iP', attr);
    ig.instanceCount = 0; ig.boundingSphere = new THREE.Sphere(new THREE.Vector3(W / 2, 0, -H / 2), Math.hypot(W, H));
    const m = new THREE.Mesh(ig, treeMaterial(WIDTH[kd])); m.frustumCulled = false; m.userData = { cap, attr };
    if (lod === 0) { m.castShadow = true; m.customDepthMaterial = treeDepth(WIDTH[kd]); }
    m.receiveShadow = lod === 0; group.add(m); return m;
  }));
  const counts = data.map(d => d.length / 4);
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(), last = { p: new THREE.Vector3(1e9, 0, 0), t: 0 };
  let R0 = 480, R1 = 4500, RF = 2600;
  const FT = 200, fcache = new Map();
  function update(camera, ex, force) {
    const cp = camera.position, now = performance.now();
    if (!force && cp.distanceTo(last.p) < 15 + 0.02 * Math.max(0, cp.y) && now - last.t < 1000) return;
    last.p.copy(cp); last.t = now;
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
    const cx = cp.x, cy = cp.y / ex, cz = cp.z;
    const fill = meshes.map(p => p.map(() => 0));
    const hb = BIN / 2;
    // nearest bins first so budgets keep the near trees
    const list = [];
    const bi0 = Math.max(0, Math.floor((cx - R1) / BIN)), bi1 = Math.min(bx - 1, Math.floor((cx + R1) / BIN)),
      bj0 = Math.max(0, Math.floor((-cz - R1) / BIN)), bj1 = Math.min(by - 1, Math.floor((-cz + R1) / BIN));
    for (let bj = bj0; bj <= bj1; bj++) for (let bi = bi0; bi <= bi1; bi++) {
      const mx = bi * BIN + hb, my = bj * BIN + hb, dh = Math.hypot(mx - cx, my + cz) - hb * 1.42, gz = zAt(mx, my);
      const d = Math.hypot(Math.max(0, dh), cy - gz);
      if (d > R1) continue;
      sph.center.set(mx, gz * ex, -my); sph.radius = hb * 1.5 + 60;
      if (!frustum.intersectsSphere(sph)) continue;
      list.push([d, bj * bx + bi]);
    }
    list.sort((a, b) => a[0] - b[0]);
    for (const [d, b] of list) for (let kd = 0; kd < 4; kd++) {
      const s = start[kd][b], e = start[kd][b + 1]; if (e <= s) continue;
      const lod = d < R0 ? 0 : 1, m = meshes[kd][lod], f = fill[kd][lod], take = Math.min(e - s, m.userData.cap - f);
      if (take <= 0) continue;
      m.userData.attr.array.set(data[kd].subarray(s * 4, (s + take) * 4), f * 4); fill[kd][lod] = f + take;
    }
    // procedural canopy fill (forest / park material) near the camera: denser than the file can carry
    if (filler) {
      const fl = [], t0 = Math.max(0, Math.floor((cx - RF) / FT)), t1 = Math.min(Math.ceil(W / FT) - 1, Math.floor((cx + RF) / FT)),
        u0 = Math.max(0, Math.floor((-cz - RF) / FT)), u1 = Math.min(Math.ceil(H / FT) - 1, Math.floor((-cz + RF) / FT));
      for (let tj = u0; tj <= u1; tj++) for (let ti = t0; ti <= t1; ti++) {
        const mx = ti * FT + FT / 2, my = tj * FT + FT / 2, gz = zAt(mx, my), d = Math.hypot(Math.max(0, Math.hypot(mx - cx, my + cz) - FT * 0.71), cy - gz);
        if (d > RF) continue; sph.center.set(mx, gz * ex, -my); sph.radius = FT * 0.75 + 40; if (!frustum.intersectsSphere(sph)) continue;
        fl.push([d, ti, tj]); }
      fl.sort((a, b) => a[0] - b[0]);
      for (const [d, ti, tj] of fl) { const key = tj * 100000 + ti; let a = fcache.get(key);
        if (!a) { a = filler(ti * FT, tj * FT, FT); fcache.set(key, a); if (fcache.size > 4000) fcache.delete(fcache.keys().next().value); }
        for (let kd = 0; kd < 3; kd += 2) { const src = a[kd]; if (!src.length) continue; const lod = d < R0 ? 0 : 1, m = meshes[kd][lod], f = fill[kd][lod];
          const take = Math.min(src.length / 4, m.userData.cap - f); if (take <= 0) continue;
          m.userData.attr.array.set(take * 4 === src.length ? src : src.subarray(0, take * 4), f * 4); fill[kd][lod] = f + take; } }
    }
    meshes.forEach((p, kd) => p.forEach((m, lod) => { const a = m.userData.attr; m.geometry.instanceCount = fill[kd][lod];
      a.clearUpdateRanges ? (a.clearUpdateRanges(), a.addUpdateRange(0, fill[kd][lod] * 4)) : (a.updateRange.offset = 0, a.updateRange.count = fill[kd][lod] * 4);
      a.needsUpdate = true; }));
    group.userData.drawn = fill;
  }
  group.userData = { update, counts, total: n, setRadii: (a, b) => { R0 = a; R1 = b; } };
  return group;
}
