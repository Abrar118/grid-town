import type { BridgeType, GameState, IslandPlan, Way } from '../core/types';
import { ISLAND_RADIUS, ISLAND_SIZES, gameMode, nuclearTools, powerNets, wayCost } from '../core';

/** Tools in the Free build palette's Links group and the nuclear Arcade HUD. */
export type LinkTool = 'bridge' | Way | 'maglev' | 'removeLink';

/** Free keyboard shortcuts for the new tools (X stays Bridge). */
export const TOOL_KEYS = {
  bridge: 'x',
  road: 'o',
  rail: 'l',
  maglev: 'v',
  removeLink: 'c',
  island: 'i',
} as const;

export const LINK_KEY_LIST = [
  TOOL_KEYS.road,
  TOOL_KEYS.rail,
  TOOL_KEYS.maglev,
  TOOL_KEYS.removeLink,
  TOOL_KEYS.island,
] as const;

/** Free build: the size picked for each island plan, kept for the session. */
export const islandSizes: Record<IslandPlan, number> = { ...ISLAND_RADIUS };

/** One size up (1) or down (-1), within the plan's limits. */
export function stepIslandSize(plan: IslandPlan, by: number): void {
  const { min, max } = ISLAND_SIZES[plan];
  islandSizes[plan] = Math.min(max, Math.max(min, islandSizes[plan] + by));
}

/** Sent (bubbling) by the palette's - and + buttons; `detail` is -1 or 1. */
export const ISLAND_STEP_EVENT = 'gt-island-step';

export interface BridgeTypeInfo {
  id: BridgeType;
  label: string;
  desc: string;
  icon: string;
}

export interface IslandPlanInfo {
  id: IslandPlan;
  label: string;
  desc: string;
  icon: string;
}

export interface LinkToolInfo {
  id: LinkTool;
  label: string;
  key: string;
  desc: string;
  icon: string;
}

const s = 'fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"';
const ico = (inner: string, w = 22, h = 22): string =>
  `<svg viewBox="0 0 24 24" width="${w}" height="${h}" ${s} aria-hidden="true">${inner}</svg>`;

