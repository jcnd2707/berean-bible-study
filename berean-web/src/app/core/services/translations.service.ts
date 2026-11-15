import { Injectable, computed, inject, signal } from "@angular/core";
import { forkJoin } from "rxjs";
import { BibleModuleDetails } from "../models";
import { NavigationStateService } from "./navigation-state.service";
import { ResourcesService } from "./resources.service";

export interface TabModule {
  moduleId: string;
  label: string; // short display label e.g. "BSB", "KJV"
  title: string; // full title for tooltip
  hasStrongs: boolean;
  language: string;
}

/**
 * The Bible modules the reader can show, shared so the desktop reader's
 * translation tabs and the mobile shell's translation sheet read one list and
 * switch translation the same way (MOBILE_READING_FIRST_PLAN.md Phase 2).
 */
@Injectable({ providedIn: "root" })
export class TranslationsService {
  private readonly resources = inject(ResourcesService);
  private readonly nav = inject(NavigationStateService);

  readonly modules = signal<TabModule[]>([]);
  readonly loadFailed = signal(false);
  private started = false;

  readonly active = computed(
    () => this.modules().find((t) => t.moduleId === this.nav.moduleId()) ?? null,
  );

  /** Idempotent: the reader and the mobile shell both call it. */
  load(): void {
    if (this.started) return;
    this.started = true;
    this.resources.getBibles().subscribe({
      next: (mods) => {
        // Start with moduleId as label, then enrich with details.
        this.modules.set(
          mods.map((m) => ({
            moduleId: m.moduleId,
            label: m.moduleId,
            title: m.name,
            hasStrongs: false,
            language: m.language,
          })),
        );
        forkJoin(mods.map((m) => this.resources.getBibleDetails(m.moduleId))).subscribe({
          next: (details) => {
            this.modules.set(
              mods.map((m, i) => {
                const d = details[i] as BibleModuleDetails;
                return {
                  moduleId: m.moduleId,
                  label: d.translation ?? m.moduleId,
                  title: d.title ?? m.name,
                  hasStrongs: d.hasStrongs ?? false,
                  language: m.language,
                };
              }),
            );
          },
        });
      },
      error: () => {
        this.started = false;
        this.loadFailed.set(true);
      },
    });
  }

  /** Switches translation, keeping the book and chapter but dropping the selected verse. */
  select(tab: TabModule): void {
    const loc = this.nav.location();
    if (!loc) return;
    this.nav.setHasStrongs(tab.hasStrongs);
    this.nav.navigate({ ...loc, moduleId: tab.moduleId, verse: null });
  }
}
