import * as THREE from 'three';
import { RAMPS, SIGNS, TRACK } from '../config';
import { signTexture, softDot, woodTexture } from '../fx/textures';
import type { Quality } from '../quality';
import { mulberry32, noise2, smoothstep } from '../utils';
import { auroraGLSL, auroraUniforms } from './Aurora';
import { between, Instancer, merge, xform } from './instancing';
import { rockGeometry, rockMaterial } from './Rocks';
import type { SideRoute } from './SideRoute';
import type { Line } from './Line';
import { PINE_LO, pineGeometry, pineMaterial, pineRadius } from './Pines';
import type { Track } from './TrackSpline';

function caneTexture() {
  const el = document.createElement('canvas'); el.width = 64; el.height = 64;
  const c = el.getContext('2d')!;
  c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#d81f2f';
  c.beginPath(); c.moveTo(0, 0); c.lineTo(32, 0); c.lineTo(64, 64); c.lineTo(32, 64); c.fill();
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 1);
  return t;
}

export class Props {
  private canes: { mesh: THREE.InstancedMesh; slot: number; base: THREE.Matrix4; heading: number }[] = [];
  private falling: { i: number; t: number; dir: number }[] = [];
  private lod: { hi: THREE.InstancedMesh; lo: THREE.InstancedMesh; s: number; route?: SideRoute }[] = [];

  constructor(private track: Track, scene: THREE.Object3D, q: Quality) {
    this.buildTrees(scene, q); for (const r of track.sides) if (r.kind === 'pines') this.buildForest(r, scene, q); else this.buildCrags(r, scene, q);
    this.buildClods(scene, q);
    this.buildCanes(scene);
    this.buildRamps(scene);
    this.buildSigns(scene);
  }

  private buildTrees(scene: THREE.Object3D, q: Quality) {
    const { track } = this, rnd = mulberry32(2024);
    const mat = pineMaterial(), his = [1, 2, 3].map((i) => pineGeometry(i)), los = [1, 2, 3].map((i) => pineGeometry(i, PINE_LO));
    const hi = his.map((g) => new Instancer(g, mat, { cast: true, chunk: 100 }));
    const lo = los.map((g) => new Instancer(g, mat, { chunk: 100 }));
    const far = new Instancer(los[0], mat, { chunk: 260 });
    const tint = new THREE.Color();
    let placed = 0, guard = 0;
    while (placed < q.trees && guard++ < q.trees * 6) {
      const s = -80 + rnd() * 2850, side = rnd() < 0.5 ? -1 : 1;
      const near = rnd() < 0.42;
      const u = side * (near ? 13 + rnd() ** 1.4 * 38 : 45 + rnd() ** 1.25 * 330);
      const c = track.centre(s), x = c.x + Math.cos(near ? c.heading : 0) * u, z = c.z + Math.sin(near ? c.heading : 0) * u;
      // Thin the woods into clumps and keep the village and the opening vista clear.
      if (noise2(x * 0.022 + 50, z * 0.022) < -0.32) continue;
      const dv = Math.hypot(s - 2285, u);
      if (dv < 135 || (s > 2130 && Math.abs(u) < 60)) continue;
      if (s < 260 && Math.abs(u) < 26 && rnd() < 0.6) continue;
      const t = track.terrain(x, z);
      if (Math.abs(t.lat) < 12.4) continue;
      if (track.sides.some((r) => { const h = r.shape(x, z); return h && Math.abs(h.lat) < r.halfWidth(h.s) + (r.kind === 'gully' && h.weight > 0 ? 11 : 1.4); })) continue;
      const k = (0.62 + rnd() ** 1.6 * 0.85) * (Math.abs(u) < 17 ? 0.85 : 1);
      const m = xform(x, t.y - 0.25, z, rnd() * 6.28, k, k * (0.9 + rnd() * 0.3), k, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06);
      const b = 0.82 + rnd() * 0.3; tint.setRGB(b, b, b);
      if (Math.abs(u) > 85) far.add(s, m, tint);
      else { const i = Math.floor(rnd() * 3); hi[i].add(s, m, tint); lo[i].add(s, m, tint); }
      placed++;
    }
    for (let i = 0; i < 3; i++) {
      const h = hi[i].build(scene).meshes, l = lo[i].build(scene).meshes;
      h.forEach((e, j) => { l[j].mesh.visible = false; this.lod.push({ hi: e.mesh, lo: l[j].mesh, s: e.s }); });
    }
    far.build(scene);
  }

