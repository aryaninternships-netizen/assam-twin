// Road / rail / stream ribbons at real width with markings, raised bridge decks on piers.
import * as THREE from 'three';
import { GLSL_NOISE, freeOnUpload } from './util.js?v=8';

export const RCLASS = { motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4, residential: 5, track: 6, other: 7, rail: 9, stream: 10, river: 10, canal: 10, drain: 10, dyke: 11 };
const DEFW = { motorway: 14, trunk: 12, primary: 10, secondary: 8, tertiary: 6.5, residential: 5, track: 3, other: 4 };

class RB {   // ribbon builder
  constructor() { this.P = []; this.R = []; this.I = []; this.N = []; }
  geometry() { const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(this.R, 4));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N.length ? this.N : new Array(this.P.length).fill(0).map((_, k) => k % 3 === 1 ? 1 : 0), 3));
    g.setIndex(this.P.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return freeOnUpload(g); }
}
// densify a polyline to <= seg m steps; returns [[x,y,s],...]
function dens(p, seg) { const out = []; let s = 0;
  for (let k = 0; k + 3 < p.length; k += 2) { const x0 = p[k], y0 = p[k + 1], x1 = p[k + 2], y1 = p[k + 3], L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(L / seg));
    for (let q = 0; q < n; q++) out.push([x0 + (x1 - x0) * q / n, y0 + (y1 - y0) * q / n, s + L * q / n]); s += L; }
  if (p.length >= 2) out.push([p[p.length - 2], p[p.length - 1], s]); return out; }

