import { DOCUMENT } from "@angular/common";
import { Injectable, effect, inject, signal } from "@angular/core";
import { SwUpdate } from "@angular/service-worker";
import { pickShell } from "./layout-classification";
import { LayoutService } from "./layout.service";
import { PendingSavesService } from "./pending-saves.service";
import { PreferencesService } from "./preferences.service";
import {
  installHintText,
  installPlatform,
  shouldShowInstallHint,
  themeColorFor,
} from "./pwa-hints";

/** Chrome's install event; not in lib.dom. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const HINT_DISMISSED_KEY = "berean_installHintDismissed";
/** How often an open (or resumed) app asks the server whether a new build exists. */
const UPDATE_CHECK_MS = 6 * 60 * 60 * 1000;

/**
 * PWA behaviour (MOBILE_READING_FIRST_PLAN.md Phase 6): the "update available" bar, the
 * `theme-color` meta that follows the reader theme, and the install tip. Everything degrades to a
 * no-op where there is no service worker (plain-HTTP origins, `ng serve`).
 */
@Injectable({ providedIn: "root" })
export class PwaService {
  private readonly sw = inject(SwUpdate);
  private readonly doc = inject(DOCUMENT);
  private readonly prefs = inject(PreferencesService);
  private readonly layout = inject(LayoutService);
  private readonly pendingSaves = inject(PendingSavesService);

  /** A new build is downloaded and waiting; the bar offers to reload into it. */
  readonly updateReady = signal(false);
  readonly reloading = signal(false);

  private installEvent: BeforeInstallPromptEvent | null = null;
  readonly canPromptInstall = signal(false);
  readonly installHintDismissed = signal(this.loadDismissed());
  readonly standalone = this.isStandalone();

  constructor() {
    if (this.sw.isEnabled) {
      // A version is "ready" once its files are downloaded; it is not activated until the user
      // asks, so a chapter in the middle of being read never swaps under them.
      this.sw.versionUpdates.subscribe((e) => {
        if (e.type === "VERSION_READY") this.updateReady.set(true);
      });
      // The cache is corrupt or the app files no longer match; only a reload recovers.
      this.sw.unrecoverable.subscribe(() => this.updateReady.set(true));

      // An installed app is resumed far more often than it is launched, so check on resume too.
      this.doc.addEventListener("visibilitychange", () => {
        if (this.doc.visibilityState === "visible") void this.check();
      });
      setInterval(() => void this.check(), UPDATE_CHECK_MS);
    }

    effect(() => {
      const color = themeColorFor(pickShell(this.layout.layout()), this.prefs.readerTheme());
      this.setThemeColor(color);
    });

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault(); // keep Chrome's mini-infobar out of the way; the tip offers the button
      this.installEvent = e as BeforeInstallPromptEvent;
      this.canPromptInstall.set(true);
    });
    window.addEventListener("appinstalled", () => {
      this.installEvent = null;
      this.canPromptInstall.set(false);
    });
  }

  private async check(): Promise<void> {
    try {
      await this.sw.checkForUpdate();
    } catch {
      /* offline, or the server is restarting — try again next time */
    }
  }

  /**
   * Switches to the waiting build and reloads. Unsaved notes are flushed first; the reader's
   * position is already saved as it changes, so the same chapter comes back.
   */
  async reload(): Promise<void> {
    if (this.reloading()) return;
    this.reloading.set(true);
    try {
      await this.pendingSaves.flushAll();
      if (this.sw.isEnabled) await this.sw.activateUpdate();
    } finally {
      location.reload();
    }
  }

  // ── Install tip ───────────────────────────────────────────────────────────
  showInstallHint(mobileShell: boolean): boolean {
    return shouldShowInstallHint({
      mobileShell,
      standalone: this.standalone,
      dismissed: this.installHintDismissed(),
    });
  }

  installText(): string {
    return installHintText(
      window.isSecureContext,
      installPlatform(navigator.userAgent, navigator.maxTouchPoints),
      this.canPromptInstall(),
    );
  }

  async promptInstall(): Promise<void> {
    const e = this.installEvent;
    if (!e) return;
    this.installEvent = null;
    this.canPromptInstall.set(false);
    await e.prompt();
    await e.userChoice.catch(() => undefined);
  }

  dismissInstallHint(): void {
    this.installHintDismissed.set(true);
    try {
      localStorage.setItem(HINT_DISMISSED_KEY, "1");
    } catch {}
  }

  private loadDismissed(): boolean {
    try {
      return localStorage.getItem(HINT_DISMISSED_KEY) === "1";
    } catch {
      return false;
    }
  }

  private isStandalone(): boolean {
    return (
      window.matchMedia?.("(display-mode: standalone)").matches === true ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  }

  private setThemeColor(color: string): void {
    // One tag, updated in place. (A second tag with a media query would override it.)
    let meta = this.doc.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = this.doc.createElement("meta");
      meta.name = "theme-color";
      this.doc.head.appendChild(meta);
    }
    meta.content = color;
  }
}
