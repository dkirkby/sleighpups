import { describe, expect, it } from 'vitest';
import { PHYS } from '../src/config';
import { BELLS, BellRig } from '../src/physics/Bells';
import { autopilot, SledPhysics } from '../src/physics/SledPhysics';
import { Track } from '../src/track/TrackSpline';

const track = new Track();
/** Ride for a while and add up how hard the bells ring in each step. */
function listen(p: SledPhysics, seconds: number, rig = new BellRig()) {
  const loud: number[] = [], events: { type: string; at: number; impact: number }[] = [], air: boolean[] = [];
  for (let i = 0; i < seconds / PHYS.dt; i++) {
    p.step(autopilot(p)); rig.step(p); loud.push(rig.collect().reduce((a, r) => a + r.v, 0)); air.push(!p.grounded);
    for (const e of p.events) events.push({ type: e.type, at: i, impact: 'impact' in e ? e.impact : 0 }); p.events = [];
  }
  const sum = (a: number, b: number) => loud.slice(Math.max(0, a), b).reduce((x, y) => x + y, 0) / Math.max(1, b - Math.max(0, a)) / PHYS.dt;
  return { loud, events, air, rig, sum };
}

describe('sleigh bells', () => {
  it('hang still and silent when the sled does', () => {
    const p = new SledPhysics(track), rig = new BellRig(); for (let i = 0; i < 600; i++) rig.step(p);
    rig.collect(); for (let i = 0; i < 600; i++) rig.step(p); expect(rig.collect().length).toBe(0);
    for (const b of rig.bells) expect(Math.abs(b.a) + Math.abs(b.b)).toBeLessThan(0.12);
  });
  it('jingle more the faster the sled goes', () => {
    const rate = [6, 12, 20].map((v) => { const p = new SledPhysics(track), rig = new BellRig(); p.placeAt(560, v); p.vy = 0; p.v = v; const vy = p.vy; let n = 0; for (let i = 0; i < 480; i++) { p.vy = vy; rig.step(p); n += rig.collect().reduce((a, r) => a + r.v, 0); } return n / 4; });
    console.log('jingle by speed', rate.map((r) => r.toFixed(1))); expect(rate[1]).toBeGreaterThan(rate[0]); expect(rate[2]).toBeGreaterThan(rate[1] * 1.3);
  });
  it('fall quiet in the air and crash on landing', () => {
    const p = new SledPhysics(track); p.placeAt(2015, 19); const r = listen(p, 4), jump = r.events.find((e) => e.type === 'jump')!, land = r.events.find((e) => e.type === 'land' && e.at > jump.at)!;
    const cruise = r.sum(0, jump.at - 60), air = r.sum(jump.at + 45, land.at), crash = r.sum(land.at, land.at + 20);
    console.log('cruise', cruise.toFixed(1), 'air', air.toFixed(1), 'crash', crash.toFixed(1), 'peak', Math.max(...r.loud).toFixed(1), 'air s', ((land.at - jump.at) * PHYS.dt).toFixed(2));
    expect(air).toBeLessThan(cruise * 0.6); expect(crash).toBeGreaterThan(cruise * 2);
  });
  it('swing out in bends and stay within reach all the way down', () => {
    const p = new SledPhysics(track, 3), rig = new BellRig(); let hits = 0, top = 0, swing = 0, n = 0;
    p.launch(); while (!p.finished && p.time < 200) { p.step(autopilot(p)); p.events = []; rig.step(p); for (const h of rig.collect()) { hits++; top = Math.max(top, h.v); expect(Number.isFinite(h.v)).toBe(true); } for (const [i, b] of rig.bells.entries()) { const l = BELLS[i].limit; expect(b.a).toBeGreaterThanOrEqual(-l[0]); expect(b.a).toBeLessThanOrEqual(l[1]); swing += Math.abs(b.a) + Math.abs(b.b); n++; } }
    console.log('whole run: strikes a second', (hits / p.time).toFixed(0), 'hardest', top.toFixed(2), 'mean swing', (swing / n).toFixed(2));
    expect(hits / p.time).toBeGreaterThan(8); expect(hits / p.time).toBeLessThan(140);
  });
});
