import { describe, expect, it } from 'vitest';
import { FACTION_LEADERS, JOBS, RESOURCES, STANCES } from '../src/campaign/data';
import type { Stance } from '../src/campaign/types';
import type { BuildingKind } from '../src/core/types';
import { faceIcon, jobIcon, resIcon, stanceIcon, uiIcon } from '../src/ui/campaign/icons';
import { renderLeader, type LeaderMood } from '../src/ui/campaign/leaders';

const UI = ['joy', 'people', 'home', 'sword', 'guard', 'ship', 'warship', 'turn', 'age', 'beacon', 'gift', 'handshake', 'news'] as const;

/** Every tag closes in order, and nothing is scripted, external or missing. */
function expectSvg(s: string): void {
  expect(s.startsWith('<svg')).toBe(true);
  expect(s).toContain('aria-hidden="true"');
  expect(s).not.toMatch(/<script|href=|url\(|undefined|NaN| id=/);
  const open: string[] = [];
  for (const [, close, name, self] of s.matchAll(/<(\/?)([a-zA-Z]+)[^<>]*?(\/?)>/g)) {
    if (close) expect(open.pop()).toBe(name);
    else if (!self) open.push(name);
  }
  expect(open).toEqual([]);
}

describe('campaign portraits and icons', () => {
  it('draws every leader in every mood', () => {
    for (const id of FACTION_LEADERS) {
      const moods = (['calm', 'happy', 'angry'] as LeaderMood[]).map((m) => renderLeader(id, m));
      moods.forEach(expectSvg);
      expect(new Set(moods).size).toBe(3);
    }
  });

  it('has an icon for every resource, job, stance and symbol', () => {
    RESOURCES.forEach((r) => expectSvg(resIcon(r)));
    [...(Object.keys(JOBS) as BuildingKind[]), 'soldier' as const, 'envoy' as const, 'sailor' as const, 'idle' as const].forEach((k) => expectSvg(jobIcon(k)));
    (Object.keys(STANCES) as Stance[]).forEach((s) => expectSvg(stanceIcon(s)));
    UI.forEach((n) => expectSvg(uiIcon(n)));
    expect(resIcon('food')).toContain('width="18"');
  });

  it('gives the same number the same face', () => {
    const faces = Array.from({ length: 40 }, (_, i) => faceIcon(i));
    faces.forEach(expectSvg);
    expect(faces.map((_, i) => faceIcon(i))).toEqual(faces);
    expect(new Set(faces).size).toBeGreaterThan(30);
    expectSvg(faceIcon(-7, 24));
  });
});
