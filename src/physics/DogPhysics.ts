import { PHYS } from '../config';
import { clamp, damp, Spring } from '../utils';
import type { SledPhysics } from './SledPhysics';

/** One passenger: springs that tie a dog loosely to its seat on the sled. */
export class DogBody {
  readonly up: Spring;
  readonly side: Spring;
  readonly roll: Spring;
  readonly pitch: Spring;
  readonly headPitch = new Spring(110, 0.32);
  readonly headRoll = new Spring(80, 0.35);
  readonly earL = new Spring(75, 0.2);
  readonly earR = new Spring(68, 0.2);
  readonly tail = new Spring(60, 0.25);
  lean = 0;
  wagPhase = 0;
  excite = 0;
  private prevSeatV = 0;
  private prevUpV = 0;

  /** `loose` runs 0 (front, tightest) to 1 (rear, swings widest). `seatZ` is the lever arm for sled pitch. */
  constructor(readonly loose: number, readonly seatZ: number) {
    this.up = new Spring(95 - 42 * loose, 0.2);
    this.side = new Spring(95 - 45 * loose, 0.34 - 0.1 * loose);
    this.roll = new Spring(105 - 55 * loose, 0.32 - 0.08 * loose);
    this.pitch = new Spring(90 - 30 * loose, 0.3);
  }

  reset() {
    for (const s of [this.up, this.side, this.roll, this.pitch, this.headPitch, this.headRoll, this.earL, this.earR, this.tail]) s.reset();
    this.lean = 0; this.prevSeatV = 0; this.prevUpV = 0; this.excite = 0;
  }

  step(sled: SledPhysics, dt: number) {
    const k = this.loose;
    // Vertical acceleration of this seat: sled heave plus pitch rate times lever arm.
    const seatV = sled.vy - sled.pitch.v * this.seatZ + sled.squash.v;
    const acc = clamp((seatV - this.prevSeatV) / dt, -75, 75);
    this.prevSeatV = seatV;
    this.up.step(0, dt, -acc * 0.85);
    this.up.clamp(-0.065, 0.36, 0.42);

    this.lean = damp(this.lean, sled.lean, 9 - 5 * k, dt);
    this.side.step(this.lean * (0.075 + 0.05 * k), dt, -clamp(sled.latAcc, -14, 14) * (0.12 + 0.1 * k));
    this.side.clamp(-0.16, 0.16, 0.3);
    const wob = sled.wobbleT > 0 ? Math.sin(sled.wobbleT * 15 + k * 2.4) * 0.22 : 0;
    this.roll.step(-this.lean * (0.27 + 0.17 * k) + wob, dt, clamp(sled.latAcc, -12, 12) * 0.35);
    this.roll.clamp(-0.6, 0.6, 0.2);
    this.pitch.step(clamp(sled.fwdAcc, -8, 9) * 0.018 + this.up.x * 0.35, dt, -clamp(acc, -40, 40) * 0.05);
    this.pitch.clamp(-0.24, 0.26, 0.2);

    // Loose parts chase the body with a lag.
    const upAcc = clamp((this.up.v - this.prevUpV) / dt + acc, -70, 70);
    this.prevUpV = this.up.v;
    const wind = clamp(sled.v / 30, 0, 1.1);
    this.headPitch.step(-this.pitch.x * 0.7, dt, -upAcc * 0.32);
    this.headPitch.clamp(-0.45, 0.4, 0.2);
    this.headRoll.step(-this.roll.x * 0.55, dt);
    const fall = -clamp(this.up.v + sled.vy * 0.25, -4, 4);
    const flutter = Math.sin(this.wagPhase * 1.7 + k * 3) * 0.1 * wind;
    const lift = 0.15 + wind * 0.55;
    this.earL.step(lift + fall * 0.2 + this.roll.x * 0.8 + flutter, dt, -upAcc * 0.5);
    this.earR.step(lift + fall * 0.2 - this.roll.x * 0.8 - flutter, dt, -upAcc * 0.5);
    this.earL.clamp(-0.12, 1.75, 0.3);
    this.earR.clamp(-0.12, 1.75, 0.3);

    this.excite = Math.max(0, this.excite - dt * 0.8);
    this.wagPhase += dt * (8 + 13 * this.excite + 3 * k);
    this.tail.step(Math.sin(this.wagPhase) * (0.32 + 0.4 * this.excite), dt, 0);
  }
}

export class DogPack {
  readonly dogs = [new DogBody(0, -0.7), new DogBody(0.5, 0.3), new DogBody(1, 1.35)];
  reset() { this.dogs.forEach((d) => d.reset()); }
  step(sled: SledPhysics) { for (const d of this.dogs) d.step(sled, PHYS.dt); }
  /** A blow of `force` (0 to 1) from `side` (-1 left, 1 right, 0 ahead): they start, heads duck and ears fly. */
  flinch(force: number, side: number) { for (const d of this.dogs) { d.up.v += 1.1 * force; d.headPitch.v -= 5 * force; d.headRoll.v -= side * 4 * force; d.roll.v -= side * 2.2 * force; d.earL.v += 9 * force; d.earR.v += 9 * force; } }
  excite(amount: number) { for (const d of this.dogs) d.excite = Math.min(1.4, d.excite + amount); }
}