// building footprint edges in 20 m cells: how far a road can spread left / right before it meets a wall
function clearance(bldp) {
  if (!bldp || !bldp.length) return null;
  const C = 20, cells = new Map(), segs = [];
  const add = (x0, y0, x1, y1) => { const L = Math.hypot(x1 - x0, y1 - y0); if (L > 250) return;   // no real wall is that long: skip bad footprints
    const id = segs.length / 4; segs.push(x0, y0, x1, y1); let last = -1;
    for (let q = 0, n = Math.ceil(L / (C * 0.5)); q <= n; q++) {             // cells along the edge only (not its bounding box)
      const t = n ? q / n : 0, k = Math.floor((y0 + (y1 - y0) * t) / C) * 100000 + Math.floor((x0 + (x1 - x0) * t) / C);
      if (k === last) continue; last = k; let a = cells.get(k); if (!a) cells.set(k, a = []); if (a[a.length - 1] !== id) a.push(id); } };
  const N = bldp[0]; let p = 1;
  for (let b = 0; b < N && p < bldp.length; b++) { const n = bldp[p + 2] | 0, P = p + 3;
    if ((bldp[p + 1] | 0) !== 6) for (let a = 0; a < n; a++) { const c = (a + 1) % n; add(bldp[P + a * 2], bldp[P + a * 2 + 1], bldp[P + c * 2], bldp[P + c * 2 + 1]); }   // huts (type 6) are too small to matter
    p += 3 + n * 2; }
  const S = new Float32Array(segs);
  // distance from (x,y) along unit (dx,dy) to the first wall, capped at max
  const ray = (x, y, dx, dy, max) => { let best = max; const seen = new Set();
    for (const [qx, qy] of [[x, y], [x + dx * max, y + dy * max], [x + dx * max * 0.5, y + dy * max * 0.5]]) {
      const a = cells.get(Math.floor(qy / C) * 100000 + Math.floor(qx / C)); if (!a) continue;
      for (const id of a) { if (seen.has(id)) continue; seen.add(id);
        const x0 = S[id * 4], y0 = S[id * 4 + 1], ex = S[id * 4 + 2] - x0, ey = S[id * 4 + 3] - y0, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
        const t = ((x0 - x) * ey - (y0 - y) * ex) / den, u = ((x0 - x) * dy - (y0 - y) * dx) / den;
        if (t > 0 && t < best && u >= 0 && u <= 1) best = t; } }
    return best; };
  return ray;
}
// per-sample width + sideways shift so the ribbon fits between the buildings on either side (smoothed along the road)
function fitWidths(pts, width, ray) {
  const n = pts.length, hw = width / 2, room = new Float32Array(n), off = new Float32Array(n);
  for (let k = 0; k < n; k++) { const a = pts[Math.max(k - 1, 0)], b = pts[Math.min(k + 1, n - 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const dl = ray(pts[k][0], pts[k][1], -dy, dx, hw + 1.5), dr = ray(pts[k][0], pts[k][1], dy, -dx, hw + 1.5);
    const L = Math.min(dl - 0.4, hw), R = Math.min(dr - 0.4, hw);            // keep 40 cm off the wall (footpath edge)
    if (L + R >= 2 * hw - 0.05) { room[k] = width; off[k] = 0; continue; }
    const w = Math.max(3, L + R); room[k] = w; off[k] = L + R >= 3 ? (L - R) / 2 : 0; }   // centre the ribbon in the gap
  const sm = (A, f) => { const o = new Float32Array(n); for (let k = 0; k < n; k++) { let v = f === 'min' ? Infinity : 0, c = 0;
    for (let q = Math.max(0, k - 2); q <= Math.min(n - 1, k + 2); q++) { if (f === 'min') v = Math.min(v, A[q]); else { v += A[q]; c++; } } o[k] = f === 'min' ? v : v / c; } return o; };
  const w = sm(sm(room, 'min'), 'avg'), o = sm(off, 'avg');
  return pts.map((p, k) => [p[0], p[1], p[2], w[k], o[k]]);
}

// one ribbon; zf(x,y,s,L) gives the surface height at a sample; a sample may carry its own width and sideways shift (p[3], p[4])
function ribbon(B, pts, width0, cls, zf, L) {
  const b0 = B.P.length / 3;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[Math.max(k - 1, 0)], b = pts[Math.min(k + 1, pts.length - 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const width = pts[k][3] || width0, sh = pts[k][4] || 0;
    const ox = -dy * width / 2, oy = dx * width / 2, s = pts[k][2], x = pts[k][0] - dy * sh, y = pts[k][1] + dx * sh, z = zf(x, y, s, L);
    // each edge follows the ground under it (cross slope), never below the centre line
    const zl = Math.max(z, zf(x + ox, y + oy, s, L)), zr = Math.max(z, zf(x - ox, y - oy, s, L));
    B.P.push(x + ox, zl, -(y + oy), x - ox, zr, -(y - oy)); B.R.push(-1, s, width, cls, 1, s, width, cls); B.N.push(0, 1, 0, 0, 1, 0);
    if (k) { const v = b0 + k * 2; B.I.push(v - 2, v - 1, v, v - 1, v + 1, v); }
  }
}
function box(B, cx, cy, z0, z1, hw, hl, ang, cls) {   // pier: vertical box
  const c = Math.cos(ang), s = Math.sin(ang), P = (a, b) => [cx + c * a - s * b, cy + s * a + c * b];
  const cs = [P(-hl, -hw), P(hl, -hw), P(hl, hw), P(-hl, hw)];
  for (let k = 0; k < 4; k++) { const [x0, y0] = cs[k], [x1, y1] = cs[(k + 1) % 4], b0 = B.P.length / 3, nx = (y1 - y0), ny = -(x1 - x0), L = Math.hypot(nx, ny);
    B.P.push(x0, z0, -y0, x1, z0, -y1, x1, z1, -y1, x0, z1, -y0); for (let q = 0; q < 4; q++) { B.R.push(0, 0, 0, cls); B.N.push(nx / L, 0, -ny / L); }
    B.I.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3); }
}
function sides(B, pts, width, zf, L, drop, up, cls) {   // deck side faces (concrete) + parapets
  for (const sgn of [1, -1]) { const b0 = B.P.length / 3;
    for (let k = 0; k < pts.length; k++) { const a = pts[Math.max(k - 1, 0)], b = pts[Math.min(k + 1, pts.length - 1)];
      let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const ox = -dy * width / 2 * sgn, oy = dx * width / 2 * sgn, [x, y, s] = pts[k], z = zf(x, y, s, L);
      B.P.push(x + ox, z + up, -(y + oy), x + ox, z - drop, -(y + oy)); B.R.push(0, s, 0, cls, 0, s, 0, cls); B.N.push(-dy * sgn, 0, -dx * sgn, -dy * sgn, 0, -dx * sgn);
      if (k) { const v = b0 + k * 2; if (sgn > 0) B.I.push(v - 2, v, v - 1, v - 1, v, v + 1); else B.I.push(v - 2, v - 1, v, v - 1, v + 1, v); } } }
}

export const RU = { uMask: { value: null }, uWH: { value: new THREE.Vector2() }, uGrid: { value: new THREE.Vector2() }, uRes: { value: 30 }, uCrop: { value: 1 }, uClay: { value: 0 } };
const FS = `uniform float uClay; uniform sampler2D uMask; uniform vec2 uWH; uniform vec2 uGrid; uniform float uRes; uniform float uCrop; varying vec4 vR; varying vec3 vLoc;\n` + GLSL_NOISE;
function roadMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, envMapIntensity: 0.5 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, RU);
    sh.vertexShader = 'attribute vec4 aR; varying vec4 vR; varying vec3 vLoc;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = aR; vLoc = position;');
    sh.fragmentShader = FS + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if ((uCrop > 0.5 || (uCrop > 0.25 && distance(vLoc.xz, cameraPosition.xz) > 3000.0)) && texelFetch(uMask, ivec2(clamp(floor(vec2(vLoc.x, uWH.y + vLoc.z)/uRes), vec2(0), uGrid-1.0)), 0).r == 0.0) discard;`)
      .replace('#include <color_fragment>', `
        float u = vR.x, sAl = vR.y, w = vR.z; int cls = int(vR.w + 0.5);
        float xm = u*w*0.5, ax = abs(xm);                     // metres from centre line
        float fw = max(fwidth(xm), 1e-3), fv = max(fwidth(sAl), 1e-3), fade = 1.0 - smoothstep(0.12, 0.5, fw);
        vec3 c; float sRough = 0.85, sMetal = 0.0;
        if (cls <= 7) {
          c = cls <= 4 ? vec3(0.20,0.20,0.21) : cls == 5 ? vec3(0.30,0.29,0.28) : cls == 6 ? vec3(0.50,0.41,0.30) : vec3(0.28,0.28,0.28);
          c *= 0.92 + 0.12*vnoise(vec2(sAl, xm)/1.3);
          // lighter worn edges / shoulders
          c = mix(c, c*1.55 + 0.04, smoothstep(w*0.5 - 0.9, w*0.5 - 0.2, ax)*(cls == 6 ? 0.3 : 0.8));
          if (cls <= 3) {
            float edge = 1.0 - smoothstep(0.08, 0.08 + fw, abs(ax - (w*0.5 - 0.6)));
            float dash = step(fract(sAl/9.0), 0.5);
            float cen = (1.0 - smoothstep(0.07, 0.07 + fw, ax))*dash;
            float lanes = w >= 12.0 ? (1.0 - smoothstep(0.07, 0.07 + fw, abs(ax - w*0.25)))*dash : 0.0;
            vec3 lc = cls <= 1 ? vec3(0.95,0.78,0.25) : vec3(0.92);
            c = mix(c, vec3(0.92), edge*fade);
            c = mix(c, lc, max(cen, lanes)*fade*step(fv, 1.5));
          } else if (cls == 4) {
            float cen = (1.0 - smoothstep(0.06, 0.06 + fw, ax))*step(fract(sAl/7.0), 0.4);
            c = mix(c, vec3(0.85), cen*fade*0.8*step(fv, 1.2));
          }
        } else if (cls == 9) {   // rail: ballast, sleepers, two steel rails
          c = mix(vec3(0.44,0.41,0.37), vec3(0.54,0.50,0.45), vnoise(vec2(sAl, xm)*3.0));
          float sl = step(ax, 1.3)*step(fract(sAl/0.62), 0.38);
          c = mix(c, vec3(0.30,0.26,0.22), sl*fade);
          float rail = 1.0 - smoothstep(0.05, 0.05 + fw, abs(ax - 0.72));
          c = mix(c, vec3(0.62,0.62,0.64), rail*max(fade, 0.6)); if (rail > 0.5) { sRough = 0.3; sMetal = 0.8; }
        } else if (cls == 10) { c = vec3(0.22,0.30,0.30); sRough = 0.15; c = mix(c, vec3(0.42,0.40,0.32), smoothstep(0.6, 1.0, abs(u))); }
        else if (cls == 11) { c = mix(vec3(0.45,0.52,0.28), vec3(0.55,0.47,0.33), smoothstep(0.3, 0.9, abs(u))); }
        else if (cls == 12) { c = vec3(0.70,0.69,0.66)*(0.9 + 0.1*vnoise(vLoc.xz/1.5)); sRough = 0.8; }   // concrete
        else c = vec3(0.6);
        if (uClay > 0.5) { c = cls <= 7 ? vec3(cls <= 3 ? 0.55 : cls == 6 ? 0.64 : 0.60) : cls == 9 ? vec3(0.55) : cls == 10 ? vec3(0.47,0.53,0.60) : cls == 11 ? vec3(0.80,0.80,0.78) : vec3(0.88,0.875,0.86); sRough = 0.95; sMetal = 0.0; }   // clay: grey ribbons, slate rivers
        diffuseColor.rgb = pow(c, vec3(2.2));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;');
  };
  return m;
}

