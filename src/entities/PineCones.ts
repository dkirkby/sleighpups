import * as THREE from 'three';
import { RAMPS, TRACK } from '../config';
import type { SledPhysics } from '../physics/SledPhysics';
import type { Line } from '../track/Line';
import { Instancer } from '../track/instancing';
import type { Track } from '../track/TrackSpline';
import { mulberry32, noise2 } from '../utils';

/** How stout a cone is at `t` of its length, from the stalk (0) to the tip (1). */
const girth = (t: number) => 0.33 * Math.sin(Math.PI * (0.1 + 0.86 * t) ** 0.72) ** 0.8;

/** A pine cone one unit long: woody scales set round a core at the golden angle, as real ones grow, opening toward the stalk. */
export function coneGeometry(scales = 84) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const tri = (p: THREE.Vector3[], c: number[][]) => {
    n.crossVectors(a.subVectors(p[1], p[0]), b.subVectors(p[2], p[0])).normalize();
    p.forEach((q, i) => { idx.push(pos.length / 3); pos.push(q.x, q.y, q.z); nor.push(n.x, n.y, n.z); col.push(...c[i]); });
  };
  const deep = [0.045, 0.022, 0.012], wood = [0.24, 0.12, 0.055], edge = [0.62, 0.38, 0.2], knob = [0.4, 0.22, 0.11];
  for (let i = 0; i < scales; i++) {
    const t = (i + 0.5) / scales, az = i * 2.39996, R = girth(t), open = 0.95 - 0.75 * t, w = R * 0.42 + 0.018, y = t - 0.5;
    const at = (out: number, side: number, up: number) => new THREE.Vector3(Math.cos(az) * out - Math.sin(az) * side, y + up, Math.sin(az) * out + Math.cos(az) * side);
    // Each scale reaches out and up from the core, and ends in a thick blunt lip.
    const root = at(R * 0.25, 0, -0.03), l = at(R * 0.8, -w, 0.035 / open * 0.6), r = at(R * 0.8, w, 0.035 / open * 0.6), tip = at(R * 1.06, 0, 0.06 / (0.5 + open * 0.5)), lip = at(R * 1.0, 0, 0.012);
    tri([root, l, tip], [deep, wood, edge]); tri([root, tip, r], [deep, edge, wood]); tri([l, lip, tip], [wood, knob, edge]); tri([tip, lip, r], [edge, knob, wood]);
  }
  const g = new THREE.BufferGeometry(), f = (v: number[]) => new THREE.Float32BufferAttribute(v, 3);
  g.setAttribute('position', f(pos)); g.setAttribute('normal', f(nor)); g.setAttribute('color', f(col)); g.setIndex(idx); return g;
}

function coneMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => { // a dusting of snow on whatever faces the sky
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUp; varying vec3 vIn;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvUp = normalize(mat3(instanceMatrix) * normalize(position + vec3(0.0001))).y; vIn = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp; varying vec3 vIn;').replace('#include <color_fragment>', '#include <color_fragment>\nfloat snow = smoothstep(0.45, 0.8, vUp + 0.22 * sin(vIn.x * 31.0) * sin(vIn.y * 23.0 + vIn.z * 29.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.87, 0.97), snow * 0.85);');
  };
  return m;
}

interface Cone { line: Line; s: number; lat: number; size: number; mesh: THREE.InstancedMesh; slot: number; rest: THREE.Matrix4; at: THREE.Vector3; turn: THREE.Quaternion }
interface Loose { c: Cone; p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; axis: THREE.Vector3; spin: number; t: number }

/** Cones dropped by the pines, lying about on and beside every way down. The sled sends them flying and never feels it. */
export class PineCones {
  private cones: Cone[] = []; private loose: Loose[] = []; private chunks: { mesh: THREE.InstancedMesh; s: number }[] = [];
  onKick = (_at: THREE.Vector3, _hard: number) => {};

