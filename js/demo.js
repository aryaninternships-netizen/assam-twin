// Cinematic flood demo (?demo=flood): real IMD rain of 23-25 June 2020 over Assam, then the Dibrugarh flood engine driven by
// that rain plus a Brahmaputra rise SCENARIO (not a gauge record), with a scripted camera. Overview -> district hand-off.
import { askRotate } from './rotate.js';
const START = '2020-06-23', DAYS = ['2020-06-23', '2020-06-24', '2020-06-25', '2020-06-26', '2020-06-27', '2020-06-28'], SLUG = 'dibrugarh', PRESET = '2020-06-23';
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 60000) => { const t0 = performance.now(); while (!f()) { if (performance.now() - t0 > ms) return false; await wait(250); } return true; };
const fmt = d => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function cinema() {
  const css = document.createElement('style');
  css.textContent = `.dm-bar{position:fixed;left:0;right:0;height:9vh;background:#000;z-index:50;transition:height 1.2s}
    .dm-top{top:0}.dm-bot{bottom:0}.dm-cap{position:fixed;left:0;right:0;bottom:0;padding:5vh 16px 2.2vh;background:linear-gradient(transparent,rgba(0,0,0,.75) 45%);z-index:51;text-align:center;color:#f1f3f5;font:500 17px/1.4 system-ui,sans-serif;text-shadow:0 1px 4px #000}
    .dm-cap small{display:block;color:#adb5bd;font-size:12px}
    @media (max-height:500px){.dm-bar{height:5vh}.dm-cap{font-size:14px;padding:4vh 16px 1.4vh}.dm-cap small{font-size:11px}}`;
  document.head.appendChild(css);
  const top = Object.assign(document.createElement('div'), { className: 'dm-bar dm-top' }), bot = Object.assign(document.createElement('div'), { className: 'dm-bar dm-bot' });
  const cap = Object.assign(document.createElement('div'), { className: 'dm-cap' });
  document.body.append(top, bot, cap);
  for (const id of ['left', 'right', 'bottom', 'top', 'info', 'hover']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; }
  return (main, sub = '') => { cap.innerHTML = `${main}<small>${sub}</small>`; };
}

// ---------------------------------------------------------------- whole Assam: the rain system, then dive to Dibrugarh
export async function overviewDemo() {
  await until(() => window.__ov && document.querySelector('#ovBox select'));
  await askRotate('The Dibrugarh flood demo');
  const say = cinema(), ov = window.__ov;
  const sel = document.querySelector('#ovBox select'); if ([...sel.options].some(o => o.value === 'imdrain')) { sel.value = 'imdrain'; sel.dispatchEvent(new Event('change')); }
  const clOn = document.querySelector('#clOn'); if (clOn && !clOn.checked) { clOn.checked = true; clOn.dispatchEvent(new Event('change')); }
  const day = d => window.dispatchEvent(new CustomEvent('wx-date', { detail: { date: d, src: 'demo' } }));
  ov.flyTo(ov.home.T.clone(), ov.home.C.clone(), 10);
  for (let i = 0; i < DAYS.length; i++) {
    day(DAYS[i]); say(`${fmt(DAYS[i])} · monsoon rain over Assam`, 'IMD gridded daily rainfall (0.25°) with MODIS satellite clouds for the same day');
    if (i === 3) ov.focusDistrict(ov.dists.find(d => d.slug === SLUG), 7000);
    await wait(i >= 3 ? 3500 : 3000);
  }
  say('Dibrugarh district', 'opening the 30 m flood model…'); await wait(1500);
  location.href = `district.html?d=${SLUG}&demo=flood`;
}

