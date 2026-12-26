// Searches for the Arcade riddles and writes src/core/riddle-data.ts.
// Usage: node scripts/make-riddles.mjs [ids...]   (about a minute; run it after changing rules or RIDDLE_SPECS)
// With ids, only those riddles are searched again and the rest stay as they are.
// For every spec it tries islands and hands, solves each with a beam search, and keeps the one where the best answer
// beats a player who only takes the best next move by the most.
import './ts-hook.mjs';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const SECONDS = process.argv.length > 2 ? 20 : 45;
const WORKERS = 8;
const ids = process.argv.slice(2).map(Number);

if (isMainThread) {
  const { RIDDLE_SPECS } = await import('../src/core/riddles.ts');
  const { RIDDLE_DATA } = await import('../src/core/riddle-data.ts');
  const best = new Map();
  await Promise.all(
    Array.from({ length: WORKERS }, (_, i) => new Promise((done, fail) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: { part: i, ids } });
      w.on('message', (m) => { if (!best.has(m.id) || m.interest > best.get(m.id).interest) best.set(m.id, m); });
      w.on('error', fail);
      w.on('exit', done);
    })),
  );
  const rows = RIDDLE_SPECS.map((s) => {
    if (ids.length > 0 && !ids.includes(s.id)) return `  ${s.id}: ${JSON.stringify(RIDDLE_DATA[s.id])},`;
    const m = best.get(s.id);
    if (!m) throw new Error(`No riddle found for ${s.id}`);
    console.log(`${s.id} ${s.goal} ${m.goal} (greedy ${m.greedy}, best ${m.best}) score ${m.stars} hand ${m.hand} interest ${m.interest.toFixed(1)}`);
    const { seed, hand, answer, goal, stars } = m;
    return `  ${s.id}: ${JSON.stringify({ seed, goal, stars, hand, answer })},`;
  });
  writeFileSync(
    fileURLToPath(new URL('../src/core/riddle-data.ts', import.meta.url)),
    `import type { RiddleDef } from './levels';

/** Written by scripts/make-riddles.mjs: each riddle with one good answer. Do not edit by hand. */
export const RIDDLE_DATA: Record<number, RiddleDef & { goal: number; stars: [number, number, number] }> = {
${rows.join('\n')}
};
`,
  );
} else {
  const riddles = await import('../src/core/riddles.ts');
  const { riddleLevel } = riddles;
  const RIDDLE_SPECS = riddles.RIDDLE_SPECS.filter((s) => workerData.ids.length === 0 || workerData.ids.includes(s.id));
  const core = await import('../src/core/index.ts');
  const { RIDDLES, canPlace, newGame, place, promise } = core;
  let rng = 1000 + workerData.part;
  const roll = (n) => { const [v, next] = core.nextRandom(rng); rng = next; return Math.floor(v * n); };
  const got = (s, goal) => (goal === 'grow' ? s.stats.grown : goal === 'chain' ? s.stats.longestChain : s.districts.length);
  const worth = (s, goal) => got(s, goal) * 40 + s.score + promise(s) * 1.5;
  const board = (s) => Object.values(s.cells).map((c) => (c.building ? c.building.kind[0] + c.building.kind.length + c.building.level : '.')).join('') + s.hand.map((c) => c.kind).sort().join();

  /** Keeps the `width` most promising towns after each card. Width 1 is a player who only looks at the next move. */
  const solve = (start, goal, width) => {
    let beam = [{ s: start, path: [] }];
    let done = [];
    while (beam.length > 0) {
      const next = new Map();
      for (const { s, path } of beam) {
        const seen = new Set();
        s.hand.forEach((card, i) => {
          if (seen.has(card.kind)) return;
          seen.add(card.kind);
          for (const c of Object.values(s.cells)) {
            if (!canPlace(s, c, card.kind)) continue;
            const after = place(s, i, c).state;
            const step = { s: after, path: [...path, [card.kind, c.q, c.r]] };
            if (after.phase !== 'placing') done.push(step);
            else {
              const k = board(after);
              if (!next.has(k)) next.set(k, step);
            }
          }
        });
      }
      const rate = width === 1 ? (x) => got(x.s, goal) * 40 + x.s.score : (x) => worth(x.s, goal);
      beam = [...next.values()].map((x) => ({ x, v: rate(x) })).sort((a, b) => b.v - a.v).slice(0, width).map((y) => y.x);
    }
    done.sort((a, b) => got(b.s, goal) - got(a.s, goal) || b.s.score - a.s.score);
    return done;
  };

  const stop = Date.now() + SECONDS * 1000;
  const top = new Map();
  for (let n = workerData.part; Date.now() < stop; n++) {
    const spec = RIDDLE_SPECS[n % RIDDLE_SPECS.length];
    const pool = [...spec.pool];
    const hand = Array.from({ length: spec.cards }, () => pool.splice(roll(pool.length), 1)[0]);
    const seed = 1 + roll(5000);
    RIDDLES.length = 0;
    RIDDLES.push(riddleLevel(spec, { seed, hand, answer: [], goal: 99, stars: [0, 0, 0] }));
    const start = newGame(seed, { mode: 'arcade', levelId: spec.id });
    if (Object.values(start.cells).filter((c) => canPlace(start, c, 'cottage')).length < spec.cards + 3) continue;
    const quick = solve(start, spec.goal, 1)[0];
    const good = solve(start, spec.goal, 24)[0];
    if (!quick || !good) continue;
    const rate = (g) => {
      const goal = got(g.s, spec.goal);
      const greedy = got(quick.s, spec.goal);
      // Worth a player's time: the plain way falls short, and the answer uses every card.
      return { goal, greedy, interest: (goal > greedy ? 10 : 0) + goal * 3 + (g.s.score - quick.s.score) * 0.15 + (g.path.length === spec.cards ? 5 : 0) };
    };
    if (rate(good).interest <= (top.get(spec.id) ?? 0)) continue;
    const fine = solve(start, spec.goal, 120)[0];
    const r = rate(fine);
    if (r.interest <= (top.get(spec.id) ?? 0)) continue;
    top.set(spec.id, r.interest);
    const three = fine.s.score;
    // The goal sits between the plain way and the best answer; the third star asks for the best.
    const goal = spec.goal === 'chain' || r.goal <= 2 ? r.goal : r.greedy + 1 + Math.floor((r.goal - r.greedy - 1) / 2);
    parentPort.postMessage({ id: spec.id, seed, hand, answer: fine.path, ...r, goal, best: r.goal, stars: [Math.round(three * 0.55), Math.round(three * 0.8), three] });
  }
}
