import type { AgeId, BridgeType, PowerId, SeasonId } from '../../core/types';

const svg = (body: string, vb = '0 0 24 24'): string =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>`)}`;

/* Solid Toybox-style SVG icons (no gradients, no blur, navy ink outlines). */

export const AGE_ICONS: Record<AgeId | 'links', string> = {
  stone: svg(
    `<polygon points="5,20 3.5,11 9.5,4 16.5,5 20.5,12 18,20" fill="#8EA2B5" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<polygon points="8.5,11.5 11.5,7.4 15.2,8.4 16.5,12.2 11,13.2" fill="#FFFFFF"/>`
  ),
  bronze: svg(
    `<path d="M12 3a6 6 0 0 0-6 6v5.2L3.5 17.8h17L18 14.2V9a6 6 0 0 0-6-6z" fill="#FFD426" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<circle cx="12" cy="19.6" r="2.4" fill="#162E4E"/>`
  ),
  iron: svg(
    `<path d="M3 7h12l2 2h4v2.5c0 1.8-1.4 3.3-3.2 3.5H15v2.8l2.5 2.2v1.5H6.5V20l2.5-2.2V14H5.2A2.2 2.2 0 0 1 3 11.8z" fill="#5A728A" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>`
  ),
  medieval: svg(
    `<path d="M4 21V9h2.6V6h2.8v3h2.2V6h2.8v3H17V6h3v15z" fill="#E9F5FF" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<rect x="9.8" y="13.8" width="4.4" height="7.2" rx="1.8" fill="#162E4E"/>`
  ),
  industrial: svg(
    `<path d="M3 20V11l6 3.5V11l6 3.5V4h4.5v16z" fill="#768BA0" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<rect x="5.5" y="15.8" width="3" height="2.4" fill="#FFD426"/>` +
    `<rect x="11" y="15.8" width="3" height="2.4" fill="#FFD426"/>`
  ),
  modern: svg(
    `<rect x="4" y="8" width="7.5" height="13" rx="1" fill="#2BA8FF" stroke="#162E4E" stroke-width="2"/>` +
    `<rect x="12.5" y="3" width="7.5" height="18" rx="1" fill="#FFFFFF" stroke="#162E4E" stroke-width="2"/>` +
    `<rect x="14.7" y="6" width="3.1" height="2.4" fill="#162E4E"/>` +
    `<rect x="14.7" y="10.4" width="3.1" height="2.4" fill="#162E4E"/>` +
    `<rect x="6.2" y="11" width="3.1" height="2.4" fill="#FFFFFF"/>`
  ),
  nuclear: svg(
    `<circle cx="12" cy="12" r="9.8" fill="#162E4E"/>` +
    `<path d="M12 12L7.4 4.4A9 9 0 0 1 16.6 4.4z" fill="#FFD426"/>` +
    `<path d="M12 12l8.5 1.5A9 9 0 0 1 15.8 20z" fill="#FFD426"/>` +
    `<path d="M12 12l-3.8 8A9 9 0 0 1 3.5 13.5z" fill="#FFD426"/>` +
    `<circle cx="12" cy="12" r="2.7" fill="#162E4E"/>`
  ),
  links: svg(
    `<path d="M2 9h20v4H2z" fill="#162E4E"/>` +
    `<path d="M2 13h3v7H2zm17 0h3v7h-3zm-8.5 0h3v7h-3z" fill="#162E4E"/>` +
    `<path d="M5 18a3.2 3.2 0 0 1 5.5 0v-5H5zm8.5 0a3.2 3.2 0 0 1 5.5 0v-5h-5.5z" fill="#162E4E"/>` +
    `<rect x="3.5" y="6" width="17" height="2.6" rx="1.2" fill="#2BA8FF" stroke="#162E4E" stroke-width="1.4"/>`
  ),
};

