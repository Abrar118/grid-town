import * as THREE from 'three';
import { clamp, smoothstep } from './hex';
import type { SeasonParams } from './seasons';

/** Real seconds for one full day (dawn, day, dusk, night). Tune this to speed the cycle up or down. */
export const DAY_SECONDS = 240;
/** Time of day at page load: 0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset. 0.42 is mid-morning. */
export const START_TOD = 0.42;
/** Time of day used for snapshots and thumbnails (full daylight). */
export const SNAPSHOT_TOD = 0.45;

const TAU = Math.PI * 2;
const hex = (h: number): THREE.Color => new THREE.Color(h);

const DAWN_SUN = hex(0xff9d8c);
const DUSK_SUN = hex(0xff9a3a);
const DAWN_SKY = hex(0xf4b4a6);
const DUSK_SKY = hex(0xf1a65f);
const MOON = hex(0xb5cbff);
const MOON_PALE = hex(0xd6e2ff);
const NIGHT_FOG = hex(0x243b66);
const NIGHT_FOG_PALE = hex(0x6d86b4);
const NIGHT_FOG_RAIN = hex(0x182338);
const NIGHT_HEMI_SKY = hex(0x9cb8f2);
const NIGHT_HEMI_GND = hex(0x4e658e);
const NIGHT_SEA_DEEP = hex(0x1c3d59);
const NIGHT_SEA_SHALLOW = hex(0x2f647a);
const NIGHT_FOAM = hex(0x9bb2c9);
const NIGHT_CLOUD = hex(0x5d6c92);

const _a = new THREE.Color();

/** Everything the renderer needs for one moment of the day, already combined with the season palette. */
export interface Look {
  /** 0..1 clock, 0 = midnight. */
  tod: number;
  /** Sine of the sun's elevation: > 0 sun up, < 0 sun down. */
  elev: number;
  /** 0 day .. 1 night. */
  night: number;
  /** 0..1 how close the sun is to the horizon (dawn / dusk glow). */
  twilight: number;
  /** The key light is the moon rather than the sun. */
  moon: boolean;
  lightPos: THREE.Vector3;
  lightColor: THREE.Color;
  lightIntensity: number;
  shadowRadius: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  fog: THREE.Color;
  exposure: number;
  seaDeep: THREE.Color;
  seaShallow: THREE.Color;
  foam: THREE.Color;
  cloud: THREE.Color;
  /** Multiplier for the cloud emissive (clouds go dim at night). */
  cloudGlow: number;
}

export function makeLook(): Look {
  return {
    tod: 0,
    elev: 1,
    night: 0,
    twilight: 0,
    moon: false,
    lightPos: new THREE.Vector3(),
    lightColor: new THREE.Color(),
    lightIntensity: 0,
    shadowRadius: 3,
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 1,
    fog: new THREE.Color(),
    exposure: 1,
    seaDeep: new THREE.Color(),
    seaShallow: new THREE.Color(),
    foam: new THREE.Color(),
    cloud: new THREE.Color(),
    cloudGlow: 1,
  };
}

/** Time of day for a given renderer time in seconds. */
export function todAt(time: number, start = START_TOD): number {
  const t = (start + time / DAY_SECONDS) % 1;
  return t < 0 ? t + 1 : t;
}

/**
 * Season = base palette, time of day = modulation. At full day the result equals the season palette
 * (sun above ~0.4 elevation). Monsoon nights are darker, winter nights paler. Allocation free.
 */
export function computeLook(out: Look, p: SeasonParams, tod: number): void {
  const th = (tod - 0.25) * TAU;
  const s = Math.sin(th);
  const c = Math.cos(th);
  const night = 1 - smoothstep(-0.25, 0.2, s);
  const twi = Math.exp(-((s / 0.24) * (s / 0.24)));
  const dawn = tod < 0.5;
  const rain = clamp(p.rain);
  const snowK = clamp(p.snow / 0.55);
  const twiSky = dawn ? DAWN_SKY : DUSK_SKY;

  out.tod = tod;
  out.elev = s;
  out.night = night;
  out.twilight = twi;

  // key light: the sun while it is up, the moon from the opposite side once it is down.
  // Both intensities are 0 at the switch (elev -0.08), so the jump in direction is invisible.
  out.moon = s < -0.08;
  if (!out.moon) {
    out.lightPos.set(c * 13, Math.max(s, 0) * 13 + 4.5, 6);
    out.lightColor.copy(p.sunColor).lerp(dawn ? DAWN_SUN : DUSK_SUN, clamp(twi * 0.85));
    out.lightIntensity = p.sunIntensity * smoothstep(-0.08, 0.04, s) * (0.45 + 0.55 * smoothstep(0, 0.4, s));
  } else {
    out.lightPos.set(-c * 13, Math.max(-s, 0) * 13 + 4.5, -6);
    out.lightColor.copy(MOON).lerp(MOON_PALE, snowK * 0.5);
    out.lightIntensity = 1.45 * (1 - 0.5 * rain) * smoothstep(-0.08, -0.4, s);
  }
  out.shadowRadius = 3 + 4 * night;

  // hemisphere fill stays strong enough at night that hexes, roads and roofs stay readable
  out.hemiSky.copy(p.hemiSky).lerp(twiSky, twi * 0.45).lerp(NIGHT_HEMI_SKY, night * 0.92);
  out.hemiGround.copy(p.hemiGround).lerp(NIGHT_HEMI_GND, night * 0.9);
  out.hemiIntensity = p.hemiIntensity * (1 - 0.04 * night);
  out.exposure = p.exposure * (1 - 0.31 * night) * (1 - 0.1 * rain * night);

  // sky / fog
  _a.copy(NIGHT_FOG).lerp(NIGHT_FOG_PALE, snowK * 0.75).lerp(NIGHT_FOG_RAIN, rain * 0.6);
  out.fog.copy(p.fog).lerp(twiSky, twi * 0.6).lerp(_a, night * 0.97);

  // sea
  out.seaDeep.copy(p.seaDeep).lerp(twiSky, twi * 0.18).lerp(NIGHT_SEA_DEEP, night * 0.9);
  out.seaShallow.copy(p.seaShallow).lerp(twiSky, twi * 0.3).lerp(NIGHT_SEA_SHALLOW, night * 0.85);
  out.foam.copy(p.foam).lerp(twiSky, twi * 0.25).lerp(NIGHT_FOAM, night * 0.75);

  // clouds
  out.cloud.copy(p.cloud).multiplyScalar(0.86).lerp(twiSky, twi * 0.5).lerp(NIGHT_CLOUD, night * 0.85);
  out.cloudGlow = 1 - 0.65 * night;
}
