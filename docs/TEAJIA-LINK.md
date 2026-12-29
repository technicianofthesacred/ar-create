---
title: "How AR Create keeps things from Teajia and offers pieces back"
kg:
  id: ar-create:teajia-link
  type: document
  status: active
  audience: public
  relations:
    depends_on: ["teajia:ar-create-link"]
---

# The Teajia link: AR Create keeps, Teajia shows

Adrian, 16 December 2026: AR Create keeps and shapes everything he shares (his words from Claude threads and voice, photos, films, links); Teajia shows the finished pieces. "This actually needs to connect to AR Create. AR Create's role is to do this and to be interconnected." The Teajia side is written in Teajia's `docs/agents/AR-CREATE-CONTENT-MACHINE.md`.

## His answers that shape it

1. Claude chats may appear on teajia.com as pieces in his name.
2. A piece goes live on its own, but only in his own view. He is the main manager: one place on Teajia to bump a piece up to everyone, or take it back off. Nothing rises by itself.
3. Instagram: hand him the ready post (the Instagram studio's Ready to post and frame PNGs). Posting for him may come later, once he trusts it.

## How it works (pull, never push)

Teajia and every cloud Claude thread cannot reach this Mac, so the Mac asks: when told to, and when Adrian opens the Ideas board (at most once in ten minutes, and nothing while the board is closed).

| Step | Who | Tool |
|---|---|---|
| A thread keeps his words, a photo, a film or a link, with what it is about | Any Claude thread with the Teajia connector | Teajia `keep_this` |
| The Mac asks what waits | `teajia check` | Teajia `list_kept` |
| Each is filed whole into the Library, folder `Kept from Claude/<yyyy-mm>`: words as a note with what it is about at the top, a photo as the photo itself (true bytes), a film or link as a note holding the link | AR Create | Library import |
| Teajia is told, with the Library id and hash, and drops its copy | AR Create | Teajia `mark_kept_taken` (preview, then confirm) |
| A finished piece is offered back; it lands only in his own view | `teajia offer` | Teajia `offer_photograph`, `offer_tea_note`, `create_article_draft` |

**An idea he tells Claude, from any thread or his phone, becomes a card on the Ideas board.** The thread keeps his exact words with `keep_this`, `about.type` `idea`, `about.name` a short title, and `about.id` a hint: the stream, then a slash and what it becomes, joined by `+` (`tea/article+reel`, `art/video`, `art/post`; the words are `article`, `video`, `reel`, `post`; all of it optional). It is filed like any kept words and then added to the board, once, pointing at that note. A photo kept the same way becomes the idea's photo.

Teajia keeps an untaken entry until AR Create has it. An entry AR Create cannot read stays on Teajia; one it fails to file three times is set aside and shown in `teajia kept`.

## Offers

- **His words on a tea**: `{operationId, kind:"note", sourceId, productId, words}`. The words must be found exactly in the source. They land as a new sitting in his own tasting journal for that tea (`offer_tea_note`), private until he shares or stars it there.
- **Photo of a tea**: `{operationId, kind:"photo", sourceId, productId}`. The Library photo goes as its own bytes (never re-graded) to `offer_photograph` with `share:"offered"`. It joins the shop's offered photographs, where Adrian places it, makes it lead, passes or hides it.
- **Article draft**: `{operationId, kind:"article", sourceId, title, subtitle?, blocks:[{type, text}]}`. Every block except a `section_heading` must be found exactly (spaces and curly quotes aside) in the source it names, so only his words leave as his. An assistant's own sentences stay proposals inside AR Create. Blocks are at most 600 characters (Teajia's limit). It lands as a private draft; publishing stays his on Teajia. A reviewed article may include `wisdomClaimUses` with `{block_index, claim_id, rev_used, use_kind: "prose"}` for each public Wisdom claim it cites. Count body blocks from zero. Teajia receives the claim identifiers and revisions with the selected article blocks, while the unselected original stays in the Library. A connector must advertise support before AR Create offers an article with references.
- Both carry `ar_source_id` and `ar_source_hash` when Teajia's tool accepts them, so the piece is traceable to the original. The same `operationId` answers the same record again; a different input under it is refused.

Never send a tea's source or supplier, prices or costs, or other people's private details. Tea photos stay true colour as shot.

## The key

`TEAJIA_MCP_TOKEN`, read at the moment it is needed from the environment, then from Teajia's Infisical project (`c308d284-e9c0-45aa-a45a-4d187ee2e4a8`, dev, `/`). Never written to disk, logged or returned. `teajia setup` prints the one line to store it.

## Commands

```sh
node "$CLI" teajia status          # key present? last check, counts
node "$CLI" teajia check --input '{}'
node "$CLI" teajia kept            # what was kept, where it is in the Library
node "$CLI" teajia offer --input '{"operationId":"<uuid>","kind":"photo","sourceId":"<library id>","productId":"<from search_tea>"}'
node "$CLI" teajia offers
```

Routes: `GET /api/teajia-link`, `/setup`, `/kept`, `/offers`; `POST /api/teajia-link/check`, `/offer`. Nothing is human-only. State lives in `data/teajia-link/` (`state.json`, `kept/`, `offers/`), never the key.

Tests: `tests/teajia-link.test.mjs` (the flow against a fake Teajia and a fake Library) and `tests/teajia-link-http.test.mjs` (the real server, Library, registry and CLI).

## Not built yet

- A screen in AR Create showing what was kept and offered (needs Adrian's plan and visual approval).
- Offering a Tea Table piece or a film for a tea: waits on Teajia's doors for those.
