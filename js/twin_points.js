// "Point cloud" look: a classified, LiDAR-style cloud synthesized from free data (FABDEM 30 m, ESA WorldCover,
// footprints, OSM). Not a survey; no tree heights (none measured). Two tiers: a district-wide base cloud + a dense tile around the camera target.
import * as THREE from 'three';

// class id = index: [key, name, what it is, source (heights included), colour]. Every point's class + height come from a file.
const CLS = [
  ['water', 'Water', 'Rivers, beels and wetland water', 'ESA WorldCover 2021, 10 m + surface map; height FABDEM 30 m, averaged over the water body', '#2f7dff'],
  ['stream', 'Streams and canals', 'Mapped waterways too narrow for the land cover', 'OpenStreetMap waterways; height FABDEM 30 m', '#7cc4ff'],
  ['bank', 'River banks / channel edges', 'Land within 60 m of open water', 'Derived from the water map; height FABDEM 30 m', '#f2c14e'],
  ['crop', 'Cropland', 'Paddy and other fields, drawn at ground level', 'ESA WorldCover 2021, 10 m; height FABDEM 30 m (no crop height data)', '#c8e85a'],
  ['grass', 'Grass, shrub and wetland', 'Low cover, drawn at ground level', 'ESA WorldCover 2021, 10 m; height FABDEM 30 m', '#7fd36b'],
  ['tcov', 'Tree cover (ESA WorldCover 2021)', 'Tree-covered land, drawn at ground level', 'ESA WorldCover 2021, 10 m; height FABDEM 30 m. Tree heights: no measured data yet (Meta / WRI 1 m canopy height map is a possible source)', '#2e9e5a'],
  ['bld', 'Buildings', 'Roof and wall points over each footprint', 'Footprints: Google / Microsoft / OSM. Height: estimated by our build pipeline from building type and size (OSM height tags for N buildings)', '#ff4a3d'],
  ['road', 'Roads', 'Mapped roads at their width', 'OpenStreetMap; width from the OSM tag, else the class default used by the 3D model; height FABDEM 30 m', '#c9ccd4'],
  ['ground', 'Built-up and bare ground', 'Ground in towns, sand bars, bare soil', 'ESA WorldCover 2021, 10 m; height FABDEM 30 m', '#b07a4a'],
];
const NC = CLS.length, BG = 0x060a16, TILE = 6000, NEAR = 7500, BLD_DEF = 3.5;   // 3.5 m: the 3D model's default for a building without height
const RW = { motorway: 14, trunk: 12, primary: 10, secondary: 8, tertiary: 6.5, residential: 5, track: 3, other: 4 };

function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const tick = () => new Promise(r => setTimeout(r));

class Buf {   // growable xyz (world coords) + class + height above ground (dm, u8)
  constructor(cap) { this.cap = cap; this.n = 0; this.p = new Float32Array(cap * 3); this.c = new Uint8Array(cap); this.h = new Uint8Array(cap); this.cnt = new Array(NC).fill(0); this.noH = 0; }
  push(x, y, z, c, hag) {
    if (this.n === this.cap) { const k = this.cap * 2, p = new Float32Array(k * 3), cc = new Uint8Array(k), h = new Uint8Array(k);
      p.set(this.p); cc.set(this.c); h.set(this.h); Object.assign(this, { p, c: cc, h, cap: k }); }
    const n = this.n++; this.p[n * 3] = x; this.p[n * 3 + 1] = z; this.p[n * 3 + 2] = -y; this.c[n] = c; this.h[n] = Math.min(255, Math.max(0, hag * 10)); this.cnt[c]++;
  }
}

