import { expect, test } from 'vitest';
import { SledPhysics, type SledEvent } from '../src/physics/SledPhysics';
import { Track } from '../src/track/TrackSpline';

const track = new Track();
type Hit<T> = Extract<SledEvent, { type: T }>;
/** Ride from `s` until something of that kind happens. */
function hit<T extends SledEvent['type']>(type: T, s: number, v: number, setup: (p: SledPhysics) => void) {
  const p = new SledPhysics(track); p.placeAt(s, v); setup(p);
  for (let i = 0; i < 360; i++) { p.step({ steer: 0, boost: false }); const e = p.events.find((q) => q.type === type && (q.type !== 'gate' || q.cane)); if (e) return e as Hit<T>; p.events = []; }
  throw new Error(`no ${type}`);
}
const gate = (v: number) => { const g = track.gates[0]; return hit('gate', g.s - 0.5, v, (p) => { p.snowmen.length = 0; p.lat = g.lat + g.gap / 2; }).jolt; };
const man = (v: number, off: number) => hit('snowman', 200, v, (p) => { p.snowmen.length = 0; p.snowmen.push({ s: 203, lat: p.lat + off, turn: 0, down: false }); }).jolt;

test('a blow is felt in proportion to how hard it is', () => {
  expect(gate(20)).toBeGreaterThan(0); expect(gate(20)).toBeGreaterThan(gate(10) * 1.6);
  expect(man(20, 0)).toBeGreaterThan(man(12, 0) * 1.3); expect(man(20, 0)).toBeGreaterThan(man(20, 0.95));
  expect(man(20, 0)).toBeGreaterThan(gate(20) * 2);
  const wall = (push: number) => hit('wall', 200, 20, (p) => { p.snowmen.length = 0; p.lat = track.halfWidth() - 0.05; p.latV = push; }).jolt;
  expect(wall(5)).toBeGreaterThan(wall(2.5) * 1.5);
});
