import { Component, OnInit, inject, signal } from "@angular/core";
import { ServerStatusService } from "../../core/services/server-status.service";
import { StatusRow, statusAdvice, statusRows } from "../../core/services/server-status";

/**
 * Whether the backend services are reachable and working. Used by the mobile settings sheet's
 * Status tab and the desktop toolbar's Status dialog; it takes its colours from whichever hosts it.
 */
@Component({
  selector: "app-status-panel",
  standalone: true,
  template: `
    <div class="st" aria-live="polite">
      @if (advice(); as text) {
        <p class="st-advice" role="alert">{{ text }}</p>
      }

      @for (row of rows(); track row.id) {
        <div class="st-row">
          <span class="st-dot st-dot--{{ row.state }}" aria-hidden="true"></span>
          <span class="st-label">{{ row.label }}</span>
          <span class="st-state">{{ stateWord[row.state] }}</span>
          <small class="st-detail">{{ row.detail }}</small>
        </div>
      }

      <div class="st-foot">
        <small>{{ checking() ? "Checking…" : "Checked at " + checkedAt() }}</small>
        <button type="button" (click)="refresh()" [disabled]="checking()">Check again</button>
      </div>
      <small class="st-host">Opened from {{ address }}</small>
    </div>
  `,
  styles: [
    `
      .st {
        display: flex;
        flex-direction: column;
        padding: 8px 16px 12px;
        font-size: var(--fs-md);
      }
      .st-advice {
        margin: 4px 0 8px;
        padding: 10px 12px;
        border: 1px solid #c8922a;
        border-radius: 10px;
        background: rgba(200, 146, 42, 0.12);
        font-size: var(--fs-sm);
        line-height: 1.45;
      }
      .st-row {
        display: grid;
        grid-template-columns: 10px 1fr auto;
        align-items: center;
        column-gap: 10px;
        padding: 9px 0;
        border-bottom: 1px solid rgba(128, 128, 128, 0.2);
      }
      .st-dot {
        width: 10px;
        height: 10px;
        border-radius: 50%;
      }
      .st-dot--ok {
        background: #4caf7d;
      }
      .st-dot--warn {
        background: #d9a02b;
      }
      .st-dot--down {
        background: #d9534f;
      }
      .st-state {
        font-size: var(--fs-xs);
        opacity: 0.75;
      }
      .st-detail {
        grid-column: 2 / -1;
        font-size: var(--fs-xs);
        opacity: 0.65;
      }
      .st-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 10px 0 2px;
        button {
          min-height: var(--tap-min);
          padding: 0 16px;
          background: transparent;
          border: 0.5px solid #c8922a;
          border-radius: 8px;
          color: #c8922a;
          font: inherit;
          font-weight: 600;
          cursor: pointer;
          &:disabled {
            opacity: 0.5;
            cursor: default;
          }
        }
      }
      .st-host {
        font-size: var(--fs-2xs);
        opacity: 0.5;
        overflow-wrap: anywhere;
      }
    `,
  ],
})
export class StatusPanelComponent implements OnInit {
  private readonly status = inject(ServerStatusService);

  readonly rows = signal<StatusRow[]>([]);
  readonly advice = signal<string | null>(null);
  readonly checking = signal(false);
  readonly checkedAt = signal("");

  readonly stateWord = { ok: "OK", warn: "Check", down: "Down" } as const;
  readonly address = location.origin;

  ngOnInit(): void {
    this.refresh();
  }

  async refresh(): Promise<void> {
    if (this.checking()) return;
    this.checking.set(true);
    const checks = await this.status.check();
    this.rows.set(statusRows(checks));
    this.advice.set(statusAdvice(checks, location.hostname));
    this.checkedAt.set(new Date().toLocaleTimeString());
    this.checking.set(false);
  }
}
