# Thinking log

Direction and design conversations for AR Create that produced decisions, rejected paths and open tensions. Append-only: a later conversation that changes an answer writes a new entry that refers back. Future chats read this before re-proposing anything listed under a rejected path.

## 2026-11-16 — The wisdom bank: what goes in, how it reads, how it links

**Topic:** Over 13 to 16 November Adrian brought new ideas to the wisdom bank: clusters of ideas that overlap (one idea in many groups), whether people already build this with AI, and how a talk should be broken down and written. A real talk (Joe Hudson on helping as fear) was distilled four times as a test. At stake: defining the unit of the bank and its writing before anything is captured, because everything later depends on it.

**Convergent answer:** The bank is Adrian's own school and writer's guide: a living web of concepts from teachings, ancient texts, trainings and neuroscience, connected like pathways, that he studies, researches, is trained by and writes from, aiming at connections nobody has made. Taking in a source prepares clean signal and never digests it: each idea is written so it stands on its own in natural English, keeps the source's meaning exactly (clarity allowed, reinterpretation not), and carries its exact words. Each level only adds to the one before, opened by a real story or exact line from the source. Concepts are taken in at their surface, their essence, and their elements. Cross-linking runs on one shared index of controlled tags, meaning fingerprints, the same named things, and two-step paths; AI judges only a shortlist, and nothing counts until Adrian confirms. Grouping happens two ways: the bank proposes, and Adrian suggests links that the bank then tests with a bridge report. The deeper point: reading as a person comes first; the connecting machinery stays behind the scenes and never bends the text.

**Rejected paths, with reasons:**
- Labelled sections inside a reading (what it is, what you do, how you embody it, misunderstood): too many classifiers, too big to take in.
- Compressed one-line distillations and abstract essences: only make sense after reading the source; "English literary, not AI".
- First-person "we" voice: it only needs to stand on its own.
- "He says" reporting: everything is sourced, so state the idea.
- Adding teaching questions, argument shapes or study structure at taking in: the program is the connector, not the digester; Adrian shapes and questions the signal himself.
- Bringing other sources or advice into a source's own reading: filters it through what Adrian wants to hear; that is a separate, marked layer, only when asked.
- A cliff note that retells the gem: each level must add.
- Free tags: they drift into synonyms that never meet.
- A specialised graph database: links are rows with a reason; one database file is enough.
- AI comparing everything with everything: impossible at size; cheap steps first, AI on a shortlist.
- Proposing a single test source as the next move when he asked for the system: he is building the whole system.

**The honest tensions left unresolved:**
- Whether the five kinds of unit (concept, claim, practice, example, open question) are right; he has not confirmed.
- The starting index of themes, fields and scales does not exist yet.
- Faithfulness versus readability will keep pulling; the line is "clarity allowed, meaning unchanged", tested one example at a time.
- The interface is still undecided; Embedding Atlas was the leading base before this, and none of these pages tested it.
- Nothing has been tried across two different sources, so linking is designed but unproven.

**Concrete next moves, in order:**
1. ~~Define the unit, levels and writing rules on a real talk~~ (done, Hudson example saved).
2. ~~Design cross-linking end to end~~ (done, foundations page).
3. Draft the starting index: themes with plain definitions, fields, scales.
4. Take in a second, very different source with the full rules and the index, and look at the links that appear.
5. Decide the interface base against those real units.

**What this entry exists to prevent:** Future Claude: do not re-propose labelled reading sections, compressed AI-style distillations, digesting at taking in, free tags, or mixing interpretation into a source's levels without addressing the reasons above. The rules live in docs/research/wisdom-bank/WISDOM-BANK.md.

---

## 2026-12-19 — The idea board as the home, and a graph underneath it

**Topic:** Adrian's handoff made the idea board AR Create's landing home. Over the evening he asked for many visual directions, chose the infinite canvas (a knowledge graph you zoom) mixed with working views, and raised MNSTRY Atelier as a possible foundation under AR Create and i64 OS.

**Convergent answer:** One graph of ideas and everything that feeds them, read from AR Create's existing records, shown one ring at a time on a zoomable canvas, with Lanes and Journey as lenses. Atelier's pattern (typed files, named links, audience, bounded slices) is adopted; the package first runs on a separate Git knowledge folder that AR Create writes into. Plan: docs/plans/2026-12-19-idea-board.md.

**Rejected paths, with reasons:**
- A simplified board only: loses the depth of the network he wants.
- Atelier installed under the whole vault at once: the vault holds his only copies, i64 OS already writes front matter there, Atelier expects Git and is v0.5.
- A separate graph database: links stay records with a reason (as in the wisdom bank entry above).

**The honest tensions left unresolved:** which rendering sets the look (14, 15, 16 recommended); one shared vocabulary across i64 OS, AR Create and Atelier; whether keep should gain an Undo.

**Concrete next moves, in order:** the graph read with tests; the canvas as the first screen; then the build order in the plan. Work resumes in Codex.

---

## 2026-12-25: The ideas go into the Atelier portfolio he already has

**Topic:** The trial promised in the entry above ran on throwaway copies, and Adrian chose where the copy of the ideas lives.

**Convergent answer:** A folder of its own in his existing private Atelier portfolio, written one way by `scripts/ideas-to-atelier.mjs`. This replaces the separate Git knowledge folder of 19 December. AR Create stays the home of the ideas and of search; Atelier is the map and the checker beside them.

**Rejected paths, with reasons:**
- A new separate knowledge folder: a second Atelier store to look after.
- Atelier as the home or the search for ideas: its lookup reads titles, summaries and tags, never the words inside a note or recording.
- Copying recordings, transcripts or note text: Atelier's private marking is a label, not a lock.

**The honest tensions left unresolved:** one shared vocabulary across i64 OS, AR Create and Atelier; whether the copy should ever refresh by itself; linking an idea to a tea in the library.
