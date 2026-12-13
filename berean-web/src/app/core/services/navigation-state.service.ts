import { Injectable, inject, signal, computed } from "@angular/core";
import { BibleLocation, Verse, CommentaryEntry, BookEntry, ReadChapter } from "../models";
import { BackStackService } from "./back-stack.service";
import { chapterKey, computeProgress } from "./reading-progress";
import { SheetLevel, defaultLevelForTab } from "./sheet-snap";
import { HistoryPlace, backFrom, placeVerse, recordJump } from "./reading-history";

export type RightTab = "commentary" | "notes" | "xrefs" | "interlinear" | "dictionary" | "ask";

/** Asks the book reader to open a book at a chapter (1-based position in the book's chapter list). */
export interface BookRequest {
  moduleId: string;
  chapterIndex: number;
}

export interface WordContext {
  word: string;
  strongs: string | null;
  definition: string; // formatted definition text
  source: string; // e.g. "Strong's H430" or "Easton's"
}

/** A verse the reader should scroll to once that chapter is on screen. */
export interface ScrollTarget {
  book: string;
  chapter: number;
  verse: number;
  align: ScrollLogicalPosition;
}

/** What the "Continuing: <title> · last studied <date> · <passage>" banner shows. */
export interface ContinuingSessionInfo {
  title: string;
  passage: string | null;
  lastStudiedIso: string;
}

@Injectable({ providedIn: "root" })
export class NavigationStateService {
  private readonly backStack = inject(BackStackService);

  // Stable closer references so BackStackService can find/replace the right
  // one — a fresh arrow function on every call wouldn't be recognizable.
  private readonly closeSearchFn = () => this.closeSearch();
  private readonly closeCompareFn = () => this.closeCompare();
  private readonly closeNotesListFn = () => this.closeNotesList();
  private readonly closeBooksFn = () => this.closeBooks();
  private readonly closeBookDrawerFn = () => this.closeBookDrawer();
  private readonly closeProfileSwitcherFn = () => this.closeProfileSwitcher();
  private readonly closeSessionsFn = () => this.closeSessions();
  private readonly closeProgressFn = () => this.closeProgress();

  private readonly _location = signal<BibleLocation | null>(null);
  private readonly _maxChapter = signal<number>(1);
  private readonly _hasStrongs = signal<boolean>(false);
  private readonly _verses = signal<Verse[]>([]);
  private readonly _books = signal<BookEntry[]>([]);
  private readonly _activeCommentary = signal<CommentaryEntry | null>(null);
  private readonly _activeCommentaryMod = signal<string>("");
  private readonly _activeWord = signal<WordContext | null>(null);
  private readonly _showSearch = signal<boolean>(false);
  private readonly _showCompare = signal<boolean>(false);
  private readonly _notedReferences = signal<Set<string>>(new Set());
  // "book.chapter" (canonical book number) -> when it was marked read.
  private readonly _readChapters = signal<ReadonlyMap<string, string>>(new Map());
  private readonly _showNotesList = signal<boolean>(false);
  private readonly _showBooks = signal<boolean>(false);
  // Tablet/phone book+chapter navigation drawer (desktop shows BookSidebar inline instead).
  private readonly _showBookDrawer = signal<boolean>(false);
  private readonly _showProfileSwitcher = signal<boolean>(false);
  private readonly _showSessions = signal<boolean>(false);
  private readonly _showProgress = signal<boolean>(false);
  private readonly _continuingBanner = signal<ContinuingSessionInfo | null>(null);
  private readonly _requestedRightTab = signal<RightTab | null>(null);
  private readonly _requestedSheetLevel = signal<SheetLevel>("half");
  private readonly _requestedCommentaryModule = signal<string | null>(null);
  private readonly _requestedBook = signal<BookRequest | null>(null);
  private readonly _history = signal<readonly HistoryPlace[]>([]);
  private readonly _scrollTarget = signal<ScrollTarget | null>(null);
  // The verse at the top of the reader, reported as it scrolls.
  private topVerse: { book: string; chapter: number; verse: number } | null = null;

  readonly location = this._location.asReadonly();
  readonly maxChapter = this._maxChapter.asReadonly();
  readonly hasStrongs = this._hasStrongs.asReadonly();
  readonly verses = this._verses.asReadonly();
  readonly books = this._books.asReadonly();
  readonly activeCommentary = this._activeCommentary.asReadonly();
  readonly activeCommentaryMod = this._activeCommentaryMod.asReadonly();
  readonly activeWord = this._activeWord.asReadonly();
  readonly showSearch = this._showSearch.asReadonly();
  readonly showCompare = this._showCompare.asReadonly();
  readonly notedReferences = this._notedReferences.asReadonly();
  readonly readChapters = this._readChapters.asReadonly();
  readonly showNotesList = this._showNotesList.asReadonly();
  readonly showBooks = this._showBooks.asReadonly();
  readonly showBookDrawer = this._showBookDrawer.asReadonly();
  readonly showProfileSwitcher = this._showProfileSwitcher.asReadonly();
  readonly showSessions = this._showSessions.asReadonly();
  readonly showProgress = this._showProgress.asReadonly();
  readonly continuingBanner = this._continuingBanner.asReadonly();

