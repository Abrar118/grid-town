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
}
