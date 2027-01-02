// Stands in for api.github.com. It has one repository, with one token that works, and one that can only read.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The same names that git gives.
export const shaOf = text => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');
const HEADERS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'Retry-After, X-RateLimit-Remaining, X-RateLimit-Reset' };

export class GitHub {
  token = 'good';
  reader = 'reader';
  isPrivate = true;
  online = true;
  slow = null;     // a promise that every answer waits for
  log = [];        // what the devices asked for, such as 'GET git/trees/…'
  fail = () => 0;  // (path, method) → the number of an error to give instead, such as 500, or { status, headers, body }
  #held = new Map();
  shaOf = shaOf;
  cut = Infinity;  // after how many files the list stops, as GitHub’s does when it is very long
  constructor(files) { this.files = files; }  // path → text

  // All answers that the devices saved here, and only those to one question.
  answers = () => [...this.files].filter(([path]) => path.startsWith('progress/')).flatMap(([, text]) => JSON.parse(text).answers);
  answersTo = question => this.answers().filter(a => a.q === question);
  asked = what => this.log.filter(line => line.includes(what)).length;  // how often

  // Keeps the file with this text back, as on a slow connection, until you call what this returns.
  hold(text) { let go; this.#held.set(`git/blobs/${this.shaOf(text)}`, new Promise(done => { go = done; })); return go; }

  async handle(route) {
    await this.slow;
    if (!this.online) return route.abort();
    const request = route.request(), method = request.method(), path = new URL(request.url()).pathname.replace(/^\/repos\/[^/]+\/[^/]+\/?/, '');
    const reply = (status, body = {}, headers = {}) => route.fulfill({ status, headers: { ...HEADERS, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    if (method === 'OPTIONS') return reply(204, '');
    const token = request.headers().authorization.replace('Bearer ', '');
    if (![this.token, this.reader].includes(token)) return reply(401);
    const failure = this.fail(path, method);
    this.log.push(`${method} ${path}`);
    if (failure) return reply(failure.status ?? failure, failure.body, failure.headers);
    await this.#held.get(path);
    if (token === this.reader && method !== 'GET') return reply(403);
    if (method === 'POST' && path === 'git/blobs') return this.files.size ? reply(201, { sha: this.shaOf(request.postDataJSON().content) }) : reply(409);
    return method === 'PUT' ? this.write(path.replace('contents/', ''), request.postDataJSON(), reply) : this.read(path, reply);
  }
  read(path, reply) {
    const [, blob] = path.match(/^git\/blobs\/(\w+)$/) ?? [];
    if (blob) { const text = [...this.files.values()].find(text => this.shaOf(text) === blob); return text === undefined ? reply(404) : reply(200, text); }
    if (path === '') return reply(200, { private: this.isPrivate, default_branch: 'main' });
    if (path === 'git/ref/heads/main') return this.files.size ? reply(200, { object: { sha: this.head() } }) : reply(409);  // it is empty
    if (path.startsWith('git/trees/')) return reply(200, { truncated: this.files.size > this.cut, tree: this.list() });
    return reply(404);
  }
  // All files, and the folders that they are in, as GitHub gives them.
  list() {
    const files = [...this.files].slice(0, this.cut).map(([path, text]) => ({ path, type: 'blob', sha: this.shaOf(text), size: Buffer.byteLength(text) }));
    const folders = new Set(files.flatMap(({ path }) => path.split('/').slice(0, -1).map((_, i, names) => names.slice(0, i + 1).join('/'))));
    return [...[...folders].map(path => ({ path, type: 'tree', sha: shaOf(path) })), ...files];
  }
  write(name, { content, sha }, reply) {
    const old = this.files.get(name), parent = this.head();
    if (sha !== (old && this.shaOf(old))) return reply(409);  // it was changed since the device read it
    this.files.set(name, Buffer.from(content, 'base64').toString());
    return reply(200, { content: { sha: this.shaOf(this.files.get(name)) }, commit: { sha: this.head(), parents: [{ sha: parent }] } });
  }
  head = () => shaOf(JSON.stringify([...this.files]));

  // Does what you do after changing a lesson: runs tools/pack.js on the repository. Returns what the tool says.
  pack() {
    const root = mkdtempSync(join(tmpdir(), 'lessons-'));
    try {
      for (const [path, text] of this.files) { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); }
      const { status, stdout, stderr } = spawnSync('node', [fileURLToPath(new URL('../../tools/pack.js', import.meta.url)), root], { encoding: 'utf8' });
      if (status) throw new Error(stderr);
      for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
        const path = join(entry.parentPath, entry.name);
        this.files.set(path.slice(root.length + 1), readFileSync(path, 'utf8'));
      }
      return stdout.trim();
    } finally { rmSync(root, { recursive: true }); }
  }
}
