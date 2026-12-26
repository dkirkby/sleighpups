import { mulberry32 } from '../utils';

/**
 * Rock art: poodles and doodles going about their day, as someone long ago might have pecked them into a cliff.
 * Each scene is drawn as plain solid shapes, then broken into thousands of little dents.
 */
type P = [number, number];
type C = CanvasRenderingContext2D;
export const CELL = { w: 1024, h: 512 };
const GROUND = 440;

// ---------------------------------------------------------------- strokes
function path(c: C, w: number, pts: P[]) { c.lineWidth = w; c.beginPath(); c.moveTo(...pts[0]); for (const p of pts.slice(1)) c.lineTo(...p); c.stroke(); }
/** A soft curve through all the points. */
function curve(c: C, w: number, pts: P[]) {
  c.lineWidth = w; c.beginPath(); c.moveTo(...pts[0]);
  for (let i = 1; i < pts.length - 1; i++) c.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  c.lineTo(...pts[pts.length - 1]); c.stroke();
}
function blob(c: C, x: number, y: number, r: number, ry = r, turn = 0) { c.beginPath(); c.ellipse(x, y, r, ry, turn, 0, 7); c.fill(); }
/** Leave the rock bare. */
function gap(c: C, draw: () => void) { c.globalCompositeOperation = 'destination-out'; draw(); c.globalCompositeOperation = 'source-over'; }
function at(c: C, x: number, y: number, k: number, turn: number, draw: () => void) { c.save(); c.translate(x, y); c.rotate(turn); c.scale(k, Math.abs(k)); draw(); c.restore(); }

// ---------------------------------------------------------------- dogs
/** Joints of a dog facing right, about 100 tall, with the ground at 0. Feet are hind, hind, fore, fore. */
interface Pose { hip: P; chest: P; head: P; nose: P; feet: [P, P, P, P]; tail: P[] }
const STAND: Pose = { hip: [-40, -62], chest: [36, -66], head: [62, -108], nose: [26, 7], feet: [[-54, 0], [-32, 0], [30, 0], [50, 0]], tail: [[-52, -70], [-66, -92], [-66, -114]] };
const WALK: Pose = { ...STAND, feet: [[-66, 0], [-22, 0], [18, 0], [66, -6]] };
const RUN: Pose = { hip: [-44, -66], chest: [42, -70], head: [78, -100], nose: [27, 4], feet: [[-98, -20], [-80, -4], [92, -22], [76, -4]], tail: [[-56, -74], [-82, -88], [-104, -88]] };
const SIT: Pose = { hip: [-24, -24], chest: [16, -68], head: [36, -112], nose: [26, 6], feet: [[2, 0], [-6, 0], [20, 0], [34, 0]], tail: [[-40, -14], [-62, -14], [-76, -30]] };
const HOWL: Pose = { ...SIT, head: [28, -114], nose: [17, -25] };
const EAT: Pose = { ...STAND, head: [76, -44], nose: [15, 20] };
const BOW: Pose = { hip: [-38, -72], chest: [30, -34], head: [62, -58], nose: [26, 3], feet: [[-50, 0], [-30, 0], [66, -2], [78, -2]], tail: [[-48, -84], [-54, -108], [-42, -128]] };
const BEG: Pose = { hip: [-8, -56], chest: [6, -118], head: [26, -160], nose: [26, 0], feet: [[-16, 0], [6, 0], [46, -126], [48, -108]], tail: [[-20, -52], [-42, -44], [-56, -56]] };
const PULL: Pose = { hip: [-50, -46], chest: [24, -62], head: [58, -78], nose: [26, 2], feet: [[-34, 0], [-14, 0], [46, 0], [62, 0]], tail: [[-62, -50], [-84, -68], [-90, -90]] };
const DIG: Pose = { ...BOW, head: [60, -36], nose: [20, 15], feet: [[-50, 0], [-30, 0], [58, 12], [82, 6]] };

