# Plan: interlinear view and "back to where I was"

Status: 2026-12-13. Phases 1 to 3 are merged and deployed. Phase 4 is built on branch `interlinear-chapter`.

## Summary

| Phase | What you get | Size |
|---|---|---|
| 1 | A back button that returns to the verse you were reading | Small, web only |
| 2 | Interlinear data and API | Medium, Resource API only |
| 3 | Per-verse interlinear (like the phone screenshot) | Medium |
| 4 | Whole-chapter inline interlinear (like the web screenshot) | Medium |

Each phase ships on its own. Phase 1 comes first because it is small and does not depend on new data.

---

## Phase 1: back to where I was (done)

As built, with two additions to what is below: a move within the same chapter is not saved, and the phone pill has a ✕ that clears the history.

### Behaviour

- A **jump** saves the place you left. A button labelled with that place (`← John 3:16`) takes you back. Pressing it again goes further back.
- Jumps: search results, cross-references, notes, sessions, progress panel, book/chapter picker, the reference box, AI chat citations.
- Not jumps: next/previous chapter, swipe, switching translation, tapping a verse. You are still reading in the same place.
- Going back keeps your current translation.
- Example: reading John 2, you open Matthew for a quick look, flip a few chapters, press `← John 2:…` and you are back where you were.
- Choosing a book and then a chapter counts as **one** jump. The picker navigates twice (book, then chapter), so without this, back would stop at Matthew 1.
- Keeps the last 50 places per profile, in this browser (same scope as the current reading position).

### Changes

1. **New `core/services/reading-history.ts`**: pure push/pop functions (cap, no consecutive duplicates, safe parsing of stored JSON), with `tests/reading-history.test.js`.
2. **`NavigationStateService`**: add `jumpTo(location)` (save current place, then navigate) and `goBack()`. `openCommentary` uses it too.
3. **Jump call sites** switch from `navigate` to `jumpTo`: search panel, cross-references, notes list, sessions list, progress panel, book sidebar, toolbar reference box.
4. **Know which verse you are on.** Today only a tapped verse is known. The reader will also report the top visible verse while scrolling, and that is what gets saved when nothing is selected.
5. **Highlight and scroll to the target verse.** Today `BibleReaderComponent` only highlights a verse you tap; it clears the highlight on a chapter change and never reads the verse from navigation. Without this fix, "back" would drop you at the top of the chapter. It also improves every existing jump.
6. **Button placement**: desktop toolbar next to ◀ ▶; on phones a small floating pill above the bottom edge. Keyboard: Alt+Backspace (Alt+← is already previous chapter).

Not in this phase: making the Android back button walk reading history. It currently closes sheets and overlays (`BackStackService`), and mixing the two is where bugs would come from.

---

## Phases 2 to 4: interlinear

### Data source

Your library cannot produce your screenshots by itself:

- `TR.db`, `Byz.db` and `WLC.db` (in `bible_databases-master`) are plain Greek/Hebrew text.
- `akjvstrong.bbl` has Strong's numbers on English words, but no Greek, grammar codes or dictionary forms.

