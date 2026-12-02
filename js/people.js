// People models: sex x age group, walk-cycle parts. Built from the kit.
import * as THREE from 'three';
import { Kit, SKIN, HAIR, W1, seg } from './kit.js?v=6';

// people: sex x age group. Proportions on the street follow MoHFW 2026 projection for Assam (Statistical Handbook 2025, tables 1.08-1.09):
// 0-14 = 24.2 %, 15-59 = 66.1 %, 60+ = 9.8 %; female 49.2 %
export const PEOPLE = [
  { id: 'man',      label: 'Man (15-59)',        sex: 'm', age: 'adult', share: 0.661 * 0.508 },
  { id: 'woman',    label: 'Woman (15-59)',      sex: 'f', age: 'adult', share: 0.661 * 0.492 },
  { id: 'boy',      label: 'Boy (0-14)',         sex: 'm', age: 'child', share: 0.242 * 0.508 },
  { id: 'girl',     label: 'Girl (0-14)',        sex: 'f', age: 'child', share: 0.242 * 0.492 },
  { id: 'oldman',   label: 'Elderly man (60+)',  sex: 'm', age: 'old',   share: 0.098 * 0.508 },
  { id: 'oldwoman', label: 'Elderly woman (60+)', sex: 'f', age: 'old',  share: 0.098 * 0.492 },
];
// built at unit proportions then scaled; returns { geo, hip, shoulder } (pivots for the walk cycle)
export function personGeo(id) {
  const k = new Kit(), sk = SKIN[(Math.random() * 3) | 0];
  const H = { man: 1.68, woman: 1.56, boy: 1.22, girl: 1.18, oldman: 1.62, oldwoman: 1.5 }[id], s = H / 1.7;
  const old = id.startsWith('old'), child = id === 'boy' || id === 'girl', fem = id === 'woman' || id === 'girl' || id === 'oldwoman';
  const hip = 0.88 * s, sh = 1.42 * s, lean = old ? 0.06 : 0;
  const TR = child ? [0.13, 0.17, 0.35] : [0.18, 0.2, 0.26], top = child ? [0.95, 0.95, 0.95] : old ? [0.9, 0.88, 0.82] : W1, tt = child || old ? 0 : 1;
  const legR = 0.062 * s, legL = 0.86 * s - 2 * legR;
  // legs / lower garment
  if (id === 'woman' || id === 'oldwoman') {      // mekhela: smooth flared wrap skirt, red woven hem, feet
    const c = id === 'oldwoman' ? [0.93, 0.9, 0.82] : W1, ti = id === 'oldwoman' ? 0 : 1;
    k.lathe([[0.0, 0.0], [0.2 * s, 0.0], [0.21 * s, 0.08 * s], [0.18 * s, 0.5 * s], [0.16 * s, 0.86 * s], [0.0, 0.9 * s]], 0, 0.06, 0, c, ti, 0, 0.85);
    k.lathe([[0.205 * s, 0.0], [0.215 * s, 0.07 * s], [0.0, 0.07 * s]], 0, 0.06, 0, [0.62, 0.12, 0.1], 0, 0, 0.86);
    if (seg(1, 0)) k.sph(0.06 * s, 0.05, 0.04, 0.08 * s, sk, 0, 1, 0.6).sph(0.06 * s, 0.05, 0.04, -0.08 * s, sk, 0, 2, 0.6);
  } else if (id === 'girl') {
    k.lathe([[0.0, 0.0], [0.21 * s, 0.0], [0.16 * s, 0.32 * s], [0.0, 0.33 * s]], 0, 0.56 * s, 0, [0.13, 0.17, 0.35], 0, 0, 0.85);
    k.cap(legR, 0.5 * s, 0, 0.32 * s, 0.075 * s, sk, 0, 1).cap(legR, 0.5 * s, 0, 0.32 * s, -0.075 * s, sk, 0, 2);
  } else if (id === 'oldman') {                    // dhoti to the shins, bare lower legs
    k.cap(0.075 * s, 0.5 * s, 0, 0.6 * s, 0.095 * s, [0.95, 0.94, 0.9], 0, 1).cap(0.075 * s, 0.5 * s, 0, 0.6 * s, -0.095 * s, [0.95, 0.94, 0.9], 0, 2);
    k.cap(legR * 0.9, 0.28 * s, 0, 0.2 * s, 0.095 * s, sk, 0, 1).cap(legR * 0.9, 0.28 * s, 0, 0.2 * s, -0.095 * s, sk, 0, 2);
  } else {                                         // trousers (man) / shorts + bare legs (boy)
    const lc = id === 'boy' ? sk : TR;
    k.cap(legR, legL, 0, hip / 2, 0.09 * s, lc, 0, 1).cap(legR, legL, 0, hip / 2, -0.09 * s, lc, 0, 2);
    if (id === 'boy') k.cap(0.08 * s, 0.14 * s, 0, 0.72 * s, 0.085 * s, TR, 0, 1).cap(0.08 * s, 0.14 * s, 0, 0.72 * s, -0.085 * s, TR, 0, 2);
  }
  const lo = !seg(1, 0);   // district detail: boxes for shoes and hands
  if (!fem || child) for (const [z, pt] of [[0.09, 1], [-0.09, 2]]) lo ? k.box(0.2 * s, 0.06 * s, 0.09 * s, 0.04, 0.03, z * s, [0.12, 0.1, 0.09], 0, pt) : k.sph(0.07 * s, 0.04, 0.035, z * s, [0.12, 0.1, 0.09], 0, pt, 0.5);   // shoes
  // torso: lathe profile (hips, waist, chest, shoulders, neck) flattened front to back, leaning forward for the elderly
  { const P = fem ? [[0.0, 0.86], [0.165, 0.87], [0.172, 0.95], [0.13, 1.06], [0.16, 1.2], [0.165, 1.33], [0.15, 1.42], [0.06, 1.47], [0.0, 1.48]]
      : [[0.0, 0.86], [0.155, 0.87], [0.158, 0.95], [0.148, 1.05], [0.18, 1.22], [0.195, 1.36], [0.17, 1.43], [0.06, 1.48], [0.0, 1.49]];
    const g = new THREE.LatheGeometry(P.map(([r, y]) => new THREE.Vector2(r * s * (child ? 0.85 : 1), y * s)), seg(14, 7)).scale(0.62, 1, 1);
    if (lean) g.rotateZ(-lean * 1.2).translate(lean, 0, 0); k.add(g, top, tt);
    if (!fem && !child && !old) k.add(new THREE.CylinderGeometry(0.152 * s, 0.152 * s, 0.035 * s, seg(14, 7)).scale(0.64, 1, 1).translate(0, 0.885 * s, 0), [0.1, 0.08, 0.07]);   // belt
    if (!fem && seg(1, 0)) k.add(new THREE.TorusGeometry(0.055 * s, 0.014 * s, 4, 10).rotateX(Math.PI / 2).translate(lean * 1.4, 1.47 * s, 0), top, tt); }   // shirt collar
  if (fem && !child) k.cap(0.06 * s, 0.5 * s, lean + 0.04, 1.16 * s, 0.14 * s, id === 'oldwoman' ? [0.95, 0.93, 0.86] : [0.86, 0.76, 0.55], 0, 0, 0.5, 0.3);
  // arms (capsules, swing from the shoulder) with hands
  const ar = 0.048 * s, al = 0.52 * s;
  k.cap(ar, al, lean, sh - al / 2 - 0.02, 0.23 * s, child || old ? top : W1, tt, 3).cap(ar, al, lean, sh - al / 2 - 0.02, -0.23 * s, child || old ? top : W1, tt, 4);
  for (const [z, pt] of [[0.23, 3], [-0.23, 4]]) lo ? k.box(0.07 * s, 0.09 * s, 0.06 * s, lean, sh - al - 0.06, z * s, sk, 0, pt) : k.sph(0.05 * s, lean, sh - al - 0.06, z * s, sk, 0, pt);
  // neck, head, hair
  const hr = child ? 0.14 : 0.115 * s + 0.01, hx = lean * 1.6, hy = 1.66 * s, hair = old ? [0.8, 0.8, 0.78] : HAIR;
  k.cap(0.045 * s, 0.06 * s, hx * 0.7, 1.52 * s, 0, sk).sph(hr, hx, hy, 0, sk, 0, 0, 1.12);
  if (seg(1, 0)) for (const z of [-1, 1]) { k.sph(hr * 0.13, hx + hr * 0.9, hy + hr * 0.12, z * hr * 0.36, [0.04, 0.03, 0.03]);   // eyes and brows
    k.box(0.012, 0.008, hr * 0.32, hx + hr * 0.9, hy + hr * 0.32, z * hr * 0.36, hair); }
  // hair: a cap over the crown and back of the head (not a ball through the face)
  k.add(new THREE.SphereGeometry(hr * 1.08, seg(18, 9), seg(12, 6), 0, Math.PI * 2, 0, Math.PI * 0.6).scale(1, 1.13, 1).rotateZ(0.42).translate(hx - 0.014, hy + 0.012, 0), hair);
  if (fem) k.sph(hr * 0.5, hx - hr * 1.05, hy - 0.01, 0, hair);
  if (id === 'girl' && !lo) k.cap(0.03, 0.2 * s, hx - hr * 0.8, hy - 0.2 * s, hr * 0.65, hair).cap(0.03, 0.2 * s, hx - hr * 0.8, hy - 0.2 * s, -hr * 0.65, hair);
  if (id === 'oldwoman') k.sph(hr * 1.18, hx - 0.02, hy + 0.02, 0, [0.95, 0.93, 0.86], 0, 0, 0.85);   // chador over the head
  if (id === 'oldman') k.cap(0.016, 0.95 * s, lean + 0.05, 0.5 * s, 0.3 * s, [0.42, 0.3, 0.18], 0, 3);  // walking stick
  if (child && !lo) k.rbox(0.12 * s, 0.32 * s, 0.28 * s, 0.04, -0.17 * s, 1.15 * s, 0, [0.2, 0.32, 0.6]);     // school bag
  // gait from walking physics: the body vaults over each stance leg like an inverted pendulum, so comfortable speed follows
  // leg length L and gravity at a Froude number v^2 / (g L) of about 0.25 (0.15 for the elderly); step length about 0.41 x height
  // (0.36 for the elderly); the hip rises and falls by L (1 - cos theta) over each step, softened by knee flex
  const L = hip, Fr = old ? 0.15 : 0.25, v = Math.sqrt(Fr * 9.81 * L), step = (old ? 0.36 : 0.41) * H, th = Math.asin(Math.min(0.9, step / 2 / L));
  return { geo: k.build(), hip, shoulder: sh, speed: v / 1.42,   // relative to an adult's ~1.42 m/s
    gait: { stride: 2 * step, amp: th, bob: 0.55 * L * (1 - Math.cos(th)), knee: old ? 0.35 : 0.65, elbow: old ? 0.15 : 0.3, sway: child ? 0.012 : 0.02 } };
}
