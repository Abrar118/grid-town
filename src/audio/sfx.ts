import type { SfxApi } from './api';
import { Ambience, type AmbienceLook } from './ambient';
import { Mixer } from './mixer';

const MASTER_VOL = 0.6;
const semi = (base: number, n: number) => base * Math.pow(2, n / 12);

/** All sounds are synthesised with the Web Audio API. Nothing is loaded from disk. */
export class Sfx implements SfxApi {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted = false;
  private ambienceWanted = false;
  private ambience: Ambience | null = null;
  /** Master / effects / ambience volumes, saved between runs. */
  readonly mixer = new Mixer();

  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = MASTER_VOL;
      this.mixer.attach(this.ctx);
      this.master.connect(this.mixer.effects!);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (this.ambienceWanted) this.startAmbience();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.mixer.settings.muted !== muted) this.mixer.setMuted(muted);
  }

  select(): void {
    this.pluck(semi(440, 12), 0, 0.07, 0.14, 'triangle', 3000);
  }

  place(): void {
    this.knock(0, 0.14);
    this.thud(150, 0, 0.3);
    this.pluck(semi(196, 4), 0.01, 0.12, 0.3, 'triangle', 1800);
  }

  grow(chainStep: number): void {
    const climb = Math.min(Math.max(chainStep - 1, 0), 7) * 2;
    const root = semi(261.63, climb);
    [0, 4, 7, 12].forEach((n, i) => this.pluck(semi(root, n), 0.04 + i * 0.07, 0.1, 0.55, 'sine', 4200));
  }

  chain(length: number): void {
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    const count = Math.min(Math.max(length, 2) + 2, scale.length);
    for (let i = 0; i < count; i++) this.pluck(semi(523.25, scale[i]!), 0.12 + i * 0.065, 0.06, 0.45, 'sine', 5000);
  }

  invalid(): void {
    this.tone(140, 100, 0, 0.16, 0.24);
    this.tone(70, 55, 0, 0.12, 0.3);
  }

  seasonPassed(): void {
    [261.63, 329.63, 392, 493.88, 659.25].forEach((f, i) => this.pad(f, i * 0.05, 0.06, 2.2));
    [0, 4, 7, 11, 12].forEach((n, i) => this.pluck(semi(523.25, n), 0.25 + i * 0.09, 0.07, 0.7, 'sine', 4000));
  }

  seasonFailed(): void {
    [220, 261.63, 329.63].forEach((f, i) => this.pad(f * 0.5, i * 0.12, 0.07, 2, 700));
    this.pluck(196, 0.1, 0.1, 0.9, 'sine', 900);
    this.pluck(146.83, 0.4, 0.1, 1.1, 'sine', 800);
  }

  policy(): void {
    this.pluck(392, 0, 0.1, 0.4, 'triangle', 3000);
    this.pluck(587.33, 0.1, 0.1, 0.6, 'triangle', 3500);
    this.pad(196, 0, 0.04, 1.2);
  }

  win(): void {
    [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => this.pluck(semi(261.63, n), i * 0.11, 0.1, 0.9, 'sine', 4500));
    [261.63, 329.63, 392, 523.25].forEach((f) => this.pad(f, 0.7, 0.06, 3));
  }

  coin(): void {
    this.pluck(semi(987.77, 0), 0, 0.07, 0.25, 'triangle', 6000);
    this.pluck(semi(987.77, 5), 0.07, 0.07, 0.5, 'triangle', 6000);
  }

  flood(): void {
    this.tone(220, 90, 0, 0.7, 0.18);
    this.pad(110, 0, 0.05, 1.2, 600);
  }

  requestDone(): void {
    [0, 4, 7].forEach((n, i) => this.pluck(semi(392, n), i * 0.08, 0.09, 0.5, 'sine', 4500));
  }

  requestFailed(): void {
    this.pluck(196, 0, 0.1, 0.5, 'sine', 900);
    this.pluck(semi(196, -3), 0.14, 0.1, 0.7, 'sine', 800);
  }

  landBought(): void {
    this.knock(0, 0.12);
    this.pluck(semi(261.63, 7), 0.05, 0.09, 0.45, 'triangle', 3500);
    this.pluck(semi(261.63, 12), 0.13, 0.09, 0.55, 'triangle', 3500);
  }

  /** Crackling flames: a handful of tiny high-passed noise pops, uneven in time and loudness. */
  crackle(): void {
    for (let i = 0; i < 14; i++) this.pop(Math.random() * 0.9, 0.05 + Math.random() * 0.1, 1800 + Math.random() * 2600);
    this.tone(95, 70, 0, 0.5, 0.05);
  }

  /** A burnt building giving way: a few pops, then a low thud. */
  collapse(): void {
    for (let i = 0; i < 6; i++) this.pop(i * 0.05, 0.1, 1200 + Math.random() * 1500);
    this.thud(90, 0.18, 0.3);
    this.knock(0.2, 0.1);
  }

  /** Water on flames: a hissing burst of filtered noise that dies away. */
  hiss(): void {
    const c = this.ready();
    if (!c || !this.master) return;
    const t = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = this.noise();
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2500, t);
    hp.frequency.linearRampToValueAtTime(5000, t + 0.8);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    s.connect(hp).connect(g).connect(this.master);
    s.start(t, Math.random() * 2);
    s.stop(t + 1);
  }

  startAmbience(): void {
    this.ambienceWanted = true;
    if (!this.ctx || !this.mixer.ambience) return;
    this.ambience ??= new Ambience(this.ctx, this.mixer.ambience);
    this.ambience.start();
  }

  /** Keep the soundscape in step with time of day, season and rain. Cheap to call every frame. */
  setAmbience(look: AmbienceLook): void {
    this.ambience?.setLook(look);
  }

  // ---- synthesis helpers ----

  private ready(): AudioContext | null {
    const c = this.ctx;
    return c && !this.muted ? c : null;
  }

  private noise(): AudioBuffer {
    if (this.noiseBuf) return this.noiseBuf;
    const c = this.ctx!;
    const buf = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
    this.noiseBuf = buf;
    return buf;
  }

  /** Soft wooden pluck: filtered triangle/sine with a quick decay. */
  private pluck(freq: number, when: number, vol: number, dur: number, type: OscillatorType, cutoff: number): void {
    const c = this.ready();
    if (!c || !this.master) return;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(300, freq * 1.3), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Plain sine with a pitch glide, for low muted sounds. */
  private tone(from: number, to: number, when: number, dur: number, vol: number): void {
    const c = this.ready();
    if (!c || !this.master) return;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 400;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private thud(freq: number, when: number, vol: number): void {
    this.tone(freq * 1.5, freq * 0.8, when, 0.14, vol);
  }

  /** Short wood knock: a band-passed noise burst. */
  private knock(when: number, vol: number): void {
    const c = this.ready();
    if (!c || !this.master) return;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noise();
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 1.4;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    s.connect(bp).connect(g).connect(this.master);
    s.start(t, Math.random() * 2);
    s.stop(t + 0.1);
  }

  /** One short, bright noise pop (a spark in a fire). */
  private pop(when: number, vol: number, freq: number): void {
    const c = this.ready();
    if (!c || !this.master) return;
    const t = c.currentTime + when;
    const s = c.createBufferSource();
    s.buffer = this.noise();
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = freq;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    s.connect(hp).connect(g).connect(this.master);
    s.start(t, Math.random() * 3);
    s.stop(t + 0.05);
  }

  /** Slow, warm sustained note for chords. */
  private pad(freq: number, when: number, vol: number, dur: number, cutoff = 1800): void {
    const c = this.ready();
    if (!c || !this.master) return;
    const t = c.currentTime + when;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    f.connect(g).connect(this.master);
    for (const [type, detune] of [['sine', 0], ['triangle', 5]] as const) {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = detune;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }
}
