import { expect, test } from 'vitest';
import { face } from '../src/track/Carvings';
import { SCENES } from '../src/track/petroglyphs';
import { NOOK } from '../src/track/SideRoute';
import { Track } from '../src/track/TrackSpline';

const track = new Track(), gully = track.sides.find((r) => r.kind === 'gully')!;

test('every scene has a nook in the narrows, clear of the next', () => {
  expect(gully.nooks).toHaveLength(Object.keys(SCENES).length); expect(new Set(gully.nooks.map((n) => n.scene)).size).toBe(NOOK.count);
  for (const n of gully.nooks) for (const d of [-0.5, 0, 0.5]) expect(gully.halfWidth(n.s + d * NOOK.long)).toBeLessThan(3.2);
  for (let i = 1; i < gully.nooks.length; i++) expect(gully.nooks[i].s - gully.nooks[i - 1].s).toBeGreaterThan(NOOK.long + 8);
});
test('carvings stand proud of the rock behind and never in the way of the sled', () => {
  for (const n of gully.nooks) {
    let buried = 0, seen = 0;
    for (const [s, out, up, rim] of face(gully, n)) {
      expect(out).toBeGreaterThan(0.25); if (rim > 0.1) continue;
      const w = gully.toWorld(s, n.side * (gully.halfWidth(s) + out), 0); seen++; if (track.terrain(w.x, w.z).y > gully.centre(s).y + up) buried++;
    }
    expect(seen).toBeGreaterThan(300); expect(buried / seen).toBeLessThan(0.06);
  }
});
