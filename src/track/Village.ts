import * as THREE from 'three';
import { TRACK } from '../config';
import { Choir, STAND } from '../entities/Choir';
import { softDot, woodTexture } from '../fx/textures';
import { clamp, hash2, mulberry32, noise2, smoothstep } from '../utils';
import { decorateTree } from './ChristmasTree';
import { Instancer, xform } from './instancing';
import { Kit } from './Kit';
import { pineGeometry, pineMaterial } from './Pines';
import type { Track } from './TrackSpline';
import { clockTexture, PANES, paneTexture, plasterTexture, sidingTexture, stoneTexture } from './villageTextures';

const M = (x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx) => xform(x, y, z, ry, sx, sy, sz).clone();
const tilt = (x: number, y: number, z: number, rz: number, rx = 0) => new THREE.Matrix4().makeRotationZ(rz).multiply(new THREE.Matrix4().makeRotationX(rx)).setPosition(x, y, z);
const TIMBER = [0x8a5631, 0x6f4326, 0x9c6a3e, 0x5d3a24], PLASTER = [0xe6d9bd, 0xd9b777, 0xcf9d7c, 0xb9c2a4, 0xe8e2d4, 0xc7a08e], PAINT = [0x8e1f26, 0x24513a, 0x2f4a6b, 0x6b2f22, 0x3c5a3a], BEAM = 0x4a2d1a, SNOW = 0xeef4ff;
/** Every roof falls this far for each metre out. */
const PITCH = 0.84;

/**
 * The goal: an alpine village round a square with a great lit tree. While far away it is drawn nearer than it is,
 * along the true sight line, so it reads clearly from the summit; by 150 m out it sits exactly where it belongs.
 */
export class Village {
  readonly group = new THREE.Group();
  readonly origin = new THREE.Vector3();
  /** Things too small to see from up the mountain. */
  private fine = new THREE.Group();
  private skirt: THREE.Mesh;
  private halo: THREE.Sprite;
  private clock = { value: 0 };

  private siding = new Kit(); private plaster = new Kit(); private stone = new Kit(); private trim = new Kit(); private snow = new Kit(); private panes = new Kit();
  private bits = new Kit(); private flakes = new Kit(); private ice = new Kit(); private pools = new Kit(); private faces = new Kit();
  private bulbs: { m: THREE.Matrix4; c: THREE.Color }[] = []; private flues: THREE.Vector3[] = [];
  /** Street lamps and other lights that fall on the walls: position, and strength. */
  private lamps: THREE.Vector4[] = [];
  private rnd = mulberry32(12);

