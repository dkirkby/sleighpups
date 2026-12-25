import { expect, it } from 'vitest';
import { SledPhysics } from '../src/physics/SledPhysics';
import { Track } from '../src/track/TrackSpline';

it('keeps a sled that is held hard against the fence low and inside it', () => {
  const track = new Track(); track.sides.length = 0; // or it would turn off down one of the hidden routes
  for (const steer of [-1, 1]) {
    const p = new SledPhysics(track); p.launch();
    let high = 0, out = 0;
    while (!p.finished && p.time < 400) {
      p.step({ steer, boost: true });
      p.events = [];
      const h = p.y - track.surface(p.s, p.lat);
      if (Math.abs(p.lat) > 5.5 && h > high) high = h;
      out = Math.max(out, Math.abs(p.lat));
    }
    expect(p.finished).toBe(true); expect(out).toBeLessThanOrEqual(7.3); expect(high).toBeLessThan(1.2);
  }
});