  // One-shot requests the panels consume (used when a chat citation is clicked).
  readonly requestedRightTab = this._requestedRightTab.asReadonly();
  /** How tall the mobile study sheet should open for the pending tab request; other shells ignore it. */
  readonly requestedSheetLevel = this._requestedSheetLevel.asReadonly();
  readonly requestedCommentaryModule = this._requestedCommentaryModule.asReadonly();
  readonly requestedBook = this._requestedBook.asReadonly();
  readonly history = this._history.asReadonly();
  readonly scrollTarget = this._scrollTarget.asReadonly();

  readonly moduleId = computed(() => this._location()?.moduleId ?? null);
  readonly book = computed(() => this._location()?.book ?? null);
  readonly chapter = computed(() => this._location()?.chapter ?? null);
  readonly verse = computed(() => this._location()?.verse ?? null);

  /** Whole-Bible reading progress, from the read chapters and the loaded book list. */
  readonly readingProgress = computed(() => computeProgress(this._readChapters(), this._books()));

  readonly activeVerseText = computed(() => {
    const v = this._location()?.verse;
    if (!v) return null;
    return this._verses().find((vs) => vs.verse === v)?.text ?? null;
  });

  /** "John 2:14" for the place "back" would return to, or null when there is none. */
  readonly backLabel = computed(() => {
    const loc = this._location();
    const back = loc && backFrom(this._history(), loc);
    if (!back) return null;
    const { book, chapter } = back.place;
    const name = this._books().find((b) => b.abbreviation === book)?.name ?? book;
    const verse = placeVerse(back.place);
    return verse === null ? `${name} ${chapter}` : `${name} ${chapter}:${verse}`;
  });

  readonly contextStrip = computed(() => {
    const loc = this._location();
    if (!loc) return null;
    return {
      moduleId: loc.moduleId,
      book: loc.book,
      chapter: loc.chapter,
      verse: loc.verse,
    };
  });

  toggleSearch(): void {
    if (this._showSearch()) {
      this.closeSearch();
      return;
    }
    this._showCompare.set(false); // mutual exclusion only — doesn't touch the back stack, open() below replaces it in place
    this._showSessions.set(false);
    this._showProgress.set(false);
    this._showSearch.set(true);
    this.backStack.open(this.closeSearchFn);
  }
  closeSearch(): void {
    if (!this._showSearch()) return;
    this._showSearch.set(false);
    this.backStack.close(this.closeSearchFn);
  }
  toggleCompare(): void {
    if (this._showCompare()) {
      this.closeCompare();
      return;
    }
    this._showSearch.set(false);
    this._showSessions.set(false);
    this._showProgress.set(false);
    this._showCompare.set(true);
    this.backStack.open(this.closeCompareFn);
  }
  closeCompare(): void {
    if (!this._showCompare()) return;
    this._showCompare.set(false);
    this.backStack.close(this.closeCompareFn);
  }
  toggleNotesList(): void {
    if (this._showNotesList()) {
      this.closeNotesList();
      return;
    }
    this._showBooks.set(false);
    this._showSessions.set(false);
    this._showProgress.set(false);
    this._showNotesList.set(true);
    this.backStack.open(this.closeNotesListFn);
  }
  closeNotesList(): void {
    if (!this._showNotesList()) return;
    this._showNotesList.set(false);
    this.backStack.close(this.closeNotesListFn);
  }
  toggleSessions(): void {
    if (this._showSessions()) {
      this.closeSessions();
      return;
    }
    this._showBooks.set(false);
    this._showNotesList.set(false);
    this._showSearch.set(false);
    this._showCompare.set(false);
    this._showProgress.set(false);
    this._showSessions.set(true);
    this.backStack.open(this.closeSessionsFn);
  }
  closeSessions(): void {
    if (!this._showSessions()) return;
    this._showSessions.set(false);
    this.backStack.close(this.closeSessionsFn);
  }
  toggleProgress(): void {
    if (this._showProgress()) {
      this.closeProgress();
      return;
    }
    this._showBooks.set(false);
    this._showNotesList.set(false);
    this._showSessions.set(false);
    this._showSearch.set(false);
    this._showCompare.set(false);
    this._showProgress.set(true);
    this.backStack.open(this.closeProgressFn);
  }
  closeProgress(): void {
    if (!this._showProgress()) return;
    this._showProgress.set(false);
    this.backStack.close(this.closeProgressFn);
  }
  toggleBooks(): void {
    if (this._showBooks()) {
      this.closeBooks();
      return;
    }
    this._showNotesList.set(false);
    this._showSessions.set(false);
    this._showProgress.set(false);
    this._showSearch.set(false);
    this._showCompare.set(false);
    this._showBooks.set(true);
    this.backStack.open(this.closeBooksFn);
  }
  closeBooks(): void {
    if (!this._showBooks()) return;
    this._showBooks.set(false);
    this.backStack.close(this.closeBooksFn);
  }

