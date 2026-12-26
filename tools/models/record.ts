/**
 * Records a building layout as a list of parts. The Blender build (build.py) turns each part into
 * detailed geometry, so the layouts only say what goes where.
 */
export type Bucket = 'lit' | 'glow' | 'win' | 'leaf' | 'glass';
type Rot = [number, number, number];

export class V3 {
  x: number;
  y: number;
  z: number;
  constructor(x: number, y: number, z: number) {
    this.x = x;
    this.y = y;
    this.z = z;
  }
  clone(): V3 {
    return new V3(this.x, this.y, this.z);
  }
  lerp(o: V3, t: number): V3 {
    this.x += (o.x - this.x) * t;
    this.y += (o.y - this.y) * t;
    this.z += (o.z - this.z) * t;
    return this;
  }
}

export interface Part {
  op: string;
  /** Nested `at()` frames as [x, z, ry], outermost first. */
  at: Rot[];
  [k: string]: unknown;
}

/** Material kind of a Nuclear Age part (see bake.py). */
export type Kind = string;
export interface Style {
  kind?: Kind;
  bucket?: Bucket;
  ry?: number;
}

export class Builder {
  readonly parts: Part[] = [];
  private frames: Rot[] = [];

  private add(op: string, args: Record<string, unknown>): void {
    this.parts.push({ op, at: this.frames.slice(), ...args });
  }
  at(x: number, z: number, ry: number, fn: () => void): void {
    this.frames.push([x, z, ry]);
    fn();
    this.frames.pop();
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, ry = 0, bucket: Bucket = 'lit'): void {
    this.add('box', { w, h, d, x, y, z, color, rot: [0, ry, 0], bucket });
  }
  slab(w: number, h: number, d: number, x: number, y: number, z: number, color: number, rot: Rot = [0, 0, 0], bucket: Bucket = 'lit'): void {
    this.add('slab', { w, h, d, x, y, z, color, rot, bucket });
  }
  cyl(rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, color: number, bucket: Bucket = 'lit'): void {
    this.add('cyl', { rt, rb, h, seg, x, y, z, color, bucket });
  }
  log(r: number, len: number, x: number, y: number, z: number, color: number, ry = 0): void {
    this.add('log', { r, len, x, y, z, color, ry, bucket: 'lit' });
  }
  cone(r: number, h: number, seg: number, x: number, y: number, z: number, color: number, bucket: Bucket = 'lit', rot: Rot = [0, 0, 0]): void {
    this.add('cone', { r, h, seg, x, y, z, color, bucket, rot });
  }
  ico(r: number, x: number, y: number, z: number, color: number, bucket: Bucket = 'lit', sy = 1): void {
    this.add('ico', { r, x, y, z, color, bucket, sy });
  }
  roof(span: number, h: number, len: number, x: number, y: number, z: number, color: number, ry = 0): void {
    this.add('roof', { span, h, len, x, y, z, color, ry });
  }
  dome(r: number, x: number, y: number, z: number, color: number, sy = 1, bucket: Bucket = 'lit'): void {
    this.add('dome', { r, x, y, z, color, sy, bucket });
  }
  glassBox(w: number, h: number, d: number, x: number, y: number, z: number): void {
    this.add('glassBox', { w, h, d, x, y, z });
  }
  glassRoof(span: number, h: number, len: number, x: number, y: number, z: number, ry = 0): void {
    this.add('glassRoof', { span, h, len, x, y, z, ry });
  }
  disc(r: number, x: number, y: number, z: number, color: number): void {
    this.add('disc', { r, x, y, z, color });
  }
  glowBox(w: number, h: number, d: number, x: number, y: number, z: number): void {
    this.add('glowBox', { w, h, d, x, y, z });
  }
  glowIco(r: number, x: number, y: number, z: number): void {
    this.add('glowIco', { r, x, y, z });
  }
  window(x: number, y: number, z: number, lit: boolean, ry = 0): void {
    this.at(x, z, ry, () => this.add('window', { y, lit }));
  }
  tree(x: number, z: number, s: number, color: number): void {
    this.add('tree', { x, z, s, color });
  }
  fence(x1: number, z1: number, x2: number, z2: number): void {
    this.add('fence', { x1, z1, x2, z2 });
  }
  sheep(x: number, z: number, ry: number): void {
    this.at(x, z, ry, () => this.add('sheep', {}));
  }
  cow(x: number, z: number, ry: number): void {
    this.at(x, z, ry, () => this.add('cow', {}));
  }
  barrel(x: number, z: number, color: number): void {
    this.add('barrel', { x, z, color });
  }
  crate(x: number, y: number, z: number, s: number, ry: number): void {
    this.add('crate', { x, y, z, s, ry });
  }
  lamp(x: number, z: number, h: number): void {
    this.add('lamp', { x, z, h });
  }
  /** Windmill sails, built around the origin; the renderer places them at the hub and spins them. */
  sails(len: number, clothW: number, clothH: number, armW: number): void {
    this.add('sails', { len, clothW, clothH, armW });
  }

