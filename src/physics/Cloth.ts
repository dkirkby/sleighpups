import * as THREE from 'three';
import { CLOTH } from '../config';
import { noise2 } from '../utils';

/**
 * Position-based (Verlet) cloth and rope, simulated in world space so they feel the sled's real
 * motion: they trail because the air is standing still, whip when it swerves, and float when it falls.
 */
export class Particles3 {
  readonly p: Float32Array; readonly q: Float32Array; // current and previous positions
  readonly links: { a: number; b: number; len: number; k: number }[] = [];
  readonly pinned: Uint8Array;
  /** Length of the previous step, which turns (p - q) into a velocity whatever the frame rate. */
  h = CLOTH.dt;
  constructor(readonly n: number) { this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.pinned = new Uint8Array(n); }
  link(a: number, b: number, len: number, k = 1) { this.links.push({ a, b, len, k }); }
  place(i: number, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0) {
    const h = (this.h = CLOTH.dt); this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.q[i * 3] = x - vx * h; this.q[i * 3 + 1] = y - vy * h; this.q[i * 3 + 2] = z - vz * h;
  }
  /** Move a pinned particle, keeping its velocity honest for whatever hangs off it. */
  pin(i: number, x: number, y: number, z: number) {
    for (let k = 0; k < 3; k++) this.q[i * 3 + k] = this.p[i * 3 + k];
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
  }
  /**
   * Remove stretching speed along each structural link, conserving momentum. Wire and wool do not
   * ring like elastic: without this a rope that is jerked taut recoils and overtakes the sled.
   */
  calm(amount: number, sweeps: number) {
    const { p, q, pinned } = this;
    for (let it = 0; it < sweeps; it++) for (const l of this.links) {
      if (l.k < 1) continue;
      const a = l.a * 3, b = l.b * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d2 = dx * dx + dy * dy + dz * dz || 1e-9;
      const wa = pinned[l.a] ? 0 : 1, wb = pinned[l.b] ? 0 : 1; if (!wa && !wb) continue;
      const rate = ((p[b] - q[b] - p[a] + q[a]) * dx + (p[b + 1] - q[b + 1] - p[a + 1] + q[a + 1]) * dy + (p[b + 2] - q[b + 2] - p[a + 2] + q[a + 2]) * dz) / d2;
      const f = (rate * amount) / (wa + wb);
      q[a] -= dx * f * wa; q[a + 1] -= dy * f * wa; q[a + 2] -= dz * f * wa;
      q[b] += dx * f * wb; q[b + 1] += dy * f * wb; q[b + 2] += dz * f * wb;
    }
  }
  /** Gauss-Seidel distance constraints, sweeping away from the pinned end. */
  solve(iterations: number) {
    const { p, pinned } = this;
    for (let it = 0; it < iterations; it++) for (const l of this.links) {
      const a = l.a * 3, b = l.b * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const wa = pinned[l.a] ? 0 : 1, wb = pinned[l.b] ? 0 : 1; if (!wa && !wb) continue;
      const f = ((d - l.len) / d) * l.k / (wa + wb);
      p[a] += dx * f * wa; p[a + 1] += dy * f * wa; p[a + 2] += dz * f * wa;
      p[b] -= dx * f * wb; p[b + 1] -= dy * f * wb; p[b + 2] -= dz * f * wb;
    }
  }
}

/** Still air plus gusts that grow with speed, as eddies peel off the sled. */
export function wind(out: THREE.Vector3, x: number, y: number, z: number, t: number, speed: number) {
  const a = 0.5 + speed * 0.13;
  return out.set(noise2(x * 0.7 + t * 5, z * 0.7) * a, noise2(z * 0.8 + 40, y + t * 6) * a * 0.75, noise2(x * 0.6 + 90, z * 0.5 - t * 4) * a * 0.6);
}

const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3(), air = new THREE.Vector3(), at = new THREE.Vector3();

