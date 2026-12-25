import * as THREE from 'three';
import { expect, it } from 'vitest';
import { CLOTH } from '../src/config';
import { LightRope, ScarfTail } from '../src/physics/Cloth';

// Anchors reach full speed in one second, brisker than the sled ever manages.
const O = new THREE.Vector3(), BACK = new THREE.Vector3(0, 0, 1);
const rope = () => new LightRope(27, 4.7, -1, [0xff0000, 0x00ff00], new THREE.MeshBasicMaterial(), new THREE.Texture(), (_x, z) => z * 0.06);
const tail = (r: LightRope) => { const p = r.sim.p; return new THREE.Vector3(p[78], p[79], p[80]); };
const stretch = (r: LightRope) => { const p = r.sim.p; let n = 0; for (let i = 3; i < p.length; i += 3) n += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); return n / r.length; };

it('light strings rest where they are laid, trail at speed and keep their length', () => {
  const r = rope(), at = new THREE.Vector3(0, 0.8, 0);
  r.aim(at, O, BACK); const start = tail(r);
  for (let i = 0; i < 600; i++) { r.aim(at, O, BACK); r.step(1, i * CLOTH.dt, 0); }
  expect(tail(r).distanceTo(start)).toBeLessThan(0.6);
  const vel = new THREE.Vector3();
  for (let i = 0; i < 1200; i++) { vel.set(0, -1.2, -20).multiplyScalar(Math.min(1, i / 120)); at.addScaledVector(vel, CLOTH.dt); at.x = Math.sin(i * 0.012) * 2; r.aim(at, vel, BACK); r.step(1, i * CLOTH.dt, 20); expect(stretch(r)).toBeLessThan(1.12); }
  expect(tail(r).z - at.z).toBeGreaterThan(3);
  expect([...r.sim.p].every(Number.isFinite)).toBe(true);
});

it('scarves hang when parked and stream back at speed, without tearing', () => {
  const s = new ScarfTail(new THREE.Texture(), 15, 0.98, 0.135, new THREE.Vector3()), m = new THREE.Matrix4(), pos = new THREE.Vector3(0, 1.4, 0);
  const end = () => new THREE.Vector3(s.sim.p[43 * 3], s.sim.p[43 * 3 + 1], s.sim.p[43 * 3 + 2]).sub(pos);
  for (let i = 0; i < 900; i++) { s.aim(m.makeTranslation(pos), O); s.step(1, i * CLOTH.dt, 0, [], -9); }
  expect(end().y).toBeLessThan(-0.7);
  const vel = new THREE.Vector3();
  for (let i = 0; i < 900; i++) { vel.set(0, 0, -20 * Math.min(1, i / 120)); pos.addScaledVector(vel, CLOTH.dt); s.aim(m.makeTranslation(pos), vel); s.step(1, i * CLOTH.dt, 20, [], -9); expect(end().length()).toBeLessThan(1.25); }
  expect(end().z).toBeGreaterThan(0.6);
});

it('light strings behave the same at any frame rate, steady or stuttering', () => {
  for (const frame of [() => 1 / 144, () => 1 / 90, () => 1 / 60, () => 1 / 20, (i: number) => (i % 7 ? 1 / 90 : 1 / 24)]) {
    const r = rope(), at = new THREE.Vector3(0, 0.8, 0), vel = new THREE.Vector3(); r.aim(at, O, BACK);
    for (let i = 0, time = 0; time < 12; i++) {
      const dt = frame(i), n = Math.max(1, Math.round(dt / CLOTH.dt)); time += dt;
      vel.set(0, -1.2, -20).multiplyScalar(Math.min(1, time)); at.addScaledVector(vel, dt); at.x = Math.sin(time * 1.44) * 2;
      r.aim(at, vel, BACK); for (let k = 1; k <= n; k++) r.step(k / n, time, 20, dt / n);
      const p = r.sim.p; let top = 0; for (let k = 0; k < p.length; k += 3) top = Math.max(top, p[k + 1] - p[k + 2] * 0.06);
      expect(top).toBeLessThan(1.1); if (time > 1.5) expect(tail(r).z - at.z).toBeGreaterThan(3);
    }
  }
});
