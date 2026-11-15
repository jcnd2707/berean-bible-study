import { Component, inject, signal } from "@angular/core";
import { AgentHubService } from "../../core/services/agent-hub.service";
import { LayoutService } from "../../core/services/layout.service";
import { PwaService } from "../../core/services/pwa.service";

/**
 * "Update available — reload" (MOBILE_READING_FIRST_PLAN.md Phase 6). A one-line bar floating over
 * the shell, shown once a new build has been downloaded by the service worker. The swap only
 * happens when the button is pressed, never mid-read; "Later" hides it until the next time a
 * check finds the update still waiting (the next launch or resume).
 */
@Component({
  selector: "app-update-bar",
  standalone: true,
  template: `
    @if (pwa.updateReady() && !hidden()) {
      <div class="update-bar" [class.update-bar--mobile]="layout.layout() !== 'desktop'" role="status">
        <span class="update-text">Update available</span>
        <button
          class="update-reload"
          [disabled]="pwa.reloading() || hub.isAnswering()"
          [title]="hub.isAnswering() ? 'Wait for the answer to finish' : ''"
          (click)="pwa.reload()"
        >
          {{ pwa.reloading() ? "Reloading…" : "Reload" }}
        </button>
        <button class="update-later" (click)="hidden.set(true)" aria-label="Dismiss until next launch">
          Later
        </button>
      </div>
    }
  `,
  styles: [
    `
      .update-bar {
        position: fixed;
        z-index: 200;
        left: 50%;
        transform: translateX(-50%);
        bottom: 16px;
        max-width: calc(100vw - 16px);
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 4px 6px 4px 16px;
        background: #0d1a26;
        color: #e8e3d8;
        border: 1px solid rgba(255, 255, 255, 0.18);
        border-radius: 999px;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
        font-family: "Segoe UI", system-ui, sans-serif;
        font-size: var(--fs-sm, 14px);
      }
      /* Clear of the bottom nav (56px) and the home indicator. */
      .update-bar--mobile {
        bottom: calc(68px + env(safe-area-inset-bottom));
      }
      .update-text {
        white-space: nowrap;
      }
      button {
        min-height: var(--tap-min, 44px);
        padding: 0 14px;
        border: none;
        border-radius: 999px;
        font: inherit;
        font-weight: 600;
        cursor: pointer;
      }
      .update-reload {
        background: #c8922a;
        color: #1a1208;
        &:disabled {
          opacity: 0.6;
          cursor: default;
        }
      }
      .update-later {
        background: transparent;
        color: rgba(232, 227, 216, 0.7);
        font-weight: 500;
      }
    `,
  ],
})
export class UpdateBarComponent {
  readonly pwa = inject(PwaService);
  readonly layout = inject(LayoutService);
  readonly hub = inject(AgentHubService);
  readonly hidden = signal(false);
}
