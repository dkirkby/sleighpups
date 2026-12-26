/**
 * Sings the choir's carols: `npm run sing` writes src/assets/choir/*.mp3 (needs Node 24 and ffmpeg).
 *
 * There are no samples in it. Each of the 20 boys is worked out on his own from src/fx/carols.ts: the harmonics of his
 * voice, shaped by the resonances of his throat and mouth as they move from sound to sound, plus breath and consonants.
 * Everyone has his own size, vibrato, timing and slight error of pitch, which is what makes it a choir and not an organ.
 * Left channel: the left half of the choir as you face it (sopranos, and tenors behind). Right: altos and basses.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CAROLS, LEAD, OPEN, voice } from '../src/fx/carols.ts';

const RATE = 32000, HOP = 128, DT = HOP / RATE, OUT = process.argv[2] ?? join(import.meta.dirname, '../src/assets/choir');
const only = process.argv[3];
const random = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;

/** Resonances of a child's mouth (Hz) for each sound, rounded a little as a choirmaster would ask for. */
const F = {
  IY: [360, 2750, 3450], IH: [480, 2350, 3250], EH: [660, 2150, 3150], AE: [850, 1950, 3050], AA: [900, 1350, 3000], AO: [660, 1050, 2950], AH: [760, 1450, 3050], UH: [510, 1250, 2950], UW: [400, 1050, 2800], ER: [520, 1500, 2050],
  L: [420, 1250, 3100], R: [420, 1350, 1900], W: [360, 800, 2600], Y: [330, 2700, 3400], M: [300, 1150, 2500], N: [300, 1600, 2800], NG: [300, 2100, 2800],
};
/** Vowels that move: where they start and end up. Singers hold the first and leave the second to the last moment. */
const GLIDE = { AY: ['AA', 'IH'], EY: ['EH', 'IY'], OY: ['AO', 'IH'], OW: ['AO', 'UW'], AW: ['AA', 'UH'] };
/** Consonants: [seconds, voicing, hiss, hiss centre Hz, hiss width, silence before (s)]. */
const C = {
  L: [0.07, 0.6], R: [0.07, 0.6], W: [0.07, 0.55], Y: [0.06, 0.55], M: [0.085, 0.42], N: [0.08, 0.42], NG: [0.09, 0.4],
  S: [0.1, 0, 0.34, 6800, 2600], Z: [0.085, 0.25, 0.2, 6400, 2600], SH: [0.1, 0, 0.36, 3700, 1700], F: [0.085, 0, 0.13, 5200, 5000], V: [0.06, 0.32, 0.06, 4600, 4000], TH: [0.08, 0, 0.1, 5600, 5000], DH: [0.05, 0.34, 0.05, 4800, 4000],
  HH: [0.075, 0, 0.17, 0, 0], T: [0.035, 0, 0.42, 5200, 3200, 0.045], K: [0.035, 0, 0.4, 2700, 1500, 0.045], P: [0.025, 0, 0.3, 1400, 1800, 0.045], CH: [0.075, 0, 0.42, 3900, 1900, 0.04], D: [0.02, 0.25, 0.2, 4600, 3200, 0.035], B: [0.016, 0.3, 0.14, 1100, 1400, 0.035], G: [0.022, 0.25, 0.2, 2300, 1500, 0.035], JH: [0.06, 0.18, 0.3, 3800, 1900, 0.035],
};
const span = (c) => C[c][0] + (C[c][5] ?? 0);

/** 20 boys: part, and how big a head each has (1 is the smallest). Sopranos lead, so there are more of them. */
const BOYS = [...Array(6).fill(0), ...Array(4).fill(1), ...Array(5).fill(2), ...Array(5).fill(3)].map((part, i) => {
  const r = random(101 + i * 37); return { part, size: [1, 0.96, 0.87, 0.8][part] * (0.965 + r() * 0.07), late: (r() - 0.5) * 0.034, off: (r() - 0.5) * 24, vib: [4.8 + r() * 1.3, 13 + r() * 20, r() * 6.28], tilt: 0.92 + r() * 0.16, breath: 0.7 + r() * 0.6, level: 0.85 + r() * 0.3, seed: 900 + i };
});
// Nobody is quite in tune, but each part is, taken together (and a few cents up, to make up for the notes found from below).
for (const p of [0, 1, 2, 3]) { const part = BOYS.filter((b) => b.part === p), mean = part.reduce((a, b) => a + b.off, 0) / part.length; for (const b of part) b.off += 3 - mean; }
const PART = [1.0, 0.86, 0.84, 0.95];

