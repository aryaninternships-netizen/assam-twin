// Assam 3D district world v2: modelled surface, extruded buildings, instanced trees, roads/bridges, water, sky.
// Package format: ../CONTRACT.md. Works with v1 packages (fallbacks) and picks up v2 files when present.
import { loadAlerts, setupAlertsDistrict } from './alerts3d.js?v=12';
import { loadForecast, setupForecastDistrict } from './fcast.js?v=8';
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { FloodSim } from './sim.js?v=10';
import { Overlays, wireOverlay } from './overlay.js?v=8';
import { Clouds, wireClouds } from './clouds.js?v=6';
import { setupLook, wireLook } from './look.js?v=6';
import { buildAgents, wireAgents, FXU } from './agents.js?v=52';
import { setupPOV } from './pov.js?v=4';
import { setupFlyover } from './flyover.js?v=4';
import { setupRainEvent } from './rainevent.js?v=3';
import { buildRainFX } from './rainfx.js?v=1';
import { bin, json } from './util.js?v=8';
import { fetchPkg } from './gzfetch.js?v=3';
import { loadMaterialGrid, buildTerrain, loadSatellite, zAtArr, MAT_NAME } from './terrain.js?v=25';
import { buildBuildings, BU } from './buildings.js?v=31';
import { buildTrees, TU } from './trees.js?v=11';
import { buildRoads, RU } from './roads.js?v=13';

const $ = s => document.querySelector(s);
const qs = new URLSearchParams(location.search);
const slug = qs.get('d') || 'kamrup-metropolitan';
const base = `${window.DIST_BASE || 'districts/'}${slug}/`;   // DIST_BASE: the Hugging Face dataset when hosted
function status(t) { $('#status').textContent = t; const h = $('#handoff .cap'); if (h) h.textContent = `Opening ${$('#title').textContent === 'District' ? '' : $('#title').textContent + ' · '}${t}`; }
const nextFrame = () => new Promise(r => setTimeout(r, 0));

// ---------------------------------------------------------------------------------------------- load
status('loading package…');
const meta = await json(base + 'meta.json');
if (!meta) { status(`No package for "${slug}". Build it: python src/build_district.py`); throw new Error('no package'); }
const { nx, ny, res } = meta;
const W = nx * res, H = ny * res;
// v2 files are listed in meta (avoids 404 noise for packages that do not have them)
const v2files = (meta.v2 && meta.v2.files || []).join(' ');
const has = f => !qs.has('v1') && meta.version >= 2 && (v2files.includes(f) || !!meta[f.replace(/\W.*/, '')]);
meta._has = has;
// packed copies (meta.gz, src/gz_districts.py) cut a district from ~55 MB to ~25 MB on the first visit
const PK = meta.gz || null, pkg = (f, T) => fetchPkg(base, f, T, PK);
let [dem, lc, mask, layers, bld, bldp, trees, boundary] = await Promise.all([
  pkg('dem.f32', Float32Array), pkg('lc.u8', Uint8Array), pkg('mask.u8', Uint8Array),
  PK && PK.includes('layers.json') ? pkg('layers.json') : json(base + 'layers.json'), pkg('bld.bin', Float32Array), has('bldp.bin') ? pkg('bldp.bin', Float32Array) : null, pkg('trees.bin', Float32Array), json(base + 'boundary.json')]);
$('#title').textContent = meta.name || slug;

const zAt = (x, y) => zAtArr(dem, nx, ny, res, H, x, y);
const inside = (x, y) => { if (!mask) return true; const i = Math.floor(x / res), j = Math.floor((H - y) / res);
  return i >= 0 && j >= 0 && i < nx && j < ny && mask[j * nx + i] === 1; };
const cellOf = (x, y) => [Math.floor(x / res), Math.floor((H - y) / res)];
const toLonLat = (x, y) => { const [w, s] = meta.bbox; return [w + x / (111320 * Math.cos(meta.latc * Math.PI / 180)), s + y / 110574]; };

