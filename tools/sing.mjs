/**
 * Sings the choir's carols: `npm run sing` writes src/assets/choir/*.mp3 (needs Node 24 and ffmpeg).
 *
 * There are no samples in it. Each of the 20 boys is a small physical model singing his own part from src/fx/carols.ts:
 * folds that open and snap shut hundreds of times a second, never twice quite alike, with breath leaking through them,
 * into a throat and mouth of eight resonances that move from sound to sound. All are trebles, before their voices break.
 *
 * Mecke and Sundberg (J. Acoust. Soc. Am. 127, 3223, 2010) found that boys and girls of one choir differ in how long the
 * folds stay shut (the closed quotient) and in the fourth resonance, which listeners go by most. So both are set boy by
 * boy here (`shut` and `tract`). Only its abstract is free to read, so the values are ordinary ones for boys this age.
 *
 * Left channel: the left half of the choir as you face it (first sopranos and first altos). Right: the seconds.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CAROLS, clock, OPEN, voice } from '../src/fx/carols.ts';

const RATE = 44100, HOP = 88, DT = HOP / RATE, OVER = 2, FAST = RATE * OVER, OUT = process.argv[2] ?? join(import.meta.dirname, '../src/assets/choir');
const only = process.argv[3];
const random = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const normal = (r) => () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;

/** First three resonances of a boy's mouth (Hz) for each sound, a little rounder than in speech, as a choirmaster asks. */
const F = {
  IY: [370, 2550, 3400], IH: [470, 2150, 3250], EH: [610, 1950, 3200], AE: [780, 1720, 3100], AA: [800, 1240, 3000], AO: [600, 980, 3000], AH: [690, 1300, 3050], UH: [540, 1300, 3100], UW: [410, 1080, 3000], ER: [540, 1620, 2250],
  L: [430, 1300, 3200], R: [430, 1400, 2050], W: [370, 830, 2750], Y: [340, 2800, 3500], M: [320, 1200, 2700], N: [320, 1700, 3000], NG: [320, 2200, 3000],
};
const NASAL = new Set(['M', 'N', 'NG']);
/** Vowels that move: where they start and end up. Singers hold the first and leave the second to the last moment. */
const GLIDE = { AY: ['AA', 'IH'], EY: ['EH', 'IY'], OY: ['AO', 'IH'], OW: ['AO', 'UW'], AW: ['AA', 'UH'] };
/** Consonants: [seconds, voicing, hiss, hiss centre Hz, hiss width, silence before (s), puff of air after (s)]. */
const C = {
  L: [0.085, 0.62], R: [0.085, 0.6], W: [0.085, 0.5], Y: [0.07, 0.5], M: [0.1, 0.62], N: [0.095, 0.62], NG: [0.1, 0.55],
  S: [0.115, 0, 0.29, 7200, 3400], Z: [0.095, 0.3, 0.22, 6800, 3400], SH: [0.115, 0, 0.42, 3900, 2200], F: [0.1, 0, 0.17, 5600, 6000], V: [0.07, 0.36, 0.08, 5000, 5000], TH: [0.095, 0, 0.13, 6000, 6000], DH: [0.055, 0.36, 0.07, 5000, 5000],
  HH: [0.095, 0, 0.27, 0, 0], T: [0.014, 0, 1.0, 5600, 4600, 0.06, 0.034], K: [0.018, 0, 0.95, 2600, 1700, 0.06, 0.038], P: [0.012, 0, 0.8, 1500, 2600, 0.06, 0.034], CH: [0.075, 0, 0.62, 4100, 2400, 0.05],
  D: [0.011, 0, 0.62, 4700, 4400, 0.05], B: [0.01, 0, 0.5, 1300, 2000, 0.05], G: [0.014, 0, 0.6, 2300, 1700, 0.05], JH: [0.06, 0.12, 0.48, 4000, 2400, 0.045],
};
const span = (c) => C[c][0] + (C[c][5] ?? 0) + (C[c][6] ?? 0);

