// Procedural ambience (Web Audio only, no files): sea, wind, birds by day, crickets by night, rain.

export interface AmbienceLook {
  /** 0 day .. 1 night. */
  night: number;
  /** 0 spring, 1 summer, 2 monsoon, 3 winter (fractions blend). */
  season: number;
  /** 0..1 rain intensity. */
  rain: number;
}

// per season: spring, summer, monsoon, winter
const WIND = [0.4, 0.2, 0.75, 1];
const BIRDS = [1, 0.8, 0.3, 0.15];
const CRICKETS = [0.6, 1, 0.45, 0];

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Linear lookup in a per-season table, `s` clamped to 0..3. */
export function seasonValue(table: readonly number[], s: number): number {
  const x = Math.min(3, Math.max(0, s));
  const i = Math.floor(x);
  return lerp(table[i], table[Math.min(3, i + 1)], x - i);
}

const MAX_BIRD_VOICES = 3;
const TICK_MS = 300;
const CRICKET_HORIZON = 1.2;

export class Ambience {
  private look: AmbienceLook = { night: 0, season: 0, rain: 0 };
  private applied: AmbienceLook | null = null;
  private lastApply = -1;
  private running = false;
  private bus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private sources: AudioScheduledSourceNode[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private windLevel: GainNode | null = null;
  private rainLevel: GainNode | null = null;
  private birdBus: GainNode | null = null;
  private cricketLevel: GainNode | null = null;
  private crickets: { osc: OscillatorNode; env: GainNode; next: number; period: number }[] = [];
  private birdVoices = 0;
  private nextBird = 0;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
  ) {}

  start(): void {
    if (this.running) return;
    if (this.stopTimer) {
      clearTimeout(this.stopTimer);
      this.teardown();
    }
    this.running = true;
    const c = this.ctx;
    const bus = c.createGain();
    bus.gain.setValueAtTime(0, c.currentTime);
    bus.gain.linearRampToValueAtTime(1, c.currentTime + 3);
    bus.connect(this.out);
    this.bus = bus;
    this.buildSea(bus);
    this.buildWind(bus);
    this.buildRain(bus);
    this.buildBirds(bus);
    this.buildCrickets(bus);
    this.applied = null;
    this.applyLook();
    this.nextBird = c.currentTime + 2;
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  /** Fade out and release everything; `start()` may be called again later. */
  stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const c = this.ctx;
    this.bus?.gain.cancelScheduledValues(c.currentTime);
    this.bus?.gain.setTargetAtTime(0, c.currentTime, 0.15);
    this.stopTimer = setTimeout(() => this.teardown(), 800);
  }

  dispose(): void {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.teardown();
    this.noise = null;
  }

  /** Cheap to call every frame: only touches the audio graph when something moved noticeably. */
  setLook(look: AmbienceLook): void {
    this.look = { night: clamp01(look.night), season: look.season, rain: clamp01(look.rain) };
    if (this.running) this.applyLook();
  }

  // ---------------------------------------------------------------- graph

