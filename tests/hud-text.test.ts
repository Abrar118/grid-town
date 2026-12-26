import { describe, expect, it, vi } from 'vitest';
import { endlessTarget, getLevel, newGame } from '../src/core';
import { formatHudBanner, strikeLine } from '../src/ui/modes-logic';

describe('HUD text', () => {
  it('counts down borrowed time', () => {
    const s = newGame(1, { mode: 'arcade', levelId: 1 });
    const over = { ...s, overtime: 3, turn: s.turnsPerSeason };
    expect(formatHudBanner(over).secondary).toBe('Borrowed time \u00b7 3 turns left');
    expect(formatHudBanner({ ...over, turn: over.turn + 2 }).secondary).toBe('Borrowed time \u00b7 1 turn left');
  });

  it('names riddles and counts their cards', () => {
    const s = newGame(1, { mode: 'arcade', levelId: 101 });
    const banner = formatHudBanner(s);
    expect(banner.primary).toBe(`Riddle \u00b7 ${getLevel(101)!.name}`);
    expect(banner.secondary).toBe(`${s.hand.length} cards left`);
    expect(banner.showPips).toBe(false);
  });

  it('takes the endless target from the run, else the formula', () => {
    const s = newGame(1, { mode: 'endless' });
    expect(formatHudBanner({ ...s, seasonTargets: [123] }).target).toBe(123);
    expect(formatHudBanner({ ...s, seasonTargets: [] }).target).toBe(endlessTarget(0));
  });

  it('words storm strikes', () => {
    expect(strikeLine('wither', 2)).toBe('Strikes in 2: withers');
    expect(strikeLine('freeze', 1)).toBe('Strikes after your next card: freezes');
    expect(strikeLine('ignite', 2, true)).toBe('Storm strikes here in 2 turns: sets fire');
  });

  it('has a tutorial for every new feature', async () => {
    vi.stubGlobal('window', { addEventListener: () => {} });
    const { tutorialById } = await import('../src/ui/tutorials');
    for (const id of ['districts', 'marvels', 'storm', 'overtime', 'hint', 'relics', 'riddle']) {
      expect(tutorialById(id), id).toBeDefined();
    }
    vi.unstubAllGlobals();
  });
});
