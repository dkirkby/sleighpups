import * as THREE from 'three';
import { CAROLS, mouths } from '../fx/carols';
import { clamp, lerp, mulberry32, noise2, smoothstep } from '../utils';
import { Kit } from '../track/Kit';

/** Red blazers, white shirts, navy ties and black trousers. */
const RED = 0xb4101c, BLACK = 0x0d0d11, WHITE = 0xf6f4ef;
/**
 * The dogs set the scale. A 45 lb poodle sits about 0.92 m tall to the top of its topknot, and ours sit 1.64, so
 * everything beside them is this much larger than life.
 */
export const LIFE = 1.78;
/** Two rows of ten boys of 9 to 13, the taller ones behind. Heights and spacing are in real metres, before `LIFE`. */
export const ROWS = [{ count: 10, z: 0, tall: [1.3, 1.42] }, { count: 10, z: -0.62, tall: [1.5, 1.63] }];
/** Where they stand, from the foot of the tree: under its lights, well beyond where the sled comes to rest. */
export const STAND = { x: -2.2, z: 23, gap: 0.54, turn: 0.04 };
const TALL = 1.45; // height the model is made at

const at = (x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
/** Stretch a unit cylinder from `a` to `b`. */
const limb = (a: number[], b: number[], r: number) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p); return new THREE.Matrix4().compose(p.clone().lerp(q, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(r, d.length(), r)); };
const PLAIN: [number, number] = [0.9, 0.5]; // a white spot on the cloth texture
const BALL = new THREE.SphereGeometry(1, 9, 6), TUBE = new THREE.CylinderGeometry(1, 1.12, 1, 9, 1, true), CUBE = new THREE.BoxGeometry(1, 1, 1);

