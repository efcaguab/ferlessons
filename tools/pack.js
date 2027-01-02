// Puts the pictures and short recordings of each lesson together in packs, so that a phone gets a lesson in about 25
// requests instead of hundreds: node tools/pack.js ../your-lessons
// Run it after adding or changing a lesson. Packs that are there stay as they are, and only what is in none of them goes
// into a new one. To make them all again, delete the folder `packs` first.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FEW, shaOf } from '../packs.js';

const LARGE = 200_000;    // bytes: a longer recording comes by itself
const FULL = 1_000_000;   // bytes in a pack. On a poor connection a larger one might never come through as a whole

const root = process.argv[2] ?? '.', folders = path => readdirSync(path, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
for (const course of folders(join(root, 'courses'))) for (const lesson of folders(join(root, 'courses', course))) {
  const from = join(root, 'courses', course, lesson), to = join(root, 'packs', course, lesson), list = join(to, 'index.json');
  const index = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : {}, packed = new Set(Object.values(index).flat().map(([sha]) => sha));

  const files = new Map();  // sha → bytes, of what is in no pack yet
  for (const entry of readdirSync(from, { recursive: true, withFileTypes: true }).sort((a, b) => join(a.parentPath, a.name) < join(b.parentPath, b.name) ? -1 : 1)) {
    if (!entry.isFile() || /^\.|\.json$/.test(entry.name)) continue;
    const bytes = readFileSync(join(entry.parentPath, entry.name)), sha = await shaOf(bytes);
    if (bytes.length <= LARGE && !packed.has(sha)) files.set(sha, bytes);
  }
  if (files.size <= FEW) { console.log(`${course}/${lesson}: nothing to do, ${files.size} files come by themselves`); continue; }

  const packs = [];
  let room = 0;
  for (const [sha, bytes] of files) {
    if (bytes.length > room) { packs.push([]); room = FULL; }
    packs.at(-1).push([sha, bytes]);
    room -= bytes.length;
  }
  mkdirSync(to, { recursive: true });
  let number = Math.max(0, ...Object.keys(index).map(name => parseInt(name)));
  for (const pack of packs) {
    const name = `${++number}.pack`;
    writeFileSync(join(to, name), Buffer.concat(pack.map(([, bytes]) => bytes)));
    index[name] = pack.map(([sha, bytes]) => [sha, bytes.length]);
  }
  writeFileSync(list, JSON.stringify(index).replaceAll('[[', '[\n[').replaceAll('],[', '],\n[') + '\n');
  console.log(`${course}/${lesson}: ${files.size} files in ${packs.length} new packs`);
}