  constructor(track: Track, scene: THREE.Object3D, private snowAt: (x: number, z: number) => number) {
    const rnd = mulberry32(1225), inst = new Instancer(coneGeometry(), coneMaterial(), { cast: true, receive: true, chunk: 55 }), q = new THREE.Quaternion(), e = new THREE.Euler(), made: Omit<Cone, 'mesh' | 'slot'>[] = [];
    const drop = (line: Line, s: number, lat: number) => {
      const w = line.toWorld(s, lat, 0), y = Math.abs(lat) < line.halfWidth(s) ? line.surface(s, lat) : track.terrain(w.x, w.z).y, size = 0.17 + rnd() ** 1.6 * 0.15;
      // Most lie on their sides, half settled into the snow.
      q.setFromEuler(e.set(Math.PI / 2 + (rnd() - 0.5) * 0.7, rnd() * 6.283, rnd() * 6.283, 'YXZ'));
      const at = new THREE.Vector3(w.x, y + size * (0.1 + rnd() * 0.14), w.z), rest = new THREE.Matrix4().compose(at, q, new THREE.Vector3(size, size, size)), tint = 0.8 + rnd() * 0.5;
      made.push({ line, s, lat, size, rest, at, turn: q.clone() }); inst.add(line.progress(s), rest, new THREE.Color(tint, tint * (0.94 + rnd() * 0.08), tint * 0.95));
    };
    const spill = (line: Line, s: number, lat: number, reach: number) => { for (let n = 1 + Math.floor(rnd() ** 2 * 5); n > 0; n--) drop(line, s + (rnd() - 0.5) * 3.2, lat + (rnd() - 0.5) * reach); };
    // They fall thickest where the woods stand close, and a few roll out onto the piste.
    for (let s = 25; s < TRACK.length - 25; s += 3.5 + rnd() * 5) {
      const side = rnd() < 0.5 ? -1 : 1; if (RAMPS.some((r) => s > r.s - 4 && s < r.s + r.len + 4)) continue;
      if (noise2(s * 0.031, side * 7) < -0.45) continue;
      spill(track, s, side * (rnd() < 0.55 ? 1 + rnd() * 6 : 7.4 + rnd() * 4.6), 1.6);
    }
    for (const r of track.sides) for (let s = 60; s < r.length - 60; s += (r.kind === 'pines' ? 3 : 11) + rnd() * 6) spill(r, s, (rnd() - 0.5) * 2 * (r.halfWidth(s) + (r.kind === 'pines' ? 1.4 : -0.4)), 1.4);
    const { where, meshes } = inst.build(scene); this.cones = made.map((m, i) => ({ ...m, ...where[i] })).sort((a, b) => a.s - b.s);
    this.chunks = meshes; for (const { mesh } of meshes) mesh.boundingSphere!.radius += 25; // room to be knocked about in
  }
  get count() { return this.cones.length; }
  reset() { for (const l of this.loose) this.put(l.c, l.c.rest); this.loose = []; }
  private put(c: Cone, m: THREE.Matrix4) { c.mesh.setMatrixAt(c.slot, m); c.mesh.instanceMatrix.needsUpdate = true; }

  private m = new THREE.Matrix4(); private k = new THREE.Vector3(); private dq = new THREE.Quaternion();
  /** `flow` is the sled's velocity. */
  update(dt: number, p: SledPhysics, flow: THREE.Vector3) {
    for (const c of this.chunks) c.mesh.visible = Math.abs(c.s - p.progress - 30) < 105;
    if (p.v > 2 && p.y - p.line.surface(p.s, p.lat) < 0.25) for (const c of this.cones) {
      if (c.line !== p.line || c.s < p.s - 1.2 || Math.abs(c.lat - p.lat) > 0.68) continue; if (c.s > p.s + 1.3) break;
      if (this.loose.some((l) => l.c === c)) continue;
      const side = Math.sign(c.lat - p.lat) || 1, th = p.line.heading(p.s), out = side * (1 + Math.random() * 3), v = flow.clone().multiplyScalar(0.55 + Math.random() * 0.6);
      v.x += Math.cos(th) * out; v.z += Math.sin(th) * out; v.y += 1.6 + Math.random() * 0.13 * p.v;
      this.loose.push({ c, p: c.at.clone(), v, q: c.turn.clone(), axis: new THREE.Vector3().randomDirection(), spin: 8 + Math.random() * 22, t: 0 }); this.onKick(c.at, Math.min(1, p.v / 22));
    }
    for (const l of this.loose) {
      if (l.t < 0) continue; l.t += dt; l.v.y -= 9.8 * dt; l.p.addScaledVector(l.v, dt);
      const y = this.snowAt(l.p.x, l.p.z) + l.c.size * 0.2;
      // Soft snow takes most of the bounce.
      if (l.p.y < y) { l.p.y = y; const hit = l.v.y < -1.6; l.v.y = hit ? -l.v.y * 0.24 : 0; const drag = hit ? 0.5 : Math.exp(-dt * 7); l.v.x *= drag; l.v.z *= drag; l.spin *= drag; }
      const done = (l.p.y <= y && l.v.lengthSq() < 0.15) || l.t > 5; if (done) l.p.y = y;
      l.q.premultiply(this.dq.setFromAxisAngle(l.axis, l.spin * dt)); this.put(l.c, this.m.compose(l.p, l.q, this.k.setScalar(l.c.size)));
      if (done) l.t = -1; // come to rest
    }
  }
}
