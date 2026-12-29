# AR Create: remaining work

Reconciled 10 November 2026; installed release refreshed 13 November 2026 (version three's Home, tag `v2026.11.13-pr253`, see [WORKS](docs/status/WORKS.md)). [CURRENT](docs/status/CURRENT.md) is the status authority; [release reconciliation](docs/status/RELEASES-2026-11.md) records completed releases and their proof. Delivery picks which item runs next and merges the result. Earlier assignments are kept in the [6 November checklist](docs/history/delivery-checkpoint-2026-11-06.md). The codes at the end of each item (C01, S05) point into the [section briefs](docs/product/sections/README.md); use them to find the brief, not in reports to Adrian.

## What stands before launch, ranked 25 December 2026

Read from the plans, open pull requests, code and tests. "Launch" has no written definition yet; this list assumes it means Adrian making real pieces with the app from start to finish, on his Mac, with nothing private in the public code.

1. **One real piece taken all the way by Adrian.** The path works on invented data. No record shows a real recording going from the talk to a finished Article and Carousel that he accepted by eye.
2. **Finished work he has not looked at yet.** The steps from a recording to "It is out" (#316) and a separate yes for each piece (#317) merged on 25 December. #320, which keeps his place and words when he moves between Write and Read, is still open and changes screens, so it needs his look first.
3. **A second copy of his saved work.** The home holds the only copies. The tool is built and a once-a-day copy to an outside disk is prepared ([BACKUP](docs/BACKUP.md)); switching it on waits for his yes.
4. **Private material out of the public code and its history.** Handled separately; it has to finish before the repository is shown to anyone.
5. **Checks that catch a break before he does.** The 105 test files that never ran are in the suite as of this list. The last known security warning is closed by moving parse5 alone to 8.1.1.

## Next useful checkpoint

| Work | State and next owner | Finished when |
|---|---|---|
| Review the generated Article (C01/C04, S05/S06) | **Waiting for Adrian.** The first live Article was generated on installed PR230 and its proposal was still waiting on 10 November. The app has since been released twice (13 November); the proposal was not re-read in that release check. Leave the review and his two live tabs at 8841 alone. | Adrian reads or rewrites it and chooses Finish or another action. Agents never accept or save his prose. |
| Real Article to its own Carousel (C01/C04/C06, S05/S06/S10) | **After Adrian's review, when he asks for it.** Delivery assigns who builds it. | On the accepted real Article: direct edits, save, reopen, exact Undo where allowed, and a separate Carousel created and reopened, with the Article, its sources and sibling pieces unchanged. Already shown on invented data. |
| Whole editorial journey and output fidelity (C01 to C06, S01 to S12) | **Open.** Delivery picks one piece and edition. The 18 November separate notice candidate identifies saved words in Read/Check after a refused v3 save and retains both tab variants; focused and disposable browser proof passed, installation remains pending. | Detours to Source, Research and Direction return to the same writing; Media, Arrange, Check and the downloaded Article and Carousel match the chosen saved edition, consent holds still apply, and publication stays a separate step. |

- [ ] Finish the approved 19 November writing-opening and Magazine formatting installation through its existing publisher, then measure and verify the real article. The candidate avoids full capture validation for navigation and restores existing manuscript formatting in v3 Write and Read. See [repair evidence](docs/status/WRITING-OPENING-2026-11-19.md).

## In progress: the idea board

The Ideas board is AR Create's first screen, and the old Home is Desk. Adrian approved the look on 24 December 2026. What is built and what is not: [the plan of record](docs/plans/2026-12-19-idea-board.md); earlier decisions: [the handoff](design/2026-12-idea-board/HANDOFF.md) and [THINKING](THINKING.md).

- [ ] After the release reaches the Mac: give the ten ideas already there their series, what they become, photos and places, add Just Leaf and Water (made) and Porcelain and Tea (posted), and retire the separate ideas document.
- [ ] An idea's own page and Recordings (mark part of a recording, put it in any idea, write or talk in the idea itself; Adrian's yes to build and install, 25 December 2026) are built. Still to see: a first real recording marked and spoken into an idea by Adrian. "Recordings", "Moments" and "Written and said" are working names.
- [ ] Groups of moments and links between them (from the drawing Adrian liked, 25 December 2026) are built. Still to do: Adrian's yes to install, and a first group of his own. Lines to a place or a piece of teaware, as drawn, wait for one shared index of names. "Groups" is a working name.
- [ ] On an idea's own page: talk, write and record conversations there, with videos, conversations and photos he already has that fit found beside it, each with Add or Not this, or dropping in by themselves when he turns that on (his ask, 24 December 2026). He approved the pictures on 25 December; each later piece needs his word before it is built.
- [ ] Show what feeds each idea on the canvas (voice notes, transcripts, clips and pieces), then the zoomed-in view and Journey. Each needs Adrian's visual approval.
- [ ] The read-only Atelier trial in the handoff, before any knowledge folder.

## Agent work, ready to pick up

Except the Magazine check, each of these runs in a fresh worktree against `npm run demo` without asking. Check the result by eye in the demo and include screenshots in the report. The Magazine check reads real records through the installed CLI: take a lease on any record you write.

- [ ] Finish the Combined visual and interaction review at desktop, at 900, 1000 and 1100 pixels wide with sidebars open, on phone, in light and dark, and with enlarged text. Keep the accepted layouts; check real populated content, focus and contrast, moving between outputs, and returning to unsaved writing. (C02/C04/C05/C06, S01 to S12)
- [ ] Finish nested Library and mixed-media filing and mixed-owner Material. Keep contact selection, albums, item identities and original files exactly as they are. Measure speed at scale before calling the Mac or iCloud catalogue complete. (C02/C04/C05, S01/S08)
- [ ] Finish Arrange: cover, opener, body and closing roles, captions and credits, placing and removing each item independently, previews, exact exports and Undo where allowed. (C04/C05/C06, S08 to S12)
- [ ] Show useful Research preparation, a proposal backed by sources, and Adrian's decision carried into the right output. Literal Library search is not fact checking or meaning-based search. (C01/C03/C04, S03 to S06)
- [ ] Topic organization and a docked Find, Where used and History panel, as separate enhancements. Keep existing folders and owners. (C02/C04/C05)
- [ ] The old 409 on the history request before Direction did not come back on 25 December, in Advanced on invented data: unsaved words, the piece and the cursor all stayed in place through Source, Research and Direction. A different, harmless 409 shows in the console each time: `/api/first-flow` is asked about a project that is not the selected one. Still to walk: the same trip starting from version three's Write. (C02/C04, S04 to S06)
- [ ] Check the remaining Magazine command and editorial paths against the single-writer lock, using the installed CLI and exact revisions. Originals stay read-only. (C04/C06)
- [x] Measure transcript correction accuracy on one small example before adding an extra grading pass. (C03/C04, S02) First measurement, one invented hinted text example: [3/51 word errors to 0/51](docs/reviews/2026-11-24-transcript-correction-calibration.md). Test ambiguity next.
- [x] Refresh the dependency audit and verify web article extraction with the patched Readability 0.6.0. Runtime, MCP SDK and UI kit reported zero production findings after the update. (C04/C06)

- [ ] Teajia link, screen (C04/C05): show in AR Create what Claude threads kept and what was offered to Teajia, with a Check Teajia button beside Check the phone. The service, CLI and tests are built ([TEAJIA-LINK](docs/TEAJIA-LINK.md)); the screen needs Adrian's plan and visual approval.

## Needs Adrian, or its own agreed scope

- [ ] Needs you on Home (C02/C05). A small heading sits above compact tiles with icons and short labels. The tiles wrap when space is tight. A tile opens the existing review directly where possible, or focuses the question that needs an answer. Check compact height and readable labels on desktop and phone in both themes.

- [ ] Before asking Adrian about angle and title, marked wording, Carousel words and photos, or translations, re-read those records; old counts may be stale. Agents may prepare alternatives; he accepts.
- [ ] Review the saved footage-selection handoff before connecting chosen ranges to Media and Arrange. One calibration example does not approve a whole batch of footage.
- [ ] Connecting more agent entry points or remote approval to his real data needs Adrian to ask for it. The earlier Claude and ChatGPT test used invented data and is closed.
- [ ] Phone or VPS access, offline sync and restore, and access to large originals each need their own design and Adrian's agreement. Phone-width screenshots are not phone access.
- [ ] Sending, sharing with recipients and publishing need Adrian's own consent answers and decision in the app.
- [ ] Wisdom bank, design (not built): resume from the author's own notes, kept outside Git, and the foundations page `docs/research/wisdom-bank/14-what-goes-in.html`. Next: draft the starting index of themes, fields and scales; then take in a second, very different source with the full rules and look at the links. Adrian has not yet confirmed the five kinds of unit.

## How to run the next task

Read the item's section brief, CURRENT and the records it touches. Write down which files you expect to change and what finished looks like. Build it, check the changed behavior once in the demo, then run the relevant tests. Let CI report its result rather than polling it. Leave Adrian's two live tabs at 8841, his writing and his recovery records untouched. Start from a fresh `origin/main` worktree, never the old Documents checkout. Merging to `main` does not change the installed app; only `scripts/release.mjs` does that.
