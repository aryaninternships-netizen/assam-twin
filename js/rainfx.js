// Falling rain: streaks in a box that follows the camera, density and opacity from the rain rate (mm/h) at the camera.
// Only drawn near the ground (camera < ~4 km above terrain); from higher up rain shows as clouds and the IMD map instead.
import * as THREE from 'three';

const N = 24000;

export function buildRainFX() {
  const seed = new Float32Array(N * 4);
  for (let k = 0; k < N * 4; k++) seed[k] = Math.random();
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -1, 0], 3));   // one streak: top -> bottom
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  g.instanceCount = 0;
  const U = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: 400 }, uLen: { value: 7 }, uWind: { value: new THREE.Vector2(1.2, 0.8) }, uAlpha: { value: 0.5 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 aSeed; uniform float uTime; uniform vec3 uCam; uniform float uBox; uniform float uLen; uniform vec2 uWind; varying float vA;
      void main(){
        float sp = 8.0 + aSeed.w * 3.0;                                  // fall speed m/s
        vec3 p = (aSeed.xyz - 0.5) * uBox;
        p.y -= uTime * sp; p.xz += uWind * uTime;
        p = mod(p - uCam + 0.5 * uBox, uBox) - 0.5 * uBox + uCam;       // wrap the box around the camera
        p += position.y * uLen * normalize(vec3(-uWind.x, sp, -uWind.y));   // streak along the fall direction
        float d = length(p - uCam); vA = smoothstep(uBox * 0.5, uBox * 0.15, d) * smoothstep(1.0, 4.0, d);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float uAlpha; varying float vA; void main(){ gl_FragColor = vec4(0.78, 0.84, 0.92, uAlpha * vA); }`,
  });
  const mesh = new THREE.LineSegments(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false;
  // mmh = rain rate at the camera, hag = camera height above ground (world units)
  mesh.userData.update = (t, camera, mmh, hag) => {
    const on = mmh > 0.2 && hag < 4000;
    mesh.visible = on; if (!on) return;
    const k = Math.min(1, Math.sqrt(mmh / 25));                           // 25 mm/h and up = downpour
    g.instanceCount = Math.round(N * (0.15 + 0.85 * k));
    U.uTime.value = t; U.uCam.value.copy(camera.position);
    U.uBox.value = THREE.MathUtils.clamp(hag * 1.5, 120, 900);          // closer to the ground = smaller, denser box
    U.uLen.value = U.uBox.value / 60; U.uAlpha.value = (0.25 + 0.45 * k) * (1 - THREE.MathUtils.smoothstep(hag, 1500, 4000));
  };
  return mesh;
}
