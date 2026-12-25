/** Every sound is synthesised except the owls, which are real. Call `unlock` from a user gesture. */
import callUrl from '../assets/owls/great-horned-owl-call.mp3';
import duetUrl from '../assets/owls/great-horned-owl-duet.mp3';

export type OwlCall = 'call' | 'duet';

// "Jingle Bells" (J. L. Pierpont, 1857) chorus in semitones from C5: one note per arch.
const E = 4, F = 5, G = 7, C = 0, D = 2, A1 = [E, E, E, E, E, E, E, G, C, D, E];
const TUNE = [...A1, F, F, F, F, F, E, E, E, E, D, D, E, D, G, ...A1, F, F, F, F, F, E, E, E, G, G, F, D, C];

export class AudioEngine {
  private ctx?: AudioContext;
  private master!: GainNode; private echo!: DelayNode;
  private noise!: AudioBuffer;
  private carve!: { g: GainNode; f: BiquadFilterNode }; private wind!: { g: GainNode; f: BiquadFilterNode };
  private jingleAt = 0;
  private owls: Partial<Record<OwlCall, AudioBuffer>> = {};
  /** Never remembered: every visit starts with sound. */
  muted = false;
  private meterNode?: AnalyserNode;

  unlock() {
    if (this.ctx) { if (document.visibilityState === 'visible') void this.ctx.resume(); return; }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    // Without this, an iPhone's silent switch also silences Web Audio.
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    const c = (this.ctx = new Ctor());
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6;
    const out = c.createGain(); out.gain.value = 1.25; this.meterNode = c.createAnalyser(); this.meterNode.fftSize = 2048;
    comp.connect(out).connect(this.meterNode).connect(c.destination);
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 1; this.master.connect(comp);
    this.echo = c.createDelay(1); this.echo.delayTime.value = 0.19;
    const fb = c.createGain(); fb.gain.value = 0.34; const wet = c.createGain(); wet.gain.value = 0.32;
    this.echo.connect(fb).connect(this.echo); this.echo.connect(wet).connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.carve = this.bed('bandpass', 2400, 0.7); this.wind = this.bed('lowpass', 400, 0.5);
    for (const [k, url] of [['call', callUrl], ['duet', duetUrl]] as const) {
      fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); }).then((b) => c.decodeAudioData(b)).then((b) => { this.owls[k] = b; }).catch((e) => console.warn(`Owl recording "${k}" did not load`, e));
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) void c.suspend(); else void c.resume(); });
  }
  private bed(type: BiquadFilterType, freq: number, q: number) {
    const c = this.ctx!, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(this.master); s.start(); return { g, f };
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.03);
    return this.muted;
  }

  /** Debug: level actually reaching the speakers, in dBFS. */
  level() {
    if (!this.meterNode) return null;
    const d = new Float32Array(2048); this.meterNode.getFloatTimeDomainData(d);
    let sum = 0, peak = 0; for (const x of d) { sum += x * x; peak = Math.max(peak, Math.abs(x)); }
    return { rms: 10 * Math.log10(sum / 2048 + 1e-12), peak: 20 * Math.log10(peak + 1e-6) };
  }

  /**
   * Real great horned owls (credits: src/assets/owls/CREDITS.md). `call` is one clear male nearby;
   * `duet` is a pair answering each other, softened by distance and the valley's echo.
   */
  hoot(kind: OwlCall, pan = 0, volume = 1, delay = 0) {
    const buffer = this.owls[kind]; if (!this.ctx || !buffer) return;
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), p = c.createStereoPanner(), g = c.createGain(), f = c.createBiquadFilter(), far = kind === 'duet';
    s.buffer = buffer; s.playbackRate.value = 0.97 + Math.random() * 0.06; // no two calls quite alike
    p.pan.value = Math.max(-0.8, Math.min(0.8, pan)); g.gain.value = volume * (far ? 1.1 : 0.6); f.type = 'lowpass'; f.frequency.value = far ? 900 : 4000;
    s.connect(f).connect(g).connect(p).connect(this.master); const send = c.createGain(); send.gain.value = far ? 1 : 0.45; p.connect(send).connect(this.echo); s.start(t);
  }

  /** Continuous beds, once a frame. */
  ride(speed: number, lean: number, grounded: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, v = Math.min(1.2, speed / 26);
    this.carve.g.gain.setTargetAtTime(grounded ? v * (0.11 + 0.22 * Math.abs(lean)) : 0, t, 0.05);
    this.carve.f.frequency.setTargetAtTime(1500 + 1700 * v + 900 * Math.abs(lean), t, 0.08);
    this.wind.g.gain.setTargetAtTime(0.035 + v * v * 0.42 * (grounded ? 1 : 1.5), t, 0.12);
    this.wind.f.frequency.setTargetAtTime(220 + 900 * v, t, 0.15);
  }

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  private tone(f: number, t: number, peak: number, decay: number, type: OscillatorType = 'sine', echo = true) {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f;
    this.env(g, t, peak, 0.004, decay); o.connect(g); g.connect(this.master); if (echo) g.connect(this.echo);
    o.start(t); o.stop(t + decay + 0.05);
  }
  private hit(t: number, type: BiquadFilterType, f: number, peak: number, decay: number, q = 0.8) {
    const c = this.ctx!, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = q; this.env(g, t, peak, 0.004, decay);
    s.connect(b).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + decay + 0.05);
  }
  private bell(f: number, t: number, v: number) { this.tone(f, t, v, 1.0); this.tone(f * 2.756, t, v * 0.35, 0.45); this.tone(f * 5.4, t, v * 0.12, 0.2); }

  /** Each light plays the next note of the tune with a quick rising sparkle on top. */
  arch(count: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, root = 523.25 * 2 ** (TUNE[(count - 1) % TUNE.length] / 12);
    this.bell(root, t, 0.2); this.bell(root * 1.5, t + 0.07, 0.07); this.bell(root * 2, t + 0.13, 0.07); this.bell(root * 3, t + 0.19, 0.035);
  }
  gate() { if (this.ctx) this.tone(1568, this.ctx.currentTime, 0.05, 0.18, 'triangle'); }
  cane() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(420, t, 0.2, 0.09, 'square', false); this.tone(690, t + 0.02, 0.12, 0.12, 'triangle'); }
  thud(k: number) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain(), v = Math.min(1, k);
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.13); this.env(g, t, 0.55 * v + 0.05, 0.004, 0.2);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.3);
    this.hit(t, 'bandpass', 900, 0.22 * v, 0.06, 3); this.hit(t + 0.01, 'highpass', 2600, 0.12 * v, 0.22);
    this.jingle(0.05 * v + 0.02);
  }
  /** A twig arm snapping off. */
  snap() { if (!this.ctx) return; const t = this.ctx.currentTime; this.hit(t, 'bandpass', 2600, 0.5, 0.03, 1.5); this.hit(t + 0.025, 'bandpass', 1500, 0.35, 0.05, 1.5); this.hit(t + 0.04, 'lowpass', 600, 0.2, 0.12); }
  /** Packed snow giving way: a soft heavy thump, a burst of crunching grains, then bits pattering down. */
  snowman(k: number) {
    k *= 0.62;
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.2); this.env(g, t, 0.75 * k, 0.006, 0.3); o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.4);
    this.hit(t, 'lowpass', 750, 0.9 * k, 0.24); this.hit(t + 0.015, 'bandpass', 1700, 0.5 * k, 0.3, 0.6);
    for (let i = 0; i < 30; i++) { const d = Math.random() ** 1.7 * 0.42; this.hit(t + d, 'bandpass', 500 + Math.random() * 2400, (0.42 * (1 - d) * k * (0.4 + Math.random())), 0.018 + Math.random() * 0.03, 2.5); }
    for (let i = 0; i < 16; i++) this.hit(t + 0.4 + Math.random() * 0.9, 'lowpass', 300 + Math.random() * 700, 0.16 * k * Math.random(), 0.05);
  }
  /** LuLu's collar bell and the harness. */
  jingle(v = 0.05) {
    if (!this.ctx || this.ctx.currentTime < this.jingleAt) return;
    const t = this.ctx.currentTime; this.jingleAt = t + 0.12;
    for (let i = 0; i < 4; i++) this.tone(3700 + Math.random() * 2600, t + i * 0.022 + Math.random() * 0.01, v * (1 - i * 0.18), 0.12 + Math.random() * 0.1, 'sine');
  }
  whoosh() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(350, t); f.frequency.exponentialRampToValueAtTime(3200, t + 0.5);
    this.env(g, t, 0.4, 0.12, 0.8); s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + 1.1);
  }
  /** A bark: a buzzy falling pitch through two mouth formants. `pitch` ~0.9 big dog, 1.3 small. */
  bark(pitch = 1, delay = 0, v = 1) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), out = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(330 * pitch, t); o.frequency.linearRampToValueAtTime(520 * pitch, t + 0.035); o.frequency.exponentialRampToValueAtTime(190 * pitch, t + 0.16);
    const n = c.createBufferSource(), ng = c.createGain(); n.buffer = this.noise; ng.gain.value = 0.5;
    this.env(out, t, 0.55 * v, 0.012, 0.15);
    for (const [f, q, k] of [[720, 4, 1], [1350, 5, 0.7], [2700, 4, 0.25]]) {
      const b = c.createBiquadFilter(), bg = c.createGain(); b.type = 'bandpass'; b.Q.value = q; bg.gain.value = k;
      b.frequency.setValueAtTime(f * 0.7 * pitch ** 0.5, t); b.frequency.linearRampToValueAtTime(f * pitch ** 0.5, t + 0.05); b.frequency.linearRampToValueAtTime(f * 0.65, t + 0.17);
      o.connect(b); n.connect(ng).connect(b); b.connect(bg).connect(out);
    }
    out.connect(this.master); out.connect(this.echo); o.start(t); o.stop(t + 0.22); n.start(t, Math.random()); n.stop(t + 0.22);
  }
  packBark() { this.bark(1.25); this.bark(1, 0.16); this.bark(0.88, 0.3); this.bark(1.3, 0.44, 0.7); }
  wobble() { if (!this.ctx) return; const t = this.ctx.currentTime; for (let i = 0; i < 5; i++) this.tone(620 - i * 70 + (i % 2) * 120, t + i * 0.11, 0.1, 0.12, 'triangle'); this.bark(1.35, 0.2, 0.6); }
  finish() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [0, 4, 7, 12, 7, 12, 16, 19, 24].forEach((n, i) => this.bell(523.25 * 2 ** (n / 12), t + i * 0.13, 0.2));
    for (let i = 0; i < 26; i++) for (let j = 0; j < 3; j++) this.tone(3400 + Math.random() * 3000, t + 0.4 + i * 0.16 + j * 0.018, i % 2 ? 0.03 : 0.06, 0.16);
    this.bark(1.25, 1.5); this.bark(0.9, 1.75); this.bark(1, 2);
  }
  pop() { if (!this.ctx) return; const t = this.ctx.currentTime; this.hit(t, 'lowpass', 500, 0.3, 0.4); this.hit(t + 0.12, 'highpass', 4500, 0.06, 0.6); }
}
