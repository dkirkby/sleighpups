import * as THREE from 'three';
import { snowNoiseTexture } from '../fx/textures';
import type { Quality } from '../quality';
import { smoothstep } from '../utils';
import { rockGLSL } from './Rocks';
import type { Track } from './TrackSpline';

const S0 = -88, S1 = 2860;

/** Columns are dense across the run and spread out up the valley walls. */
function columns() {
  const c: number[] = [];
  for (let u = 0; u <= 8.3; u += 0.55) c.push(u);
  c.push(9.2, 10.2, 11.4, 13.2, 14.8, 17, 20, 24, 29, 35, 43, 53, 66, 82, 105, 135, 175, 230, 300, 390, 500);
  return [...c.slice(1).reverse().map((v) => -v), ...c];
}
/** Extra columns for a side route, as [share of its half width, metres beyond its edge]. */
const BAND: [number, number][] = [];
for (const e of [-1, 1]) { for (const f of e > 0 ? [0, 0.25, 0.5, 0.75] : [0.25, 0.5, 0.75]) BAND.push([e * f, 0]); for (const u of [0.05, 0.45, 0.85, 1.25, 1.65, 2.1, 2.6, 3.2, 4.2, 6.5, 10.5, 17, 26]) BAND.push([e, e * u]); }

/**
 * The valley as one height field, sheared to follow the run so quads never fold on tight bends.
 * Warm light spilling from arches and the village is baked per vertex, which costs nothing at run time.
 */
