// Layouts of the Nuclear Age buildings (docs/nuclear-age.md, "Look"). Same conventions as layout.ts:
// a hex is 1.0 to the corner, its corners point along +-z, the pad top is at y = 0.05.
import type { Builder, Style } from './record.ts';

const CER = 0xf4efe4;
const SAND = 0xdcc29a;
const SANDD = 0xa98a62;
const GRAPH = 0x3b424d;
const STEEL = 0x9aa5ae;
const GOLD = 0xf2c14e;
const TEAL = 0x5fe0d2;
const WARN = 0xf5c12e;
const DARK = 0x252a33;
const CONC = 0xc9c4b8;
const COAL = 0x34313a;
const BRICK = 0xa8584a;
const SLATE = 0x5b6475;
const PAVE = 0xd8cbac;
const LAWN = 0x8fce5c;
const WARM = 0xffe0a0;
const COOL = 0xa9d6ea;
const DIM = 0x6f93ad;

const PI = Math.PI;
const HALF = PI / 2;
const DEG = PI / 180;

const ash: Style = { kind: 'ashlar' };
const cer: Style = { kind: 'ceramic' };
const con: Style = { kind: 'concrete' };
const met: Style = { kind: 'metal' };
const gold: Style = { kind: 'gold' };
const paint: Style = { kind: 'paint' };
/** A light line: glows at all times and is left out of the bake. */
const light: Style = { kind: 'pane', bucket: 'glow' };

type Pt = [number, number];

/** Regular polygon; corner i sits at angle phase + i / n of a turn, measured from +z. */
function ngon(n: number, r: number, phase = 0, x = 0, z = 0): Pt[] {
  return Array.from({ length: n }, (_, i): Pt => {
    const a = phase + (i / n) * PI * 2;
    return [x + Math.sin(a) * r, z + Math.cos(a) * r];
  });
}

/** Point `dist` out along angle a and `lat` to the right of it. */
const out = (a: number, dist: number, lat = 0, x = 0, z = 0): Pt => [x + Math.sin(a) * dist + Math.cos(a) * lat, z + Math.cos(a) * dist - Math.sin(a) * lat];

const pad = (b: Builder, color: number, kind = 'ashlar'): void => b.prism(ngon(6, 0.655), 0, 0.05, color, { kind });

/** The four faces of a box centred on x, z: face centre, direction it looks, width. */
function faces(x: number, z: number, w: number, d: number, fn: (fx: number, fz: number, ry: number, width: number, i: number) => void): void {
  fn(x, z + d / 2, 0, w, 0);
  fn(x + w / 2, z, HALF, d, 1);
  fn(x, z - d / 2, PI, w, 2);
  fn(x - w / 2, z, -HALF, d, 3);
}

/** Windows on all four faces of a box. */
function boxWindows(b: Builder, x: number, z: number, w: number, d: number, y: number, rows: number, dy: number, pitch = 0.055, inset = 0.05): void {
  faces(x, z, w, d, (fx, fz, ry, width) => b.panes(fx, y, fz, ry, width - inset, Math.max(1, Math.floor((width - inset) / pitch)), rows, dy));
}

/** A projecting course around a box. */
const course = (b: Builder, x: number, z: number, w: number, d: number, y: number, h = 0.03, color = CER, o: Style = cer): void =>
  b.block(w, h, d, x, y, z, color, { ...o, bevel: 0.006 });

/** Small square roof with a gold point. */
const cap = (b: Builder, x: number, y: number, z: number, r: number, h: number, color = GOLD, o: Style = gold): void =>
  b.spin([[r, 0], [0.002, h]], 4, x, y, z, color, { ...o, phase: PI / 4, smooth: false, cap: false });

/** A ring around the y axis (band when `flat` is 0, else a thick collar). */
const band = (b: Builder, x: number, y: number, z: number, r: number, h: number, color: number, o: Style & { sz?: number } = light, seg = 24): void =>
  b.spin([[r, 0], [r, h]], seg, x, y, z, color, { ...o, cap: false });

const disc = (b: Builder, x: number, y: number, z: number, r: number, h: number, color: number, o: Style & { sz?: number; sx?: number } = cer, seg = 24): void =>
  b.spin([[0.01, 0], [r, 0], [r, h]], seg, x, y, z, color, { ...o, smooth: false });

// ---------- Coal plant ----------
function coalplant1(b: Builder): void {
  pad(b, 0xb8ab94, 'concrete');
  b.block(0.54, 0.31, 0.32, -0.09, 0.05, -0.02, BRICK, { kind: 'brick' });
  b.block(0.56, 0.03, 0.34, -0.09, 0.05, -0.02, 0x8f8b80, con);
  b.block(0.57, 0.025, 0.35, -0.09, 0.34, -0.02, 0xe8dcc0, cer);
  b.roof(0.36, 0.17, 0.57, -0.09, 0.362, -0.02, SLATE, HALF);
  // roof lantern
  b.block(0.3, 0.05, 0.09, -0.09, 0.49, -0.02, BRICK, { kind: 'brick' });
  b.panes(-0.09, 0.5, 0.025, 0, 0.28, 6, 1, 0.1, 0.026, 0.028, WARM);
  b.roof(0.12, 0.05, 0.32, -0.09, 0.538, -0.02, SLATE, HALF);
  for (const x of [-0.29, -0.155, -0.02, 0.115]) {
    b.arch(x, 0.1, 0.14, 0, 0.072, 0.19, 0.016, 0.015, 0xe8dcc0, { kind: 'stone', fill: WARM, fillKind: 'pane' });
    b.block(0.006, 0.16, 0.006, x, 0.1, 0.147, DARK, { bevel: 0 });
    b.block(0.07, 0.006, 0.006, x, 0.19, 0.147, DARK, { bevel: 0 });
    b.arch(x, 0.1, -0.18, PI, 0.072, 0.19, 0.016, 0.015, 0xe8dcc0, { kind: 'stone', fill: DIM, fillKind: 'pane' });
  }
  b.arch(0.18, 0.05, -0.02, HALF, 0.14, 0.2, 0.024, 0.022, 0xe8dcc0, { kind: 'stone', fill: 0x5a3d2b, fillKind: 'wood' });
  b.arch(-0.36, 0.1, -0.02, -HALF, 0.1, 0.2, 0.016, 0.016, 0xe8dcc0, { kind: 'stone', fill: WARM, fillKind: 'pane' });
  // two tapering stacks
  for (const [x, z, h] of [[-0.33, -0.3, 1.25], [-0.07, -0.37, 1.12]] as const) {
    b.block(0.19, 0.09, 0.19, x, 0.05, z, BRICK, { kind: 'brick' });
    b.spin([[0.085, 0], [0.052, h - 0.09]], 16, x, 0.14, z, BRICK, { kind: 'brick', cap: false });
    for (const [t, c] of [[0.55, 0xe8dcc0], [0.84, CER], [0.93, BRICK]] as const) {
      const y = 0.14 + (h - 0.09) * t;
      const r = 0.085 - 0.033 * t;
      b.spin([[r + 0.009, 0], [r + 0.007, 0.035]], 16, x, y, z, c, { kind: c === BRICK ? 'brick' : 'stone', cap: false });
    }
    b.spin([[0.05, 0], [0.064, 0.012], [0.064, 0.045], [0.043, 0.045]], 16, x, 0.05 + h - 0.045, z, SANDD, { kind: 'stone', cap: false, smooth: false });
    b.spin([[0.043, 0], [0.043, 0.06]], 16, x, 0.05 + h - 0.06, z, DARK, { inside: true });
    disc(b, x, 0.05 + h - 0.06, z, 0.044, 0.002, DARK, paint, 16);
  }
  // coal heap and conveyor into the hall
  b.rock(0.15, 0.37, 0.07, 0.19, COAL, { sy: 0.75, jitter: 0.45 });
  b.rock(0.09, 0.27, 0.06, 0.3, COAL, { sy: 0.7 });
  b.rock(0.07, 0.47, 0.05, 0.07, COAL, { sy: 0.7 });
  b.block(0.36, 0.035, 0.075, 0.28, 0.232, 0.085, STEEL, { kind: 'metal', rot: [0, -0.5, -0.68] });
  for (let i = 0; i < 6; i++) {
    const t = i / 6 + 0.06;
    b.rock(0.022, 0.15 + 0.25 * t, 0.375 - 0.22 * t, 0.015 + 0.14 * t, COAL, { sy: 0.7, sub: 1 });
  }
  for (const [x, y, z] of [[0.24, 0.22, 0.065], [0.32, 0.15, 0.11]] as const) b.tube([[x, 0.05, z], [x, y, z]], 0.01, DARK, met);
  // small crane
  const cx = 0.4;
  const cz = -0.2;
  b.block(0.09, 0.04, 0.09, cx, 0.05, cz, CONC, con);
  for (const dx of [-0.022, 0.022]) for (const dz of [-0.022, 0.022]) b.tube([[cx + dx, 0.09, cz + dz], [cx + dx, 0.6, cz + dz]], 0.006, WARN, { seg: 4 });
  for (let i = 0; i < 5; i++) {
    const y = 0.11 + i * 0.1;
    b.tube([[cx - 0.022, y, cz + 0.022], [cx + 0.022, y + 0.09, cz + 0.022]], 0.004, WARN, { seg: 4 });
    b.tube([[cx + 0.022, y, cz + 0.022], [cx + 0.022, y + 0.09, cz - 0.022]], 0.004, WARN, { seg: 4 });
  }
  b.block(0.07, 0.06, 0.07, cx, 0.6, cz, WARN, paint);
  b.panes(cx, 0.615, cz + 0.035, 0, 0.05, 2, 1, 0.1, 0.02, 0.03, COOL);
  b.tube([[cx + 0.1, 0.665, cz - 0.04], [cx - 0.17, 0.665, cz + 0.07]], 0.012, WARN, { seg: 4 });
  b.tube([[cx + 0.1, 0.665, cz - 0.04], [cx, 0.75, cz], [cx - 0.17, 0.665, cz + 0.07]], 0.004, DARK, { seg: 4 });
  b.block(0.05, 0.05, 0.05, cx + 0.085, 0.63, cz - 0.035, DARK, met);
  b.tube([[cx - 0.15, 0.66, cz + 0.062], [cx - 0.15, 0.36, cz + 0.062]], 0.003, DARK, { seg: 4 });
  b.crate(cx - 0.15, 0.29, cz + 0.062, 0.07, 0.4);
  for (const [x, z, s, r] of [[-0.38, 0.29, 0.09, 0.2], [-0.27, 0.31, 0.075, -0.3], [-0.34, 0.39, 0.065, 0.6]] as const) b.crate(x, 0.05, z, s, r);
  b.crate(-0.37, 0.14, 0.29, 0.06, 0.5);
  b.barrel(-0.17, 0.3, 0x6f4529);
  b.barrel(0.06, 0.28, 0x6f4529);
  b.post(-0.04, 0.44, 0.2);
}

