// Stands in for api.github.com. It has one repository, with one token that works.
import { createHash } from 'node:crypto';

export const shaOf = text => createHash('sha1').update(text).digest('hex');
const HEADERS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

export class GitHub {
  token = 'good';
  isPrivate = true;
  online = true;
  slow = null;     // a promise that every answer waits for
  log = [];        // what the devices asked for, such as 'GET git/trees/…'
  fail = () => 0;  // (path, method) → the number of an error to give instead, such as 500
  #held = new Map();
  constructor(files) { this.files = files; }  // path → text

  // All answers that the devices saved here, and only those to one question.
  answers = () => [...this.files].filter(([path]) => path.startsWith('progress/')).flatMap(([, text]) => JSON.parse(text).answers);
  answersTo = question => this.answers().filter(a => a.q === question);
  asked = what => this.log.filter(line => line.includes(what)).length;  // how often

  // Keeps the file with this text back, as on a slow connection, until you call what this returns.
  hold(text) { let go; this.#held.set(`git/blobs/${shaOf(text)}`, new Promise(done => { go = done; })); return go; }

  async handle(route) {
    await this.slow;
    if (!this.online) return route.abort();
    const request = route.request(), method = request.method(), path = new URL(request.url()).pathname.replace(/^\/repos\/[^/]+\/[^/]+\/?/, '');
    const reply = (status, body = {}) => route.fulfill({ status, headers: HEADERS, body: typeof body === 'string' ? body : JSON.stringify(body) });
    if (method === 'OPTIONS') return reply(204, '');
    if (request.headers().authorization !== `Bearer ${this.token}`) return reply(401);
    const failure = this.fail(path, method);
    if (failure) return reply(failure);
    this.log.push(`${method} ${path}`);
    await this.#held.get(path);
    return method === 'PUT' ? this.write(path.replace('contents/', ''), request.postDataJSON(), reply) : this.read(path, reply);
  }
  read(path, reply) {
    const [, blob] = path.match(/^git\/blobs\/(\w+)$/) ?? [];
    if (blob) { const text = [...this.files.values()].find(text => shaOf(text) === blob); return text === undefined ? reply(404) : reply(200, text); }
    if (path === '') return reply(200, { private: this.isPrivate, default_branch: 'main' });
    if (path === 'git/ref/heads/main') return this.files.size ? reply(200, { object: { sha: this.head() } }) : reply(409);  // it is empty
    if (path.startsWith('git/trees/')) return reply(200, { tree: this.list() });
    return reply(404);
  }
  // All files, and the folders that they are in, as GitHub gives them.
  list() {
    const files = [...this.files].map(([path, text]) => ({ path, type: 'blob', sha: shaOf(text), size: text.length }));
    const folders = new Set(files.flatMap(({ path }) => path.split('/').slice(0, -1).map((_, i, names) => names.slice(0, i + 1).join('/'))));
    return [...[...folders].map(path => ({ path, type: 'tree', sha: shaOf(path) })), ...files];
  }
  write(name, { content, sha }, reply) {
    const old = this.files.get(name), parent = this.head();
    if (sha !== (old && shaOf(old))) return reply(409);  // it was changed since the device read it
    this.files.set(name, Buffer.from(content, 'base64').toString());
    return reply(200, { content: { sha: shaOf(this.files.get(name)) }, commit: { sha: this.head(), parents: [{ sha: parent }] } });
  }
  head = () => shaOf(JSON.stringify([...this.files]));
}
