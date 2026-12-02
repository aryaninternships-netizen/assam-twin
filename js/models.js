// Model gallery: every vehicle and person used in the district 3D models. Vehicles are the local catalogue
// (Alto, Dzire, Bolero, Splendor, toto, Tata Ace, ASTC buses...) laid out in rows by category; Night turns on
// headlamps, tail lamps, markers, lit bus interiors, beams and light pools, with bloom.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PEOPLE, personGeo, agentMaterial, attachFX, setDetail, FXU } from './agents.js?v=52';
import { MODELS } from './vehicles.js?v=27';

const $ = s => document.querySelector(s);
const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('#view').appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9fb6cc);
const pm = new THREE.PMREMGenerator(renderer), envDay = pm.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envDay;
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 600);
const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.49;
const hemi = new THREE.HemisphereLight(0xdfeaff, 0x55503f, 0.6); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4); sun.position.set(-20, 30, 18); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 30, bottom: -30, far: 120 }); scene.add(sun);
// road: asphalt with lane marks, wet look at night
const roadMat = new THREE.MeshStandardMaterial({ color: 0x34373c, roughness: 0.92, metalness: 0.0 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 120), roadMat); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
for (const z of [-11, -4, 3, 10]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(200, 0.14), new THREE.MeshBasicMaterial({ color: 0xd8d8d0 })); l.rotation.x = -Math.PI / 2; l.position.set(0, 0.01, z); scene.add(l); }
// sodium street lamps (night only)
const lamps = [];
for (const x of [-36, -12, 12, 36]) { const p = new THREE.PointLight(0xffa64d, 0, 30, 1.6); p.position.set(x, 7, -16); scene.add(p); lamps.push(p);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 7, 8), new THREE.MeshStandardMaterial({ color: 0x555a60 })); pole.position.set(x, 3.5, -16.4); scene.add(pole);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), new THREE.MeshBasicMaterial({ color: 0x000000 })); bulb.position.set(x, 7, -16); scene.add(bulb); p.userData.bulb = bulb; }

const U = { uNight: { value: 0 }, uTime: { value: 0 } };
const sets = { vehicles: new THREE.Group(), people: new THREE.Group() }; scene.add(sets.vehicles, sets.people);
const labels = { vehicles: [], people: [] };
function inst(geo, mat, color, rotY) {
  const m = new THREE.InstancedMesh(geo, mat, 1); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
  m.setColorAt(0, new THREE.Color(color)); m.setMatrixAt(0, new THREE.Matrix4().makeRotationY(rotY)); m.castShadow = m.receiveShadow = true; return m;
}
// vehicles: rows by category (front row smallest), facing the camera at three-quarters
// ?only=id1,id2 builds just those models (light pages for model checks)
const ONLY = new URLSearchParams(location.search).get('only')?.split(',');
const ROWS = [['bike', 'cycle'], ['auto', 'truck-light'], ['car'], ['truck', 'bus']];
const ROWZ = [9, 3, -4, -12];
const vMat = agentMaterial(U, false), vx = [];
const rowOf = md => md.cat === 'truck' && md.L < 6 ? 'truck-light' : md.cat;
ROWS.forEach((cats, ri) => {
  const list = MODELS.filter(md => cats.includes(rowOf(md)) && (!ONLY || ONLY.includes(md.id))); let x = 0; const row = [];
  for (const md of list) { const w = Math.max(md.L * 0.62, md.W) + (md.L > 6 ? 2.6 : 1.6); x += w / 2;
    const m = inst(md.build(), vMat, md.cols[0], -Math.PI / 2 + 0.55); m.position.set(x, 0, ROWZ[ri]); m.userData = { md, ci: 0 };
    attachFX(m, U, 1.0, { len: md.L, reach: md.cat === 'bike' || md.cat === 'auto' ? 12 : md.cat === 'cycle' ? 5 : 20 });
    sets.vehicles.add(m); vx.push(m); row.push(m);
    labels.vehicles.push({ obj: m, h: md.H + 0.6, html: `<b>${md.name}</b><span>${md.L} × ${md.W} × ${md.H} m${md.note ? ' · ' + md.note : ''}</span>` }); x += w / 2; }
  for (const m of row) m.position.x -= x / 2;
});
// people: six variants walking in place, with their share of Assam's population
let px = 0;
for (const v of PEOPLE) { const P = personGeo(v.id), mat = agentMaterial(U, true, P.hip, P.shoulder); mat.roughness = 0.9; mat.metalness = 0;
  const m = inst(P.geo, mat, [0xb3261e, 0x2a4d8f, 0xd9a21b, 0x3c6e47][px % 4], -Math.PI / 2 + 0.45); m.position.x = px * 1.6; sets.people.add(m);
  labels.people.push({ obj: m, h: 2.05, html: `<b>${v.label}</b><span>${(100 * v.share).toFixed(1)}% of people</span>` }); px++; }
