import { Component, inject, computed, signal } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { NavigationStateService } from "../../core/services/navigation-state.service";
import { PreferencesService } from "../../core/services/preferences.service";
import { BackStackService } from "../../core/services/back-stack.service";
import { StatusPanelComponent } from "../status/status-panel.component";

@Component({
  selector: "app-toolbar",
  standalone: true,
  imports: [CommonModule, FormsModule, StatusPanelComponent],
  template: `
    <div class="toolbar">
      <button
        class="tb-btn"
        (click)="nav.prevChapter()"
        [disabled]="!canGoPrev()"
        title="Previous chapter (Alt+←)"
      >
        ◀
      </button>
      <button
        class="tb-btn"
        (click)="nav.nextChapter()"
        title="Next chapter (Alt+→)"
      >
        ▶
      </button>

      @if (nav.backLabel(); as back) {
        <button
          type="button"
          class="tb-btn tb-btn--back"
          (click)="nav.goBack()"
          [title]="'Back to ' + back + ' (Alt+Backspace)'"
        >
          ↩ {{ back }}
        </button>
      }

      <div class="tb-sep"></div>

      <form class="ref-form" (submit)="onRefSubmit($event)">
        <input
          class="ref-box"
          [value]="editing() ? refInput() : referenceLabel()"
          (focus)="onRefFocus()"
          (blur)="onRefBlur()"
          (input)="refInput.set($any($event.target).value)"
          (keydown.escape)="onRefEscape()"
          placeholder="e.g. John 3:16"
          title="Type a reference and press Enter to navigate"
        />
      </form>

      <div class="tb-sep"></div>

      <button
        class="tb-btn"
        [class.tb-btn--active]="nav.showCompare()"
        (click)="nav.toggleCompare()"
        title="Compare translations"
      >
        Compare
      </button>
      <button
        class="tb-btn"
        [class.tb-btn--active]="nav.showSearch()"
        (click)="nav.toggleSearch()"
        title="Search the Bible (Ctrl+F)"
      >
        Search
      </button>
      <button
        class="tb-btn"
        [class.tb-btn--active]="nav.showNotesList()"
        (click)="nav.toggleNotesList()"
        title="Browse all notes"
      >
        My Notes
      </button>
      <button
        class="tb-btn"
        [class.tb-btn--active]="nav.showSessions()"
        (click)="nav.toggleSessions()"
        title="Browse study sessions"
      >
        Sessions
      </button>
      <button
        class="tb-btn"
        [class.tb-btn--active]="nav.showProgress()"
        (click)="nav.toggleProgress()"
        title="See which chapters you've read"
      >
        Progress@if (nav.readingProgress().totalChapters > 0) { · {{ nav.readingProgress().percent }}%}
      </button>
      <button
        class="tb-btn"
        [class.tb-btn--active]="nav.showBooks()"
        (click)="nav.toggleBooks()"
        title="Read books"
      >
        Books
      </button>

      <div class="tb-sep"></div>

      <button
        class="tb-btn tb-btn--icon"
        (click)="prefs.decreaseFontSize()"
        title="Decrease font size"
      >
        A−
      </button>
      <button
        class="tb-btn tb-btn--icon"
        (click)="prefs.increaseFontSize()"
        title="Increase font size"
      >
        A+
      </button>
      <button
        class="tb-btn tb-btn--icon"
        [title]="
          prefs.readerTheme() === 'light'
            ? 'Switch to dark reader'
            : 'Switch to light reader'
        "
        (click)="prefs.toggleTheme()"
      >
        {{ prefs.readerTheme() === "light" ? "☽" : "☀" }}
      </button>

      <button
        class="tb-btn"
        [class.tb-btn--active]="showStatus()"
        (click)="openStatus()"
        title="See whether the backend services are working"
      >
        Status
      </button>

      <div class="toolbar-right">
        <span class="ai-ctx-badge">{{ contextLabel() }}</span>
      </div>
    </div>

    @if (showStatus()) {
      <div class="status-backdrop" (click)="closeStatus()"></div>
      <div class="status-dialog" role="dialog" aria-label="Status">
        <div class="status-head">
          <span>Status</span>
          <button type="button" class="tb-btn" (click)="closeStatus()" aria-label="Close">✕</button>
        </div>
        <app-status-panel />
      </div>
    }
  `,
  styles: [
    `
      .toolbar {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        min-height: 36px;
        background: #0d1a26;
        padding: 6px 12px;
        gap: var(--gap);
        border-bottom: 1px solid rgba(255, 255, 255, 0.05);
        flex-shrink: 0;
      }
      .tb-btn {
        background: rgba(255, 255, 255, 0.05);
        border: 0.5px solid rgba(255, 255, 255, 0.1);
        border-radius: 4px;
        padding: var(--pad-btn);
        min-height: var(--tap-min);
        color: rgba(255, 255, 255, 0.45);
        font-size: var(--fs-xs);
        cursor: pointer;
        letter-spacing: 0.2px;
        transition:
          background 0.1s,
          color 0.1s;
        font-family: inherit;
      }
      .tb-btn:hover:not(:disabled) {
        background: rgba(255, 255, 255, 0.09);
        color: rgba(255, 255, 255, 0.75);
      }
      .tb-btn:disabled {
        opacity: 0.3;
        cursor: default;
      }
      .tb-btn--active {
        background: rgba(200, 146, 42, 0.15);
        border-color: rgba(200, 146, 42, 0.4);
        color: #c8922a;
      }
      .tb-btn--back {
        color: #c8922a;
        border-color: rgba(200, 146, 42, 0.35);
        white-space: nowrap;
      }
      .tb-btn--back:hover:not(:disabled) {
        color: #e0a83a;
      }
      .tb-btn--icon {
        padding: var(--pad-btn);
        font-size: var(--fs-sm);
      }
      .tb-sep {
        width: 0.5px;
        height: 20px;
        background: rgba(255, 255, 255, 0.08);
        margin: 0 4px;
        flex-shrink: 0;
      }
      .status-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.4);
        z-index: 100;
      }
      .status-dialog {
        position: fixed;
        top: 80px;
        left: 50%;
        transform: translateX(-50%);
        width: min(440px, 92vw);
        max-height: 80vh;
        overflow-y: auto;
        background: #0d1a26;
        color: #e8e3d8;
        border: 0.5px solid rgba(255, 255, 255, 0.14);
        border-radius: 12px;
        box-shadow: 0 10px 40px rgba(0, 0, 0, 0.4);
        z-index: 101;
      }
      .status-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 16px;
        font-weight: 600;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      }
      .ref-form {
        display: flex;
      }
      .ref-box {
        background: rgba(255, 255, 255, 0.06);
        border: 0.5px solid rgba(255, 255, 255, 0.14);
        border-radius: 5px;
        padding: 4px 12px;
        min-height: var(--tap-min);
        color: #e8e3d8;
        font-size: var(--fs-base);
        min-width: 150px;
        outline: none;
        font-family: inherit;
        transition:
          border-color 0.15s,
          background 0.15s;
        cursor: pointer;
      }
      .ref-box:focus {
        border-color: rgba(200, 146, 42, 0.5);
        background: rgba(255, 255, 255, 0.09);
        cursor: text;
      }
      .ref-box::placeholder {
        color: rgba(255, 255, 255, 0.25);
      }
      .toolbar-right {
        margin-left: auto;
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .ai-ctx-badge {
        font-size: var(--fs-2xs);
        padding: 3px 10px;
        border-radius: 10px;
        background: rgba(200, 146, 42, 0.1);
        border: 0.5px solid rgba(200, 146, 42, 0.3);
        color: #c8922a;
        letter-spacing: 0.3px;
        white-space: nowrap;
      }
    `,
  ],
})
export class ToolbarComponent {
  readonly nav = inject(NavigationStateService);
  readonly prefs = inject(PreferencesService);
  private readonly backStack = inject(BackStackService);

