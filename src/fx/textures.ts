import * as THREE from 'three';
import { mulberry32, noise2 } from '../utils';

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat = false) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

let wood: THREE.Texture | undefined;
/** Plank grain running along U. Neutral, so material colour sets the stain. */
export function woodTexture() {
  return (wood ??= canvasTex(512, 128, (c) => {
    const img = c.createImageData(512, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 512; x++) {
      const warp = noise2(x * 0.012, y * 0.05) * 9;
      const g = noise2(x * 0.02, (y + warp) * 0.55) * 0.5 + noise2(x * 0.11, y * 1.9) * 0.28 + Math.sin((y + warp) * 0.5) * 0.18;
      const v = 208 + g * 46;
      const i = (y * 512 + x) * 4;
      img.data[i] = v; img.data[i + 1] = v * 0.965; img.data[i + 2] = v * 0.92; img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  }, true));
}

let snowNoise: THREE.DataTexture | undefined;
/** Tileable noise: r,g smooth at two scales, b fine grain, a sparkle seed. */
export function snowNoiseTexture() {
  if (snowNoise) return snowNoise;
  const N = 256, rnd = mulberry32(5), data = new Uint8Array(N * N * 4);
  const lattice = (cells: number) => {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    return (x: number, y: number) => {
      const fx = (x / N) * cells, fy = (y / N) * cells;
      const xi = Math.floor(fx), yi = Math.floor(fy);
      const u = fx - xi, v = fy - yi, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
      const at = (a: number, b: number) => g[(b % cells) * cells + (a % cells)];
      return (at(xi, yi) * (1 - su) + at(xi + 1, yi) * su) * (1 - sv) + (at(xi, yi + 1) * (1 - su) + at(xi + 1, yi + 1) * su) * sv;
    };
  };
  const a = lattice(8), b = lattice(16), c = lattice(32), d = lattice(64);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    data[i] = 255 * (a(x, y) * 0.6 + b(x, y) * 0.28 + c(x, y) * 0.12);
    data[i + 1] = 255 * (b(x, y) * 0.55 + c(x, y) * 0.3 + d(x, y) * 0.15);
    data[i + 2] = 255 * (d(x, y) * 0.6 + rnd() * 0.4);
    data[i + 3] = 255 * rnd();
  }
  snowNoise = new THREE.DataTexture(data, N, N);
  snowNoise.wrapS = snowNoise.wrapT = THREE.RepeatWrapping;
  snowNoise.magFilter = THREE.LinearFilter;
  snowNoise.minFilter = THREE.LinearMipmapLinearFilter;
  snowNoise.generateMipmaps = true;
  snowNoise.anisotropy = 8;
  snowNoise.needsUpdate = true;
  return snowNoise;
}

export function softDot() {
  return canvasTex(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  });
}

export function signTexture(lines: string[]) {
  return canvasTex(512, 320, (c) => {
    c.drawImage(woodTexture().image as HTMLCanvasElement, 0, 0, 512, 320);
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = '#7a4c28'; c.fillRect(0, 0, 512, 320);
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = 'rgba(30,15,5,.55)'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(0, 108); c.lineTo(512, 104); c.moveTo(0, 214); c.lineTo(512, 217); c.stroke();
    c.fillStyle = '#fff4dc'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 118px "Avenir Next Condensed", "Arial Narrow", Arial, sans-serif';
    lines.forEach((l, i) => c.fillText(l, 256, 160 + (i - (lines.length - 1) / 2) * 124, 460));
  });
}
