import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import modelUrl from '../assets/walker/imperial-at-at-walker.glb?url';
import { Burst } from '../fx/Particles';
import { softDot } from '../fx/textures';
import type { Track } from '../track/TrackSpline';
import { Beat, beats, BUILD, GRAND, knee, legAlong, legSide, LEGS, PLAN, SINK } from './walkerGait';

/**
 * "Imperial AT-AT Walker - Star Wars" (https://skfb.ly/6S86y) by Quiznos323 is licensed under
 * CC Attribution-NonCommercial-ShareAlike (http://creativecommons.org/licenses/by-nc-sa/4.0/).
 * Cut down for the game; what was changed is in src/assets/walker/CREDITS.md.
 */
type Model = Record<'body' | 'head' | 'thigh' | 'shin' | 'foot', THREE.Mesh>;
/** Fetch the model. Resolves to nothing if it cannot be had in good time: the ride goes on without them. */
export function loadWalker(patience = 12000): Promise<Model | undefined> {
  const got = new GLTFLoader().loadAsync(modelUrl).then(({ scene }) => { scene.updateMatrixWorld(true); return Object.fromEntries(scene.children.map((o) => [o.name, o])) as Model; });
  return Promise.race([got, new Promise<undefined>((r) => setTimeout(r, patience))]).catch((e) => { console.warn('The walkers did not load', e); return undefined; });
}

/** Past this the falling snow has swallowed them. */
const LOST = 950, SHADE = 8;
/** Where the neck joins the hull, from the middle of the hips. */
const NECK = new THREE.Vector3(0, 16.91 - 14.03, 7.9);
const vec = () => new THREE.Vector3();
const BIG = new THREE.Vector3(GRAND, GRAND, GRAND), X = vec(), Y = vec(), Z = vec(), HIP = vec(), KNEE = vec(), ANKLE = vec(), RIGHT = vec(), AHEAD = vec(), UP = vec(), M = new THREE.Matrix4(), B = new THREE.Matrix4(), H = new THREE.Matrix4(), E = new THREE.Euler(0, 0, 0, 'YXZ');

/** The walkers, pacing the valley sides. They are only ever seen from afar. The whole herd is five draws, however many there are. */
export class Walkers {
  readonly group = new THREE.Group(); readonly beats: Beat[];
  private parts: Record<keyof Model, THREE.InstancedMesh>; private local: Record<keyof Model, THREE.Matrix4>;
  private shades: THREE.Mesh[] = []; private steps: Int32Array; private powder = new Burst(360, false, 2.6);
  private snow = new THREE.Color(0.85, 0.92, 1); private turn = 0;
  /** A foot has come down, this many metres from the viewer. */
  onTread = (_at: THREE.Vector3, _far: number) => {};

