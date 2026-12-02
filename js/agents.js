// Traffic and people for the district models, driven by data:
//   vehicles: district household ownership (Census 2011 HL-12: car, two-wheeler, bicycle) x road class x population along the road
//   people:   MoHFW 2025-scaled population grid (pop.f32), walking along streets near where people live
// Vehicles drive on the LEFT (India). Only agents near the camera are positioned each frame (instanced, LOD by distance).
import * as THREE from 'three';
import { attachFX, FXU } from './vlights.js?v=2';
import { MODELS, CATS, byCat } from './vehicles.js?v=27';
export { MODELS };
export { attachFX, FXU };

const ROAD_W = { trunk: 10, primary: 7, secondary: 5, tertiary: 3, residential: 1, other: 0.6 };
const SPEED = { trunk: 15, primary: 12, secondary: 10, tertiary: 8, residential: 5.5, other: 5 };

import { Kit, GLASS, TYRE, CHROME, LAMP, TAIL, SKIN, HAIR, W1, seg, setDetail } from './kit.js?v=6';
export { setDetail };
import { PEOPLE, personGeo } from './people.js?v=2';
export { PEOPLE, personGeo };
function mergeBoxes(list) { const k = new Kit(); for (const g of list) k.add(g, W1, 1); return k.build(); }
// shared material: vertex colours, instance tint only where aTint = 1, night lamps by part colour, people walk
export function agentMaterial(U, walk, hip = 0.88, shoulder = 1.42, gait = null) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15, envMapIntensity: 0.9 });
  const G = gait || { stride: 1.38, amp: 0.41, bob: 0.035, knee: 0.65, elbow: 0.3, sway: 0.02 };
  // three.js shares a compiled program between materials whose onBeforeCompile source is identical: without this key the
  // vehicles' (no walk) program was reused for people, who then glided with straight legs
  m.customProgramCacheKey = () => `agent-walk${walk ? 1 : 0}-attr${m.userData.walkAttr ? 1 : 0}`;
  m.onBeforeCompile = sh => { sh.uniforms.uNight = U.uNight; sh.uniforms.uTime = U.uTime; sh.uniforms.uHip = { value: hip }; sh.uniforms.uSh = { value: shoulder };
    Object.assign(sh.uniforms, { uStride: { value: G.stride }, uAmp: { value: G.amp }, uBob: { value: G.bob }, uKnee: { value: G.knee }, uElbow: { value: G.elbow }, uSway: { value: G.sway },
      uWalkAttr: { value: m.userData.walkAttr ? 1 : 0 } });
    sh.vertexShader = 'attribute float aTint; attribute float aPart; attribute float aEmit; attribute float aMat; uniform float uTime; uniform float uHip; uniform float uSh; varying vec3 vRaw; varying float vEmit; varying float vMat;\n'
      + (walk ? 'attribute vec2 iWalk; uniform float uStride; uniform float uAmp; uniform float uBob; uniform float uKnee; uniform float uElbow; uniform float uSway; uniform float uWalkAttr;\n' : '') + sh.vertexShader
      .replace('#include <color_vertex>', `#include <color_vertex>
        vColor.rgb = mix(color.rgb, color.rgb * instanceColor.rgb, aTint); vRaw = color.rgb; vEmit = aEmit; vMat = aMat;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${walk ? `{ // iWalk = (metres walked, effort 0..1): the cycle advances with distance, so planted feet do not slide; effort eases in / out on start / stop
          vec2 wk = uWalkAttr > 0.5 ? iWalk : vec2(uTime * 1.3, 1.0);
          float ph = wk.x / uStride * 6.2831853, e = wk.y, sw = sin(ph) * uAmp * e;
          // legs: thigh swings about the hip; the swinging leg (moving forward) flexes at the knee so the foot clears the ground
          if (aPart > 0.5 && aPart < 2.5) { float side = aPart < 1.5 ? 1.0 : -1.0, a = side * sw, kneeY = uHip * 0.52;
            float kf = uKnee * e * max(0.0, side * cos(ph)); vec3 q = transformed;
            if (q.y < kneeY) { vec3 r = q - vec3(0.0, kneeY, 0.0); float b = -kf; q = vec3(r.x * cos(b) - r.y * sin(b), r.x * sin(b) + r.y * cos(b), r.z) + vec3(0.0, kneeY, 0.0); }
            q -= vec3(0.0, uHip, 0.0); transformed = vec3(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a), q.z) + vec3(0.0, uHip, 0.0); }
          // arms: swing opposite to the legs (angular momentum), a little less far, forearm carried slightly bent
          if (aPart > 2.5) { float side = aPart < 3.5 ? -1.0 : 1.0, a = side * sw * 0.7, elY = uSh - 0.26; vec3 q = transformed;
            if (q.y < elY) { vec3 r = q - vec3(0.0, elY, 0.0); float b = uElbow * (0.6 + 0.4 * e) + 0.25 * e * max(0.0, side * sin(ph)); q = vec3(r.x * cos(b) - r.y * sin(b), r.x * sin(b) + r.y * cos(b), r.z) + vec3(0.0, elY, 0.0); }
            q -= vec3(0.0, uSh, 0.0); transformed = vec3(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a), q.z) + vec3(0.0, uSh, 0.0); }
          // whole body: inverted-pendulum bob (highest when the stance leg is upright, twice per cycle) and sideways weight shift over the stance foot
          transformed.y += uBob * e * (0.5 + 0.5 * cos(2.0 * ph)) - uBob * e * 0.5;
          transformed.z += uSway * e * sin(ph); }` : ''}`);
    sh.fragmentShader = 'uniform float uNight; varying vec3 vRaw; varying float vEmit; varying float vMat;\n' + sh.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        { float sm = floor(vMat + 0.5);                                                        // surface class from the kit
          if (sm == 1.0) { roughnessFactor = 0.06; metalnessFactor = 0.0; }                    // glass, lamp lenses
          else if (sm == 2.0) { roughnessFactor = 0.22; metalnessFactor = 0.9; }               // chrome, silver trim, alloys
          else if (sm == 3.0) { roughnessFactor = 0.9; metalnessFactor = 0.0; }                // tyres, unpainted plastic
          else if (sm == 4.0) { roughnessFactor = 0.3; metalnessFactor = 0.05; } }`).replace('#include <opaque_fragment>', `if (floor(vMat + 0.5) == 1.0) outgoingLight = outgoingLight * 0.55 / (1.0 + outgoingLight * 2.5);   // glass: soft highlight roll-off (no white panes)
        #include <opaque_fragment>`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float e = floor(vEmit + 0.5);
        vec3 em = e == 1.0 ? vec3(1.0, 0.93, 0.8) * 4.5 : e == 2.0 ? vec3(1.0, 0.05, 0.03) * 3.5 : e == 3.0 ? vec3(1.0, 0.5, 0.06) * 2.5
                : e == 4.0 ? vec3(1.0, 0.82, 0.55) * 0.9 : e == 5.0 ? vec3(1.0, 0.45, 0.05) * 3.0 : e == 6.0 ? vec3(0.85, 0.92, 1.0) * 3.5 : vec3(0.0);
        float on = e == 6.0 ? max(uNight, 0.35) : uNight;                                    // DRLs glow a little by day too
        totalEmissiveRadiance += em * on; if (e > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, em * 0.08, on * 0.7);`); };
  return m;
}

// far level of detail: a few boxes per vehicle (body, cabin glass, wheels) that keep the model's lamp records for the night glows
function farGeo(md, near) {
  const k = new Kit(), L = md.L, W = md.W, H = md.H, two = md.cat === 'bike' || md.cat === 'cycle';
  if (two) { k.box(L * 0.9, H * 0.45, W * 0.5, 0, H * 0.45, 0, W1, 1); k.box(0.3, 0.6, 0.35, -0.1, H * 0.85, 0, [0.2, 0.2, 0.25]); }
  else { const hb = md.cat === 'bus' || L > 6 ? 0.42 : 0.5; k.box(L, H * hb, W, 0, H * (0.12 + hb / 2), 0, W1, 1);
    k.box(L * (md.cat === 'bus' ? 0.98 : 0.55), H * (0.88 - hb - 0.12), W * 0.9, md.cat === 'bus' ? 0 : -L * 0.06, H * (0.12 + hb) + H * (0.88 - hb - 0.12) / 2, 0, GLASS);
    for (const x of [L * 0.32, -L * 0.32]) k.box(H * 0.3, H * 0.24, W * 1.01, x, H * 0.12, 0, TYRE); }
  const g = k.build(); g.userData.lamps = near.userData.lamps; return g;
}

export function buildAgents({ layers, zAt, pop, nx, ny, res, H, veh, vahan, popTotal, U, inside }) {
  const group = new THREE.Group(); group.name = 'agents';
  // only roads inside the district (the layer also carries roads just beyond the boundary, which the crop hides)
  const inRoad = r => { if (!inside) return true; const p = r.p; let n = 0, t = 0; for (let k = 0; k < p.length; k += 2) { t++; if (inside(p[k], p[k + 1])) n++; } return n / t > 0.9; };
  const roads = (layers && layers.roads || []).filter(r => r.c !== 'track' && r.p.length >= 4 && inRoad(r));
  const popAt = (x, y) => { if (!pop) return 0; const i = Math.floor(x / res), j = Math.floor((H - y) / res); return i >= 0 && j >= 0 && i < nx && j < ny ? pop[j * nx + i] : 0; };
  // per road: cumulative length, weight for vehicles and for people
  const R = roads.map(r => { const p = r.p, cum = [0]; for (let k = 2; k < p.length; k += 2) cum.push(cum[cum.length - 1] + Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]));
    const L = cum[cum.length - 1], mx = p[(p.length >> 2) * 2], my = p[(p.length >> 2) * 2 + 1];
    let ps = 0; for (let k = 0; k < p.length; k += 6) ps += popAt(p[k], p[k + 1]); const dens = ps / Math.max(1, Math.ceil(p.length / 6));   // people per 30 m cell
    // bridges: straight deck between the abutments with clearance (same rule as the road ribbons)
    let zf = null; if (r.b) { const z0 = zAt(p[0], p[1]), z1 = zAt(p[p.length - 2], p[p.length - 1]), clear = L > 300 ? 11 : L > 80 ? 6 : 2.5;
      zf = (x, y, s) => { const rl = Math.min(L * 0.3, 140), ramp = Math.min(1, s / rl, (L - s) / rl); return Math.max(z0 + (z1 - z0) * (s / L) + clear * Math.max(0, ramp), zAt(x, y) + 1.2 * Math.max(0, ramp)) + 0.9; }; }
    return { r, p, cum, L, cx: mx, cy: my, dens, zf, vw: (ROAD_W[r.c] || 0.6) * L * (0.25 + Math.min(3, dens / 8)), pw: ['residential', 'other', 'tertiary', 'secondary'].includes(r.c) ? L * Math.min(4, dens / 4) : 0 }; }).filter(o => o.L > 15);
  if (!R.length) return null;
  // ---- budgets from data
  const v = veh || { pct_car: 3.8, pct_two_wheeler: 10.2, pct_bicycle: 55 };
  const P = popTotal || 1e6;
  let nVeh, share, heavy;
  if (vahan) {
    // Vahan fleet (registrations 2011-2026) x how much each kind is on the road; bicycles are not registered, so Census 2011
    // bicycle households (~4.9 people per household) stand in for them
    const cyc = v.pct_bicycle / 100 * P / 4.9;
    share = { car: vahan.car * 1.0, bike: vahan.two_wheeler * 1.0, cycle: cyc * 0.6, auto: vahan.three_wheeler * 3.0 };
    heavy = { bus: vahan.bus * 4.0, truck: vahan.goods * 1.5 };
    const idx = (vahan.motor_total + cyc * 0.5) / P * 1000;     // vehicles per 1000 people, bicycles half weight
    nVeh = Math.round(Math.min(16000, Math.max(1500, P / 1e6 * idx * 28.5)));
  } else {
    const own = v.pct_car * 1.0 + v.pct_two_wheeler * 0.9 + v.pct_bicycle * 0.25;     // trips-weighted ownership index
    nVeh = Math.round(Math.min(16000, Math.max(1500, P / 1e6 * own * 260)));
    share = { car: v.pct_car, bike: v.pct_two_wheeler * 1.3, cycle: v.pct_bicycle * 0.35, auto: Math.max(1.5, v.pct_car * 0.35) };
  }
  const nPpl = Math.round(Math.min(12000, Math.max(2000, P / 160)));
  // buses/trucks on trunk + primary roads: Vahan heavy share (x3, they crowd highways), else a flat 12 %
  const hs = heavy ? heavy.bus + heavy.truck : 0, sumAll = hs + share.car + share.bike + share.cycle + share.auto;
  const pHeavy = heavy ? Math.min(0.3, Math.max(0.04, 3 * hs / sumAll)) : 0.12, pBus = heavy ? heavy.bus / Math.max(1e-9, hs) : 0.45;
  // weighted pick of roads
  const pick = (key) => { const cw = []; let t = 0; for (const o of R) { t += o[key]; cw.push(t); }
    return () => { const x = Math.random() * t; let lo = 0, hi = cw.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cw[m] < x) lo = m + 1; else hi = m; } return R[lo]; }; };
  const pickV = pick('vw'), pickP = pick('pw');
  // ---- vehicles
  // one instanced mesh (+ night light layer) per vehicle model; a category is picked from the data, then a model by its share
  const kinds = MODELS.map(m => m.id), meshes = {}, far = {}, pools = {}, MOD = Object.fromEntries(MODELS.map(m => [m.id, m]));
  setDetail(0.4);
  const vMat = agentMaterial(U, false);
  for (const md of MODELS) { const m = meshes[md.id] = new THREE.InstancedMesh(md.build(), vMat, 1);
    m.castShadow = ['car', 'bus', 'truck', 'auto'].includes(md.cat); m.receiveShadow = false; m.frustumCulled = false; pools[md.id] = [];
    const f = far[md.id] = new THREE.InstancedMesh(farGeo(md, m.geometry), vMat, 1); f.castShadow = false; f.receiveShadow = false; f.frustumCulled = false; }
  const pickModel = (cat, only) => { const list = byCat(cat).filter(m => !only || only.includes(m.id)), t = list.reduce((a, m) => a + m.w, 0);
    let x = Math.random() * t; for (const m of list) if ((x -= m.w) <= 0) return m; return list[list.length - 1]; };
  const big = ['trunk', 'primary'], sumS = share.car + share.bike + share.cycle + share.auto;
  for (let n = 0; n < nVeh; n++) {
    const o = pickV(); let cat, md;
    if (big.includes(o.r.c) && Math.random() < pHeavy) { cat = Math.random() < pBus ? 'bus' : 'truck'; md = pickModel(cat); }
    else if (Math.random() < pHeavy * 0.4) { cat = 'truck'; md = pickModel('truck', ['ace', 'pickup']); }        // light goods in town
    else { let x = Math.random() * sumS; cat = (x -= share.car) < 0 ? 'car' : (x -= share.bike) < 0 ? 'bike' : (x -= share.cycle) < 0 ? 'cycle' : 'auto';
      if (cat === 'cycle' && big.includes(o.r.c) && Math.random() < 0.7) cat = 'bike'; md = pickModel(cat); }
    const heavyV = cat === 'bus' || (cat === 'truck' && md.L > 6);
    const spd = (cat === 'cycle' ? 4.2 : heavyV ? 0.8 * SPEED[o.r.c] : cat === 'auto' ? 0.7 * (SPEED[o.r.c] || 6) : SPEED[o.r.c] || 6) * (0.75 + 0.5 * Math.random());
    pools[md.id].push({ o, s: Math.random() * o.L, dir: Math.random() < 0.5 ? 1 : -1, spd, col: new THREE.Color(md.cols[(Math.random() * md.cols.length) | 0]) });
  }
  for (const k of kinds) for (const m of [meshes[k], far[k]]) { const n = pools[k].length, md = MOD[k]; m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 16), 16);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3); m.count = 0; group.add(m);
    attachFX(m, U, 1.0, { len: md.L, reach: md.cat === 'bike' || md.cat === 'auto' ? 14 : md.cat === 'cycle' ? 6 : md.L > 6 ? 28 : 24 }); }
  // ---- people
  const PCOL = [0xb3261e, 0xe8dcc0, 0xd9a21b, 0x2a4d8f, 0x3c6e47, 0xf2f2f2, 0x7a2e4a, 0x5a3e2b];   // mekhela chador reds/creams, gamosa, shirts
  const pMeshes = PEOPLE.map(v => { const P = personGeo(v.id), mat = agentMaterial(U, true, P.hip, P.shoulder, P.gait); mat.userData.walkAttr = true; mat.roughness = 0.9; mat.metalness = 0;
    P.geo.setAttribute('iWalk', new THREE.InstancedBufferAttribute(new Float32Array(nPpl * 2), 2).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.InstancedMesh(P.geo, mat, 1); m.frustumCulled = false; m.castShadow = false; m.userData.speed = P.speed;
    m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(nPpl * 16), 16); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(nPpl * 3), 3); m.count = 0; group.add(m); return m; });
  const cumS = []; PEOPLE.reduce((a, v) => (cumS.push(a + v.share), a + v.share), 0);
  const people = [];
  for (let n = 0; n < nPpl; n++) { const o = pickP(), r = Math.random() * cumS[cumS.length - 1]; let mi = 0; while (cumS[mi] < r) mi++;
    const P = { o, s: Math.random() * o.L, dir: Math.random() < 0.5 ? 1 : -1, spd: (0.85 + 0.3 * Math.random()) * 1.42 * pMeshes[mi].userData.speed, side: Math.random() < 0.5 ? 1 : -1, m: mi,
      col: new THREE.Color(PCOL[(Math.random() * PCOL.length) | 0]), v: 0, walk: Math.random() * 3, wait: 0, k: 0.92 + 0.16 * Math.random() };
    people.push(P);
    if (Math.random() < 0.28 && n + 1 < nPpl) { n++; let m2 = 0; const r2 = Math.random() * cumS[cumS.length - 1]; while (cumS[m2] < r2) m2++;   // a companion: same path, side by side
      people.push({ ...P, m: m2, col: new THREE.Color(PCOL[(Math.random() * PCOL.length) | 0]), lead: P, walk: P.walk + 0.4, k: 0.92 + 0.16 * Math.random() }); } }

  // ---- per-frame update: advance all, position only those near the camera target
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Sc = new THREE.Vector3(1, 1, 1), Pv = new THREE.Vector3(), Yax = new THREE.Vector3(0, 1, 0);
  // fitted road (roads.js squeezed it between buildings): width and sideways shift at distance s along it
  const fitAt = (r, s) => { const F = r.fit; if (!F) return -1; let lo = 0, hi = F.s.length - 1; while (lo < hi - 1) { const m = (lo + hi) >> 1; if (F.s[m] <= s) lo = m; else hi = m; } return lo; };
  function place(a, lane, out, mesh, idx, hideD = Infinity) {
    const o = a.o, p = o.p, cum = o.cum; let s = a.s;
    let lo = 0, hi = cum.length - 1; while (lo < hi - 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const segL = cum[lo + 1] - cum[lo] || 1, t = (s - cum[lo]) / segL, k = lo * 2;
    let dx = p[k + 2] - p[k], dy = p[k + 3] - p[k + 1]; const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
    const fx = dx * a.dir, fy = dy * a.dir;          // travel direction
    const x = p[k] + (p[k + 2] - p[k]) * t + (-fy) * lane, y = p[k + 1] + (p[k + 3] - p[k + 1]) * t + fx * lane;   // left of travel direction
    // flood water (state.wet(x, y) = depth in m, set by a flood view): remember it for the mover; deeper than this agent stands = not drawn
    a.px = x; a.py = y;
    const wd = state.wet ? state.wet(x, y) : 0; a.wd = wd; if (wd > hideD) return false;
    const z = o.zf ? o.zf(x, y, s) : zAt(x, y) + 0.95; a.pz = z;
    Q.setFromAxisAngle(Yax, Math.atan2(fy, fx));      // local +x along travel (world: x east, -z north)
    Sc.set(1, 1 / state.ex, 1);                       // cancel the terrain's vertical exaggeration
    Pv.set(x, z, -y); M.compose(Pv, Q, Sc);
    if (!mesh) return true;
    Wp.copy(Pv).applyMatrix4(group.matrixWorld); if (FR && !FR.intersectsSphere(Bs.set(Wp, out))) return false;   // off screen: skip
    if (Array.isArray(mesh)) mesh = Wp.distanceToSquared(CP) < NEAR2 ? mesh[0] : mesh[1];                         // [near, far] level of detail
    const i = mesh.count++; M.toArray(mesh.instanceMatrix.array, i * 16); a.col.toArray(mesh.instanceColor.array, i * 3);
    const wa = mesh.geometry.attributes.iWalk; if (wa) { wa.array[i * 2] = a.walk; wa.array[i * 2 + 1] = a.eff; }   // people: walk cycle state
    return true;
  }
  // camera frustum + position for culling and level of detail (set each frame from update)
  const FR = new THREE.Frustum(), Wp = new THREE.Vector3(), Bs = new THREE.Sphere(), CP = new THREE.Vector3(), PM = new THREE.Matrix4(), NEAR2 = 130 * 130;
  const state = { traffic: true, people: true, density: 1, ex: 1.5, wet: null };
  function update(dt, cx, cy, camDist, cam) {
    const Rv = Math.min(5000, Math.max(700, camDist * 1.5)), Rp = Math.min(1500, Math.max(400, camDist * 1.0));
    if (cam) { cam.updateMatrixWorld(); PM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); FR.setFromProjectionMatrix(PM); cam.getWorldPosition(CP); group.updateMatrixWorld(); }
    for (const k of kinds) { const m = meshes[k], f = far[k], pair = [m, f]; m.count = 0; f.count = 0; m.visible = f.visible = state.traffic;
      if (state.traffic) { const lim = pools[k].length * state.density;
        for (let n = 0; n < pools[k].length; n++) { const a = pools[k][n];
          // vehicle dynamics: drag of flood water slows it as the water deepens (stall ~35 cm); speed changes at real rates
          // (~1.8 m/s2 pulling away, ~4.5 m/s2 braking) instead of jumping
          const vt = a.spd * Math.max(0, 1 - (a.wd || 0) / 0.35); if (a.v == null) a.v = vt;
          const dv = vt - a.v; a.v += dv > 0 ? Math.min(dv, 1.8 * dt) : Math.max(dv, -4.5 * dt); a.s += a.v * dt * a.dir;
          if (a.s > a.o.L) { a.s = a.o.L; a.dir = -1; } else if (a.s < 0) { a.s = 0; a.dir = 1; }   // U-turn at road ends
          if (n > lim) continue; const ddx = a.o.cx - cx, ddy = a.o.cy - cy; if (ddx * ddx + ddy * ddy > (Rv + a.o.L) ** 2) continue;
          const r = a.o.r, q = fitAt(r, a.s), w = q < 0 ? (r.w || 6) : Math.min(r.w || 6, r.fit.w[q]);
          const lane = Math.max(w < 4.5 ? 0 : 1.0, w * 0.25) + (q < 0 ? 0 : a.dir * r.fit.o[q]), L = MOD[k].L;
          place(a, lane, L, cam ? pair : null, undefined, L < 2.6 ? 0.5 : L < 6.5 ? 1.2 : 1.9); } }   // two-wheelers, cars / autos, buses / trucks drown at these depths
      for (const q of pair) { q.instanceMatrix.needsUpdate = true; q.instanceColor.needsUpdate = true; q.userData.fx && q.userData.fx.userData.sync(); } }
    const pc = PEOPLE.map(() => 0), pv = state.people && camDist < 4500; pMeshes.forEach(m => m.visible = pv);
    if (pv) { const lim = people.length * state.density;
      for (let n = 0; n < people.length; n++) { const a = people[n];
        if (a.lead) { const L = a.lead; a.s = L.s - 0.3 * L.dir; a.dir = L.dir; a.v = L.v; }   // companion keeps pace beside its partner
        else {
          // people stop now and then (a word with someone, a stall, a phone) and start / stop at human rates (~1 m/s2 up, ~1.6 m/s2 down)
          if (a.wait > 0) a.wait -= dt; else if (Math.random() < dt * 0.02) a.wait = 2 + Math.random() * 6;
          const vt = a.wait > 0 ? 0 : a.spd, dv = vt - a.v; a.v += dv > 0 ? Math.min(dv, 1.0 * dt) : Math.max(dv, -1.6 * dt); a.s += a.v * dt * a.dir;
          if (a.s > a.o.L || a.s < 0 || (a.v > 0.5 && Math.random() < dt * 0.05) || a.wd > 0.1) { a.dir = -a.dir; if (a.wd > 0.1) a.s += a.dir * 2; } }   // turn back sometimes; always at the water's edge
        a.walk += a.v * dt / a.k; a.eff = Math.min(1, a.v / (0.8 * a.spd));   // own legs: metres walked (scaled by this person's stride) and effort
        if (n > lim) continue; const ddx = a.o.cx - cx, ddy = a.o.cy - cy; if (ddx * ddx + ddy * ddy > (Rp + a.o.L) ** 2) continue;
        const r = a.o.r, q = fitAt(r, a.s), w = q < 0 ? (r.w || 5) : Math.min(r.w || 5, r.fit.w[q]), sideM = q < 0 ? 0.8 : 0.25;
        pMeshes[a.m].count = pc[a.m]; if (place(a, a.side * (w * 0.5 + sideM + (a.lead ? 0.6 : 0)) + (q < 0 ? 0 : a.dir * r.fit.o[q]), 1.2, pMeshes[a.m], undefined, 0.25)) pc[a.m]++; } }
    pMeshes.forEach((m, i) => { m.count = pc[i]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.geometry.attributes.iWalk.needsUpdate = true; });
  }
  const counts = Object.fromEntries(CATS.map(c => [c, byCat(c).reduce((a, m) => a + pools[m.id].length, 0)]));
  counts.truck = byCat('truck').reduce((a, m) => a + pools[m.id].length, 0); counts.bus = byCat('bus').reduce((a, m) => a + pools[m.id].length, 0);
  counts.models = Object.fromEntries(kinds.map(k => [k, pools[k].length]));
  return { group, update, state, counts, nPpl, nVeh, people };
}

export function wireAgents(box, A, veh, srcNote) {
  const c = A.counts;
  box.innerHTML = `
    <label style="display:flex;gap:6px"><input type="checkbox" id="agT" checked> Traffic (${A.nVeh.toLocaleString()} vehicles)</label>
    <label style="display:flex;gap:6px"><input type="checkbox" id="agP" checked> People (${A.nPpl.toLocaleString()}, shown up close)</label>
    <div class="row"><span>Density</span><input id="agD" type="range" min="0.1" max="1" step="0.05" value="1"><span></span></div>
    <div class="note">Mix: ${Math.round(c.car)} cars, ${Math.round(c.bike)} two-wheelers, ${Math.round(c.cycle)} bicycles, ${Math.round(c.auto)} autos and e-rickshaws, ${c.bus} buses, ${c.truck} goods vehicles. Drives on the left.</div>
    <div class="note" style="opacity:.75">${srcNote} People: two sexes × child / adult / elderly in MoHFW 2026 shares for Assam.</div>
    <a href="models.html" target="_blank" style="color:#4da3ff;font-size:12px">See all vehicle and people models →</a>`;
  box.querySelector('#agT').onchange = e => A.state.traffic = e.target.checked;
  box.querySelector('#agP').onchange = e => A.state.people = e.target.checked;
  box.querySelector('#agD').oninput = e => A.state.density = +e.target.value;
}
