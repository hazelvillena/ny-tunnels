// Fog of war: rooms you have stood in are known; rooms linked to a known room are glimpsed. Local only.
export function createFog(nav, storage, key = 'nyt-fog') {
  let known = new Set();
  try { known = new Set(JSON.parse(storage?.getItem(key) || '[]')); } catch { known = new Set(); }
  const save = () => { try { storage?.setItem(key, JSON.stringify([...known])); } catch { /* private mode */ } };
  return {
    visit(id) { if (known.has(id)) return false; known.add(id); save(); return true; },
    state(id) {
      if (known.has(id)) return 'known';
      for (const k of known) if (nav.portals.get(k)?.has(id)) return 'glimpsed';
      return 'unknown';
    },
    count: () => known.size,
    reset() { known.clear(); save(); },
  };
}