// ---------------------------------------------------------------------------------------------- renderer, sky, light
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: qs.has('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('#view').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const span = Math.max(W, H);
const HORIZON = new THREE.Color(0.76, 0.83, 0.91).convertSRGBToLinear(), ZENITH = new THREE.Color(0.34, 0.55, 0.82).convertSRGBToLinear();
const sunDir = new THREE.Vector3(-0.55, 0.72, 0.42).normalize();     // afternoon sun from the south-west
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { uH: { value: HORIZON }, uZ: { value: ZENITH }, uSun: { value: sunDir } },
  vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
  fragmentShader: `uniform vec3 uH; uniform vec3 uZ; uniform vec3 uSun; varying vec3 vD;
    void main(){ float y = max(vD.y, 0.0); vec3 c = mix(uH, uZ, pow(y, 0.55));
      c = mix(c, uH*0.85, smoothstep(0.0, -0.2, vD.y));
      float s = max(dot(normalize(vD), uSun), 0.0); c += vec3(1.0, 0.85, 0.6)*(pow(s, 600.0)*4.0 + pow(s, 8.0)*0.18);
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyMat); sky.frustumCulled = false; sky.renderOrder = -10;
scene.add(sky);
{ // image-based light from the sky (water reflections, soft blue ambient)
  const es = new THREE.Scene(); const s2 = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), skyMat.clone()); s2.material.uniforms.uSun = { value: sunDir }; es.add(s2);
  s2.material.vertexShader = 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 32).rotateX(-Math.PI / 2).translate(0, -2, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.30, 0.33, 0.24) }));
  es.add(ground);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(es, 0.02).texture; pm.dispose();
}
scene.fog = new THREE.Fog(HORIZON.clone(), span, span * 3);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 5, span * 8);
let cxm = W / 2, cym = H / 2;
if (mask) { let sx = 0, sy = 0, n = 0; for (let j = 0; j < ny; j += 4) for (let i = 0; i < nx; i += 4) if (mask[j * nx + i]) { sx += i; sy += j; n++; }
  if (n) { cxm = (sx / n + 0.5) * res; cym = H - (sy / n + 0.5) * res; } }
camera.position.set(cxm, span * 0.5, -cym + span * 0.5);
const controls = new MapControls(camera, renderer.domElement);
controls.target.set(cxm, 0, -cym); controls.maxPolarAngle = Math.PI * 0.47;
controls.enableDamping = true; controls.dampingFactor = 0.075; controls.zoomToCursor = true; controls.zoomSpeed = 1.1; controls.update();
// arriving from the Assam map (?cam=lon,lat,ox,oy,oz,ex): start exactly where the overview camera was, same height scale
const CAM = (qs.get('cam') || '').split(',').map(Number);
if (CAM.length >= 5 && CAM.slice(0, 5).every(Number.isFinite)) {
  const [lon, lat, ox, oy, oz, ex] = CAM, e = Math.min(5, Math.max(1, ex || 1.5)); $('#exag').value = e;
  const x = (lon - meta.bbox[0]) * 111320 * Math.cos(meta.latc * Math.PI / 180), y = (lat - meta.bbox[1]) * 110574, z = zAt(x, y) * e;
  controls.target.set(x, z, -y); camera.position.set(x + ox, z + oy, -y + oz); camera.fov = 40; camera.updateProjectionMatrix(); controls.update();
}
const hemi = new THREE.HemisphereLight(0xdfeaff, 0x5a5a40, 0.35); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); scene.add(sun); scene.add(sun.target);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
const look = setupLook({ renderer, scene, camera, sun, hemi, sunDir, oldSky: sky, span, lat: meta.latc });

const world = new THREE.Group(); scene.add(world);      // scale.y = vertical exaggeration
const pos = (x, y, z) => new THREE.Vector3(x, z, -y);
const chunkM = 128 * res;

// ---------------------------------------------------------------------------------------------- terrain + surface
status('building material map…'); await nextFrame();
const matGrid = await loadMaterialGrid(base, meta, dem, lc, status);
status('building terrain…'); await nextFrame();
const ctx = { meta, dem, mask, lc, matGrid, W, H };
const T = await buildTerrain(ctx);
world.add(T.group); world.add(T.walls); world.add(T.water);
// neighbouring land beyond the box (ctx.*): the district sits in its surroundings, not in fog
if (!qs.has('noctx')) import('./context.js?v=3').then(m => m.buildContext({ base, meta, W, H })).then(g => { if (g) world.add(g); }).catch(e => console.warn('context ring', e));
for (const c of T.chunks) c.mesh.renderOrder = 1;   // draw buildings / trees first so early-z rejects hidden ground
const SU = T.material.userData.U, WU = T.water.userData.material.userData.U;
for (const U of [BU, TU, RU]) { U.uMask.value = ctx.maskTex; U.uWH.value.set(W, H); U.uGrid.value.set(nx, ny); U.uRes.value = res; }

// overlay drape: one shared material over every terrain chunk (wireOverlay drives drape.material / drape.visible)
const drapeMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
drapeMat.onBeforeCompile = sh => { sh.uniforms.uMask = { value: ctx.maskTex }; sh.uniforms.uCropD = SU.uCrop; sh.uniforms.uWH = SU.uWH; sh.uniforms.uGrid = SU.uGrid; sh.uniforms.uRes = SU.uRes;
  sh.vertexShader = 'varying vec3 vLoc;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position;');
  sh.fragmentShader = 'varying vec3 vLoc; uniform sampler2D uMask; uniform float uCropD; uniform vec2 uWH; uniform vec2 uGrid; uniform float uRes;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>',
    '#include <clipping_planes_fragment>\nif (uCropD > 0.5 && texelFetch(uMask, ivec2(clamp(floor(vec2(vLoc.x, uWH.y + vLoc.z)/uRes), vec2(0), uGrid-1.0)), 0).r == 0.0) discard;'); };
const ovDrape = new THREE.Group(); ovDrape.material = drapeMat; ovDrape.visible = false;
for (const c of T.chunks) { const m = new THREE.Mesh(c.geo, drapeMat); m.renderOrder = 3; ovDrape.add(m); }
world.add(ovDrape);
wireOverlay(new Overlays(meta, base, mask), ovDrape, $('#ovBox'));
loadForecast().then(FC => { window.__fcd = setupForecastDistrict({ FC, slug, meta, mask, world, zAt, box: $('#fcBox'), W, H }); });
loadAlerts().then(AL => setupAlertsDistrict({ AL, slug, world, chunks: T.chunks, box: $('#alBox') })).then(r => { window.__ald = r; });
wireLook($('#lkBox'), look, { setSeason: v => { SU.uSeason.value = v; } });
const CL = new Clouds({ bbox: meta.bbox, W, H, parent: world, maxPx: 1400 });
wireClouds($('#clBox'), CL);
SU.uSunDir.value = sunDir; WU.uSunDir.value = sunDir;
let satLoading = null;
async function setSurface(v) {
  SU.uMode.value = v === 'lc' ? 1 : v === 'sat' ? 2 : 0;
  if (v === 'sat' && !SU.uSat.value) {
    status('loading satellite drape…'); satLoading ||= loadSatellite(base, has('tex/'));
    const t = await satLoading; if (t) { SU.uSat.value = t; SU.uHasSat.value = 1; } status(statusLine());
  }
}

// ---------------------------------------------------------------------------------------------- lines, roads, rail, bridges
const lineGroup = (name) => { const g = new THREE.Group(); g.name = name; world.add(g); return g; };
function drape(p, lift, maxSeg = 60) {
  const out = [];
  for (let k = 0; k + 3 < p.length; k += 2) {
    const x0 = p[k], y0 = p[k + 1], x1 = p[k + 2], y1 = p[k + 3], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / maxSeg));
    for (let s = 0; s < n; s++) { const x = x0 + (x1 - x0) * s / n, y = y0 + (y1 - y0) * s / n; out.push(pos(x, y, zAt(x, y) + lift)); }
  }
  if (p.length >= 2) out.push(pos(p[p.length - 2], p[p.length - 1], zAt(p[p.length - 2], p[p.length - 1]) + lift));
  return out;
}
function linesMesh(list, colour, lift) {
  const v = []; for (const p of list) { const pts = drape(p, lift, 30); for (let k = 0; k + 1 < pts.length; k++) v.push(pts[k], pts[k + 1]); }
  return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity: 0.9 }));
}
const G_bound = lineGroup('boundary');
// district boundary: bright yellow screen-space line over a dark edge (outside land is dimmed in terrain.js uDimOut)
const boundMats = [];
if (boundary) for (const [px, col, op] of [[5, 0x000000, 0.55], [2.6, qs.has('deep') ? 0xf2efe6 : 0xffe14a, 1]]) {   // deep dive: warm white, its rivers already use yellow for the 2-year class
  const a = []; for (const r of boundary) { const pts = drape(r.concat(r.slice(0, 2)), 8, 30); for (let k = 0; k + 1 < pts.length; k++) a.push(pts[k].x, pts[k].y, pts[k].z, pts[k + 1].x, pts[k + 1].y, pts[k + 1].z); }
  const g = new LineSegmentsGeometry(); g.setPositions(a);
  const m = new LineMaterial({ color: col, linewidth: px, transparent: true, opacity: op, depthWrite: false }); m.resolution.set(innerWidth, innerHeight); boundMats.push(m);
  const l = new LineSegments2(g, m); l.renderOrder = 5; G_bound.add(l);
}
status('building roads and bridges…'); await nextFrame();
const R = layers ? buildRoads({ layers, zAt, res, W, H, chunkM, bldp: qs.has("nofit") ? null : bldp, isWater: (x, y) => { const [i, j] = cellOf(x, y); return i >= 0 && j >= 0 && i < nx && j < ny && ctx.wDem[j * nx + i] === 1; } }) : null;
const G_roads = lineGroup('roads'), G_rail = lineGroup('rail'), G_rivers = lineGroup('rivers'), G_dykes = lineGroup('dykes');
if (R) { G_roads.add(R.roads, R.minor, R.bridges); G_rail.add(R.rail); G_rivers.add(R.rivers); G_dykes.add(R.dykes); }

// ---------------------------------------------------------------------------------------------- buildings
status('extruding buildings…'); await nextFrame();
const G_bld = lineGroup('buildings');
const nb = bld ? bld.length / 6 : 0;
const zAtR = (x, y) => zAtArr(ctx.hr || dem, nx, ny, res, H, x, y);   // rendered surface (river beds carved)
const matOpenWater = (x, y) => matGrid.data[Math.min(matGrid.h - 1, Math.max(0, Math.floor((H - y) / matGrid.mresY))) * matGrid.w + Math.min(matGrid.w - 1, Math.max(0, Math.floor(x / matGrid.mres)))] === 1;
const BG = (bld || bldp) ? buildBuildings({ bld, bldp, zAt: zAtR, W, H, chunkM, onWater: matOpenWater, towns: ((layers && layers.names) || []).filter(n => n.c === 'city' || n.c === 'town') }) : null;
if (BG) G_bld.add(BG);

// ---------------------------------------------------------------------------------------------- trees
status('planting trees…'); await nextFrame();
const G_trees = lineGroup('trees');
const tStride = meta.tree_stride || (meta.version >= 2 && trees && trees.length % 4 === 0 && trees.length % 3 !== 0 ? 4 : 3);
let TG = null;
if (trees && trees.length) {
  // v1: no kinds in the file; homestead trees near buildings become areca palm / bamboo / broadleaf, some bamboo on slopes
  let near = null;
  if (tStride < 4 && bld) { near = new Uint8Array(nx * ny);
    for (let k = 0; k < nb; k++) { const [i, j] = cellOf(bld[k * 6], bld[k * 6 + 1]); if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < nx && b < ny) near[b * nx + a] = 1; } } }
  const kindOf = (x, y, h, k) => {
    const r = ((k * 2246822519) >>> 0) / 4294967296, [i, j] = cellOf(x, y), q = Math.min(ny - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i));
    if (near && near[q]) return r < 0.45 ? 1 : r < 0.75 ? 2 : 0;
    const sl = Math.hypot(zAt(x + 30, y) - zAt(x - 30, y), zAt(x, y + 30) - zAt(x, y - 30)) / 60;
    return sl > 0.14 && r < 0.18 ? 2 : r > 0.985 ? 3 : 0;
  };
  // canopy filler: jittered grid inside forest / park material cells, deterministic per tile
  const matAt = (x, y) => matGrid.data[Math.min(matGrid.h - 1, Math.max(0, Math.floor((H - y) / matGrid.mresY))) * matGrid.w + Math.min(matGrid.w - 1, Math.max(0, Math.floor(x / matGrid.mres)))];
  const filler = (x0, y0, size) => {
    const bl = [], ba = []; let seed = (Math.floor(x0) * 73856093 ^ Math.floor(y0) * 19349663) >>> 0;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const sp = 9;
    for (let y = y0 + sp / 2; y < y0 + size; y += sp) for (let x = x0 + sp / 2; x < x0 + size; x += sp) {
      const px = x + (rnd() - 0.5) * sp * 0.9, py = y + (rnd() - 0.5) * sp * 0.9, m = matAt(px, py), r = rnd(), h = 9 + rnd() * 12;
      if (m === 7 || (m === 8 && r < 0.4) || (m === 14 && r < 0.12) || (m === 6 && r < 0.3)) {
        const arr = m === 8 && r < 0.06 ? ba : bl; arr.push(px, zAtR(px, py) - 0.3, -py, m === 6 ? h * 0.55 : h); } }
    return [new Float32Array(bl), null, new Float32Array(ba)];
  };
  TG = buildTrees({ trees, stride: tStride, zAt: zAtR, W, H, kindOf, filler });
  G_trees.add(TG);
}

// ---------------------------------------------------------------------------------------------- labels + POIs
function sprite(text, colour, size = 13) {
  const cv = document.createElement('canvas'), x = cv.getContext('2d'); x.font = `600 ${size * 2}px system-ui`;
  const w = Math.ceil(x.measureText(text).width) + 16; cv.width = w; cv.height = size * 2 + 12;
  x.font = `600 ${size * 2}px system-ui`; x.lineWidth = 5; x.strokeStyle = 'rgba(0,0,0,.65)'; x.fillStyle = colour;
  x.strokeText(text, 8, size * 2); x.fillText(text, 8, size * 2);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, sizeAttenuation: false, toneMapped: false, fog: false }));
  s.scale.set(cv.width / innerHeight * 0.5, cv.height / innerHeight * 0.5, 1); s.center.set(0.5, 0); s.renderOrder = 10;
  s.userData.px = [cv.width * 0.25, cv.height * 0.25];
  return s;
}
const G_labels = lineGroup('labels'), G_pois = lineGroup('pois');
const POI = { hospital: ['✚', '#ff6b6b'], school: ['■', '#ffd166'], college: ['■', '#ffd166'], police: ['●', '#74c0fc'], fire: ['▲', '#ff922b'],
  shelter: ['⌂', '#63e6be'], govt: ['◆', '#e599f7'], worship: ['•', '#ced4da'], place_of_worship: ['•', '#ced4da'], fuel: ['•', '#adb5bd'], market: ['•', '#ffe066'], marketplace: ['•', '#ffe066'] };
if (layers) {
  const LOD = { city: 1e9, town: 30000, suburb: 7000, village: 9000, hill: 15000, water: 15000 };
  const PRI = { city: 0, town: 1, hill: 2, water: 2, suburb: 3, village: 4 }, seenN = [];
  const goodName = t => t && t !== 'null' && /[A-Za-z]/.test(t) && !/^[\d\s.,-]+$/.test(t);
  const key = t => t.toLowerCase().replace(/[^a-z]/g, '').replace(/aa/g, 'a');
  for (const n of layers.names || []) if (goodName(n.n) && inside(n.x, n.y)) {
    const kk = key(n.n); if (seenN.some(q => q[0] === kk && Math.hypot(q[1] - n.x, q[2] - n.y) < 600)) continue; seenN.push([kk, n.x, n.y]);
    const s = sprite(n.n, n.c === 'water' ? '#a5d8ff' : n.c === 'hill' ? '#e9d8a6' : '#fff', n.c === 'city' ? 16 : n.c === 'town' ? 13 : 10);
    s.position.copy(pos(n.x, n.y, zAt(n.x, n.y) + 15)); s.userData.lod = LOD[n.c] || 9000; s.userData.pri = PRI[n.c] ?? 4; G_labels.add(s);
  }
  for (const p of layers.pois || []) { if (!inside(p.x, p.y)) continue; const [g, c] = POI[p.c] || ['•', '#fff'];
    const s = sprite(g, c, 9); s.userData = { ...p, px: s.userData.px, pri: 7, lod: p.c === 'hospital' ? 9000 : 5000 }; s.position.copy(pos(p.x, p.y, zAt(p.x, p.y) + 15)); G_pois.add(s); }
  // road names (v2 layers carry n): one label per name per ~2.5 km on major roads, close range only
  const MAJOR = { motorway: 1, trunk: 1, primary: 1, secondary: 1, tertiary: 1 }, placed = {};
  for (const r of layers.roads || []) { if (!r.n || !MAJOR[r.c]) continue; const p = r.p; let L = 0; for (let k = 0; k + 3 < p.length; k += 2) L += Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]);
    if (L < 150) continue; let x = p[0], y = p[1];
    for (let k = 0, a = 0; k + 3 < p.length; k += 2) { const d = Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]);
      if (a + d >= L / 2) { const t = (L / 2 - a) / (d || 1); x = p[k] + (p[k + 2] - p[k]) * t; y = p[k + 1] + (p[k + 3] - p[k + 1]) * t; break; } a += d; }
    if (!inside(x, y)) continue;
    if ((placed[r.n] ||= []).some(q => Math.hypot(q[0] - x, q[1] - y) < 2500)) continue; placed[r.n].push([x, y]);
    const s = sprite(r.n, '#ffe8b0', 9); s.position.copy(pos(x, y, zAt(x, y) + 12)); s.userData.lod = 3000; s.userData.pri = 5; G_labels.add(s); }
}

// ---------------------------------------------------------------------------------------------- flood engine
const sim = new FloodSim(renderer, meta, dem, lc, mask, layers && layers.dykes ? layers.dykes.map(d => d.p) : null, 4,   // embankments in the bed,
  layers && layers.waterways ? layers.waterways.map(w => w.p) : null,                                                           // channels pass through them (sluices)
  layers && layers.waterways && layers.waterways.some(w => /brahmaputra/i.test(w.n || '')) ? layers.waterways.filter(w => /brahmaputra/i.test(w.n || '')).map(w => w.p) : null);   // river rise on the main stem only
const waterMat = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, transparent: true, depthWrite: false,
  uniforms: { uState: { value: sim.stateTex }, uStatic: { value: sim.staticTex }, uSimUV: sim.uvU, uShowPerm: { value: 0 }, uMaxMode: { value: 0 }, uCrop: { value: 1 }, uMud: { value: 0 }, uTime: { value: 0 } },
  vertexShader: `uniform sampler2D uState; uniform sampler2D uStatic; uniform vec4 uSimUV; out float vH; out float vPerm; out float vIn; out vec3 vW;
    void main(){ vec2 su = vec2(uv.x*uSimUV.x, uSimUV.w + uv.y*uSimUV.y); vec4 s = texture(uState, su); vec4 z = texture(uStatic, su);
      vH = s.r; vPerm = z.b; vIn = z.a; vec3 p = position; p.y = z.r + s.r + 0.3;
      vW = (modelMatrix * vec4(p, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
  fragmentShader: `uniform float uShowPerm; uniform float uCrop; uniform float uMud; uniform float uTime; in float vH; in float vPerm; in float vIn; in vec3 vW; out vec4 o;
    void main(){ if ((uCrop > 0.5 && vIn < 0.5) || vH < 0.05 || (vPerm > 0.5 && vH < 0.2 && uShowPerm < 0.5)) discard;
      float t = clamp(vH/4.0, 0.0, 1.0);
      vec3 c = mix(vec3(0.55,0.80,0.95), vec3(0.04,0.22,0.55), t);
      c = mix(c, mix(vec3(0.42,0.34,0.21), vec3(0.27,0.21,0.12), t), uMud);   // silt-laden flood water (Brahmaputra floods run brown)
      // moving ripples + sky sheen at grazing angles: reads as water, not wet sand
      vec2 q = vW.xz; float rp = sin(q.x*0.21 + uTime*1.3)*sin(q.y*0.17 - uTime*1.1) + 0.6*sin((q.x + q.y)*0.47 + uTime*2.1);
      float fres = pow(1.0 - clamp(normalize(cameraPosition - vW).y, 0.0, 1.0), 3.0);
      c = mix(c, vec3(0.62,0.68,0.74), uMud*(0.05 + 0.28*fres)) * (1.0 + 0.05*rp*uMud);
      c = mix(c, pow(c, vec3(2.2)), uMud);   // the flood colours above are sRGB; the output pass expects linear
      o = vec4(c, mix(mix(0.55, 0.85, t), mix(0.86, 0.97, t), uMud)); }`,   // silty water is nearly opaque
});
const sstep = Math.max(1, Math.ceil(Math.max(nx, ny) / 1024)), mx = Math.floor((nx - 1) / sstep) + 1, my = Math.floor((ny - 1) / sstep) + 1;
const wg = new THREE.PlaneGeometry(W, H, mx - 1, my - 1).rotateX(-Math.PI / 2).translate(W / 2, 0, -H / 2);
const waterMesh = new THREE.Mesh(wg, waterMat); waterMesh.frustumCulled = false; waterMesh.visible = false; waterMesh.renderOrder = 4; world.add(waterMesh);
// wet buildings are tinted in the building shader from the sim depth texture
Object.assign(BU, { uState: { value: sim.stateTex }, uSimOn: { value: 0 } }); BU.uSimUV = sim.uvU;

const simUI = { run: false, speed: 4, tool: null };
// solver steps per frame follow the frame time, not just the slider: the slider is the ceiling
let stepBudget = 4;
function simSteps() {
  const n = Math.min(ft.length, 20); let a = 0; for (let k = ft.length - n; k < ft.length; k++) a += ft[k]; a /= Math.max(n, 1);
  // events trade frame rate for days per second: hold >= ~16 fps instead of ~35
  const [hi, lo] = EV.active ? [62, 48] : [28, 20];
  if (a > hi && stepBudget > 1) stepBudget--; else if (a < lo && stepBudget < simUI.speed) stepBudget++;
  return stepBudget = Math.min(stepBudget, simUI.speed);
}
let sources = [], srcMarks = new THREE.Group(); world.add(srcMarks);
let drive = null;
function applyDrive() {
  if (!drive) return;
  const th = sim.t / 3600, at = ser => { if (!ser || !ser.length) return null;
    if (th <= ser[0][0]) return ser[0][1]; for (let k = 1; k < ser.length; k++) if (th <= ser[k][0]) {
      const [t0, v0] = ser[k - 1], [t1, v1] = ser[k]; return v0 + (v1 - v0) * (th - t0) / (t1 - t0); } return ser[ser.length - 1][1]; };
  const r = at(drive.rain_mm_h); if (r != null) { sim.rainMmH = r; $('#rain').value = r; $('#rainV').textContent = r.toFixed(0); }
  const rr = at(drive.river_rise_m); if (rr != null) { sim.rise = rr; $('#rise').value = rr; $('#riseV').textContent = rr.toFixed(1); }
  if (drive.inflows) sim.setSources(sources.concat(drive.inflows.map(f => ({ ...f, q: at(f.q_m3s) || 0 }))));
}
function markSource(x, y, colour) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 400, 12), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.7 }));
  m.position.copy(pos(x, y, zAt(x, y) + 200)); srcMarks.add(m);
}
let popGrid = null, AG = null;
pkg('pop.f32', Float32Array).then(async a => { if (a && a.length === nx * ny) popGrid = a;   // MoHFW 2025-scaled
  // traffic + people from data (Census 2011 vehicle ownership, MoHFW population)
  try { const vj = await json('overview/vehicles_districts.json'), veh = vj && vj.districts[slug];
    const vv = await json('overview/vahan_districts.json'), vahan = vv && vv.districts[slug];
    AG = buildAgents({ layers, zAt: zAtR, pop: popGrid, nx, ny, res, H, veh, vahan, popTotal: (meta.counts || {}).population_in_district, U: { uNight: BU.uNight, uTime: TU.uTime }, inside });
    if (AG) { world.add(AG.group); AG.state.ex = world.scale.y;
      wireAgents($('#agBox'), AG, veh, vahan ? `Vehicles: Vahan (MoRTH) registrations 2011-2026 at ${slug === 'kamrup-metropolitan' ? 'the Guwahati RTO (it also registers vehicles from outside the district, so this is high)' : 'this district\'s RTO (districts formed after 2016 share history with the parent RTO, split by 2023-25 registrations)'}, taken as the fleet still on the road: ${vahan.per_1000_people} motor vehicles per 1,000 people (${vahan.two_wheeler.toLocaleString()} two-wheelers, ${vahan.car.toLocaleString()} cars/jeeps/taxis, ${vahan.three_wheeler.toLocaleString()} three-wheelers, ${(vahan.bus + vahan.goods).toLocaleString()} buses/goods vehicles). Bicycles from Census 2011 (${veh ? veh.pct_bicycle : '-'}% of households; not registered). Traffic mix weights commercial vehicles up. Illustrative, not live traffic.` : `Vehicles: Census 2011 household ownership in ${veh ? veh.census_district : 'Assam'} (cars ${veh ? veh.pct_car : '-'}%, two-wheelers ${veh ? veh.pct_two_wheeler : '-'}%, bicycles ${veh ? veh.pct_bicycle : '-'}% of households, table HL-12) × road type × people living along the road. People: MoHFW 2025 population grid. Illustrative, not live traffic.`); }
  } catch (e) { console.warn('agents failed', e); }
}).catch(() => {});
function impact() {
  const { h } = sim.read();
  let wet = 0, deep = 0, dmax = 0, ppl = 0, pplDeep = 0;
  if (popGrid) for (let k = 0; k < h.length; k++) if ((!mask || mask[k]) && h[k] > 0.3) { ppl += popGrid[k]; if (h[k] > 1.5) pplDeep += popGrid[k]; }
  for (let k = 0; k < h.length; k++) if ((!mask || mask[k]) && (!lc || lc[k] !== 80)) {
    if (h[k] > 0.3) wet++; if (h[k] > 1.5) deep++; if (h[k] > dmax) dmax = h[k]; }
  let bw = 0;
  for (let k = 0; k < nb; k++) { if (!inside(bld[k * 6], bld[k * 6 + 1])) continue; const [i, j] = cellOf(bld[k * 6], bld[k * 6 + 1]); if ((h[j * nx + i] || 0) > 0.3) bw++; }
  let rw = 0;
  for (const r of (layers && layers.roads) || []) for (let k = 0; k + 3 < r.p.length; k += 2) {
    const x = (r.p[k] + r.p[k + 2]) / 2, y = (r.p[k + 1] + r.p[k + 3]) / 2, [i, j] = cellOf(x, y);
    if ((h[j * nx + i] || 0) > 0.3) rw += Math.hypot(r.p[k + 2] - r.p[k], r.p[k + 3] - r.p[k + 1]);
  }
  let pw = 0; for (const p of (layers && layers.pois) || []) { const [i, j] = cellOf(p.x, p.y); if ((h[j * nx + i] || 0) > 0.3) pw++; }
  const km2 = res * res / 1e6;
  $('#stats').innerHTML = `
    ${popGrid ? `<b>People affected</b> ${Math.round(ppl).toLocaleString()} <span>(${Math.round(pplDeep).toLocaleString()} where deeper than 1.5 m · MoHFW 2025)</span><br>` : ''}
    <b>Land under water</b> ${(wet * km2).toFixed(1)} km² <span>(${(deep * km2).toFixed(1)} km² deeper than 1.5 m)</span><br>
    <b>Deepest on land</b> ${dmax.toFixed(1)} m<br>
    <b>Buildings wet</b> ${bw.toLocaleString()} of ${nb.toLocaleString()}<br>
    <b>Roads under water</b> ${(rw / 1000).toFixed(1)} km<br>
    <b>Facilities wet</b> ${pw} of ${((layers && layers.pois) || []).length}`;
}

