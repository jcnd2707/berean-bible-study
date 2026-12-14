import {
  Component,
  OnInit,
  OnDestroy,
  inject,
  signal,
  computed,
  effect,
  untracked,
  ElementRef,
  HostBinding,
  Input,
  Output,
  EventEmitter,
} from "@angular/core";
import { CommonModule, NgTemplateOutlet } from "@angular/common";
import { toObservable, takeUntilDestroyed } from "@angular/core/rxjs-interop";
import {
  switchMap,
  tap,
  catchError,
  distinctUntilChanged,
  map,
} from "rxjs/operators";
import { EMPTY, of } from "rxjs";

import { BibleService } from "../../core/services/bible.service";
import { TranslationsService, TabModule } from "../../core/services/translations.service";
import { NavigationStateService } from "../../core/services/navigation-state.service";
import { WordSelectionService } from "../../core/services/word-selection.service";
import { InterlinearService } from "../../core/services/interlinear.service";
import { InterlinearCardsComponent } from "../interlinear/interlinear-cards.component";
import { InterlinearWord } from "../interlinear/verse-view";
import { BackStackService } from "../../core/services/back-stack.service";
import { SpeechService } from "../../core/services/speech.service";
import { ClipboardService } from "../../core/services/clipboard";
import { ReadingProgressService } from "../../core/services/reading-progress.service";
import { formatReadDate } from "../../core/services/reading-progress";
import {
  ChapterResponse,
  Verse,
  StrongsWord,
} from "../../core/models";
import { PreferencesService, InterlinearRow } from "../../core/services/preferences.service";
import { LayoutService } from "../../core/services/layout.service";
import { SearchPanelComponent } from "../search/search-panel.component";
import { ComparePanelComponent } from "../compare/compare-panel.component";
import { NotesListComponent } from "../notes/notes-list.component";
import { BookReaderComponent } from "../books/book-reader.component";
import { SessionsListComponent } from "../sessions/sessions-list.component";
import { ProgressPanelComponent } from "../progress/progress-panel.component";
import { wordForSpeech, overrideKey } from "./speech-word";
import { formatVerseCitation } from "./verse-citation";

interface WordMenuEntry {
  word: string; // cleaned, ASCII/lowercase — for lookup and display
  speechWord: string; // accents and case kept — for Hear it
  strongs: string | null;
  lang: string;
  x: number;
  y: number;
}

@Component({
  selector: "app-bible-reader",
  standalone: true,
  imports: [
    CommonModule,
    NgTemplateOutlet,
    SearchPanelComponent,
    ComparePanelComponent,
    NotesListComponent,
    BookReaderComponent,
    SessionsListComponent,
    ProgressPanelComponent,
    InterlinearCardsComponent,
  ],
  templateUrl: "./bible-reader.component.html",
  styleUrl: "./bible-reader.component.scss",
})
export class BibleReaderComponent implements OnInit, OnDestroy {
  private readonly bibleService = inject(BibleService);
  private readonly translations = inject(TranslationsService);
  readonly navState = inject(NavigationStateService);
  private readonly wordSelection = inject(WordSelectionService);
  readonly interlinear = inject(InterlinearService);
  private readonly backStack = inject(BackStackService);
  private readonly speech = inject(SpeechService);
  private readonly clipboard = inject(ClipboardService);
  private readonly readingProgress = inject(ReadingProgressService);
  readonly prefs = inject(PreferencesService);
  readonly layout = inject(LayoutService);

  @HostBinding("style.--reader-font-size")
  get hostFontSize(): string {
    return this.prefs.fontSize() + "px";
  }

  @HostBinding("style.font-size")
  get hostBaseFontSize(): string {
    return this.prefs.fontSize() + "px";
  }

  @HostBinding("class.reader-theme-dark")
  get hostDarkTheme(): boolean {
    return this.prefs.readerTheme() === "dark";
  }

  /**
   * "full" (default, desktop) shows the translation tab bar above the passage.
   * "minimal" (mobile shell) drops it — the shell's top bar owns translation —
   * and lays the passage out under a floating top bar. The host decides; the reader doesn't sniff the layout.
   */
  @Input() chrome: "full" | "minimal" = "full";

