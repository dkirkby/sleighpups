import * as THREE from 'three';

/** Where the viewer and the sled are, and what the moon's shadow box covers. */
export interface View { camera: THREE.Camera; sled: THREE.Vector3; shadow: THREE.OrthographicCamera; moon: THREE.Vector3 }

/** How far the camera may go, in metres and radians, before the lists are drawn up again. Tests allow for this much slack. */
const MOVE = 3, TURN = 0.05;

/**
 * Thousands of trees or rocks, sorted one at a time: only those in view (or throwing a shadow into it) are sent to the
 * graphics card, each as simply as its distance allows. Lists are remade every few metres rather than every frame.
 */
export class Scatter {
  /** Per shape: detailed and casting a shadow, detailed, simple, and barely there. */
  private sets: { at: Float32Array; tint: Float32Array; ball: Float32Array; n: number; mesh: THREE.InstancedMesh[] }[] = [];
  private items: { i: number; m: THREE.Matrix4; c: THREE.Color }[] = [];
  private eye = new THREE.Vector3(1e9, 0, 0); private gaze = new THREE.Vector3(); private look = new THREE.Vector3(); private was = 0;
  private planes = new THREE.Frustum(); private pv = new THREE.Matrix4(); private inv = new THREE.Matrix4();
  /** `levels[k][i]` is shape `i` drawn detailed (k = 0), simple (1) or distant (2). `simple` and `distant` are metres. */
  constructor(private levels: THREE.BufferGeometry[][], private mat: THREE.Material, private opts: { receive?: boolean; distant: number }) {}
  add(i: number, m: THREE.Matrix4, c: THREE.Color) { this.items.push({ i, m: m.clone(), c: c.clone() }); }

  build(scene: THREE.Object3D) {
    const p = new THREE.Vector3();
    this.levels[0].forEach((geo, i) => {
      const mine = this.items.filter((t) => t.i === i), n = mine.length, at = new Float32Array(n * 16), tint = new Float32Array(n * 3), ball = new Float32Array(n * 4); geo.computeBoundingSphere(); const b = geo.boundingSphere!;
      mine.forEach((t, j) => { t.m.toArray(at, j * 16); t.c.toArray(tint, j * 3); p.copy(b.center).applyMatrix4(t.m).toArray(ball, j * 4); ball[j * 4 + 3] = b.radius * t.m.getMaxScaleOnAxis(); });
      const mesh = [geo, geo, this.levels[1][i], this.levels[2][i]].map((g, k) => {
        const m = new THREE.InstancedMesh(g, this.mat, Math.max(1, n)); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3);
        for (const a of [m.instanceMatrix, m.instanceColor]) a.setUsage(THREE.DynamicDrawUsage);
        m.count = 0; m.frustumCulled = false; m.castShadow = k === 0; m.receiveShadow = !!this.opts.receive && k < 2; scene.add(m); return m;
      });
      this.sets.push({ at, tint, ball, n, mesh });
    });
    this.items = [];
  }

  /** `simple` is how far off, in metres, the detailed shape gives way to the plain one. */
  update({ camera, sled, shadow, moon }: View, simple: number) {
    camera.getWorldDirection(this.look);
    if (simple === this.was && camera.position.distanceToSquared(this.eye) < MOVE * MOVE && this.look.dot(this.gaze) > Math.cos(TURN)) return;
    this.eye.copy(camera.position); this.gaze.copy(this.look); this.was = simple;
    this.planes.setFromProjectionMatrix(this.pv.multiplyMatrices(camera.projectionMatrix, this.inv.copy(camera.matrixWorld).invert()));
    const { planes } = this.planes, { x: ex, y: ey, z: ez } = this.eye, far = this.opts.distant;
    // The moon's own right and up, to tell what stands inside its shadow box.
    const w = V.copy(moon).normalize(), r = R.set(0, 1, 0).cross(w).normalize(), u = U.copy(w).cross(r);
    for (const s of this.sets) {
      const n = [0, 0, 0, 0];
      for (let j = 0; j < s.n; j++) {
        const x = s.ball[j * 4], y = s.ball[j * 4 + 1], z = s.ball[j * 4 + 2], rad = s.ball[j * 4 + 3], d = Math.hypot(x - ex, y - ey, z - ez);
        const dx = x - sled.x, dy = y - sled.y, dz = z - sled.z, a = dx * r.x + dy * r.y + dz * r.z, b = dx * u.x + dy * u.y + dz * u.z, pad = rad + MOVE + 12;
        let k = d < simple ? 1 : d < far ? 2 : 3;
        if (k === 1 && a > shadow.left - pad && a < shadow.right + pad && b > shadow.bottom - pad && b < shadow.top + pad) k = 0;
        else {
          const slack = -(rad + MOVE + d * TURN * 1.3); let seen = true;
          for (let q = 0; q < 6 && seen; q++) { if (q === 4 || q === 5) continue; const P = planes[q]; seen = P.normal.x * x + P.normal.y * y + P.normal.z * z + P.constant > slack; }
          if (!seen) continue;
        }
        const m = s.mesh[k], o = n[k]++, to = m.instanceMatrix.array, tc = m.instanceColor!.array;
        for (let e = 0; e < 16; e++) to[o * 16 + e] = s.at[j * 16 + e];
        tc[o * 3] = s.tint[j * 3]; tc[o * 3 + 1] = s.tint[j * 3 + 1]; tc[o * 3 + 2] = s.tint[j * 3 + 2];
      }
      s.mesh.forEach((m, k) => {
        m.count = n[k]; m.visible = n[k] > 0; if (!n[k]) return;
        for (const [a, size] of [[m.instanceMatrix, 16], [m.instanceColor!, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, n[k] * size); a.needsUpdate = true; }
      });
    }
  }
}
const V = new THREE.Vector3(), R = new THREE.Vector3(), U = new THREE.Vector3();