  toggleBookDrawer(): void {
    if (this._showBookDrawer()) {
      this.closeBookDrawer();
      return;
    }
    this._showBookDrawer.set(true);
    this.backStack.open(this.closeBookDrawerFn);
  }
  closeBookDrawer(): void {
    if (!this._showBookDrawer()) return;
    this._showBookDrawer.set(false);
    this.backStack.close(this.closeBookDrawerFn);
  }

  toggleProfileSwitcher(): void {
    if (this._showProfileSwitcher()) {
      this.closeProfileSwitcher();
      return;
    }
    this._showProfileSwitcher.set(true);
    this.backStack.open(this.closeProfileSwitcherFn);
  }
  closeProfileSwitcher(): void {
    if (!this._showProfileSwitcher()) return;
    this._showProfileSwitcher.set(false);
    this.backStack.close(this.closeProfileSwitcherFn);
  }

  /** Shows a commentary on a passage: go to the verse and open that module in the commentary tab. */
  openCommentary(
    moduleId: string,
    bookNumber: number,
    chapter: number,
    verse: number | null,
  ): void {
    const abbr = this.bookAbbrFromNumber(bookNumber);
    if (!abbr) return;
    const translation = this._location()?.moduleId ?? "KJV";
    this.closeBooks();
    this.jumpTo({ moduleId: translation, book: abbr, chapter, verse });
    this._requestedCommentaryModule.set(moduleId);
    // Peek, so the verse the citation points at stays visible above the sheet
    //.
    this._requestedSheetLevel.set("peek");
    this._requestedRightTab.set("commentary");
  }

  /** Opens the book reader on a chapter of a prose book. */
  openBookChapter(moduleId: string, chapterIndex: number): void {
    this._showProgress.set(false);
    this._showNotesList.set(false);
    this._showSearch.set(false);
    this._showCompare.set(false);
    this._showBooks.set(true);
    this.backStack.open(this.closeBooksFn);
    this._requestedBook.set({ moduleId, chapterIndex });
  }

  /**
   * One-tap jump from the verse action bar to a study-panel
   * tab. On the mobile shell it opens the study sheet at `level` (half for the
   * reference tools, full for Ask unless told otherwise).
   */
  requestRightTab(tab: RightTab, level: SheetLevel = defaultLevelForTab(tab)): void {
    this._requestedSheetLevel.set(level);
    this._requestedRightTab.set(tab);
  }
  clearRequestedRightTab(): void {
    this._requestedRightTab.set(null);
  }
  clearRequestedCommentaryModule(): void {
    this._requestedCommentaryModule.set(null);
  }
  clearRequestedBook(): void {
    this._requestedBook.set(null);
  }

  /** Shown when a session is opened *from the list* (not the silent auto-resume after a reload). */
  announceContinuing(info: ContinuingSessionInfo): void {
    this._continuingBanner.set(info);
  }
  clearContinuingBanner(): void {
    this._continuingBanner.set(null);
  }

  setNotedReferences(refs: string[]): void {
    this._notedReferences.set(new Set(refs));
  }

  hasNoteForChapter(book: string, chapter: number): boolean {
    const prefix = `${book}.${chapter}`;
    for (const r of this._notedReferences()) {
      if (r === prefix || r.startsWith(prefix + ".")) return true;
    }
    return false;
  }

  setReadChapters(chapters: ReadChapter[]): void {
    this._readChapters.set(new Map(chapters.map((c) => [chapterKey(c.book, c.chapter), c.readAt])));
  }

  /** Marks a chapter read (with the time it was marked) or, given null, unmarks it. */
  setChapterRead(book: number, chapter: number, readAt: string | null): void {
    const next = new Map(this._readChapters());
    if (readAt === null) next.delete(chapterKey(book, chapter));
    else next.set(chapterKey(book, chapter), readAt);
    this._readChapters.set(next);
  }

