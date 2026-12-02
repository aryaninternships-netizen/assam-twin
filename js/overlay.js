// Data overlays draped on terrain: ILDAS (WCAI 0.1 deg) layers and population. Shared by overview and district views.
import * as THREE from 'three';

const RAMPS = {
  blues: [[0, [247, 251, 255]], [0.3, [158, 202, 225]], [0.6, [66, 146, 198]], [1, [8, 48, 107]]],
  ylgnbu: [[0, [255, 255, 217]], [0.35, [127, 205, 187]], [0.7, [29, 145, 192]], [1, [12, 44, 132]]],
  viridis: [[0, [68, 1, 84]], [0.25, [59, 82, 139]], [0.5, [33, 145, 140]], [0.75, [94, 201, 98]], [1, [253, 231, 37]]],
  magma: [[0, [0, 0, 4]], [0.3, [114, 31, 129]], [0.6, [241, 96, 93]], [1, [252, 253, 191]]],
  brbg: [[0, [140, 81, 10]], [0.5, [245, 245, 245]], [1, [1, 102, 94]]],
  greens: [[0, [247, 252, 245]], [0.4, [161, 217, 155]], [0.75, [65, 171, 93]], [1, [0, 90, 50]]],
  browns: [[0, [140, 81, 10]], [0.35, [216, 179, 101]], [0.65, [128, 205, 193]], [1, [1, 102, 94]]],
};
export function ramp(name, t) {
  const r = RAMPS[name] || RAMPS.viridis; t = Math.min(Math.max(t, 0), 1);
  for (let k = 1; k < r.length; k++) if (t <= r[k][0]) {
    const [t0, c0] = r[k - 1], [t1, c1] = r[k], f = (t - t0) / (t1 - t0);
    return [0, 1, 2].map(i => Math.round(c0[i] + (c1[i] - c0[i]) * f));
  }
  return r[r.length - 1][1];
}
const norm = (v, L) => L.scale === 'log' ? Math.log10(Math.max(v, L.min || 1e-3) / Math.max(L.min, 1e-3)) / Math.log10(L.max / Math.max(L.min, 1e-3)) : (v - L.min) / (L.max - L.min);

