import {
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { BibleReaderComponent } from "../bible-reader/bible-reader.component";
import { RightPanelComponent } from "../right-panel/right-panel.component";
import { BookSidebarComponent } from "../book-sidebar/book-sidebar.component";
import {
  NavigationStateService,
  RightTab,
} from "../../core/services/navigation-state.service";
import { WordSelectionService } from "../../core/services/word-selection.service";
import { BackStackService } from "../../core/services/back-stack.service";
import { PreferencesService } from "../../core/services/preferences.service";
import { LayoutService } from "../../core/services/layout.service";
import { ProfileService } from "../../core/services/profile.service";
import { TranslationsService } from "../../core/services/translations.service";
import {
  ChromeScrollState,
  INITIAL_CHROME_SCROLL,
  nextChromeScroll,
} from "../../core/services/chrome-scroll";
import {
  SheetLevel,
  SheetSample,
  clampSheetHeight,
  releaseVelocity,
  resolveRelease,
  sheetHeights,
  stepDown,
  stepOnTap,
} from "../../core/services/sheet-snap";
import { dockSheet } from "../../core/services/layout-classification";
import {
  DockOrientation,
  DEFAULT_DOCK_SHARE,
  clampShare,
  dockShareKey,
  dragShare,
  parseShare,
} from "../../core/services/dock-share";
import { OverflowActionId } from "../../core/services/overflow-menu";
import { SearchPanelComponent } from "../search/search-panel.component";
import { ComparePanelComponent } from "../compare/compare-panel.component";
import { TranslationSheetComponent } from "./translation-sheet.component";
import { OverflowSheetComponent } from "./overflow-sheet.component";

/**
 * Mobile shell (MOBILE_PLAN.md §3, Phone): one view at a time behind a
 * bottom nav, since there's no room to show the reader alongside anything
 * else at 411px wide. Picked by AppComponent via pickShell() for phones and
 * tablets alike; only desktop gets its own shell
 * (MOBILE_READING_FIRST_PLAN.md Phases 1 and 4).
 *
 * The top bar is the reading-first one (MOBILE_READING_FIRST_PLAN.md Phase 2):
 * menu, reference chip, translation chip, overflow. It floats over the views
 * and hides on scroll-down (chrome-scroll.ts); the reader runs with
 * chrome="minimal" and insets its text by --chrome-top.
 *
 * Study tools are one bottom sheet over the reader (MOBILE_READING_FIRST_PLAN.md
 * Phase 3): RightPanel's tabs (Commentary, Notes, Cross-refs, Dictionary, Ask)
 * at peek / half / full, dragged by the handle row only so the text inside
 * can still scroll. Nothing else is docked, so the reader stays visible and
 * scrollable above it. The sheet is always mounted — closing it only hides
 * it — so an Ask answer keeps streaming and a note keeps its draft.
 *
 * Dock mode (MOBILE_READING_FIRST_PLAN.md Phase 4): on a landscape tablet whose
 * user turned on "Dock study panel" (splitViewOnTablet), the same sheet renders
 * as a right-hand column beside the reader instead of over it: same component,
 * same tab, same state, different placement. The column's left edge drags to
 * resize and the share is remembered (dock-share.ts); rotating to portrait
 * drops it back into a bottom sheet at whatever level it was left at.
 *
 * The ⋮ button and the bottom nav's More open the overflow sheet
 * (MOBILE_READING_FIRST_PLAN.md Phase 5): every feature the desktop toolbar has as a
 * button, plus the reading settings. Search and Compare open as full-height sheets over
 * the live reader rather than replacing its text; Notes, Sessions, Progress and Books
 * still use the reader's own overlays.
 *
 * Back / Escape steps the sheet down a level (full → half → closed) via a
 * step-down closer (see back-stack.service.ts). The back button otherwise
 * closes the single most-recently-opened thing, not a nested history: if
 * the sheet is open and the book picker opens over it, back closes the
 * picker and a second press leaves the sheet where it was.
 */
@Component({
  selector: "app-phone-shell",
  standalone: true,
  imports: [
    BibleReaderComponent,
    RightPanelComponent,
    BookSidebarComponent,
    SearchPanelComponent,
    ComparePanelComponent,
    TranslationSheetComponent,
    OverflowSheetComponent,
  ],
  template: `
    <div
      class="phone-shell"
      [class.phone-shell--light]="prefs.readerTheme() === 'light'"
    >
      <div class="views" #views [class.docked]="docked()">
       <div class="main">
        <!-- Reading-first top bar (MOBILE_READING_FIRST_PLAN.md Phase 2): floats
             over the views so hiding it on scroll never reflows the text. The
             reader (and each other view) reserves --chrome-top for it. -->
        <div
          #topbar
          class="phone-topbar"
          [class.hidden]="!barVisible()"
          [attr.inert]="barVisible() ? null : ''"
        >
          <button
            class="tb-icon"
            (click)="nav.toggleBookDrawer()"
            aria-label="Books and chapters"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
            </svg>
          </button>
          <button class="tb-ref" (click)="nav.toggleBookDrawer()">
            {{ referenceLabel() }}
          </button>
          <button
            class="tb-trans"
            (click)="openTranslations()"
            aria-label="Translation"
          >
            {{ translations.active()?.label ?? nav.moduleId() ?? "—" }}
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
              <path d="M2 3.5l3 3 3-3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <button
            class="tb-icon"
            [class.active]="showOverflow()"
            (click)="toggleOverflow()"
            aria-label="Menu and settings"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <circle cx="10" cy="4" r="1.7" /><circle cx="10" cy="10" r="1.7" /><circle cx="10" cy="16" r="1.7" />
            </svg>
          </button>
        </div>

        <div class="view">
          <app-bible-reader
            chrome="minimal"
            [bottomInset]="readerInset()"
            (contentScroll)="onReaderScroll($event)"
          />
        </div>

        <!-- Chapter buttons over the text; they fade while scrolling. Swipe
             and the Alt+arrow shortcuts still work. -->
        @if (showChapterButtons()) {
          @if (canGoPrev()) {
            <button
              class="chapter-btn chapter-btn--prev"
              [class.faded]="scrolling()"
              (click)="nav.prevChapter()"
              aria-label="Previous chapter"
            >
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <path d="M11 3L5 9l6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          }
          @if (canGoNext()) {
            <button
              class="chapter-btn chapter-btn--next"
              [class.faded]="scrolling()"
              (click)="nav.nextChapter()"
              aria-label="Next chapter"
            >
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <path d="M7 3l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          }
        }

       </div>

        <!-- Dock mode: the column's resize edge, between the reader and the sheet. -->
        @if (docked() && sheetLevel() !== null) {
          <div
            class="dock-handle"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize study panel"
            tabindex="0"
            [class.dragging]="dockDragging()"
            (pointerdown)="onDockPointerDown($event)"
            (pointermove)="onDockPointerMove($event)"
            (pointerup)="onDockPointerUp()"
            (pointercancel)="onDockPointerUp()"
            (keydown)="onDockKeydown($event)"
          >
            <div class="dock-grip"></div>
          </div>
        }

        <!-- Study sheet (Phase 3): always mounted, hidden when closed. No
             backdrop, so the reader above it stays live. Only the handle row
             drags; the tabs' content scrolls normally. Docked (Phase 4) it is
             a column instead, and the handle row is just a title bar. -->
        <div
          class="study-sheet"
          [class.closed]="sheetLevel() === null"
          [class.dragging]="dragHeight() !== null"
          [class.docked]="docked()"
          [style.height.px]="docked() ? null : sheetPx()"
          [style.width.%]="docked() ? dockShare() * 100 : null"
          [attr.inert]="sheetLevel() === null ? '' : null"
          role="dialog"
          aria-label="Study"
        >
          <div
            class="sheet-handle-row"
            (pointerdown)="onHandlePointerDown($event)"
            (pointermove)="onHandlePointerMove($event)"
            (pointerup)="onHandlePointerUp($event)"
            (pointercancel)="onHandlePointerUp($event)"
          >
            @if (canDock()) {
              <button
                class="sheet-dock"
                (click)="toggleDock()"
                [attr.aria-pressed]="docked()"
              >
                {{ docked() ? "Undock" : "Dock" }}
              </button>
            }
            @if (!docked()) {
              <div class="sheet-handle"></div>
            }
            <button class="sheet-close" (click)="closeSheet()" aria-label="Close study sheet">✕</button>
          </div>
          <div class="sheet-body">
            <app-right-panel [hostsDictionaryAndAsk]="true" />
          </div>
        </div>
      </div>

      <!-- Search and Compare (Phase 5): full-height sheets over the live reader. -->
      @if (nav.showSearch()) {
        <div class="full-sheet" role="dialog" aria-label="Search">
          <app-search-panel (navigate)="nav.closeSearch()" />
        </div>
      } @else if (nav.showCompare()) {
        <div class="full-sheet" role="dialog" aria-label="Compare translations">
          <app-compare-panel />
        </div>
      }

      <!-- Book/chapter picker -->
      @if (nav.showBookDrawer()) {
        <div class="picker-sheet">
          <div class="picker-header">
            <span>Books &amp; Chapters</span>
            <button class="sheet-close" (click)="nav.closeBookDrawer()">
              ✕
            </button>
          </div>
          <app-book-sidebar (chapterPicked)="nav.closeBookDrawer()" />
        </div>
      }

      @if (showTranslationSheet()) {
        <app-translation-sheet (closed)="closeTranslations()" />
      }

      @if (showOverflow()) {
        <app-overflow-sheet
          (closed)="closeOverflow()"
          (picked)="onOverflowPick($event)"
          (dockToggled)="onOverflowDock()"
        />
      }

      <nav class="bottom-nav">
        <button
          class="nav-btn"
          [class.active]="readActive()"
          (click)="goRead()"
        >
          <svg class="nav-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6.5C10.5 5.3 8.2 4.7 4 4.7v13c4.2 0 6.5.6 8 1.8 1.5-1.2 3.8-1.8 8-1.8v-13c-4.2 0-6.5.6-8 1.8z" /><path d="M12 6.5v13" /></svg><span class="nav-label">Read</span>
        </button>
        <button
          class="nav-btn"
          [class.active]="studyActive()"
          (click)="openStudy()"
        >
          <svg class="nav-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19l-4 1z" /><path d="M14.5 6.5l3 3" /></svg><span class="nav-label">Study</span>
        </button>
        <button
          class="nav-btn"
          [class.active]="askActive()"
          (click)="openAsk()"
        >
          <svg class="nav-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 01-11.6 7.1L4 20l1-4A8 8 0 1120 12z" /></svg><span class="nav-label">Ask</span>
        </button>
        <button
          class="nav-btn"
          [class.active]="showOverflow()"
          (click)="toggleOverflow()"
        >
          <svg class="nav-icon" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="18.5" cy="12" r="1.7" /></svg><span class="nav-label">More</span>
        </button>
      </nav>
    </div>
  `,
  styles: [
    `
      .phone-shell {
        /* Chrome colors follow the reader theme (MOBILE_READING_FIRST_PLAN.md
           "Light chrome on mobile?"): dark by default, light when the reader is. */
        --chrome-bg: #0d1a26;
        --chrome-fg: #e8e3d8;
        --chrome-muted: rgba(255, 255, 255, 0.5);
        --chrome-border: rgba(255, 255, 255, 0.08);
        --chrome-chip-bg: rgba(255, 255, 255, 0.06);
        --chrome-chip-border: rgba(255, 255, 255, 0.14);
        --chrome-float-bg: rgba(13, 26, 38, 0.8);
        --topbar-h: calc(56px + env(safe-area-inset-top));

        display: flex;
        flex-direction: column;
        height: 100vh;
        height: 100dvh;
        overflow: hidden;
        background: var(--chrome-bg);
        color: var(--chrome-fg);
        font-family: "Segoe UI", system-ui, sans-serif;
        position: relative;
      }
      .phone-shell--light {
        --chrome-bg: #faf8f3;
        --chrome-fg: #2c2825;
        --chrome-muted: #8a8176;
        --chrome-border: #ddd8ce;
        --chrome-chip-bg: rgba(0, 0, 0, 0.04);
        --chrome-chip-border: #ddd8ce;
        --chrome-float-bg: rgba(250, 248, 243, 0.92);
      }
      .phone-topbar {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        z-index: 20;
        display: flex;
        align-items: center;
        gap: var(--gap);
        height: var(--topbar-h);
        padding: 0 8px;
        padding-top: env(safe-area-inset-top);
        padding-left: max(8px, env(safe-area-inset-left));
        padding-right: max(8px, env(safe-area-inset-right));
        background: var(--chrome-bg);
        color: var(--chrome-fg);
        border-bottom: 1px solid var(--chrome-border);
        transition: transform 0.2s ease;
        &.hidden {
          transform: translateY(-100%);
        }
      }
      .tb-icon {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        min-width: var(--tap-min);
        min-height: var(--tap-min);
        background: transparent;
        border: none;
        border-radius: 8px;
        color: var(--chrome-fg);
        cursor: pointer;
        &.active {
          color: #c8922a;
        }
      }
      .tb-ref {
        flex: 1;
        min-width: 0;
        min-height: var(--tap-min);
        padding: 0 12px;
        background: var(--chrome-chip-bg);
        border: 0.5px solid var(--chrome-chip-border);
        border-radius: 999px;
        color: var(--chrome-fg);
        font-family: inherit;
        font-size: var(--fs-md);
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        cursor: pointer;
      }
      .tb-trans {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: 5px;
        min-height: var(--tap-min);
        padding: 0 12px;
        background: var(--chrome-chip-bg);
        border: 0.5px solid var(--chrome-chip-border);
        border-radius: 999px;
        color: #c8922a;
        font-family: inherit;
        font-size: var(--fs-md);
        font-weight: 700;
        cursor: pointer;
      }
      .views {
        flex: 1;
        overflow: hidden;
        display: flex;
        flex-direction: row;
        position: relative;
        /* The reader insets its content by this so text starts below the bar. */
        --chrome-top: var(--topbar-h);
      }
      /* The reader side: top bar, views and chapter buttons. In dock mode the
         study column sits beside it, so these never stretch under the column. */
      .main {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        position: relative;
      }
      .view {
        flex: 1;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        /* Landscape with a notch on the right (the left one is the nav rail's). */
        padding-right: env(safe-area-inset-right);
      }
      .chapter-btn {
        position: absolute;
        top: 50%;
        z-index: 10;
        width: var(--tap-min);
        height: var(--tap-min);
        margin-top: calc(var(--tap-min) / -2);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        background: var(--chrome-float-bg);
        border: 0.5px solid var(--chrome-chip-border);
        border-radius: 50%;
        color: var(--chrome-fg);
        cursor: pointer;
        opacity: 0.8;
        transition: opacity 0.2s ease;
        &.faded {
          opacity: 0;
          pointer-events: none;
        }
      }
      .chapter-btn--prev {
        left: max(4px, env(safe-area-inset-left));
      }
      .chapter-btn--next {
        right: max(4px, env(safe-area-inset-right));
      }
      @media (prefers-reduced-motion: reduce) {
        .phone-topbar,
        .chapter-btn {
          transition: none;
        }
      }
      /* Search / Compare (Phase 5): over everything, bottom nav included, like the
         book picker; the panels bring their own header and close button. */
      .full-sheet {
        position: absolute;
        inset: 0;
        z-index: 35;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        padding-top: env(safe-area-inset-top);
        padding-bottom: env(safe-area-inset-bottom);
        padding-left: env(safe-area-inset-left);
        padding-right: env(safe-area-inset-right);
        background: #faf8f3;
        color: #2c2825;
        animation: sheet-in 0.2s ease;
      }
      app-search-panel,
      app-compare-panel {
        flex: 1;
        min-height: 0;
      }
      .bottom-nav {
        display: flex;
        flex-shrink: 0;
        background: var(--chrome-bg);
        border-top: 1px solid var(--chrome-border);
        padding-bottom: env(safe-area-inset-bottom);
      }
      .nav-btn {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        min-height: var(--tap-min);
        padding: 6px 0;
        background: transparent;
        border: none;
        color: var(--chrome-muted);
        cursor: pointer;
        &.active {
          color: #c8922a;
        }
      }
      .nav-icon {
        display: block;
        flex-shrink: 0;
      }
      .nav-label {
        font-size: var(--fs-2xs);
      }
      .study-sheet {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        z-index: 25;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        background: #f5f2eb;
        border-radius: 14px 14px 0 0;
        box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.3);
        transition: height 0.2s ease;
        animation: sheet-in 0.2s ease;
        &.dragging {
          transition: none;
        }
        &.closed {
          display: none;
        }
      }
      @keyframes sheet-in {
        from {
          transform: translateY(24px);
          opacity: 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .study-sheet,
        .full-sheet {
          transition: none;
          animation: none;
        }
      }
      .sheet-body {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      /* Tall enough that the close button sits in the handle row, not over the tab strip. */
      .study-sheet .sheet-handle-row {
        min-height: 40px;
      }
      .study-sheet .sheet-close {
        top: 0;
        height: 40px;
      }
      .sheet-handle-row {
        display: flex;
        align-items: center;
        justify-content: center;
        position: relative;
        padding: 8px;
        flex-shrink: 0;
        touch-action: none;
        cursor: row-resize;
      }
      .sheet-handle {
        width: 36px;
        height: 4px;
        border-radius: 2px;
        background: rgba(0, 0, 0, 0.15);
      }
      .sheet-close {
        position: absolute;
        right: max(8px, env(safe-area-inset-right));
        top: 4px;
        width: var(--tap-min);
        height: var(--tap-min);
        background: transparent;
        border: none;
        color: #a09890;
        cursor: pointer;
      }
      /* Dock mode (Phase 4): the sheet is a column, not an overlay. */
      .study-sheet.docked {
        position: relative;
        flex: none;
        height: auto;
        min-width: 280px;
        max-width: calc(100% - 280px);
        border-radius: 0;
        box-shadow: none;
        animation: none;
        transition: none;
      }
      .docked .sheet-handle-row {
        cursor: default;
        justify-content: flex-start;
        padding-left: 12px;
      }
      .sheet-dock {
        min-height: 32px;
        padding: 0 12px;
        background: rgba(0, 0, 0, 0.05);
        border: 0.5px solid #ddd8ce;
        border-radius: 999px;
        color: #5c5650;
        font-family: inherit;
        font-size: var(--fs-sm);
        font-weight: 600;
        cursor: pointer;
        &[aria-pressed="true"] {
          color: #c8922a;
          border-color: #c8922a;
        }
      }
      .study-sheet:not(.docked) .sheet-dock {
        position: absolute;
        left: 8px;
      }
      /* Safe areas (Phase 6): the sheet's content stays clear of a right-hand notch. The bottom is
         the bottom nav's, which sits below the sheet and pads for the home indicator. */
      .study-sheet .sheet-body {
        padding-right: env(safe-area-inset-right);
      }
      .dock-handle {
        flex: none;
        width: 20px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--chrome-bg);
        border-left: 1px solid var(--chrome-border);
        cursor: col-resize;
        touch-action: none;
        &:focus-visible {
          outline: 2px solid #c8922a;
          outline-offset: -2px;
        }
      }
      .dock-grip {
        width: 3px;
        height: 40px;
        border-radius: 2px;
        background: var(--chrome-muted);
        opacity: 0.6;
      }
      .picker-sheet {
        position: absolute;
        inset: 0;
        /* Covers the bottom nav, so it pads for the home indicator itself. */
        padding-bottom: env(safe-area-inset-bottom);
        padding-left: env(safe-area-inset-left);
        padding-right: env(safe-area-inset-right);
        background: #0d1a26;
        z-index: 30;
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      .picker-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 16px;
        padding-top: calc(10px + env(safe-area-inset-top));
        min-height: 56px;
        font-size: var(--fs-md);
        font-weight: 600;
        color: #e8e3d8;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        flex-shrink: 0;
      }

      /* Too short for a top bar + a full-height view + a bottom bar
         (MOBILE_PLAN.md §3, phone landscape): the bottom nav becomes a side
         rail. The top bar stays (it floats, and hides on scroll) so the
         book picker and translation chip remain reachable. */
      @media (max-height: 450px) {
        .phone-shell {
          flex-direction: row;
        }
        .bottom-nav {
          flex-direction: column;
          width: 56px;
          border-top: none;
          border-right: 1px solid var(--chrome-border);
          padding-bottom: env(safe-area-inset-bottom);
          padding-left: env(safe-area-inset-left);
        }
        .views {
          order: 2;
        }
      }
    `,
  ],
})
export class PhoneShellComponent implements OnDestroy {
  readonly nav = inject(NavigationStateService);
  readonly prefs = inject(PreferencesService);
  readonly layout = inject(LayoutService);
  readonly profiles = inject(ProfileService);
  readonly translations = inject(TranslationsService);
  private readonly wordSelection = inject(WordSelectionService);
  private readonly backStack = inject(BackStackService);

  // ── Study sheet (MOBILE_READING_FIRST_PLAN.md Phase 3) ────────────────────
  /** null = closed (hidden but still mounted). */
  readonly sheetLevel = signal<SheetLevel | null>(null);
  /** Sheet height in px while the handle is being dragged; null at rest. */
  readonly dragHeight = signal<number | null>(null);

  private readonly rightPanel = viewChild(RightPanelComponent);
  private readonly viewsEl = viewChild<ElementRef<HTMLElement>>("views");
  private readonly topbarEl = viewChild<ElementRef<HTMLElement>>("topbar");
  private readonly viewsHeight = signal(0);
  private readonly topbarHeight = signal(0);
  private readonly heights = computed(() => sheetHeights(this.viewsHeight(), this.topbarHeight()));

  /** Rest height for the current level, or the finger's height mid-drag. */
  readonly sheetPx = computed(() => {
    const drag = this.dragHeight();
    if (drag !== null) return drag;
    const level = this.sheetLevel();
    return level ? this.heights()[level] : 0;
  });

  /**
   * How much of the reader the sheet covers at rest. A full sheet covers the
   * whole reader anyway, so the reader keeps its half-height layout rather
   * than collapsing to nothing underneath.
   */
  readonly readerInset = computed(() => {
    const level = this.sheetLevel();
    if (!level || this.docked()) return 0; // a docked column sits beside the reader, not over it
    return this.heights()[level === "full" ? "half" : level];
  });

  // ── Dock mode (MOBILE_READING_FIRST_PLAN.md Phase 4) ──────────────────────
  /** Landscape tablet with "Dock study panel" on: the sheet is a right-hand column. */
  readonly docked = computed(() =>
    dockSheet(this.layout.layout(), this.layout.orientation(), this.prefs.splitViewOnTablet()),
  );
  /** The Dock button in the sheet's handle row shows wherever docking could apply. */
  readonly canDock = computed(
    () => this.layout.layout() === "tablet" && this.layout.orientation() === "landscape",
  );
  /** Fraction of the shell the column takes; remembered per orientation. */
  readonly dockShare = signal(this.loadDockShare("landscape"));
  readonly dockDragging = signal(false);
  private dockDrag: { startX: number; startShare: number } | null = null;

  readonly sheetTab = computed(() => this.rightPanel()?.activeTab() ?? null);
  private readonly sheetOpen = computed(() => this.sheetLevel() !== null);
  readonly readActive = computed(() => !this.sheetOpen() && !this.showOverflow());
  readonly studyActive = computed(() => this.sheetOpen() && this.sheetTab() !== "ask");
  readonly askActive = computed(() => this.sheetOpen() && this.sheetTab() === "ask");
  /** What the Study button returns to: the last tab that wasn't Ask. */
  private lastStudyTab: RightTab = "commentary";

  private drag: {
    startY: number;
    startHeight: number;
    from: SheetLevel;
    samples: SheetSample[];
    moved: boolean;
  } | null = null;

  /** Size of the area the sheet slides within, so peek/half/full follow rotation. */
  private readonly _measure = effect((onCleanup) => {
    const views = this.viewsEl()?.nativeElement;
    const topbar = this.topbarEl()?.nativeElement;
    if (!views || !topbar) return;
    const measure = () => {
      this.viewsHeight.set(views.clientHeight);
      this.topbarHeight.set(topbar.offsetHeight);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(views);
    ro.observe(topbar);
    measure();
    onCleanup(() => ro.disconnect());
  });

  private readonly _rememberStudyTab = effect(() => {
    const tab = this.sheetTab();
    if (tab && tab !== "ask") this.lastStudyTab = tab;
  });

  readonly canGoPrev = computed(() => (this.nav.chapter() ?? 1) > 1);
  readonly canGoNext = computed(
    () => (this.nav.chapter() ?? 1) < this.nav.maxChapter(),
  );
  readonly referenceLabel = computed(() => {
    const loc = this.nav.location();
    if (!loc) return "No passage selected";
    const name =
      this.nav.books().find((b) => b.abbreviation === loc.book)?.name ?? loc.book;
    const verse = loc.verse ? `:${loc.verse}` : "";
    return `${name} ${loc.chapter}${verse}`;
  });

  // ── Reading-first top bar (MOBILE_READING_FIRST_PLAN.md Phase 2) ──────────
  readonly showTranslationSheet = signal(false);
  private readonly closeTranslationsFn = () => this.closeTranslations();

  /** True while the reader is scrolling down far enough to have hidden the bar. */
  private readonly barScrolledAway = signal(false);
  private chromeScroll: ChromeScrollState = INITIAL_CHROME_SCROLL;

  /** True while the reader is mid-scroll; the floating chapter buttons fade out. */
  readonly scrolling = signal(false);
  private scrollIdleTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly overlayOpen = computed(
    () =>
      this.nav.showSearch() ||
      this.nav.showCompare() ||
      this.nav.showNotesList() ||
      this.nav.showBooks() ||
      this.nav.showSessions() ||
      this.nav.showProgress(),
  );

  /** The bar only hides over the passage itself: an overlay or the full sheet keeps it. */
  readonly barVisible = computed(
    () =>
      !this.barScrolledAway() ||
      this.overlayOpen() ||
      (this.sheetLevel() === "full" && !this.docked()),
  );

  readonly showChapterButtons = computed(
    () =>
      !this.overlayOpen() &&
      !this.nav.showBookDrawer() &&
      !this.showTranslationSheet() &&
      (this.docked() || this.sheetLevel() === null || this.sheetLevel() === "peek") &&
      this.nav.location() !== null,
  );

  /** A new chapter or translation starts at the top, so the bar comes back with it. */
  private readonly chapterKey = computed(
    () => `${this.nav.moduleId()}|${this.nav.book()}|${this.nav.chapter()}`,
  );
  private readonly _resetBarOnNavigate = effect(() => {
    this.chapterKey();
    this.chromeScroll = INITIAL_CHROME_SCROLL;
    this.barScrolledAway.set(false);
  });

  onReaderScroll(e: { top: number; maxTop: number }): void {
    this.chromeScroll = nextChromeScroll(this.chromeScroll, e.top, e.maxTop);
    if (this.chromeScroll.hidden !== this.barScrolledAway()) {
      this.barScrolledAway.set(this.chromeScroll.hidden);
    }
    this.scrolling.set(true);
    if (this.scrollIdleTimer !== null) clearTimeout(this.scrollIdleTimer);
    this.scrollIdleTimer = setTimeout(() => this.scrolling.set(false), 200);
  }

  ngOnDestroy(): void {
    if (this.scrollIdleTimer !== null) clearTimeout(this.scrollIdleTimer);
  }

  openTranslations(): void {
    if (this.showTranslationSheet()) return;
    this.translations.load();
    this.showTranslationSheet.set(true);
    this.backStack.open(this.closeTranslationsFn);
  }

  closeTranslations(): void {
    if (!this.showTranslationSheet()) return;
    this.showTranslationSheet.set(false);
    this.backStack.close(this.closeTranslationsFn);
  }

  /** Back / Escape: step the sheet down a level; `true` tells BackStackService it is still open. */
  private readonly sheetBackFn = (): boolean => {
    const level = this.sheetLevel();
    if (level === null) return false;
    // A docked column has no heights to step through: back closes it.
    const next = this.docked() ? "closed" : stepDown(level);
    if (next === "closed") {
      this.dismissSheet();
      return false;
    }
    this.sheetLevel.set(next);
    return true;
  };

  // A verse action, the Ask nav button, a chat citation or "resume session"
  // asks for a tab at some height; the tab itself is applied by RightPanel,
  // which clears the request. This effect only has to open the sheet.
  private readonly _tabRequestOpensSheet = effect(() => {
    if (!this.nav.requestedRightTab()) return;
    const level = this.nav.requestedSheetLevel();
    untracked(() => this.openSheet(level));
  });
  // A touch word lookup: RightPanel switches to its Dictionary tab; we make
  // sure the sheet is tall enough to read the definition.
  private readonly _wordLookupOpensSheet = effect(() => {
    if (!this.wordSelection.selection()) return;
    untracked(() => {
      const level = this.sheetLevel();
      if (level === null || level === "peek") this.openSheet("half");
    });
  });
  // The overlays (search, compare, notes list, ...) replace the reader's
  // content, so the sheet would only sit awkwardly on top of them.
  private readonly _overlaySwitchesToRead = effect(() => {
    if (this.overlayOpen()) {
      untracked(() => {
        this.dismissSheet();
      });
    }
  });

  /** Opens the sheet at `level`, or moves an open one there. */
  openSheet(level: SheetLevel): void {
    this.dragHeight.set(null);
    // The overflow sheet gives way without a back-stack close, which would race
    // the open() below (see BackStackService); open() takes over its entry.
    this.showOverflow.set(false);
    const wasOpen = this.sheetLevel() !== null;
    this.sheetLevel.set(level);
    if (!wasOpen) this.backStack.open(this.sheetBackFn);
  }

  /** Hides the sheet without touching browser history (for callers that already handled it). */
  private dismissSheet(): void {
    if (this.sheetLevel() === null) return;
    // Closing the dictionary tab ends that lookup, as closing the old dictionary sheet did.
    if (this.sheetTab() === "dictionary") this.wordSelection.clear();
    this.sheetLevel.set(null);
    this.dragHeight.set(null);
    this.drag = null;
  }

  closeSheet(): void {
    if (this.sheetLevel() === null) return;
    this.dismissSheet();
    this.backStack.close(this.sheetBackFn);
  }

  /** Read: close the study sheet and the menu, leaving just the passage. */
  goRead(): void {
    this.closeSheet();
    this.closeOverflow();
  }

  /** Study: half height on the last reference tab (not Ask), unless one is already showing. */
  openStudy(): void {
    const level = this.sheetLevel();
    if (level !== null && this.sheetTab() !== "ask") {
      if (level === "peek") this.sheetLevel.set("half");
      return;
    }
    this.nav.requestRightTab(this.lastStudyTab, "half");
  }

  /** Ask: full height on the Ask tab. */
  openAsk(): void {
    this.nav.requestRightTab("ask", "full");
  }

  // ── Overflow sheet (MOBILE_READING_FIRST_PLAN.md Phase 5) ─────────────────
  readonly showOverflow = signal(false);
  private readonly closeOverflowFn = () => this.closeOverflow();

  toggleOverflow(): void {
    if (this.showOverflow()) this.closeOverflow();
    else this.openOverflow();
  }

  openOverflow(): void {
    if (this.showOverflow()) return;
    // A modal sheet over the study sheet would leave the study sheet without
    // a back-button entry of its own (BackStackService tracks one at a time),
    // so the study sheet makes way, as the old More view did.
    this.dismissSheet();
    this.showOverflow.set(true);
    this.backStack.open(this.closeOverflowFn);
  }

  closeOverflow(): void {
    if (!this.showOverflow()) return;
    this.showOverflow.set(false);
    this.backStack.close(this.closeOverflowFn);
  }

  /** A row in the overflow sheet: the sheet closes first so what opens next owns the back button. */
  onOverflowPick(id: OverflowActionId): void {
    this.closeOverflow();
    switch (id) {
      case "search":
        this.nav.toggleSearch();
        break;
      case "compare":
        this.nav.toggleCompare();
        break;
      case "progress":
        this.nav.toggleProgress();
        break;
      case "sessions":
        this.nav.toggleSessions();
        break;
      case "notes":
        this.nav.toggleNotesList();
        break;
      case "books":
        this.nav.toggleBooks();
        break;
      case "profile":
        this.nav.toggleProfileSwitcher();
        break;
    }
  }

  /** Docking shows the study column, so the menu steps aside to let the change be seen. */
  onOverflowDock(): void {
    this.closeOverflow();
    this.toggleDock();
  }

  /** Flips the dock preference; turning it on also shows the study column so the change is visible. */
  toggleDock(): void {
    this.prefs.setSplitViewOnTablet(!this.prefs.splitViewOnTablet());
    if (this.docked() && this.sheetLevel() === null) this.openStudy();
  }

  // ── Dock column resize: drag the left edge, arrow keys when focused ──────
  onDockPointerDown(e: PointerEvent): void {
    this.dockDrag = { startX: e.clientX, startShare: this.dockShare() };
    this.dockDragging.set(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  onDockPointerMove(e: PointerEvent): void {
    const d = this.dockDrag;
    if (!d) return;
    const total = this.viewsEl()?.nativeElement.clientWidth ?? 0;
    this.dockShare.set(dragShare(d.startShare, e.clientX - d.startX, total));
  }

  onDockPointerUp(): void {
    if (!this.dockDrag) return;
    this.dockDrag = null;
    this.dockDragging.set(false);
    this.saveDockShare("landscape", this.dockShare());
  }

  onDockKeydown(e: KeyboardEvent): void {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const total = this.viewsEl()?.nativeElement.clientWidth ?? 0;
    // Left grows the column, like dragging its edge left.
    const step = e.key === "ArrowLeft" ? -0.05 : 0.05;
    this.dockShare.set(dragShare(this.dockShare(), step * total, total));
    this.saveDockShare("landscape", this.dockShare());
    e.preventDefault();
  }

  private loadDockShare(o: DockOrientation): number {
    try {
      return parseShare(localStorage.getItem(dockShareKey(o)), o);
    } catch {
      return DEFAULT_DOCK_SHARE[o];
    }
  }

  private saveDockShare(o: DockOrientation, share: number): void {
    try {
      localStorage.setItem(dockShareKey(o), String(clampShare(share)));
    } catch {}
  }

  // ── Handle drag: peek / half / full, snapping on release ─────────────────
  onHandlePointerDown(e: PointerEvent): void {
    const level = this.sheetLevel();
    // The close button lives in the handle row; let its click through. A docked
    // column resizes from its own edge instead (onDockPointerDown).
    if (level === null || this.docked() || (e.target as HTMLElement).closest("button")) return;
    const startHeight = this.heights()[level];
    this.drag = {
      startY: e.clientY,
      startHeight,
      from: level,
      samples: [{ t: e.timeStamp, height: startHeight }],
      moved: false,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  onHandlePointerMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d) return;
    const dy = d.startY - e.clientY;
    if (!d.moved && Math.abs(dy) < 4) return; // still a tap
    d.moved = true;
    const height = clampSheetHeight(d.startHeight + dy, this.heights());
    this.dragHeight.set(height);
    d.samples.push({ t: e.timeStamp, height });
    if (d.samples.length > 12) d.samples.shift();
  }

  onHandlePointerUp(_e: PointerEvent): void {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (!d.moved) {
      // A tap on the handle steps up a level (full steps back to half).
      this.sheetLevel.set(stepOnTap(d.from));
      return;
    }
    const height = this.dragHeight() ?? d.startHeight;
    const next = resolveRelease(height, releaseVelocity(d.samples), d.from, this.heights());
    this.dragHeight.set(null);
    if (next === "closed") this.closeSheet();
    else this.sheetLevel.set(next);
  }
}
