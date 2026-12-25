import * as THREE from 'three';
import { Burst } from '../fx/Particles';
import { softDot } from '../fx/textures';
import { merge } from '../track/instancing';
import type { Track } from '../track/TrackSpline';
import { Beat, beats, GRAND, knee, legAlong, legSide, LEGS, PLAN } from './striderGait';

const BRASS = 0xb98a3e, IRON = 0x2b2a33, TEAL = new THREE.Color(0x2f9aa0), SNOW = 0xe9f1fc, GLOW = new THREE.Color(2.6, 1.55, 0.62);
const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
/** The hull: a fat barrel lying along z. Pairs of radius and how far forward. */
const BARREL = [[0.02, -6.7], [1.5, -6.6], [2.6, -5.8], [3.3, -4], [3.7, -1.6], [3.75, 1], [3.45, 3.6], [2.8, 5.4], [1.9, 6.3], [0.02, 6.4]];
const radius = (z: number) => { for (let i = 1; i < BARREL.length; i++) if (z <= BARREL[i][1]) { const [r0, z0] = BARREL[i - 1], [r1, z1] = BARREL[i]; return r0 + ((r1 - r0) * (z - z0)) / (z1 - z0); } return 0; };
const lathe = (grow: number, seg: number, from = 0, span = Math.PI * 2) => new THREE.LatheGeometry(BARREL.map(([r, z]) => new THREE.Vector2(r + (r > 0.1 ? grow : 0), z * (1 + grow / 7))), seg, from, span).rotateX(Math.PI / 2);