  /** Pairs of detailed and simple instances, swapped by distance, that belong to one side route. */
  private pairs(his: THREE.BufferGeometry[], los: THREE.BufferGeometry[], mat: THREE.Material, route: SideRoute, scene: THREE.Object3D) {
    const hi = his.map((g) => new Instancer(g, mat, { cast: true, receive: true, chunk: 60 })), lo = los.map((g) => new Instancer(g, mat, { chunk: 60 }));
    return {
      add: (i: number, s: number, m: THREE.Matrix4, c?: THREE.Color) => { hi[i].add(s, m, c); lo[i].add(s, m, c); },
      build: () => hi.forEach((h, i) => { const l = lo[i].build(scene).meshes; h.build(scene).meshes.forEach((e, j) => { e.mesh.visible = false; this.lod.push({ hi: e.mesh, lo: l[j].mesh, s: e.s, route }); }); }),
    };
  }

  /** Close-set pines on both sides of a trail, a few in the middle of it, and more to hide where it begins. */
  private buildForest(r: SideRoute, scene: THREE.Object3D, q: Quality) {
    const rnd = mulberry32(511), seeds = [1, 2, 3], set = this.pairs(seeds.map((i) => pineGeometry(i)), seeds.map((i) => pineGeometry(i, PINE_LO)), pineMaterial(), r, scene), tint = new THREE.Color(), dense = q.trees / 3000;
    const plant = (s: number, lat: number, k: number) => {
      const w = r.toWorld(s, lat, 0), t = this.track.terrain(w.x, w.z); if (Math.abs(t.lat) < 12.6) return;
      const b = 0.74 + rnd() * 0.32; tint.setRGB(b, b, b);
      set.add(Math.floor(rnd() * 3), r.progress(s), xform(w.x, t.y - 0.25, w.z, rnd() * 6.28, k, k * (0.95 + rnd() * 0.3), k, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06), tint);
    };
    for (const side of [-1, 1]) for (let s = 14; s < r.length - 40; s += 2.7 + rnd() * 2.6) {
      const w = r.halfWidth(s), k = 0.58 + rnd() * 0.5; plant(s, side * (w + 0.75 + k * 0.9 + rnd() * 1.2), k);
      for (let d = 5 + rnd() * 3; d < 34; d += (4.5 + rnd() * 6) / dense) plant(s + rnd() * 3, side * (w + d), 0.7 + rnd() * 0.75);
    }
    for (const o of r.obstacles) plant(o.s, o.lat, 0.5 + (o.s % 1) * 0.12);
    set.build();
  }

  /** Broken rock: boulders on the bed, slabs in the walls, and rubble and lonely pines along the tops. */
  private buildCrags(r: SideRoute, scene: THREE.Object3D, q: Quality) {
    const rnd = mulberry32(733), seeds = [1, 2, 3, 4], rocks = this.pairs(seeds.map((i) => rockGeometry(i, 7)), seeds.map((i) => rockGeometry(i, 3)), rockMaterial(), r, scene), tint = new THREE.Color();
    const lay = (s: number, lat: number, k: number, sink: number, tall = 1) => {
      const w = r.toWorld(s, lat, 0), t = this.track.terrain(w.x, w.z); if (Math.abs(t.lat) < 14) return;
      const b = 0.75 + rnd() * 0.5; tint.setRGB(b, b, b); rocks.add(Math.floor(rnd() * 4), r.progress(s), xform(w.x, t.y - k * sink, w.z, rnd() * 6.28, k * (0.85 + rnd() * 0.4), k * tall, k * (0.85 + rnd() * 0.4), 0, 0), tint);
    };
    for (const o of r.obstacles) lay(o.s, o.lat, o.r * 1.12, 0.12);
    const step = 2.1 * Math.sqrt(3000 / q.trees);
    for (const side of [-1, 1]) for (let s = 60; s < r.length - 60; s += step * (0.6 + rnd() * 0.8)) {
      const w = r.halfWidth(s), tight = 1 - smoothstep(2.4, 4.6, w);
      { const k = 0.5 + rnd() ** 2 * 1.5; lay(s, side * (w + 0.75 + k * 0.85 + rnd() * 1.4), k, 0.25, 1 + tight * rnd()); }
      if (rnd() < 0.5) { const k = 0.9 + rnd() * 1.7; lay(s, side * (w + 3.4 + k * 0.5 + rnd() * 2.5), k, 0.35, 1 + tight * (0.4 + rnd() * 1.3)); }
      if (rnd() < 0.3) lay(s, side * (w + 7 + rnd() * 16), 0.4 + rnd() ** 2 * 1.9, 0.3);
    }
    rocks.build();
    const pines = new Instancer(pineGeometry(2, PINE_LO), pineMaterial(), { cast: true, chunk: 120 });
    for (let s = 40; s < r.length - 60; s += 7 + rnd() * 9) {
      const lat = (rnd() < 0.5 ? -1 : 1) * (r.halfWidth(s) + 8 + rnd() * 16), w = r.toWorld(s, lat, 0), t = this.track.terrain(w.x, w.z); if (Math.abs(t.lat) < 13) continue;
      const k = 0.45 + rnd() * 0.5; pines.add(r.progress(s), xform(w.x, t.y - 0.2, w.z, rnd() * 6.28, k, k * 1.15, k, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.2));
    }
    pines.build(scene);
  }