export function buildTerrain(track: Track, q: Quality) {
  const group = new THREE.Group();
  const cols = columns(), nc = cols.length + BAND.length * track.sides.length, xs = new Float64Array(nc);
  const rows = Math.floor((S1 - S0) / q.terrainStep) + 1;
  const z0 = track.centre(S0).z, z1 = track.centre(S1).z;
  const pos = new Float32Array(rows * nc * 3), uv = new Float32Array(rows * nc * 2), glow = new Float32Array(rows * nc), ground = new Float32Array(rows * nc * 2), lead = new Float32Array(rows * nc * 2);
  const arches = track.arches;

  let ai = 0;
  for (let r = 0; r < rows; r++) {
    const z = z0 + ((z1 - z0) * r) / (rows - 1);
    const s = track.sAtZ(z), cx = track.centre(s).x;
    // Every row takes the same number of columns in order from left to right, so the dense bands around the
    // side routes can swing in to meet the piste without tearing or folding the sheet.
    let m = 0; for (const u of cols) xs[m++] = cx + u;
    for (const side of track.sides) { const q = side.strip(z, cx); for (const [f, u] of BAND) { const e = Math.sign(u), back = Math.abs(u) > 0.1 ? q.back[e > 0 ? 1 : 0] : 0; xs[m++] = q.x + (f * q.half + u + e * (back - (Math.abs(u) < 0.5 ? 0.35 * Math.min(1, back) : 0))) / q.cos; } }
    xs.sort(); for (let c = 1; c < nc; c++) xs[c] = Math.max(xs[c], xs[c - 1] + 0.05);
    while (ai < arches.length - 1 && arches[ai].s < s - 24) ai++;
    for (let c = 0; c < nc; c++) {
      const i = r * nc + c, x = xs[c];
      const t = track.terrain(x, z);
      pos[i * 3] = x; pos[i * 3 + 1] = t.y; pos[i * 3 + 2] = z;
      uv[i * 2] = t.lat; uv[i * 2 + 1] = t.s; ground[i * 2] = t.rock; ground[i * 2 + 1] = t.shade;
      lead[i * 2] = 9; for (const side of track.sides) { const [off, plain] = side.tracks(t, x, z); if (plain) { lead[i * 2] = off; lead[i * 2 + 1] = plain; } }
      // Lumps catch the light and the hollows between them fall blue, or they would be hard to see coming.
      if (Math.abs(t.lat) < 8) ground[i * 2 + 1] += 0.09 - Math.min(0.2, track.bumps(t.s, t.lat) * 1.5); else if (t.side && Math.abs(t.sideLat) < t.side.halfWidth(t.sideS)) ground[i * 2 + 1] += 0.07 - Math.min(0.17, t.side.bumps(t.sideS, t.sideLat) * 1.3);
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
    g.setAttribute('aGround', new THREE.BufferAttribute(ground.slice(r0 * nc * 2, (r1 + 1) * nc * 2), 2));
    g.setAttribute('aLead', new THREE.BufferAttribute(lead.slice(r0 * nc * 2, (r1 + 1) * nc * 2), 2));
    // Far stretches skip rows. The first and last always stay, so neighbours still meet without a crack.
    const sheet = (by: number) => {
      const idx: number[] = [], h = new THREE.BufferGeometry(); for (const k in g.attributes) h.setAttribute(k, g.attributes[k]);
      for (let r = 0; r < n - 1; r += by) for (let c = 0; c < nc - 1; c++) { const i = r * nc + c, j = Math.min(n - 1, r + by) * nc + c; idx.push(i, i + 1, j, i + 1, j + 1, j); }
      h.setIndex(idx); return h;
    };
    const m = new THREE.Mesh(sheet(1), mat); m.userData.steps = [{ at: 110, geo: sheet(2) }, { at: 280, geo: sheet(4) }];
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

/**
 * Snow in all its moods. On the piste: wandering sled tracks that cross and fade, corduroy left by the groomer,
 * blue scoured ice, and loose drifts lying over the top. Off it: wind-carved ripples. Rock where it is too steep.
 */
export function snowMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xeaf1fb, roughness: 0.82, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: snowNoiseTexture() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aTrack, aGround, aLead; attribute float aGlow;
        varying vec2 vTrack, vGround, vLead; varying float vGlow; varying vec3 vWp, vWn;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTrack = aTrack; vGround = aGround; vLead = aLead; vGlow = aGlow; vWn = normal; vWp = (modelMatrix * vec4(position, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uNoise;
        varying vec2 vTrack, vGround, vLead; varying float vGlow; varying vec3 vWp, vWn;
        float gOn, gIce, gDrift, gRock, gDetail; vec2 gWander; // piste, ice, loose snow, bare rock, nearness
        // Old sled tracks. Each family drifts from side to side on its own, so they meet and part.
        float tracks(vec2 t) {
          float a = texture2D(uNoise, vec2((t.x + gWander.x * 9.0) * 0.115, t.y * 0.0019)).g;
          float b = texture2D(uNoise, vec2((t.x - gWander.x * 7.0 + gWander.y * 5.0) * 0.21 + 0.37, t.y * 0.0033)).r;
          return smoothstep(0.30, 0.52, min(a + 0.07, b));
        }
        // Three sleds turned off here before, each a pair of runners. x: how deep in a groove, y: on the lip thrown up beside one.
        vec2 grooves(float off, float s, float w) {
          vec2 g = vec2(0.0);
          for (int i = 0; i < 3; i++) {
            float k = float(i), x = abs(abs(off + 0.62 - k * 0.66 - 0.17 * sin(s * 0.055 + k * 2.3) - 0.07 * sin(s * 0.21 + k)) - 0.42);
            g = max(g, vec2(smoothstep(w, w * 0.3, x), smoothstep(w * 2.3, w * 1.5, x)));
          }
          return vec2(g.x, g.y * (1.0 - g.x));
        }
        // Height of the fine relief, in metres. Each part is only worked out where some of it will show.
        float relief(vec2 t, vec2 w, float rut) {
          float soft = texture2D(uNoise, w * 0.021).r * 0.75 + texture2D(uNoise, w * 0.083).g * 0.26 + texture2D(uNoise, w * 0.45).b * 0.028, off = soft * 0.66, on = 0.0;
          if (gOn < 1.0) { // ripples, long in one direction and short in the other, only where the wind gets at it
            vec4 gust = texture2D(uNoise, w * 0.0075 + 0.2); vec2 q = w + 7.0 * (gust.rg - 0.5);
            off += texture2D(uNoise, vec2(q.x * 0.04 + q.y * 0.03, q.y * 0.15 - q.x * 0.09)).g * smoothstep(0.42, 0.62, gust.g) * 0.17;
          }
          if (gOn > 0.0) on = soft * mix(0.24, 0.6, gDrift) + rut * 0.104 * (1.0 - 0.85 * gDrift) * (1.0 - 0.6 * gIce);
          return mix(off, on, gOn);
        }
        ${rockGLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float dist = length(vViewPosition); gDetail = 1.0 - smoothstep(25.0, 140.0, dist);
        vec4 broad = texture2D(uNoise, vec2(vTrack.x * 0.018 + 0.13, vTrack.y * 0.0062)), patchy = texture2D(uNoise, vec2(vTrack.x * 0.05, vTrack.y * 0.017 + 0.4));
        gOn = 1.0 - smoothstep(4.4, 7.6, abs(vTrack.x) + (patchy.r - 0.5) * 5.0);
        float lead = vLead.y * smoothstep(2.6, 1.5, abs(vLead.x)), wide = max(0.085, fwidth(vLead.x) * 0.9); vec2 groove = lead > 0.0 ? grooves(vLead.x, vTrack.y, wide) * lead * min(1.0, sqrt(0.085 / wide) * 1.25) : vec2(0.0);
        gIce = smoothstep(0.52, 0.60, broad.g * 0.6 + patchy.g * 0.4) * gOn * (1.0 - lead);
        gDrift = smoothstep(0.47, 0.62, broad.r * 0.55 + texture2D(uNoise, vWp.xz * 0.043).g * 0.45) * (1.0 - gIce);
        float groomed = smoothstep(0.50, 0.40, broad.r) * (1.0 - gIce) * (1.0 - gDrift) * gOn;
        gWander = texture2D(uNoise, vec2(vTrack.y * 0.0031, 0.31)).rg - 0.5;
        float rut0 = gOn > 0.0 ? mix(tracks(vTrack), 1.0, lead * 0.85) : 1.0;
        float pw = texture2D(uNoise, vWp.xz * 0.013).r;
        diffuseColor.rgb *= mix(vec3(0.84, 0.905, 1.0), vec3(1.0), smoothstep(0.3, 0.65, pw));
        diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.66, 0.77, 0.94), vec3(1.0), rut0), gOn * (1.0 - 0.8 * gDrift) * (1.0 - 0.45 * groomed));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.50, 0.66, 0.83), gIce * (0.35 + 0.65 * rut0));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.93, 0.955, 0.99), lead * smoothstep(1.9, 1.1, abs(vLead.x))) * mix(vec3(1.0), vec3(0.72, 0.80, 0.92), groove.x) * (1.0 + 0.05 * groove.y);
        float cord = sin(vTrack.x * 33.0) * groomed * (1.0 - smoothstep(7.0, 24.0, dist)); diffuseColor.rgb *= 1.0 + 0.07 * cord;
        gRock = vGround.x * smoothstep(0.90, 0.70, vWn.y + (texture2D(uNoise, vWp.xz * 0.11).g - 0.5) * 0.35);
        vec3 wn = normalize(vWn); float bed = gRock > 0.01 ? face(vWp, wn) : 0.5;
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.045, 0.05, 0.068), vec3(0.27, 0.275, 0.31), smoothstep(0.34, 0.72, bed)), gRock);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.8, 1.0), clamp(vGround.y * 1.6, 0.0, 1.0)) * (1.0 - vGround.y * 0.7);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.27 + 0.2 * patchy.r, gIce);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (gDetail > 0.0) {
          float e = 0.10;
          float h0 = relief(vTrack, vWp.xz, rut0);
          // The piste's own direction, near enough: tracks run along it, so only the slope across them matters.
          float rx = gOn > 0.0 ? tracks(vTrack + vec2(e, 0.0)) : 1.0;
          float hx = relief(vTrack, vWp.xz + vec2(e, 0.0), rx) - h0, hz = relief(vTrack, vWp.xz + vec2(0.0, e), rut0) - h0;
          vec3 bump = vec3(hx, 0.0, hz) / e * 0.85 * gDetail * (1.0 - gRock); bump.x += cos(vTrack.x * 33.0) * 0.16 * groomed * (1.0 - smoothstep(5.0, 18.0, dist));
          if (lead > 0.0 && wide < 0.3) { vec2 l = grooves(vLead.x - 0.03, vTrack.y, wide), r = grooves(vLead.x + 0.03, vTrack.y, wide); bump.x += ((l.x - r.x) * 0.026 + (r.y - l.y) * 0.011) / 0.06 * lead; }
          if (gRock > 0.01) { float s = 0.06; vec3 r = vec3(face(vWp + vec3(s, 0.0, 0.0), wn), face(vWp + vec3(0.0, s, 0.0), wn), face(vWp + vec3(0.0, 0.0, s), wn)) - bed; bump += r / s * 0.24 * gRock * (1.0 - smoothstep(20.0, 90.0, dist)); }
          normal = normalize(normal - (viewMatrix * vec4(bump, 0.0)).xyz);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.56, 0.2) * vGlow * 0.62;
        // Scoured ice picks up a sheen of the northern lights.
        totalEmissiveRadiance += vec3(0.01, 0.075, 0.055) * gIce * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.0);
        // Glints that wink as the view moves across the crystals.
        float sp = texture2D(uNoise, vWp.xz * 1.7).a;
        float tw = fract(sp * 37.0 + dot(normalize(vViewPosition), vec3(5.0, 9.0, 7.0)));
        totalEmissiveRadiance += vec3(0.9, 0.96, 1.0) * step(0.985, sp) * step(0.8, tw) * (1.0 - smoothstep(6.0, 34.0, dist)) * 1.3 * (1.0 - gRock) * (1.0 - gIce);`);
  };
  return mat;
}
