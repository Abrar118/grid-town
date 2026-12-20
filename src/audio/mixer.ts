// Master / effects / ambience volumes with a mute flag. Settings persist under their own localStorage key.

export interface MixerSettings {
  master: number;
  effects: number;
  ambience: number;
  muted: boolean;
}

export const DEFAULT_MIXER: Readonly<MixerSettings> = { master: 0.8, effects: 0.8, ambience: 0.5, muted: false };
const KEY = 'grid-town:audio';

const vol = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

/** Clamp volumes to 0..1, fall back to defaults for anything missing or malformed. */
export function normalizeMixer(raw: unknown): MixerSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    master: vol(o.master, DEFAULT_MIXER.master),
    effects: vol(o.effects, DEFAULT_MIXER.effects),
    ambience: vol(o.ambience, DEFAULT_MIXER.ambience),
    muted: typeof o.muted === 'boolean' ? o.muted : DEFAULT_MIXER.muted,
  };
}

export function loadMixer(): MixerSettings {
  try {
    const raw = localStorage.getItem(KEY);
    return normalizeMixer(raw === null ? null : JSON.parse(raw));
  } catch {
    return normalizeMixer(null);
  }
}

export function saveMixer(s: MixerSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

/** Slider position 0..1 -> gain. Quadratic (perceptual), scaled so the default 0.8 is unity. */
export const gainOf = (v: number): number => {
  const r = v / DEFAULT_MIXER.master;
  return r * r;
};

/**
 * Owns the settings from the start (so a settings UI works before audio is unlocked) and the gain graph
 * once `attach` is called: effects -> master, ambience -> master, master -> limiter -> destination.
 */
export class Mixer {
  private s: MixerSettings;
  private ctx: AudioContext | null = null;
  private masterNode: GainNode | null = null;
  private effectsNode: GainNode | null = null;
  private ambienceNode: GainNode | null = null;

  constructor(initial: MixerSettings = loadMixer()) {
    this.s = { ...initial };
  }

  get settings(): Readonly<MixerSettings> {
    return this.s;
  }

  /** Connect sound effects here. Null until `attach`. */
  get effects(): GainNode | null {
    return this.effectsNode;
  }

  /** Connect the Ambience output here. Null until `attach`. */
  get ambience(): GainNode | null {
    return this.ambienceNode;
  }

  attach(ctx: AudioContext, destination: AudioNode = ctx.destination): void {
    if (this.ctx) return;
    this.ctx = ctx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 8;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    limiter.connect(destination);
    this.masterNode = ctx.createGain();
    this.masterNode.connect(limiter);
    this.effectsNode = ctx.createGain();
    this.effectsNode.connect(this.masterNode);
    this.ambienceNode = ctx.createGain();
    this.ambienceNode.connect(this.masterNode);
    this.apply(true);
  }

  /** Change any subset of the settings; applies and persists. */
  set(patch: Partial<MixerSettings>): void {
    this.s = normalizeMixer({ ...this.s, ...patch });
    saveMixer(this.s);
    this.apply(false);
  }

  setMuted(muted: boolean): void {
    this.set({ muted });
  }

  private apply(immediate: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterNode || !this.effectsNode || !this.ambienceNode) return;
    const t = ctx.currentTime;
    const go = (g: GainNode, v: number): void => {
      if (immediate) g.gain.setValueAtTime(v, t);
      else g.gain.setTargetAtTime(v, t, 0.04);
    };
    go(this.masterNode, this.s.muted ? 0 : gainOf(this.s.master));
    go(this.effectsNode, gainOf(this.s.effects));
    go(this.ambienceNode, gainOf(this.s.ambience));
  }
}
