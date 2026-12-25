import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { snowNoiseTexture } from '../fx/textures';
import { mulberry32, noise2 } from '../utils';

/** Bare rock, 0 dark to 1 light, projected from whichever side the surface faces. */
export const rockGLSL = /* glsl */`float face(vec3 p, vec3 n) {
          vec2 q = abs(n.x) > abs(n.z) ? p.zy : p.xy; q = mix(q, p.xz, step(0.75, abs(n.y))); q.y += q.x * 0.22;
          vec2 bend = (texture2D(uNoise, q * 0.06).rg - 0.5) * 0.35;
          float beds = texture2D(uNoise, (q + bend) * vec2(0.045, 0.40)).g, blocks = texture2D(uNoise, q * vec2(0.31, 0.17) + 0.3).g, grit = texture2D(uNoise, q * 0.83).r, sand = texture2D(uNoise, q * 2.9).b;
          return beds * 0.36 + blocks * 0.28 + grit * 0.24 + sand * 0.12;
        }`;

let material: THREE.MeshStandardMaterial | undefined;
/** Bedded, frost-cracked rock, with snow lying wherever it is flat enough to stay. */
export function rockMaterial() {
  if (material) return material;
  const m = (material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: snowNoiseTexture() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp, vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nmat4 at = modelMatrix * instanceMatrix;\n#else\nmat4 at = modelMatrix;\n#endif\nvWp = (at * vec4(position, 1.0)).xyz; vWn = normalize(mat3(at) * normal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uNoise; varying vec3 vWp, vWn; float gSnow;
        ${rockGLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wn = normalize(vWn); float f0 = face(vWp, wn), near = 1.0 - smoothstep(20.0, 90.0, length(vViewPosition));
        gSnow = smoothstep(0.50, 0.66, wn.y + (texture2D(uNoise, vWp.xz * 0.21).g - 0.5) * 0.7 + (f0 - 0.5) * 0.35);
        vec3 stone = mix(vec3(0.045, 0.05, 0.068), vec3(0.27, 0.275, 0.31), smoothstep(0.34, 0.78, f0));
        stone *= 0.75 + 0.6 * texture2D(uNoise, vWp.xz * 0.035 + vWp.y * 0.02).r;
        diffuseColor.rgb *= mix(stone, vec3(0.86, 0.92, 1.0), gSnow);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float e = 0.05; vec3 g = vec3(face(vWp + vec3(e, 0.0, 0.0), wn), face(vWp + vec3(0.0, e, 0.0), wn), face(vWp + vec3(0.0, 0.0, e), wn)) - f0;
          normal = normalize(normal - (viewMatrix * vec4(g / e * 0.22 * near * (1.0 - gSnow), 0.0)).xyz); }`);
  };
  return m;
}

/** A weathered, snow-capped boulder about 1 m in radius, split along rough bedding planes. */
export function rockGeometry(seed: number, detail: number) {
  const g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail); const p = g.attributes.position, v = new THREE.Vector3(), rnd = mulberry32(seed * 91 + 7);
  const cuts = Array.from({ length: 9 }, () => ({ n: new THREE.Vector3(rnd() * 2 - 1, rnd() * 1.4 - 0.5, rnd() * 2 - 1).normalize(), d: 0.62 + rnd() * 0.3 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const u = v.clone();
    for (const c of cuts) { const over = u.dot(c.n) - c.d; if (over > 0) u.addScaledVector(c.n, -over); } // slice flat faces off a ball
    const bed = 0.05 * Math.sign(Math.sin(u.y * 9 + seed)) * (1 - Math.abs(v.y));
    u.multiplyScalar(1 + 0.1 * noise2(v.x * 2.3 + seed * 5, v.z * 2.3 + v.y * 1.7) + 0.05 * noise2(v.x * 6 + seed, v.z * 6 - v.y * 5) + bed); p.setXYZ(i, u.x, u.y * 0.92, u.z);
  }
  // Shade it as one skin: the flat faces keep their edges because the shape itself has them.
  const flat = new THREE.BufferGeometry(); flat.setAttribute('position', g.attributes.position);
  const welded = mergeVertices(flat, 1e-3); welded.computeVertexNormals(); return welded;
}
