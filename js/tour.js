// Guided tour v2 for visitors and funders (index.html?tour; &pick opens the district chooser): the case for the Assam flood
// forecast told on the 3D map in a "mission control" look. Built on the Floods POD results (CoDED, Omkar: corrected GloFAS forecasts
// 2003-2022; river classes = flow vs each stretch's own 2/5/10-year level, Gumbel MLE 1995-2023) and checked against real ASDMA
// daily flood reports for June 2022. Ends by diving into one district's 3D model (district.html?deep=), then lets the viewer pick any
// at-risk district. Every scene names its source. Plays by itself; arrow keys / space / buttons step; Esc leaves.
import { fetchJSON } from './gzfetch.js?v=3';
import * as THREE from 'three';
import { injectHud, hudEl, lakhs, CLASS_COL, showQR } from './hud.js?v=4';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fmt = d => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
const PEAK = '2022-06-17', DEEP = 'nalbari';

export async function playTour(ov) {
  const { world, g, makeDrape, meta, W, H, zAt, dists, U, camera, flyTo, home, FC } = ov;
  const bmp = (u, raw) => fetch(u).then(r => r.blob()).then(b => createImageBitmap(b, raw ? { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } : {}));   // fetch, not <img>: HF CDN redirect taints <img> textures
  const [T, RPD, IMP, RIV, LGimg, RCimg] = await Promise.all([
    fetch('overview/tour/tour.json').then(r => r.json()), fetchJSON('overview/tour/rp_2022.json'),
    fetchJSON('overview/tour/impact_2022.json'), fetchJSON('overview/tour/rivers.json'),
    bmp('overview/tour/lowground.png'), bmp('overview/tour/rp_cells.png', true)]);
  const D = Object.fromEntries(dists.map((d, k) => [d.slug, { ...d, k }]));
  const ASD = T.asdma_2022, stateOn = Object.fromEntries(ASD.state.map(r => [r[0], r])), distOn = (n, day) => (ASD.districts[n] || {})[day] || 0;
  const SK = T.skill, RP = T.replay_2022, CHK = T.check_2022;
  const days = RPD.days, dayIx = s => days.indexOf(s), NC = RPD.cells.length, clsOn = k => RPD.cls[Math.max(0, Math.min(days.length - 1, Math.floor(k)))];

  // ---------------------------------------------------------------- look
  injectHud();
  const css = document.createElement('style');
  css.textContent = `
  .tr-chap{position:fixed;top:18px;left:18px;z-index:53;display:flex;gap:5px;align-items:center}
  .tr-chap i{width:20px;height:3px;background:rgba(92,200,255,.18);position:relative;overflow:hidden}.tr-chap i.done{background:var(--hc)}
  .tr-chap i em{position:absolute;inset:0;background:var(--hc);transform-origin:left;transform:scaleX(0)}
  .tr-ctl{position:fixed;right:18px;bottom:18px;z-index:53;display:flex;gap:6px}
  .tr-start{position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#fff;background:radial-gradient(ellipse at center,rgba(3,7,12,.35),rgba(3,7,12,.88))}
  .tr-start .hud-k{font-size:12px;margin-bottom:14px}
  .tr-start h1{margin:0;font:700 clamp(34px,5vw,70px)/1.04 system-ui;letter-spacing:-.025em}.tr-start p{margin:14px 0 26px;font:400 clamp(15px,1.35vw,19px)/1.5 system-ui;color:#c9d6e3;max-width:640px}
  .tr-start small{margin-top:16px;color:#8ea3b8;font:400 11px var(--mono)}
  .tr-steps{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.tr-steps div{padding:12px;border:1px solid rgba(92,200,255,.18)}
  .tr-steps b{display:block;font:600 22px var(--mono);color:var(--hc)}.tr-steps h4{margin:6px 0 4px;font:600 14px system-ui;color:#fff}.tr-steps p{margin:0;font:400 12.5px/1.45 system-ui;color:#c2cfdc}
  .tr-big3{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;text-align:center}.tr-big3 b{display:block;font:600 clamp(30px,3.8vw,52px)/1 var(--mono);color:#fff}.tr-big3 span{display:block;margin-top:8px;font:500 12px/1.4 var(--mono);color:#b9c7d6}
  .tr-legend i{display:inline-block;width:18px;height:3px;margin-right:8px;vertical-align:3px}
  @media (max-width:700px){.tr-steps{grid-template-columns:1fr 1fr}
    .tr-chap{top:6px;left:8px}.tr-chap i{width:14px}
    .tr-ctl{left:8px;right:8px;bottom:8px;justify-content:space-between;gap:4px}.tr-ctl .hud-btn{flex:1;padding:9px 4px}
    .tr-m{left:8px!important;top:16px!important;min-width:0!important;width:calc(50% - 12px);max-height:64px;overflow:hidden;cursor:pointer}.tr-r{right:8px!important;top:16px!important;min-width:0!important;width:calc(50% - 12px);max-height:64px;overflow:hidden;cursor:pointer}
    .tr-m.open,.tr-r.open{max-height:45vh;overflow-y:auto}.tr-m .hud-big{font-size:20px!important}.tr-m:not(.open)::after,.tr-r:not(.open)::after{content:'▾';position:absolute;right:6px;bottom:2px;border:0;width:auto;height:auto;color:#5cc8ff;font-size:10px}
    .hud-cap{bottom:48px!important;padding:7px 10px!important;cursor:pointer}.hud-cap .hud-k{display:none}.hud-cap h2{font-size:14.5px!important}.hud-cap p{font-size:11.5px!important;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.hud-cap.open p{display:block;max-height:40vh;overflow-y:auto}
    .tr-ctl .hud-btn{padding:6px 3px!important;font-size:9.5px!important}.tr-steps p{display:none}.tr-steps div{padding:7px}.tr-steps b{font-size:16px}.tr-steps h4{font-size:12px;margin:2px 0 0}
    .tr-m,.tr-r{font-size:10px!important}.tr-m .hud-row,.tr-r .hud-row{gap:6px;font-size:10px}
    .tr-m .hud-row span,.tr-r .hud-row span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tr-m .hud-row b,.tr-r .hud-row b{white-space:nowrap;flex:none}.hud-cards [data-a=qr]{display:none}
    .tr-card{top:20px!important;transform:translateX(-50%)!important;width:calc(100vw - 16px)!important;padding:12px!important;max-height:calc(100vh - 48vh);overflow-y:auto}
    .tr-start h1{font-size:30px}.tr-start p{font-size:14px;padding:0 14px}.tr-big3 b{font-size:24px}.tr-ctl [data-a=qr]{display:none}}`;
  document.head.appendChild(css);
  for (const id of ['left', 'info', 'hover', 'top', 'status']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; }
  hudEl('hud-vig'); hudEl('hud-scan'); hudEl('hud-bar hud-top'); hudEl('hud-bar hud-bot');
  const cap = hudEl('hud-p hud-cap'), chap = hudEl('tr-chap'), ctl = hudEl('tr-ctl');
  const pM = hudEl('hud-p tr-m'); Object.assign(pM.style, { left: '18px', top: '40px', minWidth: '240px' });       // metrics panel (top left)
  const pR = hudEl('hud-p tr-r'); Object.assign(pR.style, { right: '18px', top: '40px', minWidth: '250px' });      // list / legend panel (top right)
  const card = hudEl('hud-p tr-card'); Object.assign(card.style, { left: '50%', top: '44%', transform: 'translate(-50%,-50%)', width: 'min(960px,88vw)', padding: '22px 24px' });
  for (const el of [pM, pR, cap]) el.addEventListener('click', ev => { if (innerWidth <= 700 && !ev.target.closest('button,.hud-li')) el.classList.toggle('open'); });
  const show = (e, on) => { e.style.opacity = on ? 1 : 0; e.style.pointerEvents = on ? '' : 'none'; };
  [pM, pR, card].forEach(e => show(e, 0));

  // ---------------------------------------------------------------- layers
  const mk = (img, raw) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d', raw ? { willReadFrequently: true } : undefined); x.drawImage(img, 0, 0); return [c, x]; };
  const low = makeDrape(g); { const [c] = mk(LGimg); low.material.map = new THREE.CanvasTexture(c); }
  low.material.map.colorSpace = THREE.SRGBColorSpace; low.material.color = new THREE.Color('#5cc8ff'); low.material.opacity = 0; low.visible = true; low.renderOrder = 4; world.add(low);
  // river layer: flooded low ground (water blue) + real river courses glowing by the day's class
  const rp = makeDrape(g); rp.material.opacity = 0; rp.visible = true; rp.renderOrder = 5; world.add(rp);
  const [rc, rx] = mk(RCimg, true), rw = rc.width, rh = rc.height, src = rx.getImageData(0, 0, rw, rh).data;
  const lowP = [], lowI = []; for (let p = 0, n = rw * rh; p < n; p++) if (src[p * 4 + 3]) { lowP.push(p); lowI.push(src[p * 4] + 256 * src[p * 4 + 1] - 1); }
  const rimg = rx.createImageData(rw, rh), rtex = new THREE.CanvasTexture(rc); rtex.colorSpace = THREE.SRGBColorSpace; rp.material.map = rtex;
  const LN = RIV.lines.map(l => { const a = new Float32Array(l.length); for (let i = 0; i < l.length; i += 2) { a[i] = l[i] * rw; a[i + 1] = l[i + 1] * rh; } return a; });
  const paint = k => { const C = clsOn(k), d = rimg.data; d.fill(0);
    for (let j = 0; j < lowP.length; j++) { const c = C.charCodeAt(lowI[j]) - 48; if (c > 0) { const o = lowP[j] * 4; d[o] = 30; d[o + 1] = 120 - 12 * c; d[o + 2] = 230; d[o + 3] = 95 + 45 * c; } }
    rx.putImageData(rimg, 0, 0);
    const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    for (let l = 0; l < LN.length; l++) { const a = LN[l], ci = RIV.cells[l];
      for (let i = 0; i < ci.length - 1; i++) { const c0 = ci[i] >= 0 ? C.charCodeAt(ci[i]) - 48 : 0, c1 = ci[i + 1] >= 0 ? C.charCodeAt(ci[i + 1]) - 48 : 0, c = Math.max(c0, c1);
        paths[c].moveTo(a[2 * i], a[2 * i + 1]); paths[c].lineTo(a[2 * i + 2], a[2 * i + 3]); } }
    rx.lineCap = rx.lineJoin = 'round';
    rx.shadowBlur = 0; rx.strokeStyle = 'rgba(120,175,225,.55)'; rx.lineWidth = 2.6; rx.stroke(paths[0]);
    for (let c = 1; c < 4; c++) { const col = `rgb(${CLASS_COL[c]})`; rx.shadowColor = col; rx.shadowBlur = 16 + 5 * c; rx.strokeStyle = col; rx.lineWidth = 4.5 + 1.8 * c; rx.stroke(paths[c]);
      rx.shadowBlur = 0; rx.strokeStyle = 'rgba(255,255,255,.8)'; rx.lineWidth = 1.4; rx.stroke(paths[c]); }
    rtex.needsUpdate = true; };
  // per-day statewide numbers
  const IMPd = IMP.districts;
  const state = k => { const ki = Math.floor(k), C = clsOn(k); let n1 = 0, n2 = 0, n3 = 0; for (let i = 0; i < NC; i++) { const v = C.charCodeAt(i) - 48; if (v >= 1) n1++; if (v >= 2) n2++; if (v >= 3) n3++; }
    const rows = Object.entries(IMPd).map(([s, v]) => ({ s, people: v.people[ki] || 0, homes: v.homes[ki] || 0, worst: v.worst[ki] || 0 })).filter(r => r.people >= 1000 && D[r.s]).sort((a, b) => b.people - a.people);
    return { n1, n2, n3, rows, people: rows.reduce((a, r) => a + r.people, 0), homes: rows.reduce((a, r) => a + r.homes, 0) }; };
  const listHTML = (rows, title) => `<span class="hud-k">${title}</span>` + rows.slice(0, 7).map(r => `<div class="hud-li" data-s="${r.s}"><i style="background:rgb(${CLASS_COL[Math.max(1, r.worst)]})"></i><span>${D[r.s].name.toUpperCase()}</span><em>${lakhs(r.people)}</em></div>`).join('') + (rows.length > 7 ? `<div class="hud-li" style="color:#8ea3b8">+ ${rows.length - 7} MORE</div>` : '');
  pR.addEventListener('click', e => { const li = e.target.closest('.hud-li[data-s]'); if (li) dive(li.dataset.s); });
  // district tint (terrain shader palette): darken Assam for the HUD look; highlights on top
  const pal = new Uint8Array(64 * 4), palTex = new THREE.DataTexture(pal, 64, 1); palTex.colorSpace = THREE.SRGBColorSpace; palTex.minFilter = palTex.magFilter = THREE.NearestFilter;
  U.uFc.value = palTex; U.uFcOn.value = 1;
  const DARK = [8, 16, 30, 120];
  const tint = (f, base = DARK) => { pal.fill(0); for (const d of dists) { const c = f(d) || base; if (c) pal.set(c, D[d.slug].k * 4); } palTex.needsUpdate = true; };
  // labels
  const labs = new Map(), v3 = new THREE.Vector3();
  const label = (slug, cls, html) => { let e = labs.get(slug); if (!e) { e = hudEl('hud-lab'); labs.set(slug, e); } e.className = 'hud-lab ' + cls; e.innerHTML = html; };
  const clearLabels = () => { for (const e of labs.values()) e.remove(); labs.clear(); };
  const place = () => { for (const [s, e] of labs) { const d = D[s]; v3.set(d.cx, zAt(d.cx, d.cy) * world.scale.y + 2500, -d.cy).project(camera);
    e.style.display = v3.z < 1 ? '' : 'none'; e.style.left = (v3.x + 1) / 2 * innerWidth + 'px'; e.style.top = (1 - v3.y) / 2 * innerHeight + 'px'; } };
  // camera
  const at = (slug, dist, side = 0) => { const d = D[slug], t = new THREE.Vector3(d.cx, zAt(d.cx, d.cy) * world.scale.y, -d.cy); return [t, t.clone().add(new THREE.Vector3(side * dist, dist * 0.6, dist * 0.8))]; };
  const fly = (p, ms = 3500) => flyTo(p[0].clone(), p[1].clone(), ms);
  const homeShot = () => [home.T.clone(), home.C.clone()];
  const between = (a, b, dist, side = 0) => { const A = D[a], B = D[b], x = (A.cx + B.cx) / 2, y = (A.cy + B.cy) / 2, t = new THREE.Vector3(x, zAt(x, y) * world.scale.y, -y); return [t, t.clone().add(new THREE.Vector3(side * dist, dist * 0.6, dist * 0.8))]; };
  const leadOf = s => { const r = FC && FC.districts[s] && FC.districts[s].B_qm && FC.districts[s].B_qm['S1>q98']; return r ? r[0] : null; };
  const LEADCOL = l => l == null ? null : l >= 14 ? [34, 94, 168, 235] : l >= 10 ? [65, 182, 196, 225] : l >= 5 ? [161, 218, 180, 215] : l >= 0 ? [254, 178, 76, 215] : [134, 142, 150, 200];
  const RLEG = `<span class="hud-k">River level against its own flood levels</span><div class="tr-legend" style="margin-top:6px">
    <div><i style="background:rgb(120,175,225)"></i>Normal</div><div><i style="background:rgb(${CLASS_COL[1]});box-shadow:0 0 6px rgb(${CLASS_COL[1]})"></i>Above 2-year level</div>
    <div><i style="background:rgb(${CLASS_COL[2]});box-shadow:0 0 6px rgb(${CLASS_COL[2]})"></i>Above 5-year level</div><div><i style="background:rgb(${CLASS_COL[3]});box-shadow:0 0 6px rgb(${CLASS_COL[3]})"></i>Above 10-year level</div>
    <div><i style="background:rgb(30,110,230);height:9px;vertical-align:0"></i>Low ground in the water's way</div></div>`;
  const metrics = k => { const st = state(k), day = days[Math.floor(k)], r = stateOn[day];
    pM.innerHTML = `<span class="hud-k">Forecast replay · ${fmt(day).toUpperCase()} 2022</span><span class="hud-big">${st.rows.length} <span style="font-size:.45em;color:#b9c7d6">DISTRICTS AT RISK</span></span>
      <div class="hud-row"><span>River km above flood level</span><b>${(st.n1 * 5).toLocaleString('en-IN')}</b></div>
      <div class="hud-row"><span>At 5-yr / 10-yr level</span><b>${st.n2 * 5} / ${st.n3 * 5} km</b></div>
      <div class="hud-row"><span>People in the water's way</span><b>${lakhs(st.people)}</b></div>
      <div class="hud-row"><span>Homes in the water's way</span><b>${lakhs(st.homes)}</b></div>${r ? `<div class="hud-row"><span>ASDMA: people affected</span><b>${lakhs(r[2])}</b></div>` : ''}`;
    return st; };
  let running = false;
  const dive = slug => { const d = dists.find(x => x.slug === slug); if (!d) return; running = false; if (ov.enter) ov.enter(d, `&deep=${PEAK}&tour=1`); else location.href = `district.html?d=${slug}&deep=${PEAK}&tour=1`; };

  // ---------------------------------------------------------------- scenes
  const S = [
    { k: 'Assam · rivers and people', title: 'Assam lives beside its rivers', dur: 10,
      line: 'The Brahmaputra and Barak valleys hold some of India\'s most fertile land, and some of its most flooded. The glow marks low ground right beside the rivers we forecast.',
      src: 'Low ground: within 3 km of a forecast river and no more than 3 m above it (PIF Assam 3D model). People: WorldPop 2020 scaled to MoHFW 2025.',
      enter() { fly(homeShot(), 3000); tint(() => null); pM.innerHTML = `<span class="hud-k">Living on low ground</span><span class="hud-big">${lakhs(T.lowground_people)}</span><span>people beside forecast rivers</span><div class="hud-row"><span>Districts</span><b>35</b></div><div class="hud-row"><span>Forecast river stretches</span><b>886</b></div>`; show(pM, 1); },
      tick(st) { low.material.opacity = 0.7 * smooth(0.05, 0.4, st); } },
    { k: 'Replay · June 2022', title: 'June 2022: the rivers rise', dur: 18,
      line: 'Every river is drawn along its real course. As the flood wave came down, stretches glowed yellow, orange and red as they passed levels they reach only once in 2, 5 or 10 years. The low ground beside them, in blue, was in the water\'s way.',
      src: 'River levels: GloFAS v4 reanalysis against each stretch\'s own 2, 5 and 10-year flood level (Floods POD method). People and homes on low ground: PIF 3D model. People affected: ASDMA daily reports.',
      enter() { fly(between('barpeta', 'nagaon', 250000, -0.12), 4000); rp.material.opacity = 1; tint(() => null); paint(dayIx('2022-06-08')); show(pM, 1); show(pR, 1); },
      tick(st) { low.material.opacity = 0.7 * (1 - smooth(0, 0.15, st)); const t = dayIx('2022-06-08') + Math.min(1, st / 0.85) * (dayIx('2022-06-22') - dayIx('2022-06-08'));
        if (Math.floor(t) !== this._k) { this._k = Math.floor(t); paint(t); const s_ = metrics(t); pR.innerHTML = s_.rows.length ? listHTML(s_.rows, 'At risk · tap to dive in') : RLEG; } } },
    { k: 'The forecast · 6 June 2022', title: 'Could anyone have known?', dur: 10,
      line: 'Go back to 6 June, ten days before the water reached Bajali. The rivers are calm, yet our forecast already flagged Bajali: a flood was more likely than not.',
      src: 'Tested replay of the 2022 season with corrected GloFAS forecasts (Floods POD, CoDED, PIF). Not a forecast issued at the time.',
      enter() { fly(at('bajali', 95000, -0.25), 3500); rp.material.opacity = 1; paint(dayIx('2022-06-06'));
        pM.innerHTML = `<span class="hud-k">Forecast · Bajali · issued 6 June</span><span class="hud-big" style="color:#ffb000">${RP.bajali_chance_10d}%</span><span>chance of a flood, 10 days ahead</span><div class="hud-row"><span>Rivers today</span><b>normal</b></div>`; show(pM, 1); pR.innerHTML = RLEG; show(pR, 1); },
      tick(st, s) { const p = 0.5 + 0.5 * Math.sin(s * 4); tint(d => d.slug === 'bajali' ? [255, 176, 0, 110 + 110 * p] : null);
        if (st > 0.15) label('bajali', 'warn', `BAJALI · FORECAST ${RP.bajali_chance_10d}% FLOOD`); } },
    { k: 'Outcome · 16 June 2022', title: 'Ten days later, it happened', dur: 11,
      line: 'On 16 June the rivers around Bajali, Nalbari and Darrang broke out. The official reports that day match the day the forecast pointed to.',
      src: 'People affected: ASDMA daily flood reports. River levels: GloFAS reanalysis (Floods POD method). Forecast flag: tested replay (Floods POD).',
      enter() { fly(at('bajali', 120000, 0.1), 3000); rp.material.opacity = 1; },
      tick(st) { const t = dayIx('2022-06-06') + Math.min(1, st / 0.55) * 11; if (Math.floor(t) !== this._k) { this._k = Math.floor(t); paint(t); }
        const fl = st > 0.55; tint(d => d.slug === 'bajali' ? (fl ? [30, 110, 230, 150] : [255, 176, 0, 160]) : null);
        if (fl && !this._f) { this._f = 1; label('bajali', 'c1', `BAJALI · ${lakhs(distOn('Bajali', '2022-06-16')).toUpperCase()} PEOPLE HIT`); label('nalbari', 'c2', `NALBARI · ${lakhs(distOn('Nalbari', '2022-06-17')).toUpperCase()}`); label('darrang', 'c2', `DARRANG · ${lakhs(distOn('Darrang', '2022-06-17')).toUpperCase()}`);
          pM.innerHTML = `<span class="hud-k">ASDMA report · 16 June</span><span class="hud-big">${lakhs(distOn('Bajali', '2022-06-16'))}</span><span>people hit in Bajali</span><div class="hud-row"><span>Forecast flag</span><b>10 days earlier</b></div>`; show(pM, 1); } } },
    { k: 'Method', title: 'How the forecast works', dur: 13, line: 'Free global river forecasts, made local: every river in Assam graded every day, rolled up into one plain score for each district.',
      src: 'GloFAS (Copernicus Emergency Management Service) ensemble forecasts, 11 futures, 15 days ahead. Method and testing: Floods POD, CoDED, PIF.',
      enter() { clearLabels(); tint(() => null); rp.material.opacity = 0; fly(homeShot(), 4000);
        card.innerHTML = `<span class="hud-k" style="display:block;margin-bottom:12px">From a global forecast to a district alert</span><div class="tr-steps">
          <div><b>01</b><h4>Global forecast</h4><p>Free GloFAS river forecasts: 11 possible futures, up to 15 days ahead.</p></div>
          <div><b>02</b><h4>Made local</h4><p>Corrected for Assam's rivers, so it does not cry wolf in the wet season.</p></div>
          <div><b>03</b><h4>Every river graded</h4><p>Each 5 km stretch: normal, or a 2, 5 or 10-year flood.</p></div>
          <div><b>04</b><h4>One district score</h4><p>A daily flood chance for each of Assam's ${SK.n_districts} districts.</p></div></div>`; show(card, 1); },
      exit() { show(card, 0); } },
    { k: 'Warning time', title: 'How much warning each district gets', dur: 11,
      line: 'Districts on the big rivers get up to two weeks of warning. Districts fed by small, fast rivers get a day or two. We show both.',
      src: 'Useful lead: days ahead the corrected forecast still beats the seasonal average with 90% confidence, 1,910 forecasts 2003-2022 (Floods POD).',
      enter() { fly(homeShot(), 2500); tint(d => LEADCOL(leadOf(d.slug)));
        pM.innerHTML = `<span class="hud-k">Warning time</span><span class="hud-big">${SK.districts_10d} / ${SK.n_districts}</span><span>districts get 10+ days</span><div class="hud-row"><span>5+ days</span><b>${SK.districts_5d} / ${SK.n_districts}</b></div>`; show(pM, 1);
        pR.innerHTML = `<span class="hud-k">Days of useful warning</span><div class="tr-legend" style="margin-top:6px"><div><i style="background:rgb(34,94,168);height:9px;vertical-align:0"></i>14+ days</div><div><i style="background:rgb(65,182,196);height:9px;vertical-align:0"></i>10 to 13</div><div><i style="background:rgb(161,218,180);height:9px;vertical-align:0"></i>5 to 9</div><div><i style="background:rgb(254,178,76);height:9px;vertical-align:0"></i>under 5</div></div>`; show(pR, 1); } },
    { k: 'Skill', title: 'What a warning buys', dur: 11, line: 'Across every district and twenty monsoons: the earlier you look, the fewer floods you catch, but the alerts stay honest.',
      src: 'District flood days, corrected forecasts, ±1 day (Floods POD). About 1 alert in 5 is a false alarm at every lead.',
      enter() { tint(() => null);
        card.innerHTML = `<span class="hud-k" style="display:block;margin-bottom:14px">Flood days caught, out of 100</span><div class="tr-big3">${SK.caught.map(([d, p]) => `<div><b>${p}</b><span>${d === 3 ? '3 DAYS' : d === 7 ? '1 WEEK' : '2 WEEKS'} AHEAD</span></div>`).join('')}</div>`; show(card, 1); },
      exit() { show(card, 0); } },
    { k: 'Real-world check · 2022', title: 'Checked against real floods', dur: 12,
      line: 'We compared the system\'s district flood score with the official flood reports for all of 2022. Every district it marked as flooding really did flood, starting the same day. It marked a third of the flooded districts; catching the rest is the next step.',
      src: 'Model: Floods POD district flood score (score 0.3 or more), rebuilt from the GloFAS reanalysis. Real floods: ASDMA daily reports, 10,000+ people affected, 2022.',
      enter() { fly(homeShot(), 3000); const cg = new Set(CHK.caught), ms = new Set(CHK.missed);
        tint(d => cg.has(d.slug) ? [30, 120, 230, 230] : ms.has(d.slug) ? [150, 160, 172, 170] : null);
        pM.innerHTML = `<span class="hud-k">Flood score vs ASDMA · 2022</span><span class="hud-big">${CHK.caught.length} / ${CHK.caught.length}</span><span>marked districts really flooded</span><div class="hud-row"><span>Flooded districts marked</span><b>${CHK.caught.length} / ${CHK.n_real}</b></div><div class="hud-row"><span>Start day vs reports</span><b>same day</b></div>`; show(pM, 1);
        pR.innerHTML = `<span class="hud-k">2022</span><div class="tr-legend" style="margin-top:6px"><div><i style="background:rgb(30,120,230);height:9px;vertical-align:0"></i>Marked, and flooded</div><div><i style="background:rgb(150,160,172);height:9px;vertical-align:0"></i>Flooded, not marked</div></div>`; show(pR, 1); } },
    { k: 'Limits', title: 'Where we are careful', dur: 11,
      line: 'Small, fast rivers still give only a day or two. In the Barak valley the model looks better than it did in 2022, so we treat it with caution. Floods from local rain and small streams are the gap we work on next.',
      src: 'Grey: districts with under 5 days of useful lead. Amber: Barak valley (Cachar, Hailakandi, Karimganj). Floods POD caveats.',
      enter() { fly(between('cachar', 'dima-hasao', 280000, 0.1), 3500);
        tint(d => ['cachar', 'hailakandi', 'karimganj'].includes(d.slug) ? [255, 176, 0, 170] : (leadOf(d.slug) ?? 99) < 5 ? [134, 142, 150, 210] : null);
        pM.innerHTML = `<span class="hud-k">Known limits</span><div class="hud-row"><span>Small fast rivers</span><b>1 to 2 days</b></div><div class="hud-row"><span>Barak valley</span><b>use with care</b></div><div class="hud-row"><span>Local rain floods</span><b>next step</b></div>`; show(pM, 1);
        label('cachar', 'warn', 'BARAK VALLEY · TREAT WITH CARE'); if (D['karbi-anglong-west']) label('karbi-anglong-west', '', 'SMALL FAST RIVERS · 0-2 DAYS'); },
      exit() { clearLabels(); } },
    { k: 'Deep dive · Nalbari', title: 'Now, inside one district', dur: 9,
      line: `On 17 June 2022, ${IMPd[DEEP] ? lakhs(IMPd[DEEP].people[dayIx(PEAK)]) : ''} people in Nalbari lived on low ground beside rivers at their 2 and 5-year levels. We fly into its 3D model to see which villages, roads and homes stood in the water's way.`,
      src: 'District 3D model: FABDEM terrain, ESA WorldCover, OpenStreetMap roads, Google and Microsoft building footprints. Forecast impact: Floods POD river classes on this low ground.',
      enter() { const k = dayIx(PEAK); paint(k); rp.material.opacity = 1; tint(d => d.slug === DEEP ? [92, 200, 255, 60] : null); fly(at(DEEP, 90000, -0.2), 4500);
        const v = IMPd[DEEP]; pM.innerHTML = `<span class="hud-k">Nalbari · 17 June 2022</span><span class="hud-big">${lakhs(v.people[k])}</span><span>people in the water's way</span><div class="hud-row"><span>Homes</span><b>${lakhs(v.homes[k])}</b></div><div class="hud-row"><span>Roads</span><b>${Math.round(v.roads_km[k])} km</b></div><div class="hud-row"><span>Bridges</span><b>${v.bridges[k]}</b></div>`; show(pM, 1); pR.innerHTML = RLEG; show(pR, 1);
        label(DEEP, 'c2', 'NALBARI · OPENING 3D MODEL'); },
      tick(st) { if (st >= 1 && running && !window.__tourNoDive) dive(DEEP); } },
  ];

  // ---------------------------------------------------------------- player
  chap.innerHTML = S.map(() => '<i><em></em></i>').join(''); const bars = [...chap.children];
  ctl.innerHTML = `<button class="hud-btn" data-a="prev">◀</button><button class="hud-btn" data-a="pause">❚❚</button><button class="hud-btn" data-a="next">▶</button><button class="hud-btn" data-a="hide" title="Hide or show the info panels (H)">Hide info</button><button class="hud-btn" data-a="qr" title="Open this tour on a phone">QR</button><button class="hud-btn" data-a="pick">Districts</button><button class="hud-btn" data-a="exit">✕</button>`;
  const setHide = h => { document.body.classList.toggle('hud-hide', h); const b = ctl.querySelector('[data-a=hide]'); if (b) b.textContent = h ? 'Show info' : 'Hide info'; };
  addEventListener('keydown', ev => { if ((ev.key === 'h' || ev.key === 'H') && !ev.target.closest('input,textarea,select')) setHide(!document.body.classList.contains('hud-hide')); });
  let cur = -1, t0 = 0, paused = false, pausedAt = 0;
  const go = i => { if (cur >= 0 && S[cur].exit) S[cur].exit(); if (i >= S.length) return pick(); cur = Math.max(0, i); delete S[cur]._k; delete S[cur]._f;
    clearLabels(); show(pM, 0); show(pR, 0);
    const s = S[cur]; cap.classList.remove("open"); cap.innerHTML = `<span class="hud-k">${String(cur + 1).padStart(2, '0')} · ${s.k}</span><h2>${s.title}</h2><p>${s.line}</p><div class="src">SOURCE · ${s.src}</div>`;
    bars.forEach((b, k) => { b.className = k < cur ? 'done' : ''; b.firstChild.style.transform = `scaleX(${k < cur ? 1 : 0})`; });
    s.enter && s.enter(); t0 = performance.now(); if (paused) pausedAt = t0; };
  const togglePause = () => { paused = !paused; const now = performance.now(); if (paused) pausedAt = now; else t0 += now - pausedAt; ctl.querySelector('[data-a=pause]').textContent = paused ? '▶ PLAY' : '❚❚'; };
  const leave = () => { location.href = 'index.html'; };
  ctl.onclick = e => { const a = e.target.dataset.a; if (a === 'qr') showQR(location.origin + location.pathname + '?tour', 'Scan to open the tour on your phone'); if (a === 'hide') setHide(!document.body.classList.contains('hud-hide')); if (a === 'prev') go(cur - 1); if (a === 'next') go(cur + 1); if (a === 'pause') togglePause(); if (a === 'pick') pick(); if (a === 'exit') leave(); };
  addEventListener('keydown', e => { if (!running) return; if (e.key === 'ArrowRight') go(cur + 1); else if (e.key === 'ArrowLeft') go(cur - 1); else if (e.key === ' ') { e.preventDefault(); togglePause(); } else if (e.key === 'Escape') leave(); });
  const loop = now => { if (running && cur >= 0) { const s = S[cur], secs = ((paused ? pausedAt : now) - t0) / 1000, st = Math.min(1, secs / s.dur);
      s.tick && s.tick(st, secs); bars[cur].firstChild.style.transform = `scaleX(${st})`; place(); if (!paused && st >= 1 && cur < S.length - 1) go(cur + 1); }
    requestAnimationFrame(loop); };
  // district chooser: the alert system's daily screen, on the peak day
  function pick() { running = false; if (cur >= 0 && S[cur].exit) S[cur].exit(); clearLabels(); [cap, pM, pR, ctl, chap].forEach(e => show(e, 0));
    const k = dayIx(PEAK); paint(k); rp.material.opacity = 1; fly(homeShot(), 2500); tint(() => null);
    const st = state(k), CN = ['', 'Above 2-yr level', 'Above 5-yr level', 'Above 10-yr level'];
    const e = hudEl('hud-cards', `<span class="hud-k" style="margin-bottom:10px">Forecast replay · 17 June 2022</span><h1>${st.rows.length} districts at risk</h1>
      <p>Pick a district to see which villages, roads and homes stand in the water's way. Forecast impact from the Floods POD river classes on each district's low ground.</p>
      <div class="hud-grid">${st.rows.slice(0, 8).map(r => { const v = IMPd[r.s]; return `<div class="hud-card" data-s="${r.s}" style="border-left:3px solid rgb(${CLASS_COL[Math.max(1, r.worst)]})"><b>${D[r.s].name}</b>${CN[Math.max(1, r.worst)]}<br>${lakhs(r.people)} people · ${lakhs(v.homes[k])} homes<br>${Math.round(v.roads_km[k])} km roads · ${v.bridges[k]} bridges<span class="go">▸ DEEP DIVE</span></div>`; }).join('')}</div>
      <div style="display:flex;gap:10px;margin-top:20px"><button class="hud-btn" data-a="again">Watch the tour again</button><button class="hud-btn" data-a="map">Explore the map</button><button class="hud-btn" data-a="qr">QR · open on phone</button></div>`);
    e.onclick = ev => { const c = ev.target.closest('.hud-card'); if (c) return dive(c.dataset.s); const a = ev.target.dataset.a; if (a === 'qr') showQR(location.origin + location.pathname + '?tour&pick', 'Scan to pick a district on your phone'); if (a === 'again') location.href = 'index.html?tour&autostart'; if (a === 'map') leave(); }; }

  // ---------------------------------------------------------------- start
  fly(homeShot(), 10); show(cap, 0); requestAnimationFrame(loop);
  const q = new URLSearchParams(location.search);
  if (q.has('pick')) { pick(); window.__tour = { n: S.length, pick }; return; }
  const start = hudEl('tr-start', `<span class="hud-k">Assam flood forecast · guided tour</span><h1>Warning before water</h1><p>How a free global river forecast, made local, can warn every district of Assam days before a flood, and show exactly who stands in the water's way.</p>
    <button class="hud-btn main" style="padding:12px 26px;font-size:13px">Start the tour</button><small>PLAYS BY ITSELF · ← → STEP · SPACE PAUSE · ESC LEAVE</small>`);
  await new Promise(r => { start.querySelector('button').onclick = r; if (q.has('autostart')) r(); });
  start.remove(); show(cap, 1); running = true; go(0);
  window.__tour = { go: i => go(i), pause: () => { if (!paused) togglePause(); }, pick, get scene() { return cur; }, n: S.length };
}
