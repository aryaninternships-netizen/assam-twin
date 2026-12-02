// Operations dashboard for the flood alert system (desktop, index.html without ?story/?demo/?alert). The 3D map stays in the
// middle; around it: a top bar (issue, headline numbers, actions), the alert list and all-district status on the left, the
// selected district's alert (or the state brief) on the right, and the 15-day outlook along the bottom. The old analysis panel
// becomes the "Layers" drawer. Data: overview/alerts_latest.json (src/alert_job.py) + forecast_skill.json (tested warning time).
const LV = { RED: { t: 'Act now', c: '#ff4d4f', ink: '#fff' }, AMBER: { t: 'Get ready', c: '#ff9f1a', ink: '#1a1000' }, YELLOW: { t: 'Be aware', c: '#ffd84d', ink: '#1a1500' } };
const RANK = { RED: 3, AMBER: 2, YELLOW: 1 };
// one colour language with the tour: colour = how high the river runs against its own flood levels (2 / 5 / 10-year);
// how soon and how sure (Act now / Get ready / Be aware) is said in words, on a neutral chip
const CC = ['#5b6b78', 'rgb(255,212,59)', 'rgb(255,146,43)', 'rgb(250,82,82)'], CN = ['normal', '2-year', '5-year', '10-year'];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const D = s => new Date(s + 'T00:00:00');
const day = s => D(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const lakh = n => n >= 1e5 ? `${(n / 1e5).toFixed(1)} lakh` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}k` : String(Math.round(n));
const inDays = (from, to) => Math.round((D(to) - D(from)) / 864e5);
const rel = n => n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
const leadTxt = d => d == null ? 'not tested' : d < 0 ? 'unreliable' : d >= 14 ? '14+ days' : `${d} day${d === 1 ? '' : 's'}`;

const CSS = `
body.ops { --o-glass: linear-gradient(180deg, rgba(22,32,44,.78), rgba(12,18,26,.72)); --o-line: rgba(255,255,255,.10); --o-fg: #eef5fa; --o-mute: #9fb0bf;
  --o-dim: rgba(238,245,250,.45); --o-sky: #7cc8ff; --o-disp: 'Montserrat Alternates', Montserrat, system-ui, sans-serif; --o-font: Montserrat, system-ui, sans-serif; --o-mono: 'JetBrains Mono', ui-monospace, monospace; }
body.ops #left { display: none; top: 84px; bottom: 104px; max-height: none; width: 360px; z-index: 30; }
body.ops.layers #left { display: flex; }
body.ops #info { top: 84px; right: 12px; bottom: auto; width: 360px; max-height: calc(100% - 200px); overflow: auto; z-index: 21; }
body.ops.op-alert #info { display: none; }
.op { position: fixed; z-index: 20; background: var(--o-glass); border: 1px solid var(--o-line); border-radius: 18px; color: var(--o-fg); font-family: var(--o-font);
  -webkit-backdrop-filter: blur(22px) saturate(160%); backdrop-filter: blur(22px) saturate(160%); box-shadow: 0 10px 40px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.08); box-sizing: border-box; }
