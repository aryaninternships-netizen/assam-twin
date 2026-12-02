// Satellite clouds for any date since 2000: NASA GIBS MODIS true colour (Terra ~10:30, Aqua ~13:30 local overpass).
// Cloud = bright, low-saturation pixels -> density texture; drawn as a puffy translucent sheet above the terrain.
// Shared by the overview and the district models (world convention: pos(x, y, z) = (x, z, -y), world.scale.y = exaggeration).
import * as THREE from 'three';

const GIBS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi';
const LAYER = { terra: 'MODIS_Terra_CorrectedReflectance_TrueColor', aqua: 'MODIS_Aqua_CorrectedReflectance_TrueColor' };

export class Clouds {
  constructor({ bbox, W, H, parent, maxPx = 1600 }) {
    this.bbox = bbox; this.W = W; this.H = H; this.parent = parent;
    const asp = H / W; this.pw = Math.min(maxPx, Math.round(maxPx / Math.max(1, asp))); this.ph = Math.max(64, Math.round(this.pw * asp));
    this.U = { uDrift: { value: new THREE.Vector2() }, uWH: { value: new THREE.Vector2(W, H) }, uDen: { value: null }, uOpacity: { value: 0.65 }, uBase: { value: 3000 }, uThick: { value: 700 }, uSun: { value: new THREE.Vector3(-0.55, 0.72, 0.42).normalize() } };
    const seg = 220, g = new THREE.PlaneGeometry(W, H, seg, Math.max(8, Math.round(seg * asp))).rotateX(-Math.PI / 2).translate(W / 2, 0, -H / 2);
    const mat = new THREE.ShaderMaterial({ uniforms: this.U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform sampler2D uDen; uniform float uBase, uThick; uniform vec2 uDrift, uWH; varying vec2 vUv; varying float vD;
        void main() { vUv = uv - uDrift / uWH; float d = texture2D(uDen, vUv).r; vD = d;
          vec3 p = position; p.y = uBase + d * uThick;                       // denser cloud bulges up
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */`
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform sampler2D uDen; uniform float uOpacity; uniform vec3 uSun; uniform vec2 uDrift, uWH; varying vec2 vUv; varying float vD;
        void main() {
          #include <logdepthbuf_fragment>
          vec2 px = vec2(1.0) / vec2(textureSize(uDen, 0));
          float d = texture2D(uDen, vUv).r;
          if (d < 0.03) discard;
          float dx = texture2D(uDen, vUv + vec2(px.x, 0.0)).r - texture2D(uDen, vUv - vec2(px.x, 0.0)).r;
          float dy = texture2D(uDen, vUv + vec2(0.0, px.y)).r - texture2D(uDen, vUv - vec2(0.0, px.y)).r;
          vec3 n = normalize(vec3(-dx * 6.0, 1.0, dy * 6.0));
          float lit = 0.62 + 0.38 * max(dot(n, uSun), 0.0);
          vec3 c = mix(vec3(0.70, 0.73, 0.78), vec3(1.0), smoothstep(0.2, 0.9, d)) * lit;   // thin cloud greyer, thick cloud bright
          gl_FragColor = vec4(c, uOpacity * smoothstep(0.03, 0.55, d));
        }` });
    this.mesh = new THREE.Mesh(g, mat); this.mesh.renderOrder = 20; this.mesh.visible = false; this.mesh.frustumCulled = false;
    parent.add(this.mesh);
    this.cache = {};
  }
  url(date, sat) {
    const [w, s, e, n] = this.bbox;
    return `${GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=${LAYER[sat]}&STYLES=&CRS=EPSG:4326&BBOX=${s},${w},${n},${e}&WIDTH=${this.pw}&HEIGHT=${this.ph}&FORMAT=image/jpeg&TIME=${date}`;
  }
  async load(date, sat = 'terra') {
    const key = date + sat;
    if (!this.cache[key]) {
      const r = await fetch(this.url(date, sat)); if (!r.ok) throw new Error('GIBS ' + r.status);
      const bmp = await createImageBitmap(await r.blob());
      const cv = document.createElement('canvas'); cv.width = this.pw; cv.height = this.ph; const x = cv.getContext('2d'); x.drawImage(bmp, 0, 0, this.pw, this.ph);
      const im = x.getImageData(0, 0, this.pw, this.ph), d = im.data, den = new Uint8Array(this.pw * this.ph);
      let cloudy = 0, valid = 0;
      for (let k = 0; k < den.length; k++) {
        const r0 = d[k * 4], g0 = d[k * 4 + 1], b0 = d[k * 4 + 2], mx = Math.max(r0, g0, b0), mn = Math.min(r0, g0, b0);
        if (mx < 8) continue;                                                    // no-data gap between swaths
        valid++;
        const white = (mn - 95) / 140, sat = (mx - mn) / Math.max(mx, 1);      // bright and grey = cloud; green/brown land and dark water are not
        let v = Math.max(0, Math.min(1, white)) * Math.max(0, 1 - sat * 3.2);
        den[k] = Math.round(255 * Math.pow(v, 0.8)); if (v > 0.25) cloudy++;
      }
      // smooth 3x3 so the sheet is soft, not pixelated
      const w = this.pw, h = this.ph;
      const blur = (src, r) => { const o = new Uint8Array(src.length);   // separable box blur, radius r
        const tmp = new Float32Array(src.length);
        for (let j = 0; j < h; j++) { let acc = 0, n = 0; for (let i = -r; i < w + r; i++) {
          if (i + r < w) { acc += src[j * w + i + r]; n++; } if (i - r - 1 >= 0) { acc -= src[j * w + i - r - 1]; n--; } if (i >= 0 && i < w) tmp[j * w + i] = acc / n; } }
        for (let i = 0; i < w; i++) { let acc = 0, n = 0; for (let j = -r; j < h + r; j++) {
          if (j + r < h) { acc += tmp[(j + r) * w + i]; n++; } if (j - r - 1 >= 0) { acc -= tmp[(j - r - 1) * w + i]; n--; } if (j >= 0 && j < h) o[j * w + i] = acc / n; } }
        return o; };
      const sm = blur(blur(den, 2), 3);   // soft, rounded cloud edges instead of pixel cliffs
      const t = new THREE.DataTexture(sm, w, h, THREE.RedFormat, THREE.UnsignedByteType);
      t.flipY = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
      // DataTexture rows start at the top (north) of the image; the plane's uv v=1 is north, so flip rows
      const fl = new Uint8Array(sm.length); for (let j = 0; j < h; j++) fl.set(sm.subarray(j * w, (j + 1) * w), (h - 1 - j) * w); t.image.data = fl;
      this.cache[key] = { tex: t, cover: valid ? cloudy / valid : 0, valid: valid / den.length };
    }
    const c = this.cache[key]; this.U.uDen.value = c.tex; this.mesh.visible = true; return c;
  }
  hide() { this.mesh.visible = false; }
}

// panel UI: show toggle, date with day steps, Terra/Aqua, height, opacity, status line
export function wireClouds(box, clouds, { defaultDate = '2022-06-16' } = {}) {
  const today = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  box.innerHTML = `
    <label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="clOn"> Show clouds from satellite</label>
    <div class="row" style="grid-template-columns:24px 1fr 24px"><button id="clPrev" title="Previous day">‹</button><input id="clDate" type="date" min="2000-03-01" max="${today}" value="${defaultDate}" style="width:100%;box-sizing:border-box"><button id="clNext" title="Next day">›</button></div>
    <div class="row"><span>Pass</span><select id="clSat"><option value="terra">Morning (Terra ~10:30)</option><option value="aqua">Afternoon (Aqua ~13:30)</option></select><span></span></div>
    <div class="row"><span>Height km</span><input id="clH" type="range" min="1" max="10" step="0.5" value="3"><span id="clHV">3</span></div>
    <div class="row"><span>Opacity</span><input id="clOp" type="range" min="0.2" max="1" step="0.05" value="0.65"><span></span></div>
    <div id="clStat" class="note"></div>
    <div class="note" style="opacity:.75">NASA GIBS, MODIS true colour. Cloud = bright, grey pixels; a daily snapshot at the satellite pass, not a forecast.</div>`;
  const $ = s => box.querySelector(s), stat = $('#clStat');
  let tok = 0;
  const go = async () => {
    if (!$('#clOn').checked) { clouds.hide(); stat.textContent = ''; return; }
    const my = ++tok; stat.textContent = 'loading satellite image…';
    try { const c = await clouds.load($('#clDate').value, $('#clSat').value); if (my !== tok) return;
      stat.innerHTML = c.valid < 0.3 ? 'No satellite pass over this area that day (swath gap). Try the other pass or the next day.'
        : `${$('#clDate').value}: <b style="color:#fff">${Math.round(100 * c.cover)}%</b> of the area under cloud`;
    } catch (e) { if (my === tok) stat.textContent = 'Could not load satellite image (' + e.message + ').'; }
  };
  const step = n => { const d = new Date($('#clDate').value); d.setDate(d.getDate() + n); const v = d.toISOString().slice(0, 10); if (v <= today && v >= '2000-03-01') { $('#clDate').value = v; go2(); } };
  const go2 = async () => { await go(); window.dispatchEvent(new CustomEvent('wx-date', { detail: { date: $('#clDate').value, src: 'clouds' } })); };
  addEventListener('wx-date', e => { if (e.detail.src !== 'clouds') { $('#clDate').value = e.detail.date; if ($('#clOn').checked) go(); } });
  $('#clOn').onchange = go2; $('#clDate').onchange = go2; $('#clSat').onchange = go;
  $('#clPrev').onclick = () => step(-1); $('#clNext').onclick = () => step(1);
  $('#clH').oninput = e => { clouds.U.uBase.value = +e.target.value * 1000; $('#clHV').textContent = e.target.value; };
  $('#clOp').oninput = e => { clouds.U.uOpacity.value = +e.target.value; };
}
