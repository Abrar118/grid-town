import type { Mood, SpeakerId } from '../core';

export interface SpeakerMeta {
  id: SpeakerId;
  name: string;
  role: string;
  /** Accent color matching the character's palette (used for name plate & subtle rim). */
  accent: string;
  accentDark: string;
}

export const SPEAKERS: Record<SpeakerId, SpeakerMeta> = {
  archivist: {
    id: 'archivist',
    name: 'The Archivist',
    role: 'Keeper of the Legend',
    accent: '#4e657d',
    accentDark: '#304052',
  },
  architect: {
    id: 'architect',
    name: 'The Architect',
    role: 'Master Builder',
    accent: '#2c9a94',
    accentDark: '#1c6d69',
  },
  pip: {
    id: 'pip',
    name: 'Pip',
    role: 'Apprentice Builder',
    accent: '#d08d38',
    accentDark: '#9a621c',
  },
  oda: {
    id: 'oda',
    name: 'Mayor Oda',
    role: 'Leader of the Twin Islet',
    accent: '#b65a3b',
    accentDark: '#7f3a23',
  },
  wren: {
    id: 'wren',
    name: 'Captain Wren',
    role: 'Scout of the Lost Fleet',
    accent: '#3b5b78',
    accentDark: '#23394d',
  },
};

const INK = '#3a2b20';
const ST = `stroke="${INK}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"`;
const ST_THIN = `stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"`;

interface FaceOpts {
  cx: number;
  cy: number;
  mood: Mood;
  eyeColor: string;
  browColor: string;
  browW?: number;
  mouthY?: number;
  eyeSpread?: number;
  eyeR?: number;
  blush?: string;
  freckles?: boolean;
  older?: boolean;
  lipColor?: string;
  smileOffset?: number;
}