// ---------- Hydro dam ----------
function hydro1(b: Builder): void {
  pad(b, 0x9fbf78, 'grass');
  const zAt = (x: number): number => -0.16 + 0.5 * x * x;
  const n = 12;
  const xs = Array.from({ length: n + 1 }, (_, i) => -0.54 + (i / n) * 1.08);
  const slice = (x0: number, x1: number, back: number, front: number, y: number, h: number, color: number, o: Style): void =>
    b.prism([[x0, zAt(x0) + back], [x1, zAt(x1) + back], [x1, zAt(x1) + front], [x0, zAt(x0) + front]], y, h, color, o);
  for (let i = 0; i < n; i++) {
    const [x0, x1] = [xs[i], xs[i + 1]];
    slice(x0, x1, -0.05, 0.22, 0, 0.14, SANDD, ash);
    slice(x0, x1, -0.05, 0.15, 0.14, 0.14, SAND, ash);
    slice(x0, x1, -0.05, 0.085, 0.28, 0.14, SAND, ash);
    slice(x0, x1, -0.065, 0.1, 0.42, 0.028, CER, cer);
  }
  // end towers
  for (const x of [-0.54, 0.54]) {
    b.block(0.09, 0.5, 0.17, x, 0.0, zAt(x) + 0.03, SAND, ash);
    course(b, x, zAt(x) + 0.03, 0.11, 0.19, 0.5);
    cap(b, x, 0.53, zAt(x) + 0.03, 0.07, 0.08, SLATE, paint);
    b.panes(x, 0.34, zAt(x) + 0.115, 0, 0.05, 2, 1, 0.1, 0.018, 0.06, WARM);
  }
  // three spillways with white water
  for (const x of [-0.27, 0, 0.27]) {
    const z = zAt(x);
    b.block(0.11, 0.016, 0.47, x, 0.238, z + 0.155, 0xdaf4ff, { kind: 'water', rot: [1.0, 0, 0], bevel: 0 });
    b.block(0.045, 0.018, 0.44, x + 0.012, 0.248, z + 0.158, 0xffffff, { kind: 'paint', rot: [1.0, 0, 0], bevel: 0 });
    b.block(0.11, 0.016, 0.08, x, 0.425, z + 0.02, 0xbfeaf8, { kind: 'water', bevel: 0 });
    for (const dx of [-0.067, 0.067]) {
      b.wedge(x + dx, 0, z + 0.06, 0, 0.026, 0.25, 0.026, 0.03, 0.47, CER, cer);
    }
    for (let i = 0; i < 6; i++) b.rock(0.026 + (i % 3) * 0.008, x - 0.055 + i * 0.022, 0.07, z + 0.27 + (i % 2) * 0.025, 0xf4fbff, { kind: 'cloth', sy: 0.65, sub: 1 });
  }
  // walkway railings on the crest
  b.rail(xs.map((x): Pt => [x, zAt(x) + 0.09]), 0.448, 0.05, STEEL);
  b.rail(xs.map((x): Pt => [x, zAt(x) - 0.055]), 0.448, 0.05, STEEL);
  // reservoir behind, stilling pool in front
  b.prism([...xs.map((x): Pt => [x, zAt(x) - 0.045]), [0.54, -0.3], [0.05, -0.6], [-0.05, -0.6], [-0.54, -0.3]], 0.04, 0.31, 0x55b8d8, { kind: 'water' });
  b.prism([[-0.39, zAt(-0.39) + 0.21], [-0.2, zAt(-0.2) + 0.21], [0, zAt(0) + 0.21], [0.2, zAt(0.2) + 0.21], [0.39, zAt(0.39) + 0.21], [0.16, 0.27], [-0.16, 0.27]], 0.05, 0.012, 0x6cc8e2, { kind: 'water' });
  for (const [x, z, r] of [[-0.5, -0.27, 0.085], [0.5, -0.27, 0.075], [-0.33, -0.43, 0.07], [0.31, -0.44, 0.09], [0.02, -0.58, 0.06]] as const) b.rock(r, x, 0.3, z, 0x9d968a, { sy: 0.8 });
  b.sapling(-0.24, -0.45, 0.42, 0x4f9a44);
  b.sapling(0.18, -0.48, 0.36, 0x6bb04a);
  // turbine hall with tall windows
  b.block(0.27, 0.19, 0.16, 0.25, 0.05, 0.34, CER, cer);
  course(b, 0.25, 0.34, 0.29, 0.18, 0.24, 0.022, SANDD, ash);
  b.vault(0.25, 0.262, 0.34, HALF, 0.17, 0.07, 0.27, STEEL, met);
  for (const x of [0.16, 0.25, 0.34]) b.arch(x, 0.07, 0.42, 0, 0.048, 0.14, 0.014, 0.011, SAND, { kind: 'stone', fill: WARM, fillKind: 'pane' });
  b.panes(0.385, 0.1, 0.34, HALF, 0.12, 3, 1, 0.1, 0.024, 0.1, WARM);
  // transformer yard
  b.block(0.3, 0.012, 0.19, -0.25, 0.05, 0.34, CONC, con);
  for (const x of [-0.34, -0.25, -0.16]) {
    b.block(0.055, 0.075, 0.065, x, 0.062, 0.32, 0x7c8791, met);
    for (const dz of [-0.025, 0, 0.025]) b.block(0.064, 0.05, 0.007, x, 0.075, 0.32 + dz, DARK, { kind: 'metal', bevel: 0 });
    for (const dx of [-0.015, 0.015]) {
      b.tube([[x + dx, 0.13, 0.32], [x + dx, 0.19, 0.32]], 0.007, CER, { seg: 5 });
      b.block(0.022, 0.012, 0.022, x + dx, 0.165, 0.32, 0x9a5a3a, { bevel: 0 });
    }
  }
  b.rail([[-0.4, 0.25], [-0.4, 0.43], [-0.1, 0.43], [-0.1, 0.25]], 0.05, 0.065, DARK, { gap: 0.06 });
  // mast with cross arms
  b.tube([[-0.43, 0.05, 0.25], [-0.43, 0.7, 0.25]], 0.012, STEEL, met);
  for (const y of [0.56, 0.65]) b.block(0.13, 0.014, 0.014, -0.43, y, 0.25, STEEL, met);
  b.post(0.06, 0.42, 0.16);
}

// ---------- Reactor ----------
/** Containment dome: drum from the pad, ribbed cap, gold ring. */
function containment(b: Builder, x: number, z: number, r: number, drum: number, rise: number, ribs = 8): void {
  const y = 0.05 + drum;
  b.spin([[r * 1.07, 0], [r * 1.07, 0.04], [r, 0.05], [r, drum]], 24, x, 0.05, z, CER, { ...cer, cap: false, smooth: false });
  const prof = Array.from({ length: 8 }, (_, i): Pt => {
    const t = (i / 7) * HALF;
    return [Math.cos(t) * r * 0.985 + 0.002, Math.sin(t) * rise];
  });
  b.spin(prof, 24, x, y, z, CER, { kind: 'paint' });
  for (let i = 0; i < ribs; i++) {
    const a = ((i + 0.5) / ribs) * PI * 2;
    b.tube(prof.slice(0, 7).map(([pr, py]): [number, number, number] => [x + Math.sin(a) * (pr + 0.004), y + py, z + Math.cos(a) * (pr + 0.004)]), r * 0.028, 0xd8d2c2, { seg: 4 });
    b.block(r * 0.11, drum - 0.05, r * 0.09, x + Math.sin(a) * r, 0.09, z + Math.cos(a) * r, 0xd8d2c2, { ...cer, ry: a, bevel: 0 });
  }
  b.spin([[r * 1.04, -0.014], [r * 1.09, 0.006], [r * 1.09, 0.02], [r * 0.99, 0.04]], 24, x, y, z, GOLD, { ...gold, cap: false, smooth: false });
  disc(b, x, y + rise - 0.015, z, r * 0.2, 0.045, SANDD, ash, 12);
  b.spin([[r * 0.17, 0], [r * 0.13, 0.03], [0.002, 0.055]], 12, x, y + rise + 0.03, z, GOLD, gold);
}

function reactor1(b: Builder): void {
  pad(b, 0xcfc8b8, 'concrete');
  containment(b, -0.12, -0.12, 0.3, 0.47, 0.4);
  b.tube([[-0.12, 0.99, -0.12], [-0.12, 1.2, -0.12]], 0.007, STEEL, met);
  b.block(0.022, 0.022, 0.022, -0.12, 1.19, -0.12, 0xff6a5a, { bucket: 'glow', kind: 'pane', bevel: 0 });
  band(b, -0.12, 0.34, -0.12, 0.304, 0.014, TEAL);
  for (const a of [-0.7, 0, 0.7, 1.4]) {
    const [x, z] = out(a, 0.295, 0, -0.12, -0.12);
    b.arch(x, 0.05, z, a, 0.075, a === 0 ? 0.15 : 0.12, 0.03, 0.018, SAND, { kind: 'stone', fill: a === 0 ? DARK : WARM, fillKind: a === 0 ? 'metal' : 'pane' });
  }
  // turbine hall
  b.block(0.24, 0.19, 0.46, 0.33, 0.05, 0.02, SAND, ash);
  course(b, 0.33, 0.02, 0.26, 0.48, 0.24, 0.022);
  b.vault(0.33, 0.262, 0.02, 0, 0.23, 0.11, 0.46, STEEL, met);
  for (const z of [-0.14, -0.02, 0.1, 0.19]) b.block(0.255, 0.012, 0.018, 0.33, 0.252, z, DARK, { kind: 'metal', bevel: 0 });
  b.vault(0.33, 0.362, 0.02, 0, 0.06, 0.035, 0.36, CER, cer);
  for (const z of [-0.14, -0.05, 0.04, 0.13]) b.arch(0.45, 0.07, z, HALF, 0.05, 0.14, 0.012, 0.01, CER, { ...cer, fill: WARM, fillKind: 'pane' });
  b.arch(0.33, 0.05, 0.25, 0, 0.1, 0.16, 0.016, 0.018, CER, { ...cer, fill: DARK, fillKind: 'metal' });
  b.panes(0.33, 0.28, 0.25, 0, 0.1, 3, 1, 0.1, 0.022, 0.03, COOL);
  // pump house with two intake pipes
  b.block(0.22, 0.13, 0.15, -0.19, 0.05, 0.37, SAND, ash);
  course(b, -0.19, 0.37, 0.24, 0.17, 0.18, 0.025, SLATE, paint);
  b.panes(-0.19, 0.09, 0.445, 0, 0.18, 4, 1, 0.1, 0.022, 0.05, WARM);
  for (const x of [-0.25, -0.13]) {
    b.tube([[x, 0.11, 0.42], [x, 0.135, 0.5], [x, 0.12, 0.545], [x, 0.0, 0.56]], 0.026, 0x7c8791, { kind: 'metal', seg: 8 });
    b.tube([[x, 0.135, 0.485], [x, 0.135, 0.505]], 0.033, DARK, { kind: 'metal', seg: 8 });
  }
  b.tube([[-0.2, 0.2, 0.32], [-0.2, 0.3, 0.3], [-0.2, 0.3, 0.14]], 0.022, STEEL, { kind: 'metal', seg: 8 });
  b.rail([out(-30 * DEG, 0.55, 0.06), out(-90 * DEG, 0.55), out(-150 * DEG, 0.55), out(150 * DEG, 0.55), out(90 * DEG, 0.55), out(30 * DEG, 0.55, -0.06)], 0.05, 0.075, DARK, { gap: 0.085, two: true });
  b.post(0.14, 0.45, 0.2);
  b.post(-0.44, 0.22, 0.2);
  b.garden(0.29, 0.05, 0.37, 0, 0.14, 0.055);
}