// ---------------------------------------------------------------- Dibrugarh: flood engine + camera
export async function districtDemo() {
  await until(() => window.__app && (document.querySelector('#agBox')?.textContent || '').includes('Mix'), 120000);
  await until(() => document.querySelector('#evSel'));
  const A = window.__app, { camera, controls, world, zAt, sim, meta } = A, W = meta.nx * meta.res, H = meta.ny * meta.res;
  const say = cinema();
  const hr = document.querySelector('#lkHour'); if (hr) { hr.value = 10.5; hr.dispatchEvent(new Event('input')); }
  const ag = document.querySelector('#agD'); if (ag) { ag.value = 0.5; ag.dispatchEvent(new Event('input')); }     // lighter traffic for the long shots
  // six real days from 23 Jun 2020 (IMD rain each day) + one drain day; the river follows ILDAS daily river depth
  const RV = await fetch('overview/ildas_river_dibrugarh_2020.json').then(r => r.json()), base = RV.base_depth_m, DEPTH = Object.fromEntries(RV.days.map(d => [d[0], d[2]]));
  const NDAYS = 6, T0 = new Date(PRESET + 'T00:00:00Z').getTime(), dayStr = k => new Date(T0 + k * 864e5).toISOString().slice(0, 10);
  const evSel = document.querySelector('#evSel'); evSel.value = 'c'; evSel.dispatchEvent(new Event('change'));
  { const mr = new URLSearchParams(location.search).get('mr'); if (mr) { sim.mainR = +mr; sim.f = 0; } }   // test: main-stem radius (m), rebuilt by the event
  const dIn = document.querySelector('#evDate'), nIn = document.querySelector('#evDays');
  dIn.value = PRESET; dIn.dispatchEvent(new Event('input')); dIn.dispatchEvent(new Event('change')); nIn.value = NDAYS; nIn.dispatchEvent(new Event('input'));
  document.querySelector('#evPlay').click();
  await until(() => sim.t > 0, 30000);
  // ---- shots: each frames a real flood edge from the model's current water (wet next to dry) near a named place, with its own caption
  const END = NDAYS + 1, P = { town: [37000, 45470], chabua: [63790, 45275], moran: [37830, 12440], south: [37000, 38000], bank: [41000, 47200] };
  const lerp2 = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
  const SH = [
    { d: 0.0, at: null, dist: Math.max(W, H) * 0.9, tilt: 50, t: 'Dibrugarh district, upper Assam',
      s: 'The Brahmaputra runs along the north edge. Dibrugarh town sits on its south bank, protected by an embankment.' },
    { d: 1.9, at: P.south, land: true, R: 200, min: 0.1, dist: 2400, tilt: 64, t: 'Rain collects in the fields',
      s: 'Heavy monsoon rain (IMD) fills the low paddy fields and beels south of town first.' },
    { d: 2.3, at: P.bank, dist: 2400, tilt: 66, t: 'The Brahmaputra starts to climb',
      s: 'River flow rises past 13,000 m³/s. Sandbars (chars) and riverside villages begin to go under (orange: houses in water).' },
    { d: 4.4, at: P.town, urban: true, R: 80, min: 0.15, dist: 1800, tilt: 62, t: 'River water backs into the town',
      s: 'With the Brahmaputra above its normal level the sluice gates are shut, yet river water still backs into the low-lying parts of town. Orange buildings stand in over 0.3 m of water, red in over 1.5 m.' },
    { d: 5.0, at: P.chabua, land: true, dist: 3000, tilt: 62, t: 'Flood spreads east towards Chabua',
      s: 'Overflow from the swollen tributaries spreads across the farmland and village roads.' },
    { d: 5.7, at: P.town, dist: 9000, tilt: 56, t: 'River peak, 28-29 June',
      s: 'The Brahmaputra peaks near 20,000 m³/s. This is the widest extent of the flood.' },
    { d: 6.4, at: null, dist: Math.max(W, H) * 0.8, tilt: 52, t: 'Rain stops, water starts to drain',
      s: 'Without new rain the fields slowly drain back into the rivers.' }];
  // flood edge near a point: wet cell (0.2-2.5 m) with a dry cell 3 cells away, closest to the point; camera on the dry side looking at the water
  const edge = (x, y, o = {}) => { const { h } = sim.read(), lc = sim.lc, nx = meta.nx, res = meta.res, i0 = Math.floor(x / res), j0 = Math.floor((H - y) / res), R = o.R || 260, st = 3, mn = o.min || 0.2; let best = null;
    for (let r = 0; r < R && !best; r += 4) for (let dj = -r; dj <= r; dj += 4) for (const di of [-r, r]) for (const [a, b] of [[i0 + di, j0 + dj], [i0 + dj, j0 + di]]) {
      if (a < st || b < st || a >= nx - st || b >= meta.ny - st) continue; const v = h[b * nx + a]; if (v < mn || v > 2.5 || (o.land && lc && lc[b * nx + a] === 80)) continue;   // land shots: not the river's own water
      if (o.urban) { if (lc && lc[b * nx + a] === 50) { best = [(a + 0.5) * res, H - (b + 0.5) * res, 0, -1]; break; } continue; }   // town shot: waterlogged streets
      for (const [u, w] of [[st, 0], [-st, 0], [0, st], [0, -st]]) if (h[(b + w) * nx + a + u] < 0.03) { best = [(a + 0.5) * res, H - (b + 0.5) * res, u, -w]; break; } if (best) break; }
    return best; };
  const camOf = (sh) => { if (!sh.at) return [W / 2, H / 2, sh.dist, sh.tilt, -10];
    const e = edge(sh.at[0], sh.at[1], sh); if (!e) return [sh.at[0], sh.at[1], sh.dist, sh.tilt, 20];
    return [e[0], e[1], sh.dist, sh.tilt, Math.atan2(-e[2], -e[3]) * 180 / Math.PI]; };   // heading: camera on the dry side of the edge
  let cur = camOf(SH[0]), from = cur, to = cur, k = 0, tStart = 0;
  const go = ([x, y, d, tilt, head]) => { const ex = world.scale.y, t = tilt * Math.PI / 180, h = head * Math.PI / 180, z = zAt(x, y) * ex;
    controls.target.set(x, z, -y); camera.position.set(x - Math.sin(t) * d * Math.sin(h), z + Math.cos(t) * d, -y + Math.sin(t) * d * Math.cos(h)); };
  const hd = (a, b, t) => { let dh = ((b - a + 540) % 360) - 180; return a + dh * t; };
  // river rise = ILDAS daily depth above its Jun-Jul 2020 median (the DEM water surface is taken as a typical monsoon level), linear between days
  const BASE = 6.3, riseAt = dd => { const kk = Math.floor(dd), a = DEPTH[dayStr(kk)] ?? BASE, b = DEPTH[dayStr(kk + 1)] ?? a; return Math.max(0, lerp2(a, b, dd - kk) - BASE); };
  // storm drains: 10 mm/h on built-up cells, outfalls back up as the river climbs; sluices shut when the river is 0.5 m above normal
  const drainAt = rise => 10 / 1000 / 3600 * Math.min(1, Math.max(0, (1.5 - rise) / 1.0));
  // test switches: &rs= river-rise scale, &gate=auto|open|shut|flap, &pump= extra drainage mm/h on built-up cells
  const QS = new URLSearchParams(location.search), RS = +(QS.get('rs') ?? 1), GATE = QS.get('gate') || 'auto', PUMP = (+(QS.get('pump') ?? 0)) / 1000 / 3600;
  // town depth readout: built-up cells within 3 km of the town centre (percentiles, m) + water volume vs rain on that area
  window.__town = () => { const { h } = sim.read(), lc = sim.lc, nx = meta.nx, res = meta.res, i0 = Math.floor(P.town[0] / res), j0 = Math.floor((H - P.town[1]) / res), v = [];
    for (let dj = -100; dj <= 100; dj++) for (let di = -100; di <= 100; di++) { const k = (j0 + dj) * nx + i0 + di; if (lc[k] === 50) v.push(h[k]); }
    v.sort((a, b) => a - b); const q = p => +v[Math.floor(p * (v.length - 1))].toFixed(2), vol = v.reduce((a, b) => a + b, 0) / v.length;
    return { day: +(sim.t / 86400).toFixed(2), p10: q(0.1), p50: q(0.5), p90: q(0.9), meanDepth: +vol.toFixed(2), wetShare: +(v.filter(x => x > 0.1).length / v.length).toFixed(2), rise: +sim.rise.toFixed(2), shut: sim.sluiceShut }; };
  controls.enabled = false;
  const stats = () => (document.querySelector('#stats')?.textContent || '').replace(/\s+/g, ' ').trim();
  const tick = (now) => {
    const dd = Math.min(END, sim.t / 86400), di = Math.min(NDAYS, Math.floor(dd)), date = dayStr(di);
    sim.rise = riseAt(dd) * RS; sim.drain = drainAt(sim.rise) + PUMP; if (GATE === 'auto') sim.sluice(sim.rise > 0.5); else if (GATE !== 'flap') sim.sluice(GATE === 'shut');
    while (k + 1 < SH.length && dd >= SH[k + 1].d) { k++; from = cur; to = camOf(SH[k]); tStart = now; }
    const tt = ease(Math.min(1, (now - tStart) / 4500));                       // 4.5 s glide between shots, then a slow drift
    cur = [lerp2(from[0], to[0], tt), lerp2(from[1], to[1], tt), lerp2(from[2], to[2], tt), lerp2(from[3], to[3], tt), hd(from[4], to[4], tt) + (now - tStart) * 0.0012];
    go(cur);
    const S = stats(), pp = S.match(/People affected ([\d,]+)/), la = S.match(/Land under water ([\d,.]+ km²)/), qd = RV.days.find(x => x[0] === date);
    const sh = SH[k];
    say(`${sh.t} <span style="color:#adb5bd;font-weight:400">· ${fmt(date)}${di === NDAYS ? ', no rain' : `, day ${di + 1} of ${NDAYS}`}</span><div style="font-size:14px;color:#dee2e6;max-width:900px;margin:4px auto 0">${sh.s}</div>`,
      `Brahmaputra ${sim.rise > 0.05 ? '+' + sim.rise.toFixed(1) + ' m above normal' : 'at normal monsoon level'}${qd ? ` · ${qd[1].toLocaleString()} m³/s` : ''} · sluices ${sim.sluiceShut ? 'shut' : 'open'}${la ? ' · ' + la[1] + ' under water' : ''}${pp ? ' · ' + pp[1] + ' people affected*' : ''}`);
    if (dd < END) requestAnimationFrame(tick); else { controls.update(); controls.enabled = true;
      say(`After the flood <span style="color:#adb5bd;font-weight:400">· 23-29 Jun 2020</span><div style="font-size:14px;color:#dee2e6">${la ? la[1] + ' of land went under water' : ''}${pp ? ', about ' + pp[1] + ' people in flooded areas*' : ''}. Drag to explore.</div>`,
        'Rain: IMD daily (real) · river: ILDAS WCAI daily river depth (HYMAP model, not a gauge) · embankments, gated sluices and storm drains modelled · *MoHFW 2025 projection · uncalibrated'); }
  };
  requestAnimationFrame(tick);
}

const q = new URLSearchParams(location.search);
if (q.get('demo') === 'flood') (location.pathname.includes('district') ? districtDemo() : overviewDemo());
