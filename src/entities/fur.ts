import * as THREE from 'three';
import { mulberry32 } from '../utils';

export type V3 = [number, number, number];
type Sdf = (x: number, y: number, z: number) => number;

/** One blob of a sculpted body part. `fur` is coat length there, `tint` lightens or darkens it. */
export interface Blob {
  a: V3; b?: V3; ra: number; rb?: number;
  fur?: number; tint?: number;
  /** Flatten along x for ears and cheeks. */
  flat?: number;
}

/** Tapered capsule distance (close enough for sculpting). */
function blobDist(p: Blob, x: number, y: number, z: number) {
  const fl = p.flat ?? 1;
  const b = p.b ?? p.a, rb = p.rb ?? p.ra;
  const ax = p.a[0], ay = p.a[1], az = p.a[2];
  const bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az;
  const px = (x - ax) / fl, py = y - ay, pz = z - az;
  const bxs = bx / fl;
  const l2 = bxs * bxs + by * by + bz * bz;
  const t = l2 > 1e-9 ? Math.min(1, Math.max(0, (px * bxs + py * by + pz * bz) / l2)) : 0;
  return (Math.hypot(px - bxs * t, py - by * t, pz - bz * t) - (p.ra + (rb - p.ra) * t)) * Math.min(1, fl * 1.2);
}

/** Smooth-union the blobs and skin them with naive surface nets. Identical parts are built once. */
const skins = new Map<string, THREE.BufferGeometry>();
export function sculpt(blobs: Blob[], opts: { cell?: number; blend?: number; fur: number }) {
  const key = JSON.stringify([blobs, opts]);
  let g = skins.get(key);
  if (!g) skins.set(key, (g = skin(blobs, opts)));
  return g;
}
function skin(blobs: Blob[], opts: { cell?: number; blend?: number; fur: number }) {
  const cell = opts.cell ?? 0.022, kk = opts.blend ?? 0.05;
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const b of blobs) for (const [p, r] of [[b.a, b.ra], [b.b ?? b.a, b.rb ?? b.ra]] as [V3, number][]) for (let i = 0; i < 3; i++) {
    lo[i] = Math.min(lo[i], p[i] - r - cell * 2.5); hi[i] = Math.max(hi[i], p[i] + r + cell * 2.5);
  }
  const sdf: Sdf = (x, y, z) => {
    let sum = 0;
    for (const b of blobs) sum += Math.exp(-blobDist(b, x, y, z) / (kk * 0.45));
    return -Math.log(Math.max(sum, 1e-30)) * kk * 0.45;
  };
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell) + 1;
  const f = new Float32Array(nx * ny * nz);
  const id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f[id(i, j, k)] = sdf(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const vert = new Int32Array(f.length).fill(-1);
  const pos: number[] = [], nor: number[] = [], fur: number[] = [], tint: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let sx = 0, sy = 0, sz = 0, n = 0;
    const corner = (c: number) => f[id(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))];
    for (let c = 0; c < 8; c++) for (const bit of [1, 2, 4]) {
      if (c & bit) continue;
      const d = c | bit, fa = corner(c), fb = corner(d);
      if (fa < 0 === fb < 0) continue;
      const t = fa / (fa - fb);
      sx += (c & 1) + (bit === 1 ? t : 0); sy += ((c >> 1) & 1) + (bit === 2 ? t : 0); sz += ((c >> 2) & 1) + (bit === 4 ? t : 0); n++;
    }
    if (!n) continue;
    const x = lo[0] + (i + sx / n) * cell, y = lo[1] + (j + sy / n) * cell, z = lo[2] + (k + sz / n) * cell;
    vert[id(i, j, k)] = pos.length / 3;
    pos.push(x, y, z);
    const e = 0.004, gx = sdf(x + e, y, z) - sdf(x - e, y, z), gy = sdf(x, y + e, z) - sdf(x, y - e, z), gz = sdf(x, y, z + e) - sdf(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1; nor.push(gx / l, gy / l, gz / l);
    let wf = 0, wt = 0, w = 0;
    for (const b of blobs) { const q = Math.exp(-blobDist(b, x, y, z) / 0.018); w += q; wf += q * (b.fur ?? opts.fur); wt += q * (b.tint ?? 0); }
    fur.push(wf / w); tint.push(wt / w);
  }
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = f[id(i, j, k)] < 0;
    if (s !== f[id(i + 1, j, k)] < 0) quad(vert[id(i, j - 1, k - 1)], vert[id(i, j, k - 1)], vert[id(i, j, k)], vert[id(i, j - 1, k)], !s);
    if (s !== f[id(i, j + 1, k)] < 0) quad(vert[id(i - 1, j, k - 1)], vert[id(i - 1, j, k)], vert[id(i, j, k)], vert[id(i, j, k - 1)], !s);
    if (s !== f[id(i, j, k + 1)] < 0) quad(vert[id(i - 1, j - 1, k)], vert[id(i, j - 1, k)], vert[id(i, j, k)], vert[id(i - 1, j, k)], !s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aFur', new THREE.Float32BufferAttribute(fur, 1));
  g.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 1));
  g.setIndex(idx);
  return g;
}

