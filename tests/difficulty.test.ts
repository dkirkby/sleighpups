import { expect, it } from 'vitest';
import { Track } from '../src/track/TrackSpline';
import { average } from './human';

/**
 * Pins the balance of the course against a simulated casual player (40 runs).
 * Earlier, easier versions of the course measured 3.5 and then 6.7 misses out of 63.
 */
it('challenges a casual player without beating them', () => {
  const a = average(new Track());
  console.log(JSON.stringify(Object.fromEntries(Object.entries(a).map(([k, v]) => [k, +v.toFixed(2)]))));
  expect(a.missed).toBeGreaterThan(8);
  expect(a.missed).toBeLessThan(a.targets * 0.25);
  expect(a.snowmen).toBeGreaterThan(7); expect(a.snowmen).toBeLessThan(15); // of about 38
  expect(a.wobbles).toBeLessThan(2);
  expect(a.strayed).toBe(0); // the hidden routes have to be looked for
});
