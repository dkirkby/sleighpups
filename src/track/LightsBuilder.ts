import * as THREE from 'three';
import { CHALLENGE, COLORS, TRACK } from '../config';
import { damp, mulberry32, noise2, smoothstep, Spring } from '../utils';
import { between, Instancer, merge, xform } from './instancing';
import type { Track } from './TrackSpline';

const ARCH_R = CHALLENGE.hoop.r, LEG = CHALLENGE.hoop.leg;
/** A hoop still rocking from a blow: leaning downhill, leaning over sideways, and twisting. */
interface Rock { fore: Spring; over: Spring; twist: Spring; t: number }

/** Emissive fairy-light bulb material. Per-instance colour carries both hue and brightness. */
export function bulbMaterial() { return new THREE.MeshBasicMaterial({ color: 0xffffff }); }

export const darkWood = () => new THREE.MeshStandardMaterial({ color: 0x5f4028, roughness: 0.9 });

export class Lights {
  private arch: { mesh: THREE.InstancedMesh; slot: number }[][] = [];
  /** The wooden frame of each hoop, how it stands, and how each of its bulbs does. */
  private frames: { mesh: THREE.InstancedMesh; slot: number }[] = []; private stand: THREE.Matrix4[] = []; private bulbAt: THREE.Matrix4[][] = [];
  private rocking = new Map<number, Rock>();
  private level: Float32Array;
  private want: Float32Array;
  private dim: Float32Array;
  private lamps: THREE.PointLight[] = [];
  private flash = 0;
  private c = new THREE.Color();

