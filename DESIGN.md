---
version: alpha
name: SearchfieldSEO Atlas
description: A field atlas for SEO research and editorial planning.
colors:
  primary: "#113d32"
  secondary: "#52645a"
  tertiary: "#99522d"
  neutral: "#f7f5ed"
  paper: "#fffdf6"
  ink: "#182a22"
  rule: "#d9d9cb"
  moss: "#d8e8ad"
  amber: "#f2b167"
typography:
  display:
    fontFamily: Instrument Serif
    fontSize: 4.5rem
    fontWeight: 400
    lineHeight: 1.02
  body:
    fontFamily: Instrument Sans
    fontSize: 1rem
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: Instrument Sans
    fontSize: 0.875rem
    fontWeight: 600
    lineHeight: 1.4
rounded:
  control: 8px
  card: 16px
spacing:
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 48px
components:
  page:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.ink}"
  separator:
    backgroundColor: "{colors.rule}"
  survey-marker:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.ink}"
  primary-action:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
  map-label:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.moss}"
---

## Overview

SearchfieldSEO turns query evidence into an editorial assignment. The homepage pairs a short editorial headline with an emerald glass reading lens on an open book. Keep the image separate from the responsive headline. Each tool has its own address, task heading, and immediately usable controls.

## Colors

Use paper for reading surfaces and forest for primary actions and navigation landmarks. Reserve amber survey markers for selected visual points. Keep changes in position legible through signs and text as well as color.

## Typography

Use the expressive serif for the entry page and major page titles. Use the compact sans for input, search evidence and results. Align numerical columns and keep query names readable on phone screens.

## Layout

Use an asymmetric hero with the emerald reading lens, generous margins and a legible text column. Interior tools use a persistent navigation rail on large screens and a compact accessible menu on phones.

## Components

The current route stays visible in the navigation. Primary actions describe the task, such as Import queries or Run page audit. Keep the tool’s output beside its input on wide screens and immediately below it on narrow screens.
