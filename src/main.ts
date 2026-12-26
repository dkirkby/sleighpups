import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import './styles.css';
import { CHALLENGE, CLOTH, COLORS, PHYS, TRACK } from './config';
import { buildKennel, Dog, DOGS, scarfTexture } from './entities/DogFactory';
import { Owls } from './entities/Owls';
import { PineCones } from './entities/PineCones';
import { Snowmen } from './entities/Snowmen';
import { loadWalker, Walkers } from './entities/Walkers';
import { DECK, RUNNER_X, Sled } from './entities/SledFactory';
import { AudioEngine } from './fx/AudioEngine';
import { CAROLS } from './fx/carols';
import { Fireworks } from './fx/Fireworks';
import { Burst, RunnerTrail, setPointScale, Snowfall, SpeedLines } from './fx/Particles';
import { softDot } from './fx/textures';
import { BellRig, STRAP } from './physics/Bells';
import { LightRope, ScarfTail } from './physics/Cloth';
import { DogPack } from './physics/DogPhysics';
import { autopilot, SledInput, SledPhysics } from './physics/SledPhysics';
import { isTouch, LEVELS, pickQuality, type Quality } from './quality';
import { Detail } from './track/Detail';
import { bulbMaterial, Lights } from './track/LightsBuilder';
import { buildSky, Props } from './track/PropsBuilder';
import { buildTerrain } from './track/TerrainBuilder';
import type { SideRoute } from './track/SideRoute';
import type { Obstacle } from './track/Line';
import { Track } from './track/TrackSpline';
import { Village } from './track/Village';
import { Diary } from './ui/Diary';
import { HUD } from './ui/HUD';
import { Loading, Stage } from './ui/Loading';
import { Thumbs } from './ui/Thumbs';
import { clamp, damp, lerp, smoothstep } from './utils';
import { warmUp } from './warmup';

/** `ready` is parked at the top, waiting for the player to set off. */
type State = 'title' | 'ready' | 'playing' | 'finished';
const params = new URLSearchParams(location.search);
const BEST_KEY = 'sleigh-pups-best';
/** Which way the moonlight comes from. */
const MOON = new THREE.Vector3(-40, 47, 44);

class Game {
  private q = pickQuality();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(58, 1, 0.25, 6000);
  private composer?: EffectComposer;
  private bloom?: UnrealBloomPass;
  private track = new Track(); sim = new SledPhysics(this.track);
  private pack = new DogPack();
  private sled!: Sled;
  /** All dogs in all poses: kennel[dog][seat]. `dogs` are the three riding now, front to back. */
  private kennel: Dog[][] = []; private dogs: Dog[] = []; order = [0, 1, 2];
  private scarves: { tails: ScarfTail[] }[] = []; private ropes: LightRope[] = [];
  private flow = new THREE.Vector3(); private sledWas = new THREE.Vector3(); private slopeQ = new THREE.Quaternion();
  private owls!: Owls; private snowmen!: Snowmen; private cones!: PineCones;
  private fur = { uWind: { value: 0 }, uTime: { value: 0 } };
  private lights!: Lights; private props!: Props; private village!: Village; private walkers?: Walkers; private detail!: Detail;
  private sky!: ReturnType<typeof buildSky>; private ambient = new THREE.HemisphereLight(0x7fa6e0, 0x8ea6cf, 1.15);
  private snowfall!: Snowfall; private spray = new Burst(2400, false, 1.3); private show = new Fireworks({ high: 42000, medium: 28000, low: 14000 }[this.q.name], { high: 1, medium: 0.75, low: 0.45 }[this.q.name], this.q.bloom);
  private lines = new SpeedLines(); private trail!: RunnerTrail;
  private moon = new THREE.DirectionalLight(0xc3d6ff, 2.5);
  private lantern = new THREE.PointLight(0xffb660, 4, 8, 1.6);
  private audio = new AudioEngine(); private jingle = new BellRig();
  private hud!: HUD;
  state: State = 'title';
  private keys = new Set<string>();
  private thumbs = new Thumbs();
  private wantBoost = false;
  private coat = 0; private acc = 0; private last = 0; private t = 0;
  private shake = 0; private bark = 0; private lowCam = true; private camReady = false;
  private camPos = new THREE.Vector3(); private camAim = new THREE.Vector3();
  private bestTime: number | null = Number(localStorage.getItem(BEST_KEY)) || null;
  private finishedFor = 0;
  private frames: number[] = [];
  auto = params.has('auto');
  paused = false;
  /** The system has taken the graphics back, as phones do when short of memory; nothing can be drawn until it returns them. */
  private lost = false;
  /** Out of sight since the last frame, when browsers stop drawing: a long gap then is no stall. */
  private away = false; private diary = new Diary(params.has('debug'));

