# Ten steps for how AR Create looks and feels

Written for Adrian. Each step has a picture of the screen as it would be ("after"), to set beside the screen as it is today ("now"). The pictures use the demo's invented subjects. Every step stays inside the approved system (two faces, sizes 13 and 14, three text tones, one accent, corners 6 and 8, three button kinds at 32, plain-text navigation, four surfaces). Where a step stretches the system, it says so.

## What the review found

- **The new look stops at the door of the subject page.** Home and Write follow the approved system. The subject page, the story page, Read, Check, Research, Looks and Needs you are still the older look inside the new top bar. Measured on the demo: Home uses 4 text styles and one button height. The subject page uses 14 text styles (sizes 12, 13, 14, 15 and 17, weights 400, 500, 600 and 700), 5 button heights (20, 24, 28, 32, 44) and 7 corner sizes. Looks uses 14 text styles. Research has a 22 heading, 12 for most of its text, and weight 500.
- **The subject page gives everything the same weight.** Nine step cards are all open at once, a left list repeats them, and the one thing he should do next is a 13 pixel link in the third row of the header ("Next: The transcript"). On a phone the page is more than five screens long.
- **The app tells him what is not built.** "Not on this page yet: Open the Magazine." appears six times on one story page. Write shows two dashed "Not built yet" boxes. Research says "Answers in sentences are not built yet: they need an AI provider". Check says "Opened as Claude Design...", "Unassessed", "snapshot" and "receipt". Slides, opened without a carousel, shows only "Name the plan by its id."
- **Read and Check do not look like the page he wrote.** Write shows his words in Lora on a sheet. Read and Check show the same words in the interface face, pushed to the left, so the piece changes character as he moves along Write, Read, Check.
- **The phone has real breaks.** On Home the top bar is cut off mid-word ("Version two Ac"). On Write the piece bar reads "Back to The fi... Read only Try again Put back". The Home list tabs run past the edge.
- **Needs you is the quietest thing on Home.** The questions are grey chips that cut the question short ("May the guesthouse be n...").
- **A note on the pictures supplied.** The files named "dark" in /tmp/shots are light. Dark does work in the app. I took my own dark pictures (/tmp/shots/fable/home-dark.png, subject-dark.png) and every mock supports dark.

Build order runs from the screen he is on most to the ones he visits least. Each step ships alone.

---

## 1. The subject page: a clear top and one next step

- **Now:** `03-subject-gather-1280-light.png`. The header is four thin rows: name, a look chip, a folder path, counts, a clipped direction with "Change", "2 of 8 steps done", a tiny accent link "Next: The transcript", and form chips with numbers and "2/9".
- **After:** `after-01.html`. The subject's name becomes the page's one title. Under it sits one quiet line of facts (folder, what he has, word count, the look as a link) and his direction in full, in Lora. Article and Carousel are plain-text tabs on a line, like Write, Read, Check. Directly under is one piece of paper with the accent border: "Next", what to do in a full sentence ("Confirm 2 words in the transcript"), why, and one main button that says its result ("Read the transcript"). The steps below are unchanged in this step, only brought to the shared type and buttons.
- **Why:** he should know within a second where he is and what the app is waiting for. The accent is reserved for what needs him, so the next step earns it and nothing else on the page does.
- **Stretches the system:** the subject name is set in Lora at 22, the same as the title on the Write page, because it is his title. If he prefers, it can be 14 and 600 like "Home".
- **Screens:** every subject page and Magazine story page, all widths, both themes.
- **Files:** new `public/v3/screens/subject-head.js` and `subject-head.css` loaded around version two's subject screen (the way `subject-intake.js` already is), `public/v3/index.html`, a small hook in `public/v2/screens/subject.js` to hide its own header when version three's is present, new `tests/v3-subject-head.test.mjs`.
- **Size:** one to two days. **Risk:** low. The next step is already computed (`STATE_SAY`, the `next` state in `subject.js`); this only redraws it.

## 2. The subject page: steps as one calm list

