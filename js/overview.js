// Whole-Assam 3D overview: terrain + satellite + rivers + districts; click a district to open its detailed model.
import { fetchBytes, fetchJSON, fetchDEM } from './gzfetch.js?v=3';
import { loadAlerts, setupAlertsOverview } from './alerts3d.js?v=12';
import { loadForecast, setupForecast } from './fcast.js?v=5';
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { Overlays, makeDrape, wireOverlay } from './overlay.js?v=8';
import { Clouds, wireClouds } from './clouds.js?v=6';
// story / demo on an upright phone: ask to turn it sideways right away, while the map loads (the story awaits the same prompt)
{ const q = new URLSearchParams(location.search); if (q.has('story') || q.get('demo') === 'flood')
  import('./rotate.js').then(m => m.askRotate(q.has('story') ? 'The June 2022 flood story' : 'The Dibrugarh flood demo')); }

const $ = s => document.querySelector(s);
// big overview files also ship as .gz copies (src/gz_assets.py): 33 MB -> ~8 MB on the first visit
const GZ = new Set(['mask.u8', 'lc.u8', 'layers.json', 'districts.json', 'rain_districts.json', 'forecast_skill.json', 'ildas_districts.json', 'popcompare.json', 'mohfw.json']);
const gzOK = url => url.startsWith('overview/') && GZ.has(url.slice(9));
async function bin(url, T) { if (url === 'overview/dem.f32') return fetchDEM(url); const b = await fetchBytes(url, gzOK(url)); return b ? new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT) : null; }
async function json(url) { return fetchJSON(url, gzOK(url)).catch(() => null); }

const base = 'overview/';
const meta = await json(base + 'meta.json');
if (!meta) { $('#status').textContent = 'Overview not built yet (python src/build_district.py --overview).'; throw new Error('no overview'); }
const { nx, ny, res } = meta, W = nx * res, H = ny * res;
// first paint uses a 500 m DEM (dem_lo.d16.gz, 1.4 MB, src/twin_dem_lo.py) spread over the 250 m grid; the full 5 MB DEM sharpens it after
const [demLo, mask, lc, layers, dists, built] = await Promise.all([fetchDEM(base + 'dem_lo.f32').catch(() => null), bin(base + 'mask.u8', Uint8Array), bin(base + 'lc.u8', Uint8Array),
  json(base + 'layers.json'), json(base + 'districts.json'), json((window.DIST_BASE || 'districts/') + 'index.json')]);
const builtSet = new Set((built || []).map(d => d.slug));
const nxl = Math.ceil(nx / 2), nyl = Math.ceil(ny / 2), demFull = demLo && demLo.length === nxl * nyl ? null : await bin(base + 'dem.f32', Float32Array);
const dem = demFull || new Float32Array(nx * ny);
if (!demFull) for (let j = 0; j < ny; j++) { const v = Math.min(nyl - 1, Math.max(0, (j + .5) / 2 - .5)), j0 = Math.floor(v), j1 = Math.min(nyl - 1, j0 + 1), fv = v - j0;
  for (let i = 0; i < nx; i++) { const u = Math.min(nxl - 1, Math.max(0, (i + .5) / 2 - .5)), i0 = Math.floor(u), i1 = Math.min(nxl - 1, i0 + 1), fu = u - i0;
    dem[j * nx + i] = (demLo[j0 * nxl + i0] * (1 - fu) + demLo[j0 * nxl + i1] * fu) * (1 - fv) + (demLo[j1 * nxl + i0] * (1 - fu) + demLo[j1 * nxl + i1] * fu) * fv; } }

function zAt(x, y) {
  const i = Math.min(Math.max(Math.round(x / res - 0.5), 0), nx - 1), j = Math.min(Math.max(Math.round((H - y) / res - 0.5), 0), ny - 1);
  return dem[j * nx + i];
}
const pos = (x, y, z) => new THREE.Vector3(x, z, -y);

const renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
$('#view').appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0e1620);
const tmpL = new THREE.Vector3();
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 100, W * 8);
camera.position.set(W * 0.5, W * 0.38, H * 0.35);
const controls = new MapControls(camera, renderer.domElement);
controls.target.set(W * 0.5, 0, -H * 0.5); controls.maxPolarAngle = Math.PI * 0.46; controls.update();
scene.add(new THREE.HemisphereLight(0xffffff, 0x334433, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(-0.6, 1, 0.3); scene.add(sun);
const world = new THREE.Group(); world.scale.y = 3; scene.add(world);

// terrain
const g = new THREE.BufferGeometry();
{
  const p = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2), col = new Float32Array(nx * ny * 3);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = (i + 0.5) * res, y = H - (j + 0.5) * res;
    p.set([x, dem[k], -y], k * 3); uv.set([(i + 0.5) / nx, 1 - (j + 0.5) / ny], k * 2);
    const s = mask && !mask[k] ? 0.35 : 1; col.set([s, s, s], k * 3);
  }
  const idx = new Uint32Array((nx - 1) * (ny - 1) * 6); let q = 0;
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; idx.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], q); q += 6; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
}
// modelled surface: WorldCover classes painted with soft variation + slope tint, outside Assam greyed (satellite = optional toggle)
const WC = { 10: [38, 78, 34], 20: [110, 118, 62], 30: [138, 160, 82], 40: [176, 170, 92], 50: [168, 120, 104], 60: [196, 186, 160],
  70: [235, 238, 240], 80: [52, 102, 128], 90: [72, 118, 98], 95: [40, 90, 60], 100: [150, 150, 120] };