export function buildRoads({ layers, zAt, res, W, H, chunkM, isWater = () => false, bldp = null }) {
  const ray = clearance(bldp);   // roads squeeze between buildings instead of running under them
  const mat = roadMaterial(), nCx = Math.ceil(W / chunkM), nCy = Math.ceil(H / chunkM);
  const make = () => { const map = new Map(); return { map, get(x, y) { const k = Math.min(nCy - 1, Math.max(0, Math.floor(y / chunkM))) * nCx + Math.min(nCx - 1, Math.max(0, Math.floor(x / chunkM)));
    let b = map.get(k); if (!b) map.set(k, b = new RB()); return b; } }; };
  const roads = make(), minor = make(), rail = make(), rivers = make(), dykes = make(), bridges = make();
  const seg = Math.min(12, res / 2.5), lift = 0.9;
  const ground = (x, y) => zAt(x, y) + lift;
  // bridge deck height: straight line between the ends plus clearance in the middle (ramped at the ends)
  const deckF = (p, clear) => { const z0 = zAt(p[0], p[1]), z1 = zAt(p[p.length - 2], p[p.length - 1]);
    return (x, y, s, L) => { const t = L ? s / L : 0, rl = Math.min(L * 0.3, 140), ramp = Math.min(1, s / rl, (L - s) / rl);
      const z = z0 + (z1 - z0) * t + clear * Math.max(0, ramp); return Math.max(z, zAt(x, y) + 1.2 * Math.max(0, ramp)) + lift; }; };
  const doBridge = (p, width, cls) => {
    const pts = dens(p, 6), L = pts[pts.length - 1][2]; if (L < 3) return;
    const clear = L > 300 ? 11 : L > 80 ? 6 : 2.5, zf = deckF(p, clear), B = bridges.get(pts[0][0], pts[0][1]);
    ribbon(B, pts, width, cls, zf, L);
    sides(B, pts, width, zf, L, 1.4, 0.9, 12);
    if (L > 40) for (let s = 30; s < L - 15; s += L > 300 ? 55 : 30) {   // piers
      let q = 1; while (q < pts.length - 1 && pts[q][2] < s) q++;
      const [x, y] = pts[q], a = pts[Math.max(q - 1, 0)], ang = Math.atan2(pts[q][1] - a[1], pts[q][0] - a[0]);
      const zt = zf(x, y, s, L) - 1.4, zb = zAt(x, y) - 8; if (zt - zb > 3) box(B, x, y, zb, zt, width * 0.36, 1.2, ang, 12);
    }
  };
  let nb = 0;
  for (const r of layers.roads || []) {
    if (r.t) continue;                                     // tunnels
    const w = r.w || DEFW[r.c] || 4, cls = RCLASS[r.c] ?? 7;
    if (r.b) { doBridge(r.p, w, cls); nb++; continue; }
    let pts = dens(r.p, seg);
    if (ray) { pts = fitWidths(pts, w, ray);
      if (pts.some(q => q[3] < w - 0.05 || Math.abs(q[4]) > 0.05)) r.fit = { s: Float32Array.from(pts, q => q[2]), w: Float32Array.from(pts, q => q[3]), o: Float32Array.from(pts, q => q[4]) }; }   // traffic follows the fitted road
    ribbon((cls >= 5 ? minor : roads).get(pts[0][0], pts[0][1]), pts, w, cls, ground, 0);   // minor streets in their own chunks (hidden far away)
  }
  for (const r of layers.rail || []) {
    if (r.b) { doBridge(r.p, 5, 9); nb++; continue; }
    const pts = dens(r.p, seg); ribbon(rail.get(pts[0][0], pts[0][1]), pts, 4.4, 9, (x, y) => zAt(x, y) + lift + 0.15, 0);
  }
  for (const r of layers.waterways || []) {
    const w = r.c === 'river' ? 16 : r.c === 'canal' ? 8 : r.c === 'drain' ? 3 : 5;
    const pts = dens(r.p, seg); ribbon(rivers.get(pts[0][0], pts[0][1]), pts, w, 10, (x, y) => zAt(x, y) + (isWater(x, y) ? -3 : 0.25), 0);
  }
  for (const d of layers.dykes || []) { const pts = dens(d.p, seg); ribbon(dykes.get(pts[0][0], pts[0][1]), pts, 10, 11, (x, y) => zAt(x, y) + 2.5, 0); }
  const toGroup = (bset, name, shadow) => { const g = new THREE.Group(); g.name = name;
    for (const b of bset.map.values()) if (b.I.length) { const m = new THREE.Mesh(b.geometry(), mat); m.receiveShadow = true; m.castShadow = !!shadow; m.renderOrder = 2; g.add(m); }
    return g; };
  const G = { roads: toGroup(roads, 'roads'), minor: toGroup(minor, 'minor'), rail: toGroup(rail, 'rail'), rivers: toGroup(rivers, 'rivers'), dykes: toGroup(dykes, 'dykes'), bridges: toGroup(bridges, 'bridges', true) };
  G.bridges.userData.count = nb;
  // level of detail: minor-street chunks only within farM of the camera (they are sub-pixel beyond)
  const mc = G.minor.children.map(m => { m.geometry.computeBoundingSphere(); return { m, c: m.geometry.boundingSphere.center, r: m.geometry.boundingSphere.radius }; });
  G.lod = (cam, ex, farM = 6000) => { for (const o of mc) o.m.visible = Math.hypot(o.c.x - cam.position.x, o.c.y * ex - cam.position.y, o.c.z - cam.position.z) - o.r < farM; };
  return G;
}