export class Overlays {
  constructor(pkgMeta, pkgBase, mask) { this.pm = pkgMeta; this.base = pkgBase; this.mask = mask; this.cache = {}; }
  async init() {
    try { const r = await fetch('ildas/meta.json'); this.im = r.ok ? await r.json() : null; } catch { this.im = null; }
    const list = [];
    try { const r = await fetch(this.base + 'pop.f32', { method: 'HEAD' }); if (r.ok) list.push({ id: 'pop', name: 'Population density (MoHFW 2025)', group: 'Exposure', unit: 'people/km²' }); } catch {}
    try { const r = await fetch('rain/meta.json'); this.rm = r.ok ? await r.json() : null; } catch { this.rm = null; }
    if (this.rm) list.push({ id: 'imdrain', name: 'IMD daily rain (pick a day)', group: 'IMD rainfall', unit: 'mm/day' });
    if (this.im) for (const L of this.im.layers) if (L.kind === 'clim' && !/_m\d\d$/.test(L.id)) list.push({ id: L.id, name: L.name, group: 'ILDAS (2010-2022 mean)', unit: L.unit, L });
    this.list = list;
    this.years = this.im ? this.im.years : [];
    this.months = this.im ? this.im.layers.filter(L => /_m\d\d$/.test(L.id)) : [];
    return list;
  }
  ildasLayer(id) { return this.im && this.im.layers.find(L => L.id === id); }
  async rainYear(y) { const k = 'rain' + y; if (!this.cache[k]) { const r = await fetch(`rain/${y}.bin`); this.cache[k] = r.ok ? new Uint16Array(await r.arrayBuffer()) : null; } return this.cache[k]; }
  // rain on one day: canvas texture over the package bbox + area mean (mask-weighted, sampled like areaMean)
  async rainDay(date) {
    const rm = this.rm, y = +date.slice(0, 4), days = rm.days[String(y)]; if (!days) return null;
    const di = days.indexOf(date); if (di < 0) return null;
    const a = await this.rainYear(y); if (!a) return null;
    const nla = rm.lat.length, nlo = rm.lon.length, off = di * nla * nlo, dx = rm.dx, la0 = rm.lat[0], lo0 = rm.lon[0];
    const val = (lon, lat) => { const i = Math.round((lon - lo0) / dx), j = Math.round((lat - la0) / dx); if (i < 0 || j < 0 || i >= nlo || j >= nla) return NaN; const v = a[off + j * nlo + i]; return v === 65535 ? NaN : v / 10; };
    const [w, s, e, n] = this.pm.bbox, { nx, ny } = this.pm, px = 512, asp = (this.pm.height_m || ny * this.pm.res) / (this.pm.width_m || nx * this.pm.res);
    const cw = px, ch = Math.max(2, Math.round(px * asp)), cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const x = cv.getContext('2d'), img = x.createImageData(cw, ch);
    for (let r = 0; r < ch; r++) for (let c = 0; c < cw; c++) {
      const lon = w + (c + 0.5) / cw * (e - w), lat = n - (r + 0.5) / ch * (n - s), k = (r * cw + c) * 4;
      if (this.mask) { const mi = Math.floor((c + 0.5) / cw * nx), mj = Math.floor((r + 0.5) / ch * ny); if (!this.mask[mj * nx + mi]) continue; }
      const v = val(lon, lat); if (!(v >= 1)) continue;
      const t = Math.min(1, Math.log10(v) / Math.log10(200)), col = ramp('blues', 0.25 + 0.75 * t);
      img.data.set([col[0], col[1], col[2], Math.round(90 + 165 * t)], k); }
    x.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
    let sum = 0, cnt = 0; const st = Math.max(1, Math.round(Math.sqrt(nx * ny / 20000)));
    for (let j = 0; j < ny; j += st) for (let i = 0; i < nx; i += st) { if (this.mask && !this.mask[j * nx + i]) continue;
      const v = val(w + (i + 0.5) / nx * (e - w), n - (j + 0.5) / ny * (n - s)); if (v === v) { sum += v; cnt++; } }
    return { tex, mean: cnt ? sum / cnt : NaN };
  }
  async rainYearMeans(y) {   // area-mean rain for every day of a year (for the strip chart)
    const rm = this.rm, a = await this.rainYear(y), days = rm.days[String(y)]; if (!a || !days) return null;
    const nla = rm.lat.length, nlo = rm.lon.length, [w, s, e, n] = this.pm.bbox, { nx, ny } = this.pm, cells = [];
    const st = Math.max(1, Math.round(Math.sqrt(nx * ny / 4000)));
    for (let j = 0; j < ny; j += st) for (let i = 0; i < nx; i += st) { if (this.mask && !this.mask[j * nx + i]) continue;
      const lon = w + (i + 0.5) / nx * (e - w), lat = n - (j + 0.5) / ny * (n - s);
      const ii = Math.round((lon - rm.lon[0]) / rm.dx), jj = Math.round((lat - rm.lat[0]) / rm.dx); if (ii >= 0 && jj >= 0 && ii < nlo && jj < nla) cells.push(jj * nlo + ii); }
    return days.map((_, d) => { let s2 = 0, c = 0; for (const q of cells) { const v = a[d * nla * nlo + q]; if (v !== 65535) { s2 += v / 10; c++; } } return c ? s2 / c : NaN; });
  }
  // mean of an ILDAS layer over the package's mask (district or Assam), sampled on a sparse grid of the package cells
  async areaMean(L) {
    const g = await this.grid('ildas/' + L.file), im = this.im, [w, s, e, n] = this.pm.bbox, { nx, ny } = this.pm;
    const B = im.bbox, [iw, is, ie, inn] = Array.isArray(B) ? B : [B.west, B.south, B.east, B.north];
    const st = Math.max(1, Math.round(Math.sqrt(nx * ny / 40000))); let sum = 0, cnt = 0;
    for (let j = 0; j < ny; j += st) for (let i = 0; i < nx; i += st) {
      if (this.mask && !this.mask[j * nx + i]) continue;
      const lon = w + (i + 0.5) / nx * (e - w), lat = n - (j + 0.5) / ny * (n - s);
      const a = Math.floor((lon - iw) / (ie - iw) * im.nx), b = Math.floor((inn - lat) / (inn - is) * im.ny);
      const v = a >= 0 && b >= 0 && a < im.nx && b < im.ny ? g[b * im.nx + a] : NaN; if (v === v) { sum += v; cnt++; } }
    return cnt ? sum / cnt : NaN;
  }
  async grid(file) { if (!this.cache[file]) { const r = await fetch(file); this.cache[file] = new Float32Array(await r.arrayBuffer()); } return this.cache[file]; }

