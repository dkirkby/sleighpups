import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { BALLS, Blow, COALS, coalAt, CRACKS, FRAG, Ram, SnowBreak } from '../physics/SnowBreak';
import { Burst } from '../fx/Particles';
import type { Snowman } from '../physics/SledPhysics';
import { merge } from '../track/instancing';
import type { Track } from '../track/TrackSpline';
import { mulberry32, noise2, smoothstep } from '../utils';
import { scarfTexture } from './DogFactory';

const SNOW = 0xe9f0fb;
/** Weld coincident corners so shading runs smoothly across them. */
function smooth(g: THREE.BufferGeometry) { g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = mergeVertices(g, 1e-4); return m; }
/** A hand-rolled ball: slightly lumpy, never quite round. */
function ball(r: number, seed: number, detail = 44) {
  const g = smooth(new THREE.SphereGeometry(r, detail, Math.round(detail * 0.7))), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i) / r, y = P.getY(i) / r, z = P.getZ(i) / r, k = 1 + 0.045 * noise2(x * 2 + seed, y * 2 + z * 1.7) + 0.02 * noise2(x * 6 + z * 3, y * 6 + seed) + 0.012 * noise2(x * 13 - z * 9, y * 15 + z * 5 + seed);
    P.setXYZ(i, x * r * k, y * r * k * 0.96, z * r * k);
  }
  g.computeVertexNormals(); return g;
}
/** An irregular lump of packed snow, about unit radius. */
function lump(seed: number) {
  const rnd = mulberry32(seed), g = smooth(new THREE.IcosahedronGeometry(1, 2)), P = g.attributes.position, a = rnd() * 50;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 0.95 + 0.26 * noise2(x * 1.7 + a, y * 1.7 + z * 1.3) + 0.13 * (rnd() - 0.5);
    P.setXYZ(i, x * k, y * k * 0.86, z * k);
  }
  g.computeVertexNormals(); return g;
}
let globe: THREE.BufferGeometry | undefined;
/** One big fragment: its share of the ball, bounded by the ball's own skin and by rough cracks. */
function fragment(v: number, n: number) {
  const all = CRACKS[v], me = all[n], b = BALLS[me.ball], g = (globe ??= smooth(new THREE.IcosahedronGeometry(1, 11))).clone(), P = g.attributes.position, seed = v * 9 + n * 4;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), l = Math.hypot(x, y, z), d = [x / l, y / l, z / l], c = [me.x, me.y - b.y, me.z], dot = d[0] * c[0] + d[1] * c[1] + d[2] * c[2];
    let t = -dot + Math.sqrt(dot * dot + b.r * b.r - c[0] ** 2 - c[1] ** 2 - c[2] ** 2) + b.r * 0.03 * noise2(x * 5 + seed, y * 5 + z * 3);
    for (const [k, q] of all.entries()) {
      if (k === n || q.ball !== me.ball) continue;
      const e = [q.x - me.x, q.y - me.y, q.z - me.z], m = Math.hypot(e[0], e[1], e[2]), cos = (d[0] * e[0] + d[1] * e[1] + d[2] * e[2]) / m; if (cos < 0.02) continue;
      const cut = m / 2 / cos; t = Math.min(t, cut * (1 + 0.1 * noise2(x * 6 + seed, z * 6 + y * 4) + 0.06 * noise2(x * 17, y * 17 + z * 11 + seed)));
    }
    P.setXYZ(i, d[0] * t, d[1] * t, d[2] * t);
  }
  g.computeVertexNormals(); return g;
}
const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

