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

The binding source for this system is [design/2026-11-write/NOTES.md](design/2026-11-write/NOTES.md) (the third pass and Adrian's rules of 12 November 2026), with the tokens in [public/ui/tokens.css](public/ui/tokens.css) and the ten UI steps of December 2026 (`/mnt/project-files/ui-ten/STEPS.md`, branch `claude/ui-ux-ten`). This file summarises them for design tools; it does not override them.

## Overview

A writing desk. The band (both bars) sits above a desk; on the desk lie pieces of paper with hairline edges, 8 apart. His page is a sheet. Calm, warm stone neutrals, one brown accent, no decoration but the content. One thing at a time: a screen leads with what needs him, then what he is working on, then everything else in a quiet line.

## Colors

Four surfaces only: band, desk, paper, and a well set into paper. Three text tones: main, quiet, and the accent. The accent is kept for what needs him (a status he must act on, the border of the item asking him now, the Needs you dot). Red struck through only for words that would go; a green wash only for words that would come. Neither appears anywhere else.

## Typography

Two faces. Plus Jakarta Sans for everything the app says, at 14 (ordinary) and 13 (quiet details), weights 400 and 600 only. Lora only for his words and spoken words: the page (18), titles (32 in Read and Check, 28 on a phone; 22 in Write), the subject's name (22), column quotes (15).

## Layout

Centred single columns for Home, the subject page, Needs you and Research. Write keeps its sources and margin columns beside the page; Read is the page alone on a measure of about 660. Phone layouts switch at 850. Nothing scrolls sideways at any width.

## Elevation & Depth

Flat. No blur, no shadows on paper; delineation comes from hairline edges and the band's solid colour. A sheet dims the page behind it without blurring it.

## Shapes

Corners 6 for controls and 8 for surfaces. Only dots and the quote ring are round. Never a pill.

## Components

Three button kinds at 32 tall: main (filled ink, one per item), ordinary (quiet grey fill), quiet (text only). Icon buttons are the quiet kind. On a phone the bottom bar uses the quiet kind at 44. Navigation is plain text with a line under the place he is. Items on paper hold at most two groups and one hairline: what it is, the words, and the actions under the hairline.

## Do's and Don'ts

- Do say what a button does in his language ("Put it in my text", "Check it").
- Do give every panel an empty state with the one real next step.
- Don't move anything on hover or focus; change colour or outline only.
- Don't let a bar change its number of lines; a status has one place and shortens rather than wraps.
- Don't put anything inside his prose but his words.
- Don't float a layer over what he is reading.
- Don't show system words, ids or "not built yet" buttons; a screen offers a real way to where a thing can be done, or says nothing.
- Don't use em dashes.
