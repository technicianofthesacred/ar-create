# The idea board: AR Create's landing home (plan, 19 December 2026)

Status: **the first screen is built (24 December 2026).** Adrian saw the board drawn with his real ideas and said "Yes, please do
build it like in the picture, it looks great." It holds the canvas, the four stages, one open idea, lines between ideas, photos,
what each becomes, saying an idea, and ideas told to Claude. Still to build: the graph of what feeds each idea (step 1 below),
the zoomed-in view and Journey. How the screen works: [version three's README](../../public/v3/README.md).

First start page: `design/2026-12-idea-board/HANDOFF.md` (his words, renders, first step); this page is the plan of record. Adrian chose to resume this work in Codex. Everything decided so far
is on this page; the pictures and mockups are in `design/2026-12-idea-board/`. Branch: `claude/project-thread-6ie6rf`.

## What Adrian asked for

- The idea board becomes AR Create's first screen: the ideas that drive everything he makes (articles for the Teajia
  site, videos, carousels, art pieces), in two streams, Tea and Art. His words (19 Dec): it is "the most important
  part"; a home where ideas land and are acted on, a place to collect and organise, beautiful to look at, and
  interconnected with transcripts, conversations, photos and videos through the whole journey of making.
- Agents (Claude Duet and others) must reach the same ideas.
- Not over-simplified: the depth of the network must be there, without overwhelming him.
- The infinite canvas (knowledge graph, as in second-brain tools) is one aspect, mixed with the working views.
- Built to fit this repository's records and an explicit ontology.

Source brief: Adrian's Claude Doc "AR Create idea board handoff" (https://claude.ai/artifact/2Lhvfunb7v8wNcRGcteNJR).
Ontology and working rules: Claude Doc https://claude.ai/artifact/J6EiGQr5mHA55r8gEtSLGe (summarised below).
Today's real ideas live as research topics (proposals) in groups `g-tea-ideas` and `g-art-ideas`; his words are Library
source `1070d616-4a48-4950-b7fb-3b4c54894447`. Nine tea ideas (including the Water series: Water, Kettle, Cup, Pot) and
one art idea (the deer in the wheel).

## The look

Ten directions were drawn as HTML (`design/2026-12-idea-board/directions/`, sources in `mockups/`), then rendered as
photo-style pictures with ChatGPT's image model on the Mac (`renders/`, 16 images). Adrian liked the constellation and
asked for the infinite canvas mixed with the working views. Recommended, not yet confirmed by him:

- `renders/14-canvas-with-open-idea.jpg` as the home: the canvas with one idea open in a side panel.
- `renders/15-canvas-zoomed-in.jpg` as the zoomed-in view.
- `renders/16-canvas-with-lanes.jpg` for the Lanes lens.
- `directions/11-13` show the same three zoom levels as plain mockups.

The renderings set a look to aim for, not a spec. CLAUDE.md's plan and visual approvals still apply.

## Ontology

Types (each already a record in AR Create; none is new storage):

| Type | Where it lives today |
| --- | --- |
| Idea (stream Tea or Art; stage Idea, Drafting, Made, Posted) | research topic in an ideas group |
| Series (parts that move together) | `series: {name, part}` on each idea (on this branch) |
| Voice note, Conversation | recordings and their transcription jobs |
| Passage (exact words at a place) | recording id + segment indexes, as story lines use |
| Note, Photo, Clip | Library sources (photos also placed on subjects) |
| Subject | subject: sources, research, living page |
| Piece (article, carousel, video, art piece) | a subject's outputs |
| Concept (later) | the wisdom bank |

Links, each with who made it and why; an assistant proposes, Adrian keeps:

