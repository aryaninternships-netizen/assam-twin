// Night lighting for vehicles: one extra instanced mesh per vehicle kind, drawn with the vehicle's own instance matrices.
//   glow  = camera-facing halo on every lamp (stays visible as a point of light from far away)
//   beam  = faint cone of light in the air in front of each headlamp
//   pool  = light thrown on the road ahead (and a red wash behind from the tail lamps)
// Lamps come from the model kit: each emissive part records its centre, type and size.
import * as THREE from 'three';

// emit types (shared with the kit): 1 headlamp, 2 tail lamp, 3 amber marker / indicator, 4 lit interior, 5 LED board, 6 DRL
export const EMIT = { HEAD: 1, TAIL: 2, MARKER: 3, CABIN: 4, BOARD: 5, DRL: 6 };
const COL = { 1: [1.0, 0.92, 0.78], 2: [1.0, 0.08, 0.05], 3: [1.0, 0.55, 0.1], 5: [1.0, 0.5, 0.08], 6: [0.85, 0.92, 1.0] };
const SIZE = { 1: 0.55, 2: 0.32, 3: 0.2, 5: 0.0, 6: 0.25 };
// shared: uWet 0 dry .. 1 soaked road (streak reflections of head / tail lamps on the asphalt)
export const FXU = { uWet: { value: 0.3 } };

// lamps: [{ c: [x, y, z], e, w (lamp width across) }], len = vehicle length (pools scale with it)
export function fxGeometry(lamps, { len = 4, reach = 24 } = {}) {
  const P = [], C = [], K = [], UV = [], S = [], Cr = [], I = [];
  const quad = (pts, uvs, kind, col, size = 0, corners = null) => { const b = P.length / 3;
    pts.forEach((p, i) => { P.push(...p); C.push(...col); K.push(kind); UV.push(...uvs[i]); S.push(size); Cr.push(...(corners ? corners[i] : [0, 0])); });
    I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  for (const l of lamps) { const sz = (SIZE[l.e] || 0) * Math.max(0.6, Math.min(1.6, (l.w || 0.3) / 0.3)); if (!sz || !COL[l.e]) continue;
    quad([l.c, l.c, l.c, l.c], [[0, 0], [1, 0], [1, 1], [0, 1]], 0, COL[l.e], sz, [[-1, -1], [1, -1], [1, 1], [-1, 1]]); }
  const heads = lamps.filter(l => l.e === 1), tails = lamps.filter(l => l.e === 2);
  // beams: an open cone per headlamp, pointing ahead and a little down
  for (const h of heads) { const [x, y, z] = h.c, Lb = Math.min(16, reach * 0.6), R0 = 0.12, R1 = 2.2, n = 8;
    for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
      const ring = (a, r, dx) => [x + dx, y + Math.sin(a) * r - dx * 0.07, z + Math.cos(a) * r];
      quad([ring(a0, R0, 0), ring(a1, R0, 0), ring(a1, R1, Lb), ring(a0, R1, Lb)], [[0, 0], [0, 1], [1, 1], [1, 0]], 1, COL[1]); } }
  // pools on the road: low-beam pattern ahead (left-hand traffic: the kerb side, +z, reaches wider and further), a short red wash behind
  if (heads.length) { const x0 = Math.max(...heads.map(h => h.c[0])), zc = heads.reduce((a, h) => a + h.c[2], 0) / heads.length;
    const w0 = Math.max(0.8, Math.max(...heads.map(h => h.c[2])) - Math.min(...heads.map(h => h.c[2])) + 0.6), y = 0.06;
    quad([[x0 + 0.3, y, zc - w0 / 2], [x0 + 0.3, y, zc + w0 / 2], [x0 + reach, y, zc + w0 / 2 + reach * 0.34], [x0 + reach, y, zc - w0 / 2 - reach * 0.14]],
      [[0, -1], [0, 1], [1, 1], [1, -1]], 2, COL[1]); }
  // wet-road streaks: one per head / tail lamp, stretched from under the lamp towards the camera (built in the vertex shader)
  for (const l of [...heads, ...tails]) { const g = [l.c[0], 0.03, l.c[2]], w = Math.max(0.12, Math.min(0.4, (l.w || 0.25) * 0.6));
    quad([g, g, g, g], [[-1, 0], [1, 0], [1, 1], [-1, 1]], 4, COL[l.e], w, [[-1, 0], [1, 0], [1, 1], [-1, 1]]); }
  if (tails.length) { const x0 = Math.min(...tails.map(t => t.c[0])), w = Math.max(1, Math.max(...tails.map(t => t.c[2])) - Math.min(...tails.map(t => t.c[2])) + 0.8), y = 0.06, r = Math.min(5, len * 0.6);
    quad([[x0 - 0.2, y, -w / 2], [x0 - 0.2, y, w / 2], [x0 - r, y, w / 2 + 0.6], [x0 - r, y, -w / 2 - 0.6]], [[0, -1], [0, 1], [1, 1], [1, -1]], 3, COL[2]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.length ? P : [0, 0, 0], 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(C.length ? C : [0, 0, 0], 3));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(K.length ? K : [0], 1));
  g.setAttribute('aUV', new THREE.Float32BufferAttribute(UV.length ? UV : [0, 0], 2));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(S.length ? S : [0], 1));
  g.setAttribute('aCorner', new THREE.Float32BufferAttribute(Cr.length ? Cr : [0, 0], 2));
  g.setIndex(I); return g;
}