function modelledTex() {
  // modelled look: land-cover colours blurred 3x3 (no 250 m speckle), baked NW hillshade, surroundings as light grey relief
  const N = nx * ny, R = new Float32Array(N), G = new Float32Array(N), Bc = new Float32Array(N);
  for (let k = 0; k < N; k++) { const c = WC[lc ? lc[k] : 0] || [120, 140, 90]; R[k] = c[0]; G[k] = c[1]; Bc[k] = c[2]; }
  const blur = A => { const o = new Float32Array(N);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = 0, n = 0;
      for (let dj = -1; dj <= 1; dj++) { const y = j + dj; if (y < 0 || y >= ny) continue;
        for (let di = -1; di <= 1; di++) { const x = i + di; if (x < 0 || x >= nx) continue; s += A[y * nx + x]; n++; } }
      o[j * nx + i] = s / n; } return o; };
  const r1 = blur(R), g1 = blur(G), b1 = blur(Bc);
  const Z = (i, j) => dem[Math.min(ny - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
  const L = [-0.55, 0.62, 0.56]; const ll = Math.hypot(...L); L[0] /= ll; L[1] /= ll; L[2] /= ll;
  const cv = document.createElement('canvas'); cv.width = nx; cv.height = ny; const x = cv.getContext('2d'), im = x.createImageData(nx, ny), d = im.data;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, ex = 2.5;
    const gx = (Z(i + 1, j) - Z(i - 1, j)) / (2 * res) * ex, gy = (Z(i, j - 1) - Z(i, j + 1)) / (2 * res) * ex;   // gy toward north
    const nl = Math.hypot(gx, gy, 1), hs = Math.max(0, (-gx * L[0] + L[1] - gy * L[2]) / nl);
    const shade = 0.5 + 0.75 * hs;
    let r = r1[k], gg = g1[k], b = b1[k];
    if (lc && lc[k] === 10) { const zr = Math.min(1, Math.max(0, (dem[k] - 50) / 2500)); r += zr * 25; gg += zr * 18; b += zr * 15; }
    if (mask && !mask[k]) { const l = r * 0.3 + gg * 0.59 + b * 0.11; r = l * 0.25 + 150; gg = l * 0.25 + 150; b = l * 0.25 + 154; }
    d[k * 4] = Math.min(255, r * shade); d[k * 4 + 1] = Math.min(255, gg * shade); d[k * 4 + 2] = Math.min(255, b * shade); d[k * 4 + 3] = 255; }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = true; return t;
}
let modTex = modelledTex();
const tmat = new THREE.MeshBasicMaterial({ map: modTex });   // shading is baked into the texture
const HOLE = { uDist: { value: null }, uSel: { value: -1 }, uFc: { value: null }, uFcOn: { value: 0 } };   // uFc: per-district tint palette (forecast lead)
tmat.onBeforeCompile = sh => { Object.assign(sh.uniforms, HOLE);
  sh.fragmentShader = 'uniform sampler2D uDist; uniform float uSel; uniform sampler2D uFc; uniform float uFcOn;\n' + sh.fragmentShader.replace('#include <map_fragment>',
    '#include <map_fragment>\n if (uSel >= 0.0 && abs(texture2D(uDist, vMapUv).r * 255.0 - uSel) < 2.0) discard;' +
    '\n if (uFcOn > 0.5) { float id = floor(texture2D(uDist, vMapUv).r * 255.0 / 7.0 + 0.5) - 1.0; if (id >= 0.0) { vec4 fc = texture2D(uFc, vec2((id + 0.5) / 64.0, 0.5)); diffuseColor.rgb = mix(diffuseColor.rgb, fc.rgb, fc.a * 0.75); } }'); };
world.add(new THREE.Mesh(g, tmat));
let satTex = null;
$('#surf') && ($('#surf').onchange = e => {
  if (e.target.value === 'sat') { if (!satTex) new THREE.TextureLoader().load(base + 'tex.jpg', t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; satTex = t; tmat.map = t; tmat.needsUpdate = true; });
    else { tmat.map = satTex; tmat.needsUpdate = true; } }
  else { tmat.map = modTex; tmat.needsUpdate = true; } });
const ovDrape = makeDrape(g); world.add(ovDrape);
// full-detail terrain in the background: heights, normals and the baked hillshade update in place
if (!demFull) bin(base + 'dem.f32', Float32Array).then(full => { if (!full || full.length !== nx * ny) return; dem.set(full);
  const P = g.attributes.position.array; for (let k = 0; k < nx * ny; k++) P[k * 3 + 1] = dem[k]; g.attributes.position.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
  const t = modelledTex(), was = tmat.map === modTex; modTex.dispose(); modTex = t; if (was) { tmat.map = t; tmat.needsUpdate = true; } }).catch(() => {});
wireOverlay(new Overlays(meta, base, mask), ovDrape, $('#ovBox'));

function drapeLine(p, lift) {
  const v = [];
  for (let k = 0; k + 1 < p.length; k += 2) v.push(pos(p[k], p[k + 1], zAt(p[k], p[k + 1]) + lift));
  return v;
}
function lines(list, colour, lift, opacity = 1) {
  const v = []; for (const p of list) { const d = drapeLine(p, lift); for (let k = 0; k + 1 < d.length; k++) v.push(d[k], d[k + 1]); }
  return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity }));
}
if (layers) {
  world.add(lines((layers.waterways || []).map(w => w.p), 0x4aa3ff, 30, 0.9));
  world.add(lines((layers.roads || []).map(r => r.p), 0xf2c46b, 40, 0.55));
  world.add(lines((layers.rail || []).map(r => r.p), 0xc58bd6, 45, 0.5));
}