  /**
   * Search and Compare cover the passage as reader overlays on desktop only. The
   * mobile shell opens them as full-height sheets of its own over a live reader
   *, so the minimal reader never swaps its
   * text out for them.
   */
  readonly searchOpen = computed(() => this.chrome === "full" && this.navState.showSearch());
  readonly compareOpen = computed(() => this.chrome === "full" && this.navState.showCompare());

  /**
   * Space at the bottom the host covers with a sheet (px; the mobile study
   * sheet). The reader shrinks to sit
   * above it, so the verse strip stays visible, and when the sheet grows the
   * selected verse is scrolled back into view instead of ending up under it.
   */
  @Input() set bottomInset(px: number) {
    const grew = px > this._bottomInset;
    this._bottomInset = px;
    if (grew && this.activeVerse() !== null) {
      requestAnimationFrame(() =>
        this.host.nativeElement
          .querySelector(".v-row.sel")
          ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
      );
    }
  }
  private _bottomInset = 0;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @HostBinding("style.padding-bottom.px")
  get hostBottomInset(): number | null {
    return this._bottomInset > 0 ? this._bottomInset : null;
  }

  /** Scroll position of the passage, for a host that hides its bar on scroll. */
  @Output() contentScroll = new EventEmitter<{ top: number; maxTop: number }>();

  @HostBinding("class.chrome-minimal")
  get hostChromeMinimal(): boolean {
    return this.chrome === "minimal";
  }

  onVerseListScroll(event: Event): void {
    const el = event.target as HTMLElement;
    this.contentScroll.emit({
      top: el.scrollTop,
      maxTop: el.scrollHeight - el.clientHeight,
    });
    this.trackTopVerse(el);
  }

  readonly tabs = this.translations.modules;
  readonly passage = signal<ChapterResponse | null>(null);
  // The selected verse is wherever navigation says it is, however it got there.
  readonly activeVerse = computed(() => this.navState.verse());
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly passageTitle = computed(() => {
    const loc = this.navState.location();
    if (!loc) return "";
    return `${loc.book} ${loc.chapter}`;
  });

  /** The book being read, for its canonical number — progress isn't tied to a translation's abbreviation. */
  readonly chapterBook = computed(() => {
    const abbr = this.navState.book();
    return this.navState.books().find((b) => b.abbreviation === abbr) ?? null;
  });

  readonly chapterReadAt = computed(() => {
    const book = this.chapterBook();
    const chapter = this.navState.chapter();
    if (!book || chapter === null) return null;
    return this.navState.readAtForChapter(book.number, chapter);
  });
  readonly chapterRead = computed(() => this.chapterReadAt() !== null);
  readonly readDate = computed(() => {
    const at = this.chapterReadAt();
    return at ? formatReadDate(at) : "";
  });
  readonly markingRead = signal(false);
  readonly readError = signal<string | null>(null);

  /** True while an overlay has taken the passage's place (see the template). */
  private readonly passageCovered = computed(
    () =>
      this.searchOpen() ||
      this.compareOpen() ||
      this.navState.showNotesList() ||
      this.navState.showBooks() ||
      this.navState.showSessions() ||
      this.navState.showProgress(),
  );

  // ── Interlinear view ──────────────────────────────────────────────────────

  /** The chapter is shown as word cards: the American KJV beside the Greek or Hebrew. */
  readonly interlinearOn = computed(() => this.prefs.showInterlinear() && this.interlinear.available());

  readonly rowChoices: { id: InterlinearRow; label: string }[] = [
    { id: "translit", label: "Transliteration" },
    { id: "lemma", label: "Dictionary form" },
    { id: "grammar", label: "Grammar" },
  ];

  /** The chapter whose cards are wanted, or null when the view is off. */
  private readonly cardsKey = computed(() => {
    const book = this.navState.book();
    const chapter = this.navState.chapter();
    return this.interlinearOn() && book && chapter !== null ? `${book}/${chapter}` : null;
  });

  private readonly cardsResult = signal<{
    key: string;
    language: "greek" | "hebrew";
    verses: ReadonlyMap<number, InterlinearWord[]>;
    error: string | null;
  } | null>(null);

  /** The cards for the chapter being read, once they have arrived. */
  readonly cards = computed(() => {
    const result = this.cardsResult();
    return result && result.key === this.cardsKey() ? result : null;
  });
  readonly cardsLoading = computed(() => this.cardsKey() !== null && this.cards() === null);

