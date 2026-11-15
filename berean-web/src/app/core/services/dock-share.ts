/**
 * Width maths for the docked study column (MOBILE_READING_FIRST_PLAN.md
 * Phase 4): what fraction of the shell the column takes on a landscape tablet,
 * how a drag changes it, and how it is read back from localStorage. Pure, so
 * it is tested under node like the other helpers. The share is remembered per
 * orientation under the same `berean_tabletStudyShare_*` keys the old tablet
 * shell used, so an existing choice carries over.
 */
export type DockOrientation = "portrait" | "landscape";

export const DOCK_SHARE_MIN = 0.2;
export const DOCK_SHARE_MAX = 0.8;
/** Neither side may get narrower than this, whatever the share says. */
export const DOCK_MIN_PX = 280;

export const DEFAULT_DOCK_SHARE: Record<DockOrientation, number> = {
  portrait: 0.5,
  landscape: 0.4,
};

export function dockShareKey(orientation: DockOrientation): string {
  return `berean_tabletStudyShare_${orientation}`;
}

export function clampShare(share: number): number {
  return Math.max(DOCK_SHARE_MIN, Math.min(DOCK_SHARE_MAX, share));
}

/** A stored value back into a usable share; anything unparseable falls back to the default. */
export function parseShare(stored: string | null, orientation: DockOrientation): number {
  const n = stored === null ? NaN : parseFloat(stored);
  return Number.isFinite(n) ? clampShare(n) : DEFAULT_DOCK_SHARE[orientation];
}

/**
 * The column's share after dragging its edge. Dragging left (negative `dx`)
 * grows the column. `total` is the shell width in px; the result also keeps
 * both sides at least DOCK_MIN_PX wide when the shell is wide enough for that.
 */
export function dragShare(startShare: number, dx: number, total: number): number {
  if (total <= 0) return clampShare(startShare);
  let lo = DOCK_SHARE_MIN;
  let hi = DOCK_SHARE_MAX;
  const pxShare = DOCK_MIN_PX / total;
  if (pxShare <= 0.5) {
    lo = Math.max(lo, pxShare);
    hi = Math.min(hi, 1 - pxShare);
  }
  return Math.max(lo, Math.min(hi, startShare - dx / total));
}
