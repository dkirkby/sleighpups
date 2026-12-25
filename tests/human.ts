import { PHYS } from '../src/config';
import { dodge, SledInput, SledPhysics } from '../src/physics/SledPhysics';
import type { Track } from '../src/track/TrackSpline';
import { mulberry32 } from '../src/utils';

/**
 * A plausible casual player: sees the world 230 ms late, only taps keys fully left or right,
 * aims at the next arch or gate, and misjudges where it is by a little each time.
 */
export function humanRun(track: Track, seed: number) {
  const rnd = mulberry32(seed), p = new SledPhysics(track, seed);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.283 * rnd());
  const targets = [...track.arches, ...track.gates].map((t) => ({ s: t.s, lat: t.lat, err: gauss() * 0.75 })).sort((a, b) => a.s - b.s);
  const lag = Math.round(0.23 / PHYS.dt), past: { lat: number; latV: number }[] = [];
  const out = { lights: 0, gates: 0, canes: 0, walls: 0, hoops: 0, crooked: 0, wobbles: 0, snowmen: 0, clipped: 0, brushed: 0, lost: 0, time: 0, strayed: 0 };
  let steer = 0, hold = 0;
  p.launch();
  while (!p.finished && p.time < 400) {
    past.push({ lat: p.lat, latV: p.latV }); if (past.length > lag) past.shift();
    if (--hold <= 0) {
      hold = Math.round((0.09 + rnd() * 0.08) / PHYS.dt);
      const t = targets.find((q) => q.s > p.s + 2), seen = past[0];
      const eta = t ? (t.s - p.s) / p.v : 9;
      // Attends to the next target once it is about two seconds out, else drifts to the middle.
      // Steers round snowmen, but sees them late and leaves too little room.
      const want = dodge(p, t && eta < 2.1 ? t.lat + t.err : 0, 0.85, 1.2 + (hold % 3) * 0.12), e = want - (seen.lat + seen.latV * 0.5);
      steer = e > 0.55 ? 1 : e < -0.55 ? -1 : 0;
    }
    const was = p.stability, input: SledInput = { steer, boost: p.boost >= 100 };
    p.step(input);
    out.lost += Math.max(0, was - p.stability);
    for (const e of p.events) {
      if (e.type === 'gate') { if (e.hit) out.gates++; if (e.cane) out.canes++; }
      if (e.type === 'snowman') { out.snowmen++; if (e.bite < 0.8) out.clipped++; }
      if (e.type === 'brush') out.brushed++;
      if (e.type === 'wall') out.walls++;
      if (e.type === 'knock' && e.what.hoop) out.hoops++;
      if (e.type === 'land' && e.crooked) out.crooked++;
      if (e.type === 'wobble') out.wobbles++;
    }
    p.events = [];
  }
  out.lights = p.lights; out.time = p.time; out.strayed = p.detour ? 1 : 0;
  return out;
}
export function average(track: Track, n = 40) {
  const sum: Record<string, number> = {};
  for (let i = 0; i < n; i++) for (const [k, v] of Object.entries(humanRun(track, i + 1))) sum[k] = (sum[k] ?? 0) + v / n;
  sum.missed = track.arches.length - sum.lights + track.gates.length - sum.gates;
  sum.targets = track.arches.length + track.gates.length;
  return sum;
}
