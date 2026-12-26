import * as THREE from 'three';
import { snowNoiseTexture } from '../fx/textures';
import { clamp, noise2, smoothstep } from '../utils';
import { carve } from './petroglyphs';
import { rockGLSL } from './Rocks';
import { NOOK, type Nook, type SideRoute } from './SideRoute';

const TALL = 4.5, LEAN = 0.13, NX = 44, NY = 20;

/**
 * The smooth face of dark rock at the back of a nook: a grid of points as
 * [along the route, out from the edge of the bed, up from its middle, how near the rim from 0 to 1].
 */
export function face(r: SideRoute, n: Nook) {
  const at = (x: number) => n.s + (x - 0.5) * NOOK.long, stand = (x: number) => NOOK.deep * (1 - x) + 0.3;
  // It rises straight out of the snow, whose height there depends on how the bed is banked.
  const snow = Array.from({ length: 12 }, (_, i) => { const x = i / 11, s = at(x); return r.surface(s, n.side * (r.halfWidth(s) + stand(x) * 0.85)) - r.centre(s).y; }), low = snow.reduce((a, b) => a + b, 0) / 12 - 0.1;
  const pts: [number, number, number, number][] = [];
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const x = i / NX, y = j / NY, h = low + TALL * y, s = at(x);
    // Broken edges, never square: chunks have fallen from the corners and along the top.
    const rough = 0.5 + 0.5 * noise2(s * 0.75 + n.scene * 7, h * 0.75) + 0.3 * noise2(s * 2.1, h * 2.1 + n.scene), corner = Math.hypot(Math.max(0, Math.abs(x - 0.5) - 0.36) / 0.14, Math.max(0, Math.abs(y - 0.5) - 0.3) / 0.2), rim = 1 - smoothstep(0, 0.035 + 0.085 * Math.max(0, rough) + 0.07 * Math.max(0, corner - 0.75), Math.min(x, 1 - x, (1 - y) * 0.45, y * 0.6 + 0.05));
    const front = stand(x) + LEAN * (h - low) + 0.05 * noise2(s * 0.7, h * 0.7 + n.scene * 3);
    pts.push([s, front + rim * rim * 2.2, h, rim]);
  }
  return pts;
}

/** Hang the panels on the walls. */
export function hang(r: SideRoute, scene: THREE.Object3D) {
  const sheet = carve(), map = new THREE.DataTexture(sheet.data, sheet.width, sheet.height, THREE.RedFormat); map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.anisotropy = 8; map.needsUpdate = true;
  const rows = Math.ceil(sheet.count / 2), mat = slabMaterial(map, rows);
  for (const p of r.nooks) {
    const pts = face(r, p), pos: number[] = [], uv: number[] = [], rim: number[] = [], idx: number[] = [], g = new THREE.BufferGeometry();
    pts.forEach(([s, u, h, e], k) => {
      const w = r.toWorld(s, p.side * (r.halfWidth(s) + u), r.centre(s).y + h), x = (k % (NX + 1)) / NX, y = Math.floor(k / (NX + 1)) / NY; pos.push(w.x, w.y, w.z); rim.push(e);
      const across = clamp(((p.side < 0 ? 1 - x : x) - 0.5) * 1.12 + 0.5, 0.002, 0.998), down = clamp(((1 - y) - 0.5) * 1.12 + 0.5, 0.002, 0.998);
      uv.push(((p.scene % 2) + across) / 2, (Math.floor(p.scene / 2) + down) / rows);
    });
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; if (p.side < 0) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aRim', new THREE.Float32BufferAttribute(rim, 1)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = 'carving'; m.userData.steps = [{ at: 170, geo: null }]; scene.add(m);
  }
}

/**
 * The same grey stone as the walls round it, a shade darker where its skin has weathered. The figures are cut
 * cleanly through to pale stone, with a shadow in the groove round them, and thousands of winters have dulled them unevenly.
 */
function slabMaterial(map: THREE.Texture, rows: number) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: snowNoiseTexture() }; sh.uniforms.uArt = { value: map };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aRim; varying float vRim; varying vec2 vArt; varying vec3 vWp, vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(position, 1.0)).xyz; vWn = normal; vArt = uv; vRim = aRim;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uNoise, uArt; varying float vRim; varying vec2 vArt; varying vec3 vWp, vWn; float gPeck;
        ${rockGLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wn = normalize(vWn); float f0 = face(vWp, wn), near = 1.0 - smoothstep(20.0, 70.0, length(vViewPosition)), old = texture2D(uNoise, vWp.zy * 0.13 + 0.4).g;
        float skin = 1.0 - smoothstep(0.1, 0.85, vRim + (f0 - 0.5) * 0.9);
        vec3 stone = mix(vec3(0.045, 0.05, 0.068), vec3(0.27, 0.275, 0.31), smoothstep(0.34, 0.72, f0));
        diffuseColor.rgb = stone * mix(1.0, 0.74 + 0.3 * old, skin);
        // Wear: broad patches a figure or so across, streaks where meltwater runs down, and pits where grains have dropped out.
        vec2 wall = vec2(vWp.x + vWp.z, vWp.y);
        float broad = smoothstep(0.33, 0.67, texture2D(uNoise, wall * 0.055 + 0.17).r), streak = smoothstep(0.32, 0.6, texture2D(uNoise, wall * vec2(0.36, 0.028) + 0.6).g), pits = smoothstep(0.3, 0.62, texture2D(uNoise, wall * 0.62).g * 0.55 + f0 * 0.45);
        float worn = (0.3 + 0.7 * broad) * (0.55 + 0.45 * streak) * (0.45 + 0.55 * pits);
        float art = texture2D(uArt, vArt).r, cut = smoothstep(0.17, 0.36, art) * skin;
        float groove = max(texture2D(uArt, vArt + vec2(0.0019, 0.0013)).r, texture2D(uArt, vArt - vec2(0.0019, 0.0013)).r); // the dark edge that makes a line look cut
        diffuseColor.rgb *= 1.0 - 0.62 * smoothstep(0.1, 0.5, groove) * skin * (1.0 - cut);
        gPeck = cut * (0.66 + 0.34 * smoothstep(0.1, 0.6, worn)) * (1.0 - 0.45 * smoothstep(0.42, 0.3, f0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.835, 0.79) * (0.56 + 0.44 * worn + 0.55 * (art - 0.62) + 0.35 * (f0 - 0.5)), gPeck);
        // Snow lies along the top, and has blown up against the foot as it has against the walls.
        float foot = smoothstep(0.5, 1.02, fract(vArt.y * ${rows.toFixed(1)}) + (old - 0.5) * 0.5 + (f0 - 0.5) * 0.35) * 0.72 * (1.0 - 0.85 * cut), rime = max(smoothstep(0.45, 0.75, wn.y + (f0 - 0.5) * 0.5) * vRim, foot); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.92, 1.0), rime);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float e = 0.05; vec3 g = vec3(face(vWp + vec3(e, 0.0, 0.0), wn), face(vWp + vec3(0.0, e, 0.0), wn), face(vWp + vec3(0.0, 0.0, e), wn)) - f0;
          normal = normalize(normal - (viewMatrix * vec4(g / e * mix(0.2, 0.07, skin) * near, 0.0)).xyz); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n        totalEmissiveRadiance += diffuseColor.rgb * gPeck * 0.34; // enough to be made out in the shade of the walls');
  };
  return m;
}
