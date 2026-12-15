# Version three: the frame, and how a screen plugs in

Version three is the default front since 12 November 2026: the app's own address (`/`) and `/v3` open
`/v3/index.html`, keeping the query. Version two stays at `/v2/index.html` (and `/v2`), exactly as on main apart from
its one link "Version three"; the existing workspace (Advanced) stays at `/document-study/index.html`. The plan is
`docs/plans/2026-11-12-write-read-check-build.md`, "Version three beside version two". The look is
`design/2026-11-write/` (NOTES.md binds).

**The frame** (`shell/frame.js`, `shell/frame.css`): the band (the top bar, one solid surface with a clear edge under
it: Home, Research, Looks, Library; the subjects on the desk; Find, Needs you, Capture, the theme switch, then two quiet
links, "Version two" and "Advanced"), the phone bar (Home, Research, Capture, Needs you), the message area and the main
area. One shell only is loaded: version two's `shell.js` and its top bar never are.

**The contract is version two's.** `frame.js` gives the global `v2` with the same names as version two's shell (see
`public/v2/README.md`): `v2.screen`, `v2.call`, `v2.href`, `ctx.setAdvanced`, `v2.ui`, `v2.shared` and the rest. So a
version two screen file runs here unchanged, and a version three screen is written to the same contract. Version two's
command client, shared parts and Capture are loaded from `/v2/shell/` as they are, so a fix to how a command is called
lands in both fronts.

**The route table is `index.html`.** Each screen is the file that registers its route. Every screen version three has
not built yet is version two's file (`/v2/screens/<name>.js` and its `.css`). A screen version three builds takes its
address over by replacing version two's two files in `index.html` with its own (`screens/<name>.js`, `.css`). Two files
may never claim one route or one id: the frame refuses the second. Routes are hash routes shared by both fronts
(`#/subject/<id>`, `#/write/<id>?piece=<output id>`...), so a link drawn by a borrowed screen lands on whichever screen
answers that route here, inside this frame.

