// Rain event: drive the flood engine with real IMD daily rain for chosen days (map per day, cell by cell),
// sync clouds / IMD overlay to the date, and report the event's rain. Rain is the only input: no flood records, no river inflow.
import { json } from './util.js?v=8';

const DAY = 86400;

export async function setupRainEvent({ sim, meta, slug, $, onGrid, startRun, stopRun }) {
  const rm = await json('rain/meta.json'), evj = await json('overview/rain_events.json');
  const box = $('#evBox'); if (!rm || !box) return { tick() {}, rateAt: () => 0, active: false };
  const presets = (evj && evj.districts[slug] && evj.districts[slug].events) || [];
  const fmt = d => new Date(d + 'T00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00Z') + n * DAY * 1000).toISOString().slice(0, 10);
  const yrs = rm.years;
  box.innerHTML = `
    <select id="evSel" style="width:100%">${presets.map((p, k) => `<option value="${k}">${fmt(p.start)} · 3 days · ${p.total_mm} mm</option>`).join('')}<option value="c">Pick dates…</option></select>
    <div id="evCustom" hidden><div class="row"><span>Start</span><input id="evDate" type="date" min="${yrs[0]}-01-01" max="${yrs[yrs.length - 1]}-12-29" value="${presets[0] ? presets[0].start : '2022-06-15'}"><span></span></div>
    <div class="row"><span>Days</span><input id="evDays" type="range" min="1" max="7" step="1" value="3"><span id="evDaysV">3</span></div></div>
    <div class="tools"><button id="evPlay">▶ Play rain event</button><button id="evStop" hidden>Stop event</button></div>
    <svg id="evBars" width="100%" height="54" viewBox="0 0 230 54" preserveAspectRatio="none" hidden></svg>
    <div id="evInfo" class="note"></div>
    <div class="note" style="opacity:.75">IMD gridded daily rain (0.25°, ~27 km cells; ${(evj && evj.districts[slug] || {}).cells || '?'} cover this district). Each day's total falls evenly over 24 h (IMD has no hourly data). Rain only: water arriving down the rivers from upstream is not included. One extra dry day is added so the water can drain. Soak starts at 3 mm/h (wet monsoon soil). The solver runs on a coarser grid during events so days pass in seconds.</div>`;
  const evSel = $('#evSel'), custom = $('#evCustom');
  evSel.onchange = () => custom.hidden = evSel.value !== 'c';
  custom.hidden = presets.length > 0;
  $('#evDays').oninput = e => $('#evDaysV').textContent = e.target.value;

  // IMD cell value (mm/day) by bilinear interpolation between cell centres; missing cells -> nearest valid
  const cache = {};
  const year = async y => cache[y] ||= fetch(`rain/${y}.bin`).then(r => r.ok ? r.arrayBuffer() : null).then(b => b && new Uint16Array(b));
  const nla = rm.lat.length, nlo = rm.lon.length;
  const [bw, bs, be, bn] = meta.bbox, GW = 128, GH = Math.max(8, Math.round(GW * meta.ny / meta.nx));
  async function dayMap(date) {
    const y = +date.slice(0, 4), di = (rm.days[String(y)] || []).indexOf(date), a = di >= 0 && await year(y);
    if (!a) return null;
    const off = di * nla * nlo, v = (i, j) => { i = Math.min(nlo - 1, Math.max(0, i)); j = Math.min(nla - 1, Math.max(0, j)); const q = a[off + j * nlo + i]; return q === 65535 ? NaN : q / 10; };
    const mm = new Float32Array(GW * GH); let sum = 0, cnt = 0;
    for (let r = 0; r < GH; r++) for (let c = 0; c < GW; c++) {
      const lon = bw + (c + 0.5) / GW * (be - bw), lat = bn - (r + 0.5) / GH * (bn - bs);
      const fi = (lon - rm.lon[0]) / rm.dx, fj = (lat - rm.lat[0]) / rm.dx, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, w = fj - j;
      const q = [[v(i, j), (1 - u) * (1 - w)], [v(i + 1, j), u * (1 - w)], [v(i, j + 1), (1 - u) * w], [v(i + 1, j + 1), u * w]];
      let s = 0, ws = 0; for (const [x, k] of q) if (x === x) { s += x * k; ws += k; }
      const val = ws > 0 ? s / ws : 0; mm[r * GW + c] = val; sum += val; cnt++; }
    return { mm, mean: sum / cnt };
  }

  let ev = null;   // { start, days, maps[], means[], day }
  const bars = $('#evBars'), info = $('#evInfo');
  function drawBars(cur) {
    const n = ev.days + 1, bw2 = 230 / n, mx = Math.max(...ev.means, 1);
    bars.innerHTML = ev.means.map((m, k) => { const h = Math.max(1, m / mx * 38);
      return `<rect x="${k * bw2 + 2}" y="${42 - h}" width="${bw2 - 4}" height="${h}" fill="${k === cur ? '#4da3ff' : '#5d7389'}"/>`
        + `<text x="${k * bw2 + bw2 / 2}" y="52" fill="#8fa1b5" font-size="7" text-anchor="middle">${addDays(ev.start, k).slice(5)}</text>`; }).join('')
      + `<rect x="${cur * bw2 + (sim.t % DAY) / DAY * bw2}" y="0" width="1.2" height="44" fill="#fff"/>`;
  }
  async function play() {
    const p = presets[+evSel.value], start = evSel.value === 'c' || !p ? $('#evDate').value : p.start;
    const days = evSel.value === 'c' || !p ? +$('#evDays').value : 3;
    $('#evPlay').disabled = true; info.textContent = 'loading IMD rain…';
    const maps = []; for (let k = 0; k < days; k++) maps.push(await dayMap(addDays(start, k)));
    $('#evPlay').disabled = false;
    if (maps.some(m => !m)) { info.textContent = 'No IMD data for some of those days.'; return; }
    maps.push({ mm: new Float32Array(GW * GH), mean: 0 });   // drain day
    const f = Math.max(1, Math.ceil(Math.sqrt(meta.nx * meta.ny / 400000)));
    sim.build(f); onGrid(); sim.reset();
    // wet monsoon soil still takes some water: default soak 3 mm/h (the Soak slider can change it during the event)
    const loss = $('#loss'); if (loss && +loss.value === 0) { loss.value = 3; loss.dispatchEvent(new Event('input')); }
    ev = { start, days, maps, means: maps.map(m => m.mean), day: -1, f };
    $('#evStop').hidden = false; bars.hidden = false;
    startRun();
  }
  function stop(keepWater) {
    if (!ev) return; ev = null; sim.setRainMap(null);
    $('#evStop').hidden = true; bars.hidden = true; info.textContent = '';
    if (!keepWater) { sim.build(1); onGrid(); }
    stopRun();
  }
  $('#evPlay').onclick = play; $('#evStop').onclick = () => stop(false);

  const api = {
    get active() { return !!ev; },
    // per frame while the solver runs: switch day maps at midnight, end after the drain day
    tick() {
      if (!ev || ev.done) return;
      const d = Math.floor(sim.t / DAY);
      if (d > ev.days) { info.innerHTML = `Event over: ${ev.days} day${ev.days > 1 ? 's' : ''} of IMD rain from ${fmt(ev.start)} plus one dry day. Water left on the map is what has not drained.`; sim.setRainMap(null); ev.done = true; stopRun(); return; }
      if (d !== ev.day) {
        ev.day = d; const m = ev.maps[d];
        sim.setRainMap(Float32Array.from(m.mm, x => x / 1000 / DAY), GW, GH);
        window.dispatchEvent(new CustomEvent('wx-date', { detail: { date: addDays(ev.start, d), src: 'event' } }));
      }
      const date = addDays(ev.start, ev.day), hr = Math.floor(sim.t % DAY / 3600);
      if (!ev.lastInfo || Date.now() - ev.lastInfo > 250) { ev.lastInfo = Date.now();
        info.innerHTML = `<b style="color:#fff">${fmt(date)} ${String(hr).padStart(2, '0')}:00</b> · rain today ${ev.means[ev.day].toFixed(0)} mm (district mean)${ev.day >= ev.days ? ' · drain day' : ''}`;
        drawBars(ev.day); }
    },
    // rain rate (mm/h) at a package point: event map, else the manual slider
    rateAt(x, y, manual) {
      if (!ev || ev.done || ev.day < 0) return manual;
      const c = Math.min(GW - 1, Math.max(0, Math.floor(x / (meta.nx * meta.res) * GW))), r = Math.min(GH - 1, Math.max(0, Math.floor((1 - y / (meta.ny * meta.res)) * GH)));
      return ev.maps[ev.day].mm[r * GW + c] / 24 + manual;
    },
    stop,
  };
  return api;
}
