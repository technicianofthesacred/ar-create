# Version three: the frame, and how a screen plugs in

Version three is the default front since 12 November 2026: the app's own address (`/`) and `/v3` open
`/v3/index.html`, keeping the query. Version two stays at `/v2/index.html` (and `/v2`), exactly as on main apart from
its one link "Version three"; the existing workspace (Advanced) stays at `/document-study/index.html`. The plan is
`docs/plans/2026-11-12-write-read-check-build.md`, "Version three beside version two". The look is
`design/2026-11-write/` (NOTES.md binds).

**The frame** (`shell/frame.js`, `shell/frame.css`): the band (the top bar, one solid surface with a clear edge under
it: Ideas, Recordings, Desk, Research, Looks, Library; the subjects on the desk; Find, Needs you, Capture, the theme switch, then two quiet
links, "Version two" and "Advanced"), the phone bar (Ideas, Desk, Research, Capture, Needs you), the message area and the main
area. One shell only is loaded: version two's `shell.js` and its top bar never are.

**The two bars keep one clean line** (step 4, 15 December 2026). On a phone (850 wide and under) the top bar holds three
things that always fit: the mark, a Find field (`.v3-find`, drawn only there) and the theme switch. Needs you and Capture
are in the phone bar, so they leave the top; "Version two" and "Advanced" stay on the computer bar, and Desk carries
Looks, Library and "Advanced" as quiet links at its foot on a phone (`.h3-adv`), since the phone bar has no room for them. A subject on the desk with no cover picture shows its
name only. The piece bar (`bar()` in `screens/write.js`, shared by Write, Read and Check) reads: the way back, which is
an arrow and the subject's name ("Back to" is its label and title); the piece tabs; Write, Read, Check; the status in
its one place on the right; then Write's tools by name (Undo, Versions, Sources, Focus; icons with the same names under
1200). On a phone it keeps two fixed lines: the way back with the status, then the pieces with Write, Read, Check. Try
again, Put back and Leave focus are drawn only when they are needed. Write's Sources column is a heading, a count and
one plain list of his sources; the page carries no "Not built yet" box. The master button style (`/ui/tokens.css`, the
layer `ar-master`) outranks every other sheet, so a button the bars must hide is hidden in that same layer
(`frame.css`, `write.css`). Tests: `tests/v3-shell.test.mjs`, `tests/v3-write.test.mjs`, `tests/v3-home.test.mjs`.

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
`screens/write.js`, `write-page.js`, `write-margin.js`, `write-words.js`, `write-versions.js` and `write.css`, listed in
`index.html` in place of version two's `write.js` and `write.css`. It is a copy of version two's Write with the approved look (one
`plaintext-only` element per paragraph, the page as a sheet in Lora, the hairline under kept phrases, Focus, the
failed-save panel, the phone bar); the saving machinery is copied on purpose (plan, "Shared or copied"). It keeps the
shared name `v2.shared.write` that Read and Check use for their piece bar and for finding the piece: the bar is drawn by
version three's Write, in its look, so all three tabs share one bar (Read and Check pass the subject's name; without it
the bar takes it from the page title the frame holds). Version two's files are not changed.

**The living page** (`story/:id`, `#/story/<subject>`) is version three's own: `screens/story.js` and `story.css`, a new
address that replaces nothing. One wide page read from top to bottom: the subject and the line it is about; the one thing
now, across the full width with the accent edge; the story so far as a reading page in Lora; what it has become; and one
bar fixed at the foot, Speak. An assistant turns the page and he answers it (`runtime/services/story-page.mjs`,
`skills/ar-create-story/SKILL.md`). Speak records in the bar, sends the recording to the subject through `v2.upload` (so
its transcript starts by itself), then notes it as his answer; a press on a lettered panel records the choice he would
have said. Each kind of "one thing" is one function in `LAYOUT` (ask, words, covers, clips) and one block of rules, so a
new kind is one more entry. Side by side panels are two across at most and one across on a phone: nothing is narrower
than a sentence. The subject's page links to it with one line under its title (`subject-intake.js`, `[data-in-story]`).
Every class is `st3-`. Tests: `tests/v3-story.test.mjs`, `tests/story-page.test.mjs`. The invented demo holds one such
page, "Straw over the rows" (`scripts/demo-story.mjs`; run it with `spoken`, `research` or `ready` to see each moment).

