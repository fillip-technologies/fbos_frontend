# FBOS design: brand and rules (2026-12-19)

Read this first for any UI design work: a new page or component, a restyle, a layout, colours, type or spacing. The design files are all you need:

1. **`DESIGN_BRAND.md`** (this file): the brand, which rules win, how to apply the reference.
2. **`DESIGN_STYLE_REFERENCE.md`**: the look to build to (flat, white, quiet).
3. **`AI_SLOP_DONTS.md`**: AI-slop patterns never to make, and to fix when found.
4. **The `frontend-design` skill** (`.agents/skills/frontend-design/SKILL.md`).

Then design.

## Which rule wins

When they disagree: **brand colours first** (this file, the user's decision 2026-12-19), then `DESIGN_STYLE_REFERENCE.md` (radii, shadows, surfaces, spacing, type sizes and weights), then the `frontend-design` skill for the rest. Nothing in `AI_SLOP_DONTS.md` is ever made, whatever another file says.

## Brand colours (they come first)

The console uses the Fillip Technologies brand from the company website (`fillip-technologies-v2`, `src/app/globals.css`). Tokens live at the top of `clientadmin/src/app/styles.css` (`--brand`, `--sky`, `--night`, ...):

| Role | Value |
|------|-------|
| Primary: links and the main actions | `#0242a2` (`--brand`) |
| Accent | `#38bdf8` (`--sky`) |
| Enterprise navy: sidebar, top bar, sign-in panel | `#081C2E` (`--night`) |
| Text / secondary text | `#0f172a` / `#64748b` |
| Surfaces | `#f8fafc` / white |
| Borders | `#e2e8f0` |
| Focus ring | `#0f6fff` |
| Gradient | primary → accent |

- Wherever the style reference names its own colour, use the brand's: brand blue in place of `#0066cc` / `#0071e3`, brand slate in place of `#1d1d1f` / `#707070`. **Never change the brand tokens to the reference's values.**
- The primary → accent gradient stays only where it already is (the logo, the sign-in screen). It is not used as new decoration (see `AI_SLOP_DONTS.md`).
- Chart colours stay the validated data palette in `Charts.jsx` (not the brand blue, which is too dark for a series colour).

## Type and logos

- Geist for text and headings, Geist Mono for ids and money only, self-hosted via `@fontsource-variable/geist` and `geist-mono`. Geist stands in for the reference's SF Pro (Apple's font, not shipped here). Headings take the reference's weight: semibold 600, tight tracking, never 700+.
- Logos in `src/assets/brand/`: `fillip-mark.png` (the F mark: sidebar / top bar, and `public/favicon.png`), `fillip-logo.png` (colour, for light backgrounds), `fillip-logo-white.png` (sign-in panel), `fillip-logo-name.png` (colour logo without the tagline).

## How to apply the style reference

- Take from it a quiet, flat, gallery-like look: white and light-grey surfaces separate sections (no cast shadows; at most 1px hairlines), one blue (the brand's) kept for links and the few main actions, generous spacing on a 4px grid, one corner radius everywhere (`--r`, 10px: cards, dialogs, buttons, fields, chips; only circles, switches and bars are fully round), semibold headings with tight tracking.
- Its Don'ts apply everywhere: no gradients, no glows, no shadows on cards, no outlined-everything, no coloured status pills for plain labels.
- Adapt it to a working console, not a product launch page: hero sizes (80px), product photography and carousels are for marketing pages; dense tables, forms and dashboards keep compact sizes (body 14–17px) with the same colours, radii and restraint.

## Bring what you touch up to it

- Every component you come across during design work (shared components in `shared/components/`, the page's own parts, buttons, cards, tables, inputs, tabs, badges, dialogs) is restyled to these rules in the same piece of work, not left in the old style.
- Any AI-slop pattern found in a file you work on is fixed in the same piece of work (`AI_SLOP_DONTS.md`).
- A change to a shared component reaches every page that uses it: check those pages still look right, and list them, and the slop you fixed, in the summary.
