import { ChangeDetectionStrategy, Component, inject, input, signal } from "@angular/core";
import { InterlinearRow } from "../../core/services/preferences.service";
import { WordSelectionService } from "../../core/services/word-selection.service";
import { describeGrammar, partOfSpeech } from "./grammar";
import { InterlinearWord, lookupText } from "./verse-view";

/**
 * One verse of the reader's interlinear view: a wrapping row of word cards in KJV order.
 * OnPush because a long chapter has well over a thousand of them.
 */
@Component({
  selector: "app-interlinear-cards",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (word of words(); track $index) {
      <span class="card">
        @if (word.english) {
          <span class="en">{{ word.english }}</span>
        } @else {
          <span class="en en--none" title="No English word of its own">({{ word.gloss || "–" }})</span>
        }
        @if (word.original) {
          <span class="orig" [attr.lang]="language() === 'hebrew' ? 'he' : 'el'" dir="auto">{{ word.original }}</span>
          @if (!hidden().has("translit")) {
            <span class="translit">{{ word.transliteration }}</span>
          }
        }
        @if (word.strongs) {
          <button
            type="button"
            class="strongs"
            [attr.aria-label]="'Look up ' + word.strongs"
            (click)="lookUp($event, word)"
          >
            {{ word.strongs }}
          </button>
        }
        @if (word.lemma && !hidden().has("lemma")) {
          <span class="lemma" dir="auto" [title]="'Dictionary form: ' + word.lemmaGloss">{{ word.lemma }}</span>
        }
        @if (word.morphology && !hidden().has("grammar")) {
          <button
            type="button"
            class="grammar"
            [attr.data-pos]="kind(word)"
            [attr.aria-expanded]="open() === $index"
            (click)="toggle($event, $index)"
          >
            {{ word.morphology }}
          </button>
          @if (open() === $index) {
            <span class="spelled">{{ grammar(word) }}</span>
          }
        }
      </span>
    }
  `,
  styleUrl: "./interlinear-cards.component.scss",
})
export class InterlinearCardsComponent {
  private readonly wordSelection = inject(WordSelectionService);

  readonly words = input.required<InterlinearWord[]>();
  readonly language = input.required<"greek" | "hebrew">();
  readonly hidden = input.required<ReadonlySet<InterlinearRow>>();

  /** Index of the card whose grammar is spelled out. */
  readonly open = signal<number | null>(null);

  grammar(word: InterlinearWord): string {
    return describeGrammar(word.morphology, this.language());
  }

  kind(word: InterlinearWord): string {
    return partOfSpeech(word.morphology, this.language()) ?? "other";
  }

  // Both buttons sit inside a verse row, so the tap must not also select the verse.
  lookUp(event: Event, word: InterlinearWord): void {
    event.stopPropagation();
    if (word.strongs) this.wordSelection.select(lookupText(word), word.strongs, true);
  }

  toggle(event: Event, index: number): void {
    event.stopPropagation();
    this.open.update((open) => (open === index ? null : index));
  }
}