// gain: overall brightness (district scenes are darker and wider than the gallery)
export function fxMaterial(U, gain = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { uNight: U.uNight, uGain: { value: gain }, uWet: FXU.uWet },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute vec3 aCol; attribute float aKind; attribute vec2 aUV; attribute float aSize; attribute vec2 aCorner;
      varying vec3 vCol; varying float vKind; varying vec2 vUV; varying float vD;
      void main(){
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec4 mv = viewMatrix * wp; float d = -mv.z; vD = d;
        if (aKind < 0.5) mv.xy += aCorner * aSize * (1.0 + d * 0.006);   // halos keep a minimum on-screen size far away
        if (aKind > 3.5) { vec2 to = normalize(cameraPosition.xz - wp.xz + 1e-4), sd = vec2(-to.y, to.x);   // streak: across = sd, along = towards the camera
          float len = min(9.0, 2.2 + d * 0.05); wp.xz += sd * aCorner.x * aSize + to * aCorner.y * len; mv = viewMatrix * wp; d = -mv.z; vD = d; }
        vCol = aCol; vKind = aKind; vUV = aUV; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uNight; uniform float uGain; uniform float uWet; varying vec3 vCol; varying float vKind; varying vec2 vUV; varying float vD;
      void main(){
        float a = 0.0;
        if (vKind < 0.5) { vec2 q = vUV * 2.0 - 1.0; float r2 = dot(q, q);
          a = exp(-r2 * 7.0) * 0.35 + exp(-r2 * 45.0) * 1.1 + exp(-abs(q.y) * 30.0) * exp(-abs(q.x) * 3.0) * 0.12; }   // halo + core + flare streak
        else if (vKind < 1.5) { a = pow(1.0 - vUV.x, 2.5) * 0.012 * smoothstep(2.0, 8.0, vD) * (1.0 - smoothstep(60.0, 180.0, vD)); }   // beam in the air, near the camera only
        else if (vKind < 2.5) { float x = vUV.x, y = vUV.y;                                                              // low-beam pool: hot patch a few metres out
          a = smoothstep(0.0, 0.1, x) * pow(1.0 - x, 1.2) * (0.55 + 0.9 * exp(-pow((x - 0.22) / 0.16, 2.0))) * (1.0 - smoothstep(0.3, 1.0, abs(y))) * (1.0 + 0.45 * y * x) * 0.15; }
        else if (vKind < 3.5) { float x = vUV.x, y = abs(vUV.y); a = pow(1.0 - x, 1.6) * smoothstep(0.0, 0.06, x) * (1.0 - smoothstep(0.25, 1.0, y)) * 0.1; }   // red wash behind
        else { float u = abs(vUV.x), v = vUV.y; a = pow(1.0 - u, 2.0) * exp(-v * 2.6) * smoothstep(0.0, 0.05, v) * uWet * 0.55 * (1.0 - smoothstep(80.0, 250.0, vD)); }   // wet-road streak
        a *= uNight * uGain; if (a < 0.002) discard;
        gl_FragColor = vec4(vCol * a, 1.0); }`,
  });
}

// attach the light layer to a vehicle InstancedMesh (shares its matrices; call sync() after count changes)
export function attachFX(mesh, U, gain = 1, opts) {
  const lamps = mesh.geometry.userData.lamps || [];
  const fx = new THREE.InstancedMesh(fxGeometry(lamps, opts), fxMaterial(U, gain), 1);
  fx.instanceMatrix = mesh.instanceMatrix; fx.count = mesh.count; fx.frustumCulled = false; fx.renderOrder = 7; fx.castShadow = fx.receiveShadow = false;
  fx.raycast = () => {};
  mesh.add(fx); mesh.userData.fx = fx;
  fx.userData.sync = () => { fx.instanceMatrix = mesh.instanceMatrix; fx.count = mesh.count; fx.visible = mesh.visible && U.uNight.value > 0.02; };
  return fx;
}
