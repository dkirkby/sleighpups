import * as THREE from 'three';
import { mulberry32, noise2 } from '../utils';

/**
 * Snow-laden conifers built the way trees are: a trunk carrying whorls of drooping boughs. Each bough is
 * a folded, curved strip wearing a texture of twigs, needles and settled snow. Snow only shows from above.
 */
export const PINE_H = 9;
const TW = 512, TH = 256, BAR = 32, V0 = (BAR + 6) / TH, VM = (BAR + 6 + TH) / 2 / TH, V1 = (TH - 2) / TH;

let bough: THREE.DataTexture | undefined;
/** Channels: r needle and snow shading, g snow, b bark, a coverage. The first rows are solid bark for trunks. */
function boughTexture() {
  if (bough) return bough;
  const make = (fill: string) => { const el = document.createElement('canvas'); el.width = TW; el.height = TH; const c = el.getContext('2d', { willReadFrequently: true })!; c.fillStyle = fill; c.fillRect(0, 0, TW, TH); c.lineCap = 'round'; return c; };
  const col = make('rgb(95,0,0)'), cov = make('#000'), rnd = mulberry32(31);
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, rgb: string) => {
    for (const [c, s] of [[col, rgb], [cov, '#fff']] as const) { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
  };
  const blob = (x: number, y: number, r: number, shade: number) => {
    for (const [c, s] of [[col, `rgb(${shade},255,0)`], [cov, '#fff']] as const) { c.fillStyle = s; c.beginPath(); c.ellipse(x, y, r * 1.25, r * 0.8, rnd() * 3, 0, 7); c.fill(); }
  };
  const mid = VM * TH, half = (V1 - V0) * TH * 0.5 - 6;
  type Twig = { x: number; y: number; a: number; len: number };
  const twigs: Twig[] = [{ x: 0, y: mid, a: 0, len: TW - 16 }];
  for (let t = 0.035, i = 0; t < 0.97; t += 0.043, i++) {
    const side = i % 2 ? 1 : -1, len = half * Math.min(1, 0.45 + t * 2.6) * Math.pow(1 - t, 0.62) * (0.82 + rnd() * 0.3) + 10, a = side * (0.92 - t * 0.28 + (rnd() - 0.5) * 0.16);
    const w: Twig = { x: t * (TW - 16), y: mid, a, len: Math.min(len, half) / Math.sin(Math.abs(a)) * 0.94 }; twigs.push(w);
    for (let d = 20 + rnd() * 8; d < w.len - 12; d += 24) for (const s of [-1, 1]) {
      const l = (w.len - d) * 0.42 * (0.7 + rnd() * 0.5); if (l > 9) twigs.push({ x: w.x + Math.cos(a) * d, y: w.y + Math.sin(a) * d, a: a + s * 0.72, len: Math.min(l, 34) });
    }
  }
  const needles = (w: Twig, density: number, min: number) => {
    for (let d = 2; d < w.len; d += density) for (const s of [-1, 1]) {
      const l = (6.5 + rnd() * 6) * (1 - 0.35 * (d / w.len)), a = w.a + s * (0.5 + rnd() * 0.45), x = w.x + Math.cos(w.a) * d, y = w.y + Math.sin(w.a) * d;
      const x1 = x + Math.cos(a) * l, y1 = y + Math.sin(a) * l; if (y1 < V0 * TH + 1 || y1 > V1 * TH - 1 || x1 > TW - 3) continue;
      line(x, y, x1, y1, 1.5, `rgb(${Math.round(min + rnd() * (250 - min))},0,0)`);
    }
  };
  twigs.forEach((w) => needles(w, 2.1, 20));
  twigs.forEach((w, i) => line(w.x, w.y, w.x + Math.cos(w.a) * w.len * 0.9, w.y + Math.sin(w.a) * w.len * 0.9, i ? 1.8 : 4.5, 'rgb(110,0,255)'));
  // Snow settles in lumps along the twigs and leaves the needle tips poking out.
  twigs.forEach((w, i) => { for (let d = 4; d < w.len * 0.86; d += 4.2) {
    const x = w.x + Math.cos(w.a) * d, y = w.y + Math.sin(w.a) * d, n = noise2(x * 0.03, y * 0.03 + 5) + noise2(x * 0.09, y * 0.09) * 0.5;
    if (n > -0.62) blob(x + (rnd() - 0.5) * 3, y + (rnd() - 0.5) * 3, Math.min(10, 3.6 + (n + 0.62) * 4.6) * (i ? 1 : 1.3) * (1 - 0.45 * d / w.len), Math.round(150 + rnd() * 105));
  } });
  twigs.forEach((w) => needles(w, 34, 60));
  const C = col.getImageData(0, 0, TW, TH).data, A = cov.getImageData(0, 0, TW, TH).data, out = new Uint8Array(TW * TH * 4);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const i = (y * TW + x) * 4, bar = y < BAR;
    out[i] = bar ? 110 + 90 * noise2(x * 0.3, y * 0.05) : C[i]; out[i + 1] = bar ? 0 : C[i + 1]; out[i + 2] = bar ? 255 : C[i + 2]; out[i + 3] = bar ? 255 : A[i];
  }
  bough = new THREE.DataTexture(out, TW, TH); bough.generateMipmaps = true; bough.minFilter = THREE.LinearMipmapLinearFilter; bough.magFilter = THREE.LinearFilter; bough.anisotropy = 4; bough.needsUpdate = true;
  return bough;
}

