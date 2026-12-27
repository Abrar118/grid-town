// Bespoke flat SVG island scenes, plate edges and temper glyphs for the rival poster cards.
// Flat fills only, no gradients, no SVG ids (so multiple renders can never collide).
import type { LeaderId } from '../../campaign/types';

export type RivalId = Exclude<LeaderId, 'you'>;
export type TemperKey = 'war' | 'trade' | 'learn';

const INK = '#162E4E';

/** Deep name-plate colors (WCAG AA >= 4.5:1 with #FFFAF0 text and tinted subtitles). */
export const RIVAL_PLATE: Record<RivalId, { bg: string; edge: string; sub: string; pip: string; track: string }> = {
  maren: { bg: '#7D4F08', edge: '#4E2F03', sub: '#FFE4A3', pip: '#FFD426', track: '#543304' },
  brakk: { bg: '#8E2A1E', edge: '#54160F', sub: '#FFD4C2', pip: '#FF9248', track: '#5A1912' },
  suri: { bg: '#2E5E1C', edge: '#1A390E', sub: '#D8F2C2', pip: '#8FE062', track: '#1E4011' },
  olin: { bg: '#4E337F', edge: '#2C1B4C', sub: '#E6D8FF', pip: '#FFE066', track: '#311E54' },
};

const svg = (vb: string, body: string, extra = ''): string =>
  `<svg viewBox="${vb}" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"${extra}>${body}</svg>`;

function gull(x: number, y: number, s = 1): string {
  return `<path d="M ${x - 8 * s} ${y + 2 * s} Q ${x - 3 * s} ${y - 4 * s} ${x} ${y} Q ${x + 3 * s} ${y - 4 * s} ${x + 8 * s} ${y + 2 * s}" fill="none" stroke="${INK}" stroke-width="${(1.8 * s).toFixed(1)}" stroke-linecap="round"/>`;
}

function ship(x: number, y: number, s: number, stripe: string, flip = false): string {
  const dir = flip ? -1 : 1;
  return (
    `<g transform="translate(${x} ${y}) scale(${dir * s} ${s})">` +
    // Mast and yardarm
    `<rect x="-1.6" y="-44" width="3.2" height="44" fill="#4E2D1A" stroke="${INK}" stroke-width="1.4"/>` +
    `<polygon points="-1,-44 13,-40 -1,-36" fill="${stripe}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>` +
    // Striped billowing sail
    `<path d="M -2 -34 Q 16 -24 14 -10 L -2 -10 Z" fill="#FDF3DD" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<path d="M -2 -26 Q 11 -21 12 -16 L -2 -16 Z" fill="${stripe}"/>` +
    `<path d="M -5 -30 Q -15 -22 -14 -11 L -5 -11 Z" fill="#FDF3DD" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>` +
    // Hull
    `<path d="M -18 -9 L 20 -9 L 15 2 L -13 2 Z" fill="#6D3F22" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>` +
    `<path d="M -16 -5 L 18 -5" stroke="#D9A62E" stroke-width="1.6"/>` +
    `</g>`
  );
}