/** 20 boys, five to a part, the altos a little older and bigger. `tract` is each resonance against the average boy's. */
const BOYS = Array.from({ length: 20 }, (_, i) => {
  const part = Math.floor(i / 5), r = random(311 + i * 37), n = normal(r), size = [1.02, 1, 0.975, 0.95][part] * (1 + n() * 0.018), wavers = r() < 0.55;
  return {
    part, late: clamp(n() * 0.005, -0.009, 0.009), off: clamp(n() * 9, -17, 17), vib: [5 + r() * 0.9, wavers ? 5 + r() * 9 : r() * 3, r() * 6.28],
    tract: [1, 1, 1, 1, 1, 1, 1, 1].map((_, k) => size * (1 + n() * (k < 2 ? 0.02 : 0.034))), vowel: Object.fromEntries(Object.keys(F).map((k) => [k, [1 + n() * 0.04, 1 + n() * 0.03, 1 + n() * 0.02]])),
    shut: clamp(0.22 + n() * 0.035 + part * 0.008, 0.15, 0.32), bright: 1 + n() * 0.16, breath: 0.8 + r() * 0.8, level: 0.84 + r() * 0.32, near: 0.18 + r() * 0.3, gap: Math.round((0.002 + r() * 0.008) * RATE), seed: 900 + i,
  };
});
for (const p of [0, 1, 2, 3]) { const part = BOYS.filter((b) => b.part === p), mean = part.reduce((a, b) => a + b.off, 0) / part.length; for (const b of part) b.off += 2 - mean; } // nobody is quite in tune, but each part is, taken together
const PART = [1.0, 0.86, 0.9, 1.0];

