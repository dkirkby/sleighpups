import * as THREE from 'three';
import { TRACK } from '../config';
import type { Quality } from '../quality';
import type { Track } from '../track/TrackSpline';
import { merge } from '../track/instancing';
import { clamp, damp, mulberry32 } from '../utils';
import { Coat, furMaterial, furMesh, FurUniforms, sculpt } from './fur';
import { Rel, soar, SWOOPS, swoop, swoopTime } from './owlPaths';

function featherTexture() {
  const el = document.createElement('canvas'); el.width = 128; el.height = 32;
  const g = el.getContext('2d')!, rnd = mulberry32(8);
  const base = g.createLinearGradient(0, 0, 128, 0); base.addColorStop(0, '#e0b57c'); base.addColorStop(1, '#b58751');
  g.fillStyle = base; g.fillRect(0, 0, 128, 32);
  g.fillStyle = '#5a3c20'; for (let x = 12; x < 128; x += 21) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 9, 0); g.lineTo(x + 5, 16); g.lineTo(x + 9, 32); g.lineTo(x, 32); g.lineTo(x - 4, 16); g.fill(); }
  g.fillStyle = 'rgba(245,225,190,.35)'; for (let i = 0; i < 260; i++) g.fillRect(rnd() * 128, rnd() * 32, 2, 1);
  g.fillStyle = '#e8cfa4'; g.fillRect(0, 15, 128, 1.5);
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** One feather lying along +x from the origin, softly rounded and slightly cupped. */
function feather(len: number, w: number) {
  const n = 7, pos: number[] = [], uv: number[] = [], idx: number[] = [], nor: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, half = (w / 2) * Math.sqrt(Math.max(0.02, 1 - ((u - 0.55) / (u > 0.55 ? 0.46 : 0.95)) ** 2));
    for (const s of [-1, 0, 1]) { pos.push(u * len, -u * u * len * 0.05 - Math.abs(s) * w * 0.07, s * half); uv.push(u, 0.5 + s * 0.5); nor.push(0, 0.97, s * 0.24); }
    if (i < n) for (const k of [0, 1]) { const a = i * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
const put = (x: number, y: number, z: number, yaw: number, roll = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(roll, yaw, 0, 'YXZ')).setPosition(x, y, z);

const COAT: Coat = { root: 0x7a4f2a, tip: 0xf0cb96, rim: 0xc9d4e8, rimPower: 0.14, curl: 9, sway: 0.7, glow: 0.3 };
const INNER = 0.31;

/** A great horned owl: ear tufts, white bib, big yellow eyes, broad barred wings that fold at the wrist. */
class Owl {
  readonly root = new THREE.Group();
  private head = new THREE.Group(); private tail = new THREE.Group();
  private arms: { shoulder: THREE.Group; wrist: THREE.Group }[] = [];
  private lids: THREE.Object3D[] = [];
  private flap = Math.random() * 6; private effort = 1; private blink = 2;
  readonly pos = new THREE.Vector3(); private vel = new THREE.Vector3(0, 0, -15); private yaw = 0; private bank = 0; private pitch = 0;
  rel: Rel = { ahead: 60, right: 0, up: 22 };
  fresh = true;

  constructor(shells: number, fur: { base: THREE.Material; shell: THREE.Material }, plumage: THREE.Material) {
    const body = sculpt([
      { a: [0, -0.01, -0.14], b: [0, -0.03, 0.14], ra: 0.125, rb: 0.1 }, { a: [0, -0.03, 0.14], b: [0, -0.01, 0.3], ra: 0.095, rb: 0.045 },
      { a: [0, -0.075, -0.2], ra: 0.075, tint: 0.9, fur: 0.024 }, // white bib
      { a: [0.055, -0.1, 0.17], ra: 0.04, tint: 0.3 }, { a: [-0.055, -0.1, 0.17], ra: 0.04, tint: 0.3 }, // tucked feet
    ], { fur: 0.02, blend: 0.05, cell: 0.02 });
    // Barred belly, mottled back.
    const P = body.attributes.position, T = body.attributes.aTint;
    if (!body.userData.barred) { body.userData.barred = true; for (let i = 0; i < P.count; i++) T.setX(i, T.getX(i) + Math.sin(P.getZ(i) * 62) * (P.getY(i) < -0.05 ? 0.34 : 0.16)); }
    this.root.add(furMesh(body, fur, shells));

    this.head.position.set(0, 0.045, -0.235);
    this.head.add(furMesh(sculpt([
      { a: [0, 0.03, 0], ra: 0.115 }, { a: [0.045, 0.02, -0.055], ra: 0.075, tint: 0.3, fur: 0.007 }, { a: [-0.045, 0.02, -0.055], ra: 0.075, tint: 0.3, fur: 0.007 },
      { a: [0.066, 0.11, -0.02], b: [0.112, 0.225, 0.0], ra: 0.032, rb: 0.009, tint: -0.25, fur: 0.02 }, { a: [-0.066, 0.11, -0.02], b: [-0.112, 0.225, 0.0], ra: 0.032, rb: 0.009, tint: -0.25, fur: 0.02 },
    ], { fur: 0.017, blend: 0.03, cell: 0.0155 }), fur, shells));
    const disc = new THREE.MeshStandardMaterial({ color: 0xd9964f, roughness: 0.95, emissive: 0x5a3414, emissiveIntensity: 0.5 }), rim = new THREE.MeshStandardMaterial({ color: 0x24170d, roughness: 0.95 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc21a, roughness: 0.12, emissive: 0xd98a00, emissiveIntensity: 0.75 }), black = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.08 });
    for (const s of [-1, 1]) {
      const e = new THREE.Group(); e.position.set(s * 0.053, 0.034, -0.134); e.rotation.y = -s * 0.32;
      const ring = new THREE.Mesh(new THREE.CircleGeometry(0.066, 24).rotateY(Math.PI), rim), d = new THREE.Mesh(new THREE.CircleGeometry(0.057, 24).rotateY(Math.PI), disc);
      ring.position.z = -0.006; d.position.z = -0.009;
      const eye = new THREE.Group(); eye.position.z = -0.008;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.033, 18, 12), gold); ball.scale.z = 0.34;
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0185, 14, 9), black); pupil.position.z = -0.0075; pupil.scale.z = 0.35;
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff })); glint.position.set(0.008, 0.009, -0.0135);
      eye.add(ball, pupil, glint); e.add(ring, d, eye); this.head.add(e); this.lids.push(eye);
    }
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.05, 7), new THREE.MeshStandardMaterial({ color: 0x2b2a2c, roughness: 0.4 })); beak.rotation.x = Math.PI * 0.86; beak.position.set(0, 0.0, -0.158); this.head.add(beak);
    this.root.add(this.head);

    // Right wing; the left is its mirror image. Rear edge is +z, wingtip +x.
    const inner: Parameters<typeof merge>[0] = [], outer: Parameters<typeof merge>[0] = [];
    for (let i = 0; i < 7; i++) inner.push({ g: feather(0.29 - Math.abs(i - 3) * 0.008, 0.088), m: put(0.03 + i * 0.046, -0.004 * i, -0.03, -Math.PI / 2 + 0.1 - i * 0.012) });
    for (let i = 0; i < 9; i++) inner.push({ g: feather(0.15, 0.07), m: put(0.0 + i * 0.038, 0.02, -0.07, -Math.PI / 2 + 0.16) });
    for (let i = 0; i < 9; i++) { const f = i / 8; outer.push({ g: feather(0.31 + Math.sin(f * 2.4) * 0.14, 0.082), m: put(0.015 * (1 - f), 0.004 * f, -0.075 + 0.05 * (1 - f), -Math.PI / 2 + 0.08 + f * 1.5) }); }
    for (let i = 0; i < 6; i++) { const f = i / 5; outer.push({ g: feather(0.17, 0.066), m: put(0, 0.018, -0.08, -Math.PI / 2 + 0.2 + f * 1.3) }); }
    const gi = merge(inner), go = merge(outer), arm = new THREE.CapsuleGeometry(0.03, INNER, 4, 8).rotateZ(Math.PI / 2).translate(INNER / 2, 0.005, -0.07).scale(1, 0.8, 1);
    for (const s of [1, -1]) {
      const shoulder = new THREE.Group(), wrist = new THREE.Group(); shoulder.position.set(s * 0.075, 0.045, -0.06); shoulder.scale.x = s; wrist.position.x = INNER;
      for (const [g, p] of [[gi, shoulder], [go, wrist], [arm, shoulder]] as [THREE.BufferGeometry, THREE.Group][]) { const m = new THREE.Mesh(g, plumage); m.castShadow = true; p.add(m); }
      shoulder.add(wrist); this.root.add(shoulder); this.arms.push({ shoulder, wrist });
    }
    const fan: Parameters<typeof merge>[0] = []; for (let i = 0; i < 7; i++) fan.push({ g: feather(0.27, 0.075), m: put(0, 0.003 * (3 - Math.abs(i - 3)), 0, -Math.PI / 2 + (i - 3) * 0.17) });
    const t = new THREE.Mesh(merge(fan), plumage); t.castShadow = true; this.tail.position.set(0, 0, 0.26); this.tail.add(t); this.root.add(this.tail);
    this.root.scale.setScalar(1.5);
  }

  fly(track: Track, sled: { s: number; lat: number; y: number }, want: Rel, look: THREE.Vector3, dt: number) {
    const ease = this.fresh ? 1 : 1 - Math.exp(-dt * 3.4), r = this.rel;
    r.ahead += (want.ahead - r.ahead) * ease; r.right += (want.right - r.right) * ease; r.up += (want.up - r.up) * ease;
    // Close in, hold station with the sled itself, jumps and all; far out, follow the valley.
    const near = clamp(1 - Math.abs(r.ahead) / 34, 0, 1), s = sled.s + r.ahead, lat = r.right + sled.lat * near;
    const w = track.toWorld(s, lat, 0), snow = track.terrain(w.x, w.z).y, hop = Math.max(0, sled.y - track.surface(sled.s, sled.lat));
    const x = w.x, y = snow + r.up + hop * near * 0.7, z = w.z;
    if (this.fresh) { this.pos.set(x, y, z); this.fresh = false; }
    const vx = (x - this.pos.x) / dt, vy = (y - this.pos.y) / dt, vz = (z - this.pos.z) / dt, k = 1 - Math.exp(-dt * 6);
    this.pos.set(x, y, z);
    this.vel.x += (vx - this.vel.x) * k; this.vel.y += (vy - this.vel.y) * k; this.vel.z += (vz - this.vel.z) * k;
    const flat = Math.hypot(this.vel.x, this.vel.z), was = this.yaw;
    let dy = Math.atan2(-this.vel.x, -this.vel.z) - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.yaw += dy * (1 - Math.exp(-dt * 5));
    const turn = dt > 0 ? (this.yaw - was) / dt : 0;
    this.bank = damp(this.bank, clamp(turn * 0.95, -0.95, 0.95), 4, dt); this.pitch = damp(this.pitch, clamp(Math.atan2(this.vel.y, flat + 3) * 0.75, -0.6, 0.5), 4, dt);
    this.root.position.copy(this.pos); this.root.rotation.set(this.pitch, this.yaw, this.bank, 'YXZ');

    // Beat hard to climb, hold the wings wide and still to glide.
    const climb = clamp(0.32 + this.vel.y * 0.16, 0, 1); this.effort = damp(this.effort, climb, 2.5, dt); this.flap += dt * (9 + 7 * this.effort);
    const amp = 0.06 + this.effort * 0.62, up = Math.sin(this.flap) * amp + 0.1, bend = Math.sin(this.flap - 1.0) * amp * 0.75 - 0.05 + Math.max(0, -Math.cos(this.flap)) * -amp * 0.25;
    for (const [i, a] of this.arms.entries()) { const s = i ? -1 : 1; a.shoulder.rotation.set(0, 0, s * up); a.wrist.rotation.set(0, -0.08 - this.effort * 0.12, bend); }
    this.tail.rotation.set(-this.pitch * 0.4 + 0.05, 0, -this.bank * 0.35);

    // Owls can look right over their own backs, so they keep their heads level and their eyes on whatever interests them.
    const h = this.root.worldToLocal(tmp.copy(look)), d = h.length();
    const interest = clamp(1.4 - d / 22, 0, 1), hy = clamp(Math.atan2(-h.x, -h.z), -2.15, 2.15), hp = clamp(Math.atan2(h.y, Math.hypot(h.x, h.z)), -0.7, 0.4);
    this.head.rotation.set(damp(this.head.rotation.x, hp * interest - this.pitch * (1 - interest), 5, dt), damp(this.head.rotation.y, hy * interest, 4, dt), damp(this.head.rotation.z, -this.bank * 0.85, 5, dt), 'YXZ');
    const turned = Math.abs(this.head.rotation.y); this.head.position.set(0, 0.06 + turned * 0.05, -0.235 - turned * 0.012); // stretch up to see over the shoulder
    this.blink -= dt; if (this.blink < -0.16) this.blink = 1.5 + Math.random() * 3.5;
    for (const l of this.lids) l.scale.y = this.blink < 0 ? 0.08 : 1;
  }
}
const tmp = new THREE.Vector3();

