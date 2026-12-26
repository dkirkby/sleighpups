/**
 * Every sound is synthesised except the owls and the dogs' yelps, which are real. (The choir is too, but ahead of time: tools/sing.mjs.) Each comes from its own spot in the world and is
 * heard from the camera, in stereo meant for headphones (see Space.ts). Call `unlock` from a user gesture.
 */
import * as THREE from 'three';
import { BELLS, Ring, STRAPS } from '../physics/Bells';
import { Bus, Mixer } from './Mixer';
import { echoes, Place, Space } from './Space';
import callUrl from '../assets/owls/great-horned-owl-call.mp3';
import duetUrl from '../assets/owls/great-horned-owl-duet.mp3';
import yelpsUrl from '../assets/dogs/yelps.mp3';
import joyUrl from '../assets/choir/joy-to-the-world.mp3';
import silentUrl from '../assets/choir/silent-night.mp3';
import comeUrl from '../assets/choir/o-come-all-ye-faithful.mp3';
import harkUrl from '../assets/choir/hark-the-herald-angels-sing.mp3';

/** In the order of CAROLS in carols.ts. */
const SUNG = [joyUrl, silentUrl, comeUrl, harkUrl];

export type OwlCall = 'call' | 'duet';

// "Jingle Bells" (J. L. Pierpont, 1857) chorus in semitones from C5: one note per arch.
const E = 4, F = 5, G = 7, C = 0, D = 2, A1 = [E, E, E, E, E, E, E, G, C, D, E];
const TUNE = [...A1, F, F, F, F, F, E, E, E, E, D, D, E, D, G, ...A1, F, F, F, F, F, E, E, E, G, G, F, D, C];


/** Notes the bells are tuned to, biggest first, so that however they fall they chime in the key of the tune. */
const BRASS = [1568, 2093, 2637, 3136, 3520, 4186];
/** One strike on a small slit brass bell. The slits split its voice into close pairs that shimmer. */
export function strike(rate: number, f: number, hard: boolean) {
  const d = new Float32Array(Math.floor(rate * 0.75));
  for (const [ratio, level, ring] of [[1, 1, 0.17], [1.012, 0.6, 0.15], [1.47, 0.42, 0.1], [1.495, 0.3, 0.09], [2.09, 0.34, 0.07], [2.56, 0.26, 0.055], [2.6, 0.2, 0.05], [3.4, 0.16, 0.035]]) {
    const w = (2 * Math.PI * f * ratio) / rate; if (w > 2.7) continue;
    const g = level * (hard ? ratio ** -0.2 : ratio ** -1.7), fall = 1 / (ring * rate), ph = ratio * 7;
    for (let i = 0; i < d.length; i++) d[i] += g * Math.exp(-i * fall) * Math.sin(w * i + ph) * Math.min(1, i / 12);
  }
  let top = 0; for (const x of d) top = Math.max(top, Math.abs(x)); for (let i = 0; i < d.length; i++) d[i] /= top; return d;
}
/** Every bell struck softly and hard. Kept, because it takes a phone a while. */
let struck: { rate: number; notes: Float32Array<ArrayBuffer>[][] } | undefined;
const strikes = (rate: number) => (struck?.rate === rate ? struck : (struck = { rate, notes: BRASS.map((f) => [false, true].map((hard) => strike(rate, f, hard))) })).notes;
/** Pitch of each dog's bark: Bear, Daisy, LuLu. */
const VOICE = [0.88, 1.05, 1.28];
/** Loudness of a yelp at the hardest knock. Gentler ones fall off with the force. */
const YELP = 1.1;
/** The recorded yelps lie end to end in one file, one every `every` seconds, from the softest whimper to the fullest cry. */
const CRIES = { count: 14, every: 0.8 };

export class AudioEngine {
  private ctx?: AudioContext;
  private mix!: Mixer; private space!: Space;
  private noise!: AudioBuffer;
  private wind!: { g: GainNode; f: BiquadFilterNode; p: StereoPannerNode };
  private carve: { g: GainNode; f: BiquadFilterNode }[] = [];
  private straps: Place[] = []; private body!: Place; private dogs: Place[] = [];
  private brass: [AudioBuffer, AudioBuffer][] = []; private ringing = 0;
  private owls: Partial<Record<OwlCall, AudioBuffer>> = {};
  private carols = new Map<number, AudioBuffer | null>(); private song?: { s: AudioBufferSourceNode; g: GainNode; from: number };
  private cries?: AudioBuffer; private lately: number[] = [];
  /** Where things are on the sled, in the world. Keep these up to date and their sounds follow. */
  readonly at = { sled: new THREE.Vector3(), flanks: [0, 1].map(() => new THREE.Vector3()), dogs: [0, 1, 2].map(() => new THREE.Vector3()), straps: Array.from({ length: STRAPS }, () => new THREE.Vector3()) };
  /** Never remembered: every visit starts with sound. */
  muted = false;
  private meters: AnalyserNode[] = [];

