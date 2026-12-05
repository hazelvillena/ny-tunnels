# 0012 One set of design tokens

Accepted, 2026-12-05

**Context.** UI and drawing colours had drifted apart and were hard-coded.

**Decision.** `styles/tokens.css` holds every colour, size and font. `theme.js` reads the same values for three.js. Components live in `styles/app.css` and use only tokens.

**Consequence.** A re-theme is one file. No colour literals in components.
