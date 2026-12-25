import * as THREE from 'three';
import type { DogBody } from '../physics/DogPhysics';
import { clamp } from '../utils';
import { Blob, Coat, furMaterial, furMesh, FurUniforms, sculpt, V3 } from './fur';

export interface DogSpec {
  name: string;
  breed: 'doodle' | 'poodle';
  coat: Coat;
  tail: 'plume' | 'pom' | 'curl';
  collar: string[];
  bell?: boolean;
  /** Resting head turn. */
  look: number;
  size: number;
  tongue?: boolean;
  /** Knitted scarf stripes. */
  scarf: [string, string];
}

/** How a passenger braces depends on where it sits, front to back. */
export interface Seat {
  /** Torso pitch: how far reared up on the hind legs. */
  rear: number;
  /** Where the front paws rest, relative to the hind paws. */
  paws: V3;
  /** Lean the tail aside so it clears whoever is behind. */
  tailAside: number;
}
export const SEATS: Seat[] = [
  { rear: 0.62, paws: [0.13, 0.63, -0.76], tailAside: 0.75 }, // paws up on the prow
  { rear: 0.66, paws: [0.12, 0.7, -0.76], tailAside: 0.75 },  // paws on the friend in front
  { rear: 0.2, paws: [0.13, 0.03, -0.62], tailAside: 0 },     // all fours on the deck
];

const poodleCoat: Coat = { root: 0x09080a, tip: 0x302d2f, rim: 0x93a3c0, rimPower: 0.17, curl: 6.4, sway: 0.3 };

export const DOGS: DogSpec[] = [
  { name: 'Bear', breed: 'doodle', coat: { root: 0xb8702c, tip: 0xffc67a, rim: 0xffd09a, rimPower: 0.1, curl: 5.6, sway: 0.75, glow: 0.2 }, tail: 'plume', collar: ['#d63333'], look: 0.12, size: 1.24, tongue: true, scarf: ['#1f7a4d', '#f6ecd8'] },
  { name: 'Daisy', breed: 'poodle', coat: poodleCoat, tail: 'pom', collar: ['#f2b533', '#e0483f', '#77739f', '#cfe6d8'], look: -0.16, size: 1.26, scarf: ['#c8283c', '#fbf3e6'] },
  { name: 'LuLu', breed: 'poodle', coat: { ...poodleCoat, root: 0x08090c, tip: 0x2a282b }, tail: 'curl', collar: ['#2a9d8f'], bell: true, look: 0.14, size: 1.27, tongue: true, scarf: ['#f0a92e', '#7a2f8f'] },
];

function collarTexture(stripes: string[]) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 32;
  const g = c.getContext('2d')!;
  stripes.forEach((s, i) => { g.fillStyle = s; g.fillRect(0, (i * 32) / stripes.length, 64, 32 / stripes.length + 1); });
  g.fillStyle = 'rgba(0,0,0,.13)';
  for (let x = 0; x < 64; x += 4) g.fillRect(x, 0, 1.5, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.x = 5;
  return t;
}

/** Knit stripes across V, ribbed; `repeat` stripes pairs along U. */
export function scarfTexture([a, b]: [string, string], repeat = 1) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = a; g.fillRect(0, 0, 64, 32); g.fillStyle = b; g.fillRect(40, 0, 24, 32);
  for (let y = 0; y < 32; y += 4) for (let x = 0; x < 64; x += 4) {
    g.fillStyle = (x / 4) % 2 ? 'rgba(0,0,0,.15)' : 'rgba(255,255,255,.10)';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2, y + 3); g.lineTo(x + 4, y); g.lineTo(x + 2, y + 1.4); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, 2); t.anisotropy = 4;
  return t;
}
const tmp = new THREE.Vector3();

/**
 * Every dog built for every seat, so a shuffle is just a visibility swap.
 * Matching skins are shared, which keeps this to little more than one set of dogs.
 */
export function buildKennel(shells: number, shared: FurUniforms) {
  return DOGS.map((spec) => {
    const mats = { base: furMaterial(spec.coat, shells, shared, true), shell: furMaterial(spec.coat, shells, shared, false) };
    return SEATS.map((seat) => new Dog(spec, seat, shells, mats));
  });
}