function reactor2(b: Builder): void {
  pad(b, 0xcfc8b8, 'concrete');
  // waisted cooling tower, open at the top
  const [tx, tz] = [0, -0.27];
  const r = (y: number): number => 0.165 * Math.sqrt(1 + ((y - 1.18) / 0.74) ** 2);
  const ys = [0.17, 0.35, 0.55, 0.75, 0.95, 1.18, 1.4, 1.55, 1.68];
  b.spin(ys.map((y): Pt => [r(y), y]), 28, tx, 0, tz, 0xe9e3d5, { kind: 'concrete', cap: false });
  b.spin(ys.slice(2).map((y): Pt => [r(y) - 0.016, y]), 28, tx, 0, tz, 0x4b4f58, { kind: 'concrete', inside: true });
  b.spin([[r(1.68) + 0.012, -0.03], [r(1.68) + 0.012, 0.012], [r(1.68) - 0.018, 0.012], [r(1.68) - 0.018, -0.016]], 28, tx, 1.68, tz, SAND, { ...ash, cap: false, smooth: false });
  disc(b, tx, 0.55, tz, r(0.55) - 0.012, 0.004, DARK, paint, 20);
  b.spin([[r(0.17) + 0.008, 0], [r(0.17) + 0.008, 0.035], [r(0.2) - 0.008, 0.035]], 28, tx, 0.16, tz, SANDD, { ...ash, cap: false });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * PI * 2;
    const [ax, az] = out(a, 0.285, 0, tx, tz);
    for (const s of [-0.22, 0.22]) {
      const [bx, bz] = out(a + s, r(0.17), 0, tx, tz);
      b.tube([[ax, 0.05, az], [bx, 0.19, bz]], 0.012, CONC, { kind: 'concrete', seg: 4 });
    }
  }
  disc(b, tx, 0.05, tz, 0.3, 0.02, 0x55b8d8, { kind: 'water' });
  band(b, tx, 1.3, tz, r(1.3) + 0.004, 0.035, BRICK, { kind: 'paint' }, 28);
  // two domes
  containment(b, -0.32, 0.12, 0.17, 0.25, 0.23, 6);
  containment(b, 0.32, 0.12, 0.17, 0.25, 0.23, 6);
  // pipe bridge
  for (const dz of [-0.03, 0.03]) b.tube([[-0.17, 0.3, 0.1 + dz], [0.17, 0.3, 0.1 + dz]], 0.022, STEEL, { kind: 'metal', seg: 8 });
  for (const x of [-0.09, 0.09]) {
    for (const dz of [-0.065, 0.065]) b.block(0.02, 0.33, 0.02, x, 0.05, 0.1 + dz, DARK, { kind: 'metal', bevel: 0 });
    b.block(0.026, 0.018, 0.15, x, 0.255, 0.1, DARK, { kind: 'metal', bevel: 0 });
  }
  b.rail([[-0.16, 0.165], [0.16, 0.165]], 0.33, 0.045, WARN, { gap: 0.08 });
  for (const s of [-1, 1]) b.tube([[s * 0.32, 0.24, -0.02], [s * 0.3, 0.24, -0.1], [s * 0.2, 0.3, -0.2]], 0.025, STEEL, { kind: 'metal', seg: 8 });
  // control block with lit windows
  b.block(0.36, 0.2, 0.17, 0, 0.05, 0.39, SAND, ash);
  course(b, 0, 0.39, 0.39, 0.2, 0.25, 0.026);
  b.block(0.2, 0.08, 0.12, 0, 0.276, 0.38, CER, cer);
  b.panes(0, 0.292, 0.44, 0, 0.18, 6, 1, 0.1, 0.022, 0.045, WARM);
  course(b, 0, 0.38, 0.23, 0.15, 0.356, 0.02, SLATE, paint);
  b.panes(0, 0.165, 0.475, 0, 0.32, 8, 1, 0.1, 0.022, 0.045);
  for (const x of [-0.11, 0.11]) b.panes(x, 0.08, 0.475, 0, 0.11, 3, 1, 0.1, 0.022, 0.045);
  b.arch(0, 0.05, 0.475, 0, 0.065, 0.11, 0.02, 0.016, CER, { ...cer, fill: DARK, fillKind: 'metal' });
  b.block(0.37, 0.008, 0.008, 0, 0.228, 0.478, TEAL, { ...light, bevel: 0 });
  b.tube([[0.07, 0.37, 0.36], [0.07, 0.52, 0.36]], 0.005, STEEL, met);
  b.post(-0.28, 0.4, 0.18);
  b.post(0.28, 0.4, 0.18);
}

// ---------- Cask yard ----------
function caskyard1(b: Builder): void {
  pad(b, 0xbdb8ae, 'concrete');
  b.prism([[-0.3, -0.31], [0.3, -0.31], [0.3, 0.29], [-0.3, 0.29]], 0.05, 0.014, 0xd6d1c5, con);
  for (const x of [-0.19, 0, 0.19]) {
    for (const z of [-0.2, -0.01, 0.18]) {
      b.spin([[0.066, 0], [0.066, 0.17], [0.052, 0.19], [0.022, 0.196]], 14, x, 0.064, z, 0xd9dcda, { kind: 'paint', smooth: false });
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) / 8) * PI * 2;
        const [rx, rz] = out(a, 0.068, 0, x, z);
        b.block(0.012, 0.15, 0.012, rx, 0.07, rz, STEEL, { kind: 'metal', ry: a, bevel: 0 });
      }
      band(b, x, 0.175, z, 0.078, 0.026, WARN, { kind: 'paint' }, 14);
      disc(b, x, 0.252, z, 0.028, 0.02, DARK, met, 8);
    }
  }
  // gantry crane
  for (const x of [-0.33, 0.33]) {
    b.block(0.035, 0.012, 0.64, x, 0.05, -0.01, DARK, { kind: 'metal', bevel: 0 });
    for (const dz of [-0.09, 0.09]) b.tube([[x, 0.07, -0.105 + dz], [x, 0.34, -0.105]], 0.014, WARN, { seg: 4 });
    b.block(0.05, 0.022, 0.21, x, 0.06, -0.105, WARN, paint);
  }
  b.block(0.72, 0.042, 0.05, 0, 0.33, -0.105, WARN, paint);
  for (let i = 0; i < 8; i++) b.block(0.028, 0.044, 0.052, -0.32 + i * 0.092, 0.329, -0.105, DARK, { kind: 'paint', bevel: 0 });
  b.block(0.075, 0.04, 0.085, 0.095, 0.372, -0.105, STEEL, met);
  b.tube([[0.095, 0.34, -0.105], [0.095, 0.265, -0.105]], 0.004, DARK, { seg: 4 });
  b.block(0.04, 0.016, 0.04, 0.095, 0.258, -0.105, DARK, met);
  // double fence and gate hut
  for (const [rr, gap] of [[0.615, 0.11], [0.54, 0.1]] as const) {
    b.rail([out(-30 * DEG, rr, gap), out(-90 * DEG, rr), out(-150 * DEG, rr), out(150 * DEG, rr), out(90 * DEG, rr), out(30 * DEG, rr, -gap)], 0.05, 0.085, 0x6b7178, { gap: 0.075, two: true, t: 0.007 });
  }
  b.block(0.13, 0.11, 0.11, -0.2, 0.05, 0.42, SAND, ash);
  course(b, -0.2, 0.42, 0.16, 0.14, 0.16, 0.022, SLATE, paint);
  b.panes(-0.2, 0.085, 0.475, 0, 0.11, 3, 1, 0.1, 0.026, 0.045, WARM);
  b.panes(-0.135, 0.085, 0.42, HALF, 0.08, 2, 1, 0.1, 0.026, 0.045, COOL);
  // striped barrier at the gate
  b.block(0.02, 0.07, 0.02, -0.09, 0.05, 0.5, DARK, met);
  for (let i = 0; i < 6; i++) b.block(0.032, 0.016, 0.014, -0.075 + i * 0.032, 0.11, 0.5, i % 2 ? CER : 0xd9534f, { bevel: 0 });
  b.post(0.26, 0.42, 0.2);
  b.post(-0.4, -0.24, 0.2);
  b.post(0.4, -0.24, 0.2);
}

