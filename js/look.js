// Cinematic look for the district models: physical sky + time of day, sun colour/shadows, sky-baked reflections,
// atmospheric haze, and post-processing (GTAO ambient occlusion, bloom, SMAA) with quality presets.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const SKY = { turbidity: 3.2, rayleigh: 1.2, mieCoefficient: 0.003, mieDirectionalG: 0.8 };
const dimSky = m => { m.fragmentShader = m.fragmentShader.replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( retColor * 0.42, 1.0 );'); m.needsUpdate = true; };
const lerp = (a, b, t) => a + (b - a) * t, sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function setupLook({ renderer, scene, camera, sun, hemi, sunDir, oldSky, span, lat = 26.2 }) {
  // ---------------------------------------------------------------- physical sky
  const sky = new Sky(); sky.scale.setScalar(span * 4); sky.frustumCulled = false; sky.renderOrder = -10;
  Object.entries(SKY).forEach(([k, v]) => sky.material.uniforms[k].value = v);
  dimSky(sky.material); scene.add(sky); if (oldSky) oldSky.visible = false;
  const pm = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), envSky = new Sky(); envSky.scale.setScalar(1000);
  Object.entries(SKY).forEach(([k, v]) => envSky.material.uniforms[k].value = v);
  dimSky(envSky.material); envScene.add(envSky);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 32).rotateX(-Math.PI / 2).translate(0, -5, 0), new THREE.MeshBasicMaterial({ color: 0x3b4430 }));
  envScene.add(ground);
  let envRT = null, bakeT = null;
  const bakeEnv = () => { clearTimeout(bakeT); bakeT = setTimeout(() => { const old = envRT; envRT = pm.fromScene(envScene, 0.03); scene.environment = envRT.texture; if (old) old.dispose(); }, 120); };

  // ---------------------------------------------------------------- time of day (monsoon-season sun over Assam)
  const state = { hour: 15.5, doy: 172 };   // 21 June
  function sunVec(hour, doy) {
    const dec = THREE.MathUtils.degToRad(23.44 * Math.sin(2 * Math.PI * (284 + doy) / 365)), phi = THREE.MathUtils.degToRad(lat);
    const ha = THREE.MathUtils.degToRad(15 * (hour - 12 + 0.4));          // Assam ~ +0.4 h ahead of IST solar noon
    const el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
    const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));   // from north, clockwise
    return { el, v: new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)) };
  }
  const warm = new THREE.Color(1.0, 0.55, 0.28), noon = new THREE.Color(1.0, 0.95, 0.86), dusk = new THREE.Color(0.30, 0.36, 0.52);
  function setHour(h) {
    state.hour = h; const { el, v } = sunVec(h, state.doy), e = Math.sin(el);
    sunDir.copy(v.y > 0.02 ? v : new THREE.Vector3(v.x, 0.02, v.z).normalize());
    sky.material.uniforms.sunPosition.value.copy(v); envSky.material.uniforms.sunPosition.value.copy(v);
    const day = sstep(-0.04, 0.22, e), gold = 1 - sstep(0.05, 0.45, e);
    sun.color.copy(noon).lerp(warm, gold * day); sun.intensity = 2.7 * day * (1 - 0.7 * (state.overcast || 0));
    hemi.intensity = lerp(0.06, 0.38, sstep(-0.12, 0.35, e)); hemi.color.copy(new THREE.Color(0xdfeaff)).lerp(dusk, 1 - day);
    renderer.toneMappingExposure = lerp(0.42, 1.0, sstep(-0.12, 0.3, e)) * (1 - 0.3 * (state.overcast || 0));
    if (scene.fog) scene.fog.color.setRGB(lerp(0.05, 0.34, day) * lerp(1, 1.25, gold), lerp(0.06, 0.41, day) * lerp(1, 0.98, gold), lerp(0.09, 0.50, day) * lerp(1, 0.72, gold));   // humid blue-grey haze (linear)
    state.night = 1 - sstep(-0.06, 0.10, e);   // windows light up from late dusk
    bakeEnv(); return { el: THREE.MathUtils.radToDeg(el) };
  }

  // ---------------------------------------------------------------- post-processing
  const size = new THREE.Vector2(); renderer.getSize(size);
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 0 });
  const composer = new EffectComposer(renderer, rt);
  const rp = new RenderPass(scene, camera); composer.addPass(rp);
  const gtao = new GTAOPass(scene, camera, size.x, size.y);
  gtao.updateGtaoMaterial({ radius: 6.0, distanceExponent: 1.6, thickness: 4.0, scale: 1.1, samples: 12, screenSpaceRadius: false });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
  gtao.blendIntensity = 0.9; composer.addPass(gtao);
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.22, 0.55, 0.9); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const smaa = new SMAAPass(size.x * renderer.getPixelRatio(), size.y * renderer.getPixelRatio()); composer.addPass(smaa);
  let quality = 'high';
  function setQuality(q) { quality = q; gtao.enabled = q === 'ultra'; bloom.enabled = q !== 'low'; smaa.enabled = q !== 'low'; }
  setQuality('high');

  return {
    setHour, setQuality, get quality() { return quality; }, state,
    render() {
      sky.position.copy(camera.position);
      if (quality === 'low') renderer.render(scene, camera); else composer.render();
    },
    resize(w, h) { composer.setSize(w, h); const pr = renderer.getPixelRatio(); smaa.setSize(w * pr, h * pr); gtao.setSize(w * pr, h * pr); },
    setPixelRatio(pr) { renderer.setPixelRatio(pr); composer.setPixelRatio(pr); const s = new THREE.Vector2(); renderer.getSize(s); this.resize(s.x, s.y); },
  };
}

