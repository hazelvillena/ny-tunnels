// Every drawn complex in the registry (public/data/complexes/index.json), for the lints that every drawing must pass.
// NYT_COMPLEXES=<dir>/ points them at another registry, such as a batch of template drafts (docs/scaling-up.md).
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const dir = process.env.NYT_COMPLEXES ? pathToFileURL(process.env.NYT_COMPLEXES.replace(/\/?$/, '/')) : new URL('../public/data/complexes/', import.meta.url);
const load = f => JSON.parse(readFileSync(new URL(f, dir)));
export const complexes = load('index.json').complexes.map(c => [c.id, load(c.file)]);
