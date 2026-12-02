// Chunked full-resolution terrain with a procedural "modelled" surface shader, district slab walls and water.
// Frame: three.js x = local x (east, m), y = elevation (m, world.scale.y = exaggeration), z = -local y (north).
import * as THREE from 'three';
import { decodePNG8, json, exists, GLSL_NOISE } from './util.js?v=8';

export const MAT = { water: 1, sand: 2, paddy: 3, crop: 4, tea: 5, orchard: 6, forest: 7, openforest: 8, shrub: 9, grass: 10,
  wetland: 11, built: 12, industrial: 13, park: 14, rock: 15, road: 16, rail: 17, airport: 18 };
export const MAT_NAME = { 1: 'water', 2: 'sand / riverbed', 3: 'paddy', 4: 'cropland', 5: 'tea garden', 6: 'orchard / plantation', 7: 'dense forest',
  8: 'open forest', 9: 'shrub', 10: 'grass / meadow', 11: 'wetland', 12: 'built-up', 13: 'industrial', 14: 'park', 15: 'bare rock / quarry',
  16: 'road', 17: 'railway', 18: 'airport' };
const FLAT = { 0: [0.6, 0.6, 0.6], 1: [0.20, 0.38, 0.55], 2: [0.86, 0.80, 0.64], 3: [0.62, 0.74, 0.34], 4: [0.82, 0.76, 0.45], 5: [0.30, 0.55, 0.22],
  6: [0.48, 0.62, 0.30], 7: [0.10, 0.32, 0.14], 8: [0.24, 0.45, 0.20], 9: [0.55, 0.58, 0.32], 10: [0.66, 0.76, 0.42], 11: [0.33, 0.58, 0.55],
  12: [0.78, 0.45, 0.40], 13: [0.66, 0.58, 0.70], 14: [0.45, 0.72, 0.35], 15: [0.62, 0.58, 0.54], 16: [0.30, 0.30, 0.32], 17: [0.45, 0.32, 0.45], 18: [0.70, 0.70, 0.72] };

// ------------------------------------------------------------------------------------------ material grid
// v2: mat/ tiles (10 m). v1 fallback: derived from lc.u8 at the DEM resolution (+ landuse.json polygons if present).
export async function loadMaterialGrid(base, meta, dem, lc, onStatus) {
  const tj = meta._has && meta._has('mat/') ? await json(base + 'mat/tiles.json') : null;
  if (tj) {
    try {
      onStatus && onStatus('loading 10 m material tiles…');
      const tiles = await Promise.all(Array.from({ length: tj.ty * tj.tx }, (_, k) =>
        decodePNG8(`${base}mat/r${Math.floor(k / tj.tx)}_c${k % tj.tx}.png`)));
      const colW = [], rowH = [];
      for (let c = 0; c < tj.tx; c++) colW.push(tiles[c].w);
      for (let r = 0; r < tj.ty; r++) rowH.push(tiles[r * tj.tx].h);
      const w = colW.reduce((a, b) => a + b, 0), h = rowH.reduce((a, b) => a + b, 0), data = new Uint8Array(w * h);
      let oy = 0;
      for (let r = 0; r < tj.ty; r++) { let ox = 0;
        for (let c = 0; c < tj.tx; c++) { const t = tiles[r * tj.tx + c];
          for (let y = 0; y < t.h; y++) data.set(t.data.subarray(y * t.w, (y + 1) * t.w), (oy + y) * w + ox);
          ox += t.w; }
        oy += rowH[r]; }
      // metres per pixel from the actual mosaic so it covers the package exactly
      return { w, h, data, mres: (meta.width_m || meta.nx * meta.res) / w, mresY: (meta.height_m || meta.ny * meta.res) / h, source: 'mat/ tiles (v2, 10 m)' };
    } catch (e) { console.warn('mat tiles failed, using lc fallback', e); }
  }
  const { nx, ny, res } = meta, N = nx * ny, m = new Uint8Array(N);
  // forest density in a 5x5 window
  const isT = new Uint8Array(N); for (let k = 0; k < N; k++) isT[k] = lc && lc[k] === 10 ? 1 : 0;
  const box = boxSum(isT, nx, ny, 2);
  let zs = []; for (let k = 0; k < N; k += 7) zs.push(dem[k]); zs.sort((a, b) => a - b); const zfloor = zs[Math.floor(zs.length * 0.08)] + 22;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, c = lc ? lc[k] : 40;
    let v = 4;
    if (c === 10) v = box[k] >= 20 ? 7 : 8; else if (c === 20) v = 9; else if (c === 30) v = 10; else if (c === 50) v = 12; else if (c === 60) v = 2;
    else if (c === 80) v = 1; else if (c === 90 || c === 95) v = 11; else if (c === 100) v = 10;
    else if (c === 40) {
      const gx = (dem[j * nx + Math.min(i + 1, nx - 1)] - dem[j * nx + Math.max(i - 1, 0)]) / (2 * res);
      const gy = (dem[Math.min(j + 1, ny - 1) * nx + i] - dem[Math.max(j - 1, 0) * nx + i]) / (2 * res);
      v = Math.hypot(gx, gy) < 0.035 && dem[k] < zfloor ? 3 : 4;     // flat valley-floor cropland -> paddy
    }
    m[k] = v;
  }
  const lu = meta._has && meta._has('landuse.json') ? await json(base + 'landuse.json') : null;
  if (lu && lu.length) {
    const LU = { paddy: 3, tea: 5, orchard: 6, plantation: 6, industrial: 13, park: 14, cemetery: 14, quarry: 15, sand: 2, wetland: 11,
      forest: 7, wood: 7, grass: 10, meadow: 10, military: 12, brownfield: 12, construction: 12 };
    for (const p of lu) { const v = LU[p.c]; if (v) fillPoly(m, nx, ny, res, meta.height_m || ny * res, p.r, v, v === 3 || v === 7 ? c => c !== 1 && c !== 12 : c => c !== 1); }
  }
  return { w: nx, h: ny, data: m, mres: res, mresY: res, source: 'derived from WorldCover lc.u8 (v1 fallback)' };
}
function fillPoly(m, nx, ny, res, H, r, v, ok) {   // scanline even-odd fill at cell centres
  let y0 = Infinity, y1 = -Infinity; for (let k = 1; k < r.length; k += 2) { y0 = Math.min(y0, r[k]); y1 = Math.max(y1, r[k]); }
  const j0 = Math.max(0, Math.floor((H - y1) / res)), j1 = Math.min(ny - 1, Math.ceil((H - y0) / res)), n = r.length / 2;
  for (let j = j0; j <= j1; j++) { const y = H - (j + 0.5) * res, xs = [];
    for (let a = 0, b = n - 1; a < n; b = a++) { const ya = r[a * 2 + 1], yb = r[b * 2 + 1];
      if ((ya > y) !== (yb > y)) xs.push(r[a * 2] + (y - ya) / (yb - ya) * (r[b * 2] - r[a * 2])); }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) for (let i = Math.max(0, Math.ceil(xs[q] / res - 0.5)); i <= Math.min(nx - 1, Math.floor(xs[q + 1] / res - 0.5)); i++)
      if (ok(m[j * nx + i])) m[j * nx + i] = v; }
}
function boxSum(a, w, h, r) {   // (2r+1)^2 window sum via summed-area table
  const S = new Float64Array((w + 1) * (h + 1));
  for (let j = 0; j < h; j++) { let row = 0; for (let i = 0; i < w; i++) { row += a[j * w + i]; S[(j + 1) * (w + 1) + i + 1] = S[j * (w + 1) + i + 1] + row; } }
  const out = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x0 = Math.max(0, i - r), x1 = Math.min(w, i + r + 1), y0 = Math.max(0, j - r), y1 = Math.min(h, j + r + 1);
    out[j * w + i] = S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0];
  }
  return out;
}
function chamfer(inside, w, h, cap) {   // distance (in pixels) from each inside pixel to the nearest outside pixel
  const d = new Float32Array(w * h); for (let k = 0; k < w * h; k++) d[k] = inside[k] ? cap : 0;
  const D = 1.4142;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; if (!d[k]) continue; let v = d[k];
    if (i) v = Math.min(v, d[k - 1] + 1); if (j) { v = Math.min(v, d[k - w] + 1); if (i) v = Math.min(v, d[k - w - 1] + D); if (i < w - 1) v = Math.min(v, d[k - w + 1] + D); } d[k] = v; }
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { const k = j * w + i; if (!d[k]) continue; let v = d[k];
    if (i < w - 1) v = Math.min(v, d[k + 1] + 1); if (j < h - 1) { v = Math.min(v, d[k + w] + 1); if (i < w - 1) v = Math.min(v, d[k + w + 1] + D); if (i) v = Math.min(v, d[k + w - 1] + D); } d[k] = v; }
  return d;
}

