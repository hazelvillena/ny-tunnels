// HTML escaping for every label, card and popup that interpolates data.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// evidence classes as shown on cards and panels (sources.md)
export const CLASS_LABEL = { sourced: 'Sourced', documented: 'Sourced', derived: 'Derived', estimated: 'Estimated', artistic: 'Artistic', planned: 'Planned' };
export const classLabel = c => CLASS_LABEL[c] || 'Estimated';