**Read** (`read/:id`) is version three's own: `screens/read.js` and `read.css`, listed in `index.html` in place of version
two's two Read files. It is a copy of version two's Read (the same commands, the same keeping up with the saved words,
the same shared name `v2.shared.read`, and it never writes) drawn as the piece will be published: paper from edge to
edge, his words in Lora on a measure of about 660 centred on it, the title large, nothing beside the text and nothing
over it. At the end, under a hairline, one quiet line ("99 words. About half a minute to read.", at 230 words a minute)
and two buttons, "Check it" (the main one) and "Change the words". The bar keeps only the saved status: "Saved 14:06"
from the draft's own record of saves, or "Saved" when the read does not say when (a Magazine story); no time is made
up. Unsaved words kept by Write on this device (version two's key and every version three slot of this piece) are said
on a paper with the accent edge above the text. Every class is `rd3-` and every rule starts with `.rd3`; the `data-rd-`
attributes are version two's. `read.css` ends with three rules that are version two's, unchanged, for the story prose
box (`V2Parts.storyProse`, class `rd`), because version three's Write draws a Magazine story's uneditable lines in that
box and used to take those rules from version two's `read.css`. Test: `tests/v3-read.test.mjs`.

**The title size of a piece** is one custom property, `--v3-piece-title`, set on one line at the top of `read.css` for
Read and Check: 32, and 28 on a phone (`--v3-piece-title-phone`, the master file's `--size-display`), as the approved
sample draws it. Write still draws 22 (`--size-page-title`) until Adrian chooses; whichever he chooses is that one
line, and Write joins by reading the same property.

**Check** (`check/:id`) is version three's own: `screens/check.js` and `check.css`, in place of version two's two Check
files. It is a copy of version two's Check with the same machinery (`study-draft.check.get` and `.post`,
`current-work.read`, `study-ai.read`, `/lib/decision-coverage.js`, `consent.desk`, the Sources list from the subject
screen, the change stream; looking saves a check and nothing else). The page is the same Lora sheet as Read. The findings
column keeps its place beside it (352 wide; above the page on a phone) and everything in it is one piece of paper drawn
by one function, `v2.shared.check.item({title, quiet, need, label, words, says, more, acts, now, attrs})`: a title, one
quiet line, then his or someone's words in Lora under a quiet label, a plain sentence, and at most one row of buttons
under a hairline. A new kind of finding is one more call of `item()`; nothing about a paper is special to its kind. The
column's heading says the state once ("Not checked yet", "Checked", "Checked: 1 to look at", "The last check is out of
date", "Could not check yet"); the paper with the accent edge is the one waiting for him ("Check this piece" until a
check covers the saved words) or the finding he pressed. One quiet sentence at the foot says what Check does not judge.
The bar keeps only the saved status; an assistant's "Opened as ..." note is the status's title and is not shown on the
page.

**His sentence beside what was said.** When a quote is not found word for word, `screens/check-words.js` looks for the
nearest words one voice says in the recordings he put in use (`study-draft.quote-link.places`) and the finding opens with
both: "What you wrote" and "What was said", only the differing words marked. "Use the recording's words" puts exactly the
words he was shown in place of his (`study-draft.save`, with Undo), ties them to their moment as a line placed in Write
is, and checks again. "Keep mine" remembers the quote as he wrote it (`study-draft.check.keep`, his alone): it is folded
away as kept, here and on the subject, until he changes it or presses "Look at it again". "Hear it" plays the moment.
One finding is open at a time. Only words inside quote marks are compared, capitals and punctuation are not differences,
and with less than half the words in common nothing is shown beside his: no likeness is guessed. The check copy of a
transcript leaves out the app's own line markers, so a quote of two lines said in a row is found. Tests:
`tests/v3-check-words.test.mjs` and `tests/v3-check-both.browser.mjs`.

The people quoted come first on Check (`quoted` on the consent desk, from `runtime/services/quoted-voices.mjs`). A quote
that no named or numbered speaker in a recording said is under "The app can't tell who said this quote", which holds
nothing. Tests: `tests/quoted-voices.test.mjs` and `tests/v3-check-quoted.browser.mjs`.

