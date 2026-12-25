import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Steps } from './Detail';

interface Item { s: number; m: THREE.Matrix4; c?: THREE.Color }

/**
 * Collects instances, then emits one InstancedMesh per stretch of track so the
 * renderer can cull everything behind the camera or beyond the fog.
 */
export class Instancer {
  private items: Item[] = [];
  constructor(
    private geo: THREE.BufferGeometry, private mat: THREE.Material,
    private opts: { cast?: boolean; receive?: boolean; chunk?: number; steps?: Steps } = {},
  ) {}
  add(s: number, m: THREE.Matrix4, c?: THREE.Color) { this.items.push({ s, m: m.clone(), c: c?.clone() }); }
  get count() { return this.items.length; }
  /** Returns, for each item in insertion order, the mesh and slot it landed in. */
  build(parent: THREE.Object3D) {
    const size = this.opts.chunk ?? 160;
    const buckets = new Map<number, number[]>();
    this.items.forEach((it, i) => {
      const b = Math.floor(it.s / size);
      if (!buckets.has(b)) buckets.set(b, []);
      buckets.get(b)!.push(i);
    });
    const where: { mesh: THREE.InstancedMesh; slot: number }[] = new Array(this.items.length);
    const meshes: { mesh: THREE.InstancedMesh; s: number }[] = [];
    for (const [b, idx] of buckets) {
      const mesh = new THREE.InstancedMesh(this.geo, this.mat, idx.length);
      idx.forEach((i, slot) => {
        mesh.setMatrixAt(slot, this.items[i].m);
        if (this.items[i].c) mesh.setColorAt(slot, this.items[i].c!);
        where[i] = { mesh, slot };
      });
      mesh.castShadow = !!this.opts.cast;
      mesh.receiveShadow = !!this.opts.receive;
      mesh.computeBoundingSphere(); if (this.opts.steps) mesh.userData.steps = this.opts.steps;
      parent.add(mesh);
      meshes.push({ mesh, s: (b + 0.5) * size });
    }
    return { where, meshes };
  }
}

const dummy = new THREE.Object3D();
export function xform(x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) {
  dummy.position.set(x, y, z);
  dummy.rotation.set(rx, ry, rz, 'YXZ');
  dummy.scale.set(sx, sy, sz);
  dummy.updateMatrix();
  return dummy.matrix;
}

const a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), zero = new THREE.Vector3();
const look = new THREE.Matrix4();
/** Unit box/cylinder (long axis z) stretched between two points. */
export function between(p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number }, w: number, h = w) {
  a.set(p.x, p.y, p.z); b.set(q.x, q.y, q.z);
  dummy.position.copy(a).add(b).multiplyScalar(0.5);
  dummy.scale.set(w, h, a.distanceTo(b));
  look.lookAt(zero, b.clone().sub(a), up);
  dummy.quaternion.setFromRotationMatrix(look);
  dummy.updateMatrix();
  return dummy.matrix;
}

/** Merge simple indexed/non-indexed geometries that share position/normal/(uv|color). */
export function merge(parts: { g: THREE.BufferGeometry; m?: THREE.Matrix4; color?: THREE.ColorRepresentation }[]) {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [];
  const c = new THREE.Color();
  for (const p of parts) {
    let g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
    if (p.m) g = g.applyMatrix4(p.m);
    pos.push(...(g.attributes.position.array as Float32Array));
    nor.push(...(g.attributes.normal.array as Float32Array));
    const n = g.attributes.position.count;
    if (g.attributes.uv) uv.push(...(g.attributes.uv.array as Float32Array)); else for (let i = 0; i < n; i++) uv.push(0, 0);
    if (p.color !== undefined) { c.set(p.color); for (let i = 0; i < n; i++) col.push(c.r, c.g, c.b); }
    else if (g.attributes.color) col.push(...(g.attributes.color.array as Float32Array));
    else for (let i = 0; i < n; i++) col.push(1, 1, 1);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

/** Many still meshes made into one for each material, so that each material is a single draw. */
export function fuse(group: THREE.Object3D) {
  const by = new Map<THREE.Material, THREE.Mesh[]>(); group.updateMatrixWorld(true);
  group.traverse((o) => { if (o instanceof THREE.Mesh) { const l = by.get(o.material); if (l) l.push(o); else by.set(o.material, [o]); } });
  return [...by].map(([mat, list]) => {
    const m = new THREE.Mesh(mergeGeometries(list.map((o) => (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld)))!, mat);
    m.castShadow = list.some((o) => o.castShadow); m.receiveShadow = list.some((o) => o.receiveShadow); return m;
  });
}
