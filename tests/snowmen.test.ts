import { expect, it } from 'vitest';
import { CHALLENGE, PHYS, RAMPS } from '../src/config';
import { autopilot, SledPhysics, snowmanReach } from '../src/physics/SledPhysics';
import { FRAG, Ram, SnowBreak } from '../src/physics/SnowBreak';
import { Track } from '../src/track/TrackSpline';

const track = new Track();

it('deals a different, crowded but avoidable set of snowmen each time', () => {
  const seen = new Set<string>(); let total = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const p = new SledPhysics(track, seed); seen.add(p.snowmen.map((m) => m.s.toFixed(0)).join());
    const men = p.snowmen.filter((m) => !m.line); total += men.length; expect(men.length).toBeGreaterThan(29);
    for (const m of men) {
      expect(Math.abs(m.lat)).toBeLessThan(5.8); expect(RAMPS.some((r) => m.s > r.s - 30 && m.s < r.s + r.len + 24)).toBe(false);
      // Either clear of the racing line, or with room to swerve before the next arch or gate.
      if (Math.abs(track.idealLat(m.s) - m.lat) < 1.2) expect(Math.min(...[...track.arches, ...track.gates].map((a) => Math.abs(a.s - m.s)))).toBeGreaterThan(11);
    }
  }
  console.log('snowmen per run', total / 40); expect(seen.size).toBe(40);
});

it('slows the sled a bit, once, without stopping it', () => {
  const p = new SledPhysics(track, 2), q = new SledPhysics(track, 2); q.snowmen = [];
  const m = p.snowmen[4]; let hits = 0, low = 99;
  for (const x of [p, q]) { x.placeAt(m.s - 12); x.lat = track.idealLat(m.s - 12); }
  p.snowmen = [{ ...m, s: m.s, lat: track.idealLat(m.s) }];
  for (let i = 0; i < 1.4 / PHYS.dt; i++) { p.step(autopilot(p)); q.step(autopilot(q)); hits += p.events.filter((e) => e.type === 'snowman').length; p.events = []; low = Math.min(low, p.v / q.v); }
  expect(hits).toBe(1); expect(low).toBeLessThan(1 - CHALLENGE.snowmanDrag * 0.6); expect(low).toBeGreaterThan(0.6);
});

/** Drive straight past a snowman standing `off` metres to one side. */
function pass(off: number, lift = 0) {
  const p = new SledPhysics(track, 3), s = 560; p.placeAt(s - 8, 18); p.lat = 0; p.snowmen = [{ s, lat: off, turn: 0, down: false }];
  const seen: { type: string; bite?: number; side?: number }[] = []; let v = 0, push = 0;
  for (let i = 0; i < 1 / PHYS.dt; i++) { p.lat = 0; p.latV = 0; p.yaw = 0; if (lift) { p.y = track.surface(p.s, 0) + lift; p.vy = 0; } p.step({ steer: 0, boost: false }); for (const e of p.events) if (e.type === 'snowman' || e.type === 'brush') { seen.push(e); push = p.latV; } p.events = []; v = p.v; }
  return { seen, v, push };
}
it('counts contact from the edge of the sled, softer the lighter the graze', () => {
  const [square, half, graze, near, clear] = [0, 0.8, 1.05, 1.35, 1.8].map((o) => pass(o));
  console.log(JSON.stringify([square, half, graze, near, clear]));
  expect(square.seen[0].bite).toBe(1); expect(half.seen[0].type).toBe('snowman'); expect(graze.seen[0].type).toBe('snowman');
  expect(half.seen[0].bite!).toBeGreaterThan(graze.seen[0].bite!); expect(square.v).toBeLessThan(half.v); expect(half.v).toBeLessThan(graze.v); expect(graze.v).toBeLessThan(clear.v);
  expect(graze.push).toBeLessThan(-0.5); expect(pass(-1.05).push).toBeGreaterThan(0.5); // shoved away from it
  expect(near.seen[0].type).toBe('brush'); expect(clear.seen.length).toBe(0);
  expect(snowmanReach(0)).toBeCloseTo(0.56); expect(snowmanReach(1.6)).toBeLessThan(0.3); expect(pass(0, 2.2).seen.length).toBe(0);
});