let curl: THREE.Data3DTexture | undefined;
/** Tileable 3D noise: r = strand blobs, g = curl clumps, b = soft drift. */
function curlTexture() {
  if (curl) return curl;
  const N = 48, data = new Uint8Array(N * N * N * 4), rnd = mulberry32(99);
  const cells = (n: number) => {
    const p = Float32Array.from({ length: n * n * n * 3 }, rnd);
    return (x: number, y: number, z: number) => {
      const fx = (x / N) * n, fy = (y / N) * n, fz = (z / N) * n, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
      let d = 9;
      for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const cx = ix + a, cy = iy + b, cz = iz + c;
        const q = (((cx + n) % n) + n * (((cy + n) % n) + n * ((cz + n) % n))) * 3;
        const dx = cx + p[q] - fx, dy = cy + p[q + 1] - fy, dz = cz + p[q + 2] - fz;
        d = Math.min(d, dx * dx + dy * dy + dz * dz);
      }
      return Math.sqrt(d);
    };
  };
  const strand = cells(12), clump = cells(5), drift = cells(3);
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (x + N * (y + N * z)) * 4;
    data[i] = 255 * Math.max(0, 1 - strand(x, y, z));
    data[i + 1] = 255 * Math.max(0, 1 - clump(x, y, z));
    data[i + 2] = 255 * Math.max(0, 1 - drift(x, y, z));
    data[i + 3] = 255;
  }
  curl = new THREE.Data3DTexture(data, N, N, N);
  curl.format = THREE.RGBAFormat;
  curl.wrapS = curl.wrapT = curl.wrapR = THREE.RepeatWrapping;
  curl.minFilter = curl.magFilter = THREE.LinearFilter;
  curl.needsUpdate = true;
  return curl;
}

export interface Coat {
  root: THREE.ColorRepresentation; tip: THREE.ColorRepresentation;
  rim: THREE.ColorRepresentation; rimPower: number;
  /** Noise frequency (higher is tighter curls). */
  curl: number;
  /** How far strands lean back in the wind and droop. */
  sway: number;
  /** Self-light, so a warm coat keeps its colour in blue dusk. */
  glow?: number;
}

export interface FurUniforms { uWind: { value: number }; uTime: { value: number } }

/**
 * Shell fur: the same skin drawn many times, pushed out along the coat, with 3D curl noise
 * deciding which strands survive to each layer. Noise is sampled in the part's own rest space,
 * so curls stay glued to the dog however it moves.
 */
export function furMaterial(coat: Coat, shells: number, shared: FurUniforms, base: boolean) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0 });
  if (!base) m.alphaToCoverage = true;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      uCurl: { value: curlTexture() }, uShells: { value: shells }, uFreq: { value: coat.curl }, uSway: { value: coat.sway }, uGlow: { value: coat.glow ?? 0 },
      uRoot: { value: new THREE.Color(coat.root) }, uTip: { value: new THREE.Color(coat.tip) },
      uRim: { value: new THREE.Color(coat.rim).multiplyScalar(coat.rimPower) }, ...shared,
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aFur; attribute float aTint;
        uniform float uShells, uWind, uTime, uSway;
        varying float vH, vTint, vLen; varying vec3 vRest;`)
      .replace('#include <begin_vertex>', base
        ? `#include <begin_vertex>
          vH = 0.0; vTint = aTint; vLen = aFur; vRest = position;`
        : `#include <begin_vertex>
          vH = (float(gl_InstanceID) + 1.0) / uShells; vTint = aTint; vLen = aFur; vRest = position;
          vec3 bend = vec3(sin(uTime * 9.0 + position.y * 14.0) * 0.25 * uWind, -0.55, 0.3 + uWind * 0.9) * uSway;
          transformed += normalize(normal + bend * vH) * aFur * vH;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        precision highp sampler3D;
        uniform sampler3D uCurl; uniform float uFreq; uniform vec3 uRoot, uTip, uRim; uniform float uGlow;
        varying float vH, vTint, vLen; varying vec3 vRest;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 q = vRest * uFreq;
        vec3 warp = texture(uCurl, q * 0.31).rgb - 0.5;
        vec3 n3 = texture(uCurl, q + warp * (0.28 + 0.22 * vH)).rgb;
        float clump = n3.g, strand = n3.r;
        ${base ? '' : `
        float keep = strand * 0.95 + clump * 0.36;
        float edge = mix(0.42, 0.98, pow(vH, 1.15));
        if (vLen < 0.006) discard;
        float cov = smoothstep(edge - 0.05, edge + 0.05, keep);
        if (cov < 0.35) discard;
        diffuseColor.a = cov;`}
        float occ = mix(0.42, 1.0, vH) * mix(0.68, 1.12, smoothstep(0.25, 0.8, clump));
        vec3 coat = mix(uRoot, uTip, clamp(vH * 0.75 + clump * 0.45 + vTint - 0.12, 0.0, 1.0));
        diffuseColor.rgb = coat * ${base ? 'mix(1.0, 0.62, step(0.006, vLen))' : 'occ'};`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normal + (texture(uCurl, q * 0.9 + 0.37).rgb - 0.45) * 0.85 * step(0.006, vLen));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rim = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.4);
        totalEmissiveRadiance += diffuseColor.rgb * uGlow + uRim * rim * (0.35 + 0.65 * vH) * (0.5 + clump);`);
    if (!base) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a = diffuseColor.a;');
  };
  m.customProgramCacheKey = () => `fur-${base}`;
  return m;
}

/** A furry part: solid undercoat (casts shadows) plus the shell stack. */
export function furMesh(geo: THREE.BufferGeometry, mats: { base: THREE.Material; shell: THREE.Material }, shells: number) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(geo, mats.base);
  base.castShadow = base.receiveShadow = true;
  const shell = new THREE.InstancedMesh(geo, mats.shell, shells);
  const id = new THREE.Matrix4();
  for (let i = 0; i < shells; i++) shell.setMatrixAt(i, id);
  shell.receiveShadow = true; shell.frustumCulled = false; shell.name = 'shell';
  g.add(base, shell);
  return g;
}