/** Three owls. Two wheel over the valley while a third pays the sled a visit. */
export class Owls {
  readonly group = new THREE.Group();
  readonly list: Owl[];
  visitor = -1; private kind = 'escort'; private side = 1; private clock = 0; private wait = 3.5; private t = 0; private turn = 0; private called = false;
  /** Set by main: (stereo pan -1..1, volume, pitch, delay). */
  onHoot: (kind: 'call' | 'duet', pan: number, volume: number, delay: number) => void = () => {};

  constructor(private track: Track, scene: THREE.Object3D, q: Quality, shared: FurUniforms) {
    const shells = Math.max(5, Math.round(q.furShells * 0.6)), fur = { base: furMaterial(COAT, shells, shared, true), shell: furMaterial(COAT, shells, shared, false) };
    const feathers = featherTexture(), plumage = new THREE.MeshStandardMaterial({ map: feathers, roughness: 0.92, side: THREE.DoubleSide, vertexColors: true, emissive: 0xffffff, emissiveMap: feathers, emissiveIntensity: 0.2 });
    this.list = [0, 1, 2].map(() => new Owl(shells, fur, plumage)); this.list.forEach((o) => this.group.add(o.root)); scene.add(this.group);
  }
  /** Begin a visit now. */
  visit(kind?: string, side?: number) {
    const kinds = Object.keys(SWOOPS); this.visitor = this.turn % this.list.length; this.kind = kind ?? kinds[this.turn % kinds.length]; this.turn++;
    this.side = side ?? (Math.random() < 0.5 ? -1 : 1); this.clock = 0; this.called = false;
  }
  restart() { this.visitor = -1; this.wait = 4; this.list.forEach((o) => { o.fresh = true; }); }

