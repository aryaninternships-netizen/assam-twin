// Smaller downloads on a static host that sends files uncompressed (Hugging Face static Spaces): big files also exist as
// pre-gzipped copies (<file>.gz, written by src/gz_assets.py). fetchBytes tries the .gz copy first and gunzips it in the
// browser (DecompressionStream); it falls back to the plain file if the copy is missing or the browser is too old.
// If a server ever adds Content-Encoding itself, the bytes arrive already unpacked: the gzip magic check handles that.
const gunzip = async b => (b[0] === 0x1f && b[1] === 0x8b) ? new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : b;
export async function fetchBytes(url, gz = true) {
  if (gz && typeof DecompressionStream === 'function') {
    try { const r = await fetch(url + '.gz'); if (r.ok) return await gunzip(new Uint8Array(await r.arrayBuffer())); } catch (e) { /* fall back */ }
  }
  const r = await fetch(url); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
}
export async function fetchJSON(url, gz = true) { const b = await fetchBytes(url, gz); return b ? JSON.parse(new TextDecoder().decode(b)) : null; }
// DEM packed as int16 running differences of half-metre steps (dem.d16.gz): ~5 MB instead of 17.6 MB of float32
export async function fetchDEM(url) {
  const d = await fetchBytes(url.replace(/\.f32$/, '.d16'), true).catch(() => null);
  if (d && url.endsWith('.f32') && d.byteLength % 2 === 0) { const s = new Int16Array(d.buffer, d.byteOffset, d.byteLength / 2), o = new Float32Array(s.length); let a = 0; for (let i = 0; i < s.length; i++) { a += s[i]; o[i] = a * 0.5; } return o; }
  const b = await fetchBytes(url, false); return b ? new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4) : null;
}
// float32 arrays packed as 4 byte planes then gzipped (<file>.s4.gz): byte shuffling lets gzip find the repeats in floats
export async function fetchShuf(url) {
  const r = await fetch(url + '.s4.gz').catch(() => null); if (!r || !r.ok) return null;
  const b = await gunzip(new Uint8Array(await r.arrayBuffer()));
  const n = b.byteLength / 4, o = new Uint8Array(b.byteLength);
  for (let k = 0; k < 4; k++) { const off = k * n; for (let i = 0; i < n; i++) o[i * 4 + k] = b[off + i]; }
  return new Float32Array(o.buffer);
}
// one district package file by name, using the packed copy listed in meta.gz when there is one (falls back to the plain file)
export async function fetchPkg(base, f, T, list) {
  const has = list && list.includes(f), plain = async () => { const r = await fetch(base + f); return r.ok ? new T(await r.arrayBuffer()) : null; };
  if (!has || typeof DecompressionStream !== 'function') return plain().catch(() => null);
  try {
    if (f.endsWith('.json')) { const b = await fetchBytes(base + f, true); return b ? JSON.parse(new TextDecoder().decode(b).replace(/\bNaN\b/g, 'null')) : null; }
    let v = null;
    if (f === 'dem.f32') v = await fetchDEM(base + f);
    else if (T === Float32Array) v = await fetchShuf(base + f);
    else { const b = await fetchBytes(base + f, true); v = b ? new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT) : null; }
    return v ?? await plain();
  } catch (e) { console.warn('packed load failed, plain file', f, e); return T ? plain().catch(() => null) : null; }
}
