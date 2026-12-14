import { Injectable, signal } from "@angular/core";

export type ReaderTheme = "light" | "dark";

/** Lines of an interlinear word card that can be switched off to shorten the page. */
export type InterlinearRow = "translit" | "lemma" | "grammar";

@Injectable({ providedIn: "root" })
export class PreferencesService {
  private readonly FONT_KEY = "berean_fontSize";
  private readonly THEME_KEY = "berean_readerTheme";
  private readonly SPLIT_KEY = "berean_splitViewOnTablet";
  private readonly STRONGS_KEY = "berean_showStrongs";
  private readonly INTERLINEAR_KEY = "berean_showInterlinear";
  private readonly HIDDEN_ROWS_KEY = "berean_interlinearHiddenRows";

  readonly fontSize = signal<number>(this.loadFont());
  readonly readerTheme = signal<ReaderTheme>(this.loadTheme());
  /** Opt-in side-by-side reader + study panel on a landscape tablet (default off). */
  readonly splitViewOnTablet = signal<boolean>(this.loadSplit());

  /** Show the Strong's number under each tagged word in the reader (per device, default off). */
  readonly showStrongs = signal<boolean>(this.loadFlag(this.STRONGS_KEY));

  setShowStrongs(on: boolean): void {
    this.showStrongs.set(on);
    this.save(this.STRONGS_KEY, on ? "1" : "0");
  }

  /** Show the chapter as interlinear word cards (per device, default off). */
  readonly showInterlinear = signal<boolean>(this.loadFlag(this.INTERLINEAR_KEY));
  readonly hiddenRows = signal<ReadonlySet<InterlinearRow>>(this.loadHiddenRows());

  setShowInterlinear(on: boolean): void {
    this.showInterlinear.set(on);
    this.save(this.INTERLINEAR_KEY, on ? "1" : "0");
  }

  toggleRow(row: InterlinearRow): void {
    const next = new Set(this.hiddenRows());
    if (!next.delete(row)) next.add(row);
    this.hiddenRows.set(next);
    this.save(this.HIDDEN_ROWS_KEY, [...next].join(","));
  }

  setSplitViewOnTablet(on: boolean): void {
    this.splitViewOnTablet.set(on);
    this.save(this.SPLIT_KEY, on ? "1" : "0");
  }

  increaseFontSize(): void {
    const next = Math.min(this.fontSize() + 1, 22);
    this.fontSize.set(next);
    this.save(this.FONT_KEY, String(next));
  }

  decreaseFontSize(): void {
    const next = Math.max(this.fontSize() - 1, 11);
    this.fontSize.set(next);
    this.save(this.FONT_KEY, String(next));
  }

  toggleTheme(): void {
    const next: ReaderTheme = this.readerTheme() === "light" ? "dark" : "light";
    this.readerTheme.set(next);
    this.save(this.THEME_KEY, next);
  }

  private save(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {}
  }

  private loadFont(): number {
    try {
      const stored = localStorage.getItem(this.FONT_KEY);
      const n = stored ? parseInt(stored, 10) : 13;
      return isNaN(n) ? 13 : Math.max(11, Math.min(22, n));
    } catch {
      return 13;
    }
  }

  private loadHiddenRows(): Set<InterlinearRow> {
    try {
      const stored = localStorage.getItem(this.HIDDEN_ROWS_KEY)?.split(",") ?? [];
      return new Set(stored.filter((r): r is InterlinearRow => ["translit", "lemma", "grammar"].includes(r)));
    } catch {
      return new Set();
    }
  }

  private loadSplit(): boolean {
    return this.loadFlag(this.SPLIT_KEY);
  }

  private loadFlag(key: string): boolean {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  }

  private loadTheme(): ReaderTheme {
    try {
      const stored = localStorage.getItem(this.THEME_KEY);
      return stored === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  }
}