/** What one boy does, frame by frame. */
function perform(boy, part, beat, frames) {
  const rnd = random(boy.seed), hz = new Float32Array(frames), amp = new Float32Array(frames), hiss = new Float32Array(frames), at = new Float32Array(frames), wide = new Float32Array(frames), form = [0, 1, 2].map(() => new Float32Array(frames)); let shape = F.AH;
  const segs = []; // [from, to, voice, hiss, centre, width, shape, shape at the end]
  part.forEach((s, i) => {
    const v = s.sounds.findIndex((x) => x in OPEN), on = s.sounds.slice(0, v), off = s.sounds.slice(v + 1), jig = boy.late + (rnd() - 0.5) * 0.02, t0 = LEAD + s.at * beat + jig, next = part[i + 1];
    // A line ends a little early for breath; otherwise the next syllable's consonants borrow the end of this one.
    const lead = next ? next.sounds.slice(0, next.sounds.findIndex((x) => x in OPEN)).reduce((a, c) => a + span(c), 0) : 0;
    let end = LEAD + (s.at + s.beats) * beat + jig - (s.last ? Math.min(0.3, s.beats * beat * 0.3) : lead); const tail = off.reduce((a, c) => a + span(c), 0), room = Math.max(0.35, Math.min(1, (end - t0) * 0.5 / Math.max(tail, 1e-3)));
    let t = t0 - on.reduce((a, c) => a + span(c), 0); const [first, second] = GLIDE[s.sounds[v]] ?? [s.sounds[v], s.sounds[v]];
    const say = (c, k, near) => { const [d, voiced, h = 0, centre = 0, w = 0, gap = 0] = C[c]; if (gap) { segs.push([t, t + gap * k, voiced * 0.5, 0, 0, 0, F[near], F[near]]); t += gap * k; } const own = F[c] ?? F[near]; segs.push([t, t + d * k, voiced, h * (s.last && k < 1 ? 0.8 : 1), centre, w, own, own]); t += d * k; };
    for (const c of on) say(c, 1, first);
    const stop = end - tail * room, turn = Math.max(t0 + (stop - t0) * 0.55, stop - 0.17);
    segs.push([t0, turn, 1, 0, 0, 0, F[first], F[first]]); segs.push([turn, stop, 0.94, 0, 0, 0, F[first], F[second]]); t = stop; for (const c of off) say(c, room, second);
  });
  for (const [a, b, vo, h, centre, w, s0, s1] of segs) for (let i = Math.max(0, Math.round(a / DT)), n = Math.min(frames, Math.round(b / DT)); i < n; i++) { const u = (i * DT - a) / (b - a); amp[i] = vo; hiss[i] = h; at[i] = centre; wide[i] = w; for (let k = 0; k < 3; k++) form[k][i] = lerp(s0[k], s1[k], u); }
  // Between lines the mouth stays where it was.
  shape = F.AH; for (let i = 0; i < frames; i++) { if (form[0][i]) shape = [form[0][i], form[1][i], form[2][i]]; else for (let k = 0; k < 3; k++) form[k][i] = shape[k]; }
  // Pitch: step from note to note, then slur, waver and drift.
  const notes = part.flatMap((s) => s.notes); let j = 0; for (let i = 0; i < frames; i++) { const b = (i * DT + 0.03 - LEAD - boy.late) / beat; while (j + 1 < notes.length && notes[j + 1].at <= b) j++; hz[i] = notes[j].pitch; }
  const smooth = (x, sec) => { const k = 1 - Math.exp(-DT / sec); for (let i = 1; i < frames; i++) x[i] = x[i - 1] + (x[i] - x[i - 1]) * k; for (let i = frames - 2; i >= 0; i--) x[i] = x[i + 1] + (x[i] - x[i + 1]) * k; return x; };
  smooth(hz, 0.022); smooth(amp, 0.011); smooth(hiss, 0.0045); form.forEach((f) => smooth(f, 0.02));
  let raw = 0, fresh = 1, drift = 0, wob = 0, swell = 0, held = 0, ph = boy.vib[2]; for (let i = 0; i < frames; i++) {
    drift += (rnd() - 0.5) * 1.3 - drift * 0.006; wob += ((rnd() - 0.5) * 9 - wob) * 0.09; swell += (rnd() - 0.5) * 0.02 - swell * 0.01;
    held = i && Math.abs(hz[i] - raw) > 0.004 ? 0 : held + DT; raw = hz[i]; fresh = amp[i] < 0.12 ? 1 : fresh * 0.955; // each boy finds the note from a shade below ph += 2 * Math.PI * boy.vib[0] * DT * (1 + wob * 0.02);
    hz[i] = 440 * 2 ** ((hz[i] - 69 + (boy.off + drift + wob - fresh * (18 + boy.vib[1]) + boy.vib[1] * clamp((held - 0.18) / 0.45, 0, 1) * Math.sin(ph)) / 100) / 12); amp[i] *= 1 + swell + 0.03 * Math.sin(ph + 1);
  }
  // Lines swell towards the middle and ease off, long notes most of all.
  let l0 = 0; part.forEach((s, i) => { if (!s.last) return; const a = LEAD + part[l0].at * beat, b = LEAD + (s.at + s.beats) * beat; for (let f = Math.max(0, Math.floor((a - 0.2) / DT)); f < Math.min(frames, (b + 0.1) / DT); f++) amp[f] *= 0.8 + 0.27 * Math.sin(Math.PI * clamp((f * DT - a) / (b - a), 0, 1) ** 0.85); l0 = i + 1; });
  return { hz, amp, hiss, at, wide, form };
}