// districts: outlines + labels + hover fill
const distGroup = new THREE.Group(); world.add(distGroup);
const outlineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
const hiMat = new THREE.LineBasicMaterial({ color: 0xffd43b });
function sprite(text, colour) {
  const cv = document.createElement('canvas'), x = cv.getContext('2d'); x.font = '600 22px system-ui';
  cv.width = Math.ceil(x.measureText(text).width) + 16; cv.height = 34; x.font = '600 22px system-ui';
  x.lineWidth = 5; x.strokeStyle = 'rgba(0,0,0,.7)'; x.fillStyle = colour; x.strokeText(text, 8, 25); x.fillText(text, 8, 25);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, sizeAttenuation: false }));
  s.scale.set(cv.width / innerHeight * 0.5, cv.height / innerHeight * 0.5, 1); s.center.set(0.5, 0); s.renderOrder = 10; return s;
}
const labels = new THREE.Group(); scene.add(labels);
for (const d of dists || []) {
  d.lines = new THREE.Group();
  for (const r of d.rings) d.lines.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(drapeLine(r, 60)), outlineMat));
  distGroup.add(d.lines);
  const s = sprite(d.name, builtSet.has(d.slug) ? '#ffd43b' : '#e9eef3'); s.userData.z = zAt(d.cx, d.cy) + 300;
  s.position.copy(pos(d.cx, d.cy, s.userData.z * world.scale.y)); labels.add(s);
}
function inRing(x, y, r) { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
  const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
  if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
const which = (x, y) => (dists || []).find(d => d.rings.some(r => inRing(x, y, r)));

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(ev) {
  const rc = renderer.domElement.getBoundingClientRect();
  ndc.set(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1);
  ray.setFromCamera(ndc, camera); const o = ray.ray.origin, d = ray.ray.direction, ex = world.scale.y;
  for (let t = 0; t < camera.far; t += res * 0.5) {
    const x = o.x + d.x * t, y = -(o.z + d.z * t), z = (o.y + d.y * t) / ex;
    if (x < 0 || y < 0 || x > W || y > H) continue;
    if (z <= zAt(x, y)) return [x, y];
  }
  return null;
}
let hover = null;
function setHover(d) {
  if (hover === d) return;
  if (hover) hover.lines.children.forEach(l => l.material = outlineMat);
  hover = d; if (d) d.lines.children.forEach(l => l.material = hiMat);
  if (!document.body.classList.contains('ops')) { showInfo(d); markRow(d); }   // dashboard: hover = outline + tooltip only; the panel opens on click
  dispatchEvent(new CustomEvent('ov-hover', { detail: d }));
  renderer.domElement.style.cursor = d && builtSet.has(d.slug) ? 'pointer' : '';
}
let lastMove = 0;
renderer.domElement.addEventListener('pointermove', e => { window.__ovPtr = [e.clientX, e.clientY]; const now = performance.now(); if (now - lastMove < 60) return; lastMove = now;
  const p = pick(e); setHover(p ? which(...p) : null); });
renderer.domElement.addEventListener('pointerdown', e => renderer.domElement._down = [e.clientX, e.clientY]);
renderer.domElement.addEventListener('pointerup', e => { const dn = renderer.domElement._down;
  if (!dn || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 4) return;
  const p = pick(e), d = p && which(...p); if (!d) return;
  if (innerWidth > 760 && builtSet.has(d.slug)) enterDistrict(d); else focusDistrict(d); });   // desktop: straight into the 3D model; phone: info sheet first

// dashboard: KPIs, sortable district table, details card
const S = Object.fromEntries((built || []).map(b => [b.slug, b]));
const PC = await json(base + 'popcompare.json');
const MF = await json(base + 'mohfw.json');
const RN = await json(base + 'rain_districts.json'), RNY = RN ? RN.meta.years : [], RLAST = RNY.length ? String(RNY[RNY.length - 1]) : null;
const IL = await json(base + 'ildas_districts.json'), ILD = IL ? Object.fromEntries(IL.districts.map(r => [r.slug, r])) : {};
// MoHFW district rows mapped to our 35 districts (renamed districts)
const MF2GB = { 'Sribhumi': 'karimganj', 'Karbi Anglong': 'karbi-anglong-east', 'West K.Anglong': 'karbi-anglong-west', 'Kamrup Metro': 'kamrup-metropolitan',
  'South Salmara': 'south-salmara-mankachar' };
const MD = {};
for (const r of (MF && MF.districts) || []) { const sl = MF2GB[r.district] || r.district.toLowerCase().replace(/[^a-z]+/g, '-');
  const t = MD[sl] ||= { proj2024: 0, proj2025: 0, proj2026: 0, census2011: 0, parts: [] }; for (const k of ['proj2024', 'proj2025', 'proj2026', 'census2011']) t[k] += r[k]; t.parts.push(r.district); }
if (MF) {
  const st = MF.state, f = v => (v / 1e6).toFixed(2) + 'M', at = y => st.find(s => s.year === y);
  $('#m11').textContent = f(at(2011).persons); $('#m25').textContent = f(at(2025).persons) + '*'; $('#m36').textContent = f(at(2036).persons) + '*';
  const y0 = 2011, y1 = 2036, v0 = Math.min(...st.map(s => s.persons)), v1 = Math.max(...st.map(s => s.persons));
  const X = y => 30 + (y - y0) / (y1 - y0) * 262, Y = v => 92 - (v - v0) / (v1 - v0) * 78;
  let h = `<path d="${st.map((s, k) => (k ? 'L' : 'M') + X(s.year).toFixed(1) + ' ' + Y(s.persons).toFixed(1)).join(' ')}" fill="none" stroke="#4da3ff" stroke-width="2" stroke-dasharray="${''}"/>`;
  h += `<line x1="${X(2011)}" y1="96" x2="${X(2036)}" y2="96" stroke="rgba(255,255,255,.15)"/>`;
  for (const y of [2011, 2025, 2036]) { const s = at(y); h += `<circle cx="${X(y)}" cy="${Y(s.persons)}" r="3" fill="${y === 2011 ? '#e8eef5' : '#ffd43b'}"/><text x="${X(y)}" y="106" fill="#8fa1b5" font-size="8" text-anchor="middle">${y}${y > 2011 ? '*' : ''}</text>`; }
  h += `<text x="${X(2011) + 4}" y="${Y(at(2011).persons) - 6}" fill="#8fa1b5" font-size="8">Census</text><text x="${X(2030)}" y="${Y(at(2030).persons) - 8}" fill="#ffd43b" font-size="8" text-anchor="middle">projection*</text>`;
  $('#mohfwChart').innerHTML = h;
} else $('#mohfwCard').hidden = true;
const PCR = PC ? Object.fromEntries(PC.rows.map(r => [r.slug, r])) : {}, PCG = PC ? Object.fromEntries(PC.groups.map(g => [g.group, g])) : {};
const fmt = v => v == null ? '–' : v >= 1e7 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e4 ? Math.round(v / 1e3) + 'k' : Math.round(v).toLocaleString();
const rows = (dists || []).map(d => { const st = (S[d.slug] || {}).stats || {};
  const popM = PCR[d.slug] ? PCR[d.slug].des2025 : st.pop;   // MoHFW 2025 (via DES), WorldPop only as fallback
  return { d, name: d.name, area: d.area_km2, pop: popM, bld: st.buildings, dens: popM ? popM / d.area_km2 : null,
    water: st.water_share, forest: st.forest_share, built: st.built_share, zmax: st.zmax, detail: !!(S[d.slug] || {}).detail,
    rn: RN ? RN.districts[d.slug] : null, rnorm: RN && RN.districts[d.slug] ? RN.districts[d.slug].normal_total : null,
    rheavy: RN && RN.districts[d.slug] && RLAST ? RN.districts[d.slug].years[RLAST].heavy_days : null,
    il: ILD[d.slug], ffm: ILD[d.slug] ? ILD[d.slug].floodedfrac_max : null, rain: ILD[d.slug] ? ILD[d.slug].precip_annual : null,
    pc: PCR[d.slug], gap: PCR[d.slug] ? (PCG[PCR[d.slug].group].share_gap_wp2025_pct ?? PCG[PCR[d.slug].group].share_gap_wp2020_pct) : null }; });
const sum = k => rows.reduce((a, r) => a + (r[k] || 0), 0);
$('#kArea').textContent = Math.round(sum('area')).toLocaleString();
$('#kPop').textContent = fmt(sum('pop')) + '*'; $('#kBld').textContent = fmt(sum('bld'));
const nDetail = rows.filter(r => r.detail).length;
$('#kMod').textContent = `${nDetail}/${rows.length}`;
$('#status').textContent = `${rows.length} districts · click a district to zoom in, Esc to go back`;
const MET = { pop: ['pop', v => fmt(v) + '*'], bld: ['bld', fmt], area: ['area', v => Math.round(v).toLocaleString() + ' km²'], dens: ['dens', v => v == null ? '–' : Math.round(v) + '/km²'],
  rnorm: ['rnorm', v => v == null ? '–' : Math.round(v).toLocaleString() + ' mm'], rheavy: ['rheavy', v => v == null ? '–' : v + ' days'],
  ffm: ['ffm', v => v == null ? '–' : (100 * v).toFixed(0) + '%'], rain: ['rain', v => v == null ? '–' : Math.round(v).toLocaleString() + ' mm'],
  gap: ['gap', v => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(1) + '%'], water: ['water', v => v == null ? '–' : v.toFixed(1) + '%'], forest: ['forest', v => v == null ? '–' : v.toFixed(0) + '%'], name: ['pop', fmt] };
const BAR = { rnorm: '#4dabf7', rheavy: '#ff8787', water: 'var(--water)', forest: 'var(--forest)', ffm: '#748ffc', rain: '#3bc9db' };
function renderList() {
  const q = $('#q').value.trim().toLowerCase(), m = $('#sort').value, [k, f] = MET[m];
  let R = rows.filter(r => !q || r.name.toLowerCase().includes(q));
  R.sort(m === 'name' ? (a, b) => a.name.localeCompare(b.name) : m === 'gap' ? (a, b) => (a.gap ?? 0) - (b.gap ?? 0) : (a, b) => (b[k] ?? -1) - (a[k] ?? -1));
  const mx = m === 'gap' ? Math.max(...rows.map(r => Math.abs(r.gap || 0)), 1) : Math.max(...rows.map(r => r[k] || 0), 1);
  $('#cnt').textContent = `${R.length} of ${rows.length}`;
  const ilSort = m === 'ffm' || m === 'rain';
  $('#list').innerHTML = R.map(r => `<div class="dr" data-slug="${r.d.slug}"><span class="n">${r.name}${ilSort && r.il && r.il.small ? ' <span title="fewer than 12 ILDAS cells: indicative only" style="color:#ffd43b">†</span>' : ''}</span><span class="v">${f(r[k])}</span>
    <span class="b">${m === 'gap' ? `<i style="margin-left:${r.gap < 0 ? 50 - 50 * Math.abs(r.gap) / mx : 50}%;width:${(50 * Math.abs(r.gap || 0) / mx).toFixed(1)}%;background:${r.gap < 0 ? '#ff8787' : '#63e6be'}"></i>` : `<i style="width:${(100 * (r[k] || 0) / mx).toFixed(1)}%;background:${BAR[m] || 'var(--acc)'}"></i>`}</span></div>`).join('');
  for (const el of $('#list').children) { const d = rows.find(r => r.d.slug === el.dataset.slug).d;
    el.onmouseenter = () => setHover(d); el.onmouseleave = () => setHover(null);
    el.onclick = () => focusDistrict(d); }
  markRow(hover);
}
function markRow(d) { for (const el of $('#list').children) el.classList.toggle('on', !!d && el.dataset.slug === d.slug); }
// yearly bar chart for the district card: highlighted bar labelled with its value, dashed average, start/middle/end years, legend
function yearBars(Y, vals, { hi, col, hiLabel, unit, fmtv = v => v.toLocaleString(), avg = null }) {
  const W = 260, top = 12, base = 46, mx = Math.max(...vals.filter(v => v != null), 1e-9), bw = W / Y.length, h = v => Math.max(1, (base - top) * v / mx);
  let s = vals.map((v, i) => v == null ? '' : `<rect x="${i * bw + 1}" y="${base - h(v)}" width="${bw - 2}" height="${h(v)}" rx="1.5" fill="${Y[i] === hi ? '#ffd43b' : col}"><title>${Y[i]}: ${fmtv(v)} ${unit}</title></rect>`).join('');
  if (avg != null) { const y = base - h(avg); s += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,.45)" stroke-dasharray="3 3"/><text x="2" y="${y - 2}" fill="#c3ccd6" font-size="7">avg ${fmtv(avg)}</text>`; }
  const k = Y.indexOf(hi);
  if (k >= 0 && vals[k] != null) { const x = Math.min(W - 18, Math.max(18, k * bw + bw / 2)); s += `<text x="${x}" y="${base - h(vals[k]) - 3}" fill="#ffd43b" font-size="8" font-weight="700" text-anchor="middle">${fmtv(vals[k])}</text>`; }
  const mid = Math.floor((Y.length - 1) / 2);
  s += [[0, 'start'], [mid, 'middle'], [Y.length - 1, 'end']].map(([i, a]) => `<text x="${a === 'start' ? 0 : a === 'end' ? W : i * bw + bw / 2}" y="56" fill="#8fa1b5" font-size="7.5" text-anchor="${a}">${Y[i]}</text>`).join('');
  return `<svg viewBox="0 0 ${W} 58" style="width:100%;height:58px;margin-top:6px">${s}</svg>
    <div style="display:flex;gap:12px;font-size:10.5px;color:var(--mute);margin-top:2px"><span><i style="display:inline-block;width:9px;height:9px;border-radius:2px;background:#ffd43b;margin-right:4px;vertical-align:-1px"></i>${hiLabel}</span><span><i style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${col};margin-right:4px;vertical-align:-1px"></i>other years</span></div>`;
}
function showInfo(d) {
  if (!d) return;   // sticky: keep the last district shown so its Open button stays reachable
  const r = rows.find(x => x.d === d), other = Math.max(0, 100 - (r.water || 0) - (r.forest || 0) - (r.built || 0));
  const wide = innerWidth > 760;   // phones: compact sheet, details folded
  if (!wide) $('#left').style.display = 'none';
  $('#info').innerHTML = `<button class="x" id="infoX" aria-label="Close">×</button><h3>${d.name}</h3><div class="sub">${r.detail ? 'Full-detail 3D model' : '3D model'} · district of Assam</div>
    <div class="grid">
      <div><div class="l">Area</div><div class="v">${Math.round(r.area).toLocaleString()} km²</div></div>
      <div><div class="l">Population*</div><div class="v">${fmt(r.pop)}*</div></div>
      ${r.bld ? `<div><div class="l">Buildings</div><div class="v">${fmt(r.bld)}</div></div>` : ''}
      ${r.zmax ? `<div><div class="l">Highest point</div><div class="v">${Math.round(r.zmax)} m</div></div>` : ''}
    </div>
    ${builtSet.has(d.slug) ? `<a class="open" href="district.html?d=${d.slug}">Open full 3D model</a>` : ''}
    <details class="more"${wide ? ' open' : ''}><summary>More details</summary>
    <div class="grid" style="margin-top:8px">
      <div><div class="l">Density*</div><div class="v">${r.dens ? Math.round(r.dens) + ' /km²' : '–'}</div></div>
      ${r.pop && r.bld ? `<div><div class="l">People per building</div><div class="v">${(r.pop / r.bld).toFixed(1)}</div></div>` : ''}
    </div>
    ${r.pc ? `<div class="grid" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">
      <div><div class="l">MoHFW 2024* / 2026*</div><div class="v">${MD[r.d.slug] ? fmt(MD[r.d.slug].proj2024) + ' / ' + fmt(MD[r.d.slug].proj2026) : '–'}</div></div>
      <div><div class="l">WorldPop ${r.pc.wp2025 ? '2025' : '2020'}</div><div class="v">${fmt(r.pc.wp2025 || r.pc.wp2020)}</div></div>
      <div><div class="l">${r.pc.wp2025 ? 'WorldPop 2020' : 'Census 2011'}</div><div class="v">${fmt(r.pc.wp2025 ? r.pc.wp2020 : r.pc.census2011)}</div></div>
      <div><div class="l">Share gap${PCG[r.pc.group].members.length > 1 ? ' (group)' : ''}</div><div class="v" style="color:${r.gap < 0 ? '#ff8787' : '#63e6be'}">${(r.gap > 0 ? '+' : '') + r.gap.toFixed(1)}%</div></div>
    </div>${PCG[r.pc.group].members.length > 1 ? `<div class="sub" style="font-size:10.5px;margin-top:4px">Compared as ${PCG[r.pc.group].members.join(' + ')}: this district was split after 2011 and the boundary files differ.</div>` : ''}` : ''}
    ${r.rn && RLAST ? (() => { const Y = RNY.map(String), tot = Y.map(y => r.rn.years[y] ? r.rn.years[y].total : null), mx = Math.max(...tot.filter(v => v != null), 1), bw = 260 / Y.length, ly = r.rn.years[RLAST];
      const anom = r.rn.normal_total ? Math.round(100 * (ly.total / r.rn.normal_total - 1)) : null;
      return `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)"><div class="l" style="color:var(--mute);font-size:10.5px;text-transform:uppercase;letter-spacing:.06em">IMD rainfall ${Y[0]}-${RLAST}${r.rn.cells < 3 ? ` <span style="color:#ffd43b;text-transform:none;letter-spacing:0">† only ${r.rn.cells} IMD cells</span>` : ''}</div>
      <div class="grid" style="margin-top:6px">
        <div><div class="l">Average year</div><div class="v">${Math.round(r.rn.normal_total).toLocaleString()} mm</div></div>
        <div><div class="l">${RLAST}</div><div class="v">${ly.total.toLocaleString()} mm <span style="font-size:12px;color:${anom < 0 ? '#ff8787' : '#63e6be'}">${anom > 0 ? '+' : ''}${anom}%</span></div></div>
        <div><div class="l">Heavy-rain days ${RLAST}</div><div class="v">${ly.heavy_days}</div></div>
        <div><div class="l">Wettest day ${RLAST}</div><div class="v">${Math.round(ly.wettest_mm)} mm <span style="font-size:11px;color:var(--mute)">${ly.wettest_day.slice(5)}</span></div></div>
      </div>
      ${yearBars(Y, tot, { hi: RLAST, col: '#4dabf7', hiLabel: RLAST, unit: 'mm', fmtv: v => Math.round(v).toLocaleString(), avg: r.rn.normal_total })}
      <div class="sub" style="font-size:10px">Yearly district rainfall (area-weighted IMD 0.25° grid). Heavy rain = district mean ≥ 64.5 mm in a day.</div></div>`; })() : ''}
    ${r.il ? (() => { const Y = IL.meta.years, vals = Y.map(y => r.il.floodfrac_by_year[y]), mx = Math.max(...vals, 1e-6), bw = 260 / Y.length;
      return `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)"><div class="l" style="color:var(--mute);font-size:10.5px;text-transform:uppercase;letter-spacing:.06em">ILDAS water (2010-2022)${r.il.small ? ` <span style="color:#ffd43b;text-transform:none;letter-spacing:0">† only ${r.il.cells} cells, indicative</span>` : ''}</div>
      <div class="grid" style="margin-top:6px">
        <div><div class="l">Flood extent, yearly peak</div><div class="v">${(100 * r.il.floodedfrac_max).toFixed(0)}%</div></div>
        <div><div class="l">Worst year</div><div class="v">${r.il.worst_year}</div></div>
        <div><div class="l">Rainfall</div><div class="v">${Math.round(r.il.precip_annual).toLocaleString()} mm/yr</div></div>
        <div><div class="l">Main river, Jun-Sep</div><div class="v">${r.il.streamflow_jjas_peak >= 1000 ? (r.il.streamflow_jjas_peak / 1000).toFixed(1) + 'k' : Math.round(r.il.streamflow_jjas_peak)} m³/s</div></div>
      </div>
      ${yearBars(Y.map(String), vals, { hi: String(r.il.worst_year), col: '#748ffc', hiLabel: `worst year (${r.il.worst_year})`, unit: 'flooded at peak', fmtv: v => (100 * v).toFixed(0) + '%' })}
      <div class="sub" style="font-size:10px">Share of the district flooded at each year's peak (model). River flow is relative, not gauge-accurate.</div></div>`; })() : ''}
    ${(r.forest || 0) + (r.water || 0) + (r.built || 0) > 0 ? `<div class="mix"><i style="width:${r.forest || 0}%;background:var(--forest)"></i><i style="width:${r.water || 0}%;background:var(--water)"></i><i style="width:${Math.max(r.built || 0, 0.5)}%;background:#ff8787"></i><i style="width:${other}%;background:#c9b458"></i></div>
    <div class="leg"><span><b style="background:var(--forest)"></b>Forest ${(r.forest || 0).toFixed(0)}%</span><span><b style="background:var(--water)"></b>Water ${(r.water || 0).toFixed(0)}%</span><span><b style="background:#ff8787"></b>Built ${(r.built || 0).toFixed(1)}%</span><span><b style="background:#c9b458"></b>Farm, other</span></div>` : ''}
    </details>
    ${focused === d ? `<a class="back" href="#" id="backBtn">Back to Assam</a>` : `<div class="sub" style="margin-top:8px;text-align:center">Click to zoom in here</div>`}`;
  const bb = document.getElementById('backBtn'); if (bb) bb.onclick = ev => { ev.preventDefault(); unfocus(); };
  $('#infoX').onclick = () => { $('#info').innerHTML = ''; if (!document.body.classList.contains('alertmode')) $('#left').style.display = ''; };
}
$('#q').oninput = renderList; $('#sort').onchange = renderList;
renderList();
if (RN && RLAST) {
  const D = Object.entries(RN.districts).map(([slug, r]) => ({ slug, ...r }));
  const top = D.slice().sort((a, b) => b.normal_total - a.normal_total).slice(0, 5);
  const yt = RNY.map(y => { let s = 0, w = 0; for (const r of D) if (r.years[y]) { s += r.years[y].total * r.cells; w += r.cells; } return [y, s / w]; });
  const wet = yt.slice().sort((a, b) => b[1] - a[1]).slice(0, 3), dry = yt.slice().sort((a, b) => a[1] - b[1]).slice(0, 3);
  $('#rnSum').innerHTML = `<div style="margin-bottom:6px">Wettest districts (average yearly rain, ${RNY[0]}-${RLAST}):</div>` +
    top.map(r => `<div class="dr" data-rn="${r.slug}" style="grid-template-columns:1fr 70px"><span class="n">${r.name}</span><span class="v">${Math.round(r.normal_total).toLocaleString()} mm</span></div>`).join('') +
    `<div style="margin-top:8px">Wettest years for Assam: ${wet.map(([y, v]) => `<b>${y}</b> (${Math.round(v).toLocaleString()} mm)`).join(', ')}<br>Driest: ${dry.map(([y, v]) => `<b>${y}</b> (${Math.round(v).toLocaleString()} mm)`).join(', ')}</div>`;
  for (const el of document.querySelectorAll('[data-rn]')) { const d = dists.find(x => x.slug === el.dataset.rn); el.onmouseenter = () => setHover(d); el.onclick = () => focusDistrict(d); }
} else $('#rnCard').hidden = true;
if (IL) {
  const D = IL.districts, tally = {}; for (const r of D) tally[r.worst_year] = (tally[r.worst_year] || 0) + 1;
  const top = D.slice().sort((a, b) => b.floodedfrac_max - a.floodedfrac_max).slice(0, 5);
  $('#ilSum').innerHTML = `<div style="margin-bottom:6px">Most flood-prone (share flooded at the yearly peak, 2010-2022 average):</div>` +
    top.map(r => `<div class="dr" data-il="${r.slug}" style="grid-template-columns:1fr 50px"><span class="n">${r.name}${r.small ? ' <span style="color:#ffd43b">†</span>' : ''}</span><span class="v">${(100 * r.floodedfrac_max).toFixed(0)}%</span></div>`).join('') +
    `<div style="margin-top:8px">Worst year by district: ${Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([y, n]) => `<b>${y}</b> (${n})`).join(', ')}</div>`;
  for (const el of document.querySelectorAll('[data-il]')) { const d = dists.find(x => x.slug === el.dataset.il); el.onmouseenter = () => setHover(d); el.onclick = () => focusDistrict(d); }
} else $('#ilCard').hidden = true;
// population check card: summary + scatter of gap vs water share (parent groups)
if (PC) {
  const sm = PC.meta.summary;
  if (sm.y2025) { $('#popCard .t .sub').textContent = 'WorldPop 2025 vs MoHFW 2025'; }
  $('#popSum').innerHTML = sm.y2025
    ? `<b>WorldPop 2025</b>: river districts off by ${sm.y2025.river_mean_abs_gap_pct}% on average, others by ${sm.y2025.nonriver_mean_abs_gap_pct}% (r = ${sm.y2025.corr_water_vs_gap}). <b>WorldPop 2020</b>: ${sm.river_mean_abs_gap_pct}% vs ${sm.nonriver_mean_abs_gap_pct}% (r = ${sm.corr_water_vs_gap}). No river effect in either year.<div style="margin-top:6px;color:#ffd43b">2025 is WorldPop's alpha release and moves people between districts far more than 5 years of growth explains (Golaghat +62%, Dhubri −37% vs its own 2020), so treat 2025 district figures with caution.</div>`
    : `River districts differ from the official figures by <b>${sm.river_mean_abs_gap_pct}%</b> on average, other districts by <b>${sm.nonriver_mean_abs_gap_pct}%</b>. Correlation of gap with water share: <b>${sm.corr_water_vs_gap}</b>, so no river effect at district level.`;
  const has25 = PC.groups[0].share_gap_wp2025_pct != null, gk = has25 ? 'share_gap_wp2025_pct' : 'share_gap_wp2020_pct';
  const G = PC.groups, X = v => 34 + v / 30 * 254, gm = Math.max(...G.map(g => Math.abs(g[gk])), 10), Y = v => 78 - v / gm * 64;
  let h = `<line x1="34" y1="78" x2="290" y2="78" stroke="rgba(255,255,255,.25)"/><line x1="34" y1="12" x2="34" y2="146" stroke="rgba(255,255,255,.12)"/>`;
  for (const t of [-gm, 0, gm]) h += `<text x="30" y="${Y(t) + 3}" fill="#8fa1b5" font-size="8" text-anchor="end">${t > 0 ? '+' : ''}${Math.round(t)}%</text>`;
  for (const t of [0, 10, 20, 30]) h += `<text x="${X(t)}" y="158" fill="#8fa1b5" font-size="8" text-anchor="middle">${t}%</text>`;
  h += `<text x="290" y="168" fill="#5f7186" font-size="8" text-anchor="end">water share of district</text><text x="38" y="10" fill="#5f7186" font-size="8">WorldPop higher</text><text x="38" y="145" fill="#5f7186" font-size="8">WorldPop lower</text>`;
  const boxes = G.map(g => { const x = X(Math.min(g.water_share, 30)), y = Y(g[gk]); return [x - 4, y - 4, x + 4, y + 4]; }), hit = b => boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
  for (const g of G) { const x = X(Math.min(g.water_share, 30)), y = Y(g[gk]);
    h += `<circle cx="${x}" cy="${y}" r="4" fill="${g.river ? '#4dabf7' : '#adb5bd'}" fill-opacity=".85"><title>${g.members.join(' + ')}: ${g[gk] > 0 ? '+' : ''}${g[gk]}% (water ${g.water_share}%)</title></circle>`; }
  for (const g of G.slice().sort((a, b) => Math.abs(b[gk]) - Math.abs(a[gk]))) {   // biggest gaps get names first; no overlaps (hover a dot for the rest)
    const x = X(Math.min(g.water_share, 30)), y = Y(g[gk]), w = g.group.length * 4.3;
    for (const [lx, a] of [[x + 6, 'start'], [x - 6, 'end']]) { const b = a === 'start' ? [lx, y - 5, lx + w, y + 4] : [lx - w, y - 5, lx, y + 4];
      if (b[0] < 34 || b[2] > 296 || hit(b)) continue; boxes.push(b); h += `<text x="${lx}" y="${y + 3}" fill="#c3ccd6" font-size="8" text-anchor="${a}">${g.group}</text>`; break; } }
  $('#popChart').innerHTML = h;
} else $('#popCard').hidden = true;
// foldable cards (data-fold="open|closed" in index.html): tap the title; the choice is remembered on this device
for (const c of document.querySelectorAll('.card[data-fold]')) { const t = c.querySelector('.t'); if (!t) continue;
  let open = c.dataset.fold === 'open'; try { const v = localStorage.getItem('fold:' + c.id); if (v) open = v === '1'; } catch {}
  const car = document.createElement('span'); car.style.cssText = 'margin-right:6px;color:var(--mute);transition:transform .2s;display:inline-block'; car.textContent = '▾'; t.firstElementChild.prepend(car);
  const set = o => { open = o; car.style.transform = o ? '' : 'rotate(-90deg)'; for (const k of c.children) if (k !== t) k.style.display = o ? '' : 'none'; try { localStorage.setItem('fold:' + c.id, o ? '1' : '0'); } catch {} };
  t.style.cursor = 'pointer'; t.onclick = e => { if (e.target.closest('a,input,label,select')) return; set(!open); }; set(open); }