  /** Broken lumps of snow kicked to the sides of the piste, in spills rather than evenly. */
  private buildClods(scene: THREE.Object3D, q: Quality) {
    const { track } = this, rnd = mulberry32(404), g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.28 * noise2(x * 2.1 + 4, z * 2.1 + y * 1.6); p.setXYZ(i, x * k, y * k * 0.8, z * k); }
    const inst = new Instancer(g, new THREE.MeshStandardMaterial({ color: 0xdfe9f8, roughness: 0.9, flatShading: true }), { receive: true, chunk: 110 }), n = q.trees * 1.6;
    for (let i = 0; i < n; i++) {
      const s = 5 + rnd() * (TRACK.length - 20), side = rnd() < 0.5 ? -1 : 1, spill = noise2(s * 0.06, side * 4 + 20); if (spill < rnd() - 0.55) continue;
      const lat = side * (8.6 - rnd() ** 1.7 * (spill > 0.35 ? 6.5 : 3)), k = 0.035 + rnd() ** 4 * 0.2 * smoothstep(2.5, 6, Math.abs(lat)); if (RAMPS.some((r) => s > r.s - 1 && s < r.s + r.len + 1)) continue;
      const w = track.toWorld(s, lat); inst.add(s, xform(w.x, w.y + k * 0.15, w.z, rnd() * 6.28, k, k * (0.7 + rnd() * 0.4), k));
    }
    inst.build(scene);
  }

  private buildCanes(scene: THREE.Object3D) {
    const pts = [new THREE.Vector3(0, -0.4, 0), new THREE.Vector3(0, 0.6, 0), new THREE.Vector3(0, 1.35, 0)];
    for (let i = 1; i <= 9; i++) { const a = Math.PI - (i / 9) * Math.PI * 1.08; pts.push(new THREE.Vector3(0.3 + Math.cos(a) * 0.3, 1.35 + Math.sin(a) * 0.32, 0)); }
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.075, 9);
    const mat = new THREE.MeshStandardMaterial({ map: caneTexture(), roughness: 0.28 });
    const inst = new Instancer(geo, mat, { cast: true, chunk: 400 });
    const meta: { base: THREE.Matrix4; heading: number }[] = [];
    for (const g of this.track.gates) for (const side of [-1, 1]) {
      const lat = g.lat + (side * g.gap) / 2, w = this.track.toWorld(g.s, lat), h = this.track.heading(g.s);
      const base = xform(w.x, w.y, w.z, -h + (side > 0 ? Math.PI : 0), 1.12).clone();
      inst.add(g.s, base); meta.push({ base, heading: h });
    }
    this.canes = inst.build(scene).where.map((w, i) => ({ ...w, ...meta[i] }));
  }

  private buildRamps(scene: THREE.Object3D) {
    const map = woodTexture();
    const deck = new THREE.MeshStandardMaterial({ color: 0xa06a3a, map, roughness: 0.8 });
    const side = new THREE.MeshStandardMaterial({ color: 0x6b4526, map, roughness: 0.9 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xe6eefb, roughness: 0.85 });
    for (const r of RAMPS) {
      const planks = 9, P = (t: number, l: number, dy = 0) => {
        const s = r.s + t * r.len, w = this.track.toWorld(s, r.lat + l, this.track.surface(s, r.lat + l * 0.98) + dy);
        return w;
      };
      for (let i = 0; i < planks; i++) {
        const l = -r.w / 2 + (r.w * (i + 0.5)) / planks;
        const cuts = 4, e0 = i % 2 ? 0 : -0.012, e1 = 0.995 + (i % 3) * 0.012;
        for (let k = 0; k < cuts; k++) {
          const t0 = k === 0 ? e0 + 0.001 : k / cuts, t1 = k === cuts - 1 ? e1 - 0.02 : (k + 1) / cuts;
          const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), deck);
          m.applyMatrix4(between(P(Math.max(0.004, t0), l, -0.035), P(Math.min(0.995, t1), l, -0.035), r.w / planks - 0.035, 0.085));
          m.castShadow = m.receiveShadow = true; scene.add(m);
        }
      }
      // Trestle under the lip.
      for (const l of [-r.w / 2 + 0.12, 0, r.w / 2 - 0.12]) {
        const top = P(0.965, l, -0.09), s = r.s + r.len * 0.965;
        const foot = { ...top, y: this.track.surface(s, r.lat + l) - this.track.rampHeight(s, r.lat + l) - 0.4 };
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), side);
        const hh = top.y - foot.y; m.position.set(top.x, (top.y + foot.y) / 2, top.z); m.scale.set(0.16, hh, 0.16);
        m.castShadow = true; scene.add(m);
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), side);
      cross.applyMatrix4(between(P(0.97, -r.w / 2, -0.2), P(0.97, r.w / 2, -0.2), 0.12, 0.2)); cross.castShadow = true; scene.add(cross);
      // Packed snow shoulders that match the physical side slope.
      for (const sd of [-1, 1]) {
        const pos: number[] = [], idx: number[] = [], n = 12;
        for (let i = 0; i <= n; i++) {
          const t = Math.min(0.998, Math.max(0.002, i / n)), s = r.s + t * r.len;
          for (let j = 0; j <= 4; j++) {
            const l = r.lat + sd * (r.w / 2 - 0.06 + j * 0.22), w = this.track.toWorld(s, l);
            pos.push(w.x, w.y - (j === 0 ? 0.03 : j === 4 ? 0.08 : 0.0), w.z);
          }
        }
        for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j, b = a + 5; if (sd > 0) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1); }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        const m = new THREE.Mesh(g, snow); m.receiveShadow = m.castShadow = true; scene.add(m);
      }
    }
  }

  private buildSigns(scene: THREE.Object3D) {
    const face = new THREE.MeshStandardMaterial({ map: signTexture(['BUMP', 'AHEAD!']), roughness: 0.8, emissive: 0xffffff, emissiveMap: signTexture(['BUMP', 'AHEAD!']), emissiveIntensity: 0.16 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5f4028, roughness: 0.9 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xeef4ff, roughness: 0.9 });
    SIGNS.forEach((s, i) => {
      const side = i % 2 ? 1 : -1, lat = side * 7.9, w = this.track.toWorld(s, lat);
      const g = new THREE.Group();
      g.position.set(w.x, w.y, w.z);
      g.rotation.y = -this.track.heading(s) - side * 0.22;
      g.rotation.z = 0.05 * side;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.13), wood); post.position.y = 0.9;
      const board = new THREE.Mesh(new THREE.BoxGeometry(1.95, 1.2, 0.09), [wood, wood, wood, wood, face, wood]); board.position.set(0, 1.85, 0.1);
      const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 1.8, 4, 8), snow); cap.rotation.z = Math.PI / 2; cap.scale.z = 1.1; cap.position.set(0, 2.47, 0.09);
      for (const m of [post, board, cap]) { m.castShadow = true; g.add(m); }
      scene.add(g);
    });
  }

  knock(gate: number, side: number) {
    const i = gate * 2 + (side > 0 ? 1 : 0);
    if (!this.falling.some((f) => f.i === i)) this.falling.push({ i, t: 0, dir: side });
  }
  reset() {
    for (const f of this.falling) { const c = this.canes[f.i]; c.mesh.setMatrixAt(c.slot, c.base); c.mesh.instanceMatrix.needsUpdate = true; }
    this.falling = [];
  }

  private tilt = new THREE.Matrix4();
  private axis = new THREE.Vector3();
  update(s: number, dt: number, line: Line) {
    for (const t of this.lod) {
      // Side routes only need their finery while the sled is on them, or can see in at the ends.
      const near = t.route ? t.s > s - 60 && t.s < s + 125 && (line === t.route || (s < t.route.spec.from + 45 && t.s < t.route.spec.from + 75) || t.s > t.route.spec.to - 45) : t.s > s - 90 && t.s < s + 170;
      t.hi.visible = near; t.lo.visible = !near;
    }
    for (const f of this.falling) {
      if (f.t >= 1) continue;
      f.t = Math.min(1, f.t + dt * 2.6);
      const c = this.canes[f.i], a = 1.42 * (1 - (1 - f.t) ** 2 * Math.cos(f.t * 9));
      // Topple forward along the track, hinged at the snow line.
      this.axis.set(Math.cos(c.heading), 0, Math.sin(c.heading));
      this.tilt.makeRotationAxis(this.axis, -a);
      const m = c.base.clone(), p = new THREE.Vector3().setFromMatrixPosition(m);
      m.setPosition(0, 0, 0).premultiply(this.tilt).setPosition(p);
      c.mesh.setMatrixAt(c.slot, m); c.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

function windowTexture() {
  const el = document.createElement('canvas'); el.width = el.height = 64;
  const c = el.getContext('2d')!;
  const g = c.createRadialGradient(32, 38, 4, 32, 32, 42);
  g.addColorStop(0, '#fff0b8'); g.addColorStop(1, '#ff9a34');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#3a2210'; c.fillRect(29, 0, 6, 64); c.fillRect(0, 29, 64, 5); c.strokeStyle = '#3a2210'; c.lineWidth = 8; c.strokeRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/**
 * The glowing goal. While far away it is drawn nearer than it is, along the true sight line,
 * so it reads clearly from the summit; by 150 m out it sits exactly where it belongs.
 */
export class Village {
  readonly group = new THREE.Group();
  readonly origin = new THREE.Vector3();
  private skirt: THREE.Mesh;
  private treeBulbs!: THREE.InstancedMesh;
  private halo!: THREE.Sprite;
  private t = 0;

  constructor(private track: Track, scene: THREE.Object3D) {
    const treeS = TRACK.length + 92, o = track.toWorld(treeS, 0);
    this.origin.set(o.x, o.y, o.z);
    const rnd = mulberry32(12);
    const box = new THREE.BoxGeometry(1, 1, 1);
    const roofG = new THREE.BufferGeometry();
    { // Unit gable prism: ridge along z, base at y=0.
      const p = [[-.5, 0, .5], [.5, 0, .5], [0, 1, .5], [-.5, 0, -.5], [.5, 0, -.5], [0, 1, -.5]];
      const f = [[0, 1, 2], [4, 3, 5], [1, 4, 5], [1, 5, 2], [3, 0, 2], [3, 2, 5], [0, 3, 4], [0, 4, 1]];
      roofG.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap((i) => p[i]), 3));
      roofG.computeVertexNormals();
    }
    const solids: Parameters<typeof merge>[0] = [], windows: THREE.Matrix4[] = [];
    const local = (x: number, z: number) => track.terrain(o.x + x, o.z + z).y - o.y;
    const M = (x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number) => xform(x, y, z, ry, sx, sy, sz).clone();

    const house = (x: number, z: number, ry: number, w: number, d: number, h: number) => {
      const y = local(x, z) - 0.5, root = M(x, y, z, ry, 1, 1, 1);
      const put = (g: THREE.BufferGeometry, m: THREE.Matrix4, color: number) => solids.push({ g, m: root.clone().multiply(m), color });
      const wall = [0x8a5a34, 0x9c6a3e, 0x7a4b2c, 0xb48a5c, 0x94512f][Math.floor(rnd() * 5)];
      const rh = w * 0.5;
      put(box, M(0, h / 2, 0, 0, w, h, d), wall);
      put(roofG, M(0, h, 0, 0, w, rh * 0.98, d), wall);
      put(box, M(0, 0.4, 0, 0, w + 0.3, 0.9, d + 0.3), 0x6b6a72);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(box, M((sx * w) / 2, h / 2, (sz * d) / 2, 0, 0.28, h, 0.28), 0x4b2d18);
      put(box, M(0, h, d / 2 + 0.02, 0, w, 0.22, 0.12), 0x4b2d18);
      // Thick snow roof, one slab a side.
      const slope = Math.hypot(w / 2 + 0.6, (w / 2 + 0.6)), ang = Math.PI / 4;
      for (const sd of [-1, 1]) {
        const m = M((sd * (w / 2 + 0.5)) / 2, h + rh / 2 + 0.02, 0, 0, 1, 1, 1)
          .multiply(new THREE.Matrix4().makeRotationZ(-sd * ang)).multiply(new THREE.Matrix4().makeScale(slope, 0.5, d + 1.1));
        put(box, m, 0xe9f1fd);
      }
      put(box, M(w * 0.24, h + rh * 0.95, -d * 0.2, 0, 0.8, 1.9, 0.8), 0x6f4a3c);
      put(box, M(w * 0.24, h + rh * 0.95 + 1.02, -d * 0.2, 0, 1, 0.24, 1), 0xeef4ff);
      put(box, M(0, 1.35, d / 2 + 0.05, 0, 1.1, 2.1, 0.12), 0x5d2016);
      const win = (wx: number, wy: number, wz: number, r: number, k = 1) => windows.push(root.clone().multiply(M(wx, wy, wz, r, 1.0 * k, 1.15 * k, 1)));
      const floors = h > 5 ? 2 : 1;
      for (let f = 0; f < floors; f++) {
        const wy = 1.75 + f * 2.5;
        for (const sx of [-1, 1]) win(sx * w * 0.32, wy, d / 2 + 0.07, 0);
        for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) win(sx * (w / 2 + 0.07), wy, (i - 1) * d * 0.3, (sx * Math.PI) / 2);
      }
      win(0, h + rh * 0.36, d / 2 + 0.09, 0, 0.85);
      win(0, h * 0.55 + 1, -d / 2 - 0.07, Math.PI);
    };

    // Two rows lining the run-out, then a crowd climbing the hill behind the tree.
    const spots: [number, number][] = [];
    const tryPut = (x: number, z: number, gap: number) => {
      if (spots.some(([a, b]) => Math.hypot(a - x, b - z) < gap)) return false;
      spots.push([x, z]); return true;
    };
    for (let i = 0; i < 6; i++) for (const sd of [-1, 1]) {
      const x = sd * (18.5 + rnd() * 3 + (i === 5 ? 3 : 0)), z = 84 - i * 17 + rnd() * 3;
      if (tryPut(x, z, 11)) house(x, z, -sd * (Math.PI / 2 - 0.25 + rnd() * 0.2), 6.5 + rnd() * 1.5, 8 + rnd() * 2, 4 + rnd() * 2.4);
    }
    for (let i = 0; i < 260 && spots.length < 50; i++) {
      const a = Math.PI + rnd() * Math.PI, r = 27 + rnd() ** 0.8 * 78;
      const x = Math.cos(a) * r * 1.15, z = Math.sin(a) * r + 14;
      if (Math.abs(x) < 16 && z > -20) continue;
      if (tryPut(x, z, 13.5)) house(x, z, Math.atan2(-x, -z + 40) + (rnd() - 0.5) * 0.5, 6.5 + rnd() * 2.5, 8 + rnd() * 3, 4 + rnd() * 2.6);
    }

    { // Church with a lit spire on the hill.
      const x = -17, z = -46, y = local(x, z) - 0.6;
      house(x, z - 7, 0.18, 8.5, 14, 6.5);
      const g = (gg: THREE.BufferGeometry, m: THREE.Matrix4, color: number) => solids.push({ g: gg, m, color });
      g(box, M(x, y + 6.5, z + 1.5, 0.18, 4.4, 13, 4.4), 0xb59a78);
      g(new THREE.ConeGeometry(3.5, 9.5, 4, 1).rotateY(Math.PI / 4), M(x, y + 17.6, z + 1.5, 0.18, 1, 1, 1), 0x56708f);
      g(new THREE.ConeGeometry(2.2, 5.9, 4, 1).rotateY(Math.PI / 4), M(x, y + 19.7, z + 1.5, 0.18, 1, 1, 1), 0xe9f1fd);
      for (const h of [5, 10.6]) windows.push(M(x + 0.41, y + h, z + 3.75, 0.18, 1.5, 2.3, 1));
    }

    const lampSpots: [number, number][] = [];
    for (let z = 88; z > 14; z -= 13) lampSpots.push([-10.6, z], [10.6, z]);
    for (let a = 0; a < 9; a++) { const t = Math.PI + (a / 8) * Math.PI; lampSpots.push([Math.cos(t) * 17, Math.sin(t) * 17]); }
    const orbs: THREE.Matrix4[] = [];
    for (const [x, z] of lampSpots) {
      const y = local(x, z);
      solids.push({ g: new THREE.CylinderGeometry(0.07, 0.11, 3.4, 6), m: M(x, y + 1.6, z, 0, 1, 1, 1), color: 0x1c2126 });
      solids.push({ g: new THREE.ConeGeometry(0.36, 0.28, 8), m: M(x, y + 3.75, z, 0, 1, 1, 1), color: 0xeef4ff });
      orbs.push(M(x, y + 3.42, z, 0, 1, 1, 1));
    }
    // Pines tucked between the houses so the square feels wooded.
    const pines = new Instancer(pineGeometry(9), pineMaterial(), { cast: true, chunk: 1e6 });
    for (let i = 0, n = 0; i < 160 && n < 34; i++) {
      const a = rnd() * 6.28, r = 26 + rnd() * 92, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if ((Math.abs(x) < 13 && z > -10) || spots.some(([p, q]) => Math.hypot(p - x, q - z) < 7.5)) continue;
      pines.add(0, M(x, local(x, z) - 0.3, z, rnd() * 6, 0.7 + rnd() * 0.5, 0.7 + rnd() * 0.5, 0.7 + rnd() * 0.5)); n++;
    }
    pines.build(this.group).meshes.forEach((m) => { m.mesh.frustumCulled = false; });
    const big = new THREE.Mesh(pineGeometry(21, { whorls: 26, arms: 10, segs: 3, wide: 0.42 }), pineMaterial());
    big.position.y = -0.2; big.scale.setScalar(2.05); big.castShadow = true; big.frustumCulled = false; this.group.add(big);
    const mesh = new THREE.Mesh(merge(solids), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    this.group.add(mesh);

    const winMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: windowTexture(), color: new THREE.Color(2.7, 2.1, 1.6), side: THREE.DoubleSide }), windows.length);
    windows.forEach((m, i) => winMesh.setMatrixAt(i, m)); winMesh.frustumCulled = false; this.group.add(winMesh);
    const orbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.26, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2, 0.85) }), orbs.length);
    orbs.forEach((m, i) => orbMesh.setMatrixAt(i, m)); orbMesh.frustumCulled = false; this.group.add(orbMesh);

    // Tree lights spiral up the boughs to a gold star.
    const NB = 520, tb = (this.treeBulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.21, 6, 5), new THREE.MeshBasicMaterial(), NB));
    for (let i = 0; i < NB; i++) {
      const f = i / NB, a = i * 2.399, r = pineRadius(f) * 2.05 * 0.95;
      tb.setMatrixAt(i, M(Math.cos(a) * r, 1.7 + f * 15.2, Math.sin(a) * r, 0, 1, 1, 1));
      tb.setColorAt(i, new THREE.Color(1, 1, 1));
    }
    tb.frustumCulled = false; this.group.add(tb);
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.55 : 1.35; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const star = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: false }), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.7, 0.9) }));
    star.position.set(0, 19.4, -0.17); this.group.add(star);
    const lamp = new THREE.PointLight(0xffa040, 150, 70, 1.5); lamp.position.set(0, 9, 13); this.group.add(lamp);

    // Snowfield that stands in for the ground while the village is drawn close.
    this.skirt = new THREE.Mesh(new THREE.CircleGeometry(125, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 p; void main(){ float r = length(p) / 125.0; gl_FragColor = vec4(mix(vec3(0.75, 0.5, 0.3), vec3(0.3, 0.42, 0.6), smoothstep(0.1, 0.75, r)), 1.0 - smoothstep(0.45, 1.0, r));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }',
    }));
    this.skirt.position.y = -0.4; this.group.add(this.skirt);

    // Halo of town light on the haze, for the long view only.
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(1.0, 0.46, 0.13), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.halo.position.set(0, 14, 0); this.halo.scale.set(210, 78, 1); this.group.add(this.halo);
    this.buildFinish(scene);
    scene.add(this.group);
  }

  private buildFinish(scene: THREE.Object3D) {
    const { track } = this, s = TRACK.length, o = track.toWorld(s, 0), g = new THREE.Group();
    g.position.set(o.x, o.y, o.z); g.rotation.y = -track.heading(s);
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a4c28, map: woodTexture(), roughness: 0.85 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xeef4ff, roughness: 0.9 });
    for (const sd of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.75, 7.5, 0.75), wood); p.position.set(sd * 8, 2.7, 0); p.castShadow = true; g.add(p);
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 8), snow); c.scale.y = 0.6; c.position.set(sd * 8, 6.5, 0); g.add(c);
    }
    const banner = new THREE.Mesh(new THREE.BoxGeometry(16.6, 1.7, 0.4), [wood, wood, wood, wood, new THREE.MeshStandardMaterial({ map: finishTexture(), emissive: 0xffffff, emissiveMap: finishTexture(), emissiveIntensity: 0.3 }), wood]);
    banner.position.y = 5.5; banner.castShadow = true; g.add(banner);
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 16.2, 5, 10), snow); cap.rotation.z = Math.PI / 2; cap.position.y = 6.42; g.add(cap);
    const n = 60, bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 7, 5), new THREE.MeshBasicMaterial(), n * 2);
    const hues = [[3, 1.8, 0.7], [2.6, 0.3, 0.25], [0.3, 2.2, 0.6]];
    for (let i = 0; i < n * 2; i++) {
      const x = -8.2 + (16.4 * (i % n)) / (n - 1), h = hues[i % 3];
      bulbs.setMatrixAt(i, xform(x, i < n ? 4.6 : 6.35, 0.3)); bulbs.setColorAt(i, new THREE.Color(h[0], h[1], h[2]));
    }
    g.add(bulbs); scene.add(g);
  }

  update(cam: THREE.Vector3, dt: number) {
    const d = cam.distanceTo(this.origin), k = 1 + Math.max(0, d - 150) / 430;
    this.group.position.copy(this.origin).sub(cam).divideScalar(k).add(cam);
    this.skirt.visible = k > 1.02;
    this.halo.material.opacity = 0.34 * smoothstep(1.1, 2.4, k); this.halo.visible = k > 1.1;
    // Slow twinkle on the big tree.
    const was = Math.floor(this.t * 4); this.t += dt;
    if (Math.floor(this.t * 4) !== was || !this.treeBulbs.userData.lit) {
      this.treeBulbs.userData.lit = true;
      const c = new THREE.Color(), hues = [[2.6, 1.6, 0.6], [2.4, 0.25, 0.2], [0.25, 2, 0.5], [0.3, 0.9, 2.6], [2.6, 1.1, 0.2]];
      for (let i = 0; i < this.treeBulbs.count; i++) {
        const h = hues[i % 5], b = (i * 7 + was) % 6 === 0 ? 0.35 : 1.15; c.setRGB(h[0] * b, h[1] * b, h[2] * b); this.treeBulbs.setColorAt(i, c);
      }
      this.treeBulbs.instanceColor!.needsUpdate = true;
    }
  }
}

