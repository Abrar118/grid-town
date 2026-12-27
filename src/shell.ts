// What the page needs from the window around it: fullscreen, exit, and no browser menu.
type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;

const tauri = (): Invoke | undefined => (window as unknown as { __TAURI_INTERNALS__?: { invoke: Invoke } }).__TAURI_INTERNALS__?.invoke;
const KEY = 'grid-town:fullscreen';

/** The Tauri app on a computer, not a phone or tablet (iPads call themselves "Macintosh" but have touch). */
export function isDesktopApp(hasTauri: boolean, ua: string, touchPoints: number): boolean {
  return hasTauri && !/Android|iPhone|iPad|iPod/.test(ua) && !(/Macintosh/.test(ua) && touchPoints > 1);
}

export const desktopApp = (): boolean => isDesktopApp(!!tauri(), navigator.userAgent, navigator.maxTouchPoints);

export const exitApp = (): void => void tauri()?.('exit_app');

/** iPhones have no fullscreen, and the mobile apps already fill the screen. */
export function canFullscreen(): boolean {
  if (tauri()) return desktopApp();
  return !!document.documentElement.requestFullscreen && !!document.exitFullscreen;
}

async function isFullscreen(): Promise<boolean> {
  const invoke = tauri();
  return invoke ? (await invoke('is_fullscreen')) === true : !!document.fullscreenElement;
}

const listeners: ((on: boolean) => void)[] = [];
const tell = (on: boolean): void => listeners.forEach((f) => f(on));

/** Calls `f` with the current state now and after every change. */
export function watchFullscreen(f: (on: boolean) => void): void {
  listeners.push(f);
  void isFullscreen().then(f);
}

/** Only the desktop app can go fullscreen again at launch, so only it remembers. */
function remember(on: boolean): void {
  if (tauri()) localStorage.setItem(KEY, on ? '1' : '0');
}

export async function setFullscreen(on: boolean): Promise<void> {
  const invoke = tauri();
  try {
    if (invoke) await invoke('set_fullscreen', { on });
    else if (on) await document.documentElement.requestFullscreen();
    else if (document.fullscreenElement) await document.exitFullscreen();
  } catch {
    return;
  }
  remember(on);
  // macOS animates the change, so trust the request; the resize below reads it again.
  tell(on);
}

/** Text fields keep their copy and paste menu. */
const TEXT_FIELDS = 'textarea, [contenteditable], input:not([type]), input[type="text"], input[type="search"], input[type="number"]';

export function initShell(): void {
  document.addEventListener('contextmenu', (e) => {
    if (!(e.target as Element).closest?.(TEXT_FIELDS)) e.preventDefault();
  });
  if (!canFullscreen()) return;

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'F11' || e.repeat) return;
    e.preventDefault();
    void isFullscreen().then((on) => setFullscreen(!on));
  });
  const reread = (): void =>
    void isFullscreen().then((on) => {
      remember(on);
      tell(on);
    });
  document.addEventListener('fullscreenchange', reread);
  if (!desktopApp()) return;

  // macOS leaves fullscreen on an Esc the page did not use; here Esc belongs to the game.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') e.preventDefault();
  }, true);
  // Leaving with the green button only shows up as a resize. Wait for the animation to end.
  let timer = 0;
  const watchResize = (): void =>
    window.addEventListener('resize', () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(reread, 800);
    });
  if (localStorage.getItem(KEY) === '1') void setFullscreen(true).then(watchResize);
  else watchResize();
}