/** Blazer from hem to collar, all the way round with the front in the middle: lapels, shirt, tie, buttons and a crest. */
function clothTexture() {
  const el = document.createElement('canvas'); el.width = 1024; el.height = 512; const c = el.getContext('2d')!, X = 384, rnd = mulberry32(4), red = '#' + RED.toString(16).padStart(6, '0');
  c.fillStyle = '#fff'; c.fillRect(0, 0, 1024, 512); c.fillStyle = red; c.fillRect(0, 0, 768, 512);
  for (let i = 0; i < 9000; i++) { c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.06)'; c.fillRect(rnd() * 768, rnd() * 512, 2, 5); }
  const poly = (fill: string, ...p: number[]) => { c.fillStyle = fill; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); };
  poly('#f6f4ef', X - 74, 0, X + 74, 0, X + 4, 262, X - 4, 262); // shirt
  poly('#1b2f63', X - 13, 22, X + 13, 22, X + 19, 200, X, 262, X - 17, 200); poly('#131f47', X - 19, 0, X + 19, 0, X + 12, 28, X - 12, 28); // tie and knot
  for (const s of [-1, 1]) { poly('#a50d18', X + s * 74, 0, X + s * 128, 0, X + s * 138, 92, X + s * 104, 112, X + s * 122, 134, X + s * 6, 268); c.strokeStyle = 'rgba(60,0,6,.6)'; c.lineWidth = 3; c.beginPath(); c.moveTo(X + s * 138, 92); c.lineTo(X + s * 104, 112); c.lineTo(X + s * 122, 134); c.lineTo(X + s * 6, 268); c.stroke(); }
  c.strokeStyle = 'rgba(50,0,6,.65)'; c.lineWidth = 4; c.beginPath(); c.moveTo(X + 5, 262); c.lineTo(X + 7, 440); c.quadraticCurveTo(X + 4, 490, X - 26, 512); c.stroke();
  for (const y of [288, 372]) { c.fillStyle = '#f0c65a'; c.beginPath(); c.arc(X - 9, y, 10, 0, 7); c.fill(); c.fillStyle = '#fff2b8'; c.beginPath(); c.arc(X - 12, y - 3, 3.5, 0, 7); c.fill(); }
  const shield = (k: number) => { c.beginPath(); c.moveTo(X + 162 - 22 * k, 160 - 26 * k); c.lineTo(X + 162 + 22 * k, 160 - 26 * k); c.lineTo(X + 162 + 21 * k, 160 + 6 * k); c.quadraticCurveTo(X + 162 + 14 * k, 160 + 24 * k, X + 162, 160 + 34 * k); c.quadraticCurveTo(X + 162 - 14 * k, 160 + 24 * k, X + 162 - 21 * k, 160 + 6 * k); c.closePath(); };
  c.fillStyle = '#e8bf58'; shield(1.18); c.fill(); c.save(); shield(1); c.clip(); c.fillStyle = '#1b2f63'; c.fillRect(X + 130, 120, 64, 80); c.fillStyle = '#f6f4ef'; c.beginPath(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5, q = i % 2 ? 7 : 17; c.lineTo(X + 162 + Math.sin(a) * q, 158 - Math.cos(a) * q); } c.fill(); c.restore(); // a crest of their own: one white star
  c.strokeStyle = 'rgba(50,0,6,.5)'; c.lineWidth = 5; for (const s of [-1, 1]) c.strokeRect(X + s * 128 - 38, 372, 76, 10);
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function clothes() {
  const kit = new Kit(), put = (g: THREE.BufferGeometry, m: THREE.Matrix4, color: number) => kit.geo(g, m, color, PLAIN);
  // Blazer: rings from hem to neck as [height, half width, half depth, forward].
  const rings = [[0.60, 0.178, 0.118, 0.005], [0.70, 0.168, 0.112, 0.004], [0.82, 0.152, 0.103, 0.004], [0.94, 0.164, 0.108, 0.006], [1.05, 0.176, 0.108, 0.004], [1.115, 0.172, 0.096, 0], [1.155, 0.125, 0.078, -0.004], [1.185, 0.066, 0.06, -0.004]], n = 22, grid: THREE.Vector3[][] = [], uv: [number, number][][] = [];
  for (let j = 0; j <= n; j++) { const a = (j / n) * Math.PI * 2 - Math.PI; grid.push(rings.map(([y, w, d, f]) => new THREE.Vector3(Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.86 * w, y, Math.cos(a) * d + f))); uv.push(rings.map(([y]) => [(j / n) * 0.75, (y - 0.6) / 0.585])); }
  skin(kit, grid, uv);
  for (const s of [-1, 1]) {
    put(TUBE, limb([s * 0.083, 0.05, 0], [s * 0.086, 0.68, 0], 0.062), BLACK); put(BALL, at(s * 0.088, 0.035, 0.045, 0.05, 0.042, 0.115), 0x08080a);
    // Arms hang easily at their sides.
    put(BALL, at(s * 0.17, 1.078, -0.002, 0.052, 0.05, 0.055), RED); put(TUBE, limb([s * 0.214, 0.865, -0.012], [s * 0.178, 1.08, 0], 0.041), RED); put(BALL, at(s * 0.214, 0.865, -0.012, 0.0445), RED);
    put(TUBE, limb([s * 0.222, 0.665, 0.03], [s * 0.214, 0.865, -0.012], 0.036), RED); put(TUBE, limb([s * 0.2225, 0.648, 0.033], [s * 0.222, 0.672, 0.029], 0.034), WHITE);
    put(CUBE, at(s * 0.036, 1.19, 0.052, 0.06, 0.034, 0.012, -0.5, s * 0.35, s * 0.5), WHITE); // collar points
  }
  put(TUBE, at(0, 1.188, -0.002, 0.056, 0.036, 0.054), WHITE);
  return kit;
}
/** A surface wrapped round a body, faced outwards. */
function skin(kit: Kit, grid: THREE.Vector3[][], uv: [number, number][][]) {
  const J = grid.length - 1, I = grid[0].length, g = new THREE.BufferGeometry(), p: number[] = [], t: number[] = [], idx: number[] = [], k: number[] = [];
  grid.forEach((col, j) => col.forEach((v, i) => { p.push(v.x, v.y, v.z); t.push(...uv[j][i]); k.push(1, 1, 1); if (j < J && i < I - 1) { const a = j * I + i, b = a + I; idx.push(a, b, a + 1, b, b + 1, a + 1); } }));
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(k, 3)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal; for (let i = 0; i < I; i++) { const v = new THREE.Vector3().fromBufferAttribute(n, i).add(new THREE.Vector3().fromBufferAttribute(n, J * I + i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); n.setXYZ(J * I + i, v.x, v.y, v.z); } // no seam down the back
  kit.geo(g, new THREE.Matrix4(), 0xffffff);
}

// Heads are made about the top of the neck, so that they nod and turn on it.
const HEAD = { y: 0.128, w: 0.083, h: 0.118, d: 0.097 };
/** Surface of the head in the direction (x, y, z). */
function skull(v: THREE.Vector3) {
  const { x, y, z } = v.normalize(), low = smoothstep(0.1, -1, y), front = Math.max(0, z);
  const w = HEAD.w * (1 - 0.3 * low + 0.05 * Math.exp(-((y + 0.25) ** 2) / 0.05) * front), d = HEAD.d * (1 - (z > 0 ? 0.1 : 0.28) * low);
  return v.set(x * w, y * HEAD.h * (y < 0 ? 0.98 : 1) + HEAD.y, z * d + (front ** 3) * 0.004 + (low * 0.012));
}
function shaped(seg: number, f: (v: THREE.Vector3) => void) { const g = new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); f(v); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; }
function heads() {
  const kit = new Kit(), one = new THREE.Matrix4();
  kit.geo(shaped(19, skull), one, 0xffffff); kit.geo(TUBE, at(0, 0.0, -0.008, 0.043, 0.1, 0.043), 0xf0e2dc);
  kit.geo(BALL, at(0, 0.108, 0.099, 0.0125, 0.012, 0.0135), 0xffeae4); kit.geo(BALL, at(0, 0.125, 0.094, 0.008, 0.022, 0.009), 0xffffff);
  for (const s of [-1, 1]) { kit.geo(BALL, at(s * 0.083, 0.12, -0.006, 0.01, 0.025, 0.017, 0, s * 0.3), 0xffe2da); kit.geo(BALL, at(s * 0.043, 0.097, 0.064, 0.029, 0.022, 0.0125, 0, s * 0.5), 0xffddd4); } // ears, and cheeks pink with cold
  return kit;
}
function hands() { const kit = new Kit(); for (const s of [-1, 1]) { kit.geo(BALL, at(s * 0.221, 0.61, 0.04, 0.02, 0.043, 0.03, -0.18), 0xffffff); kit.geo(BALL, at(s * 0.205, 0.618, 0.062, 0.01, 0.03, 0.011, -0.35, 0, s * 0.2), 0xffffff); } return kit; }
function eyes() {
  const kit = new Kit(); for (const s of [-1, 1]) { kit.geo(BALL, at(s * 0.0315, 0.137, 0.0842, 0.0150, 0.0112, 0.0085, 0, s * 0.35), 0xf7f5f2); kit.geo(BALL, at(s * 0.031, 0.1365, 0.0902, 0.0078, 0.0086, 0.0042, 0, s * 0.3), 0x2c1b10); kit.geo(BALL, at(s * 0.031 - 0.0025, 0.1398, 0.0937, 0.0018), 0xffffff); }
  return kit;
}
/** Hair in one of three cuts: a neat side parting, a fringe, or curls. */
function hair(cut: number) {
  const kit = new Kit(); kit.geo(shaped(25, (v) => {
    const a = Math.atan2(v.x, v.z), y = v.y, side = Math.abs(a), line = side < 0.95 ? [0.5 + 0.12 * Math.sin(a * 1.4 + 0.6), 0.4 + 0.05 * Math.sin(a * 7), 0.48][cut] : lerp(0.36, side > 1.75 ? -0.5 : -0.02, smoothstep(0.95, side > 1.75 ? 2.2 : 1.35, side));
    const on = smoothstep(line - 0.07, line + 0.06, y), rough = cut === 2 ? 0.1 * noise2(v.x * 9 + 3, v.y * 9 + v.z * 7) + 0.04 : 0.03 * noise2(a * 9, y * 3 + cut * 5), part = cut === 0 ? -0.05 * Math.exp(-(((v.x - 0.32) / 0.07) ** 2)) * smoothstep(0.4, 0.8, y) + 0.05 * smoothstep(0.3, -0.6, v.x) * Math.max(0, y) : 0, thick = lerp(0.93, 1.085 + rough + part + (cut === 1 ? 0.03 : 0) + 0.05 * Math.max(0, y), on);
    skull(v); v.y = (v.y - HEAD.y) * thick + HEAD.y; v.x *= thick; v.z *= thick;
  }), new THREE.Matrix4(), 0xffffff);
  for (const s of [-1, 1]) kit.geo(BALL, at(s * 0.032, 0.1585, 0.0855, 0.0165, 0.0032, 0.005, 0, s * 0.3, -s * 0.12), 0xd8d0c8); // eyebrows
  return kit;
}
/** Lips round a dark mouth with a glimpse of teeth, one unit wide and high. */
function mouth() { const kit = new Kit(); kit.geo(new THREE.TorusGeometry(0.42, 0.1, 5, 12), at(0, 0, 0), 0xb5564e); kit.geo(BALL, at(0, 0, -0.06, 0.42, 0.42, 0.1), 0x2a0a0c); kit.geo(BALL, at(0, 0.27, -0.0, 0.26, 0.09, 0.08), 0xf3efe6); kit.geo(BALL, at(0, -0.24, -0.0, 0.24, 0.12, 0.08), 0xa8484a); return kit; }

