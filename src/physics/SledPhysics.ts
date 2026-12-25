import { CHALLENGE, PHYS, RAMPS, TRACK } from '../config';
import type { Track } from '../track/TrackSpline';
import { clamp, damp, mulberry32, Spring } from '../utils';
import { BALLS } from './SnowBreak';

export type SledEvent =
  | { type: 'land'; impact: number; crooked: boolean; air: number }
  | { type: 'jump' }
  | { type: 'bump'; impact: number }
  | { type: 'wall'; side: number; impact: number }
  | { type: 'arch'; index: number; hit: boolean }
  | { type: 'gate'; index: number; hit: boolean; cane: number }
  /** `bite` is 1 for a square hit falling to 0 for the lightest graze; `side` is where the snowman was, +1 right. */
  | { type: 'snowman'; index: number; speed: number; bite: number; side: number }
  /** Passed close enough to catch an arm. */
  | { type: 'brush'; index: number; side: number }
  | { type: 'boost' }
  | { type: 'wobble' }
  | { type: 'finish' };

/** `turn` is how far it faces away from straight uphill. */
export interface Snowman { s: number; lat: number; turn: number; down: boolean; brushed?: boolean }
/** Half the sled's width, and how far its prow and tail reach. */
const BEAM = 0.56, PROW = 1.8, TAIL = 1.75;
export interface SledInput { steer: number; boost: boolean }

/** Deterministic toboggan solver in the track frame, stepped at a fixed rate. */
export class SledPhysics {
  s = 0; lat = 0; v = 0; latV = 0;
  y = 0; vy = 0;
  latAcc = 0; vertAcc = 0; fwdAcc = 0;
  grounded = true; airTime = 0;
  lean = 0; stability = 100; boost = 0; boostT = 0; wobbleT = 0;
  time = 0; lights = 0; finished = false; topSpeed = 0; bigAir = 0;
  yaw = 0;
  readonly pitch = new Spring(190, 0.55);
  readonly roll = new Spring(170, 0.5);
  /** Runner suspension: how far the bed is squashed down onto the runners. */
  readonly squash = new Spring(260, 0.3);
  events: SledEvent[] = [];
  snowmen: Snowman[] = [];
  /** Snow piled against the prow: seconds of braking left, and how hard. */
  private ploughT = 0; private plough = 0;
  private nextArch = 0;
  private nextGate = 0;
  private prevH = 0;

  constructor(readonly track: Track, seed = 1) { this.deal(seed); this.reset(); }

  /** Scatter snowmen afresh. Most crowd the racing line; some stand right on it, but only
   * where there is time to swerve and get back for the next arch. None are near a ramp. */
  deal(seed: number) {
    const rnd = mulberry32(seed), t = this.track, marks = [...t.arches, ...t.gates]; this.snowmen = [];
    const clearOf = (s: number) => { // the next spot clear of ramps, arches and gates
      for (let moved = true; moved;) {
        moved = false; const ramp = RAMPS.find((r) => s > r.s - 32 && s < r.s + r.len + 26); if (ramp) { s = ramp.s + ramp.len + 26; moved = true; }
        while (marks.some((m) => Math.abs(m.s - s) < 5)) { s += 1; moved = true; }
      }
      return s;
    };
    for (let next = 125 + rnd() * 30; next < TRACK.length - 90; next += CHALLENGE.snowmanGap * (0.6 + rnd() * 0.8)) {
      const first = rnd() < 0.5 ? -1 : 1, turn = (rnd() - 0.5) * 0.9, block = rnd() < CHALLENGE.snowmanBlock, off = CHALLENGE.snowmanClear + 0.1 + rnd() ** 1.8 * 0.9, shift = first * rnd() * 0.7;
      // The line weaves, so not every spot will do: walk on a little until one does.
      search: for (let s = clearOf(next); s < next + 60 && s < TRACK.length - 60; s = clearOf(s + 2)) {
        const line = t.idealLat(s);
        if (block && Math.abs(line) < 4.5 && marks.every((m) => Math.abs(m.s - s) > 12)) { this.snowmen.push({ s, lat: line + shift, turn, down: false }); next = s; break; }
        for (const side of [first, -first]) {
          const lat = line + side * off; if (Math.abs(lat) > 5.7) continue;
          let clear = 99; for (let d = -5; d <= 5; d++) clear = Math.min(clear, Math.abs(t.idealLat(s + d) - lat)); if (clear < CHALLENGE.snowmanClear - 0.08) continue;
          this.snowmen.push({ s, lat, turn, down: false }); next = s; break search;
        }
      }
    }
  }

