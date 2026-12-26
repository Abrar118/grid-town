/** Touch: drag a building card onto the island. The preview follows the finger; letting go builds there. */
const CARDS = '.gt-card, [data-pal-kind], .gt-cp-card';
const START_PX = 10;
/** The aim point sits above the finger, so the finger does not hide the hex. */
const LIFT_PX = 48;

export interface DragTarget {
  /** Previews the picked building at a point of the page; null ends the preview. */
  aim(at: { x: number; y: number } | null): void;
  drop(at: { x: number; y: number }): void;
}

/** Drops the click that follows the pointerup being handled now. */
export function eatClick(): void {
  const eat = (e: Event): void => {
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  window.addEventListener('click', eat, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 60);
}

export function installCardDrag(root: HTMLElement, scene: HTMLElement, target: DragTarget): void {
  let press: { id: number; x: number; y: number; card: HTMLElement } | null = null;
  let dragging = false;

  /** The aim point, or null over the menus (letting go there builds nothing). */
  const aimPoint = (e: PointerEvent): { x: number; y: number } | null => {
    const at = { x: e.clientX, y: e.clientY - LIFT_PX };
    const under = document.elementFromPoint(at.x, at.y);
    return under && scene.contains(under) ? at : null;
  };
  const stop = (): void => {
    if (dragging) {
      target.aim(null);
      root.classList.remove('gt-dragging');
    }
    press = null;
    dragging = false;
  };

  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || press) return;
    const card = (e.target as Element).closest<HTMLElement>(CARDS);
    if (card) press = { id: e.pointerId, x: e.clientX, y: e.clientY, card };
  });
  window.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    if (!dragging) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < START_PX) return;
      // Picking goes through the card's own click, so every mode keeps its rules (cost, phase, sounds).
      if (!press.card.classList.contains('selected')) press.card.click();
      dragging = true;
      root.classList.add('gt-dragging');
    }
    target.aim(aimPoint(e));
  });
  window.addEventListener('pointerup', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const at = dragging && press.card.classList.contains('selected') ? aimPoint(e) : null;
    // A drag that ends on its own card must not also count as a tap, which would put the card away.
    if (dragging) eatClick();
    stop();
    if (at) target.drop(at);
  });
  window.addEventListener('pointercancel', (e) => {
    if (e.pointerId === press?.id) stop();
  });
}