// ------------------------------------------------------------------------------------------ textures
function tex8(data, w, h, linear, fmt = THREE.RedFormat) {
  const t = new THREE.DataTexture(data, w, h, fmt, THREE.UnsignedByteType);
  t.minFilter = t.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter; t.unpackAlignment = 1; t.generateMipmaps = false;
  t.needsUpdate = true; return t;
}

// ------------------------------------------------------------------------------------------ surface shader
const SURFACE = /* glsl */`
uniform sampler2D uMat; uniform vec2 uMatSize; uniform vec2 uMatRes;
uniform sampler2D uGrad; uniform sampler2D uMask; uniform sampler2D uWaterT; uniform sampler2D uSat;
uniform vec2 uWH; uniform vec2 uGrid; uniform float uRes; uniform float uCrop; uniform float uMode; uniform float uContours;
uniform float uExag; uniform vec2 uZr; uniform float uHasSat; uniform float uSeason;
uniform sampler2D uCloud; uniform float uCloudOn; uniform float uCloudBase; uniform vec2 uDrift; uniform vec3 uSunDir; uniform float uClay;
varying vec3 vLoc; varying vec2 vUv2;
${GLSL_NOISE}
int matAt(vec2 p){ ivec2 c = ivec2(clamp(floor(vec2(p.x, uWH.y - p.y)/uMatRes), vec2(0), uMatSize-1.0)); return int(texelFetch(uMat, c, 0).r*255.0+0.5); }
vec3 flatCol(int m){
  ${Object.entries(FLAT).map(([k, c]) => `if (m==${k}) return vec3(${c.map(v => v.toFixed(3)).join(',')});`).join(' ')}
  return vec3(0.6); }
// line mask with screen-space antialiasing: d = distance (m) to the line centre, w = half width (m)
float aline(float d, float w, float fw){ return 1.0 - smoothstep(w - fw*0.5, w + fw*0.5, d); }
// procedural material; returns colour, writes roughness and adds detail slope (dh/dx, dh/dy) to g
vec3 matCol(int m, vec2 p, float h, vec2 grad, float fw, out float rough, inout vec2 g){
  float fineFade = 1.0 - smoothstep(0.6, 2.5, fw);   // fade sub-metre detail with distance
  float midFade = 1.0 - smoothstep(3.0, 12.0, fw);
  rough = 0.9;
  if (m == 1) return vec3(0.25,0.26,0.20);
  if (m == 2) { // sand / bare riverbed: pale ripples, darker damp patches
    float rip = sin(dot(p, vec2(0.83,0.36))*1.6 + vnoise(p/9.0)*7.0)*0.5+0.5;
    vec3 c = mix(vec3(0.80,0.76,0.64), vec3(0.70,0.66,0.55), fbm3(p/41.0));
    c *= 1.0 - 0.06*rip*fineFade; g += vec2(0.83,0.36)*0.04*cos(dot(p, vec2(0.83,0.36))*1.6+vnoise(p/9.0)*7.0)*fineFade; return c; }
  if (m == 3 || m == 4) { // paddy / cropland fields
    float ang = floor(vnoise(p/700.0)*5.0)*0.37 + 0.2;
    vec2 cs = m == 3 ? vec2(34.0, 22.0) : vec2(58.0, 34.0);
    vec3 fc = fieldCell(p, cs, ang); float t = fc.x;
    vec3 c;
    if (m == 3) {
      vec3 green = t < 0.34 ? vec3(0.36,0.53,0.19) : t < 0.62 ? vec3(0.43,0.59,0.22) : t < 0.9 ? vec3(0.50,0.62,0.27) : vec3(0.40,0.49,0.38);
      vec3 gold  = t < 0.34 ? vec3(0.80,0.66,0.26) : t < 0.62 ? vec3(0.86,0.74,0.34) : t < 0.9 ? vec3(0.72,0.62,0.30) : vec3(0.62,0.58,0.36);
      vec3 fall  = t < 0.34 ? vec3(0.62,0.55,0.38) : t < 0.62 ? vec3(0.55,0.50,0.36) : t < 0.9 ? vec3(0.68,0.62,0.44) : vec3(0.50,0.52,0.36);
      c = uSeason < 1.0 ? mix(green, gold, uSeason) : mix(gold, fall, uSeason - 1.0);
      rough = 0.8;   // no whole-field mirrors: monsoon water shows only between the rice rows (below)
    } else {
      c = t < 0.25 ? vec3(0.80,0.70,0.22) : t < 0.5 ? vec3(0.50,0.60,0.27) : t < 0.75 ? vec3(0.70,0.62,0.38) : vec3(0.56,0.44,0.30);
      // furrows in ploughed fields
      if (t >= 0.75) { float ca = cos(ang), sa = sin(ang); float f = sin(dot(p, vec2(ca, sa))*2.6); c *= 1.0 - 0.10*f*fineFade; }
    }
    c *= 0.92 + 0.16*fc.z;
    c *= 0.94 + 0.12*vnoise(p/9.0)*midFade;
    float bund = aline(fc.y, m == 3 ? 0.55 : 0.8, fw) * (1.0 - smoothstep(4.0, 9.0, fw));
    vec3 bc = m == 3 ? vec3(0.56,0.50,0.34) : vec3(0.30,0.40,0.18);
    if (m == 3) {
      float ca = cos(ang), sa = sin(ang), rowc = dot(p, vec2(-sa, ca));
      if (uSeason < 0.6) {   // monsoon: transplanted rice rows (~25 cm), more fields still under water mirroring the sky
        float rows = 0.5 + 0.5*sin(rowc*6.2831/0.6);
        c *= 1.0 - 0.10*rows*fineFade;
        // newly planted fields: water between the rows, seedlings stay green; a soft sheen far off, none close up
        // (a whole-field mirror read as a lake: houses looked sunk and roads floated)
        if (t >= 0.84) { float wet = (1.0 - rows)*fineFade + 0.25*(1.0 - fineFade); c = mix(c, vec3(0.33,0.42,0.36), 0.45*wet); rough = mix(0.8, 0.5, wet*(1.0 - midFade*0.6)); }
      } else {               // harvest / dry: stubble lines + haystacks (dark round dots)
        float st = 0.5 + 0.5*sin(rowc*6.2831/1.2);
        c *= 1.0 - 0.08*st*fineFade;
        vec2 hq = fract(p/26.0 + fc.z*7.0) - 0.5; float hay = 1.0 - smoothstep(0.03, 0.06, length(hq));
        c = mix(c, vec3(0.42,0.32,0.16), hay*step(0.55, fc.z)*midFade*min(1.0, uSeason));
      }
    }
    c = mix(c, bc, bund*0.9); if (bund > 0.5) rough = 0.9;
    return c; }
  if (m == 5) { // tea: bush rows along the contours (or a fixed bearing on flat land)
    float sl = length(grad);
    float rowT = sl > 0.03 ? h/ (1.3*max(sl, 0.05)) : dot(p, vec2(0.6, 0.8));
    float row = abs(fract(rowT/1.8) - 0.5)*2.0;     // 0 at row centre
    float rowM = 1.0 - smoothstep(0.45, 0.75, row);
    float fadeR = 1.0 - smoothstep(0.5, 1.6, fw);
    float bump = vnoise(p/1.3)*fineFade;                                   // individual bushes along the row
    vec3 c = mix(vec3(0.13,0.24,0.07), mix(vec3(0.36,0.55,0.14), vec3(0.46,0.64,0.19), bump), mix(0.75, rowM, fadeR));
    g += vec2(vnoise(p/1.3+2.0)-0.5, vnoise(p/1.3+6.0)-0.5)*0.5*fineFade*rowM;
    vec3 sh = fieldCell(p, vec2(14.0), 0.3); if (sh.x > 0.82 && sh.y > 4.0) c = mix(c, vec3(0.10,0.20,0.08), midFade*0.8);  // shade trees
    c *= 0.9 + 0.2*fbm3(p/41.0); return c; }
  if (m == 6) { // orchard: regular tree dots on grassy ground
    vec2 q = fract(p/7.0) - 0.5; float d = length(q)*7.0;
    vec3 c = mix(vec3(0.45,0.50,0.27), vec3(0.17,0.32,0.12), aline(d, 2.2, fw)*midFade + (1.0-midFade)*0.45);
    return c*(0.92+0.15*fbm3(p/41.0)); }
  if (m == 7 || m == 8) { // canopy: clumped crowns, shadowed gaps, normal bumps
    float cr = vnoise(p/5.5)*0.6 + vnoise(p/13.0)*0.4;
    vec3 a = m == 7 ? vec3(0.08,0.19,0.07) : vec3(0.16,0.28,0.11), b = m == 7 ? vec3(0.17,0.32,0.11) : vec3(0.28,0.40,0.17);
    vec3 c = mix(a, b, smoothstep(0.25, 0.85, cr)*midFade + (1.0-midFade)*0.5);
    if (m == 8) c = mix(c, vec3(0.42,0.44,0.26), smoothstep(0.62, 0.78, fbm3(p/30.0))*0.8);
    c *= 0.85 + 0.3*fbm3(p/41.0);
    g += vec2(vnoise(p/5.5+1.3)-0.5, vnoise(p/5.5+7.7)-0.5)*0.9*midFade;
    return c; }
  if (m == 9) { vec3 c = mix(vec3(0.33,0.40,0.18), vec3(0.47,0.48,0.27), vnoise(p/4.0)); g += (vec2(vnoise(p/4.0), vnoise(p/4.0+3.))-0.5)*0.3*midFade; return c*(0.9+0.2*fbm3(p/41.0)); }
  if (m == 10) return mix(vec3(0.46,0.58,0.26), vec3(0.58,0.62,0.33), fbm3(p/41.0)) * (0.95+0.08*vnoise(p/9.0));
  if (m == 11) { float wv = smoothstep(0.45, 0.6, fbm3(p/18.0)); rough = mix(0.85, 0.3, wv);
    return mix(mix(vec3(0.30,0.44,0.24), vec3(0.40,0.50,0.30), vnoise(p/9.0)), vec3(0.22,0.33,0.32), wv); }
  if (m == 12) { // built-up: warm paving, irregular plots, soft green yards
    vec2 pw = p + (vec2(vnoise(p/31.0), vnoise(p/31.0+4.1))-0.5)*14.0;
    vec3 fc = fieldCell(pw, vec2(17.0, 13.0), vnoise(p/600.0)*1.6);
    vec3 c = mix(vec3(0.60,0.56,0.50), vec3(0.68,0.64,0.58), fc.x);
    c = mix(c, vec3(0.70,0.62,0.52), smoothstep(0.55, 0.8, vnoise(p/57.0))*0.5);
    float yard = smoothstep(0.58, 0.72, fbm3(p/19.0));
    c = mix(c, mix(vec3(0.36,0.46,0.24), vec3(0.45,0.50,0.30), vnoise(p/5.0)), yard*0.8);
    c *= 0.93 + 0.1*vnoise(p/1.7)*fineFade + 0.06*vnoise(p/9.0);
    c = mix(c, vec3(0.52,0.49,0.44), aline(fc.y, 0.35, fw)*midFade*0.6);
    return c; }
  if (m == 13) { vec3 fc = fieldCell(p, vec2(24.0, 16.0), 0.0); vec3 c = mix(vec3(0.62,0.62,0.60), vec3(0.72,0.71,0.68), fc.x);
    c = mix(c, vec3(0.5), aline(fc.y, 0.3, fw)*midFade*0.5); rough = 0.75; return c*(0.95+0.08*vnoise(p/9.0)); }
  if (m == 14) { vec3 c = mix(vec3(0.36,0.56,0.24), vec3(0.44,0.62,0.28), fbm3(p/41.0));
    float tr = smoothstep(0.7, 0.75, vnoise(p/6.0)); return mix(c, vec3(0.15,0.30,0.11), tr*midFade); }
  if (m == 15) { g += (vec2(vnoise(p/3.0), vnoise(p/3.0+9.))-0.5)*0.8*midFade; return mix(vec3(0.50,0.46,0.42), vec3(0.66,0.62,0.56), fbm3(p/6.0)); }
  if (m == 16) { rough = 0.7; return vec3(0.25,0.25,0.26)*(0.95+0.1*vnoise(p/1.7)*fineFade); }
  if (m == 17) return mix(vec3(0.40,0.37,0.33), vec3(0.50,0.46,0.41), vnoise(p/1.7));
  if (m == 18) { rough = 0.7; return mix(vec3(0.52,0.53,0.52), vec3(0.45,0.56,0.30), step(0.5, fbm3(p/80.0))*0.0) * (0.95+0.06*vnoise(p/9.0)); }
  return vec3(0.6,0.6,0.55);
}
`;