function marenScene(): string {
  // Far layer: golden-hour sky bands, low sun, distant island headland, gulls
  const far =
    `<g class="gt-rs-far">` +
    `<rect x="-14" y="0" width="228" height="40" fill="#E8943E"/>` +
    `<rect x="-14" y="38" width="228" height="34" fill="#F5BC62"/>` +
    `<rect x="-14" y="70" width="228" height="34" fill="#FCE29C"/>` +
    `<circle cx="158" cy="54" r="32" fill="#FDECB2"/>` +
    `<circle cx="158" cy="54" r="22" fill="#FFF7D8"/>` +
    // Distant headland silhouettes with a tiny harbour tower
    `<path d="M -16 100 L 12 78 L 40 84 L 68 72 L 96 88 L 124 96 L 146 92 L 168 80 L 192 86 L 216 100 Z" fill="#B27044"/>` +
    `<rect x="17" y="66" width="5" height="14" fill="#FDF3DD" stroke="${INK}" stroke-width="1"/>` +
    `<polygon points="15,66 19.5,60 24,66" fill="#C84B32" stroke="${INK}" stroke-width="1"/>` +
    `<path d="M -16 102 L 22 90 L 54 96 L 80 88 L 110 102 Z" fill="#8C5335"/>` +
    gull(36, 26, 1.05) + gull(58, 38, 0.82) + gull(132, 24, 0.92) +
    `</g>`;
  // Mid layer: layered harbour water bands and striped trade ships
  const mid =
    `<g class="gt-rs-mid">` +
    `<rect x="-14" y="98" width="228" height="28" fill="#2A7FA3"/>` +
    `<rect x="-14" y="124" width="228" height="28" fill="#1F6286"/>` +
    `<rect x="-14" y="150" width="228" height="40" fill="#174967"/>` +
    // Crisp flat sun shimmer bars on the water
    `<rect x="136" y="103" width="40" height="3" rx="1.5" fill="#FDE8A2"/>` +
    `<rect x="142" y="111" width="28" height="3" rx="1.5" fill="#FDE8A2"/>` +
    `<rect x="148" y="119" width="16" height="2.5" rx="1.2" fill="#F6BE65"/>` +
    // Trade ships framed clearly on left and right
    ship(28, 108, 0.96, '#C84B32') +
    ship(176, 114, 0.78, '#D98E20', true) +
    // Small wave highlights
    `<path d="M 10 132 h 22 M 66 138 h 18 M 114 142 h 26 M 156 146 h 24" stroke="#6DB3CF" stroke-width="2.2" stroke-linecap="round"/>` +
    `</g>`;
  // Near layer: stone quay edges, stacked crates and mooring bollard
  const near =
    `<g class="gt-rs-near">` +
    // Left quay pier with crates
    `<polygon points="-4,144 46,144 52,184 -4,184" fill="#C9B390" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` +
    `<polygon points="-4,156 48,156 52,184 -4,184" fill="#9D8362"/>` +
    `<line x1="2" y1="156" x2="46" y2="156" stroke="${INK}" stroke-width="1.6"/>` +
    `<rect x="3" y="130" width="18" height="16" fill="#C98D3B" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>` +
    `<line x1="3" y1="130" x2="21" y2="146" stroke="#8C591A" stroke-width="1.6"/>` +
    `<rect x="22" y="134" width="15" height="12" fill="#B5742B" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>` +
    `<rect x="8" y="118" width="14" height="13" fill="#D9A34E" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>` +
    // Right bollard and crate
    `<polygon points="160,148 206,148 206,184 154,184" fill="#C9B390" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` +
    `<polygon points="158,160 206,160 206,184 154,184" fill="#9D8362"/>` +
    `<rect x="178" y="133" width="19" height="16" fill="#C98D3B" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>` +
    `<line x1="178" y1="149" x2="197" y2="133" stroke="#8C591A" stroke-width="1.6"/>` +
    `<path d="M 164 148 v -10 c 0 -3 8 -3 8 0 v 10 Z" fill="#465261" stroke="${INK}" stroke-width="1.6"/>` +
    `<rect x="162" y="136" width="12" height="3.5" rx="1.5" fill="#465261" stroke="${INK}" stroke-width="1.4"/>` +
    `</g>`;
  return svg('0 0 200 180', far + mid + near, ' preserveAspectRatio="xMidYMax slice"');
}

function brazier(x: number, y: number): string {
  return (
    `<g transform="translate(${x} ${y})">` +
    // Flat layered flames
    `<path d="M -9 0 Q -12 -14 -3 -20 Q -4 -10 1 -26 Q 9 -18 8 -10 Q 13 -13 10 0 Z" fill="#F25C24" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<path d="M -4 0 Q -6 -10 0 -17 Q 6 -10 4 0 Z" fill="#FFD426"/>` +
    // Iron bowl and legs
    `<path d="M -12 0 L 12 0 L 8 9 L -8 9 Z" fill="#3D424A" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>` +
    `<line x1="-6" y1="9" x2="-9" y2="26" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>` +
    `<line x1="6" y1="9" x2="9" y2="26" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>` +
    `<line x1="0" y1="9" x2="0" y2="24" stroke="#4D545E" stroke-width="2.4"/>` +
    `</g>`
  );
}

function banner(x: number, y: number, h: number, color: string, sway = 1): string {
  return (
    `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - h}" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>` +
    `<path d="M ${x} ${y - h + 2} L ${x + 16 * sway} ${y - h + 6} L ${x + 12 * sway} ${y - h + 11} L ${x + 17 * sway} ${y - h + 16} L ${x} ${y - h + 18} Z" fill="${color}" stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"/>`
  );
}