- **Now:** `04-subject-create-1280-light.png` (and `03-subject-gather-390-light.png` for the phone). Nine open cards, a left list that repeats them, 35 buttons in five heights, and a page twice as long as its content.
- **After:** `after-02.html`. The left list goes. The steps become one list under the quiet station names (Gather, Research, Simmer, Create, Share). Each step is one line of paper: a mark (done, to do, or next), its name, its state in a few words, and at most two quiet actions that say what they do ("Write", "Read", "Add photographs"). Only the step in hand is open, with the accent border, a sentence, and its main button. Clicking any line opens it in place with exactly what its card holds today. A step that is waiting says what it waits for ("Waits for Check and your yes") in place of "Not known".
- **Why:** the whole journey fits on one screen (about 1000 pixels in place of 3500), the eye lands on the open step, and the button count drops from 35 to about 9. On a phone the sideways strip of steps disappears and the list is the navigation.
- **Screens:** subject page and story page, 1280 and 390, both themes.
- **Files:** `public/v2/screens/subject.js` is the source to copy from; build as `public/v3/screens/subject.js` and `subject.css` taking over the route in `public/v3/index.html` (the same way Home and Write were taken over), `tests/v3-subject.test.mjs`, `public/v3/README.md`.
- **Size:** two days. **Risk:** medium. The open step must hold today's tools unchanged (photographs, your yes, the transcript words). Keep each tool's markup and move it, do not rewrite it.

## 3. No more notes about what is not built