/** Inline SVG icons for the 6 bridge types (small, crisp, hand-drawn style). */
export const BRIDGE_TYPES: readonly BridgeTypeInfo[] = [
  {
    id: 'timber',
    label: 'Timber',
    desc: 'Wood planks for walkers.',
    icon: ico(
      '<path d="M2 10h20" stroke="#7a4e26" stroke-width="2.6"/>' +
        '<path d="M4 10v8M9 10v8M15 10v8M20 10v8" stroke="#6a4220"/>' +
        '<path d="M4 13l5-3M20 13l-5-3" stroke="#9c6b39"/>' +
        '<path d="M1 19q3-2 6 0t6 0 6 0 4 0" stroke="#4f9fb8" stroke-width="1.4"/>',
      28,
      24,
    ),
  },
  {
    id: 'stone',
    label: 'Stone',
    desc: 'Stone arch for walkers.',
    icon: ico(
      '<path d="M2 9h20v10h-3a7 7 0 0 0-14 0H2z" fill="#c9beaa" stroke="#6b6355"/>' +
        '<path d="M2 9h20" stroke="#5b5448" stroke-width="2.2"/>' +
        '<path d="M5 12h2M17 12h2M11 10v2" stroke="#857c6c" stroke-width="1.4"/>' +
        '<path d="M1 19.5q3-1.8 6 0t6 0 6 0 4 0" stroke="#4f9fb8" stroke-width="1.4"/>',
      28,
      24,
    ),
  },
  {
    id: 'steel',
    label: 'Steel',
    desc: 'Steel truss for walkers.',
    icon: ico(
      '<path d="M2 16h20" stroke="#4e5e6c" stroke-width="2.4"/>' +
        '<path d="M4 16L8 7l4 9 4-9 4 9" stroke="#607382"/>' +
        '<path d="M7 7h10" stroke="#4e5e6c" stroke-width="2"/>' +
        '<path d="M1 19.5q3-1.8 6 0t6 0 6 0 4 0" stroke="#4f9fb8" stroke-width="1.4"/>',
      28,
      24,
    ),
  },
  {
    id: 'road',
    label: 'Road',
    desc: 'Two lanes for cars.',
    icon: ico(
      '<rect x="2" y="10" width="20" height="6" rx="1" fill="#52565c" stroke="#2c3035"/>' +
        '<path d="M4 13h3M10 13h4M17 13h3" stroke="#f5d76e" stroke-width="1.6"/>' +
        '<path d="M6 10V5h2M18 10V5h-2" stroke="#6b7780"/>' +
        '<circle cx="8.2" cy="5.2" r="1.2" fill="#ffe999" stroke="none"/>' +
        '<circle cx="15.8" cy="5.2" r="1.2" fill="#ffe999" stroke="none"/>' +
        '<path d="M1 19.5q3-1.8 6 0t6 0 6 0 4 0" stroke="#4f9fb8" stroke-width="1.4"/>',
      28,
      24,
    ),
  },
  {
    id: 'rail',
    label: 'Rail',
    desc: 'Girder track for trains.',
    icon: ico(
      '<path d="M2 10h20" stroke="#3b424d" stroke-width="2.4"/>' +
        '<path d="M5 10v5M12 10v5M19 10v5M2 15h20" stroke="#64707c"/>' +
        '<path d="M3 10l4 5 5-5 5 5 4-5" stroke="#7d8a96" stroke-width="1.4"/>' +
        '<path d="M3 7.5h18" stroke="#8a5a30" stroke-width="1.8" stroke-dasharray="2 2"/>' +
        '<path d="M1 19.5q3-1.8 6 0t6 0 6 0 4 0" stroke="#4f9fb8" stroke-width="1.4"/>',
      28,
      24,
    ),
  },
  {
    id: 'double',
    label: 'Double',
    desc: 'Road below, railway above. Both join at each end.',
    icon: ico(
      '<path d="M2 7h20" stroke="#3b424d" stroke-width="2.3"/>' +
        '<path d="M5 7v6M12 7v6M19 7v6" stroke="#6a7682"/>' +
        '<rect x="2" y="13" width="20" height="4.5" rx="0.8" fill="#52565c" stroke="#2c3035"/>' +
        '<path d="M5 15.2h3M11 15.2h2M16 15.2h3" stroke="#f5d76e" stroke-width="1.2"/>' +
        '<path d="M1 19.8q3-1.6 6 0t6 0 6 0 4 0" stroke="#4f9fb8" stroke-width="1.3"/>',
      28,
      24,
    ),
  },
];

