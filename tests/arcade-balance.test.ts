import { describe, expect, it } from 'vitest';
import { AGES, LEVELS } from '../src/core';
import { playArcadeBot } from './bot';

const SEEDS = 10;

describe('arcade balance (bot across 30 levels)', () => {
  it('reports clear rates per level and per age', () => {
    const byAge = new Map<string, { wins: number; total: number; stars3: number }>();
    for (const age of AGES) byAge.set(age.id, { wins: 0, total: 0, stars3: 0 });

    const lines: string[] = [];
    for (const lvl of LEVELS) {
      let wins = 0;
      let stars3 = 0;
      let objDone = 0;
      let totalScore = 0;
      for (let seed = 1; seed <= SEEDS; seed++) {
        const r = playArcadeBot(lvl.id, seed);
        if (r.won) wins++;
        if (r.stars === 3) stars3++;
        if (r.objectivesDone) objDone++;
        totalScore += r.score;
      }
      const bucket = byAge.get(lvl.age)!;
      bucket.wins += wins;
      bucket.total += SEEDS;
      bucket.stars3 += stars3;
      const avg = Math.round(totalScore / SEEDS);
      lines.push(
        `L${String(lvl.id).padStart(2, '0')} (${lvl.age.slice(0, 3)}) win ${wins}/${SEEDS} obj ${objDone}/${SEEDS} 3★ ${stars3}/${SEEDS} avg ${avg} tgt [${lvl.seasonTargets.join(',')}]`,
      );
    }

    console.log('\n' + lines.join('\n'));
    for (const age of AGES) {
      const b = byAge.get(age.id)!;
      console.log(`AGE ${age.id}: ${b.wins}/${b.total} (${Math.round((100 * b.wins) / b.total)}%), 3★ ${b.stars3}/${b.total}`);
    }

    // Levels 1-5: bot clears >= 80% on average
    let earlyWins = 0;
    for (const lvl of LEVELS.slice(0, 5)) {
      for (let seed = 1; seed <= SEEDS; seed++) if (playArcadeBot(lvl.id, seed).won) earlyWins++;
    }
    expect(earlyWins / (5 * SEEDS)).toBeGreaterThanOrEqual(0.8);
  }, 300000);
});