// ---------------------------------------------------------------------------------------------- picking (ray march on DEM)
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(ev) {
  const rc = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const o = ray.ray.origin, d = ray.ray.direction, ex = world.scale.y;
  const stepLen = Math.max(1, camera.position.distanceTo(controls.target) / 4000);
  let st = stepLen;
  for (let t = 0; t < span * 4; t += st) {
    const x = o.x + d.x * t, y = -(o.z + d.z * t), z = (o.y + d.y * t) / ex;
    st = Math.max(stepLen, Math.min(res * 0.5, (z - (x >= 0 && y >= 0 && x <= W && y <= H ? zAt(x, y) : 0)) * 0.5 * ex));
    if (x < 0 || y < 0 || x > W || y > H) continue;
    if (z <= zAt(x, y)) return [x, y];
  }
  return null;
}
renderer.domElement.addEventListener('pointerdown', e => { renderer.domElement._down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  const dn = renderer.domElement._down; if (!dn || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 4) return;
  const p = pick(e); if (!p) return;
  const [x, y] = p, [i, j] = cellOf(x, y), [lon, lat] = toLonLat(x, y);
  const k = j * nx + i;
  if (simUI.tool === 'inflow') {
    const q = parseFloat(prompt('Inflow at this point (m³/s)?', '2000')); if (!(q > 0)) return;
    sources.push({ i, j, q, lon, lat }); sim.setSources(sources); markSource(x, y, 0x1e90ff); renderSources();
  } else if (simUI.tool === 'breach') {
    sim.breach(i, j, Math.max(1, Math.round(60 / res)), 6); markSource(x, y, 0xff6b00);
  }
  const mi = Math.min(matGrid.w - 1, Math.floor(x / matGrid.mres)), mj = Math.min(matGrid.h - 1, Math.floor((H - y) / matGrid.mresY));
  $('#probe').textContent = `${lat.toFixed(5)}°N ${lon.toFixed(5)}°E · ground ${dem[k].toFixed(1)} m · ${MAT_NAME[matGrid.data[mj * matGrid.w + mi]] || '-'}`;
});
function renderSources() {
  $('#srcList').innerHTML = sources.map((s, k) => `<div>${s.lat.toFixed(3)}, ${s.lon.toFixed(3)} · ${s.q} m³/s <a data-k="${k}">✕</a></div>`).join('');
  $('#srcList').querySelectorAll('a').forEach(a => a.onclick = () => { sources.splice(+a.dataset.k, 1); srcMarks.remove(srcMarks.children[+a.dataset.k]); sim.setSources(sources); renderSources(); });
}