// surface segmented control drives the (hidden) select
for (const b of document.querySelectorAll('#surfSeg button')) b.onclick = () => {
  document.querySelectorAll('#surfSeg button').forEach(x => x.classList.toggle('on', x === b));
  $('#surf').value = b.dataset.v; $('#surf').dispatchEvent(new Event('change')); };

$('#exag').oninput = e => { world.scale.y = +e.target.value; $('#exagV').textContent = e.target.value + '×'; for (const s of labels.children) s.position.y = s.userData.z * world.scale.y; };
// ---------------------------------------------------------------- zoom into a district, patching its detailed model into the state map
const idTex = (() => {   // district id raster (R = 7 * (index+1)) at overview resolution, same orientation as the surface texture
  const cv = document.createElement('canvas'); cv.width = nx; cv.height = ny; const x = cv.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, nx, ny);
  (dists || []).forEach((d, k) => { x.fillStyle = `rgb(${7 * (k + 1)},0,0)`; x.beginPath();
    for (const r of d.rings) { for (let i = 0; i < r.length; i += 2) { const px = r[i] / res, py = (H - r[i + 1]) / res; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.closePath(); }
    x.fill('evenodd'); });
  const t = new THREE.CanvasTexture(cv); t.flipY = true; t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; })();
HOLE.uDist.value = idTex;
const FC = await loadForecast();
setupForecast({ FC, card: $('#fcCard'), world, meta, W, H, zAt, dists, U: HOLE, camera, renderer });
const AL = await loadAlerts();
// alert mode for phones (?alert=<district>): hide the panels, move the alert card into a bottom sheet, fly to the district
const ALERT_D = new URLSearchParams(location.search).get('alert');
if (ALERT_D) { document.body.classList.add('alertmode'); $('#alSheet').appendChild($('#alCard')); }
const alerts = await setupAlertsOverview({ AL, card: $('#alCard'), world, g, makeDrape, meta, W, H, zAt, dists, U: HOLE, camera, focusDistrict });
// the story and the demo tell their own flood: today's alert shading and labels stay off while they play
{ const q = new URLSearchParams(location.search), a = $('#alOn'); if ((q.has('story') || q.has('tour') || q.has('demo')) && a && a.checked) { a.checked = false; a.dispatchEvent(new Event('change')); } }
// alerts and the forecast-lead layer share the district tint: switching one on switches the other off
$('#fcOn') && $('#fcOn').addEventListener('change', e => { const a = $('#alOn'); if (e.target.checked && a && a.checked) { a.checked = false; a.dispatchEvent(new Event('change')); } });
$('#alOn') && $('#alOn').addEventListener('change', e => { const f = $('#fcOn'); if (e.target.checked && f && f.checked) { f.checked = false; f.dispatchEvent(new Event('change')); } });
let focused = null, patch = null, tween = null, patchToken = 0;
const easeIO = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function flyTo(target, camPos, ms = 1400) { tween = { t0: performance.now(), ms, T0: controls.target.clone(), C0: camera.position.clone(), T1: target, C1: camPos }; }
function stepTween(now) { if (!tween) return; const k = Math.min(1, (now - tween.t0) / tween.ms), e = easeIO(k);
  controls.target.lerpVectors(tween.T0, tween.T1, e); camera.position.lerpVectors(tween.C0, tween.C1, e); if (k >= 1) tween = null; }