  private readonly _loadCards = toObservable(this.cardsKey)
    .pipe(
      distinctUntilChanged(),
      switchMap((key) => {
        this.cardsResult.set(null);
        if (!key) return EMPTY;
        const [book, chapter] = key.split("/");
        return this.interlinear.getChapter(book, Number(chapter)).pipe(
          map((c) => ({
            key,
            language: c.language,
            verses: new Map(c.verses.map((v) => [v.verse, v.words])),
            error: null as string | null,
          })),
          catchError((e: { status?: number }) =>
            of({
              key,
              language: "greek" as const,
              verses: new Map<number, InterlinearWord[]>(),
              error:
                e.status === 404
                  ? "No interlinear data for this chapter."
                  : "Couldn't load the interlinear text.",
            }),
          ),
        );
      }),
      takeUntilDestroyed(),
    )
    .subscribe((result) => this.cardsResult.set(result));

  /** The verse at the top of the list, for returning to it when the view changes height. */
  private topSeen: { chapter: string; verse: number } | null = null;
  private shownAsCards: boolean | null = null;

  private readonly _keepPlace = effect(() => {
    const on = this.interlinearOn();
    untracked(() => {
      const changed = this.shownAsCards !== null && this.shownAsCards !== on;
      this.shownAsCards = on;
      const book = this.navState.book();
      const chapter = this.navState.chapter();
      const top = this.topSeen;
      if (!changed || !book || chapter === null || top?.chapter !== `${book}/${chapter}` || top.verse <= 1) return;
      this.navState.requestScroll(book, chapter, top.verse, "start");
    });
  });

  /** Scrolls to the verse a jump asked for, once its chapter is loaded and on screen. */
  private readonly _scrollToTarget = effect(() => {
    const target = this.navState.scrollTarget();
    const passage = this.passage();
    if (!target || !passage || this.loading() || this.cardsLoading() || this.passageCovered()) return;
    if (
      passage.chapter !== target.chapter ||
      passage.moduleId !== this.navState.moduleId() ||
      this.chapterBook()?.abbreviation !== target.book ||
      passage.verses[0]?.book !== this.chapterBook()?.number
    ) {
      return;
    }
    untracked(() => this.navState.clearScrollTarget());
    requestAnimationFrame(() => {
      const row = this.host.nativeElement.querySelector<HTMLElement>(`.v-row[data-verse="${target.verse}"]`);
      if (!row) return;
      row.scrollIntoView({ block: target.align });
      if (row.classList.contains("v-row--cards")) this.holdInView(row, target.align);
    });
  });

  /**
   * Card rows are only sized once they come near the screen, which moves the verse just
   * scrolled to. Aligns it again, frame by frame, until it stays put.
   */
  private holdInView(row: HTMLElement, block: ScrollLogicalPosition, stillFrames = 0, frames = 0): void {
    const before = row.getBoundingClientRect().top;
    requestAnimationFrame(() => {
      const moved = Math.abs(row.getBoundingClientRect().top - before) > 1;
      if (moved) row.scrollIntoView({ block });
      const still = moved ? 0 : stillFrames + 1;
      if (still < 3 && frames < 30 && row.isConnected) this.holdInView(row, block, still, frames + 1);
    });
  }

  /** Tells navigation which verse is at the top, so "back" can return to it. */
  private trackTopVerse(list: HTMLElement): void {
    const passage = this.passage();
    const book = this.navState.book();
    if (!passage || !book || passage.chapter !== this.navState.chapter()) return;
    // The padding is what the floating top bar covers on mobile.
    const top = list.getBoundingClientRect().top + parseFloat(getComputedStyle(list).paddingTop);
    for (const row of Array.from(list.querySelectorAll<HTMLElement>(".v-row"))) {
      if (row.getBoundingClientRect().bottom > top + 4) {
        const verse = Number(row.dataset["verse"]);
        this.topSeen = { chapter: `${book}/${passage.chapter}`, verse };
        this.navState.setTopVerse(book, passage.chapter, verse);
        return;
      }
    }
  }

