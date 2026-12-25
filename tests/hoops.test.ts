import { expect, test } from 'vitest';
import { CHALLENGE } from '../src/config';
import { autopilot, SledPhysics, type SledEvent } from '../src/physics/SledPhysics';
import { Track } from '../src/track/TrackSpline';

const track = new Track(), arch = track.arches[6];
/** Ride at a hoop with the sled's middle `off` metres right of the hoop's, `up` metres off the snow. */
function ride(off: number, up = 0, v = 20) {
  const p = new SledPhysics(track), all: SledEvent[] = []; p.placeAt(arch.s - (up ? 0.5 : 4), v); p.snowmen.length = 0;
  p.lat = arch.lat + off; (p as unknown as { prevH: number }).prevH = track.surface(p.s, p.lat); p.y = track.surface(p.s, p.lat) + up; let deepest = 0;
  for (let i = 0; i < 60; i++) {
    p.step({ steer: 0, boost: false }); all.push(...p.events); p.events = [];
    if (Math.abs(p.s - arch.s) < 1) for (const leg of [-1, 1]) deepest = Math.max(deepest, 0.56 - Math.abs(arch.lat + leg * CHALLENGE.hoop.r - p.lat));
  }
  return { p, deepest, knocks: all.filter((e) => e.type === 'knock'), lit: all.some((e) => e.type === 'arch' && e.hit) };
}

test('the middle of a hoop is clear, and so is well outside it', () => {
  for (const off of [-0.7, 0, 0.7]) { const r = ride(off); expect(r.knocks).toHaveLength(0); expect(r.lit).toBe(true); }
  for (const off of [-2.9, 2.9]) { const r = ride(off); expect(r.knocks).toHaveLength(0); expect(r.lit).toBe(false); }
});
test('hitting either leg jolts the sled once, turns it aside and slows it, without passing through', () => {
  for (const leg of [-1, 1]) for (const by of [-0.45, -0.2, 0.2, 0.45]) {
    const r = ride(leg * CHALLENGE.hoop.r + by); expect(r.knocks).toHaveLength(1); const k = r.knocks[0]; if (k.type !== 'knock') throw 0;
    expect(k.what.hoop).toEqual({ arch: 6, leg }); expect(k.jolt).toBeGreaterThan(1); expect(r.p.v).toBeLessThan(19.5); expect(r.deepest).toBeLessThan(0.05);
  }
});
test('the squarer the blow, the harder', () => {
  const jolt = (by: number) => { const k = ride(CHALLENGE.hoop.r + by).knocks[0]; return k.type === 'knock' ? k.jolt : 0; };
  expect(jolt(0.1)).toBeGreaterThan(jolt(0.45) * 1.3);
});
test('the top is solid too, but can be jumped clean over', () => {
  expect(ride(0, 2).knocks).toHaveLength(1); expect(ride(0, 3.6).knocks).toHaveLength(0);
});
test('riding the racing line seldom touches one', () => {
  let hits = 0; for (let seed = 1; seed <= 10; seed++) { const p = new SledPhysics(track, seed); p.launch(); while (!p.finished) { p.step(autopilot(p)); hits += p.events.filter((e) => e.type === 'knock').length; p.events = []; } }
  expect(hits / 10).toBeLessThan(2.5);
});
