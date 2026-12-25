/** What is being built, in order: what to say about it and roughly how long it takes (ms). */
const STAGES = {
  sky: ['Switching on the northern lights', 30],
  snow: ['Smoothing the snow', 680],
  lights: ['Stringing the lights', 105],
  pines: ['Planting the pines', 595],
  village: ['Lighting the village fires', 150],
  pups: ['Brushing the pups', 1700],
  snowmen: ['Rolling the snowmen', 640],
  walkers: ['Winding up the walkers', 60],
  owls: ['Waking the owls', 370],
  shaders: ['Waxing the runners', 900],
  frame: ['Everybody aboard', 500],
} as const;
/** Shape of a glide, as [share of time, share of distance]; the expected time is 1/STRETCH of the whole. */
const STRETCH = 4, GLIDE = [[0, 0], [0.25, 0.8], [0.5, 0.93], [1, 1]];
type Name = keyof typeof STAGES;
/** Announce the next stage; resolves once the screen has had a chance to show it. */
export type Stage = (name: Name) => Promise<void>;

/**
 * Drives the loading screen in index.html. Building the world blocks the page for stretches at a time, so
 * all movement is handed to the browser's compositor in advance: each stage sets off a glide lasting as
 * long as that stage should take, and the glide carries on while the page itself is busy.
 */
export class Loading {
  private el = document.getElementById('loading');
  private parts = [...(this.el?.querySelectorAll<HTMLElement>('[data-from]') ?? [])];
  private total = Object.values(STAGES).reduce((a, s) => a + s[1], 0);
  private times: Record<string, number> = {}; private now?: Name; private began = 0; private done0 = 0; private pace = 1; private spent = 0;
  private leg = { from: 0, to: 0.03, time: 4000, start: 0 }; // `start: 0` is page load, matching the creep in index.html

  stage: Stage = async (name) => {
    this.close(); this.now = name; const [say, ms] = STAGES[name];
    this.done0 += ms; const at = 0.06 + 0.94 * (this.done0 / this.total);
    if (this.el) { this.el.querySelector('#loading-say')!.textContent = `${say}…`; this.el.setAttribute('aria-valuenow', String(Math.round(at * 100))); this.glide(at, ms * this.pace); }
    await painted(); this.leg.start = this.began = performance.now();
  };
  private close() {
    if (!this.now) return; const took = performance.now() - this.began; this.times[this.now] = Math.round(took); this.spent += took;
    this.pace = Math.min(6, Math.max(0.3, this.spent / this.done0)); // this computer against the one the guesses came from
  }
  /**
   * Set the sled and the lit half of the string gliding to `at` (0..1): most of the way in the time expected,
   * then slower and slower in case it takes longer. Where the last glide has got to is worked out from the
   * clock, because the page's own idea of it is out of date after a long stretch of work.
   */
  private glide(at: number, ms: number) {
    const from = this.where(), time = Math.max(160, ms) * STRETCH;
    this.leg = { from, to: at, time, start: performance.now() };
    for (const p of this.parts) {
      const a = Number(p.dataset.from), b = Number(p.dataset.to), w = p.offsetWidth / 100;
      // Pixels, not percentages: some browsers only hand pixel moves to the compositor.
      const x = (k: number) => `translateX(${(a + (b - a) * k) * w}px)`;
      p.getAnimations().forEach((old) => old.cancel()); p.style.transform = `translateX(${a + (b - a) * at}%)`;
      p.animate(GLIDE.map(([offset, k]) => ({ offset, transform: x(from + (at - from) * k) })), { duration: time });
    }
  }
  private where() {
    const { from, to, time, start } = this.leg, u = Math.min(1, (performance.now() - start) / time);
    const i = Math.max(1, GLIDE.findIndex(([offset]) => offset >= u)), [u0, k0] = GLIDE[i - 1], [u1, k1] = GLIDE[i];
    return from + (to - from) * (k0 + ((k1 - k0) * (u - u0)) / (u1 - u0));
  }
  /** The fade (see `.gone`) waits a moment for the sled to get home. */
  done() { this.close(); const e = this.el; if (!e) return; this.glide(1, 300); e.classList.add('gone'); setTimeout(() => e.remove(), 1300); }
  fail() { this.el?.remove(); }
  report() { return { ...this.times, total: Math.round(this.spent) }; }
}
/** After the next frame has actually been drawn. Background tabs draw nothing, so do not wait for ever. */
const painted = () => new Promise<void>((ok) => { const t = setTimeout(ok, 120); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); ok(); }, 0)); });
