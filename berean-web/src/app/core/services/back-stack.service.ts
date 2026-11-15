import { Injectable, OnDestroy } from "@angular/core";

/** Closes an overlay. Returns `true` to say it only stepped down and is still open. */
export type BackCloser = () => boolean | void;

/**
 * Makes the Android back button close whatever overlay/sheet/drawer is on
 * screen instead of leaving the app (MOBILE_PLAN.md §4.4). Escape shares
 * `closeTopMost()` so both close the same thing the same way.
 *
 * Today's overlays are mutually exclusive (NavigationStateService only ever
 * has one of showSearch/showCompare/showNotesList/showBooks true at a time),
 * so this tracks a single active closer rather than a full stack. Switching
 * from one overlay straight to another calls `open()` again, which replaces
 * the current history entry in place — it does not pop-then-push, which
 * would race `history.back()`'s asynchronous navigation against the
 * synchronous `pushState` of whatever opens next.
 *
 * A closer may instead *step down* — the study sheet goes full → half → closed
 * (MOBILE_READING_FIRST_PLAN.md Phase 3) — by returning `true`: it stays the
 * registered closer and gets a fresh history entry, so the next press steps
 * again. That entry is pushed only once the previous one is already gone
 * (inside the popstate handler, or instead of calling history.back() for
 * Escape), which keeps clear of the race above.
 */
@Injectable({ providedIn: "root" })
export class BackStackService implements OnDestroy {
  private active: BackCloser | null = null;
  /**
   * `history.back()` calls we made that haven't produced their popstate yet.
   * Whatever opens in the meantime (a sheet opened in the same tick as an
   * overlay closing, e.g. resuming a session straight into Ask) pushes its
   * own entry synchronously; without this, our own pending back would pop
   * that new entry and close the thing that just opened. The popstate we
   * caused is swallowed, and the entry it lands on stands in for the new one.
   */
  private pendingBacks = 0;
  private readonly onPopState = () => {
    if (this.pendingBacks > 0) {
      this.pendingBacks--;
      return;
    }
    const closeFn = this.active;
    if (!closeFn) return;
    this.active = null;
    if (closeFn() === true) {
      this.active = closeFn;
      history.pushState({ bereanOverlay: true }, "");
    }
  };

  constructor() {
    window.addEventListener("popstate", this.onPopState);
  }

  ngOnDestroy(): void {
    window.removeEventListener("popstate", this.onPopState);
  }

  /**
   * Registers the overlay/sheet/drawer that just opened. `close` must be
   * idempotent; return `true` from it to stay registered after stepping down
   * instead of closing.
   */
  open(close: BackCloser): void {
    if (this.active) {
      history.replaceState({ bereanOverlay: true }, "");
    } else {
      history.pushState({ bereanOverlay: true }, "");
    }
    this.active = close;
  }

  /**
   * Call when the registered overlay closes some way other than the back
   * button (a visible ✕, Escape, selecting a result). No-ops if `closeFn`
   * isn't the currently-active one (e.g. it already lost a race to another
   * open()), so call sites can call this unconditionally on close.
   */
  close(closeFn: BackCloser): void {
    if (this.active !== closeFn) return;
    this.active = null;
    this.pendingBacks++;
    history.back();
  }

  /** Closes whatever's currently registered. Returns false if nothing was open. */
  closeTopMost(): boolean {
    const closeFn = this.active;
    if (!closeFn) return false;
    // A closer that only steps down stays registered and keeps its history entry.
    if (closeFn() === true) return true;
    this.close(closeFn);
    return true;
  }
}