let material: THREE.MeshStandardMaterial | undefined;
export function pineMaterial() {
  if (material) return material;
  const m = (material = new THREE.MeshStandardMaterial({ map: boughTexture(), vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: true, shadowSide: THREE.DoubleSide }));
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSnow; varying float vSnow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSnow = aSnow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSnow;')
      .replace('#include <map_fragment>', `
        vec4 tx = texture2D(map, vMapUv);
        // Averaging thins needles out in the distance; give that coverage back.
        vec2 du = dFdx(vMapUv) * vec2(${TW}.0, ${TH}.0), dv = dFdy(vMapUv) * vec2(${TW}.0, ${TH}.0);
        float lod = max(0.0, 0.5 * log2(max(dot(du, du), dot(dv, dv))));
        diffuseColor.a = min(1.0, tx.a * (1.0 + lod * 0.3));
        vec3 leaf = mix(vec3(0.010, 0.030, 0.019), vec3(0.060, 0.135, 0.062), tx.r);
        leaf = mix(leaf, mix(vec3(0.030, 0.018, 0.012), vec3(0.120, 0.075, 0.048), tx.r), tx.b);
        float snow = clamp(smoothstep(0.34 - lod * 0.05, 0.62 - lod * 0.05, tx.g) * vSnow * (gl_FrontFacing ? 1.0 : 0.2), 0.0, 1.0);
        diffuseColor.rgb = mix(leaf, mix(vec3(0.60, 0.70, 0.88), vec3(0.93, 0.96, 1.0), tx.r), snow);`)
      // Boughs are lit as one soft volume, whichever side of the strip is showing.
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  return m;
}

/** `load` scales the snow; `bough` is told the course of each branch, from trunk to tip. */
export interface PineShape { whorls: number; arms: number; segs: number; wide: number; load?: number; bough?: (path: THREE.Vector3[]) => void }
/** The same boughs with lights hung in them: `aLit` is the coloured light falling on each vertex. */
export function litPineMaterial() {
  const base = pineMaterial(), m = base.clone(); m.color.setRGB(0.5, 0.74, 0.5); m.onBeforeCompile = (s, r) => {
    base.onBeforeCompile(s, r);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aLit; varying vec3 vLit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = aLit;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLit;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += (diffuseColor.rgb * 0.95 + 0.010) * vLit;');
  };
  return m;
}
export const PINE_HI: PineShape = { whorls: 23, arms: 9, segs: 3, wide: 0.4 };
export const PINE_LO: PineShape = { whorls: 11, arms: 6, segs: 1, wide: 0.72 };
/** For trees so far off that they are only a few dozen pixels tall. */
export const PINE_FAR: PineShape = { whorls: 7, arms: 5, segs: 1, wide: 1 };
/** Bough length by height fraction. The village tree's lights are strung to match. */
export const pineRadius = (f: number) => (1 - f) ** 0.86 * 2.5 + 0.28;