| Link | From → to | Today |
| --- | --- | --- |
| sparked by | idea → passage, voice note, note, conversation | yes (a proposal must name its origin) |
| feeds | photo, clip, passage, note → idea | yes (an idea's sources) |
| part of | idea → series | this branch |
| grows in | idea → subject | yes (topic used in a subject) |
| becomes | subject → piece | yes (outputs) |
| touches | idea ↔ idea, with one line of reason | new |
| said in | passage → recording | yes |

## One graph read

A read-only command `ideas.graph` assembles the graph from those records: a focus (all, a stream, a series, one idea),
a depth of 1 or 2, a limit, and counts of what lies beyond. Every node carries an audience (private, team, public); a
public read never includes private material. It stores nothing except `touches` links and canvas positions. The board,
the CLI, MCP and Duet all call it.

## Zoom levels and lenses

1. Far: every idea as a photo dot, Tea and Art areas, series as one strand, `touches` lines, a dot on ideas waiting for
   him, small dots counting what feeds each.
2. Near: cards with their voice notes, passages, photos and clips around them; drag to link and arrange; an action bar.
3. Open: photos large, his exact words, links, journey (spoken → gathered → drafted → made → posted), Make it into
   (article, carousel, video, art piece), Keep, Not now, Let it go.
Lenses over the same graph: Lanes (drag between stages) and Journey (one row per idea).

## Actions and who may take them

Say an idea (his words saved first as a note or voice note, then the idea points at them); Keep, Not now, Let it go
(his alone; let go has Undo); link two ideas (assistant proposes, he keeps); feed an idea; move a stage (a series moves
together); group a series; arrange; start a piece (opens or makes its subject); open a source at its place; find.

## Atelier

`MNSTRY/atelier` (Apache-2.0, v0.5.1): plain files with a `kg:` front-matter header (id, type, status, audience,
relations) compiled into a governed graph, with bounded agent slices and an Obsidian projection.
**Adrian's decision (25 Dec): the ideas go into the private Atelier portfolio he already has**, in a folder of their own,
`domain/ideas`. This replaces the separate knowledge folder chosen on 19 December, which would have been a second store to
look after. The vault and i64 OS stay untouched, and AR Create stays the home of the ideas.

`node scripts/ideas-to-atelier.mjs --portfolio <folder>` shows what would change; `--write` writes the folder and runs the
portfolio's own checks; `--write --save` also saves that folder there as one Git change. It is run by hand, on the Mac.

- One way: a page is replaced by the next copy, so ideas are changed in AR Create only.
- It copies names, the one-line notes, stage, stream, forms, series and the lines between ideas. The words of source
  notes, recordings, transcripts, photos and drafts stay in AR Create, because `audience: private` is a label in Atelier.
- What leaves the board is marked `archived`, never deleted, so a link to it still holds. What an assistant suggested is `draft`.
- A failed check puts the folder back. It never sends the portfolio to GitHub.
Names (his ask of 23 December: one consistent way across all his projects): every record in the folder is named
`ar-create:<type>:<id>`, never renamed, with `depends_on` and `supersedes` as the links the shared check follows. The rules are in
[Adrian-Website, tools/connections](https://github.com/adroart/Adrian-Website/blob/v2/tools/connections/README.md); `connections.json` here joins this
project to it. Pin Atelier to the version named there.
Open: one vocabulary must win (i64 OS temples/rooms/pillars, AR Create subjects/pieces, Atelier types); the ontology
above is proposed as the shared list. The trial of 25 December (on throwaway copies) found that
Atelier fits as a map and a checker under the ideas, not as their home or their search: its lookup reads titles, summaries
and tags only, and a link cannot hold its reason, so a line between two ideas is a page of its own.

## Decisions made in the thread (not contested yet)

- Stage is stored on the idea; until set it reads Drafting when the idea is used in a subject, else Idea.
- Today's Home moves to a place called Desk; the board takes the first screen (route `''`; Home's tests in
  `tests/v3-home`, `v3-shell`, `v3-needs-you`, `v3-home-start`, `v3-sheet` assume `#/`).
- The six Teajia article drafts stay off the board for now.
- Keep has no Undo (it makes a Library collection); let go has.

## Done on this branch

- `runtime/services/research-topics.mjs`: `stage` (idea|drafting|made|posted, or null) and `series` ({name, part} or
  null) on save, `series` on propose; summary gains `stage`, `stageSet`, `series`. Hashes of existing records are
  unchanged (fields only hashed when present). `tests/research-topics.test.mjs` passes; no new tests yet.
- Pictures and mockups under `design/2026-12-idea-board/` (all words invented, pictures stand-ins).

## Build order

1. The graph read (`ideas.graph`), audience, `touches`, positions; tests on invented data; a demo seed with tea and art
   ideas (`scripts/demo-ideas.mjs`).
2. The canvas as the first screen, zoomed out (new v3 screen, e.g. `public/v3/screens/ideas.js`); Home to Desk.
3. Zoom in on a cluster. 4. The open idea. 5. Say an idea. 6. Lanes and Journey lenses. 7. Phone, light and dark,
   motion. 8. MCP, CLI and the assistants' guide; the Atelier copy (done 25 Dec, see Atelier above).
