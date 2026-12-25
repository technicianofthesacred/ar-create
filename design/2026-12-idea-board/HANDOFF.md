# Idea board: handoff (19 December 2026)

Adrian is continuing this work in Codex. This page anchors the work done so far: what he asked for, what exists, what he decided, and the next step.

## What he asked for, in his words (19 December)

> "First and foremost, why I use this as concepts that I need to communicate to visually see them, to put all these ideas down, to be reached through Claude, Codex and other agents to just be the home for all these article content video art creation ideas. There needs to be a really good looking board that can hold all of these."

> "It needs to be functional. A great place for ideas to land and then be acted on, to be a collection organization place, but to also look really good visually and be able to be interconnected with transcripts and conversations and photos and videos and the whole linking and the process of this creational journey."

> "The infinite canvas where these ideas can be linked together but also expressed visually should be one aspect of it mixed with some of the other things."

> "If the idea board is far too simplified it may have missed the depth of the network connections ... I want to make sure it's built to work with this repo and integrate the structure, the system, the ontology around this."

(Voice transcription. "Codex" above was transcribed as "Duet".)

## What exists in this folder

- `directions/`: ten rough layout mockups (invented words and stand-in pictures), one per direction.
- `renders/`: sixteen photo-real renderings made with ChatGPT's image model through the Codex CLI (signed in with his ChatGPT account, no API key):
  - 01 to 10: the ten directions (tea table, studio wall, flow lanes, constellation, magazine, journey, lamplight, one at a time, bento, card drawer).
  - 11 to 13: direction 8 on a phone (one idea, the shelf, capturing a voice note).
  - 14 to 16: infinite canvas mixes, made after his canvas note: 14 canvas with one idea open in a side panel, 15 zoomed into the Water series with its transcript slips, voice notes, clips and journey dots, 16 canvas above with the four lanes (Idea, Drafting, Made, Posted) docked below.
- `tools/render-with-codex.mjs`: the script that made them. `node tools/render-with-codex.mjs 14` renders one; the prompts and the ids are at the top. It writes to `~/Pictures/ar-create-idea-board/`.

The renderings show a look only. Their counts, quotes and journey states are invented.

## Where it stands

- Recommended shape (not yet approved by him): 14 as the home, zooming into 15, with 6's journey rows as a second view. The canvas is a projection of a graph, and zoom keeps it calm: far out shows ideas only, nearer shows the links, close up shows each idea's material and its spoken-to-posted track.
- Keep PRODUCT.md's rule in view: on 16 December he said the app still felt overwhelming and rejected a dense multi-card board. Depth comes from zoom, not density.
- The wisdom bank (`docs/research/wisdom-bank/`) asks for the same surface: "a infinite zoom but with a strong structure everywhere". Build the surface once for both.

## Atelier (github.com/MNSTRY/atelier, v0.5.1)

He asked how Atelier fits as a foundation under everything, alongside i64os.

- What it is: a compiler, not a database. Plain files in git carry a small header (`kg:` id, type, status, audience, relations); it builds a graph, validates it, refuses any public export that cites a non-public source, and hands each screen or agent a bounded slice.
- How it meshes: it matches i64os's direction "the vault is the operating system" (files hold the substance, the index rebuilds). It would sit between the files and i64os: files → Atelier checks and links → i64os recall, MCP and agents read the graph → AR Create, the sites and this board show slices.
- Two catches: (1) AR Create's own records are private JSON in the home, never in git, so Atelier cannot see them without a declared export; (2) three vocabularies would name the same things (i64os temples, rooms, pillars; AR Create subjects and pieces; Atelier types), and one has to win.
- Worth borrowing whatever is decided: named links on every idea (part of a series, grew from a recording, became a carousel) so the canvas lines are real; an audience field that blocks export, extending the consent desk; bounded context for agents.

## Decided: option A, a separate knowledge folder first

On the decision card Adrian chose option A: Atelier starts on a separate Git knowledge folder that AR Create writes ideas,
links and sources into as Markdown with `kg:` headers. The vault and i64os stay untouched until it proves itself. The
full ontology (types, links, the `ideas.graph` read, zoom levels, actions) and the build order are in
`docs/plans/2026-12-19-idea-board.md`, which is the plan of record.

First step, safe and read-only: run Atelier on the i64os directions folder (`i64os/substrate/directions/`, git and
markdown, each file already lists `related_directions`). Change nothing in that repo: copy the folder to a temp
directory, add `kg:` headers there, then `atelier workspace status`, `graph` and `project`. Report the graph it builds
and whether its checks catch a real broken link or contradiction. About 30 minutes. Then build the knowledge folder
export and the graph read, in the plan's order.

## Rules for whoever continues

- Edit AR Create only in a fresh worktree from `origin/main`; the checkout under `4 Coding/ar-create` is stale.
- Never read or write the home (`~/Library/Application Support/i64os/ar-create`) or the vault; use `npm run demo` (port 8854) for any test server.
- Plan approval before building, and before and after screenshots before a visual change counts as done (AR Create `CLAUDE.md`).
