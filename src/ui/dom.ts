export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

/** Only touch the DOM when the text actually changed. */
export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** Signed number with a real minus sign. */
export function signed(v: number): string {
  return v > 0 ? `+${v}` : v < 0 ? `\u2212${Math.abs(v)}` : '0';
}

export function tone(v: number): 'pos' | 'neg' | 'zero' {
  return v > 0 ? 'pos' : v < 0 ? 'neg' : 'zero';
}

/** Rough paper edge filters, referenced from CSS as url(#gt-torn). */
export const DEFS_SVG = `<svg class="gt-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>
<filter id="gt-torn" x="-4%" y="-4%" width="108%" height="108%">
<feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="3" seed="7" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="8" xChannelSelector="R" yChannelSelector="G"/>
</filter>
<filter id="gt-torn-sm" x="-6%" y="-6%" width="112%" height="112%">
<feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="3" result="n"/>
<feDisplacementMap in="SourceGraphic" in2="n" scale="4" xChannelSelector="R" yChannelSelector="G"/>
</filter>
</defs></svg>`;

const stroke = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

export const ICON = {
  sound: `<svg viewBox="0 0 24 24" width="18" height="18" ${stroke}><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg>`,
  muted: `<svg viewBox="0 0 24 24" width="18" height="18" ${stroke}><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>`,
  help: `<svg viewBox="0 0 24 24" width="18" height="18" ${stroke}><circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .9-1 1.6v.5"/><circle cx="12" cy="16.9" r="0.6" fill="currentColor"/></svg>`,
  menu: `<svg viewBox="0 0 24 24" width="18" height="18" ${stroke}><path d="M5 7h14M5 12h14M5 17h14"/></svg>`,
  graphics: `<svg viewBox="0 0 24 24" width="18" height="18" ${stroke}><path d="M4 7h4M12 7h8M4 12h10M18 12h2M4 17h6M14 17h6"/><circle cx="10" cy="7" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="12" cy="17" r="2"/></svg>`,
  dice: `<svg viewBox="0 0 24 24" width="17" height="17" ${stroke}><rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.1" fill="currentColor"/><circle cx="15" cy="15" r="1.1" fill="currentColor"/><circle cx="15" cy="9" r="1.1" fill="currentColor"/><circle cx="9" cy="15" r="1.1" fill="currentColor"/></svg>`,
  coin: `<svg viewBox="0 0 24 24" width="18" height="18"><circle cx="12" cy="12" r="10" fill="#d9a62e" stroke="#8a6212" stroke-width="1.6"/><circle cx="12" cy="12" r="6.6" fill="none" stroke="#f6d77a" stroke-width="1.5"/><path d="M9.5 8.2a4.6 4.6 0 0 1 3-1" stroke="#fff3c4" stroke-width="1.5" stroke-linecap="round" fill="none"/></svg>`,
  undo: `<svg viewBox="0 0 24 24" width="17" height="17" ${stroke}><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>`,
  bulb: `<svg viewBox="0 0 24 24" width="20" height="20" ${stroke}><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z" fill="#f2cf6b"/></svg>`,
  resident: `<svg viewBox="0 0 20 20" width="16" height="16"><circle cx="10" cy="10" r="9" fill="#f0c9a0" stroke="#7a5230" stroke-width="1.3"/><circle cx="7" cy="9" r="1.1" fill="#3a2a1a"/><circle cx="13" cy="9" r="1.1" fill="#3a2a1a"/><path d="M6.6 12.6q3.4 2.6 6.8 0" fill="none" stroke="#3a2a1a" stroke-width="1.3" stroke-linecap="round"/><path d="M2.5 8.5Q10 -2 17.5 8.5Q10 4.5 2.5 8.5z" fill="#b65a3b"/></svg>`,
  seal: `<svg viewBox="0 0 48 48" width="44" height="44"><circle cx="24" cy="24" r="21" fill="#b65a3b"/><circle cx="24" cy="24" r="17" fill="none" stroke="#f4ead2" stroke-width="1.6" stroke-dasharray="2.5 2.5"/><path d="M24 12l3.4 7.2 7.8 1-5.7 5.4 1.5 7.8L24 29.6l-7 3.8 1.5-7.8-5.7-5.4 7.8-1z" fill="#f4ead2"/></svg>`,
};

/**
 * Modals never scroll: if a card is taller (or wider) than the window, shrink the whole card with CSS
 * zoom so it shows at once. Open cards refit when the window is resized.
 */
export function fitToScreen(card: HTMLElement): void {
  card.style.zoom = '';
  const h = card.offsetHeight;
  const w = card.offsetWidth;
  if (!h || !w) return;
  const z = Math.min(1, (window.innerHeight - 24) / h, (window.innerWidth - 16) / w);
  if (z < 1) card.style.zoom = z.toFixed(3);
  fitted.add(card);
}

const fitted = new Set<HTMLElement>();
window.addEventListener('resize', () => {
  for (const c of fitted) {
    if (!c.isConnected) fitted.delete(c);
    else if (c.offsetParent) fitToScreen(c);
  }
});