function hull() {
  const wood = lathe(0, 36).toNonIndexed(), n = wood.attributes.position.count, col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i += 3) { // long planks, no two painted on the same day
    const x = (wood.attributes.position.getX(i) + wood.attributes.position.getX(i + 1) + wood.attributes.position.getX(i + 2)) / 3, y = (wood.attributes.position.getY(i) + wood.attributes.position.getY(i + 1) + wood.attributes.position.getY(i + 2)) / 3, k = Math.floor((Math.atan2(y, x) / Math.PI + 1) * 18);
    c.copy(TEAL).multiplyScalar(0.72 + 0.5 * Math.abs(Math.sin(k * 12.9898) * 43.7 % 1)); for (let j = 0; j < 3; j++) c.toArray(col, (i + j) * 3);
  }
  wood.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const parts: Parameters<typeof merge>[0] = [{ g: wood }, { g: lathe(0.24, 20, Math.PI - 0.92, 1.84), color: SNOW }], ring = (z: number, w = 0.13) => parts.push({ g: new THREE.TorusGeometry(radius(z) + 0.02, w, 6, 36), m: at(0, 0, z), color: BRASS });
  for (const z of [-5.4, -3.1, 0, 3.1, 5.2]) ring(z);
  parts.push({ g: new THREE.BoxGeometry(1.5, 0.7, 11), m: at(0, -3.6, 0), color: IRON }, { g: new THREE.TorusGeometry(1.75, 0.34, 8, 30), m: at(0, 0.3, 6.35), color: 0x1f6b3a }, { g: new THREE.IcosahedronGeometry(0.42, 1), m: at(0, -1.45, 6.75), color: 0xc22633 }); // keel, and a wreath round the great window
  for (const r of [0, Math.PI / 2]) parts.push({ g: new THREE.BoxGeometry(0.12, 3.1, 0.14), m: at(0, 0.3, 6.62, 0, 0, r), color: BRASS });
  for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) parts.push({ g: new THREE.CylinderGeometry(1.05, 1.05, 1.5, 14), m: at(sd * PLAN.hip, -1.3, legAlong(i) / GRAND, 0, 0, Math.PI / 2), color: BRASS });
  for (const [sd, z] of [-1, 1].flatMap((s) => PORTS.map((z) => [s, z]))) { const r = radius(z); parts.push({ g: new THREE.TorusGeometry(0.62, 0.13, 6, 16), m: at(sd * r * 0.965, r * 0.26, z, 0, Math.PI / 2, 0), color: BRASS }); }
  // A lookout with a snowy hat, a crooked stovepipe, and a railed porch at the back.
  parts.push({ g: new THREE.CylinderGeometry(1.35, 1.5, 0.9, 10), m: at(0, 4, 2.6), color: TEAL }, { g: new THREE.CylinderGeometry(1.4, 1.4, 0.14, 10), m: at(0, 5.5, 2.6), color: BRASS }, { g: new THREE.ConeGeometry(1.85, 1.25, 10), m: at(0, 6.15, 2.6), color: SNOW }, { g: new THREE.SphereGeometry(0.2, 8, 6), m: at(0, 6.85, 2.6), color: BRASS });
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; parts.push({ g: new THREE.BoxGeometry(0.16, 1.1, 0.16), m: at(Math.cos(a) * 1.22, 4.95, 2.6 + Math.sin(a) * 1.22), color: BRASS }); }
  parts.push({ g: new THREE.CylinderGeometry(0.42, 0.5, 2.7, 10), m: at(0.9, 4.4, -3.4, 0, 0, -0.08), color: IRON }, { g: new THREE.CylinderGeometry(0.4, 0.42, 1.2, 10), m: at(1.2, 6.2, -3.4, 0, 0, -0.3), color: IRON }, { g: new THREE.CylinderGeometry(0.6, 0.56, 0.24, 10), m: at(1.4, 6.8, -3.4, 0, 0, -0.3), color: BRASS });
  parts.push({ g: new THREE.BoxGeometry(4.4, 0.24, 2.2), m: at(0, -1.7, -6.9), color: 0x6b4526 }, { g: new THREE.BoxGeometry(4.4, 0.13, 0.13), m: at(0, -0.6, -7.9), color: BRASS }); for (let i = 0; i < 6; i++) parts.push({ g: new THREE.BoxGeometry(0.1, 1.1, 0.1), m: at(-2.1 + i * 0.84, -1.1, -7.9), color: BRASS });
  return merge(parts);
}
const PORTS = [-4.4, -2.1, 1.5, 4.2];
/** Everything with a lamp behind it, and a string of coloured lights from the lookout to the porch. */
function lights() {
  const parts: Parameters<typeof merge>[0] = [{ g: new THREE.CircleGeometry(1.6, 24), m: at(0, 0.3, 6.5), color: GLOW }, { g: new THREE.CylinderGeometry(1.12, 1.12, 1, 10, 1, true), m: at(0, 4.95, 2.6), color: GLOW }];
  for (const sd of [-1, 1]) {
    for (const z of PORTS) { const r = radius(z); parts.push({ g: new THREE.CircleGeometry(0.58, 14), m: at(sd * (r * 0.965 + 0.06), r * 0.26, z, 0, (sd * Math.PI) / 2, 0), color: GLOW }); }
    for (let i = 0; i < 13; i++) { const f = i / 12, z = 5 - f * 11, r = radius(z) + 0.12, a = 0.62 - 0.12 * Math.sin(f * Math.PI * 4) ** 2; parts.push({ g: new THREE.OctahedronGeometry(0.19), m: at(sd * Math.cos(a) * r, Math.sin(a) * r, z), color: new THREE.Color([0xff5a3c, 0xffc14a, 0x5fd97a, 0x5ab4ff][i % 4]).multiplyScalar(2.4) }); }
  }
  return merge(parts);
}
function thigh() {
  const L = PLAN.thigh, parts: Parameters<typeof merge>[0] = [{ g: new THREE.SphereGeometry(0.85, 12, 8), color: BRASS }, { g: new THREE.SphereGeometry(0.72, 12, 8), m: at(0, 0, L), color: BRASS }];
  for (const s of [-1, 1]) parts.push({ g: new THREE.BoxGeometry(0.26, 0.95, L), m: at(s * 0.42, 0, L / 2), color: 0x2a868c }, { g: new THREE.BoxGeometry(0.3, 0.16, L * 0.96), m: at(s * 0.42, 0.52, L / 2), color: SNOW });
  for (let i = 1; i < 5; i++) parts.push({ g: new THREE.BoxGeometry(1, 0.2, 0.2), m: at(0, 0, (L * i) / 5), color: IRON }); return merge(parts);
}
function shin() {
  const L = PLAN.shin, parts: Parameters<typeof merge>[0] = [{ g: new THREE.CylinderGeometry(0.2, 0.46, L, 9).rotateX(Math.PI / 2), m: at(0, 0, L / 2), color: IRON }, { g: new THREE.CylinderGeometry(0.1, 0.1, L * 0.45, 6).rotateX(Math.PI / 2), m: at(0, 0.62, L * 0.27, 0.06), color: BRASS }];
  for (const f of [0.1, 0.5, 0.74, 0.97]) parts.push({ g: new THREE.CylinderGeometry(0.56 - f * 0.24, 0.56 - f * 0.24, 0.3, 10).rotateX(Math.PI / 2), m: at(0, 0, L * f), color: BRASS }); return merge(parts);
}
const shoe = () => merge([{ g: new THREE.CylinderGeometry(1.45, 1.75, 0.34, 14), m: at(0, 0.1, 0), color: IRON }, { g: new THREE.CylinderGeometry(0.4, 1.3, 0.6, 12), m: at(0, 0.55, 0), color: BRASS }]);
const lamp = () => merge([{ g: new THREE.OctahedronGeometry(0.55, 1).scale(1, 1.35, 1), m: at(0, -3.4, 0), color: GLOW }]), chain = () => merge([{ g: new THREE.CylinderGeometry(0.06, 0.06, 2.9, 5), m: at(0, -1.45, 0), color: IRON }, { g: new THREE.ConeGeometry(0.7, 0.5, 8), m: at(0, -2.75, 0), color: BRASS }]);

