# 0017: One pen, real colours, and prints

Date: Dec 27, 2026. Status: accepted.

**Context.** Close up, the drawings were clean but plain: thick even outlines, one pale palette, the same floor
everywhere. They read as diagrams, not as illustrations.

**Decision.** Three pen widths with one weight along each edge; cast navy shadows; white cuts on grained paper. Colour
follows a hierarchy (`docs/visual-language.md`): the line on the shell, then the station's own tile, columns and floor,
each read from its article or photo and never guessed over a large surface. Drawings good enough to keep hang in the
Library, made by the app itself from `library/illustrations.json`.

**Consequences.** Two stations rarely look alike, and each difference has a source or says it is a guess. A new
illustration is one line of data and a run of `tools/illustrate.mjs`. Reference photos are linked, never traced.
