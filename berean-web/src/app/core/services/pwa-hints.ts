/**
 * Pure decisions behind the PWA polish (MOBILE_READING_FIRST_PLAN.md Phase 6), kept apart from
 * the services and components so they can be tested the same way as the other pure modules.
 */

import type { ShellKind } from "./layout-classification";

export type ReaderTheme = "light" | "dark";

/**
 * The browser UI colour (<meta name="theme-color">, the Android status bar in the installed app).
 * The phone shell's chrome follows the reader theme (its --chrome-bg), so the status bar blends
 * into the top bar; the desktop shell is always dark.
 */
export const THEME_COLOR = {
  desktop: "#070e18",
  phoneDark: "#0d1a26",
  phoneLight: "#faf8f3",
} as const;

export function themeColorFor(shell: ShellKind, readerTheme: ReaderTheme): string {
  if (shell === "desktop") return THEME_COLOR.desktop;
  return readerTheme === "light" ? THEME_COLOR.phoneLight : THEME_COLOR.phoneDark;
}

export type InstallPlatform = "android" | "ios" | "other";

/** Coarse platform sniffing, only to pick the wording of the install tip. */
export function installPlatform(userAgent: string, maxTouchPoints = 0): InstallPlatform {
  if (/android/i.test(userAgent)) return "android";
  // iPadOS 13+ reports itself as a Mac; the touch screen gives it away.
  if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && maxTouchPoints > 1)) {
    return "ios";
  }
  return "other";
}

export interface InstallHintInput {
  /** The mobile shell is showing (phones and, by default, tablets). */
  mobileShell: boolean;
  /** Already running as an installed app. */
  standalone: boolean;
  dismissed: boolean;
}

/** Offered once, in the overflow sheet, only to a mobile browser tab that hasn't been installed. */
export function shouldShowInstallHint(i: InstallHintInput): boolean {
  return i.mobileShell && !i.standalone && !i.dismissed;
}

/**
 * What the tip says. Installing needs a secure context, so a plain-HTTP visit gets the reason
 * (and the README pointer) instead of steps that wouldn't work.
 */
export function installHintText(
  secureContext: boolean,
  platform: InstallPlatform,
  canPromptInstall: boolean,
): string {
  if (!secureContext) {
    return "Installing Berean as an app needs the page to be served over HTTPS.";
  }
  if (canPromptInstall) return "Install Berean for a full-screen app that opens instantly.";
  switch (platform) {
    case "ios":
      return "Tap Share, then Add to Home Screen, to install Berean as an app.";
    case "android":
      return "Open the browser menu and choose Install app (or Add to Home screen).";
    default:
      return "Use your browser's Install or Add to Home Screen option to install Berean as an app.";
  }
}
