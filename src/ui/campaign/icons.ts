// Small coloured campaign icons on a 32x32 board, with the same dark outline as ui/relic-icons.ts.
import type { Res, Stance } from '../../campaign/types';
import type { BuildingKind } from '../../core/types';

const INK = '#162E4E';

const svg = (art: string, size: number) =>
  `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true" focusable="false"><g stroke="${INK}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${art}</g></svg>`;

/** A thick coloured stroke with the outline around it. */
const rod = (d: string, color: string, width: number) =>
  `<path d="${d}" fill="none" stroke-width="${width + 3}"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"/>`;

const RES: Record<Res, string> = {
  food: `<path d="M3 20c0-7 6-11 13-11s13 4 13 11v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="#e0a043"/><path d="M9 13.500l3 6M15.500 11.500l3 6M22 13l2.500 5" fill="none" stroke="#fbe0a0" stroke-width="2.500"/>`,
  wood: `<g fill="#a8682f"><rect x="2" y="17" width="23" height="11" rx="4"/><rect x="7" y="5" width="23" height="11" rx="4"/></g><g fill="#efcd93"><ellipse cx="24.500" cy="22.500" rx="4" ry="5.500"/><ellipse cx="11.500" cy="10.500" rx="4" ry="5.500"/></g><path d="M11.500 9v3M24.500 21v3" fill="none" stroke="#a8682f"/>`,
  goods: `<rect x="4" y="7" width="24" height="21" rx="2" fill="#d99a55"/><path d="M4 12h24M4 23h24" fill="none"/><path d="M9 23l14-11" fill="none" stroke-width="3"/><path d="M7 9.500h18" fill="none" stroke="#f6cd94"/>`,
  coins: `<g fill="#f0c04a"><path d="M3 21v5c0 2 4 3.500 8 3.500s8-1.500 8-3.500v-5z"/><ellipse cx="11" cy="21" rx="8" ry="3.500"/><circle cx="20" cy="12" r="9.500"/></g><circle cx="20" cy="12" r="5" fill="none" stroke="#a8761c" stroke-width="1.500"/>`,
  ideas: `<path d="M16 3a9.500 9.500 0 0 0-5.500 17.200c1 .8 1.500 1.800 1.500 2.800h8c0-1 .5-2 1.500-2.800A9.500 9.500 0 0 0 16 3z" fill="#ffd75e"/><rect x="11.500" y="23" width="9" height="6" rx="2" fill="#9aa7ae"/><path d="M11.500 11a5 5 0 0 1 4-4" fill="none" stroke="#fffbe6"/>`,
};

const HOUSE = `<path d="M7 14v14h18V14" fill="#f3dcb0"/><path d="M3 16L16 4l13 12z" fill="#c25a3a"/><rect x="13" y="19" width="6" height="9" fill="#8a5a32"/>`;
const LEAF = `<path d="M27 4C13 4 5 11 6 20c0 3 2 6 5 6 10 2 18-8 16-22z" fill="#6fae46"/><path d="M4 29c4-8 9-13 17-18" fill="none"/>`;
const SWORD = `<path d="M28 4v6L15 23l-6-6L22 4z" fill="#cfd8dd"/><path d="M6 15l11 11" fill="none" stroke-width="5"/><path d="M6 15l11 11" fill="none" stroke="#e8b53a" stroke-width="2"/>${rod('M9 23l-4 4', '#8a5a32', 3)}`;
const CUP = `<path d="M5 12h18v8a9 9 0 0 1-18 0z" fill="#f4ead2"/><path d="M23 14c8 0 6 9-1 8" fill="none"/><path d="M6.500 16h15" fill="none" stroke="#6fae46" stroke-width="2.500"/><path d="M11 3q-3 3 0 6M18 3q-3 3 0 6" fill="none"/>`;
const CANDLE = `<rect x="11" y="14" width="10" height="13" rx="1.500" fill="#fdf3dc"/><path d="M16 2c5 5 4 10 0 10s-5-5 0-10z" fill="#f5a83a"/><path d="M6 27h20l-2 3H8z" fill="#c98a50"/>`;
const HOUSE_PLUS = `<circle cx="16" cy="16" r="13" fill="#3f9c8f"/><path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="#fdf9ee"/>`;

