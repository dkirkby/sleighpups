import * as THREE from 'three';
import { mulberry32 } from '../utils';

/** Metres at which a sound is as loud as it was mixed: about how far the camera sits from the sled. */
const NEAR = 6.5;
/** What a trip round the head takes off a sound straight ahead, given back. */
const MAKEUP = 1.8;

/** How much echo there is out on the snow, and between rock walls. Snow swallows sound, so the first is slight. */
const OPEN = 1.25, ROCK = 4.5;

/** One spot in the world that sounds come from. Feed `in`; it is heard from wherever `at` is now. */
export class Place {
  readonly in: GainNode;
  private fade: GainNode; private air: BiquadFilterNode; private pan: PannerNode; private send: GainNode;
  private fresh = true;
  /** `at` is read every frame, so hand over a live vector to follow something. `ref` is how far off it plays at full level. */
  constructor(c: BaseAudioContext, dry: AudioNode, wet: AudioNode, public at: THREE.Vector3, private ref = NEAR, private echo = 0.3, readonly until = Infinity) {
    this.in = c.createGain(); this.in.channelCount = 1; this.in.channelCountMode = 'explicit';
    this.air = c.createBiquadFilter(); this.air.type = 'lowpass'; this.air.Q.value = 0.3; this.fade = c.createGain(); this.send = c.createGain();
    // HRTF: each ear gets the sound as it would arrive round a real head. Distance is worked out here instead.
    this.pan = new PannerNode(c, { panningModel: 'HRTF', distanceModel: 'linear', rolloffFactor: 0, positionZ: -1 });
    this.in.connect(this.air).connect(this.fade).connect(this.pan).connect(dry); this.air.connect(this.send).connect(wet);
  }
  /** `ear` is the camera's inverse world matrix: x right, y up, -z ahead, just as Web Audio has it. */
  move(ear: THREE.Matrix4, now: number) {
    const v = tmp.copy(this.at).applyMatrix4(ear), d = v.length(), near = Math.max(d, 0.6), { pan } = this;
    v.divideScalar(near); if (d < 0.6) v.z -= 0.6 - d; // right on top of the camera: no direction to speak of
    pan.positionX.value = v.x; pan.positionY.value = v.y; pan.positionZ.value = v.z;
    const level = Math.min(1.7, (this.ref / near) ** 0.9), behind = Math.max(0, v.z);
    // Distance and the back of the head both take the edge off, and far things are mostly echo.
    this.to(this.fade.gain, level * MAKEUP, now); this.to(this.air.frequency, Math.max(700, 19000 * Math.exp(-Math.max(0, near - this.ref) / 110) * (1 - 0.5 * behind)), now);
    this.to(this.send.gain, this.echo * Math.min(1.3, (this.ref / near) ** 0.45), now); this.fresh = false;
  }
  private to(p: AudioParam, v: number, now: number) { if (this.fresh) p.value = v; else p.setTargetAtTime(v, now, 0.025); }
  drop() { for (const n of [this.in, this.air, this.fade, this.pan, this.send]) n.disconnect(); }
}
const tmp = new THREE.Vector3();

/** An echo of a place, different in each ear. `rays` are [seconds, level, side] for the first clear reflections. */
function room(rate: number, seconds: number, fall: number, density: number, dull: number, rays: [number, number, number][], seed: number) {
  const n = Math.floor(seconds * rate), b = [new Float32Array(n), new Float32Array(n)], rnd = mulberry32(seed);
  for (let ch = 0; ch < 2; ch++) {
    const d = b[ch]; let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate, k = dull + (1 - dull) * Math.exp(-t * 6); // loses its highs as it goes
      low += ((rnd() * 2 - 1) * Math.exp(-t * fall) * Math.min(1, t / 0.02) * density - low) * k; d[i] = low;
    }
    for (const [t, level, side] of rays) {
      const at = Math.floor((t + (ch ? -1 : 1) * side * 0.0003) * rate), g = level * (1 + (ch ? 1 : -1) * side * 0.6);
      let s = 0; for (let i = 0; i < 160 && at + i < n; i++) { s += ((i < 24 ? rnd() * 2 - 1 : 0) - s) * 0.35; d[at + i] += s * g; }
    }
  }
  return b;
}

