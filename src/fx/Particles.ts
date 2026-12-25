import * as THREE from 'three';
import type { Track } from '../track/TrackSpline';
import { softDot } from './textures';

/** Pooled CPU points: snow spray, landing puffs, fireworks. */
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

/** Endless snowfall: a box of flakes wrapped around the camera entirely on the GPU. */
export class Snowfall {
  readonly points: THREE.Points;
  private mat: THREE.ShaderMaterial;
  private drift = new THREE.Vector3();
  constructor(n: number) {
    const p = new Float32Array(n * 3), r = new Float32Array(n);
    for (let i = 0; i < n; i++) { p.set([Math.random() * 60, Math.random() * 30, Math.random() * 60], i * 3); r[i] = Math.random(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uCam: { value: new THREE.Vector3() }, uDrift: { value: this.drift }, uTime: { value: 0 }, uScale: viewScale },
      vertexShader: `attribute float aR; uniform vec3 uCam, uDrift; uniform float uTime, uScale; varying float vA;
        void main(){ vec3 box = vec3(60.0, 30.0, 60.0);
          vec3 p = position + uDrift * (0.7 + 0.6 * aR); p.x += sin(uTime * (0.6 + aR) + aR * 40.0) * 0.6;
          p = mod(p - uCam + box * 0.5, box) - box * 0.5 + uCam;
          vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; float d = -mv.z;
          gl_PointSize = clamp((0.035 + 0.05 * aR * aR) * uScale / max(d, 1.0), 1.2, 16.0);
          vA = smoothstep(1.0, 3.5, d) * (1.0 - smoothstep(20.0, 30.0, d)) * (0.45 + 0.5 * aR); }`,
      fragmentShader: `varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.12, r) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.86, 0.92, 1.0), a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
 }`,
    });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false;
  }
  update(cam: THREE.Vector3, dt: number) {
    this.drift.x += dt * 0.5; this.drift.y -= dt * 1.7; this.drift.z += dt * 0.25;
    this.mat.uniforms.uCam.value.copy(cam); this.mat.uniforms.uTime.value += dt;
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
  private pts: { s: number; l: number; on: boolean }[] = [];
  private last = -99;
  constructor(private track: Track) {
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
  update(s: number, lat: number, on: boolean, spread: number) {
    if (Math.abs(s - this.last) < 0.35) return;
    this.last = s; this.pts.push({ s, l: lat, on }); if (this.pts.length > this.n) this.pts.shift();
    const m = this.pts.length;
    for (let k = 0; k < 2; k++) for (let i = 0; i < this.n; i++) {
      const p = this.pts[Math.min(i, m - 1)], o = (k * this.n + i) * 3, l = p.l + (k ? 1 : -1) * spread;
      for (let j = 0; j < 3; j++) {
        const ll = l + (j - 1) * 0.085, w = this.track.toWorld(p.s, ll);
        this.pos.set([w.x, w.y + 0.025, w.z], (o + j) * 3);
        this.a[o + j] = j === 1 && p.on ? Math.min(1, i / 50) : 0;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aA.needsUpdate = true;
  }
}