  async toggleChapterRead(): Promise<void> {
    const book = this.chapterBook();
    const chapter = this.navState.chapter();
    if (!book || chapter === null || this.markingRead()) return;

    this.markingRead.set(true);
    this.readError.set(null);
    const ok = await this.readingProgress.setRead(book.number, chapter, !this.chapterRead());
    this.markingRead.set(false);
    if (!ok) this.readError.set("Couldn't save — try again.");
  }

  readonly activeTab = this.translations.active;

  private readonly _modulesLoadFailed = effect(() => {
    if (this.translations.loadFailed()) this.error.set("Could not load Bible modules.");
  });

  private readonly location$ = toObservable(this.navState.location).pipe(
    distinctUntilChanged(
      (a, b) =>
        a?.moduleId === b?.moduleId &&
        a?.book === b?.book &&
        a?.chapter === b?.chapter,
    ),
  );

  private readonly module$ = toObservable(this.navState.location).pipe(
    distinctUntilChanged((a, b) => a?.moduleId === b?.moduleId),
  );

  /**
   * Touch word lookup: a coarse pointer can't
   * double-click, and a long-press starts Android's own text-selection UI
   * instead — which brings up the native copy/share toolbar, and that
   * toolbar renders on top of any custom UI, covering it. Rather than try
   * to coexist with it, `.verse-list` disables native text selection
   * entirely under `(pointer: coarse)` (see the .scss), and this detects
   * the long-press itself via Pointer Events, finding the word under the
   * finger the same way `onVerseDoubleClick` does on desktop
   * (caretRangeFromPoint) but expanded manually since a caret has no
   * selection to read text from. Desktop keeps `onVerseDoubleClick`
   * unchanged; this only runs for a touch pointer.
   */
  readonly wordMenu = signal<WordMenuEntry | null>(null);
  readonly wordMenuMessage = signal<string | null>(null);
  private readonly closeWordMenuFn = () => this.closeWordMenu();

  private openWordMenu(entry: WordMenuEntry): void {
    this.wordMenu.set(entry);
    this.wordMenuMessage.set(null);
    this.backStack.open(this.closeWordMenuFn);
  }

  /** Shared by Esc, the Android back button (via BackStackService), and tapping elsewhere. */
  closeWordMenu(): void {
    if (!this.wordMenu()) return;
    this.wordMenu.set(null);
    this.wordMenuMessage.set(null);
    this.backStack.close(this.closeWordMenuFn);
  }

  private touchStart: { x: number; y: number } | null = null;
  private longPressTimer: ReturnType<typeof setTimeout> | null = null;
  private longPressFired = false;
  private readonly LONG_PRESS_MS = 500;
  private readonly MOVE_TOLERANCE = 10;

  onVerseListPointerDown(e: PointerEvent): void {
    this.closeWordMenu();
    if (!this.layout.coarsePointer() || e.pointerType !== "touch") return;
    this.touchStart = { x: e.clientX, y: e.clientY };
    this.longPressFired = false;
    const x = e.clientX;
    const y = e.clientY;
    this.longPressTimer = setTimeout(
      () => this.fireLongPress(x, y),
      this.LONG_PRESS_MS,
    );
  }

  onVerseListPointerMove(e: PointerEvent): void {
    if (!this.touchStart) return;
    const dx = e.clientX - this.touchStart.x;
    const dy = e.clientY - this.touchStart.y;
    if (Math.hypot(dx, dy) > this.MOVE_TOLERANCE) {
      this.cancelLongPressTimer();
    }
  }