  private teardown(): void {
    this.stopTimer = null;
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
      s.disconnect();
    }
    this.sources = [];
    this.crickets = [];
    this.bus?.disconnect();
    this.bus = this.windLevel = this.rainLevel = this.birdBus = this.cricketLevel = null;
  }

  private noiseBuffer(): AudioBuffer {
    if (this.noise) return this.noise;
    const c = this.ctx;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * 3), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    return buf;
  }

  private noiseSource(offset: number): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuffer();
    s.loop = true;
    s.start(0, offset);
    this.sources.push(s);
    return s;
  }

  /** Slow oscillator adding `depth` to an AudioParam. */
  private lfo(freq: number, depth: number, target: AudioParam): void {
    const o = this.ctx.createOscillator();
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = depth;
    o.connect(g).connect(target);
    o.start();
    this.sources.push(o);
  }

  private buildSea(bus: AudioNode): void {
    const c = this.ctx;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    this.lfo(0.07, 160, lp.frequency);
    const swell = c.createGain();
    swell.gain.value = 0.1;
    this.lfo(0.09, 0.055, swell.gain);
    this.lfo(0.137, 0.03, swell.gain);
    this.noiseSource(0).connect(lp).connect(swell).connect(bus);
    // the hiss of foam breaking, riding the same swell
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 0.5;
    const foam = c.createGain();
    foam.gain.value = 0.02;
    this.lfo(0.09, 0.016, foam.gain);
    this.noiseSource(1.1).connect(bp).connect(foam).connect(bus);
  }

  private buildWind(bus: AudioNode): void {
    const c = this.ctx;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 520;
    bp.Q.value = 0.8;
    this.lfo(0.06, 230, bp.frequency);
    const gust = c.createGain();
    gust.gain.value = 0.6;
    this.lfo(0.043, 0.35, gust.gain);
    const level = c.createGain();
    level.gain.value = 0;
    this.windLevel = level;
    this.noiseSource(1.9).connect(bp).connect(gust).connect(level).connect(bus);
  }

  private buildRain(bus: AudioNode): void {
    const c = this.ctx;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 600;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 7500;
    const level = c.createGain();
    level.gain.value = 0;
    this.rainLevel = level;
    this.noiseSource(0.6).connect(hp).connect(lp).connect(level).connect(bus);
  }

  private buildBirds(bus: AudioNode): void {
    const g = this.ctx.createGain();
    g.gain.value = 0;
    g.connect(bus);
    this.birdBus = g;
  }

  private buildCrickets(bus: AudioNode): void {
    const c = this.ctx;
    const level = c.createGain();
    level.gain.value = 0;
    level.connect(bus);
    this.cricketLevel = level;
    [
      { f: 4250, period: 0.52 },
      { f: 4900, period: 0.67 },
    ].forEach(({ f, period }, i) => {
      const osc = c.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const env = c.createGain();
      env.gain.value = 0;
      osc.connect(env).connect(level);
      osc.start();
      this.sources.push(osc);
      this.crickets.push({ osc, env, next: c.currentTime + 0.2 * i, period });
    });
  }

  // ---------------------------------------------------------------- control

  private applyLook(): void {
    const c = this.ctx;
    const L = this.look;
    const A = this.applied;
    if (A && Math.abs(A.night - L.night) < 0.01 && Math.abs(A.rain - L.rain) < 0.01 && Math.abs(A.season - L.season) < 0.01) return;
    if (A && c.currentTime - this.lastApply < 0.25) return;
    this.applied = { ...L };
    this.lastApply = c.currentTime;
    const t = c.currentTime;
    const rainy = 1 - 0.5 * L.rain;
    this.windLevel?.gain.setTargetAtTime(0.012 + 0.075 * seasonValue(WIND, L.season) * (1 + 0.5 * L.rain), t, 1.2);
    this.rainLevel?.gain.setTargetAtTime(0.13 * L.rain * L.rain, t, 1.2);
    this.birdBus?.gain.setTargetAtTime(0.05 * (1 - L.night) * rainy, t, 1);
    this.cricketLevel?.gain.setTargetAtTime(0.028 * L.night * seasonValue(CRICKETS, L.season) * (1 - L.rain), t, 1.5);
  }

  private tick(): void {
    if (!this.running) return;
    const c = this.ctx;
    const now = c.currentTime;
    const L = this.look;
    // crickets: schedule chirps (3 quick pulses) up to a short horizon
    const cricketAmt = L.night * seasonValue(CRICKETS, L.season) * (1 - L.rain);
    for (const k of this.crickets) {
      if (cricketAmt < 0.03) {
        k.next = Math.max(k.next, now);
        continue;
      }
      while (k.next < now + CRICKET_HORIZON) {
        const t0 = Math.max(k.next, now);
        for (let p = 0; p < 3; p++) {
          const t = t0 + p * 0.055;
          k.env.gain.setValueAtTime(0, t);
          k.env.gain.linearRampToValueAtTime(1, t + 0.007);
          k.env.gain.linearRampToValueAtTime(0, t + 0.03);
        }
        k.next = t0 + k.period * (0.9 + Math.random() * 0.25);
      }
    }
    // birds: sparse chirps in daylight
    const birdAmt = (1 - L.night) * seasonValue(BIRDS, L.season) * (1 - L.rain);
    if (now >= this.nextBird) {
      if (birdAmt > 0.12 && this.birdVoices < MAX_BIRD_VOICES) this.chirp(now);
      this.nextBird = now + (2 + Math.random() * 5) / Math.max(0.2, birdAmt);
    }
  }

  private chirp(t0: number): void {
    const c = this.ctx;
    const bus = this.birdBus;
    if (!bus) return;
    const pan = typeof c.createStereoPanner === 'function' ? c.createStereoPanner() : null;
    if (pan) pan.pan.value = Math.random() * 1.6 - 0.8;
    const base = 2300 + Math.random() * 1800;
    const notes = 2 + Math.floor(Math.random() * 3);
    const dir = Math.random() < 0.5 ? 1 : -1;
    let t = t0 + 0.02;
    this.birdVoices++;
    let left = notes;
    for (let i = 0; i < notes; i++) {
      const osc = c.createOscillator();
      osc.type = 'sine';
      const f = base * (1 + 0.12 * i * dir);
      const dur = 0.07 + Math.random() * 0.06;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * (1 + 0.3 * dir * (Math.random() < 0.5 ? 1 : -1)), t + dur);
      const env = c.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(0.5, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(env);
      if (pan) env.connect(pan);
      else env.connect(bus);
      osc.start(t);
      osc.stop(t + dur + 0.02);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
        if (--left === 0) {
          pan?.disconnect();
          this.birdVoices--;
        }
      };
      t += dur + 0.05 + Math.random() * 0.06;
    }
    pan?.connect(bus);
  }
}
