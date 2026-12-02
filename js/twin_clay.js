// Clay look: white architectural massing model. Matte off-white buildings, light grey hillshaded ground with contours,
// slate water, grey road ribbons, sage clay trees, light grey sky, soft even light and ambient occlusion.
import * as THREE from 'three';

const BG = new THREE.Color(0.86, 0.87, 0.88).convertSRGBToLinear(), FOG = new THREE.Color(0.84, 0.85, 0.86).convertSRGBToLinear();

export async function setupClay(A, ui) {
  const { scene, renderer, look, sun, hemi, SU, WU, BU, TU, RU } = A;
  const U = [SU, WU, BU, TU, RU].filter(u => u && u.uClay);
  // neutral grey studio environment for reflections / ambient (look.js bakes a blue sky one)
  let env = null;
  const envTex = () => { if (env) return env; const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
    es.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.5, 0.5), side: THREE.BackSide })));
    es.add(new THREE.Mesh(new THREE.CircleGeometry(90, 32).rotateX(-Math.PI / 2).translate(0, -2, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.55, 0.55) })));
    env = pm.fromScene(es, 0.04).texture; pm.dispose(); return env; };
  const lookSky = () => scene.children.find(o => o.material && o.material.uniforms && o.material.uniforms.mieCoefficient);
  const clouds = () => { let c = null; A.world.traverse(o => { if (!c && o.isMesh && o.material && o.material.uniforms && o.material.uniforms.uDen) c = o; }); return c; };
  const ctxMesh = () => A.world.getObjectByName('context');
  const ctxMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(0.80, 0.80, 0.79), polygonOffset: true, polygonOffsetFactor: 6, polygonOffsetUnits: 6 });
  // clay light: soft white sun, strong white sky fill, neutral exposure (re-applied after every look.setHour)
  const light = () => { sun.color.setRGB(1, 0.98, 0.95); sun.intensity = 2.9;
    hemi.color.setRGB(1, 1, 1); hemi.groundColor.setRGB(0.5, 0.5, 0.48); hemi.intensity = 0.45; renderer.toneMappingExposure = 0.9;
    if (scene.fog) scene.fog.color.copy(FOG); scene.environment = envTex(); };
  let prev = null, envT = 0, on = false;

  return {
    on() {
      if (on) return; on = true;
      const sky = lookSky(), cl = clouds(), cm = ctxMesh();
      prev = { clay: U.map(u => u.uClay.value), dim: SU.uDimOut.value, bg: scene.background, env: scene.environment, hg: hemi.groundColor.clone(),
        sky, skyVis: sky && sky.visible, cl, clVis: cl && cl.visible, cm, cmMat: cm && cm.material, q: look.quality, setHour: look.setHour };
      for (const u of U) u.uClay.value = 1;
      SU.uDimOut.value = 0.12;                                       // land outside the district: barely dimmed
      if (sky) sky.visible = false; if (cl) cl.visible = false; if (cm) cm.material = ctxMat;
      scene.background = BG; look.setQuality('high');   // GTAO (ultra) crushes the clay ground under dense trees: AO comes from the shaders instead
      const sh = prev.setHour;
      look.setHour = h => { const r = sh(h); light(); clearTimeout(envT); envT = setTimeout(() => { if (on) scene.environment = envTex(); }, 200); return r; };
      look.setHour(look.state.hour);
      if (ui.legend) ui.legend.innerHTML = `<div style="font:12px/1.5 system-ui;color:#333">${[['#e6e4df', 'Buildings'], ['#dbdad6', 'Ground, contours 5 m / 25 m'], ['#a5afbb', 'Rivers and water'], ['#9a9a9a', 'Roads'], ['#acb8a1', 'Trees']]
        .map(([c, t]) => `<div><span style="display:inline-block;width:10px;height:10px;margin-right:6px;border-radius:2px;background:${c};border:1px solid #0002"></span>${t}</div>`).join('')}</div>`;
      if (ui.side) ui.side.innerHTML = `<p style="margin:0;font-size:12px;line-height:1.5">Clay model: every surface in one matte material, so form, height and terrain read without satellite colour. Flood water and alerts stay coloured on top.</p><div class="tw-note"><b>Sources and who did what.</b> Ground: FABDEM 30 m. Buildings: Google / Microsoft / OSM footprints; heights estimated by our build pipeline from building type and size (very few have measured heights). Trees: placed by our build pipeline inside ESA WorldCover tree cover and around homesteads; their sizes are illustrative, not measured. Roads and rivers: OpenStreetMap.</div>`;
      ui.status && ui.status('Clay model');
    },
    off() {
      if (!on) return; on = false; clearTimeout(envT);
      const p = prev; U.forEach((u, i) => u.uClay.value = p.clay[i]); SU.uDimOut.value = p.dim;
      if (p.sky) p.sky.visible = p.skyVis; if (p.cl) p.cl.visible = p.clVis; if (p.cm) p.cm.material = p.cmMat;
      look.setHour = p.setHour; look.setQuality(p.q);
      scene.background = p.bg; look.setHour(look.state.hour);          // rebakes look's sky environment, sun, hemi, fog, exposure
      scene.environment = p.env; hemi.groundColor.copy(p.hg);   // setHour does not touch the hemi ground colour
      if (ui.legend) ui.legend.innerHTML = ''; if (ui.side) ui.side.innerHTML = '';
    },
  };
}
