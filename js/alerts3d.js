// Flood alerts in 3D (v2, from src/alert_job.py -> overview/alerts_latest.json): the land each alerted river threatens is shaded
// on the terrain (low ground within 3 km and <= 3 m above the river, from overview/lowground/<slug>.u16), one label per district,
// and a card with the state brief; tap a district for its river stretches, people, dates and what to do.
import { fetchBytes, fetchJSON, fetchPkg } from './gzfetch.js?v=3';
import { floodWater, CLASS_COL } from './floodwater.js?v=2';
import * as THREE from 'three';

export const COL = { RED: [235, 60, 60], AMBER: [255, 150, 0], YELLOW: [250, 210, 60] };
const RANKC = { YELLOW: 1, AMBER: 2, RED: 3 };
const ICON = { RED: '🔴', AMBER: '🟠', YELLOW: '🟡' };
const day = s => new Date(s + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const lakh = n => n >= 1e5 ? `${(n / 1e5).toFixed(1)} lakh` : (Math.round(n / 100) * 100).toLocaleString('en-IN');
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
export async function loadAlerts() { try { const r = await fetch('overview/alerts_latest.json', { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; } }
export async function lowground(slug) { const [ix, buf] = await Promise.all([fetch('overview/lowground/index.json').then(r => r.json()), fetchBytes(`overview/lowground/${slug}.u16`).then(b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))]);
  return { ...ix[slug], lab: new Uint16Array(buf) }; }
const chip = lv => `<span style="border:1px solid ${lv === 'RED' ? '#e0675f' : lv === 'AMBER' ? '#c9934a' : '#8d99a4'};color:${lv === 'RED' ? '#ffb4ad' : lv === 'AMBER' ? '#f0c98e' : '#c8d1d8'};border-radius:4px;padding:2px 7px;font-size:11px;font-weight:600;white-space:nowrap">${{ RED: 'Act now', AMBER: 'Get ready', YELLOW: 'Be aware' }[lv]}</span>`;
const RPN = ['normal', '2-year', '5-year', '10-year'];
// river class of a stretch = highest class its points reach (median forecast run) over the 15 days
const stretchCls = (AL, st) => Math.max(0, ...((AL && AL.cells) || []).filter(c => st.cells.includes(c.id) && c.cls).map(c => Math.max(...c.cls)));
export function legendHTML() { return `<div style="margin-top:10px;font-size:11.5px;line-height:1.6"><b style="font-size:12px">What the colours mean</b><br>River colour = how high the river runs against its own flood levels:<br>` + [1, 2, 3].map(v => `<span style="display:inline-flex;align-items:center;gap:5px;margin-right:10px"><i style="width:14px;height:3px;background:rgb(${CLASS_COL[v]})"></i>Above ${RPN[v]} level</span>`).join('') + `<br><span style="color:var(--mute)">Below the 2-year level: no colour. Act now / Get ready / Be aware say how soon and how sure.</span></div>`; }

// detail of one district (card body)
export function detailHTML(d, AL) {
  return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">${chip(d.level)}<span style="font-size:11.5px;color:var(--mute)">${d.severity} flood · from ${day(d.onset)}</span></div>
    <div style="font-size:15px;font-weight:700;margin:6px 0 2px">${esc(d.name)}: about ${lakh(d.people)} people on low ground</div>
    <div style="font-size:12px;color:var(--mute);margin-bottom:6px">Peak around ${day(d.peak)} · how sure: ${d.confidence}</div>
    ${d.stretches.map(s => { const v = Math.max(1, stretchCls(AL, s)); return `<div style="border-left:3px solid rgb(${CLASS_COL[v]});padding:2px 0 2px 8px;margin:6px 0">
      <div style="font-size:12.5px"><b>${esc(s.river)}</b> expected above its ${RPN[v]} level from ${day(s.onset)}</div>
      <div style="font-size:11.5px;color:var(--mute)">About ${lakh(s.people)} people on the low ground · near ${s.places.map(esc).join(', ')}</div></div>`; }).join('')}
    <div style="font-size:12px;font-weight:700;margin-top:8px">${d.level === 'RED' ? 'Do now' : d.level === 'AMBER' ? 'Get ready' : 'For now'}</div>
    <ul style="margin:4px 0 0 18px;padding:0;font-size:12px;line-height:1.5">${d.actions.map(a => `<li>${esc(a)}</li>`).join('')}</ul>`;
}

function cardHTML(AL) {
  const ds = AL.districts;
  return `<div class="t"><span>Flood alerts ${AL.mode === 'drill' ? '<span style="background:#7048e8;color:#fff;border-radius:4px;padding:0 5px;margin-left:4px">DRILL</span>' : ''}</span>
      <label style="text-transform:none;letter-spacing:0;display:flex;gap:5px;align-items:center;color:var(--fg)"><input type="checkbox" id="alOn" checked> on map</label></div>
    <div id="alBody">
      <div style="font-size:12.5px;white-space:pre-line;line-height:1.5;margin-bottom:8px">${esc(AL.brief.split('\n').slice(1).join('\n'))}</div>
      ${ds.map((d, i) => `<div class="alr" data-i="${i}" style="cursor:pointer;display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:9px;padding:7px 9px;margin-top:6px">
        ${chip(d.level)}<div style="flex:1;min-width:0"><div style="font-size:13px;font-weight:600">${esc(d.name)}</div>
        <div style="font-size:11px;color:var(--mute)">${d.severity} flood · from ${day(d.onset)} · ${lakh(d.people)} people</div></div><span style="color:var(--mute)">›</span></div>`).join('')}
    </div>
    <div class="sub" style="margin-top:8px;font-size:10.5px;color:var(--dim)">Issued ${day(AL.issued)} ${AL.issued.slice(0, 4)} · covers ${AL.coverage.districts.length} district${AL.coverage.districts.length === 1 ? '' : 's'} so far. ${AL.note}</div>`;
}

// ---------------------------------------------------------------- overview (whole Assam; also the phone view ?alert=<slug>)
export async function setupAlertsOverview({ AL, card, world, g, makeDrape, meta, W, H, zAt, dists, U, camera, focusDistrict }) {
  if (!card) return null;
  if (!AL) { card.innerHTML = `<div class="t"><span>Flood alerts</span></div><div class="sub">No alert run yet.</div>`; return null; }
  card.innerHTML = cardHTML(AL);
  const body = card.querySelector('#alBody'), list = body.innerHTML, st = { on: true };
  const open = i => { const d = AL.districts[i]; body.innerHTML = `<div id="alBack" style="cursor:pointer;color:var(--acc);font-size:12px;margin-bottom:6px">‹ All districts</div>` + detailHTML(d, AL);
    body.querySelector('#alBack').onclick = () => { body.innerHTML = list; wire(); }; const dd = (dists || []).find(x => x.slug === d.slug); if (dd && focusDistrict) focusDistrict(dd, 2500); };
  const wire = () => body.querySelectorAll('.alr').forEach(el => el.onclick = () => open(+el.dataset.i)); wire();
  // district tint (soft) by level
  const pal = new Uint8Array(64 * 4), palTex = new THREE.DataTexture(pal, 64, 1); palTex.colorSpace = THREE.SRGBColorSpace; palTex.minFilter = palTex.magFilter = THREE.NearestFilter;
  const byD = Object.fromEntries(AL.districts.map(d => [d.slug, d]));
  const dcls = slug => Math.max(0, ...AL.cells.filter(c => c.district === slug && c.cls).map(c => Math.max(...c.cls)));
  (dists || []).forEach((d, k) => { const a = byD[d.slug]; if (a && a.level !== 'YELLOW') pal.set([...CLASS_COL[Math.max(1, dcls(d.slug))], 40], k * 4); }); palTex.needsUpdate = true;
  // the alerted rivers themselves, along their real courses (overview/tour/rivers.json: OSM lines, each vertex tied to its river cell),
  // coloured by the highest class each river point reaches in the next 15 days: 2-yr yellow, 5-yr orange, 10-yr red (tour palette)
  const cw = 2400, ch = Math.round(cw * H / W), cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const cx = cv.getContext('2d');
  const peak = Object.fromEntries(AL.cells.filter(c => c.cls).map(c => [c.id, Math.max(...c.cls)]));
  try { const [RIV, RPD] = await Promise.all([fetchJSON('overview/tour/rivers.json'), fetchJSON('overview/tour/rp_2022.json')]);
    const paths = [null, new Path2D(), new Path2D(), new Path2D()];
    RIV.lines.forEach((l, k) => { const ci = RIV.cells[k];
      for (let i = 0; i + 1 < ci.length; i++) { const v = Math.max(ci[i] >= 0 ? peak[RPD.ids[ci[i]]] || 0 : 0, ci[i + 1] >= 0 ? peak[RPD.ids[ci[i + 1]]] || 0 : 0); if (!v) continue;
        paths[v].moveTo(l[2 * i] * cw, l[2 * i + 1] * ch); paths[v].lineTo(l[2 * i + 2] * cw, l[2 * i + 3] * ch); } });
    cx.lineCap = cx.lineJoin = 'round';   // ~290 m a pixel: keep lines thin, or close views show km-wide bands
    for (let v = 1; v < 4; v++) { const col = `rgb(${CLASS_COL[v]})`; cx.shadowColor = col; cx.shadowBlur = 4 + 2 * v; cx.strokeStyle = col; cx.lineWidth = 2 + v; cx.stroke(paths[v]); }
  } catch (e) { console.warn('alert rivers', e); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const drape = makeDrape(g); drape.material.map = tex; drape.material.opacity = 1; drape.material.depthTest = false; drape.material.needsUpdate = true; drape.visible = true; drape.renderOrder = 8; world.add(drape);
  // one label per district (tap = details)
  const css = document.createElement('style'); css.textContent = `.al-lab{position:fixed;z-index:6;transform:translate(-50%,-100%);padding:4px 9px;border-radius:10px;font:600 12px/1.3 system-ui;white-space:nowrap;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.55)}`;
  document.head.appendChild(css);
  const labs = AL.districts.filter(d => d.level !== 'YELLOW').map(d => { const dd = (dists || []).find(x => x.slug === d.slug); if (!dd) return null;
    const e = document.createElement('div'); e.className = 'al-lab'; e.style.background = '#10161d'; e.style.color = '#e6ebef'; e.style.borderLeft = `3px solid rgb(${CLASS_COL[Math.max(1, dcls(d.slug))]})`; e.style.borderRadius = '4px';
    e.textContent = innerWidth < 600 ? `${d.name} · ${lakh(d.people)} people` : `${d.name} · ${d.level === 'RED' ? 'Act now' : 'Get ready'} · from ${day(d.onset)} · ${lakh(d.people)} people`;
    e.onclick = () => open(AL.districts.indexOf(d)); document.body.appendChild(e); return { e, dd }; }).filter(Boolean);
  const v = new THREE.Vector3();
  const tick = () => { drape.visible = st.on; if (st.on) { U.uFc.value = palTex; U.uFcOn.value = 1; }
    for (const l of labs) { v.set(l.dd.cx, zAt(l.dd.cx, l.dd.cy) * world.scale.y + 6000, -l.dd.cy).project(camera);
      const w = Math.max(l.e.offsetWidth, l.e.textContent.length * 7), x = Math.min(innerWidth - w / 2 - 6, Math.max(w / 2 + 6, (v.x + 1) / 2 * innerWidth));
      l.e.style.display = st.on && v.z < 1 ? '' : 'none'; l.e.style.left = x + 'px'; l.e.style.top = (1 - v.y) / 2 * innerHeight + 'px'; }
    requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  card.querySelector('#alOn').onchange = e => { st.on = e.target.checked; if (!st.on) U.uFcOn.value = 0; };
  return { st, open };
}

// ---------------------------------------------------------------- district view: the threatened land at 90 m + the district detail
export async function setupAlertsDistrict({ AL, slug, world, chunks, box }) {
  if (!box) return null;
  if (!AL) { box.innerHTML = '<div class="note">No alert run yet.</div>'; return null; }
  const d = AL.districts.find(x => x.slug === slug), covered = AL.coverage.districts.includes(slug);
  box.innerHTML = d ? `<div style="font-size:12px">${detailHTML(d, AL)}</div><label style="display:flex;gap:6px;margin-top:8px"><input type="checkbox" id="aldOn" checked> Show the expected flood water</label>
      ${legendHTML()}
      <div class="note" style="opacity:.75">Issued ${day(AL.issued)} ${AL.issued.slice(0, 4)}${AL.mode === 'drill' ? ' (drill)' : ''}. Water is drawn on the low ground beside each river point at or above its 2-year level: within 3 km of the river, no more than 3 m above it, deepest near the channel. Model, not a measured flood map.</div>`
    : `<div class="note">${covered ? 'No flood expected here in the next 15 days.' : 'This district is not covered by the alert job yet.'} Issued ${day(AL.issued)}${AL.mode === 'drill' ? ' (drill)' : ''}.</div>`;
  if (!d || new URLSearchParams(location.search).has('deep')) return null;   // the guided deep dive draws its own water
  // the 3D model must be up (window.__app) before water can be laid on it
  for (let i = 0; i < 400 && !window.__app; i++) await new Promise(r => setTimeout(r, 100));
  const A = window.__app; if (!A) return null;
  const base = `${window.DIST_BASE || 'districts/'}${slug}/`;
  const [G, DD, LAY] = await Promise.all([lowground(slug), fetchJSON(`overview/tour/dd/${slug}.json`).catch(() => null),
    fetchPkg(base, 'layers.json', null, A.meta.gz).catch(() => null)]);
  const LAB = G.lab; G.lab = undefined;
  // highest river class each alerted point reaches in the next 15 days (median forecast run)
  const peak = Object.fromEntries(AL.cells.filter(c => c.cls).map(c => [c.id, Math.max(...c.cls)]));
  const FW = floodWater({ A, G, LAB, levelOf: c => ((DD && DD.cells[c]) || {}).level ?? null, waterways: LAY && LAY.waterways });
  FW.setDay(c => peak[c] || 0);
  box.querySelector('#aldOn').onchange = e => FW.show(e.target.checked);
  return { FW };
}