/** What one boy does, frame by frame. */
function perform(boy, part, when, frames) {
  const rnd = random(boy.seed), gauss = normal(rnd), row = () => new Float32Array(frames), hz = row(), amp = row(), hiss = row(), at = row(), wide = row(), inhale = row(), nasal = row(), form = [row(), row(), row()];
  const segs = []; // [from, to, voice, hiss, centre, width, shape, shape at the end, nasal]
  const mouth = (s) => F[s].map((x, k) => x * boy.vowel[s][k]), stress = [];
  part.forEach((s, i) => {
    const v = s.sounds.findIndex((x) => x in OPEN), on = s.sounds.slice(0, v), off = s.sounds.slice(v + 1), jig = boy.late + gauss() * 0.0035, t0 = when(s.at) + jig, next = part[i + 1];
    // A line ends a little early for breath; otherwise the next syllable's consonants borrow the end of this one.
    const lead = next ? next.sounds.slice(0, next.sounds.findIndex((x) => x in OPEN)).reduce((a, c) => a + span(c), 0) : 0;
    const end = when(s.at + s.beats, true) + jig - (s.last ? 0.1 + gauss() * 0.005 : lead), tail = off.reduce((a, c) => a + span(c), 0), room = Math.max(0.6, Math.min(1, (end - t0) * 0.5 / Math.max(tail, 1e-3)));
    let t = t0 - on.reduce((a, c) => a + span(c), 0); const [first, second] = GLIDE[s.sounds[v]] ?? [s.sounds[v], s.sounds[v]], a = mouth(first), z = mouth(second);
    if (i === 0 || part[i - 1].last) { const from = t - 0.3 + gauss() * 0.03, loud = 0.5 + rnd() * 0.9; for (let k = Math.max(0, Math.floor(from / DT)); k * DT < t - 0.04; k++) { const u = (k * DT - from) / (t - 0.04 - from); inhale[k] = loud * Math.sin(Math.PI * clamp(u, 0, 1)) ** 1.4; } } // everyone snatches a breath
    const say = (c, k, near, before) => {
      const [d, voiced, h = 0, centre = 0, w = 0, gap = 0, puff = 0] = C[c], own = F[c] ? mouth(c) : near, loud = h * (0.85 + rnd() * 0.3), hum = 'DBG'.includes(c) ? 0.16 : 0;
      if (gap) { segs.push([t, t + gap * k, hum, 0, 0, 0, near, near, 0]); t += gap * k; }
      segs.push([t, t + d * k, voiced, loud, centre, w, own, own, NASAL.has(c) ? 1 : 0]); t += d * k;
      if (puff) { segs.push([t, t + puff * k, 0, before === 'S' ? 0.05 : 0.24 * (0.8 + rnd() * 0.4), 0, 0, near, near, 0]); t += puff * k; } // hardly any air after an S, as in 'star'
    };
    on.forEach((c, k) => say(c, 1, a, on[k - 1]));
    const stop = end - tail * room, turn = Math.max(t0 + (stop - t0) * 0.55, stop - 0.18);
    segs.push([t0, turn, 1, 0, 0, 0, a, a, 0], [turn, stop, 0.95, 0, 0, 0, a, z, 0]); stress.push([t0, stop, 0.88 + 0.12 * Math.min(1, s.beats / 1.5) + gauss() * 0.025]); t = stop; off.forEach((c, k) => say(c, room, z, off[k - 1]));
  });
  for (const [a, b, vo, h, centre, w, s0, s1, nose] of segs) for (let i = Math.max(0, Math.round(a / DT)), n = Math.min(frames, Math.round(b / DT)); i < n; i++) { const u = (i * DT - a) / (b - a); amp[i] = vo; hiss[i] = h; at[i] = centre; wide[i] = w; nasal[i] = nose; for (let k = 0; k < 3; k++) form[k][i] = lerp(s0[k], s1[k], u); }
  let shape = mouth('AH'); for (let i = 0; i < frames; i++) { if (form[0][i]) shape = form.map((f) => f[i]); else form.forEach((f, k) => { f[i] = shape[k]; }); } // between lines the mouth stays where it was
  for (const [a, b, k] of stress) for (let i = Math.max(0, Math.floor(a / DT)); i < Math.min(frames, b / DT); i++) { const u = (i * DT - a) / (b - a); amp[i] *= k * (0.93 + 0.12 * Math.sin(Math.PI * clamp(u * 1.15, 0, 1) ** 0.7)); } // each note blooms a little and falls away
  const smooth = (x, sec) => { const k = 1 - Math.exp(-DT / sec); for (let i = 1; i < frames; i++) x[i] = x[i - 1] + (x[i] - x[i - 1]) * k; for (let i = frames - 2; i >= 0; i--) x[i] = x[i + 1] + (x[i] - x[i + 1]) * k; };
  smooth(amp, 0.0065); smooth(hiss, 0.0009); smooth(nasal, 0.012); form.forEach((f) => smooth(f, 0.014));
  // Pitch swings from note to note like a weight on a spring, arriving a touch over or under, then settles and wavers.
  const notes = part.flatMap((s) => s.notes), w = 2 * Math.PI * 6.2, noise = (tau) => { const a = Math.exp(-DT / tau), b = Math.sqrt(1 - a * a); let x = gauss(); return () => (x = x * a + b * gauss()); }, drift = noise(0.9), flutter = noise(0.045), swell = noise(0.5), shake = noise(0.05);
  let j = 0, y = notes[0].pitch, v = 0, fresh = 1, held = 0, ph = boy.vib[2], scoop = 30 + rnd() * 30; for (let i = 0; i < frames; i++) {
    const t = i * DT + 0.045 - boy.late; while (j + 1 < notes.length && when(notes[j + 1].at) <= t) { j++; held = 0; } const quiet = amp[i] < 0.06; if (quiet) { y = notes[j].pitch; v = 0; if (fresh < 0.2) scoop = 15 + rnd() * 40; fresh = 1; } else fresh *= Math.exp(-DT / 0.05);
    v += (w * w * (notes[j].pitch - y) - 2 * 0.78 * w * v) * DT; y += v * DT; held += DT; ph += 2 * Math.PI * boy.vib[0] * DT * (1 + 0.05 * swell());
    const vib = boy.vib[1] * clamp((held - 0.3) / 0.5, 0, 1); hz[i] = 440 * 2 ** ((y - 69 + (boy.off + drift() * 6 + flutter() * 3.2 - fresh * scoop + vib * Math.sin(ph)) / 100) / 12); amp[i] *= Math.max(0, 1 + 0.045 * swell() + 0.03 * shake() + vib * 0.003 * Math.sin(ph + 1));
  }
  // Lines swell towards the middle and ease off, and no two are sung quite alike.
  let l0 = 0; part.forEach((s, i) => { if (!s.last) return; const a = when(part[l0].at), b = when(s.at + s.beats, true), k = 1 + gauss() * 0.05; for (let f = Math.max(0, Math.floor((a - 0.19) / DT)); f < Math.min(frames, (b + 0.01) / DT); f++) amp[f] *= k * (0.76 + 0.3 * Math.sin(Math.PI * clamp((f * DT - a) / (b - a), 0, 1) ** 0.85)); l0 = i + 1; });
  if ([hz, amp, hiss, ...form].some((x) => x.some(Number.isNaN))) throw new Error('A voice was lost: something in it is not a number');
  return { hz, amp, hiss, at, wide, form, inhale, nasal };
}