function finishTexture() {
  const el = document.createElement('canvas'); el.width = 1660; el.height = 170;
  const c = el.getContext('2d')!;
  c.fillStyle = '#8e1f26'; c.fillRect(0, 0, 1660, 170);
  c.strokeStyle = '#ffe2a8'; c.lineWidth = 8; c.strokeRect(12, 12, 1636, 146);
  c.fillStyle = '#fff4dc'; c.font = '900 108px "Avenir Next Condensed", "Arial Narrow", Arial, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('★   VILLAGE SQUARE   ★', 830, 90);
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Sky dome, stars and layered mountains. Follows the camera so it is never reached. */
export function buildSky(steps: number) {
  const g = new THREE.Group();
  const uniforms = auroraUniforms(); g.userData.time = uniforms.uT;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d;
      float h(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(vec3(i,0.)),h(vec3(i+vec2(1,0),0.)),f.x), mix(h(vec3(i+vec2(0,1),0.)),h(vec3(i+vec2(1,1),0.)),f.x), f.y); }
      ${auroraGLSL(steps)}
      void main(){
        vec3 v = normalize(d); float y = max(v.y, 0.0);
        vec3 zen = vec3(0.005, 0.014, 0.050), mid = vec3(0.016, 0.046, 0.118), hor = vec3(0.105, 0.195, 0.350);
        vec3 c = mix(hor, mid, smoothstep(0.0, 0.22, y)); c = mix(c, zen, smoothstep(0.15, 0.75, y));
        // Last light behind the village, down the valley.
        float az = max(0.0, dot(normalize(vec2(v.x, v.z)), vec2(0.0, -1.0)));
        c += vec3(0.30, 0.16, 0.10) * pow(az, 5.0) * exp(-y * 11.0);
        vec2 q = v.xz / (v.y + 0.25) * 2.2;
        float cl = n(q * 1.3) * 0.6 + n(q * 3.1 + 4.0) * 0.3 + n(q * 7.0) * 0.1;
        c = mix(c, vec3(0.10, 0.165, 0.29), smoothstep(0.5, 0.85, cl) * smoothstep(0.02, 0.2, y) * 0.55);
        vec3 sp = v * 170.0, id = floor(sp); float r = h(id);
        float st = step(0.9945, r) * smoothstep(0.42, 0.05, length(fract(sp) - 0.5));
        c += vec3(0.85, 0.92, 1.0) * st * smoothstep(0.1, 0.4, y) * (0.35 + 1.4 * h(id + 3.0)) * (1.0 - smoothstep(0.5, 0.8, cl));
        c += aurora(v, fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) * (1.0 - 0.45 * smoothstep(0.5, 0.85, cl));
        gl_FragColor = vec4(c, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>

      }`,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; g.add(sky);

  const layers = [
    { r: 2700, h: 330, base: 70, f: 5, near: [0.60, 0.72, 0.9], c: [0.215, 0.335, 0.52] },
    { r: 2500, h: 225, base: 10, f: 8, near: [0.4, 0.5, 0.66], c: [0.18, 0.29, 0.47] },
    { r: 2300, h: 150, base: 5, f: 12, near: [0.40, 0.62, 1.0], c: [0.15, 0.25, 0.42] },
  ];
  layers.forEach((L, li) => {
    const n = 420, pos: number[] = [], col: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, cx = Math.cos(a) * L.f, cz = Math.sin(a) * L.f;
      let e = 0, amp = 1, fr = 1;
      for (let o = 0; o < 5; o++) { e += (1 - Math.abs(noise2(cx * fr + li * 31, cz * fr + 9))) * amp; amp *= 0.48; fr *= 2.1; }
      const dip = 1 - 0.55 * smoothstep(0.86, 1, Math.cos(a + Math.PI / 2)); // open the valley straight ahead
      const h = L.base + L.h * (e / 1.95) ** 2 * dip;
      const x = Math.cos(a) * L.r, z = Math.sin(a) * L.r;
      pos.push(x, h, z, x, h - L.h * 0.35, z, x, -900, z);
      const j = 0.85 + 0.3 * (noise2(i * 0.9, li) * 0.5 + 0.5);
      col.push(L.near[0] * 0.42 * j, L.near[1] * 0.42 * j, L.near[2] * 0.48 * j, ...L.c, 0.15, 0.25, 0.42);
      if (i < n) { const k = i * 3; idx.push(k, k + 1, k + 3, k + 1, k + 4, k + 3, k + 1, k + 2, k + 4, k + 2, k + 5, k + 4); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide, depthWrite: false }));
    m.renderOrder = -9 + li; m.frustumCulled = false; g.add(m);
  });
  return g;
}