// ---------- Deep store ----------
function vault1(b: Builder): void {
  pad(b, 0x94b96a, 'grass');
  const stone = 0x968d80;
  b.rock(0.37, 0, 0.1, -0.2, stone, { sy: 0.95, jitter: 0.5 });
  b.rock(0.26, -0.18, 0.33, -0.24, 0x8a8175, { sy: 0.85, jitter: 0.55 });
  b.rock(0.22, 0.24, 0.2, -0.24, 0xa29a8c, { sy: 0.9, jitter: 0.55 });
  b.rock(0.15, -0.36, 0.09, 0.03, 0xa29a8c, { sy: 0.8 });
  b.rock(0.14, 0.38, 0.08, 0.02, 0x8a8175, { sy: 0.8 });
  b.rock(0.2, 0.02, 0.46, -0.2, 0x6f9a4e, { kind: 'grass', sy: 0.5, jitter: 0.35 });
  // concrete portal
  b.block(0.5, 0.45, 0.2, 0, 0.05, 0.11, CONC, con);
  course(b, 0, 0.11, 0.56, 0.24, 0.5, 0.045, 0xb5b0a4, con);
  for (const s of [-1, 1]) {
    b.wedge(s * 0.27, 0.05, 0.19, 0, 0.07, 0.2, 0.06, 0.04, 0.42, 0xb5b0a4, con);
  }
  // round steel door
  const cy = 0.255;
  const ring = (rr: number, z: number, n = 20): [number, number, number][] => Array.from({ length: n + 1 }, (_, i) => [Math.sin((i / n) * PI * 2) * rr, cy + Math.cos((i / n) * PI * 2) * rr, z]);
  b.tube([[0, cy, 0.2], [0, cy, 0.225]], 0.2, DARK, { kind: 'metal', seg: 28 });
  b.tube([[0, cy, 0.22], [0, cy, 0.252]], 0.165, STEEL, { kind: 'metal', seg: 28 });
  b.tube(ring(0.185, 0.228), 0.022, 0x6f7a84, { kind: 'metal', seg: 6 });
  b.tube(ring(0.11, 0.256), 0.011, 0x6f7a84, { kind: 'metal', seg: 5 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * PI * 2;
    b.block(0.022, 0.022, 0.018, Math.sin(a) * 0.142, cy + Math.cos(a) * 0.142 - 0.011, 0.257, DARK, { kind: 'metal' });
  }
  b.tube(ring(0.055, 0.285, 12), 0.009, GOLD, { kind: 'gold', seg: 5 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI;
    b.tube([[Math.sin(a) * 0.055, cy + Math.cos(a) * 0.055, 0.285], [-Math.sin(a) * 0.055, cy - Math.cos(a) * 0.055, 0.285]], 0.007, GOLD, { kind: 'gold', seg: 4 });
  }
  b.tube([[0, cy, 0.25], [0, cy, 0.29]], 0.018, DARK, { kind: 'metal', seg: 8 });
  // warning stripes over the door and on the apron
  b.block(0.47, 0.07, 0.014, 0, 0.44, 0.215, DARK, { bevel: 0 });
  for (let i = 0; i < 8; i++) b.block(0.028, 0.07, 0.006, -0.196 + i * 0.056, 0.44, 0.225, WARN, { rot: [0, 0, -0.62], bevel: 0 });
  for (let i = 0; i < 6; i++) b.block(0.03, 0.006, 0.06, -0.15 + i * 0.06, 0.053, 0.27, i % 2 ? DARK : WARN, { bevel: 0 });
  for (const s of [-1, 1]) b.block(0.03, 0.03, 0.008, s * 0.215, 0.33, 0.213, 0xff6a5a, { ...light, bevel: 0 });
  // rails leading in
  for (let i = 0; i < 7; i++) b.block(0.2, 0.012, 0.024, 0, 0.05, 0.31 + i * 0.045, 0x6f4529, { kind: 'wood', bevel: 0 });
  for (const x of [-0.065, 0.065]) b.block(0.012, 0.014, 0.35, x, 0.062, 0.43, STEEL, { kind: 'metal', bevel: 0 });
  // vent stacks
  for (const [x, z, y] of [[-0.2, -0.25, 0.8], [0.17, -0.22, 0.68], [0.02, -0.31, 0.72]] as const) {
    b.tube([[x, 0.3, z], [x, y - 0.03, z]], 0.028, 0x7c8791, { kind: 'metal', seg: 8 });
    b.spin([[0.045, 0], [0.045, 0.012], [0.004, 0.035]], 8, x, y - 0.035, z, DARK, { ...met, smooth: false });
    band(b, x, y - 0.11, z, 0.032, 0.025, WARN, { kind: 'paint' }, 8);
  }
  b.rail([[-0.29, 0.32], [-0.29, 0.44], [-0.14, 0.52]], 0.05, 0.075, DARK);
  b.rail([[0.29, 0.32], [0.29, 0.44], [0.14, 0.52]], 0.05, 0.075, DARK);
  b.post(-0.43, 0.24, 0.2);
  b.post(0.43, 0.24, 0.2);
  b.sapling(0.47, -0.12, 0.45, 0x4f9a44);
}

// ---------- Isotope lab (nuclear medicine) ----------
function isotopelab1(b: Builder): void {
  pad(b, LAWN, 'grass');
  // clinic block
  b.block(0.3, 0.45, 0.28, -0.25, 0.05, -0.18, CER, cer);
  for (let i = 0; i < 3; i++) course(b, -0.25, -0.18, 0.315, 0.295, 0.2 + i * 0.12, 0.014, STEEL, met);
  boxWindows(b, -0.25, -0.18, 0.3, 0.28, 0.095, 4, 0.12, 0.062);
  course(b, -0.25, -0.18, 0.33, 0.31, 0.5, 0.028);
  b.block(0.16, 0.14, 0.15, -0.29, 0.528, -0.21, SAND, ash);
  boxWindows(b, -0.29, -0.21, 0.16, 0.15, 0.56, 1, 0.1, 0.045, 0.02);
  course(b, -0.29, -0.21, 0.18, 0.17, 0.668, 0.022);
  b.tube([[-0.31, 0.69, -0.23], [-0.31, 0.85, -0.23]], 0.006, STEEL, met);
  b.block(0.02, 0.02, 0.02, -0.31, 0.83, -0.23, TEAL, { ...light, bevel: 0 });
  b.block(0.06, 0.035, 0.07, -0.17, 0.528, -0.12, STEEL, met);
  b.spin([[0.045, 0], [0.03, 0.02], [0.002, 0.028]], 10, -0.18, 0.528, -0.24, STEEL, met);
  b.block(0.31, 0.01, 0.29, -0.25, 0.44, -0.18, TEAL, { ...light, bevel: 0 });
  b.arch(-0.25, 0.05, -0.04, 0, 0.09, 0.14, 0.03, 0.02, SAND, { kind: 'stone', fill: WARM, fillKind: 'pane' });
  // ring wing with a glass roof
  const [rx, rz] = [0.17, 0.07];
  b.spin([[0.28, 0], [0.28, 0.17], [0.135, 0.17], [0.135, 0]], 28, rx, 0.05, rz, CER, { kind: 'paint', cap: false, smooth: false, win: { y0: 0.045, y1: 0.05, dy: 0.1, h: 0.075, w: 0.038 } });
  band(b, rx, 0.21, rz, 0.288, 0.016, TEAL, light, 28);
  b.spin([[0.288, 0], [0.288, 0.02], [0.265, 0.02]], 28, rx, 0.225, rz, SAND, { ...ash, cap: false, smooth: false });
  b.spin([[0.265, 0], [0.245, 0.055], [0.21, 0.075], [0.175, 0.055], [0.15, 0]], 28, rx, 0.235, rz, 0x9fd0e6, { bucket: 'glass', cap: false });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * PI * 2;
    const p = ([[0.266, 0], [0.246, 0.057], [0.21, 0.078], [0.174, 0.057], [0.15, 0]] as Pt[]).map(([pr, py]): [number, number, number] => [rx + Math.sin(a) * pr, 0.235 + py, rz + Math.cos(a) * pr]);
    b.tube(p, 0.006, CER, { seg: 4 });
  }
  disc(b, rx, 0.05, rz, 0.133, 0.008, 0xd8cbac, ash, 20);
  b.sapling(rx, rz, 0.55, 0x6bb04a);
  b.arch(rx, 0.05, rz + 0.272, 0, 0.085, 0.14, 0.035, 0.02, SAND, { kind: 'stone', fill: DARK, fillKind: 'metal' });
  // garden and path
  b.prism([[0.13, 0.35], [0.21, 0.35], [0.19, 0.56], [0.11, 0.55]], 0.05, 0.006, PAVE, ash);
  b.garden(-0.06, 0.05, 0.44, 0, 0.22, 0.065);
  b.garden(0.34, 0.05, 0.37, 0.5, 0.14, 0.055);
  b.sapling(-0.46, 0.2, 0.55, 0x4f9a44);
  b.sapling(0.02, -0.47, 0.65, 0x6bb04a);
  b.sapling(0.3, -0.38, 0.5, 0x4f9a44);
  // parked van
  b.at(-0.27, 0.2, 0.25, () => {
    b.prism([[-0.13, -0.11], [0.13, -0.11], [0.13, 0.11], [-0.13, 0.11]], 0.05, 0.006, 0x8b8e93, con);
    b.block(0.13, 0.085, 0.095, -0.025, 0.075, 0, CER, { ...paint, bevel: 0.012 });
    b.block(0.055, 0.06, 0.092, 0.068, 0.075, 0, CER, { ...paint, bevel: 0.012 });
    b.block(0.133, 0.014, 0.097, -0.025, 0.105, 0, TEAL, { bevel: 0 });
    b.panes(0.096, 0.104, 0, HALF, 0.075, 1, 1, 0.1, 0.072, 0.026, COOL);
    b.panes(0.068, 0.104, 0.046, 0, 0.04, 1, 1, 0.1, 0.035, 0.026, COOL);
    for (const x of [-0.055, 0.058]) for (const s of [-1, 1]) b.tube([[x, 0.07, s * 0.038], [x, 0.07, s * 0.054]], 0.022, DARK, { seg: 8 });
  });
  b.post(0.45, -0.18, 0.18);
}

// ---------- Fallout shelter ----------
function shelter1(b: Builder): void {
  pad(b, LAWN, 'grass');
  const prof: Pt[] = [[0.43, 0], [0.41, 0.07], [0.34, 0.14], [0.22, 0.19], [0.02, 0.21]];
  b.spin(prof, 28, 0, 0.045, -0.1, 0x79b84a, { kind: 'grass', sz: 0.82 });
  b.spin([[0.438, 0], [0.438, 0.028]], 28, 0, 0.045, -0.1, CONC, { ...con, sz: 0.82, cap: false });
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996;
    const t = Math.sqrt((i + 0.5) / 46);
    const rr = 0.36 * t;
    const y = 0.245 - 0.11 * t * t;
    const [x, z] = [Math.sin(a) * rr, Math.cos(a) * rr * 0.82 - 0.1];
    if (!(Math.abs(x) < 0.17 && z > 0.08)) b.crops(x, y, z, 0.032, i % 3 ? 0xb4ea72 : 0x97d85a);
  }
  // blast door and the stairs down to it
  b.block(0.27, 0.22, 0.15, 0, 0.05, 0.2, CONC, con);
  course(b, 0, 0.2, 0.31, 0.18, 0.27, 0.032, 0xb5b0a4, con);
  b.arch(0, 0.05, 0.275, 0, 0.14, 0.18, 0.018, 0.026, 0x8f8b80, { kind: 'concrete', fill: 0x6f7a84, fillKind: 'metal' });
  const ring = Array.from({ length: 13 }, (_, i): [number, number, number] => [Math.sin((i / 12) * PI * 2) * 0.035, 0.145 + Math.cos((i / 12) * PI * 2) * 0.035, 0.292]);
  b.tube(ring, 0.007, WARN, { seg: 5 });
  for (const a of [0, HALF]) b.tube([[Math.sin(a) * 0.035, 0.145 + Math.cos(a) * 0.035, 0.292], [-Math.sin(a) * 0.035, 0.145 - Math.cos(a) * 0.035, 0.292]], 0.005, WARN, { seg: 4 });
  for (let i = 0; i < 5; i++) b.block(0.03, 0.022, 0.008, -0.1 + i * 0.05, 0.246, 0.278, i % 2 ? DARK : WARN, { bevel: 0 });
  for (const s of [-1, 1]) b.wedge(s * 0.125, 0.05, 0.27, 0, 0.042, 0.23, 0.042, 0.05, 0.17, 0xb5b0a4, con);
  for (let i = 0; i < 4; i++) b.block(0.21, 0.014 + i * 0.016, 0.042, 0, 0.05, 0.3 + i * 0.043, i % 2 ? CONC : 0x9d998e, { ...con, bevel: 0.004 });
  b.block(0.21, 0.004, 0.02, 0, 0.114, 0.429, DARK, { bevel: 0 });
  b.rail([[-0.125, 0.33], [-0.125, 0.51]], 0.05, 0.085, WARN, { gap: 0.09 });
  b.rail([[0.125, 0.33], [0.125, 0.51]], 0.05, 0.085, WARN, { gap: 0.09 });
  // siren mast
  b.tube([[-0.37, 0.05, 0.2], [-0.37, 0.4, 0.2]], 0.012, STEEL, met);
  for (const s of [-1, 1]) {
    b.tube([[-0.37, 0.36, 0.2], [-0.37 + s * 0.04, 0.36, 0.2]], 0.014, 0xd9534f, { seg: 6 });
    b.tube([[-0.37 + s * 0.038, 0.36, 0.2], [-0.37 + s * 0.062, 0.36, 0.2]], 0.03, 0xd9534f, { seg: 8 });
  }
  b.block(0.05, 0.02, 0.05, -0.37, 0.05, 0.2, CONC, con);
  // sandbags
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 6 - row; i++) {
      const [x, z] = out(35 * DEG + (i + row * 0.5) * 9.5 * DEG, 0.45);
      b.rock(0.038, x, 0.07 + row * 0.033, z - 0.02, row % 2 ? 0xc2ad7c : 0xd4c092, { kind: 'cloth', sy: 0.55, sub: 1, jitter: 0.15 });
    }
  }
  // vents and crates
  for (const [x, z, y] of [[0.2, -0.16, 0.34], [-0.13, -0.24, 0.32]] as const) {
    b.tube([[x, 0.13, z], [x, y, z]], 0.022, 0x7c8791, { kind: 'metal', seg: 8 });
    b.spin([[0.04, 0], [0.036, 0.014], [0.004, 0.03]], 10, x, y - 0.006, z, STEEL, met);
  }
  b.crate(-0.27, 0.05, 0.36, 0.075, 0.3);
  b.crate(-0.19, 0.05, 0.42, 0.06, -0.2);
  b.barrel(-0.42, 0.06, 0x3f6e58);
  b.sapling(0.44, -0.2, 0.42, 0x4f9a44);
}

// ---------- Hab Block / Tower / Spire ----------
function habspire1(b: Builder): void {
  pad(b, PAVE);
  b.block(0.84, 0.08, 0.64, 0, 0.05, 0, SANDD, ash);
  b.block(0.7, 0.72, 0.46, 0, 0.13, 0, SAND, ash);
  for (const x of [-0.33, -0.12, 0.12, 0.33]) {
    for (const [z, ry] of [[0.23, 0], [-0.23, PI]] as const) b.wedge(x, 0.13, z, ry, 0.06, 0.1, 0.044, 0.022, 0.68, SANDD, ash);
  }
  for (const z of [-0.14, 0.14]) {
    b.wedge(0.35, 0.13, z, HALF, 0.06, 0.08, 0.044, 0.02, 0.68, SANDD, ash);
    b.wedge(-0.35, 0.13, z, -HALF, 0.06, 0.08, 0.044, 0.02, 0.68, SANDD, ash);
  }
  // five rows of windows
  for (const x of [-0.225, 0.225]) b.panes(x, 0.27, 0.23, 0, 0.15, 3, 5, 0.11, 0.024, 0.045);
  b.panes(0, 0.49, 0.23, 0, 0.18, 4, 3, 0.11, 0.024, 0.045);
  for (const x of [-0.225, 0, 0.225]) b.panes(x, 0.27, -0.23, PI, x ? 0.15 : 0.18, 3, 5, 0.11, 0.024, 0.045);
  for (const s of [-1, 1]) {
    b.panes(s * 0.35, 0.27, 0, s * HALF, 0.2, 4, 5, 0.11, 0.024, 0.045);
    b.panes(s * 0.35, 0.27, s * 0.19, s * HALF, 0.05, 1, 5, 0.11, 0.022, 0.045);
    b.panes(s * 0.35, 0.27, -s * 0.19, s * HALF, 0.05, 1, 5, 0.11, 0.022, 0.045);
  }
  // cornice with a light line
  course(b, 0, 0, 0.75, 0.52, 0.822, 0.014, GOLD, gold);
  course(b, 0, 0, 0.77, 0.54, 0.836, 0.05);
  b.block(0.776, 0.008, 0.546, 0, 0.852, 0, TEAL, { ...light, bevel: 0 });
  // arched gate
  b.arch(0, 0.13, 0.23, 0, 0.16, 0.28, 0.085, 0.036, CER, { ...cer, fill: DARK, fillKind: 'metal', n: 10 });
  b.arch(0, 0.13, 0.23, 0, 0.14, 0.27, 0.098, 0.011, GOLD, { ...gold, n: 10 });
  b.panes(0, 0.145, 0.257, 0, 0.1, 3, 1, 0.1, 0.022, 0.09, WARM);
  b.block(0.26, 0.04, 0.08, 0, 0.05, 0.34, SANDD, ash);
  b.block(0.32, 0.018, 0.08, 0, 0.05, 0.39, SAND, ash);
  // setback storeys
  b.block(0.46, 0.37, 0.3, 0, 0.886, 0, SAND, ash);
  for (const x of [-0.23, 0.23]) for (const z of [-0.15, 0.15]) {
    b.block(0.055, 0.42, 0.055, x, 0.886, z, CER, cer);
    cap(b, x, 1.306, z, 0.042, 0.07);
  }
  boxWindows(b, 0, 0, 0.46, 0.3, 0.93, 3, 0.11, 0.058, 0.08);
  course(b, 0, 0, 0.5, 0.34, 1.256, 0.035);
  // crown pavilion
  b.block(0.26, 0.09, 0.18, 0, 1.29, 0, CER, cer);
  boxWindows(b, 0, 0, 0.26, 0.18, 1.305, 1, 0.1, 0.048, 0.03);
  course(b, 0, 0, 0.29, 0.21, 1.375, 0.02, SANDD, ash);
  b.spin([[0.15, 0], [0.002, 0.11]], 4, 0, 1.395, 0, GOLD, { ...gold, phase: PI / 4, smooth: false, sz: 0.72, cap: false });
  // roof gardens
  b.garden(0, 0.886, 0.215, 0, 0.56, 0.075, 0.11);
  b.garden(0, 0.886, -0.215, PI, 0.56, 0.075, 0.11);
  b.garden(0.3, 0.886, 0, HALF, 0.34, 0.07, 0.09);
  b.garden(-0.3, 0.886, 0, -HALF, 0.34, 0.07, 0.09);
  b.post(-0.24, 0.45, 0.16);
  b.post(0.24, 0.45, 0.16);
  b.sapling(-0.45, 0.24, 0.5, 0x4f9a44);
  b.sapling(0.45, 0.24, 0.5, 0x6bb04a);
}

