// Pure breakpoint logic, kept separate from LayoutService so it can be unit
// tested without the Angular test bed (see tests/layout-classification.test.js).
//
// Classified by the viewport's shorter side, not raw width — width alone
// can't separate a phone from a tablet, because a phone rotated to
// landscape gets *wider* than a tablet held in portrait. See MOBILE_PLAN.md
// §1–2 for the measurements this is based on (phone 411×789, tablet
// 533×752).
export type Layout = "phone" | "tablet" | "desktop";

export const PHONE_MAX_SHORT_SIDE = 480;
export const DESKTOP_MIN_WIDTH = 1200;

export function classifyLayout(width: number, height: number): Layout {
  if (width >= DESKTOP_MIN_WIDTH) return "desktop";
  const shortSide = Math.min(width, height);
  return shortSide < PHONE_MAX_SHORT_SIDE ? "phone" : "tablet";
}

export type ShellKind = "desktop" | "phone";

/**
 * Which shell to render. Desktop gets the desktop shell; everything else —
 * phones and tablets in either orientation — gets the one mobile shell
 * (PhoneShellComponent; MOBILE_READING_FIRST_PLAN.md Phases 1 and 4).
 */
export function pickShell(layout: Layout): ShellKind {
  return layout === "desktop" ? "desktop" : "phone";
}

/**
 * Whether the mobile shell shows the study sheet as a right-hand column
 * instead of a bottom sheet (MOBILE_READING_FIRST_PLAN.md Phase 4): only on a
 * landscape tablet whose user opted in (`splitViewOnTablet`). Rotating to
 * portrait turns it back into a bottom sheet at the same tab.
 */
export function dockSheet(
  layout: Layout,
  orientation: "portrait" | "landscape",
  splitViewOnTablet: boolean,
): boolean {
  return layout === "tablet" && orientation === "landscape" && splitViewOnTablet;
}