  constructor(private track: Track, scene: THREE.Object3D) {
    this.level = new Float32Array(track.arches.length).fill(1);
    this.want = new Float32Array(track.arches.length).fill(1);
    this.dim = new Float32Array(track.arches.length).fill(1);
    this.buildArches(scene);
    this.buildFences(scene);
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xffb050, 26, 19, 1.7);
      scene.add(l); this.lamps.push(l);
    }
  }

  private buildArches(scene: THREE.Object3D) {
    const track = this.track;
    const curve = new THREE.CurvePath<THREE.Vector3>();
    curve.add(new THREE.LineCurve3(new THREE.Vector3(-ARCH_R, -0.7, 0), new THREE.Vector3(-ARCH_R, LEG, 0)));
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const a = Math.PI - (i / 24) * Math.PI;
      pts.push(new THREE.Vector3(Math.cos(a) * ARCH_R, LEG + Math.sin(a) * ARCH_R, 0));
    }
    curve.add(new THREE.CatmullRomCurve3(pts));
    curve.add(new THREE.LineCurve3(new THREE.Vector3(ARCH_R, LEG, 0), new THREE.Vector3(ARCH_R, -0.7, 0)));
    const frame = new Instancer(new THREE.TubeGeometry(curve, 60, 0.09, 7), darkWood(), { cast: true });
    const bulbGeo = new THREE.SphereGeometry(0.082, 7, 5);
    const bulbs = new Instancer(bulbGeo, bulbMaterial(), { steps: [{ at: 70, geo: new THREE.OctahedronGeometry(0.09) }] });
    const N = 62, owner: number[] = [];
    const base = new THREE.Matrix4(), p = new THREE.Vector3();
    track.arches.forEach((a, k) => {
      const w = track.toWorld(a.s, a.lat, track.surface(a.s, a.lat) - track.rampHeight(a.s, a.lat));
      base.copy(xform(w.x, w.y, w.z, -track.heading(a.s)));
      frame.add(a.s, base); this.stand.push(base.clone()); this.bulbAt.push([]); const back = base.clone().invert();
      for (let i = 0; i < N; i++) {
        curve.getPointAt(0.06 + (0.88 * i) / (N - 1), p);
        const wrap = i * 1.25;
        const len = Math.max(0.001, Math.hypot(p.x, p.y - LEG));
        const nx = p.y > LEG ? p.x / len : Math.sign(p.x), ny = p.y > LEG ? (p.y - LEG) / len : 0;
        p.x += nx * Math.cos(wrap) * 0.14; p.y += ny * Math.cos(wrap) * 0.14; p.z += Math.sin(wrap) * 0.14;
        p.applyMatrix4(base);
        const at = xform(p.x, p.y, p.z); bulbs.add(a.s, at, new THREE.Color(1, 1, 1)); this.bulbAt[k].push(back.clone().multiply(at));
        owner.push(k);
      }
    });
    this.frames = frame.build(scene).where;
    const { where } = bulbs.build(scene);
    this.arch = track.arches.map(() => []);
    where.forEach((w, i) => this.arch[owner[i]].push(w));
    track.arches.forEach((_, k) => this.paint(k));
  }

  private paint(k: number) {
    const l = this.level[k] * this.dim[k];
    this.arch[k].forEach(({ mesh, slot }, i) => {
      const loose = this.rocking.get(k), tw = (0.75 + 0.25 * Math.sin(i * 2.4)) * (loose ? 1 - 0.8 * Math.max(0, 1 - loose.t) * (Math.sin(loose.t * 47 + i * 5.1) > 0.1 ? 1 : 0) : 1); // the wiring flickers after a blow
      this.c.setRGB(2.5 * l * tw, 1.42 * l * tw, 0.52 * l * tw);
      mesh.setColorAt(slot, this.c);
      mesh.instanceColor!.needsUpdate = true;
    });
  }

  private buildFences(scene: THREE.Object3D) {
    const { track } = this, rnd = mulberry32(77);
    const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
    // Post with its own snow cap, base at the origin.
    const post = merge([
      { g: new THREE.BoxGeometry(0.24, 1.75, 0.24), m: new THREE.Matrix4().makeTranslation(0, 0.37, 0), color: 0x8a5c38 },
      { g: new THREE.SphereGeometry(0.19, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), m: new THREE.Matrix4().makeScale(1, 0.75, 1).setPosition(0, 1.23, 0), color: 0xeef4ff },
    ]);
    const rail = merge([
      { g: new THREE.BoxGeometry(1, 1, 1), color: 0x96683f },
      { g: new THREE.BoxGeometry(1.5, 0.5, 1), m: new THREE.Matrix4().makeTranslation(0, 0.7, 0), color: 0xeef4ff },
    ]);
    const posts = new Instancer(post, wood, { cast: true, receive: true });
    const rails = new Instancer(rail, wood, { cast: true, receive: true });
    const bulbs = new Instancer(new THREE.SphereGeometry(0.075, 6, 5).scale(1, 1.35, 1), bulbMaterial(), { chunk: 80, steps: [{ at: 60, geo: new THREE.OctahedronGeometry(0.085).scale(1, 1.3, 1) }] });
    const wires: number[] = [];
    const palette = COLORS.bulbs.map((h) => new THREE.Color(h));
    const step = 4;
    for (const side of [-1, 1]) {
      let prev: { x: number; y: number; z: number } | null = null;
      let ci = 0;
      for (let s = -40; s <= TRACK.length - 20; s += step) {
        // Leave natural gaps on straights; always fence the outside of a bend.
        const outside = Math.abs(track.curvature(s)) > 0.004 && Math.sign(track.curvature(s)) === -side;
        const turning = track.sides.find((r) => r.side === side && s > r.spec.from - 95 && s < r.spec.from + 150);
        if (!outside && !turning && noise2(s * 0.017, side * 5 + 40) < -0.28) { prev = null; continue; }
        const w = track.toWorld(s, side * TRACK.fenceLat);
        // Around a turning the fence is whole but for the gap where the old tracks run through it.
        if (turning ? turning.gap(s) : track.sides.some((r) => { const q = r.project(w.x, w.z); return Math.abs(q.lat) < r.halfWidth(q.s) + 0.9 && q.s > -9 && q.s < r.length + 20; })) { prev = null; continue; }
        posts.add(s, xform(w.x, w.y, w.z, -track.heading(s) + (rnd() - 0.5) * 0.12, 1, 0.94 + rnd() * 0.14, 1, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06));
        if (prev) {
          for (const h of [0.95, 0.5]) rails.add(s - step / 2, between({ ...prev, y: prev.y + h + (rnd() - 0.5) * 0.05 }, { ...w, y: w.y + h + (rnd() - 0.5) * 0.05 }, 0.09, 0.16));
          const inset = -side * 0.17, th = track.heading(s), ox = Math.cos(th) * inset, oz = Math.sin(th) * inset;
          let px = 0, py = 0, pz = 0;
          for (let i = 0; i <= 8; i++) {
            const t = i / 8, sag = 4 * t * (1 - t) * 0.34;
            const x = prev.x + (w.x - prev.x) * t + ox, y = prev.y + (w.y - prev.y) * t + 0.98 - sag, z = prev.z + (w.z - prev.z) * t + oz;
            if (i) wires.push(px, py, pz, x, y, z);
            px = x; py = y; pz = z;
            if (i % 2) {
              const c = palette[ci++ % palette.length];
              bulbs.add(s, xform(x, y - 0.1, z), new THREE.Color(c.r * 2.1, c.g * 2.1, c.b * 2.1));
            }
          }
        }
        prev = w;
      }
    }
    posts.build(scene); rails.build(scene); bulbs.build(scene);
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1d2a22 })));
  }

  reset() { this.want.fill(1); this.flash = 0; for (const [k, r] of this.rocking) { r.fore.reset(); r.over.reset(); r.twist.reset(); this.pose(k, r); } this.rocking.clear(); }
  /** Something ran into one `leg` of hoop `k`, shoving it to the `side`. `hard` runs from 0 to 1. */
  strike(k: number, leg: number, side: number, hard: number) {
    let r = this.rocking.get(k); if (!r) this.rocking.set(k, r = { fore: new Spring(95, 0.13), over: new Spring(120, 0.13), twist: new Spring(150, 0.12), t: 0 });
    const v = 0.9 + 2.3 * hard; r.t = 0; r.fore.v -= v; r.over.v -= side * v * 0.7; r.twist.v += leg * v * 1.3;
  }
  private turn = new THREE.Matrix4(); private lean = new THREE.Euler();
  private pose(k: number, r: Rock) {
    this.turn.makeRotationFromEuler(this.lean.set(r.fore.x, r.twist.x, r.over.x, 'YXZ')).premultiply(this.stand[k]); const { mesh, slot } = this.frames[k], m = new THREE.Matrix4();
    mesh.setMatrixAt(slot, this.turn); mesh.instanceMatrix.needsUpdate = true;
    this.arch[k].forEach((b, i) => { b.mesh.setMatrixAt(b.slot, m.multiplyMatrices(this.turn, this.bulbAt[k][i])); b.mesh.instanceMatrix.needsUpdate = true; });
  }
  private rock(dt: number) {
    for (const [k, r] of this.rocking) {
      r.t += dt; const n = Math.max(1, Math.ceil(dt * 120)); for (let i = 0; i < n; i++) { r.fore.step(0, dt / n); r.over.step(0, dt / n); r.twist.step(0, dt / n); }
      if (r.t > 5) { r.fore.reset(); r.over.reset(); r.twist.reset(); this.rocking.delete(k); }
      this.pose(k, r); this.paint(k);
    }
  }
  collect(k: number) { this.want[k] = 2.1; this.level[k] = 4.5; this.flash = 1; }

  update(s: number, dt: number) {
    const { arches } = this.track;
    this.flash = Math.max(0, this.flash - dt * 2); this.rock(dt);
    let next = arches.findIndex((a) => a.s > s - 5);
    if (next < 0) next = arches.length - 1;
    this.lamps.forEach((l, i) => {
      const k = Math.min(arches.length - 1, next + i), a = arches[k];
      const w = this.track.toWorld(a.s, a.lat);
      l.position.set(w.x, w.y + 2.5, w.z);
      l.intensity = 9 * this.level[k] * this.dim[k];
    });
    for (let k = 0; k < arches.length; k++) {
      // The chase camera brushes past each arch just behind the sled: dim it by then so it cannot dazzle.
      const dim = 1 - 0.86 * smoothstep(0.8, 3.8, s - arches[k].s), turned = Math.abs(dim - this.dim[k]) > 0.004; this.dim[k] = dim;
      if (turned || Math.abs(this.level[k] - this.want[k]) > 0.01) {
        this.level[k] = damp(this.level[k], this.want[k], 3.2, dt);
        this.paint(k);
      }
    }
  }
}
