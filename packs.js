// A lesson has hundreds of small files, and GitHub allows only so many requests an hour. So the private repository also
// has them in packs: many files in one, right after each other. tools/pack.js makes the packs, and FORMAT.md explains them.
// They are only a faster way. A file that isn't in a pack, or not in its newest version, comes by itself.
export const FEW = 10;  // up to so many files, asking for each one is fine

// Git's name for what is in a file: its sha. It is the same wherever the file is, and changes with any change in the file.
export async function shaOf(bytes) {
  const all = await new Blob([`blob ${bytes.byteLength}\0`, bytes]).arrayBuffer();
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', all))].map(n => n.toString(16).padStart(2, '0')).join('');
}

// Which packs to get for these files, and which files to take from each: [{ name, list, files }]. A pack with only a few
// of them isn't worth it, unless they are at least half of what is in it. `index` has what is in each pack, in order: { '1.pack': [[sha, size], …] }.
export function packsFor(wanted, index) {
  const chosen = [], left = new Set(wanted);
  for (const [name, list] of Object.entries(index)) {
    const shas = new Set(list.map(([sha]) => sha)), files = [...left].filter(f => shas.has(f.sha));
    if (files.length < 2 || (files.length <= FEW && files.length < list.length / 2)) continue;
    chosen.push({ name, list, files });
    for (const f of files) left.delete(f);
  }
  return chosen;
}

// The files in a pack: sha → bytes. What doesn't match its sha is left out, so a damaged pack can't bring in a wrong file.
export async function unpack(pack, list) {
  const found = new Map();
  let at = 0;
  for (const [sha, size] of list) {
    const bytes = pack.slice(at, at += size);
    if (await shaOf(bytes) === sha) found.set(sha, bytes);
  }
  return found;
}
