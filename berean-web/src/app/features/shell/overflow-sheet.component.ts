import { Component, EventEmitter, Output, inject, signal } from "@angular/core";
import { StatusPanelComponent } from "../status/status-panel.component";
import { NavigationStateService } from "../../core/services/navigation-state.service";
import { PreferencesService } from "../../core/services/preferences.service";
import { LayoutService } from "../../core/services/layout.service";
import { ProfileService } from "../../core/services/profile.service";
import { PerspectiveService } from "../../core/services/perspective.service";
import { PwaService } from "../../core/services/pwa.service";
import { InterlinearService } from "../../core/services/interlinear.service";
import {
  OVERFLOW_ACTIONS,
  OverflowActionId,
  progressSuffix,
} from "../../core/services/overflow-menu";

/**
 * The mobile overflow sheet: every feature the desktop
 * toolbar shows as a button, plus the reading settings, one tap from the ⋮ button or the bottom
 * nav's More. A bottom sheet over a dimmed reader, so font size and theme changes show as they
 * are made. The host owns open/closed state and the back-button registration, and acts on
 * `picked` (the sheet closes first); the settings rows change their preferences directly and
 * leave the sheet open.
 */
@Component({
  selector: "app-overflow-sheet",
  standalone: true,
  imports: [StatusPanelComponent],
  template: `
    <div class="os-backdrop" (click)="closed.emit()"></div>
    <div class="os-sheet" role="dialog" aria-label="Menu and settings">
      <div class="os-header">
        <span class="os-tabs" role="tablist">
          <button role="tab" [class.on]="tab() === 'menu'" [attr.aria-selected]="tab() === 'menu'" (click)="tab.set('menu')">Menu</button>
          <button role="tab" [class.on]="tab() === 'status'" [attr.aria-selected]="tab() === 'status'" (click)="tab.set('status')">Status</button>
        </span>
        <button class="os-close" (click)="closed.emit()" aria-label="Close">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        </button>
      </div>

      <div class="os-body">
        @if (tab() === "status") {
          <app-status-panel />
        } @else {
        <!-- Install tip: once, never a modal. -->
        @if (pwa.showInstallHint(true)) {
          <div class="os-tip" role="note">
            <svg class="os-tip-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M12 8v6M9.3 11.5L12 14.2l2.7-2.7" />
            </svg>
            <span class="os-tip-body">
              <strong>Add to home screen</strong>
              <span>{{ pwa.installText() }}</span>
              @if (!secure) {
                <a [href]="setupUrl" target="_blank" rel="noopener">Setup notes</a>
              }
              @if (pwa.canPromptInstall()) {
                <button class="os-tip-install" (click)="pwa.promptInstall()">Install</button>
              }
            </span>
            <button class="os-tip-dismiss" (click)="pwa.dismissInstallHint()" aria-label="Dismiss tip">
              <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
              </svg>
            </button>
          </div>
        }

        @for (a of actions; track a.id) {
          @if (a.id !== "profile" || profiles.current()) {
            <button class="os-item" (click)="picked.emit(a.id)">
              <svg class="os-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                @switch (a.id) {
                  @case ("search") { <circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /> }
                  @case ("compare") { <path d="M4 8h13M13 4l4 4-4 4" /><path d="M20 16H7M11 12l-4 4 4 4" /> }
                  @case ("progress") { <circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.7 2.7L16 9.5" /> }
                  @case ("sessions") { <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.2 2" /> }
                  @case ("notes") { <path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 13h7M9 17h7" /> }
                  @case ("books") { <path d="M5 4h10a3 3 0 013 3v13H8a3 3 0 01-3-3z" /><path d="M5 17a3 3 0 013-3h10" /> }
                  @case ("profile") { <circle cx="12" cy="8.5" r="3.7" /><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" /> }
                }
              </svg>
              <span>{{ labelFor(a.id) }}</span>
            </button>
          }
        }

        <h2 class="os-section">Settings</h2>

        <div class="os-row">
          <span class="os-row-label">Text size</span>
          <span class="os-stepper">
            <button (click)="prefs.decreaseFontSize()" aria-label="Smaller text">A−</button>
            <span class="os-value">{{ prefs.fontSize() }}px</span>
            <button (click)="prefs.increaseFontSize()" aria-label="Larger text">A+</button>
          </span>
        </div>

        <div class="os-row">
          <span class="os-row-label">Reader theme</span>
          <span class="os-seg" role="group" aria-label="Reader theme">
            <button [class.on]="prefs.readerTheme() === 'light'" [attr.aria-pressed]="prefs.readerTheme() === 'light'" (click)="setTheme('light')">Light</button>
            <button [class.on]="prefs.readerTheme() === 'dark'" [attr.aria-pressed]="prefs.readerTheme() === 'dark'" (click)="setTheme('dark')">Dark</button>
          </span>
        </div>

        <label class="os-row os-row--toggle">
          <span>
            <span class="os-row-label">Strong's numbers</span>
            <small>Shown under tagged words in translations that have them</small>
          </span>
          <input
            type="checkbox"
            [checked]="prefs.showStrongs()"
            (change)="prefs.setShowStrongs($any($event.target).checked)"
          />
        </label>

        @if (interlinear.available()) {
          <label class="os-row os-row--toggle">
            <span>
              <span class="os-row-label">Interlinear</span>
              <small>Each chapter word by word with the Greek or Hebrew</small>
            </span>
            <input
              type="checkbox"
              [checked]="prefs.showInterlinear()"
              (change)="prefs.setShowInterlinear($any($event.target).checked)"
            />
          </label>
        }

        @if (perspectives.perspectives().length > 0) {
          <div class="os-row os-row--stack">
            <span class="os-row-label">Tradition perspective</span>
            <select
              class="os-select"
              aria-label="Tradition perspective"
              [disabled]="perspectives.locked()"
              (change)="perspectives.requestChange($any($event.target).value || null)"
            >
              <option value="" [selected]="!perspectives.selectedId()">No perspective</option>
              @for (p of perspectives.perspectives(); track p.id) {
                <option [value]="p.id" [selected]="p.id === perspectives.selectedId()">{{ p.label }}</option>
              }
            </select>
            <small>
              {{
                perspectives.locked()
                  ? "Fixed for the current Ask conversation. Start a new one in Ask to change it."
                  : "Applies to Ask. Adventist material is only used when you choose it."
              }}
            </small>
          </div>
        }

        @if (layout.layout() === "tablet") {
          <label class="os-row os-row--toggle">
            <span>
              <span class="os-row-label">Dock study panel</span>
              <small>Beside the reader instead of over it, in landscape</small>
            </span>
            <input
              type="checkbox"
              [checked]="prefs.splitViewOnTablet()"
              (change)="dockToggled.emit()"
            />
          </label>
        }
        }
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: contents;
      }
      .os-backdrop {
        position: absolute;
        inset: 0;
        background: rgba(0, 0, 0, 0.4);
        z-index: 40;
      }
      .os-sheet {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        max-height: 85vh;
        max-height: 85dvh;
        display: flex;
        flex-direction: column;
        background: var(--chrome-bg, #0d1a26);
        color: var(--chrome-fg, #e8e3d8);
        border-radius: 14px 14px 0 0;
        box-shadow: 0 -4px 20px rgba(0, 0, 0, 0.3);
        padding-bottom: env(safe-area-inset-bottom);
        padding-left: env(safe-area-inset-left);
        padding-right: env(safe-area-inset-right);
        z-index: 41;
        overflow: hidden;
        animation: os-in 0.2s ease;
      }
      @keyframes os-in {
        from {
          transform: translateY(24px);
          opacity: 0;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .os-sheet {
          animation: none;
        }
      }
      .os-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: 52px;
        padding: 0 8px 0 16px;
        border-bottom: 1px solid var(--chrome-border, rgba(255, 255, 255, 0.08));
        flex-shrink: 0;
      }
      .os-tabs {
        display: flex;
        align-self: stretch;
        gap: 4px;
        button {
          padding: 0 12px;
          background: transparent;
          border: none;
          border-bottom: 2px solid transparent;
          color: var(--chrome-muted, rgba(255, 255, 255, 0.5));
          font-family: inherit;
          font-size: var(--fs-md);
          font-weight: 600;
          cursor: pointer;
          &.on {
            color: inherit;
            border-bottom-color: #c8922a;
          }
        }
      }
      .os-close {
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
      .os-body {
        overflow-y: auto;
        overscroll-behavior: contain;
        padding-bottom: 8px;
      }
      .os-tip {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        margin: 10px 12px 4px;
        padding: 10px 4px 10px 12px;
        background: var(--chrome-chip-bg, rgba(255, 255, 255, 0.06));
        border: 0.5px solid var(--chrome-chip-border, rgba(255, 255, 255, 0.14));
        border-radius: 10px;
        font-size: var(--fs-sm);
      }
      .os-tip-icon {
        flex: none;
        margin-top: 2px;
        color: #c8922a;
      }
      .os-tip-body {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 2px;
        span {
          color: var(--chrome-muted, rgba(255, 255, 255, 0.5));
        }
        a {
          color: #c8922a;
          padding: 6px 0;
        }
      }
      .os-tip-install {
        min-height: 36px;
        margin-top: 6px;
        padding: 0 14px;
        background: #c8922a;
        color: #1a1208;
        border: none;
        border-radius: 999px;
        font: inherit;
        font-weight: 600;
        cursor: pointer;
      }
      .os-tip-dismiss {
        flex: none;
        width: var(--tap-min, 44px);
        height: var(--tap-min, 44px);
        display: flex;
        align-items: center;
        justify-content: center;
        margin: -6px 0;
        background: transparent;
        border: none;
        color: var(--chrome-muted, rgba(255, 255, 255, 0.5));
        cursor: pointer;
      }
      .os-item {
        display: flex;
        align-items: center;
        gap: 14px;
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
      }
      .os-icon {
        flex-shrink: 0;
        color: #c8922a;
      }
      .os-section {
        margin: 8px 0 0;
        padding: 14px 16px 6px;
        border-top: 1px solid var(--chrome-border, rgba(255, 255, 255, 0.08));
        font-size: var(--fs-xs);
        font-weight: 600;
        letter-spacing: 0.6px;
        text-transform: uppercase;
        color: var(--chrome-muted, rgba(255, 255, 255, 0.5));
      }
      .os-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        min-height: var(--tap-min);
        padding: 8px 16px;
        font-size: var(--fs-md);
        small {
          display: block;
          font-size: var(--fs-xs);
          color: var(--chrome-muted, rgba(255, 255, 255, 0.5));
        }
        input[type="checkbox"] {
          width: 22px;
          height: 22px;
          accent-color: #c8922a;
          flex-shrink: 0;
        }
      }
      .os-row--toggle {
        cursor: pointer;
      }
      .os-row--stack {
        flex-direction: column;
        align-items: stretch;
        gap: 6px;
      }
      .os-stepper,
      .os-seg {
        display: flex;
        align-items: center;
        gap: 6px;
        button {
          min-width: var(--tap-min);
          min-height: var(--tap-min);
          padding: 0 12px;
          background: var(--chrome-chip-bg, rgba(255, 255, 255, 0.06));
          border: 0.5px solid var(--chrome-chip-border, rgba(255, 255, 255, 0.14));
          border-radius: 8px;
          color: inherit;
          font-family: inherit;
          font-size: var(--fs-md);
          cursor: pointer;
        }
      }
      .os-seg {
        gap: 0;
        button {
          border-radius: 0;
          &:first-child {
            border-radius: 8px 0 0 8px;
          }
          &:last-child {
            border-radius: 0 8px 8px 0;
            border-left: none;
          }
          &.on {
            color: #c8922a;
            border-color: #c8922a;
            font-weight: 600;
          }
        }
      }
      .os-value {
        min-width: 44px;
        text-align: center;
        font-size: var(--fs-sm);
        color: var(--chrome-muted, rgba(255, 255, 255, 0.5));
      }
      .os-select {
        min-height: var(--tap-min);
        padding: 0 10px;
        background: var(--chrome-chip-bg, rgba(255, 255, 255, 0.06));
        border: 0.5px solid var(--chrome-chip-border, rgba(255, 255, 255, 0.14));
        border-radius: 8px;
        color: inherit;
        font-family: inherit;
        font-size: var(--fs-md);
        &:disabled {
          opacity: 0.5;
        }
        option {
          color: #2c2825;
        }
      }
    `,
  ],
})
export class OverflowSheetComponent {
  readonly nav = inject(NavigationStateService);
  readonly prefs = inject(PreferencesService);
  readonly layout = inject(LayoutService);
  readonly profiles = inject(ProfileService);
  readonly perspectives = inject(PerspectiveService);
  readonly pwa = inject(PwaService);
  readonly interlinear = inject(InterlinearService);

  /** Installing needs HTTPS; without it the tip points at the README section that explains how. */
  readonly secure = window.isSecureContext;
  readonly setupUrl = "https://github.com/jcnd2707/berean-bible-study#mobile--tablet";

  readonly actions = OVERFLOW_ACTIONS;
  readonly tab = signal<"menu" | "status">("menu");

  @Output() closed = new EventEmitter<void>();
  /** An action row was tapped; the host closes the sheet and carries it out. */
  @Output() picked = new EventEmitter<OverflowActionId>();
  @Output() dockToggled = new EventEmitter<void>();

  labelFor(id: OverflowActionId): string {
    const base = this.actions.find((a) => a.id === id)?.label ?? id;
    if (id === "progress") {
      const p = this.nav.readingProgress();
      return base + progressSuffix(p.totalChapters, p.percent);
    }
    if (id === "profile") {
      const name = this.profiles.current()?.name;
      return name ? `${base} (${name})` : base;
    }
    return base;
  }

  setTheme(theme: "light" | "dark"): void {
    if (this.prefs.readerTheme() !== theme) this.prefs.toggleTheme();
  }
}
