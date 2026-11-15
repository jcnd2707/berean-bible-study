import { Component, OnDestroy, computed, effect, inject, signal } from "@angular/core";
import { BibleReaderComponent } from "../bible-reader/bible-reader.component";
import { RightPanelComponent } from "../right-panel/right-panel.component";
import { AiChatComponent } from "../ai-chat/ai-chat.component";
import { DictionaryPanelComponent } from "../dictionary/dictionary-panel.component";
import { BookSidebarComponent } from "../book-sidebar/book-sidebar.component";
import { NavigationStateService } from "../../core/services/navigation-state.service";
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
import { TranslationSheetComponent } from "./translation-sheet.component";

type PhoneView = "read" | "study" | "ask" | "more";

/**
 * Phone shell (MOBILE_PLAN.md §3, Phone): one view at a time behind a
 * bottom nav, since there's no room to show the reader alongside anything
 * else at 411px wide. Mostly reuses what the tablet shell (phase 2)
 * already built — same BibleReader/RightPanel/AiChat/BookSidebar
 * components, just one visible at a time instead of two side by side.
 * Picked by AppComponent via pickShell(): phones, and tablets unless the
 * landscape split-view preference is on (MOBILE_READING_FIRST_PLAN.md Phase 1).
 *
 * The top bar is the reading-first one (MOBILE_READING_FIRST_PLAN.md Phase 2):
 * menu, reference chip, translation chip, overflow. It floats over the views
 * and hides on scroll-down (chrome-scroll.ts); the reader runs with
 * chrome="minimal" and insets its text by --chrome-top.
 *
 * Not implemented here (deferred, see MOBILE_PLAN.md §3/§5):
 * - The dictionary sheet's peek/half/full drag gesture — it's a plain
 *   slide-up sheet with a close button, no drag-to-resize.
 * - Back button closes the single most-recently-opened thing (dictionary
 *   sheet, book picker, or a non-Read tab via setView()), not a full
 *   nested history — see back-stack.service.ts's doc comment for why. If
 *   the dictionary sheet opens while already on a non-Read tab, back
 *   closes the sheet but a second press won't then return to Read.
 */