export const SEASON_ICONS: Record<SeasonId, string> = {
  spring: svg(
    `<path d="M12 20V11" stroke="#162E4E" stroke-width="3.2" stroke-linecap="round"/>` +
    `<path d="M12 13C6.5 13 4 9.5 4.5 5c4.5-.5 8 2 7.5 8z" fill="#57D145" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M12 11c5.5 0 8-3.5 7.5-8-4.5-.5-8 2-7.5 8z" fill="#FFD426" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<rect x="7" y="18.2" width="10" height="3.4" rx="1.7" fill="#2E9622" stroke="#162E4E" stroke-width="1.6"/>`
  ),
  summer: svg(
    `<circle cx="12" cy="12" r="5.5" fill="#FFD426" stroke="#162E4E" stroke-width="2.2"/>` +
    `<path d="M12 2.2v2.4M12 19.4v2.4M2.2 12h2.4M19.4 12h2.4M5 5l1.7 1.7M17.3 17.3L19 19M19 5l-1.7 1.7M6.7 17.3L5 19" stroke="#162E4E" stroke-width="2.4" stroke-linecap="round"/>`
  ),
  monsoon: svg(
    `<path d="M6.5 14.5h11a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.7-1A3.8 3.8 0 0 0 6.5 14.5z" fill="#E9F5FF" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M8.5 17.5l-1.2 3M13 17.5l-1.2 3M17.5 17.5l-1.2 3" stroke="#2BA8FF" stroke-width="2.6" stroke-linecap="round"/>`
  ),
  winter: svg(
    `<path d="M12 2.5v19M3.5 7.5l17 9M20.5 7.5l-17 9" stroke="#162E4E" stroke-width="2.8" stroke-linecap="round"/>` +
    `<circle cx="12" cy="12" r="3.4" fill="#FFFFFF" stroke="#162E4E" stroke-width="2"/>`
  ),
};

export const STAT_ICONS = {
  buildings: svg(
    `<path d="M3 11.2L12 3.5l9 7.7v8.3a1.8 1.8 0 0 1-1.8 1.8H4.8A1.8 1.8 0 0 1 3 19.5z" fill="#FFFFFF" stroke="#162E4E" stroke-width="2.2" stroke-linejoin="round"/>` +
    `<path d="M2 11.5L12 2.8l10 8.7h-3L12 5.4l-7 6.1z" fill="#E6392E" stroke="#162E4E" stroke-width="1.6" stroke-linejoin="round"/>` +
    `<rect x="9.5" y="13.5" width="5" height="7.5" rx="1" fill="#162E4E"/>`
  ),
  coin: svg(
    `<circle cx="12" cy="12" r="9.6" fill="#FFD426" stroke="#162E4E" stroke-width="2.2"/>` +
    `<circle cx="12" cy="12" r="6.1" fill="#F0B100"/>` +
    `<rect x="10.2" y="7.4" width="3.6" height="9.2" rx="1.8" fill="#162E4E"/>`
  ),
  power: svg(
    `<path d="M13.8 2L4.5 13.4h6.3L9.8 22l9.7-11.6h-6.4z" fill="#FFD426" stroke="#162E4E" stroke-width="2.1" stroke-linejoin="round"/>`
  ),
  score: svg(
    `<path d="M12 2.4l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.2l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z" fill="#FFD426" stroke="#162E4E" stroke-width="2.1" stroke-linejoin="round"/>`
  ),
} as const;