// ---------------------------------------------------------------------------------------------- UI wiring
const groups = { water: T.water, bld: G_bld, trees: G_trees, roads: G_roads, rail: G_rail, rivers: G_rivers, dykes: G_dykes, labels: G_labels, pois: G_pois, bound: G_bound };
for (const [k, g] of Object.entries(groups)) { const cb = $(`#ly_${k}`); if (cb) { g.visible = cb.checked; cb.onchange = () => g.visible = cb.checked; } }
$('#surf').onchange = e => setSurface(e.target.value);
// off = the neighbours' land stays, but their houses, trees and streets only near the camera (they cost frames far off and read as texture there)
const setCrop = on => { for (const U of [SU, WU]) U.uCrop.value = on ? 1 : 0; for (const U of [BU, TU, RU]) U.uCrop.value = on ? 1 : 0.3; T.walls.visible = on; waterMat.uniforms.uCrop.value = on ? 1 : 0; };
$('#crop').onchange = e => setCrop(e.target.checked); setCrop($('#crop').checked);
const setExag = v => { world.scale.y = v; if (AG) AG.state.ex = v; for (const U of [SU, BU, TU]) U.uExag.value = v; $('#exagV').textContent = v.toFixed(1) + '×'; };
$('#exag').oninput = e => setExag(+e.target.value);
setExag(+$('#exag').value);
$('#contours').onchange = e => SU.uContours.value = e.target.checked ? 1 : 0;
$('#shadows').onchange = e => { sun.castShadow = e.target.checked; };
$('#rain').oninput = e => { sim.rainMmH = manualRain = +e.target.value; $('#rainV').textContent = e.target.value; };
$('#loss').oninput = e => { sim.lossMmH = +e.target.value; $('#lossV').textContent = e.target.value; };
$('#rise').oninput = e => { sim.rise = +e.target.value; $('#riseV').textContent = (+e.target.value).toFixed(1); };
$('#speed').oninput = e => { simUI.speed = +e.target.value; $('#speedV').textContent = e.target.value; };
const startRun = () => { if (!simUI.run) $('#play').click(); };
const stopRun = () => { if (simUI.run) $('#play').click(); };
$('#play').onclick = () => { simUI.run = !simUI.run; $('#play').textContent = simUI.run ? '❚❚ Pause' : '▶ Run'; if (simUI.run) { waterMesh.visible = true; BU.uSimOn.value = 1; } };
$('#reset').onclick = () => { sim.reset(); impact(); };
for (const t of ['inflow', 'breach', 'probe']) $(`#tool_${t}`).onclick = () => {
  simUI.tool = simUI.tool === t ? null : t; document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', b.id === `tool_${simUI.tool}`)); };
$('#dataFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    drive = JSON.parse(await f.text());
    for (const fl of drive.inflows || []) {
      const x = (fl.lon - meta.bbox[0]) * 111320 * Math.cos(meta.latc * Math.PI / 180), y = (fl.lat - meta.bbox[1]) * 110574;
      [fl.i, fl.j] = cellOf(x, y); markSource(x, y, 0x00c2a8);
    }
    $('#dataInfo').textContent = `loaded ${f.name}: ${(drive.inflows || []).length} inflows, rain ${drive.rain_mm_h ? 'yes' : 'no'}, river rise ${drive.river_rise_m ? 'yes' : 'no'}`;
    sim.reset();
  } catch (err) { $('#dataInfo').textContent = 'bad file: ' + err.message; }
};