function brakkScene(): string {
  // Far layer: dark red dusk sky, low blood-orange sun, ash cloud bands
  const far =
    `<g class="gt-rs-far">` +
    `<rect x="-14" y="0" width="228" height="38" fill="#461B2E"/>` +
    `<rect x="-14" y="36" width="228" height="34" fill="#77252B"/>` +
    `<rect x="-14" y="68" width="228" height="44" fill="#AE392C"/>` +
    `<circle cx="48" cy="70" r="26" fill="#E36932"/>` +
    `<circle cx="48" cy="70" r="18" fill="#F29443"/>` +
    // Smoke/ash clouds
    `<path d="M -12 34 Q 10 26 28 32 Q 44 26 62 36 Q 36 42 -12 40 Z" fill="#371625"/>` +
    `<path d="M 122 26 Q 144 16 170 24 Q 192 20 214 30 L 214 36 Q 170 40 122 32 Z" fill="#371625"/>` +
    // Distant jagged crags
    `<polygon points="-14,126 12,86 30,98 54,66 78,96 98,78 122,102 146,58 172,88 192,70 216,126" fill="#5D2126"/>` +
    `</g>`;
  // Mid layer: steeper basalt crags, timber palisade fort, war banners
  const mid =
    `<g class="gt-rs-mid">` +
    `<polygon points="-14,182 -4,108 26,88 46,104 72,92 104,114 134,94 156,76 184,96 216,112 216,182" fill="#3B1B22" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>` +
    // Palisade fort perched higher on the right ridge so it clears the figure
    `<g transform="translate(168 64)">` +
    `<path d="M -24 18 L -24 0 L -20 -5 L -16 0 L -16 -6 L -12 0 L -12 -5 L -8 0 L -8 -6 L -4 0 L -4 -5 L 0 0 L 0 -6 L 4 0 L 4 -5 L 8 0 L 8 -6 L 12 0 L 12 -5 L 16 0 L 16 -6 L 20 0 L 20 18 Z" fill="#5B2B1E" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<rect x="-5" y="-14" width="12" height="18" fill="#4A2118" stroke="${INK}" stroke-width="1.4"/>` +
    `<polygon points="-8,-14 1,-23 10,-14" fill="#2A1318" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>` +
    `</g>` +
    // Left ridge palisade tower
    `<g transform="translate(22 76)">` +
    `<rect x="-7" y="-16" width="14" height="24" fill="#52261C" stroke="${INK}" stroke-width="1.4"/>` +
    `<polygon points="-10,-16 0,-25 10,-16" fill="#2A1318" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>` +
    `</g>` +
    // War banners
    banner(13, 86, 36, '#D63829', 1) +
    banner(186, 80, 34, '#E0A52E', -1) +
    banner(148, 66, 22, '#D63829', 1) +
    `</g>`;
  // Near layer: jagged foreground rock ledges and flaming iron braziers
  const near =
    `<g class="gt-rs-near">` +
    `<polygon points="-4,184 -4,136 18,130 38,146 54,184" fill="#26131A" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` +
    `<polygon points="148,184 162,146 184,128 206,136 206,184" fill="#26131A" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` +
    brazier(16, 118) +
    brazier(184, 116) +
    // Floating embers
    `<rect x="26" y="76" width="3" height="3" transform="rotate(20 26 76)" fill="#FFD426"/>` +
    `<rect x="174" y="70" width="2.8" height="2.8" transform="rotate(40 174 70)" fill="#FF8C42"/>` +
    `<rect x="12" y="54" width="2.6" height="2.6" fill="#FF8C42"/>` +
    `</g>`;
  return svg('0 0 200 180', far + mid + near, ' preserveAspectRatio="xMidYMax slice"');
}

function hut(x: number, y: number, s = 1): string {
  return (
    `<g transform="translate(${x} ${y}) scale(${s})">` +
    `<rect x="-10" y="-10" width="20" height="12" fill="#F4EAD2" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>` +
    `<rect x="-2.5" y="-6" width="5" height="8" rx="2" fill="#6F4726" stroke="${INK}" stroke-width="1.2"/>` +
    `<path d="M -14 -8 Q 0 -24 14 -8 Z" fill="#D5A64E" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>` +
    `<path d="M -9 -11 Q 0 -17 9 -11" fill="none" stroke="#9F7028" stroke-width="1.4" stroke-linecap="round"/>` +
    `</g>`
  );
}

