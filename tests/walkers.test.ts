import { describe, expect, it } from 'vitest';
import { beats, BUILD, legAlong, legSide, LEGS, PACE, SINK } from '../src/entities/walkerGait';
import { Track } from '../src/track/TrackSpline';

const track = new Track(), herd = beats(track);

describe('walkers', () => {
  it('keep every foot, and the body, at least 25 m from the piste and the side routes', () => {
    const line = (n: number, at: (s: number) => { x: number; z: number }) => Array.from({ length: n }, (_, s) => at(s)), main = line(2500, (s) => track.centre(s)), sides = track.sides.map((r) => line(Math.floor(r.length), (s) => r.toWorld(s, 0, 0)));
    const near = (pts: { x: number; z: number }[], x: number, z: number) => pts.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.z - z)), 1e9);
    let piste = 1e9, side = 1e9;
    for (const b of herd) for (let t = 0; t < b.length / PACE; t += 4) {
      const p = b.body(t); for (const [x, z] of [[p.x, p.z], ...Array.from({ length: LEGS }, (_, i) => b.foot(i, t)).map((f) => [f.x, f.z])]) { piste = Math.min(piste, near(main, x, z)); for (const s of sides) side = Math.min(side, near(s, x, z)); }
    }
    console.log({ piste, side }); expect(piste - 5).toBeGreaterThan(25); expect(side - 5).toBeGreaterThan(25); // knees stand out a few metres past the feet
  });
  it('plant their feet on the snow, never sliding, within reach of the hip', () => {
    let most = 0, least = 99, slide = 0, held = LEGS;
    for (const b of herd) for (let t = 0; t < b.length / PACE; t += 0.05) {
      const p = b.body(t), sy = Math.sin(p.yaw), cy = Math.cos(p.yaw); let down = 0;
      for (let i = 0; i < LEGS; i++) {
        const f = b.foot(i, t), g = b.foot(i, t + 0.05), n = Math.hypot(f.nx, 1, f.nz), o = legSide(i) * BUILD.out, a = legAlong(i);
        // Hip carried round by roll, then pitch, then yaw, as the model is.
        const x = o * Math.cos(p.roll), y1 = o * Math.sin(p.roll), y = y1 * Math.cos(p.pitch) - a * Math.sin(p.pitch), z = y1 * Math.sin(p.pitch) + a * Math.cos(p.pitch), hip = [p.x + x * cy + z * sy, p.y + y, p.z - x * sy + z * cy];
        const d = Math.hypot(hip[0] - f.x - (f.nx / n) * BUILD.ankle, hip[1] - f.y + SINK - BUILD.ankle / n, hip[2] - f.z - (f.nz / n) * BUILD.ankle); most = Math.max(most, d); least = Math.min(least, d);
        if (f.down) { down++; expect(Math.abs(f.y - track.terrain(f.x, f.z).y)).toBeLessThan(1e-6); if (g.down) slide = Math.max(slide, Math.hypot(g.x - f.x, g.z - f.z)); }
      }
      held = Math.min(held, down);
    }
    if (most > BUILD.thigh + BUILD.shin) console.log({ most, least, full: BUILD.thigh + BUILD.shin });
    expect(slide).toBe(0); expect(held).toBeGreaterThanOrEqual(3); expect(most).toBeLessThan(BUILD.thigh + BUILD.shin); expect(least).toBeGreaterThan(6);
  });
});
