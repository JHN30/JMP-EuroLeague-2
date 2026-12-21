---
name: "JMP EuroLeague"
description: "Season navigation, game results and basketball statistics in two themes."
colors:
  base-100: "oklch(20.5% 0.02 250)"
  base-200: "oklch(15.5% 0.018 250)"
  base-300: "oklch(27% 0.024 250)"
  base-content: "oklch(95% 0.008 250)"
  primary: "oklch(70% 0.22 42)"
  primary-content: "oklch(18% 0.05 42)"
  secondary: "oklch(72% 0.15 210)"
  accent: "oklch(72% 0.16 166)"
  info: "oklch(72% 0.16 230)"
  success: "oklch(68% 0.17 150)"
  warning: "oklch(80% 0.19 78)"
  error: "oklch(66% 0.2 25)"
  rank-leader: "oklch(84% 0.17 88)"
  light-base-100: "oklch(99% 0.006 250)"
  light-base-200: "oklch(96% 0.008 250)"
  light-base-300: "oklch(91% 0.012 250)"
  light-base-content: "oklch(20% 0.02 250)"
  light-primary: "oklch(56% 0.19 42)"
  light-primary-content: "oklch(99% 0.006 250)"
  light-secondary: "oklch(52% 0.12 222)"
  light-accent: "oklch(58% 0.16 174)"
  light-info: "oklch(52% 0.14 230)"
  light-success: "oklch(48% 0.13 150)"
  light-warning: "oklch(55% 0.16 78)"
  light-error: "oklch(50% 0.19 25)"
  light-rank-leader: "oklch(58% 0.15 85)"
typography:
  page-title:
    fontFamily: "Barlow Condensed, Arial Narrow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "0.005em"
  page-title-sm:
    fontFamily: "Barlow Condensed, Arial Narrow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "0.005em"
  panel-title:
    fontFamily: "Barlow Condensed, Arial Narrow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "0.02em"
  stat-value:
    fontFamily: "Barlow Condensed, Arial Narrow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 700
    lineHeight: 1
  body:
    fontFamily: "Inter Variable, Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  subhead:
    fontFamily: "Inter Variable, Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.3
  micro-label:
    fontFamily: "Inter Variable, Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    letterSpacing: "0.06em"
rounded:
  selector: "0.5rem"
  field: "0.375rem"
  box: "0.5rem"
spacing:
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.25rem"
  "6": "1.5rem"
  "8": "2rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-content}"
    rounded: "{rounded.field}"
    height: "2rem"
    padding: "0 0.75rem"
  button-outline:
    textColor: "{colors.base-content}"
    rounded: "{rounded.field}"
    height: "2rem"
    padding: "0 0.75rem"
  button-ghost:
    rounded: "{rounded.field}"
    size: "2rem"
  search-field:
    backgroundColor: "{colors.base-100}"
    rounded: "{rounded.field}"
    height: "2rem"
    padding: "0 0.75rem"
  site-tab-active:
    textColor: "{colors.primary}"
  result-win:
    textColor: "{colors.success}"
  panel:
    backgroundColor: "{colors.base-100}"
    rounded: "{rounded.box}"
    padding: "{spacing.4}"
  match-card:
    backgroundColor: "{colors.base-200}"
    rounded: "{rounded.field}"
    padding: "0.6rem 0.7rem"
---

# Design System: JMP EuroLeague

## Overview

**Creative North Star: "The Season Guide"**

A fan looking up a score should recognize the same teams, season and game when they open a comparison. Keep the route from a result to the box score easy to follow. Give older seasons the same care, using the stages and data available at the time.

Let the task set the tone. On Home and Games, condensed headings and prominent scores make a quick check feel sporty and precise. In advanced statistics, let aligned figures, short labels and quiet dividers carry the comparison. Live hands off to a separate app during games. Broadcast styling belongs there.

**Key Characteristics:**

- Consistent season and round context across views.
- Compact panels with clear score and team hierarchies.
- Quieter tables as the depth of analysis increases.

## Colors

Court Orange draws the eye against cool Navy and Ice surfaces. The frontmatter records dark defaults and their light equivalents with a `light-` prefix. In the app, use the same semantic CSS variables in both themes. The daisyUI themes in `frontend/src/index.css` supply the values.

### Primary

**Court Orange** marks the current site tab, selected actions, eyebrows and winning scores. Pair a filled primary control with its theme's primary content color. A featured match uses an 8% primary tint, a stronger border and a “Top game” label.

### Secondary

