import * as THREE from 'three';

type Tint = THREE.ColorRepresentation;
const v = new THREE.Vector3(), n3 = new THREE.Vector3(), nm = new THREE.Matrix3(), tint = new THREE.Color();

/** Gathers many small pieces that share a material into one mesh. Textures are laid at a fixed size in metres. */
export class Kit {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private col: number[] = [];

  private put(p: THREE.Vector3, n: THREE.Vector3, u: number, w: number, r: number, g: number, b: number) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, w); this.col.push(r, g, b); }

  /** A box centred on `m`. `tile` is how many metres the texture spans, `turn` lays its grain along z, `top` darkens it toward the eaves. */
  box(m: THREE.Matrix4, w: number, h: number, d: number, color: Tint, tile: number, { turn = false, top = 1 } = {}) {
    tint.set(color); const { r, g, b } = tint, half = [w / 2, h / 2, d / 2], shift = (m.elements[12] * 0.37 + m.elements[13]) % 1;
    for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
      const a = axis === 0 ? 2 : 0, c = axis === 1 ? 2 : 1, flip = (axis === 0 ? -1 : axis === 1 ? -1 : 1) * s; // a runs across the face and c up it
      n3.set(0, 0, 0).setComponent(axis, s).transformDirection(m);
      for (const [i, j] of flip > 0 ? [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] : [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) {
        v.setComponent(axis, s * half[axis]).setComponent(a, i * half[a]).setComponent(c, j * half[c]); const p = (i * half[a]) / tile + shift, q = (j * half[c]) / tile, k = axis !== 1 && j > 0 ? top : 1;
        this.put(v.applyMatrix4(m), n3, turn ? q : p, turn ? p : q, r * k, g * k, b * k);
      }
    }
  }
  /** The triangle of wall under a roof, `z` out from the middle of `m` and facing `side`. */
  gable(m: THREE.Matrix4, w: number, rise: number, base: number, z: number, side: number, color: Tint, tile: number, turn: boolean) {
    tint.set(color); const c = tint, pts = [[-w / 2, 0], [w / 2, 0], [0, rise]]; if (side < 0) pts.reverse(); n3.set(0, 0, side).transformDirection(m);
    for (const [x, y] of pts) { const k = y ? 0.6 : 0.85; this.put(v.set(x, base + y, z).applyMatrix4(m), n3, (turn ? y : x) / tile, (turn ? x : y) / tile, c.r * k, c.g * k, c.b * k); }
  }
  /** One rectangle facing +z of `m`, `out` in front of it, showing the part of the texture given as [u0, v0, u1, v1]. */
  quad(m: THREE.Matrix4, w: number, h: number, out: number, [u0, v0, u1, v1]: [number, number, number, number], c: THREE.Color) {
    n3.set(0, 0, 1).transformDirection(m); for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) this.put(v.set((i - 0.5) * w, (j - 0.5) * h, out).applyMatrix4(m), n3, i ? u1 : u0, j ? v1 : v0, c.r, c.g, c.b);
  }
  /** Any geometry. Its own vertex colours are kept unless `color` is given; `uv` pins every vertex to one spot of the texture. */
  geo(src: THREE.BufferGeometry, m: THREE.Matrix4, color?: Tint, uv?: [number, number]) {
    const p = src.attributes.position, n = src.attributes.normal, t = src.attributes.uv, k = src.attributes.color, idx = src.index; nm.getNormalMatrix(m); if (color !== undefined) tint.set(color); const { r, g, b } = tint;
    for (let i = 0, count = idx ? idx.count : p.count; i < count; i++) {
      const j = idx ? idx.getX(i) : i; v.fromBufferAttribute(p, j).applyMatrix4(m); n3.fromBufferAttribute(n, j).applyMatrix3(nm).normalize();
      if (color === undefined) this.put(v, n3, 0, 0, k.getX(j), k.getY(j), k.getZ(j)); else this.put(v, n3, uv ? uv[0] : t ? t.getX(j) : 0, uv ? uv[1] : t ? t.getY(j) : 0, r, g, b);
    }
  }
  /** A smooth surface through a grid of points. */
  sheet(grid: THREE.Vector3[][], color: Tint, flip: boolean, uv?: [number, number][][]) {
    tint.set(color); const c = tint, R = grid.length, C = grid[0].length, a = new THREE.Vector3(), b = new THREE.Vector3(), wrap = grid[0][0].distanceTo(grid[R - 1][0]) < 1e-4, normals = grid.map((row, j) => row.map((_, i) => {
      a.subVectors(grid[j][Math.min(C - 1, i + 1)], grid[j][Math.max(0, i - 1)]); b.subVectors(j < R - 1 ? grid[j + 1][i] : wrap ? grid[1][i] : grid[j][i], j ? grid[j - 1][i] : wrap ? grid[R - 2][i] : grid[j][i]);
      return new THREE.Vector3().crossVectors(flip ? b : a, flip ? a : b).normalize();
    }));
    const up = normals.flat().reduce((s, q) => s + q.y, 0) < 0 ? -1 : 1; for (const q of normals.flat()) q.multiplyScalar(up); // snow always lies face up
    for (let j = 0; j < R - 1; j++) for (let i = 0; i < C - 1; i++) for (const [p, q] of up * (flip ? 1 : -1) > 0 ? [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) { const t = uv?.[j + p][i + q] ?? [0, 0]; this.put(grid[j + p][i + q], normals[j + p][i + q], t[0], t[1], c.r, c.g, c.b); }
  }
  /** Close off the end of a sheet with a flat cap facing `side` along z of `m`. */
  fan(edge: THREE.Vector3[], color: Tint, m: THREE.Matrix4, side: number) {
    tint.set(color); const c = tint; n3.set(0, 0, side).transformDirection(m); const n = n3.clone(), o = edge[0].clone().lerp(edge[edge.length - 1], 0.5);
    for (let i = 0; i < edge.length - 1; i++) for (const p of [o, edge[i], edge[i + 1]]) this.put(p, n, 0, 0, c.r, c.g, c.b);
  }
  build(mat: THREE.Material) {
    const g = new THREE.BufferGeometry(), f = (a: number[], k: number) => new THREE.Float32BufferAttribute(a, k); g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('color', f(this.col, 3));
    this.pos = []; this.nor = []; this.uv = []; this.col = []; return new THREE.Mesh(g, mat);
  }
}