function renderEyesAndBrows(o: FaceOpts): string {
  const { cx, cy, mood, eyeColor, browColor, browW = 3.6, eyeSpread = 22, eyeR = 6.2 } = o;
  const lx = cx - eyeSpread + 2;
  const rx = cx + eyeSpread + 2;
  const ey = cy - 4;
  const by = ey - 16;

  if (mood === 'happy') {
    return (
      `<path d="M ${lx - 9} ${ey + 2} Q ${lx} ${ey - 8} ${lx + 9} ${ey + 2}" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>` +
      `<path d="M ${rx - 9} ${ey + 2} Q ${rx} ${ey - 8} ${rx + 9} ${ey + 2}" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>` +
      `<path d="M ${lx - 10} ${by - 3} Q ${lx} ${by - 9} ${lx + 9} ${by - 4}" fill="none" stroke="${browColor}" stroke-width="${browW}" stroke-linecap="round"/>` +
      `<path d="M ${rx - 9} ${by - 4} Q ${rx} ${by - 9} ${rx + 10} ${by - 3}" fill="none" stroke="${browColor}" stroke-width="${browW}" stroke-linecap="round"/>`
    );
  }

  if (mood === 'surprised') {
    const r = eyeR + 1.8;
    return (
      `<ellipse cx="${lx}" cy="${ey}" rx="${r}" ry="${r + 1.4}" fill="#fffaf0" stroke="${INK}" stroke-width="2.6"/>` +
      `<ellipse cx="${rx}" cy="${ey}" rx="${r}" ry="${r + 1.4}" fill="#fffaf0" stroke="${INK}" stroke-width="2.6"/>` +
      `<circle cx="${lx + 1}" cy="${ey}" r="${r * 0.56}" fill="${eyeColor}"/>` +
      `<circle cx="${rx + 1}" cy="${ey}" r="${r * 0.56}" fill="${eyeColor}"/>` +
      `<circle cx="${lx + 3}" cy="${ey - 2.6}" r="2.2" fill="#fff"/>` +
      `<circle cx="${rx + 3}" cy="${ey - 2.6}" r="2.2" fill="#fff"/>` +
      `<path d="M ${lx - 10} ${by - 7} Q ${lx} ${by - 15} ${lx + 9} ${by - 8}" fill="none" stroke="${browColor}" stroke-width="${browW}" stroke-linecap="round"/>` +
      `<path d="M ${rx - 9} ${by - 8} Q ${rx} ${by - 15} ${rx + 10} ${by - 7}" fill="none" stroke="${browColor}" stroke-width="${browW}" stroke-linecap="round"/>`
    );
  }

  if (mood === 'worried') {
    return (
      `<ellipse cx="${lx}" cy="${ey + 1}" rx="${eyeR}" ry="${eyeR * 0.88}" fill="#fffaf0" stroke="${INK}" stroke-width="2.4"/>` +
      `<ellipse cx="${rx}" cy="${ey + 1}" rx="${eyeR}" ry="${eyeR * 0.88}" fill="#fffaf0" stroke="${INK}" stroke-width="2.4"/>` +
      `<circle cx="${lx + 0.8}" cy="${ey + 2.1}" r="${eyeR * 0.64}" fill="${eyeColor}"/>` +
      `<circle cx="${rx + 0.8}" cy="${ey + 2.1}" r="${eyeR * 0.64}" fill="${eyeColor}"/>` +
      `<circle cx="${lx + 2.4}" cy="${ey}" r="1.9" fill="#fff"/>` +
      `<circle cx="${rx + 2.4}" cy="${ey}" r="1.9" fill="#fff"/>` +
      `<path d="M ${lx - 9} ${ey - 2.5} Q ${lx} ${ey - 7} ${lx + 8} ${ey - 4}" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>` +
      `<path d="M ${rx - 8} ${ey - 4} Q ${rx} ${ey - 7} ${rx + 9} ${ey - 2.5}" fill="none" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>` +
      `<path d="M ${lx - 10} ${by + 3} Q ${lx} ${by - 1} ${lx + 9} ${by - 5}" fill="none" stroke="${browColor}" stroke-width="${browW}" stroke-linecap="round"/>` +
      `<path d="M ${rx - 9} ${by - 5} Q ${rx} ${by - 1} ${rx + 10} ${by + 3}" fill="none" stroke="${browColor}" stroke-width="${browW}" stroke-linecap="round"/>`
    );
  }

  // neutral
  return (
    `<ellipse cx="${lx}" cy="${ey}" rx="${eyeR}" ry="${eyeR * 1.04}" fill="#fffaf0" stroke="${INK}" stroke-width="2.4"/>` +
    `<ellipse cx="${rx}" cy="${ey}" rx="${eyeR}" ry="${eyeR * 1.04}" fill="#fffaf0" stroke="${INK}" stroke-width="2.4"/>` +
    `<circle cx="${lx + 1}" cy="${ey + 0.4}" r="${eyeR * 0.64}" fill="${eyeColor}"/>` +
    `<circle cx="${rx + 1}" cy="${ey + 0.4}" r="${eyeR * 0.64}" fill="${eyeColor}"/>` +
    `<circle cx="${lx + 2.8}" cy="${ey - 2}" r="2.1" fill="#fff"/>` +
    `<circle cx="${rx + 2.8}" cy="${ey - 2}" r="2.1" fill="#fff"/>` +
    `<path d="M ${lx - 8} ${ey - 3.6} Q ${lx} ${ey - 8.5} ${lx + 8} ${ey - 3.6}" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>` +
    `<path d="M ${rx - 8} ${ey - 3.6} Q ${rx} ${ey - 8.5} ${rx + 8} ${ey - 3.6}" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>` +
    `<path d="M ${lx - 10} ${by} Q ${lx} ${by - 4.5} ${lx + 9} ${by - 1.5}" fill="none" stroke="${browColor}" stroke-width="${browW}" stroke-linecap="round"/>` +
    `<path d="M ${rx - 9} ${by - 1.5} Q ${rx} ${by - 4.5} ${rx + 10} ${by}" fill="none" stroke="${browColor}" stroke-width="${browW}" stroke-linecap="round"/>`
  );
}

function renderMouth(o: FaceOpts): string {
  const { cx, cy, mood, mouthY = cy + 28, lipColor = '#8f4c3d' } = o;
  const mx = cx + 2;
  if (mood === 'happy') {
    return (
      `<path d="M ${mx - 13} ${mouthY - 2} Q ${mx} ${mouthY + 13} ${mx + 13} ${mouthY - 2} Q ${mx} ${mouthY + 1} ${mx - 13} ${mouthY - 2} Z" fill="${lipColor}" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>` +
      `<path d="M ${mx - 8} ${mouthY + 4} Q ${mx} ${mouthY + 8} ${mx + 8} ${mouthY + 4}" fill="none" stroke="#e39c88" stroke-width="2" stroke-linecap="round"/>`
    );
  }
  if (mood === 'surprised') {
    return `<ellipse cx="${mx}" cy="${mouthY + 2}" rx="6.5" ry="7.8" fill="${lipColor}" stroke="${INK}" stroke-width="2.5"/>`;
  }
  if (mood === 'worried') {
    return `<path d="M ${mx - 10} ${mouthY + 4} Q ${mx - 3} ${mouthY - 2} ${mx + 3} ${mouthY + 1} Q ${mx + 7} ${mouthY + 3} ${mx + 11} ${mouthY + 1}" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`;
  }
  return `<path d="M ${mx - 10} ${mouthY} Q ${mx} ${mouthY + 6} ${mx + 11} ${mouthY - 1}" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`;
}

