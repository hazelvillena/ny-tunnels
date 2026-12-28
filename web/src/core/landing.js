// What an address opens onto: a drawn station's own link opens it, #ride opens the ride, and everything else, a page
// that lies over the drawing (#library) or a name nobody knows included, lands on the city map.
export const landing = (hash, ids) => { const at = hash.replace(/^#/, ''); return at === 'station' || ids.includes(at) ? 'station' : at === 'ride' ? 'ride' : 'map'; };