  /** When the chapter was marked read, or null if it isn't. Takes the canonical book number. */
  readAtForChapter(book: number, chapter: number): string | null {
    return this._readChapters().get(chapterKey(book, chapter)) ?? null;
  }

  hasReadChapter(book: number, chapter: number): boolean {
    return this._readChapters().has(chapterKey(book, chapter));
  }

  setBooks(books: BookEntry[]): void {
    this._books.set(books);
  }

  bookAbbrFromNumber(bookNumber: number): string | null {
    return (
      this._books().find((b) => b.number === bookNumber)?.abbreviation ?? null
    );
  }

  /** Matches full name, abbreviation, or partial name (case-insensitive) */
  bookAbbrFromName(input: string): string | null {
    const q = input.toLowerCase().trim();
    const books = this._books();
    // Exact abbreviation match first
    let found = books.find((b) => b.abbreviation.toLowerCase() === q);
    if (found) return found.abbreviation;
    // Exact full name
    found = books.find((b) => b.name.toLowerCase() === q);
    if (found) return found.abbreviation;
    // Starts-with match on name
    found = books.find((b) => b.name.toLowerCase().startsWith(q));
    if (found) return found.abbreviation;
    return null;
  }

  navigate(location: BibleLocation): void {
    this._location.set(location);
  }

  /**
   * Goes somewhere else (a search result, cross-reference, note, the book picker), remembering the
   * place left so `goBack` can return to it. Reading on — previous/next chapter, tapping a verse,
   * changing translation — uses `navigate` and remembers nothing.
   */
  jumpTo(location: BibleLocation): void {
    const from = this._location();
    if (from) {
      const top = this.topVerse;
      this._history.set(
        recordJump(
          this._history(),
          {
            book: from.book,
            chapter: from.chapter,
            verse: from.verse,
            topVerse: top && top.book === from.book && top.chapter === from.chapter ? top.verse : null,
          },
          location,
        ),
      );
    }
    this.moveTo(location, location.verse, "center");
  }

  /** Returns to the newest remembered place, in the translation being read now. */
  goBack(): void {
    const current = this._location();
    const back = current && backFrom(this._history(), current);
    if (!current || !back) return;
    const { book, chapter, verse } = back.place;
    this._history.set(back.rest);
    // A selected verse was mid-screen or thereabouts; an unselected one was at the top.
    this.moveTo(
      { moduleId: current.moduleId, book, chapter, verse },
      placeVerse(back.place),
      verse === null ? "start" : "center",
    );
  }

  private moveTo(location: BibleLocation, scrollTo: number | null, align: ScrollLogicalPosition): void {
    const book = this._books().find((b) => b.abbreviation === location.book);
    if (book) this._maxChapter.set(book.chapterCount);
    this._location.set(location);
    if (scrollTo === null) this._scrollTarget.set(null);
    else this.requestScroll(location.book, location.chapter, scrollTo, align);
  }

  requestScroll(book: string, chapter: number, verse: number, align: ScrollLogicalPosition): void {
    this._scrollTarget.set({ book, chapter, verse, align });
  }
  clearScrollTarget(): void {
    this._scrollTarget.set(null);
  }

  setTopVerse(book: string, chapter: number, verse: number): void {
    this.topVerse = { book, chapter, verse };
  }

  setHistory(history: readonly HistoryPlace[]): void {
    this._history.set(history);
  }
  clearHistory(): void {
    this._history.set([]);
  }

  setMaxChapter(max: number): void {
    this._maxChapter.set(max);
  }

  setHasStrongs(value: boolean): void {
    this._hasStrongs.set(value);
  }

  setVerses(verses: Verse[]): void {
    this._verses.set(verses);
  }

  /** Called by CommentaryComponent when the active verse matches an entry */
  setActiveCommentary(entry: CommentaryEntry | null, moduleId: string): void {
    this._activeCommentary.set(entry);
    this._activeCommentaryMod.set(moduleId);
  }

  /** Called by DictionaryPanelComponent when a lookup result is shown */
  setActiveWord(ctx: WordContext | null): void {
    this._activeWord.set(ctx);
  }

  selectVerse(verse: number): void {
    const current = this._location();
    if (!current) return;
    this._location.set({ ...current, verse });
  }

  clearVerse(): void {
    const current = this._location();
    if (!current) return;
    this._location.set({ ...current, verse: null });
  }

  prevChapter(): void {
    const loc = this._location();
    if (!loc || loc.chapter <= 1) return;
    this._location.set({ ...loc, chapter: loc.chapter - 1, verse: null });
  }

  nextChapter(): void {
    const loc = this._location();
    if (!loc || loc.chapter >= this._maxChapter()) return;
    this._location.set({ ...loc, chapter: loc.chapter + 1, verse: null });
  }
}
