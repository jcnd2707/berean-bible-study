import { Component, computed, inject, signal } from "@angular/core";
import { pickShell } from "./core/services/layout-classification";
import { DesktopShellComponent } from "./features/shell/desktop-shell.component";
import { PhoneShellComponent } from "./features/shell/phone-shell.component";
import { KeyboardShortcutsService } from "./core/services/keyboard-shortcuts.service";
import { ReadingPositionService } from "./core/services/reading-position.service";
import { ReadingProgressService } from "./core/services/reading-progress.service";
import { LayoutService } from "./core/services/layout.service";
import { ProfileService } from "./core/services/profile.service";
import { ProfilePickerComponent } from "./features/profiles/profile-picker.component";
import { NavigationStateService } from "./core/services/navigation-state.service";
import { PwaService } from "./core/services/pwa.service";
import { UpdateBarComponent } from "./features/shell/update-bar.component";

/** Picks the shell for the current viewport (pickShell), behind the profile picker (D1). */
@Component({
  selector: "app-root",
  standalone: true,
  imports: [DesktopShellComponent, PhoneShellComponent, ProfilePickerComponent, UpdateBarComponent],
  template: `
    @if (!profileReady()) {
      <!-- Waiting on ProfileService.ready — avoids flashing the picker before localStorage is checked. -->
    } @else if (!profiles.current()) {
      <app-profile-picker />
    } @else {
      @switch (shell()) {
        @case ("phone") {
          <app-phone-shell />
        }
        @default {
          <app-desktop-shell />
        }
      }

      @if (nav.showProfileSwitcher()) {
        <app-profile-picker [closable]="true" (closed)="nav.closeProfileSwitcher()" />
      }
    }

    <app-update-bar />
  `,
})
export class AppComponent {
  private readonly _kb = inject(KeyboardShortcutsService); // activates global shortcuts
  private readonly _readingPosition = inject(ReadingPositionService); // activates save/restore
  private readonly _readingProgress = inject(ReadingProgressService); // loads which chapters are marked read
  private readonly _pwa = inject(PwaService); // update checks and the theme-color meta
  readonly layout = inject(LayoutService);
  readonly profiles = inject(ProfileService);
  readonly nav = inject(NavigationStateService);
  readonly profileReady = signal(false);
  readonly shell = computed(() => pickShell(this.layout.layout()));

  constructor() {
    this.profiles.ready.then(() => this.profileReady.set(true));
  }
}