const home = { T: controls.target.clone(), C: camera.position.clone() };
function ringBounds(d) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const r of d.rings) for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); }
  return [x0, y0, x1, y1]; }
function focusDistrict(d, ms = 1400) {
  if (!d) return; const k = dists.indexOf(d);
  focused = d; HOLE.uSel.value = -1; showInfo(d); markRow(d);
  const [x0, y0, x1, y1] = ringBounds(d), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, size = Math.max(x1 - x0, (y1 - y0) * camera.aspect * 0.8);
  const tgt = pos(cx, cy, zAt(cx, cy) * world.scale.y);
  const off = camera.position.clone().sub(controls.target); off.y = 0; if (off.lengthSq() < 1) off.set(0, 0, 1); off.normalize();
  const dist = size * 1.05, tilt = 50 * Math.PI / 180;
  flyTo(tgt, tgt.clone().add(off.multiplyScalar(dist * Math.sin(tilt))).add(new THREE.Vector3(0, dist * Math.cos(tilt), 0)), ms);
  loadPatch(d, k);
  dispatchEvent(new CustomEvent('ov-focus', { detail: d }));
}
window.__ov = { unfocus, focusDistrict, flyTo, home, camera, controls, get dists() { return dists; }, world, g, makeDrape, meta, W, H, mask, zAt, U: HOLE, FC };
// plain-language story for non-specialists: June 2022 flood water + when the forecast would have warned each district
const playStory = () => { const a = $('#alOn'); if (a && a.checked) { a.checked = false; a.dispatchEvent(new Event('change')); }
  return import('./story2022.js?v=3').then(m => m.playFlood2022(window.__ov)); };
