// Assam Twin: analysis looks on top of the district model (experimental copy of the site).
// One bar picks the look: Standard (the normal model + live readings), Clay (white massing model), Flood depth (water depth by
// return period, flow arrows, callouts) and Point cloud (LiDAR-style classes built from free data). Each look is its own module with
// setupX(A, ui) -> { on(), off() }; off() puts back what on() changed. A = window.__app (app.js).
import { lowground, loadAlerts } from './alerts3d.js?v=12';

const CSS = `
.tw-bar{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:20;display:flex;gap:2px;padding:3px;background:rgba(16,22,30,.92);border:1px solid rgba(255,255,255,.12);border-radius:10px}
.tw-bar button{background:transparent;border:0;color:#c9d5e2;font:600 12.5px system-ui;padding:7px 12px;border-radius:7px;cursor:pointer;white-space:nowrap}
.tw-bar button.is-on{background:#e8eef5;color:#0d141b}
.tw-side{position:fixed;top:60px;right:12px;width:300px;max-height:calc(100vh - 190px);overflow:auto;z-index:15;background:rgba(16,22,30,.92);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:12px 14px;color:#e8eef5;font:12.5px/1.45 system-ui}
.tw-side:empty,.tw-leg:empty{display:none}
.tw-side h3{font-size:13.5px;margin:0 0 2px}.tw-side .tw-sub{color:#9fb0c2;font-size:11.5px;margin-bottom:8px}
.tw-side .tw-row{display:flex;justify-content:space-between;gap:8px;padding:5px 0;border-top:1px solid rgba(255,255,255,.07)}
.tw-side .tw-row b{font-variant-numeric:tabular-nums}.tw-side .tw-k{color:#9fb0c2;font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;margin:10px 0 4px}
.tw-side .tw-note{color:#8496a8;font-size:11px;margin-top:8px}
.tw-seg{display:flex;gap:4px;flex-wrap:wrap;margin:6px 0}.tw-seg button{flex:1;background:#22303f;border:1px solid rgba(255,255,255,.12);color:#e8eef5;border-radius:7px;padding:6px 4px;font:600 11.5px system-ui;cursor:pointer}
.tw-seg button.is-on{background:#e8eef5;color:#0d141b}
.tw-leg{position:fixed;right:12px;bottom:46px;z-index:15;background:rgba(255,255,255,.94);color:#1d2833;border-radius:8px;padding:8px 10px;font:600 11.5px system-ui;min-width:190px;box-shadow:0 2px 10px rgba(0,0,0,.25)}
.tw-xyz{position:fixed;right:12px;bottom:12px;z-index:15;background:rgba(16,22,30,.88);color:#cfe0ef;border-radius:7px;padding:5px 9px;font:500 11.5px ui-monospace,Menlo,monospace}
.tw-spark{display:flex;align-items:flex-end;gap:1px;height:18px;width:84px}.tw-spark i{flex:1;background:#5b8fc9;border-radius:1px}.tw-spark i.now{background:#e8eef5}
@media (max-width:760px){.tw-bar{top:auto;bottom:52px;max-width:calc(100% - 24px);overflow-x:auto}.tw-side{top:auto;bottom:100px;left:12px;right:12px;width:auto;max-height:38vh}.tw-leg{bottom:auto;top:12px;right:12px;min-width:0}.tw-xyz{display:none}}`;

const el = (tag, cls, html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e; };

export async function setupTwin(A) {
  if (A.__twin) return A.__twin;
  document.head.appendChild(el('style', '', CSS));
  const bar = el('div', 'tw-bar'), side = el('div', 'tw-side'), leg = el('div', 'tw-leg'), xyz = el('div', 'tw-xyz', 'Move over the map');
  document.body.append(bar, side, leg, xyz);
  const ui = { side, legend: leg, status: t => { const s = document.querySelector('#status'); if (s) s.textContent = t; } };
  // the flood engine panel (top right) takes the place of the twin panel while it is open
  const right = document.querySelector('#right');
  if (right) { const sync = () => { const open = !right.hidden; side.style.visibility = leg.style.visibility = open ? 'hidden' : ''; };
    new MutationObserver(sync).observe(right, { attributes: true, attributeFilter: ['hidden'] }); sync(); }

  // low ground shared by the modules: cell id per ~90 m pixel and each alert cell's centre (lon, lat)
  let lgP = null;
  ui.lowground = () => lgP ||= lowground(A.slug).then(G => { const LAB = G.lab, [w, s, e, n] = G.bbox, acc = new Map();
    for (let p = 0; p < LAB.length; p++) { const c = LAB[p]; if (!c) continue; let a = acc.get(c); if (!a) acc.set(c, a = [0, 0, 0]); a[0] += p % G.w; a[1] += Math.floor(p / G.w); a[2]++; }
    const centre = new Map(); for (const [c, a] of acc) centre.set(c, [w + (a[0] / a[2] + .5) / G.w * (e - w), n - (a[1] / a[2] + .5) / G.h * (n - s), a[2]]);
    return { G, LAB, centre }; });
  ui.alerts = (() => { let p = null; return () => p ||= loadAlerts(); })();

  const MODES = [['std', 'Standard'], ['clay', 'Clay'], ['depth', 'Flood depth'], ['points', 'Point cloud']];
  const LOAD = { std: () => Promise.resolve({ on: () => innerWidth > 760 && sensors(A, ui), off() {} }),
    clay: () => import('./twin_clay.js?v=1').then(m => m.setupClay(A, ui)),
    depth: () => import('./twin_depth.js?v=1').then(m => m.setupDepth(A, ui)),
    points: () => import('./twin_points.js?v=1').then(m => m.setupPoints(A, ui)) };
  const inst = {}, st0 = (document.querySelector('#status') || {}).textContent; let cur = null, busy = false;
  async function set(k) {
    if (busy || k === cur) return; busy = true;
    try { const next = inst[k] ||= await LOAD[k]();
      if (cur && inst[cur]) await inst[cur].off(); side.innerHTML = ''; leg.innerHTML = ''; if (st0 != null) ui.status(st0);   // looks write their own status line
      cur = k; bar.querySelectorAll('button').forEach(b => b.classList.toggle('is-on', b.dataset.k === k));
      const left = document.querySelector('#left'); if (left && innerWidth <= 760) left.style.display = k === 'std' ? '' : 'none';   // phones: one panel at a time
      await next.on(); }
    catch (e) { console.warn('twin mode', k, e); delete inst[k]; side.innerHTML = `<h3>${MODES.find(m => m[0] === k)[1]}</h3><div class="tw-sub">This view could not start: ${e.message}</div>`; }
    finally { busy = false; } }
  for (const [k, t] of MODES) { const b = el('button', '', t); b.dataset.k = k; b.onclick = () => set(k); bar.appendChild(b); }

  // coordinates under the pointer (X lon, Y lat, Z ground height), like a survey viewer
  let lastXYZ = 0;
  A.renderer.domElement.addEventListener('pointermove', ev => { const now = performance.now(); if (now - lastXYZ < 90) return; lastXYZ = now;
    const p = A.pick(ev); if (!p) return; const [lon, lat] = A.toLonLat(p[0], p[1]);
    xyz.textContent = `X ${lon.toFixed(5)}° E   Y ${lat.toFixed(5)}° N   Z ${A.zAt(p[0], p[1]).toFixed(1)} m`; });

  A.__twin = window.__twin = { set, get mode() { return cur; }, ui };
  const q = new URLSearchParams(location.search).get('look');
  await set(MODES.some(m => m[0] === q) ? q : 'std');
  return A.__twin;
}