function renderFaceDetails(o: FaceOpts): string {
  const { cx, cy, blush = 'rgba(218, 120, 96, 0.36)', freckles = false, older = false, eyeSpread = 22 } = o;
  const bl =
    `<ellipse cx="${cx - eyeSpread - 4}" cy="${cy + 12}" rx="10" ry="5.5" fill="${blush}"/>` +
    `<ellipse cx="${cx + eyeSpread + 8}" cy="${cy + 12}" rx="10" ry="5.5" fill="${blush}"/>`;
  const nose = `<path d="M ${cx + 3} ${cy + 1} Q ${cx + 7} ${cy + 10} ${cx + 1} ${cy + 14}" fill="none" stroke="#9c6f52" stroke-width="2.4" stroke-linecap="round"/>`;
  const fr = freckles
    ? `<g fill="#a46945" opacity="0.62">` +
      `<circle cx="${cx - 21}" cy="${cy + 12}" r="1.4"/><circle cx="${cx - 16}" cy="${cy + 15}" r="1.2"/><circle cx="${cx - 25}" cy="${cy + 16}" r="1.1"/>` +
      `<circle cx="${cx + 24}" cy="${cy + 12}" r="1.4"/><circle cx="${cx + 29}" cy="${cy + 15}" r="1.2"/><circle cx="${cx + 20}" cy="${cy + 16}" r="1.1"/>` +
      `</g>`
    : '';
  const lines = older
    ? `<path d="M ${cx - 32} ${cy - 4} Q ${cx - 36} ${cy - 1} ${cx - 34} ${cy + 3}" fill="none" stroke="#a67a5c" stroke-width="1.6" stroke-linecap="round" opacity="0.55"/>` +
      `<path d="M ${cx + 36} ${cy - 4} Q ${cx + 40} ${cy - 1} ${cx + 38} ${cy + 3}" fill="none" stroke="#a67a5c" stroke-width="1.6" stroke-linecap="round" opacity="0.55"/>` +
      `<path d="M ${cx - 16} ${cy - 34} Q ${cx + 2} ${cy - 38} ${cx + 18} ${cy - 34}" fill="none" stroke="#a67a5c" stroke-width="1.5" stroke-linecap="round" opacity="0.4"/>`
    : '';
  return bl + fr + lines + nose + renderEyesAndBrows(o) + renderMouth(o);
}

