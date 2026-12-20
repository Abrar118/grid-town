import { describe, expect, it } from 'vitest';
import { DEFAULT_MIXER, gainOf, normalizeMixer } from '../src/audio/mixer';
import { seasonValue } from '../src/audio/ambient';

describe('mixer settings', () => {
  it('defaults for missing, null and non-object input', () => {
    for (const raw of [undefined, null, 5, 'x', []]) expect(normalizeMixer(raw)).toEqual(DEFAULT_MIXER);
    expect(DEFAULT_MIXER).toEqual({ master: 0.8, effects: 0.8, ambience: 0.5, muted: false });
  });

  it('clamps volumes and rejects bad values per field', () => {
    expect(normalizeMixer({ master: 3, effects: -1, ambience: 'loud', muted: 'yes' })).toEqual({ master: 1, effects: 0, ambience: DEFAULT_MIXER.ambience, muted: false });
    expect(normalizeMixer({ master: NaN, effects: Infinity })).toMatchObject({ master: DEFAULT_MIXER.master, effects: DEFAULT_MIXER.effects });
    expect(normalizeMixer({ master: 0.3, muted: true })).toMatchObject({ master: 0.3, muted: true });
  });

  it('load falls back to defaults on bad JSON or no storage', async () => {
    const { loadMixer, saveMixer } = await import('../src/audio/mixer');
    expect(loadMixer()).toEqual(DEFAULT_MIXER); // no localStorage in node
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: unknown }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    try {
      store.set('grid-town:audio', '{not json');
      expect(loadMixer()).toEqual(DEFAULT_MIXER);
      saveMixer({ master: 0.2, effects: 0.4, ambience: 0.9, muted: true });
      expect(JSON.parse(store.get('grid-town:audio')!)).toEqual({ master: 0.2, effects: 0.4, ambience: 0.9, muted: true });
      expect(loadMixer()).toEqual({ master: 0.2, effects: 0.4, ambience: 0.9, muted: true });
    } finally {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it('gain curve is silent at 0, unity at the default, monotonic', () => {
    expect(gainOf(0)).toBe(0);
    expect(gainOf(DEFAULT_MIXER.master)).toBeCloseTo(1, 6);
    expect(gainOf(0.6)).toBeLessThan(gainOf(0.7));
  });
});

describe('ambience helpers', () => {
  it('seasonValue interpolates and clamps', () => {
    const t = [0, 10, 20, 30];
    expect(seasonValue(t, -1)).toBe(0);
    expect(seasonValue(t, 1.5)).toBe(15);
    expect(seasonValue(t, 9)).toBe(30);
  });
});
