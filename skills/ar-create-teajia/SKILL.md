---
name: ar-create-teajia
description: Keep what Adrian shared in Claude threads into AR Create's Library, and offer finished pieces (a tea photo, an article draft in his own words) to Teajia, where they land only in his own view. Use when asked to pick up what Claude threads kept, to put something he made onto teajia.com, or to hand him an Instagram post.
---

# AR Create and Teajia

AR Create keeps and shapes; Teajia shows. Full contract: [docs/TEAJIA-LINK.md](../../docs/TEAJIA-LINK.md).

## Keep (from any Claude thread)

In a Claude thread with the Teajia connector, keep with `keep_this`: his exact words (never a summary), a passage of the talk, a photo or film link, with `about` tags (tea, person, space, sit, place, teaware, idea) and where it was said. Keep stories, how a tea tastes to him, how things should feel, photos. Never keep prices, costs, a tea's source or supplier, or other people's private details.

On the Mac, `node "$CLI" teajia check --input '{}'` files everything waiting into the Library under `Kept from Claude/<yyyy-mm>` and tells Teajia. `teajia kept` shows where each landed.

## Offer (from AR Create to Teajia)

1. Find the tea with the Teajia connector (`search_tea`), never by guessing a name.
2. A photo: `teajia offer --input '{"operationId":"<uuid>","kind":"photo","sourceId":"<library id>","productId":"<id>"}'`. It joins the shop's offered photographs; Adrian places it.
3. His words on a tea: `kind:"note"` with `productId` and `words` copied exactly from the source; they land in his own tasting journal there.
4. An article draft: `kind:"article"` with `title` and `blocks`. Each block is copied exactly from the source (his words); cut at his sentences, never reword. A refused block (422) means it is not his words: fix the selection, not the check.
5. Nothing goes public from here. Bumping a piece up to everyone is his, on Teajia.

## Instagram

"Hand me the post": make it in the Instagram studio (skill `ar-create-instagram`), and once he says ready, hand him the frame PNGs and caption. Never post for him.

## Show, don't tell

Report to him with a picture or a live link, in two lines.