  update(sled: { s: number; lat: number; y: number }, look: THREE.Vector3, camera: THREE.Camera, dt: number) {
    if (dt <= 0) return;
    this.t += dt;
    // No swooping among the rooftops: finish visits before the village, then circle above the tree.
    const village = clamp((sled.s - TRACK.length + 200) / 200, 0, 1);
    if (this.visitor < 0) {
      this.wait -= dt;
      if (this.wait <= 0 && sled.s < TRACK.length - 300) this.visit();
      else if (this.wait < -5 && village === 1) { this.wait = 11; this.onHoot('call', 0.4, 0.6, 0); this.onHoot('duet', -0.5, 0.45, 3.4); }
    }
    else {
      this.clock += dt;
      if (!this.called && this.clock > 1.5) {
        this.called = true; const o = this.list[this.visitor], pan = tmp.copy(o.pos).applyMatrix4(camera.matrixWorldInverse).normalize().x;
        this.onHoot('call', pan, 1, 0); this.onHoot('duet', -pan * 0.8, 0.45, 3.6); // a pair answers from across the valley
      }
      if (this.clock > swoopTime(this.kind)) { this.visitor = -1; this.wait = 3.5 + Math.random() * 4; }
    }
    this.list.forEach((o, i) => {
      const want = i === this.visitor ? swoop(this.kind, this.side, this.clock) : soar(i, this.t);
      if (i !== this.visitor) want.up += village * 9;
      o.fly(this.track, sled, want, look, dt);
    });
  }
  /** The nearest owl, for the pups to stare at. */
  nearest(from: THREE.Vector3) { return this.list.reduce((a, b) => (a.pos.distanceToSquared(from) < b.pos.distanceToSquared(from) ? a : b)); }
}