function fern(x: number, y: number, dir: 1 | -1, s = 1): string {
  const leaf = (dx: number, dy: number, w: number, h: number, a: number) =>
    `<ellipse cx="${dx}" cy="${dy}" rx="${w}" ry="${h}" transform="rotate(${a} ${dx} ${dy})" fill="${dy < -24 ? '#569C3B' : '#3A7629'}" stroke="${INK}" stroke-width="1.3"/>`;
  return (
    `<g transform="translate(${x} ${y}) scale(${dir * s} ${s})">` +
    `<path d="M 0 0 Q 6 -34 26 -54" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/>` +
    `<path d="M 0 0 Q 6 -34 26 -54" fill="none" stroke="#305E1E" stroke-width="1.6" stroke-linecap="round"/>` +
    leaf(2, -16, 11, 4.2, -18) + leaf(12, -12, 10, 4, 24) +
    leaf(5, -27, 11, 4, -24) + leaf(16, -24, 10, 3.8, 18) +
    leaf(10, -37, 10, 3.6, -28) + leaf(20, -35, 9, 3.4, 12) +
    leaf(17, -46, 8.5, 3.2, -32) + leaf(25, -45, 7.5, 3, 6) +
    leaf(26, -54, 6.5, 2.8, -36) +
    `</g>`
  );
}

function suriScene(): string {
  // Far layer: crisp morning sky, warm sun, distant sage hills and mist
  const far =
    `<g class="gt-rs-far">` +
    `<rect x="-14" y="0" width="228" height="44" fill="#B5DEC8"/>` +
    `<rect x="-14" y="42" width="228" height="36" fill="#D4EEDB"/>` +
    `<rect x="-14" y="76" width="228" height="34" fill="#EEF3D2"/>` +
    `<circle cx="38" cy="42" r="22" fill="#FFFDF0"/>` +
    // Distant rounded sage hills
    `<path d="M -16 102 Q 24 54 68 74 Q 110 52 152 72 Q 182 52 216 82 L 216 116 L -16 116 Z" fill="#7EAE79"/>` +
    `<path d="M -16 110 Q 28 76 74 90 Q 118 70 166 88 Q 192 80 216 96 L 216 122 L -16 122 Z" fill="#64965E"/>` +
    // Flat morning mist ribbon
    `<path d="M -16 94 Q 30 88 72 95 Q 120 102 164 92 Q 194 88 216 94 L 216 107 Q 184 112 136 105 Q 86 110 36 104 Q 10 102 -16 108 Z" fill="#F4FAF0" opacity="0.9"/>` +
    `</g>`;
  // Mid layer: stepped green farming terraces and thatched cottages
  const mid =
    `<g class="gt-rs-mid">` +
    `<path d="M -14 112 Q 52 94 120 106 Q 170 96 214 112 L 214 184 L -14 184 Z" fill="#67A348" stroke="${INK}" stroke-width="1.5"/>` +
    `<path d="M -14 130 Q 44 116 108 130 Q 160 118 214 132 L 214 184 L -14 184 Z" fill="#4D8532" stroke="${INK}" stroke-width="1.5"/>` +
    `<path d="M -14 148 Q 56 136 124 148 Q 174 138 214 150 L 214 184 L -14 184 Z" fill="#3A6B25" stroke="${INK}" stroke-width="1.5"/>` +
    // Thatched cottages framed clearly on both sides
    hut(22, 102, 1.02) +
    hut(178, 98, 0.98) +
    hut(162, 128, 0.82) +
    // Low mist pocket between upper and middle terrace
    `<path d="M -14 122 Q 28 118 68 124 Q 40 128 -14 128 Z" fill="#F4FAF0" opacity="0.72"/>` +
    // Little canopy trees
    `<circle cx="44" cy="96" r="8.5" fill="#3D782B" stroke="${INK}" stroke-width="1.3"/>` +
    `<circle cx="158" cy="92" r="7.5" fill="#3D782B" stroke="${INK}" stroke-width="1.3"/>` +
    `</g>`;
  // Near layer: big ferns framing the corners + tiny wildflowers
  const near =
    `<g class="gt-rs-near">` +
    fern(-4, 182, 1, 1.05) +
    fern(204, 182, -1, 1.02) +
    // Small meadow blossoms
    `<circle cx="38" cy="166" r="3" fill="#FFF7E6" stroke="${INK}" stroke-width="1.2"/>` +
    `<circle cx="164" cy="162" r="3" fill="#F59AA8" stroke="${INK}" stroke-width="1.2"/>` +
    `<circle cx="176" cy="172" r="2.6" fill="#FFF7E6" stroke="${INK}" stroke-width="1.1"/>` +
    `</g>`;
  return svg('0 0 200 180', far + mid + near, ' preserveAspectRatio="xMidYMax slice"');
}