function archivistSvg(mood: Mood): string {
  const skin = '#ecd0b4';
  const skinShade = '#d4ad8c';
  const hair = '#e5e0d5';
  const hairShade = '#bfb8ab';
  const cloak = '#45596e';
  const cloakDark = '#2f3f50';
  const cloakLight = '#5e768f';
  const trim = '#c89b44';

  const face = renderFaceDetails({
    cx: 140,
    cy: 146,
    mood,
    eyeColor: '#4c5f6e',
    browColor: '#c9c2b5',
    browW: 4.2,
    mouthY: 175,
    older: true,
    blush: 'rgba(205, 120, 100, 0.25)',
  });

  // Round brass spectacles resting gently on the nose bridge
  const glasses =
    `<g fill="rgba(235, 245, 250, 0.22)" stroke="#a87c30" stroke-width="2.7" stroke-linecap="round">` +
    `<circle cx="120" cy="144" r="14"/>` +
    `<circle cx="164" cy="144" r="14"/>` +
    `<path d="M 134 143 Q 142 138 150 143" fill="none"/>` +
    `<path d="M 106 142 L 91 139" fill="none"/>` +
    `<path d="M 178 142 L 191 139" fill="none"/>` +
    `</g>` +
    `<path d="M 112 136 Q 116 133 121 135" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="2" stroke-linecap="round"/>` +
    `<path d="M 156 136 Q 160 133 165 135" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="2" stroke-linecap="round"/>`;

  return `<svg viewBox="0 0 280 380" width="280" height="380" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="gt-p-arch-cloak" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${cloakLight}"/>
        <stop offset="65%" stop-color="${cloak}"/>
        <stop offset="100%" stop-color="${cloakDark}"/>
      </linearGradient>
    </defs>
    <!-- Lowered scholar hood resting behind shoulders (not over head) -->
    <path d="M 48 264 Q 58 202 102 192 Q 140 184 180 192 Q 222 202 232 264 Z" fill="${cloakDark}" ${ST}/>
    <!-- Fluffy silver side hair back -->
    <path d="M 76 178 Q 68 122 98 84 Q 140 58 184 86 Q 212 122 204 178 Z" fill="${hairShade}" ${ST_THIN}/>
    <!-- Cloak shoulders & torso -->
    <path d="M 22 390 L 34 294 Q 44 238 96 220 L 184 220 Q 238 238 248 294 L 260 390 Z" fill="url(#gt-p-arch-cloak)" ${ST}/>
    <!-- Soft inner tunic -->
    <path d="M 110 222 L 170 222 L 160 390 L 120 390 Z" fill="#efe4cc" ${ST_THIN}/>
    <!-- Rolled leather scroll tucked near shoulder -->
    <g transform="rotate(-14 78 308)">
      <rect x="52" y="294" width="68" height="22" rx="9" fill="#efe2c2" ${ST_THIN}/>
      <ellipse cx="118" cy="305" rx="5" ry="10" fill="#d3bd92" ${ST_THIN}/>
      <rect x="78" y="293" width="10" height="24" rx="2" fill="#b65a3b" ${ST_THIN}/>
    </g>
    <!-- Mantle collar fold & gold trim -->
    <path d="M 48 264 Q 84 218 140 232 Q 196 218 234 264 Q 204 296 140 286 Q 76 296 48 264 Z" fill="${cloakLight}" ${ST}/>
    <path d="M 56 265 Q 88 286 140 278 Q 192 286 226 265" fill="none" stroke="${trim}" stroke-width="4" stroke-linecap="round"/>
    <!-- Brass cloak clasp -->
    <circle cx="140" cy="252" r="11" fill="${trim}" ${ST_THIN}/>
    <circle cx="140" cy="252" r="5" fill="#f3d88b"/>
    <!-- Neck -->
    <path d="M 118 196 L 162 196 L 164 234 Q 140 248 116 234 Z" fill="${skinShade}" ${ST_THIN}/>
    <!-- Ears -->
    <ellipse cx="86" cy="150" rx="11" ry="15" fill="${skinShade}" ${ST_THIN}/>
    <ellipse cx="195" cy="150" rx="11" ry="15" fill="${skin}" ${ST_THIN}/>
    <!-- Face shape -->
    <path d="M 90 128 Q 90 80 140 78 Q 191 80 191 128 L 190 162 Q 186 206 140 212 Q 94 206 90 162 Z" fill="${skin}" ${ST}/>
    <!-- Side soft shading -->
    <path d="M 93 128 Q 93 190 124 206 Q 100 198 92 162 Z" fill="${skinShade}" opacity="0.45"/>
    <!-- Swept silver scholar hair & brow fringe -->
    <path d="M 80 154 Q 68 96 108 72 Q 140 56 178 72 Q 210 92 200 152 Q 190 112 168 98 Q 140 88 112 100 Q 90 114 80 154 Z" fill="${hair}" ${ST}/>
    <path d="M 102 88 Q 124 72 152 74" fill="none" stroke="#fffaf0" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
    <!-- Full warm rounded wizard/scholar beard -->
    <path d="M 92 162 Q 88 214 140 242 Q 192 214 190 162 Q 178 188 162 192 Q 140 198 118 192 Q 102 188 92 162 Z" fill="${hair}" ${ST}/>
    <path d="M 108 200 Q 140 226 172 200 Q 160 232 140 236 Q 120 232 108 200 Z" fill="${hairShade}" opacity="0.48"/>
    <!-- Face details -->
    ${face}
    <!-- Mustache accents -->
    <path d="M 116 172 Q 130 162 142 168 Q 154 162 168 172 Q 156 176 142 171 Q 128 176 116 172 Z" fill="#f0ece3" ${ST_THIN}/>
    <!-- Spectacles -->
    ${glasses}
  </svg>`;
}