  // canvas texture covering the package bbox (north up), sampled from the ILDAS 0.1 deg grid
  async ildasTexture(L, px = 1024) {
    const g = await this.grid('ildas/' + L.file), im = this.im, [w, s, e, n] = this.pm.bbox;
    const B = im.bbox, [iw, is, ie, inn] = Array.isArray(B) ? B : [B.west, B.south, B.east, B.north];
    const asp = (this.pm.height_m || this.pm.ny * this.pm.res) / (this.pm.width_m || this.pm.nx * this.pm.res);
    const cw = px, ch = Math.max(2, Math.round(px * asp));
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const x = cv.getContext('2d'), img = x.createImageData(cw, ch);
    for (let r = 0; r < ch; r++) for (let c = 0; c < cw; c++) {
      const lon = w + (c + 0.5) / cw * (e - w), lat = n - (r + 0.5) / ch * (n - s);
      const i = Math.floor((lon - iw) / (ie - iw) * im.nx), j = Math.floor((inn - lat) / (inn - is) * im.ny), k = (r * cw + c) * 4;
      if (this.mask) {   // only inside Assam / the district (WCAI also covers Bangladesh, Bhutan, Myanmar)
        const mi = Math.floor((c + 0.5) / cw * this.pm.nx), mj = Math.floor((r + 0.5) / ch * this.pm.ny);
        if (!this.mask[mj * this.pm.nx + mi]) { img.data[k + 3] = 0; continue; }
      }
      const v = i >= 0 && j >= 0 && i < im.nx && j < im.ny ? g[j * im.nx + i] : NaN;
      if (!(v === v) || v <= (L.scale === 'log' ? 0 : -Infinity)) { img.data[k + 3] = 0; continue; }
      const t = norm(v, L), col = ramp(L.palette, t);
      img.data.set([col[0], col[1], col[2], L.alphaRamp ? Math.round(255 * Math.min(1, 0.15 + t)) : 215], k);
    }
    x.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; return t;
  }
  async popTexture() {
    const g = await this.grid(this.base + 'pop.f32'), { nx, ny, res } = this.pm, km2 = res * res / 1e6;
    const cv = document.createElement('canvas'); cv.width = nx; cv.height = ny; const x = cv.getContext('2d'), img = x.createImageData(nx, ny);
    const L = { min: 10, max: 30000, scale: 'log' };
    for (let k = 0; k < nx * ny; k++) { const d = g[k] / km2; if (!(d >= 10)) continue;
      const t = norm(d, L), c = ramp('magma', 1 - t * 0.85); img.data.set([c[0], c[1], c[2], Math.round(110 + 140 * t)], k * 4); }
    x.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  legendHTML(id, Lo) {
    if (id === 'imdrain') return legend('IMD daily rain', 'mm/day', 'blues', ['1', '15', '200'], false) + `<div class="note">India Meteorological Department gridded daily rainfall, 0.25° (≈25 km), Pai et al. 2014. Heavy rain ≥ 64.5 mm.</div>`;
    if (id === 'pop') return legend('Population density (MoHFW 2025 projection*)', 'people/km²', 'magma', ['10', '300', '30,000'], true);
    const L = Lo || this.ildasLayer(id); if (!L) return '';
    const f = v => Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : (+v.toPrecision(2)).toString();
    const mid = L.scale === 'log' ? Math.sqrt(Math.max(L.min, 1e-3) * L.max) : (L.min + L.max) / 2;
    return legend(Lo ? L.name.replace(/ (\d{4}|mean \w{3})$/, '') : L.name, L.unit, L.palette, [f(L.min), f(mid), f(L.max)]) +
      `<div class="note">ILDAS / Water Cycle Atlas of India v1.0, IIT Delhi HydroSense Lab, 0.1° (≈11 km) cells.${L.note ? ' ' + L.note : ''}</div>`;
  }
}
function legend(name, unit, pal, ticks, invert) {
  const stops = Array.from({ length: 11 }, (_, k) => { const c = ramp(pal, invert ? 1 - k / 10 * 0.85 : k / 10); return `rgb(${c})`; }).join(',');
  return `<div class="lg"><b>${name}</b> <span class="note">${unit}</span><div style="height:10px;border-radius:3px;margin:4px 0;background:linear-gradient(90deg,${stops})"></div>
    <div style="display:flex;justify-content:space-between" class="note">${ticks.map(t => `<span>${t}</span>`).join('')}</div></div>`;
}

// drape: a copy of the terrain surface that shows an overlay texture
export function makeDrape(terrainGeo) {
  const m = new THREE.Mesh(terrainGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  m.visible = false; m.renderOrder = 2; return m;
}

// panel UI: <select> of overlays, opacity, series slider (ILDAS by month / by year) with play, area mean readout. box = container element
export async function wireOverlay(ov, drape, box) {
  const list = await ov.init();
  if (!list.length) { box.innerHTML = '<div class="note">No overlays built yet.</div>'; return; }
  const area = ov.pm.slug === 'assam-overview' ? 'Assam' : 'District';
  const groups = {}; for (const l of list) (groups[l.group] ||= []).push(l);
  const hasYears = ov.im && ov.im.layers.some(L => L.kind === 'year');
  box.innerHTML = `<div class="row" style="grid-template-columns:44px 1fr"><span>What</span><select id="ovWhat" style="width:100%"></select></div>
    <div class="row" id="ovWhenRow" style="grid-template-columns:44px 1fr;display:none"><span>When</span><select id="ovWhen" style="width:100%"></select></div>
    <div id="ovSrc" class="note" style="opacity:.75"></div>
    <select id="ovSel" hidden><option value="">None</option>${Object.entries(groups).map(([g, ls]) =>
    `<optgroup label="${g}">${ls.map(l => `<option value="${l.id}">${l.name}</option>`).join('')}</optgroup>`).join('')}
    ${hasYears ? '<optgroup label="ILDAS by year (2010-2022)"><option value="#floodedfrac_max">Flooded fraction, yearly max</option><option value="#streamflow_max">River flow, yearly max</option></optgroup>' : ''}
    ${ov.months.length ? '<optgroup label="ILDAS by month (2010-2022 mean)"><option value="@streamflow">River flow, month by month</option><option value="@floodedfrac">Flooded fraction, month by month</option></optgroup>' : ''}</select>
    <div class="row"><span>Opacity</span><input id="ovOp" type="range" min="0.1" max="1" step="0.05" value="0.8"><span></span></div>
    <div id="ovSeries" hidden><div class="row"><button id="ovPlay" style="padding:2px 8px">▶</button><input id="ovStep" type="range" min="0" max="0" step="1" value="0"><span id="ovLab" style="min-width:34px"></span></div>
      <svg id="ovSpark" viewBox="0 0 220 46" style="width:100%;height:46px"></svg></div>
    <div id="ovRain" hidden><div class="row" style="grid-template-columns:24px 1fr 24px"><button id="rnPrev">‹</button><input id="rnDate" type="date" style="width:100%;box-sizing:border-box"><button id="rnNext">›</button></div>
      <svg id="rnStrip" viewBox="0 0 366 40" preserveAspectRatio="none" style="width:100%;height:40px;cursor:pointer"></svg></div>
    <div id="ovMean" class="note"></div><div id="ovLeg"></div>`;
  const sel = box.querySelector('#ovSel'), leg = box.querySelector('#ovLeg'), mean = box.querySelector('#ovMean'),
    ser = box.querySelector('#ovSeries'), stepEl = box.querySelector('#ovStep'), lab = box.querySelector('#ovLab'), play = box.querySelector('#ovPlay'), spark = box.querySelector('#ovSpark');
  box.querySelector('#ovOp').oninput = e => drape.material.opacity = +e.target.value;
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const f = v => !(v === v) ? '–' : Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : (+v.toPrecision(2)).toString();
  let timer = null, series = null, token = 0;
  const setMap = t => { drape.material.map = t; drape.material.needsUpdate = true; drape.visible = true; };
  function frame(k) {
    if (!series) return; k = (k + series.ids.length) % series.ids.length; series.k = k; stepEl.value = k; lab.textContent = series.labels[k];
    setMap(series.texs[k]);
    const L = ov.ildasLayer(series.ids[k]);
    mean.innerHTML = `${area} mean, ${series.labels[k]}: <b style="color:#fff">${f(series.means[k])}</b> ${L.unit}${series.kind === 'year' ? '' : ' · 2010-2022 mean'}`;
    const mx = Math.max(...series.means.filter(v => v === v), 1e-9), bw = 220 / series.ids.length;
    spark.innerHTML = series.means.map((v, i) => { const h = v === v ? Math.max(1, 38 * v / mx) : 0;
      return `<rect x="${i * bw + 1}" y="${40 - h}" width="${bw - 2}" height="${h}" rx="1" fill="${i === k ? '#ffd43b' : '#4da3ff'}" opacity="${i === k ? 1 : 0.6}"><title>${series.labels[i]}: ${f(v)}</title></rect>`; }).join('')
      + `<text x="0" y="46" fill="#8fa1b5" font-size="6">${series.labels[0]}</text><text x="220" y="46" fill="#8fa1b5" font-size="6" text-anchor="end">${series.labels[series.labels.length - 1]}</text>`;
  }
  stepEl.oninput = () => { stop(); frame(+stepEl.value); };
  const stop = () => { clearInterval(timer); timer = null; play.textContent = '▶'; };
  play.onclick = () => { if (timer) return stop(); play.textContent = '❚❚'; timer = setInterval(() => frame(series.k + 1), 900); };
  const rnBox = box.querySelector('#ovRain'), rnDate = box.querySelector('#rnDate'), strip = box.querySelector('#rnStrip');
  if (ov.rm) { const ys = ov.rm.years; rnDate.min = `${ys[0]}-01-01`; rnDate.max = ov.rm.days[ys[ys.length - 1]].slice(-1)[0]; rnDate.value = '2022-06-16'; }
  let stripYear = null, stripVals = null;
  async function showRain(date, fromEvent) {
    if (sel.value !== 'imdrain') return; const my = ++token; rnDate.value = date;
    const r = await ov.rainDay(date); if (my !== token) return;
    if (!r) { drape.visible = false; mean.textContent = 'No IMD data for this day.'; return; }
    if (drape.material.map) drape.material.map.dispose(); setMap(r.tex);
    const y = +date.slice(0, 4);
    if (stripYear !== y) { stripYear = y; stripVals = await ov.rainYearMeans(y); }
    const days = ov.rm.days[String(y)], di = days.indexOf(date), mx = Math.max(...stripVals.filter(v => v === v), 10);
    strip.setAttribute('viewBox', `0 0 ${days.length} 40`);
    strip.innerHTML = stripVals.map((v, i) => v >= 0.5 ? `<rect x="${i}" y="${38 - 36 * v / mx}" width="1" height="${36 * v / mx}" fill="${v >= 64.5 ? '#ff8787' : '#4dabf7'}"/>` : '').join('') +
      `<rect x="${di - 0.5}" y="0" width="2" height="40" fill="#ffd43b"/>`;
    mean.innerHTML = `${area} mean, ${date}: <b style="color:#fff">${r.mean === r.mean ? r.mean.toFixed(1) : '–'} mm</b>${r.mean >= 64.5 ? ' <b style="color:#ff8787">heavy rain</b>' : ''} · ${y} total ${Math.round(stripVals.reduce((a, b) => a + (b === b ? b : 0), 0)).toLocaleString()} mm`;
    if (!fromEvent) window.dispatchEvent(new CustomEvent('wx-date', { detail: { date, src: 'rain' } }));
  }
  const rstep = n => { const d = new Date(rnDate.value); d.setDate(d.getDate() + n); showRain(d.toISOString().slice(0, 10)); };
  box.querySelector('#rnPrev').onclick = () => rstep(-1); box.querySelector('#rnNext').onclick = () => rstep(1);
  rnDate.onchange = () => showRain(rnDate.value);
  strip.onclick = ev => { const b = strip.getBoundingClientRect(), days = ov.rm.days[String(stripYear)]; const i = Math.max(0, Math.min(days.length - 1, Math.floor((ev.clientX - b.left) / b.width * days.length))); showRain(days[i]); };
  addEventListener('wx-date', e => { if (e.detail.src !== 'rain' && sel.value === 'imdrain') showRain(e.detail.date, true); });
  // What + When menus: one entry per thing shown, its time views in the second menu. They drive the hidden #ovSel.
  const ILD = 'ILDAS (WCAI 0.1°, about 11 km)';
  const CAT = [
    { name: 'Population density', when: [['', 'pop', 'MoHFW 2025* projection: Census 2011 shares × state total. *not a count']] },
    { name: 'Rainfall', when: [['Pick a day', 'imdrain', 'IMD gridded daily rain, 0.25° (about 27 km), 2000-2025'], ['Annual mean', 'precip_annual', ILD + ', mean of 2010-2022']] },
    { name: 'Flood extent', when: [['Monsoon mean', 'floodedfrac_jjas', ILD + ', Jun-Sep mean 2010-2022'], ['Typical yearly peak', 'floodedfrac_max', ILD + ', mean of each year\'s highest month, 2010-2022'],
      ['Year by year', '#floodedfrac_max', ILD + ', highest month of each year, 2010-2022'], ['Month by month', '@floodedfrac', ILD + ', each month averaged over 2010-2022']] },
    { name: 'River flow', when: [['Monsoon mean', 'streamflow_jjas', ILD + ', Jun-Sep mean 2010-2022. Relative only: Brahmaputra flows look low vs gauges'],
      ['Year by year', '#streamflow_max', ILD + ', highest month of each year, 2010-2022'], ['Month by month', '@streamflow', ILD + ', each month averaged over 2010-2022']] },
    { name: 'River depth', when: [['Monsoon mean', 'riverdepth_jjas', ILD + ', Jun-Sep mean 2010-2022']] },
    { name: 'Soil moisture', when: [['Monsoon mean', 'soilmoist_jjas', ILD + ', top layer, Jun-Sep mean 2010-2022']] },
    { name: 'Evapotranspiration', when: [['Annual mean', 'evap_annual', ILD + ', mean of 2010-2022']] },
    { name: 'Runoff', when: [['Annual mean', 'runoff_annual', ILD + ', surface + subsurface, mean of 2010-2022']] },
  ];
  const have = new Set([...sel.options].map(o => o.value));
  const cat = CAT.map(c => ({ ...c, when: c.when.filter(w => have.has(w[1])) })).filter(c => c.when.length);
  const what = box.querySelector('#ovWhat'), when = box.querySelector('#ovWhen'), whenRow = box.querySelector('#ovWhenRow'), src = box.querySelector('#ovSrc');
  what.innerHTML = '<option value="">None</option>' + cat.map((c, k) => `<option value="${k}">${c.name}</option>`).join('');
  const pick = () => {
    const c = (what.value === '' ? null : cat[+what.value]), w = c && (c.when.find(x => x[0] === when.value) || c.when[0]);
    src.textContent = w ? w[2] : '';
    if (sel.value !== (w ? w[1] : '')) { sel.value = w ? w[1] : ''; sel.onchange(); }
  };
  what.onchange = () => {
    const c = (what.value === '' ? null : cat[+what.value]), keep = when.value;   // keep the same time view when the new layer has it
    whenRow.style.display = !c || c.when.length < 2 ? 'none' : '';
    when.innerHTML = c ? c.when.map(w => `<option>${w[0]}</option>`).join('') : '';
    if (c && c.when.some(w => w[0] === keep)) when.value = keep;
    pick();
  };
  when.onchange = pick;
  sel.onchange = async () => {
    const prevLab = series && series.labels[series.k];
    stop(); series = null; ser.hidden = true; rnBox.hidden = true; mean.textContent = ''; const id = sel.value, my = ++token;
    if (id === 'imdrain') { rnBox.hidden = false; leg.innerHTML = ov.legendHTML('imdrain'); token--; return showRain(rnDate.value); }
    if (!id) { drape.visible = false; leg.innerHTML = ''; return; }
    if (id[0] === '@' || id[0] === '#') {
      const yr = id[0] === '#', base = id.slice(1);
      const ids = yr ? ov.years.map(y => `${base}_${y}`).filter(i => ov.ildasLayer(i)) : MN.map((_, k) => `${base}_m${String(k + 1).padStart(2, '0')}`).filter(i => ov.ildasLayer(i));
      mean.textContent = 'loading…';
      // one colour scale for the whole series so frames are comparable (log layers floored at 1 unit)
      const Ls = ids.map(i => ov.ildasLayer(i)), lg = Ls[0].scale === 'log';
      const smin = lg ? 1 : Math.min(...Ls.map(L => L.min)), smax = Math.max(...Ls.map(L => L.max));
      const SL = Ls.map(L => ({ ...L, min: smin, max: smax }));
      const [texs, means] = await Promise.all([Promise.all(SL.map(L => ov.ildasTexture(L, 512))), Promise.all(Ls.map(L => ov.areaMean(L)))]);
      if (my !== token) return;
      series = { ids, texs, means, kind: yr ? 'year' : 'month', labels: yr ? ids.map(i => i.slice(-4)) : MN.slice(0, ids.length), k: 0 };
      stepEl.max = ids.length - 1; ser.hidden = false; leg.innerHTML = ov.legendHTML(ids[0], SL[0]);
      const peak = means.indexOf(Math.max(...means.filter(v => v === v)));
      const same = series.labels.indexOf(prevLab);
      frame(same >= 0 ? same : yr ? peak : 0);       // same year/month as before, else years open on the worst year
      return;
    }
    if (drape.material.map) drape.material.map.dispose();
    setMap(id === 'pop' ? await ov.popTexture() : await ov.ildasTexture(ov.ildasLayer(id)));
    leg.innerHTML = ov.legendHTML(id);
    if (id !== 'pop') { const v = await ov.areaMean(ov.ildasLayer(id)); if (my === token) mean.innerHTML = `${area} mean: <b style="color:#fff">${f(v)}</b> ${ov.ildasLayer(id).unit}`; }
  };
}
