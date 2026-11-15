# Mobile reading-first plan

Make Berean comfortable on a phone or tablet by making the chapter text the
whole screen and everything else transient, the way Blue Letter Bible and
similar readers work. This is a redesign of the existing Angular shells in
`berean-web`, not a new app. Delete this file when the work is done (as was
done with the first mobile plan in c39aeac).

## Why not a native app

Everything Berean does lives on the home server: the e-Sword modules, the
retrieval index, the Claude CLI. A native app would be a thin client over
the same Resource API and SignalR hub, so it would cost a second UI codebase
and app-store plumbing without changing what the reading experience could
be. The web app already ships a standalone PWA manifest; a service worker
(Phase 6) is what's missing to make the installed app feel native. If Play
Store distribution or on-device Bible text is ever wanted, Capacitor can
wrap the same Angular build later.

## What's wrong today

Measured against the two screenshots the plan is modelled on:

| Today | BLB model |
|---|---|
| Tablet shell is a shrunken desktop: 12-button toolbar + reference box, reader, and a study panel taking 50% of the screen by default with 5 tabs. | Reader is the whole screen. Top bar has 3–4 controls. |
| Study panel is permanently docked; collapsing it is a double-tap on a resize handle nobody discovers. | Study content slides up over the text when asked for and goes away when dismissed. |
| Translation tab bar and Strong's toggle sit above every chapter. | Translation is one control in the top bar; tagging is a setting. |
| Phone shell is closer to the target (bottom nav, one view at a time) but Study and Ask replace the reader instead of overlaying it, and the dictionary sheet has no peek/half/full gesture. | Panels overlay the text so you never lose your place. |
| Phone and tablet are two separate shells that already drift (tablet-only tabs in `RightPanelComponent`, different top bars). | One mobile design, with a split option for wide screens. |

The layout classifier (`layout-classification.ts`: phone when the short side
is under 480px, desktop at 1200px and up, tablet in between) is fine and
stays. What changes is which shell each class gets.

## Design principles

1. **Reading is the default state.** Opening the app shows a chapter and
   nothing competing with it.
2. **Everything else is a sheet.** Commentary, cross-refs, notes,
   dictionary, Ask, compare, search, settings all open as a bottom sheet
   over the reader (peek / half / full) or a full-screen page that returns
   to the reader on close. Nothing is docked unless the user opts in.
3. **The verse is the entry point.** Tap a verse → compact action row →
   the chosen tool opens on that verse. This already exists in the reader
   (`verse-actions` in `bible-reader.component.html`); it becomes the
   primary way into study features.
4. **Progressive disclosure.** Font size, theme, Strong's tagging,
   tradition perspective, progress, sessions and profile live behind one
   overflow / settings sheet.
5. **One mobile shell.** Phone and tablet-portrait share it. Tablet
   landscape may dock the sheet beside the reader as an opt-in.
6. **Don't break desktop.** `DesktopShellComponent` is untouched.

## Phases

Each phase is independently shippable and leaves the app working. Phase 1
alone removes most of the clutter; later phases can be reordered if one
turns out to be more valuable in practice.

### Phase 1 — Quick relief: tablet gets the phone shell

**Goal:** stop showing the desktop-style split on a tablet without
designing anything new.

**Changes**
- `app.component.ts`: route `tablet` to `PhoneShellComponent` in portrait.
  In landscape, route to the tablet shell only if a new preference
  `splitViewOnTablet` (PreferencesService, localStorage, default `false`)
  is on; otherwise the phone shell.
- `right-panel.component.ts`: the Dictionary and Ask tabs that are gated on
  `layout.layout() === "tablet"` must also appear when the phone shell is
  hosting a tablet-class viewport. Gate on "not desktop" instead.
- `phone-shell.component.ts`: it already renders `AiChatComponent` and the
  dictionary sheet itself, so the Ask tab in `RightPanelComponent` is
  redundant there; confirm nothing double-mounts the chat (two SignalR
  subscriptions) once tablets use this shell.