function material() {
  const cols = CLS.map(c => new THREE.Color(c[4]));   // sRGB hex -> linear (OutputPass converts back)
  return new THREE.ShaderMaterial({
    fog: false, transparent: false,
    uniforms: { uVis: { value: new Array(NC).fill(1) }, uCol: { value: cols }, uSize: { value: 8 }, uScale: { value: 500 }, uTile: { value: new THREE.Vector4(1, 1, 0, 0) } },
    vertexShader: `attribute float cls; attribute float hag;
      uniform float uVis[${NC}]; uniform vec3 uCol[${NC}]; uniform float uSize, uScale; uniform vec4 uTile; varying vec3 vC;
      void main(){ int c = int(cls + 0.5); vec2 p = vec2(position.x, -position.z);
        if (uVis[c] < 0.5 || (p.x > uTile.x && p.x < uTile.z && p.y > uTile.y && p.y < uTile.w)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
        vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(uSize * uScale / -mv.z, 1.4, 4.5);
        float r = fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);   // fake return intensity
        vC = uCol[c] * (0.72 + 0.42 * clamp(hag * 25.5 / 18.0, 0.0, 1.0)) * (0.82 + 0.3 * r); }`,
    fragmentShader: `varying vec3 vC; void main(){ vec2 d = gl_PointCoord - 0.5; if (dot(d, d) > 0.25) discard; gl_FragColor = vec4(vC, 1.0); }`,
  });
}