/** Working the two echoes out takes a phone a good fraction of a second, so it can be done ahead of time. */
let made: { rate: number; open: Float32Array<ArrayBuffer>[]; rock: Float32Array<ArrayBuffer>[] } | undefined;
export function echoes(rate: number) {
  if (made?.rate === rate) return made;
  return (made = { rate,
    // Fresh snow soaks up nearly everything; what comes back is the far side of the valley.
    open: room(rate, 2.4, 2.6, 0.32, 0.1, [[0.17, 1.6, -0.8], [0.29, 1.4, 0.9], [0.47, 1.1, -0.4], [0.71, 0.8, 0.6], [1.02, 0.5, -0.7]], 3),
    // Bare rock a few metres to either side: quick, bright slaps from left and right.
    rock: room(rate, 1.1, 5.5, 0.6, 0.45, [[0.011, 2.4, 1], [0.016, 2.2, -1], [0.027, 1.8, -0.9], [0.034, 1.7, 1], [0.052, 1.2, 0.8], [0.063, 1.1, -0.8], [0.09, 0.8, 0.5]], 8) });
}

/** Everything heard is somewhere: this keeps track of where, relative to the camera, and of the echo around it. */
export class Space {
  private wet: GainNode; private open: GainNode; private rock: GainNode; private rockIn: ConvolverNode; private near = false; private quiet = 0; private places: Place[] = [];
  private ear = new THREE.Matrix4();
  constructor(readonly c: BaseAudioContext, out: AudioNode) {
    this.wet = c.createGain(); this.wet.channelCount = 1; this.wet.channelCountMode = 'explicit';
    const hall = (d: Float32Array<ArrayBuffer>[]) => { const v = c.createConvolver(), g = c.createGain(), b = c.createBuffer(2, d[0].length, c.sampleRate); d.forEach((x, ch) => b.copyToChannel(x, ch)); v.buffer = b; v.connect(g).connect(out); return { v, g }; };
    const ready = echoes(c.sampleRate), open = hall(ready.open), rock = hall(ready.rock);
    this.open = open.g; this.rock = rock.g; this.rockIn = rock.v; this.wet.connect(open.v); this.rock.gain.value = 0;
  }
  /** A spot to play things from into `to`, for good or for `seconds`. */
  place(to: AudioNode, at: THREE.Vector3, ref?: number, echo?: number, seconds = Infinity) {
    const p = new Place(this.c, to, this.wet, at, ref, echo, this.c.currentTime + seconds); this.places.push(p); p.move(this.ear, this.c.currentTime); return p;
  }
  /** `walls` is 0 out in the open and 1 deep in a gully; `trees` 1 is thick forest, which swallows echoes. */
  update(camera: THREE.Camera, walls: number, trees: number) {
    const now = this.c.currentTime; camera.updateMatrixWorld(); this.ear.copy(camera.matrixWorldInverse);
    this.places = this.places.filter((p) => { if (now < p.until) { p.move(this.ear, now); return true; } p.drop(); return false; });
    this.open.gain.setTargetAtTime(OPEN * (1 - 0.6 * walls) * (1 - 0.5 * trees), now, 0.2); this.rock.gain.setTargetAtTime(ROCK * walls, now, 0.12);
    // An echo costs the same to work out whether or not it can be heard, so the gully's only runs in the gully.
    if (walls > 0) { this.quiet = now; if (!this.near) { this.near = true; this.wet.connect(this.rockIn); } } else if (this.near && now > this.quiet + 2) { this.near = false; this.wet.disconnect(this.rockIn); }
  }
  get count() { return this.places.length; }
}
