import * as THREE from 'three';
import { RAMPS, SIGNS, TRACK } from '../config';
import { trodden } from '../entities/walkerGait';
import { signTexture, woodTexture } from '../fx/textures';
import type { Quality } from '../quality';
import { mulberry32, noise2, smoothstep } from '../utils';
import { auroraGLSL, auroraUniforms } from './Aurora';
import { between, fuse, Instancer, xform } from './instancing';
import { hang } from './Carvings';
import { rockGeometry, rockMaterial } from './Rocks';
import { NOOK, type SideRoute } from './SideRoute';
import type { Line } from './Line';
import { PINE_FAR, PINE_HI, PINE_LO, pineGeometry, pineMaterial } from './Pines';
import { Scatter, type View } from './Scatter';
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

const white = new THREE.Color(1, 1, 1);
const CLEAR = (track: Track, x: number, z: number): [number, number] => { const p = track.project(x, z); return [p.s, p.lat]; };

export class Props {
  private canes: { mesh: THREE.InstancedMesh; slot: number; base: THREE.Matrix4; heading: number }[] = [];
  private falling: { i: number; t: number; dir: number }[] = [];
  /** Trees and rocks, with how far off they are drawn in full: on their own route, and from anywhere else. */
  private woods: { set: Scatter; near: number; away: number; route?: SideRoute }[] = [];

  constructor(private track: Track, scene: THREE.Object3D, q: Quality) {
    this.buildTrees(scene, q); for (const r of track.sides) if (r.kind === 'pines') this.buildForest(r, scene, q); else this.buildCrags(r, scene, q);
    this.buildClods(scene, q);
    this.buildCanes(scene);
    this.buildRamps(scene);
    this.buildSigns(scene);
  }

