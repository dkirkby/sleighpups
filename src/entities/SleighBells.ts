import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BellRig, BELLS, STRAP } from '../physics/Bells';

const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};

/** The night as seen in polished brass: moon, northern lights, glow of the village, snow below. */
function reflections() {
  const t = canvas(256, 128, (g) => {
    const sky = g.createLinearGradient(0, 0, 0, 128);
    for (const [at, c] of [[0, '#0b1a3c'], [0.3, '#2c5a5e'], [0.4, '#3a2f6e'], [0.48, '#6d7fa8'], [0.5, '#f0c890'], [0.53, '#d8d4de'], [0.75, '#a79fb0'], [1, '#4d465c']] as const) sky.addColorStop(at, c);
    g.fillStyle = sky; g.fillRect(0, 0, 256, 128);
    const spot = (x: number, y: number, r: number, c: string) => { const s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, c); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); };
    for (const x of [40, 168]) spot(x, 30, 22, '#ffffff'); // moonlight
    for (let i = 0; i < 10; i++) spot(12 + i * 26, 57 + (i % 3) * 3, 7, i % 2 ? '#ffd9a0' : '#fff0d0'); // fairy lights
  });
  t.mapping = THREE.EquirectangularReflectionMapping; return t;
}

/** A bell of radius 1 hanging from the origin: two pressed halves, a seam, a loop, and crossed slits underneath. */
function bellGeometry() {
  const body = new THREE.SphereGeometry(1, 28, 20), seam = new THREE.TorusGeometry(1, 0.055, 6, 32).rotateX(Math.PI / 2), collar = new THREE.CylinderGeometry(0.2, 0.3, 0.16, 12).translate(0, 1.02, 0), loop = new THREE.TorusGeometry(0.2, 0.06, 6, 14).translate(0, 1.2, 0);
  for (const g of [seam, collar, loop]) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.13, 0.9); } // plain brass
  return mergeGeometries([body, seam, collar, loop])!.translate(0, -1.35, 0);
}
/** Slits running up from the bottom, each ending in a round hole. */
const slits = () => canvas(512, 256, (g) => {
  g.fillStyle = '#ffb240'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#080503';
  for (let y = 128; y < 256; y++) {
    const up = (255.5 - y) / 256 * Math.PI, wide = up < 0.95 ? 0.075 : Math.sqrt(Math.max(0, 0.17 ** 2 - (up - 1.05) ** 2)), w = Math.min(64, wide / Math.sin(up) / (2 * Math.PI) * 512);
    if (w) for (let k = 0; k <= 4; k++) g.fillRect(k * 128 - w, y, w * 2, 1);
  }
});
/** Red harness leather, stitched along both edges. */
const leather = () => canvas(256, 32, (g) => {
  g.fillStyle = '#8c1d18'; g.fillRect(0, 0, 256, 32);
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${i % 2 ? '255,150,120' : '20,0,0'},0.07)`; g.fillRect(Math.random() * 256, Math.random() * 32, 3, 1); }
  g.fillStyle = '#f0dcb4'; for (let x = 4; x < 256; x += 16) for (const y of [4, 26]) g.fillRect(x, y, 9, 2);
});

/** The bells as seen: brass on red straps along both rails and the tailboard, and a big pair at the prow. */
export class SleighBells {
  readonly group = new THREE.Group();
  private mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private spin = new THREE.Quaternion(); private e = new THREE.Euler(); private p = new THREE.Vector3(); private k = new THREE.Vector3(); private y = new THREE.Vector3(0, 1, 0);

  constructor() {
    const brass = new THREE.MeshStandardMaterial({ map: slits(), metalness: 1, roughness: 0.24, envMap: reflections(), envMapIntensity: 1.5 });
    this.mesh = new THREE.InstancedMesh(bellGeometry(), brass, BELLS.length); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.group.add(this.mesh);
    const map = leather(); map.wrapS = THREE.RepeatWrapping; const hide = new THREE.MeshStandardMaterial({ map, roughness: 0.55 });
    const strap = (long: number) => {
      const g = new THREE.BoxGeometry(long, 0.058, 0.014, 32, 1, 1), at = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < at.count; i++) { const f = at.getX(i) / long * 2; at.setY(i, at.getY(i) - STRAP.sag * (1 - f * f)); uv.setX(i, uv.getX(i) * long / 0.5); }
      g.computeVertexNormals(); const m = new THREE.Mesh(g, hide); m.castShadow = m.receiveShadow = true; this.group.add(m); return m;
    };
    for (const side of [-1, 1]) { const m = strap(STRAP.z0 - STRAP.z1 + 0.12); m.rotation.y = side * Math.PI / 2; m.position.set(side * STRAP.x, STRAP.y, (STRAP.z0 + STRAP.z1) / 2); }
    strap(1.1).position.set(0, STRAP.y, STRAP.tail);
    for (const b of BELLS) if (b.strap === 3) { const m = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 16), hide); m.scale.x = 0.7; m.rotation.y = Math.PI / 2; m.position.set(b.x, b.y + 0.035, b.z); this.group.add(m); }
    this.update();
  }
  update(rig?: BellRig) {
    BELLS.forEach((b, i) => {
      const now = rig?.bells[i]; this.q.setFromEuler(this.e.set(-(now?.b ?? 0), 0, now?.a ?? 0)).multiply(this.spin.setFromAxisAngle(this.y, i * 2.1));
      this.mesh.setMatrixAt(i, this.m.compose(this.p.set(b.x, b.y, b.z), this.q, this.k.setScalar(b.r)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
