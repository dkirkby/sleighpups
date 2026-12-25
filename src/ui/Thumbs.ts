import { clamp } from '../utils';

/** Touch steering, in CSS pixels and milliseconds. */
export const THUMB = {
  reach: 60, // slide this far from the centre for a full lean
  edge: 24, // the least reach there can be, for a thumb that lands beside the edge of the screen
  slop: 6, // a smaller slide than this is only a wobble
  pause: 180, // a thumb still for this long is holding, not about to drag
  grip: 16, // once it is holding, it takes a firmer slide to turn it into a drag
};

/** `centre` is where the sled runs straight; `side` is the half of the screen it landed on; `left` and `right` are the reach each way. */
interface Thumb { x: number; centre: number; at: number; side: -1 | 1; left: number; right: number; dragging: boolean }

/**
 * Drag to steer: wherever a thumb lands is the centre, and sliding off it leans in proportion. Slide past a full lean
 * and the centre follows, so turning back answers at once. A thumb held still leans fully towards its side of the screen.
 */
export class Thumbs {
  private down = new Map<number, Thumb>();

  press(id: number, x: number, width: number, now: number) {
    const room = (r: number) => clamp(r - 4, THUMB.edge, THUMB.reach);
    this.down.set(id, { x, centre: x, at: now, side: x < width / 2 ? -1 : 1, left: room(x), right: room(width - x), dragging: false });
  }
  move(id: number, x: number, now: number) {
    const t = this.down.get(id); if (!t) return;
    t.x = x;
    if (!t.dragging) {
      const held = now - t.at >= THUMB.pause, d = x - t.centre;
      if (Math.abs(d) < (held ? THUMB.grip : THUMB.slop)) return;
      t.dragging = true;
      if (held && d * t.side > 0) t.centre = t.side > 0 ? x - t.right : x + t.left; // sliding further the way it already leans: don't let go
    }
    t.centre = clamp(t.centre, x - t.right, x + t.left);
  }
  lift(id: number) { this.down.delete(id); }
  clear() { this.down.clear(); }

  /** -1 full left to 1 full right. While any thumb is dragging, one that only rests on the glass is ignored. */
  steer(now: number) {
    let drag = 0, hold = 0, dragging = false;
    for (const t of this.down.values()) {
      if (t.dragging) { const d = t.x - t.centre; dragging = true; drag += d / (d < 0 ? t.left : t.right); }
      else if (now - t.at >= THUMB.pause) hold += t.side;
    }
    return clamp(dragging ? drag : hold, -1, 1);
  }
}
