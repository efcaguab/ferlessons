// The list of files that installed copies of the app keep, and the version that makes them fetch new ones. No browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url));
const sw = read('sw.js').toString(), files = [...sw.match(/FILES = \[([^]*?)\]/)[1].matchAll(/'(.*?)'/g)].map(([, name]) => name === './' ? 'index.html' : name);

test('every file that the app uses is kept for when there is no connection', () => {
  const used = new Set(['index.html']);
  for (const name of used) {  // also goes through the ones that are found on the way
    const text = /\.(html|js|css|webmanifest)$/.test(name) ? read(name).toString() : '';
    for (const [, found] of text.matchAll(/(?:from |import |src=|href=|"src": |url\()["']?(?:\.\/)?([\w./-]+\.(?:js|css|png|woff2|webmanifest))\b/g)) used.add(new URL(found, `http://x/${name}`).pathname.slice(1));
  }
  assert.deepEqual(files.filter(name => !used.has(name) && !name.startsWith('sample/')), [], 'these are in FILES in sw.js, and not used');
  assert.deepEqual([...used].filter(name => !files.includes(name)), [], 'add these to FILES in sw.js');
});

test('the version is new when a file has changed', () => {
  const hash = createHash('sha256');
  for (const name of files) hash.update(read(name));
  const version = hash.digest('hex').slice(0, 10);
  assert(sw.includes(`VERSION = '${version}'`), `Files changed: set VERSION in sw.js to '${version}'`);
});