  readonly showStatus = signal(false);
  private readonly closeStatusFn = () => this.closeStatus();

  openStatus(): void {
    if (this.showStatus()) return;
    this.showStatus.set(true);
    this.backStack.open(this.closeStatusFn); // Escape closes it
  }

  closeStatus(): void {
    if (!this.showStatus()) return;
    this.showStatus.set(false);
    this.backStack.close(this.closeStatusFn);
  }

  readonly editing = signal(false);
  readonly refInput = signal("");

  readonly referenceLabel = computed(() => {
    const loc = this.nav.location();
    if (!loc) return "No passage selected";
    const verse = loc.verse ? `:${loc.verse}` : "";
    return `${loc.book} ${loc.chapter}${verse}`;
  });

  readonly contextLabel = computed(() => {
    const loc = this.nav.location();
    if (!loc) return "No context";
    const verse = loc.verse ? `:${loc.verse}` : "";
    return `Context: ${loc.book} ${loc.chapter}${verse} · ${loc.moduleId}`;
  });

  readonly canGoPrev = computed(() => {
    const loc = this.nav.location();
    return loc !== null && loc.chapter > 1;
  });

  onRefFocus(): void {
    this.editing.set(true);
    this.refInput.set(this.referenceLabel());
  }

  onRefBlur(): void {
    this.editing.set(false);
  }

  onRefEscape(): void {
    this.editing.set(false);
    (document.activeElement as HTMLElement)?.blur();
  }

  onRefSubmit(e: Event): void {
    e.preventDefault();
    const parsed = this.parseReference(this.refInput().trim());
    if (!parsed) return;
    const loc = this.nav.location();
    if (!loc) return;

    const bookAbbr = this.nav.bookAbbrFromName(parsed.book);
    if (!bookAbbr) return;

    this.nav.jumpTo({
      moduleId: loc.moduleId,
      book: bookAbbr,
      chapter: parsed.chapter,
      verse: parsed.verse ?? null,
    });
    this.editing.set(false);
    (document.activeElement as HTMLElement)?.blur();
  }

  /**
   * Parses "John 3:16", "Gen 1", "Genesis 1:1", "Jhn 3.16" etc.
   */
  private parseReference(
    input: string,
  ): { book: string; chapter: number; verse?: number } | null {
    // Match: word(s) + space + number + optional :or. + number
    const match = input.match(/^(.+?)\s+(\d+)(?:[:.]\s*(\d+))?$/);
    if (!match) return null;
    return {
      book: match[1].trim(),
      chapter: parseInt(match[2], 10),
      verse: match[3] ? parseInt(match[3], 10) : undefined,
    };
  }
}
