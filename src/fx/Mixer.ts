/** The groups sounds are mixed in, each kept in hand on its own before they meet. */
export type Bus = 'bed' | 'life' | 'jolts' | 'owls' | 'choir';

interface Squeeze { over: number; ratio: number; knee: number; attack: number; release: number; gain: number }
/**
 * `over` is the level in dB where turning down begins, `gain` what is added back after. The point of doing this
 * by group is that a hoot turns down hoots and a crash turns down crashes, while the bells and wind carry on.
 */
export const MIX: Record<Bus | 'glue' | 'limit', Squeeze> = {
  /** Wind and runners: steady, only kept from swelling at top speed. */
  bed: { over: -24, ratio: 2, knee: 12, attack: 0.05, release: 0.3, gain: 2 },
  /** Bells, barks and chimes: quick enough to round off a crash of bells without dulling the strike. */
  life: { over: -26, ratio: 2.5, knee: 10, attack: 0.008, release: 0.18, gain: 0.5 },
  /** Knocks, landings and bursting snowmen: the loudest things there are. */
  jolts: { over: -22, ratio: 4, knee: 8, attack: 0.004, release: 0.16, gain: 2 },
  /** Owls pass anywhere from far off to right overhead, so they are evened out the most. */
  owls: { over: -34, ratio: 5, knee: 8, attack: 0.02, release: 0.5, gain: 6 },
  /** Already sung at an even level: only the loudest chords are held back. */
  choir: { over: -20, ratio: 2, knee: 10, attack: 0.03, release: 0.4, gain: 1 },
  /** Everything together, very gently, to lift the quiet stretches toward the busy ones. */
  glue: { over: -28, ratio: 1.8, knee: 14, attack: 0.03, release: 0.4, gain: 6 },
  /** Never clip. Should hardly ever have work to do. */
  limit: { over: -3, ratio: 20, knee: 2, attack: 0.001, release: 0.08, gain: 0 },
};

const amp = (db: number) => 10 ** (db / 20);

export class Mixer {
  readonly bus: Record<Bus, GainNode>;
  /** Echoes come in here, after the groups, so squeezing a sound does not swell its echo. */
  readonly in: GainNode;
  readonly out: AudioNode;
  private stages: Partial<Record<keyof typeof MIX, DynamicsCompressorNode>> = {};

  constructor(private c: BaseAudioContext) {
    this.in = c.createGain();
    this.out = this.squeeze('limit', this.squeeze('glue', this.in));
    this.bus = Object.fromEntries((['bed', 'life', 'jolts', 'owls', 'choir'] as const).map((k) => { const g = c.createGain(); this.squeeze(k, g).connect(this.in); return [k, g]; })) as Record<Bus, GainNode>;
  }
  private squeeze(name: keyof typeof MIX, from: AudioNode) {
    const m = MIX[name], n = this.c.createDynamicsCompressor(), g = this.c.createGain(); this.stages[name] = n;
    n.threshold.value = m.over; n.ratio.value = m.ratio; n.knee.value = m.knee; n.attack.value = m.attack; n.release.value = m.release;
    // Browsers add make-up gain of their own, 0.6 of what a full-scale sound would lose. Undo it, so `gain` means what it says.
    const lost = (m.over + m.knee / 2) * (1 - 1 / m.ratio); g.gain.value = amp(m.gain + 0.6 * lost);
    from.connect(n).connect(g); return g;
  }
  /** Fade everything out or back in. */
  mute(on: boolean, now?: number) { if (now === undefined) this.in.gain.value = on ? 0 : 1; else this.in.gain.setTargetAtTime(on ? 0 : 1, now, 0.03); }
  /** Debug: how far each stage is turning things down right now, in dB. */
  working() { return Object.fromEntries(Object.entries(this.stages).map(([k, n]) => [k, +n.reduction.toFixed(1)])); }
}