export function makeSurfaceMaterial(ctx) {
  const { meta, matGrid, gradTex, maskTex, waterTex, W, H } = ctx;
  const U = {
    uMat: { value: tex8(matGrid.data, matGrid.w, matGrid.h, false) }, uMatSize: { value: new THREE.Vector2(matGrid.w, matGrid.h) },
    uMatRes: { value: new THREE.Vector2(matGrid.mres, matGrid.mresY) }, uGrad: { value: gradTex }, uMask: { value: maskTex }, uWaterT: { value: waterTex },
    uSat: { value: null }, uHasSat: { value: 0 }, uWH: { value: new THREE.Vector2(W, H) }, uGrid: { value: new THREE.Vector2(meta.nx, meta.ny) },
    uRes: { value: meta.res }, uCrop: { value: 1 }, uDimOut: { value: 0.75 }, uMode: { value: 0 }, uContours: { value: 0 }, uExag: { value: 1.5 },
    uZr: { value: new THREE.Vector2(meta.zmin ?? 0, meta.zmax ?? 1000) }, uSeason: { value: 0 }, uCloud: { value: null }, uCloudOn: { value: 0 }, uCloudBase: { value: 3000 }, uDrift: { value: new THREE.Vector2() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uClay: { value: 0 },
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, envMapIntensity: 0.55 });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vLoc; varying vec2 vUv2;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position; vUv2 = uv;');
    sh.fragmentShader = SURFACE + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        vec2 P = vec2(vLoc.x, -vLoc.z);
        ivec2 mc = ivec2(clamp(floor(vec2(P.x, uWH.y - P.y)/uRes), vec2(0), uGrid-1.0));
        bool inD = texelFetch(uMask, mc, 0).r > 0.0;
        if (uCrop > 0.5 && !inD) discard;
        vec2 guv = vec2(P.x/uWH.x, (uWH.y - P.y)/uWH.y);
        vec4 GR = texture2D(uGrad, guv);
        vec2 grad = GR.xy; float ao = GR.z;
        float fw = max(fwidth(P.x), fwidth(P.y));
        // organic class boundaries: warp the nearest-sample lookup by up to ~0.6 px
        vec2 wq = P + (vec2(vnoise(P/(uMatRes.x*1.7)), vnoise(P/(uMatRes.x*1.7)+5.2))-0.5)*uMatRes.x*1.2;
        int mid = matAt(wq);
        vec4 WT = texture2D(uWaterT, vec2(P.x, uWH.y - P.y)/(uMatRes*uMatSize));
        // painted road pixels are wider than the real carriageway: show the surrounding class, 3D ribbons carry the road
        if (mid == 16) { mid = WT.b > 0.35 ? 12 : 10;
          for (int q = 0; q < 4; q++) { vec2 o = vec2(q == 0 ? 1.0 : q == 1 ? -1.0 : 0.0, q == 2 ? 1.0 : q == 3 ? -1.0 : 0.0)*uMatRes.x*2.0;
            int n = matAt(P + o); if (n != 16 && n != 1 && n != 17) { mid = n; break; } } }
        // inside dense town fabric, lone 10 m green / field pixels become yards of the built-up material (trees stay as 3D trees)
        float urbF = smoothstep(0.45, 0.7, WT.b);
        if (urbF > 0.0 && (mid == 3 || mid == 4 || mid == 7 || mid == 8 || mid == 9 || mid == 10 || mid == 2)
            && vnoise(P/23.0) < urbF + 0.15) mid = 12;
        float sRough = 0.9; vec2 dg = vec2(0.0); vec3 sCol;
        if (uMode < 0.5) sCol = matCol(mid, P, vLoc.y, grad, fw, sRough, dg);
        else if (uMode < 1.5) sCol = flatCol(mid);
        else sCol = uHasSat > 0.5 ? texture2D(uSat, vUv2).rgb*0.8 : pow(flatCol(mid), vec3(0.4545));
        sCol = uMode < 1.5 || uHasSat < 0.5 ? pow(max(sCol, 0.0), vec3(2.2)) : sCol;
        // damp sand/soil band along shores
        float wf = WT.r;
        if (uMode < 0.5 && mid != 1) sCol *= 1.0 - 0.22*smoothstep(0.12, 0.45, wf);
        float slope = length(grad);
        if (uMode < 0.5) {
          // steep slopes show soil / rock, subtle elevation tint, curvature AO
          sCol = mix(sCol, vec3(0.17,0.12,0.075), smoothstep(0.55, 1.1, slope)*0.55);
          float et = clamp((vLoc.y - uZr.x)/(uZr.y - uZr.x), 0.0, 1.0);
          sCol *= mix(vec3(1.0), vec3(0.93,0.98,1.04), et);
        }
        sCol *= mix(1.0, ao, uMode < 1.5 ? 1.0 : 0.6);
        // GIS-style hillshade (NW light) layered on the real sun
        vec3 nW = normalize(vec3(-(grad.x+dg.x)*uExag, 1.0, (grad.y+dg.y)*uExag));
        float hs = clamp(dot(nW, normalize(vec3(-0.6, 0.9, -0.6))), 0.0, 1.0);
        // relief reads stronger from far away (the drape otherwise looks flat above ~8 km)
        float farR = smoothstep(4.0, 40.0, fw);
        sCol *= mix(1.0, 0.55 + 0.6*hs, mix(0.45, 0.8, farR));
        sCol *= mix(1.0, smoothstep(0.55, 1.0, ao)*0.5 + 0.6, farR*0.6);                  // valley darkening
        if (uMode < 0.5) sCol = mix(sCol, sCol*vec3(1.08,1.05,0.95), farR*smoothstep(0.15, 0.6, slope)*hs);   // sunlit ridges warm up
        if (uCloudOn > 0.5) {   // cloud shadows: project along the sun to the cloud sheet, soft and drifting with the clouds
          vec3 sd = normalize(uSunDir); float hgt = max(uCloudBase - vLoc.y, 0.0);
          vec2 off = vec2(sd.x, -sd.z) * hgt / max(sd.y, 0.12);
          float cd = texture2D(uCloud, (P + off - uDrift) / uWH).r;
          sCol *= 1.0 - 0.55*smoothstep(0.10, 0.70, cd);
        }
        if (uContours > 0.5) { float hm = vLoc.y, fwh = max(fwidth(hm), 1e-3);
          float c10 = abs(fract(hm/10.0+0.5)-0.5)*10.0/fwh, c50 = abs(fract(hm/50.0+0.5)-0.5)*50.0/fwh;
          sCol = mix(sCol, vec3(0.08,0.035,0.01), (1.0 - smoothstep(0.5, 1.2, c10))*0.35 + (1.0 - smoothstep(0.8, 1.8, c50))*0.45); }
        if (uClay > 0.5) {   // clay massing model: off-white ground, soft hillshade + AO, contours every 5 m / 25 m
          vec3 nC = normalize(vec3(-grad.x*uExag*2.0, 1.0, grad.y*uExag*2.0));
          float hc = clamp(dot(nC, normalize(vec3(-0.5, 0.8, -0.4))), 0.0, 1.0);
          vec3 cc = vec3(0.73,0.725,0.71) * (0.4 + 0.62*hc) * mix(1.0, smoothstep(0.3, 1.0, ao)*0.35 + 0.65, 0.8);
          float hm = vLoc.y, fwh = max(fwidth(hm), 1e-3);
          float c5 = abs(fract(hm/5.0+0.5)-0.5)*5.0/fwh, c25 = abs(fract(hm/25.0+0.5)-0.5)*25.0/fwh;
          float cl = (1.0 - smoothstep(0.4, 1.2, c5))*0.30*(1.0 - smoothstep(6.0, 25.0, fw)) + (1.0 - smoothstep(0.6, 1.6, c25))*0.55;
          sCol = pow(mix(cc, vec3(0.36,0.36,0.37), cl), vec3(2.2)); sRough = 1.0;
        }
        if (!inD) sCol = mix(vec3(dot(sCol, vec3(0.3,0.59,0.11))), sCol, 0.7)*0.84;   // neighbours: same land, a touch quieter
        vec3 sNV = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = sCol;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRough;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = gl_FrontFacing ? 1.0 : -1.0; vec3 normal = sNV; vec3 nonPerturbedNormal = normal;')
      // land outside the district is dimmed so the district (and its yellow boundary line) stands out
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (!inD) gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.22, 0.25, 0.3), uDimOut);');
    sh.fragmentShader = 'uniform float uDimOut;\n' + sh.fragmentShader;
  };
  mat.userData.U = U;
  return mat;
}

