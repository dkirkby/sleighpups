import { describe, expect, it } from 'vitest';
import { PHYS, RAMPS, TRACK } from '../src/config';
import { DogPack } from '../src/physics/DogPhysics';
import { autopilot, SledInput, SledPhysics } from '../src/physics/SledPhysics';
import { Track } from '../src/track/TrackSpline';

const track = new Track();

function run(control: (p: SledPhysics) => SledInput) {
  const p = new SledPhysics(track), pack = new DogPack();
  p.launch();
  const st = { land: 0, jump: 0, wall: 0, wobble: 0, gates: 0, canes: 0, boosts: 0, minV: 99, maxUp: 0, minUp: 0, maxAir: 0, bad: false, upSpread: 0 };
  while (!p.finished && p.time < 400) {
    p.step(control(p)); pack.step(p);
    for (const e of p.events) {
      if (e.type === 'land') { st.land++; st.maxAir = Math.max(st.maxAir, e.air); }
      if (e.type === 'jump') st.jump++;
      if (e.type === 'wall') st.wall++;
      if (e.type === 'wobble') st.wobble++;
      if (e.type === 'boost') st.boosts++;
      if (e.type === 'gate') { if (e.hit) st.gates++; if (e.cane) st.canes++; }
    }
    p.events = [];
    if (p.time > 6) st.minV = Math.min(st.minV, p.v);
    const ups = pack.dogs.map((d) => d.up.x);
    st.maxUp = Math.max(st.maxUp, ...ups); st.minUp = Math.min(st.minUp, ...ups);
    st.upSpread = Math.max(st.upSpread, Math.max(...ups) - Math.min(...ups));
    if (![p.s, p.lat, p.y, p.v, p.pitch.x, p.roll.x, ...ups].every(Number.isFinite)) { st.bad = true; break; }
    if (p.y < track.surface(p.s, p.lat) - 1e-6) st.bad = true;
  }
  return { p, st };
}

describe('track', () => {
  it('has the planned objectives in order and on the snow', () => {
    expect(track.arches).toHaveLength(TRACK.arches);
    for (let i = 1; i < track.arches.length; i++) expect(track.arches[i].s - track.arches[i - 1].s).toBeGreaterThan(15);
    expect(track.arches.at(-1)!.s).toBeLessThan(TRACK.length);
    for (const a of track.arches) expect(Math.abs(a.lat)).toBeLessThan(5);
  });
  it('projects world points back to the same track coordinates', () => {
    for (let s = 5; s < 2300; s += 37) for (const lat of [-12, -4, 0, 6, 14]) {
      const w = track.toWorld(s, lat), q = track.project(w.x, w.z);
      expect(q.s).toBeCloseTo(s, 1); expect(q.lat).toBeCloseTo(lat, 1);
    }
  });
  it('drapes the visible terrain on the surface the sled rides', () => {
    for (let s = 5; s < 2200; s += 11) for (const lat of [-7, 0, 7]) {
      if (RAMPS.some((r) => s > r.s - 1 && s < r.s + r.len + 1)) continue;
      const w = track.toWorld(s, lat);
      expect(Math.abs(track.terrain(w.x, w.z).y - w.y)).toBeLessThan(0.05);
    }
  });
});

describe('a run', () => {
  it('on the racing line takes about two minutes and lights nearly everything', () => {
    const { p, st } = run(autopilot);
    console.log('autopilot', { time: p.time.toFixed(1), lights: p.lights, top: (p.topSpeed * 2.237).toFixed(0) + 'mph', avg: (2200 / p.time * 2.237).toFixed(0) + 'mph', ...st, gatesTotal: track.gates.length });
    expect(st.bad).toBe(false); expect(p.finished).toBe(true);
    expect(p.time).toBeGreaterThan(90); expect(p.time).toBeLessThan(135);
    expect(p.lights).toBeGreaterThanOrEqual(40);
    expect(st.jump).toBe(RAMPS.length);
    expect(st.maxAir).toBeGreaterThan(0.7); expect(st.maxAir).toBeLessThan(2.2);
    expect(st.maxUp).toBeGreaterThan(0.12); expect(st.maxUp).toBeLessThanOrEqual(0.36);
    expect(st.upSpread).toBeGreaterThan(0.05);
  });
  it('still finishes with nobody steering', () => {
    const { p, st } = run(() => ({ steer: 0, boost: false }));
    console.log('hands off', { time: p.time.toFixed(1), lights: p.lights, ...st });
    expect(st.bad).toBe(false); expect(p.finished).toBe(true);
    expect(st.minV).toBeGreaterThan(8);
  });
  it('survives frantic mashing, which triggers wobbles but never stops the sled', () => {
    const { p, st } = run((q) => ({ steer: Math.sin(q.time * 9) > 0 ? 1 : -1, boost: true }));
    console.log('mashing', { time: p.time.toFixed(1), lights: p.lights, ...st });
    expect(st.bad).toBe(false); expect(p.finished).toBe(true); expect(st.wobble).toBeGreaterThan(0);
    expect(st.minV).toBeGreaterThan(5);
  });
  it('is deterministic', () => {
    expect(run(autopilot).p.time).toBe(run(autopilot).p.time);
  });
  it('coasts to rest in the village square', () => {
    const { p } = run(autopilot);
    for (let i = 0; i < 20 / PHYS.dt; i++) p.step({ steer: 0, boost: false });
    expect(p.v).toBe(0); expect(p.s).toBeLessThan(TRACK.length + 60);
  });
});
