import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isDesktopApp } from '../src/shell';
import { TOOL_KEYS } from '../src/ui/nuclear-ui';
import { POWER_KEYS } from '../src/ui/powers-logic';

/** WASD, Q and E belong to the camera (renderer.ts). */
const CAMERA = ['w', 'a', 's', 'd', 'q', 'e'];
const src = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('hotkeys', () => {
  it('leaves the camera keys alone', () => {
    const game = [...src('../src/ui/ui.ts').matchAll(/k === '([a-z])'/g)].map((m) => m[1]);
    const panels = /const panel = \(\{(.*?)\}/.exec(src('../src/ui/campaign/ui.ts'))![1];
    const campaign = [...panels.matchAll(/(\w):/g)].map((m) => m[1]);
    expect(game).toContain('f');
    expect(campaign.length).toBeGreaterThan(0);
    for (const k of [...game, ...campaign, ...POWER_KEYS, ...Object.values(TOOL_KEYS)]) expect(CAMERA).not.toContain(k);
  });
});

describe('desktop app', () => {
  it('is Tauri on a computer only', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
    expect(isDesktopApp(true, mac, 0)).toBe(true);
    expect(isDesktopApp(true, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10)).toBe(true);
    expect(isDesktopApp(false, mac, 0)).toBe(false);
    expect(isDesktopApp(true, mac, 5)).toBe(false); // iPad
    expect(isDesktopApp(true, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', 5)).toBe(false);
    expect(isDesktopApp(true, 'Mozilla/5.0 (Linux; Android 15)', 5)).toBe(false);
  });
});