function star4(x: number, y: number, r: number, fill = '#FFE985'): string {
  const inner = (r * 0.34).toFixed(1);
  return `<polygon points="${x},${y - r} ${x + Number(inner)},${y - Number(inner)} ${x + r},${y} ${x + Number(inner)},${y + Number(inner)} ${x},${y + r} ${x - Number(inner)},${y + Number(inner)} ${x - r},${y} ${x - Number(inner)},${y - Number(inner)}" fill="${fill}"/>`;
}

function olinScene(): string {
  // Far layer: deep violet night sky, crescent moon, stars & constellation
  const far =
    `<g class="gt-rs-far">` +
    `<rect x="-14" y="0" width="228" height="48" fill="#231644"/>` +
    `<rect x="-14" y="46" width="228" height="44" fill="#342260"/>` +
    `<rect x="-14" y="88" width="228" height="52" fill="#4A307E"/>` +
    // Crescent moon
    `<circle cx="36" cy="36" r="14" fill="#FFF2B2"/>` +
    `<circle cx="42" cy="32" r="12" fill="#231644"/>` +
    // Constellation lines & bright dots (upper right)
    `<polyline points="122,26 142,18 158,34 178,24 188,44" fill="none" stroke="#B7A3E8" stroke-width="1.2" stroke-dasharray="2.5 2.5"/>` +
    `<circle cx="122" cy="26" r="2.2" fill="#FFF6C9"/>` +
    `<circle cx="142" cy="18" r="2.8" fill="#FFE885"/>` +
    `<circle cx="158" cy="34" r="2.2" fill="#FFF6C9"/>` +
    `<circle cx="178" cy="24" r="3" fill="#FFE885"/>` +
    `<circle cx="188" cy="44" r="2" fill="#FFF6C9"/>` +
    // Scattered stars
    star4(68, 22, 4.5) + star4(18, 68, 3.8) + star4(104, 54, 3.5) + star4(182, 70, 4) +
    `<circle cx="88" cy="32" r="1.4" fill="#FFF6C9"/>` +
    `<circle cx="12" cy="24" r="1.3" fill="#FFF6C9"/>` +
    `<circle cx="56" cy="64" r="1.4" fill="#FFF6C9"/>` +
    `<circle cx="164" cy="54" r="1.3" fill="#FFF6C9"/>` +
    `<circle cx="114" cy="16" r="1.2" fill="#FFF6C9"/>` +
    `</g>`;
  // Mid layer: sharp twilight peak, Great Beacon beam & observatory dome
  const mid =
    `<g class="gt-rs-mid">` +
    // Great Beacon flat diagonal light beam sweeping up-left across the sky
    `<polygon points="175,78 96,-8 148,-8" fill="#FFE885" opacity="0.28"/>` +
    `<polygon points="175,78 110,-8 134,-8" fill="#FFF8CC" opacity="0.46"/>` +
    // Mountain peaks
    `<polygon points="-14,182 18,100 54,124 84,96 116,136 146,100 175,76 214,142 214,182" fill="#2F1E52" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>` +
    `<polygon points="-14,182 18,100 38,144 10,182" fill="#3E2A6B"/>` +
    // Observatory dome & Great Beacon crystal perched clearly on the right peak
    `<g transform="translate(175 80)">` +
    `<rect x="-13" y="0" width="26" height="16" fill="#C9BEE8" stroke="${INK}" stroke-width="1.5"/>` +
    `<path d="M -14 0 A 14 14 0 0 1 14 0 Z" fill="#E3DBF7" stroke="${INK}" stroke-width="1.5"/>` +
    `<rect x="-15" y="-1" width="30" height="3.5" rx="1.5" fill="#E0A52E" stroke="${INK}" stroke-width="1.2"/>` +
    `<path d="M -2 -13 L 3 -13 L 2 0 L -2 0 Z" fill="#241644"/>` +
    star4(0, -3, 7, '#FFF5B8') +
    `</g>` +
    // Smaller observatory tower on left ridge
    `<g transform="translate(20 100)">` +
    `<rect x="-8" y="-12" width="16" height="18" fill="#B5A6DC" stroke="${INK}" stroke-width="1.4"/>` +
    `<path d="M -9 -12 A 9 9 0 0 1 9 -12 Z" fill="#D9CFF2" stroke="${INK}" stroke-width="1.4"/>` +
    `<circle cx="0" cy="-6" r="2.2" fill="#FFE885"/>` +
    `</g>` +
    `</g>`;
  // Near layer: dark indigo ridge & stone parapet silhouettes
  const near =
    `<g class="gt-rs-near">` +
    `<path d="M -4 184 L -4 140 L 18 134 L 40 148 L 54 184 Z" fill="#1D1236" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M 148 184 L 160 146 L 184 134 L 206 142 L 206 184 Z" fill="#1D1236" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` +
    // Small stone parapet posts
    `<rect x="6" y="128" width="9" height="14" fill="#322058" stroke="${INK}" stroke-width="1.5"/>` +
    `<rect x="184" y="126" width="9" height="14" fill="#322058" stroke="${INK}" stroke-width="1.5"/>` +
    `</g>`;
  return svg('0 0 200 180', far + mid + near, ' preserveAspectRatio="xMidYMax slice"');
}

