/** All tunables live here. Units are metres, seconds, radians unless noted. */
export const TRACK = {
  length: 2200,
  halfWidth: 7.3,      // sled centre can never go past this
  fenceLat: 8.9,
  arches: 45,
};

export const PHYS = {
  dt: 1 / 120,
  gravity: 13,         // vertical gravity, a bit snappy so jumps land crisply
  slopeGravity: 9.8,
  friction: 0.022,
  drag: 0.00305,
  startSpeed: 7,
  steer: 12,           // lateral accel at full lean
  latDamp: 2.2,
  centrifugal: 0.85,
  leanRate: 6.5,
  boostAccel: 9,
  boostTopSpeed: 28,
  boostTime: 2.6,
  boostPerArch: 10,    // percent
  boostPerGate: 3,
  stabilityRegen: 6.6,   // percent per second
};

/** Course difficulty. See tests/difficulty.test.ts for how these are balanced. */
export const CHALLENGE = {
  weave: 5.1,          // how far the line swings side to side, metres
  weavePeriod: 31,     // smaller swings back sooner
  archHit: 1.65,       // how far off centre still counts
  gateGap: 2.95,        // candy cane spacing
  whipCost: 11,        // stability lost to thrashing the lean
  wallCost: 7.8,
  caneCost: 13.5,
  landCost: 21,
  crookedSlip: 0.85,   // sideways slide that makes a landing crooked
  snowmanGap: 36,      // average metres between snowmen
  snowmanClear: 1.3,   // closest most may stand to the racing line; contact is at 1.12
  snowmanBlock: 0.4,   // share that stand right on the line, where there is room to swerve
  snowmanDrag: 0.2,    // share of speed lost ploughing straight through one; a graze costs less
  snowmanCost: 9,      // stability, likewise
  snowmanKick: 2.6,    // sideways shove from a glancing blow, m/s
};

export const COLORS = {
  zenith: 0x14284a,
  horizon: 0x86a6cc,
  fog: 0x6f90ba,
  warm: 0xffc46b,
  bulbs: [0xffd58a, 0xff3b30, 0x35d267, 0xffb020, 0x3fa9ff],
  wood: 0x8b5a2b,
};

export type Key = [number, number];

/** Track heading in degrees off straight-downhill, by distance. Positive turns right. */
export const HEADING_KEYS: Key[] = [
  [-90, 0], [115, 0], [235, 38], [395, -36], [490, -12], [665, -12],
  [765, 26], [875, -26], [985, 8], [1150, 8], [1275, 50], [1455, -48],
  [1585, 0], [1745, 0], [1835, 32], [1935, -30], [2015, 0], [3000, 0],
];
/** Downhill gradient by distance. Steep up top and flattening, so the village stays in view. */
export const SLOPE_KEYS: Key[] = [
  [-90, 0.0], [-15, 0.03], [35, 0.17], [300, 0.19], [800, 0.15], [1400, 0.12],
  [2000, 0.085], [2150, 0.05], [2260, 0.012], [2330, 0], [3000, 0],
];

export interface Moguls { s0: number; s1: number; amp: number; wl: number }
export const MOGULS: Moguls[] = [
  { s0: 500, s1: 640, amp: 0.37, wl: 13.5 },
  { s0: 1150, s1: 1185, amp: 0.24, wl: 12 },
  { s0: 1590, s1: 1675, amp: 0.42, wl: 14 },
  { s0: 1950, s1: 2005, amp: 0.29, wl: 13 },
];

export interface Ramp { s: number; lat: number; len: number; h: number; w: number }
export const RAMPS: Ramp[] = [
  { s: 84, lat: 0, len: 6, h: 0.75, w: 3.8 },
  { s: 1022, lat: -1, len: 7, h: 1.25, w: 3.8 },
  { s: 1098, lat: 1.5, len: 7, h: 1.45, w: 3.8 },
  { s: 1702, lat: 0, len: 7, h: 1.4, w: 4 },
  { s: 2046, lat: 0, len: 8.5, h: 1.95, w: 4.6 },
];
export const SLALOMS = [
  { s0: 690, s1: 985, period: 98, amp: 3.1 },
  { s0: 1765, s1: 1945, period: 90, amp: 3 },
];
export const SIGNS = [54, 474, 990, 1566, 1672, 2008];

/** Scarves and trailing lights. */
export const CLOTH = {
  dt: 1 / 120,
  gravity: 9.8,
  scarfPressure: 0.16,   // face-on air resistance
  scarfSkin: 0.9,        // along-the-cloth air resistance
  scarfIterations: 7,
  ropeDrag: 0.22,        // air along the wire, per second
  ropeCross: 0.22,       // air across the wire, per metre
  ropePlough: 3,         // bulbs furrowing sideways through snow, per second
  ropeFriction: 0.4,     // wire on packed snow
  ropeIterations: 14,
};
