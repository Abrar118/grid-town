import * as THREE from 'three';
import type { SeasonId } from '../core/types';

export interface SeasonParams {
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fog: THREE.Color;
  foliage: THREE.Color;
  snow: number;
  rain: number;
  flowers: number;
  seaDeep: THREE.Color;
  seaShallow: THREE.Color;
  foam: THREE.Color;
  cloud: THREE.Color;
  exposure: number;
}

const c = (h: number): THREE.Color => new THREE.Color(h);

export const SEASONS: Record<SeasonId, SeasonParams> = {
  spring: {
    sunColor: c(0xffecd0),
    sunIntensity: 2.85,
    hemiSky: c(0xc4d8eb),
    hemiGround: c(0x8a9972),
    hemiIntensity: 1.22,
    fog: c(0xc3d4dc),
    foliage: new THREE.Color(1.0, 0.98, 0.87),
    snow: 0,
    rain: 0,
    flowers: 1.1,
    seaDeep: c(0x3f708a),
    seaShallow: c(0x66aab0),
    foam: c(0xf2f4f2),
    cloud: c(0xf7f5f0),
    exposure: 1.02,
  },
  summer: {
    sunColor: c(0xffd79a),
    sunIntensity: 3.15,
    hemiSky: c(0xe8dcc2),
    hemiGround: c(0x9c9264),
    hemiIntensity: 1.15,
    fog: c(0xdfd2b6),
    foliage: new THREE.Color(1.08, 0.95, 0.72),
    snow: 0,
    rain: 0,
    flowers: 0.45,
    seaDeep: c(0x387894),
    seaShallow: c(0x5eb2b6),
    foam: c(0xf4f2eb),
    cloud: c(0xfff8eb),
    exposure: 1.04,
  },
  monsoon: {
    sunColor: c(0xaec0d2),
    sunIntensity: 1.45,
    hemiSky: c(0x8b9fb2),
    hemiGround: c(0x5a6e5c),
    hemiIntensity: 1.4,
    fog: c(0x7c8d98),
    foliage: new THREE.Color(0.76, 0.86, 0.82),
    snow: 0,
    rain: 1,
    flowers: 0.3,
    seaDeep: c(0x355566),
    seaShallow: c(0x517a83),
    foam: c(0xdce4e8),
    cloud: c(0x8a97a2),
    exposure: 0.98,
  },
  winter: {
    sunColor: c(0xe6efff),
    sunIntensity: 2.25,
    hemiSky: c(0xcfdff2),
    hemiGround: c(0x9aa9be),
    hemiIntensity: 1.28,
    fog: c(0xcbd8e4),
    foliage: new THREE.Color(0.8, 0.84, 0.86),
    snow: 0.72,
    rain: 0,
    flowers: 0,
    seaDeep: c(0x416882),
    seaShallow: c(0x7aa4b8),
    foam: c(0xf2f6fa),
    cloud: c(0xf0f4fa),
    exposure: 1.0,
  },
};

export function cloneParams(p: SeasonParams): SeasonParams {
  return {
    ...p,
    sunColor: p.sunColor.clone(),
    hemiSky: p.hemiSky.clone(),
    hemiGround: p.hemiGround.clone(),
    fog: p.fog.clone(),
    foliage: p.foliage.clone(),
    seaDeep: p.seaDeep.clone(),
    seaShallow: p.seaShallow.clone(),
    foam: p.foam.clone(),
    cloud: p.cloud.clone(),
  };
}

/** out = a + (b - a) * t */
export function mixParams(out: SeasonParams, a: SeasonParams, b: SeasonParams, t: number): void {
  const n = (x: number, y: number): number => x + (y - x) * t;
  out.sunColor.copy(a.sunColor).lerp(b.sunColor, t);
  out.sunIntensity = n(a.sunIntensity, b.sunIntensity);
  out.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
  out.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, t);
  out.hemiIntensity = n(a.hemiIntensity, b.hemiIntensity);
  out.fog.copy(a.fog).lerp(b.fog, t);
  out.foliage.copy(a.foliage).lerp(b.foliage, t);
  out.snow = n(a.snow, b.snow);
  out.rain = n(a.rain, b.rain);
  out.flowers = n(a.flowers, b.flowers);
  out.seaDeep.copy(a.seaDeep).lerp(b.seaDeep, t);
  out.seaShallow.copy(a.seaShallow).lerp(b.seaShallow, t);
  out.foam.copy(a.foam).lerp(b.foam, t);
  out.cloud.copy(a.cloud).lerp(b.cloud, t);
  out.exposure = n(a.exposure, b.exposure);
}
