import { Component, computed, effect, inject, input, signal, untracked } from "@angular/core";
import { toObservable, takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { HttpErrorResponse } from "@angular/common/http";
import { Subject, catchError, combineLatest, distinctUntilChanged, map, of, startWith, switchMap } from "rxjs";
import { InterlinearChapter, InterlinearService } from "../../core/services/interlinear.service";
import { NavigationStateService } from "../../core/services/navigation-state.service";
import { SpeechService } from "../../core/services/speech.service";
import { WordSelectionService } from "../../core/services/word-selection.service";
import { PHONETIC_NORMAL_RATE } from "../dictionary/phonetic-speech";
import { describeGrammar } from "./grammar";
import { translitToSpeech } from "./translit-speech";
import { InterlinearWord, englishLine, originalLine } from "./verse-view";

/** The selected verse word by word: the American KJV beside the Greek or Hebrew. */
@Component({
  selector: "app-interlinear",
  standalone: true,
  templateUrl: "./interlinear.component.html",
  styleUrl: "./interlinear.component.scss",
})
export class InterlinearComponent {
  private readonly service = inject(InterlinearService);
  private readonly speech = inject(SpeechService);
  private readonly wordSelection = inject(WordSelectionService);
  readonly nav = inject(NavigationStateService);

  /** Whether this tab is showing. Nothing is fetched until it is. */
  readonly active = input(false);

  readonly chapter = signal<InterlinearChapter | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly speechMessage = signal<string | null>(null);
  /** Index of the row whose grammar is spelled out. */
  readonly openGrammar = signal<number | null>(null);

  readonly words = computed<InterlinearWord[]>(() => {
    const verse = this.nav.verse();
    return this.chapter()?.verses.find((v) => v.verse === verse)?.words ?? [];
  });
  readonly english = computed(() => englishLine(this.words()));
  readonly original = computed(() => originalLine(this.words()));
  readonly isHebrew = computed(() => this.chapter()?.language === "hebrew");

  readonly reference = computed(() => {
    const loc = this.nav.location();
    if (!loc?.verse) return "";
    const name = this.nav.books().find((b) => b.abbreviation === loc.book)?.name ?? loc.book;
    return `${name} ${loc.chapter}:${loc.verse}`;
  });

  private readonly retry$ = new Subject<void>();

  constructor() {
    // The chapter to have on hand, or null while the tab is out of sight or no verse is selected.
    const wanted = computed(() => {
      const loc = this.nav.location();
      return this.active() && loc?.verse ? `${loc.book}/${loc.chapter}` : null;
    });

    combineLatest([toObservable(wanted).pipe(distinctUntilChanged()), this.retry$.pipe(startWith(undefined))])
      .pipe(
        switchMap(([key]) => {
          if (!key) return of(undefined);
          const [book, chapter] = key.split("/");
          this.chapter.set(null);
          this.error.set(null);
          this.loading.set(true);
          return this.service.getChapter(book, Number(chapter)).pipe(
            map((result) => ({ result, error: null as string | null })),
            catchError((e: HttpErrorResponse) =>
              of({
                result: null,
                error:
                  e.status === 404
                    ? "No interlinear data for this passage."
                    : "Couldn't load the interlinear text.",
              }),
            ),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((response) => {
        if (!response) return; // keep what is loaded for when the tab comes back
        this.chapter.set(response.result);
        this.error.set(response.error);
        this.loading.set(false);
      });

    effect(() => {
      this.nav.location();
      untracked(() => {
        this.openGrammar.set(null);
        this.speechMessage.set(null);
      });
    });
  }

  retry(): void {
    this.retry$.next();
  }

  grammar(word: InterlinearWord): string {
    return describeGrammar(word.morphology, this.chapter()?.language ?? "greek");
  }

  toggleGrammar(index: number): void {
    this.openGrammar.update((open) => (open === index ? null : index));
  }

  /** Opens the Strong's entry: in the dictionary panel on desktop, the Dictionary tab elsewhere. */
  lookUp(word: InterlinearWord): void {
    if (!word.strongs) return;
    const text = word.english.replace(/[^a-zA-Z' -]/g, "").trim() || word.gloss || word.original;
    this.wordSelection.select(text, word.strongs, true);
  }

  isSpeaking(word: InterlinearWord): boolean {
    return this.speech.isSpeaking(translitToSpeech(word.transliteration));
  }

  async hear(word: InterlinearWord): Promise<void> {
    this.speechMessage.set(null);
    const result = await this.speech.speak(translitToSpeech(word.transliteration), {
      lang: "en",
      rate: PHONETIC_NORMAL_RATE,
    });
    if (!result.ok) this.speechMessage.set(result.message ?? null);
  }
}
