import type { AgeId, BridgeType, PowerId, SeasonId } from '../../core/types';

import ageStone from './age-stone.webp';
import ageBronze from './age-bronze.webp';
import ageIron from './age-iron.webp';
import ageMedieval from './age-medieval.webp';
import ageIndustrial from './age-industrial.webp';
import ageModern from './age-modern.webp';
import ageNuclear from './age-nuclear.webp';
import ageLinks from './age-links.webp';

import iconBuildings from './icon-buildings.webp';
import iconCoin from './icon-coin.webp';
import iconPower from './icon-power.webp';
import iconScore from './icon-score.webp';
import iconSpring from './icon-season-spring.webp';
import iconSummer from './icon-season-summer.webp';
import iconMonsoon from './icon-season-monsoon.webp';
import iconWinter from './icon-season-winter.webp';

import toolAxe from './tool-axe.webp';
import toolBlast from './tool-blast.webp';
import toolBridge from './tool-bridge.webp';
import toolDrain from './tool-drain.webp';
import toolIsland from './tool-island.webp';
import toolMaglev from './tool-maglev.webp';
import toolMove from './tool-move.webp';
import toolRail from './tool-rail.webp';
import toolRemodel from './tool-remodel.webp';
import toolRemove from './tool-remove.webp';
import toolRoad from './tool-road.webp';

import utilDisasters from './util-disasters.webp';
import utilDistricts from './util-districts.webp';
import utilHelp from './util-help.webp';
import utilMenu from './util-menu.webp';
import utilSound from './util-sound.webp';
import utilUndo from './util-undo.webp';

import bridgeTimber from './bridge-timber.webp';
import bridgeStone from './bridge-stone.webp';
import bridgeSteel from './bridge-steel.webp';
import bridgeRoad from './bridge-road.webp';
import bridgeRail from './bridge-rail.webp';
import bridgeDouble from './bridge-double.webp';

import minimapBezel from './minimap-bezel.webp';

export const AGE_ICONS: Record<AgeId | 'links', string> = {
  stone: ageStone,
  bronze: ageBronze,
  iron: ageIron,
  medieval: ageMedieval,
  industrial: ageIndustrial,
  modern: ageModern,
  nuclear: ageNuclear,
  links: ageLinks,
};

export const SEASON_ICONS: Record<SeasonId, string> = {
  spring: iconSpring,
  summer: iconSummer,
  monsoon: iconMonsoon,
  winter: iconWinter,
};

export const STAT_ICONS = {
  buildings: iconBuildings,
  coin: iconCoin,
  power: iconPower,
  score: iconScore,
} as const;

export const UTIL_ICONS = {
  disasters: utilDisasters,
  districts: utilDistricts,
  help: utilHelp,
  menu: utilMenu,
  sound: utilSound,
  undo: utilUndo,
} as const;

export const LINK_ICONS = {
  island: toolIsland,
  bridge: toolBridge,
  road: toolRoad,
  rail: toolRail,
  maglev: toolMaglev,
  removeLink: toolRemove,
} as const;

export const POWER_SPRITES: Partial<Record<PowerId, string>> = {
  axe: toolAxe,
  blasting: toolBlast,
  drain: toolDrain,
  move: toolMove,
  remodel: toolRemodel,
};

export const BRIDGE_SPRITES: Record<BridgeType, string> = {
  timber: bridgeTimber,
  stone: bridgeStone,
  steel: bridgeSteel,
  road: bridgeRoad,
  rail: bridgeRail,
  double: bridgeDouble,
};

export const MINIMAP_BEZEL = minimapBezel;

/** Small crisp img element markup for painted world icons. */
export const spriteImg = (src: string, size = 20, cls = ''): string =>
  `<img${cls ? ` class="${cls}"` : ''} src="${src}" width="${size}" height="${size}" alt="" draggable="false" aria-hidden="true">`;
