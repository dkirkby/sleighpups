import * as THREE from 'three';
import { mulberry32, noise2 } from '../utils';

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) { const el = document.createElement('canvas'); el.width = w; el.height = h; draw(el.getContext('2d', { willReadFrequently: true })!); return el; }
function wear(el: HTMLCanvasElement, repeat = true) { const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
/** Colour, and the same picture read as height. All are neutral, so a wall's own colour sets the stain. */
function pair(el: HTMLCanvasElement) { const bump = new THREE.CanvasTexture(el); bump.wrapS = bump.wrapT = THREE.RepeatWrapping; return { map: wear(el), bump }; }
function shade(c: CanvasRenderingContext2D, w: number, h: number, at: (x: number, y: number) => number) {
  const img = c.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const g = at(x, y), i = (y * w + x) * 4; img.data[i] = g; img.data[i + 1] = g * 0.975; img.data[i + 2] = g * 0.94; img.data[i + 3] = 255; } c.putImageData(img, 0, 0);
}
/** Noise that joins up at the edges of a `w` by `h` tile. */
const loop = (x: number, y: number, w: number, h: number, fx: number, fy: number, k: number) => { const u = x / w, t = y / h, n = (a: number, b: number) => noise2(a * fx + k, b * fy + k * 3); return (n(u, t) * (1 - u) + n(u - 1, t) * u) * (1 - t) + (n(u, t - 1) * (1 - u) + n(u - 1, t - 1) * u) * t; };

/** Overlapping boards, ten to a tile, weathered along the grain. */
export const sidingTexture = () => pair(paint(512, 512, (c) => {
  const rnd = mulberry32(8), N = 10, H = 512 / N, tone = Array.from({ length: N }, () => 0.86 + rnd() * 0.2), joint = Array.from({ length: N }, () => rnd() * 512);
  shade(c, 512, 512, (x, y) => {
    const b = Math.floor(y / H), f = (y % H) / H, grain = loop(x, y, 512, 512, 7, 150, b * 5) * 0.55 + loop(x, y, 512, 512, 22, 260, b) * 0.45, gap = f > 0.94 ? 0.25 : f > 0.88 ? 0.7 : 1, end = Math.abs(((x - joint[b] + 768) % 512) - 256) < 1.6 ? 0.35 : 1;
    return 226 * tone[b] * (0.86 + 0.14 * (1 - f)) * gap * end * (1 + 0.16 * grain);
  });
  for (let i = 0; i < 15; i++) { const x = rnd() * 500, y = (Math.floor(rnd() * N) + 0.45) * H, g = c.createRadialGradient(x, y, 1, x, y, 7); g.addColorStop(0, 'rgba(40,18,8,.75)'); g.addColorStop(1, 'rgba(60,30,14,0)'); c.fillStyle = g; c.beginPath(); c.ellipse(x, y, 9, 5, 0, 0, 7); c.fill(); }
}));

export const plasterTexture = () => pair(paint(256, 256, (c) => shade(c, 256, 256, (x, y) => 232 + loop(x, y, 256, 256, 5, 5, 1) * 12 + loop(x, y, 256, 256, 40, 40, 2) * 9 + loop(x, y, 256, 256, 90, 90, 3) * 8)));

/** Rubble walling: rounded stones of all sizes bedded in pale mortar. */
export const stoneTexture = () => pair(paint(512, 512, (c) => {
  const rnd = mulberry32(21), G = 9, C = 512 / G, seeds = Array.from({ length: G * G }, () => ({ x: 0.12 + rnd() * 0.76, y: 0.2 + rnd() * 0.6, t: 0.62 + rnd() * 0.4 }));
  shade(c, 512, 512, (x, y) => {
    let d1 = 9, d2 = 9, tone = 1; const gx = Math.floor(x / C), gy = Math.floor(y / C);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const s = seeds[((gy + j + G) % G) * G + ((gx + i + G) % G)], d = Math.hypot((gx + i + s.x) - x / C, ((gy + j + s.y) - y / C) * 1.45); if (d < d1) { d2 = d1; d1 = d; tone = s.t; } else if (d < d2) d2 = d; }
    const e = d2 - d1, in1 = Math.min(1, Math.max(0, (e - 0.05) / 0.12)); return in1 * 215 * tone * (0.9 + 0.1 * Math.min(1, e * 2)) * (1 + 0.13 * loop(x, y, 512, 512, 60, 60, 4)) + (1 - in1) * 120;
  });
}));