type Breed = 'poodle' | 'doodle';
function dog(c: C, breed: Breed, x: number, y: number, k: number, p: Pose, turn = 0, seed = 1) {
  const curly = breed === 'poodle', rnd = mulberry32(seed * 77 + (curly ? 1 : 2)), { hip, chest, head, nose } = p;
  at(c, x, y, k, turn, () => {
    const mid = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    /** Shaggy hair: short strokes standing out from a line. */
    const fringe = (a: P, b: P, r: number, n: number, len: number, both = true) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
      for (let i = 0; i < n; i++) for (const s of both ? [-1, 1] : [1]) { const q = mid(a, b, (i + 0.5) / n), l = r + len * (0.6 + rnd() * 0.7), lean = 5 * (rnd() - 0.8); path(c, 4.5, [[q[0] + nx * s * r * 0.6, q[1] + ny * s * r * 0.6], [q[0] + nx * s * l + (dx / d) * lean, q[1] + ny * s * l + (dy / d) * lean]]); }
    };
    p.feet.forEach((f, i) => {
      const from = i < 2 ? hip : chest, knee = mid(from, f, 0.52), bend = i < 2 ? -7 : 4; knee[0] += bend;
      path(c, curly ? 8 : 13, [from, knee, f]);
      if (curly) { const q = mid(knee, f, 0.62); blob(c, q[0], q[1], 10, 9); path(c, 7, [f, [f[0] + 6, f[1]]]); } else { fringe(knee, f, 6, 3, 6); path(c, 10, [f, [f[0] + 7, f[1]]]); }
    });
    if (curly) { // clipped: a great ruff, a narrow waist, and balls of curls
      path(c, 19, [hip, chest]); blob(c, chest[0] - 2, chest[1], 25, 24); blob(c, hip[0], hip[1], 16, 17);
      curve(c, 6, [hip, ...p.tail]); const e = p.tail[p.tail.length - 1]; blob(c, e[0], e[1], 13);
      path(c, 15, [chest, head]);
    } else { // shaggy all over
      path(c, 40, [hip, chest]); fringe(hip, chest, 20, 8, 11); curve(c, 9, [hip, ...p.tail]); for (let i = 1; i < p.tail.length; i++) fringe(p.tail[i - 1], p.tail[i], 4, 3, 13);
      path(c, 24, [chest, head]); fringe(chest, head, 11, 3, 9);
    }
    const tip: P = [head[0] + nose[0], head[1] + nose[1]], up = Math.atan2(nose[1], nose[0]), n: P = [Math.sin(up), -Math.cos(up)]; // n points out of the top of the head
    path(c, curly ? 9 : 16, [head, tip]); blob(c, head[0], head[1], curly ? 12 : 18);
    if (curly) { blob(c, head[0] + n[0] * 14 - 3, head[1] + n[1] * 14, 16, 14); blob(c, head[0] - 9 - n[0] * 7, head[1] - n[1] * 9, 9, 15, up * 0.5); }
    else { for (let i = 0; i < 7; i++) { const a = up - 2.7 + i * 0.36; path(c, 4.5, [[head[0] + Math.cos(a) * 12, head[1] + Math.sin(a) * 12], [head[0] + Math.cos(a) * 27, head[1] + Math.sin(a) * 27]]); } path(c, 12, [[head[0] - 10, head[1] - 4], [head[0] - 17 - n[0] * 14, head[1] - n[1] * 20]]); }
    gap(c, () => blob(c, head[0] + nose[0] * 0.22 + n[0] * 3, head[1] + nose[1] * 0.22 + n[1] * 3, 3.6));
  });
}
/** Asleep, wound up like a snail. */
function curled(c: C, breed: Breed, x: number, y: number, k: number) {
  at(c, x, y, k, 0, () => {
    const pts: P[] = []; for (let i = 0; i <= 40; i++) { const a = 0.4 + i * 0.235, r = 50 - i * 0.92; pts.push([Math.cos(a) * r * 1.2, -42 + Math.sin(a) * r * 0.86]); }
    path(c, 17, pts); if (breed === 'doodle') for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283; path(c, 4.5, [[Math.cos(a) * 60, -42 + Math.sin(a) * 43], [Math.cos(a + 0.09) * 76, -42 + Math.sin(a + 0.09) * 56]]); }
    blob(c, 62, -26, 17, 15); path(c, 11, [[62, -24], [88, -14]]); blob(c, 52, -24, 8, 14, 0.5); if (breed === 'poodle') { blob(c, 60, -44, 15, 13); blob(c, -64, -12, 12); } gap(c, () => path(c, 3, [[64, -29], [73, -26]]));
  });
}

