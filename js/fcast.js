// Flood-forecast skill on the map: how many days ahead the GloFAS forecast is still useful (beats the seasonal guess, 90% band
// above zero). Districts are tinted by their useful lead; river cells stand as pillars (height = useful lead, width = river size).
// Data: overview/forecast_skill.json (src/forecast_skill.py). Model world: verified against GloFAS reanalysis, not observed floods.
import { fetchJSON } from './gzfetch.js?v=3';
import * as THREE from 'three';

export const EVENTS = {
  'S1>=0.2': 'Main flood score ≥ 0.2 (headline)', 'S1>=0.3': 'Main flood score ≥ 0.3', 'S1>q98': 'Main score, top 2% of days',
  'S2>q98': 'Share of rivers at 2-yr level, top 2%', 'S3>q98': 'Share of rivers at 5-yr level', 'S4>q98': 'Share of rivers at 10-yr level',
  'S5>q98': 'Average flow rarity, top 2%', 'S6>q98': 'Rarest flow in district, top 2%', 'S7>q98': 'Big rivers weighted, top 2%', 'S8=yes': 'Any river at its 5-yr level' };
const LV = [['>=2yr', 'Normal flood', 2], ['>=5yr', 'Big flood', 5], ['>=10yr', 'Rare flood', 10]];
const CELL_EV = { '>=2yr': '2-year flood level', '>=5yr': '5-year flood level', '>=10yr': '10-year flood level' };
// classes of useful lead (days): colour + label
export const CLS = [[-1, [150, 150, 150], 'not useful'], [0, [255, 237, 160], '0-2 days'], [3, [254, 178, 76], '3-6 days'], [7, [65, 182, 196], '7-13 days'], [14, [34, 94, 168], '14+ days']];
export const clsOf = d => d < 0 ? 0 : d <= 2 ? 1 : d <= 6 ? 2 : d <= 13 ? 3 : 4;
export const leadTxt = d => d < 0 ? 'not useful' : d >= 14 ? '14+ days' : `${d} day${d === 1 ? '' : 's'}`;

export async function loadForecast(url = 'overview/forecast_skill.json') { try { return await fetchJSON(url, url === 'overview/forecast_skill.json'); } catch { return null; } }