const JOB: Record<BuildingKind | 'soldier' | 'envoy' | 'sailor' | 'idle', string> = {
  cottage: HOUSE,
  tenement: `<rect x="6" y="7" width="20" height="22" fill="#e4b98a"/><path d="M4 7h24V3H4z" fill="#a8502f"/><g fill="#7fc4dc"><rect x="10" y="11" width="4" height="4"/><rect x="18" y="11" width="4" height="4"/><rect x="10" y="19" width="4" height="4"/><rect x="18" y="19" width="4" height="4"/></g>`,
  farm: `${rod('M16 29V10', '#c99a2e', 2)}<g fill="#f0c04a"><path d="M16 3q5 4 0 9-5-5 0-9z"/><path d="M15 17q-9 1-9-8 8 0 9 8zM17 17q9 1 9-8-8 0-9 8zM15 25q-9 1-9-8 8 0 9 8zM17 25q9 1 9-8-8 0-9 8z"/></g>`,
  fishinghut: `<path d="M3 16c5-10 16-10 20 0-4 10-15 10-20 0z" fill="#6fb3d6"/><path d="M22 16l8-8v16z" fill="#4f8fb8"/><circle cx="9" cy="14" r="1.500" fill="${INK}" stroke="none"/><path d="M14 11q3 5 0 10" fill="none"/>`,
  pasture: `<path d="M10 24v5M20 24v5" fill="none" stroke-width="3"/><path d="M9 10c3-4 7-4 9-1 4-3 10 0 9 5 4 3 2 10-3 9-2 4-8 4-10 1-4 3-10 0-9-4-3-3-1-9 4-10z" fill="#fdf9ee"/><ellipse cx="8" cy="15" rx="5" ry="6" fill="#6a5044"/><circle cx="6.500" cy="14" r="1" fill="#fff" stroke="none"/>`,
  granary: `<path d="M12 9c-6 5-8 9-8 14 0 5 4 6 12 6s12-1 12-6c0-5-2-9-8-14z" fill="#e0bd7e"/><path d="M12 9L9 3q7 3 14 0l-3 6z" fill="#e0bd7e"/><path d="M11 9.500h10" fill="none" stroke="#a8502f" stroke-width="3"/><path d="M16 26v-9M16 20l-4-3M16 20l4-3M16 24l-4-3M16 24l4-3" fill="none"/>`,
  windmill: `<path d="M11 29l2-15h6l2 15z" fill="#e4cfa4"/><path d="M16 13L4 7l3-5zM16 13l6-12 5 3zM16 13l12 6-3 5zM16 13l-6 12-5-3z" fill="#fdf9ee"/><circle cx="16" cy="13" r="2.500" fill="#a8502f"/>`,
  workshop: `<path d="M3 12L22 7v13l-3-2-2 3-3-3-2 3-3-3-2 3-4-2z" fill="#cfd8dd"/><path d="M21 5h6a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4h-6z" fill="#b0703c"/><path d="M24.500 10h2.500v5h-2.500z" fill="#f3dcb0"/>`,
  quarry: `${rod('M7 27L21 11', '#b0703c', 3)}<path d="M8 6c8-5 17-1 20 9l-5-3-9-6z" fill="#b9c4c8"/>`,
  potter: `<path d="M11 4h10v5c6 3 8 7 7 12-1 6-5 8-12 8S5 27 4 21c-1-5 1-9 7-12z" fill="#c9653c"/><path d="M9 4h14" fill="none" stroke-width="3"/><path d="M5 18q5.500 4 11 0t11 0" fill="none" stroke="#f6cd94"/>`,
  smithy: `<path d="M2 9h8V7h19v6c-6 0-8 2-8 6h-9c0-4-3-7-10-7z" fill="#8f9ba3"/><path d="M12 19h9l3 6v3H8v-3z" fill="#5f6a73"/><path d="M13 10h13" fill="none" stroke="#dbe2e6"/>`,
  factory: `<circle cx="9" cy="5" r="3" fill="#cfd4d6"/><circle cx="16" cy="4" r="2.500" fill="#cfd4d6"/><path d="M6 12h6v7l8-6v6l8-6v16H3l3-15z" fill="#b9573f"/><g fill="#ffd75e"><rect x="9" y="22" width="4" height="4"/><rect x="18" y="22" width="4" height="4"/></g>`,
  market: `<path d="M16 4v23M5 8h22" fill="none" stroke-width="2.500"/><path d="M10 28h12" fill="none" stroke-width="3.500"/><path d="M6 9l-4 9M6 9l4 9M26 9l-4 9M26 9l4 9" fill="none" stroke-width="1.500"/><path d="M1 18h10q-1 5-5 5t-5-5zM21 18h10q-1 5-5 5t-5-5z" fill="#f0c04a"/>`,
  teahouse: CUP,
  inn: `<path d="M6 10h16v19H6z" fill="#f0b232"/><path d="M22 14h4a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-4" fill="none" stroke-width="2.500"/><path d="M11 15v9M17 15v9" fill="none" stroke="#fbe0a0"/><path d="M5 11c-3-4 2-8 5-6 1-4 8-4 9 0 4-2 8 3 4 6z" fill="#fdf9ee"/>`,
  harbor: `<path d="M16 10v18M4 19c1 7 6 10 12 10s11-3 12-10M2 21l2-3 4 2M30 21l-2-3-4 2M9 13h14" fill="none" stroke-width="5"/><path d="M16 10v18M4 19c1 7 6 10 12 10s11-3 12-10M9 13h14" fill="none" stroke="#8fb8c8" stroke-width="2"/><circle cx="16" cy="6" r="3.500" fill="#f0c04a"/>`,
  railstation: `<path d="M5 8h10v7h12v10H5z" fill="#3f7f8c"/><path d="M3 5h14v4H3zM19 15V8h6v4h-3v3" fill="#c25a3a"/><g fill="#f0c04a"><circle cx="9" cy="25" r="4"/><circle cx="23" cy="25" r="4"/></g>`,
  shrine: CANDLE,
  chapel: CANDLE,
  school: `<path d="M16 8C12 4 6 4 2 6v20c4-2 10-2 14 2 4-4 10-4 14-2V6c-4-2-10-2-14 2z" fill="#fdf3dc"/><path d="M16 8v20" fill="none"/><path d="M6 12h6M6 17h6M20 12h6M20 17h6" fill="none" stroke="#3f7f8c"/>`,
  solar: `<path d="M16 1v4M16 27v4M1 16h4M27 16h4M5.500 5.500l3 3M23.500 23.500l3 3M26.500 5.500l-3 3M8.500 23.500l-3 3" fill="none" stroke="#c98a1c" stroke-width="2.500"/><circle cx="16" cy="16" r="8.500" fill="#ffd75e"/>`,
  watchtower: `<path d="M10 29l2-17h8l2 17z" fill="#b0703c"/><path d="M7 12h18v-3H7z" fill="#e4cfa4"/><path d="M6 9l10-7 10 7z" fill="#c25a3a"/><path d="M11.500 18h9M11 24h10" fill="none"/>`,
  castle: `<path d="M4 29V6h5v4h4V6h6v4h4V6h5v23z" fill="#b9c4c8"/><path d="M12 29v-7a4 4 0 0 1 8 0v7z" fill="#7a4a26"/><path d="M8 16h3M21 16h3" fill="none"/>`,
  lighthouse: `<path d="M3 6l6 3M3 15l6-3M29 6l-6 3M29 15l-6-3" fill="none" stroke="#e8a92c" stroke-width="2.500"/><path d="M10 29l2-17h8l2 17z" fill="#fdf9ee"/><path d="M11.400 18h9.200l.7 6H10.700z" fill="#c25a3a"/><rect x="12" y="7" width="8" height="6" fill="#ffd75e"/><path d="M10 7l6-5 6 5z" fill="#c25a3a"/>`,
  garden: LEAF,
  well: LEAF,
  park: LEAF,
  hospital: HOUSE_PLUS,
  coalplant: `<circle cx="9" cy="5" r="3" fill="#cfd4d6"/><circle cx="20" cy="4" r="2.500" fill="#cfd4d6"/><path d="M6 19V9h5v10M17 19V8h5v11" fill="#8c949c"/><path d="M4 19h24v10H4z" fill="#b9573f"/><g fill="#ffd75e"><rect x="8" y="22" width="4" height="4"/><rect x="20" y="22" width="4" height="4"/></g>`,
  hydro: `<path d="M3 10h26v19H3z" fill="#d8cfc0"/><path d="M7 10v19M13 10v19M19 10v19M25 10v19" fill="none" stroke="#6fb3d6" stroke-width="3"/><path d="M3 10q13-6 26 0" fill="none" stroke="#f4efe4" stroke-width="3"/><path d="M3 26q6 4 13 0t13 0v3H3z" fill="#6fb3d6"/>`,
  reactor: `<path d="M7 29V15a9 9 0 0 1 18 0v14z" fill="#f4efe4"/><path d="M7 17h18" fill="none" stroke="#f2c14e" stroke-width="3"/><path d="M3 29h26" fill="none" stroke-width="3"/><circle cx="16" cy="12" r="3" fill="#5fe0d2"/><rect x="13" y="21" width="6" height="8" fill="#9aa5ae"/>`,
  caskyard: `<rect x="3" y="23" width="26" height="6" rx="1.500" fill="#9aa5ae"/><g fill="#d8cfc0"><rect x="5" y="9" width="6" height="14" rx="2"/><rect x="13" y="9" width="6" height="14" rx="2"/><rect x="21" y="9" width="6" height="14" rx="2"/></g><path d="M5 14h6M13 14h6M21 14h6M5 19h6M13 19h6M21 19h6" fill="none" stroke="#f5c12e" stroke-width="2.500"/>`,
  vault: `<path d="M3 29C3 14 9 6 16 6s13 8 13 23z" fill="#9aa5ae"/><circle cx="16" cy="21" r="7" fill="#cfd8dd"/><path d="M16 14v14M9 21h14" fill="none" stroke="#3b424d" stroke-width="2"/>`,
  isotopelab: `<rect x="4" y="16" width="24" height="13" rx="2" fill="#f4efe4"/><path d="M9 16a7 7 0 0 1 14 0z" fill="#9fdce6"/><path d="M5 20h22" fill="none" stroke="#5fe0d2" stroke-width="2.500"/><circle cx="16" cy="24" r="2.500" fill="#5fe0d2"/>`,
  shelter: `<path d="M3 28C3 16 9 11 16 11s13 5 13 17z" fill="#6fae46"/><path d="M10 28v-8a6 6 0 0 1 12 0v8z" fill="#9aa5ae"/><path d="M16 20v8M11 24h10" fill="none" stroke="#3b424d" stroke-width="2"/><circle cx="16" cy="8" r="2" fill="#f5c12e"/>`,
  habspire: `<path d="M12 29V9h8v20M7 29V15h18v14" fill="#dcc29a"/><path d="M14 9V4h4v5" fill="#f2c14e"/><g fill="#5fe0d2" stroke="none"><rect x="10" y="18" width="3" height="2"/><rect x="19" y="18" width="3" height="2"/><rect x="10" y="22" width="3" height="2"/><rect x="19" y="22" width="3" height="2"/><rect x="14.500" y="12" width="3" height="2"/></g>`,
  exchange: `<rect x="5" y="10" width="9" height="19" rx="1" fill="#3b424d"/><rect x="18" y="6" width="9" height="23" rx="1" fill="#5b6675"/><path d="M5 14h9M18 11h9M18 17h9" fill="none" stroke="#f2c14e" stroke-width="2"/><path d="M8 19h3M8 24h3M21 22h3" fill="none" stroke="#9fdce6" stroke-width="2"/>`,
  skyfarm: `<path d="M16 4v25" fill="none" stroke="#9aa5ae" stroke-width="3"/><g fill="#6fae46"><rect x="5" y="22" width="22" height="5" rx="2"/><rect x="7" y="14" width="18" height="5" rx="2"/><rect x="9" y="6" width="14" height="5" rx="2"/></g><path d="M6 23h20M8 15h16M10 7h12" fill="none" stroke="#f2c14e" stroke-width="1.500"/>`,
  maglevhub: `<path d="M3 20h26v4H3z" fill="#f4efe4"/><path d="M3 22h26" fill="none" stroke="#5fe0d2" stroke-width="2"/><path d="M6 20V13a10 10 0 0 1 20 0v7z" fill="#9fdce6"/><path d="M10 24v5M22 24v5" fill="none" stroke-width="3"/>`,
  megacity: `<path d="M3 29L7 19h18l4 10z" fill="#dcc29a"/><path d="M8 19l3-8h10l3 8z" fill="#e8cfa8"/><path d="M13 11l3-8 3 8z" fill="#f2c14e"/><path d="M6 24h20M10 15h12" fill="none" stroke="#5fe0d2" stroke-width="2"/>`,
  soldier: SWORD,
  envoy: `<rect x="3" y="7" width="26" height="19" rx="2" fill="#fdf3dc"/><path d="M3 9l13 10L29 9" fill="none"/><circle cx="16" cy="19" r="4.500" fill="#c2402f"/>`,
  sailor: `<path d="M16 1v30M1 16h30M5.500 5.500l21 21M26.500 5.500l-21 21" fill="none" stroke-width="3"/><circle cx="16" cy="16" r="9" fill="none" stroke-width="6"/><circle cx="16" cy="16" r="9" fill="none" stroke="#c98a50" stroke-width="2.500"/><circle cx="16" cy="16" r="3" fill="#e8b53a"/>`,
  idle: `<path d="M14 6a12 12 0 1 0 12 14c-9 3-15-5-12-14z" fill="#f2d27a"/><path d="M20 4h8l-8 8h8" fill="none" stroke-width="2.500"/>`,
};