export async function setupPoints(A, ui) {
  const { dem, lc, mask, matGrid, nx, ny, res, W, H, zAt, world, scene, renderer, camera, controls, layers, bld, meta } = A;
  const small = innerWidth < 900, N = nx * ny;
  let G = null, base = null, near = null, mat = null, matN = null, saved = null, onNow = false, built = null, tileTok = 0, tile = null;

  // ---------------------------------------------------------------- per-cell grids: water, distance in / out, water level
  async function grids() {
    ui.status('Point cloud: reading water and land cover');
    const wat = new Uint8Array(N), sx = matGrid.w / nx, sy = matGrid.h / ny;
    for (let j = 0; j < ny; j++) { const mj = Math.min(matGrid.h - 1, Math.floor((j + 0.5) * sy)) * matGrid.w;
      for (let i = 0; i < nx; i++) { const k = j * nx + i; wat[k] = matGrid.data[mj + Math.min(matGrid.w - 1, Math.floor((i + 0.5) * sx))] === 1 || (lc && lc[k] === 80) ? 1 : 0; } }
    const dist = want => {   // 2-pass chamfer distance (cells) to the nearest cell with wat != want, capped 30
      const d = new Float32Array(N); for (let k = 0; k < N; k++) d[k] = wat[k] === want ? 30 : 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (!d[k]) continue; let v = d[k];
        if (i) v = Math.min(v, d[k - 1] + 1); if (j) { v = Math.min(v, d[k - nx] + 1); if (i) v = Math.min(v, d[k - nx - 1] + 1.41); if (i < nx - 1) v = Math.min(v, d[k - nx + 1] + 1.41); } d[k] = v; }
      for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) { const k = j * nx + i; if (!d[k]) continue; let v = d[k];
        if (i < nx - 1) v = Math.min(v, d[k + 1] + 1); if (j < ny - 1) { v = Math.min(v, d[k + nx] + 1); if (i < nx - 1) v = Math.min(v, d[k + nx + 1] + 1.41); if (i) v = Math.min(v, d[k + nx - 1] + 1.41); } d[k] = v; }
      return d; };
    const dIn = dist(1); await tick(); const dOut = dist(0); await tick();
    // water level: box mean (r 4) of the DEM over water cells, via integral images
    const S = new Float64Array((nx + 1) * (ny + 1)), C = new Float64Array((nx + 1) * (ny + 1)), X = nx + 1;
    for (let j = 0; j < ny; j++) { let s = 0, c = 0; for (let i = 0; i < nx; i++) { const k = j * nx + i; if (wat[k]) { s += dem[k]; c++; }
      S[(j + 1) * X + i + 1] = S[j * X + i + 1] + s; C[(j + 1) * X + i + 1] = C[j * X + i + 1] + c; } }
    const level = new Float32Array(N), R = 4;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (!wat[k]) continue;
      const a = Math.max(0, i - R), b = Math.max(0, j - R), e = Math.min(nx, i + R + 1), f = Math.min(ny, j + R + 1);
      const s = S[f * X + e] - S[b * X + e] - S[f * X + a] + S[b * X + a], c = C[f * X + e] - C[b * X + e] - C[f * X + a] + C[b * X + a]; level[k] = s / c; }
    return { wat, dIn, dOut, level };
  }
  const cellK = (x, y) => { const i = Math.floor(x / res), j = Math.floor((H - y) / res); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  const ins = k => k >= 0 && (!mask || mask[k] === 1);

  // ---------------------------------------------------------------- generator: all classes inside box [x0,y0,x1,y1]
  async function gen(g, box, o, tok) {
    const [x0, y0, x1, y1] = box, rnd = rng(o.seed), B = new Buf(o.cap); let tY = performance.now();
    const yieldy = async (msg, f) => { if (performance.now() - tY < 30) return true; if (msg) ui.status(`Point cloud: ${msg} ${Math.round(f * 100)}%`); await tick(); tY = performance.now(); return tok == null || tok === tileTok; };
    const inB = (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
    // ground, water, vegetation from cells
    const i0 = Math.max(0, Math.floor(x0 / res)), i1 = Math.min(nx, Math.ceil(x1 / res)), j0 = Math.max(0, Math.floor((H - y1) / res)), j1 = Math.min(ny, Math.ceil((H - y0) / res));
    for (let j = j0; j < j1; j++) {
      if (!await yieldy(o.label && 'terrain', (j - j0) / (j1 - j0) * 0.6)) return null;
      for (let i = i0; i < i1; i++) { const k = j * nx + i; if (mask && !mask[k]) continue;
        const L = lc ? lc[k] : 0, wat = g.wat[k], cl = wat ? 0 : g.dOut[k] <= 2 ? 2 : L === 40 ? 3 : L === 20 || L === 30 || L === 90 || L === 95 || L === 100 ? 4 : L === 10 ? 5 : 8;
        for (let n = Math.floor(o.dens + rnd()); n > 0; n--) {   // points spread within the 30 m cell
          const x = (i + rnd()) * res, y = H - (j + rnd()) * res; if (!inB(x, y)) continue;
          B.push(x, y, wat ? g.level[k] : zAt(x, y), cl, 0);
        } } }
    // buildings: roof grid at bsp spacing + a few wall points (tile only)
    if (bld) { const nB = Math.floor(bld.length / 6);
      for (let b = 0; b < nB; b++) { if ((b & 8191) === 0 && !await yieldy(o.label && 'buildings', 0.75 + b / nB * 0.15)) return null;
        const o6 = b * 6, cx = bld[o6], cy = bld[o6 + 1]; if (!inB(cx, cy)) continue; const k = cellK(cx, cy); if (!ins(k) || g.wat[k]) continue;
        const w = Math.max(2, bld[o6 + 2]), l = Math.max(2, bld[o6 + 3]), an = bld[o6 + 4], hd = bld[o6 + 5] > 0, h = hd ? bld[o6 + 5] : BLD_DEF, c = Math.cos(an), s = Math.sin(an), gz = zAt(cx, cy);
        if (!hd) B.noH++; const m = Math.max(1, Math.round(w * l / (o.bsp * o.bsp)));
        for (let q = 0; q < m; q++) { const u = (rnd() - 0.5) * w, v = (rnd() - 0.5) * l; B.push(cx + c * u - s * v, cy + s * u + c * v, gz + h, 6, h); }
        if (o.walls) { const per = 2 * (w + l), mw = Math.round(per * h / (o.bsp * o.bsp * 3));
          for (let q = 0; q < mw; q++) { let t = rnd() * per, u, v; if (t < w) { u = t - w / 2; v = -l / 2; } else if ((t -= w) < l) { u = w / 2; v = t - l / 2; } else if ((t -= l) < w) { u = w / 2 - t; v = l / 2; } else { u = -w / 2; v = l / 2 - (t - w); }
            const z = rnd() * h; B.push(cx + c * u - s * v, cy + s * u + c * v, gz + z, 6, z); } } } }
    // roads + small streams along their lines
    const line = (p, w, sp, cls, dz) => { for (let q = 0; q + 3 < p.length; q += 2) { const ax = p[q], ay = p[q + 1], bx = p[q + 2], by = p[q + 3];
      if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) continue;
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy); if (L < 0.1) continue; const nxv = -dy / L, nyv = dx / L;
      for (let m = Math.floor(L / sp + rnd()); m > 0; m--) { const t = rnd(), e = (rnd() - 0.5) * w, x = ax + dx * t + nxv * e, y = ay + dy * t + nyv * e;
        if (!inB(x, y)) continue; const k = cellK(x, y); if (!ins(k) || (cls === 1 && g.wat[k])) continue; B.push(x, y, zAt(x, y) + dz, cls, 0); } } };
    for (const r of (layers && layers.roads) || []) line(r.p, r.w || RW[r.c] || 4, o.rsp / Math.max(1, (r.w || RW[r.c] || 4) / 4), 7, 0);
    if (!await yieldy(o.label && 'roads', 0.95)) return null;
    for (const r of (layers && layers.waterways) || []) line(r.p, r.w || (r.c === 'river' ? 16 : r.c === 'canal' ? 8 : 4), o.rsp * 1.5, 1, 0);
    return B;
  }

  function toPoints(B, m) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(B.p.subarray(0, B.n * 3), 3));
    geo.setAttribute('cls', new THREE.BufferAttribute(B.c.subarray(0, B.n), 1));
    geo.setAttribute('hag', new THREE.BufferAttribute(B.h.subarray(0, B.n), 1, true));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(W / 2, 100, -H / 2), Math.hypot(W, H));
    const P = new THREE.Points(geo, m); P.frustumCulled = false;
    P.onBeforeRender = (r, s, cam) => { const v = new THREE.Vector2(); r.getDrawingBufferSize(v); m.uniforms.uScale.value = v.y * cam.projectionMatrix.elements[5] / 2; };
    return P;
  }

  // ---------------------------------------------------------------- panel
  const vis = new Array(NC).fill(1);
  function panel() {
    const cnt = new Array(NC).fill(0); for (const B of [base && base.B, near && near.B]) if (B) for (let c = 0; c < NC; c++) cnt[c] += B.cnt[c];
    const tot = cnt.reduce((a, b) => a + b, 0), fmt = v => v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : String(v);
    const nv = vis.reduce((a, b) => a + b, 0), noH = base ? base.B.noH : 0;
    ui.side.innerHTML = `<div style="font:600 13px system-ui;margin:2px 0 2px">LiDAR-style data classification</div>
      <div style="font:12px system-ui;opacity:.75;margin-bottom:8px">${nv} visible layers · ${fmt(tot)} points</div>
      ${CLS.map((c, k) => `<label style="display:grid;grid-template-columns:14px 1fr auto 18px;gap:8px;align-items:center;padding:5px 0;border-top:1px solid #ffffff14;cursor:pointer;opacity:${vis[k] ? 1 : 0.45}">
        <span style="width:10px;height:10px;border-radius:50%;background:${c[4]};box-shadow:0 0 6px ${c[4]}"></span>
        <span><span style="font:600 12px system-ui">${c[1]}</span><br><span style="font:11px system-ui;opacity:.7">${c[2]}</span><br><span style="font:10px system-ui;opacity:.5">Source: ${c[3].replace('for N buildings', `for ${(meta.counts && meta.counts.buildings && meta.counts.buildings.osm_height_tagged) || 0} buildings`)}${k === 6 && noH ? `; ${fmt(noH)} without height use ${BLD_DEF} m` : ''}</span></span>
        <span style="font:11px ui-monospace,monospace;opacity:.8">${fmt(cnt[k])}</span>
        <input type="checkbox" data-k="${k}" ${vis[k] ? 'checked' : ''}></label>`).join('')}
      <div style="font:11px system-ui;opacity:.6;margin-top:10px;line-height:1.4">Built from free data (FABDEM 30 m, ESA WorldCover, building footprints, OpenStreetMap), not a LiDAR survey. Points spread within each 30 m cell; each point's class and height come from the source on its row. Counts are the points drawn now; denser points load around the view when you zoom in.</div>`;
    ui.side.querySelectorAll('input[data-k]').forEach(el => el.onchange = () => { vis[+el.dataset.k] = el.checked ? 1 : 0; for (const m of [mat, matN]) if (m) m.uniforms.uVis.value = vis.slice(); panel(); });
    ui.legend.innerHTML = CLS.filter((c, k) => vis[k]).map(c => `<span style="display:inline-flex;align-items:center;gap:4px;margin-right:10px;font:11px system-ui"><span style="width:8px;height:8px;border-radius:50%;background:${c[4]}"></span>${c[1]}</span>`).join('');
  }

  // ---------------------------------------------------------------- build (lazy) + near tile
  async function build() {
    const t0 = performance.now();
    G = await grids();
    let nIn = 0; for (let k = 0; k < N; k++) if (!mask || mask[k]) nIn++;
    const budget = small ? 0.5e6 : 1.0e6, dens = Math.min(2, budget / nIn);
    mat = material(); mat.uniforms.uSize.value = res / Math.sqrt(dens) * 0.6;
    const B = await gen(G, [0, 0, W, H], { seed: 7, cap: 2e6, dens, treeKeep: small ? 0.15 : 0.3, blob: false, bsp: 14, walls: false, rsp: 30, label: true });
    base = { B, P: toPoints(B, mat) }; base.P.name = 'twin_points_base'; world.add(base.P);
    matN = material(); matN.uniforms.uSize.value = res / Math.sqrt(small ? 7 : 11) * 0.55;
    built = { ms: Math.round(performance.now() - t0), base: B.n };
    console.log('twin_points base', built);
  }
  async function nearTile(cx, cy) {
    const tok = ++tileTok, half = (small ? 0.7 : 1) * TILE / 2, box = [cx - half, cy - half, cx + half, cy + half], t0 = performance.now();
    const B = await gen(G, box, { seed: (cx * 7 + cy) | 0, cap: 1.5e6, dens: small ? 7 : 11, treeKeep: 1, blob: true, bsp: small ? 3.5 : 2.8, walls: true, rsp: 2.5 }, tok);
    if (!B || tok !== tileTok || !onNow) return;
    if (near) { world.remove(near.P); near.P.geometry.dispose(); }
    near = { B, P: toPoints(B, matN), c: [cx, cy] }; near.P.name = 'twin_points_near'; world.add(near.P);
    mat.uniforms.uTile.value.set(...box); tile = box;
    built.near = B.n; built.nearMs = Math.round(performance.now() - t0); console.log('twin_points near', built.near, built.nearMs + ' ms');
    panel(); ui.status(`Point cloud: ${(base.B.n + B.n).toLocaleString()} points (synthesized, not LiDAR)`);
  }
  let pend = 0;
  function check() {
    if (!onNow || !base) return; const t = controls.target, d = camera.position.distanceTo(t), x = t.x, y = -t.z;
    if (d < NEAR) { if (!near || Math.hypot(x - near.c[0], y - near.c[1]) > TILE * 0.22) { clearTimeout(pend); pend = setTimeout(() => nearTile(x, y), 250); }
      else if (!near.P.visible) { near.P.visible = true; mat.uniforms.uTile.value.set(...tile); } }
    else if (near && near.P.visible) { near.P.visible = false; mat.uniforms.uTile.value.set(1, 1, 0, 0); }
  }

  return {
    get stats() { return built; },
    async on() {
      if (onNow) return; onNow = true;
      saved = { bg: scene.background, tm: renderer.toneMapping, vis: new Map() };
      const keep = new Set([A.groups.labels, A.groups.pois, A.groups.bound].filter(Boolean));
      for (const o of world.children) if (!keep.has(o) && !/^twin_points/.test(o.name)) { saved.vis.set(o, o.visible); o.visible = false; }
      for (const o of scene.children) if (o !== world && !o.isLight && !o.isCamera && o.visible) { saved.vis.set(o, true); o.visible = false; }
      scene.background = new THREE.Color(BG); renderer.toneMapping = THREE.NoToneMapping;
      if (!base) await build();
      if (!onNow) return;
      base.P.visible = true; if (near) near.P.visible = true;
      panel(); ui.status(`Point cloud: ${base.B.n.toLocaleString()} points (synthesized, not LiDAR), built in ${(built.ms / 1000).toFixed(1)} s`);
      controls.addEventListener('change', check); check();
    },
    off() {
      if (!onNow) return; onNow = false; tileTok++; clearTimeout(pend); controls.removeEventListener('change', check);
      if (base) base.P.visible = false; if (near) near.P.visible = false;
      if (saved) { for (const [o, v] of saved.vis) o.visible = v; scene.background = saved.bg; renderer.toneMapping = saved.tm; saved = null; }
    },
  };
}