export const clockTexture = () => wear(paint(256, 256, (c) => {
  c.translate(128, 128); const g = c.createRadialGradient(0, 0, 10, 0, 0, 120); g.addColorStop(0, '#fff3d0'); g.addColorStop(1, '#eac888'); c.fillStyle = '#2a1a10'; c.beginPath(); c.arc(0, 0, 124, 0, 7); c.fill(); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 112, 0, 7); c.fill();
  c.strokeStyle = '#2a1a10'; c.lineCap = 'round'; for (let i = 0; i < 12; i++) { c.save(); c.rotate((i * Math.PI) / 6); c.lineWidth = i % 3 ? 6 : 11; c.beginPath(); c.moveTo(0, -100); c.lineTo(0, i % 3 ? -86 : -78); c.stroke(); c.restore(); }
  for (const [turn, len, w] of [[0.985, 62, 12], [0.83, 88, 8]]) { c.save(); c.rotate(turn * Math.PI * 2); c.lineWidth = w; c.beginPath(); c.moveTo(0, 14); c.lineTo(0, -len); c.stroke(); c.restore(); } // a few minutes to midnight
}), false);

/** What is seen through the windows, side by side: five homely ones, a church light, a stall's shelves and plain lamp glass. */
export const PANES = 8;
export const paneTexture = () => {
  const W = 192, H = 256, el = paint(W * PANES, H, (c) => {
    const rnd = mulberry32(3);
    const cell = (i: number, draw: () => void) => { c.save(); c.beginPath(); c.rect(i * W, 0, W, H); c.clip(); c.translate(i * W, 0); draw(); c.restore(); };
    const room = (hot: string, cool: string, x = 96, y = 90) => { const g = c.createRadialGradient(x, y, 8, x, y, 190); g.addColorStop(0, hot); g.addColorStop(0.35, '#ffb95c'); g.addColorStop(1, cool); c.fillStyle = g; c.fillRect(0, 0, W, H); };
    const curtains = (color: string, open: number) => { for (const s of [0, 1]) { c.save(); if (s) { c.translate(W, 0); c.scale(-1, 1); } const g = c.createLinearGradient(0, 0, open, 0); for (let k = 0; k <= 8; k++) g.addColorStop(k / 8, k % 2 ? color : 'rgba(90,30,10,.55)'); c.globalAlpha = 0.8; c.fillStyle = color; c.beginPath(); c.moveTo(0, 0); c.lineTo(open * 1.35, 0); c.quadraticCurveTo(open * 1.1, H * 0.55, open * 0.55, H * 0.68); c.lineTo(open * 0.8, H); c.lineTo(0, H); c.fill(); c.fillStyle = g; c.globalAlpha = 0.5; c.fill(); c.restore(); } };
    const bars = (nx: number, ny: number) => { c.fillStyle = '#4a2c17'; for (let i = 1; i < nx; i++) c.fillRect((i * W) / nx - 4, 0, 8, H); for (let j = 1; j < ny; j++) c.fillRect(0, (j * H) / ny - 4, W, 8); c.strokeStyle = '#4a2c17'; c.lineWidth = 14; c.strokeRect(0, 0, W, H); const g = c.createLinearGradient(0, H - 46, 0, H); g.addColorStop(0, 'rgba(225,238,255,0)'); g.addColorStop(1, 'rgba(225,238,255,.8)'); c.fillStyle = g; c.fillRect(7, H - 46, W - 14, 39); }; // frost in the corners
    cell(0, () => { room('#fff2c4', '#c25f1c'); curtains('#d98a4a', 46); bars(2, 2); });
    cell(1, () => { room('#ffeab0', '#a84c17', 96, 60); c.fillStyle = '#3b1f10'; c.beginPath(); c.moveTo(28, 214); c.quadraticCurveTo(96, 96, 164, 214); c.lineTo(152, 214); c.quadraticCurveTo(96, 118, 40, 214); c.fill(); for (let i = 0; i < 7; i++) { const t = i / 6, x = 32 + t * 128, y = 210 - Math.sin(t * Math.PI) * 62; c.fillStyle = '#fff6df'; c.fillRect(x - 3, y - 26, 6, 22); c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(x, y - 34, 5, 10, 0, 0, 7); c.fill(); } bars(2, 3); });
    cell(2, () => { room('#ffe9a8', '#b8561a', 130, 70); c.fillStyle = '#17331f'; for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(70, 66 + k * 34); c.lineTo(70 - 20 - k * 11, 118 + k * 36); c.lineTo(70 + 20 + k * 11, 118 + k * 36); c.fill(); } const dots = ['#ff5a40', '#fff0a0', '#6fb7ff', '#7dff9a']; for (let i = 0; i < 26; i++) { const t = 0.1 + rnd() * 0.88; c.fillStyle = dots[i % 4]; c.beginPath(); c.arc(70 + (rnd() - 0.5) * 100 * t, 74 + t * 146, 3.6, 0, 7); c.fill(); } curtains('#b8483a', 30); bars(2, 2); });
    cell(3, () => { room('#fff0bd', '#9c4415', 60, 110); c.fillStyle = 'rgba(70,32,12,.75)'; c.fillRect(120, 60, 60, 140); for (let k = 0; k < 4; k++) { c.fillStyle = 'rgba(255,200,120,.5)'; c.fillRect(124, 70 + k * 32, 52, 20); } c.fillStyle = 'rgba(60,25,10,.8)'; c.beginPath(); c.moveTo(36, 40); c.lineTo(84, 40); c.lineTo(98, 78); c.lineTo(22, 78); c.fill(); bars(2, 3); });
    cell(4, () => { room('#ffdf98', '#8a3a12', 96, 130); curtains('#e7d3ac', 74); bars(2, 2); });
    cell(5, () => { // lancet of coloured glass; clear outside the arch
      c.clearRect(0, 0, W, H); c.beginPath(); c.moveTo(8, H); c.lineTo(8, 96); c.quadraticCurveTo(12, 34, 96, 4); c.quadraticCurveTo(180, 34, 184, 96); c.lineTo(184, H); c.closePath(); c.fillStyle = '#2b2019'; c.fill(); c.clip(); const hue = ['#ffb648', '#e8503a', '#4f8fe8', '#ffd98a', '#4fae6a', '#b265c9'];
      for (let y = 0; y < 9; y++) for (let x = 0; x < 6; x++) { const px = 18 + x * 26.5, py = 14 + y * 27; c.fillStyle = hue[Math.floor(rnd() * 6)]; c.beginPath(); c.moveTo(px + 13, py); c.lineTo(px + 25, py + 13); c.lineTo(px + 13, py + 26); c.lineTo(px + 1, py + 13); c.fill(); } c.fillStyle = '#2b2019'; c.fillRect(90, 0, 12, H); c.strokeStyle = '#ffcf7a'; c.lineWidth = 9; c.beginPath(); c.arc(96, 92, 34, 0, 7); c.stroke(); });
    cell(6, () => { room('#ffe6ac', '#8a4218', 96, 40); for (let k = 0; k < 3; k++) { c.fillStyle = '#4a2a14'; c.fillRect(0, 74 + k * 78, W, 8); for (let i = 0; i < 9; i++) { c.fillStyle = ['#b8332a', '#2f6b45', '#d9a441', '#e8dcc2', '#7a4a86'][Math.floor(rnd() * 5)]; const h = 18 + rnd() * 34; c.fillRect(6 + i * 21, 74 + k * 78 - h, 15, h); } } });
    cell(7, () => { c.fillStyle = '#fff'; c.fillRect(0, 0, W, H); });
  });
  return wear(el, false);
};