  constructor(private track: Track, scene: THREE.Object3D, model: Model) {
    this.beats = beats(track); const n = this.beats.length; this.steps = new Int32Array(n * LEGS).fill(-1);
    const from = model.body.material as THREE.MeshStandardMaterial, mat = new THREE.MeshStandardMaterial({ map: from.map, color: 0xffffff, roughness: 0.8 }); if (mat.map) mat.map.anisotropy = 4;
    const make = (m: THREE.Mesh, k: number) => { const e = new THREE.InstancedMesh(m.geometry, mat, n * k); e.frustumCulled = false; e.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(e); return e; };
    this.parts = { body: make(model.body, 1), head: make(model.head, 1), thigh: make(model.thigh, LEGS), shin: make(model.shin, LEGS), foot: make(model.foot, LEGS) };
    // The model is stored in small whole numbers; this is what turns each part back into metres.
    this.local = Object.fromEntries(Object.entries(model).map(([k, m]) => [k, m.matrixWorld.clone()])) as Record<keyof Model, THREE.Matrix4>;
    // They stand outside the moon's shadow box, so each has a soft shadow of its own laid over the snow.
    const dark = new THREE.MeshBasicMaterial({ color: 0x0a1c3a, map: softDot(), transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    this.shades = this.beats.map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, SHADE, SHADE), dark); m.frustumCulled = false; this.group.add(m); return m; });
    this.group.add(this.powder.points); scene.add(this.group);
  }

  private set(part: keyof Model, i: number, m: THREE.Matrix4) { this.parts[part].setMatrixAt(i, m.multiply(this.local[part])); }
  /** A length of leg hung from `a` toward `b`. Right legs are left ones turned about, which keeps the pistons on the inside. */
  private bone(part: 'thigh' | 'shin', i: number, a: THREE.Vector3, b: THREE.Vector3, side: number) {
    Y.subVectors(a, b).normalize(); X.copy(RIGHT).addScaledVector(Y, -RIGHT.dot(Y)).normalize().multiplyScalar(side); Z.crossVectors(X, Y); this.set(part, i, M.makeBasis(X, Y, Z).scale(BIG).setPosition(a));
  }
  /** Drape a walker's shadow over the ground, a little downwind of the moon. */
  private shade(k: number, x: number, z: number, yaw: number) {
    const p = this.shades[k].geometry.attributes.position, cx = x + 12, cz = z - 13, sn = Math.sin(yaw), cs = Math.cos(yaw), n = SHADE + 1;
    for (let i = 0; i < n * n; i++) { const a = ((i % n) / SHADE - 0.5) * 27, b = (Math.floor(i / n) / SHADE - 0.5) * 40, gx = cx + cs * a + sn * b, gz = cz - sn * a + cs * b; p.setXYZ(i, gx, this.track.terrain(gx, gz).y + 0.25, gz); }
    p.needsUpdate = true;
  }

  /** `gaze` is the way the viewer looks: those well behind need not be drawn. */
  update(t: number, dt: number, eye: THREE.Vector3, gaze: THREE.Vector3) {
    let n = 0; this.turn = (this.turn + 1) % this.beats.length;
    this.beats.forEach((beat, k) => {
      const b = beat.body(t), dx = b.x - eye.x, dy = b.y - eye.y, dz = b.z - eye.z, far = Math.hypot(dx, dy, dz); this.shades[k].visible = far < 500; if (far > LOST) return;
      if (far < 500 && (k === this.turn || dt > 0.2)) this.shade(k, b.x, b.z, b.yaw);
      const drawn = dx * gaze.x + dy * gaze.y + dz * gaze.z > -45;
      if (drawn) {
        B.makeRotationFromEuler(E.set(b.pitch, b.yaw, b.roll)).scale(BIG).setPosition(b.x, b.y, b.z); RIGHT.setFromMatrixColumn(B, 0).normalize(); AHEAD.setFromMatrixColumn(B, 2).normalize();
        // The head searches slowly from side to side.
        this.set('head', n, H.makeRotationFromEuler(E.set(0.05 + 0.04 * Math.sin(t * 0.37 + k), 0.2 * Math.sin(t * 0.23 + k * 2), 0)).setPosition(NECK).premultiply(B));
        this.set('body', n, M.copy(B));
      }
      for (let i = 0; i < LEGS; i++) {
        const f = beat.foot(i, t), side = legSide(i), j = n * LEGS + i, id = k * LEGS + i;
        if (drawn) {
          B.makeRotationFromEuler(E.set(b.pitch, b.yaw, b.roll)).scale(BIG).setPosition(b.x, b.y, b.z); HIP.set(side * PLAN.out, 0, legAlong(i) / GRAND).applyMatrix4(B);
          UP.set(f.nx, 1, f.nz).normalize(); ANKLE.set(f.x, f.y - SINK, f.z).addScaledVector(UP, BUILD.ankle); knee(HIP, ANKLE, AHEAD, KNEE);
          this.bone('thigh', j, HIP, KNEE, side); this.bone('shin', j, KNEE, ANKLE, side);
          X.copy(RIGHT).addScaledVector(UP, -RIGHT.dot(UP)).normalize().multiplyScalar(side); Z.crossVectors(X, UP); this.set('foot', j, M.makeBasis(X, UP, Z).scale(BIG).setPosition(ANKLE));
        }
        if (f.down && this.steps[id] !== f.step && this.steps[id] >= 0 && far < 420) {
          for (let q = 0; q < 14; q++) { const a = Math.random() * 6.283, v = 2 + Math.random() * 2.6; this.powder.emit(f.x + Math.cos(a) * 3, f.y + 0.4, f.z + Math.sin(a) * 3, Math.cos(a) * v, 1.4 + Math.random() * 2, Math.sin(a) * v, 1.1 + Math.random() * 1.1, 1.4 + Math.random() * 1.2, this.snow, 0.36, 1.8); }
          this.onTread(new THREE.Vector3(f.x, f.y, f.z), far);
        }
        if (f.down) this.steps[id] = f.step;
      }
      if (drawn) n++;
    });
    for (const [k, m] of Object.entries(this.parts)) { m.count = n * (k === 'body' || k === 'head' ? 1 : LEGS); m.instanceMatrix.needsUpdate = true; m.visible = n > 0; }
    this.powder.update(dt);
  }
}