// ---------------------------------------------------------------- people and things
/** Someone broad in the shoulder, with hands at `l` and `r`. Facing us, as people on rocks mostly are. */
function person(c: C, x: number, y: number, k: number, l: P, r: P) {
  at(c, x, y, k, 0, () => {
    c.beginPath(); c.moveTo(-31, -148); c.lineTo(31, -148); c.lineTo(13, -66); c.lineTo(-13, -66); c.fill(); path(c, 9, [[0, -148], [0, -166]]); blob(c, 0, -178, 17, 19);
    for (const s of [-1, 1]) path(c, 10, [[s * 7, -70], [s * 17, -34], [s * 15, 0], [s * 28, 0]]);
    path(c, 8, [[-28, -144], [(l[0] - 34) / 2 - 8, (l[1] - 144) / 2 + 8], l]); path(c, 8, [[28, -144], [(r[0] + 34) / 2 + 8, (r[1] - 144) / 2 + 8], r]);
    gap(c, () => { path(c, 4, [[-22, -132], [0, -116], [22, -132]]); path(c, 4, [[-18, -114], [0, -98], [18, -114]]); });
  });
}
function sun(c: C, x: number, y: number, r: number, rays = 14) { c.lineWidth = 7; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); blob(c, x, y, r * 0.42); for (let i = 0; i < rays; i++) { const a = (i / rays) * 6.283; path(c, 6, [[x + Math.cos(a) * (r + 10), y + Math.sin(a) * (r + 10)], [x + Math.cos(a) * (r + 27), y + Math.sin(a) * (r + 27)]]); } }
function moon(c: C, x: number, y: number, r: number) { blob(c, x, y, r); gap(c, () => blob(c, x + r * 0.5, y - r * 0.18, r * 0.86)); }
function star(c: C, x: number, y: number, r: number) { for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI; path(c, 5, [[x - Math.cos(a) * r, y - Math.sin(a) * r], [x + Math.cos(a) * r, y + Math.sin(a) * r]]); } }
function spiral(c: C, x: number, y: number, r: number, turns = 3.2, way = 1) { const pts: P[] = []; for (let i = 0; i <= 80; i++) { const f = i / 80, a = way * f * turns * 6.283; pts.push([x + Math.cos(a) * r * f, y + Math.sin(a) * r * f]); } path(c, 7, pts); }
function zigzag(c: C, x: number, y: number, w: number, h: number, n: number) { path(c, 7, Array.from({ length: n * 2 + 1 }, (_, i): P => [x + (w * i) / (n * 2), y + (i % 2 ? -h : 0)])); }
function paw(c: C, x: number, y: number, k = 1, turn = 0) { at(c, x, y, k, turn, () => { blob(c, 0, 4, 11, 9); for (const [u, v] of [[-13, -7], [-5, -14], [5, -14], [13, -7]]) blob(c, u, v, 4.6, 6); }); }
function pine(c: C, x: number, y: number, h: number) { path(c, 8, [[x, y], [x, y - h]]); for (let i = 0; i < 5; i++) { const v = y - h * (0.24 + i * 0.16), w = h * 0.3 * (1 - i * 0.17); path(c, 7, [[x - w, v + w * 0.55], [x, v], [x + w, v + w * 0.55]]); } }
function bone(c: C, x: number, y: number, k = 1, turn = 0) { at(c, x, y, k, turn, () => { path(c, 9, [[-20, 0], [20, 0]]); for (const s of [-1, 1]) for (const v of [-6, 6]) blob(c, s * 23, v, 7.5); }); }
function dots(c: C, pts: P[], r = 5) { for (const p of pts) blob(c, ...p, r); }
function arc(from: P, top: number, to: P, n: number): P[] { return Array.from({ length: n }, (_, i): P => { const f = i / (n - 1); return [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f - 4 * top * f * (1 - f)]; }); }
const earth = (c: C, x0 = 60, x1 = 964, y = GROUND + 12) => path(c, 6, Array.from({ length: 13 }, (_, i): P => [x0 + ((x1 - x0) * i) / 12, y + Math.sin(i * 1.9) * 4]));