function habspire2(b: Builder): void {
  pad(b, PAVE);
  b.prism(ngon(8, 0.6, PI / 8), 0.05, 0.08, SANDD, ash);
  const [mx, mz] = [-0.13, -0.04];
  // lower storeys
  b.block(0.48, 0.82, 0.44, mx, 0.13, mz, SAND, ash);
  faces(mx, mz, 0.48, 0.44, (fx, fz, ry, w) => {
    for (const s of [-1, 1]) {
      const [x, z] = out(ry, 0, s * (w / 2 - 0.03), fx, fz);
      b.wedge(x, 0.13, z, ry, 0.065, 0.085, 0.045, 0.02, 0.8, SANDD, ash);
    }
    b.panes(fx, 0.36, fz, ry, w - 0.16, 5, 6, 0.095, 0.026, 0.045);
  });
  b.arch(mx, 0.13, mz + 0.22, 0, 0.14, 0.2, 0.06, 0.03, CER, { ...cer, fill: WARM, fillKind: 'pane' });
  course(b, mx, mz, 0.56, 0.52, 0.945, 0.045);
  faces(mx, mz, 0.5, 0.46, (fx, fz, ry, w) => b.garden(fx, 0.99, fz, ry, w - 0.08, 0.06, 0.2));
  // middle storeys
  b.block(0.36, 0.68, 0.33, mx, 0.99, mz, CER, cer);
  faces(mx, mz, 0.36, 0.33, (fx, fz, ry) => {
    b.panes(fx, 1.04, fz, ry, 0.27, 5, 3, 0.085, 0.026, 0.045);
    b.panes(fx, 1.41, fz, ry, 0.27, 5, 3, 0.082, 0.026, 0.045);
  });
  for (const x of [-0.18, 0.18]) for (const z of [-0.165, 0.165]) b.block(0.045, 0.68, 0.045, mx + x, 0.99, mz + z, SAND, ash);
  // ring of light at maglev height
  b.spin([[0.19, 0], [0.3, 0.025], [0.31, 0.05], [0.19, 0.055]], 24, mx, 1.325, mz, SANDD, { ...ash, cap: false, smooth: false });
  band(b, mx, 1.343, mz, 0.316, 0.03, TEAL);
  b.spin([[0.31, 0], [0.295, 0.012], [0.265, 0.012]], 24, mx, 1.375, mz, GOLD, { ...gold, cap: false, smooth: false });
  b.spin([[0.265, 0], [0.19, 0]], 24, mx, 1.387, mz, GRAPH, { ...met, cap: false });
  course(b, mx, mz, 0.42, 0.39, 1.665, 0.035);
  faces(mx, mz, 0.37, 0.34, (fx, fz, ry, w) => b.garden(fx, 1.7, fz, ry, w - 0.1, 0.045, 0.13));
  // top storeys and crown
  b.block(0.25, 0.34, 0.23, mx, 1.7, mz, SAND, ash);
  boxWindows(b, mx, mz, 0.25, 0.23, 1.75, 3, 0.095, 0.05, 0.05);
  for (const x of [-0.125, 0.125]) for (const z of [-0.115, 0.115]) {
    b.block(0.038, 0.4, 0.038, mx + x, 1.7, mz + z, CER, cer);
    cap(b, mx + x, 2.1, mz + z, 0.028, 0.065);
  }
  course(b, mx, mz, 0.29, 0.27, 2.04, 0.03);
  b.spin([[0.15, 0], [0.09, 0.05], [0.002, 0.23]], 8, mx, 2.07, mz, GOLD, { ...gold, smooth: false, phase: PI / 8 });
  // companion shaft and sky bridge
  const [sx, sz] = [0.36, 0.07];
  b.spin([[0.15, 0], [0.13, 0.09], [0.118, 0.1], [0.108, 1.46]], 8, sx, 0.13, sz, SAND, { ...ash, smooth: false, phase: PI / 8, cap: false, win: { y0: 0.18, y1: 1.33, dy: 0.095, h: 0.045, w: 0.03 } });
  for (const y of [0.64, 1.14]) disc(b, sx, y, sz, 0.14, 0.022, CER, cer, 8);
  b.spin([[0.135, 0], [0.135, 0.05], [0.1, 0.06], [0.1, 0.11]], 8, sx, 1.57, sz, CER, { ...cer, smooth: false, phase: PI / 8 });
  band(b, sx, 1.595, sz, 0.14, 0.015, TEAL, light, 8);
  b.spin([[0.095, 0], [0.07, 0.06], [0.002, 0.1]], 12, sx, 1.68, sz, GOLD, gold);
  b.tube([[sx, 1.77, sz], [sx, 1.92, sz]], 0.006, GOLD, gold);
  b.block(0.24, 0.075, 0.085, 0.16, 1.1, 0.04, CER, cer);
  b.panes(0.16, 1.118, 0.083, 0, 0.21, 5, 1, 0.1, 0.028, 0.038, WARM);
  b.panes(0.16, 1.118, -0.003, PI, 0.21, 5, 1, 0.1, 0.028, 0.038, WARM);
  course(b, 0.16, 0.04, 0.24, 0.1, 1.175, 0.014, GOLD, gold);
  b.tube([[0.04, 0.96, 0.04], [0.16, 1.09, 0.04], [0.27, 0.96, 0.05]], 0.012, SANDD, { kind: 'stone', seg: 4 });
  b.post(0.14, 0.48, 0.16);
  b.post(-0.42, 0.3, 0.16);
  b.sapling(0.4, 0.33, 0.45, 0x4f9a44);
  b.garden(-0.13, 0.13, 0.33, 0, 0.14, 0.05);
}

function habspire3(b: Builder): void {
  pad(b, PAVE);
  b.prism(ngon(8, 0.645, PI / 8), 0.05, 0.07, SANDD, ash);
  b.prism(ngon(8, 0.6, PI / 8), 0.12, 0.05, SAND, ash);
  // four corner piers
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const [x, z] = [sx * 0.3, sz * 0.3];
    b.block(0.17, 1.38, 0.17, x, 0.17, z, SAND, ash);
    b.wedge(x, 0.17, sz * 0.385, sz > 0 ? 0 : PI, 0.11, 0.075, 0.07, 0.012, 0.95, SANDD, ash);
    b.wedge(sx * 0.385, 0.17, z, sx * HALF, 0.11, 0.075, 0.07, 0.012, 0.95, SANDD, ash);
    course(b, x, z, 0.2, 0.2, 1.55, 0.05);
    b.block(0.135, 0.58, 0.135, x, 1.6, z, SAND, ash);
    course(b, x, z, 0.16, 0.16, 2.18, 0.035);
    b.block(0.095, 0.28, 0.095, x, 2.215, z, CER, cer);
    course(b, x, z, 0.12, 0.12, 2.495, 0.025, SANDD, ash);
    cap(b, x, 2.52, z, 0.08, 0.27);
    // slit windows up the outer faces
    b.panes(sx * 0.385, 1.2, z, sx * HALF, 0.11, 2, 3, 0.1, 0.022, 0.055);
    b.panes(x, 1.2, sz * 0.385, sz > 0 ? 0 : PI, 0.11, 2, 3, 0.1, 0.022, 0.055);
    b.panes(sx * 0.3675, 1.66, z, sx * HALF, 0.09, 2, 5, 0.1, 0.02, 0.05);
    b.panes(x, 1.66, sz * 0.3675, sz > 0 ? 0 : PI, 0.09, 2, 5, 0.1, 0.02, 0.05);
    b.panes(sx * 0.3475, 2.27, z, sx * HALF, 0.05, 1, 2, 0.11, 0.022, 0.06);
    b.panes(x, 2.27, sz * 0.3475, sz > 0 ? 0 : PI, 0.05, 1, 2, 0.11, 0.022, 0.06);
  }
  // central mass, deep between the piers
  b.block(0.46, 1.66, 0.46, 0, 0.17, 0, SAND, ash);
  faces(0, 0, 0.46, 0.46, (fx, fz, ry) => {
    b.panes(fx, ry ? 0.3 : 0.57, fz, ry, 0.25, 5, ry ? 10 : 7, 0.094, 0.026, 0.048);
    // gate or plain foot, then the docking arch a maglev can reach
    b.arch(fx, 1.355, fz, ry, 0.19, 0.25, 0.1, 0.036, CER, { ...cer, fill: WARM, fillKind: 'pane', n: 10 });
    const [lx, lz] = out(ry, 0.09, 0, fx, fz);
    b.block(0.36, 0.03, 0.18, lx, 1.322, lz, CER, { ...cer, ry });
    const [ex, ez] = out(ry, 0.182, 0, fx, fz);
    b.block(0.36, 0.016, 0.008, ex, 1.328, ez, TEAL, { ...light, ry, bevel: 0 });
    for (const s of [-1, 1]) {
      const [bx, bz] = out(ry, 0, s * 0.11, fx, fz);
      b.wedge(bx, 1.21, bz, ry, 0.03, 0.02, 0.03, 0.15, 0.112, SANDD, ash);
    }
    b.panes(fx, 1.69, fz, ry, 0.24, 5, 1, 0.1, 0.024, 0.06, WARM);
  });
  b.arch(0, 0.17, 0.23, 0, 0.17, 0.29, 0.09, 0.036, CER, { ...cer, fill: DARK, fillKind: 'metal', n: 10 });
  b.arch(0, 0.17, 0.23, 0, 0.15, 0.28, 0.105, 0.011, GOLD, { ...gold, n: 10 });
  b.panes(0, 0.19, 0.26, 0, 0.11, 3, 1, 0.1, 0.024, 0.09, WARM);
  b.garden(0, 0.505, 0.255, 0, 0.42, 0.055, 0.04);
  b.block(0.24, 0.03, 0.14, 0, 0.12, 0.47, SAND, ash);
  b.block(0.3, 0.02, 0.12, 0, 0.05, 0.54, SANDD, ash);
  // terrace tying the piers together
  course(b, 0, 0, 0.56, 0.56, 1.815, 0.045);
  b.block(0.566, 0.01, 0.566, 0, 1.83, 0, TEAL, { ...light, bevel: 0 });
  faces(0, 0, 0.55, 0.55, (fx, fz, ry) => {
    const [x, z] = out(ry, -0.03, 0, fx, fz);
    b.garden(x, 1.86, z, ry, 0.24, 0.055, 0.1);
  });
  // upper tiers
  b.block(0.34, 0.56, 0.34, 0, 1.86, 0, SAND, ash);
  faces(0, 0, 0.34, 0.34, (fx, fz, ry) => {
    b.panes(fx, 1.96, fz, ry, 0.24, 4, 4, 0.105, 0.028, 0.06);
    for (const s of [-1, 1]) {
      const [bx, bz] = out(ry, 0, s * 0.15, fx, fz);
      b.wedge(bx, 1.86, bz, ry, 0.04, 0.05, 0.028, 0.012, 0.54, CER, cer);
    }
  });
  // flying buttresses from the piers
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.tube([[sx * 0.28, 2.08, sz * 0.28], [sx * 0.23, 2.26, sz * 0.23], [sx * 0.16, 2.34, sz * 0.16]], 0.022, CER, { kind: 'ceramic', seg: 4 });
  }
  course(b, 0, 0, 0.4, 0.4, 2.42, 0.045);
  b.spin([[0.175, 0], [0.165, 0.38]], 8, 0, 2.465, 0, CER, { ...cer, smooth: false, phase: PI / 8, cap: false, win: { y0: 0.04, y1: 0.28, dy: 0.095, h: 0.06, w: 0.036 } });
  for (let i = 0; i < 8; i++) {
    const [x, z] = out((i / 8) * PI * 2, 0.175);
    b.block(0.022, 0.44, 0.022, x, 2.465, z, SANDD, ash);
    cap(b, x, 2.905, z, 0.018, 0.06);
  }
  disc(b, 0, 2.845, 0, 0.2, 0.035, SAND, ash, 8);
  band(b, 0, 2.855, 0, 0.204, 0.012, TEAL, light, 8);
  b.spin([[0.12, 0], [0.11, 0.1]], 8, 0, 2.88, 0, SAND, { ...ash, smooth: false, phase: PI / 8, cap: false, win: { y0: 0.02, y1: 0.03, dy: 0.1, h: 0.06, w: 0.03 } });
  disc(b, 0, 2.98, 0, 0.14, 0.025, CER, cer, 8);
  b.spin([[0.11, 0], [0.085, 0.04], [0.03, 0.19], [0.002, 0.3]], 8, 0, 3.005, 0, GOLD, { ...gold, smooth: false, phase: PI / 8 });
  b.post(-0.2, 0.52, 0.16);
  b.post(0.2, 0.52, 0.16);
}

