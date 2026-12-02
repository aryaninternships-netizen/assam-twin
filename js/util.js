// Shared helpers: fetch, existence checks, PNG index decoder (no colour management), GLSL noise.

export async function bin(url, T) { try { const r = await fetch(url); if (!r.ok) return null; return new T(await r.arrayBuffer()); } catch { return null; } }
export async function json(url) { try { const r = await fetch(url); if (!r.ok) return null; return JSON.parse((await r.text()).replace(/\bNaN\b/g, 'null')); } catch (e) { console.warn('json', url, e.message); return null; } }
export async function exists(url) { try { const r = await fetch(url, { method: 'HEAD' }); return r.ok; } catch { return false; } }

// Decode an 8-bit greyscale or palette PNG to its raw sample values (palette INDICES, not colours).
// Canvas decoding would apply palettes and colour management, which breaks class codes.
export async function decodePNG8(url) {
  const r = await fetch(url); if (!r.ok) return null;
  const buf = new Uint8Array(await r.arrayBuffer()), dv = new DataView(buf.buffer);
  let p = 8, w = 0, h = 0, bitDepth = 8, colorType = 0, interlace = 0; const idat = [];
  while (p < buf.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(...buf.subarray(p + 4, p + 8)), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); bitDepth = d[8]; colorType = d[9]; interlace = d[12]; }
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (interlace) throw new Error('interlaced PNG not supported: ' + url);
  const ch = { 0: 1, 3: 1, 4: 2, 2: 3, 6: 4 }[colorType];
  if (bitDepth !== 8 && bitDepth !== 16) throw new Error(`PNG bit depth ${bitDepth} not supported`);
  const bpp = ch * (bitDepth / 8);
  const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const stride = w * bpp, out = new Uint8Array(w * h); let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0; let v = row[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[x] = v & 255;
    }
    const o = y * w; for (let x = 0; x < w; x++) out[o + x] = cur[x * bpp];   // first channel (high byte if 16-bit)
    const t = prev; prev = cur; cur = t;
  }
  return { w, h, data: out };
}

// GLSL: hash + value noise + fbm + cellular helpers (world metres in, 0..1 out)
export const GLSL_NOISE = /* glsl */`
float h21(vec2 p){ p = mod(p, 2048.0); p = fract(p*vec2(0.1031, 0.1030)*7.13 + vec2(0.37, 0.71)); p += dot(p, p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n = h21(p); return vec2(n, h21(p+n*17.13)); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm3(vec2 p){ return 0.5*vnoise(p) + 0.3*vnoise(p*2.03+7.1) + 0.2*vnoise(p*4.11+3.7); }
// returns (cell id hash, dist to cell edge in cell units) for a rotated jittered grid of cell size s
vec3 fieldCell(vec2 p, vec2 s, float ang){ float c = cos(ang), sn = sin(ang); vec2 q = vec2(c*p.x + sn*p.y, -sn*p.x + c*p.y)/s;
  // irregular parcels: each row (strip) gets its own width factor and offset, plus a soft domain warp
  q += (vec2(vnoise(q*0.21+1.7), vnoise(q*0.21+8.3))-0.5)*0.35;
  float row = floor(q.y), wf = 0.6 + 0.9*h21(vec2(row, 7.1));
  q.x = q.x/wf + h21(vec2(row, 2.9))*3.0;
  vec2 i = floor(q), f = fract(q); vec2 e = min(f, 1.0-f)*s*vec2(wf, 1.0); return vec3(h21(i), min(e.x, e.y), h21(i+3.3)); }
`;

// drop the JS copy of a static geometry's buffers once they are on the GPU (bounds must be computed first)
export function freeOnUpload(g) {
  const f = function () { this.array = null; };
  for (const a of Object.values(g.attributes)) a.onUpload(f);
  if (g.index) g.index.onUpload(f);
  return g;
}
