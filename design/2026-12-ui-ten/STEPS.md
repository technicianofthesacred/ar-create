# Ten steps for how AR Create looks and feels

Written for Adrian. Each step has a picture of the screen as it would be ("after"), to set beside the screen as it is today ("now"). The pictures use the demo's invented subjects. Every step stays inside the approved system (two faces, sizes 13 and 14, three text tones, one accent, corners 6 and 8, three button kinds at 32, plain-text navigation, four surfaces). Where a step stretches the system, it says so.

## What the review found

- **The subject page is rebuilt, and well.** Another team has made it one column: What you have, What it will be, the one thing that needs him, and the rest in a line. The left list, the nine open cards and "Not on this page yet" are gone. My earlier steps 1, 2 and 3 are therefore withdrawn, and three new ones take their place.
- **What opens from the subject page is still the older look.** A step opened from it (Photographs, Name the dish, Your yes) sits bare on the desk with other wording than the page ("Upload photos", "Drop photos here", "0 selected · 0 in this piece") and says "No photos added yet" on a subject that has four. "The slides" opens a page that holds one button.
- **Every sheet is the older look.** Capture, Add a form, a note and the photographs open in a sheet with a blurred page behind it, a shadow, round 16 corners, a 17 title, grey tiles 80 tall, and accent-coloured text ("Needs: nothing to start") on things that do not need him. The blur was removed from the system in the third pass.
- **The slide studio is the older look, and talks about the workshop.** Green "Swipe" six times, ticks, a grey "This is a read only view..." box, "no photo matched" printed on his slide, and, opened without a Carousel, only "Name the plan by its id."
- **Small things on the new subject page.** "The facts and publishing are done in Advanced" reads as "finished". Every row repeats "Ready" under a head that says "All 4 ready". Two forms take three rows and the words "Show" and "Its steps are shown here." On a phone the empty state says "Drop your files here".
- **Read and Check do not look like the page he wrote.** Write shows his words in Lora on a sheet. Read and Check show the same words in the interface face, pushed to the left.
- **The phone has real breaks.** On Home the top bar is cut off mid-word ("Version two Ac"). On Write the piece bar reads "Back to The fi... Read only Try again Put back". The Home list tabs run past the edge.
- **Needs you is the quietest thing on Home.** The questions are grey chips that cut the question short ("May the guesthouse be n...").
- **Measured before, still true outside the subject page:** Looks uses 14 text styles; Research has a 22 heading, 12 for most of its text, and weight 500. Home uses 4.
- **A note on the pictures.** The supplied subject pictures in /tmp/shots2 (03 to 07 and 15) were taken as an assistant, and an assistant is not shown the "Needs you" card. The pictures named `now-01-...` show the page as Adrian sees it.

Build order runs from the screen he is on most to the ones he visits least. Each step ships alone. Steps 1 to 3 add to the other team's page and change none of its structure.

---

## 1. The subject page: last touches, and a step opened from it

- **Now:** `/tmp/shots2/now-01-subject-1280-light.png` (also `-1280-dark`, `-390-light`), the empty subject `now-01-subject-empty-...`, and a step opened, `now-01-step-photographs-...`.
- **After:** `after-01.html` (the page), `after-01.html#step` (a step opened), `after-01.html#empty` (nothing added yet). The structure is the other team's and stays: one column, What you have, What it will be, the one thing that needs him, the rest in a line. Six small things change.
  1. **Rows say what they are, once.** "All 4 ready" stays at the head; a row says "Note" or "Transcript" and names its state only when it is not ready.
  2. **Article and Carousel are plain-text tabs inside What it will be,** with the line under the one shown, as everywhere else in the app. This replaces three rows ("Two pieces.", "Its steps are shown here.", "Show") and lifts the card that needs him about 130 pixels, so it is on the first screen.
  3. **The last two lines become two labelled lines of quiet buttons:** "Then: Name the dish, Check, Your yes" and "In Advanced: The transcript, The facts, Publishing". "Are done in Advanced" goes, because "done" reads as finished. On a phone each is 44 tall for the thumb, in place of underlined words in a sentence set at double line height.
  4. **Nothing added yet is one line of buttons,** not a dashed box 220 tall, and on a phone it no longer says "Drop your files here".
  5. **A step opened from the page is the same paper as the card it came from:** the way back is the subject's name with an arrow, then one piece of paper with the step's name, one sentence, its tool, and its buttons under a hairline. Photographs begins with the photographs he already has, and its buttons use the page's words ("Add photographs", "Choose from the Library", "Place them in the Article").
  6. **A step that only links goes straight there.** "The slides" opens the slides, not a page with one button and "In Advanced: Open."
