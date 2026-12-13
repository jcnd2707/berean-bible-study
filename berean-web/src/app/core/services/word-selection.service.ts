import { Injectable, signal } from "@angular/core";

export interface WordSelection {
  word: string; // cleaned plain word
  strongs: string | null; // e.g. "H430" if extracted from KJV text, else null
  /** Show the Strong's entry even if a plain-word dictionary is the one open. */
  preferStrongs: boolean;
}

@Injectable({ providedIn: "root" })
export class WordSelectionService {
  private readonly _selection = signal<WordSelection | null>(null);
  readonly selection = this._selection.asReadonly();

  select(word: string, strongs: string | null = null, preferStrongs = false): void {
    this._selection.set({ word, strongs, preferStrongs });
  }

  clear(): void {
    this._selection.set(null);
  }
}