- `layout-classification.test.js`: add cases for the new routing decision
  (extract a pure `pickShell(layout, orientation, splitPref)` next to
  `classifyLayout` so it's testable the same way).

**Acceptance**
- 533×752 tablet in portrait shows the phone shell; rotating to landscape
  still shows the phone shell until the split preference is enabled.
- Desktop at ≥1200px unchanged.
- No duplicated chat stream or duplicated dictionary lookups on a tablet.

**Risk:** low. Nothing is deleted; the tablet shell stays reachable via the
preference.

### Phase 2 — Reading-first top bar

**Goal:** the top of the screen looks like a Bible reader, not a toolbar.

**Changes**
- New top bar for the mobile shell with exactly: menu (☰, opens the
  books/chapters picker), reference chip ("Psalm 138 · KJV", opens the
  picker to the current book), translation chip (opens a translation sheet
  listing the modules that `tabs()` in the reader currently shows as a tab
  bar), overflow (⋮, Phase 5 sheet). Previous/next chapter move to
  floating edge buttons over the reader (as in the first screenshot) or
  swipe; keep the hardware/Alt shortcuts.
- `bible-reader.component.html`: hide the `trans-bar` (translation tabs +
  Strong's toggle) when the host is the mobile shell. Add a reader input
  (`@Input() chrome: "full" | "minimal"`) rather than sniffing layout
  inside the reader, so desktop keeps the tab bar.
- Hide the top bar on scroll-down, reveal on scroll-up (the first plan
  deferred this; it matters most in landscape where height is short).
  Pure CSS/IntersectionObserver, no library.
- Replace emoji icons in the bottom nav with inline SVG so they render the
  same on Android, iOS and desktop Chrome.

**Acceptance**
- Top bar is one row, ≤4 controls, 56px tall (matches `--tap-min`
  44px targets with padding).
- Translation switch takes two taps (chip → pick) and returns to the same
  chapter and verse.
- Scrolling a long chapter hides the bar; a short upward scroll brings it
  back.

**Risk:** the reader's translation tabs also drive `onModuleTabClick`
logic (module switch keeps verse). Reuse that method from the sheet
rather than reimplementing.

### Phase 3 — The study sheet

**Goal:** study tools overlay the text instead of replacing it.

**Changes**
- Generalise the phone shell's dictionary sheet into a `StudySheet`
  component hosting the `RightPanelComponent` tabs (Commentary, Notes,
  Cross-refs, Dictionary, Ask). Three snap heights: peek (~20dvh, shows
  the tab strip and first lines), half (~50dvh), full (100dvh minus the
  top bar). Drag on the handle; snap on release; velocity flick jumps a
  level. Extract the snap/velocity maths into a pure module
  (`sheet-snap.ts`) with a Node test like the other pure modules.
- Verse action row (`verse-actions`) opens the sheet at half on the
  chosen tab for that verse. `nav.requestRightTab()` already carries the
  tab; add the desired snap level to the request.
- Bottom nav: Read closes the sheet; Study opens it at half on the last
  tab; Ask opens it at full on the Ask tab. The Ask conversation stays
  mounted inside the sheet so a streaming answer survives dismissal
  (today's `[hidden]` approach already does this; keep it).
- Back button / Escape (`back-stack.service.ts`): one press steps the
  sheet down a level (full → half → closed) instead of closing outright.
- Chat citations (tap a reference in an answer) navigate the reader
  underneath and drop the sheet to peek so the verse is visible.

**Acceptance**
- From a chapter, tap verse → Commentary → sheet at half; reader is still
  scrollable above it; swipe down dismisses it; the verse highlight stays.
- Asking a question and dismissing the sheet mid-answer, then reopening
  Ask, shows the answer still streaming.
- Dictionary long-press behaviour is unchanged from the user's point of
  view, just inside the shared sheet.

**Risk:** medium. Pointer handling for drag vs. scroll inside the sheet
(scrollable commentary text under a draggable handle) is the fiddly part.
Keep the drag surface to the handle row only, as the dictionary sheet
already does.

### Phase 4 — Tablet landscape split (opt-in)

**Goal:** people who liked the side-by-side view on a wide tablet keep it,
without it being the default.

**Changes**
- Replace `TabletShellComponent` with a "docked sheet" mode of the mobile
  shell: when `splitViewOnTablet` is on and orientation is landscape, the
  study sheet renders as a right-hand column (reusing today's drag handle
  and persisted `berean_tabletStudyShare_*` share) instead of a bottom
  sheet. Same components, same state, different placement.
- Toggle lives in the Phase 5 settings sheet and also appears as a
  "Dock" button in the sheet's handle row when the viewport is tablet
  landscape.
- Delete `tablet-shell.component.ts` once this mode covers it.

**Acceptance**
- Tablet landscape with Dock on: reader left, study column right, drag to
  resize, share remembered per orientation as today.
- Rotating to portrait collapses the column back into a bottom sheet at
  the same tab.

### Phase 5 — Overflow and settings sheet

**Goal:** everything that used to be a toolbar button is one tap away but
off-screen by default.

**Changes**
- Overflow (⋮) opens a sheet with: Search, Compare translations, Reading
  progress, Study sessions, All notes, Books (prose modules), Switch
  profile, and a Settings section with font size (−/+), reader theme
  (light/dark), Strong's tagging on/off, tradition perspective (the
  Adventist opt-in), Dock study panel on tablet.
- Search and Compare open as full-height sheets instead of the current
  reader overlays (`search-overlay` in the reader stays for desktop).
- The phone shell's existing More view becomes this sheet; the bottom nav
  keeps Read / Study / Ask / More.
- Strong's tagging becomes a persisted preference (today it's a per-visit
  signal in the reader).

**Acceptance**
- No feature that the desktop toolbar exposes is unreachable on mobile;
  list them against `toolbar.component.ts`'s 12 buttons and tick each.
- Settings persist across reloads and per device (localStorage), not per
  profile, matching font size today.

### Phase 6 — PWA polish

**Goal:** the installed app launches instantly, survives a flaky Wi-Fi
hop to the server, and looks native.

**Changes**
- `ng add @angular/pwa`: service worker with `ngsw-config.json`. App
  shell and static assets prefetch; `/resource/*` chapter and module
  requests use a `performance` strategy with a short max-age so
  recently-read chapters open offline; `/agent/*` and the SignalR hub are
  excluded from caching entirely.
- Update flow: `SwUpdate` listens for a new version and shows a one-line
  "Update available — reload" bar rather than silently swapping mid-read.
- `manifest.webmanifest`: `theme_color` follows the reader theme (set
  `<meta name="theme-color">` dynamically from `prefs.readerTheme()`),
  add `orientation: any`, add a maskable icon check on a real Android
  home screen.
- Safe areas: top bar and bottom nav already pad with
  `env(safe-area-inset-*)`; audit the sheet and floating prev/next buttons.
- Install hint: on first visit from a mobile browser that isn't standalone,
  a dismissible "Add to home screen" tip in the overflow sheet (never a
  modal).
- README's Mobile & tablet section already documents the HTTPS reverse
  proxy requirement; link it from the hint.

**Acceptance**
- Lighthouse PWA audit passes installability.
- Airplane mode after reading a chapter: the app opens and shows that
  chapter; Ask shows a clear "server unreachable" state instead of a
  spinner.
- Deploying a new web build shows the update bar on an open tablet
  without losing the current chapter.

### Phase 7 — Cleanup and docs

- Update every code comment that cites `MOBILE_PLAN.md §n` to cite this
  file's phase, then delete this file when all phases ship.
- Rewrite README "Mobile & tablet" to describe the reading-first shell,
  the sheet gestures, and the Dock option.
- Remove `tablet-shell.component.ts` and any `layout.layout() === "tablet"`
  gates that no longer matter.
- Keep `classifyLayout` and its test; add the shell-picking test from
  Phase 1 and the sheet-snap test from Phase 3 to `npm run test:unit`.

## Decisions to confirm before Phase 2

- **Chapter navigation:** floating prev/next buttons over the text (as in
  the first screenshot) versus swipe only. Recommendation: both, buttons
  fade while scrolling.
- **Sheet default height** when opened from a verse action: half.
  Recommendation: half for Commentary / Cross-refs / Notes, full for Ask.
- **Light chrome on mobile?** Both reference screenshots use light chrome
  around the text; Berean's mobile shells use dark chrome (#0b1520) around
  a light reader. Recommendation: make the shell chrome follow
  `prefs.readerTheme()` so light reader means light chrome.
- **Tablet landscape default:** sheet (recommended) or dock. The plan
  assumes sheet by default with Dock opt-in.

## Out of scope

- Native app, app-store packaging, push notifications.
- Offline AI answers or offline full-text search (needs the server).
- Changes to desktop layout or to the Resource API / Agent.
- Reading plans or audio playback (features visible in the first
  screenshot but not currently in Berean).