/** One loose end of a scarf: a three-strand ribbon with real aerodynamic lift and drag on its face. */
export class ScarfTail {
  static readonly W = 3;
  readonly sim: Particles3;
  readonly mesh: THREE.Mesh;
  private geo = new THREE.BufferGeometry();
  private from = new THREE.Matrix4(); private to = new THREE.Matrix4(); private fresh = true;

  constructor(map: THREE.Texture, private rows: number, private length: number, private width: number, private offset: THREE.Vector3) {
    const W = ScarfTail.W; this.sim = new Particles3(rows * W);
    const s = this.sim, dl = length / (rows - 1), dw = width / (W - 1), diag = Math.hypot(dl, dw);
    for (let r = 0; r < rows; r++) for (let c = 0; c < W; c++) {
      const i = r * W + c; if (r === 0) s.pinned[i] = 1;
      if (r) s.link(i - W, i, dl);
      if (c) s.link(i - 1, i, dw);
      if (r && c) s.link(i - W - 1, i, diag, 0.5);
      if (r && c < W - 1) s.link(i - W + 1, i, diag, 0.5);
      if (r > 1) s.link(i - 2 * W, i, dl * 2, 0.045); // wool resists folding, a little
    }
    const uv: number[] = [], idx: number[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < W; c++) uv.push((r / (rows - 1)) * length * 5.5, (c / (W - 1)) * 0.5);
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < W - 1; c++) { const i = r * W + c; idx.push(i, i + W, i + 1, i + 1, i + W, i + W + 1); }
    // Fringe: short tapered tassels continuing the last row.
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((rows * W + 12) * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (let k = 0; k < 4; k++) { const b = rows * W + k * 3; uv.push(0.1, 0, 0.1, 0.1, 0.1, 0.05); idx.push(b, b + 2, b + 1); }
    this.geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, new THREE.MeshStandardMaterial({ map, roughness: 0.95, side: THREE.DoubleSide }));
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
  }
  reset() { this.fresh = true; }

  private anchor(m: THREE.Matrix4, c: number) { return at.set(this.offset.x, this.offset.y + (c - 1) * (this.width / 2) * 0.55, this.offset.z).applyMatrix4(m); }

  /** Set where the knot is going this frame. `steps` substeps follow. */
  aim(knot: THREE.Matrix4, vel: THREE.Vector3) {
    this.from.copy(this.to); this.to.copy(knot);
    if (this.fresh) {
      this.fresh = false; this.from.copy(knot);
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < 3; c++) {
        const a = this.anchor(knot, c), d = (this.length * r) / (this.rows - 1);
        this.sim.place(r * 3 + c, a.x - d * 0.3, a.y - d * 0.55, a.z + d * 0.6, vel.x, vel.y, vel.z);
      }
    }
  }
  private mix = new THREE.Vector3();
  step(f: number, t: number, speed: number, balls: THREE.Vector4[], ground: number, h = CLOTH.dt) {
    const { sim: s, rows } = this, W = 3, was = s.h, { p, q } = s; s.h = h;
    for (let c = 0; c < W; c++) { this.mix.copy(this.anchor(this.from, c)); this.mix.lerp(this.anchor(this.to, c), f); s.pin(c, this.mix.x, this.mix.y, this.mix.z); }
    for (let r = 1; r < rows; r++) for (let c = 0; c < W; c++) {
      const i = (r * W + c) * 3, up = ((r - 1) * W + c) * 3, l = (r * W + Math.max(0, c - 1)) * 3, rr = (r * W + Math.min(W - 1, c + 1)) * 3;
      e1.set(p[i] - p[up], p[i + 1] - p[up + 1], p[i + 2] - p[up + 2]); e2.set(p[rr] - p[l], p[rr + 1] - p[l + 1], p[rr + 2] - p[l + 2]);
      nrm.crossVectors(e1, e2).normalize();
      let vx = (p[i] - q[i]) / was, vy = (p[i + 1] - q[i + 1]) / was, vz = (p[i + 2] - q[i + 2]) / was;
      wind(air, p[i], p[i + 1], p[i + 2], t, speed);
      const ux = air.x - vx, uy = air.y - vy, uz = air.z - vz, un = ux * nrm.x + uy * nrm.y + uz * nrm.z;
      // Pressure acts along the face normal, skin friction along the flow. Capped so a step never overshoots the wind.
      const press = Math.sign(un) * Math.min(Math.abs(un) * 0.8, CLOTH.scarfPressure * un * un * h), skin = Math.min(0.8, CLOTH.scarfSkin * h);
      vx += nrm.x * press + ux * skin; vy += nrm.y * press + uy * skin - CLOTH.gravity * h; vz += nrm.z * press + uz * skin;
      q[i] = p[i]; q[i + 1] = p[i + 1]; q[i + 2] = p[i + 2];
      p[i] += vx * h; p[i + 1] += vy * h; p[i + 2] += vz * h;
    }
    s.solve(CLOTH.scarfIterations); s.calm(0.5, 1);
    for (let i = W * 2; i < s.n; i++) {
      const j = i * 3;
      for (const b of balls) {
        const dx = p[j] - b.x, dy = p[j + 1] - b.y, dz = p[j + 2] - b.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < b.w * b.w && d2 > 1e-8) { const k = b.w / Math.sqrt(d2); p[j] = b.x + dx * k; p[j + 1] = b.y + dy * k; p[j + 2] = b.z + dz * k; }
      }
      if (p[j + 1] < ground) p[j + 1] = ground;
    }
  }
  draw() {
    const P = this.geo.attributes.position as THREE.BufferAttribute, a = P.array as Float32Array, n = this.sim.n, W = 3, { p } = this.sim;
    a.set(p);
    const e = (this.rows - 1) * W * 3, u = (this.rows - 2) * W * 3;
    for (let k = 0; k < 4; k++) {
      const b = (n + k * 3) * 3;
      for (let x = 0; x < 3; x++) {
        const L = p[e + x], R = p[e + 6 + x], dir = (p[e + 3 + x] - p[u + 3 + x]) * 1.0;
        a[b + x] = L + (R - L) * (k * 0.25 + 0.02); a[b + 3 + x] = L + (R - L) * (k * 0.25 + 0.2); a[b + 6 + x] = L + (R - L) * (k * 0.25 + 0.11) + dir;
      }
    }
    P.needsUpdate = true; this.geo.computeVertexNormals();
  }
}