// rain event (IMD daily rain drives the solver) + falling rain near the camera
let manualRain = 0;
const EV = await setupRainEvent({ sim, meta, slug, $, startRun, stopRun,
  onGrid: () => { waterMat.uniforms.uStatic.value = sim.staticTex; BU.uState.value = waterMat.uniforms.uState.value = sim.stateTex; impact(); },
  });
$('#evPlay')?.addEventListener('click', () => { simUI.speed = 40; $('#speed').value = 40; $('#speedV').textContent = 40; });
const RFX = buildRainFX(); scene.add(RFX);
let overcast = 0;

// ---------------------------------------------------------------------------------------------- frame loop
const fmtT = s => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return `${Math.floor(h / 24)}d ${h % 24}h ${String(m).padStart(2, '0')}m`; };
let lastRead = 0, frame = 0; const tmpV = new THREE.Vector3();
const places = [];
for (const n of (layers && layers.names) || []) if (n.n && n.n !== 'null' && inside(n.x, n.y)) places.push({ n: n.n, x: n.x, y: n.y, kind: n.c });
for (const p of (layers && layers.pois) || []) if (p.n && inside(p.x, p.y)) places.push({ n: p.n, x: p.x, y: p.y, kind: p.c.replace(/_/g, ' '), close: true });
const seen = new Set(); for (let k = places.length - 1; k >= 0; k--) { const key = places[k].n.toLowerCase(); if (seen.has(key)) places.splice(k, 1); else seen.add(key); }
const s0 = camera.position.clone().sub(controls.target);
// walk-mode spawn: nearest dry 30 m cell with no building centre in it or its neighbours
let occ = null;
function openGround(x, y) {
  if (!occ) { occ = new Uint8Array(nx * ny);
    for (let k = 0; k < nb; k++) { const [i, j] = cellOf(bld[k * 6], bld[k * 6 + 1]); for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < nx && b < ny) occ[b * nx + a] = 1; } } }
  const [i0, j0] = cellOf(x, y);
  for (let r = 0; r < 40; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const i = i0 + di, j = j0 + dj;
    if (i < 0 || j < 0 || i >= nx || j >= ny) continue; const k = j * nx + i;
    if (!occ[k] && !(ctx.wDem && ctx.wDem[k])) return [(i + 0.5) * res, H - (j + 0.5) * res]; }
  return [x, y];
}
const home = { target: controls.target.clone(), d: s0.length(), tilt: THREE.MathUtils.radToDeg(Math.acos(s0.y / s0.length())), head: 0 };
const povTick = setupPOV({ camera, controls, world, zAt, pos, W, H, places, slug, $, openGround, home });
const flyTick = setupFlyover({ camera, controls, world, zAt, W, H, span, places, waterways: layers && layers.waterways, roads: layers && layers.roads, home, inside, $, name: meta.name || slug });