// ---- Standard look: live readings for the district (Open-Meteo weather + river discharge models; refreshed every 15 min)
let sensTimer = 0;
async function sensors(A, ui) {
  const { side } = ui, [w, s, e, n] = A.meta.bbox, lat = (s + n) / 2, lon = (w + e) / 2;
  side.innerHTML = `<h3>${A.meta.name || A.slug}: live readings</h3><div class="tw-sub">Weather and river flow models (Open-Meteo, GloFAS). Not gauge readings. Updated every 15 minutes.</div><div id="twSens">Loading…</div>`;
  const draw = async () => { const box = side.querySelector('#twSens'); if (!box) return;
    try {
      const [AL, LG] = await Promise.all([ui.alerts(), ui.lowground().catch(() => null)]);
      // river points: this district's alert cells, biggest low ground first, at most 6
      const cells = ((AL && AL.cells) || []).filter(c => c.district === A.slug && LG && LG.centre.has(c.id)).map(c => ({ ...c, at: LG.centre.get(c.id) }))
        .sort((a, b) => b.at[2] - a.at[2]);
      const seenR = new Set(), pts = []; for (const c of cells) { if (seenR.has(c.river) && pts.length >= 3) continue; seenR.add(c.river); pts.push(c); if (pts.length >= 6) break; }
      const wx = fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m&daily=precipitation_sum&forecast_days=3&timezone=Asia%2FKolkata`).then(r => r.json());
      const fl = pts.length ? fetch(`https://flood-api.open-meteo.com/v1/flood?latitude=${pts.map(p => p.at[1].toFixed(3)).join(',')}&longitude=${pts.map(p => p.at[0].toFixed(3)).join(',')}&daily=river_discharge&past_days=7&forecast_days=8`).then(r => r.json()) : null;
      const [W, F] = await Promise.all([wx, fl]); const cu = W.current || {}, rain3 = (W.daily && W.daily.precipitation_sum || []).reduce((a, b) => a + (b || 0), 0);
      const row = (k, v) => `<div class="tw-row"><span>${k}</span><b>${v}</b></div>`;
      let h = `<div class="tw-k">Weather at the district centre</div>` + row('Rain now', `${(cu.precipitation ?? 0).toFixed(1)} mm`) + row('Rain, next 3 days', `${rain3.toFixed(0)} mm`)
        + row('Temperature', `${(cu.temperature_2m ?? 0).toFixed(1)} °C`) + row('Humidity', `${cu.relative_humidity_2m ?? '-'} %`) + row('Wind', `${(cu.wind_speed_10m ?? 0).toFixed(0)} km/h`);
      if (pts.length) { const arr = Array.isArray(F) ? F : [F]; h += `<div class="tw-k">River flow, past 7 and next 8 days</div>`;
        pts.forEach((p, k) => { const d = arr[k] && arr[k].daily; if (!d) return; const q = d.river_discharge.map(v => v || 0), now = q[7] || 0, mx = Math.max(...q, 1);
          h += `<div class="tw-row"><span>${p.river}<br><span style="color:#8496a8;font-size:11px">${p.at[1].toFixed(3)}° N, ${p.at[0].toFixed(3)}° E</span></span><span style="text-align:right"><b>${Math.round(now).toLocaleString('en-IN')} m³/s</b>
            <div class="tw-spark">${q.map((v, i) => `<i class="${i === 7 ? 'now' : ''}" style="height:${Math.max(6, v / mx * 100)}%"></i>`).join('')}</div></span></div>`; }); }
      box.innerHTML = h + `<div class="tw-note">Checked ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}. Pick Flood depth to see water seen by Sentinel-1 radar, where we have it.</div>`;
    } catch (err) { box.textContent = 'Live readings are not reachable right now.'; } };
  clearInterval(sensTimer); sensTimer = setInterval(() => { if (A.__twin && A.__twin.mode === 'std') draw(); }, 15 * 60e3); await draw();
}