// overview: tint districts (via the district-id raster in the terrain shader) + pillars on river cells + panel card
export function setupForecast({ FC, card, world, meta, W, H, zAt, dists, U, camera, renderer }) {
  if (!FC) { card.style.display = 'none'; return; }
  const [bw, bs, be, bn] = meta.bbox, xy = (lat, lon) => [(lon - bw) / (be - bw) * W, (lat - bs) / (bn - bs) * H];
  const st = { on: false, method: 'B_qm', ev: 'S1>=0.2', cev: '>=2yr' };
  // palette texture: one texel per district index (alpha = tint strength)
  const pal = new Uint8Array(64 * 4), palTex = new THREE.DataTexture(pal, 64, 1); palTex.colorSpace = THREE.SRGBColorSpace; palTex.minFilter = palTex.magFilter = THREE.NearestFilter;
  U.uFc.value = palTex;
  // pillars
  const cells = FC.cells, n = cells.length, geo = new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), n); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  mesh.visible = false; mesh.frustumCulled = false; world.add(mesh);
  const M = new THREE.Matrix4(), C = new THREE.Color();
  function paint() {
    pal.fill(0);
    (dists || []).forEach((d, k) => { const r = FC.districts[d.slug], v = r && r[st.method] && r[st.method][st.ev]; if (!v) return;
      const c = CLS[clsOf(v[0])][1]; pal.set([c[0], c[1], c[2], 200], k * 4); });
    palTex.needsUpdate = true; U.uFcOn.value = st.on ? 1 : 0;
    cells.forEach((c, i) => { const v = c[st.method] && c[st.method][st.cev], d = v ? v[0] : -1, [x, y] = xy(c.lat, c.lon);
      const h = (Math.max(d, -0.6) + 1) / 15 * 9000, r = 300 + 420 * Math.max(0, Math.log10(c.up / 500));
      M.compose(new THREE.Vector3(x, zAt(x, y), -y), new THREE.Quaternion(), new THREE.Vector3(r, h, r)); mesh.setMatrixAt(i, M);
      const col = CLS[clsOf(d)][1]; C.setRGB(col[0] / 255, col[1] / 255, col[2] / 255, THREE.SRGBColorSpace); mesh.setColorAt(i, C); });
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; mesh.visible = st.on;
    chart(); list();
  }
  // panel card
  card.innerHTML = `
    <div class="t"><span>Flood forecast lead time</span><label style="text-transform:none;letter-spacing:0;display:flex;gap:5px;align-items:center;color:var(--fg)"><input type="checkbox" id="fcOn"> on map</label></div>
    <div class="sub" style="font-size:11.5px;color:var(--fg);margin-bottom:6px">How many days ahead the GloFAS flood forecast still beats the seasonal-average guess.</div>
    <div class="row" style="grid-template-columns:70px 1fr"><span>Flood</span><select id="fcEv">${Object.entries(EVENTS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div class="row" style="grid-template-columns:70px 1fr"><span>Rivers</span><select id="fcCev">${Object.entries(CELL_EV).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
    <div class="row" style="grid-template-columns:70px 1fr"><span>Forecast</span><select id="fcM"><option value="B_qm">Corrected (headline)</option><option value="A_raw">Raw GloFAS</option></select></div>
    <div style="display:flex;flex-wrap:wrap;gap:4px 10px;margin:6px 0;font-size:11px">${CLS.map(c => `<span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:rgb(${c[1]});margin-right:4px;vertical-align:-1px"></i>${c[2]}</span>`).join('')}</div>
    <svg id="fcChart" viewBox="0 0 260 120" width="100%" style="display:block"></svg>
    <div id="fcList" class="sub" style="font-size:11.5px;color:var(--fg);margin-top:6px"></div>
    <div class="sub" style="margin-top:6px;font-size:10.5px;color:var(--dim)">Districts are tinted by useful lead; pillars stand on river cells (height = useful lead, width = river size; hover one). ${FC.source} Short leads in many districts come from too few flood days to be sure, not only from weak forecasts. Bajali and Tamulpur (new in 2022) show inside Barpeta and Baksa.</div>`;
  const $ = s => card.querySelector(s);
  $('#fcOn').onchange = e => { st.on = e.target.checked; paint(); };
  $('#fcEv').onchange = e => { st.ev = e.target.value; paint(); };
  $('#fcCev').onchange = e => { st.cev = e.target.value; paint(); };
  $('#fcM').onchange = e => { st.method = e.target.value; paint(); };
  // Assam-wide hit rate / false alarms / skill by lead for the chosen flood definition
  function chart() {
    const rows = FC.assam[st.method] && FC.assam[st.method][st.ev]; if (!rows) return;
    const X = l => 28 + l / 14 * 222, Y = v => 100 - v * 88, line = (k, col, dash = '') => `<polyline fill="none" stroke="${col}" stroke-width="1.8" ${dash} points="${rows.map(r => `${X(r[0])},${Y(r[k] ?? 0)}`).join(' ')}"/>`;
    const band = `<polygon fill="rgba(77,163,255,.18)" points="${rows.map(r => `${X(r[0])},${Y(Math.max(0, r[5] ?? 0))}`).join(' ')} ${rows.slice().reverse().map(r => `${X(r[0])},${Y(Math.max(0, r[4] ?? 0))}`).join(' ')}"/>`;
    const ul = (() => { let u = -1; for (const r of rows) { if ((r[4] ?? -1) > 0) u = r[0]; else break; } return u; })();
    $('#fcChart').innerHTML = `${[0, 0.5, 1].map(v => `<line x1="28" x2="250" y1="${Y(v)}" y2="${Y(v)}" stroke="rgba(255,255,255,.08)"/><text x="24" y="${Y(v) + 3}" fill="#8fa1b5" font-size="8" text-anchor="end">${v}</text>`).join('')}
      ${[0, 3, 7, 14].map(l => `<text x="${X(l)}" y="112" fill="#8fa1b5" font-size="8" text-anchor="middle">${l}d</text>`).join('')}
      ${band}${line(3, '#4da3ff')}${line(1, '#69db7c')}${line(2, '#ff8787', 'stroke-dasharray="3 2"')}
      <text x="250" y="9" fill="#dee2e6" font-size="8.5" text-anchor="end">Assam: useful ${leadTxt(ul)}</text>
      <text x="30" y="9" fill="#69db7c" font-size="8">floods caught</text><text x="92" y="9" fill="#ff8787" font-size="8">false alarms</text><text x="150" y="9" fill="#4da3ff" font-size="8">skill</text>`;
  }
  function list() {
    const rows = Object.entries(FC.districts).map(([s, r]) => [r.name, r[st.method] && r[st.method][st.ev]]).filter(r => r[1]).sort((a, b) => b[1][0] - a[1][0]);
    const top = rows.filter(r => r[1][0] >= 7);
    $('#fcList').innerHTML = top.length ? `<b>7+ days:</b> ${top.map(r => `${r[0]} (${leadTxt(r[1][0])})`).join(', ')}` : 'No district reaches 7 days for this flood definition.';
  }
  // hover a pillar: tooltip with the cell's numbers
  const tip = document.createElement('div'); tip.style.cssText = 'position:fixed;pointer-events:none;z-index:20;background:rgba(14,20,28,.92);border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:6px 8px;font:12px/1.4 system-ui;color:#e8eef5;display:none;max-width:240px';
  document.body.appendChild(tip);
  const ray = new THREE.Raycaster(), mp = new THREE.Vector2();
  renderer.domElement.addEventListener('pointermove', e => {
    if (!st.on) { tip.style.display = 'none'; return; }
    const b = renderer.domElement.getBoundingClientRect(); mp.set((e.clientX - b.left) / b.width * 2 - 1, -(e.clientY - b.top) / b.height * 2 + 1);
    ray.setFromCamera(mp, camera); const hit = ray.intersectObject(mesh)[0];
    if (!hit) { tip.style.display = 'none'; return; }
    const c = cells[hit.instanceId], v = c[st.method] && c[st.method][st.cev];
    tip.innerHTML = `<b>River cell</b> ${c.lat.toFixed(2)}°N ${c.lon.toFixed(2)}°E<br>${c.up.toLocaleString()} km² drains here<br>${CELL_EV[st.cev]}: useful <b>${v ? leadTxt(v[0]) : '–'}</b>${v ? `<br>${v[1]} flood days · skill ${v[2] ?? '–'} / ${v[3] ?? '–'} / ${v[4] ?? '–'} at 0 / 3 / 7 days` : ''}`;
    tip.style.left = e.clientX + 14 + 'px'; tip.style.top = e.clientY + 10 + 'px'; tip.style.display = 'block'; });
  paint();
  return { state: st, paint, mesh };
}

// district view: thin pillars on the river cells inside the district (height ~70 m per day of useful lead) + a panel section
export function setupForecastDistrict({ FC, slug, meta, mask, world, zAt, box, W, H }) {
  if (!FC || !box) return null;
  const k = Math.cos(meta.latc * Math.PI / 180), [bw, bs] = meta.bbox, nx = meta.nx, res = meta.res;
  const inside = (x, y) => { const i = Math.floor(x / res), j = Math.floor((H - y) / res); return i >= 0 && j >= 0 && i < nx && j < meta.ny && (!mask || mask[j * nx + i]); };
  const cells = FC.cells.map(c => ({ c, x: (c.lon - bw) * 111320 * k, y: (c.lat - bs) * 110574 })).filter(o => inside(o.x, o.y));
  const st = { method: 'B_qm', cev: '>=2yr', on: false };
  const geo = new THREE.CylinderGeometry(1, 1, 1, 12).translate(0, 0.5, 0);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, emissive: 0x222222 }), Math.max(1, cells.length));
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cells.length) * 3), 3); mesh.visible = false; mesh.frustumCulled = false; world.add(mesh);
  const M = new THREE.Matrix4(), C = new THREE.Color();
  const draw = () => { cells.forEach((o, i) => { const v = o.c[st.method] && o.c[st.method][st.cev], d = v ? v[0] : -1;
      const h = (Math.max(d, -0.6) + 1) * 260, r = 140 + 110 * Math.max(0, Math.log10(o.c.up / 500));   // sized to read from the whole-district view
      M.compose(new THREE.Vector3(o.x, zAt(o.x, o.y), -o.y), new THREE.Quaternion(), new THREE.Vector3(r, h, r)); mesh.setMatrixAt(i, M);
      const col = CLS[clsOf(d)][1]; C.setRGB(col[0] / 255, col[1] / 255, col[2] / 255, THREE.SRGBColorSpace); mesh.setColorAt(i, C); });
    mesh.count = cells.length; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; mesh.visible = st.on && cells.length > 0;
    const counts = CLS.map(() => 0); cells.forEach(o => { const v = o.c[st.method] && o.c[st.method][st.cev]; counts[clsOf(v ? v[0] : -1)]++; });
    box.querySelector('#fcdCells').innerHTML = cells.length ? LV.map(([ev, nm, yr]) => { const cn = CLS.map(() => 0), evs = [];
        cells.forEach(o => { const v = o.c[st.method] && o.c[st.method][ev]; cn[clsOf(v ? v[0] : -1)]++; if (v) evs.push(v[1]); });
        const ok = cells.length - cn[0], med = evs.sort((a, b) => a - b)[Math.floor(evs.length / 2)] || 0, sel = ev === st.cev;
        const bar = CLS.map((c, i) => cn[i] ? `<i title="${cn[i]} river points: ${c[2]}" style="flex:${cn[i]};background:rgb(${c[1]})"></i>` : '').join('');
        return `<div data-ev="${ev}" style="cursor:pointer;padding:6px 8px;margin:4px 0;border-radius:6px;border:1px solid ${sel ? 'rgba(92,200,255,.8)' : 'rgba(255,255,255,.12)'};background:${sel ? 'rgba(92,200,255,.10)' : 'transparent'}">
          <div style="display:flex;justify-content:space-between;gap:8px"><b style="color:#fff">${nm} <span style="opacity:.6;font-weight:400">(${yr}-year level)</span></b><span style="opacity:.75">${med >= 1 ? `reached ~${med} days in 20 yrs` : 'almost never reached'}</span></div>
          <div style="display:flex;height:9px;border-radius:3px;overflow:hidden;margin:5px 0 3px;gap:1px">${bar}</div>
          <div style="font-size:11.5px;opacity:.85">${med < 2 && !ok ? 'Too few cases in 2003-2022 to test a warning here' : ok ? `${ok} of ${cells.length} river points can be warned ahead${cn[3] + cn[4] ? `, ${cn[3] + cn[4]} a week or more` : ''}${cn[0] ? `; ${cn[0]} cannot` : ''}` : 'No river point here can be warned ahead'}.</div></div>`; }).join('')
        + `<div style="display:flex;flex-wrap:wrap;gap:4px 10px;font-size:11px;opacity:.8;margin-top:2px">${CLS.map(c => `<span><i style="display:inline-block;width:9px;height:9px;border-radius:2px;background:rgb(${c[1]});margin-right:4px"></i>${c[2]}</span>`).join('')}</div>`
      : 'No forecast river cells inside this district.';
    box.querySelectorAll('#fcdCells [data-ev]').forEach(el => el.onclick = () => { st.cev = el.dataset.ev; st.on = true; box.querySelector('#fcdOn').checked = true; draw(); }); };
  const D = FC.districts[slug], split = Object.entries(FC.split || {}).filter(([, s]) => s.parent === slug);
  const row = (name, r) => { const m = r && r[st.method]; if (!m) return ''; const big = m['S1>q98'], any = m['S1>=0.2'];
    const ln = (lab, v, sub) => v ? `<div class="row" style="grid-template-columns:1fr auto"><span>${lab}</span><b style="color:rgb(${CLS[clsOf(v[0])][1]})">${leadTxt(v[0])}</b></div><div class="note" style="margin:-2px 0 4px">${sub(v)}</div>` : '';
    return `<div style="font-weight:600;margin-top:4px">${name}</div>` + ln('Worst flood days (top 2%)', big, v => `${v[1]} such days in 2003-2022 · the warning time used in the guided tour`) + ln('Any flooding (score ≥ 0.2)', any, v => `${v[1]} days in 2003-2022 · stricter: small floods are harder to call early`); };
  box.innerHTML = `<div class="note" style="margin-bottom:4px">Warning time: how many days ahead the corrected GloFAS forecast still beats a seasonal-average guess.</div>
    ${row(D ? D.name : slug, D)}${split.map(([n, s]) => row(n + ' (new district, inside this boundary)', s)).join('')}
    <div style="font-weight:600;margin-top:10px">River by river</div>
    <div class="note" style="margin:2px 0 2px">How far ahead can the forecast tell a river point will pass its flood level? Each river has three levels: normal (passed about once in 2 years), big (once in 5) and rare (once in 10). Bigger floods are rarer and harder to call early. Click a row to show it on the map.</div>
    <label style="display:flex;gap:6px;margin-top:4px"><input type="checkbox" id="fcdOn"> River pillars on the map (taller = more days of warning)</label>
    <div id="fcdCells" class="note"></div>
    <div class="note" style="opacity:.75">Model world: forecasts checked against the GloFAS reanalysis, 2003-2022, not observed floods. Few flood days make short leads uncertain.</div>`;
  box.querySelector('#fcdOn').onchange = e => { st.on = e.target.checked; draw(); };
  draw();
  return { state: st, draw, mesh, cells };
}