  reset() {
    this.s = 0; this.lat = 0; this.v = 0; this.latV = 0;
    this.y = this.prevH = this.track.surface(0, 0); this.vy = 0;
    this.latAcc = this.vertAcc = this.fwdAcc = 0;
    this.grounded = true; this.airTime = 0;
    this.lean = 0; this.stability = 100; this.boost = 0; this.boostT = 0; this.wobbleT = 0;
    this.time = 0; this.lights = 0; this.finished = false; this.topSpeed = 0; this.bigAir = 0;
    this.ploughT = 0; for (const m of this.snowmen) m.down = m.brushed = false;
    this.yaw = 0; this.nextArch = 0; this.nextGate = 0; this.events = [];
    this.pitch.reset(-Math.atan(this.track.slope(0))); this.roll.reset(); this.squash.reset();
  }

  /** Jump to a point on the run (debug and tests). */
  placeAt(s: number, v = 19) {
    this.reset();
    this.s = s; this.v = v; this.lat = this.track.idealLat(s);
    this.y = this.prevH = this.track.surface(s, this.lat);
    this.vy = -this.track.slope(s) * v;
    this.nextArch = this.track.arches.filter((a) => a.s < s).length;
    this.nextGate = this.track.gates.filter((g) => g.s < s).length;
  }

  launch() { this.v = PHYS.startSpeed; }

