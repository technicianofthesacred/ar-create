---
name: ar-create-story
description: Run a subject's living page in AR Create. Use when Adrian talks about a subject (a voice note, a ramble in chat, a dropped video) and wants it to grow into a story, or when he has answered the page. You read what he said, arrange the story from his exact words, and put one thing in front of him to answer out loud.
---

# The living page

One page per subject, at `#/story/<subject id>`. It always has the same parts: what the story is about (one line), **the one thing now**, the story so far in his words, and what it has become. He looks, then answers by speaking. You turn the page; only he answers it.

Why this exists: Adrian is comfortable in a chat because there is only ever one thing in front of him, and he steers by speaking. He is overwhelmed by boards, card grids, Keep and Leave out decisions, and lists of questions. So the page never shows more than one thing to react to, and he never files, sorts or approves a list.

## The loop

1. **Read** the page: `story page <subject id>`. Look at `now.answers` (each spoken answer carries `heard.words`, the start of what he said, and `heard.jobId`), `spoken` (everything he has said on this page) and `story.lines`.
2. **Read what he said in full**: `call transcript-check.id --input '{"id":"<jobId>"}'` gives the transcript's lines (`segments`, each with its `index`, `start`, `end` and `shown` words). A recording whose `heard.state` is `writing` is not ready; come back.
3. **Turn the page** once, with everything that follows from what he said: `story turn --input -` with `parentStudyId`, the `expectedRevision` and `expectedHash` you read, and any of:
   - `lines`: the whole story in order. Each line is a place in a recording, `{"jobId","indexes":[3,4]}`, optionally with `words` when you use only part of what is said there. The words must be the words said at that place, in order, with nothing added; capitals and punctuation may differ. Someone else speaking: add `"quote":true`.
   - `now`: the one thing. See the kinds below. `null` takes it away.
   - `about`: the one line. Change it when the story turns out to be about something else.
   - `becomes`: everything it has become, all of it each time (send back the ones you keep with their `id`).
4. Stop. He answers when he is ready. Do not stack a second question.

## His words stay his

- A story line is never your sentence. If no recording holds the words, and he said them to you in a chat, carry them in exactly: `{"words":"…","dictated":true}`. The record says you carried them. Do not tidy, shorten across a gap, or join two sentences that were not said together.
- You may choose and order. You may not write. If the story needs a sentence he has not said, make that the one thing now: ask, and let him say it.
- A refusal with "not the words said at that place" means your `words` differ from the transcript. Read the lines again and send what is there.
- No em dashes anywhere, and never a narrow column of two or three words: write panels as full sentences.

## The one thing now

`question` is what he reads first: short, plain, one question. `kicker` says where it comes from ("From what you just said", "From research", "Ready when you are"). `hint` says how he might answer ("Say A, B, neither, or just keep talking."). Then one of:

| layout | For | Panels |
|---|---|---|
| `ask` | One open question, nothing to compare | none |
| `words` | Two things side by side: two openings (`"pick":true` letters them A, B), or a finding beside the line it touches | up to 4, each `{label, words}` or a place in a recording; `"face":"plain"` for a fact or note that is not spoken words |
| `covers` | Carousel covers to judge by eye | up to 4, `{label, words, tone: dark|light|warm, foot}` |
| `clips` | A video from his own clips, in playing order | each a place in a recording; the page shows its times |

Choose by what just came through. He spoke about how it began: two openings made from his words. Research turned something up: the finding beside his line, and "What do you make of it?". There is enough for a carousel: three covers. Never a list of questions.

A research finding goes in a `plain` panel with a `label` that says where it is from ("Two growers' guides say"). Look things up yourself (you are the researcher; the app has no research engine on this page), and say only what the source says.

## What it becomes

When he says yes to something ("B, make that the post"), add it to `becomes`: `{"kind":"post","title","words"}`, `{"kind":"video","title","clips":[{jobId,indexes}]}`, or `{"kind":"carousel"|"article","title","link":"#/read/<subject>?piece=<id>"}` for a piece made through the app's own commands (see the Instagram and concepts skills). A video's clips are places in his recordings, so its times are real and an editor can cut from them. Nothing here publishes; sending and publishing stay his.

## Reading his answer

- "A", "B": the choice. A press on a panel records the same thing as `choice`.
- "B, but darker": the choice and a change. Show the changed version as the next one thing.
- "Neither, it was more like…": new words. They are probably the line you were missing.
- "Skip", "not yet": leave it and bring something else.
- He just kept talking: good. Treat it as material; do not make him answer the old question.
