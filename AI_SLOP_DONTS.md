# AI slop: never make these (2026-12-19)

The user's rule: these are the tells of a generic AI-made UI ("AI slop"). **Never make them.** When you work on a file and find one, **fix it** in the same piece of work (to `DESIGN_BRAND.md` + `DESIGN_STYLE_REFERENCE.md`) and list what you fixed in the summary. The one kept exception: the animated sign-in screen (`AuthFrame.jsx`, `auth-frame.css`, `Fx.jsx`), which the user chose to keep as it is.

Gathered from published lists of AI-design tells (the anti-AI-slop ban list in Laith0003/ux-skill, the pixelslop pattern catalog, The Fountain Institute's "7 Signs a UI Has Been Vibe Coded", Kosta Canatselis's "Spot the Slop") plus what the user rejected on 2026-12-19.

**Colour**
- Purple, violet or indigo-to-blue gradients anywhere; Tailwind-default indigo/violet as an accent.
- Gradient text on headings or big numbers.
- Gradient bars or stripes on top or along the edge of cards; a different coloured left-edge bar on every card.
- Several bright accents competing at once (electric blue, hot pink, acid green); cyan or neon on near-black.
- Dark mode tinted navy or purple, with glow, aurora or radial bloom behind content.
- Glow shadows on cards or buttons, neon text-shadow, glowing borders (pointer-following or animated).
- Low-contrast text: pale pastel on white, grey text on coloured or dark backgrounds.

**Surfaces and effects**
- Glassmorphism: blurred, see-through panels and cards.
- Decorative blobs, floating shapes, mesh or abstract "tech" backgrounds.
- Drop shadows on cards (`shadow-md/lg/xl` everywhere); fake 3D or skeuomorphic shadows.
- Animated rainbow or conic-gradient borders; glow rings under buttons.
- Outlines on everything: outlined pill tab bars, outlined inputs and outlined secondary buttons on the same screen, borders around every box.
- Cards inside cards inside cards; a card round content that needs no box.

**Type**
- One weight for every level (everything 400 or 500); headings in 700+ bold when the reference says 600.
- Monospace on headings or labels to look "technical" (Geist Mono is for ids and money only).
- ALL-CAPS labels and caps kicker text everywhere; wide letter-spacing on running text.
- Title Case On Every Button And Heading (the console writes sentence case).
- Huge display headings in a working screen (80px belongs on a marketing page, not a list or form).

**Layout**
- Every screen built like a landing page: centred hero, big headline, subhead, two equal buttons.
- Everything centred; three or four identical cards in a row as the default answer.
- Same padding, radius and gap on every element regardless of its role.
- A divider line between every block.
- Modals for work that fits inline; everything shown at once with no order of importance.

**Components and icons**
- Emoji as icons, bullets, nav items or headings, or in copy.
- Mixed icon styles (line, filled, emoji, illustration) on one screen; a big coloured circle behind every icon.
- Every button styled as primary; primary buttons that look different from page to page; inputs that differ (border, underline, filled) across pages.
- Status dots or badges with no defined meaning; coloured pills for plain labels.
- Decorative sparklines, rings or charts that show no real data; chart-library default colours (use the validated palette in `Charts.jsx`).
- Big standalone "hero metric" numbers with a row of tiny stats, added for looks. Real figures are fine in the dashboard's existing cards (`ChartCard`, `BarList`, …); a figure has to answer a question someone asks.
- Hover-only tooltips holding information touch screens can't reach; a floating action button covering content.

**Motion**
- Fade-up-on-scroll on every element; parallax; bounce, elastic or spring easing.
- Things that pulse, spin or bounce forever without meaning a state.
- The same hover zoom on every card; long (500 ms+) animations on routine clicks; `transition: all`; animating width or height.
- Any motion that ignores `prefers-reduced-motion`.

**Words and data**
- Filler words: empower, leverage, unlock, seamless, supercharge, revolutionize, "next-level".
- Vague headings that fit any product; "Welcome to our platform"; a subheading that repeats the heading.
- The same "Get started" / "Learn more" on every button; use the action's own words ("Record payment").
- Placeholder data shipped or shown as real: John Doe, Acme Inc., "10,000+ users", "$99.99", lorem ipsum.
- Only the happy path designed: every list and panel needs its empty, loading (skeleton, not a spinner) and error state.