// ---------------------------------------------------------------- a day in the life
export const SCENES: Record<string, (c: C) => void> = {
  'a walk': (c) => {
    person(c, 215, GROUND, 1.45, [-58, -96], [66, -104]); dog(c, 'poodle', 500, GROUND, 1.55, WALK); dog(c, 'doodle', 800, GROUND, 1.6, WALK, 0, 3);
    curve(c, 5, [[310, 290], [420, 350], [545, 312]]); curve(c, 5, [[310, 288], [560, 170], [850, 312]]); sun(c, 640, 92, 34); earth(c);
  },
  fetch: (c) => {
    person(c, 170, GROUND, 1.45, [-60, -110], [52, -214]); dots(c, arc([262, 120], 60, [760, 140], 15), 6); blob(c, 806, 158, 17);
    dog(c, 'doodle', 690, 385, 1.55, RUN, -0.42, 5); dog(c, 'poodle', 420, GROUND, 1.45, RUN); earth(c); star(c, 930, 330, 22);
  },
  dinner: (c) => {
    const bowl = (x: number) => { c.beginPath(); c.moveTo(x - 50, 392); c.lineTo(x + 50, 392); c.lineTo(x + 34, GROUND); c.lineTo(x - 34, GROUND); c.fill(); dots(c, [[x - 24, 380], [x, 374], [x + 24, 380]], 9); };
    dog(c, 'poodle', 270, GROUND, 1.85, EAT); bowl(455); dog(c, 'doodle', 775, GROUND, -1.85, EAT, 0, 4); bowl(588); earth(c); zigzag(c, 372, 110, 280, 40, 5); zigzag(c, 372, 150, 280, 40, 5); spiral(c, 110, 130, 48); spiral(c, 914, 130, 48, 3.2, -1);
  },
  'a nap': (c) => {
    curled(c, 'poodle', 270, GROUND, 1.7); curled(c, 'doodle', 730, GROUND, 1.75); moon(c, 505, 120, 58);
    for (const [x, y, r] of [[120, 110, 20], [290, 170, 14], [390, 70, 16], [660, 80, 16], [790, 160, 14], [910, 90, 22]]) star(c, x, y, r); earth(c);
  },
  'a buried bone': (c) => {
    dog(c, 'doodle', 380, 330, 1.7, DIG, 0, 6); dog(c, 'poodle', 800, 330, -1.6, SIT); path(c, 6, [[60, 342], [430, 342], [470, 396], [560, 396], [600, 342], [964, 342]]);
    dots(c, [...arc([440, 330], 120, [150, 330], 9), ...arc([420, 330], 70, [210, 332], 6)], 7); bone(c, 516, 440, 1.5, 0.2); bone(c, 180, 420, 1, -0.4); bone(c, 860, 430, 1, 0.5); sun(c, 640, 92, 30, 12);
  },
  'bath day': (c) => {
    dog(c, 'poodle', 430, 395, 1.6, STAND); gap(c, () => { c.fillRect(270, 330, 330, 120); }); c.beginPath(); c.moveTo(290, 336); c.lineTo(580, 336); c.lineTo(548, GROUND); c.lineTo(322, GROUND); c.fill(); gap(c, () => { zigzag(c, 330, 392, 212, 18, 6); });
    person(c, 175, GROUND, 1.45, [-56, -90], [104, -208]); path(c, 34, [[332, 130], [358, 142]]); for (let i = 0; i < 4; i++) dots(c, Array.from({ length: 4 }, (_, j): P => [372 + i * 15 + j * 5, 168 + j * 24 + (i % 2) * 11]), 4.5);
    dog(c, 'doodle', 790, GROUND, 1.6, STAND, 0, 7); for (let i = 0; i < 20; i++) { const a = -Math.PI * (0.02 + 0.96 * (i / 19)), r = i % 2 ? 176 : 206; dots(c, [[800 + Math.cos(a) * r, 340 + Math.sin(a) * r * 0.92]], 6); } earth(c);
  },
  'tug of war': (c) => {
    dog(c, 'poodle', 255, GROUND, 1.85, PULL); dog(c, 'doodle', 775, GROUND, -1.85, PULL, 0, 8); path(c, 13, [[405, 300], [622, 300]]); gap(c, () => { for (let x = 420; x < 620; x += 22) path(c, 4, [[x, 308], [x + 10, 292]]); });
    blob(c, 514, 300, 17); earth(c); for (let i = 0; i < 6; i++) paw(c, 200 + i * 126, 120 + (i % 2) * 34, 1.25, 1.35);
  },
  'singing to the moon': (c) => {
    path(c, 7, [[50, 452], [180, 430], [330, 392], [520, 372], [700, 392], [850, 430], [974, 452]]); dog(c, 'doodle', 285, 400, 1.6, HOWL, 0, 9); dog(c, 'poodle', 505, 372, 1.75, HOWL); dog(c, 'doodle', 710, 396, 1.45, HOWL, 0, 10);
    c.lineWidth = 7; for (const r of [22, 42, 62]) { c.beginPath(); c.arc(878, 118, r, 0, 7); c.stroke(); } for (const [x, y] of [[372, 176], [596, 122], [790, 200]]) for (const r of [18, 34]) { c.lineWidth = 6; c.beginPath(); c.arc(x, y, r, -1.25, 0.25); c.stroke(); } star(c, 120, 110, 22); star(c, 330, 70, 15); star(c, 690, 60, 16);
  },
  'squirrel!': (c) => {
    path(c, 26, [[512, GROUND], [512, 108]]); for (const s of [-1, 1]) for (const [y, w] of [[196, 150], [150, 110]]) curve(c, 11, [[512, y + 26], [512 + s * w * 0.6, y], [512 + s * w, y - 24]]);
    at(c, 516, 100, 1.4, 0, () => { blob(c, 0, -14, 12, 17); blob(c, 13, -36, 10, 9); path(c, 5, [[8, -44], [6, -54]]); curve(c, 13, [[-8, -4], [-34, -10], [-32, -44], [-18, -58]]); path(c, 5, [[8, -18], [22, -16]]); gap(c, () => blob(c, 16, -38, 2.6)); });
    dog(c, 'poodle', 345, GROUND, 1.6, BEG); dog(c, 'doodle', 690, GROUND, -1.6, BEG, 0, 11); earth(c); paw(c, 110, 380, 1.4, 1.2); paw(c, 190, 330, 1.4, 1); paw(c, 925, 380, 1.4, -1.2); paw(c, 845, 330, 1.4, -1); sun(c, 165, 120, 30, 12);
  },
  'the first sled': (c) => {
    path(c, 7, [[40, 215], [984, 452]]); at(c, 0, 0, 1, 0.246, () => { path(c, 11, [[250, 116], [690, 116], [742, 96], [752, 62], [728, 44]]); path(c, 9, [[262, 84], [700, 84]]); for (const x of [310, 430, 550, 660]) path(c, 8, [[x, 84], [x, 116]]); });
    for (const [x, breed] of [[330, 'doodle'], [468, 'poodle'], [606, 'poodle']] as [number, Breed][]) dog(c, breed, x, x * 0.25 + 84, 1.28, SIT, 0.246, x); zigzag(c, 560, 140, 400, 84, 4); pine(c, 900, 412, 120); pine(c, 120, 215, 110); dots(c, arc([60, 330], -20, [560, 455], 12), 5);
  },
  'a haircut': (c) => {
    path(c, 13, [[372, 330], [672, 330]]); path(c, 9, [[400, 330], [392, GROUND]]); path(c, 9, [[644, 330], [652, GROUND]]); dog(c, 'poodle', 515, 324, 1.65, STAND); person(c, 235, GROUND, 1.45, [-58, -92], [86, -186]);
    path(c, 7, [[352, 178], [404, 150]]); path(c, 7, [[352, 158], [404, 182]]); for (const p of [[344, 152], [344, 186]] as P[]) { c.lineWidth = 6; c.beginPath(); c.arc(...p, 11, 0, 7); c.stroke(); }
    dog(c, 'doodle', 840, GROUND, -1.55, SIT, 0, 12); for (const [x, y] of [[430, 420], [470, 398], [520, 424], [566, 402], [606, 424]]) { c.lineWidth = 5; c.beginPath(); c.arc(x, y, 9, 0.5, 5.4); c.stroke(); } earth(c);
  },
  'come and play': (c) => {
    dog(c, 'doodle', 330, GROUND, 1.75, BOW, 0, 13); dog(c, 'poodle', 700, 400, -1.7, RUN, 0.3); earth(c); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) curve(c, 6, [[512 + s * (30 + i * 24), 210], [512 + s * (48 + i * 24), 250], [512 + s * (30 + i * 24), 290]]);
    spiral(c, 140, 135, 62, 4); spiral(c, 890, 128, 56, 4, -1); for (let i = 0; i < 5; i++) paw(c, 300 + i * 105, 90 + (i % 2) * 34, 1.2, 1.4);
  },
};

