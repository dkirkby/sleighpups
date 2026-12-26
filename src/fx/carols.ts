/**
 * The choir's carols, all long out of copyright, arranged here in four parts for boys whose voices have not broken. Used twice: `tools/sing.mjs` sings them into
 * recordings, and the game moves the boys' mouths by them. No imports, so that Node can read it as it is.
 *
 * A syllable is its sounds (ARPAbet), then its notes as pitch*beats, with `@chord` wherever the harmony moves. Only the
 * tune is written out: `voice` finds the three parts beneath it.
 */
export interface Carol { id: string; title: string; from: string; bpm: number; up: number; lines: string[][] }

/** Joy to the World, Silent Night, O Come All Ye Faithful, Hark! The Herald Angels Sing. `up` moves the written key by semitones. */
export const CAROLS: Carol[] = [
  { id: 'joy-to-the-world', title: 'Joy to the World', from: 'Isaac Watts, 1719; Lowell Mason, 1839', bpm: 88, up: 5, lines: [
    ['JH OY: D5*1@D', 'T UW: C#5*.75@A', 'DH AH: B4*.25@G', 'W ER L D: A4*1.5@D', 'DH AH: G4*.5@G', 'L AO R D: F#4*1@D/A', 'IH Z: E4*1@A7', 'K AH M: D4*1.5@D'],
    ['L EH T: A4*.5@D', 'ER TH: B4*1.5@G', 'R IY: B4*.5@G', 'S IY V: C#5*1.5@A', 'HH ER: C#5*.5@A7', 'K IH NG: D5*1.5@D'],
    ['L EH T: D5*.5@D', 'EH V: D5*.5@D+C#5*.5', 'R IY: B4*.5@G+A4*.5@D', 'HH AA R T: A4*.75@D+G4*.25+F#4*.5'],
    ['P R IH: D5*.5@D', 'P EH R: D5*.5@D+C#5*.5', 'HH IH M: B4*.5@G+A4*.5@D', 'R UW M: A4*.75@D+G4*.25+F#4*.5'],
    ['AE N D: F#4*.5@D', 'HH EH V N: F#4*.5@D', 'AE N D: F#4*.5@D', 'N EY: F#4*.5@D', 'CH ER: F#4*.25@D+G4*.25', 'S IH NG: A4*1.5@D'],
    ['AE N D: G4*.25@D+F#4*.25', 'HH EH V N: E4*.5@A7', 'AE N D: E4*.5@A7', 'N EY: E4*.5@A7', 'CH ER: E4*.25@A7+F#4*.25', 'S IH NG: G4*1.5@A7'],
    ['AE N D: F#4*.25@D/A+E4*.25@A7', 'HH EH: D4*.5@D', 'V AH N: D5*1@D', 'AE N D: B4*.5@G', 'HH EH: A4*.75@D', 'V AH N: G4*.25@G', 'AE N D: F#4*.5@D+G4*.5@G', 'N EY: F#4*1@D/A', 'CH ER: E4*1@A7', 'S IH NG: D4*3@D'],
  ] },
  { id: 'silent-night', title: 'Silent Night', from: 'Joseph Mohr and Franz Gruber, 1818; English by John Freeman Young, 1859', bpm: 104, up: 3, lines: [
    ['S AY: G4*1.5@C+A4*.5', 'L AH N T: G4*1@C', 'N AY T: E4*3@C'],
    ['HH OW: G4*1.5@C+A4*.5', 'L IY: G4*1@C', 'N AY T: E4*3@C'],
    ['AO L: D5*2@G7', 'IH Z: D5*1@G7', 'K AA M: B4*3@G'],
    ['AO L: C5*2@C', 'IH Z: C5*1@C', 'B R AY T: G4*3@C/E'],
    ['R AW N D: A4*2@F', 'Y AA N: A4*1@F', 'V ER: C5*1.5@F', 'JH IH N: B4*.5', 'M AH: A4*1@F', 'DH ER: G4*1.5@C', 'AE N D: A4*.5', 'CH AY L D: G4*1@C+E4*3'],
    ['HH OW: A4*2@F', 'L IY: A4*1@F', 'IH N: C5*1.5@F', 'F AH N T: B4*.5', 'S OW: A4*1@F', 'T EH N: G4*1.5@C', 'D ER: A4*.5', 'AE N D: G4*1@C', 'M AY L D: E4*3@C'],
    ['S L IY P: D5*2@G7', 'IH N: D5*1@G7', 'HH EH: F5*1.5@G7', 'V AH N: D5*.5', 'L IY: B4*1@G7', 'P IY S: C5*3@C+E5*3@Am'],
    ['S L IY P: C5*1.5@C/G+G4*.5', 'IH N: E4*1@C/G', 'HH EH: G4*1.5@G7', 'V AH N: F4*.5', 'L IY: D4*1@G7', 'P IY S: C4*6@C'],
  ] },
  { id: 'o-come-all-ye-faithful', title: 'O Come, All Ye Faithful', from: 'John Francis Wade, about 1744; English by Frederick Oakeley, 1841', bpm: 108, up: 4, lines: [
    ['OW: G4*1@G', 'K AH M: G4*2@G', 'AO L: D4*1@D', 'Y IY: G4*1@G', 'F EY TH: A4*2@D', 'F AH L: D4*2@D'],
    ['JH OY: B4*1@G', 'F AH L: A4*1@D', 'AE N D: B4*1@G', 'T R AY: C5*1@C', 'AH M F: B4*2@G', 'AH N T: A4*1@D'],
    ['OW: G4*1@G', 'K AH M: G4*2@Em', 'Y IY: F#4*1@D', 'OW: E4*1@A', 'K AH M: F#4*1@D+G4*1@Em', 'Y IY: A4*1@D', 'T UW: B4*1@G', 'B EH TH: F#4*2@D/A', 'L AH: E4*1.5@A7+D4*.5', 'HH EH M: D4*3@D'],
    ['K AH M: D5*2@G', 'AE N D: C5*1@D7', 'B IY: B4*1@G', 'HH OW L D: C5*2@Am', 'HH IH M: B4*2@G', 'B AO R N: A4*1@D', 'DH AH: B4*1@G', 'K IH NG: G4*1@Em', 'AH V: A4*1@A7', 'EY N: F#4*1.5@D+E4*.5', 'JH EH L Z: D4*1@D'],
    ['OW: G4*1@G', 'K AH M: G4*1@G', 'L EH T: F#4*1@D', 'AH S: G4*1@G', 'AH: A4*1@D', 'D AO R: G4*2@G', 'HH IH M: D4*1@D'],
    ['OW: B4*1@G', 'K AH M: B4*1@G', 'L EH T: A4*1@D', 'AH S: B4*1@G', 'AH: C5*1@Am', 'D AO R: B4*2@G', 'HH IH M: A4*1@D'],
    ['OW: B4*1@G', 'K AH M: C5*1@Am', 'L EH T: B4*1@G', 'AH S: A4*1@D', 'AH: G4*1@Em', 'D AO R: F#4*2@D', 'HH IH M: G4*1@G'],
    ['K R AY S T: C5*1@C+B4*2@G/D', 'DH AH: A4*1.5@D7+G4*.5', 'L AO R D: G4*4@G'],
  ] },
  { id: 'hark-the-herald-angels-sing', title: 'Hark! The Herald Angels Sing', from: 'Charles Wesley, 1739; Felix Mendelssohn, 1840', bpm: 112, up: 3, lines: [
    ['HH AA R K: D4*1@G', 'DH AH: G4*1@G', 'HH EH R: G4*1.5@G', 'AH L D: F#4*.5@D', 'EY N: G4*1@G', 'JH EH L Z: B4*1@G', 'S IH NG: B4*1@G/D+A4*1@D'],
    ['G L AO: D5*1@G', 'R IY: D5*1@G', 'T UW: D5*1.5@Em', 'DH AH: C5*.5@Am', 'N UW: B4*1@G/D', 'B AO R N: A4*1@D7', 'K IH NG: B4*2@G'],
    ['P IY S: D4*1@G', 'AA N: G4*1@G', 'ER TH: G4*1.5@G', 'AE N D: F#4*.5@D', 'M ER: G4*1@G', 'S IY: B4*1@G', 'M AY L D: B4*1@G/D+A4*1@D'],
    ['G AA D: D5*1@G', 'AE N D: A4*1@D', 'S IH: A4*1.5@D', 'N ER Z: F#4*.5@Bm', 'R EH: F#4*1@D/A', 'K AH N: E4*1@A7', 'S AY L D: D4*2@D'],
    ['JH OY: D5*1@G', 'F AH L: D5*1@G', 'AO L: D5*1@G', 'Y IY: G4*1@G', 'N EY: C5*1@D7', 'SH AH N Z: B4*1@G', 'R AY Z: B4*1@G+A4*1@D'],
    ['JH OY N: D5*1@G', 'DH AH: D5*1@G', 'T R AY: D5*1@G', 'AH M F: G4*1@G', 'AH V: C5*1@D7', 'DH AH: B4*1@G', 'S K AY Z: B4*1@G+A4*1@D'],
    ['W IH TH: E5*1@C', 'DH AE N: E5*1@C', 'JH EH: E5*1@C', 'L IH K: D5*1@E7', 'HH OW S T: C5*1@Am', 'P R AH: B4*1@E7', 'K L EY M: C5*2@Am'],
    ['K R AY S T: A4*1@D7', 'IH Z: B4*.5@D7+C5*.5', 'B AO R N: D5*1.5@G', 'IH N: G4*.5@G', 'B EH TH: G4*1@G/D', 'L AH: A4*1@D7', 'HH EH M: B4*2@G'],
    ['HH AA R K: E5*1@C', 'DH AH: E5*1@C', 'HH EH R: E5*1@C', 'AH L D: D5*1@E7', 'EY N: C5*1@Am', 'JH EH L Z: B4*1@E7', 'S IH NG: C5*2@Am'],
    ['G L AO: A4*1@D7', 'R IY: B4*.5@D7+C5*.5', 'T UW: D5*1.5@G', 'DH AH: G4*.5@G', 'N UW: G4*1@G/D', 'B AO R N: A4*1@D7', 'K IH NG: G4*4@G'],
  ] },
];

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pc = (n: string) => STEP[n[0]] + (n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0);
/** Notes of a chord as pitch classes, root, third, fifth and perhaps seventh, and the one in the bass. */
export function chord(name: string) {
  const [head, under] = name.split('/'), m = /^([A-G][#b]?)(m?)(7?)$/.exec(head)!, root = pc(m[1]), tones = [0, m[2] ? 3 : 4, 7, ...(m[3] ? [10] : [])].map((x) => (root + x) % 12);
  return { tones, bass: under ? (pc(under) + 12) % 12 : root };
}

/** First and second sopranos, first and second altos: lowest and highest notes as MIDI. Nothing goes below G3 (55). */
export const RANGE = [[62, 82], [60, 77], [57, 74], [55, 70]];
export interface Note { at: number; beats: number; pitch: number }
/** One syllable in one part. `last` ends a line, where everyone breathes. */
export interface Syllable { sounds: string[]; at: number; beats: number; notes: Note[]; last: boolean }

/** The four parts of a carol, highest first, each a list of syllables. Times are in beats. */
export function voice(carol: Carol): Syllable[][] {
  interface Slot { at: number; top: number; chord: string }
  const tune: Syllable[] = [], slots: Slot[] = []; let at = 0;
  for (const line of carol.lines) line.forEach((text, i) => {
    const [sounds, notes] = text.split(': '), syl: Syllable = { sounds: sounds.split(' '), at, beats: 0, notes: [], last: i === line.length - 1 };
    for (const n of notes.split('+')) { const [, name, oct, beats, , ch] = /^([A-G]#?)(\d)\*([\d.]+)(@(.+))?$/.exec(n)!, pitch = pc(name) + 12 * (Number(oct) + 1) + carol.up; syl.notes.push({ at, beats: Number(beats), pitch }); if (ch) slots.push({ at, top: pitch, chord: ch }); at += Number(beats); }
    syl.beats = at - syl.at; tune.push(syl);
  });
  // Every way of filling in each chord, then the smoothest path through them all.
  type Fill = [number, number, number, number]; let paths: { fill: Fill; cost: number; back: number }[][] = [];
  for (const s of slots) {
    const { tones, bass } = chord(s.chord), up = tones.map((x) => (x + carol.up) % 12), low = (bass + carol.up) % 12, now: typeof paths[0] = [], was = paths[paths.length - 1];
    for (let b = RANGE[3][0]; b <= Math.min(RANGE[3][1], s.top); b++) if (up.includes(b % 12) || b % 12 === low) for (let t = Math.max(b, RANGE[2][0]); t <= Math.min(RANGE[2][1], s.top); t++) if (up.includes(t % 12)) for (let a = Math.max(t, RANGE[1][0]); a <= Math.min(RANGE[1][1], s.top); a++) if (up.includes(a % 12)) {
      const all = [s.top, a, t, b].map((x) => x % 12); if (!all.includes(up[1])) continue; // a chord must have its third
      // There is no room for a true bass this high up, so the second altos may turn a chord over when its own bass note lies badly.
      const turned = b % 12 === low ? 0 : b % 12 === up[1] ? 4 : b % 12 === up[0] ? 3 : 9;
      let cost = turned + (s.top - a > 9 ? 8 : 0) + (a - t > 9 ? 8 : 0) + (t - b > 9 ? 4 : 0) + (all.includes(up[2]) ? 0 : 3) + (up[3] !== undefined && !all.includes(up[3]) ? 4 : 0) + (all.filter((x) => x === up[1]).length > 1 ? 4 : 0) + (up[3] !== undefined && all.filter((x) => x === up[3]).length > 1 ? 12 : 0) + (a === t || t === b ? 6 : 0) + (a === s.top ? 6 : 0) + Math.abs(s.top - a - 4) * 0.25 + Math.abs(t - 64) * 0.15 + Math.abs(b - 60) * 0.15;
      const fill: Fill = [s.top, a, t, b]; let best = Infinity, back = -1;
      if (!was) best = 0; else was.forEach((w, i) => {
        let k = w.cost + Math.abs(a - w.fill[1]) * 0.9 + Math.abs(t - w.fill[2]) * 0.9 + Math.abs(b - w.fill[3]) * 0.6;
        for (let p = 0; p < 4; p++) for (let q = p + 1; q < 4; q++) { const gap = (w.fill[p] - w.fill[q]) % 12; if ((gap === 0 || gap === 7) && (fill[p] - fill[q]) % 12 === gap && fill[p] !== w.fill[p] && fill[q] !== w.fill[q]) k += Math.sign(fill[p] - w.fill[p]) === Math.sign(fill[q] - w.fill[q]) ? 14 : 5; }
        if (k < best) { best = k; back = i; }
      });
      now.push({ fill, cost: cost + best, back });
    }
    if (!now.length) throw new Error(`${carol.id}: nothing fits ${s.chord} under ${s.top}`); paths.push(now);
  }
  const fills: Fill[] = []; let i = paths[paths.length - 1].reduce((m, p, k, all) => (p.cost < all[m].cost ? k : m), 0); for (let k = paths.length - 1; k >= 0; k--) { fills[k] = paths[k][i].fill; i = paths[k][i].back; }
  // Under a syllable with several notes, a part that has nowhere to go just holds.
  return [0, 1, 2, 3].map((part) => part === 0 ? tune : tune.map((syl) => {
    const notes: Note[] = []; for (const n of syl.notes) { let k = 0; while (k + 1 < slots.length && slots[k + 1].at <= n.at + 1e-6) k++; const pitch = fills[k][part], was = notes[notes.length - 1]; if (was && was.pitch === pitch) was.beats += n.beats; else notes.push({ at: n.at, beats: n.beats, pitch }); }
    return { ...syl, notes };
  }));
}

/** Silence at the head of each recording, for the first consonant to fall in (s). */
export const LEAD = 0.35;
/** When a beat falls (s). Everyone breathes between lines, and the last line broadens. `closing` is for the end of a note, before the breath. */
export function clock(carol: Carol) {
  const ends: number[] = [], beat = 60 / carol.bpm; let at = 0;
  for (const line of carol.lines) { for (const text of line) for (const n of text.split(': ')[1].split('+')) at += Number(/\*([\d.]+)/.exec(n)![1]); ends.push(at); }
  const from = ends[ends.length - 2], long = at - from;
  return (b: number, closing = false) => {
    const breaths = ends.slice(0, -1).filter((e) => (closing ? e < b - 1e-6 : e <= b + 1e-6)).length, x = Math.max(0, (b - from) / long);
    return LEAD + (b + long * 0.09 * x ** 3) * beat + breaths * 0.2;
  };
}
/** How far the mouth opens for each vowel. */
export const OPEN: Record<string, number> = { AA: 1, AE: 0.9, AH: 0.72, AO: 0.85, AW: 0.95, AY: 0.95, EH: 0.72, ER: 0.45, EY: 0.6, IH: 0.45, IY: 0.32, OW: 0.68, OY: 0.72, UW: 0.34 };
const SHUT = ['M', 'B', 'P', 'F', 'V'];

/** How open the mouths are through a carol, as [seconds, how open] to run straight lines between. */
export function mouths(carol: Carol): { keys: [number, number][]; seconds: number } {
  const keys: [number, number][] = [[0, 0]], when = clock(carol), tune = voice(carol)[0]; let end = 0;
  for (const s of tune) {
    const v = s.sounds.findIndex((x) => x in OPEN), t = when(s.at); end = when(s.at + s.beats, true); const wide = OPEN[s.sounds[v]], stop = end - (s.last ? 0.2 : 0.1);
    keys.push([Math.max(keys[keys.length - 1][0] + 0.01, t - 0.07), v && SHUT.includes(s.sounds[v - 1]) ? 0.02 : 0.2], [t + 0.05, wide]); if (stop > t + 0.1) keys.push([stop, wide * 0.85]);
    if (s.last) keys.push([end - 0.12, 0.05]);
  }
  return { keys, seconds: end + 0.4 };
}
