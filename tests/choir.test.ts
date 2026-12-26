import { expect, test } from 'vitest';
import { lineUp, LIFE, ROWS } from '../src/entities/Choir';
import { CAROLS, chord, mouths, OPEN, RANGE, voice } from '../src/fx/carols';
import { TRACK } from '../src/config';
import { SledPhysics } from '../src/physics/SledPhysics';
import { Track } from '../src/track/TrackSpline';

const track = new Track(), foot = track.toWorld(TRACK.length + 92, 0), boys = lineUp((x, z) => track.terrain(foot.x + x, foot.z + z).y - foot.y);

test('twenty boys in two rows of ten, every boy behind taller than any in front', () => {
  expect(boys).toHaveLength(20); const front = boys.slice(0, ROWS[0].count), back = boys.slice(ROWS[0].count); expect(back).toHaveLength(10);
  expect(Math.min(...back.map((b) => b.k))).toBeGreaterThan(Math.max(...front.map((b) => b.k)) + 0.05);
  for (const b of back) expect(b.z).toBeLessThan(Math.min(...front.filter((f) => Math.abs(f.x - b.x) < 0.5).map((f) => f.z)) - 0.3);
  for (const row of [front, back]) for (let i = 1; i < row.length; i++) expect(Math.hypot(row[i].x - row[i - 1].x, row[i].z - row[i - 1].z)).toBeGreaterThan(0.42); // elbow room
});
test('the boys are to the same scale as the dogs, and as tall as boys are', () => {
  for (const b of boys) { const metres = (b.k * 1.45) / LIFE; expect(metres).toBeGreaterThan(1.28); expect(metres).toBeLessThan(1.65); }
});
test('the sled always pulls up well short of the choir', () => {
  for (const v of [10, 20, 30, 36]) for (const lat of [-7.5, -3, 3]) for (const steer of [-1, 1]) {
    const s = new SledPhysics(track); s.reset(); s.placeAt(TRACK.length - 4, v); s.lat = lat; s.latV = steer * 4; let near = 99;
    for (let i = 0; i < 120 * 20; i++) { s.step({ steer, boost: false }); if (i % 6) continue; const w = track.toWorld(s.s, s.lat); for (const b of boys) near = Math.min(near, Math.hypot(w.x - foot.x - b.x, w.z - foot.z - b.z)); }
    expect(s.v).toBe(0); expect(near).toBeGreaterThan(10);
  }
});
test('every carol is in four true parts, none too low for a voice that has not broken', () => {
  for (const carol of CAROLS) {
    const parts = voice(carol); expect(parts).toHaveLength(4); expect(Math.min(...parts.flat().flatMap((s) => s.notes.map((n) => n.pitch)))).toBeGreaterThanOrEqual(55); // G3
    for (const [p, part] of parts.entries()) { expect(part).toHaveLength(parts[0].length); for (const s of part) { expect(s.notes.reduce((a, n) => a + n.beats, 0)).toBeCloseTo(s.beats); for (const n of s.notes) { expect(n.pitch).toBeGreaterThanOrEqual(RANGE[p][0]); expect(n.pitch).toBeLessThanOrEqual(RANGE[p][1]); } } }
    // Whole beats of each chord sound its root, third and fifth, or all but one of a seventh, with the parts never crossed.
    carol.lines.flat().forEach((text, i) => {
      const name = /@([^+]+)/.exec(text)?.[1]; if (!name || !text.split(': ')[1].split('+')[0].includes('@')) return;
      const at = parts.map((q) => q[i].notes[0].pitch), tones = chord(name).tones.map((x) => (x + carol.up) % 12); expect(at.map((x) => x % 12)).toContain(tones[1]);
      const bass = (chord(name).bass + carol.up) % 12; for (const x of at.slice(1)) expect([...tones, bass]).toContain(x % 12); for (let q = 1; q < 4; q++) expect(at[q]).toBeLessThanOrEqual(at[q - 1]);
    });
  }
});
test('every syllable has one vowel, and mouths open and shut with them', () => {
  for (const carol of CAROLS) {
    for (const s of voice(carol)[0]) expect(s.sounds.filter((x) => x in OPEN)).toHaveLength(1);
    const { keys, seconds } = mouths(carol); expect(seconds).toBeGreaterThan(20); for (let i = 1; i < keys.length; i++) expect(keys[i][0]).toBeGreaterThan(keys[i - 1][0]); expect(keys.at(-1)![1]).toBeLessThan(0.1);
  }
});
