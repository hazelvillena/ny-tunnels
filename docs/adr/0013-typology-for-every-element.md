# 0013 Every drawn element is a type

Accepted, 2026-12-07

**Context.** Parts were drawn from memory with sizes and colours in code. They looked generic, collided, and a click could not say what they were or where the numbers came from.

**Decision.** Every element we draw is a type in `library/typology.json`: name, era, look, dims, sources, confidence, and a reference photo. Code draws a type's `look` at its `dims` and never holds a size, spacing or colour of a real object. Layouts pick types by id. Each type is reviewed alone beside its photo on the specimen sheet before it counts as done. The rules are in [typology-protocol](../typology-protocol.md) and the checks enforce them.

**Consequence.** Adding or fixing an element is a data and review task, the same for all 472 stations. A part without a photo, a source or a review shows as such on the sheet and in its card.
