/** Implemented in audio/sfx.ts with the Web Audio API, all sounds synthesised (no files). */
export interface SfxApi {
  /** Must be called from a user gesture before sounds play. */
  unlock(): void;
  setMuted(muted: boolean): void;
  select(): void;
  place(): void;
  grow(chainStep: number): void;
  chain(length: number): void;
  invalid(): void;
  seasonPassed(): void;
  seasonFailed(): void;
  policy(): void;
  win(): void;
  /** v2 */
  coin(): void;
  flood(): void;
  requestDone(): void;
  requestFailed(): void;
  landBought(): void;
  /** Fire: crackling flames, a building collapsing, and the hiss of putting it out. */
  crackle(): void;
  collapse(): void;
  hiss(): void;
  /** Soft looping ambience: sea, wind, birds, crickets, rain. */
  startAmbience(): void;
  setAmbience(look: { night: number; season: number; rain: number }): void;
}
