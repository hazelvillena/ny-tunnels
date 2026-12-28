// Data files are asked for once, however many parts of the app read them.
const got = new Map();
export function load(path) {
  if (!got.has(path)) got.set(path, fetch(`./data/${path}`).then(r => r.json()).catch(e => { got.delete(path); throw e; }));
  return got.get(path);
}
