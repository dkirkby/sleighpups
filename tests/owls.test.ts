import { expect, it } from 'vitest';
import { soar, SWOOPS, swoop, swoopTime } from '../src/entities/owlPaths';

it('brings owls close to the sled but never into the dogs, the camera or the arches', () => {
  for (const kind of Object.keys(SWOOPS)) for (const side of [-1, 1]) {
    let dogs = 99, cam = 99;
    for (let t = 0; t <= swoopTime(kind); t += 0.02) {
      const o = swoop(kind, side, t);
      // The dogs are a row about 3 m long with heads near 1.7 m; the chase camera is up behind the left shoulder.
      dogs = Math.min(dogs, Math.hypot(Math.max(0, Math.abs(o.ahead) - 1.5), o.right, o.up - 1.7));
      cam = Math.min(cam, Math.hypot(o.ahead + 5.3, o.right + 3.1, o.up - 3));
      expect(o.up).toBeGreaterThan(3.7); // arches top out at 3.2 m
      const n = swoop(kind, side, t + 0.02); expect(Math.hypot(n.ahead - o.ahead, n.right - o.right, n.up - o.up) / 0.02).toBeLessThan(34);
    }
    console.log(kind, side, 'dogs', dogs.toFixed(1), 'camera', cam.toFixed(1));
    expect(dogs).toBeGreaterThan(3); expect(dogs).toBeLessThan(12); expect(cam).toBeGreaterThan(3);
  }
  for (let i = 0; i < 3; i++) for (let t = 0; t < 200; t += 0.5) expect(soar(i, t).up).toBeGreaterThan(17);
});
