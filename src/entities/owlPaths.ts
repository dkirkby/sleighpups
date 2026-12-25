import { clamp } from '../utils';

/** Position relative to the sled: metres ahead, metres right, metres above the snow. */
export interface Rel { ahead: number; right: number; up: number }
type Knot = [t: number, ahead: number, right: number, up: number];

/**
 * Flight plans, written for an owl on the right; mirrored for the left.
 * All of them come in from high ahead or behind, pass at a friendly distance, then climb away.
 * tests/owls.test.ts holds them clear of the dogs, the camera and the arches.
 */
export const SWOOPS: Record<string, Knot[]> = {
  // Dives in beside the sled and glides along with the pups for a while.
  escort: [[0, 62, 27, 21], [1.5, 38, 16, 14], [2.6, 19, 7.5, 6.6], [3.6, 7.5, 4.3, 4.3], [4.8, 4, 3.7, 4], [6.2, 6, 4.1, 4.3], [7.2, 16, 9, 8], [8.3, 36, 19, 16], [9.4, 62, 28, 22]],
  // Sweeps across the run well ahead, right to left.
  cross: [[0, 60, 30, 21], [1.5, 34, 15, 13], [2.6, 17, 6, 5.8], [3.5, 12.5, 0, 4.8], [4.5, 17, -6.5, 6.6], [5.8, 34, -16, 14], [7.2, 60, -28, 21]],
  // Appears from behind, low over everyone's heads, and leads the way.
  overhead: [[0, -34, 9, 16], [1.4, -14, 4.6, 9], [2.3, -2, 3, 6.4], [3.2, 6, 2.2, 5], [4.5, 11, 0.5, 4.8], [5.8, 24, -5, 8], [7.4, 58, -22, 21]],
};
export const swoopTime = (k: string) => SWOOPS[k][SWOOPS[k].length - 1][0];

export function swoop(kind: string, side: number, t: number): Rel {
  const K = SWOOPS[kind], T = clamp(t, 0, swoopTime(kind));
  let i = 0; while (i < K.length - 2 && T > K[i + 1][0]) i++;
  const a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], d = K[Math.min(K.length - 1, i + 2)], h = c[0] - b[0], u = (T - b[0]) / h;
  const f = (k: 1 | 2 | 3) => {
    const m0 = i ? ((c[k] - a[k]) / (c[0] - a[0])) * h : (c[k] - b[k]), m1 = i < K.length - 2 ? ((d[k] - b[k]) / (d[0] - b[0])) * h : (c[k] - b[k]);
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * c[k] + (u3 - u2) * m1;
  };
  return { ahead: f(1), right: f(2) * side, up: f(3) };
}

/** Lazy circles over the valley between visits. */
export function soar(index: number, t: number): Rel {
  const a = t * (0.3 + index * 0.05) * (index % 2 ? -1 : 1) + index * 2.4;
  return { ahead: 58 + index * 16 + Math.cos(a) * 20, right: Math.sin(a) * 25, up: 21 + index * 2.5 + Math.sin(a * 0.7) * 2 };
}
