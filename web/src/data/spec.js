// Station spec checks shared by the loader and tests (ADR 0004).
const CLASSES = new Set(['sourced', 'derived', 'estimated', 'artistic']);
export function validateSpec(spec) {
  const errs = [];
  const ids = new Set();
  for (const r of spec.rooms || []) {
    if (ids.has(r.id)) errs.push(`duplicate room ${r.id}`);
    ids.add(r.id);
    if (!Array.isArray(r.rect) || r.rect.length !== 4 || !(r.rect[0] < r.rect[2] && r.rect[1] < r.rect[3])) errs.push(`room ${r.id} has a bad rect`);
    if (r.z === undefined && !r.ramp) errs.push(`room ${r.id} needs z or ramp`);
    if (!r.src || !CLASSES.has(r.src.class)) errs.push(`room ${r.id} has no provenance`);
  }
  for (const e of spec.entrances || []) if (e.room && !ids.has(e.room)) errs.push(`entrance ${e.id} points at missing room ${e.room}`);
  for (const t of spec.tracks || []) if (!spec.lines?.[t.line]) errs.push(`track ${t.id} has unknown line ${t.line}`);
  for (const s of spec.shells || []) if (!s.src || !CLASSES.has(s.src.class)) errs.push(`shell ${s.id} has no provenance`);
  return errs;
}
