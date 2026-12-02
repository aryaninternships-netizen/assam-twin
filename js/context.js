// Context ring for a district model: the neighbouring land beyond the package's bounding box, from the whole-Assam overview
// (250 m terrain + land cover, cut per district by src/build_context.py into ctx.json / ctx.u16 / ctx.jpg). It is drawn
// in the district's own metres at true height (depth-offset behind the detail) and greyed like the out-of-district land inside the box, so the detailed
// district reads as part of a continuous landscape. Every second cell is used (500 m): it is background, mostly in haze.
import * as THREE from 'three';

export async function buildContext({ base, meta, W, H }) {
  const c = await fetch(base + 'ctx.json').then(r => r.ok ? r.json() : null).catch(() => null);
  if (!c) return null;
  const [buf, tex] = await Promise.all([fetch(base + 'ctx.u16').then(r => r.arrayBuffer()), new THREE.TextureLoader().loadAsync(base + 'ctx.jpg')]);
  const Z = new Uint16Array(buf), st = 2, gx = Math.floor((c.nx - 1) / st) + 1, gy = Math.floor((c.ny - 1) / st) + 1;
  const [cw, cs, ce, cn] = c.bbox, [w, s] = meta.bbox, kx = 111320 * Math.cos(meta.latc * Math.PI / 180), ky = 110574;
  const P = new Float32Array(gx * gy * 3), UV = new Float32Array(gx * gy * 2), inB = new Uint8Array(gx * gy), pad = c.res;
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
    const ii = Math.min(c.nx - 1, i * st), jj = Math.min(c.ny - 1, j * st), v = j * gx + i;
    const lon = cw + (ii + 0.5) / c.nx * (ce - cw), lat = cn - (jj + 0.5) / c.ny * (cn - cs), x = (lon - w) * kx, y = (lat - s) * ky;
    P[v * 3] = x; P[v * 3 + 1] = Z[jj * c.nx + ii] / 4 - 20; P[v * 3 + 2] = -y;
    UV[v * 2] = (ii + 0.5) / c.nx; UV[v * 2 + 1] = 1 - (jj + 0.5) / c.ny;
    inB[v] = x > pad && x < W - pad && y > pad && y < H - pad ? 1 : 0;   // the detailed model covers these
  }
  const I = [];
  for (let j = 0; j + 1 < gy; j++) for (let i = 0; i + 1 < gx; i++) {
    const a = j * gx + i; if (inB[a] && inB[a + 1] && inB[a + gx] && inB[a + gx + 1]) continue;
    I.push(a, a + gx, a + 1, a + 1, a + gx, a + gx + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
  g.setIndex(new THREE.BufferAttribute(gx * gy > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1)); g.computeVertexNormals();
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: 6, polygonOffsetUnits: 6 });   // true height; loses depth ties to the detailed model
  mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>',
    '#include <map_fragment>\n diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.7) * 0.8;'); };
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'context'; mesh.renderOrder = -1;
  return mesh;
}
