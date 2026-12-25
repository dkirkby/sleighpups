import * as THREE from 'three';
import { snowNoiseTexture } from '../fx/textures';
import type { Quality } from '../quality';
import { smoothstep } from '../utils';
import type { Track } from './TrackSpline';

const S0 = -88, S1 = 2860;

/** Columns are dense across the run and spread out up the valley walls. */
function columns() {
  const c: number[] = [];
  for (let u = 0; u <= 12; u += 0.75) c.push(u);
  c.push(13.2, 14.8, 17, 20, 24, 29, 35, 43, 53, 66, 82, 105, 135, 175, 230, 300, 390, 500);
  return [...c.slice(1).reverse().map((v) => -v), ...c];
}

/**
 * The valley as one height field, sheared to follow the run so quads never fold on tight bends.
 * Warm light spilling from arches and the village is baked per vertex, which costs nothing at run time.
 */
export function buildTerrain(track: Track, q: Quality) {
  const group = new THREE.Group();
  const cols = columns(), nc = cols.length;
  const rows = Math.floor((S1 - S0) / q.terrainStep) + 1;
  const z0 = track.centre(S0).z, z1 = track.centre(S1).z;
  const pos = new Float32Array(rows * nc * 3), uv = new Float32Array(rows * nc * 2), glow = new Float32Array(rows * nc);
  const arches = track.arches;

  let ai = 0;
  for (let r = 0; r < rows; r++) {
    const z = z0 + ((z1 - z0) * r) / (rows - 1);
    const s = track.sAtZ(z), cx = track.centre(s).x;
    while (ai < arches.length - 1 && arches[ai].s < s - 24) ai++;
    for (let c = 0; c < nc; c++) {
      const i = r * nc + c, x = cx + cols[c];
      const t = track.terrain(x, z);
      pos[i * 3] = x; pos[i * 3 + 1] = t.y; pos[i * 3 + 2] = z;
      uv[i * 2] = t.lat; uv[i * 2 + 1] = t.s;
      let g = 0;
      for (let k = Math.max(0, ai - 1); k < Math.min(arches.length, ai + 3); k++) {
        const ds = t.s - arches[k].s, dl = Math.abs(t.lat - arches[k].lat);
        // Two pools at the feet and a softer wash beneath the crown.
        g += 0.75 / (1 + (ds * ds + (dl - 1.76) ** 2) * 0.55) + 0.4 / (1 + (ds * ds + dl * dl) * 0.09);
      }
      const dv = Math.hypot(t.s - 2285, t.lat);
      g += 0.34 * (1 - smoothstep(20, 130, dv));
      glow[i] = Math.min(1.3, g);
    }
  }

  const nor = new Float32Array(pos.length);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let r = 0; r < rows; r++) for (let c = 0; c < nc; c++) {
    const l = (r * nc + Math.max(0, c - 1)) * 3, rr = (r * nc + Math.min(nc - 1, c + 1)) * 3;
    const u = (Math.max(0, r - 1) * nc + c) * 3, d = (Math.min(rows - 1, r + 1) * nc + c) * 3;
    a.set(pos[rr] - pos[l], pos[rr + 1] - pos[l + 1], pos[rr + 2] - pos[l + 2]);
    b.set(pos[u] - pos[d], pos[u + 1] - pos[d + 1], pos[u + 2] - pos[d + 2]);
    b.cross(a).normalize();
    nor.set([b.x, b.y, b.z], (r * nc + c) * 3);
  }

  const mat = snowMaterial();
  const per = Math.round(80 / q.terrainStep);
  for (let r0 = 0; r0 < rows - 1; r0 += per) {
    const r1 = Math.min(rows - 1, r0 + per), n = r1 - r0 + 1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos.slice(r0 * nc * 3, (r1 + 1) * nc * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(r0 * nc * 3, (r1 + 1) * nc * 3), 3));
    g.setAttribute('aTrack', new THREE.BufferAttribute(uv.slice(r0 * nc * 2, (r1 + 1) * nc * 2), 2));
    g.setAttribute('aGlow', new THREE.BufferAttribute(glow.slice(r0 * nc, (r1 + 1) * nc), 1));
    const idx: number[] = [];
    for (let r = 0; r < n - 1; r++) for (let c = 0; c < nc - 1; c++) {
      const i = r * nc + c, j = i + nc;
      idx.push(i, i + 1, j, i + 1, j + 1, j);
    }
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

export function snowMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xeaf1fb, roughness: 0.82, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: snowNoiseTexture() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aTrack; attribute float aGlow;
        varying vec2 vTrack; varying float vGlow; varying vec3 vWp;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTrack = aTrack; vGlow = aGlow; vWp = (modelMatrix * vec4(position, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uNoise;
        varying vec2 vTrack; varying float vGlow; varying vec3 vWp;
        // Sled ruts: noise stretched along the run, only on the groomed snow.
        float rut(vec2 t, float w) {
          float a = texture2D(uNoise, vec2(t.x * 0.11, t.y * 0.0021)).g;
          float b = texture2D(uNoise, vec2(t.x * 0.33 + 0.37, t.y * 0.0043)).r;
          return (a * 0.65 + b * 0.35) * w;
        }
        float powder(vec2 p) {
          return texture2D(uNoise, p * 0.021).r * 1.1 + texture2D(uNoise, p * 0.083).g * 0.3 + texture2D(uNoise, p * 0.45).b * 0.03;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float onTrack = 1.0 - smoothstep(5.2, 8.2, abs(vTrack.x));
        float dist = length(vViewPosition);
        float detail = 1.0 - smoothstep(25.0, 130.0, dist);
        float r0 = rut(vTrack, 1.0);
        float ruts = smoothstep(0.42, 0.62, r0);
        diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.74, 0.83, 0.96), vec3(1.0), ruts), onTrack * 0.75);
        float pw = texture2D(uNoise, vWp.xz * 0.013).r;
        diffuseColor.rgb *= mix(vec3(0.86, 0.92, 1.0), vec3(1.0), smoothstep(0.3, 0.65, pw));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float e = 0.12;
          float p0 = powder(vWp.xz);
          vec2 g = vec2(powder(vWp.xz + vec2(e, 0.0)) - p0, powder(vWp.xz + vec2(0.0, e)) - p0) / e * mix(0.55, 0.18, onTrack);
          float e2 = 0.05;
          float dl = (rut(vTrack + vec2(e2, 0.0), 1.0) - r0) / e2 * 0.42 * onTrack;
          vec3 bump = vec3(g.x + dl, 0.0, g.y) * detail;
          normal = normalize(normal - (viewMatrix * vec4(bump, 0.0)).xyz);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.56, 0.2) * vGlow * 0.62;
        // Glints that wink as the view moves across the crystals.
        float sp = texture2D(uNoise, vWp.xz * 1.7).a;
        float tw = fract(sp * 37.0 + dot(normalize(vViewPosition), vec3(5.0, 9.0, 7.0)));
        totalEmissiveRadiance += vec3(0.9, 0.96, 1.0) * step(0.985, sp) * step(0.8, tw) * (1.0 - smoothstep(6.0, 34.0, dist)) * 1.3;`);
  };
  return mat;
}