// ---------- Exchange ----------
function exchange1(b: Builder): void {
  pad(b, PAVE);
  // lit shop arcade
  const [w, d, z] = [0.84, 0.4, -0.08];
  b.block(w, 0.2, d, 0, 0.05, z, CER, cer);
  for (let i = 0; i < 5; i++) {
    const x = -0.32 + i * 0.16;
    b.arch(x, 0.05, z + d / 2, 0, 0.11, 0.155, 0.028, 0.018, SAND, { kind: 'stone', fill: WARM, fillKind: 'pane' });
    b.arch(x, 0.05, z - d / 2, PI, 0.11, 0.155, 0.018, 0.018, SAND, { kind: 'stone', fill: DIM, fillKind: 'pane' });
    b.block(0.12, 0.014, 0.07, x, 0.2, z + d / 2 + 0.035, [0xd9534f, 0x3fa7a0, WARN, 0x3fa7a0, 0xd9534f][i], { rot: [0.42, 0, 0], bevel: 0 });
  }
  for (const s of [-1, 1]) for (const dz of [-0.09, 0.09]) b.arch(s * (w / 2), 0.05, z + dz, s * HALF, 0.11, 0.155, 0.018, 0.018, SAND, { kind: 'stone', fill: WARM, fillKind: 'pane' });
  course(b, 0, z, w + 0.03, d + 0.03, 0.25, 0.05, GOLD, gold);
  for (let i = 0; i < 9; i++) b.block(0.04, 0.018, 0.006, -0.32 + i * 0.08, 0.266, z + d / 2 + 0.017, i % 3 === 1 ? TEAL : GRAPH, { ...(i % 3 === 1 ? light : paint), bevel: 0 });
  // twin slabs
  for (const [sx, h] of [[-1, 1.33], [1, 1.06]] as const) {
    const x = sx * 0.2;
    b.block(0.26, h, 0.28, x, 0.3, z, GRAPH, met);
    for (const [fz, ry] of [[z + 0.14, 0], [z - 0.14, PI]] as const) {
      const rows = Math.floor((h - 0.08) / 0.082);
      for (let r = 0; r < rows; r++) b.panes(x, 0.35 + r * 0.082, fz, ry, 0.215, 4, 1, 0.1, 0.047, 0.05, r % 6 === 4 ? WARM : r % 2 ? DIM : COOL);
      for (const dx of [-0.11, 0.11]) b.block(0.018, h + 0.03, 0.022, x + dx, 0.3, fz, STEEL, met);
    }
    b.panes(x + sx * 0.13, 0.35, z, sx * HALF, 0.2, 2, Math.floor((h - 0.08) / 0.082), 0.082, 0.045, 0.045);
    b.panes(x - sx * 0.13, 0.35, z, -sx * HALF, 0.2, 2, Math.floor((h - 0.08) / 0.082), 0.082, 0.045, 0.045, DIM);
    b.block(0.022, h + 0.05, 0.05, x + sx * 0.135, 0.3, z, GOLD, gold);
    // slanted crowns
    b.wedge(x + sx * 0.13, 0.3 + h, z, -sx * HALF, 0.28, 0.26, 0.28, 0.008, 0.15, STEEL, met);
    course(b, x, z, 0.28, 0.3, 0.3 + h - 0.02, 0.025, GOLD, gold);
    b.block(0.27, 0.016, 0.29, x, 0.3 + h - 0.11, z, TEAL, { ...light, bevel: 0 });
  }
  b.tube([[-0.3, 1.74, z], [-0.3, 1.86, z]], 0.007, STEEL, met);
  b.block(0.02, 0.02, 0.02, -0.3, 1.85, z, 0xff6a5a, { ...light, bevel: 0 });
  // skybridge
  b.block(0.15, 0.075, 0.1, 0, 0.92, z, CER, cer);
  b.panes(0, 0.937, z + 0.05, 0, 0.13, 3, 1, 0.1, 0.035, 0.04, WARM);
  course(b, 0, z, 0.15, 0.12, 0.995, 0.014, GOLD, gold);
  // plaza
  disc(b, 0, 0.05, 0.36, 0.08, 0.025, SAND, ash, 12);
  disc(b, 0, 0.05, 0.36, 0.06, 0.035, 0x6cc8e2, { kind: 'water' }, 12);
  b.tube([[0, 0.08, 0.36], [0, 0.17, 0.36]], 0.009, CER, { seg: 6 });
  b.rock(0.026, 0, 0.17, 0.36, 0xeaf8ff, { kind: 'water', sub: 1 });
  for (const s of [-1, 1]) {
    b.garden(s * 0.26, 0.05, 0.41, 0, 0.16, 0.06);
    b.block(0.09, 0.014, 0.03, s * 0.15, 0.085, 0.3, 0x93603c, { kind: 'wood', bevel: 0 });
    b.block(0.07, 0.035, 0.018, s * 0.15, 0.05, 0.3, DARK, { kind: 'metal', bevel: 0 });
    b.sapling(s * 0.45, 0.2, 0.45, s > 0 ? 0x6bb04a : 0x4f9a44);
    b.post(s * 0.12, 0.5, 0.17);
  }
}

function exchange2(b: Builder): void {
  pad(b, PAVE);
  const tz = -0.11;
  const sz = 0.72;
  const prof: Pt[] = [[0.3, 0.05], [0.285, 0.4], [0.32, 0.75], [0.335, 1.05], [0.305, 1.45], [0.26, 1.85], [0.215, 2.15], [0.185, 2.36]];
  const rAt = (y: number): number => {
    for (let i = 1; i < prof.length; i++) {
      const [r1, y1] = prof[i];
      const [r0, y0] = prof[i - 1];
      if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
    }
    return prof[prof.length - 1][0];
  };
  // curved tower
  b.spin(prof, 20, 0, 0, tz, 0x55606e, { kind: 'metal', sz, cap: false, win: { y0: 0.47, y1: 2.28, dy: 0.092, h: 0.05, w: 0.064 } });
  for (const y of [0.44, 0.9, 1.36, 2.02]) b.spin([[rAt(y) + 0.014, 0], [rAt(y + 0.025) + 0.014, 0.025]], 20, 0, y, tz, CER, { ...cer, sz, cap: false, smooth: false });
  // glowing vertical seams
  for (const a of [0, 1.26, -1.26, 2.51, -2.51]) {
    const pts = [0.3, 0.55, 0.8, 1.05, 1.3, 1.55, 1.8, 2.1, 2.36].map((y): [number, number, number] => [Math.sin(a) * (rAt(y) + 0.01), y, Math.cos(a) * (rAt(y) + 0.01) * sz + tz]);
    b.tube(pts, 0.012, TEAL, { ...light, seg: 4 });
  }
  // sky lobby
  b.spin([[0.29, 0], [0.4, 0.05], [0.4, 0.075], [0.37, 0.075]], 24, 0, 1.55, tz, CER, { ...cer, sz: 0.76, cap: false, smooth: false });
  b.spin([[0.372, 0], [0.372, 0.095]], 24, 0, 1.625, tz, 0x55606e, { kind: 'metal', sz: 0.76, cap: false, win: { y0: 0.008, y1: 0.009, dy: 0.1, h: 0.078, w: 0.085 } });
  b.spin([[0.405, 0], [0.405, 0.025], [0.25, 0.085]], 24, 0, 1.72, tz, CER, { ...cer, sz: 0.76, cap: false, smooth: false });
  band(b, 0, 1.728, tz, 0.41, 0.01, TEAL, { ...light, sz: 0.76 });
  // crown, landing pad and spire
  disc(b, 0, 2.36, tz, 0.215, 0.05, CER, { ...cer, sz }, 20);
  const [px, pz] = [0.14, -0.07];
  b.spin([[0.06, 0], [0.21, 0.07], [0.23, 0.1]], 20, px, 2.38, pz, STEEL, { ...met, cap: false, smooth: false });
  disc(b, px, 2.478, pz, 0.23, 0.012, GRAPH, met, 20);
  b.spin([[0.165, 0], [0.135, 0]], 20, px, 2.492, pz, WARN, { ...paint, cap: false });
  b.spin([[0.06, 0], [0.035, 0]], 16, px, 2.492, pz, CER, { ...cer, cap: false });
  for (let i = 0; i < 8; i++) {
    const [x, z] = out((i / 8) * PI * 2, 0.215, 0, px, pz);
    b.block(0.022, 0.014, 0.022, x, 2.49, z, TEAL, { ...light, bevel: 0 });
  }
  b.spin([[0.075, 0], [0.05, 0.1], [0.008, 0.36], [0.002, 0.4]], 10, -0.09, 2.4, tz - 0.01, CER, cer);
  band(b, -0.09, 2.55, tz - 0.01, 0.043, 0.02, GOLD, gold, 10);
  b.block(0.02, 0.02, 0.02, -0.09, 2.79, tz - 0.01, 0xff6a5a, { ...light, bevel: 0 });
  // two-storey market hall
  b.block(0.72, 0.15, 0.22, 0, 0.05, 0.27, SAND, ash);
  for (let i = 0; i < 5; i++) {
    const x = -0.28 + i * 0.14;
    b.arch(x, 0.05, 0.38, 0, 0.096, 0.115, 0.02, 0.016, CER, { ...cer, fill: WARM, fillKind: 'pane' });
    b.block(0.11, 0.012, 0.07, x, 0.165, 0.41, [0xd9534f, WARN, 0x3fa7a0, WARN, 0xd9534f][i], { rot: [0.45, 0, 0], bevel: 0 });
  }
  course(b, 0, 0.27, 0.75, 0.25, 0.2, 0.025);
  b.block(0.64, 0.11, 0.17, 0, 0.225, 0.26, SAND, ash);
  b.panes(0, 0.245, 0.345, 0, 0.6, 12, 1, 0.1, 0.028, 0.065, WARM);
  for (const s of [-1, 1]) b.panes(s * 0.32, 0.245, 0.26, s * HALF, 0.14, 3, 1, 0.1, 0.028, 0.065, WARM);
  course(b, 0, 0.26, 0.66, 0.19, 0.335, 0.02, GOLD, gold);
  b.vault(0, 0.355, 0.26, HALF, 0.17, 0.07, 0.6, 0x3fa7a0, met);
  for (const x of [-0.2, 0, 0.2]) b.vault(x, 0.356, 0.26, HALF, 0.182, 0.08, 0.022, CER, cer);
  for (const s of [-1, 1]) {
    b.sapling(s * 0.45, 0.19, 0.45, s > 0 ? 0x6bb04a : 0x4f9a44);
    b.post(s * 0.25, 0.49, 0.17);
  }
  b.crate(-0.1, 0.05, 0.47, 0.055, 0.3);
  b.crate(-0.03, 0.05, 0.49, 0.045, -0.4);
  b.barrel(0.09, 0.47, 0x93603c);
}