const STANCE: Record<Stance, string> = {
  charge: `<path d="M2 12h9M1 19h7M4 26h9" fill="none" stroke="#c2402f" stroke-width="2.500"/>${rod('M10 24L23 11', '#b0703c', 3)}<path d="M30 3l-3 13-4-5-7-4z" fill="#cfd8dd"/>`,
  shields: `<g fill="#3f7f8c"><circle cx="8.500" cy="14" r="7.500"/><circle cx="23.500" cy="14" r="7.500"/><circle cx="16" cy="19" r="9.500"/></g><circle cx="16" cy="19" r="3.500" fill="#f0c04a"/>`,
  archers: `${rod('M8 3c13 2 21 10 21 21', '#b0703c', 3)}<path d="M8 3l21 21" fill="none" stroke-width="1.500"/><path d="M5 27L23 9" fill="none" stroke-width="2.500"/><path d="M28 4l-3 9-6-6z" fill="#cfd8dd"/><path d="M9 23H3l-1 4 3 3 4-1z" fill="#c2402f"/>`,
};

export type UiIcon =
  | 'joy' | 'people' | 'home' | 'sword' | 'guard' | 'ship' | 'warship' | 'turn' | 'age' | 'beacon' | 'gift' | 'handshake' | 'news' | 'power';

