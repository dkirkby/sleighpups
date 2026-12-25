import { beforeEach, expect, test } from 'vitest';
import { THUMB, Thumbs } from '../src/ui/Thumbs';

const W = 390, LATER = THUMB.pause + 1;
let t: Thumbs;
beforeEach(() => { t = new Thumbs(); });

test('a drag leans in proportion, from wherever the thumb lands', () => {
  for (const x of [120, 195, 300]) for (const way of [-1, 1]) {
    t.press(1, x, W, 0); expect(t.steer(10)).toBe(0);
    t.move(1, x + way * THUMB.reach / 2, 50); expect(t.steer(50)).toBeCloseTo(way / 2);
    t.move(1, x + way * THUMB.reach, 90); expect(t.steer(90)).toBeCloseTo(way);
    t.move(1, x, 120); expect(t.steer(5000)).toBeCloseTo(0); // back at the centre it runs straight, and never turns into a hold
    t.lift(1); expect(t.steer(5001)).toBe(0);
  }
});
test('dragging left on the right half goes left, even after a pause', () => {
  t.press(1, 300, W, 0); t.move(1, 270, LATER); expect(t.steer(LATER)).toBeCloseTo(-0.5);
});
test('past a full lean the centre follows, so turning back answers at once', () => {
  t.press(1, 100, W, 0); t.move(1, 300, 100); expect(t.steer(100)).toBe(1);
  t.move(1, 300 - THUMB.reach / 2, 150); expect(t.steer(150)).toBeCloseTo(0.5);
  t.move(1, 300 - THUMB.reach * 2, 200); expect(t.steer(200)).toBeCloseTo(-1);
});
test('holding still leans towards that side after a short pause, through a wobble', () => {
  for (const [x, way] of [[80, -1], [310, 1]]) {
    t.press(1, x, W, 0); expect(t.steer(THUMB.pause - 1)).toBe(0); expect(t.steer(LATER)).toBe(way);
    t.move(1, x - way * (THUMB.grip - 1), LATER + 50); expect(t.steer(LATER + 50)).toBe(way);
    t.move(1, x + way * (THUMB.grip + 1), LATER + 90); expect(t.steer(LATER + 90)).toBeCloseTo(way);
    t.lift(1);
  }
});
test('a thumb beside the edge can still reach a full lean', () => {
  t.press(1, 30, W, 0); t.move(1, 2, 50); expect(t.steer(50)).toBeCloseTo(-1);
  t.clear(); t.press(1, W - 30, W, 0); t.move(1, W - 2, 50); expect(t.steer(50)).toBeCloseTo(1);
});
test('a resting thumb does not fight a dragging one; two held sides cancel', () => {
  t.press(1, 60, W, 0); t.press(2, 300, W, 0); expect(t.steer(LATER)).toBe(0);
  t.move(2, 330, LATER); expect(t.steer(LATER)).toBeGreaterThan(0.4);
  t.lift(2); expect(t.steer(LATER)).toBe(-1); t.clear(); expect(t.steer(LATER)).toBe(0);
  t.move(9, 200, LATER); expect(t.steer(LATER)).toBe(0); // a mouse moving with no button down
});