export const UTIL_ICONS = {
  disasters: svg(
    `<path d="M12 2.5l9.5 17.5a1.5 1.5 0 0 1-1.3 2.2H3.8a1.5 1.5 0 0 1-1.3-2.2z" fill="#FFD426" stroke="#162E4E" stroke-width="2.2" stroke-linejoin="round"/>` +
    `<rect x="10.6" y="8.5" width="2.8" height="6.2" rx="1.4" fill="#162E4E"/>` +
    `<circle cx="12" cy="17.8" r="1.6" fill="#E6392E"/>`
  ),
  districts: svg(
    `<polygon points="12,2.4 17,5.3 17,11.1 12,14 7,11.1 7,5.3" fill="#57D145" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<polygon points="7,10.8 12,13.7 12,19.5 7,22.4 2,19.5 2,13.7" fill="#FFD426" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<polygon points="17,10.8 22,13.7 22,19.5 17,22.4 12,19.5 12,13.7" fill="#2BA8FF" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>`
  ),
  help: svg(
    `<circle cx="12" cy="12" r="9.6" fill="#162E4E"/>` +
    `<path d="M9.5 9.3c0-1.6 1.2-2.6 2.8-2.6 1.5 0 2.7.9 2.7 2.4 0 1.2-.8 1.9-1.8 2.4-.7.4-.9.7-.9 1.4v.6H9.9v-.8c0-1.4.7-2.2 1.7-2.7.6-.3 1-.6 1-1s-.3-.6-.7-.6-.7.3-.7.9z" fill="#FFFFFF"/>` +
    `<circle cx="11.1" cy="16.5" r="1.45" fill="#FFFFFF"/>`
  ),
  menu: svg(
    `<rect x="3.5" y="4.5" width="17" height="3.8" rx="1.9" fill="#162E4E"/>` +
    `<rect x="3.5" y="10.1" width="17" height="3.8" rx="1.9" fill="#162E4E"/>` +
    `<rect x="3.5" y="15.7" width="17" height="3.8" rx="1.9" fill="#162E4E"/>`
  ),
  sound: svg(
    `<path d="M3 9h4.2l5.2-4.6A1 1 0 0 1 14 5.2v13.6a1 1 0 0 1-1.6.8L7.2 15H3a1.5 1.5 0 0 1-1.5-1.5v-3A1.5 1.5 0 0 1 3 9z" fill="#162E4E"/>` +
    `<path d="M17.2 7.2a1.6 1.6 0 0 1 2.2.3 7.5 7.5 0 0 1 0 9 1.6 1.6 0 1 1-2.5-2 4.3 4.3 0 0 0 0-5 1.6 1.6 0 0 1 .3-2.3z" fill="#162E4E"/>`
  ),
  undo: svg(
    `<path d="M9.5 5L3 10.8l6.5 5.8v-3.6h5.2c2.2 0 3.8 1.4 3.8 3.5V20h3.5v-4.2C22 11.4 18.8 8.5 14.5 8.5H9.5z" fill="#162E4E"/>`
  ),
  settings: svg(
    `<path d="M9.7 2.5h4.6l.8 2.8a7.4 7.4 0 0 1 1.9 1.1l2.8-.9 2.3 4-2.1 1.9a7.8 7.8 0 0 1 0 2.2l2.1 1.9-2.3 4-2.8-.9a7.4 7.4 0 0 1-1.9 1.1l-.8 2.8H9.7l-.8-2.8a7.4 7.4 0 0 1-1.9-1.1l-2.8.9-2.3-4L4 13.6a7.8 7.8 0 0 1 0-2.2L1.9 9.5l2.3-4 2.8.9a7.4 7.4 0 0 1 1.9-1.1z" fill="#FFFFFF" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<circle cx="12" cy="12" r="3.4" fill="#162E4E"/>`
  ),
} as const;

