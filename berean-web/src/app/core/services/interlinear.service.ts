import { Injectable, inject, signal } from "@angular/core";
import { HttpClient, HttpErrorResponse, HttpParams } from "@angular/common/http";
import { Observable, catchError, forkJoin, map, of } from "rxjs";
import { environment } from "../../../environments/environment";
import type { InterlinearWord } from "../../features/interlinear/verse-view";

export interface InterlinearChapter {
  book: string;
  bookNumber: number;
  chapter: number;
  language: "greek" | "hebrew";
  translation: string;
  attribution: string;
  verses: { verse: number; words: InterlinearWord[] }[];
}

@Injectable({ providedIn: "root" })
export class InterlinearService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.apiBaseUrl;

  /**
   * False once the server says the interlinear data isn't installed, so the tab and button can be
   * left out. True until then: an unreachable server says nothing either way.
   */
  readonly available = signal(true);

  constructor() {
    // One verse from each testament, in case only one set of files is installed. Kept out of the
    // service worker's cache so that installing the files is noticed on the next load.
    const missing = (reference: string) =>
      this.http
        .get(`${this.base}/api/interlinear/${reference}`, {
          params: new HttpParams().set("ngsw-bypass", "true"),
        })
        .pipe(
          map(() => false),
          catchError((e: HttpErrorResponse) => of(e.status === 404)),
        );

    forkJoin([missing("Gen/1/1"), missing("Jhn/1/1")]).subscribe(([old, neu]) =>
      this.available.set(!(old && neu)),
    );
  }

  getChapter(book: string, chapter: number): Observable<InterlinearChapter> {
    return this.http.get<InterlinearChapter>(`${this.base}/api/interlinear/${book}/${chapter}`);
  }
}
