import * as THREE from 'three';
import type { Line } from '../track/Line';
import { softDot } from './textures';

/** Pooled CPU points: snow spray and landing puffs. */
export class Burst {
  private pos: Float32Array; private vel: Float32Array; private life: Float32Array; private max: Float32Array;
  private size: Float32Array; private size0: Float32Array; private col: Float32Array; private grav: Float32Array;
  private head = 0;
  readonly points: THREE.Points;
  private geo = new THREE.BufferGeometry();

  constructor(private n: number, additive: boolean, private grow: number) {
    this.pos = new Float32Array(n * 3).fill(-9999); this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1);
    this.size = new Float32Array(n); this.size0 = new Float32Array(n); this.col = new Float32Array(n * 4); this.grav = new Float32Array(n);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(this.geo, pointMaterial(additive));
    this.points.frustumCulled = false;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, c: THREE.Color, a: number, g = 7) {
    const i = this.head; this.head = (i + 1) % this.n;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = this.max[i] = life; this.size0[i] = size; this.grav[i] = g;
    this.col.set([c.r, c.g, c.b, a], i * 4); (this.alpha ??= new Float32Array(this.n))[i] = a;
  }
  private alpha?: Float32Array;
  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.size[i] = 0; continue; }
      this.life[i] -= dt;
      const j = i * 3, k = Math.exp(-dt * 1.7);
      this.vel[j] *= k; this.vel[j + 2] *= k; this.vel[j + 1] = this.vel[j + 1] * k - this.grav[i] * dt;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      const f = Math.max(0, this.life[i] / this.max[i]);
      this.size[i] = this.size0[i] * (1 + (1 - f) * this.grow);
      this.col[i * 4 + 3] = (this.alpha?.[i] ?? 1) * Math.min(1, f * 1.6);
    }
    for (const a of ['position', 'aSize', 'aColor']) this.geo.attributes[a].needsUpdate = true;
  }
  clear() { this.life.fill(0); }
}