  step(input: SledInput) {
    const dt = PHYS.dt, t = this.track;
    const racing = !this.finished;
    if (racing) this.time += dt;

    // --- Lean: the dogs' weight shift. Whipping side to side costs stability.
    const steerIn = racing ? clamp(input.steer, -1, 1) : clamp(-this.lat * 0.3 - this.latV * 0.3, -1, 1);
    const leanWas = this.lean;
    this.lean = damp(this.lean, steerIn, PHYS.leanRate, dt);
    const whip = Math.abs(this.lean - leanWas) / dt;
    if (whip > 5) this.stability -= (whip - 5) * CHALLENGE.whipCost * dt;

    if (racing && input.boost && this.boost >= 100) {
      this.boost = 0; this.boostT = PHYS.boostTime;
      this.events.push({ type: 'boost' });
    }

    // --- Along the track.
    const slope = t.slope(this.s), curv = t.curvature(this.s);
    // Ease the gradient toward its mean so the top is not frantic and the bottom not sluggish.
    const eff = racing ? 0.6 * slope + 0.4 * 0.13 : 0;
    const vWas = this.v;
    let a = PHYS.slopeGravity * eff - PHYS.drag * this.v * this.v;
    if (this.grounded) a -= PHYS.slopeGravity * PHYS.friction + Math.abs(this.lean) * 0.45;
    if (this.boostT > 0) {
      this.boostT -= dt;
      a += PHYS.boostAccel * clamp((PHYS.boostTopSpeed - this.v) / 8, 0, 1);
    }
    if (this.wobbleT > 0) a -= this.v * 0.3;
    if (this.ploughT > 0) { this.ploughT -= dt; a -= this.plough; }
    if (!racing) {
      const left = Math.max(0.5, TRACK.length + 52 - this.s);
      a = -(this.v * this.v) / (2 * left);
    }
    this.v = Math.max(racing ? 3 : 0, this.v + a * dt);
    if (!racing && this.v < 0.25) this.v = 0;
    this.fwdAcc = (this.v - vWas) / dt;
    this.topSpeed = Math.max(this.topSpeed, this.v);
    const sWas = this.s;
    this.s += (this.v / Math.max(0.6, 1 - curv * this.lat)) * dt;

    // --- Across the track.
    const latVWas = this.latV;
    const e = 0.3;
    const cross = (t.surface(this.s, this.lat + e) - t.rampHeight(this.s, this.lat + e)
      - t.surface(this.s, this.lat - e) + t.rampHeight(this.s, this.lat - e)) / (2 * e);
    const authority = this.wobbleT > 0 ? 0.35 : 1;
    let la = -curv * this.v * this.v * PHYS.centrifugal;
    if (this.grounded) {
      la += this.lean * PHYS.steer * authority - PHYS.slopeGravity * cross * 0.85 - this.latV * PHYS.latDamp;
    } else {
      la = la * 0.35 + this.lean * PHYS.steer * 0.3 - this.latV * 0.5;
    }
    this.latV += la * dt;
    this.lat += this.latV * dt;
    if (Math.abs(this.lat) > TRACK.halfWidth) {
      const side = Math.sign(this.lat), impact = Math.max(0, this.latV * side);
      this.lat = side * TRACK.halfWidth;
      if (impact > 0) this.latV = -side * Math.max(impact * 0.45, 0.6);
      if (impact > 1.2) {
        this.v *= 1 - Math.min(0.16, impact * 0.025);
        this.stability -= impact * CHALLENGE.wallCost;
        this.events.push({ type: 'wall', side, impact });
      }
    }
    this.latAcc = (this.latV - latVWas) / dt;

    // --- Vertical: free flight unless the snow pushes back.
    const h = t.surface(this.s, this.lat);
    const groundV = clamp((h - this.prevH) / dt, -14, 8);
    this.prevH = h;
    const vyWas = this.vy;
    this.vy -= PHYS.gravity * dt;
    this.y += this.vy * dt;
    if (this.y <= h) {
      const impact = groundV - this.vy;
      this.y = h;
      this.vy = groundV;
      if (!this.grounded || impact > 1.1) {
        this.squash.v -= Math.min(impact, 7) * 0.5;
        if (this.airTime > 0.28) {
          const slip = Math.abs(this.latV) / 5 + Math.abs(this.lean) * 0.45;
          const crooked = slip > CHALLENGE.crookedSlip && impact > 2;
          if (crooked) this.stability -= CHALLENGE.landCost + impact * 3;
          this.bigAir = Math.max(this.bigAir, this.airTime);
          this.events.push({ type: 'land', impact, crooked, air: this.airTime });
        } else if (impact > 1.1) {
          this.events.push({ type: 'bump', impact });
        }
      }
      this.grounded = true; this.airTime = 0;
    } else {
      // Skimming a few cm over a dip still counts as riding.
      if (this.y - h > 0.06) {
        this.grounded = false;
        this.airTime += dt;
      }
      if (RAMPS.some((r) => sWas < r.s + r.len && this.s >= r.s + r.len) && this.y - h > 0.35) this.events.push({ type: 'jump' });
    }
    this.vertAcc = (this.vy - vyWas) / dt;

    // --- Stability never ends the run: it spends itself on a silly wobble.
    if (this.wobbleT > 0) {
      this.wobbleT -= dt;
      this.stability = Math.min(100, this.stability + 40 * dt);
    } else {
      this.stability = Math.min(100, this.stability + PHYS.stabilityRegen * dt);
      if (this.stability <= 0) {
        this.stability = 5; this.wobbleT = 1.5;
        this.events.push({ type: 'wobble' });
      }
    }
    this.stability = Math.max(0, this.stability);

    this.updateAttitude(cross, dt);
    if (racing) this.checkObjectives();
  }

  private updateAttitude(cross: number, dt: number) {
    const t = this.track;
    const wob = this.wobbleT > 0 ? Math.sin(this.wobbleT * 17) * Math.min(1, this.wobbleT) : 0;
    this.yaw = damp(this.yaw, Math.atan2(this.latV, Math.max(this.v, 6)) * 1.15 + this.lean * 0.1 + wob * 0.3, 11, dt);
    let pitch: number, roll: number;
    if (this.grounded) {
      // Sample the runners' footprint so the sled rides over bumps rather than hinging on its centre.
      const f = t.surface(this.s + 1.3, this.lat), b = t.surface(this.s - 1.3, this.lat);
      const onRamp = t.rampHeight(this.s, this.lat) > 0;
      pitch = onRamp ? Math.atan((t.surface(this.s, this.lat) - t.surface(this.s - 1, this.lat)) / 1) : Math.atan((f - b) / 2.6);
      roll = Math.atan(cross);
    } else {
      pitch = Math.atan2(this.vy, Math.max(this.v, 5)) * 0.75;
      roll = 0;
    }
    this.pitch.step(pitch, dt);
    this.roll.step(roll - this.lean * 0.13 + wob * 0.24, dt);
    this.squash.step(0, dt);
    this.squash.clamp(-0.1, 0.08, 0.2);
  }

