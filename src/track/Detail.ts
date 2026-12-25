import * as THREE from 'three';

/** What to draw instead once the viewer is `at` metres away: a simpler shape, or null for nothing at all. */
export type Steps = { at: number; geo: THREE.BufferGeometry | null }[];

/** Swaps far-off meshes for simpler ones. Anything with `userData.steps` when this is made takes part. */
export class Detail {
  private list: { mesh: THREE.Mesh; box: THREE.Box3; steps: Steps; full: THREE.BufferGeometry }[] = [];
  constructor(scene: THREE.Object3D) {
    scene.updateMatrixWorld(true);
    scene.traverse((o) => { if (o.userData.steps) this.list.push({ mesh: o as THREE.Mesh, box: new THREE.Box3().setFromObject(o), steps: o.userData.steps, full: (o as THREE.Mesh).geometry }); });
  }
  update(eye: THREE.Vector3) {
    for (const { mesh, box, steps, full } of this.list) {
      const d = box.distanceToPoint(eye); let geo: THREE.BufferGeometry | null = full;
      for (const s of steps) if (d > s.at) geo = s.geo;
      mesh.visible = !!geo; if (geo) mesh.geometry = geo;
    }
  }
}