const HULL = `<path d="M2 22h28l-5 7H8z" fill="#8a5a32"/>`;

const UI: Record<UiIcon, string> = {
  joy: `<circle cx="16" cy="16" r="13" fill="#ffd75e"/><path d="M9.500 13q2-3 4 0M18.500 13q2-3 4 0" fill="none"/><path d="M9 19h14q-2 6-7 6t-7-6z" fill="#a8432e"/>`,
  people: `<circle cx="22" cy="10" r="5.500" fill="#c98a5c"/><path d="M15 28c0-15 15-15 15 0z" fill="#c25a3a"/><circle cx="11" cy="11" r="6.500" fill="#f0c9a0"/><path d="M2 29c0-16 18-16 18 0z" fill="#3f9c8f"/>`,
  home: HOUSE,
  sword: SWORD,
  guard: `<path d="M16 2l12 4v9c0 8-5 12-12 15C9 27 4 23 4 15V6z" fill="#3f7f8c"/><path d="M16 7v18M9 13h14" fill="none" stroke="#f0c04a" stroke-width="3.500"/>`,
  ship: `<path d="M15 2v20" fill="none"/><path d="M15 3c10 3 13 9 12 16H15z" fill="#fdf3dc"/><path d="M13 7L4 19h9z" fill="#f3dcb0"/>${HULL}`,
  warship: `<path d="M16 2v20" fill="none"/><path d="M16 2h9l-3 3 3 3h-9z" fill="#f0c04a"/><path d="M6 9q10-3 20 0l-1 10q-9-3-18 0z" fill="#c2402f"/>${HULL}<g fill="#f0c04a" stroke-width="1.500"><circle cx="9" cy="23" r="3"/><circle cx="16" cy="23" r="3"/><circle cx="23" cy="23" r="3"/></g>`,
  turn: `<path d="M8 4h16c0 7-5 9-5 12s5 5 5 12H8c0-7 5-9 5-12s-5-5-5-12z" fill="#cfe6ec"/><path d="M11 9h10l-5 6zM10 27q1-6 6-6t6 6z" fill="#e8b53a" stroke-width="1"/><path d="M6 3.500h20M6 28.500h20" fill="none" stroke-width="3.500"/>`,
  age: `<path d="M3 11L16 2l13 9z" fill="#f0c04a"/><g fill="#f3ead6"><path d="M6 11h5v14H6zM13.500 11h5v14h-5zM21 11h5v14h-5z"/><path d="M3 25h26v5H3z"/></g>`,
  beacon: `<path d="M16 1c7 6 6 13 0 13S9 7 16 1z" fill="#f5882a"/><path d="M16 7c3 3 3 7 0 7s-3-4 0-7z" fill="#ffd75e" stroke="none"/><path d="M9 14h14l-2 4H11z" fill="#8a5a32"/><path d="M11 18l-3 12h16l-3-12z" fill="#b9c4c8"/><path d="M10 24h12" fill="none"/>`,
  gift: `<path d="M5 15h22v14H5z" fill="#c2402f"/><path d="M3 9h26v6H3z" fill="#d9573f"/><path d="M16 9v20" fill="none" stroke="#ffd75e" stroke-width="4"/><path d="M16 9C9 9 6 2 11 3c3 .5 5 3 5 6 0-3 2-5.500 5-6 5-1 2 6-5 6z" fill="#ffd75e"/>`,
  handshake: `<path d="M1 9h7v13H1z" fill="#3f9c8f"/><path d="M24 9h7v13h-7z" fill="#c25a3a"/><path d="M8 11l6-2 4 1 6 2v9l-6 5q-2 1-4-1l-6-5z" fill="#f0c9a0"/><path d="M17 10l-5 5q1 3 4 2l3-3 5 5M15 22l3 3M18 19l3 3" fill="none"/>`,
  news: `<path d="M7 5h19v19a4 4 0 0 1-4 4H9z" fill="#fdf3dc"/><path d="M3 24h15a4 4 0 0 0 4 4H7a4 4 0 0 1-4-4z" fill="#d9b978"/><rect x="4" y="2.500" width="23" height="5" rx="2.500" fill="#d9b978"/><path d="M12 12h10M12 16h10M12 20h7" fill="none"/>`,
  power: `<path d="M19 2L6 18h9l-2 12 13-16h-9z" fill="#ffd75e"/>`,
};