  /**
   * Chapter swipe: a horizontal
   * drag that ends before the long-press timer fires goes to the
   * previous/next chapter instead, ignored when vertical movement
   * dominates so it doesn't fight a normal scroll.
   */
  onVerseListPointerUp(e: PointerEvent): void {
    this.cancelLongPressTimer();
    const start = this.touchStart;
    this.touchStart = null;
    if (!start || this.longPressFired) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0) {
      this.navState.nextChapter();
    } else {
      this.navState.prevChapter();
    }
  }

  private cancelLongPressTimer(): void {
    if (this.longPressTimer !== null) {
      clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private fireLongPress(x: number, y: number): void {
    this.longPressFired = true;
    const raw = this.wordAtPoint(x, y);
    const clean = raw.replace(/[^a-zA-Z'-]/g, "").toLowerCase();
    if (!clean) return;
    const row = document.elementFromPoint(x, y)?.closest(".v-row");
    const vn = row?.querySelector(".vn")?.textContent?.trim();
    const verseNum = vn ? parseInt(vn, 10) : null;
    const verseData = verseNum
      ? this.passage()?.verses.find((v) => v.verse === verseNum)
      : undefined;
    const strongs = this.findStrongs(clean, verseData?.strongsWords ?? []);
    this.openWordMenu({
      word: clean,
      speechWord: wordForSpeech(raw),
      strongs,
      lang: this.activeTab()?.language ?? "en",
      x,
      y,
    });
  }

  /**
   * Desktop's half of the word menu (§D4): right-clicking a word shows the same two choices as
   * a long press. The browser's own context menu is kept when text is selected (so Copy still
   * works) or the pointer isn't over a word. Double-click (unchanged, below) still looks a word
   * up directly.
   */
  onVerseListContextMenu(event: MouseEvent): void {
    const selected = window.getSelection()?.toString().trim() ?? "";
    if (selected) return;
    const raw = this.wordAtPoint(event.clientX, event.clientY);
    const clean = raw.replace(/[^a-zA-Z'-]/g, "").toLowerCase();
    if (!clean) return;

    event.preventDefault();
    const verseNum = this.verseNumberAt(event);
    const verseData = this.passage()?.verses.find((v) => v.verse === verseNum);
    const strongs = this.findStrongs(clean, verseData?.strongsWords ?? []);
    this.openWordMenu({
      word: clean,
      speechWord: wordForSpeech(raw),
      strongs,
      lang: this.activeTab()?.language ?? "en",
      x: event.clientX,
      y: event.clientY,
    });
  }

  confirmWordLookup(): void {
    const menu = this.wordMenu();
    if (!menu) return;
    this.wordSelection.select(menu.word, menu.strongs);
    this.closeWordMenu();
  }

  /** Stays open afterward (§D4) so a second tap/click replays the word. */
  async hearWord(): Promise<void> {
    const menu = this.wordMenu();
    if (!menu) return;
    this.wordMenuMessage.set(null);
    const override = await this.speech.resolveOverride(menu.lang, overrideKey(menu.speechWord));
    const result = await this.speech.speak(override ?? menu.speechWord, { lang: menu.lang });
    if (!result.ok) this.wordMenuMessage.set(result.message ?? null);
  }

  ngOnInit(): void {
    this.translations.load();

    // Update hasStrongs when module changes
    this.module$.subscribe((loc) => {
      if (!loc) return;
      const tab = this.tabs().find((t) => t.moduleId === loc.moduleId);
      this.navState.setHasStrongs(tab?.hasStrongs ?? false);
    });

    // Load passage when module/book/chapter changes
    this.location$
      .pipe(
        switchMap((loc) => {
          if (!loc) return EMPTY;
          this.loading.set(true);
          this.error.set(null);
          this.readError.set(null);
          return this.bibleService
            .getChapter(loc.moduleId, loc.book, loc.chapter)
            .pipe(
              catchError(() => {
                this.error.set("Failed to load passage.");
                this.loading.set(false);
                return EMPTY;
              }),
            );
        }),
        tap(() => this.loading.set(false)),
      )
      .subscribe((passage) => {
        // Deduplicate verses by verse number — some modules have duplicate rows
        const seen = new Set<number>();
        const unique = passage.verses.filter((v) => {
          if (seen.has(v.verse)) return false;
          seen.add(v.verse);
          return true;
        });
        const deduped = { ...passage, verses: unique };
        this.passage.set(deduped);
        this.navState.setVerses(deduped.verses);
      });
  }

  ngOnDestroy(): void {
    this.cancelLongPressTimer();
    if (this.copyMessageTimer !== null) clearTimeout(this.copyMessageTimer);
  }

  onModuleTabClick(tab: TabModule): void {
    this.translations.select(tab);
  }

  /** Show the Strong's number under each tagged word (persisted preference). */
  readonly showStrongs = this.prefs.showStrongs;

  /**
   * Whether the chapter on screen carries Strong's tags. Judged from the verses themselves: a
   * module's own "has Strong's" flag isn't reliable (akjvstrong reports false).
   */
  readonly chapterHasStrongs = computed(
    () => this.passage()?.verses.some((v) => !!v.strongsWords?.length) ?? false,
  );

  /** Clicking a tagged word opens it in the dictionary panel by its Strong's number. */
  onStrongsWordClick(event: MouseEvent, word: StrongsWord): void {
    event.stopPropagation();
    const clean = word.word.replace(/[^a-zA-Z'-]/g, "").toLowerCase();
    this.wordSelection.select(clean || word.word, word.number);
  }

  onVerseClick(verse: Verse): void {
    const newVerse = this.activeVerse() === verse.verse ? null : verse.verse;
    const loc = this.navState.location();
    if (!loc) return;
    this.navState.navigate({ ...loc, verse: newVerse });
  }

  readonly copyMessage = signal<string | null>(null);
  private copyMessageTimer: ReturnType<typeof setTimeout> | null = null;

  async copyVerse(): Promise<void> {
    const verseNum = this.activeVerse();
    const loc = this.navState.location();
    const p = this.passage();
    if (verseNum === null || !loc || !p) return;
    const verseData = p.verses.find((v) => v.verse === verseNum);
    if (!verseData) return;

    const citation = formatVerseCitation({
      html: verseData.text,
      bookName: p.bookName,
      chapter: loc.chapter,
      verse: verseNum,
      translation: this.activeTab()?.label ?? loc.moduleId,
    });
    const ok = await this.clipboard.copy(citation);

    if (this.copyMessageTimer !== null) clearTimeout(this.copyMessageTimer);
    this.copyMessage.set(ok ? `Copied ${loc.book} ${loc.chapter}:${verseNum}` : "Couldn't copy");
    this.copyMessageTimer = setTimeout(() => this.copyMessage.set(null), 2000);
  }

  onVerseDoubleClick(event: MouseEvent): void {
    const selected = window.getSelection()?.toString().trim() ?? "";
    const word = selected || this.wordAtPoint(event.clientX, event.clientY);
    if (!word) return;
    const clean = word.replace(/[^a-zA-Z'-]/g, "").toLowerCase();
    if (!clean) return;

    const verseNum = this.verseNumberAt(event);
    const verseData = this.passage()?.verses.find((v) => v.verse === verseNum);
    const strongs = this.findStrongs(clean, verseData?.strongsWords ?? []);
    this.wordSelection.select(clean, strongs);
  }

  private findStrongs(
    word: string,
    strongsWords: StrongsWord[],
  ): string | null {
    const match = strongsWords.find((sw) =>
      sw.word
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.replace(/[^a-zA-Z'-]/g, "") === word),
    );
    return match?.number ?? null;
  }

  private verseNumberAt(event: MouseEvent): number {
    const row = (event.target as HTMLElement).closest(".v-row");
    const vn = row?.querySelector(".vn")?.textContent?.trim();
    return vn ? parseInt(vn, 10) : 1;
  }

  /**
   * The whole word at a viewport point, found by expanding outward from the
   * caret position `caretRangeFromPoint` gives — that range is collapsed
   * (zero-width), so `.toString()` on it alone is always empty; there's no
   * selection to read text from when nothing was selected to begin with
   * (the long-press lookup above disables selection entirely).
   *
   * Unicode letters/marks (`\p{L}\p{M}`), not just `[A-Za-z']`, so an accented word like
   * "Jehová" is picked up whole instead of truncated at the accent (D5). Firefox has no
   * `caretRangeFromPoint`, only the standard `caretPositionFromPoint`.
   */
  private wordAtPoint(x: number, y: number): string {
    let node: Node | null = null;
    let offset = 0;

    if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(x, y);
      node = range?.startContainer ?? null;
      offset = range?.startOffset ?? 0;
    } else if (typeof (document as any).caretPositionFromPoint === "function") {
      const pos = (document as any).caretPositionFromPoint(x, y);
      node = pos?.offsetNode ?? null;
      offset = pos?.offset ?? 0;
    }

    if (!node || node.nodeType !== Node.TEXT_NODE) return "";
    const text = node.textContent ?? "";
    const isWordChar = (c: string) => /[\p{L}\p{M}']/u.test(c);
    let start = offset;
    let end = start;
    while (start > 0 && isWordChar(text[start - 1])) start--;
    while (end < text.length && isWordChar(text[end])) end++;
    return text.slice(start, end);
  }

  trackByVerse(_: number, v: Verse): number {
    return v.verse;
  }
}