function architectSvg(mood: Mood): string {
  const skin = '#e7c09c';
  const skinShade = '#c99c77';
  const hair = '#593b29';
  const hairLight = '#74503a';
  const coat = '#2c9a94';
  const coatDark = '#1d6c68';
  const coatLight = '#45b2ac';
  const scarf = '#b65a3b';
  const scarfDark = '#873d25';

  const face = renderFaceDetails({
    cx: 141,
    cy: 148,
    mood,
    eyeColor: '#3d5846',
    browColor: hair,
    browW: 3.8,
    mouthY: 179,
    blush: 'rgba(216, 118, 92, 0.3)',
  });

  return `<svg viewBox="0 0 280 380" width="280" height="380" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="gt-p-archt-coat" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${coatLight}"/>
        <stop offset="55%" stop-color="${coat}"/>
        <stop offset="100%" stop-color="${coatDark}"/>
      </linearGradient>
    </defs>
    <!-- Back hair -->
    <path d="M 86 156 Q 80 100 112 72 Q 152 54 188 82 Q 204 108 198 158 Z" fill="#3e271a" ${ST}/>
    <!-- Shoulders & builder coat -->
    <path d="M 28 390 L 40 292 Q 52 240 104 224 L 178 224 Q 230 240 242 292 L 254 390 Z" fill="url(#gt-p-archt-coat)" ${ST}/>
    <!-- Coat lapel shading & cream shirt -->
    <path d="M 118 226 L 164 226 L 154 390 L 128 390 Z" fill="#f3e8cf" ${ST_THIN}/>
    <path d="M 94 232 L 130 290 L 106 312 L 76 254 Z" fill="${coatDark}" ${ST_THIN}/>
    <path d="M 188 232 L 152 290 L 176 312 L 206 254 Z" fill="${coatDark}" ${ST_THIN}/>
    <!-- Leather satchel strap across chest -->
    <path d="M 84 230 L 198 378 L 174 388 L 66 244 Z" fill="#7c5232" ${ST_THIN}/>
    <rect x="116" y="294" width="18" height="22" rx="3" fill="#d9a62e" ${ST_THIN}/>
    <!-- Terracotta scarf -->
    <path d="M 98 220 Q 140 248 184 220 L 194 248 Q 142 274 88 248 Z" fill="${scarf}" ${ST}/>
    <path d="M 152 252 L 172 328 L 198 320 L 178 248 Z" fill="${scarfDark}" ${ST_THIN}/>
    <path d="M 112 240 Q 140 256 168 240" fill="none" stroke="#d87f60" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
    <!-- Brass compass brooch on lapel -->
    <circle cx="192" cy="276" r="10" fill="#d9a62e" ${ST_THIN}/>
    <path d="M 192 269 L 195 276 L 192 283 L 189 276 Z" fill="#f8ecd0"/>
    <!-- Neck -->
    <path d="M 122 198 L 160 198 L 162 228 Q 141 238 120 228 Z" fill="${skinShade}" ${ST_THIN}/>
    <!-- Ears -->
    <ellipse cx="89" cy="152" rx="10" ry="14" fill="${skinShade}" ${ST_THIN}/>
    <ellipse cx="193" cy="152" rx="10" ry="14" fill="${skin}" ${ST_THIN}/>
    <!-- Head -->
    <path d="M 93 130 Q 93 84 141 82 Q 189 84 189 130 L 188 162 Q 184 206 141 212 Q 98 206 94 162 Z" fill="${skin}" ${ST}/>
    <path d="M 96 132 Q 98 188 126 206 Q 102 198 94 162 Z" fill="${skinShade}" opacity="0.4"/>
    <!-- Face details -->
    ${face}
    <!-- Swept chestnut hair with cozy tuft -->
    <path d="M 86 138 Q 84 82 128 66 Q 168 58 194 92 Q 202 114 194 136 Q 184 112 168 106 Q 146 98 128 112 Q 106 106 94 138 Z" fill="${hair}" ${ST}/>
    <path d="M 106 86 Q 134 68 166 78" fill="none" stroke="${hairLight}" stroke-width="6" stroke-linecap="round" opacity="0.8"/>
    <path d="M 134 68 Q 148 56 164 68" fill="none" stroke="${hair}" stroke-width="7" stroke-linecap="round"/>
  </svg>`;
}

