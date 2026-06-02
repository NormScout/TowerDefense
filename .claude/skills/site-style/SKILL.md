---
name: site-style
description: Design system and style conventions for timohauser.com. Use when adding pages, sections, or components to the site to keep typography, spacing, color, and interaction patterns consistent with the existing aesthetic (black/white, Barlow, clean minimalism).
---

# timohauser.com — Design System

The site aesthetic is **black/white, Barlow, clean minimalism — let the work speak**. Every new page or section must match this system. When in doubt, strip things out rather than add them.

---

## Core Principles

1. **Two surfaces only:** black (`--black`) and off-white (`--white`). Alternate between them to mark section transitions. Never introduce a third background color.
2. **Type does the work, not decoration.** No shadows, no gradients, no icons (except minimal arrows `→`), no rounded corners, no illustrations. Borders are 1px hairlines.
3. **One accent mechanism:** the inverted contact section at the end. Don't invent new accent colors.
4. **Precision over comprehensiveness.** Empty space is a feature. If a section feels crowded, cut copy — don't shrink type.
5. **The work speaks.** No "Hi, I'm X" language. No marketing fluff. Statements, not taglines.

---

## CSS Variables (always use these — never hardcode colors)

```css
:root {
  --black: #0a0a0a;
  --white: #f5f4f0;            /* warm off-white, NOT #fff */
  --white-dim: rgba(245,244,240,0.6);
  --white-ultra-dim: rgba(245,244,240,0.15);
  --gray-line: rgba(245,244,240,0.12);   /* hairlines on black */
  --black-line: rgba(10,10,10,0.1);      /* hairlines on white */
  --text-dark: #0a0a0a;
  --text-dark-dim: rgba(10,10,10,0.5);
  --text-dark-dimmer: rgba(10,10,10,0.35);
}
```

Any new color needed → add it as a variable, don't inline it.

---

## Typography

- **Font family:** `'Barlow', sans-serif` — the only font. Loaded weights: **400, 600, 700, 800**. Never load 300 or 500.
- **Base:** `16px` / `line-height: 1.6` / `-webkit-font-smoothing: antialiased`
- **Headlines (hero, contact):** `font-weight: 800`, `letter-spacing: -0.02em` to `-0.03em`, `line-height: 1.0` to `1.05`, fluid size via `clamp(42px, 6vw, 76px)` style.
- **Section body / about:** `font-weight: 400`, `line-height: 1.5–1.65`, `letter-spacing: -0.01em`.
- **Labels / nav / CTAs / tags:** `font-size: 12–14px`, `font-weight: 600–700`, `letter-spacing: 0.06em` to `0.12em`, `text-transform: uppercase`. This is the uniform micro-type treatment — use it for every small utility label.
- **Project names:** `font-weight: 700`, `letter-spacing: -0.01em`, fluid `clamp(22px, 3vw, 30px)`.

**Rule of thumb:** big type gets tight/negative letter-spacing and weight 800. Small type gets wide/positive letter-spacing (uppercase) and weight 600–700. Body copy sits in between at 400.

---

## Layout & Spacing

- **Outer padding:** `48px` horizontal on desktop, `24px` on mobile (`@media max-width: 768px`).
- **Section vertical padding:** `80–100px` desktop, `64px` mobile.
- **Nav height:** fixed `64px`, `backdrop-filter: blur(8px)`, black with 92% opacity.
- **Grid/columns:** prefer single-column lists over grids. The work section uses a 3-column grid (`48px 1fr auto`) — number, main content, meta. Mobile collapses to `36px 1fr` and hides meta.
- **Max widths:**
  - Hero headline: `900px`
  - Hero body: `540px`
  - About text: `700px`
  - Project descriptions: `480px`
- **Dividers:** 1px hairlines using `--black-line` or `--gray-line`. Never use box-shadow for separation.

---

## Components

### Section pattern
Every section is full-width (`width: 100%`), with its own background (black or white) and its own vertical padding. Sections stack directly — no wrappers, no max-width on the outer `<section>`.

### Uppercase micro-label
```css
font-size: 13px;
font-weight: 600;
letter-spacing: 0.12em;
text-transform: uppercase;
color: var(--text-dark-dimmer);  /* or white-dim on black */
```
Use for: section labels ("Selected Work"), nav links, project tags, footer meta.