export function pineGeometry(seed: number, q: PineShape = PINE_HI) {
  const rnd = mulberry32(seed), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], snow: number[] = [], idx: number[] = [];
  const n = new THREE.Vector3();
  const vert = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, c: number[], s: number) => {
    pos.push(x, y, z); n.set(nx, ny, nz).normalize(); nor.push(n.x, n.y, n.z); uv.push(u, v); col.push(...c); snow.push(s); return pos.length / 3 - 1;
  };
  const branch = (y: number, az: number, L: number, W: number, rise: number, droop: number, shade: number, load: number) => {
    const path: THREE.Vector3[] = []; load *= q.load ?? 1;
    const ca = Math.cos(az), sa = Math.sin(az), bend = (rnd() - 0.5) * 0.35, start = pos.length / 3;
    for (let i = 0; i <= q.segs; i++) {
      const u = i / q.segs, out = 0.05 + L * u, drop = rise * L * u - droop * L * u ** 1.7 + 0.16 * L * droop * u ** 5, side = bend * L * u * u;
      path.push(new THREE.Vector3(ca * out - sa * side, y + drop, sa * out + ca * side));
      const fold = W * (0.3 + droop * 0.34), ao = shade * (0.34 + 0.66 * u);
      for (const k of [-1, 0, 1]) {
        const w = k * W * 0.5 + side, x = ca * out - sa * w, z = sa * out + ca * w;
        vert(x, y + drop - Math.abs(k) * fold * 0.5, z, ca * (0.45 + 0.4 * u) - sa * k * 0.45, 0.75, sa * (0.45 + 0.4 * u) + ca * k * 0.45, 0.01 + u * 0.98, k < 0 ? V0 : k ? V1 : VM, [ao, ao, ao], load);
      }
    }
    q.bough?.(path);
    for (let i = 0; i < q.segs; i++) for (let k = 0; k < 2; k++) { const a = start + i * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  };
  for (let t = 0; t < q.whorls; t++) {
    const f = 1 - (1 - t / q.whorls) ** 1.3, y0 = 0.85 + f * (PINE_H - 1.45), R = pineRadius(f), arms = Math.max(4, Math.round(q.arms * (1 - f * 0.35))), turn = rnd() * 6.28;
    for (let i = 0; i < arms; i++) {
      const az = turn + ((i + (rnd() - 0.5) * 0.55) / arms) * 6.283, L = R * (0.8 + rnd() * 0.36);
      // Old boughs sag under their load, young ones near the top still reach up.
      branch(y0 + (rnd() - 0.5) * 0.22, az, L, L * q.wide * (0.85 + rnd() * 0.3) + 0.24, -0.04 + f * 0.42 + (rnd() - 0.5) * 0.2, 0.66 - f * 0.26 + rnd() * 0.12, 0.72 + 0.28 * f, 0.8 + rnd() * 0.45);
    }
  }
  for (let i = 0; i < 3; i++) branch(PINE_H - 0.85, i * 2.1 + rnd(), 0.17, 0.3, 5.2, 0.1, 1, 1); // leader
  // Trunk, and a dark heart that stops daylight showing through the crown.
  const solid = (r0: number, r1: number, y0: number, y1: number, sides: number, c: number[]) => {
    const s = pos.length / 3;
    for (let i = 0; i <= sides; i++) for (const [r, y, v] of [[r0, y0, 0], [r1, y1, 1]]) { const a = (i / sides) * 6.2832; vert(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a), 0.15, Math.sin(a), (i / sides) * 0.5 + v * 0.3, 14 / TH, c, 0); }
    for (let i = 0; i < sides; i++) { const a = s + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  };
  solid(0.27, 0.05, -0.6, PINE_H - 1, q.segs > 1 ? 7 : 4, [1, 1, 1]);
  solid(0.62, 0.05, 1.15, PINE_H - 1.6, q.segs > 1 ? 8 : 5, [0.16, 0.42, 0.42]);
  const g = new THREE.BufferGeometry(), f = (a: number[], k: number) => new THREE.Float32BufferAttribute(a, k);
  g.setAttribute('position', f(pos, 3)); g.setAttribute('normal', f(nor, 3)); g.setAttribute('uv', f(uv, 2)); g.setAttribute('color', f(col, 3)); g.setAttribute('aSnow', f(snow, 1)); g.setIndex(idx);
  return g;
}