  /** `glow`: whether light is added up before it is toned for the screen, as it is when there is bloom. Without, added light counts for more. */
  constructor(private track: Track, scene: THREE.Object3D, glow = true) {
    const o = track.toWorld(TRACK.length + 92, 0), { rnd } = this;
    this.origin.set(o.x, o.y, o.z);

    // Two rows lining the run-out, then a crowd climbing the hill behind the tree.
    const spots: [number, number][] = [], room = (x: number, z: number, gap: number) => { if (spots.some(([a, b]) => Math.hypot(a - x, b - z) < gap)) return false; spots.push([x, z]); return true; };
    const church: [number, number] = [-17, -46]; spots.push(church, [church[0], church[1] - 9]);
    for (let i = 0; i < 6; i++) for (const sd of [-1, 1]) {
      const x = sd * (18.5 + rnd() * 3 + (i === 5 ? 3 : 0)), z = 84 - i * 17 + rnd() * 3;
      if (room(x, z, 11)) this.house(x, z, -sd * (Math.PI / 2 - 0.25 + rnd() * 0.2), 6.5 + rnd() * 1.5, 8 + rnd() * 2, rnd() < 0.6 ? 2 : 1, true);
    }
    for (let i = 0; i < 260 && spots.length < 50; i++) {
      const a = Math.PI + rnd() * Math.PI, r = 27 + rnd() ** 0.8 * 78, x = Math.cos(a) * r * 1.15, z = Math.sin(a) * r + 14;
      if (Math.abs(x) < 16 && z > -20) continue;
      if (room(x, z, 13.5)) this.house(x, z, Math.atan2(-x, -z + 40) + (rnd() - 0.5) * 0.5, 6.5 + rnd() * 2.5, 8 + rnd() * 3, rnd() < 0.65 ? 2 : 1, r < 62);
    }
    this.church(...church);
    for (const deg of [200, 232, 262, 292, 322, 350]) { const a = (deg * Math.PI) / 180; this.stall(Math.cos(a) * 15.5, Math.sin(a) * 13.5, Math.atan2(-Math.cos(a), -Math.sin(a))); }

    // Lamps along the street and round the square, with strings of lights slung from one to the next.
    const row = (sd: number) => Array.from({ length: 6 }, (_, i) => this.lamp(sd * 10.8, 88 - i * 13));
    for (const sd of [-1, 1]) { const tops = row(sd); for (let i = 1; i < tops.length; i++) this.string(tops[i - 1], tops[i], 1.0, 17); }
    for (const deg of [186, 216, 247, 277, 307, 337]) { const a = (deg * Math.PI) / 180; this.lamp(Math.cos(a) * 19.5, Math.sin(a) * 18); }
    this.presents(); this.pool(M(STAND.x, 0, STAND.z + 1.4), 7.6, 0.5, 0.012);

    const wood = { roughness: 0.88, vertexColors: true }, sided = sidingTexture(), rough = stoneTexture(), smooth = plasterTexture();
    const big = [this.siding.build(new THREE.MeshStandardMaterial({ ...wood, map: sided.map, bumpMap: sided.bump, bumpScale: 2.2 })), this.plaster.build(new THREE.MeshStandardMaterial({ ...wood, map: smooth.map, bumpMap: smooth.bump, bumpScale: 1, roughness: 0.95 })),
      this.stone.build(new THREE.MeshStandardMaterial({ ...wood, map: rough.map, bumpMap: rough.bump, bumpScale: 3, roughness: 0.94 })), this.trim.build(new THREE.MeshStandardMaterial({ ...wood, map: woodTexture(), side: THREE.DoubleSide })), this.snow.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, side: THREE.DoubleSide }))];
    this.lamps.push(new THREE.Vector4(0, 7, 0, 16)); for (const m of big) lamplight(m.material as THREE.Material, this.lamps);
    this.casts = big; for (const m of big) { m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); }
    const lit = this.panes.build(new THREE.MeshBasicMaterial({ map: paneTexture(), vertexColors: true, color: new THREE.Color(1.75, 1.55, 1.35), alphaTest: 0.5 })); lit.frustumCulled = false; this.group.add(lit);
    const face = this.faces.build(new THREE.MeshBasicMaterial({ map: clockTexture(), color: new THREE.Color(1.25, 1.12, 0.9), alphaTest: 0.5 })); face.frustumCulled = false; this.group.add(face);

    const small = [this.bits.build(new THREE.MeshStandardMaterial({ ...wood, map: woodTexture() })), this.flakes.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }))]; for (const m of small) { lamplight(m.material as THREE.Material, this.lamps); m.receiveShadow = true; this.fine.add(m); }
    this.fine.add(this.ice.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.78, emissive: 0x24364d })));
    const pool = this.pools.build(new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(glow ? 1 : 0.22), map: softDot(), vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })); this.fine.add(pool);
    this.choir = new Choir((x, z) => this.ground(x, z), glow); this.fine.add(this.choir.group);
    this.fine.traverse((m) => { m.frustumCulled = false; }); this.group.add(this.fine);

    // Pines tucked between the houses so the square feels wooded.
    const pines = new Instancer(pineGeometry(9), pineMaterial(), { cast: true, chunk: 1e6 });
    for (let i = 0, n = 0; i < 200 && n < 40; i++) {
      const a = rnd() * 6.28, r = 26 + rnd() * 92, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if ((Math.abs(x) < 13 && z > -10) || spots.some(([p, q]) => Math.hypot(p - x, q - z) < 8)) continue;
      const k = 0.7 + rnd() * 0.5; pines.add(0, M(x, this.ground(x, z) - 0.3, z, rnd() * 6, k)); n++;
    }
    this.pines = pines.build(this.group).meshes.map((m) => { m.mesh.frustumCulled = false; return m.mesh; });

    this.tree = decorateTree(this.clock); this.tree.position.y = -0.1; this.group.add(this.tree);
    const strung = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.075, 1), new THREE.MeshBasicMaterial(), this.bulbs.length); this.bulbs.forEach((b, i) => { strung.setMatrixAt(i, b.m); strung.setColorAt(i, b.c); }); strung.frustumCulled = false; this.group.add(strung);
    const lamp = new THREE.PointLight(0xffa858, 120, 70, 1.6); lamp.position.set(0, 8, 13); this.group.add(lamp);
    this.group.add(this.smoke());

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
  readonly choir: Choir;
  private casts: THREE.Mesh[]; private pines: THREE.Mesh[]; private tree: THREE.Group;

  /** Height of the snow at a spot in the village, relative to the foot of the tree. */
  private ground(x: number, z: number) { return this.track.terrain(this.origin.x + x, this.origin.z + z).y - this.origin.y; }

  // ---------------------------------------------------------------- pieces
  /** Boards on the slope, then a thick quilt of snow that sags over the eaves. The ridge runs along z at `h` + rise. */
  private roof(root: THREE.Matrix4, w: number, d: number, h: number, seed: number, fine: boolean, thick = 0.42) {
    const { rnd } = this, over = 0.75, gable = 0.8, rise = (w / 2) * PITCH, run = w / 2 + over, L = Math.hypot(run, run * PITCH), ang = Math.atan(PITCH), len = d + gable * 2, at = (m: THREE.Matrix4) => root.clone().multiply(m);
    for (const sd of [-1, 1]) {
      const mid = at(tilt((sd * run) / 2, h + rise - (run * PITCH) / 2 - 0.02, 0, -sd * ang));
      this.siding.box(mid, L, 0.13, len, BEAM, 1.6, { turn: true });
      for (const e of [-1, 1]) this.trim.box(at(tilt((sd * run) / 2, h + rise - (run * PITCH) / 2 - 0.12, (e * len) / 2, -sd * ang)), L + 0.05, 0.3, 0.09, 0x5c3a22, 1);
      if (fine) for (let i = 0; i <= 6; i++) this.bits.box(at(tilt(sd * (run - 0.36), h + rise - (run - 0.36) * PITCH - 0.17, -len / 2 + 0.3 + (i * (len - 0.6)) / 6, -sd * ang)), 0.75, 0.15, 0.12, 0x54341d, 1);
      // Snow: a profile across the slope, wavering as it goes along the ridge, with a rounded lip.
      const lip: [number, number][] = [[0, 1.02], [0.16, 0.98], [0.42, 1], [0.7, 1.06], [0.9, 1.08], [1.0, 0.86], [1.035, 0.42], [1.02, 0.02], [0.985, -0.16]], n = Math.max(6, Math.round(len / 1.1)), grid: THREE.Vector3[][] = [];
      for (let j = 0; j <= n; j++) {
        const z = -len / 2 - 0.1 + (j / n) * (len + 0.2), end = j === 0 || j === n ? 0.72 : 1;
        grid.push(lip.map(([f, b], i) => {
          const wave = 1 + 0.24 * noise2(z * 0.5 + seed, f * 3 + sd) + 0.1 * noise2(z * 1.7, seed + i), a = f * L + (i > 4 ? 0.16 * noise2(z * 0.8 + seed, sd * 7) : 0), t = b * thick * wave * end + 0.07;
          return new THREE.Vector3(sd * (a * Math.cos(ang) + (i ? t * Math.sin(ang) : 0)), h + rise - a * Math.sin(ang) + t * (i ? Math.cos(ang) : 1.18), z).applyMatrix4(root);
        }));
      }
      this.snow.sheet(grid, SNOW, sd > 0); for (const j of [0, n]) this.snow.fan(grid[j], SNOW, root, j ? 1 : -1);
      if (fine) for (let i = 0; i < len * 2.1; i++) {
        const z = (rnd() - 0.5) * (len - 0.3), near = noise2(z * 1.1 + seed, sd * 3); if (near < -0.25) continue;
        const k = 0.12 + rnd() ** 2 * 0.65 * (0.6 + near); this.ice.geo(ICICLE, at(M(sd * (run - 0.02 + rnd() * 0.08), h + rise - run * PITCH - 0.06 - k / 2, z, rnd() * 3, 0.035 + k * 0.045, k, 0.035 + k * 0.045)), 0xd4e8ff);
      }
    }
    return h + rise;
  }

  /** Snow drifted against the foot of the walls. */
  private drift(root: THREE.Matrix4, w: number, d: number, y: number, seed: number) {
    const loop: THREE.Vector3[][] = [], p = new THREE.Vector3(), steps = 28;
    for (let i = 0; i <= steps; i++) {
      const a = ((i % steps) / steps) * 6.283, c = Math.cos(a), s = Math.sin(a), k = 1 / Math.max(Math.abs(c) / (w / 2), Math.abs(s) / (d / 2)), x = c * k, z = s * k, up = 0.34 + 0.26 * noise2(c * 2 + seed, s * 2) - (z > d / 2 - 0.1 && Math.abs(x) < 1 ? 0.3 : 0), col: THREE.Vector3[] = [];
      for (const [out, h] of [[-0.12, up], [0.3, up * 0.72], [0.8, up * 0.25], [1.35, -0.12]]) { p.set(x + c * out, 0, z + s * out).applyMatrix4(root); col.push(new THREE.Vector3(p.x, Math.max(this.ground(p.x, p.z), out < 0.5 ? y + 0.45 : -99) + h, p.z)); }
      loop.push(col);
    }
    this.snow.sheet(loop, SNOW, true);
  }

  /** A lit window in its frame, facing +z of `at`. `pane` picks what can be seen through it. */
  private window(at: THREE.Matrix4, w: number, h: number, frame: number, shutter: number | null, fine: boolean, pane = Math.floor(this.rnd() * 5)) {
    const glow = pane === 5 ? 1 : (0.62 + this.rnd() * 0.5), put = (x: number, y: number, z = 0) => at.clone().multiply(M(x, y, z));
    this.panes.quad(at, w, h, 0.03, [pane / PANES, 0, (pane + 1) / PANES, 1], new THREE.Color(glow, glow * (0.92 + this.rnd() * 0.1), glow * (0.8 + this.rnd() * 0.25)));
    if (shutter !== null) for (const s of [-1, 1]) this.trim.box(put(s * (w * 0.75 + 0.07), 0, 0.05), w * 0.48, h + 0.08, 0.06, shutter, 0.8);
    if (!fine) return;
    for (const s of [-1, 1]) { this.bits.box(put((s * w) / 2, 0, 0.06), 0.1, h + 0.16, 0.12, frame, 1); this.bits.box(put(0, (s * h) / 2, 0.06), w + 0.1, 0.1, 0.12, frame, 1); }
    this.bits.box(put(0, -h / 2 - 0.1, 0.12), w + 0.34, 0.07, 0.24, frame, 1); this.flakes.geo(PILLOW, put(0, -h / 2 - 0.04, 0.13).multiply(M(0, 0, 0, 0, w + 0.26, 0.12 + this.rnd() * 0.1, 0.22)), SNOW);
  }

  private house(x: number, z: number, ry: number, w: number, d: number, floors: number, fine: boolean) {
    const { rnd } = this, y = this.ground(x, z) - 0.35, root = M(x, y, z, ry), at = (px: number, py: number, pz: number, r = 0) => root.clone().multiply(M(px, py, pz, r)), pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)], seed = Math.floor(rnd() * 900);
    const kind = pick(['chalet', 'chalet', 'framed', 'cabin', 'stone'] as const), g = 2.85, h = floors > 1 ? g + 2.45 : g + 0.15, timber = pick(TIMBER), paint = pick(PAINT), wash = pick(PLASTER), frame = pick([0xe9e2d2, 0x4a2d1a, 0xe9e2d2]), shade = { top: 0.62 };
    this.stone.box(at(0, -0.35, 0), w + 0.24, 2.1, d + 0.24, 0x8d8b8c, 2.4);
    // Ground floor, upper floor and gables, each in what suits the house.
    if (kind === 'cabin') this.siding.box(at(0, g / 2 + 0.3, 0), w, g, d, timber, 2.4, shade); else (kind === 'stone' ? this.stone : this.plaster).box(at(0, g / 2 + 0.3, 0), w, g, d, kind === 'stone' ? 0xa39c94 : wash, 2.4, shade);
    const upper = kind === 'framed' || kind === 'stone' ? this.plaster : this.siding, tone = upper === this.plaster ? wash : timber, jut = kind === 'chalet' ? 0.14 : 0.02;
    if (floors > 1) { upper.box(at(0, (g + h) / 2 + 0.05, 0), w + jut * 2, h - g, d + jut * 2, tone, 2.4, shade); this.trim.box(at(0, g + 0.06, 0), w + jut * 2 + 0.1, 0.2, d + jut * 2 + 0.1, BEAM, 1.2); }
    const zf = d / 2 + (floors > 1 ? jut : 0), rise = (w / 2) * PITCH; for (const e of [-1, 1]) upper.gable(root, w + jut, rise, h + 0.02, e * zf, e, tone, 2.4, kind === 'chalet' || kind === 'cabin');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.trim.box(at((sx * (w + jut)) / 2, h / 2 + 0.2, sz * zf), 0.24, h - 0.2, 0.24, BEAM, 1.2);
    this.trim.box(at(0, h, zf + 0.03), w + 0.1, 0.22, 0.14, BEAM, 1.2);
    if (kind === 'framed') { // dark timbers let into the plaster
      for (const e of [-1, 1]) for (const px of [-0.28, 0, 0.28]) this.trim.box(at(px * w, h + 0.55 * rise * (1 - Math.abs(px) * 2), e * (zf + 0.02)), 0.15, rise * (1 - Math.abs(px) * 2) * 0.98, 0.08, BEAM, 1);
      for (const sx of [-1, 1]) for (let i = 0; i <= 4; i++) this.trim.box(at(sx * (w / 2 + jut + 0.01), h / 2 + 0.3, -d / 2 + (i * d) / 4), 0.08, h - 0.5, 0.16, BEAM, 1);
      for (const sx of [-1, 1]) this.trim.box(root.clone().multiply(tilt(sx * w * 0.4, (floors > 1 ? (g + h) / 2 : g / 2) + 0.15, zf + 0.03, sx * 0.5)), 0.14, 2.1, 0.07, BEAM, 1);
    }
    const peak = this.roof(root, w, d, h, seed, fine); this.drift(root, w + 0.24, d + 0.24, y, seed);

    // Door, with a wreath and a lamp.
    this.trim.box(at(0, 1.42, d / 2 + 0.05), 1.06, 2.15, 0.1, paint, 0.9); this.trim.box(at(0, 1.42, d / 2 + 0.02), 1.32, 2.36, 0.1, frame, 1); this.stone.box(at(0, -0.1, d / 2 + 0.55), 1.7, 0.92, 1.0, 0x9a9896, 2);
    if (fine) {
      this.bits.geo(WREATH, at(0, 1.85, d / 2 + 0.15), 0x1c4a2a); this.bits.geo(BOW, at(0, 1.62, d / 2 + 0.2), 0xb3202a); for (let i = 0; i < 7; i++) this.bulb(at(Math.cos(i * 0.9) * 0.27, 1.85 + Math.sin(i * 0.9) * 0.27, d / 2 + 0.23), i % 2 ? 0 : 1, 0.7, 0.45);
      this.bits.box(at(0.86, 2.15, d / 2 + 0.14), 0.18, 0.3, 0.18, 0x1c2126, 1); this.bulb(at(0.86, 2.12, d / 2 + 0.24), 0, 1.7); this.pool(at(0, 0, d / 2 + 2.0), 3.4, 0.30);
      for (const sx of [-1, 1]) if (rnd() < 0.55) { this.bits.box(at(sx * 1.15, 0.62, d / 2 + 0.5), 0.42, 0.46, 0.42, 0x7a4c28, 0.7); this.bits.geo(SHRUB, at(sx * 1.15, 1.3, d / 2 + 0.5), 0x1d4429); this.flakes.geo(PILLOW, at(sx * 1.15, 1.62, d / 2 + 0.5).multiply(M(0, 0, 0, 0, 0.3, 0.2, 0.3)), SNOW); }
    }
    const shut = rnd() < 0.7 ? paint : null;
    for (let f = 0; f < floors; f++) {
      const wy = 1.85 + f * 2.5, zz = f ? zf : d / 2, out = f ? jut : 0;
      for (const sx of [-1, 1]) this.window(at(sx * w * 0.32, wy, zz), 0.82, 1.12, frame, w > 7.2 ? shut : null, fine);
      for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) this.window(at(sx * (w / 2 + out), wy, (i - 1) * d * 0.3, (sx * Math.PI) / 2), 0.86, 1.12, frame, shut, fine);
      if (f) this.window(at(0, wy, zz), 0.9, 1.3, frame, null, fine);
      this.window(at(0, wy, -zz, Math.PI), 0.86, 1.12, frame, shut, false);
    }
    this.window(at(0, h + rise * 0.36, zf), 0.7, 0.85, frame, null, fine);

    if (floors > 1 && kind !== 'stone' && rnd() < 0.8) { // balcony with a carved rail
      const by = g + 0.3, bz = zf + 0.62, bw = w * 0.92; this.trim.box(at(0, by, bz), bw, 0.12, 1.2, timber, 1.2); this.trim.box(at(0, by + 0.92, bz + 0.55), bw, 0.1, 0.13, BEAM, 1.2); this.trim.box(at(0, by + 0.48, bz + 0.55), bw, 0.62, 0.045, timber, 0.8);
      for (const sx of [-1, 1]) { this.trim.box(at((sx * bw) / 2, by + 0.46, bz), 0.1, 0.95, 1.2, timber, 0.8); this.trim.box(root.clone().multiply(tilt(sx * bw * 0.4, by - 0.4, zf + 0.4, 0, 0.75)), 0.14, 1.05, 0.14, BEAM, 1); }
      this.snow.geo(PILLOW, at(0, by + 0.96, bz + 0.55).multiply(M(0, 0, 0, 0, bw, 0.2, 0.24)), SNOW);
      if (fine) for (let i = 0; i <= 16; i++) this.bulb(at(-bw / 2 + (i * bw) / 16, by + 0.78 - 0.12 * Math.abs(Math.sin((i * Math.PI) / 4)), bz + 0.64), 0, 0.8);
    }
    // Lights along the eaves and up the gable.
    if (fine && rnd() < 0.85) { const run = w / 2 + 0.75, many = rnd() < 0.4; for (const sx of [-1, 1]) for (let i = 0; i <= 13; i++) this.bulb(at(sx * run * (i / 13), peak - run * PITCH * (i / 13) - 0.3, d / 2 + 0.88), many ? i % 5 : 0, 1); for (const sx of [-1, 1]) for (let i = 1; i < 16; i++) this.bulb(at(sx * (run + 0.04), peak - run * PITCH - 0.24, d / 2 + 0.8 - (i * (d + 1.6)) / 16), many ? i % 5 : 0, 0.9); }
    const cx = w * 0.24 * (rnd() < 0.5 ? -1 : 1), cz = -d * 0.2, cy = peak - Math.abs(cx) * PITCH; this.stone.box(at(cx, cy + 0.4, cz), 0.78, 2.4, 0.78, 0x8a7f7a, 1.8); this.stone.box(at(cx, cy + 1.6, cz), 0.96, 0.16, 0.96, 0x7a7270, 1.8);
    this.snow.geo(PILLOW, at(cx, cy + 1.66, cz).multiply(M(0, 0, 0, 0, 0.96, 0.34, 0.96)), SNOW); if (rnd() < 0.6) this.flues.push(new THREE.Vector3(cx, cy + 1.9, cz).applyMatrix4(root));
    if (fine && rnd() < 0.5) { // firewood stacked under the eaves
      const sx = rnd() < 0.5 ? -1 : 1; for (let r = 0; r < 4; r++) for (let i = 0; i < 9 - (r % 2); i++) this.bits.geo(LOG, at(sx * (w / 2 + 0.42), 0.75 + r * 0.2, -d * 0.1 + (i + (r % 2) / 2) * 0.225 - 1, 0), [0x9c7248, 0x86603c, 0xb08658][(i * 5 + r) % 3]);
      this.flakes.geo(PILLOW, at(sx * (w / 2 + 0.42), 1.5, -d * 0.1 - 0.1).multiply(M(0, 0, 0, 0, 0.6, 0.24, 2.0)), SNOW);
    }
  }

  private church(x: number, z: number) {
    const y = this.ground(x, z) - 0.5, ry = 0.18, nave = M(x, y, z, ry).multiply(M(0, 0, -8.5)), at = (px: number, py: number, pz: number, r = 0) => nave.clone().multiply(M(px, py, pz, r)), tower = M(x, y, z, ry).multiply(M(0, 0, 1)), up = (px: number, py: number, pz: number, r = 0) => tower.clone().multiply(M(px, py, pz, r));
    const w = 8.6, d = 14, h = 6.4, wall = 0xb3a892; this.stone.box(at(0, h / 2 - 0.4, 0), w, h + 0.8, d, wall, 3, { top: 0.7 }); for (const e of [-1, 1]) this.stone.gable(nave, w, (w / 2) * PITCH, h, (e * d) / 2, e, wall, 3, false);
    this.roof(nave, w, d, h, 77, true, 0.5); this.drift(nave, w, d, y, 5);
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) { const pz = (i - 1.5) * 3.4; this.panes.quad(at(sx * (w / 2 + 0.02), 3.5, pz, (sx * Math.PI) / 2), 1.35, 3.1, 0.03, [5 / PANES, 0, 6 / PANES, 1], new THREE.Color(1, 1, 1)); if (i) { this.stone.box(at(sx * (w / 2 + 0.35), 2.3, pz - 1.7), 0.8, 5, 0.6, wall, 3); this.snow.geo(PILLOW, at(sx * (w / 2 + 0.35), 4.75, pz - 1.7).multiply(M(0, 0, 0, 0, 0.85, 0.35, 0.65)), SNOW); } }
    const t = 4.5, H = 14; this.stone.box(up(0, H / 2 - 0.5, 0), t, H + 1, t, wall, 3, { top: 0.8 }); this.drift(tower, t, t, y, 9);
    for (const [cy, k] of [[4.6, 0.2], [9.2, 0.2], [H, 0.34]]) this.stone.box(up(0, cy, 0), t + k * 2, 0.32, t + k * 2, 0xc9bfa9, 2);
    this.panes.quad(up(0, 6.6, t / 2), 1.5, 3.2, 0.05, [5 / PANES, 0, 6 / PANES, 1], new THREE.Color(1.1, 1.1, 1.1)); this.trim.box(up(0, 1.6, t / 2 + 0.05), 1.7, 2.9, 0.16, 0x5a2c1a, 0.8); this.bits.geo(WREATH, up(0, 2.2, t / 2 + 0.2).multiply(M(0, 0, 0, 0, 1.6)), 0x1c4a2a); this.pool(up(0, 0, t / 2 + 2.6), 4.6, 0.32);
    for (let i = 0; i < 4; i++) { const r = (i * Math.PI) / 2, side = up(0, 0, 0, r); this.faces.quad(side.clone().multiply(M(0, 10.6, t / 2 + 0.03)), 1.9, 1.9, 0, [0, 0, 1, 1], new THREE.Color(1, 1, 1)); for (const sx of [-0.8, 0.8]) { this.trim.box(side.clone().multiply(M(sx, 12.75, t / 2 + 0.02)), 0.9, 1.5, 0.06, 0x17110d, 1); for (let k = 0; k < 5; k++) this.bits.box(side.clone().multiply(tilt(sx, 12.2 + k * 0.28, t / 2 + 0.08, 0, 0.6)), 0.88, 0.05, 0.22, 0x5c3a22, 1); } }
    // Slated spire with snow lodged on its lower courses.
    const spire = new THREE.CylinderGeometry(0.05, 3.3, 10, 8, 12).rotateY(Math.PI / 8), sp = spire.attributes.position, tint = new Float32Array(sp.count * 3), c = new THREE.Color(), slate = new THREE.Color(0x4d6076), white = new THREE.Color(SNOW);
    for (let i = 0; i < sp.count; i++) { const v = sp.getY(i) / 10 + 0.5, a = Math.atan2(sp.getZ(i), sp.getX(i)); c.lerpColors(slate, white, smoothstep(-0.1, 0.25, noise2(a * 1.6 + 5, v * 9) + 0.42 - v * 0.85)); tint.set([c.r, c.g, c.b], i * 3); }
    spire.setAttribute('color', new THREE.BufferAttribute(tint, 3)); this.snow.geo(spire, up(0, H + 5.1, 0)); this.bits.box(up(0, H + 10.7, 0), 0.09, 1.5, 0.09, 0xd9a441, 1); this.bits.box(up(0, H + 10.9, 0), 0.75, 0.09, 0.09, 0xd9a441, 1);
  }

  /** A market hut: striped awning, warm inside, its counter heaped with things. */
  private stall(x: number, z: number, ry: number) {
    const { rnd } = this, y = this.ground(x, z), root = M(x, y, z, ry), at = (px: number, py: number, pz: number, r = 0) => root.clone().multiply(M(px, py, pz, r)), stripe = PAINT[Math.floor(rnd() * 3)], w = 3.3, d = 2.1;
    this.siding.box(at(0, 0.52, d / 2), w, 1.1, 0.12, 0x9c6a3e, 1.8); this.siding.box(at(0, 1.35, -d / 2), w, 2.7, 0.1, 0x8a5631, 1.8); for (const sx of [-1, 1]) this.siding.box(at((sx * w) / 2, 1.35, -0.25), 0.1, 2.7, d - 0.5, 0x8a5631, 1.8);
    for (const sx of [-1, 1]) this.trim.box(at((sx * w) / 2, 1.3, d / 2), 0.12, 2.6, 0.12, BEAM, 1); this.trim.box(at(0, 1.1, d / 2 + 0.05), w + 0.3, 0.08, 0.62, 0xa87848, 1);
    const n = 10, slope = 0.32; for (let i = 0; i < n; i++) { const m = at(-w / 2 - 0.2 + ((i + 0.5) * (w + 0.4)) / n, 2.72, 0.12); this.trim.box(m.multiply(tilt(0, 0, 0, 0, slope)), (w + 0.4) / n, 0.05, d + 1.3, i % 2 ? 0xf1e8d8 : stripe, 9); this.trim.box(at(-w / 2 - 0.2 + ((i + 0.5) * (w + 0.4)) / n, 2.13, d / 2 + 0.72), (w + 0.4) / n, 0.26, 0.03, i % 2 ? 0xf1e8d8 : stripe, 9); }
    this.snow.geo(PILLOW, at(0, 2.78, -0.05).multiply(tilt(0, 0, 0, 0, slope)).multiply(M(0, 0, 0, 0, w + 0.35, 0.5, d + 0.9)), SNOW);
    this.panes.quad(at(0, 1.72, -d / 2 + 0.08), w - 0.2, 1.3, 0, [6 / PANES, 0, 7 / PANES, 1], new THREE.Color(0.8, 0.75, 0.7)); // shelves in lamplight
    const goods = [0xc23a2e, 0xe0a03a, 0x2f7a4a, 0xd9c7a0, 0x8a4a8a, 0xb5562a]; for (let i = 0; i < 26; i++) { const k = 0.07 + rnd() * 0.07; this.bits.geo(rnd() < 0.6 ? BALL : CUBE, at((rnd() - 0.5) * (w - 0.3), 1.14 + k * 0.8 + (rnd() < 0.25 ? 0.12 : 0), d / 2 + (rnd() - 0.5) * 0.45, rnd() * 3).multiply(M(0, 0, 0, 0, k)), goods[Math.floor(rnd() * 6)]); }
    for (let i = 0; i <= 12; i++) this.bulb(at(-w / 2 - 0.1 + (i * (w + 0.2)) / 12, 2.0 - 0.1 * Math.abs(Math.sin((i * Math.PI) / 3)), d / 2 + 0.76), i % 5, 0.9); this.pool(at(0, 0, d / 2 + 1.5), 3.6, 0.42);
    this.bulb(at(0, 2.25, 0.1), 0, 2.2);
  }

  /** An iron street lamp. Returns where a string of lights can be hung from it. */
  private lamp(x: number, z: number) {
    const y = this.ground(x, z), at = (py: number) => M(x, y + py, z), iron = 0x1f252c;
    this.trim.geo(BASE, at(0.1), iron); this.trim.geo(POLE, at(2.0), iron); this.lamps.push(new THREE.Vector4(x, y + 4.0, z, 1.5)); this.trim.box(at(3.42), 0.72, 0.06, 0.06, iron, 1); this.trim.geo(CAGE, at(4.5), iron); this.panes.geo(GLASS, at(4.12), 0xffc070, [7.5 / PANES, 0.5]);
    this.snow.geo(PILLOW, at(4.55).multiply(M(0, 0, 0, 0, 0.42, 0.26, 0.42)), SNOW); this.bits.geo(WREATH, at(3.0).multiply(M(0, 0, 0.09, 0, 0.9)), 0x1c4a2a); this.bits.geo(BOW, at(2.78).multiply(M(0, 0, 0.16)), 0xb3202a); this.pool(at(0), 5.2, 0.42);
    return new THREE.Vector3(x, y + 3.85, z);
  }
  private string(a: THREE.Vector3, b: THREE.Vector3, sag: number, n: number) {
    let was = a; for (let i = 1; i <= n; i++) { const t = i / n, p = a.clone().lerp(b, t); p.y -= 4 * t * (1 - t) * sag; const mid = was.clone().lerp(p, 0.5), dir = p.clone().sub(was); this.bits.box(new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, new THREE.Vector3(0, 1, 0)).setPosition(mid), 0.025, 0.025, dir.length(), 0x1c2a22, 1); if (i < n) this.bulb(M(p.x, p.y - 0.09, p.z), i % 5, 1.15); was = p; }
  }
  /** Parcels in the snow under the tree. */
  private presents() {
    const { rnd } = this, paper = [0xb3202a, 0x1f6b43, 0x27508a, 0xe9dcc0, 0xc98a2b, 0x7a2f6f], ribbon = [0xf2cf7a, 0xf4efe4, 0xc8283c];
    for (let i = 0; i < 38; i++) {
      const a = rnd() * 6.283, r = 3.6 + rnd() * 2.6, x = Math.cos(a) * r, z = Math.sin(a) * r, w = 0.4 + rnd() * 0.65, h = 0.3 + rnd() * 0.6, d = 0.4 + rnd() * 0.5, m = M(x, this.ground(x, z) + h / 2 + 0.05, z, rnd() * 3), c = paper[Math.floor(rnd() * 6)], b = ribbon[Math.floor(rnd() * 3)];
      this.trim.box(m, w, h, d, c, 9); this.trim.box(m, w * 0.16, h + 0.02, d + 0.02, b, 9); this.trim.box(m, w + 0.02, h + 0.02, d * 0.16, b, 9); this.bits.geo(BOW, m.clone().multiply(M(0, h / 2 + 0.06, 0, 0, 1.1)).multiply(new THREE.Matrix4().makeRotationX(-1.1)), b); if (rnd() < 0.4) this.flakes.geo(PILLOW, m.clone().multiply(M(0, h / 2 - 0.02, 0, 0, w * 0.95, 0.14, d * 0.95)), SNOW);
    }
  }
  private bulb(at: THREE.Matrix4, hue: number, k: number, size = 0.8 + 0.25 * k) { const h = [[2.1, 1.15, 0.42], [1.7, 0.05, 0.03], [0.06, 1.3, 0.22], [0.06, 0.38, 2.0], [2.0, 0.6, 0.03]][hue]; this.bulbs.push({ m: at.clone().multiply(M(0, 0, 0, 0, size)), c: new THREE.Color(h[0] * k, h[1] * k, h[2] * k) }); }
  /** Lamplight lying on the snow, draped over whatever slope it falls on. */
  private pool(at: THREE.Matrix4, r: number, k: number, up = 0.1) {
    const o = new THREE.Vector3().setFromMatrixPosition(at), n = 6, grid: THREE.Vector3[][] = [], uv: [number, number][][] = [];
    for (let j = 0; j <= n; j++) { grid.push([]); uv.push([]); for (let i = 0; i <= n; i++) { const x = o.x + ((i / n) * 2 - 1) * r, z = o.z + ((j / n) * 2 - 1) * r; grid[j].push(new THREE.Vector3(x, this.ground(x, z) + up, z)); uv[j].push([i / n, j / n]); } }
    this.pools.sheet(grid, new THREE.Color(1.0 * k, 0.5 * k, 0.17 * k), false, uv);
  }

  /** Wood smoke from the chimneys, moved entirely on the GPU. */
  private smoke() {
    const n = 9, g = new THREE.InstancedBufferGeometry(), at: number[] = [], seed: number[] = [], q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.flues.forEach((f, i) => { for (let k = 0; k < n; k++) { at.push(f.x, f.y, f.z); seed.push((k + hash2(i, k) * 0.6) / n, hash2(i, 7)); } });
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 3)); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 2));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: this.clock, uMap: { value: softDot() } },
      vertexShader: `attribute vec3 aAt; attribute vec2 aSeed; uniform float uT; varying vec2 vUv; varying float vA; void main(){
        float a = fract(uT * 0.085 + aSeed.x + aSeed.y), size = 0.5 + a * 3.2; vUv = uv; vA = smoothstep(0.0, 0.08, a) * pow(1.0 - a, 1.6) * 0.34;
        vec3 p = aAt + vec3(a * a * 5.0 + sin(a * 7.0 + aSeed.y * 40.0 + uT * 0.3) * 0.5 * a, a * 8.5, sin(a * 5.0 + aSeed.y * 20.0) * 0.6 * a);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); float r = aSeed.x * 20.0 + uT * 0.1; mv.xy += mat2(cos(r), sin(r), -sin(r), cos(r)) * position.xy * size; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv; varying float vA; void main(){ float a = texture2D(uMap, vUv).a; gl_FragColor = vec4(0.30, 0.34, 0.44, a * a * vA);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' }));
    m.frustumCulled = false; m.renderOrder = 4; return m;
  }

  private buildFinish(scene: THREE.Object3D) {
    const { track } = this, s = TRACK.length, o = track.toWorld(s, 0), g = new THREE.Group();
    g.position.set(o.x, o.y, o.z); g.rotation.y = -track.heading(s);
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a4c28, map: woodTexture(), roughness: 0.85 });
    const snow = new THREE.MeshStandardMaterial({ color: SNOW, roughness: 0.9 });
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

  /** Whether the small things in the village are drawn. */
  get near() { return this.fine.visible; }
  update(cam: THREE.Vector3, dt: number) {
    const d = cam.distanceTo(this.origin), k = 1 + Math.max(0, d - 150) / 430, near = d < 260;
    this.group.position.copy(this.origin).sub(cam).divideScalar(k).add(cam); this.clock.value += dt;
    this.fine.visible = near; for (const m of [...this.casts, ...this.pines]) m.castShadow = near; this.tree.userData.near(near);
    this.skirt.visible = k > 1.02;
    this.halo.material.opacity = 0.34 * smoothstep(1.1, 2.4, k); this.halo.visible = k > 1.1;
  }
}

/** Let the lamps shine on a material. Real lights would cost every other thing in the scene; these are only worked out here. */
function lamplight(m: THREE.Material, lamps: THREE.Vector4[]) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uLamp = { value: lamps };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position; vFace = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAt, vFace; uniform vec4 uLamp[${lamps.length}];`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float warm = 0.0; vec3 facing = normalize(vFace);
      for (int i = 0; i < ${lamps.length}; i++) { vec3 d = uLamp[i].xyz - vAt; float q = dot(d, d); if (q < 900.0) warm += uLamp[i].w * (0.12 + max(0.0, dot(facing, d) / sqrt(q))) / (1.0 + 0.16 * q) * (1.0 - q / 900.0); }
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.54, 0.2) * min(warm, 1.6);`);
  };
}

// Shapes used over and over.
const ICICLE = new THREE.ConeGeometry(1, 1, 5, 1, true).rotateX(Math.PI), LOG = new THREE.CylinderGeometry(0.11, 0.11, 0.55, 7).rotateZ(Math.PI / 2), BALL = new THREE.SphereGeometry(1, 8, 6), CUBE = new THREE.BoxGeometry(1.5, 1.5, 1.5), SHRUB = new THREE.ConeGeometry(0.34, 1.0, 9);
const BASE = new THREE.CylinderGeometry(0.1, 0.2, 0.9, 8), POLE = new THREE.CylinderGeometry(0.055, 0.075, 3.6, 8), CAGE = new THREE.ConeGeometry(0.34, 0.3, 6), GLASS = new THREE.CylinderGeometry(0.21, 0.14, 0.5, 6);
/** A soft heap filling a unit footprint, flat underneath. */
const PILLOW = (() => { const g = new THREE.SphereGeometry(0.5, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 2, y = p.getY(i) * 2, z = p.getZ(i) * 2, sq = (v: number) => Math.sign(v) * Math.abs(v) ** 0.55; const m = Math.hypot(x, z) || 1, box = Math.max(Math.abs(x), Math.abs(z)) / m || 1; p.setXYZ(i, clamp((x / box) * 0.52, -0.5, 0.5), sq(y) * 0.5, clamp((z / box) * 0.52, -0.5, 0.5)); } g.computeVertexNormals(); return g; })();
const WREATH = (() => { const g = new THREE.TorusGeometry(0.26, 0.085, 7, 18), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.16 * (hash2(Math.round(p.getX(i) * 90), Math.round(p.getY(i) * 90) + Math.round(p.getZ(i) * 90) * 31) - 0.5) * 2; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } g.computeVertexNormals(); return g; })();
const BOW = (() => { const s = new THREE.Shape(); s.moveTo(0, 0.02); s.bezierCurveTo(0.08, 0.14, 0.2, 0.12, 0.17, 0); s.bezierCurveTo(0.2, -0.08, 0.08, -0.06, 0.03, -0.02); s.lineTo(0.1, -0.2); s.lineTo(0.03, -0.17); s.lineTo(0, -0.04); s.lineTo(-0.03, -0.17); s.lineTo(-0.1, -0.2); s.lineTo(-0.03, -0.02); s.bezierCurveTo(-0.08, -0.06, -0.2, -0.08, -0.17, 0); s.bezierCurveTo(-0.2, 0.12, -0.08, 0.14, 0, 0.02); return new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false, curveSegments: 5 }); })();

function finishTexture() {
  const el = document.createElement('canvas'); el.width = 1660; el.height = 170;
  const c = el.getContext('2d')!;
  c.fillStyle = '#8e1f26'; c.fillRect(0, 0, 1660, 170);
  c.strokeStyle = '#ffe2a8'; c.lineWidth = 8; c.strokeRect(12, 12, 1636, 146);
  c.fillStyle = '#fff4dc'; c.font = '900 128px "Avenir Next Condensed", "Arial Narrow", Arial, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Beansica', 830, 90);
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