sets.people.position.x = -(px - 1) * 0.8;
for (const tab of Object.keys(labels)) for (const l of labels[tab]) { l.el = document.createElement('div'); l.el.className = 'lab'; l.el.innerHTML = l.html; $('#labels').appendChild(l.el); }

// bloom (night): bright lamps bleed light like a camera at night
const composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.55, 0.35, 0.92); composer.addPass(bloom); composer.addPass(new OutputPass());

let tab = 'vehicles', night = false;
const VIEW = { vehicles: { pos: [0, 16, 46], tgt: [0, 1.2, -1] }, people: { pos: [0, 2.6, 8.5], tgt: [0, 1.0, 0] } };
const NOTE = { vehicles: 'Vehicles common on Assam roads. Sizes are approximate manufacturer dimensions (L × W × H). How many of each kind appear in a district comes from Vahan registrations; which model inside a kind uses estimated shares. Click a vehicle to look closer; click again to change its paint.',
  people: 'Two sexes × three age groups. Share on the street follows the MoHFW 2026 projection for Assam (Statistical Handbook 2025, tables 1.08-1.09): 0-14 = 24.2 %, 15-59 = 66.1 %, 60+ = 9.8 %, female 49.2 %.' };
function setTab(t) { tab = t; for (const k of Object.keys(sets)) sets[k].visible = k === t;
  document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  for (const k of Object.keys(labels)) for (const l of labels[k]) l.el.style.display = k === t ? '' : 'none';
  fly(VIEW[t].pos, VIEW[t].tgt); $('#note').textContent = NOTE[t]; }
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => setTab(b.dataset.tab));
function setNight(n) { night = n; U.uNight.value = n ? 1 : 0; FXU.uWet.value = n ? 1 : 0;
  sun.intensity = n ? 0.12 : 2.4; sun.color.set(n ? 0x8fa8ff : 0xfff1dc); hemi.intensity = n ? 0.05 : 0.6; scene.background.set(n ? 0x070b14 : 0x9fb6cc);
  scene.environment = n ? null : envDay; renderer.toneMappingExposure = n ? 1.0 : 1.0;
  roadMat.roughness = n ? 0.38 : 0.92; roadMat.metalness = n ? 0.25 : 0.0; roadMat.color.set(n ? 0x1d2024 : 0x34373c);   // wet asphalt after rain
  for (const p of lamps) { p.intensity = n ? 60 : 0; p.userData.bulb.material.color.set(n ? 0xffc27a : 0x000000); }
  for (const m of vx) m.userData.fx && m.userData.fx.userData.sync(); }
