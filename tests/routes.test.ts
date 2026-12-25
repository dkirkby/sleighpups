import { describe, expect, it } from 'vitest';
import { SIDE_ROUTES, TRACK } from '../src/config';
import { autopilot, SledInput, SledPhysics } from '../src/physics/SledPhysics';
import { Track } from '../src/track/TrackSpline';

const track = new Track();

describe.each(track.sides.map((r) => [r.name, r] as const))('%s', (_name, route) => {
  it('stays clear of the piste, keeps going downhill and never folds', () => {
    let steep = 0, flat = 1, bend = 0, near = 99, thin = 99, tall = 0;
    for (let s = 0; s < route.length; s++) {
      steep = Math.max(steep, route.slope(s)); flat = Math.min(flat, route.slope(s)); bend = Math.max(bend, Math.abs(route.curvature(s)));
      if (s > 260 && s < route.length - 260) near = Math.min(near, route.fromPiste(s)); thin = Math.min(thin, route.halfWidth(s));
      for (const e of [-1, 1]) { const w = route.halfWidth(s) + 3.2; tall = Math.max(tall, route.surface(s, e * w) - route.surface(s, 0)); }
    }
    console.log(route.name, { length: route.length, steep, flat, bend, near, thin, tall, obstacles: route.obstacles.length });
    expect(route.length).toBeGreaterThan(1100); expect(flat).toBeGreaterThan(0.02); expect(steep).toBeLessThan(0.36); expect(bend).toBeLessThan(0.045); expect(near).toBeGreaterThan(30);
    if (route.kind === 'gully') { expect(thin).toBeLessThan(2.6); expect(tall).toBeGreaterThan(11); }
  });
  it('draws the same snow the sled rides, without steps', () => {
    for (let s = 2; s < route.length - 2; s += 7) for (const f of [-0.95, -0.4, 0, 0.6, 0.95]) {
      const lat = f * route.halfWidth(s), w = route.toWorld(s, lat), q = route.project(w.x, w.z);
      expect(q.s).toBeCloseTo(s, 1); expect(q.lat).toBeCloseTo(lat, 1); expect(Math.abs(track.terrain(w.x, w.z).y - w.y)).toBeLessThan(0.05);
      expect(Math.abs(route.surface(s + 0.5, lat) - route.surface(s, lat))).toBeLessThan(0.6);
    }
  });
});

function ride(from: number, control: (p: SledPhysics) => SledInput, seed = 1) {
  const p = new SledPhysics(track, seed); p.placeAt(from);
  const st = { knocks: 0, walls: 0, snowmen: 0, wobbles: 0, lands: 0, bumps: 0, air: 0, minV: 99, joins: [] as string[], jump: 0, bad: false };
  while (!p.finished && p.time < 400) {
    const was = { ...p.line.toWorld(p.s, p.lat, p.y) }; p.step(control(p)); const now = p.line.toWorld(p.s, p.lat, p.y);
    st.jump = Math.max(st.jump, Math.hypot(now.x - was.x, now.y - was.y, now.z - was.z));
    for (const e of p.events) { if (e.type === 'knock') st.knocks++; if (e.type === 'wall') st.walls++; if (e.type === 'snowman') st.snowmen++; if (e.type === 'wobble') st.wobbles++; if (e.type === 'land') { st.lands++; st.air = Math.max(st.air, e.air); } if (e.type === 'bump') st.bumps++; if (e.type === 'line') st.joins.push(`${p.line === track ? 'piste' : 'side'}@${p.s.toFixed(0)}`); }
    p.events = []; st.minV = Math.min(st.minV, p.v);
    if (![p.s, p.lat, p.y, p.v, p.yaw, p.pitch.x, p.roll.x].every(Number.isFinite)) { st.bad = true; break; }
  }
  return { p, st };
}
/** Keep to the old tracks until they lead off the piste, then ride on. */
const into = (i: number, then: (p: SledPhysics) => SledInput) => (p: SledPhysics) => {
  const r = track.sides[i], m = p.s - r.spec.from;
  return p.line === track && m < 60 ? { steer: Math.max(-1, Math.min(1, (r.lead(m + p.v * 0.4) - p.lat) * 0.9 - p.latV * 0.2)), boost: false } : then(p);
};

describe('riding the side routes', () => {
  it.each([0, 1])('can be found, ridden and finished: route %i', (i) => {
    const from = SIDE_ROUTES[i].from - 60, good = ride(from, into(i, autopilot)), main = ride(from, autopilot);
    console.log(track.sides[i].name, 'autopilot', good.p.time.toFixed(1), 's, piste', main.p.time.toFixed(1), JSON.stringify(good.st));
    expect(good.st.bad).toBe(false); expect(good.p.finished).toBe(true); expect(good.p.detour).toBe(track.sides[i]); expect(good.st.joins.at(-1)).toMatch(/^piste/);
    expect(good.st.jump).toBeLessThan(0.5); expect(good.st.knocks).toBeLessThan(7); expect(good.p.s).toBeGreaterThanOrEqual(TRACK.length);
    expect(main.p.detour).toBeUndefined(); expect(good.p.time / main.p.time).toBeGreaterThan(0.8); expect(good.p.time / main.p.time).toBeLessThan(1.25);
    for (const lazy of [() => ({ steer: 0, boost: false }), (q: SledPhysics) => ({ steer: Math.sin(q.time * 9) > 0 ? 1 : -1, boost: true })]) {
      const { p, st } = ride(from, into(i, lazy)); console.log('  careless', p.time.toFixed(1), JSON.stringify(st));
      expect(st.bad).toBe(false); expect(p.finished).toBe(true); expect(p.time).toBeLessThan(200); expect(st.jump).toBeLessThan(0.5);
    }
  });
  it.each([0, 1])('is entered by following the old tracks, however roughly, and no other way: route %i', (i) => {
    const r = track.sides[i], go = (v: number, steer: (p: SledPhysics, m: number) => number) => {
      const p = new SledPhysics(track); p.snowmen = []; p.placeAt(r.spec.from - 110, v);
      while (p.line === track && p.s < r.spec.from + 120) p.step({ steer: steer(p, p.s - r.spec.from), boost: false });
      if (p.line === r) for (let n = 0; n < 600; n++) p.step({ steer: 0, boost: false });
      return p.line === r;
    };
    const middle = (p: SledPhysics) => Math.max(-1, Math.min(1, -p.lat * 0.5 - p.latV * 0.3));
    for (const v of [15, 19, 23]) {
      // Tapping a key now and then, joining the tracks early or late.
      for (const join of [-100, -70, -45]) expect(go(v, (p, m) => { if (m < join) return middle(p); const e = r.lead(m + p.v * 0.35) - p.lat - p.latV * 0.35; return Math.abs(e) > 0.45 ? Math.sign(e) : 0; }), `${v} m/s, joining at ${join}`).toBe(true);
      // Leaning on the edge of the piste, or crossing the tracks, is not enough.
      for (const from of [-100, -60, -30, 0, 20]) expect(go(v, (p, m) => (m > from ? r.side : middle(p))), `${v} m/s, holding the key from ${from}`).toBe(false);
      expect(go(v, middle)).toBe(false);
    }
  });
  it('has snowmen on both', () => {
    for (const r of track.sides) expect(new SledPhysics(track, 5).snowmen.filter((m) => m.line === r).length).toBeGreaterThan(9);
  });
});