// panel UI: time-of-day slider with quick picks, quality presets
export function wireLook(box, look, { setSeason } = {}) {
  box.innerHTML = `
    <div class="row"><span>Time</span><input id="lkHour" type="range" min="4.5" max="19.5" step="0.1" value="15.5"><span id="lkHourV">15:30</span></div>
    <div class="tools"><button data-h="5.2">Dawn</button><button data-h="8">Morning</button><button data-h="12">Noon</button><button data-h="17.25">Golden</button><button data-h="18.3">Dusk</button></div>
    <div class="row"><span>Season</span><select id="lkS"><option value="0">Monsoon (green paddy)</option><option value="1">Harvest (golden, Nov)</option><option value="2">Dry season (fallow, Feb)</option></select><span></span></div>
    <div class="row"><span>Quality</span><select id="lkQ"><option value="low">Low (fastest)</option><option value="high" selected>High</option><option value="ultra">Ultra (ambient occlusion)</option></select><span></span></div>`;
  const $ = s => box.querySelector(s), fmt = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}`;
  const set = h => { $('#lkHour').value = h; $('#lkHourV').textContent = fmt(+h); look.setHour(+h); };
  $('#lkHour').oninput = e => set(+e.target.value);
  box.querySelectorAll('[data-h]').forEach(b => b.onclick = () => {   // smooth glide to the picked time
    const a = +$('#lkHour').value, z = +b.dataset.h, t0 = performance.now();
    const step = now => { const k = Math.min(1, (now - t0) / 1500), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; set(a + (z - a) * e); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step); });
  $('#lkQ').onchange = e => look.setQuality(e.target.value);
  const doy = { 0: 172, 1: 315, 2: 40 };
  $('#lkS').onchange = e => { const v = +e.target.value, a = setSeason ? 0 : v, t0 = performance.now(), from = look.state.season ?? 0;
    look.state.doy = doy[v]; look.setHour(+$('#lkHour').value);                     // sun path follows the season too
    const step = now => { const k = Math.min(1, (now - t0) / 1200); const cur = from + (v - from) * k; look.state.season = cur; setSeason && setSeason(cur); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step); };
  set(15.5);
}
