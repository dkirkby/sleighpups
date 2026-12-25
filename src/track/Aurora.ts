import * as THREE from 'three';
import { mulberry32 } from '../utils';

/** Tileable smooth noise in half floats: thin curtains are contour lines, which 8 bits would terrace. */
function noiseTexture() {
  const N = 256, rnd = mulberry32(77), data = new Uint16Array(N * N * 2);
  const lattice = (cells: number) => {
    const g = Float32Array.from({ length: cells * cells }, rnd), at = (a: number, b: number) => g[(b % cells) * cells + (a % cells)];
    return (x: number, y: number) => {
      const fx = (x / N) * cells, fy = (y / N) * cells, xi = Math.floor(fx), yi = Math.floor(fy), u = fx - xi, v = fy - yi;
      const su = u * u * u * (u * (u * 6 - 15) + 10), sv = v * v * v * (v * (v * 6 - 15) + 10);
      return (at(xi, yi) * (1 - su) + at(xi + 1, yi) * su) * (1 - sv) + (at(xi, yi + 1) * (1 - su) + at(xi + 1, yi + 1) * su) * sv;
    };
  };
  const a = lattice(5), b = lattice(11), c = lattice(16), d = lattice(41);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 2;
    data[i] = THREE.DataUtils.toHalfFloat(a(x, y) * 0.72 + b(x, y) * 0.28);
    data[i + 1] = THREE.DataUtils.toHalfFloat(c(x, y) * 0.55 + d(x, y) * 0.45);
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** `uDim` turns the lights down (0 to 1) so that fireworks have a dark sky; `uFlash` is their glow on the clouds. */
export const auroraUniforms = () => ({ uDim: { value: 0 }, uFlash: { value: new THREE.Color(0, 0, 0) }, uT: { value: 0 }, uN: { value: noiseTexture() } });

/**
 * Northern lights. Real curtains are thin vertical sheets standing on winding lines, so this walks
 * each sight line up through the glowing layer and adds light wherever it crosses one of those lines.
 * With few steps the sheets are made thicker, so none slips between samples and speckles.
 * Perspective, folds and overlapping sheets come out of the geometry rather than being painted on.
 */
export const auroraGLSL = (steps: number, sharp = 3000 * Math.min(1, steps / 26) ** 2) => /* glsl */`
  uniform float uT; uniform sampler2D uN;
  vec3 aurora(vec3 v, float jitter){
    if (v.y < 0.01) return vec3(0.0);
    vec3 sum = vec3(0.0); float inv = 1.0 / (v.y + 0.075); // the offset keeps far curtains above the hills
    for (int i = 0; i < ${steps}; i++) {
      float e = (float(i) + jitter) / float(${steps}), f = e * sqrt(e), h = 1.0 + 2.5 * f, w = 1.5 * sqrt(e); // finer steps low down, where it is brightest
      vec2 p = v.xz * inv * h, q = p * 0.021 + vec2(0.31 + uT * 0.0021, 0.12 + uT * 0.0012);
      vec2 warp = texture2D(uN, q * 0.8 + vec2(-uT * 0.0055, uT * 0.0038)).rg - 0.5;
      float n = texture2D(uN, q + warp * vec2(0.19, 0.15)).r;
      // Toward the horizon each step strides further across the sheets, so they are thickened to match and dimmed to suit.
      float stride = w * inv * ${(0.17 / steps).toFixed(4)}, k = ${sharp.toFixed(1)} * (1.0 - 0.72 * smoothstep(0.05, 0.6, f)), thin = 1.0 / (1.0 + k * stride * stride);
      float d = abs(n - 0.5), sheet = exp(-d * d * k * thin) * sqrt(thin) * ${(Math.sqrt(sharp / 3000)).toFixed(3)} + 0.05 * exp(-d * 24.0);
      // Rays: brightness varies along the sheet but not with height, and ripples sideways.
      float ray = texture2D(uN, p * 0.085 + vec2(uT * 0.016, -uT * 0.010)).g, slow = texture2D(uN, q * 0.45 + uT * 0.004).g;
      // Surges of light that race along the curtains.
      float surge = smoothstep(0.50, 0.68, texture2D(uN, q * 1.1 + vec2(uT * 0.021, uT * 0.009)).r);
      float glow = sheet * mix(0.12, 1.25, smoothstep(0.32, 0.70, ray)) * (0.40 + 1.15 * smoothstep(0.34, 0.60, slow)) * (0.75 + 1.5 * surge);
      float reach = 0.75 + 2.7 * (1.0 - ray) - 0.35 * surge; // brighter rays stand taller
      vec3 hue = mix(vec3(0.05, 1.0, 0.36), vec3(0.04, 0.66, 0.62), smoothstep(0.12, 0.45, f));
      hue = mix(hue, vec3(0.62, 0.16, 0.95), smoothstep(0.26, 0.62, f)); hue = mix(hue, vec3(0.95, 0.10, 0.34), smoothstep(0.60, 1.0, f)); // violet, then crimson, at the top
      hue += vec3(0.85, 0.06, 0.42) * (0.6 + surge) * (1.0 - smoothstep(0.0, 0.07, f)); // pink hem
      sum += w * hue * glow * exp(-f * reach) * smoothstep(0.0, 0.05, f + 0.012);
    }
    sum *= ${(15).toFixed(1)} / float(${steps}) * smoothstep(0.015, 0.13, v.y);
    // Hold the brightest folds back just enough that they glow in colour instead of burning out to white.
    float top = max(sum.r, max(sum.g, sum.b)); sum = mix(vec3(dot(sum, vec3(0.33))), sum, 1.35);
    return max(sum, 0.0) / (1.0 + 0.85 * top);
  }`;
