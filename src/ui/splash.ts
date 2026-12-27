// The launch splash of a DLSS build: NVIDIA's licence asks for a credit there.
import { el } from './dom';

/** Set by scripts/build-windows.ps1 when DLSS is built in. */
export const dlssBuild = (): boolean => import.meta.env.VITE_DLSS === '1';

const SHOWN_MS = 2500;

/** Covers the title for a moment at launch; a click or any key skips it. */
export function showSplash(parent: HTMLElement): void {
  if (!dlssBuild()) return;
  const layer = el('div', 'gt-splash show');
  layer.append(el('div', 'gt-splash-name', 'Grid Town'), el('div', 'gt-splash-credit', 'Uses NVIDIA DLSS'));
  const close = (): void => {
    clearTimeout(timer);
    window.removeEventListener('keydown', close, true);
    layer.remove();
  };
  const timer = setTimeout(close, SHOWN_MS);
  window.addEventListener('keydown', close, true);
  layer.addEventListener('click', close);
  parent.appendChild(layer);
}