// ------------------------------------------------------------------------------------------ build
export async function buildTerrain(ctx) {
  const { meta, dem, mask, lc, matGrid, W, H } = ctx, { nx, ny, res } = meta;
  const N = nx * ny;
  // water at DEM resolution (for carving + water surface) from the material grid
  const wDem = new Uint8Array(N);
  { const sx = matGrid.w / nx, sy = matGrid.h / ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      // a DEM cell is water if most of its material pixels are water
      const i0 = Math.floor(i * sx), i1 = Math.max(i0 + 1, Math.floor((i + 1) * sx)), j0 = Math.floor(j * sy), j1 = Math.max(j0 + 1, Math.floor((j + 1) * sy));
      let c = 0, t = 0; for (let y = j0; y < j1; y++) for (let x = i0; x < i1; x++) { t++; if (matGrid.data[y * matGrid.w + x] === 1) c++; }
      wDem[j * nx + i] = c * 2 >= t ? 1 : 0; } }
  const wd = chamfer(wDem, nx, ny, 60);
  // water level: masked box-mean of the DEM over water cells (radius 4)
  const zw = new Float32Array(N); for (let k = 0; k < N; k++) zw[k] = wDem[k] ? dem[k] : 0;
  const sz = boxSum(zw, nx, ny, 4), sc = boxSum(wDem, nx, ny, 4);
  const level = new Float32Array(N).fill(NaN);
  for (let k = 0; k < N; k++) if (wDem[k]) level[k] = sz[k] / sc[k];
  // dilate level 2 cells so the surface reaches under the shore
  for (let it = 0; it < 2; it++) { const L = level.slice();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (L[k] === L[k]) continue; let s = 0, n = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const v = L[b * nx + a]; if (v === v) { s += v; n++; } }
      if (n) level[k] = s / n; } }
  // render heights: carve river beds a little below the water level so water has visible depth
  const hr = new Float32Array(N);
  for (let k = 0; k < N; k++) {   // carve the bed only inside the channel; edge cells keep the bank so no dark pits show along the shore
    const inner = Math.min(1, Math.max(0, (wd[k] - 1.5) / 2));
    hr[k] = wDem[k] && inner > 0 ? Math.min(dem[k], level[k] + 0.2) - inner * Math.min(7, 1.2 + wd[k] * 0.5) : dem[k]; }

  // gradient + AO texture (RGBA half float, linear filtered)
  const g = new Uint16Array(N * 4), toH = THREE.DataUtils.toHalfFloat;
  const Z = (i, j) => dem[Math.min(ny - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, z = Z(i, j);
    const gx = (Z(i + 1, j) - Z(i - 1, j)) / (2 * res), gy = (Z(i, j - 1) - Z(i, j + 1)) / (2 * res);   // gy = dz/dnorth
    let c1 = 0, c3 = 0;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { c1 += Z(i + a, j + b); c3 += Z(i + 3 * a, j + 3 * b); }
    const curv = (c1 / 8 - z) * 0.6 + (c3 / 8 - z) * 0.4;      // > 0 in hollows
    const ao = Math.min(1.05, Math.max(0.55, 1 - curv * 0.035));
    g[k * 4] = toH(gx); g[k * 4 + 1] = toH(gy); g[k * 4 + 2] = toH(ao); g[k * 4 + 3] = toH(0);
  }
  const gradTex = new THREE.DataTexture(g, nx, ny, THREE.RGBAFormat, THREE.HalfFloatType);
  gradTex.minFilter = gradTex.magFilter = THREE.LinearFilter; gradTex.needsUpdate = true;
  const m8 = new Uint8Array(N); for (let k = 0; k < N; k++) m8[k] = mask ? mask[k] : 1;
  const maskTex = tex8(m8, nx, ny, false);
  // water texture at material resolution: R = smoothed water fraction, G = distance into water (m/4)
  // built on a block-averaged grid capped at ~16 M px (big districts: 10 m mat is ~100 M px, full-res maps cost GBs)
  const MW0 = matGrid.w, MH0 = matGrid.h, sB = Math.max(1, Math.ceil(Math.sqrt(MW0 * MH0 / 16e6)));
  const MW = Math.ceil(MW0 / sB), MH = Math.ceil(MH0 / sB), NB = MW * MH;
  const cw = new Uint16Array(NB), cu = new Uint16Array(NB), cn = new Uint16Array(NB);
  for (let y = 0; y < MH0; y++) { const by = ((y / sB) | 0) * MW; for (let x = 0; x < MW0; x++) { const c = matGrid.data[y * MW0 + x], b = by + ((x / sB) | 0);
    cn[b]++; if (c === 1) cw[b]++; else if (c === 12 || c === 13 || c === 16 || c === 17) cu[b]++; } }
  const fw = new Float32Array(NB), fu = new Float32Array(NB), isW = new Uint8Array(NB);
  for (let k = 0; k < NB; k++) { fw[k] = cw[k] / cn[k]; fu[k] = cu[k] / cn[k]; isW[k] = fw[k] >= 0.5 ? 1 : 0; }
  const rW = sB > 1 ? 0 : 1, rU = Math.max(1, Math.round(3 / sB));
  const bw = rW ? boxSum(fw, MW, MH, rW) : fw, dw = chamfer(isW, MW, MH, 255);
  // B = urban fraction in a ~70 m window (built, industrial, road, rail): lets the shader blend town fabric smoothly
  const bu = boxSum(fu, MW, MH, rU), nW = (2 * rW + 1) ** 2, nU = (2 * rU + 1) ** 2, pxm = matGrid.mres * sB;
  const wt = new Uint8Array(NB * 4);
  for (let k = 0; k < NB; k++) { wt[k * 4] = Math.round(bw[k] / nW * 255); wt[k * 4 + 1] = Math.min(255, Math.round(dw[k] * pxm / 4)); wt[k * 4 + 2] = Math.round(bu[k] / nU * 255); wt[k * 4 + 3] = 255; }
  const waterTex = tex8(wt, MW, MH, true, THREE.RGBAFormat);

  Object.assign(ctx, { gradTex, maskTex, waterTex, hr, level, wDem });
  const material = makeSurfaceMaterial(ctx);

  // chunks: CS x CS cells, vertices at cell centres, 3 index LODs (step 1, 2, 4) + skirts
  const CS = 128, group = new THREE.Group(), chunks = [];
  for (let cj = 0; cj * CS < ny - 1; cj++) for (let ci = 0; ci * CS < nx - 1; ci++) {
    const i0 = ci * CS, j0 = cj * CS, i1 = Math.min(i0 + CS, nx - 1), j1 = Math.min(j0 + CS, ny - 1);
    const cw = i1 - i0 + 1, ch = j1 - j0 + 1, nv = cw * ch;
    const border = []; for (let i = 0; i < cw; i++) border.push([i, 0]); for (let j = 1; j < ch; j++) border.push([cw - 1, j]);
    for (let i = cw - 2; i >= 0; i--) border.push([i, ch - 1]); for (let j = ch - 2; j >= 1; j--) border.push([0, j]);
    const P = new Float32Array((nv + border.length) * 3), UV = new Float32Array((nv + border.length) * 2);
    let zmn = Infinity, zmx = -Infinity;
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const gi = i0 + i, gj = j0 + j, v = j * cw + i, z = hr[gj * nx + gi];
      P[v * 3] = (gi + 0.5) * res; P[v * 3 + 1] = z; P[v * 3 + 2] = -(H - (gj + 0.5) * res);
      UV[v * 2] = (gi + 0.5) / nx; UV[v * 2 + 1] = 1 - (gj + 0.5) / ny;
      if (z < zmn) zmn = z; if (z > zmx) zmx = z;
    }
    border.forEach(([i, j], b) => { const s = j * cw + i, v = nv + b;
      P[v * 3] = P[s * 3]; P[v * 3 + 1] = P[s * 3 + 1] - 30; P[v * 3 + 2] = P[s * 3 + 2]; UV[v * 2] = UV[s * 2]; UV[v * 2 + 1] = UV[s * 2 + 1]; });
    // skirt per level: only border vertices on that level's grid, so coarse levels do not carry a full-resolution skirt
    const skirtOf = st => { const keep = []; border.forEach(([i, j], b) => { if ((i % st === 0 || i === cw - 1) && (j % st === 0 || j === ch - 1)) keep.push(b); });
      const out = []; for (let q = 0; q < keep.length; q++) { const b = keep[q], b2 = keep[(q + 1) % keep.length];
        const a = border[b][1] * cw + border[b][0], c = border[b2][1] * cw + border[b2][0]; out.push(a, nv + b, c, c, nv + b, nv + b2); } return out; };
    const lods = [1, 2, 4, 8].map(st => { const skirt = skirtOf(st);
      const xs = [], ys = []; for (let i = 0; i < cw - 1; i += st) xs.push(i); xs.push(cw - 1); for (let j = 0; j < ch - 1; j += st) ys.push(j); ys.push(ch - 1);
      const I = [];
      for (let b = 0; b + 1 < ys.length; b++) for (let a = 0; a + 1 < xs.length; a++) {
        const p0 = ys[b] * cw + xs[a], p1 = ys[b] * cw + xs[a + 1], p2 = ys[b + 1] * cw + xs[a], p3 = ys[b + 1] * cw + xs[a + 1];
        I.push(p0, p2, p1, p1, p2, p3); }
      const A = new (nv + border.length < 65536 ? Uint16Array : Uint32Array)(I.length + skirt.length); A.set(I); A.set(skirt, I.length);
      const at = new THREE.BufferAttribute(A, 1); at.onUpload(function () { this.array = null; }); return at;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
    geo.setIndex(lods[0]);
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(i0 * res, zmn - 30, -(H - j0 * res)), new THREE.Vector3((i1 + 1) * res, zmx, -(H - (j1 + 1) * res)));
    geo.boundingBox.min.z = -(H - (j0) * res); geo.boundingBox.max.z = -(H - (j1 + 1) * res);
    if (geo.boundingBox.min.z > geo.boundingBox.max.z) { const t = geo.boundingBox.min.z; geo.boundingBox.min.z = geo.boundingBox.max.z; geo.boundingBox.max.z = t; }
    geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
    for (const at of Object.values(geo.attributes)) at.onUpload(function () { this.array = null; });   // CPU copy not needed after upload
    const mesh = new THREE.Mesh(geo, material); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    group.add(mesh);
    chunks.push({ mesh, geo, lods, lod: 0, centre: geo.boundingSphere.center.clone(), r: geo.boundingSphere.radius });
  }

  // district slab walls (cell-edge boundary of the mask), soil strata shader
  let zlo = Infinity; for (let k = 0; k < N; k++) if ((!mask || mask[k]) && hr[k] < zlo) zlo = hr[k];
  const baseZ = zlo - 70, WP = [], WW = [];
  const lvA = (x, y) => { const i = Math.min(nx - 1, Math.max(0, Math.floor(x / res))), j = Math.min(ny - 1, Math.max(0, Math.floor((H - y) / res))); return level[j * nx + i]; };
  const zA = (x, y) => zAtArr(hr, nx, ny, res, H, x, y) + 0.3;
  if (mask) {
    const M = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && mask[j * nx + i] === 1;
    const quad = (x0, y0, x1, y1, wi) => { const a = zA(x0, y0), b = zA(x1, y1);
      WP.push(x0, a, -y0, x0, baseZ, -y0, x1, b, -y1, x1, b, -y1, x0, baseZ, -y0, x1, baseZ, -y1);
      // river cut by the boundary: a water "glass" face from the bed up to the water level
      if (wi >= 0 && ctx.wDem[wi]) { const L = level[wi] + 0.25; if (L > Math.min(a, b))
        WW.push(x0, L, -y0, x0, Math.min(a, L), -y0, x1, L, -y1, x1, L, -y1, x0, Math.min(a, L), -y0, x1, Math.min(b, L), -y1); } };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (M(i, j)) {
      const xL = i * res, xR = (i + 1) * res, yT = H - j * res, yB = H - (j + 1) * res;
      const wi = j * nx + i;
      if (!M(i, j - 1)) quad(xR, yT, xL, yT, wi); if (!M(i, j + 1)) quad(xL, yB, xR, yB, wi);
      if (!M(i - 1, j)) quad(xL, yT, xL, yB, wi); if (!M(i + 1, j)) quad(xR, yB, xR, yT, wi);
    }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(WP, 3)); wg.computeVertexNormals();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide });
  wallMat.onBeforeCompile = sh => {
    sh.uniforms.uBase = { value: baseZ };
    sh.vertexShader = 'varying vec3 vLoc;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position;');
    sh.fragmentShader = 'varying vec3 vLoc; uniform float uBase;\n' + GLSL_NOISE + sh.fragmentShader.replace('#include <color_fragment>', `
      float d = vLoc.y - uBase; vec2 q = vec2(vLoc.x - vLoc.z, vLoc.y);
      float band = fract(d/9.0 + vnoise(q/vec2(60.0, 9.0))*0.6);
      vec3 c = band < 0.33 ? vec3(0.46,0.33,0.22) : band < 0.6 ? vec3(0.56,0.42,0.28) : band < 0.8 ? vec3(0.40,0.29,0.20) : vec3(0.62,0.52,0.38);
      c *= 0.85 + 0.25*vnoise(q/2.5);
      diffuseColor.rgb = pow(c * 0.85, vec3(2.2)) * mix(0.5, 1.0, smoothstep(0.0, 40.0, d));`);
  };
  const walls = new THREE.Mesh(wg, wallMat);
  if (WW.length) { const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(WW, 3)); g2.computeVertexNormals();
    walls.add(new THREE.Mesh(g2, new THREE.MeshStandardMaterial({ color: new THREE.Color(0.10, 0.27, 0.32), roughness: 0.3, transparent: true, opacity: 0.82, side: THREE.DoubleSide }))); }

  // water surface: chunked grids over (dilated) water cells at the smoothed level
  const water = buildWater(ctx, level, CS);
  return { group, chunks, material, walls, water, hr, baseZ };
}
export function zAtArr(a, nx, ny, res, H, x, y) {
  const fi = Math.min(Math.max(x / res - 0.5, 0), nx - 1.001), fj = Math.min(Math.max((H - y) / res - 0.5, 0), ny - 1.001);
  const i = fi | 0, j = fj | 0, u = fi - i, v = fj - j, k = j * nx + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + nx] * (1 - u) + a[k + nx + 1] * u) * v;
}