**Cyan** and **Emerald** supply the secondary and accent roles. Fixed radial gradients place orange at the upper left, emerald at the upper right and faint cyan below the viewport. The light theme reduces the two upper glows from 24% and 16% to 11% and 10%.

### Neutral

**Navy** anchors the dark canvas and **Ice** the light canvas. Use `base-200` for the page and match insets, `base-100` for panels, `base-300` for dividers and tracks, and `base-content` for text. The shared emphasis scale uses 60% for micro labels, 65% for secondary text and 70% for supporting copy. Existing `.muted` text uses 66%.

### Status

Use success green and error red with W and L, amber for warnings, blue for information and gold for the rank leader. Preserve a neutral dash when the result is unavailable.

## Typography

Self-hosted Barlow Condensed 700 gives scores and titles their narrow proportions. Inter Variable carries names, filters, tables and explanatory text. Tabular figures apply throughout. The scale follows the job of each label or number.

### Hierarchy

- **Page title** grows at 40rem. Keep its tight line height for short titles.
- **Panel title** uses uppercase. A smaller Inter subhead separates groups inside the panel.
- **Stat value** starts at 1.875rem and can step up to 2.25rem or 3rem from 40rem. Match rows keep scores compact at 0.95rem beside 0.85rem team names.
- **Eyebrow and micro label** share uppercase tracking. The eyebrow names the section in orange. The quieter micro label identifies a value.

## Layout

Start at 320px with a single column and 12px page gutters. At 40rem, gutters grow to 20px and the sticky header expands from 3rem to 5.5rem to accommodate navigation. At 64rem, use 32px gutters and pair related dashboard panels in two columns. Some wide views refine their layout at 80rem or 96rem.

The shell allows full-width data views. Use 8px gaps for tiles, 12px between cards, 16–20px within sections and 24px between sections. Home's recent results can split into two columns when the viewport reaches 40rem and the container reaches 34rem.

## Elevation & Depth

Panel fills and fine borders separate most layers. Reserve directional shadows for elements that overlap scrolling content. The sticky header uses a 92% canvas fill and a bottom border.

**Shadow vocabulary**

- A frozen identity column uses `1px 0 0 var(--color-base-300)` to keep its edge visible.
- Sticky shooting filters use `0 4px 12px -6px` with a 25% content tint. The cookie banner casts upward with `0 -4px 16px -8px` at 30%.

Theme colors transition over 180ms. Section entrances fade and rise 14px over 400ms. Respect reduced motion through MotionConfig and the global CSS override, which leaves loading indicators running.

## Shapes

Panels and selectors use 8px corners. Fields, compact actions and inset match cards use 6px corners. A 1px border defines the usual edge. A 2px primary line marks selected site tabs and separates column groups in detailed box scores.

## Components

### Navigation

The sticky season header keeps orientation visible. Phones show the page name and menu. Wider screens show a tab row. Inactive links brighten on hover and the active link retains its orange underline. Within pages, `TabStrip` supports arrow keys, Home and End, skips disabled tabs and can center the active choice in a scrolling strip.

### Buttons and fields

Keep short choices visible together. `ToggleButtons` pairs a filled selection with outline alternatives and exposes `aria-pressed`. On phones these buttons are 44px high. Small buttons and search fields are 32px high with 12px horizontal padding. Ghost squares hold utility icons. Preserve visible focus, accessible names and disabled states. Use `.touch-target` for a 44px minimum on coarse pointers.

### Panels and match cards

Group related data in one `Panel`. Typical padding grows from 16px to 20px, with 12px on compact cards. A match card places round and status above two team rows with aligned scores. Its border turns orange on hover. From 40rem its padding increases to 0.7rem vertically and 0.85rem horizontally.

### Results and tables

`ResultBadge` pairs a letter with an 18% status tint. The neutral dash uses a 10% content tint. Keep team identity visible during horizontal scrolling. On phones the box score's player column contracts from 7.625rem to 2.25rem, retaining the portrait or jersey number. Five-player units stack into labeled rows with accessible headings.

### Loading and errors

`AsyncState` supports compact status messages, spinners and content-shaped skeletons. Keep the surrounding filters and section title visible. Announce errors and offer retry when the view provides it.

## Do's and Don'ts

### Do:

- **Do** keep season, stage and round visible as fans move from scores to analysis.
- **Do** align figures and preserve team identity when the table scrolls.
- **Do** pair status colors with letters, labels or symbols.

### Don't:

- **Don't** split every statistic into a separate card.
- **Don't** turn missing figures into zeroes or imply that every season has the same coverage.
- **Don't** carry broadcast effects into analytical tables or add heavy background blur.
