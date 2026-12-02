// Private hosting on Hugging Face: the site lives in a private Space, the district packages in a private dataset. When the page runs
// on *.hf.space, DIST_BASE points at the dataset and every request to it (fetch and <img>) carries the read-only token from
// js/hf_token.js (window.HF_READ_TOKEN, placed in the Space by its owner; never committed to the local project). Locally: no-op.
// GitHub Pages copy (Assam Twin): districts listed in GH_LOCAL ship inside the repo (fast CDN); the rest are read from the dataset.
(function () {
  if (!/\.github\.io$/.test(location.hostname)) return;
  const HF = 'https://huggingface.co/datasets/aryanpif/assam-3d-districts/resolve/main/districts/', GH_LOCAL = new Set(['nalbari', 'barpeta']);
  window.DIST_BASE = 'districts/';
  const route = u => { if (typeof u !== 'string') return u; const m = /^(?:\.\/)?districts\/([^/]+)\/(.+)$/.exec(u); return m && !GH_LOCAL.has(m[1]) ? HF + m[1] + '/' + m[2] : u; };
  const _fetch = window.fetch.bind(window);
  window.fetch = (input, init) => typeof input === 'string' ? _fetch(route(input), init) : _fetch(input, init);
  const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, route(v)); } });
})();
(function () {
  const hosted = /\.hf\.space$/.test(location.hostname);
  window.DIST_BASE = hosted ? 'https://huggingface.co/datasets/aryanpif/assam-3d-districts/resolve/main/districts/' : 'districts/';
  const tok = window.HF_READ_TOKEN, base = window.DIST_BASE;
  if (!hosted || !tok) return;
  const mine = u => typeof u === 'string' && u.startsWith(base);
  const _fetch = window.fetch.bind(window);
  window.fetch = (input, init = {}) => {
    const url = typeof input === 'string' ? input : input && input.url;
    if (!mine(url)) return _fetch(input, init);
    const h = new Headers(init.headers || {}); h.set('Authorization', 'Bearer ' + tok);
    return _fetch(url, { ...init, headers: h });
  };
  // images (three.js TextureLoader, new Image()): fetch with the token, then hand the element a blob URL
  const desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true, get() { return desc.get.call(this); },
    set(v) { if (!mine(v)) return desc.set.call(this, v);
      window.fetch(v).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); })
        .then(b => desc.set.call(this, URL.createObjectURL(b))).catch(() => this.dispatchEvent(new Event('error'))); } });
})();