function buildWater(ctx, level, CS) {
  const { meta, matGrid, waterTex, W, H } = ctx, { nx, ny, res } = meta;
  const U = { uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uWaterT: { value: waterTex }, uWH: { value: new THREE.Vector2(W, H) },
    uMatRes: { value: new THREE.Vector2(matGrid.mres, matGrid.mresY) }, uMatSize: { value: new THREE.Vector2(matGrid.w, matGrid.h) },
    uMask: { value: ctx.maskTex }, uGrid: { value: new THREE.Vector2(nx, ny) }, uRes: { value: res }, uCrop: { value: 1 }, uClay: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.0, transparent: true, envMapIntensity: 2.4,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vLoc;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position;');
    sh.fragmentShader = `varying vec3 vLoc; uniform float uTime; uniform vec3 uSunDir; uniform sampler2D uWaterT; uniform vec2 uWH; uniform vec2 uMatRes; uniform vec2 uMatSize;
      uniform sampler2D uMask; uniform vec2 uGrid; uniform float uRes; uniform float uCrop; uniform float uClay;\n` + GLSL_NOISE + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        vec2 P = vec2(vLoc.x, -vLoc.z);
        if (uCrop > 0.5 && texelFetch(uMask, ivec2(clamp(floor(vec2(P.x, uWH.y-P.y)/uRes), vec2(0), uGrid-1.0)), 0).r == 0.0) discard;
        vec4 WT = texture2D(uWaterT, vec2(P.x, uWH.y - P.y)/(uMatRes*uMatSize));
        float edge = WT.r + (vnoise(P/7.0)-0.5)*0.12;
        if (edge < 0.42) discard;
        float depth = clamp(WT.g*4.0/220.0, 0.0, 1.0);                  // ~0 at shore, 1 at 220 m from shore
        float fw = max(fwidth(P.x), 0.05);
        // animated waves: two drifting noise layers + long swell
        float t = uTime;
        vec2 flow = vec2(-1.0, 0.12) * (0.4 + 1.6*depth);                // Brahmaputra / Barak run west; faster mid-channel
        vec2 w1 = vec2(vnoise(P/6.0 + flow*t*0.22 + vec2(0.0, t*0.11)), vnoise(P/6.0 + flow*t*0.19 + vec2(4.1, 1.3 + t*0.3))) - 0.5;
        vec2 w2 = vec2(vnoise(P/23.0 + flow*t*0.06), vnoise(P/23.0 + flow*t*0.05 + vec2(7.0, 2.0))) - 0.5;
        vec2 w0 = vec2(vnoise(P/1.6 + flow*t*0.6), vnoise(P/1.6 + flow*t*0.55 + 9.0)) - 0.5;   // fine chop for glints
        float near = 1.0 - smoothstep(0.25, 1.2, fw), mid = 1.0 - smoothstep(1.5, 7.0, fw);
        vec2 wg = w1*0.22*near + w2*0.14*mid + w0*0.18*(1.0 - smoothstep(0.05, 0.5, fw)) + vec2(sin(P.x*0.05 + P.y*0.02 + t*0.8), 0.0)*0.02*mid;
        float wRough = mix(0.08, 0.30, smoothstep(0.4, 8.0, fw));
        vec3 wn = normalize(vec3(-wg.x, 1.0, wg.y));
        vec3 shallow = vec3(0.56,0.52,0.42), deep = vec3(0.34,0.37,0.34);   // silt-laden Brahmaputra (reference photos)
        vec3 wc = mix(shallow, deep, smoothstep(0.0, 1.0, depth));
        wc *= 0.88 + 0.22*fbm3(P/260.0 + vec2(t*0.01, 0.0));            // silt plumes / depth variation readable from far
        // flow streaks: long lighter lines stretched along the current (seen in drone footage of the Brahmaputra)
        float str = smoothstep(0.55, 0.85, vnoise(vec2((P.x + t*2.5*(0.4 + 1.6*depth))/90.0, P.y/7.0)));
        wc = mix(wc, wc*1.18 + vec3(0.03), str*0.5*depth);
        wc = mix(wc, vec3(0.42,0.40,0.32), smoothstep(0.5, 0.8, fbm3(P/140.0+3.0))*0.25*(1.0-depth));
        float foam = (1.0 - smoothstep(0.42, 0.56, edge)) * (0.6 + 0.4*vnoise(P/2.5 + t*0.3));
        wc = mix(wc, vec3(0.78,0.80,0.76), foam*0.75); wc = pow(wc, vec3(2.2));
        float wAlpha = mix(0.82, 0.97, depth);
        if (uClay > 0.5) { wc = pow(mix(vec3(0.50,0.56,0.63), vec3(0.40,0.47,0.55), smoothstep(0.0, 1.0, depth)), vec3(2.2)); wn = vec3(0.0, 1.0, 0.0); wRough = 0.7; wAlpha = 1.0; }   // clay: flat slate water
        vec3 wNV = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
        // sun glints: sharp reflection of the sun off the ripples, sparkling
        vec3 Vw = normalize(cameraPosition - vec3(vLoc.x, vLoc.y, vLoc.z));
        float gl = pow(max(dot(reflect(-normalize(uSunDir), wn), Vw), 0.0), 220.0) * smoothstep(0.02, 0.2, uSunDir.y);
        float sparkle = smoothstep(0.62, 0.9, vnoise(P/0.9 + vec2(t*1.7, -t*1.3)));
        vec3 glint = vec3(1.0, 0.93, 0.8) * gl * (0.4 + 2.6*sparkle) * 3.0;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += glint*(1.0 - uClay);')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = wc; diffuseColor.a = wAlpha;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = wRough;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = wNV; vec3 nonPerturbedNormal = normal;');
  };
  mat.userData.U = U;
  const group = new THREE.Group(); group.name = 'water';
  for (let cj = 0; cj * CS < ny - 1; cj++) for (let ci = 0; ci * CS < nx - 1; ci++) {
    const i0 = ci * CS, j0 = cj * CS, i1 = Math.min(i0 + CS, nx - 1), j1 = Math.min(j0 + CS, ny - 1), cw = i1 - i0 + 1;
    const P = [], I = [], vid = new Int32Array(cw * (j1 - j0 + 1)).fill(-1);
    const V = (i, j) => { const q = (j - j0) * cw + (i - i0); if (vid[q] < 0) { vid[q] = P.length / 3; P.push((i + 0.5) * res, level[j * nx + i] + 0.25, -(H - (j + 0.5) * res)); } return vid[q]; };
    const ok = (i, j) => level[j * nx + i] === level[j * nx + i];
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (ok(i, j) && ok(i + 1, j) && ok(i, j + 1) && ok(i + 1, j + 1)) {
      const a = V(i, j), b = V(i + 1, j), c = V(i, j + 1), d = V(i + 1, j + 1); I.push(a, c, b, b, c, d); }
    if (!I.length) continue;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I); geo.computeBoundingSphere();
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(P.length).map((_, k) => k % 3 === 1 ? 1 : 0), 3));
    const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.renderOrder = 1; group.add(m);
  }
  group.userData.material = mat;
  return group;
}

