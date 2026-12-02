// "Rotate your phone" prompt for the cinematic views (story, demo, 3D) on a phone held upright. askRotate() resolves as soon as the
// phone is turned sideways or the viewer taps "continue upright"; on desktops and landscape phones it resolves at once.
// hintRotate() is the soft version for the free 3D map: a small pill that goes away by itself.
const upright = () => innerWidth < 760 && innerHeight > innerWidth;
const css = `.rot{position:fixed;inset:0;z-index:200;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;
    background:radial-gradient(120% 80% at 50% 30%,rgba(18,40,62,.92),rgba(3,4,5,.96));-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);
    color:#eef5fa;font:500 15px/1.45 Montserrat,system-ui,sans-serif;text-align:center;padding:24px;transition:opacity .4s}
  .rot svg{width:84px;height:84px;animation:rot-turn 2.4s ease-in-out infinite;filter:drop-shadow(0 6px 18px rgba(124,200,255,.35))}
  @keyframes rot-turn{0%,20%{transform:rotate(0)}45%,75%{transform:rotate(-90deg)}100%{transform:rotate(0)}}
  .rot b{font:600 22px/1.2 'Montserrat Alternates',Montserrat,system-ui;letter-spacing:-.01em}
  .rot p{margin:0;color:#a9b8c4;max-width:280px}
  .rot button{margin-top:8px;background:none;border:1px solid rgba(255,255,255,.22);color:#a9b8c4;border-radius:999px;padding:9px 18px;font:500 13px Montserrat,system-ui}
  .rot-pill{position:fixed;left:50%;top:max(14px,env(safe-area-inset-top));transform:translateX(-50%);z-index:200;display:flex;align-items:center;gap:8px;
    padding:8px 14px;border-radius:999px;background:rgba(14,22,32,.72);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);
    border:1px solid rgba(255,255,255,.16);color:#eef5fa;font:500 13px Montserrat,system-ui;white-space:nowrap;transition:opacity .5s}
  .rot-pill svg{width:18px;height:18px;animation:rot-turn 2.4s ease-in-out infinite}
  @media (prefers-reduced-motion:reduce){.rot svg,.rot-pill svg{animation:none}}`;
const phone = `<svg viewBox="0 0 48 48" fill="none" stroke="#7cc8ff" stroke-width="2.4" stroke-linecap="round"><rect x="14" y="4" width="20" height="40" rx="4"/><path d="M21 39h6"/></svg>`;
let styled = false;
const style = () => { if (styled) return; styled = true; const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); };

let asked = null;                                    // one prompt per page: the early call (while the map loads) and the story share it
export function askRotate(what = 'This story') {
  if (asked) return asked;
  if (!upright()) return Promise.resolve();
  style();
  const o = document.createElement('div'); o.className = 'rot';
  o.innerHTML = `${phone}<b>Turn your phone sideways</b><p>${what} plays wide, like a film. Rotate your phone for the best view.</p><button>continue upright</button>`;
  document.body.appendChild(o);
  return asked = new Promise(done => {
    const end = () => { removeEventListener('resize', chk); o.style.opacity = 0; setTimeout(() => o.remove(), 400); done(); };
    const chk = () => { if (!upright()) end(); };
    addEventListener('resize', chk); o.querySelector('button').onclick = end;
  });
}

export function hintRotate() {
  if (!upright()) return;
  style();
  const p = document.createElement('div'); p.className = 'rot-pill'; p.innerHTML = `${phone}Turn sideways for a wider view`;
  document.body.appendChild(p);
  const end = () => { removeEventListener('resize', chk); p.style.opacity = 0; setTimeout(() => p.remove(), 500); };
  const chk = () => { if (!upright()) end(); };
  addEventListener('resize', chk); p.onclick = end; setTimeout(end, 6000);
}
