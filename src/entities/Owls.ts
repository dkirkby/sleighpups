import * as THREE from 'three';
import { TRACK } from '../config';
import type { Line } from '../track/Line';
import type { Track } from '../track/TrackSpline';
import { clamp } from '../utils';
import { Owl, owlMaterials } from './Owl';
import { soar, SWOOPS, swoop, swoopTime } from './owlPaths';

const tmp = new THREE.Vector3();

/** Three owls. Two wheel over the valley while a third pays the sled a visit. */
export class Owls {
  readonly group = new THREE.Group();
  readonly list: Owl[];
  visitor = -1; private kind = 'escort'; private side = 1; private clock = 0; private wait = 3.5; private t = 0; private turn = 0; private called = false;
  /** Set by main. `at` may be an owl on the wing, and is followed. */
  onHoot: (kind: 'call' | 'duet', at: THREE.Vector3, volume: number, delay: number) => void = () => {};

  constructor(private track: Track, scene: THREE.Object3D) {
    const mats = owlMaterials(); this.list = [0, 1, 2].map(() => new Owl(mats)); this.list.forEach((o) => this.group.add(o.root)); scene.add(this.group);
  }
  /** Begin a visit now. */
  visit(kind?: string, side?: number) {
    const kinds = Object.keys(SWOOPS); this.visitor = this.turn % this.list.length; this.kind = kind ?? kinds[this.turn % kinds.length]; this.turn++;
    this.side = side ?? (Math.random() < 0.5 ? -1 : 1); this.clock = 0; this.called = false;
  }
  /** Come and look, before long. */
  soon() { if (this.visitor < 0) this.wait = Math.min(this.wait, 2.5); }
  restart() { this.visitor = -1; this.wait = 4; this.list.forEach((o) => { o.fresh = true; }); }

  /** Somewhere across the valley, `side` of the way the camera faces. */
  private yonder(camera: THREE.Camera, side: number) { const p = new THREE.Vector3(side * 115, 0, -110).applyQuaternion(camera.quaternion).setY(18); return p.add(camera.position); }

  update(sled: { s: number; lat: number; y: number; line: Line; progress: number }, look: THREE.Vector3, camera: THREE.Camera, dt: number) {
    if (dt <= 0) return;
    this.t += dt;
    // No swooping among the rooftops: finish visits before the village, then circle above the tree.
    const village = clamp((sled.progress - TRACK.length + 200) / 200, 0, 1);
    if (this.visitor < 0) {
      this.wait -= dt;
      if (this.wait <= 0 && sled.progress < TRACK.length - 300) this.visit();
      else if (this.wait < -5 && village === 1) { this.wait = 11; const o = this.list[this.turn++ % this.list.length]; this.onHoot('call', o.pos, 1, 0); this.onHoot('duet', this.yonder(camera, -1), 0.45, 3.4); }
    }
    else {
      this.clock += dt;
      if (!this.called && this.clock > 1.5) {
        this.called = true; const o = this.list[this.visitor], side = tmp.copy(o.pos).applyMatrix4(camera.matrixWorldInverse).x > 0 ? 1 : -1;
        this.onHoot('call', o.pos, 1, 0); this.onHoot('duet', this.yonder(camera, -side), 0.45, 3.6); // a pair answers from across the valley
      }
      if (this.clock > swoopTime(this.kind)) { this.visitor = -1; this.wait = 3.5 + Math.random() * 4; }
    }
    this.list.forEach((o, i) => {
      const want = i === this.visitor ? swoop(this.kind, this.side, this.clock) : soar(i, this.t);
      if (i !== this.visitor) want.up += village * 9;
      o.fly(this.track, sled.line, sled, want, look, dt);
    });
  }
  /** The nearest owl, for the pups to stare at. */
  nearest(from: THREE.Vector3) { return this.list.reduce((a, b) => (a.pos.distanceToSquared(from) < b.pos.distanceToSquared(from) ? a : b)); }
}
