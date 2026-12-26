// Solid Toybox-style vector SVG sprites for Campaign resources, town stats and Arcade chests.
import type { Res } from '../../campaign/types';
import { STAT_ICONS, spriteImg } from '../frame/icons';
import { resIcon, uiIcon } from './icons';

const svgData = (markup: string): string =>
  `data:image/svg+xml;utf8,${encodeURIComponent(markup.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '))}`;

export const CHEST_CLOSED_SVG = svgData(
  `<svg viewBox="0 0 36 36" width="36" height="36">` +
  `<rect x="4" y="13" width="28" height="18" rx="3" fill="#FFD426" stroke="#162E4E" stroke-width="2.6" stroke-linejoin="round"/>` +
  `<path d="M4 17v-3a5 5 0 0 1 5-5h18a5 5 0 0 1 5 5v3z" fill="#E6392E" stroke="#162E4E" stroke-width="2.6" stroke-linejoin="round"/>` +
  `<rect x="4" y="16" width="28" height="3.5" fill="#162E4E"/>` +
  `<rect x="14.5" y="14" width="7" height="8" rx="1.8" fill="#FFFFFF" stroke="#162E4E" stroke-width="2.2"/>` +
  `<circle cx="18" cy="18" r="1.4" fill="#162E4E"/>` +
  `</svg>`,
);

export const CHEST_OPEN_SVG = svgData(
  `<svg viewBox="0 0 36 36" width="36" height="36">` +
  `<path d="M6 15L4 6.5a3 3 0 0 1 3-3.5h22a3 3 0 0 1 3 3.5L30 15z" fill="#E6392E" stroke="#162E4E" stroke-width="2.5" stroke-linejoin="round"/>` +
  `<rect x="6" y="8" width="24" height="7" rx="1.5" fill="#162E4E"/>` +
  `<rect x="10" y="10" width="16" height="5" rx="1.5" fill="#FFD426"/>` +
  `<rect x="4" y="15" width="28" height="16" rx="3" fill="#FFD426" stroke="#162E4E" stroke-width="2.6" stroke-linejoin="round"/>` +
  `<rect x="4" y="15" width="28" height="3.5" fill="#162E4E"/>` +
  `<rect x="14.5" y="17.5" width="7" height="5.5" rx="1.5" fill="#FFFFFF" stroke="#162E4E" stroke-width="2"/>` +
  `</svg>`,
);

export const RES_SPRITES: Record<Res, string> = {
  food: svgData(resIcon('food', 32)),
  wood: svgData(resIcon('wood', 32)),
  goods: svgData(resIcon('goods', 32)),
  coins: STAT_ICONS.coin,
  ideas: svgData(resIcon('ideas', 32)),
};

export const CP_SPRITES = {
  people: svgData(uiIcon('people', 32)),
  joy: svgData(uiIcon('joy', 32)),
  power: STAT_ICONS.power,
  coin: STAT_ICONS.coin,
  chestClosed: CHEST_CLOSED_SVG,
  chestOpen: CHEST_OPEN_SVG,
} as const;

export const cpResImg = (res: Res, size = 20): string => spriteImg(RES_SPRITES[res], size, 'gt-cp-spr');
export const cpStatImg = (key: keyof typeof CP_SPRITES, size = 22): string => spriteImg(CP_SPRITES[key], size, 'gt-cp-spr');