**Screens version three has built.** Write (`write/:id`, `#/write/<subject>?piece=<output id>`) is version three's own:
`screens/write.js`, `write-page.js`, `write-margin.js`, `write-versions.js` and `write.css`, listed in `index.html` in
place of version two's `write.js` and `write.css`. It is a copy of version two's Write with the approved look (one
`plaintext-only` element per paragraph, the page as a sheet in Lora, the hairline under kept phrases, Focus, the
failed-save panel, the phone bar); the saving machinery is copied on purpose (plan, "Shared or copied"). It keeps the
shared name `v2.shared.write` that Read and Check, still version two's files, use for their piece bar and for finding
the piece: the bar is drawn by version three's Write, in its look, with the subject's name taken from the page title
the frame holds when Read and Check do not pass it, so all three tabs share one bar. Read and Check's own pages take
their `wr-` styles from `screens/write.css` (version two's `write.css` is no longer loaded here); their redo is a later
piece. Version two's files are not changed.

**Home** (route ``, the app's own address) is version three's own too: `screens/home.js` and `home.css`, listed in `index.html` in place of version two's two Home files. It is a copy of version two's Home (the same commands through `v2.call`, the same sections, controls and wording, and the same `v2.shared.home`) in the approved look: every class is `h3-`, every rule in `home.css` starts with `.v3-home`, the Needs you panel, each desk card and each folder group are paper, navigation is plain text with a line under the chosen one, Move up and Move down are always drawn, a desk card with no cover picture has no cover block, and the Needs you panel is tighter on a phone. Home keeps one key of its own on the device, `ar-v3-home-covers`: a JSON list of the ids of the desk subjects that had a cover picture last time (ids only, every read and write in try/catch), so a desk card keeps its cover block from first paint and the page does not jump when the covers arrive; when the covers have been read the list is updated to match. It never reads or writes version two's keys (the grouping and view choice, `ar-create-v2-home`, is shared on purpose). Test: `tests/v3-home.test.mjs`.

**Research** (route `research`) is version three's own list: `screens/research.js` and `research.css`, listed in `index.html` in place of version two's `research.js`. One centred column: the title and one quiet line, "New topic" as an ordinary button, one wide Find field whose placeholder says what it does ("Find exact words in everything you have gathered"), the views as plain-text tabs with their counts (All topics, Made for you this week, Has something to read, and Let go only when something was let go; `?show=week`, `saying`, `gone`, `none` as before), and each group a headed piece of paper. A row says the name once, then where it comes from, then an arrow: a topic the app made from a subject's research (named "<subject>: research") shows the subject's name and "Made from this subject's research". An empty view says its one quiet sentence only when he opens it. Controls take the app's master classes from `public/ui/tokens.css` (`ar-primary`, `ar-secondary`, `ar-quiet`, `ar-icon`, `ar-tab`, and `h3-find` for the field); every other class is `r3-` and every rule in `research.css` starts with `.v3-research`. The same file also registers a group (`research/group/:id`) and a topic (`research/topic/:id`), carried over from version two's `research.js` as they are, because that one file registers all three routes and two files may never claim one route. Those two pages keep version two's look, so `/v2/screens/research.css` stays loaded beside the new sheet until they are redone; the only change to them is wording (the view is called "Has something to read" everywhere, and a group's Find field says "Find exact words in the ticked sources" instead of the sentence about answers not being built). Where answers go later: `findField()` draws the field, `wireFind()` calls `research-topics.ask`, and `findResult(q, answer)` is the one place the answer is drawn (what the app says, then each place the words stand); the results sit in their own piece of paper between the field and the tabs. Test: `tests/v3-research.test.mjs`.

**Looks** (route `looks`) is version three's own too: `screens/looks.js` and `looks.css`, listed in `index.html` in place of version two's two Looks files. It is a copy of version two's Looks (the same commands through `v2.call`, the same import, the same forms) drawn as a brand sheet: the looks are plain-text tabs with their colour dot and "New look" is a quiet button at the end of that line; on the left one paper holds the logo on dark and on light and the look's four files, then "Posts to"; on the right each part is its own paper with a 14 title (Colour, Type, Logo marks and graphics, Rules Claude follows split into "Do" and "Do not" with no ticks, Slide templates with "Open them in the slide studio"); "Used by Carousel, Post, Story and Reel." is one quiet sentence. The type specimens, the logo and the marks stay in the brand's own faces and sizes, since they are the content; everything around them is the app's. The buttons "Change it by talking", "Open the folder" and "Tell it more" only answered "not built yet", so they are not drawn, nor is the empty part "What Claude knows you like" or the tint sample. One thing works better than in version two: when the app refuses an account (a link that is not a web address), what he typed stays in the form. Controls take the app's master classes; every other class is `l3-` and every rule in `looks.css` starts with `.v3-looks`. Test: `tests/v3-looks.test.mjs`.

**Undo and Put back in Write.** The bar's Undo takes back only the latest saved change, and only when the app says it can be
undone. It never saves first and never reaches past that change: with unsaved words, a save running, or the app not
answering, it is off in its place and its name and title say why (typing is the browser's own Ctrl or Cmd Z). A change that
carried more than one paragraph is asked about first. What Undo takes back is captured first; the bar's status place then
offers Put back, which writes those exact words again through the ordinary save (a moved-on version becomes the newer-version
choice). The words are kept on the device under `ar-v3-write-back:<draft>`. A page opened as an agent has no Undo.

**Styles.** The page loads the app's tokens, version two's `shell.css`, `capture.css` and every version two screen's
styles (the borrowed screens need them), Graphite, then `frame.css` last. Every rule in `frame.css` starts with a
`.v3-` class, and the band and the phone bar sit outside `#v2-app`, where version two's frame rules are scoped, so
neither front's frame reaches the other's. The frame keeps to the approved system: the interface face only, sizes 13
and 14, weights 400 and 600, three text tones, corners of 6, quiet controls 32 tall (44 on the phone bar), navigation as
plain text with a line under where he is, nothing that moves on hover or focus, and a band of one line at one height
(48, the height version two's screens measure their sticky bars from).

**Links each way.** "Version two" opens `/v2/index.html#<the same route>`, so the subject, the piece and the section
carry; "Advanced" uses version two's `advanced({subject, piece, section})` mapping and names the way back (`?v2from=`).
Both carry an assistant's `?reviewActor=`. The theme is one choice for both fronts (`ar-create-v2-theme`).

**What a borrowed screen still does as version two does:** it keeps its own look (its piece bar, its page) inside the
new band, and its device store (`ar-v2-write:` for Write), because it is version two's file. Version three's own Write
brings its own (`ar-v3-write:<binding>`, or `:<n>` when another tab holds that key, one for each open tab under a Web
Lock; `ar-v3-write-story:` for a Magazine story). A closed tab's words are offered once, in place ("Put them back",
"Leave them out"); two versions of one paragraph stand in its place until he keeps one or both; the version he does
not keep goes to `study-draft.set-aside` (or `ar-v3-write-aside:<binding>` when the app does not answer). It never reads, writes, adopts or deletes version two's keys. Until Read and Check are redone here, their
quiet line "You have unsaved words in Write on this device" looks only for version two's key, so it does not mention
words kept by version three's Write.

Tests: `tests/v3-shell.test.mjs`, `tests/v3-research.test.mjs`, `tests/v3-looks.test.mjs`, `tests/v3-write.test.mjs`, `tests/v3-write-start.test.mjs`, and in a real browser `tests/v3-write-editing.browser.mjs`. Nothing scrolls sideways: `node scripts/review-sideways.mjs --v3` (or `--only=v3`).