  private buildTrees(scene: THREE.Object3D, q: Quality) {
    const { track } = this, rnd = mulberry32(2024);
    const wood = this.pines();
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
      if (track.sides.some((r) => { if (r.clearing(...CLEAR(track, x, z))) return true; const h = r.shape(x, z); return h && Math.abs(h.lat) < r.halfWidth(h.s) + (r.kind === 'gully' && h.weight > 0 ? 11 : 1.4); })) continue;
      const k = (0.62 + rnd() ** 1.6 * 0.85) * (Math.abs(u) < 17 ? 0.85 : 1);
      const m = xform(x, t.y - 0.25, z, rnd() * 6.28, k, k * (0.9 + rnd() * 0.3), k, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06);
      const b = 0.82 + rnd() * 0.3; tint.setRGB(b, b, b);
      placed++; if (trodden(track, x, z)) continue; // the walkers keep their own paths clear
      wood.add(Math.abs(u) > 85 ? 0 : Math.floor(rnd() * 3), m, tint);
    }
    wood.build(scene); this.woods.push({ set: wood, near: 135, away: 60 });
  }

  private trees = [PINE_HI, PINE_LO, PINE_FAR].map((q) => [1, 2, 3].map((i) => pineGeometry(i, q)));
  private pines(receive = false) { return new Scatter(this.trees, pineMaterial(), { receive, distant: 260 }); }

  /** Close-set pines on both sides of a trail, and a few in the middle of it, past the clearing where it begins. */
  private buildForest(r: SideRoute, scene: THREE.Object3D, q: Quality) {
    const rnd = mulberry32(511), set = this.pines(true), tint = new THREE.Color(), dense = q.trees / 3000;
    const plant = (s: number, lat: number, k: number) => {
      const w = r.toWorld(s, lat, 0), t = this.track.terrain(w.x, w.z); if (Math.abs(t.lat) < 12.6 || r.clearing(t.s, t.lat)) return;
      const b = 0.74 + rnd() * 0.32; tint.setRGB(b, b, b);
      set.add(Math.floor(rnd() * 3), xform(w.x, t.y - 0.25, w.z, rnd() * 6.28, k, k * (0.95 + rnd() * 0.3), k, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06), tint);
    };
    for (const side of [-1, 1]) for (let s = 14; s < r.length - 40; s += 2.7 + rnd() * 2.6) {
      const w = r.halfWidth(s), k = 0.58 + rnd() * 0.5; plant(s, side * (w + 0.75 + k * 0.9 + rnd() * 1.2), k);
      for (let d = 5 + rnd() * 3; d < 34; d += (4.5 + rnd() * 6) / dense) plant(s + rnd() * 3, side * (w + d), 0.7 + rnd() * 0.75);
    }
    for (const o of r.obstacles) plant(o.s, o.lat, 0.5 + (o.s % 1) * 0.12);
    set.build(scene); this.woods.push({ set, near: 90, away: 45, route: r });
  }

  /** Broken rock: boulders on the bed, slabs in the walls, and rubble and lonely pines along the tops. */
  private buildCrags(r: SideRoute, scene: THREE.Object3D, q: Quality) {
    const rnd = mulberry32(733), seeds = [1, 2, 3, 4], rocks = new Scatter([7, 3, 1].map((n) => seeds.map((i) => rockGeometry(i, n))), rockMaterial(), { receive: true, distant: 170 }), tint = new THREE.Color();
    hang(r, scene);
    const lay = (s: number, lat: number, k: number, sink: number, tall = 1) => {
      if (r.nooks.some((n) => n.side === Math.sign(lat) && Math.abs(lat) > r.halfWidth(s) && Math.abs(lat) < r.halfWidth(s) + 9 && s > n.s - NOOK.long / 2 - 5 - k && s < n.s + NOOK.long / 2 + k)) return; // nothing stands in front of the carvings
      const w = r.toWorld(s, lat, 0), t = this.track.terrain(w.x, w.z); if (Math.abs(t.lat) < 14 || r.clearing(t.s, t.lat)) return;
      const b = 0.75 + rnd() * 0.5; tint.setRGB(b, b, b); rocks.add(Math.floor(rnd() * 4), xform(w.x, t.y - k * sink, w.z, rnd() * 6.28, k * (0.85 + rnd() * 0.4), k * tall, k * (0.85 + rnd() * 0.4), 0, 0), tint);
    };
    for (const o of r.obstacles) lay(o.s, o.lat, o.r * 1.12, 0.12);
    const step = 2.1 * Math.sqrt(3000 / q.trees);
    for (const side of [-1, 1]) for (let s = 60; s < r.length - 60; s += step * (0.6 + rnd() * 0.8)) {
      const w = r.halfWidth(s), tight = 1 - smoothstep(2.4, 4.6, w);
      { const k = 0.5 + rnd() ** 2 * 1.5; lay(s, side * (w + 0.75 + k * 0.85 + rnd() * 1.4), k, 0.25, 1 + tight * rnd()); }
      if (rnd() < 0.5) { const k = 0.9 + rnd() * 1.7; lay(s, side * (w + 3.4 + k * 0.5 + rnd() * 2.5), k, 0.35, 1 + tight * (0.4 + rnd() * 1.3)); }
      if (rnd() < 0.3) lay(s, side * (w + 7 + rnd() * 16), 0.4 + rnd() ** 2 * 1.9, 0.3);
    }
    rocks.build(scene); this.woods.push({ set: rocks, near: 90, away: 45, route: r });
    const pines = this.pines(true);
    for (let s = 40; s < r.length - 60; s += 7 + rnd() * 9) {
      const lat = (rnd() < 0.5 ? -1 : 1) * (r.halfWidth(s) + 8 + rnd() * 16), w = r.toWorld(s, lat, 0), t = this.track.terrain(w.x, w.z); if (Math.abs(t.lat) < 13) continue;
      const k = 0.45 + rnd() * 0.5; pines.add(1, xform(w.x, t.y - 0.2, w.z, rnd() * 6.28, k, k * 1.15, k, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.2), white);
    }
    pines.build(scene); this.woods.push({ set: pines, near: 90, away: 45, route: r });
  }

  /** Broken lumps of snow kicked to the sides of the piste, in spills rather than evenly. */
  private buildClods(scene: THREE.Object3D, q: Quality) {
    const { track } = this, rnd = mulberry32(404), g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.28 * noise2(x * 2.1 + 4, z * 2.1 + y * 1.6); p.setXYZ(i, x * k, y * k * 0.8, z * k); }
    const inst = new Instancer(g, new THREE.MeshStandardMaterial({ color: 0xdfe9f8, roughness: 0.9, flatShading: true }), { receive: true, chunk: 55, steps: [{ at: 45, geo: new THREE.IcosahedronGeometry(0.95, 0) }, { at: 130, geo: null }] }), n = q.trees * 1.6;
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
      const bits = new THREE.Group();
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
          m.castShadow = m.receiveShadow = true; bits.add(m);
        }
      }
      // Trestle under the lip.
      for (const l of [-r.w / 2 + 0.12, 0, r.w / 2 - 0.12]) {
        const top = P(0.965, l, -0.09), s = r.s + r.len * 0.965;
        const foot = { ...top, y: this.track.surface(s, r.lat + l) - this.track.rampHeight(s, r.lat + l) - 0.4 };
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), side);
        const hh = top.y - foot.y; m.position.set(top.x, (top.y + foot.y) / 2, top.z); m.scale.set(0.16, hh, 0.16);
        m.castShadow = true; bits.add(m);
      }
      const cross = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), side);
      cross.applyMatrix4(between(P(0.97, -r.w / 2, -0.2), P(0.97, r.w / 2, -0.2), 0.12, 0.2)); cross.castShadow = true; bits.add(cross);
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
        const m = new THREE.Mesh(g, snow); m.receiveShadow = m.castShadow = true; bits.add(m);
      }
      scene.add(...fuse(bits));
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
  update(dt: number, line: Line, view: View) {
    // Side routes only need their finery while the sled is on them.
    for (const w of this.woods) w.set.update(view, (w.route ?? line) === line ? w.near : w.away);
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

/** Sky dome, stars and layered mountains. Follows the camera so it is never reached. */
export function buildSky(steps: number) {
  const g = new THREE.Group();
  const uniforms = auroraUniforms(); g.userData.time = uniforms.uT; g.userData.dim = uniforms.uDim; g.userData.flash = uniforms.uFlash;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.999999; }',
    fragmentShader: `varying vec3 d; uniform float uDim; uniform vec3 uFlash;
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
        c += aurora(v, fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) * (1.0 - 0.45 * smoothstep(0.5, 0.85, cl)) * (1.0 - 0.82 * uDim);
        c *= 1.0 - 0.35 * uDim; c += uFlash * (0.012 + 0.09 * smoothstep(0.45, 0.85, cl)) * (0.25 + 0.75 * pow(az, 3.0));
        gl_FragColor = vec4(c, 1.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>

      }`,
  }));
  // Drawn after everything solid and behind it all, so the northern lights are only worked out where sky shows.
  sky.renderOrder = 90; sky.frustumCulled = false; g.add(sky);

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
    m.material.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z = gl_Position.w * 0.999999;'); };
    m.renderOrder = 91 + li; m.frustumCulled = false; g.add(m);
  });
  return g;
}