.op .eb { font: 600 10px/1 var(--o-font); letter-spacing: .16em; text-transform: uppercase; color: var(--o-sky); display: flex; align-items: center; gap: 8px; }
.op .eb::before { content: ''; width: 18px; height: 1px; background: currentColor; opacity: .7; }
.op .mono { font-family: var(--o-mono); }
.op button { font-family: var(--o-font); }
/* top bar */
#opTop { top: 12px; left: 12px; right: 12px; height: 60px; display: flex; align-items: center; gap: 14px; padding: 0 10px 0 14px; border-radius: 20px; z-index: 32; }
#opTop .brand { display: flex; align-items: center; gap: 11px; flex: none; }
#opTop .brand img { width: 34px; height: 34px; border-radius: 9px; }
#opTop h1 { font: 500 19px/1.1 var(--o-disp); margin: 0; letter-spacing: -.01em; white-space: nowrap; }
#opTop .iss { font: 400 10.5px/1.3 var(--o-mono); color: var(--o-mute); letter-spacing: .04em; white-space: nowrap; }
.op .drill { font: 700 10px/1 var(--o-font); letter-spacing: .12em; background: rgba(112,72,232,.35); border: 1px solid rgba(160,130,255,.5); color: #e5dcff; padding: 5px 8px; border-radius: 999px; }
#opTop .kp { display: flex; gap: 6px; flex: 1; justify-content: center; min-width: 0; overflow: hidden; }
.kp .k { flex: none; padding: 7px 12px 6px; border-radius: 12px; background: rgba(255,255,255,.035); border: 1px solid var(--o-line); }
.kp .k .l { font: 600 8.5px/1 var(--o-font); letter-spacing: .12em; text-transform: uppercase; color: var(--o-mute); white-space: nowrap; }
.kp .k.hot .v { color: #ff8a80; }
.kp .k .v { font: 600 17px/1.15 var(--o-font); margin-top: 3px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.kp .k .v small { font: 500 10.5px var(--o-font); color: var(--o-mute); margin-left: 4px; }
#opTop .acts { display: flex; gap: 6px; flex: none; align-items: center; }
.op .pill.icon { padding: 7px 9px; display: inline-flex; align-items: center; } .op .pill.icon svg { width: 16px; height: 16px; }
.op .dd { position: relative; } .op .dd .menu { position: absolute; right: 0; top: calc(100% + 10px); width: 280px; padding: 6px; display: none; z-index: 45;
  background: linear-gradient(180deg, #18222e, #0f161f); border: 1px solid rgba(255,255,255,.14); border-radius: 16px; box-shadow: 0 18px 50px rgba(0,0,0,.5); }
.op .dd.is-open .menu { display: block; } .op .dd.is-open > .pill { background: rgba(255,255,255,.14); }
.op .menu button { display: grid; grid-template-columns: 30px 1fr; gap: 2px 8px; align-items: center; width: 100%; text-align: left; background: none; border: 0; color: var(--o-fg); padding: 9px 10px; border-radius: 11px; cursor: pointer; font: 600 13px/1.25 var(--o-font); }
.op .menu button:hover { background: rgba(255,255,255,.08); } .op .menu i { grid-row: span 2; font-style: normal; width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; background: rgba(124,200,255,.14); color: var(--o-sky); font-size: 14px; }
.op .menu span { font: 500 11px/1.35 var(--o-font); color: var(--o-mute); }
.op .pill { border: 1px solid var(--o-line); background: rgba(255,255,255,.06); color: var(--o-fg); border-radius: 999px; padding: 8px 13px; font: 600 12px var(--o-font); cursor: pointer; white-space: nowrap; }
.op .pill:hover { background: rgba(255,255,255,.12); } .op .pill.on { background: #a9d8ff; color: #06121f; border-color: transparent; }
.op .pill.pri { background: #a9d8ff; color: #06121f; border-color: transparent; } .op .pill.pri:hover { background: #c4e4ff; } .op .pill.pri:not(#opTour)::after { content: ' ↗'; }
/* left: alerts + all districts */
#opList { top: 84px; left: 12px; bottom: 104px; width: 340px; display: flex; flex-direction: column; overflow: hidden; }
#opList .hd { padding: 14px 16px 8px; }
#opList .scroll { overflow: auto; padding: 0 10px 12px; flex: 1; }
.ac { position: relative; display: block; width: 100%; text-align: left; border: 1px solid var(--o-line); background: rgba(255,255,255,.04); color: var(--o-fg); border-radius: 14px;
  padding: 12px 12px 12px 16px; margin: 8px 0 0; cursor: pointer; overflow: hidden; font-family: var(--o-font); }
.ac::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--c); }
.ac:hover, .ac.sel { background: rgba(255,255,255,.09); border-color: rgba(255,255,255,.22); }
.ac .r1 { display: flex; align-items: center; gap: 8px; }
.ac .nm { font: 600 15px/1.2 var(--o-font); flex: 1; }
.lvc { font: 700 10px/1 var(--o-font); letter-spacing: .06em; text-transform: uppercase; padding: 5px 8px; border-radius: 999px; background: var(--c); color: var(--ink); white-space: nowrap; }
.ac .r2 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 10px; }
.ac .r2 div { font: 600 13px/1.2 var(--o-font); } .ac .r2 span { display: block; font: 500 9.5px/1.2 var(--o-font); color: var(--o-mute); letter-spacing: .06em; text-transform: uppercase; margin-bottom: 2px; }
.ac .rv { font: 400 11.5px/1.35 var(--o-font); color: var(--o-mute); margin-top: 8px; }
.beacon { width: 8px; height: 8px; border-radius: 50%; background: #ff3b2f; box-shadow: 0 0 0 0 rgba(255,59,47,.6); animation: opPulse 1.8s infinite; flex: none; }
@keyframes opPulse { 0% { box-shadow: 0 0 0 0 rgba(255,59,47,.55); } 70% { box-shadow: 0 0 0 9px rgba(255,59,47,0); } 100% { box-shadow: 0 0 0 0 rgba(255,59,47,0); } }
.sec { display: flex; justify-content: space-between; align-items: center; margin: 18px 6px 6px; }
.sec input { width: 130px; background: rgba(0,0,0,.25); border: 1px solid var(--o-line); color: var(--o-fg); border-radius: 999px; padding: 5px 10px; font: 500 11.5px var(--o-font); }
.dr2 { display: grid; grid-template-columns: 10px 1fr auto; align-items: center; gap: 9px; padding: 7px 8px; border-radius: 10px; cursor: pointer; }
.dr2:hover, .dr2.sel { background: rgba(255,255,255,.07); }
.dr2 i { width: 9px; height: 9px; border-radius: 50%; } .dr2 .n { font: 500 12.5px var(--o-font); }
.dr2 .s { font: 500 10.5px var(--o-mono); color: var(--o-mute); text-align: right; white-space: nowrap; }
.none { font: 400 12px/1.5 var(--o-font); color: var(--o-mute); padding: 10px 6px; }
/* right: brief / detail */
#opSide { top: 84px; right: 12px; width: 360px; max-height: calc(100% - 200px); overflow: auto; padding: 16px; }
#opSide h2 { font: 500 21px/1.2 var(--o-disp); margin: 10px 0 4px; letter-spacing: -.01em; }
#opSide .lead { font: 400 13px/1.5 var(--o-font); color: var(--o-mute); }
.hero { border-radius: 14px; padding: 12px 14px; margin-top: 12px; background: linear-gradient(135deg, color-mix(in srgb, var(--c) 26%, transparent), rgba(255,255,255,.03)); border: 1px solid color-mix(in srgb, var(--c) 45%, transparent); }
.hero .big { font: 600 26px/1.1 var(--o-font); } .hero .big small { font: 500 12px var(--o-font); color: var(--o-mute); margin-left: 6px; }
.facts { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-top: 10px; }
.facts div { font: 600 13.5px/1.2 var(--o-font); } .facts span { display: block; font: 500 9.5px var(--o-font); letter-spacing: .08em; text-transform: uppercase; color: var(--o-mute); margin-bottom: 3px; }
.st { border-left: 3px solid var(--c); padding: 4px 0 4px 10px; margin: 10px 0; }
.st b { font: 600 13px var(--o-font); } .st .m { font: 400 11.5px/1.4 var(--o-font); color: var(--o-mute); }
.todo { list-style: none; padding: 0; margin: 6px 0 0; }
.todo li { display: flex; gap: 9px; align-items: flex-start; font: 500 12.5px/1.4 var(--o-font); padding: 7px 0; border-bottom: 1px solid var(--o-line); }
.todo input { margin-top: 2px; accent-color: #7cc8ff; }
.h3 { font: 600 10px/1 var(--o-font); letter-spacing: .14em; text-transform: uppercase; color: var(--o-mute); margin: 16px 0 4px; }
.brief { white-space: pre-line; font: 400 12.5px/1.55 var(--o-mono); background: rgba(0,0,0,.25); border: 1px solid var(--o-line); border-radius: 12px; padding: 10px 12px; margin-top: 10px; }
.row2 { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
.note { font: 400 10.5px/1.5 var(--o-font); color: var(--o-dim); margin-top: 12px; }
.back2 { background: none; border: 0; color: var(--o-sky); font: 600 12px var(--o-font); cursor: pointer; padding: 0; }
/* bottom: 15-day outlook */
#opTime { left: 364px; right: 384px; bottom: 12px; height: 80px; padding: 10px 14px; display: flex; flex-direction: column; gap: 6px; }
#opTime .tl { display: grid; gap: 4px; flex: 1; }
.dc { border-radius: 8px; background: rgba(255,255,255,.05); border: 1px solid transparent; position: relative; display: flex; flex-direction: column; justify-content: flex-end; padding: 3px 4px; overflow: hidden; }
.dc .f { position: absolute; left: 0; right: 0; bottom: 0; background: var(--c); opacity: .85; }
.dc .t { position: relative; font: 500 9.5px/1 var(--o-mono); color: var(--o-fg); text-shadow: 0 1px 2px rgba(0,0,0,.6); white-space: nowrap; }
.dc.today { border-color: rgba(124,200,255,.7); } .dc .pk { position: absolute; top: 3px; right: 4px; font: 700 9px var(--o-font); color: #fff; text-shadow: 0 1px 2px #000; }
.lg2 { display: flex; gap: 12px; font: 500 10.5px var(--o-font); color: var(--o-mute); align-items: center; }
.lg2 b { display: inline-block; width: 9px; height: 9px; border-radius: 3px; margin-right: 5px; vertical-align: -1px; }
#opTip { position: fixed; z-index: 25; pointer-events: none; padding: 7px 11px; border-radius: 12px; font: 600 12.5px var(--o-font); display: none; white-space: nowrap; transform: translate(14px, 14px); }
#opTip span { display: block; font: 500 10px var(--o-mono); color: var(--o-mute); margin-top: 2px; letter-spacing: .04em; }
#opQR { position: fixed; top: 80px; right: 12px; z-index: 40; padding: 14px; width: 220px; text-align: center; display: none; }
#opQR.on { display: block; } #opQR img { width: 180px; height: 180px; border-radius: 10px; background: #fff; padding: 6px; }
#opQR div { font: 500 12px/1.4 var(--o-font); color: var(--o-mute); margin-top: 8px; }
@media (max-width: 1560px) { #opTop .kp .k:nth-child(4) { display: none; } }
@media (max-width: 1380px) { #opTop .kp .k:nth-child(3) { display: none; } }
@media (max-width: 1240px) { #opTop .kp { visibility: hidden; } }
@media (max-width: 980px) { #opTop .iss { display: none; } }
@media (max-width: 1100px) { #opTop .kp { display: none; } #opTime { left: 12px; right: 12px; } #opList, #opSide, body.ops #info { width: 290px; } #opSide { max-height: calc(100% - 200px); } }
/* ---- sober skin: reads as a working tool, not a showcase ---- */
body.ops { --o-glass: #10161d; --o-line: #263039; --o-fg: #e6ebef; --o-mute: #8d99a4; --o-dim: #66727d; --o-sky: #cfd8df;
  --o-disp: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, system-ui, sans-serif; --o-font: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, system-ui, sans-serif; --o-mono: ui-monospace, 'SF Mono', Menlo, monospace; }
.op { border-radius: 8px; -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: 0 1px 3px rgba(0,0,0,.4); }
#opTop { border-radius: 8px; height: 56px; }
#opTop .brand img { width: 30px; height: 30px; border-radius: 6px; }
#opTop h1 { font: 600 16px/1.2 var(--o-font); letter-spacing: 0; }
#opTop .iss { font: 400 12px/1.3 var(--o-font); letter-spacing: 0; }
.op .drill { font: 600 11px/1 var(--o-font); letter-spacing: 0; background: none; border: 1px solid #b8934a; color: #e2c48a; padding: 4px 7px; border-radius: 4px; }
.op .eb { font: 600 13px/1.2 var(--o-font); letter-spacing: 0; text-transform: none; color: var(--o-fg); } .op .eb::before { display: none; }
.kp .k { border-radius: 6px; background: none; border: 0; border-left: 1px solid var(--o-line); padding: 4px 14px; }
.kp .k .l { font: 400 11.5px/1.2 var(--o-font); letter-spacing: 0; text-transform: none; }
.kp .k .v { font: 600 16px/1.2 var(--o-font); } .kp .k.hot .v { color: #f0776c; }
.op .pill { border-radius: 6px; background: #19212a; border-color: #2c3742; font: 500 13px var(--o-font); padding: 7px 12px; }
.op .pill:hover { background: #222c36; } .op .pill.on { background: #e6ebef; color: #0d1318; }
.op .pill.pri { background: #e6ebef; color: #0d1318; } .op .pill.pri:hover { background: #fff; } .op .pill.pri:not(#opTour)::after { content: ''; }
.op .dd .menu { border-radius: 8px; background: #141b23; border-color: #2c3742; box-shadow: 0 8px 24px rgba(0,0,0,.45); width: 260px; padding: 4px; }
.op .menu button { display: block; border-radius: 5px; padding: 9px 10px; font: 600 13px/1.3 var(--o-font); } .op .menu span { display: block; margin-top: 2px; font: 400 12px/1.35 var(--o-font); }
.op .dd.is-open > .pill { background: #222c36; }
.ac { border-radius: 6px; background: #151c24; } .ac::before { width: 3px; } .ac:hover, .ac.sel { background: #1b242e; border-color: #34414d; }
.lvc { font: 600 11px/1 var(--o-font); letter-spacing: 0; text-transform: none; border-radius: 4px; padding: 3px 7px; background: none; border: 1px solid #5b6b78; color: #c8d1d8; }
.lvc.u-RED { border-color: #e0675f; color: #ffb4ad; } .lvc.u-AMBER { border-color: #c9934a; color: #f0c98e; }
.ac .r2 span, .facts span { font: 400 11px/1.2 var(--o-font); letter-spacing: 0; text-transform: none; }
.beacon { animation: none; box-shadow: none; width: 7px; height: 7px; }
.sec input { border-radius: 6px; background: #0b1015; font: 400 12px var(--o-font); }
.dr2 { border-radius: 5px; } .dr2 .s { font: 400 11.5px var(--o-font); }
.hero { border-radius: 6px; background: #151c24; border: 1px solid var(--o-line); border-left: 3px solid var(--c); }
#opSide h2 { font: 600 19px/1.25 var(--o-font); letter-spacing: 0; }
.h3 { font: 600 12px/1.2 var(--o-font); letter-spacing: 0; text-transform: none; color: var(--o-fg); }
.brief { border-radius: 6px; background: #0b1015; font: 400 12.5px/1.55 var(--o-font); }
.dc { border-radius: 3px; } .dc .t { font: 400 10px/1 var(--o-font); }
#opQR { border-radius: 8px; } #opQR img { border-radius: 4px; }
`;

export function setupOps({ AL, FC, dists, alerts, ov, playStory }) {
  document.body.classList.add('ops');
  // the panels take both sides: pull the home view back so all of Assam sits in the free middle
  ov.home.C.copy(ov.home.T.clone().add(ov.home.C.clone().sub(ov.home.T).multiplyScalar(1.5)));
  { const dx = -ov.W * 0.1; ov.home.T.x += dx; ov.home.C.x += dx; } ov.flyTo(ov.home.T.clone(), ov.home.C.clone(), 900);   // nudge west: Barpeta/Dhubri clear the left panel
  // map labels: name + level only (dates and people are in the list and the brief)
  document.querySelectorAll('.al-lab').forEach(e => { e.textContent = e.textContent.split(' · ').slice(0, 2).join(' · '); });
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const el = (id, cls = 'op') => { const e = document.createElement('div'); e.id = id; e.className = cls; document.body.appendChild(e); return e; };
  const issued = AL ? AL.issued : null, drill = AL && AL.mode === 'drill';
  const ALD = AL ? [...AL.districts].sort((a, b) => RANK[b.level] - RANK[a.level] || a.onset.localeCompare(b.onset) || b.people - a.people) : [];
  const covered = new Set(AL ? AL.coverage.districts : []);
  const lead = s => { const r = FC && FC.districts[s] && FC.districts[s].B_qm && FC.districts[s].B_qm['S1>=0.2']; return r ? r[0] : null; };
  const bySlug = Object.fromEntries(ALD.map(d => [d.slug, d]));
  const people = ALD.reduce((s, d) => s + d.people, 0);
  const first = ALD.length ? ALD.map(d => d.onset).sort()[0] : null;
  const cells = AL ? AL.cells : [], hot = cells.filter(c => c.level !== 'YELLOW').length;
  const cmax = c => c.cls ? Math.max(...c.cls) : 1, dcls = s => Math.max(0, ...cells.filter(c => c.district === s).map(cmax)), scls = st => Math.max(1, ...cells.filter(c => st.cells.includes(c.id)).map(cmax));

  // ---- top bar
  const top = el('opTop');
  top.innerHTML = `<div class="brand"><img src="icons/icon-192.png" alt=""><div><h1>Assam flood alerts</h1>
      <div class="iss">${issued ? `Issued ${day(issued)} ${issued.slice(0, 4)}, 07:30 IST` : 'No alert run yet'}</div></div>${drill ? '<span class="drill" title="Replay of a past day, used to test the system">Drill</span>' : ''}</div>
    <div class="kp">
      <div class="k${ALD.length ? ' hot' : ''}"><div class="l">Districts on alert</div><div class="v">${ALD.length}<small>of ${covered.size} watched</small></div></div>
      <div class="k"><div class="l">People on low ground</div><div class="v">${people ? lakh(people) : '0'}</div></div>
      <div class="k"><div class="l">First flood</div><div class="v">${first ? `${day(first)}<small>${rel(inDays(issued, first))}</small>` : '–'}</div></div>
      <div class="k"><div class="l">River points on alert</div><div class="v">${hot}<small>of ${AL ? AL.coverage.cells : 0}</small></div></div>
    </div>
    <div class="acts"><button class="pill pri" id="opTour" onclick="location.href='index.html?tour'">Guided tour</button>
      <div class="dd" id="opDD"><button class="pill" id="opMore" aria-haspopup="true">More</button><div class="menu" role="menu">
        <button onclick="location.href='index.html?tour&pick'">Pick a district<span>What each district stands to lose on 17 June 2022</span></button>
        <button onclick="location.href='district.html?d=nalbari&deep=2022-06-17&tour=1'">Nalbari deep dive<span>Inside one district: river, roads, buildings</span></button>
        <button id="opStory">June 2022 story<span>50 s replay of the flood across Assam</span></button></div></div>
      <button class="pill" id="opLayers">Layers</button>
      <button class="pill icon" id="opApp" title="Open the alert app on a phone (QR code)" aria-label="Phone app QR"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/></svg></button></div>`;
  top.querySelector('#opMore').onclick = e => { e.stopPropagation(); top.querySelector('#opDD').classList.toggle('is-open'); };
  addEventListener('click', e => { if (!e.target.closest('#opDD')) top.querySelector('#opDD')?.classList.remove('is-open'); });
  top.querySelector('#opStory').onclick = () => { document.body.classList.remove('ops'); for (const id of ['opTop', 'opList', 'opSide', 'opTime', 'opQR']) document.getElementById(id)?.remove(); playStory(); };
  top.querySelector('#opLayers').onclick = e => { const on = document.body.classList.toggle('layers'); e.currentTarget.classList.toggle('on', on); };
  const qr = el('opQR'); qr.innerHTML = `<img src="icons/qr-app.png" alt="QR code for the phone app"><div>Scan to open the alert app on a phone. Works on iPhone and Android, no install needed.</div>`;
  top.querySelector('#opApp').onclick = e => { const on = qr.classList.toggle('on'); e.currentTarget.classList.toggle('on', on); };

  // ---- left: active alerts + every district's status
  const list = el('opList');
  const card = d => { const L = LV[d.level], n = inDays(issued, d.onset);
    return `<button class="ac" data-s="${d.slug}" style="--c:${CC[Math.max(1, dcls(d.slug))]}">
      <div class="r1"><span class="nm">${esc(d.name)}</span><span class="lvc u-${d.level}">${L.t}</span></div>
      <div class="r2"><div><span>Starts</span>${rel(n)}</div><div><span>People</span>${lakh(d.people)}</div><div><span>River level</span>${CN[Math.max(1, dcls(d.slug))]}</div></div>
      <div class="rv">${d.stretches.map(s => esc(s.river)).join(' · ')}</div></button>`; };
  const status = d => { const a = bySlug[d.slug];
    if (a) return { c: CC[Math.max(1, dcls(d.slug))], s: `${LV[a.level].t} · ${day(a.onset)}`, k: 10 + RANK[a.level] };
    if (covered.has(d.slug)) return { c: '#3ddc97', s: 'No flood expected', k: 5 };
    return { c: 'rgba(255,255,255,.22)', s: `Warning time ${leadTxt(lead(d.slug))}`, k: 0 }; };
  list.innerHTML = `<div class="hd"><div class="eb">Active alerts</div></div>
    <div class="scroll">${ALD.length ? ALD.map(card).join('') : '<div class="none">No district is on alert today.</div>'}
      <div class="sec"><div class="eb">All 35 districts</div><input id="opQ" type="search" placeholder="Search"></div>
      <div id="opAll"></div>
      <div class="note">Alerts run for districts whose river flood levels are set (${covered.size} so far). For the rest, the grey figure is how many days ahead the corrected GloFAS forecast warned of floods in 2003-2022 tests.</div></div>`;
  const all = [...dists].sort((a, b) => status(b).k - status(a).k || a.name.localeCompare(b.name));
  const drawAll = () => { const q = list.querySelector('#opQ').value.trim().toLowerCase();
    list.querySelector('#opAll').innerHTML = all.filter(d => !q || d.name.toLowerCase().includes(q)).map(d => { const s = status(d);
      return `<div class="dr2" data-s="${d.slug}"><i style="background:${s.c}"></i><span class="n">${esc(d.name)}</span><span class="s">${s.s}</span></div>`; }).join(''); };
  drawAll(); list.querySelector('#opQ').oninput = drawAll;
  list.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s;
    if (bySlug[s]) select(s, true); else { const d = dists.find(x => x.slug === s); if (d) { showBrief(); document.body.classList.remove('op-alert'); ov.focusDistrict(d); mark(s); } } });
  const mark = s => list.querySelectorAll('[data-s]').forEach(e => e.classList.toggle('sel', e.dataset.s === s));

  // ---- right: state brief, or the selected district's alert
  const side = el('opSide');
  const showBrief = () => {
    side.innerHTML = `<div class="eb">Today's brief</div>
      <h2>${ALD.length ? `${ALD.length} district${ALD.length === 1 ? '' : 's'} on alert` : 'No flood alert'}</h2>
      <div class="lead">${ALD.length ? `About ${lakh(people)} people live on low ground the forecast puts under water. First flooding expected ${day(first)}.` : 'No river point is forecast to pass its flood level in the next 15 days.'}</div>
      ${AL ? `<div class="brief">${esc(AL.brief)}</div>` : ''}
      <div class="row2">${AL ? '<button class="pill" id="opCopy">Copy brief</button>' : ''}${ALD[0] ? `<button class="pill pri" data-go="${ALD[0].slug}">open ${esc(ALD[0].name)}</button>` : ''}</div>
      <div class="h3">What the colours mean</div>
      <div class="note" style="margin-top:4px;color:var(--o-mute)">Colour = how high the river runs against its own flood levels</div>
      <div class="lg2" style="flex-wrap:wrap;gap:8px 14px;margin-top:6px">${[1, 2, 3].map(v => `<span><b style="background:${CC[v]}"></b>Above ${CN[v]} level</span>`).join('')}<span><b style="background:#3ddc97"></b>No flood expected</span><span><b style="background:rgba(255,255,255,.22)"></b>Not watched yet</span></div>
      <div class="note">Below the 2-year level: no colour. Act now (within 2 days, forecast sure), Get ready (3 or more days out) and Be aware (possible, less sure) say how soon and how sure.${drill ? ' Drill: a replay of what really happened after 13 June 2022, used to test the system.' : ''}</div>`;
    side.querySelector('#opCopy')?.addEventListener('click', e => { navigator.clipboard?.writeText(AL.brief).then(() => { e.target.textContent = 'Copied'; setTimeout(() => e.target.textContent = 'Copy brief', 1500); }); });
    side.querySelector('[data-go]')?.addEventListener('click', e => select(e.target.dataset.go, true)); };
  const showAlert = d => { const L = LV[d.level], n = inDays(issued, d.onset);
    side.innerHTML = `<button class="back2" id="opBack">‹ All alerts</button>
      <h2>${esc(d.name)}</h2><div class="lead">${esc(d.severity)} flood along ${d.stretches.map(s => esc(s.river)).join(', ')}</div>
      <div class="hero" style="--c:${CC[Math.max(1, dcls(d.slug))]}"><div style="display:flex;justify-content:space-between;align-items:center"><span class="lvc u-${d.level}">${L.t}</span><span class="mono" style="font-size:11px;color:var(--o-mute)">${d.confidence === 'replay' ? 'DRILL REPLAY' : `${Math.round(d.agree * 100)}% OF RUNS AGREE`}</span></div>
        <div class="big" style="margin-top:8px">${rel(n)}<small>${day(d.onset)}</small></div>
        <div class="facts"><div><span>Peak</span>${day(d.peak)}</div><div><span>People</span>${lakh(d.people)}</div><div><span>Warning</span>${n} day${n === 1 ? '' : 's'}</div></div></div>
      <div class="h3">Rivers and places</div>
      ${d.stretches.map(s => `<div class="st" style="--c:${CC[scls(s)]}"><b>${esc(s.river)}</b> expected above its ${CN[scls(s)]} level from ${day(s.onset)}
        <div class="m">About ${lakh(s.people)} people on the low ground · near ${s.places.map(esc).join(', ')}</div></div>`).join('')}
      <div class="h3">${d.level === 'RED' ? 'Do now' : 'Get ready'}</div>
      <ul class="todo">${d.actions.map((a, i) => `<li><input type="checkbox" id="opT${i}"><label for="opT${i}">${esc(a)}</label></li>`).join('')}</ul>
      <div class="row2"><a class="pill pri" style="text-decoration:none" href="district.html?d=${d.slug}">open full 3d model</a><button class="pill" id="opMsg">Copy message</button></div>
      <div class="note">${esc(d.body)}</div>`;
    side.querySelector('#opBack').onclick = () => { ov.unfocus(); };
    side.querySelector('#opMsg').onclick = e => navigator.clipboard?.writeText(`${d.title}\n${d.body}`).then(() => { e.target.textContent = 'Copied'; setTimeout(() => e.target.textContent = 'Copy message', 1500); }); };
  const select = (s, fly) => { const d = bySlug[s]; if (!d) return; document.body.classList.add('op-alert'); showAlert(d); mark(s); drawTime(d);
    if (fly) { const dd = dists.find(x => x.slug === s); if (dd) ov.focusDistrict(dd); } };
  showBrief();

  // ---- bottom: 15 days from issue; colour = worst level of river points flooding that day (onset to district peak + 1)
  const tm = el('opTime');
  const drawTime = only => { if (!AL) { tm.innerHTML = '<div class="none">No alert run yet.</div>'; return; }
    const days = AL.days, active = days.map(() => 0), pk = new Set();
    for (const c of cells) { if (only && c.district !== only.slug) continue; (c.cls || []).forEach((v, i) => { if (i < days.length) active[i] = Math.max(active[i], v); }); }
    for (const a of (only ? [only] : ALD)) pk.add(a.peak);
    const name = Object.keys(RANK);
    tm.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><div class="eb">${only ? `${esc(only.name)} · next 15 days` : 'Next 15 days · highest river level'}</div>
      <div class="lg2">${[1, 2, 3].map(v => `<span><b style="background:${CC[v]}"></b>${CN[v]}</span>`).join('')}<span>▲ peak</span></div></div>
      <div class="tl" style="grid-template-columns:repeat(${days.length},1fr)">${days.map((s, i) => { const r = active[i];
        return `<div class="dc${i === 0 ? ' today' : ''}" style="--c:${r ? CC[r] : 'transparent'}" title="${day(s)}${r ? ': rivers above their ' + CN[r] + ' level' : ''}">
          <div class="f" style="height:${r ? 30 + r * 23 : 0}%"></div>${pk.has(s) ? '<span class="pk">▲</span>' : ''}<span class="t">${i === 0 ? 'TODAY' : D(s).getDate()}</span></div>`; }).join('')}</div>`; };
  drawTime(null);

  // ---- map ties: a click on an alerted district (map, label) opens its alert; leaving the district returns to the brief
  addEventListener('ov-focus', e => { const s = e.detail && e.detail.slug; if (bySlug[s]) { if (!document.body.classList.contains('op-alert') || side.dataset.s !== s) select(s, false); side.dataset.s = s; }
    else { document.body.classList.remove('op-alert'); side.dataset.s = ''; showBrief(); drawTime(null); mark(s); } });
  const tip = el('opTip');
  addEventListener('ov-hover', e => { const d = e.detail; if (!d) { tip.style.display = 'none'; return; } const s = status(d), p = window.__ovPtr || [0, 0];
    tip.innerHTML = `<i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${s.c};margin-right:7px"></i>${esc(d.name)}<span>${s.s}</span>`;
    tip.style.left = p[0] + 'px'; tip.style.top = p[1] + 'px'; tip.style.display = 'block'; });
  document.querySelector('#view canvas')?.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
  addEventListener('keydown', e => { if (e.key === 'Escape') { document.body.classList.remove('layers'); top.querySelector('#opLayers').classList.remove('on'); qr.classList.remove('on'); top.querySelector('#opApp').classList.remove('on'); } });
  addEventListener('ov-unfocus', () => { document.body.classList.remove('op-alert'); side.dataset.s = ''; showBrief(); drawTime(null); mark(null); });
}
