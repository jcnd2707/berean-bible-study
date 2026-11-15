/**
 * Scroll-driven show/hide of the mobile top bar (MOBILE_READING_FIRST_PLAN.md
 * Phase 2). Pure so it can be tested under node like the other helpers: the
 * shell feeds it each scroll position and renders `hidden`.
 *
 * The bar hides after a sustained scroll down and returns after a short scroll
 * up. Direction is measured from the point where it last reversed, so a
 * jittery finger doesn't flip it, and near the top it is always shown.
 */
export interface ChromeScrollState {
  hidden: boolean;
  /** scrollTop at the last change of direction. */
  anchor: number;
  lastTop: number;
  dir: "down" | "up" | null;
}

export interface ChromeScrollOptions {
  /** Distance scrolled down from the anchor before the bar hides. */
  hideAfter: number;
  /** Distance scrolled up from the anchor before the bar returns. */
  showAfter: number;
  /** Within this of the top the bar is always shown. */
  nearTop: number;
}

export const DEFAULT_CHROME_SCROLL: ChromeScrollOptions = {
  hideAfter: 48,
  showAfter: 24,
  nearTop: 24,
};

export const INITIAL_CHROME_SCROLL: ChromeScrollState = {
  hidden: false,
  anchor: 0,
  lastTop: 0,
  dir: null,
};

/**
 * @param maxTop the largest scrollTop the list can reach (scrollHeight -
 *   clientHeight). At the very bottom, rubber-band overscroll on iOS reports a
 *   bogus upward movement; positions there never change the bar.
 */
export function nextChromeScroll(
  state: ChromeScrollState,
  top: number,
  maxTop: number,
  opts: ChromeScrollOptions = DEFAULT_CHROME_SCROLL,
): ChromeScrollState {
  if (top <= opts.nearTop) {
    return { hidden: false, anchor: top, lastTop: top, dir: null };
  }
  const atBottom = maxTop > 0 && top >= maxTop - 2;
  if (atBottom || top === state.lastTop) {
    return { ...state, lastTop: top };
  }

  const dir = top > state.lastTop ? "down" : "up";
  let { hidden, anchor } = state;
  if (dir !== state.dir) anchor = state.lastTop;

  if (dir === "down" && top - anchor >= opts.hideAfter) hidden = true;
  if (dir === "up" && anchor - top >= opts.showAfter) hidden = false;

  return { hidden, anchor, lastTop: top, dir };
}