const SKINS = [0xf0c4a4, 0xe6b08c, 0xc98d64, 0x9a6440, 0x6d4228, 0xf3cfb4, 0xdba47c], HAIRS = [0x2a1a10, 0x17100c, 0x5a3418, 0x8c5a2a, 0xc79a55, 0x9a4520, 0x3b2616];

/** Lit from in front by lanterns that nothing else in the world has to pay for. */
function lanternlit(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    { vec3 w = inverseTransformDirection(normal, viewMatrix); totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.66, 0.38) * (0.12 + 0.62 * max(0.0, dot(w, normalize(vec3(0.25, 0.35, 1.0))))); }`); }; return m;
}

interface Boy { x: number; y: number; z: number; ry: number; k: number; head: number; seed: number; cut: number; slot: number; bob: number }

/** Everyone in his place, on a gentle curve. `ground` is the height of the snow. */
export function lineUp(ground: (x: number, z: number) => number) {
  const rnd = mulberry32(1776), { x, z, turn } = STAND, gap = STAND.gap * LIFE, cuts = [0, 0, 0], boys: Boy[] = [];
  ROWS.forEach((row, r) => { for (let i = 0; i < row.count; i++) {
    const off = (i - (row.count - 1) / 2 + (r ? 0.25 : -0.25)) * gap, deep = row.z * LIFE + off * off * 0.028, px = x + off * Math.cos(turn) + deep * Math.sin(turn), pz = z - off * Math.sin(turn) + deep * Math.cos(turn), cut = [0, 1, 0, 2, 1][Math.floor(rnd() * 5)];
    const tall = lerp(row.tall[0], row.tall[1], (0.5 + 0.5 * Math.sin(i * 2.4 + r * 2)) * 0.7 + rnd() * 0.3), k = (tall * LIFE) / TALL;
    boys.push({ x: px + (rnd() - 0.5) * 0.03, y: ground(px, pz) - 0.02, z: pz + (rnd() - 0.5) * 0.04, ry: turn - off * 0.045 + (rnd() - 0.5) * 0.08, k, head: (tall / TALL) ** -0.4 * 1.1, seed: rnd() * 100, cut, slot: cuts[cut]++, bob: 0.7 + rnd() * 0.6 });
  } });
  return boys;
}

/** Twenty boys who sing carols in the square when the sled comes home. The sound itself is AudioEngine's. */
export class Choir {
  readonly group = new THREE.Group();
  readonly boys: Boy[];
  /** Middle of each half of the choir, at the height of their mouths, from the foot of the tree. */
  readonly halves = [new THREE.Vector3(), new THREE.Vector3()];
  private body: THREE.InstancedMesh; private hand: THREE.InstancedMesh; private face: THREE.InstancedMesh; private eye: THREE.InstancedMesh; private lip: THREE.InstancedMesh; private hats: THREE.InstancedMesh[];
  private keys = CAROLS.map((c) => mouths(c).keys); private spot = 0; private was = -1; private wide = 0;

  constructor(ground: (x: number, z: number) => number, glow = true) {
    const rnd = mulberry32(76), { x } = STAND; this.boys = lineUp(ground); const cuts = [0, 1, 2].map((c) => this.boys.filter((b) => b.cut === c).length);
    for (const h of [0, 1]) { const half = this.boys.filter((b) => (b.x < x) === !h); for (const b of half) this.halves[h].add(new THREE.Vector3(b.x, b.y + b.k * 1.3, b.z).divideScalar(half.length)); }
    const mat = (o: THREE.MeshStandardMaterialParameters) => lanternlit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, ...o })), many = (kit: Kit, m: THREE.Material, n = this.boys.length) => { const g = kit.build(m).geometry, i = new THREE.InstancedMesh(g, m, n); i.frustumCulled = false; i.receiveShadow = true; this.group.add(i); return i; };
    const flesh = mat({ roughness: 0.62 }), fur = mat({ roughness: 0.75 });
    this.body = many(clothes(), mat({ map: clothTexture(), side: THREE.DoubleSide })); this.hand = many(hands(), flesh); this.face = many(heads(), flesh); this.eye = many(eyes(), mat({ roughness: 0.25 })); this.lip = many(mouth(), mat({ roughness: 0.5 }));
    this.hats = cuts.map((n, i) => many(hair(i), fur, Math.max(1, n))); for (const m of [this.body, this.face, ...this.hats]) m.castShadow = true;
    const c = new THREE.Color(); this.boys.forEach((b, i) => { c.set(SKINS[Math.floor(rnd() * SKINS.length)]); this.face.setColorAt(i, c); this.hand.setColorAt(i, c); const pick = c.r > 0.75 ? HAIRS.length : c.r > 0.5 ? 3 : 2; this.hats[b.cut].setColorAt(b.slot, c.set(HAIRS[Math.floor(rnd() * pick)])); }); // fair hair only with fair skin
    this.lanterns(ground, glow); this.pose(0, 0, 0);
  }

  /** A storm lantern in the snow at each end of the front row. */
  private lanterns(ground: (x: number, z: number) => number, glow: boolean) {
    const iron = new Kit(), pane = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.085, 0.19, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.45, 0.5).multiplyScalar(glow ? 1 : 0.6) }), 3);
    [-3.0, 0, 3.0].forEach((off, i) => { const x = STAND.x + off * LIFE, z = STAND.z + LIFE * (0.75 + off * off * 0.045 - off * STAND.turn), here = at(x, ground(x, z) - 0.02, z, LIFE), part = (m: THREE.Matrix4) => here.clone().multiply(m); pane.setMatrixAt(i, part(at(0, 0.17, 0))); iron.geo(TUBE, part(at(0, 0.05, 0, 0.11, 0.08, 0.11)), 0x23282e); iron.geo(new THREE.ConeGeometry(1, 1, 10), part(at(0, 0.32, 0, 0.12, 0.1, 0.12)), 0x23282e); for (let k = 0; k < 4; k++) iron.geo(CUBE, part(at(Math.cos(k * 1.571) * 0.09, 0.17, Math.sin(k * 1.571) * 0.09, 0.012, 0.22, 0.012)), 0x23282e); });
    this.group.add(pane, iron.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 })));
  }

  /** How open the mouths are `t` seconds into a carol. */
  open(carol: number, t: number) {
    const keys = this.keys[carol]; if (t < this.was) this.spot = 0; this.was = t; while (this.spot + 1 < keys.length && keys[this.spot + 1][0] <= t) this.spot++;
    const a = keys[this.spot], b = keys[this.spot + 1]; return b ? lerp(a[1], b[1], clamp((t - a[0]) / (b[0] - a[0]), 0, 1)) : 0;
  }
  /** `carol` is the one being sung and `sung` how far into it they are (s); -1 when they are only waiting. */
  update(time: number, carol: number, sung: number, dt: number) {
    const singing = sung >= 0; this.wide = singing ? this.open(carol, sung) : Math.max(0, this.wide - dt * 4); if (!singing) this.was = -1;
    this.pose(singing ? (sung * CAROLS[carol].bpm) / 60 : time * 0.5, this.wide, singing ? 1 : 0.4);
  }

  private m = new THREE.Matrix4(); private h = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private p = new THREE.Vector3(); private s = new THREE.Vector3();
  private pose(beat: number, wide: number, life: number) {
    this.boys.forEach((b, i) => {
      const sway = Math.sin((beat * Math.PI) / 2 + b.seed * 0.012) * 0.018 * life * b.bob, look = noise2(beat * 0.11 + b.seed, b.seed) * 0.22, nod = noise2(beat * 0.17, b.seed * 3) * 0.1 - 0.03 - wide * 0.07 * life;
      this.m.compose(this.p.set(b.x, b.y, b.z), this.q.setFromEuler(this.e.set(0, b.ry + sway * 0.8, sway)), this.s.setScalar(b.k)); this.body.setMatrixAt(i, this.m); this.hand.setMatrixAt(i, this.m);
      this.h.compose(this.p.set(0, 1.195, 0), this.q.setFromEuler(this.e.set(nod, look, sway * 1.5)), this.s.setScalar(b.head)).premultiply(this.m); this.face.setMatrixAt(i, this.h); this.eye.setMatrixAt(i, this.h); this.hats[b.cut].setMatrixAt(b.slot, this.h);
      const o = clamp(wide * (0.88 + 0.24 * noise2(b.seed, beat * 0.3)), 0, 1.1); this.m.compose(this.p.set(0, 0.0705 - o * 0.006, 0.0865 - o * 0.002), this.q.setFromEuler(this.e.set(0.16, 0, 0)), this.s.set(0.044 - o * 0.009, 0.007 + o * 0.036, 0.02)).premultiply(this.h); this.lip.setMatrixAt(i, this.m);
    });
    for (const m of [this.body, this.hand, this.face, this.eye, this.lip, ...this.hats]) m.instanceMatrix.needsUpdate = true;
  }
}
