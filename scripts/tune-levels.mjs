// Picks the islands and score goals of the Arcade levels and writes src/core/level-tuning.ts.
// Usage: node scripts/tune-levels.mjs   (about a minute; run it after changing rules or levels)
// Every level gets 3 islands on which the hint logic (core/advisor.ts) wins without borrowed time, and its 3-star
// score is set below the lowest of those three wins. So each island is proven to allow 3 stars.
import './ts-hook.mjs';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const SEEDS = 40;
const WORKERS = 8;
/** 1-star score as a share of the 3-star score, by chapter: later chapters forgive less. */
const ONE_STAR = [0.5, 0.54, 0.57, 0.6, 0.62, 0.64];

if (isMainThread) {
  const { LEVELS } = await import('../src/core/index.ts');
  const rows = [];
  await Promise.all(
    Array.from({ length: WORKERS }, (_, i) => new Promise((done, fail) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: LEVELS.map((l) => l.id).filter((id) => id % WORKERS === i) });
      w.on('message', (m) => rows.push(m));
      w.on('error', fail);
      w.on('exit', done);
    })),
  );
  rows.sort((a, b) => a.id - b.id);
  for (const r of rows) console.log(`L${r.id} wins ${r.wins}/${SEEDS} islands ${r.seeds} targets ${r.targets} stars ${r.stars}`);
  const body = rows.map((r) => `  ${r.id}: { seeds: [${r.seeds.join(', ')}], targets: [${r.targets.join(', ')}], stars: [${r.stars.join(', ')}] },`).join('\n');
  writeFileSync(
    fileURLToPath(new URL('../src/core/level-tuning.ts', import.meta.url)),
    `/** Written by scripts/tune-levels.mjs: islands proven to allow 3 stars, and the score goals. Do not edit by hand. */
export interface LevelTuning {
  seeds: number[];
  targets: [number, number];
  stars: [number, number, number];
}

export const LEVEL_TUNING: Record<number, LevelTuning> = {
${body}
};
`,
  );
} else {
  const { getLevel } = await import('../src/core/index.ts');
  const { playArcadeBot } = await import('../tests/bot.ts');
  for (const id of workerData) {
    const runs = [];
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = playArcadeBot(id, seed, { ignoreTargets: true });
      if (r.objectivesDone && !r.state.overtimeUsed) runs.push({ seed, first: r.firstSeason, score: r.score });
    }
    runs.sort((a, b) => b.score - a.score);
    // Good islands, but not the luckiest ones.
    const from = Math.floor(runs.length * 0.2);
    const pick = runs.slice(from, from + 3);
    if (pick.length < 3) throw new Error(`Level ${id}: only ${runs.length} winnable islands`);
    const three = Math.floor((Math.min(...pick.map((r) => r.score)) * 0.94) / 5) * 5;
    const one = Math.round(three * ONE_STAR[getLevel(id).chapter - 1]);
    const first = Math.min(Math.round(Math.min(...pick.map((r) => r.first)) * 0.7), Math.round(one * 0.5));
    parentPort.postMessage({
      id, wins: runs.length, seeds: pick.map((r) => r.seed), targets: [first, one], stars: [one, Math.round((one + three) / 2), three],
    });
  }
}