export const LINK_ICONS = {
  island: svg(
    `<polygon points="12,3 21,8.2 12,13.4 3,8.2" fill="#57D145" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<polygon points="3,8.2 12,13.4 12,19 3,13.8" fill="#8A653E" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<polygon points="21,8.2 12,13.4 12,19 21,13.8" fill="#6B4D2E" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>`
  ),
  bridge: svg(
    `<path d="M2 9h20v4H2z" fill="#162E4E"/>` +
    `<path d="M2 13h3v7H2zm17 0h3v7h-3zm-8.5 0h3v7h-3z" fill="#162E4E"/>` +
    `<path d="M5 18a3.2 3.2 0 0 1 5.5 0v-5H5zm8.5 0a3.2 3.2 0 0 1 5.5 0v-5h-5.5z" fill="#162E4E"/>` +
    `<rect x="3.5" y="6" width="17" height="2.8" rx="1.2" fill="#FFD426" stroke="#162E4E" stroke-width="1.6"/>`
  ),
  road: svg(
    `<polygon points="7,3 17,3 21,21 3,21" fill="#355175" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<rect x="11" y="5.5" width="2" height="3.2" rx="0.8" fill="#FFD426"/>` +
    `<rect x="11" y="10.5" width="2" height="3.4" rx="0.8" fill="#FFD426"/>` +
    `<rect x="11" y="15.8" width="2" height="3.2" rx="0.8" fill="#FFD426"/>`
  ),
  rail: svg(
    `<rect x="4" y="6" width="16" height="2.5" rx="1" fill="#162E4E"/>` +
    `<rect x="4" y="11" width="16" height="2.5" rx="1" fill="#162E4E"/>` +
    `<rect x="4" y="16" width="16" height="2.5" rx="1" fill="#162E4E"/>` +
    `<path d="M7.5 3h2.4v18H7.5zM14.1 3h2.4v18h-2.4z" fill="#FFD426" stroke="#162E4E" stroke-width="1.5"/>`
  ),
  maglev: svg(
    `<rect x="2.5" y="15" width="19" height="3.6" rx="1.6" fill="#162E4E"/>` +
    `<path d="M3 13c0-3 2.5-5.5 6.5-5.5h7.2c2.8 0 4.8 1.5 4.8 3.6V13H3z" fill="#FFFFFF" stroke="#162E4E" stroke-width="2" stroke-linejoin="round"/>` +
    `<rect x="6" y="9.4" width="10" height="2.2" rx="1" fill="#2BA8FF"/>`
  ),
  removeLink: svg(
    `<path d="M5.5 5.5l13 13M18.5 5.5l-13 13" stroke="#E6392E" stroke-width="4.2" stroke-linecap="round"/>` +
    `<path d="M5.5 5.5l13 13M18.5 5.5l-13 13" stroke="#162E4E" stroke-width="1.6" stroke-linecap="round"/>`
  ),
} as const;

export const POWER_SPRITES: Partial<Record<PowerId, string>> = {
  axe: svg(
    `<path d="M5.5 21.2l9.2-9.2 2.4 2.4-9.2 9.2a1.7 1.7 0 1 1-2.4-2.4z" fill="#162E4E"/>` +
    `<path d="M12.2 3.2l8.6 8.6-3.4 3.4c-2.6 2.6-6.2-1-8.6-3.4L12.2 3.2z" fill="#E6392E" stroke="#162E4E" stroke-width="2.1" stroke-linejoin="round"/>`
  ),
  blasting: svg(
    `<circle cx="10.5" cy="14" r="7.4" fill="#162E4E"/>` +
    `<circle cx="8" cy="11.8" r="1.8" fill="#FFFFFF"/>` +
    `<path d="M15.8 7.5l2.2-2.2" stroke="#162E4E" stroke-width="2.8" stroke-linecap="round"/>` +
    `<path d="M19 2l.9 2.6L22.5 5l-2.1 1.6.4 2.7-2.3-1.4-2.3 1.4.4-2.7L14.5 5l2.6-.4z" fill="#E6392E" stroke="#162E4E" stroke-width="1.2" stroke-linejoin="round"/>`
  ),
  drain: svg(
    `<path d="M12 2.5C12 2.5 5 10.2 5 14.8a7 7 0 0 0 14 0C19 10.2 12 2.5 12 2.5z" fill="#2BA8FF" stroke="#162E4E" stroke-width="2.2" stroke-linejoin="round"/>` +
    `<rect x="7.5" y="13.2" width="9" height="2.8" rx="1.4" fill="#FFFFFF"/>`
  ),
  move: svg(
    `<path d="M12 2l3.8 4h-2.3v4.5H18V8.2L22 12l-4 3.8v-2.3h-4.5V18h2.3L12 22l-3.8-4h2.3v-4.5H6v2.3L2 12l4-3.8v2.3h4.5V6H8.2z" fill="#162E4E"/>`
  ),
  remodel: svg(
    `<rect x="4" y="3.5" width="14" height="6.8" rx="2" fill="#FFD426" stroke="#162E4E" stroke-width="2"/>` +
    `<path d="M18 6.9h2.2v4.8H11.5v2.8" fill="none" stroke="#162E4E" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<rect x="9.5" y="13.8" width="4" height="7.8" rx="1.6" fill="#162E4E"/>`
  ),
};