function pipSvg(mood: Mood): string {
  const skin = '#f2cfb0';
  const skinShade = '#d9ac8a';
  const hair = '#c76c34';
  const hairLight = '#e0894c';
  const cap = '#d9a62e';
  const capDark = '#a6791c';
  const shirt = '#efe4c8';
  const vest = '#6e8c5b';
  const vestDark = '#4f6840';

  const face = renderFaceDetails({
    cx: 141,
    cy: 162,
    mood,
    eyeColor: '#4c6d56',
    browColor: '#9c4e20',
    browW: 3.4,
    eyeSpread: 21,
    eyeR: 7.2,
    mouthY: 192,
    freckles: true,
    blush: 'rgba(232, 128, 98, 0.42)',
  });

  return `<svg viewBox="0 0 280 380" width="280" height="380" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <!-- Smaller cheerful shoulder profile so Pip reads younger beside adults -->
    <path d="M 48 390 L 58 308 Q 68 258 114 242 L 168 242 Q 214 258 224 308 L 234 390 Z" fill="${shirt}" ${ST}/>
    <!-- Moss-green builder vest -->
    <path d="M 88 246 L 116 244 L 114 390 L 66 390 L 72 288 Z" fill="${vest}" ${ST}/>
    <path d="M 194 246 L 166 244 L 168 390 L 216 390 L 210 288 Z" fill="${vest}" ${ST}/>
    <path d="M 76 312 L 108 312" stroke="${vestDark}" stroke-width="3" stroke-linecap="round"/>
    <!-- Little wooden pencil peeking from vest pocket -->
    <rect x="86" y="294" width="6" height="18" rx="1" fill="#e5b84b" ${ST_THIN}/>
    <polygon points="86,294 92,294 89,288" fill="#efe2c2"/>
    <!-- Leather overalls strap & brass button -->
    <path d="M 96 248 L 102 320" stroke="#7d5432" stroke-width="7" stroke-linecap="round"/>
    <path d="M 186 248 L 180 320" stroke="#7d5432" stroke-width="7" stroke-linecap="round"/>
    <circle cx="101" cy="316" r="5" fill="#d9a62e" ${ST_THIN}/>
    <circle cx="181" cy="316" r="5" fill="#d9a62e" ${ST_THIN}/>
    <!-- Linen collar & cute neckerchief -->
    <path d="M 114 238 Q 141 268 168 238 L 176 254 Q 141 284 106 254 Z" fill="#b65a3b" ${ST_THIN}/>
    <polygon points="141,264 132,290 150,286" fill="#b65a3b" ${ST_THIN}/>
    <!-- Neck -->
    <path d="M 125 212 L 157 212 L 159 246 Q 141 254 123 246 Z" fill="${skinShade}" ${ST_THIN}/>
    <!-- Tousled back hair -->
    <path d="M 86 174 Q 76 130 100 102 Q 142 84 186 106 Q 208 134 196 178 Q 202 188 188 196 L 94 196 Q 78 186 86 174 Z" fill="#9c4d1e" ${ST}/>
    <!-- Ears -->
    <ellipse cx="90" cy="166" rx="10" ry="13" fill="${skinShade}" ${ST_THIN}/>
    <ellipse cx="192" cy="166" rx="10" ry="13" fill="${skin}" ${ST_THIN}/>
    <!-- Rounder youthful head -->
    <path d="M 94 148 Q 94 102 141 100 Q 188 102 188 148 L 187 174 Q 184 218 141 222 Q 98 218 95 174 Z" fill="${skin}" ${ST}/>
    <path d="M 97 152 Q 100 198 128 216 Q 102 208 95 174 Z" fill="${skinShade}" opacity="0.38"/>
    <!-- Face details -->
    ${face}
    <!-- Fluffy auburn bangs -->
    <path d="M 88 146 Q 94 114 122 108 Q 144 104 162 114 Q 184 120 192 148 Q 178 128 164 132 Q 150 118 134 134 Q 118 120 104 138 Q 96 134 88 146 Z" fill="${hair}" ${ST}/>
    <path d="M 108 118 Q 124 110 142 114" fill="none" stroke="${hairLight}" stroke-width="4" stroke-linecap="round" opacity="0.8"/>
    <!-- Ochre apprentice flat cap perched back slightly -->
    <path d="M 82 124 Q 90 76 140 72 Q 190 74 198 122 Q 168 112 140 112 Q 112 112 82 124 Z" fill="${cap}" ${ST}/>
    <path d="M 94 112 Q 140 98 188 112 Q 164 122 140 122 Q 116 122 94 112 Z" fill="${capDark}" ${ST_THIN}/>
    <path d="M 104 94 Q 128 80 156 82" fill="none" stroke="#f5d576" stroke-width="4.5" stroke-linecap="round" opacity="0.7"/>
    <!-- Cute cap brim peeking forward -->
    <path d="M 146 112 Q 188 106 212 122 Q 190 128 148 120 Z" fill="${capDark}" ${ST}/>
  </svg>`;
}