@Component({
  selector: "app-phone-shell",
  standalone: true,
  imports: [
    BibleReaderComponent,
    RightPanelComponent,
    AiChatComponent,
    DictionaryPanelComponent,
    BookSidebarComponent,
    TranslationSheetComponent,
  ],
  template: `
    <div
      class="phone-shell"
      [class.phone-shell--light]="prefs.readerTheme() === 'light'"
    >
      <div class="views">
        <!-- Reading-first top bar (MOBILE_READING_FIRST_PLAN.md Phase 2): floats
             over the views so hiding it on scroll never reflows the text. The
             reader (and each other view) reserves --chrome-top for it. -->
        <div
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
            [class.active]="activeView() === 'more'"
            (click)="setView(activeView() === 'more' ? 'read' : 'more')"
            aria-label="More"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
              <circle cx="10" cy="4" r="1.7" /><circle cx="10" cy="10" r="1.7" /><circle cx="10" cy="16" r="1.7" />
            </svg>
          </button>
        </div>

        <!-- Kept mounted (not @if) so switching tabs can't drop an
             in-progress note or interrupt an in-flight chat answer. -->
        <div class="view" [hidden]="activeView() !== 'read'">
          <app-bible-reader chrome="minimal" (contentScroll)="onReaderScroll($event)" />
        </div>
        <div class="view padded" [hidden]="activeView() !== 'study'">
          <app-right-panel />
        </div>
        <div class="view padded" [hidden]="activeView() !== 'ask'">
          <app-ai-chat />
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

        @if (activeView() === "more") {
          <div class="view more-view">
            <button class="more-item" (click)="nav.toggleSearch()">
              🔍 Search
            </button>
            <button class="more-item" (click)="nav.toggleCompare()">
              ⇄ Compare
            </button>
            <button class="more-item" (click)="nav.toggleNotesList()">
              📝 My Notes
            </button>
            <button class="more-item" (click)="nav.toggleSessions()">
              🕘 Study sessions
            </button>
            <button class="more-item" (click)="nav.toggleProgress()">
              ✓ Reading progress@if (nav.readingProgress().totalChapters > 0) { · {{ nav.readingProgress().percent }}%}
            </button>
            <button class="more-item" (click)="nav.toggleBooks()">
              📚 Books
            </button>
            @if (profiles.current(); as p) {
              <button class="more-item" (click)="nav.toggleProfileSwitcher()">
                👤 Switch person ({{ p.name }})
              </button>
            }
            <div class="more-row">
              <button (click)="prefs.decreaseFontSize()">A−</button>
              <span>{{ prefs.fontSize() }}px</span>
              <button (click)="prefs.increaseFontSize()">A+</button>
              <button (click)="prefs.toggleTheme()">
                {{ prefs.readerTheme() === "light" ? "☽ Dark" : "☀ Light" }}
              </button>
            </div>
          </div>
        }
      </div>

      <!-- Dictionary bottom sheet: opened by touch word lookup (§4.3/§4.5),
           drag the handle to resize (peek/half/full), snapping on release. -->
      @if (showDictSheet()) {
        <div class="sheet-backdrop" (click)="closeDictSheet()"></div>
        <div class="dict-sheet" [style.height]="sheetHeightFrac() * 100 + 'dvh'">
          <div
            class="sheet-handle-row"
            (pointerdown)="onSheetHandlePointerDown($event)"
            (pointermove)="onSheetHandlePointerMove($event)"
            (pointerup)="onSheetHandlePointerUp($event)"
            (pointercancel)="onSheetHandlePointerUp($event)"
          >
            <div class="sheet-handle"></div>
            <button class="sheet-close" (click)="closeDictSheet()">✕</button>
          </div>
          <app-dictionary-panel />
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

      <nav class="bottom-nav">
        <button
          class="nav-btn"
          [class.active]="activeView() === 'read'"
          (click)="setView('read')"
        >
          <svg class="nav-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6.5C10.5 5.3 8.2 4.7 4 4.7v13c4.2 0 6.5.6 8 1.8 1.5-1.2 3.8-1.8 8-1.8v-13c-4.2 0-6.5.6-8 1.8z" /><path d="M12 6.5v13" /></svg><span class="nav-label">Read</span>
        </button>
        <button
          class="nav-btn"
          [class.active]="activeView() === 'study'"
          (click)="setView('study')"
        >
          <svg class="nav-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19l-4 1z" /><path d="M14.5 6.5l3 3" /></svg><span class="nav-label">Study</span>
        </button>
        <button
          class="nav-btn"
          [class.active]="activeView() === 'ask'"
          (click)="setView('ask')"
        >
          <svg class="nav-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 01-11.6 7.1L4 20l1-4A8 8 0 1120 12z" /></svg><span class="nav-label">Ask</span>
        </button>
        <button
          class="nav-btn"
          [class.active]="activeView() === 'more'"
          (click)="setView('more')"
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
        flex-direction: column;
        position: relative;
        /* The reader insets its content by this so text starts below the bar. */
        --chrome-top: var(--topbar-h);
      }
      .view {
        flex: 1;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        /* Study/Ask/More aren't scroll-under views: they just sit below the bar. */
        &.padded {
          padding-top: var(--topbar-h);
        }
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
      .more-view {
        overflow-y: auto;
        padding: 16px;
        padding-top: calc(var(--topbar-h) + 16px);
        gap: 10px;
        background: #faf8f3;
        color: #2c2825;
      }
      .more-item {
        display: block;
        width: 100%;
        text-align: left;
        padding: var(--pad-btn);
        min-height: var(--tap-min);
        margin-bottom: 8px;
        background: #fff;
        border: 1px solid #ddd8ce;
        border-radius: 8px;
        font-size: var(--fs-md);
        font-family: inherit;
        cursor: pointer;
      }
      .more-row {
        display: flex;
        align-items: center;
        gap: var(--gap);
        margin-top: 12px;
        button {
          min-width: var(--tap-min);
          min-height: var(--tap-min);
          background: #fff;
          border: 1px solid #ddd8ce;
          border-radius: 8px;
          font-size: var(--fs-md);
          font-family: inherit;
          cursor: pointer;
        }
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
      .sheet-backdrop {
        position: absolute;
        inset: 0;
        background: rgba(0, 0, 0, 0.4);
        z-index: 30;
      }
      .dict-sheet {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        min-height: 15vh;
        min-height: 15dvh;
        max-height: 95vh;
        max-height: 95dvh;
        background: #f5f2eb;
        border-radius: 14px 14px 0 0;
        z-index: 31;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.3);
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
        right: 8px;
        top: 4px;
        width: var(--tap-min);
        height: var(--tap-min);
        background: transparent;
        border: none;
        color: #a09890;
        cursor: pointer;
      }
      .picker-sheet {
        position: absolute;
        inset: 0;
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
          padding-bottom: 0;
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

  readonly activeView = signal<PhoneView>("read");
  readonly showDictSheet = signal(false);

  /** Peek/half/full drag gesture (MOBILE_PLAN.md §3), as a fraction of viewport height. */
  readonly sheetHeightFrac = signal(0.5);
  private readonly SHEET_SNAPS = [0.25, 0.5, 0.9];
  private readonly SHEET_MIN_FRAC = 0.18;
  private sheetDragging = false;
  private sheetDragStartY = 0;
  private sheetDragStartFrac = 0.5;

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

  /** The bar only hides over the passage itself: any other view or overlay keeps it. */
  readonly barVisible = computed(
    () => !this.barScrolledAway() || this.activeView() !== "read" || this.overlayOpen(),
  );

  readonly showChapterButtons = computed(
    () =>
      this.activeView() === "read" &&
      !this.overlayOpen() &&
      !this.nav.showBookDrawer() &&
      !this.showTranslationSheet() &&
      !this.showDictSheet() &&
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

  private readonly closeDictSheetFn = () => this.closeDictSheet();
  private readonly closeToReadFn = () => this.setView("read");

  // §4.5: cross-panel requests must switch views since only one is visible.
  private readonly _wordLookupOpensSheet = effect(() => {
    if (this.wordSelection.selection() && !this.showDictSheet()) {
      this.showDictSheet.set(true);
      this.sheetHeightFrac.set(0.5);
      this.backStack.open(this.closeDictSheetFn);
    }
  });
  // A chat citation or the verse action bar's jump buttons request a tab;
  // "ask" has its own top-level view here (unlike tablet, where it's a
  // study-panel tab), so it doesn't switch to Study like the others.
  private readonly _tabRequestSwitchesView = effect(() => {
    const tab = this.nav.requestedRightTab();
    if (!tab) return;
    this.setView(tab === "ask" ? "ask" : "study");
  });
  private readonly _overlaySwitchesToRead = effect(() => {
    if (
      this.nav.showSearch() ||
      this.nav.showCompare() ||
      this.nav.showNotesList() ||
      this.nav.showBooks() ||
      this.nav.showSessions() ||
      this.nav.showProgress()
    ) {
      this.setView("read");
    }
  });

  /**
   * Switches the visible view, registering with the back button only when
   * crossing the Read/non-Read boundary — switching e.g. Study -> Ask
   * doesn't touch it, so the existing "back returns to Read" registration
   * survives. BackStackService tracks a single most-recent entry (see its
   * own doc comment), so this and the dictionary sheet/overlays share it;
   * back always closes whatever opened last, not a full nested history.
   */
  setView(view: PhoneView): void {
    if (view === this.activeView()) return;
    if (view === "read") {
      this.backStack.close(this.closeToReadFn);
    } else if (this.activeView() === "read") {
      this.backStack.open(this.closeToReadFn);
    }
    this.activeView.set(view);
  }

  closeDictSheet(): void {
    if (!this.showDictSheet()) return;
    this.showDictSheet.set(false);
    this.backStack.close(this.closeDictSheetFn);
    // _wordLookupOpensSheet reads both this signal and the word selection,
    // so it re-runs the instant showDictSheet flips to false — without
    // clearing the selection too, the still-truthy selection would make it
    // reopen the sheet immediately, making it look impossible to close.
    this.wordSelection.clear();
  }

  onSheetHandlePointerDown(e: PointerEvent): void {
    this.sheetDragging = true;
    this.sheetDragStartY = e.clientY;
    this.sheetDragStartFrac = this.sheetHeightFrac();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  onSheetHandlePointerMove(e: PointerEvent): void {
    if (!this.sheetDragging) return;
    const dy = e.clientY - this.sheetDragStartY;
    const deltaFrac = dy / window.innerHeight;
    const next = this.sheetDragStartFrac - deltaFrac;
    this.sheetHeightFrac.set(Math.max(0.15, Math.min(0.95, next)));
  }

  onSheetHandlePointerUp(_e: PointerEvent): void {
    if (!this.sheetDragging) return;
    this.sheetDragging = false;
    const current = this.sheetHeightFrac();
    if (current < this.SHEET_MIN_FRAC) {
      this.closeDictSheet();
      return;
    }
    const nearest = this.SHEET_SNAPS.reduce((a, b) =>
      Math.abs(b - current) < Math.abs(a - current) ? b : a,
    );
    this.sheetHeightFrac.set(nearest);
  }
}