/** Inline SVG icons for the 4 Free build island plans. */
export const ISLAND_PLANS: readonly IslandPlanInfo[] = [
  {
    id: 'natural',
    label: 'Natural',
    desc: 'Wild grass, sand and trees.',
    icon: `<svg viewBox="0 0 50 44" width="100%" height="100%" aria-hidden="true">
      <rect width="50" height="44" fill="#7cc4d8"/>
      <polygon points="25,7 42,16 42,30 25,39 8,30 8,16" fill="#e8d49a" stroke="#b79a54" stroke-width="1.2"/>
      <polygon points="25,11 37,18 37,28 25,35 13,28 13,18" fill="#8cc860" stroke="#5f9a3c" stroke-width="1"/>
      <rect x="24" y="19" width="2.4" height="6" fill="#7a5532"/>
      <circle cx="25.2" cy="17" r="5" fill="#3f8f43"/>
      <polygon points="29,27 33,23 37,27" fill="#c9553d"/>
      <rect x="30" y="27" width="6" height="4" fill="#f1e2bd"/>
    </svg>`,
  },
  {
    id: 'power',
    label: 'Power island',
    desc: 'Lagoon and rocky rim for hydro.',
    icon: `<svg viewBox="0 0 50 44" width="100%" height="100%" aria-hidden="true">
      <rect width="50" height="44" fill="#7cc4d8"/>
      <polygon points="25,6 43,16 43,30 25,40 7,30 7,16" fill="#9aa5ae" stroke="#5a6570" stroke-width="1.3"/>
      <polygon points="25,11 38,18 38,28 25,35 12,28 12,18" fill="#d9d1c1" stroke="#8d8578" stroke-width="1"/>
      <polygon points="25,15 33,19.5 33,26.5 25,31 17,26.5 17,19.5" fill="#4aa6c4" stroke="#2d748d" stroke-width="1"/>
      <path d="M26 17l-4 7h4l-2 6 5-7h-4z" fill="#f2c14e" stroke="#8a6212" stroke-width="0.9"/>
    </svg>`,
  },
  {
    id: 'city',
    label: 'City island',
    desc: 'Wide flat island for towers.',
    icon: `<svg viewBox="0 0 50 44" width="100%" height="100%" aria-hidden="true">
      <rect width="50" height="44" fill="#7cc4d8"/>
      <polygon points="25,5 45,15 45,31 25,41 5,31 5,15" fill="#e6cfa2" stroke="#a98a62" stroke-width="1.2"/>
      <polygon points="25,8 41,16 41,29 25,37 9,29 9,16" fill="#a8cb78" stroke="#6f9646" stroke-width="1"/>
      <rect x="16" y="16" width="6" height="12" fill="#dcc29a" stroke="#8a6e48" stroke-width="0.9"/>
      <rect x="23" y="11" width="7" height="18" fill="#f4efe4" stroke="#8a6e48" stroke-width="0.9"/>
      <rect x="31" y="18" width="5" height="10" fill="#9aa5ae" stroke="#4d5863" stroke-width="0.9"/>
      <line x1="25" y1="15" x2="28" y2="15" stroke="#5fe0d2" stroke-width="1.4"/>
      <line x1="25" y1="19" x2="28" y2="19" stroke="#5fe0d2" stroke-width="1.4"/>
    </svg>`,
  },
  {
    id: 'megacity',
    label: 'Megacity',
    desc: 'One giant city on 7 hexes.',
    icon: `<svg viewBox="0 0 50 44" width="100%" height="100%" aria-hidden="true">
      <rect width="50" height="44" fill="#7cc4d8"/>
      <polygon points="25,11 39,19 39,31 25,39 11,31 11,19" fill="#cbb68c" stroke="#7a623c" stroke-width="1.2"/>
      <polygon points="15,28 35,28 32,20 18,20" fill="#dcc29a" stroke="#7a623c" stroke-width="1"/>
      <polygon points="18,20 32,20 29,12 21,12" fill="#f4efe4" stroke="#7a623c" stroke-width="1"/>
      <polygon points="22,12 28,12 25,3" fill="#f2c14e" stroke="#8a6212" stroke-width="1"/>
      <line x1="17" y1="24" x2="33" y2="24" stroke="#5fe0d2" stroke-width="1.4"/>
      <line x1="20" y1="16" x2="30" y2="16" stroke="#5fe0d2" stroke-width="1.3"/>
    </svg>`,
  },
];

/** Link tools shown in Free build (all 5) and Nuclear Arcade (first 4). */
export const LINK_TOOLS: readonly LinkToolInfo[] = [
  {
    id: 'bridge',
    label: 'Bridge',
    key: TOOL_KEYS.bridge.toUpperCase(),
    desc: 'Link two islands across sea. Pick one of 6 bridge types.',
    icon: ico('<path d="M2 8h20M4 8v11M20 8v11M4 17c2-8 14-8 16 0M9 8v4.5M15 8v4.5"/>', 20, 20),
  },
  {
    id: 'road',
    label: 'Road',
    key: TOOL_KEYS.road.toUpperCase(),
    desc: 'Lay roads hex by hex (click or drag). Markets and Exchanges near a road score +1.',
    icon: ico('<path d="M6 20L9 4M18 20L15 4M12 6v2M12 11v2M12 16v2"/>', 20, 20),
  },
  {
    id: 'rail',
    label: 'Railway',
    key: TOOL_KEYS.rail.toUpperCase(),
    desc: 'Lay track hex by hex (click or drag). Rail Stations touching a railway score +2.',
    icon: ico('<path d="M7 20L9 4M17 20L15 4M7 17h10M7.8 13h8.4M8.5 9h7M9 5.5h6"/>', 20, 20),
  },
  {
    id: 'maglev',
    label: 'Maglev',
    key: TOOL_KEYS.maglev.toUpperCase(),
    desc: 'Pick two buildings to run a fast elevated train over land and sea. Links islands too.',
    icon: ico('<path d="M3 15h18M6 15v5M18 15v5"/><path d="M5 12h11c2 0 4-1.2 4-3s-2-3-4-3H7a2 2 0 0 0-2 2z"/><path d="M8 9h8" stroke="#5fe0d2"/>', 20, 20),
  },
  {
    id: 'removeLink',
    label: 'Remove link',
    key: TOOL_KEYS.removeLink.toUpperCase(),
    desc: 'Hover a road, railway, bridge or maglev and click to remove it.',
    icon: ico('<path d="M4 12h6M14 12h6"/><path d="M10 9l4 6M14 9l-4 6" stroke="#b4402f"/>', 20, 20),
  },
];

