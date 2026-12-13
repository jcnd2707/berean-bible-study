/**
 * What the mobile overflow sheet offers, kept apart from
 * the component so the list can be tested against the desktop toolbar it has to replace.
 */

export type OverflowActionId =
  | "search"
  | "compare"
  | "progress"
  | "sessions"
  | "notes"
  | "books"
  | "profile";

export interface OverflowAction {
  id: OverflowActionId;
  label: string;
}

/** In the order they appear in the sheet. */
export const OVERFLOW_ACTIONS: readonly OverflowAction[] = [
  { id: "search", label: "Search" },
  { id: "compare", label: "Compare translations" },
  { id: "progress", label: "Reading progress" },
  { id: "sessions", label: "Study sessions" },
  { id: "notes", label: "All notes" },
  { id: "books", label: "Books" },
  { id: "profile", label: "Switch person" },
];

/** The settings rows below the actions. */
export type SettingId = "font" | "theme" | "strongs" | "perspective" | "dock" | "status";

/**
 * Where each button of the desktop toolbar lives on mobile: an overflow action, a setting, or
 * a control that never left the screen. "No feature the desktop toolbar exposes is
 * unreachable" is the Phase 5 acceptance; this is the list it is ticked against.
 */
export const TOOLBAR_ON_MOBILE: readonly { toolbar: string; mobile: OverflowActionId | `setting:${SettingId}` | "topbar" | "chapter-buttons" }[] = [
  { toolbar: "☰ Books & chapters", mobile: "topbar" },
  { toolbar: "◀ Previous chapter", mobile: "chapter-buttons" },
  { toolbar: "▶ Next chapter", mobile: "chapter-buttons" },
  { toolbar: "Reference box", mobile: "topbar" },
  { toolbar: "Compare", mobile: "compare" },
  { toolbar: "Search", mobile: "search" },
  { toolbar: "My Notes", mobile: "notes" },
  { toolbar: "Sessions", mobile: "sessions" },
  { toolbar: "Progress", mobile: "progress" },
  { toolbar: "Books", mobile: "books" },
  { toolbar: "Status", mobile: "setting:status" },
  { toolbar: "A− Decrease font size", mobile: "setting:font" },
  { toolbar: "A+ Increase font size", mobile: "setting:font" },
  { toolbar: "☽/☀ Reader theme", mobile: "setting:theme" },
];

/** " · 42%" after "Reading progress" once the book list has loaded and there are chapters to count. */
export function progressSuffix(totalChapters: number, percent: number): string {
  return totalChapters > 0 ? ` · ${percent}%` : "";
}
