/**
 * Snap and flick maths for the mobile study sheet (MOBILE_READING_FIRST_PLAN.md
 * Phase 3). Pure, in pixels, so it can be tested under node like the other
 * helpers: the shell measures its container, feeds in drag positions, and
 * renders whatever level comes back.
 *
 * Three rest heights — peek, half, full — plus "closed". Heights are measured
 * from the bottom edge of the container. A drag follows the finger; on release
 * a fast flick jumps one level in its direction, a slow release snaps to the
 * nearest level, and letting go well below peek closes the sheet.
 */
export type SheetLevel = "peek" | "half" | "full";
export type SheetRelease = SheetLevel | "closed";

export const SHEET_LEVELS: readonly SheetLevel[] = ["peek", "half", "full"];

export interface SheetHeights {
  peek: number;
  half: number;
  full: number;
}

export interface SheetSnapOptions {
  /** Fraction of the container for peek / half. */
  peekFraction: number;
  halfFraction: number;
  /** Peek never gets smaller than this: it has to show the handle, the tab strip and a line or two. */
  minPeek: number;
  /** Flicks at least this fast (px per ms) jump a level instead of snapping to the nearest. */
  flickVelocity: number;
  /** A slow release below this fraction of the peek height closes the sheet. */
  closeBelowPeek: number;
  /** Only samples this recent (ms) count towards the release velocity. */
  velocityWindowMs: number;
}

export const DEFAULT_SHEET_SNAP: SheetSnapOptions = {
  peekFraction: 0.2,
  halfFraction: 0.5,
  minPeek: 150,
  flickVelocity: 0.5,
  closeBelowPeek: 0.6,
  velocityWindowMs: 100,
};

/**
 * @param container height of the area the sheet slides within
 * @param topReserve space kept clear above a full sheet (the top bar)
 */
export function sheetHeights(
  container: number,
  topReserve: number,
  opts: SheetSnapOptions = DEFAULT_SHEET_SNAP,
): SheetHeights {
  const full = Math.max(0, container - topReserve);
  const half = Math.min(Math.round(container * opts.halfFraction), full);
  const peek = Math.min(Math.max(Math.round(container * opts.peekFraction), opts.minPeek), half);
  return { peek, half, full };
}

export function clampSheetHeight(height: number, heights: SheetHeights): number {
  return Math.max(0, Math.min(heights.full, height));
}

export function nearestLevel(height: number, heights: SheetHeights): SheetLevel {
  let best: SheetLevel = "peek";
  for (const level of SHEET_LEVELS) {
    if (Math.abs(heights[level] - height) < Math.abs(heights[best] - height)) best = level;
  }
  return best;
}

export interface SheetSample {
  /** Timestamp in ms. */
  t: number;
  /** Sheet height in px at that moment. */
  height: number;
}

/** Height change per ms over the most recent samples; positive while the sheet is growing. */
export function releaseVelocity(
  samples: readonly SheetSample[],
  opts: SheetSnapOptions = DEFAULT_SHEET_SNAP,
): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  const recent = samples.filter((s) => last.t - s.t <= opts.velocityWindowMs);
  const first = recent[0];
  const dt = last.t - first.t;
  return dt > 0 ? (last.height - first.height) / dt : 0;
}

/**
 * Where the sheet settles when the finger lifts.
 * @param from the level the drag started from
 * @param velocity px per ms, positive when the sheet was growing
 */
export function resolveRelease(
  height: number,
  velocity: number,
  from: SheetLevel,
  heights: SheetHeights,
  opts: SheetSnapOptions = DEFAULT_SHEET_SNAP,
): SheetRelease {
  const nearestIdx = SHEET_LEVELS.indexOf(nearestLevel(height, heights));
  const fromIdx = SHEET_LEVELS.indexOf(from);

  if (velocity >= opts.flickVelocity) {
    // A flick up goes one level beyond where it started, or further if the finger already did.
    const idx = Math.min(SHEET_LEVELS.length - 1, Math.max(fromIdx + 1, nearestIdx));
    return SHEET_LEVELS[idx];
  }
  if (velocity <= -opts.flickVelocity) {
    const idx = Math.min(fromIdx - 1, nearestIdx);
    return idx < 0 ? "closed" : SHEET_LEVELS[idx];
  }
  if (height < heights.peek * opts.closeBelowPeek) return "closed";
  return SHEET_LEVELS[nearestIdx];
}

/** One back-button or Escape press: full → half → closed (peek closes outright). */
export function stepDown(level: SheetLevel): SheetRelease {
  return level === "full" ? "half" : "closed";
}

/** A tap on the handle: peek → half → full, and full back to half. */
export function stepOnTap(level: SheetLevel): SheetLevel {
  if (level === "peek") return "half";
  return level === "half" ? "full" : "half";
}

/** The level a tool opens at: Ask is a conversation and wants room, the rest are glanced at. */
export function defaultLevelForTab(tab: string): SheetLevel {
  return tab === "ask" ? "full" : "half";
}