// ---------- Sky farm ----------
function skyfarm1(b: Builder): void {
  pad(b, PAVE);
  disc(b, 0, 0.05, 0, 0.47, 0.035, SANDD, ash, 28);
  // glass core
  b.spin([[0.06, 0], [0.06, 1.33]], 10, 0, 0.05, 0, CER, { ...cer, cap: false, win: { y0: 0.1, y1: 1.2, dy: 0.108, h: 0.06, w: 0.022 } });
  b.spin([[0.115, 0], [0.115, 1.34]], 16, 0, 0.05, 0, 0x9fd0e6, { bucket: 'glass', cap: false });
  for (let i = 0; i < 6; i++) {
    const [x, z] = out((i / 6) * PI * 2, 0.117);
    b.block(0.012, 1.34, 0.012, x, 0.05, z, STEEL, { kind: 'metal', bevel: 0 });
  }
  // six open decks of crops, each smaller than the one below so the crops get the sun
  for (let k = 0; k < 6; k++) {
    const y = 0.155 + k * 0.215;
    const r = 0.47 - k * 0.042;
    b.spin([[0.11, 0], [r - 0.03, 0], [r, 0.014], [r, 0.036], [r - 0.018, 0.036], [r - 0.018, 0.024]], 28, 0, y, 0, CER, { kind: 'paint', cap: false, smooth: false });
    b.spin([[r - 0.016, 0], [0.11, 0]], 28, 0, y + 0.025, 0, 0xa98253, { kind: 'soil', cap: false });
    band(b, 0, y + 0.011, 0, r + 0.003, 0.01, k % 2 ? GOLD : TEAL, k % 2 ? gold : light, 28);
    // bushy rows, alternating green and ripe gold
    const rings: [number, number][] = [[r - 0.052, Math.round(r * 58)], [r - 0.12, Math.round(r * 38)]];
    rings.forEach(([rr, n], j) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * PI * 2 + k * 0.4;
        const [x, z] = out(a, rr);
        const goldRow = (Math.floor((i / n) * 6 + k + j * 3) % 2) === 0;
        b.rock(0.029, x, y + 0.042, z, goldRow ? 0xffe14a : 0x8fe04a, { kind: 'foliage', bucket: 'leaf', sub: 0, sy: goldRow ? 1.15 : 0.85, jitter: 0.5 });
      }
    });
  }
  for (let i = 0; i < 5; i++) {
    const a = ((i + 0.25) / 5) * PI * 2;
    b.tube([[Math.sin(a) * 0.38, 0.05, Math.cos(a) * 0.38], [Math.sin(a) * 0.19, 1.27, Math.cos(a) * 0.19]], 0.012, STEEL, { kind: 'metal', seg: 6 });
  }
  // water tank on top
  for (const [x, z] of [[-0.08, -0.08], [0.08, -0.08], [-0.08, 0.08], [0.08, 0.08]] as const) b.tube([[x, 1.27, z], [x, 1.4, z]], 0.01, DARK, met);
  b.spin([[0.08, 0], [0.14, 0.04], [0.14, 0.15], [0.08, 0.19], [0.002, 0.21]], 16, 0, 1.38, 0, 0x7fc0d6, { kind: 'metal' });
  for (const y of [1.43, 1.52]) band(b, 0, y, 0, 0.145, 0.012, STEEL, met, 16);
  b.tube([[0, 1.57, 0], [0, 1.66, 0]], 0.005, STEEL, met);
  // lift
  const [lx, lz] = [0.49, -0.13];
  for (const dx of [-0.038, 0.038]) for (const dz of [-0.038, 0.038]) b.block(0.012, 1.33, 0.012, lx + dx, 0.05, lz + dz, STEEL, { kind: 'metal', bevel: 0 });
  for (let k = 0; k < 6; k++) {
    const y = 0.155 + k * 0.215;
    course(b, lx, lz, 0.092, 0.092, y + 0.02, 0.012, STEEL, met);
    b.block(0.1, 0.014, 0.05, lx - 0.075, y + 0.014, lz + 0.015, DARK, { kind: 'metal', bevel: 0 });
  }
  b.block(0.075, 0.1, 0.075, lx, 0.62, lz, CER, cer);
  b.panes(lx, 0.645, lz + 0.038, 0, 0.06, 2, 1, 0.1, 0.022, 0.05, WARM);
  b.panes(lx + 0.038, 0.645, lz, HALF, 0.06, 2, 1, 0.1, 0.022, 0.05, WARM);
  course(b, lx, lz, 0.11, 0.11, 1.38, 0.035, SANDD, ash);
  b.block(0.13, 0.1, 0.09, -0.36, 0.085, 0.34, SAND, ash);
  b.panes(-0.36, 0.11, 0.385, 0, 0.1, 3, 1, 0.1, 0.022, 0.05, WARM);
  course(b, -0.36, 0.34, 0.15, 0.11, 0.185, 0.02, SLATE, paint);
  b.crate(0.3, 0.085, 0.36, 0.06, 0.4);
  b.crate(0.37, 0.085, 0.3, 0.05, -0.2);
  b.post(0.14, 0.51, 0.16);
}

// ---------- Maglev hub ----------
function maglevhub1(b: Builder): void {
  pad(b, PAVE);
  // station hall on the ground with an entrance arch
  b.block(0.46, 0.22, 0.3, 0, 0.05, -0.08, SAND, ash);
  course(b, 0, -0.08, 0.5, 0.34, 0.27, 0.035);
  b.arch(0, 0.05, 0.07, 0, 0.15, 0.2, 0.09, 0.034, CER, { ...cer, fill: WARM, fillKind: 'pane', n: 10 });
  b.arch(0, 0.05, 0.07, 0, 0.13, 0.19, 0.104, 0.011, GOLD, { ...gold, n: 10 });
  for (const x of [-0.17, 0.17]) b.panes(x, 0.1, 0.07, 0, 0.09, 2, 1, 0.1, 0.028, 0.11, WARM);
  for (const s of [-1, 1]) b.panes(s * 0.23, 0.1, -0.08, s * HALF, 0.24, 5, 1, 0.1, 0.026, 0.11, WARM);
  b.panes(0, 0.1, -0.23, PI, 0.4, 8, 1, 0.1, 0.026, 0.11);
  // legs and lift core
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.prism([[-0.05, -0.04], [0.05, -0.04], [0.05, 0.04], [-0.05, 0.04]], 0.05, 1.21, CER, { ...cer, x: sx * 0.31, z: sz * 0.14, taper: 0.62 });
    b.wedge(sx * 0.31, 1.0, sz * 0.14, sx * HALF, 0.05, 0.02, 0.05, 0.24, 0.26, CER, cer);
  }
  b.spin([[0.095, 0], [0.085, 0.95]], 8, 0, 0.3, -0.08, SAND, { ...ash, smooth: false, phase: PI / 8, cap: false, win: { y0: 0.05, y1: 0.88, dy: 0.095, h: 0.055, w: 0.026 } });
  for (const y of [0.62, 0.95]) disc(b, 0, y, -0.08, 0.11, 0.022, CER, cer, 8);
  // concourse deck, top at 1.35
  const deck: Pt[] = [[-0.62, -0.1], [-0.47, -0.25], [0.47, -0.25], [0.62, -0.1], [0.62, 0.1], [0.47, 0.25], [-0.47, 0.25], [-0.62, 0.1]];
  b.prism(deck.map(([x, z]): Pt => [x * 0.9, z * 0.75]), 1.19, 0.07, SANDD, ash);
  b.prism(deck, 1.26, 0.085, CER, cer);
  b.prism(deck.map(([x, z]): Pt => [x * 1.008, z * 1.02]), 1.292, 0.016, TEAL, light);
  b.block(1.24, 0.005, 0.18, 0, 1.345, 0, GRAPH, { kind: 'metal', bevel: 0 });
  for (const z of [-0.1, 0.1]) b.block(1.2, 0.006, 0.014, 0, 1.347, z, WARN, { bevel: 0 });
  b.rail([[-0.47, 0.245], [0.02, 0.245]], 1.345, 0.055, STEEL, { gap: 0.07 });
  b.rail([[-0.47, -0.245], [0.47, -0.245]], 1.345, 0.055, STEEL, { gap: 0.07 });
  // vaulted glass hall
  const span = 0.42;
  const rise = 0.23;
  b.vault(0, 1.35, 0, HALF, span, rise, 0.74, 0x9fd0e6, { bucket: 'glass', ends: false, n: 14 });
  const arc = (x: number, k = 1.012): [number, number, number][] => Array.from({ length: 11 }, (_, i) => [x, 1.35 + Math.sin((i / 10) * PI) * rise * k, -Math.cos((i / 10) * PI) * (span / 2) * k]);
  for (let i = 0; i <= 6; i++) b.tube(arc(-0.37 + i * 0.1233), i === 0 || i === 6 ? 0.018 : 0.008, i === 0 || i === 6 ? CER : STEEL, { kind: i === 0 || i === 6 ? 'ceramic' : 'metal', seg: 5 });
  b.tube([[-0.38, 1.35 + rise + 0.004, 0], [0.38, 1.35 + rise + 0.004, 0]], 0.012, GOLD, { kind: 'gold', seg: 5 });
  for (const s of [-1, 1]) b.tube([[-0.37, 1.35 + rise * 0.71, s * span * 0.352], [0.37, 1.35 + rise * 0.71, s * span * 0.352]], 0.006, STEEL, met);
  // cross vault: shows the curve of the roof from the front
  b.vault(0, 1.35, 0, 0, 0.3, 0.27, 0.46, 0xbfe6f4, { bucket: 'glass', ends: false, n: 14 });
  for (const z of [-0.23, 0.23]) {
    const pts = Array.from({ length: 13 }, (_, i): [number, number, number] => [-Math.cos((i / 12) * PI) * 0.152, 1.35 + Math.sin((i / 12) * PI) * 0.272, z]);
    b.tube(pts, 0.02, CER, { kind: 'ceramic', seg: 6 });
    b.tube(pts.map(([x, y]): [number, number, number] => [x * 0.84, 1.35 + (y - 1.35) * 0.86, z]), 0.006, GOLD, { kind: 'gold', seg: 4 });
    for (const x of [-0.05, 0.05]) b.tube([[x, 1.35, z], [x, 1.35 + 0.255, z]], 0.005, STEEL, met);
  }
  b.tube([[0, 1.625, -0.24], [0, 1.625, 0.24]], 0.012, GOLD, { kind: 'gold', seg: 5 });
  // stairs up the front
  const flight = (x0: number, y0: number, x1: number, y1: number, z: number): void => {
    const n = 10;
    for (let i = 0; i < n; i++) b.block(Math.abs(x1 - x0) / n + 0.01, 0.022, 0.095, x0 + ((i + 0.5) / n) * (x1 - x0), y0 + ((i + 1) / n) * (y1 - y0) - 0.022, z, i % 2 ? CER : 0xd9d2c0, { ...cer, bevel: 0 });
    b.tube([[x0, y0 + 0.07, z + 0.048], [x1, y1 + 0.07, z + 0.048]], 0.007, STEEL, { kind: 'metal', seg: 4 });
    b.tube([[x0, y0 - 0.025, z], [x1, y1 - 0.025, z]], 0.018, SANDD, { kind: 'stone', seg: 4 });
  };
  const landing = (x: number, y: number, z: number): void => {
    b.block(0.1, 0.025, 0.11, x, y - 0.025, z, CER, cer);
    b.tube([[x, 0.05, z + 0.03], [x, y - 0.02, z + 0.03]], 0.012, STEEL, met);
  };
  flight(-0.23, 0.05, 0.21, 0.39, 0.34);
  landing(0.26, 0.39, 0.34);
  flight(0.21, 0.39, -0.23, 0.72, 0.34);
  landing(-0.28, 0.72, 0.34);
  flight(-0.23, 0.72, 0.21, 1.04, 0.33);
  landing(0.26, 1.04, 0.33);
  flight(0.21, 1.04, 0.06, 1.345, 0.3);
  for (const x of [-0.53, 0.53]) for (const z of [-0.13, 0.13]) {
    b.tube([[x, 1.345, z], [x, 1.47, z]], 0.007, DARK, met);
    b.block(0.025, 0.03, 0.025, x, 1.465, z, WARM, { bucket: 'win', kind: 'pane', bevel: 0 });
  }
  for (const x of [-0.45, 0.45]) b.block(0.09, 0.02, 0.03, x, 1.37, -0.2, 0x93603c, { kind: 'wood', bevel: 0 });
  b.post(-0.3, 0.45, 0.17);
  b.post(0.3, 0.45, 0.17);
  b.garden(-0.4, 0.05, 0.22, 0.6, 0.14, 0.055);
  b.garden(0.4, 0.05, 0.22, -0.6, 0.14, 0.055);
}

