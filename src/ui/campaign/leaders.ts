// Bust portraits of the five campaign leaders, drawn like ui/portraits.ts. Flat fills only, so no ids.
import { LEADERS } from '../../campaign/data';
import type { LeaderId } from '../../campaign/types';

export type LeaderMood = 'calm' | 'happy' | 'angry';

const INK = '#3a2b20';
const ST = `stroke="${INK}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"`;
const THIN = `stroke="${INK}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"`;
const GOLD = '#e6b23e';

const line = (d: string, color: string, width: number, extra = '') =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const shape = (d: string, fill: string, st = ST) => `<path d="${d}" fill="${fill}" ${st}/>`;
const dot = (x: number, y: number, r: number, fill: string, st = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${st}/>`;

interface Face {
  /** Middle of the face, at eye height. */
  x: number;
  y: number;
  spread: number;
  mouth: number;
  eye: string;
  brow: string;
  browW: number;
  lip?: string;
  /** Heavy lids, one raised brow and a lopsided smile. */
  sly?: boolean;
}

function eyesAndBrows(f: Face, mood: LeaderMood): string {
  let out = '';
  for (const s of [-1, 1]) {
    const x = f.x + s * f.spread;
    const y = f.y;
    const by = y - 14;
    // Points are mirrored: `+s` is the outer side of the face.
    if (mood === 'happy') {
      out += line(`M ${x - 9} ${y + 3} Q ${x} ${y - 9} ${x + 9} ${y + 3}`, INK, 4);
      out += line(`M ${x - s * 9} ${by - 4} Q ${x} ${by - 10} ${x + s * 11} ${by - 3}`, f.brow, f.browW);
    } else if (mood === 'angry') {
      out += shape(`M ${x - s * 8.500} ${y} L ${x + s * 8.500} ${y - 5} Q ${x + s * 9} ${y + 7} ${x} ${y + 7} Q ${x - s * 8} ${y + 7} ${x - s * 8.500} ${y} Z`, '#fffaf0', THIN);
      out += dot(x - s * 1.500, y + 1.500, 3.8, f.eye);
      out += line(`M ${x - s * 11} ${by + 9} L ${x + s * 12} ${by - 4}`, f.brow, f.browW + 1.4);
    } else {
      const lift = f.sly && s === 1 ? 5 : 0;
      out += `<ellipse cx="${x}" cy="${y}" rx="7" ry="7.4" fill="#fffaf0" ${THIN}/>`;
      out += dot(x + 0.8, y + 0.8, 4.6, f.eye) + dot(x + 2.6, y - 1.4, 1.8, '#fff');
      out += f.sly
        ? line(`M ${x - 9} ${y - 2.500} Q ${x} ${y - 5} ${x + 9} ${y - 2.500}`, INK, 4)
        : line(`M ${x - 8.500} ${y - 4} Q ${x} ${y - 10} ${x + 8.500} ${y - 4}`, INK, 3);
      out += line(`M ${x - s * 9} ${by - 1 - lift} Q ${x} ${by - 6 - lift * 1.4} ${x + s * 11} ${by - lift}`, f.brow, f.browW);
    }
  }
  return out;
}

function mouth(f: Face, mood: LeaderMood): string {
  const { x, mouth: y, lip = '#8f4c3d' } = f;
  if (mood === 'happy') {
    return (
      shape(`M ${x - 15} ${y - 3} Q ${x} ${y + 1} ${x + 15} ${y - 3} Q ${x + 11} ${y + 14} ${x} ${y + 14} Q ${x - 11} ${y + 14} ${x - 15} ${y - 3} Z`, lip, THIN) +
      `<path d="M ${x - 11} ${y - 0.500} Q ${x} ${y + 2} ${x + 11} ${y - 0.500} Q ${x + 9} ${y + 4} ${x} ${y + 4.500} Q ${x - 9} ${y + 4} ${x - 11} ${y - 0.500} Z" fill="#fffaf0"/>`
    );
  }
  if (mood === 'angry') return line(`M ${x - 12} ${y + 7} Q ${x} ${y - 4} ${x + 12} ${y + 7}`, INK, 4);
  if (f.sly) return line(`M ${x - 11} ${y + 3} Q ${x + 2} ${y + 7} ${x + 13} ${y - 4}`, INK, 3.4) + line(`M ${x + 11} ${y - 7} q 4 2 4.500 6`, INK, 2.2);
  return line(`M ${x - 11} ${y} Q ${x} ${y + 8} ${x + 11} ${y}`, INK, 3.2);
}

function face(f: Face, mood: LeaderMood): string {
  const blush = mood === 'angry' ? 'rgba(200,60,40,0.38)' : 'rgba(218,110,90,0.3)';
  const cheeks = [-1, 1].map((s) => `<ellipse cx="${f.x + s * (f.spread + 7)}" cy="${f.y + 15}" rx="9" ry="5" fill="${blush}"/>`).join('');
  const nose = line(`M ${f.x + 1} ${f.y + 3} Q ${f.x + 7} ${f.y + 15} ${f.x - 2} ${f.y + 17}`, 'rgba(90,45,25,0.55)', 3);
  return cheeks + nose + eyesAndBrows(f, mood) + mouth(f, mood);
}

function you(mood: LeaderMood): string {
  const skin = '#d9a074';
  const shade = '#b97f57';
  const hair = '#4a2c1d';
  const coat = '#2c9a94';
  const coatDark = '#1c6d69';
  return (
    // Hair blown to the right
    shape('M 70 144 Q 52 96 80 62 Q 106 30 150 44 Q 172 36 196 40 Q 188 50 180 54 Q 204 56 214 72 Q 192 70 182 76 Q 196 96 186 112 Q 182 130 170 144 Z', hair) +
    shape('M 26 244 Q 32 190 82 176 L 158 176 Q 208 190 214 244 Z', coat) +
    shape('M 100 176 L 140 176 L 120 222 Z', '#f6ecd2', THIN) +
    shape('M 82 174 L 104 174 L 120 224 L 92 204 Z', coatDark) +
    shape('M 158 174 L 136 174 L 120 224 L 148 204 Z', coatDark) +
    shape('M 105 150 L 135 150 L 137 180 Q 120 190 103 180 Z', shade, THIN) +
    // Chain of office
    line('M 66 188 Q 80 232 120 230 Q 160 232 174 188', INK, 11) +
    line('M 66 188 Q 80 232 120 230 Q 160 232 174 188', GOLD, 6.5) +
    line('M 66 188 Q 80 232 120 230 Q 160 232 174 188', '#a87722', 6.5, 'stroke-dasharray="1.500 9"') +
    dot(120, 229, 13, GOLD, THIN) + dot(120, 229, 6, coat, THIN) +
    dot(73, 119, 10, shade, THIN) + dot(167, 119, 10, skin, THIN) +
    shape('M 74 102 Q 74 62 120 60 Q 166 62 166 102 L 165 124 Q 160 166 120 170 Q 80 166 75 124 Z', skin) +
    face({ x: 120, y: 112, spread: 21, mouth: 144, eye: '#2f4a45', brow: hair, browW: 4.6 }, mood) +
    // Swept fringe and loose strands
    shape('M 70 116 Q 62 66 108 52 Q 154 40 176 70 Q 190 72 202 66 Q 196 88 172 92 Q 176 106 170 118 Q 164 90 144 78 Q 126 100 80 98 Q 74 104 70 116 Z', hair) +
    line('M 90 68 Q 120 54 152 62', '#7a4d30', 5.5) +
    line('M 118 50 Q 128 30 150 30', hair, 7) +
    line('M 184 100 Q 198 104 210 98', hair, 4.5)
  );
}

function maren(mood: LeaderMood): string {
  const skin = '#a96f4b';
  const shade = '#8a5638';
  const hair = '#241a1c';
  const sea = '#1f6f93';
  const seaDark = '#154c68';
  const pearl = '#fdf6ea';
  return (
    // Full dark curls behind
    shape('M 66 100 Q 44 122 58 144 Q 46 170 70 182 Q 82 196 100 184 L 140 184 Q 158 196 170 182 Q 194 170 182 144 Q 196 122 174 100 Z', hair) +
    shape('M 28 244 Q 36 190 84 176 L 156 176 Q 204 190 212 244 Z', sea) +
    shape('M 52 244 Q 60 206 88 184 L 100 244 Z', seaDark, THIN) +
    shape('M 188 244 Q 180 206 152 184 L 140 244 Z', seaDark, THIN) +
    shape('M 104 148 L 136 148 L 138 180 Q 120 192 102 180 Z', shade, THIN) +
    // Gold collar with a shell
    shape('M 80 174 Q 120 196 160 174 Q 168 210 120 218 Q 72 210 80 174 Z', GOLD) +
    line('M 86 190 Q 120 208 154 190', '#a87722', 3) +
    shape('M 120 204 Q 100 212 106 230 L 114 228 L 120 236 L 126 228 L 134 230 Q 140 212 120 204 Z', '#f6c9a8', THIN) +
    line('M 120 208 L 120 232 M 112 214 L 115 227 M 128 214 L 125 227', '#c07d60', 2) +
    shape('M 76 106 Q 76 70 120 68 Q 164 70 164 106 L 162 128 Q 154 160 120 170 Q 86 160 78 128 Z', skin) +
    face({ x: 120, y: 112, spread: 20, mouth: 144, eye: '#2a1a14', brow: hair, browW: 3.8, lip: '#9c3148', sly: true }, mood) +
    shape('M 74 124 Q 66 78 110 74 Q 96 96 82 100 Q 76 110 74 124 Z', hair, THIN) +
    shape('M 166 124 Q 174 78 122 74 Q 140 94 156 98 Q 164 108 166 124 Z', hair, THIN) +
    // Pearl earrings
    [74, 166].map((x) => dot(x, 138, 6, pearl, THIN) + dot(x, 154, 8.5, pearl, THIN) + dot(x - 2.5, 151, 2.4, '#fff')).join('') +
    // Feather, then the wide merchant hat over it
    shape('M 150 56 Q 156 14 222 8 Q 232 18 216 22 Q 228 30 206 36 Q 212 46 188 48 Q 182 62 156 66 Z', '#f4e7c6') +
    line('M 152 62 Q 172 30 220 12', '#c48a1c', 3.2) +
    shape('M 76 68 Q 78 26 118 24 Q 164 24 166 68 Z', sea) +
    shape('M 76 56 Q 120 44 166 56 L 167 72 Q 120 60 75 72 Z', GOLD, THIN) +
    shape('M 30 88 Q 46 62 120 62 Q 196 62 214 80 Q 190 94 160 86 Q 120 74 82 86 Q 52 96 30 88 Z', seaDark) +
    line('M 40 84 Q 62 68 120 68 Q 178 68 204 80', GOLD, 3.4) +
    shape('M 104 62 Q 104 42 120 40 Q 136 42 136 62 Q 128 66 120 63 Q 112 66 104 62 Z', '#f6c9a8', THIN) +
    line('M 120 44 L 120 62 M 111 48 L 114 61 M 129 48 L 126 61', '#c07d60', 2)
  );
}

function brakk(mood: LeaderMood): string {
  const skin = '#e6ab85';
  const beard = '#a14f26';
  const beardDark = '#7a3718';
  const iron = '#8f9ba3';
  const ironDark = '#5f6a73';
  const bone = '#f1e3c0';
  const red = '#b8402f';
  const fur = '#8a6a4c';
  return (
    // Huge red cloak and fur mantle
    shape('M -4 244 Q -2 164 56 146 L 184 146 Q 242 164 244 244 Z', red) +
    line('M 30 244 Q 34 204 52 184 M 210 244 Q 206 204 188 184', '#8c2c20', 5) +
    shape('M 2 190 L 14 176 L 12 162 L 30 160 L 36 144 L 56 150 L 68 138 L 84 156 L 100 184 L 82 190 L 66 182 L 54 196 L 38 184 L 22 196 Z', fur) +
    shape('M 238 190 L 226 176 L 228 162 L 210 160 L 204 144 L 184 150 L 172 138 L 156 156 L 140 184 L 158 190 L 174 182 L 186 196 L 202 184 L 218 196 Z', fur) +
    dot(54, 208, 11, GOLD, THIN) + dot(186, 208, 11, GOLD, THIN) +
    shape('M 68 92 L 172 92 L 176 136 Q 166 176 120 180 Q 74 176 64 136 Z', skin) +
    face({ x: 120, y: 115, spread: 23, mouth: 150, eye: '#3b2a22', brow: beardDark, browW: 6.5 }, mood) +
    // Beard with two braids, open around the mouth
    `<g transform="translate(0 6)">` +
    shape('M 64 122 Q 60 182 88 200 Q 120 224 152 200 Q 180 182 176 122 Q 166 150 148 140 Q 134 130 120 134 Q 106 130 92 140 Q 74 150 64 122 Z M 100 140 Q 98 164 120 166 Q 142 164 140 140 Q 130 134 120 137 Q 110 134 100 140 Z', beard).replace('/>', ' fill-rule="evenodd"/>') +
    mouth({ x: 120, y: 115, spread: 23, mouth: 144, eye: '', brow: '', browW: 0 }, mood) +
    shape('M 120 130 Q 106 128 92 144 Q 84 154 80 146 Q 84 164 100 156 Q 112 150 120 140 Q 128 150 140 156 Q 156 164 160 146 Q 156 154 148 144 Q 134 128 120 130 Z', beard, THIN) +
    `</g>` +
    [96, 144]
      .map((x) =>
        `<ellipse cx="${x}" cy="200" rx="11" ry="9" fill="${beard}" ${THIN}/><ellipse cx="${x}" cy="214" rx="9.500" ry="8" fill="${beard}" ${THIN}/>` +
        `<rect x="${x - 8}" y="220" width="16" height="8" rx="3" fill="${GOLD}" ${THIN}/>` +
        shape(`M ${x - 6} 228 L ${x - 9} 242 L ${x} 236 L ${x + 9} 242 L ${x + 6} 228 Z`, beard, THIN))
      .join('') +
    line('M 108 182 Q 120 188 132 182 M 80 168 Q 86 180 96 184 M 160 168 Q 154 180 144 184', beardDark, 3.4) +
    // Scar through the left eye
    line('M 84 98 L 91 105 M 101 126 L 111 140', '#fbe0d0', 6.5) +
    line('M 84 98 L 91 105 M 101 126 L 111 140', '#a5483a', 2.8) +
    // Iron helm with horns and a red crest
    shape('M 70 62 Q 38 60 26 14 Q 50 38 82 40 Z', bone) +
    shape('M 170 62 Q 202 60 214 14 Q 190 38 158 40 Z', bone) +
    shape('M 104 34 Q 108 2 140 4 Q 164 8 170 28 Q 146 20 134 40 Z', red) +
    shape('M 62 96 Q 58 28 120 28 Q 182 28 178 96 Q 150 82 120 84 Q 90 82 62 96 Z', iron) +
    line('M 78 58 Q 92 40 112 37', '#cfd8dd', 5) +
    shape('M 112 30 L 128 30 L 127 84 Q 120 90 113 84 Z', ironDark, THIN) +
    shape('M 60 80 Q 120 62 180 80 L 179 97 Q 120 78 61 97 Z', ironDark) +
    [74, 96, 144, 166].map((x, i) => dot(x, i === 0 || i === 3 ? 85 : 78, 3.2, '#d5dde2', `stroke="${INK}" stroke-width="1.4"`)).join('')
  );
}

function suri(mood: LeaderMood): string {
  const skin = '#c89068';
  const shade = '#a8714d';
  const grey = '#dcd8cf';
  const greyDark = '#aaa59b';
  const leaf = '#5b9a3c';
  const leafDark = '#3f7428';
  const wood = '#9a6a3c';
  const flower = (x: number, y: number, c: string, r = 7) =>
    [0, 1, 2, 3, 4].map((i) => dot(+(x + r * Math.cos((i * 2 * Math.PI) / 5 - 1.57)).toFixed(1), +(y + r * Math.sin((i * 2 * Math.PI) / 5 - 1.57)).toFixed(1), r * 0.78, c, `stroke="${INK}" stroke-width="1.8"`)).join('') +
    dot(x, y, r * 0.62, '#f0c23e', `stroke="${INK}" stroke-width="1.6"`);
  return (
    // Staff
    line('M 208 246 L 204 80 Q 202 48 222 50 Q 236 56 226 68', INK, 14) +
    line('M 208 246 L 204 80 Q 202 48 222 50 Q 236 56 226 68', wood, 8) +
    shape('M 204 96 Q 180 94 178 74 Q 200 72 204 96 Z', leaf, THIN) +
    shape('M 60 110 Q 58 60 120 56 Q 182 60 180 110 L 178 160 L 62 160 Z', greyDark) +
    shape('M 32 244 Q 40 188 86 174 L 154 174 Q 200 188 208 244 Z', leaf) +
    shape('M 90 176 L 150 176 L 120 222 Z', '#efe2c2', THIN) +
    shape('M 40 214 Q 56 180 92 170 L 128 224 L 108 244 L 36 244 Z', leafDark) +
    shape('M 200 214 Q 184 180 148 170 L 106 230 L 128 244 L 204 244 Z', leaf) +
    line('M 50 224 Q 76 222 104 236 M 190 222 Q 164 224 140 240', '#a9d17a', 4) +
    shape('M 105 148 L 135 148 L 136 176 Q 120 186 104 176 Z', shade, THIN) +
    shape('M 70 110 Q 72 70 120 68 Q 168 70 170 110 Q 174 148 154 160 Q 140 172 120 172 Q 100 172 86 160 Q 66 148 70 110 Z', skin) +
    face({ x: 120, y: 114, spread: 21, mouth: 147, eye: '#3a2a20', brow: greyDark, browW: 4.8 }, mood) +
    // Laugh lines
    line('M 86 108 l -8 -3 M 86 116 l -8 3 M 154 108 l 8 -3 M 154 116 l 8 3 M 98 134 Q 90 146 96 158 M 142 134 Q 150 146 144 158 M 102 86 Q 120 81 138 86', '#8a5636', 2.2) +
    // Parted grey hair
    shape('M 66 130 Q 54 66 120 60 Q 186 66 174 130 Q 166 94 140 86 Q 126 82 121 70 Q 114 84 98 88 Q 74 96 66 130 Z', grey) +
    // Long braid over one shoulder
    `<g transform="translate(-6 4)">` +
    shape('M 66 120 Q 52 146 64 164 Q 58 184 74 196 Q 72 214 88 224 L 104 218 Q 104 202 92 194 Q 98 178 86 166 Q 94 148 82 136 Q 84 126 80 116 Z', grey) +
    line('M 60 146 L 74 154 L 86 142 M 62 166 L 76 176 L 90 164 M 70 192 L 82 200 L 94 190 M 80 212 L 90 216 L 102 208', greyDark, 3.4) +
    `<rect x="85" y="218" width="22" height="9" rx="3" transform="rotate(-28 96 222)" fill="${GOLD}" ${THIN}/>` +
    shape('M 90 229 L 90 246 L 99 238 L 110 244 L 104 225 Z', grey, THIN) +
    `</g>` +
    // Flower crown
    line('M 68 86 Q 120 44 172 86', leafDark, 8) +
    [[80, 76, -40], [104, 62, -15], [140, 62, 20], [163, 76, 45]]
      .map(([x, y, a]) => `<ellipse cx="${x}" cy="${y - 2}" rx="11" ry="5.500" transform="rotate(${a} ${x} ${y})" fill="${leaf}" ${THIN}/>`)
      .join('') +
    flower(91, 68, '#f7f1e4', 7) + flower(122, 60, '#ef8f9d', 9) + flower(153, 69, '#f7f1e4', 7) + flower(70, 90, '#ef8f9d', 6)
  );
}

function olin(mood: LeaderMood): string {
  const skin = '#f0d2b8';
  const shade = '#d3ae92';
  const hair = '#2f2a3a';
  const robe = '#7a5bb5';
  const robeDark = '#553c86';
  const brass = '#d9a62e';
  const ink = '#29305c';
  const star = (x: number, y: number, r: number) => {
    const pts = Array.from({ length: 10 }, (_, i) => {
      const k = i % 2 ? r * 0.45 : r;
      return `${(x + k * Math.sin((i * Math.PI) / 5)).toFixed(1)},${(y - k * Math.cos((i * Math.PI) / 5)).toFixed(1)}`;
    });
    return `<polygon points="${pts.join(' ')}" fill="#ffd75e" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>`;
  };
  return (
    shape('M 84 100 Q 72 150 82 176 L 96 164 L 144 164 L 158 176 Q 168 150 156 100 Z', hair) +
    // Narrow shoulders and a tall standing collar
    shape('M 52 244 Q 62 196 100 182 L 140 182 Q 178 196 188 244 Z', robe) +
    shape('M 76 160 L 120 200 L 164 160 L 160 198 L 120 232 L 80 198 Z', robeDark) +
    star(80, 222, 9) + star(150, 234, 8) + star(120, 240, 5) +
    shape('M 110 154 L 130 154 L 131 188 L 120 198 L 109 188 Z', shade, THIN) +
    dot(87, 121, 8, shade, THIN) + dot(153, 121, 8, skin, THIN) +
    shape('M 90 92 Q 92 80 120 80 Q 148 80 150 92 L 150 134 Q 144 160 128 174 Q 120 180 112 174 Q 96 160 90 134 Z', skin) +
    face({ x: 120, y: 112, spread: 16, mouth: 148, eye: '#43355f', brow: hair, browW: 3.6 }, mood) +
    shape('M 114 168 Q 120 171 126 168 Q 125 182 120 192 Q 115 182 114 168 Z', hair, THIN) +
    // Round glasses
    [104, 136].map((x) => dot(x, 113, 13.5, 'rgba(225,242,255,0.2)', `stroke="${brass}" stroke-width="3.6"`) + line(`M ${x - 8} 107 q 3 -5 8 -5`, '#fff', 2.2, 'opacity="0.8"')).join('') +
    line('M 116 111 Q 120 107 124 111 M 91 111 L 85 110 M 149 111 L 155 110', brass, 3.2) +
    // Tall pointed cap
    shape('M 84 86 Q 100 44 128 14 Q 146 -2 176 16 Q 152 16 148 28 Q 152 56 156 86 Z', robe) +
    shape('M 128 14 Q 146 -2 176 16 Q 158 14 150 24 Z', robeDark, THIN) +
    star(176, 18, 8) + star(120, 56, 10) + star(139, 36, 5) +
    shape('M 70 96 Q 120 68 170 96 Q 120 84 70 96 Z', robeDark) +
    line('M 86 85 Q 120 73 154 85', brass, 6) +
    // Brass telescope in an inky hand
    `<g transform="rotate(-62 190 190)"><rect x="142" y="181" width="44" height="18" rx="3" fill="#b4832a" ${THIN}/><rect x="182" y="178" width="34" height="24" rx="3" fill="${brass}" ${THIN}/><rect x="214" y="175" width="18" height="30" rx="4" fill="#f0c04a" ${THIN}/><path d="M 186 184 L 212 184" stroke="#fbe6a4" stroke-width="3" stroke-linecap="round"/></g>` +
    shape('M 154 214 Q 158 200 174 202 L 190 208 Q 194 224 180 232 Q 160 236 154 214 Z', skin, THIN) +
    line('M 174 212 L 189 214 M 172 221 L 186 225', INK, 2) +
    dot(184, 210, 4, ink) + dot(178, 227, 3, ink) + dot(166, 207, 2.2, ink) +
    shape('M 150 244 L 156 218 Q 172 228 186 224 L 190 244 Z', robeDark)
  );
}

const ART: Record<LeaderId, (mood: LeaderMood) => string> = { you, maren, brakk, suri, olin };

export function renderLeader(id: LeaderId, mood: LeaderMood = 'calm'): string {
  return (
    `<svg viewBox="0 0 240 240" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">` +
    `<rect width="240" height="240" fill="${LEADERS[id].css}" opacity="0.2"/>` +
    `<circle cx="120" cy="112" r="104" fill="${LEADERS[id].css}" opacity="0.16"/>` +
    ART[id](mood) +
    `</svg>`
  );
}

/** Figure only, with no tinted backdrop, for placing over a scene. */
export function renderLeaderFigure(id: LeaderId, mood: LeaderMood = 'calm'): string {
  return (
    `<svg viewBox="0 0 240 240" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" overflow="visible">` +
    ART[id](mood) +
    `</svg>`
  );
}