/** Response of one resonance at `f`, as a power, 1 at 0 Hz. */
const pole = (f, c, w) => { const x = f / c, y = (f * w) / (c * c); return 1 / ((1 - x * x) ** 2 + y * y); };

function sing(boy, p, frames, out) {
  const rnd = random(boy.seed * 7), top = 11000, most = 72, now = new Float32Array(most), was = new Float32Array(most), phase = new Float64Array(most).map(() => rnd() * 0.6); let s1 = 0, s2 = 0, a1 = 0, a2 = 0, loud = 1;
  for (let i = 0; i < frames - 1; i++) {
    const f0 = p.hz[i], f1 = p.hz[i + 1], quiet = p.amp[i] < 0.002 && p.hiss[i] < 0.002; let f = [0, 1, 2].map((k) => p.form[k][i] * boy.size);
    f[0] = Math.max(f[0], f0 * 1.04); f[1] = Math.max(f[1], f[0] * 1.25); // up high, singers open their mouths to keep the voice ringing
    const extra = [4350 * boy.size, 5500 * boy.size, 7000 * boy.size], n = quiet ? 0 : Math.min(most, Math.floor(top / f0)); let sum = 0; now.fill(0);
    for (let h = 1; h <= n; h++) { const x = h * f0, g = pole(x, f[0], 75 + f[0] * 0.05) * pole(x, f[1], 100 + f[1] * 0.03) * pole(x, f[2], 170) * pole(x, extra[0], 260) * pole(x, extra[1], 380) * pole(x, extra[2], 600); now[h - 1] = Math.sqrt(g) * (x / 500) ** -(0.62 * boy.tilt) / (1 + (x / 5200) ** 2) * (h === 1 ? 1.15 : 1); sum += now[h - 1] ** 2; }
    // The ear hears vowels as about equally loud, and singers see to it; go most of the way there, not all.
    if (n) loud = 1 / sum ** 0.42; const g = p.amp[i] * loud; for (let h = 0; h < n; h++) now[h] *= g;
    for (let h = 0; h < most; h++) { if (!now[h] && !was[h]) continue; let a = was[h], ph = phase[h]; const da = (now[h] - a) / HOP; let w = (2 * Math.PI * f0 * (h + 1)) / RATE; const dw = (2 * Math.PI * (f1 - f0) * (h + 1)) / RATE / HOP; for (let k = 0; k < HOP; k++) { out[i * HOP + k] += a * Math.sin(ph); ph += w; w += dw; a += da; } phase[h] = ph % (2 * Math.PI); }
    was.set(now);
    // Consonants, H (hiss through the shape of the vowel to come), and a little breath in the tone.
    const breath = p.amp[i] * 0.016 * boy.breath, h = p.hiss[i], own = p.at[i]; if (h > 0.001 || breath > 0.0005) {
      const c = own || f[1], w = p.wide[i] || 900, G = Math.tan((Math.PI * Math.min(c, 14000)) / RATE), R = clamp(w / c, 0.12, 2), D = 1 / (1 + R * G + G * G), G2 = Math.tan((Math.PI * f[1]) / RATE), D2 = 1 / (1 + 0.5 * G2 + G2 * G2);
      for (let k = 0; k < HOP; k++) { const x = rnd() * 2 - 1, hp = (x - (R + G) * s1 - s2) * D, bp = G * hp + s1; s1 = G * hp + bp; s2 += 2 * G * bp; const hq = (x - (0.5 + G2) * a1 - a2) * D2, bq = G2 * hq + a1; a1 = G2 * hq + bq; a2 += 2 * G2 * bq; const u = k / HOP; out[i * HOP + k] += bp * R * lerp(h, p.hiss[i + 1], u) * 1.05 + bq * breath; }
    }
  }
}