- **Why:** the page itself is calm now, so what is left is where it still breaks its own promise: a second look when a step opens, a sentence that sounds like a finished job, and the next thing sitting just under the fold.
- **Stretches the system:** the subject's name is drawn in Lora at 22, as his title is in Write, so the same name looks the same on both pages. If he prefers the interface face it has today, nothing else changes.
- **Touches the other team's card:** item 2 only. If they say no, the other five stand alone.
- **Screens:** every subject and story page and every step opened from it, all widths, both themes.
- **Files:** `public/v3/screens/subject-intake.js` and `subject-intake.css` (rows, tabs, the two lines, the empty state, the opened step's frame), `public/v3/screens/subject-steps.js` (the names in the two lines), wording in the step tools inside `public/v2/screens/subject.js`, `tests/v3-subject-steps.test.mjs`, `tests/v3-subject-intake.test.mjs`.
- **Size:** one to two days. **Risk:** low for 1 to 4 and 6. Item 5 is medium: the photographs tool is version two's, and it must be confirmed that it can list the subject's own photographs; if it cannot, the sentence says where they are and the look still applies.

## 2. Capture and every sheet: one kind of sheet

- **Now:** `/tmp/shots2/now-02-capture-1280-light.png`, `now-02-add-a-form-...`, `now-02-note-...`, `now-02-photographs-...` (each also `-1280-dark` and `-390-light`).
- **After:** `after-02.html` (Capture), `after-02.html#form` (Add a form), `#note` (a note opened), `#photos` (the photographs). One sheet for the whole app: paper with a hairline edge and 8 corners, the page behind dimmed and sharp (no blur, no shadow), a 14 title with Close, and at most one hairline group under it. On a phone it rises from the bottom at full width.
  - **Capture** is four rows, each an icon, a name and one quiet line that says what happens ("Speak. Say it. It is written out for you."). Where it goes is one quiet line at the foot.
  - **Add a form** is four rows with one ordinary button each, "Add". A form he already has says "You have this". "Needs: nothing to start" in the accent colour becomes "Ready to start" in the quiet tone, because the accent is kept for what needs him.
  - **A note** opens as his words in Lora on the sheet, with what it is ("Transcript") beside the title.
  - **Photographs** open as a grid with their names, not one column 320 wide.
- **Why:** Capture is on every screen and pressed many times a day, and these four sheets are the last place the blur, the shadow and the big tiles survive. One shared sheet also means any other sheet in the app takes the same look.
- **To decide:** Speak is filled dark today. Here the four rows are equal. If he wants Speak to lead, it alone keeps the filled look.
- **Screens:** every screen (Capture), the subject page (the other three), all widths, both themes.
- **Files:** the sheet in `public/v2/shell/shell.css` (near line 120, `dialog.v2-sheet`) restyled for version three in `public/v3/shell/frame.css`, `public/v2/shell/capture.js` and `capture.css`, the form list and the opened note and photographs in `public/v3/screens/subject-intake.js` and `.css`, `tests/v3-shell.test.mjs`.
- **Size:** one day. **Risk:** low. The sheet is shared, so restyle it under version three's frame only and leave version two as it is.

## 3. The slide studio: a Carousel in the same hand as Write

- **Now:** `/tmp/shots2/now-03-slides-1280-light.png` (also `-1280-dark`, `-390-light`), and opened without a Carousel, `now-03-slides-empty-...`.
- **After:** `after-03.html`, and `after-03.html#empty`. The bar is Write's bar: the subject's name with an arrow, Article and Carousel as tabs, "6 slides" in the status place, and one quiet button, "Change it in Advanced". The slide stands on the desk with nothing printed on it that is not his ("no photo matched" goes; the column says "No photograph on this slide"). The slides down the left keep their place; the one he is on has a plain dark outline, not the accent. The column beside the slide is four pieces of paper: this slide's words in Lora with its layout, Scroll test with its one piece of advice, This slide with its three checks as plain sentences, and Every slide as a numbered list. On a phone the slide comes first, then the row of slides, then the papers.
- **Wording:**
  - "Carousel · 6 slides · read only" and the grey box "This is a read only view. Changing this Carousel... Use Open in Advanced at the top; it lands on this Carousel." become the one button "Change it in Advanced".
  - Green "Swipe" before every line and the green ticks go; the sentences stay.
  - "Cover 3 of 3 countable checks" becomes "3 of 3 checks pass".
  - "About this Carousel. The words are kept in this Carousel itself." is removed.
  - Without a Carousel, "Name the plan by its id." becomes "No Carousel is open. Open a Carousel from its subject to see its slides." with "Back to Home".
- **Why:** a Carousel is one of his two main forms, and its screen is the one place left where the piece changes character when he steps from the subject page into it. The slide's own type and colours are the content and stay; the frame around them becomes as plain as Write.
- **Not in this step:** writing on the slides and saving pictures of them belong to the workflow plan. This step changes how the read-only studio looks and what it says.
- **Screens:** Slides, all widths, both themes.
- **Files:** new `public/v3/screens/slides.js` and `slides.css` (copied from `public/v2/screens/slides.js`), taking the route over in `public/v3/index.html`, the bar from `v2.shared.write` in `public/v3/screens/write.js`, `tests/v3-slides.test.mjs`, `public/v3/README.md`.
- **Size:** two days. **Risk:** medium. The slide drawings must not change by a pixel; only the frame and the column do.

## 4. The two bars: one clean line, on the phone too

- **Now:** `08-write-1280-light.png` and `08-write-390-light.png`, `01-home-390-light.png`. On a computer the piece bar says "Leave focus" and "Back to The first cup" side by side, and its tools are four unnamed icons. On a phone the top bar is cut off at the right edge, and the piece bar squeezes "Back to The fi..." against three status words.
- **After:** `after-04.html` (look at 1280 and at 390). The way back is the subject's name with an arrow ("The first cup"), as in the approved sample. Write's two dashed "Not built yet" boxes (playing a recording beside the page, and the list of parts still to write) are removed; the sources column simply lists his sources. The tools carry their names: Undo, Versions, Sources, Focus. The status has one fixed place on the right. Subjects on the desk with no cover picture show their name only, no grey square. On a phone the top bar holds three things that always fit: the mark, a Find field, and the theme switch. Needs you and Capture are already in the bottom bar, so they leave the top; "Version two" and "Advanced" stay on the computer bar only. The piece bar keeps its two fixed lines: the way back with the status, then Article with Write, Read, Check.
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
- **After:** `after-09.html`. A centred column like the subject page. The title and one quiet line, "New topic" as an ordinary button, one wide Find field with its main button; the sentence "Answers in sentences are not built yet: they need an AI provider..." is removed, and the field itself says "Find exact words in everything you have gathered". The three views become plain-text tabs with their counts (All topics, Made for you this week, Has something to read), and groups become headed pieces of paper, as folders are on Home. Each row says the name once, then where it comes from, then an arrow. An empty view shows one quiet sentence only when he opens it.
- **Why:** it reads as the same app as Home, and the list is half as noisy.
- **Files:** new `public/v3/screens/research.js` and `research.css` (copied from `public/v2/screens/research.js`), `public/v3/index.html`, `tests/v3-research.test.mjs`.
- **Size:** one to two days. **Risk:** low. The topic page behind each row keeps version two's look until a later step.

## 10. Looks: a brand sheet in the same hand

- **Now:** `12-looks-1280-light.png` and `12-looks-390-light.png`. Fourteen text styles, headings at 17 and 22, a dashed "New look" box, pills for "Used by", ticks in front of rules that begin "Don't", and three buttons that only say "not built yet".
- **After:** `after-10.html`. Looks as plain-text tabs with their colour dot, "New look" a quiet button at the end of the line. On the left, one paper with the logo on dark and on light and the look's four files, then "Posts to". On the right each part is its own paper with a 14 title: Colour (two columns of swatches, names and codes), Type (the specimens stay in the brand's own faces, since they are the content, like slide drawings), Logo, marks and graphics, Rules Claude follows (split into "Do" and "Do not", no ticks), and Slide templates with the one button that leads on, "Open them in the slide studio". "Used by Carousel, Post, Story and Reel." becomes one quiet sentence. The buttons "Change it by talking", "Open the folder" and "Tell it more" only answer "not built yet" when pressed, so they are removed until they do something.
- **Why:** the brand's own colours and type should be the only decoration on this screen; the app's frame around them should be as plain as everywhere else.
- **Files:** new `public/v3/screens/looks.js` and `looks.css` (copied from `public/v2/screens/looks.js`, 303 lines), `public/v3/index.html`, `tests/v3-looks.test.mjs`.
- **Size:** one day. **Risk:** low. The slide studio it leads to is step 3.