  constructor() {
    const canvas = document.getElementById('view') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.q.bloom, powerPreference: 'high-performance' });
    this.renderer.info.autoReset = false; this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    canvas.addEventListener('webglcontextlost', () => this.lose()); canvas.addEventListener('webglcontextrestored', () => void this.regain());
  }

  /** Build the world a piece at a time, telling `stage` what comes next so the loading screen can keep up. */
  async build(stage: Stage) {
    const { scene } = this, walker = loadWalker(); // fetched while the rest is built
    await stage('sky');
    this.sky = buildSky(this.q.auroraSteps); scene.fog = new THREE.FogExp2(COLORS.fog, 0.0017);
    scene.fog.color.setRGB(0.15, 0.25, 0.42);
    await stage('snow'); scene.add(this.sky, buildTerrain(this.track, this.q));
    await stage('lights'); this.lights = new Lights(this.track, scene);
    await stage('pines'); this.props = new Props(this.track, scene, this.q);
    await stage('village'); this.village = new Village(this.track, scene, this.q.bloom);

    // Cool twilight against warm bulbs is the whole look.
    scene.add(this.ambient);
    this.moon.castShadow = true;
    const sc = this.moon.shadow; sc.mapSize.set(this.q.shadowSize, this.q.shadowSize);
    sc.camera.left = -34; sc.camera.right = 34; sc.camera.top = 46; sc.camera.bottom = -22; sc.camera.near = 1; sc.camera.far = 170; sc.bias = -0.0006; sc.normalBias = this.q.shadowSize < 2048 ? 0.14 : 0.06; sc.radius = 5;
    scene.add(this.moon, this.moon.target);

    await stage('pups'); this.sled = new Sled();
    this.kennel = buildKennel(this.q.furShells, this.fur);
    this.kennel.forEach((poses) => poses.forEach((d, i) => { d.root.position.set([-0.1, 0.05, 0.09][i], DECK, [-0.5, 0.47, 1.42][i]); this.sled.bed.add(d.root); }));
    // Two loose scarf ends per dog, one long and one short, and two strings of lights off the tailboard.
    this.scarves = DOGS.map((spec) => {
      const map = scarfTexture(spec.scarf);
      const tails = [new ScarfTail(map, 15, 0.98, 0.135, new THREE.Vector3(-0.02, 0.01, 0.03)), new ScarfTail(map, 10, 0.62, 0.125, new THREE.Vector3(-0.03, -0.035, 0.0))];
      tails.forEach((t) => scene.add(t.mesh)); return { tails };
    });
    const dot = softDot(), snowAt = (x: number, z: number) => { const p = this.track.project(x, z); return Math.abs(p.lat) < 9 ? this.track.surface(p.s, p.lat) : this.track.terrain(x, z).y; };
    this.ropes = [-1, 1].map((side) => new LightRope(27, side < 0 ? 4.7 : 5.2, side, COLORS.bulbs, bulbMaterial(), dot, snowAt));
    this.ropes.forEach((r) => scene.add(r.group));
    this.cones = new PineCones(this.track, scene, snowAt); this.cones.onKick = (at, hard) => this.audio.cone(at, hard);
    await stage('snowmen'); this.snowmen = new Snowmen(this.track, snowAt); this.snowmen.place(this.sim.snowmen); scene.add(this.snowmen.group);
    await stage('walkers'); const model = await walker; if (model) { this.walkers = new Walkers(this.track, scene, model); this.walkers.onTread = (at, d) => { if (d < 320) this.audio.tread(at, d / 340); }; }
    await stage('owls'); this.owls = new Owls(this.track, scene);
    this.owls.onHoot = (kind, at, volume, delay) => this.audio.hoot(kind, at, volume, delay);
    this.lantern.position.set(0, 1.75, -2.5); this.sled.root.add(this.lantern);
    scene.add(this.sled.root);

    this.detail = new Detail(scene);
    this.snowfall = new Snowfall(this.q.snow); this.trail = new RunnerTrail();
    scene.add(this.snowfall.points, this.spray.points, this.show.points, this.trail.mesh, this.camera);
    this.camera.add(this.lines.mesh);

    const far = (at: THREE.Vector3) => at.distanceTo(this.camera.position) / 340;
    this.show.onLaunch = (at) => this.audio.launch(at, far(at)); this.show.onBurst = (at, size) => this.audio.boom(at, far(at), size); this.show.onCrackle = (at) => this.audio.crackle(at, far(at));
    this.show.onName = (dog) => { const seat = this.order.indexOf(dog); this.audio.cheer(this.village.origin.clone().setY(this.village.origin.y + 30)); this.woof(seat, 1.05, 0.45); this.woof(seat, 1.15, 0.75, 0.8); this.pack.excite(1.2); };
    this.hud = new HUD(isTouch(), this.bestTime);
    this.hud.setMuted(this.audio.muted);
    this.shuffle();
    this.hud.onStart = () => this.start(); this.hud.onRestart = () => this.restart(); this.hud.onPause = () => this.pause(!this.paused); this.hud.onMute = () => { this.audio.unlock(); return this.audio.toggleMute(); };
    this.setupComposer();
    addEventListener('resize', () => { this.resize(); if (this.paused && !this.lost) this.render(); }); this.resize();
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.pause(true); this.away = true; } });
    this.poseSled(0);
    // Shaders depend on where they draw to, so warm them up aimed at the same buffer the game will use.
    await stage('shaders'); if (this.composer) this.renderer.setRenderTarget(this.composer.readBuffer);
    await this.renderer.compileAsync(scene, this.camera); this.renderer.setRenderTarget(null); this.audio.prepare();
    await stage('frame'); this.tick(1 / 60); await this.warm(); this.tick(1 / 60); this.render(); this.renderer.getContext().finish();
  }
  /** Get every last thing ready to draw. Dogs in other seats are left out: they share all but their shapes with those riding. */
  private async warm() {
    const spare = new Set<THREE.Object3D>(this.kennel.flat().filter((d) => !this.dogs.includes(d)).map((d) => d.root));
    this.village.update(this.village.origin, 0); // as if we were there, shadows and all
    await warmUp(this.renderer, this.scene, this.camera, this.composer?.readBuffer ?? null, (o) => spare.has(o));
    this.village.update(this.camera.position, 0);
  }
  private lose() {
    this.lost = true; this.diary.note(`graphics lost, ${this.where()}`); this.pause(true); this.hud?.waiting(true);
  }
  /** Three.js has started afresh by now. Ask for less this time, and get everything ready again before going on. */
  private async regain() {
    const began = performance.now(); if (this.hud) { if (this.q.name !== 'low') this.lower(LEVELS.low); await this.warm(); this.tick(0); this.render(); }
    this.lost = this.renderer.getContext().isContextLost(); this.frames = []; if (this.lost) return;
    this.hud?.waiting(false); this.diary.note(`graphics back after ${Math.round(performance.now() - began)} ms`);
  }
  private where() { return `${this.state} at ${Math.round(this.sim.progress)} m, ${this.q.name}`; }

  /** Everything is ready and drawn: go. */
  run() {
    this.bindInput(this.renderer.domElement);
    if (this.auto) this.start();
    if (params.has('s')) this.jump(Number(params.get('s')));
    requestAnimationFrame((n) => { this.last = n; this.loop(n); });
  }

  private setupComposer() {
    this.composer?.dispose(); this.composer = undefined; this.ropes.forEach((r) => { r.spill = this.q.bloom ? 1 : 0.16; });
    if (!this.q.bloom) return;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.q.pixelRatio >= 1.5 ? 2 : 4 }); // small pixels need less smoothing
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.62, 0.95);
    this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
  }
  /**
   * Settle for lower quality. Everything goes on being drawn to the same kind of buffer, even once there is no glow to add:
   * drawing straight to the screen instead would need every program made again, a stop of several seconds on a phone.
   */
  private lower(q: Quality) {
    this.q = q; if (this.bloom) this.bloom.enabled = q.bloom; if (!q.bloom) this.ropes.forEach((r) => { r.spill = 0.16; });
    this.resize(); this.diary.note(`down to ${q.name}, ${this.where()}`);
  }

  private resize() {
    const w = innerWidth, h = innerHeight; if (!w || !h) return;
    this.renderer.setPixelRatio(this.q.pixelRatio); this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.q.pixelRatio); this.composer?.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- input
  private bindInput(canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.code;
      if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k) && !this.paused) e.preventDefault();
      if (e.repeat) return;
      this.audio.unlock(); this.keys.add(k);
      const act = k === 'Space' || k === 'Enter';
      if (k === 'KeyP' || k === 'Escape') { this.pause(!this.paused); return; }
      if (k === 'KeyM') { this.hud.setMuted(this.audio.toggleMute()); return; }
      if (k === 'KeyR' && this.state !== 'title') { this.restart(); return; }
      if (this.paused) { if (act && !(document.activeElement instanceof HTMLButtonElement)) { e.preventDefault(); this.pause(false); } return; } // else the button in focus answers
      if (this.state === 'title' || this.state === 'ready') { if (act) { e.preventDefault(); this.start(); } }
      else if (this.state === 'finished') { if (act && this.finishedFor > 1.2) { e.preventDefault(); this.restart(); } }
      else if (k === 'Space') this.pressBoost();
      if (k === 'KeyC') this.lowCam = !this.lowCam;
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.thumbs.clear(); });
    canvas.addEventListener('pointerdown', (e) => { this.audio.unlock(); this.thumbs.press(e.pointerId, e.clientX, innerWidth, performance.now()); });
    addEventListener('pointermove', (e) => this.thumbs.move(e.pointerId, e.clientX, performance.now()));
    for (const t of ['pointerup', 'pointercancel'] as const) addEventListener(t, (e) => { this.thumbs.lift(e.pointerId); });
    addEventListener('contextmenu', (e) => e.preventDefault());
    document.getElementById('boostbtn')!.addEventListener('pointerdown', (e) => { e.preventDefault(); this.audio.unlock(); this.pressBoost(); });
  }
  private pressBoost() {
    if (this.sim.boost >= 100) this.wantBoost = true;
    else { this.woof(this.any(), 1.05, 0, 0.7); this.bark = 0.7; }
  }
  private any() { return Math.floor(Math.random() * 3); }
  /** Whoever sits in `seat` barks, in their own voice. */
  private woof(seat: number, lift = 1, delay = 0, v = 1) { this.audio.bark(seat, this.order[seat], lift, delay, v); }
  private input(): SledInput {
    if (this.auto) return autopilot(this.sim);
    let steer = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer += 1;
    return { steer: clamp(steer + this.thumbs.steer(performance.now()), -1, 1), boost: this.wantBoost };
  }

  // ---------------------------------------------------------------- state
  private yips = [0, 0, 0]; private yelped = { t: -9, force: 0 };
  /** Little yelps at a knock, in proportion to its `jolt` in m/s: one pup squeaks at a clipped gate, all three cry out at a tree. */
  private yelp(jolt: number, side: number) {
    const force = clamp(jolt / CHALLENGE.worstJolt, 0.1, 1); this.pack.flinch(force, side);
    // Rattling along the fence is one fright, not twenty, unless it gets worse.
    if (this.t - this.yelped.t < 0.45 && force < this.yelped.force * 1.3) return; this.yelped = { t: this.t, force };
    const first = this.any(), many = force > 0.55 ? 3 : force > 0.25 ? 2 : 1;
    for (let i = 0; i < many; i++) { const seat = (first + i) % 3, wait = 0.05 + i * (0.09 + Math.random() * 0.05); this.audio.yelp(seat, this.order[seat], force * (1 - 0.22 * i), wait); if (force > 0.75 && i === 0) this.audio.yelp(seat, this.order[seat], force * 0.6, wait + 0.34); this.yips[seat] = 0.25 + 0.25 * force + wait; }
  }
  /** Reseat the dogs at random, never in the order they just rode in. */
  shuffle(fixed?: number[]) {
    const all = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].filter((o) => o.join() !== this.order.join() || !this.dogs.length);
    this.order = fixed ?? all[Math.floor(Math.random() * all.length)];
    this.kennel.forEach((poses) => poses.forEach((d) => { d.root.visible = false; }));
    this.dogs = this.order.map((dog, seat) => this.kennel[dog][seat]); this.dogs.forEach((d) => { d.root.visible = true; });
    this.hud.setOrder(this.order); this.settle();
  }
  /** Forget cloth and rope motion after a teleport. */
  private settle() { this.scarves.forEach((s) => s.tails.forEach((t) => t.reset())); this.ropes.forEach((r) => r.reset()); this.owls.restart(); }

  /** Set off down the mountain. */
  start() {
    if (this.state !== 'title' && this.state !== 'ready') return;
    this.audio.unlock(); this.pause(false); this.prepare(); this.sim.launch();
    this.state = 'playing'; this.hud.show('playing');
    (document.activeElement as HTMLElement | null)?.blur();
    this.bark = 1; this.woof(0, 1.05); this.woof(2, 1, 0.2);
  }
  /** Back to the top with a reshuffled pack. Nothing moves until the player says so. */
  restart() {
    this.pause(false); this.dealt = false; this.prepare(); this.camReady = false; this.shuffle();
    this.state = 'ready'; this.hud.show('ready'); this.hud.update(this.sim, 9);
    if (this.auto) this.start();
  }
  private dealt = false;
  /** A clean slate and fresh snowmen, laid out once per ride. */
  private prepare() {
    if (this.dealt) return; this.dealt = true;
    this.sim.deal(Math.floor(Math.random() * 2 ** 31)); this.snowmen.place(this.sim.snowmen);
    this.sim.reset(); this.pack.reset(); this.jingle.reset(); this.lights.reset(); this.props.reset(); this.cones.reset(); this.trail.reset(); this.spray.clear(); this.show.clear();
    this.concert = { next: 0, wait: 0 }; this.audio.hush();
    this.sniffed = undefined; this.wantBoost = false; this.acc = 0; this.shake = 0; this.finishedFor = 0;
  }
  /** Freeze or carry on. Only a ride in progress can be paused. */
  pause(on: boolean) {
    if (on === this.paused || (on && this.state !== 'playing')) return;
    this.paused = on; this.keys.clear(); this.thumbs.clear(); this.hud.pause(on); this.audio.hold(on);
  }
  jump(s: number, route?: number) { this.concert = { next: 0, wait: 0 }; this.audio.hush(); this.state = 'playing'; this.hud.show('playing'); this.sim.placeAt(s, 19, route === undefined ? this.track : this.track.sides[route]); this.snowmen.place(this.sim.snowmen); this.pack.reset(); this.jingle.reset(); this.trail.reset(); this.camReady = false; this.settle(); }
  /** The way down the sled is on now; distances along the run are measured on it. */
  private get line() { return this.sim.line; }

  /** A point beside or above the line being ridden, in the world. */
  private spot(s: number, lat: number, up: number) { const w = this.line.toWorld(s, lat); return new THREE.Vector3(w.x, w.y + up, w.z); }

  private events() {
    for (const e of this.sim.events) switch (e.type) {
      case 'arch':
        if (e.hit) { this.lights.collect(e.index); this.audio.arch(this.sim.lights, this.spot(this.track.arches[e.index].s, this.track.arches[e.index].lat, 2.6)); this.pack.excite(0.7); if (this.sim.boost >= 100) this.hud.toast('Boost ready!', 'warm'); }
        break;
      case 'gate':
        const gate = this.track.gates[e.index]; if (e.hit) this.audio.gate(this.spot(gate.s, gate.lat, 1));
        if (e.cane) { this.props.knock(e.index, e.cane); this.yelp(e.jolt, e.cane); this.audio.cane(this.spot(gate.s, gate.lat + e.cane * CHALLENGE.gateGap / 2, 0.8)); this.shake = Math.max(this.shake, 0.25); this.puff(16, 1.4); }
        break;
      case 'jump': this.pack.excite(0.6); this.woof(this.any(), 1.15, 0.1, 0.6); break;
      case 'land':
        this.audio.thud(e.impact / 7); this.shake = Math.max(this.shake, Math.min(1, e.impact * 0.12)); this.puff(60 + e.impact * 22, 1 + e.impact * 0.3);
        if (e.crooked) this.hud.toast('Crooked landing!'); else if (e.air > 1) this.hud.toast('Big air!', 'warm');
        break;
      case 'bump': this.audio.thud(e.impact / 9); this.puff(14 + e.impact * 10, 0.9); this.shake = Math.max(this.shake, e.impact * 0.045); break;
      case 'wall': this.audio.thud(e.impact / 5, e.side); this.yelp(e.jolt, e.side); this.shake = Math.max(this.shake, 0.4); this.puff(80, 1.7, e.side); break;
      case 'snowman': {
        this.beam.setFromMatrixColumn(this.sled.root.matrixWorld, 0).setY(0).normalize();
        this.snowmen.burst(e.index, this.flow, { x: this.beam.x * e.side, z: this.beam.z * e.side, bite: e.bite, speed: e.speed });
        this.audio.snowman(clamp(e.speed / 18, 0.4, 1) * (0.55 + 0.45 * e.bite), this.manAt(e.index)); this.yelp(e.jolt, e.side * (1 - e.bite)); this.pack.excite(0.5 + 0.4 * e.bite); this.shake = Math.max(this.shake, 0.3 + 0.4 * e.bite); if (e.bite >= 0.8) this.hud.toast('Snowman!'); break;
      }
      case 'brush': this.beam.setFromMatrixColumn(this.sled.root.matrixWorld, 0).setY(0).normalize(); this.snowmen.brush(e.index, e.side, this.beam, this.flow); this.audio.snap(this.manAt(e.index)); break;
      case 'knock':
        if (e.what.hoop) { this.clang(e.what, e.side, e.jolt); break; }
        this.audio.thud(0.5 + e.impact / 16, e.side); if (e.what.kind === 'pine') this.audio.snap(this.spot(e.what.s, e.what.lat, 1.8)); this.yelp(e.jolt, e.side); this.pack.excite(0.7); this.shake = Math.max(this.shake, 0.35 + e.impact * 0.02); this.puff(90, 1.8, e.side);
        if (e.what.kind === 'pine') this.shed(e.what); break;
      case 'line': if (e.line !== this.track) { this.hud.toast('Off piste!', 'warm'); this.woof(0, 1.1, 0.3, 0.8); this.pack.excite(0.8); this.owls.soon(); } break;
      case 'boost': this.audio.whoosh(); this.woof(0, 1.05); this.woof(1, 1.05, 0.16); this.woof(2, 1.05, 0.3); this.woof(0, 1.12, 0.44, 0.7); this.bark = 1.6; this.pack.excite(1.2); this.hud.toast('WOOF!', 'warm'); this.puff(130, 2); break;
      case 'wobble': this.audio.wobble(); this.woof(this.any(), 1.25, 0.2, 0.6); this.hud.toast('Whoa, pups!'); this.puff(240, 2.4); this.shake = 0.6; break;
      case 'finish': {
        const best = !this.auto && (!this.bestTime || this.sim.time < this.bestTime);
        if (best) { this.bestTime = this.sim.time; localStorage.setItem(BEST_KEY, String(this.sim.time)); this.hud.setBest(this.bestTime); }
        this.state = 'finished'; this.finishedFor = 0; this.audio.finish(this.village.origin.clone().setY(this.village.origin.y + 7)); [1.5, 1.75, 2].forEach((d, i) => this.woof((i * 2) % 3, 1, d)); this.pack.excite(1.4);
        this.show.start(this.village.origin, this.order); this.hud.finish(this.sim, best); setTimeout(() => { if (this.state === 'finished') this.hud.show('finished'); }, 1500);
      }
    }
    this.sim.events = [];
  }

  /** Middle of snowman `i`, wherever it stands. */
  private manAt(i: number) { const m = this.sim.snowmen[i], w = (m.line ?? this.track).toWorld(m.s, m.lat); return new THREE.Vector3(w.x, w.y + 0.9, w.z); }

  private white = new THREE.Color(0.62, 0.74, 0.95);
  private v = new THREE.Vector3(); private beam = new THREE.Vector3();
  /** Burst of loose snow around the runners. */
  private puff(n: number, power: number, side = 0) {
    const o = this.sled.root.position, th = this.line.heading(this.sim.s), f = this.sim.v * 0.55;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, r = 0.4 + Math.random() * 0.8, sp = power * (0.5 + Math.random() * 1.4);
      this.spray.emit(o.x + Math.cos(a) * r + Math.cos(th) * side * 0.8, o.y + 0.08, o.z + Math.sin(a) * r * 1.7 + Math.sin(th) * side * 0.8,
        Math.cos(a) * sp + Math.sin(th) * f, 0.8 + Math.random() * power * 1.5, Math.sin(a) * sp - Math.cos(th) * f, 0.03 + Math.random() ** 2 * 0.13, 0.5 + Math.random() * 0.7, this.white, 0.75);
    }
  }
  /** A hoop takes a blow on one leg: it rocks, its lights rattle, and a few bulbs burst. */
  private clang(what: Obstacle, side: number, jolt: number) {
    const hard = clamp(jolt / 7, 0.15, 1), { arch, leg } = what.hoop!, w = this.line.toWorld(what.s, what.lat), th = this.line.heading(what.s), f = this.sim.v * 0.4;
    this.lights.strike(arch, leg, side, hard); this.audio.thud(0.3 + 0.5 * hard, side); this.audio.hoop(this.spot(what.s, what.lat, leg ? 1.2 : 2.8), hard); this.yelp(jolt, side);
    this.pack.excite(0.5); this.shake = Math.max(this.shake, 0.28 + 0.35 * hard); this.puff(30 + 60 * hard, 1.6, side);
    for (let i = 0; i < 10 + 26 * hard; i++) { const a = Math.random() * 6.28, sp = 0.6 + Math.random() * 2.2; this.spray.emit(w.x, w.y + (leg ? 0.3 : 2.4) + Math.random() * (leg ? 1.6 : 0.5), w.z, Math.cos(a) * sp + Math.sin(th) * f, 0.4 + Math.random() * 2, Math.sin(a) * sp - Math.cos(th) * f, 0.02 + Math.random() * 0.03, 0.4 + Math.random() * 0.6, this.ember, 1); }
  }
  private ember = new THREE.Color(2.6, 1.5, 0.55);
  /** A bumped tree drops the snow off its boughs. */
  private shed(tree: Obstacle) {
    const w = this.line.toWorld(tree.s, tree.lat);
    for (let i = 0; i < 170; i++) { const a = Math.random() * 6.28, h = 0.8 + Math.random() * 3.4, r = (1 - h / 5) * 1.5 * Math.sqrt(Math.random()); this.spray.emit(w.x + Math.cos(a) * r, w.y + h, w.z + Math.sin(a) * r, Math.cos(a) * 0.6, -Math.random(), Math.sin(a) * 0.6, 0.03 + Math.random() ** 2 * 0.14, 0.7 + Math.random() * 0.8, this.white, 0.8); }
  }
  private sprayAcc = 0;
  private emitSpray(dt: number) {
    const p = this.sim; if (!p.grounded || p.v < 2) return;
    const carve = Math.abs(p.latV) * 0.35 + Math.abs(p.lean);
    this.sprayAcc += dt * p.v * (7 + carve * 24);
    const m = this.sled.root.matrixWorld, th = this.line.heading(p.s);
    while (this.sprayAcc > 1) {
      this.sprayAcc--;
      const side = Math.random() < 0.5 + 0.35 * Math.sign(p.lean) * Math.min(1, carve) ? 1 : -1;
      this.v.set(side * RUNNER_X, 0.06, 1.7 - Math.random() * 2.4).applyMatrix4(m);
      const out = side * (0.5 + Math.random() * 1.2) * (0.6 + carve * 1.3), f = p.v * (0.4 + Math.random() * 0.25);
      this.spray.emit(this.v.x, this.v.y, this.v.z, Math.cos(th) * out + Math.sin(th) * f, 0.6 + Math.random() * (0.9 + carve * 1.9), Math.sin(th) * out - Math.cos(th) * f, 0.02 + Math.random() ** 2 * 0.075 * (0.7 + carve), 0.35 + Math.random() * 0.55, this.white, 0.6);
    }
  }

  // ---------------------------------------------------------------- frame
  private pose = { s: 0, lat: 0, y: 0 }; private sniffed?: SideRoute;
  private poseSled(dt: number) {
    const p = this.sim, r = this.sled.root, at = this.pose, k = this.state === 'title' || this.state === 'ready' ? 0 : this.acc;
    // Physics runs at a fixed 120 Hz, screens do not. Carry the pose on through the leftover time,
    // or the sled advances unevenly from frame to frame and everything tied to it jerks.
    at.s = p.s + (p.v / Math.max(0.6, 1 - this.line.curvature(p.s) * p.lat)) * k; at.lat = p.lat + p.latV * k;
    at.y = p.y + p.vy * k; // not the surface ahead: just before a ramp's lip that is the drop beyond it
    const w = this.line.toWorld(at.s, at.lat, at.y);
    r.position.set(w.x, w.y, w.z);
    r.rotation.set(p.pitch.x, -this.line.heading(at.s) - p.yaw, p.roll.x, 'YXZ');
    this.sled.bed.position.y = p.squash.x;
    r.updateMatrixWorld(true);
    this.bark = Math.max(0, this.bark - dt * 1.6);
    for (let i = 0; i < 3; i++) this.yips[i] = Math.max(0, this.yips[i] - dt);
    const snap = this.bark > 0 ? Math.abs(Math.sin(this.bark * 10)) * Math.min(1, this.bark) : 0;
    // Everyone turns to look when an owl comes by.
    // With no owl about, their noses find the hidden ways down before you do.
    const owl = this.owls.nearest(r.position), near = smoothstep(17, 9, owl.pos.distanceTo(r.position)) * 0.85, way = near < 0.1 && this.state === 'playing' && this.line === this.track ? this.track.sides.find((q) => p.s > q.spec.from - 75 && p.s < q.spec.from + 45) : undefined;
    let amount = near; const o = this.v.copy(owl.pos);
    if (way) { const q = way.toWorld(100, 0); o.set(q.x, q.y + 1.5, q.z); amount = smoothstep(way.spec.from - 75, way.spec.from - 60, p.s) * (1 - smoothstep(way.spec.from + 30, way.spec.from + 45, p.s)); if (this.sniffed !== way) { this.sniffed = way; this.woof(0, 1.1, 0.25, 0.75); this.woof(1, 1.1, 0.6, 0.5); this.pack.excite(0.4); } }
    r.worldToLocal(o);
    this.dogs.forEach((d, i) => {
      const dx = o.x - d.root.position.x, dz = o.z - d.root.position.z, flat = Math.hypot(dx, dz);
      d.update(this.pack.dogs[i], dt, p.v, Math.max(snap, this.yips[i] > 0 ? Math.min(1, this.yips[i] * 6) : 0), { yaw: clamp(Math.atan2(-dx, -dz), -1.0, 1.0), pitch: clamp(Math.atan2(o.y - 1.5, flat) * 0.7, -0.2, 0.5), amount });
    });
  }

  private corner = new THREE.Vector3(); private back = new THREE.Vector3(); private euler = new THREE.Euler();
  /** Scarves and light strings: fixed small steps, with their anchors sliding smoothly between frames. */
  private simCloth(dt: number) {
    if (dt <= 0) return;
    const p = this.sim, r = this.sled.root, th = this.line.heading(p.s);
    this.flow.copy(r.position).sub(this.sledWas).divideScalar(dt); if (this.flow.length() > 60) this.flow.set(0, 0, 0); this.sledWas.copy(r.position);
    const n = Math.max(1, Math.round(dt / CLOTH.dt)), h = dt / n; // whole frame, in even steps of about 1/120 s
    const balls = this.dogs.flatMap((d) => d.colliders), ground = r.position.y + 0.1;
    this.dogs.forEach((d, seat) => this.scarves[this.order[seat]].tails.forEach((t) => { t.aim(d.knot.matrixWorld, this.flow); for (let i = 1; i <= n; i++) t.step(i / n, this.t + i * h, p.v, balls, ground - 3, h); t.draw(); }));
    this.back.set(-Math.sin(th), 0, Math.cos(th)); this.slopeQ.setFromEuler(this.euler.set(-Math.atan(this.line.slope(p.s - 3)), -th, 0, 'YXZ'));
    this.ropes.forEach((rope, i) => {
      this.corner.set((i ? 1 : -1) * 0.5, DECK + 0.33, 1.8).applyMatrix4(this.sled.bed.matrixWorld);
      rope.aim(this.corner, this.flow, this.back); for (let k = 1; k <= n; k++) rope.step(k / n, this.t + k * h, p.v, h); rope.draw(this.t, p.boostT > 0 ? 0.8 : 0, this.slopeQ);
    });
  }

  private frameCamera(dt: number) {
    const p = this.sim, cam = this.camera, line = this.line, narrow = clamp(1.35 - cam.aspect, 0, 0.8);
    let fov = 58;
    if (this.state === 'title') {
      const a = -0.62 + Math.sin(this.t * 0.16) * 0.5, r = 6.1 + narrow * 5, o = this.sled.root.position;
      this.camPos.set(o.x + Math.sin(a) * r, 0, o.z + Math.cos(a) * r);
      this.camPos.y = Math.max(o.y + 2.5 + narrow, this.track.terrain(this.camPos.x, this.camPos.z).y + 1.1);
      const wide = cam.aspect > 1.2 ? 1.9 : 0; // slide the sled right, clear of the button
      this.camAim.set(o.x + 0.3 - Math.cos(a) * wide, o.y + 1.45 + narrow, o.z - 3.5 + Math.sin(a) * wide); this.camReady = true;
      cam.position.copy(this.camPos); cam.lookAt(this.camAim); fov = 52;
    } else {
      const done = this.state === 'finished' ? smoothstep(0, 5, this.finishedFor) : 0;
      const back = (this.lowCam ? 4.3 : 5.3) + narrow * 3.4 + done * 4.8, high = (this.lowCam ? 1.75 : 3.0) + narrow * 1.2 + done * 0.5;
      // Tuck in behind the sled where the trees or the rocks close in.
      const cs = this.pose.s - back, room = line === this.track ? 7.9 : Math.max(0.9, Math.min(line.halfWidth(cs), line.halfWidth(this.pose.s)) - 0.9), off = Math.min(this.lowCam ? 1.9 : 3.1, room * 0.62);
      const cl = clamp(this.pose.lat * 0.86 - off + p.latV * 0.12 + done * -1.5, -room, room);
      const w = line.toWorld(cs, cl), ground = w.y;
      const sledY = this.sled.root.position.y + line.slope(this.pose.s) * back * 0.85;
      this.v.set(w.x, Math.max(lerp(ground, sledY, 0.55) + high, ground + 1.0), w.z);
      const a = line.toWorld(this.pose.s + 7.5, this.pose.lat * 0.72 + Math.min(0.95, room * 0.2) + done * (cam.aspect > 1.2 ? 1.3 : -2.4), 0), aim = new THREE.Vector3(a.x, this.sled.root.position.y - line.slope(this.pose.s) * 7.5 + 1.25 + done * (cam.aspect > 1.2 ? 5.6 : 2.6), a.z);
      if (!this.camReady) { this.camPos.copy(this.v); this.camAim.copy(aim); this.camReady = true; }
      // Track forward motion exactly and ease only the offsets, so speed never opens a gap.
      const dir = line.heading(this.pose.s), mv = p.v * dt, lead = -line.slope(this.pose.s) * mv;
      for (const q of [this.camPos, this.camAim]) { q.x += Math.sin(dir) * mv; q.z -= Math.cos(dir) * mv; q.y += lead; }
      const k = 1 - Math.exp(-dt * 5.5), ky = 1 - Math.exp(-dt * 6.5);
      this.camPos.x += (this.v.x - this.camPos.x) * k; this.camPos.z += (this.v.z - this.camPos.z) * k; this.camPos.y += (this.v.y - this.camPos.y) * ky;
      this.camAim.x += (aim.x - this.camAim.x) * k; this.camAim.z += (aim.z - this.camAim.z) * k; this.camAim.y += (aim.y - this.camAim.y) * ky;
      const floor = this.track.terrain(this.camPos.x, this.camPos.z).y + 0.8; if (this.camPos.y < floor) this.camPos.y = floor;
      this.shake = Math.max(0, this.shake - dt * 2.4);
      const sh = this.shake * this.shake * 0.28 + this.shake * 0.02;
      cam.position.copy(this.camPos).add(this.v.set(Math.sin(this.t * 61) * sh, Math.sin(this.t * 73 + 1) * sh, 0));
      cam.lookAt(this.camAim); cam.rotateZ(-p.lean * 0.028);
      fov = 58 + clamp((p.v - 14) / 14, 0, 1) * 9 + (p.boostT > 0 ? 6 : 0) + done * 9;
    }
    fov += narrow * 12;
    if (Math.abs(cam.fov - fov) > 0.02) { cam.fov = dt ? damp(cam.fov, fov, 3.5, dt) : fov; cam.updateProjectionMatrix(); }
    setPointScale(this.renderer.domElement.height, cam.fov);
  }

  private concert = { next: 0, wait: 0 };
  /** The choir in the square strikes up as the sled pulls in, and sings one carol after another until the next ride. */
  private carols(dt: number) {
    const { concert, village: { choir } } = this, near = TRACK.length - this.sim.progress < 700; let at = this.audio.sung();
    if (near) this.audio.rehearse(concert.next);
    if (this.state === 'finished' && at < 0) {
      concert.wait += dt; // the first waits for the sled to slow, the others for everyone to turn the page
      if (concert.wait > 3.2 && this.audio.sing(concert.next, choir.halves.map((h) => h.clone().add(this.village.origin)))) { concert.next = (concert.next + 1) % CAROLS.length; concert.wait = 0; at = 0; }
    }
    if (this.village.near) choir.update(this.t, (concert.next + CAROLS.length - 1) % CAROLS.length, at, dt);
  }

  private ear = { speed: 0, lean: 0, grounded: true, walls: 0, trees: 0, time: 0 };
  /** Tell the sound engine where everything on the sled is, and what stands around it. */
  private hear(riding: boolean) {
    const { at } = this.audio, p = this.sim, line = this.line, bed = this.sled.bed.matrixWorld, on = (v: THREE.Vector3, x: number, y: number, z: number) => v.set(x, y, z).applyMatrix4(bed);
    on(at.sled, 0, 0.2, 0); at.flanks.forEach((v, i) => on(v, i ? RUNNER_X : -RUNNER_X, 0, 0.4)); this.dogs.forEach((d, i) => at.dogs[i].setFromMatrixPosition(d.knot.matrixWorld));
    at.straps.forEach((v, i) => { if (i < 2) on(v, i ? STRAP.x : -STRAP.x, STRAP.y, 0.24); else on(v, 0, i === 2 ? STRAP.y : 0.7, i === 2 ? STRAP.tail : -1.5); });
    const side = line === this.track ? undefined : line as SideRoute, e = this.ear, deep = side ? smoothstep(0, 90, p.s) * smoothstep(0, 90, side.length - p.s) : 0;
    e.walls = side?.kind === 'gully' ? smoothstep(7, 3.2, side.halfWidth(p.s)) * deep : 0; e.trees = side?.kind === 'pines' ? deep : 0;
    e.speed = riding ? p.v : 0; e.lean = p.lean; e.grounded = p.grounded; e.time = this.t; this.audio.frame(this.camera, e);
  }

  /** Advance everything by real time `dt`. */
  tick(dt: number) {
    this.t += dt;
    const riding = this.state === 'playing' || this.state === 'finished';
    if (riding) {
      this.acc += dt;
      const input = this.input();
      const lively = Math.max(...this.pack.dogs.map((d) => d.excite)) * (this.state === 'finished' ? 1 : 0.35);
      for (let n = 0; this.acc >= PHYS.dt; n++) { this.acc -= PHYS.dt; this.sim.step(input); this.pack.step(this.sim); this.jingle.step(this.sim, lively, n * PHYS.dt); input.boost = this.auto; }
      this.wantBoost = false;
      this.events(); this.emitSpray(dt);
      this.trail.update(this.line, this.sim.s - 1.2, this.sim.lat, this.sim.grounded, RUNNER_X);
    } else for (let a = dt, n = 0; a > 0; a -= PHYS.dt, n++) { this.pack.step(this.sim); this.jingle.step(this.sim, 0, n * PHYS.dt); }
    if (this.state === 'finished') { this.finishedFor += dt; }
    const p = this.sim;
    this.poseSled(dt); this.simCloth(dt); this.frameCamera(dt);
    this.snowmen.update(dt, this.sled.root, this.flow, this.dogs.flatMap((d) => d.colliders), this.camera.position);
    this.cones.update(dt, p, this.flow);
    this.owls.update(p, this.v.copy(this.sled.root.position).setY(this.sled.root.position.y + 1.6), this.camera, dt);
    // From a few metres off, three quarters of the fur's layers look the same as all of them.
    const coat = Math.ceil(this.q.furShells * (this.camera.position.distanceToSquared(this.sled.root.position) > 25 ? 0.75 : 1)); if (coat !== this.coat) { this.coat = coat; this.kennel.flat().forEach((d) => d.setShells(coat)); }
    this.fur.uTime.value = this.t; this.fur.uWind.value = clamp(p.v / 26, 0.05, 1.2);
    this.sled.update(this.t, p.boostT > 0 ? 1 : 0, this.jingle); this.lantern.intensity = 3.6 + (p.boostT > 0 ? 5 : 0) + Math.sin(this.t * 7) * 0.3;
    // Moon from over the left shoulder; snap the shadow box to texels so edges do not crawl.
    const o = this.sled.root.position, th = this.line.heading(p.s), texel = 68 / this.q.shadowSize * 4;
    const mx = Math.round((o.x + Math.sin(th) * 12) / texel) * texel, mz = Math.round((o.z - Math.cos(th) * 12) / texel) * texel, my = Math.round(o.y / texel) * texel;
    this.moon.target.position.set(mx, my, mz); this.moon.position.copy(this.moon.target.position).add(MOON);
    this.lights.update(p.progress, dt); this.props.update(dt, p.line, { camera: this.camera, sled: this.moon.target.position, shadow: this.moon.shadow.camera, moon: MOON }); this.detail.update(this.camera.position); this.walkers?.update(this.t, dt, this.camera.position, this.camera.getWorldDirection(this.v)); this.village.update(this.camera.position, dt); this.carols(dt);
    this.sky.position.copy(this.camera.position); this.sky.userData.time.value = this.t + 40;
    // The aurora breathes a little green into the light on the snow.
    const breath = 0.5 + 0.5 * Math.sin(this.t * 0.5) * Math.sin(this.t * 0.31 + 1); const { flash } = this.show, night = this.state === 'finished' ? smoothstep(0, 4, this.finishedFor) : 0; this.sky.userData.dim.value = night; this.sky.userData.flash.value.copy(flash); this.moon.intensity = 2.5 * (1 - 0.45 * night); this.ambient.intensity = 1.15 * (1 - 0.3 * night); this.ambient.color.setRGB(0.2 - breath * 0.05 + flash.r * 0.5, 0.37 + breath * 0.15 + flash.g * 0.5, 0.74 - breath * 0.08 + flash.b * 0.5);
    this.snowfall.update(this.camera.position, dt, 1 - 0.6 * night); this.spray.update(dt); this.show.update(dt, this.camera);
    this.lines.update(this.state === 'playing' ? clamp((p.v - 18) / 9, 0, 1) : 0, dt);
    this.hear(riding); this.audio.ring(this.jingle.collect());
    if (riding) this.hud.update(p, dt);
  }
  render() { this.renderer.info.reset(); if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera); }

  private loop = (now: number) => {
    requestAnimationFrame(this.loop);
    const raw = (now - this.last) / 1000, away = this.away; this.last = now; this.away = document.hidden;
    if (this.paused || this.lost) return;
    if (raw > 0.3 && !away && !document.hidden) this.diary.note(`stalled ${Math.round(raw * 1000)} ms, ${this.where()}`);
    this.tick(clamp(raw, 0, 0.05)); this.render(); this.watchFrames(raw);
  };

  /** Step quality down if the median frame over two seconds misses ~45 FPS. */
  private watchFrames(dt: number) {
    if (dt > 0.25 || document.hidden || params.has('q')) { this.frames = []; return; }
    if (this.t < 3) return;
    this.frames.push(dt); if (this.frames.length < 100) return;
    const mid = [...this.frames].sort((a, b) => a - b)[50]; this.frames = [];
    // The first thing to go is a little sharpness; only then the effects themselves.
    if (mid > 1 / 45 && this.q.name === 'high' && this.q.pixelRatio > 1.3) { this.q = { ...this.q, pixelRatio: 1.3 }; this.resize(); return; }
    if (mid > 1 / 45 && this.q.name !== 'low') this.lower(this.q.name === 'high' ? LEVELS.medium : LEVELS.low);
  }
  /** Debug: run ahead without rendering every frame. */
  skip(seconds: number) { for (let i = 0; i < seconds * 60; i++) this.tick(1 / 60); this.render(); return this.stats(); }
  stats() { const p = this.sim, i = this.renderer.info.render; return { state: this.state, line: p.line === this.track ? 'piste' : (p.line as SideRoute).name, s: +p.s.toFixed(1), v: +p.v.toFixed(1), t: +p.time.toFixed(1), lights: p.lights, q: this.q.name, calls: i.calls, tris: i.triangles }; }
}

// Once installed or visited, it can be played with no connection. Not while developing, where stale files would only confuse.
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('No offline play', e)); });

const loading = new Loading();
try {
  const game = new Game();
  await game.build(loading.stage);
  game.run(); loading.done();
  if (params.has('debug')) { Object.assign(window, { game }); console.info('Loaded', JSON.stringify(loading.report())); }
} catch (err) {
  console.error(err); loading.fail();
  document.body.insertAdjacentHTML('beforeend', '<div id="fatal">Sleigh Pups needs WebGL 2. Try an up-to-date browser with graphics acceleration turned on.</div>');
}