  /** Work out ahead of time what the first tap would otherwise have to wait for. Nearly every device runs at 48 kHz. */
  prepare(rate = 48000) { strikes(rate); echoes(rate); }

  private held = false;
  /** Silence everything mid-note while the game is paused, and pick up where it left off. */
  hold(on: boolean) { this.held = on; if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()); }
  unlock() {
    if (this.ctx) { if (!this.held && document.visibilityState === 'visible') void this.ctx.resume(); return; }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    // Without this, an iPhone's silent switch also silences Web Audio.
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    const c = (this.ctx = new Ctor());
    const mix = (this.mix = new Mixer(c)), split = c.createChannelSplitter(2); mix.mute(this.muted); mix.out.connect(c.destination);
    mix.out.connect(split); this.meters = [0, 1].map((ch) => { const m = c.createAnalyser(); m.fftSize = 2048; split.connect(m, ch); return m; });
    this.space = new Space(c, mix.in);
    // Different noise in each channel, so the wind is all around rather than in the middle of the head.
    this.noise = c.createBuffer(2, c.sampleRate * 3, c.sampleRate);
    for (const ch of [0, 1]) { const d = this.noise.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const w = this.bed('lowpass', 400, 0.5, 0), p = c.createStereoPanner(); w.g.connect(p).connect(mix.bus.bed); this.wind = { ...w, p };

    const { space, at } = this, { bus } = mix; this.body = space.place(bus.jolts, at.sled); this.dogs = at.dogs.map((d) => space.place(bus.life, d)); this.straps = at.straps.map((s) => space.place(bus.life, s, undefined, 0.35));
    this.carve = at.flanks.map((r, i) => { const b = this.bed('bandpass', 2400, 0.7, 0.4 + i * 1.3); b.g.connect(space.place(bus.bed, r, undefined, 0.12).in); return b; });
    this.brass = strikes(c.sampleRate).map((pair) => pair.map((d) => { const b = c.createBuffer(1, d.length, c.sampleRate); b.copyToChannel(d, 0); return b; }) as [AudioBuffer, AudioBuffer]);
    this.load(callUrl, (b) => { this.owls.call = b; }); this.load(duetUrl, (b) => { this.owls.duet = b; }); this.load(yelpsUrl, (b) => { this.cries = b; });
    document.addEventListener('visibilitychange', () => { if (document.hidden) void c.suspend(); else if (!this.held) void c.resume(); });
  }
  private load(url: string, done: (b: AudioBuffer) => void, failed?: () => void) {
    void fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); }).then((b) => this.ctx!.decodeAudioData(b)).then(done).catch((e) => { console.warn(`Recording ${url} did not load`, e); failed?.(); });
  }
  private bed(type: BiquadFilterType, freq: number, q: number, from: number) {
    const c = this.ctx!, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = 0; s.connect(f).connect(g); s.start(0, from); return { g, f };
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.mix.mute(this.muted, this.ctx.currentTime);
    return this.muted;
  }
  /** A spot in the world for one sound. A vector that moves is followed. */
  private spot(bus: Bus, at: THREE.Vector3, seconds: number, ref?: number, echo?: number) { return this.space.place(this.mix.bus[bus], at, ref, echo, seconds).in; }

  /** Debug: level actually reaching each ear, in dBFS. */
  level() {
    if (!this.ctx) return null;
    const ear = this.meters.map((m) => { const d = new Float32Array(2048); m.getFloatTimeDomainData(d); let sum = 0, peak = 0; for (const x of d) { sum += x * x; peak = Math.max(peak, Math.abs(x)); } return { rms: 10 * Math.log10(sum / 2048 + 1e-12), peak: 20 * Math.log10(peak + 1e-6) }; });
    return { left: ear[0], right: ear[1], places: this.space.count, ringing: this.ringing, working: this.mix.working() };
  }

  /**
   * Real great horned owls (credits: src/assets/owls/CREDITS.md). `call` is one clear male nearby;
   * `duet` is a pair answering each other, softened by distance and the valley's echo.
   */
  hoot(kind: OwlCall, at: THREE.Vector3, volume = 1, delay = 0) {
    const buffer = this.owls[kind]; if (!this.ctx || !buffer) return;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), far = kind === 'duet';
    s.buffer = buffer; s.playbackRate.value = 0.97 + Math.random() * 0.06; // no two calls quite alike
    g.gain.value = volume * (far ? 0.24 : 0.27); f.type = 'lowpass'; f.frequency.value = far ? 1100 : 4500;
    s.connect(f).connect(g).connect(this.spot('owls', at, delay + buffer.duration * 1.05 + 2, far ? 150 : 11, far ? 0.9 : 0.45)); s.start(c.currentTime + delay);
  }

  /** Once a frame: where the ears are, what is around them, and the sounds that never stop. */
  frame(camera: THREE.Camera, ride: { speed: number; lean: number; grounded: boolean; walls: number; trees: number; time: number }) {
    if (!this.ctx) return;
    const { speed, lean, grounded, walls, trees, time } = ride, t = this.ctx.currentTime, v = Math.min(1.2, speed / 26);
    this.space.update(camera, walls, trees);
    this.carve.forEach((c, i) => {
      const bite = Math.max(0, lean * (i ? 1 : -1)); // the runner on the inside of the turn digs in
      c.g.gain.setTargetAtTime(grounded ? v * (0.085 + 0.30 * bite + 0.05 * Math.abs(lean)) : 0, t, 0.05); c.f.frequency.setTargetAtTime(1500 + 1700 * v + 900 * bite + i * 130, t, 0.08);
    });
    // Gusts wander from ear to ear, and blow on the cheek turned out of a bend. Rock and trees give shelter.
    const gust = Math.sin(time * 0.7) * 0.5 + Math.sin(time * 1.63 + 2) * 0.3;
    this.wind.g.gain.setTargetAtTime((0.035 + v * v * 0.42 * (grounded ? 1 : 1.5)) * (1 - 0.35 * Math.max(walls, trees * 0.8)) * (1 + 0.2 * gust), t, 0.12);
    this.wind.f.frequency.setTargetAtTime(220 + 900 * v, t, 0.15); this.wind.p.pan.setTargetAtTime(Math.max(-0.7, Math.min(0.7, gust * 0.35 - lean * 0.35)), t, 0.25);
  }

  /** Sleigh bells: one ring for every strike of a pellet, as loud and as bright as it was hard. */
  ring(rings: Ring[]) {
    if (!this.ctx || !rings.length) return;
    const c = this.ctx, t = c.currentTime + 0.005;
    // A crash can set off hundreds at once. Past a point more of them only blur, so the hardest win.
    for (const r of rings.length > 16 ? [...rings].sort((a, b) => b.v - a.v).slice(0, 16) : rings) {
      if (r.v < 0.2 || this.ringing >= (r.v > 1 ? 64 : 40)) continue; // room is kept for the hard ones
      const { tone, strap } = BELLS[r.bell], s = c.createBufferSource(), g = c.createGain(), hard = Math.min(1, r.v / 2.2);
      s.buffer = this.brass[tone][r.v > 0.75 ? 1 : 0]; s.playbackRate.value = 1 + ((r.bell * 7) % 5 - 2) * 0.004; g.gain.value = 0.012 + 0.13 * hard ** 1.3;
      s.connect(g).connect(this.straps[strap].in); s.start(t + r.at); if (r.v <= 0.75) s.stop(t + r.at + 0.4); this.ringing++; s.onended = () => { this.ringing--; g.disconnect(); };
    }
  }

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  private tone(to: AudioNode, f: number, t: number, peak: number, decay: number, type: OscillatorType = 'sine') {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f;
    this.env(g, t, peak, 0.004, decay); o.connect(g).connect(to); o.start(t); o.stop(t + decay + 0.05);
  }
  private hit(to: AudioNode, t: number, type: BiquadFilterType, f: number, peak: number, decay: number, q = 0.8) {
    const c = this.ctx!, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = q; this.env(g, t, peak, 0.004, decay);
    s.connect(b).connect(g).connect(to); s.start(t, Math.random() * 2); s.stop(t + decay + 0.05);
  }
  private bell(to: AudioNode, f: number, t: number, v: number) { this.tone(to, f, t, v, 1.0); this.tone(to, f * 2.756, t, v * 0.35, 0.45); this.tone(to, f * 5.4, t, v * 0.12, 0.2); }

  /** Each light plays the next note of the tune with a quick rising sparkle on top, from the arch as it goes by overhead. */
  arch(count: number, at: THREE.Vector3) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, to = this.spot('life', at, 2.5, 11, 0.6), root = 523.25 * 2 ** (TUNE[(count - 1) % TUNE.length] / 12);
    this.bell(to, root, t, 0.2); this.bell(to, root * 1.5, t + 0.07, 0.07); this.bell(to, root * 2, t + 0.13, 0.07); this.bell(to, root * 3, t + 0.19, 0.035);
  }
  gate(at: THREE.Vector3) { if (this.ctx) this.tone(this.spot('life', at, 1), 1568, this.ctx.currentTime, 0.05, 0.18, 'triangle'); }
  cane(at: THREE.Vector3) { if (!this.ctx) return; const t = this.ctx.currentTime, to = this.spot('jolts', at, 1); this.tone(to, 420, t, 0.2, 0.09, 'square'); this.tone(to, 690, t + 0.02, 0.12, 0.12, 'triangle'); }
  /** A lighted hoop is hit: a hollow knock of wood, then its strings of bulbs rattling as it rocks. */
  hoop(at: THREE.Vector3, hard: number) {
    if (!this.ctx) return; const t = this.ctx.currentTime, to = this.spot('jolts', at, 1.5), k = 0.45 + 0.55 * hard;
    this.tone(to, 196, t, 0.34 * k, 0.16, 'triangle'); this.tone(to, 311, t, 0.2 * k, 0.1, 'triangle'); this.hit(to, t, 'bandpass', 1250, 0.45 * k, 0.045, 2);
    for (let i = 0; i < 9 + 12 * hard; i++) { const d = 0.03 + Math.random() ** 1.5 * 0.7; this.tone(to, 2600 + Math.random() * 2900, t + d, 0.035 * k * (1 - d) * (0.4 + Math.random()), 0.05); }
  }
  /** The sled takes a knock: from below, or on one `side`. */
  thud(k: number, side = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), v = Math.min(1, k), to = side ? this.spot('jolts', this.at.flanks[side > 0 ? 1 : 0], 1) : this.body.in;
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.13); this.env(g, t, 0.55 * v + 0.05, 0.004, 0.2);
    o.connect(g).connect(to); o.start(t); o.stop(t + 0.3);
    this.hit(to, t, 'bandpass', 900, 0.22 * v, 0.06, 3); this.hit(to, t + 0.01, 'highpass', 2600, 0.12 * v, 0.22);
  }
  /** Wood snapping: a snowman's arm, or a branch. */
  snap(at: THREE.Vector3) { if (!this.ctx) return; const t = this.ctx.currentTime, to = this.spot('jolts', at, 1); this.hit(to, t, 'bandpass', 2600, 0.5, 0.03, 1.5); this.hit(to, t + 0.025, 'bandpass', 1500, 0.35, 0.05, 1.5); this.hit(to, t + 0.04, 'lowpass', 600, 0.2, 0.12); }
  private coned = 0;
  /** A pine cone knocked aside: a dry, hollow little rattle. */
  cone(at: THREE.Vector3, hard: number) {
    if (!this.ctx) return; const t = this.ctx.currentTime; if (t - this.coned < 0.05) return; this.coned = t;
    const to = this.spot('life', at, 1), f = 1500 + Math.random() * 900; for (const [d, k] of [[0, 1], [0.018, 0.55], [0.041, 0.4]]) this.hit(to, t + d, 'bandpass', f * (1 + d * 6), 0.34 * hard * k, 0.022, 5); this.tone(to, f * 0.42, t, 0.07 * hard, 0.05, 'triangle');
  }
  /** Packed snow giving way: a soft heavy thump, a burst of crunching grains, then bits pattering down. */
  snowman(k: number, at: THREE.Vector3) {
    k *= 0.62;
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), to = this.spot('jolts', at, 2.5);
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.2); this.env(g, t, 0.75 * k, 0.006, 0.3); o.connect(g).connect(to); o.start(t); o.stop(t + 0.4);
    this.hit(to, t, 'lowpass', 750, 0.9 * k, 0.24); this.hit(to, t + 0.015, 'bandpass', 1700, 0.5 * k, 0.3, 0.6);
    for (let i = 0; i < 30; i++) { const d = Math.random() ** 1.7 * 0.42; this.hit(to, t + d, 'bandpass', 500 + Math.random() * 2400, (0.42 * (1 - d) * k * (0.4 + Math.random())), 0.018 + Math.random() * 0.03, 2.5); }
    for (let i = 0; i < 16; i++) this.hit(to, t + 0.4 + Math.random() * 0.9, 'lowpass', 300 + Math.random() * 700, 0.16 * k * Math.random(), 0.05);
  }
  /** The pack surges forward. */
  whoosh() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(350, t); f.frequency.exponentialRampToValueAtTime(3200, t + 0.5);
    this.env(g, t, 0.4, 0.12, 0.8); s.connect(f).connect(g).connect(this.mix.bus.jolts); g.connect(this.body.in); s.start(t); s.stop(t + 1.1);
  }
  /** A bark from the dog in `seat`: a buzzy falling pitch through two mouth formants. `dog` says whose voice, `lift` how excited. */
  bark(seat: number, dog: number, lift = 1, delay = 0, v = 1) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), out = c.createGain(), pitch = VOICE[dog] * lift * (0.97 + Math.random() * 0.06);
    o.type = 'sawtooth'; o.frequency.setValueAtTime(330 * pitch, t); o.frequency.linearRampToValueAtTime(520 * pitch, t + 0.035); o.frequency.exponentialRampToValueAtTime(190 * pitch, t + 0.16);
    const n = c.createBufferSource(), ng = c.createGain(); n.buffer = this.noise; ng.gain.value = 0.5;
    this.env(out, t, 0.55 * v, 0.012, 0.15);
    for (const [f, q, k] of [[720, 4, 1], [1350, 5, 0.7], [2700, 4, 0.25]]) {
      const b = c.createBiquadFilter(), bg = c.createGain(); b.type = 'bandpass'; b.Q.value = q; bg.gain.value = k;
      b.frequency.setValueAtTime(f * 0.7 * pitch ** 0.5, t); b.frequency.linearRampToValueAtTime(f * pitch ** 0.5, t + 0.05); b.frequency.linearRampToValueAtTime(f * 0.65, t + 0.17);
      o.connect(b); n.connect(ng).connect(b); b.connect(bg).connect(out);
    }
    out.connect(this.dogs[seat].in); o.start(t); o.stop(t + 0.22); n.start(t, Math.random()); n.stop(t + 0.22);
  }
  /**
   * A yelp from the dog in `seat`: a real one, cut from recordings of two dogs (credits: src/assets/dogs/CREDITS.md).
   * `force` (0 to 1) is how hard the knock was. It picks how desperate a cry, and makes it louder. `dog` says whose
   * voice: the smaller the dog, the quicker and higher it plays.
   */
  yelp(seat: number, dog: number, force: number, delay = 0) {
    if (!this.ctx || !this.cries) return;
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), g = c.createGain(), { count, every } = CRIES;
    // One of the few nearest in force, but never one heard just now.
    const want = Math.min(1, force * 1.15) * (count - 1), near = Array.from({ length: count }, (_, i) => i).filter((i) => !this.lately.includes(i)).sort((a, b) => Math.abs(a - want) - Math.abs(b - want)), i = near[Math.floor(Math.random() * 4)];
    this.lately.push(i); if (this.lately.length > 5) this.lately.shift();
    s.buffer = this.cries; s.playbackRate.value = VOICE[dog] ** 0.4 * (0.96 + Math.random() * 0.07); g.gain.value = YELP * force ** 1.15;
    s.connect(g).connect(this.dogs[seat].in); s.start(t, i * every, every - 0.1); s.onended = () => g.disconnect();
  }
  /** Have carol `i` ready to sing. Decoded they are big, so only the one being sung and the next are kept. */
  rehearse(i: number) {
    if (!this.ctx || this.carols.has(i)) return;
    for (const k of this.carols.keys()) if (k !== (i + SUNG.length - 1) % SUNG.length) this.carols.delete(k);
    this.carols.set(i, null); this.load(SUNG[i], (b) => { if (this.carols.has(i)) this.carols.set(i, b); }, () => setTimeout(() => this.carols.delete(i), 4000));
  }
  /** Start carol `i`, each half of the choir heard from where it stands. False if it is not ready yet. */
  sing(i: number, halves: THREE.Vector3[]) {
    const b = this.carols.get(i); if (!this.ctx || !b || this.ctx.state !== 'running') return false;
    this.hush(); const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), split = c.createChannelSplitter(2); s.buffer = b; g.gain.value = 0.44; s.connect(g).connect(split);
    halves.forEach((at, k) => split.connect(this.spot('choir', at, b.duration + 3, 26, 0.7), k)); s.start(); this.song = { s, g, from: c.currentTime };
    this.mix.bus.jolts.gain.setTargetAtTime(0.5, c.currentTime, 0.5); return true; // the fireworks give way to them
  }
  /** How far into the carol they are (s), or -1 when nobody is singing. */
  sung() { const { song, ctx } = this; if (!song || !ctx) return -1; const t = ctx.currentTime - song.from; if (t < song.s.buffer!.duration) return t; this.hush(); return -1; }
  hush() {
    if (!this.song || !this.ctx) return; const { s, g } = this.song, t = this.ctx.currentTime; this.song = undefined;
    g.gain.setTargetAtTime(0, t, 0.12); s.stop(t + 0.7); this.mix.bus.jolts.gain.setTargetAtTime(1, t, 0.3);
  }
  wobble() { if (!this.ctx) return; const t = this.ctx.currentTime; for (let i = 0; i < 5; i++) this.tone(this.body.in, 620 - i * 70 + (i % 2) * 120, t + i * 0.11, 0.1, 0.12, 'triangle'); }
  /** The village tree rings out. */
  finish(tree: THREE.Vector3) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, to = this.spot('life', tree, 5, 45, 0.8);
    [0, 4, 7, 12, 7, 12, 16, 19, 24].forEach((n, i) => this.bell(to, 523.25 * 2 ** (n / 12), t + i * 0.13, 0.2));
  }
  /** Fireworks are heard a moment after they are seen: `lag` is how long the sound takes to arrive. A shell thumps out of its mortar, and some whistle on the way up. */
  launch(at: THREE.Vector3, lag: number) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + lag, to = this.spot('jolts', at, 3, 50, 0.7); this.hit(to, t, 'lowpass', 160, 0.7, 0.16);
    if (Math.random() < 0.4) { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(2300 + Math.random() * 700, t + 1.1); this.env(g, t, 0.035, 0.3, 0.9); o.connect(g).connect(to); o.start(t); o.stop(t + 1.3); }
  }
  /** The bang: a sharp crack, a deep boom under it, then a long roll round the valley. */
  boom(at: THREE.Vector3, lag: number, size: number) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + lag, to = this.spot('jolts', at, 4, 60, 1.1), o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(105, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.35); this.env(g, t, 0.75 * size, 0.005, 0.5); o.connect(g).connect(to); o.start(t); o.stop(t + 0.6);
    this.hit(to, t, 'bandpass', 1500, 0.32 * size, 0.05); this.hit(to, t, 'lowpass', 420, 0.75 * size, 0.45); this.hit(to, t + 0.05, 'lowpass', 170, 0.4 * size, 1.5);
  }
  /** A great foot settling into deep snow, a long way off: more felt than heard. */
  tread(at: THREE.Vector3, lag: number) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + lag, to = this.spot('jolts', at, 3, 46, 0.7), o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(64, t); o.frequency.exponentialRampToValueAtTime(29, t + 0.3); this.env(g, t, 0.13, 0.02, 0.5); o.connect(g).connect(to); o.start(t); o.stop(t + 0.6); this.hit(to, t, 'lowpass', 210, 0.12, 0.3);
  }
  /** Dozens of tiny reports, thickening and dying away. */
  crackle(at: THREE.Vector3, lag: number) { if (!this.ctx) return; const t = this.ctx.currentTime + lag, to = this.spot('jolts', at, 4, 60, 0.5); for (let i = 0; i < 46; i++) this.hit(to, t + (Math.random() + Math.random()) * 0.45, 'highpass', 2200 + Math.random() * 3000, 0.1 + Math.random() * 0.2, 0.012 + Math.random() * 0.02); }
  /** Bells for a name in lights. */
  cheer(at: THREE.Vector3) { if (!this.ctx) return; const t = this.ctx.currentTime, to = this.spot('life', at, 4, 45, 0.7); [0, 4, 7, 12, 16].forEach((n, i) => this.bell(to, 523.25 * 2 ** (n / 12), t + i * 0.07, 0.13)); }
}
