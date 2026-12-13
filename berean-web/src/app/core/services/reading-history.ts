/**
 * The places you jumped away from, so you can go back (newest last). Pure so it can be unit tested
 * without the DOM/localStorage; NavigationStateService holds the list, ReadingPositionService
 * saves it per profile.
 */
export interface HistoryPlace {
  book: string;
  chapter: number;
  /** The verse you had selected, if any. */
  verse: number | null;
  /** The verse at the top of the screen, used to scroll back when nothing was selected. */
  topVerse: number | null;
}

export const HISTORY_LIMIT = 50;

interface Chapter {
  book: string;
  chapter: number;
}

function sameChapter(a: Chapter, b: Chapter): boolean {
  return a.book === b.book && a.chapter === b.chapter;
}

/** Saves `from` when moving to `to` leaves the chapter; a move within a chapter saves nothing. */
export function recordJump(
  history: readonly HistoryPlace[],
  from: HistoryPlace,
  to: Chapter,
): readonly HistoryPlace[] {
  if (sameChapter(from, to)) return history;
  const last = history[history.length - 1];
  const kept = last && sameChapter(last, from) ? history.slice(0, -1) : history;
  return [...kept, from].slice(-HISTORY_LIMIT);
}

/**
 * Where "back" goes from `current`: the newest place in another chapter, plus what's left once it
 * is taken. Entries for the chapter you're already in are skipped, so back always moves.
 */
export function backFrom(
  history: readonly HistoryPlace[],
  current: Chapter,
): { place: HistoryPlace; rest: readonly HistoryPlace[] } | null {
  for (let i = history.length - 1; i >= 0; i--) {
    if (!sameChapter(history[i], current)) return { place: history[i], rest: history.slice(0, i) };
  }
  return null;
}

/** The verse to show for a place: the selected one, else the top one unless it's just verse 1. */
export function placeVerse(place: HistoryPlace): number | null {
  if (place.verse !== null) return place.verse;
  return place.topVerse !== null && place.topVerse > 1 ? place.topVerse : null;
}

/** Reads a saved history, dropping anything that isn't a place. */
export function parseHistory(saved: string | null): HistoryPlace[] {
  if (!saved) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(saved);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const verseOrNull = (v: unknown) => (typeof v === "number" ? v : null);
  return parsed
    .filter((p) => p && typeof p.book === "string" && typeof p.chapter === "number")
    .map((p) => ({
      book: p.book,
      chapter: p.chapter,
      verse: verseOrNull(p.verse),
      topVerse: verseOrNull(p.topVerse),
    }))
    .slice(-HISTORY_LIMIT);
}
