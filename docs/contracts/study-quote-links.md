# Exact native text quote links

POST `/api/study-draft/quote-link` accepts the exact native `bindingId`, `parentStudyId`, saved `expected` revision, a fresh UUID `operationId`, `paragraph:{id,blockHash,from,to,text}`, and `source:{id,hash,from,to,quote}`. Ranges use UTF-16 offsets and cannot divide a surrogate pair. The paragraph text and source quote must be identical. Creation requires an actor, never changes manuscript/source bytes, and writes an exclusive traceability receipt. Exact operation replay is allowed; changed input or another actor cannot reuse it.

The source authority is the existing draft owner's verified immutable capture, including its identity and copied hash. A mutable external original is not silently substituted. Only source/transcript roles qualify. Unknown source IDs, ambiguous captures, changed bytes, out-of-bounds ranges, mismatched quoted words and stale manuscript revisions refuse with 409. Nothing is implied about timing, except as below.

GET the same endpoint with exact native scope returns `links`, each with `active` and an inactive `reason`. Any full saved revision change conservatively makes existing receipts inactive, even when another paragraph changed. No range is moved or inferred. GET `/api/study-draft/quote-link/source` with scope and `id` revalidates both ends and returns the captured passage as `before`, `quote`, `after`, plus exact source ID/hash/range/title. It refuses stale links rather than opening a guessed passage. Read-only lookup never saves words.

Endpoints are available in capabilities as `study-draft.quote-link.get`, `study-draft.quote-link.post`, `study-draft.quote-link.source`. The Write surface must additionally hide marks immediately when its local unsaved paragraph diverges. Persisting traceability establishes a byte-exact quotation, not factual truth, editorial acceptance, or source consent.

## Lines of a recording

A transcript's own file carries the recording's id and the line's number before every line. `GET /api/study-draft/quote-link/places` with the exact native scope returns `recordings`, one for each transcript in use for the draft: its capture's `id`, `hash` and `title`, its `jobId`, and `lines`, each with `index`, `start`, `end`, `from`, `to` and the exact `quote`. It is read only, and it lists nothing for a source that is not a transcript.

When a new receipt's quote lies inside one of those lines, the receipt also holds `moment:{jobId,index,start,end}`, read from the checked bytes and never sent by the caller. The link in a read then carries the same `moment`. Receipts made before this have none and are unchanged, on disk and in every answer. `active` means what it always did: a later save still makes it false. A screen may go on playing a moment while the exact words still stand in the page; it may not open the source passage, or say that Check has seen it, from an inactive receipt. A receipt whose words are no longer in the page marks nothing.