- **Now:** `06-story-kiln-1280-light.png` ("Not on this page yet: Open the Magazine." six times, "This step has no tool on this page yet. It is being built here."), `08-write-1280-light.png` (two dashed "Not built yet" boxes), `11-research-1280-light.png`, `13-slides-1280-light.png` ("Name the plan by its id.").
- **After:** `after-03.html` shows the story page (drawn on the layout of steps 1 and 2; the wording changes apply to today's cards just the same). One plain line says where this story's material lives, with one ordinary button, "Open the Magazine". A step with nothing to do here shows its state and no action. The rule everywhere: if something cannot be done on a screen, the screen either offers a real button to where it can be done, or says nothing.
- **Wording changes:**
  - "Not on this page yet: Open the Magazine." (six times) becomes one line at the top: "This story's material, research and direction are kept in the Magazine." with "Open the Magazine".
  - "Not on this page yet: Look at them." becomes the button "Look at them in Research".
  - "This step has no tool on this page yet. It is being built here." is removed; the step shows "None placed yet".
  - "Not known" becomes what it waits for: "Waits for Check and your yes".
  - Write's "Not built yet. Playing a recording and reading its transcript beside the page." and "Not built yet. The list of parts still to write." are removed. The sources column simply lists his sources.
  - Research's "Answers in sentences are not built yet: they need an AI provider..." is removed. The field itself says "Find exact words in everything you have gathered".
  - Slides without a carousel: "Name the plan by its id." becomes "Open a Carousel from its subject to see its slides." with a link to Home.
  - Looks: the buttons "Change it by talking", "Open the folder" and "Tell it more" only answer "not built yet" when pressed. They are removed until they do something.
- **Why:** he judges the app by eye. A note about the workshop reads as a broken promise, and a button that only apologises breaks the rule that every button says what it does.
- **Files:** `public/v2/shell/parts.js` (the shared "Not built yet" box), `public/v2/screens/subject.js` (lines near 874 and 1084), `public/v3/screens/write.js`, `public/v2/screens/research.js`, `slides.js`, `looks.js`, and their tests where they assert the old sentences.
- **Size:** one day. **Risk:** low. Version two shares these files, so its wording changes too; that is intended.

## 4. The two bars: one clean line, on the phone too

- **Now:** `08-write-1280-light.png` and `08-write-390-light.png`, `01-home-390-light.png`. On a computer the piece bar says "Leave focus" and "Back to The first cup" side by side, and its tools are four unnamed icons. On a phone the top bar is cut off at the right edge, and the piece bar squeezes "Back to The fi..." against three status words.
- **After:** `after-04.html` (look at 1280 and at 390). The way back is the subject's name with an arrow ("The first cup"), as in the approved sample. The tools carry their names: Undo, Versions, Sources, Focus. The status has one fixed place on the right. Subjects on the desk with no cover picture show their name only, no grey square. On a phone the top bar holds three things that always fit: the mark, a Find field, and the theme switch. Needs you and Capture are already in the bottom bar, so they leave the top; "Version two" and "Advanced" stay on the computer bar only. The piece bar keeps its two fixed lines: the way back with the status, then Article with Write, Read, Check.
- **Why:** the bars are on every screen, so every flaw in them is seen a hundred times a day. This is rule 2 (a bar never changes its lines) finished for the phone.
- **Screens:** every screen (top bar), Write, Read and Check (piece bar).
- **Files:** `public/v3/shell/frame.js`, `public/v3/shell/frame.css`, the `bar()` function in `public/v3/screens/write.js`, `public/v3/screens/write.css`, `tests/v3-shell.test.mjs`, then `node scripts/review-sideways.mjs --v3`.
- **Size:** one day. **Risk:** low. One thing to settle: on a phone, "Advanced" is then reached from a computer only. If he wants it on the phone, it goes at the foot of Home as a quiet link.

## 5. Read: the piece as it will be published

- **Now:** `09-read-1280-light.png`. His words are in the interface face at 17, pushed to the left edge, under a small bold title. "Edit words" appears twice.
- **After:** `after-05.html`. The same sheet as Write: Lora, the title large, a measure of about 660 pixels centred on the paper. Nothing beside the text and nothing over it. At the end, under a hairline, one quiet line ("99 words. About half a minute to read.") and two buttons: "Check it" as the main one and "Change the words". The bar keeps only the saved status.
- **Why:** Read is where he judges the piece. It should feel like the published page and lead to one next move.
- **To decide:** the title is drawn at 32 (28 on a phone), as in the approved sample. Write still uses 22 "until Adrian says". Whichever he chooses should be the same in Write, Read and Check.
- **Files:** new `public/v3/screens/read.js` and `read.css` (copied from `public/v2/screens/read.js`), `public/v3/index.html`, `tests/v3-read.test.mjs`, `public/v3/README.md`.
- **Size:** one day. **Risk:** low. Read is 163 lines and does not save anything.

## 6. Check: plain words, on paper

- **Now:** `10-check-1280-light.png` and `10-check-390-light.png`. The column says "No saved check", "Check saved draft", "Reload decisions", "Literal comparison complete. Meaning and intent remain unassessed.", "Unassessed" in pills, "snapshot", "receipt", and ends with a dashed "Not built yet" box. The page is in the interface face.
- **After:** `after-06.html`. The page is the same Lora sheet as Read. The findings column keeps its place (it is the approved Check layout, and it lists findings, not reading text) and each thing is a piece of paper with a title, one quiet line, and at most one button. The first, with the accent border, is the one waiting for him: "Check this piece" with the main button "Check it now". The others say in his language what Check looks at: "Your direction" (his own sentence, in Lora), "Your sources", "People in this piece". One quiet sentence at the foot says what Check does not judge. No pills, no system words.
- **Wording:** "No saved check" becomes "Not checked yet". "Check saved draft" becomes "Check it now". "Personal intent, Unassessed" becomes "Your direction: not compared with the page yet". "Source support, Unassessed, 0 selected source passages in this snapshot" becomes "Your sources: nothing to compare yet". "Opened as Claude Design..." is not shown to him (it stays for assistants as a title on the status).
- **Not in this step:** showing both sentences of a quote, and research findings, belong to the workflow plan. This step only gives their future home the right look.
- **Files:** new `public/v3/screens/check.js` and `check.css` (copied from `public/v2/screens/check.js`, 552 lines), the titles table near line 105, `public/v3/index.html`, `tests/v3-check.test.mjs`.
- **Size:** two days. **Risk:** medium. The findings have many kinds; each needs its plain title checked against what the app really knows, so no sentence claims more than was done.

## 7. Home: questions in full, and a quieter list

- **Now:** `01-home-1280-light.png` and `01-home-390-light.png`. Needs you is three grey chips with cut-off questions. The list of everything has ten controls in one row (four ways to group, six station filters, three of them at zero), a grey empty square on every row, and on a phone the row runs off the edge.
- **After:** `after-07.html`. Needs you leads with the accent dot. Each question is a piece of paper showing the whole question, its subject, and its answers as buttons, so most days he can answer from Home. On your desk keeps its five cards; each card's next step now names the action ("Confirm 2 words", "Check it") and never wraps. Everything has one control line: By folder, By tag, By station, Recent on the left; Find and Rows or Covers on the right. The six station filters are replaced by one quiet sentence ("29 subjects: 6 in Gather, 13 in Research, 10 in Create"), because "By station" already shows the same. Rows lose the empty grey square (a cover shows only when there is one) and the faint three dots. On a phone each desk subject is one line and the list rows are two lines.
- **Why:** Home should answer three things in order: what needs me, what am I working on, where is everything else.
- **To decide:** removing the six station filters. If he uses them, they stay as a second quiet line.
- **Files:** `public/v3/screens/home.js`, `public/v3/screens/home.css`, `tests/v3-home.test.mjs`.
- **Size:** one to two days. **Risk:** low to medium. Answering on Home uses the same call the Needs you page uses; the buttons must stay off for assistants exactly as they are there.

## 8. Needs you: each question on its own paper

- **Now:** `02-needs-you-1280-light.png`. A bare list on the desk, the answers pale, a stray edge and shadow across the page at about 560 pixels down, everything pushed left.
- **After:** `after-08.html`. A centred column. Each question is a piece of paper: the question as the title, one quiet line with its subject as a link and who asked when, then the answers as ordinary buttons under a hairline, with "Answer later" as the quiet one. The first has the accent border. A task that is not a yes or no ("Confirm 2 words heard...") has one main button that takes him there. When nothing waits, the page says "Nothing needs you." and offers "Back to Home".
- **Why:** these are the only things in the app that only he can do. They deserve the clearest screen in it. The same paper item is the one used on Home in step 7.
- **Files:** the Needs you screen drawn by `public/v3/shell/frame.js` (move it to a new `public/v3/screens/needs-you.js` and `needs-you.css`), `public/v3/index.html`, `tests/v3-shell.test.mjs`.
- **Size:** one day. **Risk:** low. "Answer later" must only close the item for now, never answer it.

## 9. Research: one list, one search

- **Now:** `11-research-1280-light.png` and `11-research-390-light.png`. A 22 heading, a left list with cut-off names ("Made for you this ...", "Has something to ..."), a search box inside a box, a sentence about what is not built, an empty "Made for you this week" section, and eighteen rows that each say the subject's name twice ("A teapot for guests: research ... From the research for A teapot for guests").
- **After:** `after-09.html`. A centred column like the subject page. The title and one quiet line, "New topic" as an ordinary button, one wide Find field with its main button. The three views become plain-text tabs with their counts (All topics, Made for you this week, Has something to read), and groups become headed pieces of paper, as folders are on Home. Each row says the name once, then where it comes from, then an arrow. An empty view shows one quiet sentence only when he opens it.
- **Why:** it reads as the same app as Home, and the list is half as noisy.
- **Files:** new `public/v3/screens/research.js` and `research.css` (copied from `public/v2/screens/research.js`), `public/v3/index.html`, `tests/v3-research.test.mjs`.
- **Size:** one to two days. **Risk:** low. The topic page behind each row keeps version two's look until a later step.

## 10. Looks: a brand sheet in the same hand

- **Now:** `12-looks-1280-light.png` and `12-looks-390-light.png`. Fourteen text styles, headings at 17 and 22, a dashed "New look" box, pills for "Used by", ticks in front of rules that begin "Don't", and three buttons that only say "not built yet".
- **After:** `after-10.html`. Looks as plain-text tabs with their colour dot, "New look" a quiet button at the end of the line. On the left, one paper with the logo on dark and on light and the look's four files, then "Posts to". On the right each part is its own paper with a 14 title: Colour (two columns of swatches, names and codes), Type (the specimens stay in the brand's own faces, since they are the content, like slide drawings), Logo, marks and graphics, Rules Claude follows (split into "Do" and "Do not", no ticks), and Slide templates with the one button that leads on, "Open them in the slide studio". "Used by Carousel, Post, Story and Reel." becomes one quiet sentence.
- **Why:** the brand's own colours and type should be the only decoration on this screen; the app's frame around them should be as plain as everywhere else.
- **Files:** new `public/v3/screens/looks.js` and `looks.css` (copied from `public/v2/screens/looks.js`, 303 lines), `public/v3/index.html`, `tests/v3-looks.test.mjs`.
- **Size:** one day. **Risk:** low. The slide studio itself (Slides) is a larger piece and is left for after these ten.

---

## For the engineer

- Each mock is one file with its styles and fonts inside. Switch to dark by setting `data-theme="dark"` on `<html>`. Phone layouts switch at 850 wide, the same break the frame uses.
- The mock tokens are the approved sample's (`design/2026-11-write/app.css`): band, desk, paper, well, ink, dim, accent, line, edge. In the app use the roles in `public/ui/tokens.css`.
- A version three screen takes its address over by replacing version two's two files in `public/v3/index.html`. Two files may never claim one route.
- After each step: `npm run test:changed`, then `node scripts/review-sideways.mjs --v3`, then before and after pictures of the demo at 1280 and 390, light and dark, for Adrian.
- Left for later, on purpose: the slide studio, the Capture panel, the Library, and the topic page inside Research.
