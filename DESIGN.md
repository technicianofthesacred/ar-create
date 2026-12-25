---
name: AR Create, version three
description: A quiet paper-and-desk workshop for one author. Two faces, two interface sizes, one accent kept for what needs him.
colors:
  desk: "#efede6"
  paper: "#fffefb"
  rail: "#f7f5ef"
  ink: "#2d302a"
  quiet: "#5e6257"
  faint: "#a39e8e"
  hairline: "#e2e0d8"
  edge: "#cfcdc3"
  accent: "#7a5a30"
  chosen: "#e9e4d7"
  words-go: "#a23b2a"
  words-come: "#e2ead9"
  desk-dark: "#141310"
  paper-dark: "#1d1b16"
  ink-dark: "#e7e1d3"
  quiet-dark: "#a39e8e"
  accent-dark: "#c9a874"
typography:
  ui-title:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 600
  ui-text:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 400
  ui-detail:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 400
  words-title:
    fontFamily: Lora
    fontSize: 32px
  words-subject:
    fontFamily: Lora
    fontSize: 22px
  words-page:
    fontFamily: Lora
    fontSize: 18px
  words-column:
    fontFamily: Lora
    fontSize: 15px
rounded:
  control: 6px
  surface: 8px
spacing:
  s1: 4px
  s2: 8px
  s3: 12px
  s4: 16px
  s5: 24px
  s6: 32px
  s7: 48px
components:
  button-main:
    height: 32px
    rounded: 6px
    backgroundColor: ink
    textColor: paper
  button-ordinary:
    height: 32px
    rounded: 6px
  button-quiet:
    height: 32px
    rounded: 6px
---

# Design

<!-- impeccable:design-map -->
Name: AR Create, version three
Colors: desk #efede6, paper #fffefb, rail #f7f5ef, ink #2d302a, quiet #5e6257, faint #a39e8e, hairline #e2e0d8, edge #cfcdc3, accent #7a5a30, chosen #e9e4d7, words-go #a23b2a, words-come #e2ead9, desk-dark #141310, paper-dark #1d1b16 (+3 more in the frontmatter)
Fonts: Plus Jakarta Sans (ui-title, ui-text, ui-detail); Lora (words-title, words-subject, words-page, words-column)
Type sizes: ui-title 14px, ui-text 14px, ui-detail 13px, words-title 32px, words-subject 22px, words-page 18px, words-column 15px
Spacing: s1 4px, s2 8px, s3 12px, s4 16px, s5 24px, s6 32px, s7 48px
Radius: control 6px, surface 8px
Don't:
- Don't move anything on hover or focus; change colour or outline only.
- Don't let a bar change its number of lines; a status has one place and shortens rather than wraps.
- Don't put anything inside his prose but his words.
- Don't float a layer over what he is reading.
- Don't show system words, ids or "not built yet" buttons; a screen offers a real way to where a thing can be done, or says nothing.
- Don't use em dashes.
Do:
- Do say what a button does in his language ("Put it in my text", "Check it").
- Do give every panel an empty state with the one real next step.
Map: design/2026-11-write/NOTES.md
Map: public/ui/tokens.css
Full: .impeccable/design-full.md (read a section when you need its detail)