**Recommended: [STEPBible data](https://github.com/STEPBible/STEPBible-Data)** (TAGNT for Greek, TAHOT for Hebrew), licensed CC BY 4.0. Each word row has:

| Screenshot row | STEPBible column (checked on John 1:1 and Genesis 1:1) |
|---|---|
| English word | contextual English gloss |
| Greek/Hebrew word and transliteration | yes |
| Strong's number | yes (`G0746`; Hebrew has suffixes such as `H0430G`) |
| Grammar code | yes (`N-DSF`, `V-IAI-3S`, the same style as your screenshot) |
| Dictionary form | yes, with a short gloss |
| Textus Receptus marker | Greek only |
| Spanish gloss | present in the Greek Matthew-John file; not in the Hebrew |

### KJV word order, from akjvstrong

The English line comes from your `akjvstrong.bbl` (American King James, a modernised-spelling KJV), in its own word order. Each tagged phrase is matched to the original word with the same Strong's number in that verse.

| Checked against | Tags that found their word | Verses fully matched |
|---|---|---|
| Matthew to John | 99.2% | 90% |
| Genesis to Deuteronomy | 100.0% (29 of 58,113 missed) | 100% (rounded) |

This shows the number is present in the verse. It does not prove that a repeated word is paired with the right occurrence; spot-check that in Phase 3.

- Most New Testament misses are compounds that Strong's numbers separately and STEPBible splits, such as οὐ μή (G3364) and εἰ μή (G1508). A small alias table should recover most of them.
- A phrase with no match still shows its English and Strong's number.
- Original words with no English (such as τὸν in John 1:1) get a card with an empty English line, next to their neighbour in the original, as in your screenshot.
- Because each word is chosen by the KJV tag, the view does not need a clean Textus Receptus text. Matching prefers TR words and the view is not labelled "TR".

### Phase 2: import and API (done)

- Source files go in `<library>/Interlinear/`. They are not committed; the README says where to download them.
- `InterlinearService` reads them into `interlinear.db` next to the notes database on first use, and again when they change. The table holds the original words only.
- `InterlinearAligner` joins the akjvstrong phrases to those words as each chapter is requested, so matching rules can change without rebuilding anything.
- Endpoints: `GET /api/interlinear/{book}/{chapter}` and `/{book}/{chapter}/{verse}`. 404 when the data is not installed, and the web app should then hide the feature.
- Words come back in English order. `position` is the word's place in the original verse; sort by it to rebuild the Greek or Hebrew line.
- KJV verse numbering. Verse 0 is a Psalm title, which has originals and no English.
- Both endpoints are in the `scripture` cache group of `ngsw-config.json`.

Match over the whole Bible (all 1,189 chapters, 2026-12-13):

| | Tagged English phrases matched | Verses with every phrase matched |
|---|---|---|
| Hebrew | 99.75% | 97.6% |
| Greek | 98.17% | 77.0% |

A phrase with no match still shows its English and Strong's number. Original words with no English of their own (26% Hebrew, 17% Greek) appear as cards with an empty English line.

### Phase 3: per-verse view (built on branch `interlinear-tab`)

An **Interlinear** tab in the study panel (right panel on desktop, study sheet on phones and tablets), following the selected verse: the American KJV, the full Greek or Hebrew line, then one card per word in English order.

- Phones also get an Interlinear button on the selected verse's action bar (scroll the bar sideways).
- A Strong's number opens the Strong's entry, even when a plain-word dictionary is the one open.
- A grammar code spells itself out on tap (`features/interlinear/grammar.ts`, from STEP Bible's code tables).
- The speaker button respells the transliteration for an English voice (`translit-speech.ts`), matching the dictionary's choice of not relying on Greek or Hebrew voices. Not yet judged by ear.
- The tab and button are left out when the server has no interlinear data.
- Not done: Psalm titles (verse 0) and the Spanish glosses are in the data but not shown.

### Phase 4: chapter inline view

An **Interlinear** toggle beside the current Strong's toggle (desktop tab bar; phone settings sheet). The reader shows each verse as wrapping word cards: English phrase, original, transliteration, Strong's, dictionary form, grammar badge coloured by part of speech.

- Cards reuse the Phase 3 component logic. Phones fit about three across.
- Cards run left to right in KJV order in both Testaments, so the English reads naturally. Hebrew reads right to left within its card, with prefixes kept on their word.
- Long chapters (Psalm 119) need off-screen verses skipped when drawing (`content-visibility`). Because skipped rows are only sized when scrolled near, a jump to a verse re-aligns until the verse stops moving.
- Rows (transliteration, dictionary form, grammar) can be switched off to shorten the page. The three switches sit under the chapter heading, on every screen size.
- The English is always the American KJV, whichever translation tab is selected; the chapter heading says so.

### Credit

The interlinear views show the `attribution` field of the response, which credits Tyndale House and STEPBible.org (CC BY 4.0).

---

## Decisions (2026-12-12)

- English line and word order: akjvstrong (KJV order).
- Old and New Testament.
- Back returns you to where you were before a jump.
- Proposed, not yet confirmed (interlinear): build both layouts, per-verse first. Spanish glosses later.
