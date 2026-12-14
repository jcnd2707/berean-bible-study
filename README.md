# Berean

[![CI](https://github.com/jcnd2707/berean-bible-study/actions/workflows/ci.yml/badge.svg)](https://github.com/jcnd2707/berean-bible-study/actions/workflows/ci.yml)
<img width="3829" height="2081" alt="image" src="https://github.com/user-attachments/assets/90b049b0-1020-4f9b-923f-ca6b115c4d35" />


A Bible study app with an AI study assistant. The assistant answers from your own Bible study modules (Bibles, commentaries, dictionaries, prose books) and is built to be **even-handed**: it shows what the text says first, then how different traditions have read it, and it only brings in Adventist material when you turn that on.

> Imported from a private repository; the app itself, `Berean`, hasn't changed — only where the code lives.

## Solution layout

| Project | Type | Purpose |
|---|---|---|
| `Berean.Core/` | .NET 8 class library | The study agent: query routing, retrieval, tradition-aware indexing, prompts, tools, and the model providers |
| `Berean.Agent.Api/` | ASP.NET Core 8 | SignalR hub (`/hubs/chat`): conversations, streaming answers, sources, saved chats |
| `BereanResource.Api/` | ASP.NET Core 8 Web API | REST access to your Bible study modules: Bible, commentary, dictionary, cross-references, books, notes, Strong's occurrences, module profiles |
| `berean-web/` | Angular 20 + Tailwind 4 | Web client: Bible reader, commentary, dictionary, cross-references, notes, compare, AI chat |
| `Berean.Core.Tests/` | xUnit | Unit tests (router, retrieval, indexing, agent, Claude Code client, conversation store) |
| `eval/Berean.Eval/` | console | The evaluation harness (see below) |
| `tests-support/FakeClaude/` | console | A stand-in for the `claude` CLI, used only by the tests |


```
 berean-web (4200) ──REST──▶ BereanResource.Api (5121) ──▶ Bible study modules, notes.db
        │                             ▲
        └───SignalR──▶ Berean.Agent.Api (5050) ── uses Berean.Core
                          ├─▶ BereanResource.Api : verse text, commentary, word lookups, module profiles
                          ├─▶ Ollama (11434)     : embeddings (always local)
                          └─▶ the answering model: Claude Code | Anthropic API | OpenAI | Groq | Ollama
```

## How an answer is built

1. **Route.** [QueryRouter](Berean.Core/Routing/QueryRouter.cs) reads the question with regexes (no model call): a verse reference (any number of them, with ranges), a word to look up, or a general question.
2. **Retrieve, in passes.**
   - *Main pass (neutral):* the exact verse text and every commentary's entry for the verse, read straight from the Resource API (so each tradition counts equally); plus semantic search of the vector index, excluding every configured [perspective's](#perspectives) tradition and capping how much any one module can add (`MaxPerModule`, default 2). Dictionary and lexicon entries are looked up for the words asked about.
   - *Perspective pass:* one per perspective selected for the conversation (see [Perspectives](#perspectives) below). The same question restricted to that perspective's tradition, returned as its own `<LABEL> SOURCES` block, with its own citation prefix and its own budget on top of the neutral material.
3. **Label.** Every source is numbered and tagged with its tradition and era, e.g. `[S1] Barnes' Notes on the Bible (Evangelical, 19th c.) — John 3:16`. A perspective's sources use its own prefix, e.g. `[ADV1]…`.
4. **Answer.** The model gets the material *before* the question. The system prompt ([system.md](Berean.Core/Agent/Prompts/system.md)) is about method: text first, then the main views at their strongest with who holds each, keeping what the text states apart from inference and dispute, never treating one tradition as "the" view, citing only sources it was given.
5. **Modes.** *Quick* skips retrieval. *Deep* retrieves. *Compare* sets the interpretive traditions side by side in a fixed structure.

The web client turns `[S1]`-style citations into chips that open the commentary or book chapter, lists the sources under each answer grouped by tradition, and can save an answer to the note for the passage you are reading.

### Tradition labels

Each module's tradition comes from `ModuleProfiles` in `BereanResource.Api/appsettings.json`:

```json
"barnes": { "Tradition": "Evangelical", "Era": "19th c.", "DisplayName": "Barnes' Notes on the Bible" }
```

Traditions: `Adventist`, `Reformed`, `Wesleyan`, `Baptist`, `Lutheran`, `Evangelical`, `Catholic`, `Orthodox`, `Jewish`, `Academic`, `Lexical`, `Unclassified`. `GET /api/resources/profiles/unclassified` lists modules that still need a label. Tags are stored on every chunk in the index; changing a label is applied to the index at the next start (no re-embedding).

### Perspectives

Any tradition can be set up as a separate, opt-in section — the public config ships with none configured. Add one under `Perspectives` in `Berean.Agent.Api/appsettings.json` (or your local `appsettings.Development.json`):

```json
"Perspectives": [
  { "Id": "adventist", "Tradition": "Adventist", "Label": "Seventh-day Adventist", "CitationPrefix": "ADV", "TopK": 4 }
],
"MaxPerspectivesPerQuestion": 1
```

A perspective is chosen once, when a conversation starts (the web client's "Perspective" dropdown, shown only when at least one is configured), and is locked for that conversation's lifetime — a different perspective means a new conversation. `GET /api/perspectives` lists what's configured. Whether or not one is selected, every configured perspective's tradition is always held out of the neutral pass, so switching a perspective on never changes what the neutral analysis draws on.

## Choosing the model

Configured under `Llm` in `Berean.Agent.Api/appsettings.json`. Ollama always does the embeddings; only *answering* moves.

| Provider | What it uses | Notes |
|---|---|---|
| `ClaudeCode` (default) | The `claude` CLI in headless mode, using the login already on this machine | No API key; usage counts against your subscription's limits. **Personal use on your own machine only**; check Anthropic's current terms. |
| `Anthropic` | Anthropic's API (official SDK) | Needs `ANTHROPIC_API_KEY` in the environment. Prompt caching and effort are set. |
| `OpenAI` | OpenAI's API | Needs `OPENAI_API_KEY`. |
| `Groq` | Groq's OpenAI-compatible API | Needs `GROQ_API_KEY`. Use `openai/gpt-oss-120b` (`Effort` low/medium/high is sent as `reasoning_effort`). `llama-3.3-70b-versatile` was shut down on 2026-08-16. Watch your plan's tokens-per-minute limit: a deep question is ~5k tokens, so an 8k TPM limit rejects long follow-ups. |
| `Ollama` | A local model | Works, but small local models ignore the prompt's method and skip citations. |

To offer Groq as an **extra choice** beside another provider (for when you'd rather not spend Claude usage), leave `Provider` as is and list its models under `Llm:GroqModels` (the committed config has `openai/gpt-oss-120b`). They show up in the model dropdown as `(Groq)` when `GROQ_API_KEY` is set in the Agent's environment, and are left out (with a startup warning) when it isn't. A Windows Service only sees an environment variable that existed when it started, so restart the Agent after setting the key. `ApiKeyEnvVar` only renames the key variable of the primary provider.

Claude Code runs locked down for plain text generation: no built-in tools, no MCP servers, no skills, no user or project settings (your own `CLAUDE.md` never reaches it), an empty working directory. Conversations resume the CLI session; if the session is gone, a new one starts with a condensed transcript.

## Prerequisites

- .NET 8 SDK
- Node.js 20+ and npm 10+
- [Ollama](https://ollama.com) with the embedding model: `ollama pull mxbai-embed-large`
- Bible study modules in a folder with `Bibles`, `Commentaries`, `Dictionaries`, `Lexicons` and `TopicNotes` subfolders (and `Books`): scrollmapper `.db` or MySword `.bbl` Bibles, MySword `.cmt` commentaries, MySword `.dct` dictionaries, and e-Sword `.lexi`/`.lexh` lexicons — or point `BereanResources:RootPath` at [`samples/`](samples/README.md) to try the app without sourcing your own library first
- For the default provider: the Claude Code CLI, logged in (`claude` on your PATH)

## Configuration

Committed `appsettings.json` files hold placeholders; put machine-specific values in `appsettings.Development.json` (or user-secrets). API keys are only ever read from environment variables.

**`BereanResource.Api`**: `BereanResources:RootPath`, `NotesDbPath`, `CrossReferencesDbFolder`, `SubFolders`; `ModuleProfiles`; `Cors:AllowedOrigins`. Profiles live in a `Profiles` table in the same `notes.db` (no separate config).

**`Berean.Agent.Api`**
- `Llm`: `Provider`, `Model`, `Models` (the ones the UI offers), `Effort`, `HistoryTurns`, and `ClaudeCode` (`ExecutablePath`, `WorkingDirectory`, `TimeoutSeconds`, `Effort`). On Windows an npm install of Claude Code puts a `claude.cmd` shim on the PATH; the real `claude.exe` beside it is used automatically.
- `Ollama`: `Endpoint`, `EmbeddingModel`, `DefaultModel`, `ToolCompatibleModels`.
- `Agents:BibleAgent`: `RagDbPath`, `ResourceApiBaseUrl` (required), `AllowedBibleModules`, `AllowedCommentaryModules` (empty = all), `MaxPerModule`, `TopK`, `MaxContextTokens`, `AutoIndexMissingModules`, chunk sizes.
- `Perspectives`, `MaxPerspectivesPerQuestion`: see [Perspectives](#perspectives) above.
- `Sessions`: `MaxQuestions` (default 12), `WarnQuestionsLeft` (3), `MaxContextTokens` (60000), `WarnContextFraction` (0.8) — the study-session length limit; see [Profiles & study sessions](#profiles--study-sessions) below. At startup, `Llm:HistoryTurns` is raised to at least `MaxQuestions` if it's configured lower (logged as a warning), so a question is never trimmed out of history before a session reaches its own limit.

### Interlinear data (optional)

The study panel's **Interlinear** tab (on phones also a button on the selected verse) sets the American KJV beside the Greek and Hebrew, word by word: Strong's number, original word, transliteration, dictionary form and grammar code, which spells itself out when tapped. The speaker button reads the transliteration with an English voice, like the dictionary's. An **Interlinear** switch (beside the translation tabs; in the settings sheet on phones) shows the whole chapter that way, one card per word, with the grammar code coloured by part of speech. The transliteration, dictionary form and grammar lines can each be switched off under the chapter heading. The English there is always the American KJV, whichever translation is selected. Both are served by `/api/interlinear`, which needs the `akjvstrong.bbl` Bible module and six files from [STEP Bible](https://github.com/STEPBible/STEPBible-Data), which are not part of this repository.

Download the `TAGNT` (Greek, 2 files) and `TAHOT` (Hebrew, 4 files) `.txt` files from the [Translators Amalgamated OT+NT](https://github.com/STEPBible/STEPBible-Data/tree/master/Translators%20Amalgamated%20OT%2BNT) folder, about 100 MB together, into `<RootPath>/Interlinear/`. Keep names starting with `TAGNT` and `TAHOT`.

The first request afterwards reads them into `interlinear.db` next to the notes database (about ten seconds), and they are read again when a file changes. Without the files the endpoints return `404` and the app leaves the tab out.

The data is by Tyndale House and [STEPBible.org](https://STEPBible.github.io/STEPBible-Data), licensed CC BY 4.0; every response carries that credit. The files ask not to be re-posted, so link to STEP Bible instead of sharing copies.

## Running

```bash
dotnet run --project BereanResource.Api      # http://localhost:5121
dotnet run --project Berean.Agent.Api        # http://localhost:5050
cd berean-web && npm install && npm start    # http://localhost:4200
```

### The index

The vector index (`bible.rag.db`, next to it `chat.db` for saved conversations) is opened at the first chat. On start it:
1. adds the module/tradition columns to an older index, after copying it aside once (`bible.rag.db.pre-tradition.bak`);
2. tags existing rows from the module profiles (no re-embedding);
3. works out which modules aren't indexed yet, and logs them.

`chat.db` and `notes.db` get the same one-time treatment for profiles: the first start after upgrading backs each up (`chat.db.pre-profiles.bak`, `notes.db.pre-profiles.bak`) before adding the `ProfileId` column, and every row from before is left unowned rather than guessed at.

Indexing missing modules is **off by default** (`AutoIndexMissingModules: false`) because embedding runs at only a few chunks a second on CPU and a full commentary is hours of work. Verse questions don't need it: they read every commentary directly from the API. Semantic search over a commentary needs it indexed. Turn the setting on, or send `ReindexDocuments` from the hub, to build what's missing; nothing already indexed is touched, and an interrupted module is redone from scratch.

## Profiles & study sessions

A full-screen "Who's studying?" picker gates the app until a profile is chosen (see [Security model](#security-model) for what a profile is and isn't). The first profile created is offered the notes and conversations written before profiles existed; declining leaves them unowned, adoptable later from the same picker. Switching profiles (the title bar chip, or the phone shell's More menu) flushes any note still mid-autosave under the old profile, refuses while an answer is streaming, then reloads the page.

A saved conversation is a **study session** in the UI: rename, pin, search (by title or your own questions in it), and reopening one returns the reader to where it last ended (not just where it began) with a dismissible "Continuing…" banner. Find them from the toolbar's "Sessions" button, the phone shell's More menu, or the "History" button in the Ask panel header.

The reader also remembers your last book/chapter/verse per profile (a `localStorage` key alongside the saved-conversation one) and restores it on your next visit, before you've picked a book — per device for now, not synced across them.

Each chapter ends with a **Mark this chapter as read** button (it shows "Read Sep 28" once pressed; press it again to unmark). Nothing is marked automatically. Marks are stored per profile on the server, so they follow you to any device, and they're keyed by canonical book number rather than a translation's abbreviation, so a chapter read in the KJV also shows as read in the ASV. In the book sidebar a green dot sits on each read chapter and a ✓ after a book's name means every chapter in it is read. The toolbar's **Progress · N%** button (phone: More → Reading progress) opens an overlay with the whole-Bible percentage, Old/New Testament bars, the next 10/25/50/75/90/100% milestone, and every book with its read count; tap a book to see which of its chapters are marked, and tap a chapter to open it. Only Bible chapters are tracked, not the prose Books.

A session becomes **read-only** once it reaches `Sessions:MaxQuestions` or `Sessions:MaxContextTokens` (see [Configuration](#configuration)) — enforced server-side, not just by disabling the input. "Continue in a new session" writes a short recap (a separate, one-shot model call that never touches the full session's own history or, for Claude Code, its CLI session) and starts the next part with that recap folded into its first question; "Start fresh" begins an unrelated new session instead. A counter appears once either limit passes about half, and a notice once it's close.

## Mobile & tablet

`berean-web` is responsive: phones and tablets share one reading-first shell
(the chapter fills the screen; study tools open as a bottom sheet over it),
and touch interactions (long-press word lookup, draggable sheet, the Android
back button) are handled throughout. The top bar is just a menu, the reference
and translation chips and a ⋮ menu (search, compare, progress, sessions, notes,
books, profile, and settings such as font size, theme, Strong's tagging and
perspective); it hides while you scroll down. Tapping a verse offers
Commentary / Cross-refs / Notes / Ask, which open the study sheet on that verse.
The sheet snaps to peek, half and full height: drag its handle row (a quick
flick jumps a level), and the back button or Escape steps it down one level
before closing it. An Ask answer keeps streaming while the sheet is dismissed.
On a landscape tablet, **Dock study
panel** (the ⋮ menu's Settings, or the Dock button in the sheet's handle row) puts the study
sheet beside the reader as a resizable column instead; the width is
remembered, and rotating to portrait turns it back into a bottom sheet. Desktop is unchanged. The Android back button and
Escape close one overlay/sheet at a time rather than a full nested
history (see `back-stack.service.ts`).

A long press (touch) or right-click (desktop) on a word in the reader opens a small "Look up" /
"Hear it" menu — the same two choices either way. **Hear it** speaks the word as written, in the
Bible module's own language, via the browser's Web Speech API (`speech.service.ts`), with a JSON
overrides file (`public/speech/pronunciation-overrides.json`) for names it gets wrong. The Strong's
entry in the dictionary panel has its own 🔊/🐢 buttons that read the pronunciation spelling
(`ag-ah'-pay`) with an English voice, never the Greek/Hebrew letters themselves.

Remote access from a phone/tablet over HTTPS — needed to install it as an
app — requires `tailscale serve` or an equivalent reverse proxy in front
of the three services, routing `/resource` and `/agent` to the two APIs
and everything else to the web app; `environments/*.ts` already switches
to origin-relative API URLs whenever the page is loaded over `https:`.

On this machine that is already set up on its own Tailscale HTTPS port (`:8444`, tailnet only):

```powershell
tailscale serve --bg --https=8444 --set-path=/resource http://127.0.0.1:5121
tailscale serve --bg --https=8444 --set-path=/agent    http://127.0.0.1:5050
tailscale serve --bg --https=8444 http://127.0.0.1:4200
```

Open `https://<machine>.<tailnet>.ts.net:8444` on the phone. The web server must serve
`manifest.webmanifest` (IIS answers 404 for the extension unless it has a MIME mapping, and the browser then
never offers Install); HomeOps' generated `web.config` maps it.

Over HTTPS (or on `localhost`) the web app also installs as a PWA, with a service worker
(`ngsw-config.json`, production builds only). The app shell and icons are cached, so the installed app
opens instantly and without the server. Chapters, commentary, cross-references and the module lists you've
already read are kept too (chapter text for 7 days, the lists for a day), so a chapter you have read opens
offline; search, notes, reading progress and everything under `/agent` (Ask, the SignalR hub) are never
cached, and Ask shows "Can't reach the study server" with a Try again button while the server is away.
When a new web build is deployed, an open app shows an "Update available" bar and switches to it when you
press Reload (it keeps your place); nothing swaps mid-read. The status bar colour follows the reader theme,
and the ⋮ menu carries a one-time, dismissible "Add to home screen" tip for browser tabs that aren't
installed yet.

## Security model

Berean has **no authentication or authorization** anywhere: any request that reaches an API is served. Run it on `localhost` or on a trusted private network only, behind your own reverse proxy and auth if you need to expose it further. CORS is restricted to the origins in `Cors:AllowedOrigins`, but that only stops browsers from other sites from calling in on a victim's behalf — it isn't a substitute for real access control.

Berean does support more than one person: a "Who's studying?" **profile** picker keeps each person's notes and saved conversations ("study sessions") apart. This is **separation, not access control** — a profile is a name and a server-generated id, no password. `GET /api/profiles` lists every profile, and anyone who can reach the APIs can send any profile's id in the `X-Berean-Profile` header (REST) or `?profile=` (the SignalR hub) and read or write that profile's data, with `curl` or browser dev tools, without ever touching the picker. That's an acceptable tradeoff on a trusted private network among people who already share the household — it stops the two of you from overwriting each other's notes in *normal use*, nothing more. If Berean is ever exposed past a trusted network, real authentication (the profile id coming from an authenticated session instead of a header) becomes necessary.

## Deployment

To run the three apps continuously on a Windows machine, instead of `dotnet run` / `npm start` in a terminal:

| Component | Hosting | URL |
|---|---|---|
| `BereanResource.Api` | IIS site, in-process ASP.NET Core hosting (app pool with "No Managed Code", always running, preload on) | http://localhost:5121 |
| `Berean.Agent.Api` | Windows Service running as your own Windows account | http://localhost:5050 |
| `berean-web` (built) | IIS static site with a fallback to `index.html` | http://localhost:4200 |

[homeops.json](homeops.json) is a machine-readable description of exactly this: the hosting type, ports, build commands, health and smoke-check endpoints, and which config file is kept outside the build. It is the manifest for the author's own deployment tooling, which is not public, but it is plain JSON and works as documentation of how the parts are hosted.

**Build**

```bash
dotnet publish BereanResource.Api -c Release -o <folder>
dotnet publish Berean.Agent.Api -c Release -o <folder>
cd berean-web && npm run build        # output: berean-web/dist/berean-web/browser
```

**Health and version.** Both APIs answer `GET /health` and `GET /version` (the version comes from git tags through MinVer; tags look like `v1.2.3`). The web app answers `/` and `/version.json` once deployed.

**The web app on IIS** needs the IIS URL Rewrite module and a rule that sends any address that is not a real file or folder to `index.html` (Angular handles the route in the browser). A minimal `web.config` next to the built files:

```xml
<configuration>
  <system.webServer>
    <rewrite>
      <rules>
        <rule name="SPA routes" stopProcessing="true">
          <match url=".*" />
          <conditions logicalGrouping="MatchAll">
            <add input="{REQUEST_FILENAME}" matchType="IsFile" negate="true" />
            <add input="{REQUEST_FILENAME}" matchType="IsDirectory" negate="true" />
          </conditions>
          <action type="Rewrite" url="/index.html" />
        </rule>
      </rules>
    </rewrite>
  </system.webServer>
</configuration>
```

Also make sure IIS serves `.json` as `application/json` and `.woff2` as `font/woff2`, and do not let `index.html` be cached, so a new build is picked up.

**Configuration.** Keep each API's machine-specific `appsettings.json` (see [Configuration](#configuration)) outside the published folder and copy it in after every publish, because a publish overwrites it. The committed `appsettings.json` files hold placeholders only.

**Why the Agent is a Windows Service and not an IIS site.** With the default `ClaudeCode` provider, the agent shells out to the `claude` CLI, which reads your Claude login from your Windows user profile. An IIS app pool's worker process, even set to run as your account, gets a *batch logon*, and the CLI's stored login isn't visible there ("Not logged in" at runtime even though the account is right). A Windows Service running as your account gets a normal profile environment, so the CLI sees the login. [Program.cs](Berean.Agent.Api/Program.cs) calls `UseWindowsService` (a no-op under `dotnet run` or IIS), and the port comes from `Urls` in `appsettings.json` (default `http://*:5050`). With the `Anthropic` or `OpenAI` provider this constraint goes away, because those authenticate with `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` from the environment regardless of logon type, and IIS works for the Agent too. API keys are only ever read from environment variables.

## Evaluating changes

```bash
dotnet run --project eval/Berean.Eval -- --label baseline                  # uses the configured model
dotnet run --project eval/Berean.Eval -- --label check --retrieval-only    # no model: measures retrieval only
```

`eval/questions.json` holds 20 questions (contested doctrine, word studies, verse exegesis, a perspective group) with a rubric each. A run writes `eval/runs/<date>-<label>/` with every answer, exactly what the model was given, and a summary: the share of sources by tradition, the largest number any one module supplied, whether a held-out perspective's sources leaked into the neutral pass, and whether the citations in each answer point at sources that were really in the prompt. Only runs named `*-baseline` are committed.

Options: `--only id1,id2`, `--provider`, `--model`, `--mode compare`, `--db <index copy>`, `--api <url>`, `--index`.

## Tests

```bash
dotnet test Berean.Core.Tests
dotnet test BereanResource.Api.Tests
```

The Claude Code client is tested against a fake `claude` executable (built with the tests), so no subscription is used.

## Hub reference

The hub URL carries `?profile=<id>` (browsers can't set headers on a WebSocket), checked once in `OnConnectedAsync` against `BereanResource.Api`; a missing or unknown profile gets `Error` and the connection is closed.

Client → server: `StartConversation(modelId?, perspectives?)` (locked for the conversation's lifetime), `ResumeConversation(id)`, `ListConversations(query?)` (pinned first, then most recent; query matches the title or the profile's own questions), `DeleteConversation(id)`, `RenameConversation(id, title)`, `SetPinned(id, pinned)`, `SendMessage(text, mode, location?)` (`location` is `{moduleId,book,chapter,verse}` or null; refused once the session is full, or if an answer is already running on this connection), `CancelMessage()` (stops the answer currently streaming on this connection, if any), `ContinueConversation()` (ends a full session and starts the next part, recap carried over), `SetLanguage`, `GetRagStatus`, `ReindexDocuments`.

Server → client, for one answer in order: `TokenReceived("")`, `Sources(list)`, `ToolActivity(name, text)`, `TokenReceived(chunk)`…, `MessageComplete(text)` or `MessageStopped()` (the answer was cancelled — never sent if the connection itself dropped). Also `SessionStarted`, `ConversationStarted`, `ConversationLoaded` (now includes `lastLocation`, `pinned`), `ConversationList`, `ConversationDeleted`, `SessionLimit(state)` (sent after `StartConversation`/`ResumeConversation`/`MessageComplete`/`ContinueConversation`: `{questionsUsed,maxQuestions,contextTokens,maxContextTokens,state}`, `state` one of `ok`/`nearing`/`full`), `ConversationContinued(previousId, previousTitle, recap)`, `RagStatus`, `RagIndexing`, `RagIndexed`, `Error`.

`MaximumParallelInvocationsPerClient` is 2, not the SignalR default of 1, so `CancelMessage` isn't queued behind the `SendMessage` it's meant to stop. That also lets a conversation-switching call (`StartConversation`, `ResumeConversation`, `ContinueConversation`, or `DeleteConversation` of the active conversation) run while an answer is streaming, so each of those cancels the running answer and waits for it to finish sending before proceeding — otherwise its trailing `TokenReceived`/`MessageStopped` could arrive interleaved with the new conversation's `ConversationStarted`/`ConversationLoaded`, since neither carries an id the client could use to tell them apart. See `ActiveAnswers` in `Berean.Agent.Api/Services`.

REST: `Berean.Agent.Api`: `GET /health`, `GET /api/status` (Ollama and the search index, for the app's Status screen), `GET /api/models`, `GET /api/conversations/unowned`, `POST /api/profiles/{id}/adopt-unowned-conversations`. `BereanResource.Api`: `/api/bible` (including `/{module}/strongs/{number}/occurrences`), `/api/interlinear/{book}/{chapter}` and `/{book}/{chapter}/{verse}` (see [Interlinear data](#interlinear-data-optional)), `/api/books`, `/api/commentary`, `/api/crossreferences`, `/api/dictionary` (including `/transliteration`), `/api/resources` (including `/profiles/unclassified`), `/api/profiles` (`GET`/`POST`, `GET/PUT /{id}`, `GET /unowned`, `POST /{id}/adopt-unowned`), `/api/notes` (including `POST /{reference}/append`), `/api/progress/chapters` (`GET`; `PUT`/`DELETE /{book}/{chapter}` with the canonical 1–66 book number, `404` for a chapter that doesn't exist) — every notes and progress endpoint requires an `X-Berean-Profile: <id>` header naming an existing profile, and returns `400` without one; the other endpoints ignore it. Swagger UI in Development.

## Known limits

- The library is mostly 17th–19th-century Protestant commentary, so "balanced" is limited by what is in it. Catholic, Orthodox, Jewish and modern critical sources would help most (add the module, label it in `ModuleProfiles`).
- The Anthropic and OpenAI providers are covered by unit tests but have not been run against the live APIs.
- Small local models (via Ollama) follow the answering method poorly.

## License & content

The code in this repository is [MIT licensed](LICENSE). That covers the app only: Berean doesn't bundle any Bible module files. You point it at your own e-Sword/MySword modules (see [Configuration](#configuration)), and those modules keep whatever license they were distributed under — check before redistributing anything you export from them.
