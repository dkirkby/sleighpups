import * as THREE from 'three';
import { DOGS } from '../entities/DogFactory';
import { clamp } from '../utils';
import { pointScale, softSpark } from './Particles';

type RGB = [number, number, number];
const GOLD: RGB = [1.0, 0.50, 0.10], RED: RGB = [1.0, 0.03, 0.02], GREEN: RGB = [0.03, 0.95, 0.14], BLUE: RGB = [0.05, 0.20, 1.0], VIOLET: RGB = [0.52, 0.06, 1.0], SILVER: RGB = [0.85, 0.92, 1.0], PINK: RGB = [1.0, 0.09, 0.40], ORANGE: RGB = [1.0, 0.25, 0.02], AQUA: RGB = [0.02, 0.8, 0.75];
const HUES = [GOLD, RED, GREEN, BLUE, VIOLET, SILVER, PINK, ORANGE, AQUA];
/** Each name is written in the colour of its dog's scarf, or near enough to glow: Bear, Daisy, LuLu. */
const INK: [RGB, RGB][] = [[GREEN, SILVER], [RED, SILVER], [GOLD, VIOLET]];

/** From flat on the snow to the burst, seconds. */
const RISE = 1.35;
const STRIDE = 20;
/** How far off the show is, metres. */
const FAR = 125;
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
const range = (a: number, b: number) => a + Math.random() * (b - a);

export interface Star { v: THREE.Vector3; born: number; life: number; size: number; drag: number; fall: number; from: RGB; to: RGB; twinkle?: number; tail?: number; lag?: number }

/** Where the dots of a word go, one unit tall and centred, close enough together to read as strokes. */
export function letters(text: string) {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!, H = 150, font = `900 ${H}px "Arial Rounded MT Bold", "Avenir Next", "Trebuchet MS", Arial, sans-serif`;
  c.font = font; const W = Math.ceil(c.measureText(text).width) + 20; c.canvas.width = W; c.canvas.height = H * 1.5; c.font = font; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(text, 10, H * 0.75);
  const d = c.getImageData(0, 0, W, H * 1.5).data, step = H / 14, dots: [number, number][] = [];
  for (let j = 0, y = step / 2; y < H * 1.5; y += step * 0.87, j++) for (let x = (j % 2) * step * 0.5; x < W; x += step) if (d[(Math.floor(y) * W + Math.floor(x)) * 4 + 3] > 120) dots.push([(x - W / 2) / H, (H * 0.75 - y) / H]);
  return { dots, width: W / H };
}

/**
 * The show over the village. Every star's whole flight is worked out on the graphics card from how it set off, so
 * thousands cost nothing to move: a tail is just the same star launched again a moment later.
 */
export class Fireworks {
  readonly points: THREE.Points;
  /** Light thrown on the snow by the latest bursts. */
  readonly flash = new THREE.Color(0, 0, 0);
  /** Called as things happen: a shell leaving the ground, a burst (`size` about 1), a crackle, a dog's name lighting up. */
  onLaunch = (_at: THREE.Vector3) => {}; onBurst = (_at: THREE.Vector3, _size: number) => {}; onCrackle = (_at: THREE.Vector3) => {}; onName = (_dog: number) => {};
  private data: Float32Array; private buffer: THREE.InterleavedBuffer; private head = 0; private dirty: [number, number] | null = null;
  private now = { value: 0 }; private cues: { t: number; run: () => void }[] = []; private running = false; private rounds = 0;
  private o = new THREE.Vector3(); private right = new THREE.Vector3(1, 0, 0); private cam = new THREE.Vector3(); private wide = 60; private tall = false;
  private words = DOGS.map((d) => letters(d.name));

  /** How much bigger than life the bursts are, to fill whatever sky there is to fill. */
  private big = 1; private fwd = new THREE.Vector3(0, 0, -1); private top = 80;