const ft = []; let lastNow = performance.now();
window.__fps = () => { const a = ft.slice(-120); return a.length ? +(1000 / (a.reduce((x, y) => x + y, 0) / a.length)).toFixed(1) : 0; };
const t0 = performance.now();
function updateView(force) {
  const ex = world.scale.y;
  // camera-dependent: clip planes, haze, sun shadow box, terrain LOD, trees
  const camGround = zAt(Math.min(Math.max(camera.position.x, 0), W), Math.min(Math.max(-camera.position.z, 0), H)) * ex;
  const hag = Math.max(1, camera.position.y - camGround), dT = camera.position.distanceTo(controls.target);
  // near the ground, labels stop showing through buildings (from high up they stay on top so they can be read)
  { const low = hag < 150; if (low !== updateView.low) { updateView.low = low; for (const g of [G_labels, G_pois]) for (const s of g.children) s.material.depthTest = low; } }
  camera.near = Math.min(Math.max(hag * 0.25, 0.3), 1500, dT * 0.3); camera.far = Math.max(dT * 10, span * 2.5); camera.updateProjectionMatrix();
  scene.fog.near = dT * 1.1 + 1500; scene.fog.far = dT * 4.5 + span * 0.6;
  sky.position.copy(camera.position); sky.scale.setScalar(camera.far * 0.9);
  const S = Math.min(Math.max(dT * 0.75, 200), 4000);
  sun.target.position.copy(controls.target); sun.position.copy(controls.target).addScaledVector(sunDir, 8000);
  const sc = sun.shadow.camera; if (sc.right !== S) { sc.left = -S; sc.right = S; sc.top = S; sc.bottom = -S; sc.near = 10; sc.far = 16000; sc.updateProjectionMatrix(); }
  sun.shadow.normalBias = 0.3 + S / 1500;
  for (const c of T.chunks) {
    const d = Math.hypot(c.centre.x - camera.position.x, c.centre.y * ex - camera.position.y, c.centre.z - camera.position.z) - c.r * 0.7;
    const l = d < 6000 ? 0 : d < 18000 ? 1 : d < 35000 ? 2 : 3; if (l !== c.lod) { c.lod = l; c.geo.setIndex(c.lods[l]); }
  }
  if (TG && G_trees.visible) TG.userData.update(camera, ex, force);
  if (BG) BG.userData.lod(camera, ex);
  if (R && R.lod) R.lod(camera, ex);
  // shadows only near the ground; far views skip the shadow pass (one cleared map, then frozen)
  const wantSh = sun.castShadow && dT < 7000 && (look.state.night || 0) < 0.5;   // no sun shadows after dark
  if (wantSh !== sun.shadow.autoUpdate) { sun.shadow.autoUpdate = wantSh; if (!wantSh) { sc.near = 1e6; sc.far = 1e6 + 1; sc.updateProjectionMatrix(); sun.shadow.needsUpdate = true; } else { sc.right = -1; } }
}
let hoF = 0, hoOK = 0, hoT = 0;   // hand-off from the overview: fade the kept frame once the model runs smoothly (12 quick frames in a row, or 5 s)
renderer.setAnimationLoop(now => {
  if (hoF >= 0) { const dtF = now - (hoT || now); hoT = now; hoOK = dtF > 0 && dtF < 24 ? hoOK + 1 : 0; ++hoF;
    if (hoOK >= 12 || hoF > 300) { hoF = -1; const h = $('#handoff'); if (h) { h.classList.add('out'); setTimeout(() => h.remove(), 1400); } } }
  ft.push(now - lastNow); lastNow = now; if (ft.length > 240) ft.shift();
  if (simUI.run) {
    applyDrive(); EV.tick(); sim.step(simSteps()); waterMat.uniforms.uState.value = sim.stateTex; BU.uState.value = sim.stateTex;
    if (now - lastRead > 3000 || sim.sinceRead > 600) { impact(); lastRead = now; }
  }
  $('#clock').textContent = `sim time ${fmtT(sim.t)} · step ${sim.dt().toFixed(1)} s` + (simUI.run && stepBudget < simUI.speed ? ` · speed held at ${stepBudget} (frame budget)` : '');
  if (!flyTick(now)) { povTick(now); if (controls.enabled) controls.update(); }
  updateView();
  const tSec = (now - t0) / 1000;
  if (AG) { const dtA = Math.min(0.1, (now - (AG.last || now)) / 1000); AG.last = now; AG.update(dtA, controls.target.x, -controls.target.z, camera.position.distanceTo(controls.target), camera); }
  { const cx = camera.position.x, cy = -camera.position.z, inB = cx >= 0 && cy >= 0 && cx <= W && cy <= H;
    const mmh = EV.rateAt(cx, cy, simUI.run ? manualRain : 0) * (EV.active || simUI.run ? 1 : 0);
    const hag = camera.position.y - (inB ? zAt(cx, cy) * world.scale.y : 0);
    RFX.userData.update(tSec, camera, inB ? mmh : 0, hag);
    const oc = Math.min(1, mmh / 6); if (Math.abs(oc - overcast) > 0.02) { overcast += (oc - overcast) * 0.05; look.state.overcast = overcast; look.setHour(look.state.hour); } }
  WU.uTime.value = tSec; waterMat.uniforms.uTime.value = tSec; TU.uTime.value = tSec; BU.uNight.value = look.state.night || 0; FXU.uWet.value = Math.min(1, Math.max(0, 1 - (look.state.season ?? 0)) * 0.55 + (look.state.overcast || 0) * 0.6);   // monsoon / rain: wet-road lamp streaks
  // clouds drift with the monsoon wind (from the south-west), time-lapse x20; ground shadows follow
  CL.U.uDrift.value.set(tSec * 4.0 * 20 * 0.8, tSec * 4.0 * 20 * 0.6); SU.uDrift.value.copy(CL.U.uDrift.value);
  const clOn = CL.mesh.visible && !!CL.U.uDen.value; SU.uCloudOn.value = clOn ? 1 : 0;
  if (clOn) { SU.uCloud.value = CL.U.uDen.value; SU.uCloudBase.value = CL.U.uBase.value; }
  if ((++frame & 7) === 1) declutter();
  look.render();
  adaptRes(now);
});
// dynamic resolution: the scene is fill-rate bound, so trade pixel ratio (1.0 to 1.5) for >= 60 fps
const PR_MAX = Math.min(devicePixelRatio, 1.5); let prN = 0, prT = 0, prDrop = -1e9;
function adaptRes(now) {
  if (!prT) { prT = now; return; } prN++;
  if (now - prT < 2000) return;
  const f = prN * 1000 / (now - prT), pr = renderer.getPixelRatio(); prN = 0; prT = now;
  if (document.hidden) return;
  const prMin = camera.position.distanceTo(controls.target) > 8000 ? 0.8 : 1.0;   // wide views may go a little soft to hold 60
  if (f < 57 && pr > prMin) { look.setPixelRatio(Math.max(prMin, pr - (pr > 1.0 ? 0.25 : 0.1))); prDrop = now; }
  else if (pr < 1.0 && prMin >= 1.0) look.setPixelRatio(1.0);
  else if (f > 72 && pr < PR_MAX && now - prDrop > 30000) look.setPixelRatio(Math.min(PR_MAX, pr + 0.25));
}
function declutter() {
  const cand = [];
  for (const g of [G_labels, G_pois]) { if (!g.visible) continue; for (const s of g.children) {
    tmpV.copy(s.position); tmpV.y *= world.scale.y; const d = tmpV.distanceTo(camera.position); s.visible = false;
    if (d >= s.userData.lod) continue; tmpV.project(camera); if (tmpV.z > 1 || Math.abs(tmpV.x) > 1.1 || Math.abs(tmpV.y) > 1.1) continue;
    cand.push([s, (tmpV.x + 1) * innerWidth / 2, (1 - tmpV.y) * innerHeight / 2, (s.userData.pri ?? 6) * 1e6 + d]); } }
  cand.sort((a, b) => a[3] - b[3]);
  const boxes = []; let pois = 0;
  for (const [s, x, y] of cand) { const [w, h] = s.userData.px || [40, 14];
    const b = [x - w / 2 - 3, y - h - 3, x + w / 2 + 3, y + 3];
    if (boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue;
    if (s.userData.pri === 7 && ++pois > 60) continue;
    boxes.push(b); s.visible = true; }
}
const onResize = () => { if (!innerWidth || !innerHeight) return; for (const m of boundMats) m.resolution.set(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); look.resize(innerWidth, innerHeight); };
addEventListener('resize', onResize); document.addEventListener('visibilitychange', onResize);
const statusLine = () => `${nx}×${ny} cells @ ${res} m · surface: ${matGrid.source} · ${(BG ? BG.userData.count : 0).toLocaleString()} buildings (${BG ? BG.userData.source : '-'}) · ${(TG ? TG.userData.total : 0).toLocaleString()} trees · ${((layers && layers.roads) || []).length.toLocaleString()} roads, ${R ? R.bridges.userData.count : 0} bridges`;
status(statusLine());
window.__app = { updateView, sim, meta, impact, T, BG, TG, R, renderer, camera, controls, scene, world, matGrid, zAt, waterMat, waterMesh, readyMs: performance.now(), get AG() { return AG; }, get popGrid() { return popGrid; },
  // twin.js (analysis looks) reads these
  slug, base, pkg, dem, lc, mask, layers, bld, bldp, nx, ny, res, W, H, SU, WU, BU, TU, RU, look, sky, skyMat, sun, hemi, sunDir, pick, toLonLat, inside, zAtR,
  groups: { bld: G_bld, trees: G_trees, roads: G_roads, rail: G_rail, rivers: G_rivers, dykes: G_dykes, labels: G_labels, pois: G_pois, bound: G_bound, water: T.water } };
if (new URLSearchParams(location.search).has('demo')) import('./demo.js?v=14');
if (qs.has('deep')) import('./deepdive.js?v=21').then(m => m.deepDive());   // guided-tour district deep dive (forecast impact replay)
else { import('./rotate.js').then(m => m.hintRotate()); import('./twin.js?v=1').then(m => m.setupTwin(window.__app)).catch(e => console.warn('twin', e)); }
window.__go = (x, y, d, tilt = 45, head = 0) => { const ex = world.scale.y, t = THREE.MathUtils.degToRad(tilt), h = THREE.MathUtils.degToRad(head);
  controls.target.set(x, zAt(x, y) * ex, -y); camera.position.set(x - Math.sin(t) * d * Math.sin(h), zAt(x, y) * ex + Math.cos(t) * d, -y + Math.sin(t) * d * Math.cos(h)); controls.update(); updateView(true); for (const g of [G_labels, G_pois]) for (const s of g.children) { tmpV.copy(s.position); tmpV.y *= ex; s.visible = tmpV.distanceTo(camera.position) < s.userData.lod; } renderer.render(scene, camera); };