/** Every scene in one sheet, two across: 0 bare rock to 255 freshly pecked. */
export function carve() {
  const all = Object.values(SCENES), rows = Math.ceil(all.length / 2), { w, h } = CELL, W = w * 2, H = h * rows, out = new Uint8Array(W * H), rnd = mulberry32(1492);
  const el = document.createElement('canvas'); el.width = w; el.height = h; const c = el.getContext('2d', { willReadFrequently: true })!; c.lineCap = c.lineJoin = 'round'; c.strokeStyle = c.fillStyle = '#fff';
  all.forEach((draw, n) => {
    c.clearRect(0, 0, w, h); draw(c); const src = c.getImageData(0, 0, w, h).data, ox = (n % 2) * w, oy = Math.floor(n / 2) * h;
    // The lines were cut first, with clean edges, then filled in blow after blow with a hammer stone: small uneven dents that never stray outside.
    for (let i = 0; i < w * h; i++) out[(oy + Math.floor(i / w)) * W + ox + (i % w)] = src[i * 4 + 3] * 0.5;
    for (let y = 1; y < h - 1; y += 4) for (let x = 1; x < w - 1; x += 4) {
      const px = x + (rnd() - 0.5) * 4.5, py = y + (rnd() - 0.5) * 4.5, i = (Math.round(py) * w + Math.round(px)) * 4 + 3; if (!(src[i] > 110) || rnd() < 0.3) continue;
      const r = 1.9 + rnd() * 1.5, deep = 150 + rnd() * 105;
      for (let v = Math.max(0, Math.ceil(py - r)); v <= Math.min(h - 1, py + r); v++) for (let u = Math.max(0, Math.ceil(px - r)); u <= Math.min(w - 1, px + r); u++) if ((u - px) ** 2 + (v - py) ** 2 < r * r) { const j = (oy + v) * W + ox + u; out[j] = Math.max(out[j], (deep * src[(v * w + u) * 4 + 3]) / 255); }
    }
  });
  return { data: out, width: W, height: H, count: all.length };
}