if ($('#fcCard') && FC) { const b = document.createElement('button'); b.textContent = '▶ Play the June 2022 flood story'; b.style.cssText = 'width:100%;margin-top:8px;padding:8px;border-radius:8px;border:0;background:#1c7ed6;color:#fff;font-weight:600;cursor:pointer';
  b.onclick = playStory; $('#fcCard').insertBefore(b, $('#fcCard').children[2]); }
if (new URLSearchParams(location.search).get('story') === '2022') playStory();
// guided tour for visitors / funders (index.html?tour): self-running case for the forecast on the 3D map
if (new URLSearchParams(location.search).has('tour')) { const a = $('#alOn'); if (a && a.checked) { a.checked = false; a.dispatchEvent(new Event('change')); }
  import('./tour.js?v=19').then(m => m.playTour(window.__ov)); }
if (ALERT_D) setTimeout(() => { const i = AL ? AL.districts.findIndex(x => x.slug === ALERT_D) : -1, d = (dists || []).find(x => x.slug === ALERT_D);
  if (alerts && i >= 0) alerts.open(i); else if (d) focusDistrict(d, 3000); }, 800);   // phone alert link: open the district's alert and fly there
if (new URLSearchParams(location.search).has('demo')) import('./demo.js?v=14');
// desktop: the alert-system dashboard around the map (top bar, alert list, brief/detail, 15-day outlook); the analysis panel moves to "Layers"
{ const q = new URLSearchParams(location.search); if (innerWidth >= 900 && !q.has('story') && !q.has('tour') && !q.has('demo') && !ALERT_D && !q.has('classic'))
  import('./ops.js?v=18').then(m => m.setupOps({ AL, FC, dists, alerts, ov: window.__ov, playStory })); }