function hat(kind: number) {
  if (kind === 0) return merge([
    { g: new THREE.CylinderGeometry(0.3, 0.3, 0.025, 24), m: at(0, -0.15, 0), color: 0x15161c }, { g: new THREE.CylinderGeometry(0.2, 0.185, 0.34, 22), m: at(0, 0.02, 0), color: 0x15161c },
    { g: new THREE.CylinderGeometry(0.19, 0.19, 0.07, 22, 1, true), m: at(0, -0.09, 0), color: 0xc22633 }, { g: new THREE.SphereGeometry(0.19, 14, 5, 0, 6.3, 0, 1.2).scale(1, 0.2, 1), m: at(0, 0.185, 0), color: SNOW },
  ]);
  const [a, b] = kind === 1 ? [0xc22633, 0xf6ecd8] : [0x1f7a4d, 0xf0a92e];
  return merge([
    { g: new THREE.SphereGeometry(0.255, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), m: at(0, -0.17, 0), color: a }, { g: new THREE.TorusGeometry(0.25, 0.045, 8, 26).rotateX(Math.PI / 2), m: at(0, -0.16, 0), color: b },
    { g: new THREE.IcosahedronGeometry(0.075, 2), m: at(0, 0.12, 0), color: b },
  ]);
}
const nose = () => new THREE.ConeGeometry(0.043, 0.3, 9).rotateX(Math.PI / 2);
/** A twiggy arm centred on its own middle, pointing along +x. */
function arm() {
  const c = 0x4a3222, rod = (len: number, r: number) => new THREE.CylinderGeometry(r * 0.6, r, len, 6).rotateZ(-Math.PI / 2);
  return merge([{ g: rod(0.66, 0.02), color: c }, { g: rod(0.2, 0.012), m: at(0.27, 0.07, 0, 0, 0, 0.8), color: c }, { g: rod(0.18, 0.012), m: at(0.3, -0.05, 0.02, 0, 0, -0.7), color: c }]);
}
/** A scarf come undone: a rippling ribbon. */
function ribbon() {
  const g = new THREE.PlaneGeometry(1.25, 0.15, 26, 1), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i); P.setZ(i, Math.sin(x * 7) * 0.09 + Math.sin(x * 3 + 1) * 0.12); P.setY(i, P.getY(i) + Math.sin(x * 4.2) * 0.07); }
  g.computeVertexNormals(); return g;
}
/** The scarf as worn, striped by colouring its vertices so a whole snowman is a single draw. */
function scarfRing([a, b]: [string, string]) {
  const g = new THREE.TorusGeometry(0.245, 0.062, 8, 48).rotateX(Math.PI / 2).scale(1, 1.15, 1).toNonIndexed(), P = g.attributes.position, col: number[] = [], A = new THREE.Color(a), B = new THREE.Color(b);
  for (let i = 0; i < P.count; i += 3) { const x = P.getX(i) + P.getX(i + 1) + P.getX(i + 2), z = P.getZ(i) + P.getZ(i + 1) + P.getZ(i + 2), c = Math.floor((Math.atan2(z, x) / 6.2832 + 0.5) * 16) % 2 ? A : B; for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
const LOOKS = 3, SCARVES: [string, string][] = [['#2b63c4', '#f3f6ff'], ['#c8283c', '#f6d9a0'], ['#1f7a4d', '#f6ecd8']];
const MAX = 1400;

/** Snowmen waiting on the course, and everything that happens when the sled meets one. */
export class Snowmen {
  readonly group = new THREE.Group();
  readonly sim: SnowBreak;
  readonly powder = new Burst(4200, false, 3.2);
  private looks: { body: THREE.BufferGeometry; loose: THREE.Material }[] = [];
  /** `rock` is how far a near miss has it swaying, in radians, and `tilt` which way. */
  private men: { root: THREE.Group; look: number; yaw: number; arms: THREE.Mesh[]; rock: number; age: number; tilt: number }[] = [];
  private pieces = CRACKS.map((c, v) => c.map((_, n) => fragment(v, n)));
  private lumps: THREE.InstancedMesh[] = []; private coal: THREE.InstancedMesh;
  private extras = new Map<number, Map<number, THREE.Mesh>>();
  private cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  private carrot = new THREE.MeshStandardMaterial({ color: 0xff7a1c, roughness: 0.6, emissive: 0x6a2400, emissiveIntensity: 0.5 });
  private snow = new THREE.MeshStandardMaterial({ color: SNOW, roughness: 0.88, emissive: 0x3a4d70, emissiveIntensity: 0.35 });
  private hats = [0, 1, 2].map(hat); private noseG = nose(); private armG = arm();
  private ribbonG = ribbon();
  private o = new THREE.Object3D(); private white = new THREE.Color(0.72, 0.82, 0.98); private used = [0, 0, 0]; private vary: Float32Array;

  constructor(private track: Track, ground: (x: number, z: number) => number) {
    this.sim = new SnowBreak(MAX, ground); const rnd = mulberry32(12); this.vary = Float32Array.from({ length: MAX }, () => 1.32 + rnd() * 0.42);
    for (let k = 0; k < LOOKS; k++) {
      const parts: Parameters<typeof merge>[0] = BALLS.map((b, i) => ({ g: ball(b.r, k * 7 + i * 3), m: at(0, b.y, 0), color: SNOW }));
      for (let i = 0; i < COALS; i++) { const [x, y, z] = coalAt(i); parts.push({ g: new THREE.IcosahedronGeometry(i < 2 ? 0.036 : i < 6 ? 0.022 : 0.034, 1), m: at(x, y, z), color: 0x101014 }); }
      parts.push({ g: ball(0.7, 40 + k, 18).scale(1, 0.18, 1), m: at(0, 0.02, 0), color: SNOW }); // drifted skirt
      const face = BALLS[2]; parts.push({ g: this.hats[k], m: at(0, face.y + 0.42, 0, 0, 0, 0.07) }, { g: this.noseG, m: at(0, face.y - 0.01, face.r + 0.12), color: 0xff7a1c }, { g: scarfRing(SCARVES[k]), m: at(0, face.y - 0.27, 0) });
      this.looks.push({ body: merge(parts), loose: new THREE.MeshStandardMaterial({ map: scarfTexture(SCARVES[k], 6), roughness: 0.95, side: THREE.DoubleSide }) });
    }
    for (let k = 0; k < 2; k++) { const m = new THREE.InstancedMesh(lump(50 + k), this.snow, MAX); m.castShadow = m.receiveShadow = true; this.lumps.push(m); }
    this.coal = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.036, 1), new THREE.MeshStandardMaterial({ color: 0x101014, roughness: 0.7 }), 90);
    for (const m of [...this.lumps, this.coal]) { m.frustumCulled = false; m.count = 0; this.group.add(m); }
    this.group.add(this.powder.points);
    this.sim.onPowder = (x, y, z, vx, vy, vz, n) => {
      for (let i = 0; i < n * 3; i++) { const r = Math.random; this.powder.emit(x + (r() - 0.5) * 0.2, y + (r() - 0.5) * 0.2, z + (r() - 0.5) * 0.2, vx * 0.75 + (r() - 0.5) * 2.4, vy * 0.7 + r() * 1.3, vz * 0.75 + (r() - 0.5) * 2.4, 0.05 + r() ** 2 * 0.2, 0.6 + r() * 1.1, this.white, 0.42, 2.2); }
    };
  }

  /** Stand a new set of snowmen on the course. */
  place(men: readonly Snowman[]) {
    this.clear(); for (const m of this.men) this.group.remove(m.root);
    this.men = men.map((m, i) => {
      const look = (i * 7 + Math.floor(m.s)) % LOOKS, root = new THREE.Group(), line = m.line ?? this.track, w = line.toWorld(m.s, m.lat), yaw = -line.heading(m.s) + m.turn, torso = BALLS[1];
      const add = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rz = 0, ry = 0) => { const e = new THREE.Mesh(g, mat); e.position.set(x, y, z); e.rotation.set(0, ry, rz); e.castShadow = true; root.add(e); return e; };
      add(this.looks[look].body, this.cloth, 0, 0, 0).receiveShadow = true;
      const arms = [-1, 1].map((sd) => add(this.armG, this.cloth, sd * (torso.r + 0.26), torso.y + 0.2, 0, sd * 0.5, sd < 0 ? Math.PI : 0));
      root.position.set(w.x, w.y, w.z); root.rotation.y = yaw; this.group.add(root); return { root, look, yaw, arms, rock: 0, age: 0, tilt: 0 };
    });
  }
  clear() { this.wipe(); this.sim.clear(); this.powder.clear(); for (const set of this.extras.values()) for (const m of set.values()) this.group.remove(m); this.extras.clear(); }
  private extra(i: number, kind: number, g: THREE.BufferGeometry, mat: THREE.Material) {
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; this.group.add(m); if (!this.extras.has(i)) this.extras.set(i, new Map()); this.extras.get(i)!.set(kind, m);
  }

  /** The sled has just slipped past: an arm goes flying and the snowman rocks. `side` is +1 if it stood to the right. */
  brush(i: number, side: number, right: THREE.Vector3, vel: THREE.Vector3) {
    const m = this.men[i]; if (!m?.root.visible) return; m.rock = 0.2; m.age = 0; m.tilt = Math.atan2(right.x * side, right.z * side) - m.yaw;
    // Whichever arm was reaching toward the sled.
    const c = Math.cos(m.yaw), s = Math.sin(m.yaw), k = (right.x * c - right.z * s) * side > 0 ? 0 : 1, arm = m.arms[k]; if (!arm.visible) return;
    arm.visible = false; arm.getWorldPosition(this.o.position); const at = this.o.position; this.sim.loose(at.x, at.y, at.z, 2 + k, i, vel.x * 0.35 + right.x * side * 1.5, 3.2, vel.z * 0.35 + right.z * side * 1.5); this.extra(i, 2 + k, this.armG, this.cloth);
    for (let n = 0; n < 40; n++) this.powder.emit(at.x + (Math.random() - 0.5) * 0.6, m.root.position.y + 0.3 + Math.random() * 1.7, at.z + (Math.random() - 0.5) * 0.6, vel.x * 0.25 * Math.random(), Math.random(), vel.z * 0.25 * Math.random(), 0.04 + Math.random() * 0.1, 0.6 + Math.random() * 0.8, this.white, 0.4, 3);
  }

  /** The sled has just reached snowman `i`. */
  burst(i: number, vel: THREE.Vector3, blow: Blow) {
    const m = this.men[i]; if (!m?.root.visible) return; m.root.visible = false; const o = m.root.position, gone = m.arms.map((a) => !a.visible);
    this.sim.shatter(o.x, o.y, o.z, m.yaw, i, blow, gone);
    for (let k = 0; k < 90 + 170 * blow.bite; k++) {
      const b = BALLS[k % 5 < 3 ? 0 : 1], a = Math.random() * 6.28, r = b.r * Math.sqrt(Math.random()), out = 1 + Math.random() * 3.2, f = Math.random() ** 1.5 * 0.8;
      this.powder.emit(o.x + Math.cos(a) * r, o.y + b.y + (Math.random() - 0.5) * b.r * 1.6, o.z + Math.sin(a) * r, Math.cos(a) * out + vel.x * f, 0.6 + Math.random() * 3.4, Math.sin(a) * out + vel.z * f, 0.05 + Math.random() ** 2 * 0.3, 0.7 + Math.random() * 1.3, this.white, 0.4, 3);
    }
    const v = i % CRACKS.length;
    this.extra(i, 0, this.hats[m.look], this.cloth); this.extra(i, 1, this.noseG, this.carrot); this.extra(i, 4, this.ribbonG, this.looks[m.look].loose);
    gone.forEach((g, k) => { if (!g) this.extra(i, 2 + k, this.armG, this.cloth); });
    this.pieces[v].forEach((g, n) => { if (this.sim.has(i, FRAG + v * 16 + n)) this.extra(i, FRAG + v * 16 + n, g, this.snow); });
  }

  /** Substeps slide the sled from where it was to where it is, so nothing is skipped over at speed. */
  update(dt: number, sled: THREE.Object3D, vel: THREE.Vector3, dogs: readonly THREE.Vector4[], cam: THREE.Vector3) {
    this.powder.update(dt); if (dt <= 0) return;
    // Those too far off to make out are taken out of the scene altogether.
    for (const m of this.men) { const away = m.root.position.distanceToSquared(cam) > 290 ** 2; if (away !== !m.root.parent) { if (away) this.group.remove(m.root); else this.group.add(m.root); } }
    for (const m of this.men) m.root.position.distanceToSquared(cam) > 110 ** 2 ? m.root.traverse((e) => { e.castShadow = false; }) : m.root.children[0].castShadow || m.root.traverse((e) => { e.castShadow = true; });
    for (const m of this.men) if (m.rock) {
      m.age += dt; const a = m.rock * Math.exp(-m.age * 2.6) * Math.sin(m.age * 11), q = m.root; q.rotation.set(Math.cos(m.tilt) * a, m.yaw, -Math.sin(m.tilt) * a, 'YXZ'); if (m.age > 2.2) m.rock = 0;
    }
    const s = this.sim; if (!s.moving && !this.dirty) return; this.dirty = s.moving > 0;
    const e = sled.matrixWorld.elements, n = Math.max(1, Math.round(dt * 120)), h = dt / n;
    for (let k = 1; k <= n; k++) {
      const b = (n - k) * h, ram: Ram = {
        x: e[12] - vel.x * b, y: e[13] - vel.y * b, z: e[14] - vel.z * b, right: [e[0], e[1], e[2]], up: [e[4], e[5], e[6]], back: [e[8], e[9], e[10]], v: [vel.x, vel.y, vel.z],
        balls: dogs.map((d) => ({ x: d.x - vel.x * b, y: d.y - vel.y * b, z: d.z - vel.z * b, w: d.w })),
      };
      s.step(h, ram);
    }
    this.draw(cam);
  }
  private dirty = false;
  private draw(cam: THREE.Vector3) {
    const s = this.sim, o = this.o; let coals = 0; this.used[0] = this.used[1] = 0;
    for (let i = 0; i < s.max; i++) {
      const live = s.state[i] > 0, k = s.kind[i], j = i * 3; if (!live && k < 0) continue;
      o.position.set(s.p[j], s.p[j + 1], s.p[j + 2]); o.quaternion.set(s.q[i * 4], s.q[i * 4 + 1], s.q[i * 4 + 2], s.q[i * 4 + 3]);
      const near = smoothstep(0.7, 1.7, o.position.distanceTo(cam)); // never fill the lens
      if (k < 0) { o.scale.setScalar(s.r[i] * this.vary[i] * near); o.updateMatrix(); this.lumps[i % 2].setMatrixAt(this.used[i % 2]++, o.matrix); }
      else if (k >= 5 && k < FRAG) { if (live && coals < 90) { o.scale.setScalar(near); o.updateMatrix(); this.coal.setMatrixAt(coals++, o.matrix); } }
      else { const m = this.extras.get(s.owner[i])?.get(k); if (m) { m.visible = live; m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.setScalar(Math.max(0.001, near)); } }
    }
    this.lumps.forEach((m, i) => { m.count = this.used[i]; m.instanceMatrix.needsUpdate = true; }); this.coal.count = coals; this.coal.instanceMatrix.needsUpdate = true;
  }
  private wipe() { for (const m of [...this.lumps, this.coal]) m.count = 0; }
}