export const bridgeTypeInfo = (id: BridgeType): BridgeTypeInfo =>
  BRIDGE_TYPES.find((t) => t.id === id) ?? BRIDGE_TYPES[0];

export const islandPlanInfo = (id: IslandPlan): IslandPlanInfo =>
  ISLAND_PLANS.find((p) => p.id === id) ?? ISLAND_PLANS[0];

export const linkToolInfo = (id: LinkTool): LinkToolInfo =>
  LINK_TOOLS.find((t) => t.id === id) ?? LINK_TOOLS[0];

/** Modes where the power read-out and leak countdown should appear (once power exists). */
export const showsPowerHud = (state: GameState): boolean => {
  const mode = gameMode(state);
  return mode === 'free' || mode === 'endless' || (mode === 'arcade' && nuclearTools(state));
};

export interface PowerHudSummary {
  made: number;
  used: number;
  short: boolean;
  reactors: number;
  storage: number;
  leakIn: number | undefined;
  title: string;
}

/** Combined power read-out across all island nets, or null when hidden / no power buildings exist. */
export function powerSummary(state: GameState): PowerHudSummary | null {
  if (!showsPowerHud(state)) return null;
  const nets = powerNets(state);
  let made = 0;
  let used = 0;
  let reactors = 0;
  let storage = 0;
  let short = false;
  for (const n of nets) {
    made += n.made;
    used += n.used;
    reactors += n.reactors;
    storage += n.storage;
    if (n.short) short = true;
  }
  if (made === 0 && used === 0 && reactors === 0) return null;
  const netLines = nets
    .filter((n) => n.made > 0 || n.used > 0 || n.reactors > 0)
    .map((n) => `${n.made} made / ${n.used} used${n.short ? ' (short)' : ''}`);
  const wasteNote = reactors > storage ? ` \u00b7 Reactors ${reactors}/${storage} waste store` : '';
  const leakNote = state.leakIn !== undefined ? ` \u00b7 Leak in ${state.leakIn} turn${state.leakIn === 1 ? '' : 's'}` : '';
  return {
    made,
    used,
    short,
    reactors,
    storage,
    leakIn: state.leakIn,
    title: `Power: ${netLines.join('; ')}${wasteNote}${leakNote}`,
  };
}

/** Label for a tool's coin cost in nuclear Arcade (e.g. "1", "4+"), or empty in Free build. */
export function linkCostLabel(state: GameState, tool: 'road' | 'rail' | 'maglev'): string {
  if (gameMode(state) === 'free') return '';
  if (tool === 'maglev') return '4+';
  return String(wayCost(state));
}

/** True when the HUD should show nuclear transit buttons (Arcade nuclear levels only; Free build has its palette). */
export const arcadeNuclearHud = (state: GameState): boolean =>
  gameMode(state) === 'arcade' && nuclearTools(state);

/** Power bolt icon (inline SVG). */
export const POWER_BOLT = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M13.5 2L5 13h6l-1.5 9L19 10h-6z" fill="currentColor"/></svg>`;

/** Warning triangle icon for reactor leak countdown. */
export const LEAK_WARN_ICON = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3L2.5 20h19z"/><path d="M12 9v5M12 17.2v.2"/></svg>`;