export const resIcon = (res: Res, size = 18): string => svg(RES[res], size);
export const jobIcon = (kind: BuildingKind | 'soldier' | 'envoy' | 'sailor' | 'idle', size = 18): string => svg(JOB[kind], size);
export const stanceIcon = (stance: Stance, size = 18): string => svg(STANCE[stance], size);
export const uiIcon = (name: UiIcon, size = 18): string => svg(UI[name], size);

const SKINS = ['#f6d3b3', '#e9b88f', '#cf9568', '#a96f4b', '#7d4f36'];
const HAIRS = ['#2b2023', '#5a3825', '#a14f26', '#d9a648', '#9d9791', '#e8e2d6'];
const SHIRTS = ['#c25a3a', '#3f9c8f', '#e0a52e', '#5b9a3c', '#7a5bb5', '#3f6f9c'];
/** [behind the head, over the head]; each takes the hair colour. */
const STYLES: [string, string][] = [
  ['', 'M7 14C6 6 11 3 16 3s10 3 9 11c-3-2-4-4-5-6-3 4-8 5-13 6z'], // swept
  ['M6 24C4 8 9 3 16 3s12 5 10 21z', 'M8 13c1-6 4-8 8-8s7 2 8 8c-4-1-7-2-8-5-2 3-4 4-8 5z'], // long
  ['M16 1a4.500 4.500 0 1 1-.100 0z', 'M7 13c0-6 4-8 9-8s9 2 9 8c-5-4-13-4-18 0z'], // bun
  ['', 'M7 15c-3-2-2-6 1-6-1-4 4-6 6-4 1-3 6-3 7 0 3-1 6 2 4 5 3 1 2 5 0 5-1-4-4-6-9-6s-8 2-9 6z'], // curls
  ['', 'M8 13c0-6 4-8 8-8s8 2 8 8c-3-3-13-3-16 0z'], // cropped
  ['M8 13l-4 14h5zM24 13l4 14h-5z', 'M7 15C6 7 10 4 16 4s10 3 9 11l-3-6c-4 2-8 2-12 0z'], // tails
];

/** A tiny villager face; the same number always gives the same face. */
export function faceIcon(look: number, size = 18): string {
  let h = Math.imul((look | 0) ^ 0x5bd1e995, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = (h ^ (h >>> 13)) >>> 0;
  const skin = SKINS[h % SKINS.length];
  const hair = HAIRS[(h >>> 4) % HAIRS.length];
  const [back, front] = STYLES[(h >>> 9) % STYLES.length];
  const shirt = SHIRTS[(h >>> 14) % SHIRTS.length];
  return svg(
    (back ? `<path d="${back}" fill="${hair}"/>` : '') +
      `<path d="M4 31c1-10 23-10 24 0z" fill="${shirt}"/>` +
      `<circle cx="16" cy="15" r="9.500" fill="${skin}"/>` +
      `<path d="${front}" fill="${hair}"/>` +
      `<g fill="${INK}" stroke="none"><circle cx="12.500" cy="16" r="1.500"/><circle cx="19.500" cy="16" r="1.500"/></g>` +
      `<path d="M13 20q3 2.500 6 0" fill="none" stroke-width="1.500"/>`,
    size,
  );
}
