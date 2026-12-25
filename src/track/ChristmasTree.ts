import * as THREE from 'three';
import { softDot } from '../fx/textures';
import { mulberry32 } from '../utils';
import { litPineMaterial, PINE_H, pineGeometry, pineRadius } from './Pines';

const SIZE = 2.1;
/** Fairy lights: mostly warm white, the rest in the old colours. */
const HUES: [number, number, number][] = [[1.0, 0.62, 0.27], [1.0, 0.62, 0.27], [1.0, 0.66, 0.32], [1.0, 0.07, 0.05], [0.08, 0.85, 0.2], [0.1, 0.34, 1.0], [1.0, 0.38, 0.03]];

/** What a polished ball in a snowy square at night reflects: dark sky, bright snow, and lights all round. */
function shine() {
  const el = document.createElement('canvas'); el.width = el.height = 256; const c = el.getContext('2d')!, rnd = mulberry32(4);
  const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#3c4660'); g.addColorStop(0.42, '#59627a'); g.addColorStop(0.54, '#c9b9a4'); g.addColorStop(0.72, '#8f8a90'); g.addColorStop(1, '#4b4a58'); c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  const rim = c.createRadialGradient(128, 128, 60, 128, 128, 128); rim.addColorStop(0, 'rgba(0,0,0,0)'); rim.addColorStop(0.82, 'rgba(0,0,0,.45)'); rim.addColorStop(1, 'rgba(255,225,180,.35)'); c.fillStyle = rim; c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 46; i++) { const a = rnd() * 6.283, r = 40 + rnd() * 80, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, s = 2 + rnd() * 5, b = c.createRadialGradient(x, y, 0, x, y, s * 2); b.addColorStop(0, 'rgba(255,246,220,1)'); b.addColorStop(0.4, 'rgba(255,214,140,.8)'); b.addColorStop(1, 'rgba(255,190,100,0)'); c.fillStyle = b; c.fillRect(x - s * 2, y - s * 2, s * 4, s * 4); }
  const hi = c.createRadialGradient(88, 78, 2, 88, 78, 30); hi.addColorStop(0, '#fff'); hi.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = hi; c.fillRect(50, 40, 80, 80);
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** Bright core with four long fine rays. */
function flare() {
  const el = document.createElement('canvas'); el.width = el.height = 256; const c = el.getContext('2d')!; c.translate(128, 128); c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 120); g.addColorStop(0, 'rgba(255,235,190,.75)'); g.addColorStop(0.2, 'rgba(255,205,120,.25)'); g.addColorStop(1, 'rgba(255,180,80,0)'); c.fillStyle = g; c.fillRect(-128, -128, 256, 256);
  for (let i = 0; i < 8; i++) { c.save(); c.rotate((i * Math.PI) / 4); const L = i % 2 ? 62 : 126, r = c.createLinearGradient(0, 0, L, 0); r.addColorStop(0, 'rgba(255,240,205,.8)'); r.addColorStop(1, 'rgba(255,210,130,0)'); c.fillStyle = r; c.beginPath(); c.moveTo(0, -3); c.lineTo(L, 0); c.lineTo(0, 3); c.fill(); c.restore(); }
  const t = new THREE.CanvasTexture(el); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** The great tree in the square: dense dark boughs with lights strung along them, glass balls at the tips, gold beads looped round, and a star. */
export function decorateTree(clock: { value: number }) {
  const group = new THREE.Group(), rnd = mulberry32(25), boughs: THREE.Vector3[][] = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), k = new THREE.Vector3();
  const geo = pineGeometry(21, { whorls: 36, arms: 15, segs: 4, wide: 0.34, load: 0.1, bough: (p) => boughs.push(p) }); boughs.length -= 3; // not the leader

  const lights: { p: THREE.Vector3; c: number[]; r: number }[] = [], balls: { p: THREE.Vector3; r: number }[] = [];
  boughs.forEach((path, b) => {
    const tip = path[path.length - 1], reach = Math.hypot(tip.x, tip.z), n = Math.max(1, Math.round(reach * 2.1));
    for (let i = 0; i < n; i++) { const u = 1 - (i + rnd() * 0.6) * (0.36 / reach); if (u < 0.3) break; const f = u * (path.length - 1), j = Math.min(path.length - 2, Math.floor(f)), p = path[j].clone().lerp(path[j + 1], f - j); p.x += (rnd() - 0.5) * 0.16; p.z += (rnd() - 0.5) * 0.16; p.y += 0.03 + rnd() * 0.05; lights.push({ p, c: HUES[Math.floor(rnd() * HUES.length)], r: rnd() < 0.12 ? 0.062 : 0.032 + rnd() * 0.01 }); }
    if ((b * 7) % 5 < 2 && tip.y < PINE_H - 1.0) { const r = 0.062 + rnd() * 0.055; balls.push({ p: tip.clone().multiply(k.set(0.97, 1, 0.97)).setY(tip.y - r - 0.05), r }); }
  });

  // Light from the bulbs spills onto the needles round them.
  const pos = geo.attributes.position, lit = new Float32Array(pos.count * 3), cells = new Map<string, typeof lights>(), C = 0.45, key = (x: number, y: number, z: number) => `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`;
  for (const l of lights) { const id = key(l.p.x, l.p.y, l.p.z); if (!cells.has(id)) cells.set(id, []); cells.get(id)!.push(l); }
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const l of cells.get(key(x + a * C, y + b * C, z + c * C)) ?? []) { const d = (l.p.x - x) ** 2 + (l.p.y - y) ** 2 + (l.p.z - z) ** 2, g = Math.max(0, 1 - d / (C * C)) ** 2 * 0.75 / (1 + d * 40); for (let h = 0; h < 3; h++) lit[i * 3 + h] += l.c[h] * g; }
  }
  geo.setAttribute('aLit', new THREE.BufferAttribute(lit, 3));
  const tree = new THREE.Mesh(geo, litPineMaterial()); tree.castShadow = true; group.add(tree);

  // Each bulb breathes in its own time, and now and then one winks.
  const mat = new THREE.MeshBasicMaterial(); mat.onBeforeCompile = (s) => {
    s.uniforms.uT = clock; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; varying float vTw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat id = float(gl_InstanceID), ph = fract(sin(id * 12.9898) * 43758.5453); vTw = 0.82 + 0.18 * sin(uT * (1.2 + ph * 2.0) + ph * 40.0) - 0.7 * smoothstep(0.93, 1.0, sin(uT * (0.5 + ph * 0.6) + ph * 90.0));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTw;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTw;');
  };
  const bulbs = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 1), mat, lights.length), col = new THREE.Color();
  lights.forEach((l, i) => { bulbs.setMatrixAt(i, m.compose(l.p, q, k.setScalar(l.r))); bulbs.setColorAt(i, col.setRGB(l.c[0] * 2.4 + 0.12, l.c[1] * 2.4 + 0.08, l.c[2] * 2.4 + 0.05)); }); group.add(bulbs);

  const glass = new THREE.MeshMatcapMaterial({ matcap: shine() }), paints = [0xff3a30, 0xffc04a, 0xe8eefc, 0x3f7dff, 0xff4a42, 0xffd27a, 0x35c069];
  const baubles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 12), glass, balls.length); balls.forEach((b, i) => { baubles.setMatrixAt(i, m.compose(b.p, q, k.setScalar(b.r))); baubles.setColorAt(i, col.set(paints[Math.floor(rnd() * paints.length)])); }); group.add(baubles);
  // Beads in swags, winding down from the star.
  const string: THREE.Vector3[] = [], turns = 7.5, per = 9; for (let i = 0, n = 1500; i < n; i++) { const t = i / n, f = 0.9 - 0.86 * t ** 0.62, a = t ** 0.72 * turns * 6.283, sw = (t ** 0.72 * turns * per) % 1, r = pineRadius(f) * (0.98 - 0.05 * Math.sin(sw * Math.PI)); string.push(new THREE.Vector3(Math.cos(a) * r, 0.72 + f * (PINE_H - 1.5) - 0.42 * (1 - f) - Math.sin(sw * Math.PI) * 0.1, Math.sin(a) * r)); }
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.02, 7, 5), glass, string.length); string.forEach((p, i) => { beads.setMatrixAt(i, m.compose(p, q, k.setScalar(1))); beads.setColorAt(i, col.set(0xffc65a)); }); group.add(beads);

  // A faceted star, every face a slightly different gold.
  const face: number[] = [], tone: number[] = [], P = (i: number) => { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.17 : 0.42; return [Math.cos(a) * r, Math.sin(a) * r, 0]; };
  for (const z of [0.12, -0.12]) for (let i = 0; i < 10; i++) { const g = (i % 2 ? 2.7 : 1.5) * (z > 0 ? 1 : 0.8); for (const v of z > 0 ? [P(i), P(i + 1), [0, 0, z]] : [P(i + 1), P(i), [0, 0, z]]) { face.push(...v); tone.push(g, g * 0.66, g * 0.2); } }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(face, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3)); const star = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true })); star.position.y = PINE_H + 0.22; group.add(star);
  const ray = new THREE.Sprite(new THREE.SpriteMaterial({ map: flare(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.75 })); ray.position.copy(star.position); ray.scale.setScalar(2.8); group.add(ray);
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(1, 0.55, 0.2), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.05 })); aura.position.set(0, PINE_H * 0.42, 0); aura.scale.set(9, 12, 1); aura.renderOrder = 3; group.add(aura);

  group.scale.setScalar(SIZE); group.traverse((o) => { o.frustumCulled = false; });
  /** From far up the mountain the small things are left out, and each light stands in for its neighbours. */
  let was: boolean | undefined; group.userData.near = (on: boolean) => { if (on === was) return; was = on; tree.castShadow = baubles.visible = beads.visible = on; };
  return group;
}
