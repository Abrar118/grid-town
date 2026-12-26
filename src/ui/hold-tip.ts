/** Touch has no hover: press and hold anything that has a hover name to read it. */
import { eatClick } from './card-drag';
import { el } from './dom';

const HOLD_MS = 380;
const MOVE_PX = 10;
/** Building cards show their full rules on a hold instead. */
const OWN_TIP = '.gt-card, [data-pal-kind]';

/** What the held thing is called, without the keyboard key a phone does not have. */
export function holdText(target: Element): string {
  const host = target.closest('[title], button[aria-label], [role="img"][aria-label]');
  if (!host || target.closest(OWN_TIP)) return '';
  const text = host.getAttribute('title') || host.getAttribute('aria-label') || '';
  return text.replace(/\s*\((?:[A-Z0-9]|Esc)\)/g, '').trim();
}

export function installHoldTips(root: HTMLElement): void {
  const tip = el('div', 'gt-hold-tip');
  tip.setAttribute('role', 'status');
  tip.hidden = true;
  root.appendChild(tip);
  let press: { id: number; x: number; y: number; timer: number } | null = null;

  const end = (): void => {
    if (press) window.clearTimeout(press.timer);
    press = null;
    tip.hidden = true;
  };
  const show = (target: Element, text: string): void => {
    const r = (target.closest('[title], [aria-label]') ?? target).getBoundingClientRect();
    tip.textContent = text;
    tip.hidden = false;
    const pad = 8;
    const x = Math.max(pad, Math.min(r.left + r.width / 2 - tip.offsetWidth / 2, window.innerWidth - tip.offsetWidth - pad));
    // Above the finger; under it only where the top bar leaves no room.
    const above = r.top - tip.offsetHeight - 12;
    tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(above > 50 ? above : r.bottom + 12)}px)`;
  };

  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    end();
    const target = e.target as Element;
    const text = holdText(target);
    if (text) press = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: window.setTimeout(() => show(target, text), HOLD_MS) };
  });
  window.addEventListener('pointermove', (e) => {
    if (press?.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > MOVE_PX) end();
  });
  window.addEventListener('pointerup', (e) => {
    if (press?.id !== e.pointerId) return;
    // Reading a name must not also press the button.
    if (!tip.hidden) eatClick();
    end();
  });
  window.addEventListener('pointercancel', (e) => {
    if (press?.id === e.pointerId) end();
  });
}
