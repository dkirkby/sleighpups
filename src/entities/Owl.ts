import * as THREE from 'three';
import type { Line } from '../track/Line';
import type { Track } from '../track/TrackSpline';
import { clamp, damp, mulberry32, noise2, smoothstep } from '../utils';
import { sculpt } from './fur';
import type { Rel } from './owlPaths';

/*
 * A great horned owl built the way a real one is: a smooth body under several hundred overlapping
 * feathers, and wings whose flight feathers hang from a jointed arm, so they fan, fold and flex.
 * Forward is -z, up is +y, right is +x. One unit is about 0.8 m of real owl.
 */

/** Feather patterns, one per row of the atlas. */
const BACK = 0, BELLY = 1, WHITE = 2, FACE = 3, FLIGHT = 4, COVERT = 5, DARK = 6, UNDER = 7, ROWS = 8;

const mix3 = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
/** Colour and coverage of every kind of feather. u runs from quill to tip, s across the vane (-1..1). */
function plumage(row: number, u: number, s: number): number[] {
  const a = Math.abs(s), barb = u - a * 0.16, fine = hash(Math.floor(barb * 90) + (s > 0 ? 500 : 0) + row * 31), wob = noise2(u * 4 + row * 9, s * 1.6) * 0.5 + noise2(u * 13 + row * 5, s * 6) * 0.22, mottle = noise2(u * 19 + row * 7, s * 8) * 0.5 + 0.5;
  const buff = [222, 172, 112], cream = [240, 218, 182], brown = [122, 84, 50], dark = [66, 45, 30], grey = [158, 128, 96];
  const bar = (n: number, w: number, k = 0.13) => { const p = ((u + a * 0.05) * n + wob * 0.6 + 1.2) % 1; return smoothstep(0, k, p) * (1 - smoothstep(w, w + k, p)); };
  let c: number[], fringe = 0.2;
  switch (row) {
    case BACK: c = mix3(mix3(buff, grey, smoothstep(0.1, 0.7, u)), dark, clamp(0.12 + 0.5 * bar(2.6, 0.3, 0.25) + (mottle - 0.5) * 1.1 + 0.3 * smoothstep(0.35, 0, a), 0, 0.88)); break;
    case BELLY: c = mix3(mix3(cream, buff, 0.45 * (1 - u)), dark, 0.85 * bar(3.4, 0.16, 0.16) * smoothstep(0.15, 0.4, u)); fringe = 0.36; break;
    case WHITE: c = mix3([246, 243, 236], cream, mottle * 0.4); fringe = 0.42; break;
    case FACE: c = mix3([176, 108, 58], [216, 166, 112], clamp(u * 0.9 + (fine - 0.5) * 0.5, 0, 1)); fringe = 0.55; break;
    case FLIGHT: c = mix3(mix3(buff, grey, 0.25 + 0.5 * smoothstep(0.3, 1, u) + (s > 0 ? 0.1 : -0.1)), dark, clamp(0.9 * bar(6.4, 0.42) + 0.5 * smoothstep(0.9, 1, u) + (mottle - 0.5) * 0.35, 0, 0.93)); fringe = 0.1; break;
    case COVERT: c = mix3(mix3(brown, dark, mottle), buff, 0.8 * bar(2.3, 0.26, 0.2) * smoothstep(0.1, 0.4, a) + 0.22 * smoothstep(0.7, 1, u)); break;
    case DARK: c = mix3([44, 31, 22], [30, 22, 17], mottle); c = mix3(c, buff, 0.75 * smoothstep(0.35, 0.8, a + (mottle - 0.5) * 0.5)); fringe = 0.3; break;
    default: c = mix3(cream, brown, 0.55 * bar(2.4, 0.16)); fringe = 0.3;
  }
  // The shaft, and the separate barbs that make feathers look combed rather than painted.
  if (a < 0.05 && row !== WHITE && row !== FACE) c = mix3(c, row === FLIGHT ? cream : dark, 0.55);
  const comb = 0.86 + fine * 0.24, edge = 1 - fringe * fine, tip = 1 - fringe * 0.6 * hash(Math.floor((s + 1) * 22) + row);
  return [Math.min(255, c[0] * comb), Math.min(255, c[1] * comb), Math.min(255, c[2] * comb), a < edge && u < tip ? 255 : 0];
}
let atlas: THREE.DataTexture | undefined;
function featherAtlas() {
  if (atlas) return atlas;
  const W = 256, H = 64, data = new Uint8Array(W * H * ROWS * 4);
  for (let r = 0; r < ROWS; r++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set(plumage(r, (x + 0.5) / W, ((y + 0.5) / H) * 2 - 1), ((r * H + y) * W + x) * 4);
  atlas = new THREE.DataTexture(data, W, H * ROWS); atlas.colorSpace = THREE.SRGBColorSpace; atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.magFilter = THREE.LinearFilter; atlas.anisotropy = 8; atlas.needsUpdate = true; return atlas;
}
/** Unit feather: quill at the origin, lying along +x, one long and one wide, cupped downward. `blunt` sets how round the tip is. */
function vane(blunt: number, n = 6) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = 1 - (1 - i / n) ** 1.35, half = 0.5 * Math.min(1, 0.32 + u * 2.6) * Math.pow(Math.max(0, 1 - Math.pow(u, blunt)), 0.5) + 0.012;
    for (const s of [-1, 0, 1]) { pos.push(u, -u * u * 0.05 - Math.abs(s) * half * 0.16, s * half); nor.push(0.05, 0.94, s * 0.34); uv.push(u, 0.5 + s * 0.5); }
    if (i < n) for (const k of [0, 1]) { const a = i * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}

export function owlMaterials() {
  const feather = new THREE.MeshStandardMaterial({ roughness: 0.88, side: THREE.DoubleSide }); feather.alphaToCoverage = true;
  feather.onBeforeCompile = (sh) => {
    sh.uniforms.uAtlas = { value: featherAtlas() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aLook; varying vec3 vLook; varying vec2 vVane;`) // row, brightness, flex
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vLook = aLook; vVane = uv; transformed.y += aLook.z * position.x * position.x;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uAtlas; varying vec3 vLook; varying vec2 vVane;')
      .replace('#include <color_fragment>', `
      vec4 plume = texture2D(uAtlas, vec2(clamp(vVane.x, 0.004, 0.996), (floor(vLook.x + 0.5) + clamp(vVane.y, 0.03, 0.97)) / ${ROWS}.0));
      if (plume.a < 0.35) discard;
      diffuseColor.rgb = plume.rgb * vLook.y; diffuseColor.a = smoothstep(0.35, 0.6, plume.a);
      if (!gl_FrontFacing && vLook.x > 3.5 && vLook.x < 4.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.55, 0.44), 0.42); // paler from below
      diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 0.45, vVane.x));`) // shaded where the next feather covers it
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vec3(0.24, 0.2, 0.15);');
  };
  return {
    feather, skin: new THREE.MeshStandardMaterial({ color: 0xb8966c, roughness: 0.95 }), rim: new THREE.MeshStandardMaterial({ color: 0x0b0908, roughness: 0.5 }),
    horn: new THREE.MeshStandardMaterial({ color: 0x1c1b1d, roughness: 0.32 }), eye: new THREE.MeshPhysicalMaterial({ map: irisTexture(), roughness: 0.06, clearcoat: 1, emissive: 0xffffff, emissiveMap: irisTexture(), emissiveIntensity: 0.3 }),
    lid: new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.9 }),
  };
}
let iris: THREE.CanvasTexture | undefined;
/** Looking straight down the eye's axis: wide night pupil, fibrous yellow iris, dark outer ring. */
function irisTexture() {
  if (iris) return iris;
  const el = document.createElement('canvas'); el.width = el.height = 256; const g = el.getContext('2d')!, rnd = mulberry32(4);
  g.fillStyle = '#120c06'; g.fillRect(0, 0, 256, 256);
  const y = g.createRadialGradient(128, 128, 50, 128, 128, 104); y.addColorStop(0, '#ffd23a'); y.addColorStop(0.55, '#f7ae12'); y.addColorStop(1, '#a85d06');
  g.fillStyle = y; g.beginPath(); g.arc(128, 128, 104, 0, 7); g.fill();
  for (let i = 0; i < 220; i++) { const a = rnd() * 6.283, r0 = 56 + rnd() * 16, r1 = r0 + 12 + rnd() * 30; g.strokeStyle = rnd() < 0.5 ? 'rgba(255,238,150,.28)' : 'rgba(130,66,4,.26)'; g.lineWidth = 1 + rnd(); g.beginPath(); g.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0); g.lineTo(128 + Math.cos(a + 0.03) * r1, 128 + Math.sin(a + 0.03) * r1); g.stroke(); }
  g.fillStyle = '#040303'; g.beginPath(); g.arc(128, 128, 57, 0, 7); g.fill();
  iris = new THREE.CanvasTexture(el); iris.colorSpace = THREE.SRGBColorSpace; iris.anisotropy = 4; return iris;
}
/** Front of an eyeball, facing -z, with the iris mapped straight on. */
function eyeball(r: number) {
  const g = new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, 1.25).rotateX(-Math.PI / 2), P = g.attributes.position, U = g.attributes.uv, m = r * Math.sin(1.25);
  for (let i = 0; i < P.count; i++) U.setXY(i, 0.5 - (P.getX(i) / m) * 0.44, 0.5 + (P.getY(i) / m) * 0.44); return g;
}
/** A hooked bill, curving down from the face. */
function bill() {
  const pos: number[] = [], idx: number[] = [], N = 10, M = 10;
  for (let i = 0; i <= N; i++) { const f = i / N, a = f * 1.75, r = 0.0135 * (1 - f) ** 0.62 + 0.0004, y = -0.03 * (1 - Math.cos(a)) * 0.95, z = -0.026 * Math.sin(a); for (let j = 0; j < M; j++) { const b = (j / M) * 6.283; pos.push(Math.cos(b) * r * 0.78, y + Math.sin(b) * r * Math.cos(a), z - Math.sin(b) * r * Math.sin(a)); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + ((j + 1) % M); idx.push(a, a + M, b, b, a + M, b + M); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), S = new THREE.Vector3();
/** Feather lying along `dir` with its upper face toward `up`. */
function lay(out: THREE.Matrix4, at: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3, len: number, wide: number) {
  X.copy(dir).normalize(); Z.crossVectors(X, up).normalize(); Y.crossVectors(Z, X);
  return out.makeBasis(X, Y, Z).scale(S.set(len, len, wide)).setPosition(at);
}
interface Plume { m: THREE.Matrix4; row: number; shade: number; flex: number }
function plumes(list: Plume[], blunt: number, mat: THREE.Material, segments?: number) {
  const g = vane(blunt, segments), look = new Float32Array(list.length * 3), mesh = new THREE.InstancedMesh(g, mat, list.length);
  list.forEach((p, i) => { mesh.setMatrixAt(i, p.m); look.set([p.row, p.shade, p.flex], i * 3); });
  g.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 3)); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; return mesh;
}
/** Cover a sculpted skin with feathers at roughly even spacing. `style` decides what grows where. */
function clothe(skin: THREE.BufferGeometry, gap: number, seed: number, style: (p: THREE.Vector3, n: THREE.Vector3) => { row: number; len: number; wide: number; flow: THREE.Vector3; lift?: number; gap?: number } | null) {
  const P = skin.attributes.position, N = skin.attributes.normal, rnd = mulberry32(seed), order = Array.from({ length: P.count }, (_, i) => i), out: Plume[] = [], kept: { p: THREE.Vector3; g: number }[] = [];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  for (const i of order) {
    const p = new THREE.Vector3().fromBufferAttribute(P, i), n = new THREE.Vector3().fromBufferAttribute(N, i), k = style(p, n); if (!k) continue;
    const g = k.gap ?? gap; if (kept.some((q) => q.p.distanceToSquared(p) < Math.min(g, q.g) ** 2)) continue; kept.push({ p, g });
    const flow = k.flow.addScaledVector(n, -k.flow.dot(n)).normalize().addScaledVector(n, k.lift ?? 0.16); flow.x += (rnd() - 0.5) * 0.12; flow.y += (rnd() - 0.5) * 0.12;
    out.push({ m: lay(new THREE.Matrix4(), p.clone().addScaledVector(n, 0.002), flow, n, k.len * (0.9 + rnd() * 0.25), k.wide * (0.9 + rnd() * 0.2)), row: k.row, shade: 0.86 + rnd() * 0.3, flex: -0.06 });
  }
  return out;
}

const EYE = { x: 0.037, y: 0.01, z: -0.0735, r: 0.0255, turn: 0.32 };
/** Shapes are the same for every owl, so grow them once. */
let grown: { body: THREE.BufferGeometry; head: THREE.BufferGeometry; bodyPlumes: Plume[]; headPlumes: Plume[]; tufts: Plume[] } | undefined;
function grow() {
  if (grown) return grown;
  const body = sculpt([
    { a: [0, 0.004, -0.13], b: [0, 0, 0.06], ra: 0.082, rb: 0.076 }, { a: [0, 0, 0.06], b: [0, 0.016, 0.24], ra: 0.074, rb: 0.022 }, { a: [0, -0.034, -0.09], ra: 0.07 }, { a: [0, 0.018, -0.18], ra: 0.066 },
    { a: [0.05, 0.022, -0.09], ra: 0.05 }, { a: [-0.05, 0.022, -0.09], ra: 0.05 }, { a: [0.032, -0.052, 0.07], b: [0.03, -0.05, 0.17], ra: 0.03, rb: 0.017 }, { a: [-0.032, -0.052, 0.07], b: [-0.03, -0.05, 0.17], ra: 0.03, rb: 0.017 },
  ], { fur: 0, blend: 0.05, cell: 0.0125 });
  const head = sculpt([{ a: [0, 0.012, 0.004], ra: 0.079 }, { a: [0, 0.0, 0.05], ra: 0.066 }, { a: [0.038, -0.002, -0.022], ra: 0.054 }, { a: [-0.038, -0.002, -0.022], ra: 0.054 }, { a: [0, -0.032, -0.03], ra: 0.044 }], { fur: 0, blend: 0.03, cell: 0.0064 });
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const bodyPlumes = clothe(body, 0.0195, 5, (p, n) => {
    const flow = V(p.x * 0.4, -0.05, 1), under = n.y + noise2(p.x * 30, p.z * 24) * 0.12;
    if (n.z < -0.12 && p.z > 0 && n.y < 0.3) return { row: BELLY, len: 0.085, wide: 0.05, flow, lift: 0.3 - n.z * 0.9, gap: 0.015 }; // clear the rise of the thighs
    if (p.z > 0.2) return { row: under < -0.1 ? BELLY : BACK, len: 0.07, wide: 0.036, flow };
    if (under < 0.02 && p.z < -0.115 && Math.abs(p.x) < 0.058) return { row: WHITE, len: 0.056, wide: 0.044, flow, lift: 0.14 };
    return under < -0.05 ? { row: BELLY, len: 0.074, wide: 0.046, flow, lift: 0.09 } : { row: under < 0.25 ? BELLY : BACK, len: 0.07, wide: 0.044, flow, lift: 0.1 };
  });
  const headPlumes = clothe(head, 0.0155, 6, (p, n) => {
    const sd = p.x < 0 ? -1 : 1, dx = p.x - sd * EYE.x, dy = p.y - EYE.y, d = Math.hypot(dx, dy * 0.92), front = n.z < -0.12 && p.z < -0.02;
    if (front && d < EYE.r - 0.001) return null; // the eye itself
    if (front && Math.abs(p.x) < 0.013 && p.y < EYE.y + 0.02 && p.y > -0.03) return { row: WHITE, len: 0.024, wide: 0.007, flow: V(sd * 0.7, -0.5, -0.1), lift: 0.3, gap: 0.0075 }; // bristles beside the bill
    if (front && p.y >= EYE.y + 0.02 && Math.abs(p.x) < 0.011) return { row: BACK, len: 0.03, wide: 0.014, flow: V(p.x * 8, 1, 0.3), lift: 0.12, gap: 0.0075 }; // forehead
    if (front && p.y > EYE.y + 0.012 && Math.abs(p.x) < 0.034) return { row: WHITE, len: 0.034, wide: 0.0135, flow: V(sd * 0.75, 0.75, 0), lift: 0.16, gap: 0.0078 }; // white brows sweeping up
    if (front && p.y < -0.05) return { row: WHITE, len: 0.034, wide: 0.022, flow: V(p.x * 3, -1, 0.2), lift: 0.2 };
    if (front && d < 0.052) return { row: FACE, len: 0.03, wide: 0.0125, flow: V(dx, dy, 0.1), lift: 0.1, gap: 0.0066 }; // the disc, radiating from the eye
    if (front && d < 0.064) return { row: DARK, len: 0.022, wide: 0.014, flow: V(dx, dy, 0.5), lift: 0.24, gap: 0.0075 }; // and its black rim
    return { row: n.y < -0.35 ? BELLY : p.y > 0.072 && Math.abs(p.x) < 0.03 ? DARK : BACK, len: 0.042, wide: 0.025, flow: V(p.x * 0.5, p.y * 0.2, 1) };
  });
  const tufts: Plume[] = [];
  for (const sd of [-1, 1]) for (let i = 0; i < 7; i++) {
    const f = i / 6, dir = V(sd * (0.42 + f * 0.25), 0.78 - f * 0.12, 0.42 + f * 0.2), at = V(sd * (0.034 + f * 0.018), 0.064 - f * 0.006, -0.042 + f * 0.02);
    tufts.push({ m: lay(new THREE.Matrix4(), at, dir, V(sd * 0.2, 0.3, -1), 0.082 - Math.abs(f - 0.35) * 0.05, 0.02), row: DARK, shade: 0.95 + 0.3 * f, flex: 0.1 });
  }
  return (grown = { body, head, bodyPlumes, headPlumes, tufts });
}

/** Lengths of upper arm, forearm and hand. */
const BONE = [0.115, 0.185, 0.115];
/** One wing feather: where along the arm it roots (0 shoulder .. 3 fingertip), its lie, and which layer it is in. */
interface Quill { u: number; len: number; wide: number; row: number; lift: number; under: boolean; tilt: number; slack: number }
const QUILLS: Quill[] = (() => {
  const q: Quill[] = [], wing = (n: number, from: number, to: number, f: (t: number, u: number) => Omit<Quill, 'u'>) => { for (let i = 0; i < n; i++) { const t = i / (n - 1), u = from + (to - from) * t; q.push({ u, ...f(t, u) }); } };
  const chord = (u: number) => (u < 2 ? 0.195 + 0.03 * smoothstep(0.6, 2, u) : 0.225 + 0.115 * Math.sin(clamp((u - 2) * 1.05, 0, 1) * Math.PI * 0.78));
  wing(5, 0.15, 0.95, (t, u) => ({ len: chord(u) * (0.86 + 0.1 * t), wide: 0.062, row: FLIGHT, lift: 0.004 - t * 0.001, under: false, tilt: 0, slack: 0.03 }));
  wing(12, 1.05, 1.96, (t, u) => ({ len: chord(u), wide: 0.058, row: FLIGHT, lift: 0.003 - t * 0.0012, under: false, tilt: 0, slack: 0.04 }));
  wing(10, 2.02, 3, (t, u) => ({ len: chord(u) * (t > 0.95 ? 0.86 : 1), wide: 0.058 - 0.012 * t, row: FLIGHT, lift: 0.0018 - t * 0.0035, under: false, tilt: 0, slack: 0.09 + 0.1 * t }));
  wing(26, 0.1, 2.98, (_, u) => ({ len: chord(u) * 0.55, wide: 0.05, row: COVERT, lift: 0.009, under: false, tilt: 0.03, slack: 0.02 }));
  wing(26, 0.05, 2.9, (_, u) => ({ len: chord(u) * 0.36, wide: 0.044, row: BACK, lift: 0.0145, under: false, tilt: 0.05, slack: 0 }));
  wing(28, 0, 2.86, (_, u) => ({ len: chord(u) * 0.25, wide: 0.036, row: COVERT, lift: 0.018, under: false, tilt: 0.09, slack: 0 }));
  wing(30, 0, 2.7, () => ({ len: 0.04, wide: 0.028, row: COVERT, lift: 0.0165, under: false, tilt: 0.31, slack: 0 })); // rolls over the leading edge
  wing(26, 0.1, 2.96, (_, u) => ({ len: chord(u) * 0.5, wide: 0.05, row: UNDER, lift: -0.01, under: true, tilt: 0.02, slack: 0 }));
  wing(28, 0, 2.9, (_, u) => ({ len: chord(u) * 0.3, wide: 0.04, row: UNDER, lift: -0.016, under: true, tilt: 0.04, slack: 0 }));
  return q;
})();
const TAIL = 12;

export class Owl {
  readonly root = new THREE.Group();
  private head = new THREE.Group(); private lids: THREE.Object3D[] = [];
  private wings: THREE.InstancedMesh; private look: THREE.InstancedBufferAttribute;
  private flap = Math.random() * 6; private effort = 1; private drive = 1; private spell = 0; private blink = 2; private spread = 0.4;
  readonly pos = new THREE.Vector3(); private vel = new THREE.Vector3(0, 0, -15); private yaw = 0; private bank = 0; private pitch = 0;
  rel: Rel = { ahead: 60, right: 0, up: 22 };
  fresh = true;

  constructor(mats: ReturnType<typeof owlMaterials>) {
    const g = grow(), solid = (geo: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => { const e = new THREE.Mesh(geo, m); e.castShadow = true; to.add(e); return e; };
    solid(g.body, mats.skin, this.root); this.root.add(plumes(g.bodyPlumes, 3.2, mats.feather, 3));
    solid(g.head, mats.skin, this.head); this.head.add(plumes(g.headPlumes, 3, mats.feather, 2), plumes(g.tufts, 2, mats.feather, 4)); this.root.add(this.head);
    for (const s of [-1, 1]) {
      const e = new THREE.Group(); e.position.set(s * EYE.x, EYE.y, EYE.z); e.rotation.set(0.04, -s * EYE.turn, 0, 'YXZ');
      const ball = solid(eyeball(EYE.r), mats.eye, e); ball.position.z = 0.0065;
      const ring = solid(new THREE.TorusGeometry(EYE.r * 0.98, 0.0042, 8, 30), mats.rim, e); ring.position.z = 0.0005;
      // The upper lid sits a little way down the eye, which is what gives owls that level stare.
      const lid = solid(new THREE.SphereGeometry(EYE.r * 1.07, 22, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.lid, e); lid.position.z = 0.0065; this.lids.push(lid);
      this.head.add(e);
      // Feathered feet, tucked up under the tail with the talons just showing.
      for (let k = 0; k < 3; k++) { const c = solid(new THREE.ConeGeometry(0.0045, 0.026, 6), mats.horn, this.root); c.position.set(s * 0.03 + (k - 1) * 0.011, -0.055, 0.19); c.rotation.x = 1.9; }
    }
    const beak = solid(bill(), mats.horn, this.head); beak.position.set(0, -0.006, -0.077);
    const n = QUILLS.length * 2 + TAIL, all: Plume[] = [], rnd = mulberry32(9);
    for (let i = 0; i < n; i++) all.push({ m: new THREE.Matrix4(), row: i < QUILLS.length * 2 ? QUILLS[i % QUILLS.length].row : FLIGHT, shade: 0.88 + rnd() * 0.24, flex: 0 });
    this.wings = plumes(all, 5, mats.feather); this.look = this.wings.geometry.getAttribute('aLook') as THREE.InstancedBufferAttribute; this.look.setUsage(THREE.DynamicDrawUsage); this.wings.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.root.add(this.wings);
    this.root.scale.setScalar(1.75); this.pose(0, 0, 0, 0, 0.4);
  }

  private joints = [0, 1, 2, 3].map(() => new THREE.Vector3()); private at = new THREE.Vector3(); private dir = new THREE.Vector3(); private up = new THREE.Vector3();
  /**
   * Set every wing and tail feather. Elevations of upper arm, forearm and hand follow
   * the stroke `lift`, with `bend` for how far the hand trails; `fold` draws the wrist in; `load` flexes the tips.
   */
  private pose(lift: number, bend: number, fold: number, load: number, spread: number) {
    const J = this.joints, plan = [0.36 + fold * 0.75, -0.3 - fold * 0.75, 0.2 + fold * 0.95], el = [lift * 0.75 + 0.05, lift + bend * 0.35, lift * 1.05 + bend];
    J[0].set(0.062, 0.034, -0.105); for (let i = 0; i < 3; i++) J[i + 1].set(Math.cos(plan[i]) * Math.cos(el[i]), Math.sin(el[i]), Math.sin(plan[i]) * Math.cos(el[i])).multiplyScalar(BONE[i]).add(J[i]);
    const N = QUILLS.length;
    for (let k = 0; k < N; k++) {
      const q = QUILLS[k], seg = Math.min(2, Math.floor(q.u)), t = q.u - seg; this.at.lerpVectors(J[seg], J[seg + 1], t);
      // Elevation varies smoothly along the arm, so the vane is one continuous sheet round the joints.
      const v = clamp(q.u - 0.5, 0, 2), a = Math.min(1, Math.floor(v)), e = el[a] + (el[a + 1] - el[a]) * smoothstep(0, 1, v - a), hand = clamp((q.u - 1.9) / 1.1, 0, 1);
      const lie = 1.62 - 0.16 * smoothstep(0, 1.9, q.u) - Math.pow(hand, 0.85) * (1.2 - fold * 0.95) - fold * 0.12 * (1 - hand), ce = Math.cos(e), se = Math.sin(e), twist = -load * 0.22 * smoothstep(0.5, 2.6, q.u) + 0.05;
      this.dir.set(Math.cos(lie) * ce, Math.cos(lie) * se + Math.sin(lie) * twist, Math.sin(lie)); this.up.set(-se, ce, -twist).normalize();
      if (q.tilt > 0.3) this.at.z -= 0.01;
      this.at.addScaledVector(this.up, q.lift); this.dir.addScaledVector(this.up, q.under ? q.tilt : -q.tilt);
      if (q.under) this.up.negate();
      const flex = q.under ? 0.05 : load * q.slack * 2.4 + q.slack * 0.25;
      for (const s of [0, 1]) {
        const i = k + s * N; if (s) { this.at.x *= -1; this.dir.x *= -1; this.up.x *= -1; }
        this.wings.setMatrixAt(i, lay(M, this.at, this.dir, this.up, q.len, q.wide)); this.look.setZ(i, flex);
      }
    }
    for (let i = 0; i < TAIL; i++) {
      const f = (i - (TAIL - 1) / 2) / ((TAIL - 1) / 2), a = f * spread; this.at.set(f * 0.018, 0.02 - Math.abs(f) * 0.004, 0.2); this.dir.set(Math.sin(a), -0.05 - this.pitch * 0.3 + this.bank * f * 0.12, Math.cos(a)); this.up.set(-f * 0.12, 1, 0);
      this.wings.setMatrixAt(N * 2 + i, lay(M, this.at, this.dir, this.up, 0.2 - Math.abs(f) * 0.012, 0.056)); this.look.setZ(N * 2 + i, 0.03);
    }
    this.wings.instanceMatrix.needsUpdate = true; this.look.needsUpdate = true;
  }

  private rise = 0;
  fly(track: Track, line: Line, sled: { s: number; lat: number; y: number }, want: Rel, look: THREE.Vector3, dt: number) {
    const ease = this.fresh ? 1 : 1 - Math.exp(-dt * 3.4), r = this.rel;
    r.ahead += (want.ahead - r.ahead) * ease; r.right += (want.right - r.right) * ease; r.up += (want.up - r.up) * ease;
    // Close in, hold station with the sled itself, jumps and all; far out, follow the valley.
    const near = clamp(1 - Math.abs(r.ahead) / 34, 0, 1), s = sled.s + r.ahead, lat0 = r.right + sled.lat * near;
    // Between trees or rock walls there is no room beside the sled: draw in, and fly higher instead.
    const room = Math.max(1.2, line.halfWidth(sled.s) - 1), over = line === track ? 0 : Math.max(0, Math.abs(lat0) - room) * near, lat = lat0 - Math.sign(lat0) * over;
    const w = line.toWorld(s, lat, 0), bed = line.centre(s).y, land = track.terrain(w.x, w.z).y - bed;
    // Over broken ground, follow its general height rather than every ledge.
    this.rise = line === track || this.fresh ? land : damp(this.rise, land * (1 - near), 2.5, dt);
    const hop = Math.max(0, sled.y - line.surface(sled.s, sled.lat)), x = w.x, z = w.z, y = bed + Math.max(this.rise + r.up + over * 0.75, line === track ? -99 : land + 1.6) + hop * near * 0.7;
    if (this.fresh) { this.pos.set(x, y, z); this.fresh = false; }
    const vx = (x - this.pos.x) / dt, vy = (y - this.pos.y) / dt, vz = (z - this.pos.z) / dt, k = 1 - Math.exp(-dt * 6);
    this.pos.set(x, y, z);
    this.vel.x += (vx - this.vel.x) * k; this.vel.y += (vy - this.vel.y) * k; this.vel.z += (vz - this.vel.z) * k;
    const flat = Math.hypot(this.vel.x, this.vel.z), was = this.yaw;
    let dy = Math.atan2(-this.vel.x, -this.vel.z) - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.yaw += dy * (1 - Math.exp(-dt * 5));
    const turn = (this.yaw - was) / dt;
    this.bank = damp(this.bank, clamp(turn * 0.95, -0.95, 0.95), 4, dt); this.pitch = damp(this.pitch, clamp(Math.atan2(this.vel.y, flat + 3) * 0.75, -0.6, 0.5), 4, dt);

    // Owls fly in spells: a few deep, unhurried beats, then a long glide on bowed wings.
    this.spell -= dt; if (this.spell < 0) { this.drive = this.drive ? 0 : 1; this.spell = this.drive ? 1.1 + Math.random() * 1.3 : 0.9 + Math.random() * 1.5; }
    const climb = clamp(0.5 + (this.vel.y + 1.5) * 0.14, 0, 1); this.effort = damp(this.effort, clamp(climb * (0.25 + 0.75 * this.drive) + clamp(this.vel.y * 0.2, 0, 0.6), 0, 1), 3.2, dt);
    const f = this.effort; this.flap += dt * (12 + 5 * f); const p = this.flap, down = -Math.cos(p); // `down` is the wing's rate: -1 pressing down, +1 lifting
    // The hand lags the arm, and the wing draws in on the way up so it does not push the owl back down.
    const lift = Math.sin(p) * -0.62 * f + 0.02 + 0.13 * f, bend = Math.sin(p - 1.05) * -0.42 * f - 0.09 * (1 - f), rise = Math.max(0, down) * f;
    this.spread = damp(this.spread, 0.32 + Math.abs(this.bank) * 0.45 + clamp(-this.vel.y * 0.05, 0, 0.3), 4, dt);
    this.pose(lift, bend, rise * 0.62 + (1 - f) * 0.05 + clamp(-this.pitch, 0, 0.5) * 0.5, (Math.max(0, -down) * 1.1 - rise * 0.35) * f + 0.4 * (1 - f), this.spread);
    this.root.position.copy(this.pos); this.root.position.y += Math.sin(p + 0.9) * 0.05 * f; this.root.rotation.set(this.pitch, this.yaw, this.bank, 'YXZ'); this.root.updateMatrixWorld();

    // The head stays level however the body moves, and turns to whatever is interesting.
    const h = this.root.worldToLocal(tmp.copy(look)), d = h.length();
    const interest = clamp(1.4 - d / 13, 0, 1), hy = clamp(Math.atan2(-h.x, -h.z), -1.75, 1.75), hp = clamp(Math.atan2(h.y, Math.hypot(h.x, h.z)), -0.6, 0.4);
    this.head.rotation.set(damp(this.head.rotation.x, hp * interest - (this.pitch + 0.05) * (1 - interest), 6, dt), damp(this.head.rotation.y, hy * interest, 5, dt), damp(this.head.rotation.z, -this.bank * 0.85, 6, dt), 'YXZ');
    const turned = Math.abs(this.head.rotation.y); this.head.position.set(0, 0.04 + turned * 0.012 - Math.sin(p + 0.9) * 0.02 * f, -0.232 - turned * 0.008);
    this.blink -= dt; if (this.blink < -0.18) this.blink = 1.5 + Math.random() * 4;
    const shut = this.blink < 0 ? Math.sin(clamp(-this.blink / 0.18, 0, 1) * Math.PI) : 0; for (const l of this.lids) l.rotation.x = 0.62 - shut * 1.5;
  }
}
const tmp = new THREE.Vector3();
