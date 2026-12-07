// Every drawn complex in the registry (public/data/complexes/index.json), for the lints that every drawing must pass.
import { readFileSync } from 'node:fs';
const dir = new URL('../public/data/complexes/', import.meta.url);
const load = f => JSON.parse(readFileSync(new URL(f, dir)));
export const complexes = load('index.json').complexes.map(c => [c.id, load(c.file)]);
