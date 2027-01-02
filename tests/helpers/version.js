// The files that installed copies of the app keep (FILES in sw.js), and the version that belongs to them.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const read = name => readFileSync(new URL(`../../${name}`, import.meta.url), name.endsWith('.js') ? 'utf8' : null);
export const files = [...read('sw.js').match(/FILES = \[([^]*?)\]/)[1].matchAll(/'(.*?)'/g)].map(([, name]) => name === './' ? 'index.html' : name);

// `changed` has files that take the place of the real ones: { name: text }.
export function versionOf(changed = {}) {
  const hash = createHash('sha256');
  for (const name of files) hash.update(changed[name] ?? read(name));
  return hash.digest('hex').slice(0, 10);
}
