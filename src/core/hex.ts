import type { CellKey, Hex } from './types';

export function key(h: Hex): CellKey {
  return `${h.q},${h.r}`;
}

export function parseKey(k: CellKey): Hex {
  const [q, r] = k.split(',').map(Number);
  return { q, r };
}

/** Pointy-top axial neighbours, fixed order: E, NE, NW, W, SW, SE. */
const DIRS: Hex[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export function neighbors(h: Hex): Hex[] {
  return DIRS.map((d) => ({ q: h.q + d.q, r: h.r + d.r }));
}

export function distance(a: Hex, b: Hex): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export function hexesInRadius(center: Hex, radius: number): Hex[] {
  const out: Hex[] = [];
  for (let q = -radius; q <= radius; q++) {
    const r1 = Math.max(-radius, -q - radius);
    const r2 = Math.min(radius, -q + radius);
    for (let r = r1; r <= r2; r++) out.push({ q: center.q + q, r: center.r + r });
  }
  return out;
}

/** Hexes strictly between two hexes on the straight line between them (cube lerp). */
export function hexLineBetween(a: Hex, b: Hex): Hex[] {
  const d = distance(a, b);
  const out: Hex[] = [];
  for (let i = 1; i < d; i++) {
    const t = i / d;
    const fq = a.q + (b.q - a.q) * t + 1e-6;
    const fr = a.r + (b.r - a.r) * t + 1e-6;
    const fs = -fq - fr;
    let rq = Math.round(fq);
    let rr = Math.round(fr);
    const rs = Math.round(fs);
    const dq = Math.abs(rq - fq);
    const dr = Math.abs(rr - fr);
    const ds = Math.abs(rs - fs);
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;
    // + 0 turns -0 into 0, which a save would lose.
    out.push({ q: rq + 0, r: rr + 0 });
  }
  return out;
}