const SCENES: Record<RivalId, () => string> = {
  maren: marenScene,
  brakk: brakkScene,
  suri: suriScene,
  olin: olinScene,
};

/** Full-width island scene behind a rival's figure. */
export function rivalScene(id: RivalId): string {
  return SCENES[id]();
}

/** Shaped top lip of the ruler's name plate, with crisp navy outline. */
export function rivalPlateEdge(id: RivalId): string {
  const bg = RIVAL_PLATE[id].bg;
  // ViewBox 200x18; shapes overlap bottom slightly (y=19) to prevent any hairline seam.
  const paths: Record<RivalId, string> = {
    // Rolling sea waves
    maren: 'M -2 10 Q 23 1 48 10 T 100 10 T 152 10 T 202 10',
    // Jagged crags / battlements
    brakk: 'M -2 13 L 14 5 L 28 13 L 46 3 L 64 12 L 82 6 L 100 14 L 118 5 L 136 12 L 154 3 L 172 13 L 188 5 L 202 13',
    // Soft leaf scallops
    suri: 'M -2 12 Q 16 1 34 11 Q 52 1 68 11 Q 84 1 100 11 Q 116 1 132 11 Q 148 1 166 11 Q 184 1 202 12',
    // Stepped observatory parapet with central star peak
    olin: 'M -2 12 L 26 12 L 26 7 L 56 7 L 56 11 L 88 11 L 94 7 L 100 1.5 L 106 7 L 112 11 L 144 11 L 144 7 L 174 7 L 174 12 L 202 12',
  };
  const d = paths[id];
  return svg(
    '0 0 200 18',
    `<path d="${d} L 202 19 L -2 19 Z" fill="${bg}"/>` +
      `<path d="${d}" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`,
    ' preserveAspectRatio="none"',
  );
}

/** Small custom flat glyph for each temper row (14x14). */
export function temperGlyph(key: TemperKey, color: string): string {
  if (key === 'war') {
    // Blade / spearhead for Raids
    return svg(
      '0 0 16 16',
      `<path d="M 13 2 L 9 3 L 4 8 L 2.5 7 L 1.5 8 L 4.5 11 L 2 13.5 L 2.5 14 L 5 11.5 L 8 14.5 L 9 13.5 L 8 12 L 13 7 Z" fill="${color}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`,
    );
  }
  if (key === 'trade') {
    // Stacked merchant sail / pennant for Trades
    return svg(
      '0 0 16 16',
      `<path d="M 7.5 2 L 7.5 11 L 13.5 11 Q 12 5 7.5 2 Z" fill="${color}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>` +
        `<path d="M 2 11.5 L 14 11.5 L 12 14.5 L 4 14.5 Z" fill="${color}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`,
    );
  }
  // Four-point spark / star for Studies
  return svg(
    '0 0 16 16',
    `<path d="M 8 1.5 L 10 6 L 14.5 8 L 10 10 L 8 14.5 L 6 10 L 1.5 8 L 6 6 Z" fill="${color}" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>`,
  );
}