  // ---------- Nuclear Age parts (parts_nuclear.py). y is the bottom of the part. ----------
  private n(op: string, color: number, o: Style, args: Record<string, unknown>): void {
    this.add(`n_${op}`, { color, kind: o.kind ?? 'paint', bucket: o.bucket ?? 'lit', ry: o.ry ?? 0, ...args });
  }
  block(w: number, h: number, d: number, x: number, y: number, z: number, color: number, o: Style & { bevel?: number; rot?: Rot } = {}): void {
    this.n('block', color, o, { w, h, d, x, y, z, bevel: o.bevel ?? 0.008, rot: o.rot ?? [0, o.ry ?? 0, 0] });
  }
  /** Extruded polygon [[x, z], ...]; `taper` scales the top. */
  prism(pts: [number, number][], y: number, h: number, color: number, o: Style & { taper?: number; x?: number; z?: number; cap?: boolean } = {}): void {
    this.n('prism', color, o, { pts, y, h, taper: o.taper ?? 1, x: o.x ?? 0, z: o.z ?? 0, cap: o.cap ?? true });
  }
  /** Buttress with its back flush on the wall at x, z, looking along `ry`. */
  wedge(x: number, y: number, z: number, ry: number, w0: number, d0: number, w1: number, d1: number, h: number, color: number, o: Style = {}): void {
    this.n('wedge', color, { ...o, ry }, { x, y, z, w0, d0, w1, d1, h });
  }
  spin(prof: [number, number][], seg: number, x: number, y: number, z: number, color: number, o: Style & { smooth?: boolean; phase?: number; sx?: number; sz?: number; cap?: boolean; inside?: boolean; win?: Record<string, number> } = {}): void {
    this.n('spin', color, o, { prof, seg, x, y, z, smooth: o.smooth ?? true, phase: o.phase ?? 0, sx: o.sx ?? 1, sz: o.sz ?? 1, cap: o.cap ?? true, inside: o.inside ?? false, win: o.win });
  }
  tube(pts: [number, number, number][], r: number, color: number, o: Style & { seg?: number } = {}): void {
    this.n('tube', color, o, { pts, r, seg: o.seg ?? 6 });
  }
  /** Arched frame standing `d` out of a wall; `fill` closes the opening, lit when fillKind is 'pane'. */
  arch(x: number, y: number, z: number, ry: number, w: number, h: number, d: number, t: number, color: number, o: Style & { fill?: number; fillKind?: Kind; n?: number } = {}): void {
    this.n('arch', color, { ...o, ry }, { x, y, z, w, h, d, t, n: o.n ?? 8, fill: o.fill, fillKind: o.fillKind ?? 'paint' });
  }
  vault(x: number, y: number, z: number, ry: number, span: number, rise: number, len: number, color: number, o: Style & { ends?: boolean; n?: number } = {}): void {
    this.n('vault', color, { ...o, ry }, { x, y, z, span, rise, len, ends: o.ends ?? true, n: o.n ?? 10 });
  }
  /** Rows of tiny windows on a wall face; `color` left out mixes warm and dim panes. */
  panes(x: number, y: number, z: number, ry: number, w: number, cols: number, rows: number, dy = 0.09, ww = 0.024, wh = 0.038, color?: number, bucket: Bucket = 'win'): void {
    this.add('n_panes', { x, y, z, ry, w, cols, rows, dy, ww, wh, color, bucket });
  }
  garden(x: number, y: number, z: number, ry: number, w: number, d = 0.06, hang = 0): void {
    this.add('n_garden', { x, y, z, ry, w, d, hang });
  }
  rail(pts: [number, number][], y: number, h: number, color: number, o: Style & { t?: number; gap?: number; two?: boolean } = {}): void {
    this.n('rail', color, { kind: 'metal', ...o }, { pts, y, h, t: o.t ?? 0.008, gap: o.gap ?? 0.09, two: o.two ?? false });
  }
  rock(r: number, x: number, y: number, z: number, color: number, o: Style & { sy?: number; sub?: number; jitter?: number } = {}): void {
    this.n('rock', color, { kind: 'rock', ...o }, { r, x, y, z, sy: o.sy ?? 1, sub: o.sub ?? 2, jitter: o.jitter ?? 0.5 });
  }
  post(x: number, z: number, h: number): void {
    this.add('n_lamp', { x, z, h });
  }
  sapling(x: number, z: number, s: number, color: number): void {
    this.add('n_tree', { x, z, s, color });
  }
  crops(x: number, y: number, z: number, h: number, color: number): void {
    this.add('n_crops', { x, y, z, h, color });
  }
}