  /** `n` is how many stars can be in the air at once; `rich` is how many of the intended ones each burst gets.
   * `glow`: too bright a star bleaches to white, which only looks right with a coloured bloom round it. */
  constructor(private n: number, private rich = 1, glow = true) {
    this.data = new Float32Array(n * STRIDE); for (let i = 0; i < n; i++) this.data[i * STRIDE + 6] = -999;
    const b = (this.buffer = new THREE.InterleavedBuffer(this.data, STRIDE).setUsage(THREE.DynamicDrawUsage)), g = new THREE.BufferGeometry(), a = (name: string, size: number, at: number) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(b, size, at));
    a('position', 3, 0); a('aVel', 3, 3); a('aTime', 4, 6); a('aFrom', 3, 10); a('aTo', 3, 13); a('aFx', 4, 16);
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uGain: { value: glow ? 1.9 : 0.85 }, uFat: { value: glow ? 1 : 1.45 }, uNow: this.now, uScale: pointScale, uMap: { value: softSpark() } },
      vertexShader: `attribute vec3 aVel, aFrom, aTo; attribute vec4 aTime, aFx; uniform float uNow, uScale, uGain, uFat; varying vec4 vC;
        void main(){ float t = uNow - aTime.x, f = t / aTime.y;
          if (t < 0.0 || f >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
          float k = aTime.w, e = (1.0 - exp(-k * t)) / k; vec3 p = position + aVel * e; p.y -= aFx.x * (t - e) / k; // drag, and falling at last at a steady pace
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          float blink = fract(sin(aFx.z * 91.7 + floor(t * 16.0 + aFx.z * 7.0) * 12.9898) * 43758.5453), lit = mix(1.0, blink * blink * 2.4, aFx.y * smoothstep(0.25, 0.6, f));
          vec3 c = mix(aFrom, aTo, smoothstep(0.3, 0.7, f)); c = mix(c, vec3(1.0, 0.95, 0.85) * 1.4, exp(-t * 11.0) * 0.6);
          vC = vec4(c * uGain, (1.0 - smoothstep(0.55, 1.0, f)) * lit * aFx.w * mix(0.12, 1.0, smoothstep(0.0, 0.22, t))); // a crowd of stars at one point would only be a white blob
          gl_PointSize = clamp(aTime.z * uFat * (1.0 - 0.45 * f) * uScale / max(1.0, -mv.z), 1.5, 420.0); }`,
      fragmentShader: 'uniform sampler2D uMap; varying vec4 vC; void main(){ float a = texture2D(uMap, gl_PointCoord).a * vC.a; if (a < 0.004) discard; gl_FragColor = vec4(vC.rgb, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }',
    })); this.points.frustumCulled = false; this.points.visible = false; this.points.renderOrder = 6;
  }

  // ---------------------------------------------------------------- stars
  private put(p: THREE.Vector3, s: Star) {
    const tail = s.tail ?? 0;
    for (let i = 0; i <= tail; i++) {
      const j = this.head, k = 1 - i / (tail + 1); this.head = (j + 1) % this.n;
      this.data.set([p.x, p.y, p.z, s.v.x, s.v.y, s.v.z, s.born + i * (s.lag ?? 0.04), s.life - i * (s.lag ?? 0.04) * 0.5, s.size * (0.45 + 0.55 * k), s.drag, ...s.from, ...s.to, s.fall, s.twinkle ?? 0, Math.random(), i ? 0.75 * k * k : 1], j * STRIDE);
      if (!this.dirty) this.dirty = [j, j]; else { this.dirty[0] = Math.min(this.dirty[0], j); this.dirty[1] = Math.max(this.dirty[1], j); }
    }
  }
  private v() { return new THREE.Vector3().randomDirection(); }
  private at(t: number, run: () => void) { this.cues.push({ t, run }); }
  /** What a burst has in common: a blink of white at its heart, light on the snow and a bang. */
  private bang(p: THREE.Vector3, c: RGB, size = 1) {
    const T = this.now.value; this.put(p, { v: new THREE.Vector3(), born: T, life: 0.22, size: 22 * size * this.big, drag: 1, fall: 0, from: [c[0] * 0.35 + 0.05, c[1] * 0.35 + 0.05, c[2] * 0.35 + 0.05], to: [c[0] * 0.2, c[1] * 0.2, c[2] * 0.2] });
    this.flash.r = Math.min(1.2, this.flash.r + c[0] * 0.6 * size); this.flash.g = Math.min(1.2, this.flash.g + c[1] * 0.6 * size); this.flash.b = Math.min(1.2, this.flash.b + c[2] * 0.6 * size); this.onBurst(p, size);
  }
  /** Send up a shell from behind the houses, with a trail of embers, to burst at `p`. */
  private shell(p: THREE.Vector3, burst: (p: THREE.Vector3) => void) {
    const T = this.now.value, foot = new THREE.Vector3(p.x * 0.8 + this.o.x * 0.2 + range(-5, 5), this.o.y + 3, p.z + range(-4, 4)), q = new THREE.Vector3(); this.onLaunch(foot);
    for (let i = 0; i < 46; i++) { const u = i / 46, e = 1 - (1 - u) ** 2; q.lerpVectors(foot, p, e * 0.985); q.x += Math.sin(u * 9) * 0.25; this.put(q, { v: this.v().multiplyScalar(0.7), born: T + u * RISE, life: range(0.35, 0.85), size: (0.75 - 0.3 * u) * this.big, drag: 1.2, fall: 5, from: GOLD, to: ORANGE, twinkle: 0.6 }); }
    this.at(T + RISE, () => burst(p));
  }

  private sphere(p: THREE.Vector3, n: number, reach: number, s: Omit<Star, 'v' | 'born'>, rough = 0.07) {
    const T = this.now.value; n = Math.round(n * this.rich); reach *= this.big; s = { ...s, size: s.size * this.big, fall: s.fall * this.big, tail: Math.round((s.tail ?? 0) * (0.4 + 0.6 * this.rich)) }; for (let i = 0; i < n; i++) { // evenly spread directions make a cleaner ball than chance does
      const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996 + p.x; this.put(p, { ...s, born: T, v: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(reach * s.drag * (1 + range(-rough, rough))) }); }
  }
  readonly kinds = {
    peony: (p: THREE.Vector3, a = pick(HUES), b = pick(HUES), k = 1) => { this.bang(p, a, 0.9 * k); this.sphere(p, 230, 19 * k, { life: 2.5, size: 0.85, drag: 1.7, fall: 5, from: a, to: a, tail: 5, lag: 0.05 }); this.sphere(p, 90, 9.5 * k, { life: 2.1, size: 0.85, drag: 1.7, fall: 5, from: b, to: b, tail: 2, lag: 0.05 }); },
    chrysanthemum: (p: THREE.Vector3, a = pick(HUES), b = pick(HUES), k = 1) => { this.bang(p, a, 1.1 * k); this.sphere(p, 170, 25 * k, { life: 3.0, size: 0.8, drag: 1.4, fall: 5, from: a, to: b, tail: 10, lag: 0.05, twinkle: 0.4 }, 0.04); },
    willow: (p: THREE.Vector3, a: RGB = GOLD, k = 1) => { this.bang(p, a, 1.2 * k); this.sphere(p, 120, 25 * k, { life: 4.8, size: 0.75, drag: 1.2, fall: 9, from: a, to: ORANGE, tail: 17, lag: 0.07, twinkle: 0.8 }, 0.14); },
    ring: (p: THREE.Vector3, a = pick(HUES), b = pick(HUES), k = 1) => {
      this.bang(p, a, 0.8 * k); const T = this.now.value, n = this.v(), x = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0.3, 1, 0.2)).normalize(), y = new THREE.Vector3().crossVectors(n, x);
      for (let i = 0; i < 64; i++) { const t = (i / 64) * 6.283; this.put(p, { v: x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y, Math.sin(t)).multiplyScalar(22 * k * 1.9 * this.big), born: T, life: 2.4, size: 0.95 * this.big, drag: 1.9, fall: 4, from: a, to: a, tail: 3, lag: 0.03 }); }
      this.sphere(p, 80, 11 * k, { life: 2.1, size: 0.8, drag: 1.9, fall: 4, from: b, to: b, tail: 1 });
    },
    palm: (p: THREE.Vector3, a: RGB = GOLD, k = 1) => {
      this.bang(p, a, 1.1 * k); const T = this.now.value;
      for (let i = 0; i < 15; i++) { const t = (i / 15) * 6.283 + range(-0.1, 0.1), up = range(0.1, 0.75); this.put(p, { v: new THREE.Vector3(Math.cos(t), up, Math.sin(t)).multiplyScalar(range(26, 32) * k * 1.3 * this.big), born: T, life: 3.1, size: 1.25 * this.big, drag: 1.3, fall: 12 * this.big, from: a, to: ORANGE, tail: 26, lag: 0.028, twinkle: 0.3 }); }
    },
    crackle: (p: THREE.Vector3, a = pick(HUES), k = 1) => {
      this.bang(p, a, 0.9 * k); const T = this.now.value, drag = 1.7, dirs = Array.from({ length: Math.round(90 * this.rich) }, () => this.v().multiplyScalar(20 * k * drag * this.big * range(0.75, 1.05)));
      for (const v of dirs) { this.put(p, { v, born: T, life: 1.7, size: 0.75 * this.big, drag, fall: 5, from: a, to: GOLD, tail: 5 }); const t = range(1.15, 1.9), e = (1 - Math.exp(-drag * t)) / drag, q = p.clone().addScaledVector(v, e); q.y -= (5 * (t - e)) / drag; for (let i = 0; i < 8; i++) this.put(q, { v: this.v().multiplyScalar(range(5, 13) * this.big), born: T + t, life: range(0.25, 0.6), size: 0.62 * this.big, drag: 3, fall: 4, from: SILVER, to: GOLD, twinkle: 1 }); }
      this.at(T + 1.2, () => this.onCrackle(p));
    },
    cluster: (p: THREE.Vector3, k = 1) => { this.bang(p, SILVER, 0.5 * k); for (let i = 0; i < 7; i++) { const q = p.clone().add(this.v().multiplyScalar(range(12, 20) * k * this.big)), c = HUES[i], T = this.now.value; this.put(p, { v: q.clone().sub(p).multiplyScalar(2.6), born: T, life: 0.6, size: 0.8 * this.big, drag: 2, fall: 0, from: c, to: c, tail: 5, lag: 0.02 }); this.at(T + 0.55 + i * 0.07, () => { this.bang(q, c, 0.35); this.sphere(q, 70, 9 * k, { life: 1.9, size: 0.72, drag: 1.9, fall: 4, from: c, to: c, tail: 4, lag: 0.045 }); }); } },
    glitter: (p: THREE.Vector3, k = 1) => { this.bang(p, SILVER, 0.9 * k); this.sphere(p, 330, 21 * k, { life: 4.0, size: 0.78, drag: 2.2, fall: 3.4, from: SILVER, to: SILVER, twinkle: 1 }, 0.45); },
    heart: (p: THREE.Vector3, a: RGB = RED, k = 1) => { this.bang(p, a, 0.9 * k); const T = this.now.value; for (let i = 0; i < 110; i++) { const t = (i / 110) * 6.283, x = 16 * Math.sin(t) ** 3, y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t); for (const [s, c] of [[1, a], [0.72, PINK]] as const) this.put(p, { v: this.right.clone().multiplyScalar(x * k * s).setY(y * k * s).multiplyScalar(2.8 * this.big), born: T, life: 3.2, size: 0.95 * this.big, drag: 2.8, fall: 1.6, from: c, to: c, tail: 2, lag: 0.03 }); } },
  };

  /** A fan of stars thrown up from behind the rooftops. */
  private fountain(x: number, a: RGB, b: RGB) {
    const T = this.now.value, p = this.sky(x, 0, FAR).setY(this.o.y + 6); this.onLaunch(p); this.flash.r += a[0] * 0.12; this.flash.g += a[1] * 0.12; this.flash.b += a[2] * 0.12;
    for (let i = 0, n = Math.round(70 * this.rich); i < n; i++) { const t = range(-0.55, 0.55) - x * 0.15, c = i % 3 ? a : b; this.put(p, { v: this.right.clone().multiplyScalar(Math.sin(t)).setY(Math.cos(t)).multiplyScalar(range(26, 62)), born: T + range(0, 0.5), life: range(1.3, 2.5), size: 0.8 * this.big, drag: 1.1, fall: 22, from: c, to: c, tail: 7, lag: 0.03, twinkle: 0.4 }); }
  }

  /** A dog's name, `h` metres tall, written across the sky facing whoever is watching. It hangs a while, then falls as glitter. */
  private name(dog: number, p: THREE.Vector3, h: number) {
    const T = this.now.value, [ink, dust] = INK[dog], drag = 4.4; this.bang(p, ink, 1.2); this.onName(dog);
    for (const [u, w] of this.words[dog].dots) {
      const to = this.right.clone().multiplyScalar(u * h).setY(w * h), out = to.clone().add(this.v().multiplyScalar(0.012 * h)); this.put(p, { v: out.multiplyScalar(drag), born: T, life: range(4.7, 5.5), size: h * 0.082, drag, fall: 0.8, from: ink, to: ink, tail: 1, lag: 0.02 });
      const q = p.clone().add(to); q.y -= 0.5; if (Math.random() < 0.8) this.put(q, { v: this.v().multiplyScalar(range(0.5, 2.2)), born: T + range(3.2, 4.4), life: range(1.2, 2.8), size: h * 0.05, drag: 1.6, fall: range(3, 7), from: dust, to: dust, twinkle: 1 });
    }
    // A burst of loose sparks gives the letters their bang.
    this.sphere(p, 110, h * 1.5, { life: 1.5, size: 0.6, drag: 2.6, fall: 5, from: dust, to: ink, twinkle: 0.7, tail: 2 }, 0.5);
  }

  // ---------------------------------------------------------------- the show
  /** Begin, over `village`. `order` is which dog's name comes first. */
  start(village: THREE.Vector3, order: number[]) { this.clear(); this.o.copy(village); this.running = true; this.rounds = 0; this.points.visible = true; this.script(0.3, order); }
  clear() { this.cues = []; this.running = false; this.points.visible = false; this.now.value = 0; this.flash.setRGB(0, 0, 0); this.head = 0; for (let i = 0; i < this.n; i++) this.data[i * STRIDE + 6] = -999; this.dirty = [0, this.n - 1]; }

  /** A point `x` across the view (-1 to 1) and `y` of the way up from the hilltops to the top of the picture. */
  private sky(x: number, y: number, far = FAR + range(-12, 14)) { const low = this.cam.y + far * 0.16; return this.cam.clone().addScaledVector(this.fwd, far).addScaledVector(this.right, (x * this.wide * far) / FAR / 2).setY(low + ((this.top - low) * y * far) / FAR); }

  private script(from: number, order: number[]) {
    const { kinds: K } = this, up = (t: number, x: number, y: number, burst: (p: THREE.Vector3) => void) => this.at(from + t, () => this.shell(this.sky(x, y), burst));
    // A name on its own, or as the `line`th of all three: side by side, or one above another on a tall screen.
    const word = (t: number, dog: number, line = -1) => this.at(from + t, () => {
      const all = line >= 0, x = all && !this.tall ? (line - 1) * 0.68 : 0, y = !all ? 0.6 : this.tall ? 0.78 - line * 0.25 : line === 1 ? 0.68 : 0.56;
      const h = Math.min((this.top - this.cam.y) * 0.46, (this.wide * (this.tall ? 0.84 : 0.5)) / this.words[dog].width) * (all ? (this.tall ? 0.62 : 0.58) : 1), p = this.sky(x, y, FAR); this.shell(p, () => this.name(dog, p, h));
    });
    // Opening salvo.
    up(0, -0.62, 0.44, (p) => K.peony(p, RED, GOLD)); up(0.35, 0, 0.72, (p) => K.peony(p, GREEN, SILVER, 1.1)); up(0.7, 0.62, 0.48, (p) => K.peony(p, BLUE, GOLD)); up(2.1, -0.1, 0.9, (p) => K.willow(p, GOLD, 1.1));
    const fans = (t: number, a: RGB, b: RGB) => { for (const [i, x] of [-0.5, 0.5, -0.8, 0.8].entries()) this.at(from + t + Math.floor(i / 2) * 0.35, () => this.fountain(x, a, b)); };
    order.forEach((dog, i) => fans([5.75, 13.95, 22.15][i], ...INK[dog]));
    // Each pup in turn, front seat first, with something different between.
    word(4.4, order[0]); up(8.2, -0.7, 0.36, (p) => K.palm(p, GOLD, 0.8)); up(8.5, 0.7, 0.4, (p) => K.palm(p, GOLD, 0.8)); up(9.9, 0.1, 0.84, (p) => K.cluster(p, 1.15));
    word(12.6, order[1]); up(16.6, -0.6, 0.6, (p) => K.ring(p, VIOLET, GOLD)); up(17.0, 0.6, 0.64, (p) => K.ring(p, AQUA, PINK)); up(18.2, 0, 0.76, (p) => K.crackle(p, RED, 1.15));
    word(20.8, order[2]); up(25.5, 0, 0.72, (p) => K.heart(p, RED, 1.05)); up(26.9, -0.65, 0.64, (p) => K.glitter(p)); up(27.2, 0.65, 0.68, (p) => K.glitter(p));
    // The barrage, building.
    const big = [(p: THREE.Vector3) => K.chrysanthemum(p, pick(HUES), GOLD), (p: THREE.Vector3) => K.peony(p), (p: THREE.Vector3) => K.crackle(p), (p: THREE.Vector3) => K.ring(p), (p: THREE.Vector3) => K.chrysanthemum(p, SILVER, pick(HUES), 1.1)];
    for (let i = 0; i < 24; i++) up(29.2 + 6.8 * (i / 24) ** 0.85, (((i * 0.618) % 1) * 2 - 1) * 0.85, 0.32 + ((i * 17) % 34) / 55, big[i % big.length]);
    fans(29.4, GOLD, SILVER); fans(32.2, RED, GOLD); fans(35, BLUE, SILVER); fans(39.6, GOLD, RED);
    // All three together, then gold raining down over everything.
    order.forEach((dog, i) => word(38.2 + i * 0.35, dog, i));
    for (const [i, x] of [-0.72, 0, 0.72].entries()) up(43.4 + i * 0.25, x, i === 1 ? 0.92 : 0.74, (p) => K.willow(p, GOLD, 1.25));
    this.at(from + 52, () => { if (++this.rounds < 4) this.script(this.now.value, order); else this.running = false; });
  }

  /** Fit the show to what can be seen, however the screen is shaped or turned. */
  private frame(camera: THREE.PerspectiveCamera) {
    camera.getWorldPosition(this.cam); this.right.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    this.tall = camera.aspect < 0.9; const half = (camera.fov * Math.PI) / 360; camera.getWorldDirection(this.fwd); this.top = this.cam.y + FAR * Math.tan(Math.min(1.1, Math.asin(this.fwd.y) + half)); this.fwd.setY(0).normalize(); this.wide = Math.min(230, 2 * FAR * Math.tan(half) * camera.aspect * 0.94); this.big = clamp(Math.min(this.wide / 130, (this.top - this.cam.y) / 78), 0.75, 1.5);
  }

  update(dt: number, camera: THREE.PerspectiveCamera) {
    this.flash.multiplyScalar(Math.exp(-dt * 3.2)); if (!this.points.visible) return;
    this.now.value += dt; this.frame(camera);
    for (let i = 0; i < this.cues.length; i++) if (this.cues[i].t <= this.now.value) { const { run } = this.cues.splice(i--, 1)[0]; run(); }
    if (this.dirty) { const [a, b] = this.dirty; this.buffer.addUpdateRange(a * STRIDE, (b - a + 1) * STRIDE); this.buffer.needsUpdate = true; this.dirty = null; }
    if (!this.running && !this.cues.length && this.flash.r < 0.001) this.points.visible = false;
  }
}