// free 3D map on an upright phone: a small 'turn sideways' pill (the story and demo ask with a full prompt instead)
{ const q = new URLSearchParams(location.search); if (!q.has('story') && !q.has('demo') && !q.has('alert')) import('./rotate.js').then(m => m.hintRotate()); }

// enter a district's full 3D model from here without a cut: fly in (its files load meanwhile), keep this frame on screen
// (sessionStorage 'ovSnap'), and open district.html at the same camera (?cam=lon,lat,offset metres,height scale); the district
// page shows the kept frame until its own scene has drawn, then fades into it
let entering = false;
const PREFETCH = ['meta.json', 'dem.f32', 'lc.u8', 'mask.u8', 'layers.json', 'bld.bin', 'bldp.bin', 'trees.bin', 'boundary.json', 'ctx.json', 'ctx.u16', 'ctx.jpg', 'mat/tiles.json', 'mat/preview.png'];
const frame = () => new Promise(r => requestAnimationFrame(r));
async function enterDistrict(d, extra = '') {   // extra: more query, e.g. '&deep=2022-06-17' for the tour's deep dive
  if (entering || !d || !builtSet.has(d.slug)) return; entering = true;
  const b = `${window.DIST_BASE || 'districts/'}${d.slug}/`; PREFETCH.forEach(f => fetch(b + f).catch(() => {}));
  document.body.classList.add('entering');
  if (focused !== d) focusDistrict(d, 1700);
  let t0 = performance.now(); while ((tween || !patch) && performance.now() - t0 < 6000) await frame();
  const T = controls.target.clone(); flyTo(T, T.clone().lerp(camera.position, 0.72), 900);   // ease in a little closer
  t0 = performance.now(); while (tween && performance.now() - t0 < 2000) await frame();
  renderer.render(scene, camera);
  try { sessionStorage.setItem('ovSnap', renderer.domElement.toDataURL('image/jpeg', 0.85)); } catch { try { sessionStorage.removeItem('ovSnap'); } catch {} }
  const [ow, os, oe, on] = meta.bbox, lon = ow + controls.target.x / W * (oe - ow), lat = os + -controls.target.z / H * (on - os);
  const o = camera.position.clone().sub(controls.target);
  location.href = `district.html?d=${d.slug}&cam=${[lon.toFixed(5), lat.toFixed(5), o.x.toFixed(0), o.y.toFixed(0), o.z.toFixed(0), world.scale.y].join(',')}${extra}`;
}
addEventListener('pageshow', e => { if (e.persisted) { entering = false; document.body.classList.remove('entering'); } });   // came back with the browser's Back
// every "open the 3D model" link on this page takes the same smooth route
document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href^="district.html?d="]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const s = new URL(a.href).searchParams.get('d'), d = dists.find(x => x.slug === s); if (d && builtSet.has(s)) { e.preventDefault(); enterDistrict(d); } });
window.__ov.enter = enterDistrict;

