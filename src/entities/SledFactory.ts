import * as THREE from 'three';
import { COLORS } from '../config';
import { BellRig } from '../physics/Bells';
import { woodTexture } from '../fx/textures';
import { bulbMaterial } from '../track/LightsBuilder';
import { between, xform } from '../track/instancing';
import { SleighBells } from './SleighBells';

/** Height of the bed above the snow; dogs stand on it. */
export const DECK = 0.42;
export const RUNNER_X = 0.42;
const W = 1.06, BACK = 1.72, FRONT = -1.2;

/** Cedar toboggan: slatted bed sweeping into a curled prow, side rails, steam-bent runners, fairy lights. */
export class Sled {
  readonly root = new THREE.Group();
  /** Everything above the runners; rides the suspension. */
  readonly bed = new THREE.Group();
  private bulbs: THREE.InstancedMesh;
  private hues: THREE.Color[] = [];
  private c = new THREE.Color();
  private bells = new SleighBells();

  constructor() {
    const map = woodTexture();
    const stain = (color: number, rough = 0.62) => new THREE.MeshStandardMaterial({ color, map, roughness: rough });
    const cedar = stain(0xd08a4e), dark = stain(0x94592f), pale = stain(0xe2a062);
    const snow = new THREE.MeshStandardMaterial({ color: 0xeaf2ff, roughness: 0.9 });

    // The prow curl: a path in the y/z plane, shared by slats and rails.
    const curlPts: [number, number][] = [];
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI * 1.18, r = 0.4 - 0.1 * (i / 16);
      curlPts.push([FRONT - Math.sin(a) * r * 1.05, DECK + 0.4 - Math.cos(a) * r]);
    }
    const ribbon = (x: number, w: number, mat: THREE.Material, th = 0.035) => {
      const path = [[BACK, DECK] as [number, number], [0.7, DECK] as [number, number], [-0.3, DECK] as [number, number], ...curlPts];
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      let run = 0;
      path.forEach(([z, y], i) => {
        const [pz, py] = path[Math.max(0, i - 1)], [nz, ny] = path[Math.min(path.length - 1, i + 1)];
        const dz = nz - pz, dy = ny - py, l = Math.hypot(dz, dy), oy = -dz / l * -1, oz = dy / l * -1;
        run += Math.hypot(z - pz, y - py);
        // Inner face, outer face, with bevel-free sides.
        const ny1 = -oy, nz1 = -oz;
        const c = [[x - w / 2, 0], [x + w / 2, 0], [x + w / 2, th], [x - w / 2, th]] as const;
        for (const [cx, d] of c) { pos.push(cx, y + ny1 * d * -1, z + nz1 * d * -1); uv.push(run * 0.7, cx * 3 + d * 4); }
      });
      for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < 4; k++) {
        const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c2 = a + 4, d = b + 4;
        idx.push(a, c2, b, b, c2, d);
      }
      const e = (path.length - 1) * 4; idx.push(e, e + 2, e + 1, e, e + 3, e + 2, 0, 1, 2, 0, 2, 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      const flat = g.toNonIndexed(); flat.computeVertexNormals();
      (mat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      const m = new THREE.Mesh(flat, mat); m.castShadow = m.receiveShadow = true; this.bed.add(m);
    };
    const slats = 7;
    for (let i = 0; i < slats; i++) { const w = (W - 0.06) / slats; ribbon(-W / 2 + 0.03 + w * (i + 0.5), w - 0.014, i % 2 ? cedar : pale); }

    const bar = (p: [number, number, number], q: [number, number, number], w: number, h: number, mat: THREE.Material, parent: THREE.Object3D = this.bed) => {
      // Box with grain running lengthwise.
      const g = new THREE.BoxGeometry(1, 1, 1);
      const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i) * 0.8, u.getX(i) * 0.3);
      const m = new THREE.Mesh(g, mat);
      m.applyMatrix4(between({ x: p[0], y: p[1], z: p[2] }, { x: q[0], y: q[1], z: q[2] }, w, h));
      m.castShadow = m.receiveShadow = true; parent.add(m); return m;
    };
    // Side rails rise toward the prow, two boards and a cap.
    const railTop: [number, number, number][] = [];
    for (const sd of [-1, 1]) {
      const x = sd * (W / 2 + 0.015);
      bar([x, DECK + 0.09, BACK], [x, DECK + 0.1, FRONT - 0.12], 0.045, 0.15, cedar);
      bar([x, DECK + 0.255, BACK], [x, DECK + 0.29, FRONT - 0.28], 0.045, 0.13, pale);
      bar([x, DECK + 0.345, BACK + 0.04], [x, DECK + 0.4, FRONT - 0.34], 0.085, 0.05, dark);
      for (const z of [BACK - 0.03, 0.95, 0.15, -0.65, FRONT]) bar([x + sd * 0.035, DECK - 0.05, z], [x + sd * 0.035, DECK + 0.37, z], 0.07, 0.05, dark);
      railTop.push([x + sd * 0.06, DECK + 0.33, BACK], [x + sd * 0.06, DECK + 0.385, FRONT - 0.32]);
      // Curled cheek on each side of the prow.
      const shape = curlPts.map(([z, y]) => new THREE.Vector3(x, y, z));
      const cheek = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(shape), 40, 0.036, 8), dark); cheek.castShadow = true; this.bed.add(cheek);
    }
    // Tail board.
    bar([-W / 2, DECK + 0.1, BACK], [W / 2, DECK + 0.1, BACK], 0.045, 0.17, cedar);
    bar([-W / 2, DECK + 0.27, BACK], [W / 2, DECK + 0.27, BACK], 0.045, 0.13, pale);
    bar([-W / 2 - 0.04, DECK + 0.355, BACK], [W / 2 + 0.04, DECK + 0.355, BACK], 0.085, 0.05, dark);
    bar([-W / 2, curlPts[16][1], curlPts[16][0]], [W / 2, curlPts[16][1], curlPts[16][0]], 0.05, 0.05, dark);
    // A dusting of snow in the corners of the bed.
    for (const [x, z, r] of [[-0.38, 1.5, 0.12], [0.4, 0.75, 0.09], [-0.4, -0.35, 0.1], [0.36, 1.6, 0.08]]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 6), snow); m.scale.y = 0.28; m.position.set(x, DECK + 0.02, z); this.bed.add(m);
    }

    // Runners: a long blade swept up at the front, on splayed struts.
    for (const sd of [-1, 1]) {
      const x = sd * RUNNER_X, pts = [[1.95, 0.05], [1.5, 0.035], [0.5, 0.035], [-0.7, 0.035], [-1.25, 0.06], [-1.65, 0.2], [-1.9, 0.46], [-1.86, 0.66]].map(([z, y]) => new THREE.Vector3(x, y, z));
      const blade = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.035, -0.032), new THREE.Vector2(0.035, -0.032), new THREE.Vector2(0.035, 0.032), new THREE.Vector2(-0.035, 0.032)]), { steps: 60, extrudePath: new THREE.CatmullRomCurve3(pts) });
      const m = new THREE.Mesh(blade, stain(0xb8763d)); m.castShadow = true; this.root.add(m);
      for (const z of [1.35, 0.3, -0.75]) bar([x, 0.05, z], [sd * 0.37, DECK - 0.01, z], 0.06, 0.09, dark, this.root);
      bar([sd * W / 2, DECK + 0.3, FRONT - 0.33], [x, 0.62, -1.88], 0.035, 0.035, dark, this.root);
    }
    for (const z of [1.35, 0.3, -0.75]) bar([-0.48, DECK - 0.055, z], [0.48, DECK - 0.055, z], 0.09, 0.06, dark);

    // Fairy lights draped along both rails and across the back.
    const spots: THREE.Vector3[] = [], wire: THREE.Vector3[][] = [];
    const drape = (p: THREE.Vector3, q: THREE.Vector3, spans: number, per: number) => {
      const line: THREE.Vector3[] = [];
      for (let i = 0; i <= spans * 8; i++) {
        const f = i / (spans * 8), u = (i % 8) / 8;
        const v = p.clone().lerp(q, f); v.y -= 4 * u * (1 - u) * 0.15; line.push(v);
      }
      wire.push(line);
      for (let i = 0; i < spans * per; i++) {
        const f = (i + 0.5) / (spans * per), u = (f * spans) % 1;
        const v = p.clone().lerp(q, f); v.y -= 4 * u * (1 - u) * 0.15 + 0.045; spots.push(v);
      }
    };
    const V = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
    drape(V(railTop[0]), V(railTop[1]), 5, 3);
    drape(V(railTop[2]), V(railTop[3]), 5, 3);
    drape(new THREE.Vector3(-W / 2, DECK + 0.34, BACK + 0.06), new THREE.Vector3(W / 2, DECK + 0.34, BACK + 0.06), 2, 3);
    drape(new THREE.Vector3(-W / 2, curlPts[13][1] + 0.05, curlPts[13][0] - 0.06), new THREE.Vector3(W / 2, curlPts[13][1] + 0.05, curlPts[13][0] - 0.06), 2, 3);
    const green = new THREE.MeshStandardMaterial({ color: 0x14301f, roughness: 0.8 });
    for (const l of wire) this.bed.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(l), l.length * 2, 0.007, 4), green));
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 9, 8).scale(1, 1.55, 1), bulbMaterial(), spots.length);
    const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.014, 0.018, 0.035, 6), green, spots.length);
    spots.forEach((p, i) => {
      this.bulbs.setMatrixAt(i, xform(p.x, p.y, p.z)); caps.setMatrixAt(i, xform(p.x, p.y + 0.05, p.z));
      this.hues.push(new THREE.Color(COLORS.bulbs[i % COLORS.bulbs.length])); this.bulbs.setColorAt(i, this.c.set(0xffffff));
    });
    this.bulbs.frustumCulled = caps.frustumCulled = false;
    this.bed.add(this.bulbs, caps);

    this.bed.add(this.bells.group); this.root.add(this.bed);
  }

  update(t: number, glow: number, bells?: BellRig) {
    if (bells) this.bells.update(bells);
    for (let i = 0; i < this.hues.length; i++) {
      const b = 1.9 + 0.5 * Math.sin(t * 3 + i * 1.9) + glow * 2.2;
      this.bulbs.setColorAt(i, this.c.copy(this.hues[i]).multiplyScalar(b));
    }
    this.bulbs.instanceColor!.needsUpdate = true;
  }
}
