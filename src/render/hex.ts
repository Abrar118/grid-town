// Pointy-top axial hex helpers and small math utilities (render-local).
export const SIZE = 1;
export const SQRT3 = Math.sqrt(3);

/** Neighbor order: (+1,0),(+1,-1),(0,-1),(-1,0),(-1,+1),(0,+1) */
export const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

export function hexToWorld(q: number, r: number): { x: number; z: number } {
  return { x: SIZE * SQRT3 * (q + r / 2), z: SIZE * 1.5 * r };
}

export const keyOf = (q: number, r: number): string => `${q},${r}`;

/** Deterministic hash of integers to [0,1). */
export function hash(a: number, b = 0, c = 0, d = 0): number {
  let h = 2166136261;
  for (const v of [a, b, c, d]) {
    h = Math.imul(h ^ (v | 0), 16777619);
    h ^= h >>> 15;
    h = Math.imul(h, 2246822519);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 3266489917);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
export const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
