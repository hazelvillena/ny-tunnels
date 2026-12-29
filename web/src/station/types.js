// Typed elements: every drawn fitting names a type from library/typology.json (shipped in spec.types with its
// sources resolved). typed() tags a mesh so a click says what it is, how sure we are, and where that comes from.
const CLS = { record: 'sourced', source: 'sourced', historic: 'sourced', standard: 'derived', vendor: 'derived', inferred: 'estimated' };
const DIM = { len: 'length', w: 'width', h: 'height', r: 'radius', spacing: 'spacing', pitch: 'spacing', riser_in: 'riser', tread_in: 'tread', rail_h: 'handrail', screen_h: 'pickets', step_w: 'step width', centre_rail_over: 'middle rail over', bottom: 'mounted at', gauge: 'gauge', clear: 'clear width' };

export function typeOf(spec, family, id) {
  const t = spec.types?.[family]?.[id];
  if (!t) throw new Error(`unknown ${family} type "${id}": add it to library/typology.json`);
  return t;
}

// "height 3.1 ft · width 0.9 ft": only the dimensions a reader knows by name
const dimText = d => Object.entries(d || {}).filter(([k]) => DIM[k]).map(([k, v]) => `${DIM[k]} ${v} ${k.endsWith('_in') ? 'in' : 'ft'}`).join(' · ');

export function typeInfo(t, extra = '') {
  const dims = t.dims_conf && (t.dims_conf === 'inferred' ? 'Dimensions estimated.' : `Dimensions from ${t.dims_conf} data.`);
  const facts = [['Type', t.name], t.era && ['In use', t.era], dimText(t.dims) && ['Size', dimText(t.dims)]].filter(Boolean);
  return { t: t.name, s: [t.note, extra, dims].filter(Boolean).join(' '), cls: CLS[t.conf] || 'estimated', refs: t.src || [], facts };
}

// `over` overrides the type's card (a record's own title and class) and adds its refs ahead of the type's
export function typed(mesh, t, extra, over = {}) {
  const base = typeInfo(t, extra);
  mesh.userData.info = { ...base, ...over, refs: [...(over.refs || []), ...base.refs] };
  return mesh;
}