/** Past this the falling snow has swallowed them. */
const LOST = 950, SHADE = 8;
const BIG = new THREE.Vector3(GRAND, GRAND, GRAND), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), B = new THREE.Matrix4(), SW = new THREE.Matrix4(), HIP = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Drift striders: old walking lodges that wander the valley sides on six stilted legs, lamps lit and stove going.
 * They are only ever seen from afar. The whole herd is eight draws, however many there are.
 */
export class Striders {
  readonly group = new THREE.Group(); readonly beats: Beat[];
  private parts: Record<'hull' | 'lights' | 'thigh' | 'shin' | 'shoe' | 'lamp' | 'chain', THREE.InstancedMesh>;
  private shades: THREE.Mesh[] = []; private steps: Int32Array; private smoke = new Burst(420, false, 3.2); private owed: number[];
  private soot = new THREE.Color(0.42, 0.47, 0.58); private snow = new THREE.Color(0.85, 0.92, 1); private turn = 0;
  /** A foot has come down, this many metres from the viewer. */
  onTread = (_at: THREE.Vector3, _far: number) => {};

  constructor(private track: Track, scene: THREE.Object3D) {
    this.beats = beats(track); const n = this.beats.length; this.steps = new Int32Array(n * LEGS).fill(-1); this.owed = this.beats.map(() => 0);
    const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 }), lit = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const make = (g: THREE.BufferGeometry, m: THREE.Material, k = 1) => { const e = new THREE.InstancedMesh(g, m, n * k); e.frustumCulled = false; e.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(e); return e; };
    this.parts = { hull: make(hull(), solid), lights: make(lights(), lit), thigh: make(thigh(), solid, LEGS), shin: make(shin(), solid, LEGS), shoe: make(shoe(), solid, LEGS), lamp: make(lamp(), lit), chain: make(chain(), solid) };
    // They stand outside the moon's shadow box, so each has a soft shadow of its own laid over the snow.
    const dark = new THREE.MeshBasicMaterial({ color: 0x0a1c3a, map: softDot(), transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    this.shades = this.beats.map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, SHADE, SHADE), dark); m.frustumCulled = false; this.group.add(m); return m; });
    this.group.add(this.smoke.points); scene.add(this.group);
  }

  private bone(mesh: THREE.InstancedMesh, i: number, a: number[], b: number[], sx: number, sz: number) {
    Z.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); X.set(sx, 0, sz).addScaledVector(Z, -(sx * Z.x + sz * Z.z)).normalize(); Y.crossVectors(Z, X); if (Y.y < 0) { X.negate(); Y.negate(); }
    mesh.setMatrixAt(i, M.makeBasis(X, Y, Z).scale(BIG).setPosition(a[0], a[1], a[2]));
  }
  /** Drape a walker's shadow over the ground, a little downwind of the moon. */
  private shade(k: number, x: number, z: number, yaw: number) {
    const p = this.shades[k].geometry.attributes.position, cx = x + 14, cz = z - 15.5, sn = Math.sin(yaw), cs = Math.cos(yaw), n = SHADE + 1;
    for (let i = 0; i < n * n; i++) { const a = ((i % n) / SHADE - 0.5) * 29, b = (Math.floor(i / n) / SHADE - 0.5) * 37, gx = cx + cs * a + sn * b, gz = cz - sn * a + cs * b; p.setXYZ(i, gx, this.track.terrain(gx, gz).y + 0.25, gz); }
    p.needsUpdate = true;
  }

  update(t: number, dt: number, eye: THREE.Vector3) {
    const { hull, lights, thigh, shin, shoe, lamp, chain } = this.parts, hip = [0, 0, 0], ankle = [0, 0, 0], kn = [0, 0, 0]; let n = 0; this.turn = (this.turn + 1) % this.beats.length;
    this.beats.forEach((beat, k) => {
      const b = beat.body(t), far = Math.hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z); this.shades[k].visible = far < 500; if (far > LOST) return;
      if (far < 500 && (k === this.turn || dt > 0.2)) this.shade(k, b.x, b.z, b.yaw);
      B.makeRotationFromEuler(E.set(b.pitch, b.yaw, b.roll)).scale(BIG).setPosition(b.x, b.y + 1.3 * GRAND, b.z); hull.setMatrixAt(n, B); lights.setMatrixAt(n, B);
      SW.makeRotationFromEuler(E.set(0.16 * Math.sin(t * 1.25 + k), 0, 0.12 * Math.sin(t * 1.21 + 1 + k))).setPosition(0, -3.9, 3.9).premultiply(B); lamp.setMatrixAt(n, SW); chain.setMatrixAt(n, SW);
      const sn = Math.sin(b.yaw), cs = Math.cos(b.yaw);
      for (let i = 0; i < LEGS; i++) {
        const f = beat.foot(i, t), sd = legSide(i), j = n * LEGS + i, id = k * LEGS + i; HIP.set(sd * (PLAN.hip + 0.6), -1.3, legAlong(i) / GRAND).applyMatrix4(B).toArray(hip); ankle[0] = f.x; ankle[1] = f.y + 0.75 * GRAND; ankle[2] = f.z;
        const lean = legAlong(i) / (PLAN.span * GRAND) * 0.35, ox = sd * cs + sn * lean, oz = -sd * sn + cs * lean; knee(hip, ankle, ox, oz, kn);
        this.bone(thigh, j, hip, kn, -oz, ox); this.bone(shin, j, kn, ankle, -oz, ox); shoe.setMatrixAt(j, M.makeRotationFromEuler(E.set(0.5 * Math.sin(Math.PI * f.swing) * (1 - f.swing), b.yaw, 0)).scale(BIG).setPosition(f.x, f.y, f.z));
        if (f.down && this.steps[id] !== f.step && this.steps[id] >= 0 && far < 420) {
          for (let q = 0; q < 9; q++) { const a = Math.random() * 6.283, v = 1.6 + Math.random() * 2.2; this.smoke.emit(f.x + Math.cos(a) * 1.5, f.y + 0.3, f.z + Math.sin(a) * 1.5, Math.cos(a) * v, 1.2 + Math.random() * 1.6, Math.sin(a) * v, 0.9 + Math.random() * 0.9, 1.3 + Math.random(), this.snow, 0.34, 1.8); }
          this.onTread(new THREE.Vector3(f.x, f.y, f.z), far);
        }
        if (f.down) this.steps[id] = f.step;
      }
      // Stove smoke, leaning on the wind.
      this.owed[k] += far < 600 ? dt * 5 : 0; while (this.owed[k] > 1) { this.owed[k]--; HIP.set(1.5, 7, -3.4).applyMatrix4(B); this.smoke.emit(HIP.x, HIP.y, HIP.z, 1.6 + Math.random() * 0.8, 1.6 + Math.random() * 0.7, 0.8 * (Math.random() - 0.3), 1.5 + Math.random() * 0.8, 5 + Math.random() * 2.5, this.soot, 0.42, -0.35); }
      n++;
    });
    for (const m of [hull, lights, lamp, chain]) m.count = n; for (const m of [thigh, shin, shoe]) m.count = n * LEGS;
    for (const m of Object.values(this.parts)) { m.instanceMatrix.needsUpdate = true; m.visible = n > 0; }
    this.smoke.update(dt);
  }
}