export class Dog {
  /** Seat anchor. Physics moves `body` inside it. */
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private ears: THREE.Group[] = [];
  private tail = new THREE.Group();
  private arms: THREE.Group[] = [];
  private bell?: THREE.Object3D;
  private blinkT = 2 + Math.random() * 3;
  private lids: THREE.Object3D[] = [];
  private lookT = 0;
  private look = 0;
  private idle = Math.random() * 6;
  headWorld = new THREE.Vector3();

  /** World-space spheres (xyz, radius) that cloth slides around. */
  readonly colliders = [0, 1, 2, 3].map(() => new THREE.Vector4());
  private solids: [THREE.Object3D, THREE.Vector3, number][] = [];
  /** Where the scarf is knotted, and the directions its tails leave in, in body space. */
  readonly knot = new THREE.Object3D();

  constructor(readonly spec: DogSpec, readonly seat: Seat, shells: number, mats: { base: THREE.Material; shell: THREE.Material }) {
    const doodle = spec.breed === 'doodle';
    const F = doodle ? 0.062 : 0.036;
    const part = (blobs: Blob[], fur = F, blend = 0.05, cell = 0.022) => furMesh(sculpt(blobs, { fur, blend, cell }), mats, shells);

    const sa = Math.sin(seat.rear), ca = Math.cos(seat.rear);
    const hip: V3 = [0, 0.5, 0];
    const L = 0.46;
    const chest: V3 = [0, hip[1] + sa * L, -ca * L];
    // The neck rises more steeply than the back, whatever the pose.
    const na = Math.min(1.35, seat.rear * 0.45 + 0.92);
    const neck0: V3 = [0, chest[1] + 0.05, chest[2] - 0.05];
    const neck1: V3 = [0, neck0[1] + Math.sin(na) * 0.24, neck0[2] - Math.cos(na) * 0.24];

    // --- Torso, haunches and hind legs in one skin.
    const torso: Blob[] = [
      { a: hip, b: [0, (hip[1] + chest[1]) / 2 - 0.0, chest[2] / 2], ra: 0.145, rb: 0.135 },
      { a: [0, (hip[1] + chest[1]) / 2, chest[2] / 2], b: chest, ra: 0.135, rb: 0.17 },
      { a: [0, chest[1] - 0.05, chest[2] - 0.06], ra: 0.13 },
      { a: neck0, b: neck1, ra: 0.115, rb: 0.085, fur: F * 0.8 },
    ];
    for (const sd of [-1, 1]) torso.push(
      { a: [sd * 0.085, 0.47, 0.0], b: [sd * 0.115, 0.3, -0.07], ra: 0.115, rb: 0.075 },
      { a: [sd * 0.115, 0.3, -0.07], b: [sd * 0.12, 0.16, 0.075], ra: 0.066, rb: 0.052, fur: F * 0.9 },
      { a: [sd * 0.12, 0.16, 0.075], b: [sd * 0.12, 0.05, 0.02], ra: 0.052, rb: 0.056, fur: F * 0.9 },
      { a: [sd * 0.12, 0.045, 0.0], b: [sd * 0.12, 0.04, -0.06], ra: 0.05, rb: 0.045, fur: F * 0.35 },
    );
    this.body.add(part(torso));

    // --- Front legs, each reaching from the shoulder to where that dog braces.
    for (const sd of [-1, 1]) {
      const sh: V3 = [sd * 0.115, chest[1] - 0.05, chest[2] - 0.02];
      const paw: V3 = [sd * seat.paws[0] - sh[0], seat.paws[1] - sh[1], seat.paws[2] - sh[2]];
      const reach = seat.rear > 0.4;
      const elbow: V3 = [paw[0] * 0.5 + sd * 0.015, paw[1] * 0.5 - (reach ? 0.075 : 0), paw[2] * 0.5 + (reach ? 0.0 : 0.045)];
      const arm = new THREE.Group();
      arm.position.set(...sh);
      arm.add(part([
        { a: [0, 0.02, 0], b: elbow, ra: 0.082, rb: 0.058 },
        { a: elbow, b: paw, ra: 0.055, rb: 0.05, fur: F * 0.9 },
        { a: paw, b: [paw[0], paw[1] - (reach ? 0.012 : 0), paw[2] - 0.06], ra: 0.053, rb: 0.046, fur: F * 0.35 },
      ]));
      this.body.add(arm); this.arms.push(arm);
    }

    // --- Collar.
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.119, 0.128, doodle ? 0.046 : 0.056, 28, 1, true), new THREE.MeshStandardMaterial({ map: collarTexture(spec.collar), roughness: 0.55, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: collarTexture(spec.collar), emissiveIntensity: 0.14 }));
    collar.scale.setScalar(doodle ? 1.19 : 1.15);
    const up = new THREE.Vector3(neck1[0] - neck0[0], neck1[1] - neck0[1], neck1[2] - neck0[2]).normalize();
    collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    collar.position.set(0, neck0[1] + (neck1[1] - neck0[1]) * 0.74, neck0[2] + (neck1[2] - neck0[2]) * 0.74);
    this.body.add(collar);
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc648, metalness: 0.75, roughness: 0.25, emissive: 0x7a4a08, emissiveIntensity: 0.7 });
    const tag = new THREE.Group(); tag.position.copy(collar.position).add(new THREE.Vector3(0, -0.06, -0.155));
    const tagMesh = spec.bell ? new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), gold) : new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.006, 12).rotateX(Math.PI / 2), gold);
    tagMesh.position.y = -0.03; tag.add(tagMesh); this.body.add(tag); this.bell = tag;

    // --- Scarf: a soft knitted ring at the base of the neck. Its loose ends are simulated cloth.
    const knit = new THREE.MeshStandardMaterial({ map: scarfTexture(spec.scarf, 12), roughness: 0.95 });
    for (const [h, r, tube] of [[0.2, 0.158, 0.044], [0.36, 0.146, 0.036]]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 10, 30), knit);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up);
      ring.position.set(0, neck0[1] + (neck1[1] - neck0[1]) * h, neck0[2] + (neck1[2] - neck0[2]) * h); ring.castShadow = ring.receiveShadow = true; this.body.add(ring);
    }
    this.knot.position.set(-0.125, neck0[1] + (neck1[1] - neck0[1]) * 0.3 + 0.02, neck0[2] + (neck1[2] - neck0[2]) * 0.3 + 0.11);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 9), knit); knob.scale.y = 0.85; this.knot.add(knob); this.body.add(this.knot);
    this.solids.push([this.body, new THREE.Vector3(0, 0.5, 0.02), 0.19], [this.body, new THREE.Vector3(0, (hip[1] + chest[1]) / 2, chest[2] / 2), 0.17], [this.body, new THREE.Vector3(...chest), 0.2], [this.head, new THREE.Vector3(0, 0.09, -0.03), 0.17]);

    // --- Head.
    this.head.position.set(...neck1);
    const headBlobs: Blob[] = doodle ? [
      { a: [0, 0.075, -0.02], ra: 0.115 },
      { a: [0, 0.13, -0.035], ra: 0.09, fur: 0.075, tint: 0.12 },
      { a: [0, 0.045, -0.1], b: [0, 0.022, -0.215], ra: 0.075, rb: 0.058, fur: 0.045, tint: 0.14 },
      { a: [0, -0.02, -0.12], b: [0, -0.035, -0.19], ra: 0.05, rb: 0.038, fur: 0.055 },
      { a: [0.05, 0.02, -0.1], ra: 0.055, fur: 0.06 }, { a: [-0.05, 0.02, -0.1], ra: 0.055, fur: 0.06 },
      { a: [0, 0.112, -0.125], ra: 0.028, fur: 0.04, tint: 0.12 },
    ] : [
      { a: [0, 0.07, -0.02], ra: 0.098 },
      { a: [0, 0.145, -0.005], ra: 0.1, fur: 0.05, tint: 0.1 },
      { a: [0, 0.12, 0.055], ra: 0.08, fur: 0.045 },
      { a: [0, 0.048, -0.09], b: [0, 0.026, -0.255], ra: 0.056, rb: 0.036, fur: 0.009, tint: 0.1 },
      { a: [0, 0.0, -0.1], b: [0, 0.002, -0.22], ra: 0.036, rb: 0.024, fur: 0.009 },
    ];
    this.head.add(part(headBlobs, F, 0.035, 0.0165));

    const black = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.22 });
    const noseZ = doodle ? -0.288 : -0.293, noseY = doodle ? 0.052 : 0.042;
    const nose = new THREE.Mesh(new THREE.SphereGeometry(doodle ? 0.034 : 0.025, 14, 10), black); nose.scale.set(1.15, 0.85, 0.8); nose.position.set(0, noseY, noseZ); this.head.add(nose);
    const iris = new THREE.MeshStandardMaterial({ color: doodle ? 0x2b1508 : 0x3a2312, roughness: 0.08, emissive: doodle ? 0x000000 : 0x2a1506, emissiveIntensity: 0.6 });
    const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const sd of [-1, 1]) {
      const e = new THREE.Group();
      const [ex, ey, ez] = doodle ? [0.06, 0.092, -0.163] : [0.055, 0.086, -0.12];
      e.position.set(sd * ex, ey, ez);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(doodle ? 0.026 : 0.025, 14, 10), iris);
      const gl = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 6, 5), glint); gl.position.set(sd * 0.007, 0.01, -0.018);
      e.add(ball, gl); this.head.add(e); this.lids.push(e);
    }
    // Open, happy mouth.
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 8), new THREE.MeshStandardMaterial({ color: 0x3b1218, roughness: 0.6 }));
    mouth.scale.set(0.85, 0.42, 1.7); mouth.position.set(0, doodle ? -0.012 : -0.006, doodle ? -0.23 : -0.2); this.head.add(mouth);
    if (spec.tongue) {
      const tongue = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.07, 5, 10), new THREE.MeshStandardMaterial({ color: 0xe8727c, roughness: 0.4 }));
      tongue.scale.z = 0.4; tongue.rotation.set(1.0, 0, 0.35); tongue.position.set(0.026, doodle ? -0.05 : -0.03, doodle ? -0.258 : -0.235); this.head.add(tongue);
    }

    // --- Ears hang from hinges so wind and bounces can throw them about.
    const earLen = doodle ? 0.15 : 0.18;
    for (const sd of [-1, 1]) {
      const ear = new THREE.Group();
      ear.position.set(sd * (doodle ? 0.1 : 0.085), doodle ? 0.125 : 0.115, 0.0);
      ear.add(part([
        { a: [sd * 0.012, -0.01, 0], b: [sd * 0.03, -earLen * 0.55, 0.005], ra: 0.042, rb: 0.056, flat: 0.55, fur: doodle ? 0.05 : 0.04, tint: doodle ? -0.22 : 0.05 },
        { a: [sd * 0.03, -earLen * 0.55, 0.005], b: [sd * 0.03, -earLen, 0.0], ra: 0.056, rb: 0.046, flat: 0.55, fur: doodle ? 0.06 : 0.05, tint: doodle ? -0.2 : 0.05 },
      ], F, 0.03, 0.0165));
      this.head.add(ear); this.ears.push(ear);
    }
    this.body.add(this.head);

    // --- Three distinct tails.
    this.tail.position.set(0, hip[1] + 0.075, 0.115);
    const tails: Record<DogSpec['tail'], Blob[]> = {
      plume: [
        { a: [0, 0, 0], b: [-0.07, 0.08, 0.06], ra: 0.036, rb: 0.038, fur: 0.06 },
        { a: [-0.07, 0.08, 0.06], b: [-0.15, 0.18, 0.05], ra: 0.038, rb: 0.036, fur: 0.07, tint: 0.12 },
        { a: [-0.15, 0.18, 0.05], b: [-0.18, 0.26, -0.03], ra: 0.036, rb: 0.022, fur: 0.065, tint: 0.18 },
      ],
      pom: [{ a: [0, 0, 0], b: [0, 0.16, 0.06], ra: 0.03, rb: 0.026, fur: 0.018 }, { a: [0, 0.235, 0.085], ra: 0.072, fur: 0.045, tint: 0.08 }],
      curl: [
        { a: [0, 0, 0], b: [0, 0.12, 0.12], ra: 0.036, rb: 0.038 }, { a: [0, 0.12, 0.12], b: [0, 0.26, 0.15], ra: 0.04, rb: 0.046 },
        { a: [0, 0.26, 0.15], b: [0, 0.355, 0.08], ra: 0.048, rb: 0.052, fur: 0.045 }, { a: [0, 0.355, 0.08], b: [0, 0.335, 0.0], ra: 0.05, rb: 0.035, fur: 0.045 },
      ],
    };
    this.tail.add(part(tails[spec.tail], F, 0.03, 0.018));
    this.body.add(this.tail);

    this.root.add(this.body);
    this.root.scale.setScalar(spec.size);
  }

  setShells(n: number) { this.root.traverse((o) => { if (o.name === 'shell') (o as THREE.InstancedMesh).count = n; }); }

  /** Pose from physics. `bark` 0..1 throws the head back. */
  update(p: DogBody, dt: number, speed: number, bark: number, watch: { yaw: number; pitch: number; amount: number }) {
    this.idle += dt;
    const calm = 1 - clamp(speed / 6, 0, 1);
    const breath = Math.sin(this.idle * 5.2) * 0.004 * (0.4 + calm);
    this.body.position.set(p.side.x, p.up.x + breath, 0);
    this.body.rotation.set(p.pitch.x, 0, p.roll.x, 'YXZ');
    // Legs scrabble a little when the seat drops away.
    const air = clamp(p.up.x / 0.2, 0, 1);
    this.arms.forEach((a, i) => a.rotation.set(-air * 0.32 + Math.sin(this.idle * 17 + i * 2.6) * 0.16 * air - p.headPitch.x * 0.2, 0, (i ? -1 : 1) * air * 0.12));

    this.lookT -= dt;
    if (this.lookT < 0) { this.lookT = 1.6 + Math.random() * 3; this.look = (Math.random() - 0.5) * (0.5 + calm * 0.6); }
    const yaw = THREE.MathUtils.lerp(this.spec.look + this.look - p.lean * 0.3, watch.yaw, watch.amount);
    this.head.rotation.y += (yaw - this.head.rotation.y) * (1 - Math.exp(-dt * 4));
    this.head.rotation.x = p.headPitch.x + bark * 0.42 + watch.pitch * watch.amount - (this.seat.rear > 0.4 ? 0.04 : 0.02);
    this.head.rotation.z = p.headRoll.x;

    this.ears[0].rotation.set(-p.headPitch.x * 0.5 - clamp(speed / 30, 0, 1) * 0.35, 0, -p.earL.x);
    this.ears[1].rotation.set(-p.headPitch.x * 0.5 - clamp(speed / 30, 0, 1) * 0.35, 0, p.earR.x);
    this.tail.rotation.set(clamp(speed / 30, 0, 1) * 0.3 - p.pitch.x, 0, p.tail.x + (this.spec.tail === 'plume' ? this.seat.tailAside * 0.35 : this.seat.tailAside));
    this.bell!.rotation.set(p.headPitch.x * 2, 0, p.headRoll.x * 2);

    this.blinkT -= dt;
    if (this.blinkT < -0.12) this.blinkT = 1.8 + Math.random() * 4;
    const lid = this.blinkT < 0 ? 0.12 : 1;
    this.lids.forEach((l) => l.scale.setY(lid));
    this.root.updateWorldMatrix(true, true);
    this.head.getWorldPosition(this.headWorld);
    this.solids.forEach(([o, at, r], i) => { tmp.copy(at).applyMatrix4(o.matrixWorld); this.colliders[i].set(tmp.x, tmp.y, tmp.z, r * this.spec.size * (this.spec.breed === 'doodle' ? 1.25 : 1.1)); });
  }
}