function odaSvg(mood: Mood): string {
  const skin = '#dfb08a';
  const skinShade = '#bf8d68';
  const hair = '#3d3938';
  const hairStreak = '#9e9994';
  const shawl = '#d4943a';
  const shawlDark = '#a36c20';
  const tunic = '#9b4432';
  const tunicDark = '#702d20';

  const face = renderFaceDetails({
    cx: 140,
    cy: 150,
    mood,
    eyeColor: '#3a2c24',
    browColor: '#4d4644',
    browW: 4.1,
    mouthY: 180,
    eyeSpread: 22,
    eyeR: 5.9,
    older: true,
    blush: 'rgba(208, 108, 86, 0.34)',
  });

  return `<svg viewBox="0 0 280 380" width="280" height="380" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <!-- High hair bun with carved wooden hairpin -->
    <path d="M 116 86 L 194 56" stroke="#8a5a32" stroke-width="6.5" stroke-linecap="round"/>
    <circle cx="195" cy="56" r="6" fill="#d9a62e" ${ST_THIN}/>
    <circle cx="140" cy="64" r="30" fill="${hair}" ${ST}/>
    <path d="M 122 50 Q 138 38 156 48" fill="none" stroke="${hairStreak}" stroke-width="4" stroke-linecap="round" opacity="0.7"/>
    <!-- Sturdy warm shoulders & rust tunic -->
    <path d="M 16 390 L 28 292 Q 42 234 98 218 L 182 218 Q 238 234 252 292 L 264 390 Z" fill="${tunic}" ${ST}/>
    <!-- Tunic V-neck fold -->
    <path d="M 114 220 L 140 276 L 166 220 Z" fill="#f1e4c6" ${ST_THIN}/>
    <!-- Woven ochre coastal shawl draped across shoulders -->
    <path d="M 32 280 Q 68 216 140 236 Q 212 216 248 280 L 234 328 Q 186 300 140 318 Q 94 300 46 328 Z" fill="${shawl}" ${ST}/>
    <!-- Subtle woven stripe pattern -->
    <path d="M 48 296 Q 92 274 140 290 Q 188 274 232 296" fill="none" stroke="${tunicDark}" stroke-width="4" stroke-linecap="round" opacity="0.55"/>
    <path d="M 44 312 Q 92 288 140 304 Q 188 288 236 312" fill="none" stroke="#f5d88a" stroke-width="3.2" stroke-linecap="round" opacity="0.7"/>
    <!-- Brass ring pendant -->
    <path d="M 122 232 Q 140 264 158 232" fill="none" stroke="#5f4028" stroke-width="2.4"/>
    <circle cx="140" cy="264" r="9.5" fill="none" stroke="#d9a62e" stroke-width="4.2"/>
    <circle cx="140" cy="264" r="4" fill="${shawlDark}"/>
    <!-- Neck -->
    <path d="M 117 198 L 163 198 L 166 232 Q 140 246 114 232 Z" fill="${skinShade}" ${ST_THIN}/>
    <!-- Ears with tiny brass hoops -->
    <ellipse cx="86" cy="152" rx="11" ry="14" fill="${skinShade}" ${ST_THIN}/>
    <ellipse cx="194" cy="152" rx="11" ry="14" fill="${skin}" ${ST_THIN}/>
    <circle cx="84" cy="166" r="4.5" fill="none" stroke="#d9a62e" stroke-width="2.6"/>
    <circle cx="196" cy="166" r="4.5" fill="none" stroke="#d9a62e" stroke-width="2.6"/>
    <!-- Warm rounded head -->
    <path d="M 88 130 Q 88 82 140 80 Q 192 82 192 130 L 191 164 Q 186 208 140 214 Q 94 208 89 164 Z" fill="${skin}" ${ST}/>
    <path d="M 92 132 Q 94 190 122 208 Q 98 200 89 164 Z" fill="${skinShade}" opacity="0.4"/>
    <!-- Face details -->
    ${face}
    <!-- Smooth parted hair with silver streak -->
    <path d="M 83 142 Q 82 84 140 72 Q 198 84 197 142 Q 186 108 162 96 Q 140 94 118 98 Q 94 108 83 142 Z" fill="${hair}" ${ST}/>
    <path d="M 102 92 Q 124 80 144 82" fill="none" stroke="${hairStreak}" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M 152 84 Q 170 86 184 104" fill="none" stroke="${hairStreak}" stroke-width="3.5" stroke-linecap="round" opacity="0.7"/>
  </svg>`;
}