  private checkObjectives() {
    const { arches, gates } = this.track;
    for (const [index, m] of this.snowmen.entries()) {
      const ds = m.s - this.s, dl = m.lat - this.lat; if (m.down || Math.abs(ds) > 3 || Math.abs(dl) > 3) continue;
      // Where the snowman is as seen from the sled, which may be sliding a little sideways.
      const c = Math.cos(this.yaw), n = Math.sin(this.yaw), fwd = ds * c + dl * n, right = dl * c - ds * n, side = Math.sign(right) || 1;
      const gap = Math.hypot(Math.max(0, fwd - PROW, -TAIL - fwd), Math.max(0, Math.abs(right) - BEAM));
      const reach = snowmanReach(this.y - this.track.surface(this.s, this.lat)); if (!reach) continue;
      if (gap > reach) {
        if (!m.brushed && gap < reach + 0.4 && fwd < PROW - 0.4) { m.brushed = true; this.events.push({ type: 'brush', index, side }); }
        continue;
      }
      const bite = clamp((BEAM + reach - Math.abs(right)) / (reach * 0.95), 0, 1), force = 0.3 + 0.7 * bite;
      m.down = true; this.ploughT = 0.2; this.plough = (this.v * CHALLENGE.snowmanDrag * force * clamp((this.v - 5) / 4, 0, 1)) / 0.2; this.stability -= CHALLENGE.snowmanCost * force;
      // An off-centre blow shoves the sled away; a square one just slows it.
      this.latV -= side * CHALLENGE.snowmanKick * Math.sqrt(1 - bite) * force; this.roll.v += side * 1.6 * (1 - bite);
      this.events.push({ type: 'snowman', index, speed: this.v, bite, side });
    }
    while (this.nextArch < arches.length && this.s >= arches[this.nextArch].s) {
      const index = this.nextArch++;
      const hit = Math.abs(this.lat - arches[index].lat) < CHALLENGE.archHit;
      if (hit) { this.lights++; this.boost = Math.min(100, this.boost + PHYS.boostPerArch); }
      this.events.push({ type: 'arch', index, hit });
    }
    while (this.nextGate < gates.length && this.s >= gates[this.nextGate].s) {
      const index = this.nextGate++, g = gates[index];
      const d = this.lat - g.lat;
      const hit = Math.abs(d) < g.gap / 2 - 0.35;
      const cane = !hit && Math.abs(d) < g.gap / 2 + 0.75 ? Math.sign(d) : 0;
      if (hit) this.boost = Math.min(100, this.boost + PHYS.boostPerGate);
      if (cane) { this.stability -= CHALLENGE.caneCost; this.v *= 0.97; }
      this.events.push({ type: 'gate', index, hit, cane });
    }
    if (this.s >= TRACK.length) { this.finished = true; this.boostT = 0; this.events.push({ type: 'finish' }); }
  }
}

/** How wide a snowman is to a sled `h` metres off the snow: less as it climbs, nothing once it clears the head. */
export function snowmanReach(h: number) {
  let r = 0; for (const b of BALLS) { const up = h - b.y; if (up < b.r) r = Math.max(r, up <= 0 ? b.r : Math.sqrt(b.r * b.r - up * up)); } return r;
}

/** Where to aim so as to pass any snowman just ahead, keeping to whichever side is nearer `want`. */
export function dodge(p: SledPhysics, want: number, look = 1.15, room = 1.55) {
  for (const m of p.snowmen) {
    if (m.down || m.s < p.s - 1.5 || m.s > p.s + p.v * look || Math.abs(m.lat - want) >= room) continue;
    let side = want >= m.lat ? 1 : -1; if (Math.abs(m.lat + side * room) > TRACK.halfWidth - 0.6) side = -side; return m.lat + side * room;
  }
  return want;
}

/** Follows the racing line. Used by tests and the ?auto demo mode. */
export function autopilot(p: SledPhysics): SledInput {
  const ahead = p.s + p.v * 0.55;
  const want = dodge(p, p.track.idealLat(ahead));
  const hold = (p.track.curvature(ahead) * p.v * p.v * 0.45) / PHYS.steer;
  return { steer: clamp((want - p.lat) * 0.55 - p.latV * 0.16 + hold, -1, 1), boost: true };
}