/** Response of one resonance at `f`, as a power, 1 at 0 Hz. */
const pole = (f, c, w) => { const x = f / c, y = (f * w) / (c * c); return 1 / ((1 - x * x) ** 2 + y * y); };
/** The fixed upper resonances (Hz): the fourth and fifth lie close, which is where a trained boy's voice gets its ring. */
const UPPER = [4080, 4950, 6300, 7650, 9100], WIDTH = [230, 320, 460, 600, 800];

function sing(boy, p, frames) {
  const rnd = random(boy.seed * 7), gauss = normal(rnd), fast = new Float32Array(frames * HOP * OVER), out = new Float32Array(frames * HOP), N = 8, B = new Float64Array(N), K = new Float64Array(N), A = new Float64Array(N), y1 = new Float64Array(N), y2 = new Float64Array(N), f = new Float64Array(N), w = new Float64Array(N);
  let t = rnd(), jit = 1, shim = 1, open = 1 - boy.shut, low = 0, air = 0, gain = 0, s1 = 0, s2 = 0, a1 = 0, a2 = 0;
  for (let i = 0; i < frames - 1; i++) {
    const f0 = p.hz[i], f1 = p.hz[i + 1], effort = p.amp[i], nose = p.nasal[i];
    for (let k = 0; k < 3; k++) f[k] = p.form[k][i] * boy.tract[k]; for (let k = 3; k < N; k++) f[k] = UPPER[k - 3] * boy.tract[k];
    f[0] = Math.max(f[0], f0 * 1.08); f[1] = Math.max(f[1], f[0] * 1.3); f[2] = Math.max(f[2], f[1] * 1.12); f[3] = Math.max(f[3], f[2] * 1.08); // up high, singers open their mouths to keep the voice ringing
    w[0] = 130 + f[0] * 0.16 + nose * 40; w[1] = 130 + f[1] * 0.07 + nose * 220; w[2] = 210 + nose * 260; for (let k = 3; k < N; k++) w[k] = WIDTH[k - 3] * (1 + nose);
    const soft = 950 * boy.bright * (0.6 + 0.5 * effort); // singing out closes the folds faster, and brightens the tone
    let sum = 0; for (let h = 1; h <= 12; h++) { const x = h * f0; let g = (h === 1 ? (1 + PURE * 1.7) ** 2 : 1 / (h * h)) / (1 + (x / soft) ** 2); for (let k = 0; k < 5; k++) g *= pole(x, f[k], w[k]); sum += g; }
    const loud = effort / sum ** 0.42, from = gain, blow = 0.05 * boy.breath * (1.25 - 0.4 * effort) * (0.4 + effort * 0.6), lp = 1 - Math.exp((-2 * Math.PI * soft) / FAST); gain = loud; // the ear hears vowels as about equally loud, and singers see to it: most of the way, not all
    if (from > 1e-4 || gain > 1e-4) {
      for (let k = 0; k < N; k++) { K[k] = -Math.exp((-2 * Math.PI * w[k]) / FAST); B[k] = 2 * Math.exp((-Math.PI * w[k]) / FAST) * Math.cos((2 * Math.PI * f[k]) / FAST); A[k] = 1 - B[k] - K[k]; }
      for (let n = 0, m = HOP * OVER; n < m; n++) {
        const u = n / m, d = (lerp(f0, f1, u) * jit) / FAST; t += d; if (t >= 1) { t -= 1; jit = 1 + gauss() * 0.0026; shim = 1 + gauss() * 0.02; open = clamp(1 - boy.shut + 0.05 * (1 - effort) + gauss() * 0.006, 0.6, 0.9); }
        // Flow through the folds, as its rate of change: a slow swell and a sudden stop, with the corner taken off the stop.
        const q = t / open; let x = q < 1 ? 2 * q - 3 * q * q : 0; const e = (t - open) / d; if (e >= 0 && e < 1) x -= 0.5 * (1 - e) ** 2; else if (e < 0 && e > -1) x += 0.5 * (1 + e) ** 2;
        x += PURE * Math.sin(2 * Math.PI * t); low += (x * shim - low) * lp; const r = rnd() * 2 - 1; const puff = (r - air * 0.6) * blow * (q < 1 ? 0.25 + Math.sin(Math.PI * q) : 0.25); air = r;
        let s = (low + puff) * lerp(from, gain, u); for (let k = 0; k < N; k++) { const y = A[k] * s + B[k] * y1[k] + K[k] * y2[k]; y2[k] = y1[k]; y1[k] = y; s = y; } fast[i * m + n] = s;
      }
    }
    // Consonants, H (hiss through the shape of the vowel to come), and breath drawn in.
    const h = p.hiss[i], own = p.at[i], inn = p.inhale[i] * 0.02; if (h > 0.001 || inn > 0.0005) {
      const c = own || f[1], wd = p.wide[i] || 1100, G = Math.tan((Math.PI * Math.min(c, 14000)) / RATE), R = clamp(wd / c, 0.12, 2), D = 1 / (1 + R * G + G * G), G2 = Math.tan((Math.PI * 1700 * boy.tract[1]) / RATE), D2 = 1 / (1 + 0.9 * G2 + G2 * G2);
      for (let k = 0; k < HOP; k++) { const x = rnd() * 2 - 1, hp = (x - (R + G) * s1 - s2) * D, bp = G * hp + s1; s1 = G * hp + bp; s2 += 2 * G * bp; const hq = (x - (0.9 + G2) * a1 - a2) * D2, bq = G2 * hq + a1; a1 = G2 * hq + bq; a2 += 2 * G2 * bq; out[i * HOP + k] += bp * R * lerp(h, p.hiss[i + 1], k / HOP) * CRISP + bq * inn * 1.6; }
    }
  }
  const taps = 23, mid = 11, fir = Array.from({ length: taps }, (_, k) => { const x = k - mid; return (x ? Math.sin((Math.PI * x) / 2.15) / (Math.PI * x) : 1 / 2.15) * (0.54 - 0.46 * Math.cos((2 * Math.PI * k) / (taps - 1))); });
  for (let i = mid; i < out.length - mid; i++) { let s = 0; for (let k = 0; k < taps; k++) s += fir[k] * fast[i * 2 + k - mid]; out[i] += s * VOICE; }
  return out;
}
const VOICE = 1.15;
/** How flute-like the tone is: in a light head voice the folds swing almost like a pendulum, which is nearly all fundamental. */
const PURE = 0.42;
/** How strongly consonants are struck against the vowels. */
const CRISP = 1.2;