$('#night').onchange = e => setNight(e.target.checked);
// camera moves: smooth fly to a target
let flyA = null;
function fly(pos, tgt, ms = 900) { const p0 = camera.position.clone(), t0 = controls.target.clone(), p1 = new THREE.Vector3(...pos), t1 = new THREE.Vector3(...tgt), s = performance.now();
  flyA = now => { const k = Math.min(1, (now - s) / ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; camera.position.lerpVectors(p0, p1, e); controls.target.lerpVectors(t0, t1, e); if (k >= 1) flyA = null; }; }
// click a vehicle: first click looks closer, next clicks change its paint
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let focus = null;
renderer.domElement.addEventListener('click', e => { ndc.set(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1); ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(vx, false)[0]; if (!hit) return; const m = hit.object, md = m.userData.md;
  if (focus !== m) { focus = m; const c = m.getWorldPosition(new THREE.Vector3()), d = Math.max(4.5, md.L * 1.4);
    fly([c.x + d * 0.75, md.H * 0.9 + d * 0.25, c.z + d * 0.75], [c.x, md.H * 0.45, c.z]); return; }
  m.userData.ci = (m.userData.ci + 1) % md.cols.length; m.setColorAt(0, new THREE.Color(md.cols[m.userData.ci])); m.instanceColor.needsUpdate = true; });
// ?show=<id> (or window.__show(id)): frame one model, side three-quarter view, labels off
window.__show = (id, view = 'front') => { const m = vx.find(v => v.userData.md.id === id); if (!m) return; focus = m; flyA = null;
  const md = m.userData.md, c = m.getWorldPosition(new THREE.Vector3()), d = Math.max(3.4, md.L * 1.3);
  const loc = { front: [0.75, 0.62], nose: [1, 0.22], rear: [-0.75, 0.62], tail: [-1, 0.22], side: [0.05, 1], top: [0.4, 0.4] }[view] || [0.75, 0.62];
  const off = new THREE.Vector3(loc[0] * d, 0, loc[1] * d).applyAxisAngle(new THREE.Vector3(0, 1, 0), m.rotation.y + (-Math.PI / 2 + 0.55));
  camera.position.set(c.x + off.x, md.H * 0.55 + d * (view === 'top' ? 0.8 : 0.15), c.z + off.z); controls.target.set(c.x, md.H * 0.42, c.z); controls.update();
  for (const l of labels.vehicles) l.el.style.display = 'none'; document.querySelector('#top').style.display = 'none'; };
$('#overview').onclick = () => { focus = null; fly(VIEW[tab].pos, VIEW[tab].tgt); };
setTab('vehicles'); camera.position.set(...VIEW.vehicles.pos); controls.target.set(...VIEW.vehicles.tgt);
const QS = new URLSearchParams(location.search);
if (QS.has('night')) { $('#night').checked = true; setNight(true); }
// ?show=<id>&view=front|nose|rear|tail|side|top frames one model; &solo=1 hides everything else (for model checks)
if (QS.get('show')) setTimeout(() => { if (QS.has('solo')) { for (const v of vx) v.visible = v.userData.md.id === QS.get('show'); sets.people.visible = false; for (const l of lamps) l.userData.bulb.visible = false; }
  window.__show(QS.get('show'), QS.get('view') || 'front'); }, 60);
// camera access for scripted checks: __gal.look([x,y,z] camera, [x,y,z] target)
window.__gal = { camera, controls, vx, look: (p, t) => { flyA = null; camera.position.set(...p); controls.target.set(...t); controls.update(); } };
// triangle counts of a model at gallery detail and district detail (district builds with setDetail(0.4))
window.__tris = id => { const md = MODELS.find(m => m.id === id); if (!md) return null; const n = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
  const hiT = n(md.build()); setDetail(0.4); const loT = n(md.build()); setDetail(1); return { gallery: hiT, district: loT }; };
const v3 = new THREE.Vector3(), t0 = performance.now();
renderer.setAnimationLoop(now => {
  U.uTime.value = (now - t0) / 1000; if (flyA) flyA(now); controls.update();
  if ($('#spin').checked) { for (const m of [...sets.vehicles.children, ...sets.people.children]) m.rotation.y += 0.004; }
  if (night) composer.render(); else renderer.render(scene, camera);
  for (const l of labels[tab]) { l.obj.getWorldPosition(v3); v3.y += l.h; v3.project(camera); l.el.style.left = (v3.x + 1) / 2 * innerWidth + 'px'; l.el.style.top = (1 - v3.y) / 2 * innerHeight + 'px';
    const d = l.obj.getWorldPosition(new THREE.Vector3()).distanceTo(camera.position); l.el.style.visibility = v3.z < 1 && d < 70 ? 'visible' : 'hidden'; l.el.style.opacity = d > 35 ? 0.7 : 1; }
});
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });
