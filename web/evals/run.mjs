// Every drawing against every check (checks.js), each station built once, on all cores:
//   node evals/run.mjs            all of them; --quick the reference stations; --only <ids>; --jobs <n> workers, where memory is short; --json <file> the full list
import { cpus } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const arg = k => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1] || ''; };
if (isMainThread) {
  const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url)));
  const all = read('../public/data/complexes/index.json').complexes.map(c => c.id), quick = read('./reference.json');
  const ids = arg('--only') ? arg('--only').split(',') : process.argv.includes('--quick') ? quick : all, queue = ids.slice(), found = [], t0 = Date.now();
  await Promise.all(Array.from({ length: Math.min(+arg('--jobs') || cpus().length, ids.length) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url)), next = () => (queue.length ? w.postMessage(queue.shift()) : w.terminate().then(done));
    w.on('message', r => { found.push(...r); next(); }); w.on('error', fail); next();
  })));
  const known = read('./exceptions.json'), told = found.filter(f => known.some(e => e.check === f.check && e.id === f.id)); for (const f of told) found.splice(found.indexOf(f), 1);
  const by = new Map(); for (const f of found) by.set(f.check, [...(by.get(f.check) || []), f]);
  console.log(`${ids.length} drawings in ${Math.round((Date.now() - t0) / 1000)} s: ${found.length} faults, ${told.length} listed exceptions`);
  for (const [check, fs] of by) console.log(`\n${check}: ${fs.length} in ${new Set(fs.map(f => f.id)).size} drawings\n${fs.slice(0, 8).map(f => `  ${f.id} (${f.at}) ${f.what}`).join('\n')}${fs.length > 8 ? '\n  ...' : ''}`);
  if (arg('--json')) writeFileSync(arg('--json'), JSON.stringify(found, null, 1));
  process.exitCode = found.length ? 1 : 0;
} else {
  const { station, specOf } = await import('./station.js'), { checks } = await import('./checks.js');
  parentPort.on('message', id => {
    const out = [];
    try { const ctx = station(specOf(id)); for (const [check, run] of Object.entries(checks)) for (const [at, what] of run(ctx)) out.push({ check, id, at, what }); }
    catch (e) { out.push({ check: 'builds', id, at: '', what: e.stack.split('\n').slice(0, 3).join(' ') }); }
    parentPort.postMessage(out);
  });
}