function wrenSvg(mood: Mood): string {
  const skin = '#e6c2a2';
  const skinShade = '#c89d79';
  const hair = '#2e3640';
  const streak = '#8e9aa6';
  const coat = '#2d465e';
  const coatDark = '#1e3042';
  const coatLight = '#3e5e7d';
  const gold = '#e0b34c';

  const face = renderFaceDetails({
    cx: 141,
    cy: 152,
    mood,
    eyeColor: '#2e647a',
    browColor: hair,
    browW: 4,
    mouthY: 182,
    older: true,
    blush: 'rgba(212, 118, 96, 0.28)',
  });

  return `<svg viewBox="0 0 280 380" width="280" height="380" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="gt-p-wren-coat" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${coatLight}"/>
        <stop offset="55%" stop-color="${coat}"/>
        <stop offset="100%" stop-color="${coatDark}"/>
      </linearGradient>
    </defs>
    <!-- Wavy hair beneath captain cap -->
    <path d="M 80 182 Q 70 130 98 98 L 188 98 Q 214 134 202 184 Q 194 198 182 194 L 98 194 Q 86 196 80 182 Z" fill="${hair}" ${ST}/>
    <!-- Broad naval greatcoat shoulders -->
    <path d="M 18 390 L 30 288 Q 42 232 98 218 L 184 218 Q 240 232 252 288 L 264 390 Z" fill="url(#gt-p-wren-coat)" ${ST}/>
    <!-- Gold epaulettes -->
    <rect x="44" y="230" width="44" height="14" rx="7" transform="rotate(-14 66 237)" fill="${gold}" ${ST_THIN}/>
    <rect x="194" y="230" width="44" height="14" rx="7" transform="rotate(14 216 237)" fill="${gold}" ${ST_THIN}/>
    <!-- Cream neckerchief & navy sweater -->
    <path d="M 108 220 L 174 220 L 160 326 L 122 326 Z" fill="#efe4cc" ${ST_THIN}/>
    <path d="M 110 226 Q 141 256 172 226 L 162 254 Q 141 274 120 254 Z" fill="#2c9a94" ${ST_THIN}/>
    <!-- Turned-up coat collar lapels -->
    <path d="M 82 226 L 126 286 L 114 316 L 68 258 Z" fill="${coatDark}" ${ST}/>
    <path d="M 200 226 L 156 286 L 168 316 L 214 258 Z" fill="${coatDark}" ${ST}/>
    <!-- Double-breasted brass buttons -->
    <g fill="${gold}" ${ST_THIN}>
      <circle cx="110" cy="316" r="6"/>
      <circle cx="172" cy="316" r="6"/>
      <circle cx="112" cy="350" r="6"/>
      <circle cx="170" cy="350" r="6"/>
    </g>
    <!-- Neck -->
    <path d="M 120 198 L 162 198 L 164 232 Q 141 244 118 232 Z" fill="${skinShade}" ${ST_THIN}/>
    <!-- Ears -->
    <ellipse cx="89" cy="154" rx="10" ry="14" fill="${skinShade}" ${ST_THIN}/>
    <ellipse cx="193" cy="154" rx="10" ry="14" fill="${skin}" ${ST_THIN}/>
    <!-- Head -->
    <path d="M 92 132 Q 92 86 141 84 Q 190 86 190 132 L 189 166 Q 184 210 141 215 Q 98 210 93 166 Z" fill="${skin}" ${ST}/>
    <path d="M 95 134 Q 98 190 124 208 Q 100 200 93 166 Z" fill="${skinShade}" opacity="0.4"/>
    <!-- Salt-and-pepper side wave -->
    <path d="M 86 146 Q 94 118 112 114" fill="none" stroke="${streak}" stroke-width="5" stroke-linecap="round"/>
    <path d="M 192 146 Q 186 122 172 116" fill="none" stroke="${streak}" stroke-width="5" stroke-linecap="round"/>
    <!-- Face details -->
    ${face}
    <!-- Peaked sea-captain cap (set slightly higher so brows read clearly) -->
    <path d="M 76 98 Q 84 44 140 40 Q 198 44 206 98 Z" fill="#f3ebd6" ${ST}/>
    <path d="M 84 96 L 198 96 L 196 112 L 86 112 Z" fill="${coatDark}" ${ST}/>
    <path d="M 92 102 Q 140 96 190 102" fill="none" stroke="${gold}" stroke-width="3.6" stroke-linecap="round"/>
    <!-- Gold anchor badge -->
    <circle cx="141" cy="74" r="10" fill="${gold}" ${ST_THIN}/>
    <path d="M 141 68 L 141 79 M 136 72 L 146 72 M 135 76 Q 141 82 147 76" fill="none" stroke="${coatDark}" stroke-width="2.2" stroke-linecap="round"/>
    <!-- Glossy cap visor -->
    <path d="M 86 108 Q 142 124 208 110 Q 180 96 140 96 Q 104 96 86 108 Z" fill="#1b2633" ${ST}/>
    <path d="M 106 106 Q 140 113 178 109" fill="none" stroke="rgba(255,255,255,0.3)" stroke-width="2.5" stroke-linecap="round"/>
  </svg>`;
}

export function renderPortrait(speaker: SpeakerId, mood: Mood = 'neutral'): string {
  switch (speaker) {
    case 'archivist':
      return archivistSvg(mood);
    case 'architect':
      return architectSvg(mood);
    case 'pip':
      return pipSvg(mood);
    case 'oda':
      return odaSvg(mood);
    case 'wren':
      return wrenSvg(mood);
  }
}

export function speakerName(speaker: SpeakerId): string {
  return SPEAKERS[speaker].name;
}