/** A string of lights dragged behind the sled: a heavy rope that skips and slides over the snow. */
export class LightRope {
  readonly sim: Particles3;
  readonly group = new THREE.Group();
  /** Glow on the snow; turned down when there is no HDR pipeline to absorb overlapping pools. */
  spill = 1;
  private from = new THREE.Vector3(); private to = new THREE.Vector3(); private fresh = true;
  private wire = new THREE.BufferGeometry(); private bulbs: THREE.InstancedMesh; private pools: THREE.InstancedMesh;
  private hues: THREE.Color[] = []; private c = new THREE.Color(); private o = new THREE.Object3D();
  private groundY: Float32Array;
  private seg: number;
  private static R = 5;

  constructor(readonly n: number, readonly length: number, private side: number, palette: number[], bulbMat: THREE.Material, dot: THREE.Texture, private ground: (x: number, z: number) => number) {
    this.sim = new Particles3(n); this.seg = length / (n - 1); this.groundY = new Float32Array(n);
    this.sim.pinned[0] = 1;
    for (let i = 1; i < n; i++) { this.sim.link(i - 1, i, this.seg); if (i > 1) this.sim.link(i - 2, i, this.seg * 2, 0.02); }
    const R = LightRope.R, idx: number[] = [];
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < R; k++) { const a = i * R + k, b = i * R + ((k + 1) % R); idx.push(a, b, a + R, b, b + R, a + R); }
    for (const at of ['position', 'normal']) this.wire.setAttribute(at, new THREE.BufferAttribute(new Float32Array(n * R * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.wire.setIndex(idx);
    const w = new THREE.Mesh(this.wire, new THREE.MeshStandardMaterial({ color: 0x1d4a30, roughness: 0.7 })); w.castShadow = true; w.frustumCulled = false;
    // Bulbs hang from their socket at the origin.
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.04, 9, 8).scale(1, 1.55, 1).translate(0, -0.075, 0), bulbMat, n - 1);
    const caps = (this.caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.024, 0.045, 6).translate(0, -0.015, 0), new THREE.MeshStandardMaterial({ color: 0x14301f }), n - 1));
    this.pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: dot, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, fog: false }), n - 1);
    for (let i = 0; i < n - 1; i++) { this.hues.push(new THREE.Color(palette[(i + (side > 0 ? 2 : 0)) % palette.length])); this.bulbs.setColorAt(i, this.c.set(0xffffff)); this.pools.setColorAt(i, this.c); }
    for (const m of [this.bulbs, caps, this.pools]) m.frustumCulled = false;
    this.group.add(w, this.bulbs, caps, this.pools);
  }
  private caps: THREE.InstancedMesh;
  reset() { this.fresh = true; }
  aim(a: THREE.Vector3, vel: THREE.Vector3, back: THREE.Vector3) {
    this.from.copy(this.to); this.to.copy(a);
    if (this.fresh) {
      this.fresh = false; this.from.copy(a);
      // Lay it out behind at exactly its natural length: any stretch here would snap it forward.
      const lay = (d: number, out: THREE.Vector3) => {
        const sway = Math.sin(d * 1.6 + this.side) * 0.16 * Math.min(1, d) + this.side * d * 0.05;
        const x = a.x + back.x * d - back.z * sway, z = a.z + back.z * d + back.x * sway;
        return out.set(x, Math.max(this.ground(x, z) + 0.035, a.y - d * 1.3), z);
      };
      let d = 0; this.s1.copy(a);
      for (let i = 0; i < this.n; i++) {
        if (i) { d += this.seg * 0.6; for (let k = 0; k < 12; k++) d += (this.seg * 0.999 - lay(d, this.s2).distanceTo(this.s1)) * 0.7; this.s1.copy(lay(d, this.s2)); }
        this.sim.place(i, this.s1.x, this.s1.y, this.s1.z, vel.x, vel.y, vel.z);
      }
    }
  }
  step(f: number, t: number, speed: number, h = CLOTH.dt) {
    const { p, q } = this.sim, was = this.sim.h, clear = 0.03; this.sim.h = h;
    this.o.position.lerpVectors(this.from, this.to, f); this.sim.pin(0, this.o.position.x, this.o.position.y, this.o.position.z);
    for (let i = 1; i < this.n; i++) {
      const j = i * 3; let vx = (p[j] - q[j]) / was, vy = (p[j + 1] - q[j + 1]) / was, vz = (p[j + 2] - q[j + 2]) / was;
      wind(air, p[j], p[j + 1], p[j + 2], t, speed);
      // Flow along the wire barely grips it; flow across it, bulbs and all, pushes with the square of speed.
      // That is what makes a towed string settle in behind instead of swinging like a pendulum.
      const nx = i < this.n - 1 ? j + 3 : j; e1.set(p[nx] - p[j - 3], p[nx + 1] - p[j - 2], p[nx + 2] - p[j - 1]).normalize();
      e2.set(air.x - vx, air.y - vy, air.z - vz); const along = e2.dot(e1); nrm.copy(e2).addScaledVector(e1, -along);
      const kt = CLOTH.ropeDrag * h, low = p[j + 1] - this.groundY[i] < 0.02 ? CLOTH.ropePlough : 0;
      const kn = Math.min(0.5, (CLOTH.ropeCross * nrm.length() + low) * h);
      vx += e1.x * along * kt + nrm.x * kn; vy += e1.y * along * kt + nrm.y * kn - CLOTH.gravity * h; vz += e1.z * along * kt + nrm.z * kn;
      q[j] = p[j]; q[j + 1] = p[j + 1]; q[j + 2] = p[j + 2];
      p[j] += vx * h; p[j + 1] += vy * h; p[j + 2] += vz * h;
    }
    this.sim.solve(CLOTH.ropeIterations); this.sim.calm(1, 4);
    for (let i = 1; i < this.n; i++) {
      const j = i * 3, g = this.ground(p[j], p[j + 2]) + clear; this.groundY[i] = g;
      if (p[j + 1] >= g) continue;
      // Contact: a small bounce, and snow friction on the sliding speed.
      const pen = g - p[j + 1], vy = p[j + 1] - q[j + 1], vx = p[j] - q[j], vz = p[j + 2] - q[j + 2], v = Math.hypot(vx, vz);
      const keep = v > 1e-6 ? Math.max(0, 1 - (CLOTH.ropeFriction * (pen + CLOTH.gravity * h * h)) / v) : 0;
      p[j + 1] = g; q[j + 1] = g + Math.min(0, vy + pen) * 0.15; q[j] = p[j] - vx * keep; q[j + 2] = p[j + 2] - vz * keep;
    }
  }
  private tan = new THREE.Vector3(); private s1 = new THREE.Vector3(); private s2 = new THREE.Vector3(); private down = new THREE.Vector3(0, -1, 0); private dir = new THREE.Vector3();
  draw(t: number, glow: number, slope: THREE.Quaternion) {
    const { p } = this.sim, R = LightRope.R, P = this.wire.attributes.position as THREE.BufferAttribute, N = this.wire.attributes.normal as THREE.BufferAttribute, r = 0.013;
    for (let i = 0; i < this.n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(this.n - 1, i + 1) * 3, j = i * 3;
      this.tan.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]).normalize();
      this.s1.set(-this.tan.z, 0, this.tan.x); if (this.s1.lengthSq() < 1e-4) this.s1.set(1, 0, 0); this.s1.normalize(); this.s2.crossVectors(this.tan, this.s1);
      for (let k = 0; k < R; k++) {
        const w = (k / R) * 6.2832, c = Math.cos(w), s = Math.sin(w), x = this.s1.x * c + this.s2.x * s, y = this.s1.y * c + this.s2.y * s, z = this.s1.z * c + this.s2.z * s;
        P.setXYZ(i * R + k, p[j] + x * r, p[j + 1] + y * r, p[j + 2] + z * r); N.setXYZ(i * R + k, x, y, z);
      }
      if (!i) continue;
      // Sockets are fixed around the wire at varied angles; gravity swings each bulb down until snow gets in the way.
      const w = i * 2.4, lift = Math.max(0, 1 - (p[j + 1] - this.groundY[i]) / 0.12);
      this.dir.copy(this.s1).multiplyScalar(Math.cos(w)).addScaledVector(this.s2, Math.sin(w) * 0.5);
      this.dir.y = this.dir.y * (1 - lift) - 1.1 * (1 - lift) + 0.12 * lift; this.dir.normalize();
      this.o.position.set(p[j], p[j + 1], p[j + 2]); this.o.quaternion.setFromUnitVectors(this.down, this.dir); this.o.scale.setScalar(1); this.o.updateMatrix();
      this.bulbs.setMatrixAt(i - 1, this.o.matrix); this.caps.setMatrixAt(i - 1, this.o.matrix);
      const tw = 0.72 + 0.28 * Math.sin(t * 4 + i * 1.7 + this.side), hue = this.hues[i - 1];
      this.bulbs.setColorAt(i - 1, this.c.copy(hue).multiplyScalar(2.3 * tw + glow * 2));
      const gap = Math.max(0, p[j + 1] - this.groundY[i]), fade = 1 / (1 + gap * gap * 9);
      this.o.position.y = this.groundY[i] + 0.02; this.o.quaternion.copy(slope); this.o.scale.setScalar(0.75 + gap); this.o.updateMatrix();
      this.pools.setMatrixAt(i - 1, this.o.matrix); this.pools.setColorAt(i - 1, this.c.copy(hue).multiplyScalar(0.3 * this.spill * fade * (tw + glow)));
    }
    P.needsUpdate = N.needsUpdate = true;
    for (const m of [this.bulbs, this.caps, this.pools]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
}
