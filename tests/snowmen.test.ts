import { expect, it } from 'vitest';
import { CHALLENGE, PHYS, RAMPS } from '../src/config';
import { autopilot, SledPhysics } from '../src/physics/SledPhysics';
import { Ram, SnowBreak } from '../src/physics/SnowBreak';
import { Track } from '../src/track/TrackSpline';

const track = new Track();

it('deals a different, avoidable set of snowmen each time', () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 40; seed++) {
    const p = new SledPhysics(track, seed); seen.add(p.snowmen.map((m) => m.s.toFixed(0)).join());
    expect(p.snowmen.length).toBeGreaterThan(14);
    for (const m of p.snowmen) {
      expect(Math.abs(m.lat)).toBeLessThan(5.8); expect(RAMPS.some((r) => m.s > r.s - 30 && m.s < r.s + r.len + 24)).toBe(false);
      expect(Math.abs(track.idealLat(m.s) - m.lat)).toBeGreaterThan(1.2);
    }
  }
  expect(seen.size).toBe(40);
});

it('slows the sled a bit, once, without stopping it', () => {
  const p = new SledPhysics(track, 2), q = new SledPhysics(track, 2); q.snowmen = [];
  const m = p.snowmen[4]; let hits = 0, low = 99;
  for (const x of [p, q]) { x.placeAt(m.s - 12); x.lat = track.idealLat(m.s - 12); }
  p.snowmen = [{ ...m, s: m.s, lat: track.idealLat(m.s) }];
  for (let i = 0; i < 1.4 / PHYS.dt; i++) { p.step(autopilot(p)); q.step(autopilot(q)); hits += p.events.filter((e) => e.type === 'snowman').length; p.events = []; low = Math.min(low, p.v / q.v); }
  expect(hits).toBe(1); expect(low).toBeLessThan(1 - CHALLENGE.snowmanDrag * 0.6); expect(low).toBeGreaterThan(0.6);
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