/** Stone and snow round the square: a few early echoes, then a soft tail that blends the voices. The game adds the valley's own. */
function room(sides) {
  const lines = [1423, 1777, 2113, 2539, 2903, 3331, 3709, 4177].map((n) => ({ x: new Float32Array(n), i: 0, low: 0, g: 10 ** ((-3 * n) / (1.35 * RATE)) })), pre = Math.round(0.014 * RATE), r = random(5), early = sides.map(() => Array.from({ length: 9 }, () => [Math.floor((0.009 + r() * 0.05) * RATE), (r() < 0.5 ? -1 : 1) * (0.03 + r() * 0.06)])), out = sides.map((s) => Float32Array.from(s)), v = new Float64Array(8);
  for (let i = 0; i < sides[0].length; i++) {
    sides.forEach((s, c) => { for (const [d, g] of early[c]) if (i >= d) out[c][i] += s[i - d] * g; });
    let all = 0; for (let k = 0; k < 8; k++) { const l = lines[k]; l.low += (l.x[l.i] - l.low) * 0.42; v[k] = l.low; all += l.low; } const a = i >= pre ? sides[0][i - pre] : 0, b = i >= pre ? sides[1][i - pre] : 0;
    for (let k = 0; k < 8; k++) { const l = lines[k]; l.x[l.i] = (v[k] - all / 4) * l.g + (k % 2 ? b : a) * (k & 2 ? -1 : 1); if (++l.i === l.x.length) l.i = 0; }
    out[0][i] += (v[0] - v[2] + v[4] - v[7]) * WET; out[1][i] += (v[1] - v[3] + v[5] - v[6]) * WET;
  }
  return out;
}
const WET = 0.13;