Check's plain titles never claim more than the app knows. Pressing "Check it now" compares quoted words with the sources
kept for the piece, letter for letter, and looks for a quote split in two; the paper says exactly that. The decisions in
the piece (`decisionPlain()` in `check.js`, one entry for each kind `/lib/decision-coverage.js` can produce, pinned by
the test) are only read where they are about meaning, and say so: "Your direction: Not compared with the page yet",
"Your sources: Nothing to compare yet". Only an exact-words result is put in the accent ("Words you kept exact are not
on the page"). There are no pills, no "Not built yet" boxes and no system words; the fingerprints of a saved check stay
inside the closed "Details of this check". Where something cannot be done on this screen there is a real button to
where it can ("Add a person" and "Open Share" open Share in Advanced) or nothing is said (comparing versions, viewing
the source beside a finding, decisions for a Magazine story, an empty list of claims). Every class is `ck3-` and every
rule starts with `.ck3`; the `data-ck-` attributes are version two's. Test: `tests/v3-check.test.mjs`.

**Ideas** (route ``, the app's own address, and `?idea=<id>` for one open idea) is version three's first screen since 24 December
2026: `screens/ideas.js` and `ideas.css`, every class `i3-`, every rule under `.v3-ideas`. A canvas of idea cards he moves, joins
with a line and gives photos; the four stages below it (Idea, Drafting, Made, Posted), each card or a whole series dragged
between them; one idea open in a side panel; what each becomes (article, video, reel, Instagram post) as its forms, so
videos and Instagram are filters here and never second lists; the artwork it is about, by name, opening that piece's page on the art
site (`screens/works.js` holds the names); and, once a video or reel is posted, the finished video's link. On a phone it is a list by stage. An idea is a research topic in an ideas
group; where cards sit and the lines between them are `data/research-topics/board.json`, through `/api/ideas`
(`runtime/services/idea-board.mjs`). Saying an idea goes through Capture, so the words are kept first. Opening the page asks
Teajia quietly, at most every ten minutes, for ideas he told Claude ([TEAJIA-LINK](../../docs/TEAJIA-LINK.md)). Tests:
`tests/idea-board.test.mjs`, `tests/v3-ideas.test.mjs`, and dragging in a real browser in `tests/v3-ideas.browser.mjs`.

**Recordings and an idea's own page** (routes `recordings`, `recordings/:id` with `?moment=<id>` to arrive at one, and `idea/:id`):
`screens/recordings.js`, `idea-page.js`, what they share in `moments.js`, and `moments.css`; every class is `m3-`, every rule under
`.v3-moments`. He reads a recording as it was said, selects any words, hears exactly those, and adds them to an idea. That is a
moment. It can be in several ideas, each with its own order, and an idea's page plays its moments in that order. The record is
`data/moments/moments.json` through `/api/moments` (`runtime/services/moments.mjs`); only Adrian marks, places or lets go. The page
counts words exactly as the record does, and `tests/v3-moments.test.mjs` holds the two together. On a phone the way in is the
Recordings link on Ideas; the phone bar keeps its five. Pressing an idea's name on its page changes it; the other parts of its series are links, and the
ideas it goes with stand under the top, each with why, to keep or take away (`/api/ideas/link`). An idea's page opens with a box: what he writes there is saved as a
Library note in his exact words and tied to the idea (`/api/ideas/put`); Talk records through the Capture sheet, and the recording is
written out by itself and shows its words there. `/api/ideas/held` lists both, `/api/ideas/take` takes one out of the idea and leaves it
in the Library. Words not saved yet stay in the box for that tab. "Recordings" and "Moments" are working names he has not chosen.
Groups (`groups`, `groups/:id`, `screens/groups.js`) opens from the top of Recordings: moments under a name of his own, one in the
middle with a line to each idea it is in, its recording, and the moments he linked it to. It draws up to three above and three
below; the panel beside it lists them all. An assistant may suggest a group, a link or an idea, always with a reason
(`/api/moments/suggest`); it is drawn broken and changes nothing until he answers, and a no is not asked again. The changes are in
`runtime/services/moment-groups.mjs`. "Groups" is a working name too. Tests:
`tests/moments.test.mjs`, `tests/v3-moments.test.mjs`, and selecting and hearing in a real browser in `tests/v3-moments.browser.mjs`.

**Desk** (route `desk`; `#/home` still opens it; this was Home, the first screen, until 24 December 2026, and its files and
tests keep that name) is version three's own too: `screens/home.js` and `home.css`, listed in `index.html` in place of version two's two Home files. It is a copy of version two's Home (the same commands through `v2.call`, the same sections, controls and wording, and the same `v2.shared.home`) in the approved look: every class is `h3-`, every rule in `home.css` starts with `.v3-home`, each desk card and each folder group are paper, navigation is plain text with a line under the chosen one, Move up and Move down are always drawn, and a desk card with no cover picture has no cover block. Home answers three things in order. Needs you leads, with the accent dot and how many wait: the first three questions in full, each on the Needs you page's own paper item (`v2.shared.needs`), so he can answer from Home with the same call and an assistant sees the same buttons off; one answered there keeps its place with "Change it" until he leaves; "See all N" opens the page when there are more than three. On your desk keeps its five cards; each card's next step names the action on one line that never wraps ("Check it", "Write the words", "Look at the facts", "Confirm 2 words" when the transcript has words to confirm; any other step keeps its own name, and the full text is the link's title). Everything has one quiet sentence ("29 subjects: 6 in Gather, 13 in Research, 10 in Create", only the stations that hold any) in place of the six station filters, and one control line: By folder, By tag, By station, Recent on the left; Find, then Rows or Covers on the right. A row shows a cover only when its subject has one, and its "Move or archive" button is out of sight until the row is pointed at or holds the keyboard (always drawn where there is no pointer to hover with). On a phone each desk subject is one line and each row is two. Home keeps one key of its own on the device, `ar-v3-home-covers`: a JSON list of the ids of the desk subjects that had a cover picture last time (ids only, every read and write in try/catch), so a desk card keeps its cover block from first paint and the page does not jump when the covers arrive; when the covers have been read the list is updated to match. It never reads or writes version two's keys (the grouping and view choice, `ar-create-v2-home`, is shared on purpose). Test: `tests/v3-home.test.mjs`.

**Starting a subject from Home.** `screens/home-start.js` and `home-start.css`, mounted by `home.js` under the page's
header, for Adrian only. Files dropped anywhere on Home, or chosen, open one line with a name filled in from the folder,
the recording or the first file; "Start the subject" makes it (`study-draft.create-collection`) and the subject page's
own upload (`ArSubjectIntake.add`) sends the files while he is on that page. A subject's name cannot be changed later, so
it is never made before he has seen the name. A second press after a failure keeps the same identity, so there is never a
second subject. A card or picture of Home's own being dragged is not taken for a file.

Recordings the phone pickup brought in wait below it with their first words, date, length and "Make a subject"
(`study.material.attach`). The list is `GET /api/phone-pickup/recordings`: only what is already on this Mac, with no key
read and nothing asked of the phone. Home shows those that are written out, in no subject and from the last thirty days;
only "Check the phone" asks the phone. Pickup never waits without an end: the key program is given fifteen seconds and then
stopped for good (`key-slow`, which is not "no key"), the state answers within four, and a transcription that a restart
interrupted goes on from its saved stages instead of being given up. Tests: `tests/phone-pickup-mac.test.mjs` (this Mac's
real half with an invented phone site), `tests/v3-home-start.test.mjs`, and in a real browser
`tests/v3-home-start.browser.mjs`.

**One thing after another on a subject.** A step, the kept lines, the facts, the transcript and "Out in the world" each open
over the subject's page with an address of their own (`step=` or `over=`), so the browser's Back closes what he opened and
Forward opens it again; a screen says so by answering `ctx.address(query)` with true, and the frame then does not draw the page
again. What he finishes closes itself and the page shows the next thing. The kept lines end in a way on ("Write the Article from
these"), a new Article opens with those lines beside it, a clean Check leads to "Your yes", and that leads to "Say it is out".
"Save the finished page as a file" opens the Article's own layout at its files (`step=photos&file=1`). A Magazine story with no
draft says that the first one is written with an assistant; nothing here starts it. Test: `tests/v3-story-flow.browser.mjs`.

**Needs you** (route `needs-you`) is version three's own: `screens/needs-you.js` and `needs-you.css`, listed in `index.html` before Home's files (it was drawn by Home's file until then). Every class is `n3-` and every rule in `needs-you.css` starts with `.v3-ny`. The page is one centred column; each question is a piece of paper: the question as the title, one quiet line (its subject as a link when the app says that subject exists, then who asked and when), then its answers as ordinary buttons under a hairline, with "Answer later" as the quiet one. The first one waiting has the accent border. A task that is not a yes or no (a link, with nothing to choose but "Done") shows its first sentence as the title, the rest as a plain line, and one main button that takes him there. Answering is `needs-you.answer`, as before; an answered question keeps its place with "Change it". "Answer later" sends nothing and answers nothing: it closes the question on this page until the page is opened again, and a quiet line offers it back ("Show it"). For an assistant every answer, "Change it" and "Answer later" is off with the reason. When nothing waits the page says "Nothing needs you." and offers "Back to Home". The file gives `v2.shared.needs` (the paper item and its answering, `askList`), which Home uses for the same item. Test: `tests/v3-needs-you.test.mjs`.

**Research** (route `research`) is version three's own list: `screens/research.js` and `research.css`, listed in `index.html` in place of version two's `research.js`. One centred column: the title and one quiet line, "New topic" as an ordinary button, one wide Find field whose placeholder says what it does ("Find exact words in everything you have gathered"), the views as plain-text tabs with their counts (All topics, Made for you this week, Has something to read, and Let go only when something was let go; `?show=week`, `saying`, `gone`, `none` as before), and each group a headed piece of paper. A row says the name once, then where it comes from, then an arrow: a topic the app made from a subject's research (named "<subject>: research") shows the subject's name and "Made from this subject's research". An empty view says its one quiet sentence only when he opens it. Controls take the app's master classes from `public/ui/tokens.css` (`ar-primary`, `ar-secondary`, `ar-quiet`, `ar-icon`, `ar-tab`, and `h3-find` for the field); every other class is `r3-` and every rule in `research.css` starts with `.v3-research`. The same file also registers a group (`research/group/:id`) and a topic (`research/topic/:id`), carried over from version two's `research.js` as they are, because that one file registers all three routes and two files may never claim one route. Those two pages keep version two's look, so `/v2/screens/research.css` stays loaded beside the new sheet until they are redone; the only change to them is wording (the view is called "Has something to read" everywhere, and a group's Find field says "Find exact words in the ticked sources" instead of the sentence about answers not being built). Where answers go later: `findField()` draws the field, `wireFind()` calls `research-topics.ask`, and `findResult(q, answer)` is the one place the answer is drawn (what the app says, then each place the words stand); the results sit in their own piece of paper between the field and the tabs. Test: `tests/v3-research.test.mjs`.

**Looks** (route `looks`) is version three's own too: `screens/looks.js` and `looks.css`, listed in `index.html` in place of version two's two Looks files. It is a copy of version two's Looks (the same commands through `v2.call`, the same import, the same forms) drawn as a brand sheet: the looks are plain-text tabs with their colour dot and "New look" is a quiet button at the end of that line; on the left one paper holds the logo on dark and on light and the look's four files, then "Posts to"; on the right each part is its own paper with a 14 title (Colour, Type, Logo marks and graphics, Rules Claude follows split into "Do" and "Do not" with no ticks, Slide templates with "Open them in the slide studio"); "Used by Carousel, Post, Story and Reel." is one quiet sentence. The type specimens, the logo and the marks stay in the brand's own faces and sizes, since they are the content; everything around them is the app's. The buttons "Change it by talking", "Open the folder" and "Tell it more" only answered "not built yet", so they are not drawn, nor is the empty part "What Claude knows you like" or the tint sample. One thing works better than in version two: when the app refuses an account (a link that is not a web address), what he typed stays in the form. Controls take the app's master classes; every other class is `l3-` and every rule in `looks.css` starts with `.v3-looks`. Test: `tests/v3-looks.test.mjs`.

**The slide studio** (`slides/:id`) is version three's own: `screens/slides.js` and `slides.css`, listed in `index.html` in
place of version two's two files. A Carousel from a subject's outputs (`#/slides/<output id>?kind=output&subject=<id>`)
opens read only in the approved look, classes `s3-`: a bar drawn here to match Write's piece bar (the subject's name is
the way back, the subject's forms are tabs, the count of slides in the status place, one quiet button "Change it in
Advanced"), the slides down the left with a plain dark outline on the one he is on, the slide on the desk, and four
pieces of paper beside it (this slide's words in Lora with its layout, the scroll test's one piece of advice, this
slide's checks as plain sentences, every slide as a numbered list; a caption adds a fifth, The post text). On a phone the
slide comes first, then the row of slides, then the papers. An address with no Carousel says "No Carousel is open" with
Back to Home. The drawings are the workspace's own renderer in the same frames at the same size, untouched; only the
renderer's words "no photo matched" are left off the slide, because the column says "No photograph on this slide".
Room is kept for what comes next: `[data-s3-tools]` in the bar (saving pictures of the slides) and the words paper
`[data-s3="words"]` (writing on the slide). An Instagram plan (`#/slides/<plan id>`) still opens the studio as version
two draws it (classes `sl-`), its styles copied into `slides.css` with every rule under `.v3-slides`. Version two's files
are not changed. Test: `tests/v3-slides.test.mjs`.

**A subject is one column.** The subject page is version two's file, with version three's own page in front of it:
`screens/subject-intake.js` and `subject-intake.css`, loaded before and after version two's, for every subject. It shows What
you have, what is done (each with its result), the one thing that needs him (the only filled button and the only warm edge),
and the rest in two labelled lines of quiet buttons ("Then", and "In Advanced" or "In the Magazine"). The subject's name is
drawn as his title is in Write (Lora, 22). A row says what it is once ("Note", "Transcript"); its state is said only when it
is not ready, because the head of the card already says "All 4 ready". What it will be shows its forms as plain-text tabs
with a line under the one shown. Nothing added yet is one line of buttons. `screens/subject-steps.js` decides which step is
which, from the states `subject.standing` gives: a step whose work is done in Advanced or the Magazine is never the one, and
is named in the second line. Version two's rail, header and second column are not shown.

**A step opened from the page** is one piece of paper of the page's own measure: the way back is the subject's name with an
arrow, then the step's name, one sentence (`about` in `subject-steps.js`), version two's own tool for it, and its buttons under
a hairline. The frame is drawn by version two's `subject.js` only when version three's page is in front (`gathering()`), and
styled in `subject-intake.css`. A step that only links goes straight there: an older Carousel's slides open the slides screen.
Photographs is version three's own tool, `screens/subject-photos.js`: it begins with the photographs the subject already has,
as tiles to choose from, with the page's words ("Add photographs", "Choose from the Library", "Place them in the Article"). It
works on the same collection as the existing workspace's tool, through the same commands (`study.photos`, `.select`, `.add`,
`.update`, `.available`); nothing is saved, and the collection is not made, until he presses. Captions and credits are kept,
under one quiet line. Placing them among the words is still the layout editor, which opens under the photographs.

**Sheets opened from the page** (a thing he has, the photographs, Add a form) take the app's one sheet from `shell/sheet.css`
(the step "Capture and every sheet"). `subject-intake.css` holds only what is inside them and their widths, and leans on that
sheet's 20 of room at each side; it draws no sheet frame of its own, so until `sheet.css` is on the same branch these sheets
keep version two's frame around the new contents. A note opens as his words in Lora with what it is beside the title;
photographs open as a grid with their names; Add a form is one row for each form with one ordinary button ("Add"; a form he
has says "You have this" and offers "Add another").
Files dropped anywhere on the page go whole through `v2.upload` (the frame's one name version two lacks), attach to the
subject, and are written out or read without another press; each row says where its file is, from the app's own records. A
Magazine story keeps its material in the Magazine, so its card counts what is there and links to it.

**Reading a transcript.** `screens/subject-transcript.js` and `subject-transcript.css` draw it over the subject's page, with or
without a form. He hears a passage, types over a wrong word, names a voice in place, and presses Use this transcript once. That
press writes the names he left (Speaker 1, Speaker 2), confirms, keeps it as a source, attaches it, and gives Check that one
transcript; pressed again after a failure, it does only what is left. Every step is his alone on the server as well. A change made
later asks for the press again, and Check keeps the earlier words until then. Version two keeps its own Confirm panel.

**Keeping lines.** Beside each passage of that page is one quiet press, Keep; pressed again it lets the line go. It is never asked
for, and Use this transcript does not wait for it. `screens/subject-kept.js` and `subject-kept.css` hold what is kept, the
subject's card (how many, and the first one in its own words) and the full list, where each line plays from its moment. What he
typed in a passage is saved before it is kept. The app's command `subject-lines` gives each line as its transcript reads now: a
corrected line says so and shows what it said before, and one whose transcript can no longer be followed keeps his words and says
why. A line let go in the list stays in its place until he leaves, so it can be kept again. An assistant reads, and has no press.

**What he changed.** `screens/subject-lessons.js` and `subject-lessons.css`, part of the subject page. Once the article is
checked, or is said to be out, a card counts the paragraphs that came from a suggestion and stand in his words now. "See
them" lists each with the machine's words struck through beside his own, "Keep as a lesson" and "Leave", each with Undo
while the list is open. Looking queues nothing. Keeping puts the pair with his approved voice lessons on this Mac
(`voice-corrections.rewrites`, his alone; the words come from the app's own record, never from the screen). His voice files
are not opened and nothing is sent: an approved lesson is handed on as before, through `voice-corrections.export`. The last
suggestion for a paragraph counts, and one he put back as it was is not a rewrite. Tests: `tests/voice-rewrites.test.mjs`,
`tests/v3-subject-lessons.test.mjs`, and in a real browser `tests/v3-subject-lessons.browser.mjs`.

**A second opinion on a passage.** `screens/write-ask.js`, part of Write. With his cursor in a paragraph, "Ask" opens a small
panel beside it: "Tighter", "A stronger opening", or his own sentence. One press sends that one paragraph (with the page it is in,
to read) to his own Codex through `study-ai.prepare` and `study-ai.run`, and he goes on writing. The answer stands beside his words,
new words marked in it and what it leaves out marked in his paragraph, painted over them (the browser's Highlight API), never put in
them. Nothing changes until "Use this"; one Undo takes it back; "Leave it" leaves all as it was; "Change it first" makes the words
his before they go in. A request for named paragraphs stands while he edits elsewhere, and is set aside if he changes that
paragraph (`targetsStand` in `runtime/services/study-mcp-bridge.mjs`). An assistant has no Ask. Tests never start Codex:
`tests/v3-write-ask.test.mjs`, `tests/v3-write-ask.browser.mjs` and `tests/native-editorial-intents.test.mjs`.

**Finished means out.** `screens/subject-out.js` and `subject-out.css` hold the page where he says a piece is out, and the settled
card that ends the subject's page: "Published 15 December" and where it went. The app posts and publishes nothing; "It is out" keeps
a record he can take back (`runtime/services/subject-out.mjs`, `data/subject-out`). There is one record of "published": a Magazine
story's own draft says it for a story, and is refused here; this record says it for everything else. `runtime/standing-rule.mjs` reads
both: a piece he says is out is finished, whatever was left undone, and a subject is Published when every one of its pieces is. Home
then lists it there with the day. Only he can say it; an assistant reads. Tests: `tests/subject-out.test.mjs`,
`tests/v3-subject-out.test.mjs`, `tests/standing-rule.test.mjs` and `tests/v3-subject-out.browser.mjs`.

**The facts, waiting for him.** `screens/subject-facts.js` and `subject-facts.css` hold the subject's card and the page it opens.
Nothing is looked up by itself: "Look up the facts" starts one run for each transcript in use, through the app's own Codex runner
and his sign-in (`runtime/services/subject-facts.mjs`, records under `data/subject-facts`). The press says what it will read, the
record says when it ran and what it read, and the same words are never looked into twice against the same sources. A run is given
the transcript, the subject's documents and notes and passages of the Tea Atlas, when that is connected; it has no web. Each
finding comes with the exact words of its source, and the app finds those words in what it sent before it shows the sentence; one
it cannot find is counted and not shown. He presses Keep or Leave out, and can take either back; the kept ones stand in Write's
Sources column. "Ask about this" answers one question the same way. If Codex is not on this Mac, or not signed in, the card says
so. An assistant reads, and has no press. Tests never start Codex: `tests/subject-facts.test.mjs`, `tests/v3-subject-facts.test.mjs`
and `tests/v3-subject-facts.browser.mjs` use a stand-in.

**His own words beside the page.** Write's Sources column (`screens/write-words.js`) holds the lines he kept, then each transcript,
then the rest of the material. It starts closed, remembers on a wide screen whether he left it open (`ar-v3-write-sources`), hides
in Focus, and on a phone is a sheet. Any line is heard from its moment. Place sets it in as a quote where his cursor is: his unsaved
words are saved first, then the quote in a save of its own, so one Undo takes back only the quote. Each transcript line in it is
then tied with `study-draft.quote-link.post`, whose record keeps the moment. A tie counts while its exact words stand in the page, so a press plays them;
words that were changed or taken back are only words. There is no Place on a line whose transcript is not in use, or was corrected since: the line says
which, and links to the subject. An assistant has no Place.

**A Carousel from the lines he kept.** `screens/carousel.js` and `carousel.css` are the page `carousel/:id` (`#/carousel/<plan>`).
Choosing Carousel on a subject calls `instagram.from-kept`, which arranges the kept lines word for word, with each photograph used
once, and leaves the caption empty (`docs/contracts/instagram-kept.md`). With a recording and no kept line it says so and opens the
transcript. On the page a slide is dragged to its place and a photograph onto its slide, with the mouse or a held finger; from the
keys, Enter picks up a photograph and puts it on a slide, and Alt with an arrow key moves a slide. There are no arrow buttons. Each
change is saved as it is made, and Undo takes back the latest. Nothing on the page writes on a slide. A kept line with no slide
stands beside them with Add; one that cannot be used says why. Save the pictures writes numbered pictures through the app's own
picture maker, and the page shows the folder and opens it. Nothing is posted. "Layouts and look" opens the slide studio (`slides/:id`)
on the same plan; its controls that do nothing yet, and its arrow buttons, are not drawn. "Version two" opens those slides in version two. `subject/:id?read=transcript`
opens the transcript that is still to be put to use, or the first.

**Undo and Put back in Write.** The bar's Undo takes back only the latest saved change, and only when the app says it can be
undone. It never saves first and never reaches past that change: with unsaved words, a save running, or the app not
answering, it is off in its place and its name and title say why (typing is the browser's own Ctrl or Cmd Z). A change that
carried more than one paragraph is asked about first. What Undo takes back is captured first; the bar's status place then
offers Put back, which writes those exact words again through the ordinary save (a moved-on version becomes the newer-version
choice). The words are kept on the device under `ar-v3-write-back:<draft>`. A page opened as an agent has no Undo.

**One kind of sheet.** `shell/sheet.css` gives every sheet opened under this frame one look, with no change to the code
that opens it: paper with a hairline edge and 8 corners, the page behind dimmed and sharp (no blur, no shadow), a 14 title
with Close on one line, the body under one hairline, and on a phone a sheet that rises from the bottom at full width. A
sheet is a dialog at the end of the page, after `#v3-frame`, so every rule starts with `:where(#v3-frame)~dialog.v2-sheet`;
version two never loads the file and its sheets are unchanged. The file is loaded after version two's `shell.css` and
`capture.css` and before every screen's styles, and its rules weigh the same as theirs, so a screen that wants a wider
sheet says so with one plain rule (`dialog.my-sheet{width:min(520px,calc(100% - 24px))}`). Capture is version two's file
and code; under this frame (it looks for `#v3-frame`) it draws Close beside the title, four equal rows that each say what
happens (Speak has no filled look of its own), and where it goes as one quiet line at the foot. Version two keeps its
tiles. Test: `tests/v3-sheet.test.mjs`.

**Styles.** The page loads the app's tokens, version two's `shell.css` and `capture.css`, `shell/sheet.css`, every version two screen's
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
not keep goes to `study-draft.set-aside` (or `ar-v3-write-aside:<binding>` when the app does not answer). It never reads, writes, adopts or deletes version two's keys. Read and Check
only look (they never write a key): their line "You have unsaved words in Write on this device" looks at version two's
key and at every version three slot of the same piece.

Tests: `tests/v3-shell.test.mjs`, `tests/v3-home.test.mjs`, `tests/v3-needs-you.test.mjs`, `tests/v3-research.test.mjs`, `tests/v3-looks.test.mjs`, `tests/v3-write.test.mjs`, `tests/v3-write-start.test.mjs`, `tests/v3-read.test.mjs`, `tests/v3-check.test.mjs`, `tests/v3-slides.test.mjs`, `tests/v3-carousel.test.mjs`, and in a real browser `tests/v3-carousel.browser.mjs`, `tests/v3-write-words.browser.mjs`, `tests/v3-write-editing.browser.mjs`. Nothing scrolls sideways: `node scripts/review-sideways.mjs --v3` (or `--only=v3`).

**A page with nothing to show** (25 December 2026) is one shared piece, `v2.ui.none({title, lines, actions})` in
`public/v2/shell/parts.js` (`.v2-none`): a missing subject, topic, group or Carousel, and a subject with nothing to check yet.
It has a title he can read, one quiet line and the real way on; the server's own sentence is shown only when something
went wrong, never when a thing is simply not there (`v2.ui.subjectGone`).
