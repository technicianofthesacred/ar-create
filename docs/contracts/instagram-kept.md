# A Carousel from kept lines, and its pictures

Owner: `runtime/services/instagram-kept.mjs`, on the Instagram studio's plans. The arranging rules are `public/lib/carousel-from-lines.js`; the server and the page use the same file. There is no AI in any of it, and nothing here posts or sends.

**Arranging.** POST `/api/instagram/from-kept` takes `operationId`, `subject`, `title?` and `material:{transcripts:[{sourceId,sourceHash}],photos:[{sourceId,caption?}]}`. To fill a plan that has no story and no slides yet, send its `id`, `expectedRevision` and `expectedHash` instead of `subject`; a plan with either is refused (409). It reads the subject's kept lines (`subject-lines`) and uses only the transcripts they come from, and the first 60 photographs. The plan, one story made of those lines and the Carousel's slides are saved together or not at all. When Adrian sends it, the story is recorded as his choice. When an assistant does, the choice is left to him.

- Words on a slide are exact slices of the transcript, in the order they were said. A kept line takes a slide of its own. One that is longer than a slide holds (200 characters, three pieces) goes over the next, cut between sentences, else at a pause. Nothing is shortened.
- Each photograph is used once: the first on the first slide, the others spread evenly. A slide without one has the layout for words alone.
- The caption is left empty.
- It is refused, with nothing made, when no line is kept, when the kept lines make only one slide, when the transcript is not in use, or when the lines were changed after it was put in use.
- A Carousel holds 20 slides. Kept lines that find no room are not on a slide, and the read below still names them.

**Which lines are on it.** GET `/api/instagram/kept-lines?id=` returns every kept line of the subject with a `state`: `ready` (with its exact `words:[{lineId,text}]`), `changed` (the transcript the plan reads says something else there), or `unused` (its recording's transcript is not in the plan). A line kept later from a transcript the plan reads is `ready` and can be added as a slide.

**The pictures.** POST `/api/instagram/pictures` with `id`, `operationId`, `expectedRevision` and `expectedHash` is Adrian's alone. Every slide is drawn by the studio's own picture maker, at 1080 by 1350, from the same address the page shows. They are written as `01.png`, `02.png` and so on, in slide order, to a new folder under `carousel-pictures` in the app's data: all of them, or none. It is refused while a consent answer is missing (423), when the slides changed since they were read or while they were being drawn (409), and when a photograph on a slide cannot be read. The same `operationId` makes them once. Earlier folders are never touched.

GET the same address returns `saved`: `files`, `count`, `folder`, `at`, whether they are still `here`, and whether they are `current`. A new caption does not make them out of date; a change to the slides or the look does. POST `/api/instagram/pictures/open` shows the folder in the Finder, on the Mac the app runs on, and is Adrian's alone.

**Transcripts this app wrote.** The studio reads a transcript's own labels (the recording's id, the voice, the time) as labels and never as words. Plans made before this keep the lines they were saved with until their material is sent again.

**Captions.** What Adrian types as a caption may hold quotation marks around any words of his. An assistant's caption is still held to what was said. A caption Adrian saves replaces the one he confirmed before.

**Doubtful words he has already read.** The studio marks numbers and names it is unsure of. When the plan's transcript is, byte for byte, the one Adrian read through and put in use himself, those marks are settled: `flagStatus` says `in-transcript`, they are not asked again, and they do not hold the piece. It is worked out on each read and nothing is kept, so a changed transcript, one only an assistant reviewed, or a doubt an assistant added is still `open`.
