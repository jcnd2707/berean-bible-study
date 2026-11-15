import { Component, EventEmitter, Output, inject } from "@angular/core";
import { TabModule, TranslationsService } from "../../core/services/translations.service";
import { PreferencesService } from "../../core/services/preferences.service";
import { NavigationStateService } from "../../core/services/navigation-state.service";

/**
 * Bottom sheet listing the Bible translations, opened from the mobile top
 * bar's translation chip (MOBILE_READING_FIRST_PLAN.md Phase 2). Replaces the
 * reader's translation tab bar on mobile; picking one goes through the same
 * TranslationsService.select() the tabs use, so the book and chapter stay put.
 * The host owns open/closed state (and the back-button registration) and
 * listens for `closed`.
 */
@Component({
  selector: "app-translation-sheet",
  standalone: true,
  template: `
    <div class="ts-backdrop" (click)="closed.emit()"></div>
    <div class="ts-sheet" role="dialog" aria-label="Translation">
      <div class="ts-header">
        <span class="ts-title">Translation</span>
        <button class="ts-close" (click)="closed.emit()" aria-label="Close">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        </button>
      </div>

      <div class="ts-list">
        @for (tab of translations.modules(); track tab.moduleId) {
          <button
            class="ts-item"
            [class.active]="tab.moduleId === nav.moduleId()"
            (click)="pick(tab)"
          >
            <span class="ts-label">{{ tab.label }}</span>
            <span class="ts-name">{{ tab.title }}</span>
            @if (tab.moduleId === nav.moduleId()) {
              <svg class="ts-check" width="16" height="16" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path d="M2 6.5l2.5 2.5L10 3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            }
          </button>
        } @empty {
          <p class="ts-empty">
            {{ translations.loadFailed() ? "Couldn't load the translations." : "Loading…" }}
          </p>
        }
      </div>

      <label class="ts-toggle">
        <span>
          Strong's numbers
          <small>Shown under tagged words in translations that have them</small>
        </span>
        <input
          type="checkbox"
          [checked]="prefs.showStrongs()"
          (change)="prefs.setShowStrongs($any($event.target).checked)"
        />
      </label>
    </div>
  `,
  styles: [
    `
      :host {
        display: contents;
      }
      .ts-backdrop {
        position: absolute;
        inset: 0;
        background: rgba(0, 0, 0, 0.4);
        z-index: 40;
      }
      .ts-sheet {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        max-height: 70vh;
        max-height: 70dvh;
        display: flex;
        flex-direction: column;
        background: var(--chrome-bg, #0d1a26);
        color: var(--chrome-fg, #e8e3d8);
        border-radius: 14px 14px 0 0;
        box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.3);
        padding-bottom: env(safe-area-inset-bottom);
        z-index: 41;
        overflow: hidden;
      }
      .ts-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: 52px;
        padding: 0 8px 0 16px;
        border-bottom: 1px solid var(--chrome-border, rgba(255, 255, 255, 0.08));
        flex-shrink: 0;
      }
      .ts-title {
        font-size: var(--fs-md);
        font-weight: 600;
      }
      .ts-close {
        width: var(--tap-min);
        height: var(--tap-min);
        display: flex;
        align-items: center;
        justify-content: center;
        background: transparent;
        border: none;
        color: var(--chrome-muted, rgba(255, 255, 255, 0.5));
        cursor: pointer;
      }
      .ts-list {
        overflow-y: auto;
        padding: 6px 0;
      }
      .ts-item {
        display: flex;
        align-items: baseline;
        gap: 12px;
        width: 100%;
        min-height: var(--tap-min);
        padding: 12px 16px;
        background: transparent;
        border: none;
        color: inherit;
        font-family: inherit;
        font-size: var(--fs-md);
        text-align: left;
        cursor: pointer;
        &.active {
          color: #c8922a;
        }
      }
      .ts-label {
        font-weight: 700;
        min-width: 56px;
      }
      .ts-name {
        flex: 1;
        min-width: 0;
        font-size: var(--fs-sm);
        color: var(--chrome-muted, rgba(255, 255, 255, 0.5));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ts-check {
        align-self: center;
        flex-shrink: 0;
        color: #c8922a;
      }
      .ts-empty {
        padding: 16px;
        font-size: var(--fs-sm);
        color: var(--chrome-muted, rgba(255, 255, 255, 0.5));
      }
      .ts-toggle {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        min-height: var(--tap-min);
        padding: 12px 16px;
        border-top: 1px solid var(--chrome-border, rgba(255, 255, 255, 0.08));
        font-size: var(--fs-md);
        flex-shrink: 0;
        small {
          display: block;
          font-size: var(--fs-xs);
          color: var(--chrome-muted, rgba(255, 255, 255, 0.5));
        }
        input {
          width: 22px;
          height: 22px;
          accent-color: #c8922a;
          flex-shrink: 0;
        }
      }
    `,
  ],
})
export class TranslationSheetComponent {
  readonly translations = inject(TranslationsService);
  readonly prefs = inject(PreferencesService);
  readonly nav = inject(NavigationStateService);

  @Output() closed = new EventEmitter<void>();

  pick(tab: TabModule): void {
    this.translations.select(tab);
    this.closed.emit();
  }
}
