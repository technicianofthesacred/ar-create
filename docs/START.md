# AR Create: start here

Read [AGENTS.md](../AGENTS.md) first: it says which CLI to run, where code may be edited, and how to drive the browser as an agent. Before resuming a task, read [CURRENT](status/CURRENT.md) and [TODO](../TODO.md); [November releases](status/RELEASES-2026-11.md) records what each recent release contained and where its proof lives. Intent lives in [product/PRODUCT.md](product/PRODUCT.md); capabilities and revision evidence are in [status/CURRENT.md](status/CURRENT.md).

[Where things live](STRUCTURE.md) maps the repository's folders and naming.

## The product in one view

**Library** holds every source and personal note once, with a permanent identity. **Collections** are reusable inquiries over Library sources: questions, evidence, evolving understanding. **Pieces** are independently edited expressions (article, carousel, script, post, shared note). **Projects** optionally connect Collections and Pieces. Twelve **sections** are entrances to that work, never gates. Groups: Gather (01-02), Develop (03-04), Make (05-09), Deliver (10-12).

### Sections: one name each

| ID | Canonical label | Aliases in older text and code | Brief |
|---|---|---|---|
| 01 | Material | Intake | [01](product/sections/01-material.md) |
| 02 | Source | Transcripts & sources, Transcript | [02](product/sections/02-transcripts.md) |
| 03 | Research | Learning | [03](product/sections/03-research.md) |
| 04 | Direction | Pick, Concept | [04](product/sections/04-direction.md) |
| 05 | Write | Draft | [05](product/sections/05-draft.md) |
| 06 | Read | Read & refine | [06](product/sections/06-read-refine.md) |
| 07 | Check | Check changes, Checked | [07](product/sections/07-check-changes.md) |
| 08 | Media | Photos | [08](product/sections/08-media.md) |
| 09 | Arrange | Placed | [09](product/sections/09-arrange.md) |
| 10 | Audience | Review & release, Look | [10](product/sections/10-review-release.md) |
| 11 | Share | Share & celebrate, Feedback | [11](product/sections/11-share-celebrate.md) |
| 12 | Outputs | Published & complete, Confirmed | [12](product/sections/12-published-complete.md) |

### Code names to product concepts

| Code name | Product concept |
|---|---|
| `study`, `document-study`, `donor/study` | The app itself. The page is `/document-study/index.html`; `runtime/` is the server. `mcp/study` and `tools/concept-cli.mjs` remain only as aliases for older callers; the entrance is `agents/cli/ar-create.mjs` (and `agents/mcp/server.mjs`). |
| `donor` | Code copied in from other projects (`mag`, `study`, `teajia`, `wordforge`); not product vocabulary. |
| `wordforge` | A markdown bridge copied from i64os. Unrelated to i64os's oracle writing tool. |
| `mag`, `magazine` | The Teajia magazine services, being folded into AR Create as one writer over the vault. |
| `first-flow` | The original Magazine first-run flow: project binding and research preparation. Still routed; its commands sit under Research. |
| `shared-article`, `shared-carousel` | Pieces of kind article and carousel (the proposal and accept path). |
| `pieces` (API, data) | The saved technical workspace records, not the product term. Pieces are expressions. |
| `inquiry`, `inquiries` (API) | A Collection with its own learning record. |
| `concept`, `concepts` (API, CLI `project`) | The shared Markdown brief of a Project: your thoughts, provisional ideas, source links, saved as human direction. |
| `collection` (Library) | A named grouping of sources, a UUID in `library-index.json`. Not an inquiry. |
| `collection` (`create-collection`, "authored collection root") | The pre-output project folder. Same thing as the **working root** below. |
| `project`, `parentStudyId` | A Project's identity in the older APIs. Agents pass `parentStudyId`. |
| working root | `study-draft-copies/copies/<bindingUUID>/workflow/Workflow/`, holding `DEV - Collection.md` and the Piece's working text. |