function unfocus() { if (!document.body.classList.contains('alertmode')) $('#left').style.display = ''; focused = null; HOLE.uSel.value = -1; dropPatch(); markRow(null); flyTo(home.T.clone(), home.C.clone()); $('#info').innerHTML = ''; dispatchEvent(new Event('ov-unfocus')); }
addEventListener('keydown', e => { if (e.key === 'Escape' && focused) unfocus(); });
function dropPatch() { if (patch) { world.remove(patch); patch.geometry.dispose(); patch.material.map && patch.material.map.dispose(); patch.material.dispose(); patch = null; } }
async function loadPatch(d, k) {
  const my = ++patchToken; dropPatch();
  if (!builtSet.has(d.slug)) return;
  const b = `${window.DIST_BASE || 'districts/'}${d.slug}/`;
  try {
    const m = await json(b + 'meta.json'); if (my !== patchToken) return;
    const [dz, mk, tx] = await Promise.all([bin(b + 'dem.f32', Float32Array), bin(b + 'mask.u8', Uint8Array),
      new THREE.TextureLoader().loadAsync(b + (m.v2 || m.mat ? 'mat/preview.png' : 'tex.jpg')).catch(() => null)]);
    if (my !== patchToken || !dz) return;
    const dnx = m.nx, dny = m.ny, st = Math.max(1, Math.ceil(Math.sqrt(dnx * dny / 1.0e6)));
    const gx = Math.floor((dnx - 1) / st) + 1, gy = Math.floor((dny - 1) / st) + 1;
    const [ow, os, oe, on] = meta.bbox, [dw, ds, de, dn] = m.bbox;
    const P = new Float32Array(gx * gy * 3), UV = new Float32Array(gx * gy * 2);
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
      const ii = Math.min(dnx - 1, i * st), jj = Math.min(dny - 1, j * st), v = j * gx + i;
      const lon = dw + (ii + 0.5) / dnx * (de - dw), lat = dn - (jj + 0.5) / dny * (dn - ds);
      const x = (lon - ow) / (oe - ow) * W, y = (lat - os) / (on - os) * H;
      P[v * 3] = x; P[v * 3 + 1] = dz[jj * dnx + ii] + 4; P[v * 3 + 2] = -y;
      UV[v * 2] = (ii + 0.5) / dnx; UV[v * 2 + 1] = 1 - (jj + 0.5) / dny; }
    const I = [], inM = (i, j) => !mk || mk[Math.min(dny - 1, j * st) * dnx + Math.min(dnx - 1, i * st)] > 0;
    for (let j = 0; j + 1 < gy; j++) for (let i = 0; i + 1 < gx; i++) {
      if (!(inM(i, j) || inM(i + 1, j) || inM(i, j + 1) || inM(i + 1, j + 1))) continue;
      const a = j * gx + i; I.push(a, a + gx, a + 1, a + 1, a + gx, a + gx + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
    g.setIndex(new THREE.BufferAttribute(gx * gy > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1)); g.computeVertexNormals();
    if (tx) { tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; }
    const mat = new THREE.MeshLambertMaterial({ map: tx || null, color: tx ? 0xffffff : 0x7fa86a });
    patch = new THREE.Mesh(g, mat); patch.renderOrder = 1; world.add(patch);
    HOLE.uSel.value = 7 * (k + 1);       // cut the coarse surface only once the detailed patch is in
  } catch (e) { console.warn('patch failed', d.slug, e); }
}

wireClouds($('#clBox'), new Clouds({ bbox: meta.bbox, W, H, parent: world, maxPx: 2048 }));

let fr = 0;
function declutter() { const boxes = [];
  const L = labels.children.map((s, k) => [s, (dists[k] || {}).area_km2 || 0]).sort((a, b) => b[1] - a[1]);
  for (const [s] of L) { tmpL.copy(s.position).project(camera); s.visible = false; if (tmpL.z > 1) continue;
    const x = (tmpL.x + 1) * innerWidth / 2, y = (1 - tmpL.y) * innerHeight / 2, w = s.material.map.image.width * 0.14, h = 9;
    const b = [x - w, y - 2 * h, x + w, y]; if (boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) continue; boxes.push(b); s.visible = true; } }
renderer.setAnimationLoop(now => { stepTween(now); controls.update(); if ((fr++ & 7) === 0) declutter(); renderer.render(scene, camera); });
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