### CTAs (text links with arrow)
Two flavors:
- **Ghost button:** `1px solid rgba(...,0.25)` border, `14px 28px` padding, uppercase, arrow `→` in a `<span>`. Hover: border brightens + `gap` grows from `10px → 16px`.
- **Underlined text link:** no border box, `border-bottom: 1px solid --black-line`, arrow on right, hover grows `gap`. Used for "All projects →", "More about →".

**Never** use filled buttons, rounded corners, or colored backgrounds for CTAs.

### List items (projects)
Hairline top border, `32px 0` padding, hover dims the name (`opacity: 0.6`). Numbered with `01`, `02`, `03` in the left column. Right column holds tags + year, right-aligned. Mobile hides meta column entirely.

### Hero "watermark" number/letters
Huge (`180px`, weight 800) text absolutely positioned top-right of the hero at `rgba(255,255,255,0.04)` — nearly invisible. Hidden on mobile. Use as a subtle page marker, not decoration.

---

## Interactions

- **Transitions:** `0.2s` for hover states (color, border, gap), `0.3s` for nav opacity, `0.7s ease` for scroll-in reveals.
- **Hover language is consistent:**
  - Text links: dim → full opacity
  - CTAs with arrows: gap grows
  - Project rows: name dims to `0.6`
  - Nav underline links: color brightens
- **No hover scale, no translate-Y, no shadows on hover.**
- **Scroll behavior:** `html { scroll-behavior: smooth; }`. Nav opacity fades slightly (`0.88`) once scrolled past `40px`.

### Fade-up reveal (standard scroll-in)
```css
.fade-up {
  opacity: 0;
  transform: translateY(24px);
  transition: opacity 0.7s ease, transform 0.7s ease;
}
.fade-up.visible { opacity: 1; transform: translateY(0); }
```
Paired with an `IntersectionObserver` (threshold `0.12`) that adds `.visible` once. Stagger siblings with inline `style="transition-delay: 0.05s"` increments of `0.05–0.15s`.

**Every major element on a new section should use `fade-up`** for consistency.

---

## Responsive Rules

Single breakpoint: `@media (max-width: 768px)`. On mobile:
- Halve outer padding (`48px → 24px`)
- Halve section vertical padding (`100px → 64px`)
- Hide decorative elements (hero watermark, project meta column)
- Collapse multi-column grids to single column
- Flex rows become column-stacked with `gap: 20px`
- Nav stays fixed but collapses links if needed (not yet implemented — when adding, use a minimal hamburger, no dropdown animation tricks)

---

## Copy Voice

- **Statements, not taglines.** "Building AI products that work like they're supposed to." — not "I make cool things!"
- **No first-person announcements.** Skip "Hi, I'm Timo." Open with the work.
- **Specificity over adjectives.** "Full-cycle electronic development — from concept to finished hardware" beats "high-quality hardware solutions."
- **Short.** Body copy caps at ~3 lines. If it needs more, it belongs on a case study page.
- **Honest.** No "passionate about," no "innovative," no "cutting-edge."

---

## What to AVOID

- Emojis anywhere in the UI
- Icon libraries (Font Awesome, Lucide, etc.) — only the arrow character `→`
- Colored accents (blue links, green success states, etc.)
- Drop shadows, glows, neumorphism
- Rounded corners (`border-radius > 0`)
- Gradients
- Stock photography or decorative illustrations
- Filled primary/secondary buttons
- Pure white `#fff` — always use `--white` (`#f5f4f0`)
- Pure black `#000` — always use `--black` (`#0a0a0a`)
- Multiple font families
- Placeholder "Lorem ipsum" or "your@email.com" that escapes into commits

---

## When Adding a New Page or Section

1. **Start from an existing section** in `index.html` and copy its structure. Don't invent new layout primitives.
2. **Decide the surface first:** black or white? Alternate from the previous section.
3. **Use the `fade-up` reveal pattern** on every primary element.
4. **Match the type scale** — pick from headline (800 / negative tracking), body (400), or micro-label (600–700 / uppercase / positive tracking). Nothing in between.
5. **Outer padding always `48px` / `24px`** — no exceptions.
6. **Test at 768px** to confirm mobile collapse works before shipping.
7. **Read the copy out loud.** If it sounds like marketing, cut it.