export const BRIDGE_SPRITES: Record<BridgeType, string> = {
  timber: svg(
    `<rect x="3" y="15" width="38" height="6" rx="2" fill="#C48A4E" stroke="#162E4E" stroke-width="2.2"/>` +
    `<rect x="7" y="10" width="4" height="17" rx="1" fill="#8A5A2B" stroke="#162E4E" stroke-width="1.8"/>` +
    `<rect x="20" y="10" width="4" height="17" rx="1" fill="#8A5A2B" stroke="#162E4E" stroke-width="1.8"/>` +
    `<rect x="33" y="10" width="4" height="17" rx="1" fill="#8A5A2B" stroke="#162E4E" stroke-width="1.8"/>`,
    '0 0 44 32'
  ),
  stone: svg(
    `<path d="M3 13h38v14h-6a7 7 0 0 0-14 0h-4a7 7 0 0 0-14 0H3z" fill="#D4DBD6" stroke="#162E4E" stroke-width="2.2" stroke-linejoin="round"/>` +
    `<rect x="3" y="10" width="38" height="4" rx="1.5" fill="#FFFFFF" stroke="#162E4E" stroke-width="2"/>`,
    '0 0 44 32'
  ),
  steel: svg(
    `<path d="M3 22h38M7 22l7-11 8 11 8-11 7 11" fill="none" stroke="#162E4E" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<rect x="3" y="19" width="38" height="5" rx="1.5" fill="#5A728A" stroke="#162E4E" stroke-width="2"/>`,
    '0 0 44 32'
  ),
  road: svg(
    `<rect x="3" y="13" width="38" height="8" rx="2" fill="#355175" stroke="#162E4E" stroke-width="2.2"/>` +
    `<rect x="9" y="16" width="5" height="2" rx="1" fill="#FFD426"/>` +
    `<rect x="19" y="16" width="6" height="2" rx="1" fill="#FFD426"/>` +
    `<rect x="30" y="16" width="5" height="2" rx="1" fill="#FFD426"/>`,
    '0 0 44 32'
  ),
  rail: svg(
    `<rect x="3" y="14" width="38" height="6" rx="2" fill="#768BA0" stroke="#162E4E" stroke-width="2.2"/>` +
    `<path d="M9 11v12M16 11v12M23 11v12M30 11v12M36 11v12" stroke="#162E4E" stroke-width="2.4" stroke-linecap="round"/>` +
    `<rect x="3" y="12" width="38" height="2.4" rx="1" fill="#FFD426" stroke="#162E4E" stroke-width="1.2"/>`,
    '0 0 44 32'
  ),
  double: svg(
    `<rect x="3" y="8" width="38" height="6" rx="1.5" fill="#355175" stroke="#162E4E" stroke-width="2"/>` +
    `<rect x="3" y="18" width="38" height="6" rx="1.5" fill="#FFD426" stroke="#162E4E" stroke-width="2"/>` +
    `<path d="M8 14v4M22 14v4M36 14v4" stroke="#162E4E" stroke-width="3"/>`,
    '0 0 44 32'
  ),
};

export const MINIMAP_BEZEL = svg(
  `<circle cx="50" cy="50" r="46" fill="none" stroke="#162E4E" stroke-width="6"/>` +
  `<circle cx="50" cy="50" r="42" fill="none" stroke="#FFFFFF" stroke-width="2"/>`,
  '0 0 100 100'
);

/** Crisp inline solid SVG icon markup (kept as img for API compatibility). */
export const spriteImg = (src: string, size = 20, cls = ''): string =>
  `<img${cls ? ` class="${cls}"` : ''} src="${src}" width="${size}" height="${size}" alt="" draggable="false" aria-hidden="true">`;