mkdirSync(OUT, { recursive: true });
for (const carol of CAROLS) {
  if (only && carol.id !== only) continue;
  const began = Date.now(), parts = voice(carol), when = clock(carol), last = parts[0].at(-1), seconds = when(last.at + last.beats, true) + 1.6, frames = Math.ceil(seconds / DT), n = frames * HOP, sides = [new Float32Array(n), new Float32Array(n)];
  for (const boy of BOYS) { const one = sing(boy, perform(boy, parts[boy.part], when, frames), frames), side = sides[boy.part % 2], other = sides[1 - (boy.part % 2)], g = PART[boy.part] * boy.level * 0.1; for (let i = 0; i < n; i++) { side[i] += one[i] * g; if (i >= boy.gap) other[i] += one[i - boy.gap] * g * boy.near; } if (process.env.SOLO && Number(process.env.SOLO) === boy.seed) { sides[0].set(one); sides[1].set(one); break; } }
  const [L, R] = process.env.SOLO ? sides : room(sides); let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const wav = Buffer.alloc(44 + n * 4); wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 4, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22); wav.writeUInt32LE(RATE, 24); wav.writeUInt32LE(RATE * 4, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const fade = Math.min(1, (n - i) / (RATE * 0.5)); wav.writeInt16LE(Math.round((L[i] / peak) * 26000 * fade), 44 + i * 4); wav.writeInt16LE(Math.round((R[i] / peak) * 26000 * fade), 46 + i * 4); }
  const tmp = join(tmpdir(), `${carol.id}.wav`); writeFileSync(tmp, wav); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-codec:a', 'libmp3lame', '-b:a', '128k', '-metadata', `title=${carol.title}`, join(OUT, `${carol.id}.mp3`)]); if (!process.env.KEEP) rmSync(tmp); else console.log(tmp);
  console.log(carol.title, `${seconds.toFixed(1)} s, sung in ${((Date.now() - began) / 1000).toFixed(1)} s`);
}