// ---------- Megacity: a whole 7-hex island ----------
/** Windows of one tier face in the bays between its pilasters. */
function bays(b: Builder, a: number, dist: number, width: number, cuts: number[], y: number, rows: number, dy: number): void {
  const edges = [-width / 2, ...cuts.flatMap((c) => [c - 0.055, c + 0.055]), width / 2];
  for (let i = 0; i < edges.length; i += 2) {
    const [lo, hi] = [edges[i] + 0.015, edges[i + 1] - 0.015];
    if (hi - lo < 0.06) continue;
    const [x, z] = out(a, dist, (lo + hi) / 2);
    b.panes(x, y, z, a, hi - lo, Math.max(1, Math.floor((hi - lo) / 0.072)), rows, dy, 0.032, 0.058);
  }
}

function tower(b: Builder, x: number, z: number, y: number, r: number, h: number, color: number): void {
  const o = color === CER ? cer : ash;
  b.spin([[r * 1.18, 0], [r, h * 0.12], [r * 0.9, h]], 8, x, y, z, color, { ...o, smooth: false, phase: PI / 8, cap: false, win: { y0: h * 0.16, y1: h - 0.09, dy: 0.1, h: 0.055, w: r * 0.4 } });
  disc(b, x, y + h, z, r * 1.2, 0.04, color === CER ? SAND : CER, color === CER ? ash : cer, 8);
  band(b, x, y + h + 0.008, z, r * 1.24, 0.018, TEAL, light, 8);
  b.spin([[r * 0.95, 0], [r * 0.6, r * 1.1], [0.002, r * 3.2]], 8, x, y + h + 0.04, z, GOLD, { ...gold, smooth: false, phase: PI / 8 });
}

function megacity1(b: Builder): void {
  const R30 = Math.cos(PI / 6);
  // sea wall
  b.prism(ngon(6, 2.27, PI / 6), 0, 0.08, 0x8f7552, ash);
  b.prism(ngon(6, 2.22, PI / 6), 0.08, 0.13, SANDD, ash);
  b.prism(ngon(6, 2.19, PI / 6), 0.21, 0.02, PAVE, ash);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    const wall = 2.22 * R30;
    // arched harbours at the water line
    for (const lat of [-0.6, 0, 0.6]) {
      const [x, z] = out(a, wall, lat);
      b.arch(x, 0, z, a, lat ? 0.22 : 0.3, lat ? 0.15 : 0.18, 0.06, 0.035, CER, { ...cer, fill: 0x1f3d4c, fillKind: 'paint' });
      const [lx, lz] = out(a, wall + 0.03, lat);
      b.block(0.05, 0.03, 0.005, lx, 0.09, lz, WARM, { bucket: 'win', kind: 'pane', ry: a, bevel: 0 });
    }
    for (const lat of [-0.31, 0.31]) {
      const [x, z] = out(a, wall + 0.11, lat);
      b.block(0.07, 0.045, 0.24, x, 0, z, CONC, { ...con, ry: a });
      const [px, pz] = out(a, wall + 0.215, lat);
      b.block(0.03, 0.09, 0.03, px, 0.0, pz, DARK, { ...met, ry: a });
      b.block(0.035, 0.025, 0.035, px, 0.09, pz, TEAL, { ...light, ry: a, bevel: 0 });
      const [bx, bz] = out(a, wall + 0.14, lat * 1.33);
      b.block(0.075, 0.045, 0.17, bx, 0.0, bz, lat > 0 ? CER : 0xd9534f, { ry: a, bevel: 0.02 });
      b.block(0.05, 0.035, 0.07, bx, 0.045, bz, CER, { ry: a });
    }
    const [ex, ez] = out(a, 2.19 * R30 + 0.002);
    b.block(2.05, 0.02, 0.012, ex, 0.2, ez, TEAL, { ...light, ry: a, bevel: 0 });
  }
  // five tiers
  const tiers = [
    { r: 1.86, phase: PI / 6, y: 0.23, h: 0.67, color: SAND, cuts: [-0.62, 0, 0.62], pil: 0.09 },
    { r: 1.45, phase: 0, y: 0.9, h: 0.9, color: SAND, cuts: [-0.58, -0.3, 0.3, 0.58], pil: 0.085 },
    { r: 1.07, phase: PI / 6, y: 1.8, h: 0.9, color: CER, cuts: [-0.27, 0.27], pil: 0.08 },
    { r: 0.76, phase: 0, y: 2.7, h: 0.85, color: SAND, cuts: [-0.19, 0.19], pil: 0.065 },
    { r: 0.52, phase: PI / 6, y: 3.55, h: 0.75, color: CER, cuts: [0], pil: 0.055 },
  ];
  tiers.forEach((t, k) => {
    const o = t.color === CER ? cer : ash;
    const trim = t.color === CER ? SAND : CER;
    const trimO = t.color === CER ? ash : cer;
    const top = t.y + t.h;
    // only the cornice has a top face: two faces in one plane would bake black
    b.prism(ngon(6, t.r, t.phase), t.y, t.h, t.color, { ...o, cap: false });
    b.prism(ngon(6, t.r + 0.035, t.phase), t.y, 0.06, SANDD, ash);
    b.prism(ngon(6, t.r + 0.05, t.phase), top - 0.055, 0.055, trim, trimO);
    b.prism(ngon(6, t.r + 0.02, t.phase), top - 0.085, 0.03, GOLD, { ...gold, cap: false });
    const dist = t.r * R30;
    for (let i = 0; i < 6; i++) {
      const a = t.phase + ((i + 0.5) / 6) * PI * 2;
      for (const c of t.cuts) {
        const [x, z] = out(a, dist, c);
        b.wedge(x, t.y, z, a, t.pil, t.pil * 1.5, t.pil * 0.75, 0.02, t.h - 0.085, k === 2 ? SAND : SANDD, ash);
      }
      // window rows; the second tier keeps its middle bay for the docking arch
      const rows = Math.floor((t.h - 0.2) / 0.105);
      if (k === 1) {
        for (const s of [-1, 1]) {
          const [x, z] = out(a, dist, s * 0.44);
          b.panes(x, t.y + 0.11, z, a, 0.17, 2, rows, 0.105, 0.032, 0.058);
          const [ox, oz] = out(a, dist, s * 0.66);
          b.panes(ox, t.y + 0.11, oz, a, 0.07, 1, rows, 0.105, 0.032, 0.058);
        }
        const [mx, mz] = out(a, dist);
        b.panes(mx, t.y + 0.11, mz, a, 0.48, 6, 3, 0.105, 0.032, 0.058);
      } else {
        bays(b, a, dist, t.r - 0.08, t.cuts, t.y + 0.11, rows, 0.105);
      }
      // giant corner buttresses
      const c = t.phase + (i / 6) * PI * 2;
      const foot = [0.3, 0.14, 0.14, 0.12, 0.1][k];
      const [cx, cz] = out(c, t.r - 0.02);
      const y0 = k === 0 ? 0.23 : t.y;
      const rise = k === 0 ? 1.02 : t.h + 0.12;
      b.wedge(cx, y0, cz, c, foot * 0.85, foot, foot * 0.5, 0.05, rise, k === 0 ? SANDD : trim, k === 0 ? ash : trimO);
      const [tx, tz] = out(c, t.r + 0.005);
      cap(b, tx, y0 + rise, tz, foot * 0.34, foot * 0.75);
      // hanging gardens on every terrace
      const gd = dist - 0.03;
      for (const s of t.r > 0.9 ? [-1, 1] : [0]) {
        const [gx, gz] = out(a, gd, s * t.r * 0.24);
        b.garden(gx, top, gz, a, t.r * (t.r > 0.9 ? 0.34 : 0.55), 0.085 - k * 0.008, 0.2 - k * 0.02);
      }
    }
  });
  for (let i = 0; i < 6; i++) {
    const face = PI / 6 + (i / 6) * PI * 2;
    const corner = (i / 6) * PI * 2;
    // docking arches at maglev height, on the second tier
    const d = 1.45 * R30;
    const [ax, az] = out(face, d);
    b.arch(ax, 1.35, az, face, 0.3, 0.3, 0.11, 0.055, CER, { ...cer, fill: WARM, fillKind: 'pane', n: 10 });
    b.arch(ax, 1.35, az, face, 0.27, 0.285, 0.125, 0.018, GOLD, { ...gold, n: 10 });
    const [lx, lz] = out(face, d + 0.12);
    b.block(0.46, 0.05, 0.24, lx, 1.3, lz, CER, { ...cer, ry: face });
    const [ex, ez] = out(face, d + 0.243);
    b.block(0.46, 0.024, 0.012, ex, 1.312, ez, TEAL, { ...light, ry: face, bevel: 0 });
    for (const s of [-1, 1]) {
      const [bx, bz] = out(face, d, s * 0.17);
      b.wedge(bx, 1.1, bz, face, 0.05, 0.02, 0.05, 0.2, 0.2, SANDD, ash);
    }
    // towers on the terraces
    const [t2x, t2z] = out(face, 1.17);
    tower(b, t2x, t2z, 1.8, 0.1, 0.62, i % 2 ? SAND : CER);
    const [t3x, t3z] = out(corner, 0.83);
    tower(b, t3x, t3z, 2.7, 0.078, 0.52, i % 2 ? CER : SAND);
    const [t4x, t4z] = out(face, 0.58);
    tower(b, t4x, t4z, 3.55, 0.052, 0.34, CER);
    // lower towers between the harbours and the first terrace
    const [sx, sz] = out(corner, 1.45 + 0.19);
    tower(b, sx, sz, 0.9, 0.062, 0.18, CER);
    // trees on the quay
    for (const lat of [-0.45, 0.45]) {
      const [gx, gz] = out(corner, 1.86 * R30 + 0.14, lat * 1.1);
      b.garden(gx, 0.23, gz, corner, 0.3, 0.1);
    }
  }
  // grand stairs from the quay to the first terrace
  for (const a of [0, (PI * 2) / 3, (PI * 4) / 3]) {
    const dist = 1.86 * R30;
    for (let i = 0; i < 11; i++) {
      const [x, z] = out(a, dist + 0.36 - i * 0.032, 0.31);
      b.block(0.3, 0.061 * (i + 1), 0.034, x, 0.23, z, i % 2 ? CER : SAND, { ...cer, ry: a, bevel: 0 });
    }
    const [gx, gz] = out(a, dist, -0.31);
    b.arch(gx, 0.23, gz, a, 0.24, 0.36, 0.13, 0.05, CER, { ...cer, fill: WARM, fillKind: 'pane', n: 10 });
    b.arch(gx, 0.23, gz, a, 0.21, 0.345, 0.15, 0.015, GOLD, { ...gold, n: 10 });
  }
  // central spire
  b.spin([[0.3, 0], [0.245, 0.55]], 8, 0, 4.3, 0, SAND, { ...ash, smooth: false, phase: PI / 8, cap: false, win: { y0: 0.07, y1: 0.42, dy: 0.11, h: 0.065, w: 0.055 } });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    const [x, z] = out(a, 0.265);
    b.wedge(x, 4.3, z, a, 0.06, 0.09, 0.035, 0.015, 0.55, CER, cer);
  }
  disc(b, 0, 4.85, 0, 0.3, 0.05, CER, cer, 8);
  band(b, 0, 4.862, 0, 0.308, 0.022, TEAL, light, 8);
  b.spin([[0.17, 0], [0.15, 0.22]], 8, 0, 4.9, 0, CER, { ...cer, smooth: false, phase: PI / 8, cap: false, win: { y0: 0.04, y1: 0.12, dy: 0.08, h: 0.05, w: 0.036 } });
  disc(b, 0, 5.11, 0, 0.19, 0.035, SAND, ash, 8);
  b.spin([[0.15, 0], [0.11, 0.06], [0.04, 0.25], [0.002, 0.36]], 8, 0, 5.14, 0, GOLD, { ...gold, smooth: false, phase: PI / 8 });
}

export const NUCLEAR: Record<string, (b: Builder) => void> = {
  coalplant1, hydro1, reactor1, reactor2, caskyard1, vault1, isotopelab1, shelter1,
  habspire1, habspire2, habspire3, exchange1, exchange2, skyfarm1, maglevhub1, megacity1,
};
