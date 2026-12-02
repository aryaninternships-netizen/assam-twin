// Shared "mission control" look for the guided tour (overview) and the district deep dive: dark glass panels with corner
// brackets, monospace labels, cyan accent, flood-class colours. injectHud() once; hudEl(cls, html) makes fixed elements.
export const HUDC = { cyan: '#5cc8ff', calm: 'rgb(120,170,215)', c1: 'rgb(255,212,59)', c2: 'rgb(255,146,43)', c3: 'rgb(250,82,82)', water: 'rgb(30,110,230)' };
export const CLASS_COL = [[120, 170, 215], [255, 212, 59], [255, 146, 43], [250, 82, 82]];
export const CLASS_TXT = ['normal', '2-year level', '5-year level', '10-year level'];

export function injectHud() {
  if (document.getElementById('hud-css')) return;
  const css = document.createElement('style'); css.id = 'hud-css';
  css.textContent = `
  :root{--hc:#5cc8ff;--hb:rgba(92,200,255,.28);--hp:rgba(6,12,20,.72);--mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace}
  .hud-vig{position:fixed;inset:0;z-index:40;pointer-events:none;background:radial-gradient(ellipse at 50% 45%,transparent 62%,rgba(2,5,10,.4) 100%)}
  .hud-scan{position:fixed;inset:0;z-index:41;pointer-events:none;opacity:.05;background:repeating-linear-gradient(0deg,#fff 0 1px,transparent 1px 3px)}
  .hud-p{position:fixed;z-index:52;background:var(--hp);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border:1px solid var(--hb);padding:12px 14px;color:#dbe7f3;font:500 12px/1.5 var(--mono);transition:opacity .6s,transform .6s}
  .hud-p::before,.hud-p::after{content:"";position:absolute;width:12px;height:12px;border:2px solid var(--hc)}
  .hud-p::before{left:-2px;top:-2px;border-right:0;border-bottom:0}.hud-p::after{right:-2px;bottom:-2px;border-left:0;border-top:0}
  .hud-k{color:var(--hc);letter-spacing:.12em;font-size:10.5px;text-transform:uppercase}
  .hud-big{display:block;font:600 clamp(26px,2.8vw,40px)/1.05 var(--mono);color:#fff;letter-spacing:-.02em;margin:4px 0 2px}
  .hud-row{display:flex;justify-content:space-between;gap:16px;border-top:1px solid rgba(92,200,255,.12);padding-top:4px;margin-top:4px}
  .hud-row b{color:#fff;font-weight:600}
  .hud-li{display:flex;align-items:center;gap:8px;padding:3px 0;cursor:pointer}.hud-li:hover{color:#fff}
  .hud-li i{width:9px;height:9px;flex:none}.hud-li span{flex:1}.hud-li em{font-style:normal;color:#fff}
  .hud-cap{position:fixed;left:18px;bottom:18px;z-index:52;max-width:min(520px,40vw)}
  .hud-cap .hud-k{display:block;margin-bottom:6px}
  .hud-cap h2{text-transform:none;margin:0;font:600 clamp(17px,1.6vw,23px)/1.2 system-ui,sans-serif;color:#fff;letter-spacing:-.01em}
  .hud-cap p{margin:.4em 0 0;font:400 clamp(12.5px,.98vw,14.5px)/1.45 system-ui,sans-serif;color:#d0dbe6}
  .hud-cap .src{margin-top:.5em;font:400 9.5px/1.4 var(--mono);opacity:.85;color:#8ea3b8}
  .hud-btn{border:1px solid var(--hb);background:rgba(6,12,20,.6);color:#dbe7f3;padding:7px 12px;font:600 11.5px var(--mono);letter-spacing:.06em;cursor:pointer;text-transform:uppercase}
  .hud-btn:hover{border-color:var(--hc);color:#fff}.hud-btn.main{background:var(--hc);color:#04121d;border-color:var(--hc)}
  .hud-bar{display:none}.hud-p,.hud-tl,.tr-chap{transition:opacity .35s}.hud-hide .hud-p,.hud-hide .hud-tl,.hud-hide .tr-chap,.hud-hide .hud-lab,.hud-hide .hud-pin{opacity:0!important;pointer-events:none}.hud-top{top:0}.hud-bot{bottom:0}
  .hud-lab{position:fixed;z-index:49;transform:translate(-50%,-100%);font:600 11px/1.3 var(--mono);color:#e7f1fb;white-space:nowrap;pointer-events:none;padding:3px 7px;background:rgba(6,12,20,.78);border-left:2px solid var(--hc);letter-spacing:.04em}
  .hud-lab.c1{border-color:${HUDC.c1}}.hud-lab.c2{border-color:${HUDC.c2}}.hud-lab.c3{border-color:${HUDC.c3}}.hud-lab.warn{border-color:#ffb000}
  .hud-pin{position:fixed;z-index:48;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;pointer-events:none}
  .hud-pin::after{content:"";position:absolute;inset:-6px;border-radius:50%;border:1.5px solid currentColor;animation:hudp 1.6s infinite}
  @keyframes hudp{from{transform:scale(.4);opacity:1}to{transform:scale(1.6);opacity:0}}
  .hud-tl{position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:52;display:flex;gap:0;font:600 10.5px var(--mono);color:#8ea3b8}
  .hud-tl span{padding:5px 10px;border-top:2px solid rgba(92,200,255,.18)}.hud-tl span.on{color:#fff;border-color:var(--hc)}.hud-tl span.fl{color:${HUDC.c3}}
  .hud-cards{position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(ellipse at center,rgba(3,7,12,.55),rgba(3,7,12,.9));color:#dbe7f3;font-family:var(--mono)}
  .hud-cards h1{margin:0 0 6px;font:600 clamp(24px,3vw,40px)/1.15 system-ui,sans-serif;color:#fff;text-align:center}
  .hud-cards p{margin:0 0 22px;font:400 14px/1.5 system-ui;color:#b9c7d6;max-width:640px;text-align:center}
  .hud-grid{display:grid;grid-template-columns:repeat(4,minmax(0,220px));gap:12px;max-width:94vw}
  .hud-card{position:relative;background:rgba(8,16,26,.85);border:1px solid var(--hb);padding:12px 14px;cursor:pointer;text-align:left;color:#dbe7f3;font:500 11.5px/1.55 var(--mono)}
  .hud-card:hover{border-color:var(--hc);transform:translateY(-2px)}.hud-card b{display:block;font:600 15px system-ui;color:#fff;margin-bottom:4px}
  .hud-card .go{color:var(--hc);margin-top:6px;display:block}
  .hud-qr{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:rgba(2,6,12,.78);backdrop-filter:blur(4px)}
  .hud-qr .box{position:relative;background:#f4f8fb;color:#06121d;padding:22px 24px 18px;text-align:center;max-width:min(360px,90vw);font:500 13px/1.4 system-ui}
  .hud-qr .box svg{width:min(260px,70vw);height:auto;display:block;margin:0 auto 10px}.hud-qr .box b{display:block;font:700 17px system-ui;margin-bottom:10px}
  .hud-qr .box code{display:block;font:500 10.5px var(--mono);color:#35506a;word-break:break-all;margin-top:6px}
  .hud-qr .x{position:absolute;right:8px;top:6px;border:0;background:none;font:600 20px system-ui;cursor:pointer;color:#06121d}
  @media (max-width:800px){.hud-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.hud-cap{max-width:none;right:18px}}
  @media (max-width:700px){
    .hud-cards{justify-content:flex-start;overflow-y:auto;padding:16px 10px 24px}.hud-cards h1{font-size:22px}.hud-cards p{font-size:12.5px;margin-bottom:12px}
    .hud-grid{gap:8px}.hud-card{padding:9px 10px;font-size:10.5px}.hud-card b{font-size:13.5px}
    .hud-cap{left:8px!important;right:8px!important;bottom:58px!important;max-width:none!important;max-height:34vh;overflow-y:auto;padding:10px 12px!important}
    .hud-cap h2{font-size:16.5px!important}.hud-cap p{font-size:12.5px!important;line-height:1.4!important}.hud-cap .src{display:none!important}
    .hud-p{padding:8px 10px}.hud-p::before,.hud-p::after{width:9px;height:9px}
    .hud-big{font-size:24px!important}.hud-k{font-size:9px;letter-spacing:.08em}
    .hud-btn{padding:8px 9px;font-size:10px;letter-spacing:.03em}
    .hud-lab{font-size:9.5px;padding:2px 5px}}`;
  document.head.appendChild(css);
}
// "Scan to open on your phone": QR code of a link in an overlay (qrcode-generator from jsdelivr, loaded on first use)
let qrLib = null;
export async function showQR(url = location.href, title = 'Scan to open on your phone') {
  injectHud();
  qrLib ||= new Promise((ok, no) => { if (window.qrcode) return ok(window.qrcode); const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js'; sc.onload = () => ok(window.qrcode); sc.onerror = no; document.head.appendChild(sc); });
  const o = hudEl('hud-qr', `<div class="box"><button class="x" aria-label="Close">×</button><b>${title}</b><div class="q">Loading…</div><code>${url.replace(/&/g, '&amp;')}</code></div>`);
  o.onclick = ev => { if (ev.target === o || ev.target.classList.contains('x')) o.remove(); };
  try { const q = (await qrLib)(0, 'M'); q.addData(url); q.make(); o.querySelector('.q').innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); }
  catch { o.querySelector('.q').textContent = 'QR code could not load (offline?). Use the link below.'; }
  return o;
}
export const hudEl = (cls, html = '', parent = document.body) => { const e = document.createElement('div'); e.className = cls; e.innerHTML = html; parent.appendChild(e); return e; };
export const lakhs = n => n >= 1e5 ? `${(n / 1e5).toFixed(n >= 1e6 ? 0 : 2).replace(/\.?0+$/, '')} lakh` : n.toLocaleString('en-IN');