## The screen: approved Combined workspace

The current design authority is the Combined workspace approved 30 October, recorded in [PRODUCT](product/PRODUCT.md#the-design-baseline) and its dated decision log. Home, Subjects, subject boards, piece tabs, Write/Read/Check modes, contextual sheets and visible Outputs are the approved direction. Earlier [C workbench previews](../design/three-directions/c-workbench/index.html) are historical references, not the current acceptance target.

Adrian has not yet accepted the whole app at desktop and phone widths, in light and dark. [CURRENT](status/CURRENT.md) says what the source can do, which commit is installed, which commit the tests ran on, and what is still unaccepted. A test run tells you about the commit it ran on; to know what the running app does, compare it with the installed `RELEASE.json`.

To see a fresh status page without replacing the committed one, run `node scripts/gen-status.mjs --tests <summary.json> --release "<home>/RELEASE.json" --out /tmp/ar-create-current.md`. The summary holds the run's `tests`, `pass`, `fail`, `skipped`, full `sha` and optional `at`. Plain TAP output works too but carries no commit. Passing tests on the installed commit still leave Adrian's own acceptance open. Typography and product conventions remain in [PRODUCT](product/PRODUCT.md#design-baseline-and-typography).

## Where data lives

All paths are under the home's `data/`. Read them through the CLI, never directly.

| Folder or file | Holds |
|---|---|
| `library/`, `library-index.json` | Sources, personal notes, Library collections, evidence cards |
| `study-project-bindings/`, `pieces/`, `state.json` | Project and piece identities and saved workspace state |
| `study-draft-copies/` | Working roots and the Piece's working text |
| `workspaces/<projectId>/` | `HUMAN-DIRECTION.md` (the concept brief), its history |
| `articles/`, `carousels/`, `native-outputs/` | Output wording, editions, exports |
| `source-history/`, transcript owner | Transcript sessions and corrections |
| `simmer-boards/` | Simmer board layout per project: groups, block order, notes and answers, the commit sentence, the dish he named in chat and the Library Collection the board gathers into. Photos and his exact words stay in Library; the sent sentence is saved as the project's human direction |
| `subject-places/` | Where each subject lives: `subjects/<project id>.json` (folder as a path of plain names, tags, `pinnedAt`, `archived`, hand-set `order`, revision, who changed it) and `folders.json` (the folder list in its order, so an empty folder can exist, with Undo for the last folder change). A subject with no file has no place and behaves as before. Agents and the app use the same commands: `subject places|place|reorder|folders|folder`. What a browser held before is carried over once, stamped `import:browser`; afterwards the saved place wins |
| `moments/` | `moments.json`: the parts of recordings Adrian marked, down to the word, and which ideas each is in and in what order. A moment keeps his exact words and the time they are said; read through `moments`, which follows later corrections and says so. One he lets go stays in the file. Also his groups of moments, the links between two moments, and what assistants suggested with his answers. Only Adrian marks, places, groups, links or lets one go; assistants read them and may suggest |
| `subject-lines/` | The lines Adrian keeps while he reads a transcript, one file per subject: the recording, the transcript's own lines and their times, the voice, his exact words when he pressed, when and who. Read through `subject-lines`, which follows later corrections and says so. A line he lets go stays in the file. Only Adrian keeps one or lets one go; assistants read them |
| (no folder) | Where a subject stands is not stored: `standing subject <id>` and `standing all` (commands `subject.standing`, `subjects.standing`) gather it from the records above and decide it with one pure rule, `runtime/standing-rule.mjs`, which the build copies to `public/v2/shell/standing.js` for the browser. The list of every subject is kept in memory and read again only for subjects a change touches |
| `story-pages/` | The living page of a subject, one file per subject: the one line it is about, the one thing now (a moment an assistant put there: a question, panels to look at, his answers), the moments before it, the story so far (each line a place in one of his recordings, or his exact words carried in by a named assistant), the recordings he spoke on the page, and what it has become (a post, a video as places in his recordings, links to pieces). `story page <id>` reads it; `story turn` turns it (any of `about`, `lines`, `now`, `becomes`, with the revision and hash read). A line whose words are not said at its place is refused. Answering (`story-page.answer`: a choice, a recording, skip) is `human:adrian` from the app only. Screen: `#/story/<id>` in version three. How an assistant runs it: `skills/ar-create-story/SKILL.md` |
| `research-topics/` | Research topics and groups, a thin layer over research the app already keeps. `topics/<id>.json` holds only what Library does not: where a topic came from (a conversation, a fact check, things he saved, his note, or started by him) with a pointer to it, its state, its group, pointers to research answers and findings, the waiting things he left for later and his one line (his alone); a topic's name, sources and the subjects it is used in stay with its inquiry in Library. `groups/<id>.json` is a group: name, folder path, its own Library sources with ticks for asking, plain settings. Nothing is migrated: an inquiry, a subject's own research or things he saved under one Library topic are read as topics on the fly, and a record is written only when something changes. `board.json` is the Ideas board: where each idea sits, its order in its stage and the lines between ideas; an idea itself is a topic in an ideas group, with its stage, series, forms and photos. `research topics|topic|subject|save|propose|link|groups|group|group-save|group-sources|ask`; keeping a proposal, letting a topic go and Undo, starting a topic and his line are `human:adrian` only |
| `instagram-plans/` | Instagram studio plans: Library ids of the transcript and photos, its lines and timestamped moments (exact slices), words to confirm and Adrian's confirmations, the coverage marks, proposed stories with read-backs, layouts per format, his choice and his yes. `<id>.asks.json` records which words were put on Needs you |
| `looks/` | Looks: a brand's colours, type, logo and rules as a `DESIGN.md` (Google's format, plus a `slides:` block naming the roles a slide is drawn with). One folder per look Adrian or an assistant saved, with its files and `look.json` (revision, who saved it, the last operations). The starting looks (teajia, art, mandala-codes, personal) ship in the repository's `editorial/looks/`; a home look wins over the shipped one with the same id. `look list|read|save|import`; an Instagram plan draws in its `look`, else its door's (`instagram look --plan <id> --look art`). In any look but Teajia's, Teajia's characters and seals are left out and its own rows (J, Y, Z) are refused. A look may list what can be placed on a slide (its logo, marks and graphics) in an `assets:` block; `asset list <look>` and `asset add` (a png, or an svg made safe) |
| `templates/` | Templates of Adrian's own, one `own-<name>.json` per template: a slide saved as a template (its layout and the things placed on it) or markup an assistant proposed, checked by allowlist. His are kept with the next free code in their row (C5 after the shipped C4); an assistant's are proposals he accepts or turns down (`template accept|turn-down|retire <id>`, his alone). `codes.json` is the ledger of every code given out: only added to, so a code is never given twice, even after its template is retired. Kept ones appear in `instagram templates` marked as his. `instagram template` saves a slide; `instagram placed --plan <id>` sets the things placed on a slide |
| `accounts/` | Accounts: where a post goes, separate from looks. One `<id>.json` per account Adrian or an assistant saved (name, service, handle, link, the look ids that post there, revision, who saved it, last operations). A label and a destination only: nothing is posted and no credential is kept. The starting accounts (teajia, technician-of-the-sacred, mandala-codes) ship in `editorial/accounts/`; a home account wins. `account list [--look art]\|read\|save`; a plan's `account`, else the first account (by id) that lists its look (`instagram account --plan <id> --account mandala-codes`) |
| `consent-desk/` | The truth and consent desk, one record per piece (`parentStudyId` + `pieceKey`, default `main`): claims and quotes with their source moment, people with how they appear and their consent, Share's comfort and accuracy answers, the override and the release. His yes is for one piece: `consent.share.release` takes `piece` (the form's key from `standing`, such as `out:<id>` or `ig:<id>`), each yes is kept under its piece, and a yes to one never ages another's; a subject's later Carousel waits for its own ("Not given for this piece yet"). A yes given without `piece`, or before 16 December 2026, covers every piece as it did then. Agents use `consent desk|open|claim|link|flag|person|draft`; consent answers, recording a sent request, the Share answers, the override and the final yes are `human:adrian` only. A voice quoted from a transcript in use is found live (`quoted-voices.mjs`, never stored) and holds the piece until he answers for it with `consent.voices.answer`: ask them, no need to ask with a reason, or his own voice (`own-voice.json`, for every subject). Every way out is held while anyone is unanswered: Outputs exports and their downloads, Magazine `send`, `mark-published`, `export.save` and the working-HTML export, and the Instagram studio's Ready to post, frame PNGs and reel words. A held path answers 423 (CLI exit 4, `consent_hold`) with who is unanswered and a link to the desk; Adrian's override, or the answers, lets it through. A piece known by two ids (the app's project id and the Magazine story id `mag-<slug>`, tied together by the draft file) is held by a desk saved under either. An Instagram plan reads the desk of its `subject`; with none it uses the desk that links its Library sources, and with neither it refuses Ready to post ("Link this to a piece first so consent can be checked.") |
| `voice-corrections/` | Adrian's rewrites of machine paragraphs from a finished read-through: before, after, piece, and whether he approved, dropped or sent each one |
| `word-library/` | The shared word library (`library.json`: one entry per name or term with its mishearings and where it came from) and one record per checked recording (`recordings/<jobId>.json`: what was fixed and its receipt, the doubtful words, Adrian's answers). The transcription job reads `library.json` for its prompt; everything else goes through `words list|export|check|recognise|add`. Agents suggest words and never confirm them; answering a doubtful word and confirming a suggestion are `human:adrian` from the app only. See [WORDS](WORDS.md) |
| `transcript-checks/` | One record per checked recording (`<jobId>.json`): the model's suggestions for that transcript, sorted into sure fixes, lines that are probably not the speaker and lines that need Adrian's ear, each with its reason; and his decision on each (used with the exact words, kept as heard, or left out of the talk), who decided and when. A use writes through the recording owner's correction receipts; leaving a line out changes no transcript bytes. Screen: `/transcript-check/index.html?job=<jobId>`, linked from the recording view. Agents read and may ask for suggestions; deciding is `human:adrian` from the app's own page only |
| `i64os-directions.json` | Optional override `{"directionsDir": "<absolute path>"}`: where AR Create reads his voice (`voice-profile.md`, `body-of-work.md`) in one copy. With no file it finds the i64os checkout's `substrate/directions` under `~/Documents/Files/4 Coding/` or `~/Documents/Files/2 Areas/Coding/`; with neither present it uses the old local copies in `guidance/` |
| `phone-pickup/` | The phone pickup: `state.json` (last check) and one record per phone recording (where it got to, never audio or the key). See [PHONE-PICKUP](PHONE-PICKUP.md) |
| `teajia-link/` | The Teajia link: `state.json` (last check), `kept/` (one record per thing a Claude thread kept through Teajia: what it is about, where it landed in the Library, whether Teajia was told) and `offers/` (one per piece offered to Teajia, with its Library source and Teajia's ids). Never the key or the words themselves; the words are in the Library. See [TEAJIA-LINK](TEAJIA-LINK.md) |
| `journal/<yyyy-mm>.jsonl`, `leases/<kind>/<id>.json` | Who did what; who holds what |
| `provenance/`, `*-requests/` | Actor stamps, proposals awaiting a human |

## Actors, leases, journal

Actor values: `human:adrian`, `agent:claude-code|codex|claude-design|hermes|grok|chatgpt`, `cron:<name>`, `import:<source>`, `release:<sha>`. They are honest labels on this Mac, not authentication. Clients: `ui`, `cli`, `mcp`, `http`, `file`.

- **Browser**: the page's default author is `human:adrian`. An agent opens `http://127.0.0.1:8841/document-study/index.html?reviewActor=agent:<name>` so its actions are stamped as its own; an unlisted name blocks every request.
- **Fronts**: the app's own address (`/`) opens version three, `public/v3/` at `/v3/index.html` (the default since 12 November 2026, in the approved look, running version two's screen files in its own frame until it has its own); version two, `public/v2/`, stays at `/v2/index.html`; the existing workspace is Advanced. All three take the same `?reviewActor=`.
- **Lease**: `lease acquire --input '{"scope":{"kind":"project","id":"<parentStudyId>"},"reason":"..."}'`. Fifteen minutes, renewable. A live foreign lease answers 423 with the holder. Scope kinds: project, collection, draft, output, piece, source, share, concept, research, media, library.
- **Journal**: every committed, rejected or conflicting write is one line. `history` reads it.
- **Handoff**: `handoff --input '{"scope":{...},"to":"human:adrian","summary":"<=280 chars"}'` when you stop.
- **Ask**: `ask --input '{"scope":{...},"question":"<=280 chars","options":["a","b"]}'` for a decision only Adrian can make; it shows in the app.
- **Needs you**: `needs raise --input '{"band":"only-adrian"|"steer","question":"<=280","choices":[...],"about":"..."}'` puts a question on Home's one "Needs you" list; `needs list` (or `call needs-you --input '{"status":"all"}'`) reads it, including what Adrian answered and any steer default that applied. Only Adrian asks never apply themselves. A steer ask also needs `default` (one of the choices) and `applyAt` (ISO time the default applies if he does not answer). A step only a human takes (publish, send, consent) carries `link:{label,href}` to its screen. You raise and read; you never answer: `needs-you.answer` is human-only, from the app's own page.
- **Events**: start with `events --input '{"since":0,"limit":200}'`, then pass both returned `cursor` as `since` and `bootId`; drain while `hasMore`. `reset:true` requires a canonical reread without discarding unsaved words. Numeric-only nonzero resumes explicitly reset. The status `editor` field reports unsaved words. `history` returns `nextCursor`; pass it as `before` with the same filters for stable older pages. History also reports pending activity recovery and its owner coverage.

## Recipe: read a project and save a concept note

With `AR_CREATE_URL`, `AR_CREATE_ACTOR` and `CLI` (the installed CLI path) set as in AGENTS.md:

Everything down to `library search` is read-only and safe to run first; the lease and save lines are writes.

```sh
node "$CLI" status
node "$CLI" project list
echo '{"parentStudyId":"<id>"}' | node "$CLI" project read --input -
echo '{"parentStudyId":"<id>","query":"<words>","limit":5}' | node "$CLI" library search --input -
echo '{"scope":{"kind":"project","id":"<id>"},"reason":"saving a concept note"}' | node "$CLI" lease acquire --input -
echo '{"parentStudyId":"<id>","operationId":"<new uuid>","expectedRevision":<n>,"expectedHash":"<hash>","authorThoughts":"<the read's thoughts, then Adrian's new words appended>","dictated":true,"aiInterpretation":"<yours, provisional>","suggestions":"","sourceSelections":[]}' | node "$CLI" project save --input -
echo '{"scope":{"kind":"project","id":"<id>"}}' | node "$CLI" lease release --input -
```

`project list` shows only projects that already have a concept. If `<id>` is missing, `project read` answers 404: run `project create` with `{"parentStudyId","title","operationId"}` first. Copy `expectedRevision` and `expectedHash` from the read. An agent writes `aiInterpretation`, `suggestions` and `sourceSelections`. Adrian's own words go in by dictation: keep `authorThoughts` exactly as read and append what he said, verbatim, at the end, with `"dictated":true`; the history marks that save as dictated through you. With nothing to append, copy `authorThoughts` unchanged and leave `dictated` out. Changing, reordering or deleting his thoughts, or the adopted direction, answers 403 (exit 5). If the read says `structured:false`, save the exact text as `body` instead of the four fields. A `sourceSelections` entry needs `sourceId`, `sourceHash`, `quote` and `start` copied from `library read`. Exit codes: 3 is 409 (re-read), 4 is 423, 5 is 403. Concept saves without an actor answer 400.

## Recipe: Simmer from a chat

Adrian gathers, it simmers, he names the dish, then it is drafted. `simmer intake` carries photos from a folder he names and his exact words into a Library Collection and onto the board (a new subject from `title`, or an existing `subject`); his words are saved as his, stamped `dictated` with the carrier. `simmer material <subject>` reads the board, the Collection's text and Direction. `simmer propose` adds an agent's groupings, reflection letter, two or three possible dishes, questions and feeling checks, each shown as proposed by that agent (it needs the board's `expectedRevision` and `expectedHash`). `simmer name` records the sentence he says when he names the dish, exactly, and makes it Direction's adopted direction unless Direction already holds a sentence he chose another way. Cron and import writers cannot carry his words. The full run is in `skills/ar-create-concepts/SKILL.md`. Interrupted intake/dish calls expose saved and unconfirmed steps in `receipt`; board/material reads show the same operation. Retry the identical input with its original `operationId`. If the board changed, reread it and add `resume:{expectedRevision,expectedHash}`; do not change the original payload or silently replace another writer’s work. A completed operation replays without repeating retention or board placement.

## Releasing

Only `scripts/release.mjs` writes the installed app. Run it from a clean worktree of `origin/main`:

```sh
node scripts/release.mjs --home "$HOME/Library/Application Support/i64os/ar-create" --tag vYYYY.MM.DD-N --deps-from "<that worktree>" --built-by agent:<name>
```

Add `--dry-run` first to see what it would do. The rules:

- **`--tag <name>` is required.** It verifies the annotated local tag or creates it if missing, and prints the push command. The installer never pushes.
- **The file list is computed by the release.** `source-manifest.json` is no longer tracked, and `scripts/refresh-manifest.mjs` is a read-only viewer (`--out <file>`). Nothing needs refreshing before a release.
- **CI must be green.** The release checks the GitHub check run named `ci` for the commit. `--no-ci-check "<reason>"` and `--hotfix "<reason>"` override it; both write the reason to the journal.
- **At most two releases a day per home.**
- **`--candidate`** builds a separate home for a trial and refuses 8841 and the permanent home.
- **`--deps-from`** is accepted only from inside the checkout or the home.
- `npm run build` regenerates `docs/CAPABILITIES.md`; commit the result.

For release CI, select the exact merged commit in a clean worktree. Create and push
its annotated tag once, then use the release CI command:

```sh
git tag -a vYYYY.MM.DD-N -m "Release vYYYY.MM.DD-N"
git push origin refs/tags/vYYYY.MM.DD-N
node scripts/release-ci.mjs vYYYY.MM.DD-N
```

The command checks the workflow at the tagged commit for Ubuntu Slim runner
selection. It reuses CI already running or green for that commit and prints its
link. A failed run needs diagnosis before a retry. The installer still requires
a successful `ci` check on the exact release commit.

It builds, swaps `service/`, keeps `service.prev/` and writes `RELEASE.json`. `--rollback` and `--verify` exist. It never touches `data/`, `config/` or `state/`, and never restarts anything. Whoever runs it is recorded in `builtBy`.

## Rules that do not bend

Keep Adrian's exact words, protections and rejection reasons. Never last-write-wins; keep both versions. Shared origins, independent expressions: a change flags other outputs and never rewrites them. Stale, dirty or unsupported work refuses to save. No new engine, database, provider or publication from docs alone. Present, connected, verified and human-accepted are four different states.

**Order of authority** (stated here once). For intent: the latest dated decision, then PRODUCT, the section brief, LOOK. For what is true today: CURRENT.md, then the code, which always wins over any document.