const viewScale = { value: 800 };
/** Pixels to a radian, for sizing points by distance. */
export const pointScale = viewScale;
/** A hot pinpoint in a faint halo. */
export function softSpark() {
  const el = document.createElement('canvas'); el.width = el.height = 64; const c = el.getContext('2d')!, g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [t, a] of [[0, 1], [0.22, 0.95], [0.4, 0.35], [0.7, 0.09], [1, 0]]) g.addColorStop(t, `rgba(255,255,255,${a})`); c.fillStyle = g; c.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(el);
}
export function setPointScale(h: number, fov: number) { viewScale.value = h / (2 * Math.tan((fov * Math.PI) / 360)); }
let dot: THREE.Texture;
function pointMaterial(additive: boolean) {
  dot ??= softDot();
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uMap: { value: dot }, uScale: viewScale },
    vertexShader: `attribute float aSize; attribute vec4 aColor; uniform float uScale; varying vec4 vC;
      void main(){ vC = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = min(46.0, aSize * uScale / max(0.6, -mv.z)); vC.a *= smoothstep(2.0, 4.6, -mv.z); if (aSize <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: `uniform sampler2D uMap; varying vec4 vC; void main(){ float a = texture2D(uMap, gl_PointCoord).a * vC.a; if (a < 0.01) discard; gl_FragColor = vec4(vC.rgb, a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
 }`,
  });
}

/**
 * Endless heavy snowfall, entirely on the GPU. Two boxes of flakes are wrapped around the camera: big ones close by
 * and a finer, deeper veil beyond. Each flake is drawn out along the way it crosses the picture, as an eye or a
 * camera would see it, so a fast ride drives into the snow.
 */
export class Snowfall {
  readonly points: THREE.Points;
  private mat: THREE.ShaderMaterial;
  private drift = new THREE.Vector3(); private was = new THREE.Vector3(); private wind = new THREE.Vector3(); private t = 0;
  constructor(n: number) {
    const p = new Float32Array(n * 3), r = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { p.set([Math.random(), Math.random(), Math.random()], i * 3); r.set([Math.random(), Math.random() < 0.3 ? 0 : 1], i * 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.BufferAttribute(r, 2));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uCam: { value: new THREE.Vector3() }, uDrift: { value: this.drift }, uRel: { value: new THREE.Vector3() }, uTime: { value: 0 }, uScale: viewScale, uAmount: { value: 1 } },
      vertexShader: `attribute vec2 aR; uniform vec3 uCam, uDrift, uRel; uniform float uTime, uScale, uAmount; varying float vA; varying vec3 vS;
        void main(){ float far = aR.y, r = aR.x; vec3 box = mix(vec3(34.0, 20.0, 34.0), vec3(110.0, 46.0, 110.0), far);
          vec3 p = position * box + uDrift * (0.75 + 0.5 * r); p.x += sin(uTime * (0.6 + r) + r * 40.0) * 0.5; p.z += cos(uTime * (0.5 + r) + r * 70.0) * 0.4;
          p = mod(p - uCam + box * 0.5, box) - box * 0.5 + uCam;
          vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; float d = -mv.z;
          if (d < 0.5 || fract(r * 57.0) > uAmount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
          // Where it was when the shutter opened, in pixels from here.
          vec4 mb = viewMatrix * vec4(p + uRel, 1.0); vec2 s = (mv.xy / d - mb.xy / max(0.5, -mb.z)) * uScale;
          float size = clamp((mix(0.036, 0.078, far) + 0.060 * r * r) * uScale / d, 1.6, 15.0), len = min(length(s), 26.0);
          gl_PointSize = size + len; vS = vec3(len > 0.01 ? normalize(s) * vec2(1.0, -1.0) * len : vec2(0.0), size) / gl_PointSize;
          vA = smoothstep(1.0, 3.0, d) * (1.0 - smoothstep(0.36, 0.5, d / box.x)) * (0.55 + 0.45 * r) * mix(1.0, 0.85, far) * pow(size / (size + len), 0.6); }`,
      fragmentShader: `varying float vA; varying vec3 vS; void main(){ vec2 q = gl_PointCoord - 0.5; float l = dot(vS.xy, vS.xy), h = l > 0.0 ? clamp(dot(q, vS.xy) / l, -0.5, 0.5) : 0.0;
        float a = smoothstep(0.5, 0.0, length(q - vS.xy * h) / vS.z) * (1.0 - 0.75 * smoothstep(0.1, 0.5, abs(h))) * vA * 1.25; if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.86, 0.92, 1.0), a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
 }`,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false;
  }
  /** `amount` thins the snow out, from 1 (all of it) to 0. */
  update(cam: THREE.Vector3, dt: number, amount = 1) {
    // Gusts: the wind swings about and flurries come and go.
    this.t += dt; const { t } = this, gust = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.83 + 1);
    this.wind.set(1.0 + 2.6 * gust, -2.3 - 0.5 * gust, 0.5 + 0.9 * Math.sin(t * 0.29)); this.drift.addScaledVector(this.wind, dt);
    // How far a flake moves against the camera while the shutter is open; a cut to another place does not count.
    const u = this.mat.uniforms, rel = u.uRel.value as THREE.Vector3; rel.subVectors(cam, this.was); this.was.copy(cam); if (dt <= 0 || rel.length() > 45 * dt + 0.5) rel.set(0, 0, 0); else rel.divideScalar(dt); rel.sub(this.wind).multiplyScalar(0.009);
    u.uCam.value.copy(cam); u.uTime.value += dt; u.uAmount.value = amount;
  }
}

/** Thin wind streaks near the screen edges at high speed. Parented to the camera. */
export class SpeedLines {
  readonly mesh: THREE.InstancedMesh;
  private d: { a: number; r: number; z: number; v: number; l: number }[] = [];
  private o = new THREE.Object3D();
  private mat = new THREE.MeshBasicMaterial({ color: 0xe8f2ff, transparent: true, opacity: 0, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false });
  constructor(n = 26) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.012, 0, 1, -0.012, 0, 1], 3));
    this.mesh = new THREE.InstancedMesh(g, this.mat, n); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
    for (let i = 0; i < n; i++) this.d.push({ a: Math.random() * 6.28, r: 2.3 + Math.random() * 2, z: Math.random(), v: 0.7 + Math.random(), l: 0.8 + Math.random() * 1.8 });
  }
  update(amount: number, dt: number) {
    this.mat.opacity = amount * 0.34; this.mesh.visible = amount > 0.02;
    if (!this.mesh.visible) return;
    this.d.forEach((e, i) => {
      e.z += dt * e.v * (0.8 + amount * 2);
      if (e.z > 1) { e.z -= 1; e.a = Math.random() * 6.28; }
      this.o.position.set(Math.cos(e.a) * e.r * 1.5, Math.sin(e.a) * e.r, -9 + e.z * 8.5);
      this.o.rotation.set(0, 0, e.a + Math.PI / 2); this.o.scale.set(1, 1, e.l * (0.5 + amount));
      this.o.updateMatrix(); this.mesh.setMatrixAt(i, this.o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** The two grooves the runners press into fresh snow. */
export class RunnerTrail {
  readonly mesh: THREE.Mesh;
  private n = 220; private geo = new THREE.BufferGeometry();
  private pos: Float32Array; private a: Float32Array;
  private pts: { line: Line; s: number; l: number; on: boolean }[] = [];
  private last = -99;
  constructor() {
    this.pos = new Float32Array(this.n * 2 * 3 * 3); this.a = new Float32Array(this.n * 2 * 3);
    const idx: number[] = [];
    for (let k = 0; k < 2; k++) for (let i = 0; i < this.n - 1; i++) {
      const o = (k * this.n + i) * 3;
      idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4, o + 1, o + 4, o + 2, o + 2, o + 4, o + 5);
    }
    this.geo.setIndex(idx);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aA', new THREE.BufferAttribute(this.a, 1).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      vertexShader: 'attribute float aA; varying float v; void main(){ v = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float v; void main(){ gl_FragColor = vec4(0.10, 0.17, 0.33, v * 0.55);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }',
    }));
    this.mesh.frustumCulled = false;
  }
  reset() { this.pts = []; this.last = -99; this.a.fill(0); this.geo.attributes.aA.needsUpdate = true; }
  update(line: Line, s: number, lat: number, on: boolean, spread: number) {
    if (Math.abs(s - this.last) < 0.35) return;
    this.last = s; this.pts.push({ line, s, l: lat, on }); if (this.pts.length > this.n) this.pts.shift();
    const m = this.pts.length;
    for (let k = 0; k < 2; k++) for (let i = 0; i < this.n; i++) {
      const p = this.pts[Math.min(i, m - 1)], o = (k * this.n + i) * 3, l = p.l + (k ? 1 : -1) * spread;
      for (let j = 0; j < 3; j++) {
        const ll = l + (j - 1) * 0.085, w = p.line.toWorld(p.s, ll);
        this.pos.set([w.x, w.y + 0.025, w.z], (o + j) * 3);
        this.a[o + j] = j === 1 && p.on ? Math.min(1, i / 50) : 0;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aA.needsUpdate = true;
  }
}
