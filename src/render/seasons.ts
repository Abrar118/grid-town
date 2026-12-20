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
    sunColor: c(0xfff0d8),
    sunIntensity: 2.7,
    hemiSky: c(0xcde8ff),
    hemiGround: c(0xb5d89a),
    hemiIntensity: 1.5,
    fog: c(0xcfeaf2),
    foliage: new THREE.Color(1.0, 1.1, 0.98),
    snow: 0,
    rain: 0,
    flowers: 1.2,
    seaDeep: c(0x1f7ab0),
    seaShallow: c(0x58dccb),
    foam: c(0xffffff),
    cloud: c(0xffffff),
    exposure: 1.0,
  },
  summer: {
    sunColor: c(0xffd9a0),
    sunIntensity: 3.1,
    hemiSky: c(0xffeccc),
    hemiGround: c(0xc8c07a),
    hemiIntensity: 1.35,
    fog: c(0xeee3c4),
    foliage: new THREE.Color(1.12, 1.03, 0.8),
    snow: 0,
    rain: 0,
    flowers: 0.45,
    seaDeep: c(0x1a72ae),
    seaShallow: c(0x45dccf),
    foam: c(0xfffaf0),
    cloud: c(0xfff6e6),
    exposure: 1.05,
  },
  monsoon: {
    sunColor: c(0xb7c9dc),
    sunIntensity: 1.5,
    hemiSky: c(0x9fb4c6),
    hemiGround: c(0x6d8a78),
    hemiIntensity: 1.5,
    fog: c(0x93a6b2),
    foliage: new THREE.Color(0.78, 0.9, 0.9),
    snow: 0,
    rain: 1,
    flowers: 0.35,
    seaDeep: c(0x1b5372),
    seaShallow: c(0x3f929c),
    foam: c(0xdce8ee),
    cloud: c(0x9aa7b3),
    exposure: 0.95,
  },
  winter: {
    sunColor: c(0xe4eeff),
    sunIntensity: 2.2,
    hemiSky: c(0xdbe8ff),
    hemiGround: c(0xb7c4d8),
    hemiIntensity: 1.7,
    fog: c(0xdce8f2),
    foliage: new THREE.Color(0.95, 1.0, 1.06),
    snow: 0.55,
    rain: 0,
    flowers: 0,
    seaDeep: c(0x2a6a9a),
    seaShallow: c(0x8ed0e2),
    foam: c(0xffffff),
    cloud: c(0xf4f8ff),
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