/** The stone of the square, faintly: a short diffuse tail that blends the voices. The game adds the valley's own echo. */
function room(x, seed) {
  const r = random(seed), taps = Array.from({ length: 90 }, () => { const t = 0.012 + r() ** 1.4 * 0.75; return [Math.floor(t * RATE), (r() < 0.5 ? -1 : 1) * 0.085 * Math.exp(-t * 5)]; }), y = Float32Array.from(x); let low = 0;
  const dull = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { low += (x[i] - low) * 0.5; dull[i] = low; }
  for (const [d, g] of taps) for (let i = d; i < x.length; i++) y[i] += dull[i - d] * g; return y;
}

mkdirSync(OUT, { recursive: true });
for (const carol of CAROLS) {
  if (only && carol.id !== only) continue;
  const began = Date.now(), beat = 60 / carol.bpm, parts = voice(carol), last = parts[0].at(-1), seconds = LEAD + (last.at + last.beats) * beat + 0.9, frames = Math.ceil(seconds / DT), n = frames * HOP, sides = [new Float32Array(n), new Float32Array(n)];
  for (const boy of BOYS) { const one = new Float32Array(n); sing(boy, perform(boy, parts[boy.part], beat, frames), frames, one); const side = sides[boy.part % 2], other = sides[1 - (boy.part % 2)], g = PART[boy.part] * boy.level * 0.1; for (let i = 0; i < n; i++) { side[i] += one[i] * g; other[i] += one[i] * g * 0.22; } }
  const [L, R] = sides.map((x, i) => room(x, 5 + i)); let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const wav = Buffer.alloc(44 + n * 4); wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 4, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22); wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const fade = Math.min(1, (n - i) / (RATE * 0.3)); wav.writeInt16LE(Math.round((L[i] / peak) * 26000 * fade), 44 + i * 4); wav.writeInt16LE(Math.round((R[i] / peak) * 26000 * fade), 46 + i * 4); }
  const tmp = join(tmpdir(), `${carol.id}.wav`); writeFileSync(tmp, wav); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-codec:a', 'libmp3lame', '-b:a', '72k', '-metadata', `title=${carol.title}`, join(OUT, `${carol.id}.mp3`)]); if (!process.env.KEEP) rmSync(tmp); else console.log(tmp);
  console.log(carol.title, `${seconds.toFixed(1)} s, sung in ${((Date.now() - began) / 1000).toFixed(1)} s`);
}