// satellite drape: tex/ tiles (v2) mosaicked into one canvas, else tex.jpg
export async function loadSatellite(base, hasTiles) {
  const tj = hasTiles ? await json(base + 'tex/tiles.json') : null;
  const load = src => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  let tex = null;
  if (tj) try {
    const ims = await Promise.all(Array.from({ length: tj.ty * tj.tx }, (_, k) => load(`${base}tex/r${Math.floor(k / tj.tx)}_c${k % tj.tx}.jpg`)));
    let w = 0, h = 0; for (let c = 0; c < tj.tx; c++) w += ims[c].width; for (let r = 0; r < tj.ty; r++) h += ims[r * tj.tx].height;
    const s = Math.min(1, 16384 / Math.max(w, h), Math.sqrt(64e6 / (w * h)));
    const cv = document.createElement('canvas'); cv.width = Math.round(w * s); cv.height = Math.round(h * s); const x = cv.getContext('2d');
    let oy = 0; for (let r = 0; r < tj.ty; r++) { let ox = 0; for (let c = 0; c < tj.tx; c++) { const im = ims[r * tj.tx + c];
      x.drawImage(im, ox * s, oy * s, im.width * s, im.height * s); ox += im.width; } oy += ims[r * tj.tx].height; }
    tex = new THREE.CanvasTexture(cv);
  } catch (e) { console.warn('tex tiles failed', e); }
  if (!tex) { try { tex = await new THREE.TextureLoader().loadAsync(base + 'tex.jpg'); } catch { return null; } }
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.flipY = true;
  return tex;
}
export { exists };