---

## For the engineer

- Each mock is one file with its styles and fonts inside. Switch to dark by setting `data-theme="dark"` on `<html>`. Phone layouts switch at 850 wide, the same break the frame uses.
- The mock tokens are the approved sample's (`design/2026-11-write/app.css`): band, desk, paper, well, ink, dim, accent, line, edge. In the app use the roles in `public/ui/tokens.css`.
- A version three screen takes its address over by replacing version two's two files in `public/v3/index.html`. Two files may never claim one route.
- After each step: `npm run test:changed`, then `node scripts/review-sideways.mjs --v3`, then before and after pictures of the demo at 1280 and 390, light and dark, for Adrian.
- Mocks 1 to 3 hold more than one state, chosen by the address: `after-01.html#step`, `#empty`; `after-02.html#form`, `#note`, `#photos`; `after-03.html#empty`.
- To see the subject page as Adrian does while keeping your own name on every request, the pictures were taken with the page's "is this a person" answer forced to yes in the browser only. Opened plainly as an assistant, the "Needs you" card is not drawn.
- The rule behind every wording change: if something cannot be done on a screen, the screen offers a real button to where it can be done, or says nothing.
- Left for later, on purpose: the Library (it is still the Advanced workspace), the topic page inside Research, and the tools inside the other opened steps (Name the dish, Your yes) beyond their frame.