it('cracks into a few big pieces thrown sideways by a glancing blow', () => {
  const run = (bite: number) => {
    const b = new SnowBreak(1400, () => 0), off = bite >= 0.8 ? 0 : 0.56 + 0.56 * (1 - 0.95 * bite); b.shatter(off, 0, 0, 0.3, 1, { x: 1, z: 0, bite, speed: 18 }); const start = b.moving;
    for (let i = 0; i < 600; i++) b.step(1 / 120, { x: 0, y: 0, z: 1.9 - (i / 120) * 18, right: [1, 0, 0], up: [0, 1, 0], back: [0, 0, 1], v: [0, 0, -18], balls: [] });
    let big = 0, side = 0, n = 0, moved = 0; for (let k = 0; k < b.max; k++) { if (!b.state[k]) continue; if (b.kind[k] >= FRAG) { big++; moved += b.p[k * 3] - off; } else if (b.kind[k] < 0) { side += b.p[k * 3] - off; n++; } }
    expect([...b.p].every(Number.isFinite)).toBe(true); return { start, big, bigSide: moved / Math.max(1, big), lumpSide: side / n, moving: b.moving };
  };
  const square = run(1), glance = run(0.4), graze = run(0.1); console.log(JSON.stringify({ square, glance, graze }));
  expect(square.big).toBe(0); expect(glance.big).toBeGreaterThanOrEqual(5); expect(glance.big).toBeLessThanOrEqual(8); expect(glance.start).toBeLessThan(square.start * 0.5);
  expect(glance.bigSide).toBeGreaterThan(1); expect(glance.bigSide).toBeGreaterThan(Math.abs(square.lumpSide) + 0.8); expect(glance.moving).toBeLessThan(10); expect(graze.big).toBeGreaterThanOrEqual(glance.big);
});

it('breaks up when rammed and settles as rubble', () => {
  const b = new SnowBreak(1000, (_x, z) => z * 0.1); let powder = 0; b.onPowder = () => { powder++; };
  b.shatter(0, 0, 0, 0, 0); const lumps = b.moving, bonds = b.bonds.length;
  expect(bonds).toBeGreaterThan(lumps);
  let ahead = 0, high = 0, fast = 0;
  for (let i = 0; i < 960; i++) {
    const z = 2.1 - (i / 120) * 18, ram: Ram = { x: 0.1, y: z * 0.1, z, right: [1, 0, 0], up: [0, 1, 0], back: [0, 0, 1], v: [0, -1.8, -18], balls: [{ x: 0.1, y: z * 0.1 + 1.5, z: z - 0.8, w: 0.25 }] };
    b.step(1 / 120, ram);
    for (let k = 0; k < b.max; k++) if (b.state[k]) { ahead = Math.min(ahead, b.p[k * 3 + 2]); high = Math.max(high, b.p[k * 3 + 1] - b.p[k * 3 + 2] * 0.1); fast = Math.max(fast, Math.hypot(b.v[k * 3], b.v[k * 3 + 1], b.v[k * 3 + 2])); }
  }
  console.log({ lumps, bonds, left: b.bonds.length, moving: b.moving, powder, ahead, high, fast });
  expect([...b.p].every(Number.isFinite)).toBe(true);
  expect(b.bonds.length).toBeLessThan(bonds * 0.25); expect(b.moving).toBeLessThan(15); expect(powder).toBeGreaterThan(60);
  expect(high).toBeLessThan(7); expect(fast).toBeLessThan(27.5);
  for (let k = 0; k < b.max; k++) if (b.state[k] === 2) expect(b.p[k * 3 + 1]).toBeGreaterThan(b.p[k * 3 + 2] * 0.1 - 0.05);
});
