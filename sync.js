// Gets the lessons from a private GitHub repository, and keeps your answers there. Each device writes only its own file,
// progress/<device>.json, so two devices can never overwrite each other. The key is a GitHub token that can only reach
// that repository. It is kept on this device and sent only to api.github.com.
import * as store from './store.js';
import { readAnswers, together, writeAnswers } from './format.js';

const KEY = 'ferlessons-sync';
let settings = JSON.parse(localStorage.getItem(KEY) || 'null');  // { repo, token }
let running = null, timer;

export const status = { on: Boolean(settings), repo: settings?.repo ?? '', busy: false, problem: '', left: 0, last: Number(localStorage.getItem(KEY + '-last')) || 0 };
let onStatus = () => {}, onNews = () => {};
export const watch = (whenStatus, whenNews) => { onStatus = whenStatus; onNews = whenNews; };
const tell = changes => { Object.assign(status, changes); onStatus(); };

const problem = code => Object.assign(new Error(), { code });
const REASONS = {
  401: 'GitHub didn’t accept the token. Make a new one and connect again.',
  403: 'The token can’t write to this repository. Set its “Contents” to “Read and write”.',
  404: 'Repository not found. Check its name, and that the token can reach it.',
  public: 'That repository is public, so anyone could read the lessons. Make it private first.',
  offline: 'No connection. Your answers will sync later.',
  wait: 'Too many requests to GitHub. Your answers will sync later.',
};

async function call(path, { raw, ...options } = {}) {
  const offline = () => { throw problem('offline'); };
  const reply = await fetch(`https://api.github.com/repos/${settings.repo}${path && `/${path}`}`, {
    cache: 'no-store', ...options,
    headers: { Accept: `application/vnd.github${raw ? '.raw' : ''}+json`, Authorization: `Bearer ${settings.token}` },
  }).catch(offline);
  if (reply.ok) return (raw ? reply.blob() : reply.json()).catch(offline);
  const text = await reply.text().catch(() => '');
  throw problem(reply.status === 429 || reply.status === 403 && /rate limit/i.test(text) ? 'wait' : reply.status);
}

const TYPES = { jpg: 'image/jpeg', png: 'image/png', mp3: 'audio/mpeg', json: 'application/json' };
const typeOf = path => TYPES[path.split('.').pop()] ?? '';
const toBase64 = text => { let s = ''; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s); };
const mine = `progress/${store.device}.json`;

async function once() {
  const about = await call('');
  if (!about.private) throw problem('public');
  const tree = await call(`git/trees/${encodeURIComponent(about.default_branch)}?recursive=1`).catch(e => { if (e.code === 409 || e.code === 404) return { tree: [] }; throw e; });  // it is still empty
  const there = new Map(tree.tree.filter(f => f.type === 'blob' && /^(courses\/|progress\/[\w-]+\.json$)/.test(f.path)).map(f => [f.path, f]));
  const here = new Map((await store.files()).map(f => [f.path, f.sha]));

  // Only files that are new or changed. Small ones first, so that there is something to do while the sound comes in.
  const wanted = [...there.values()].filter(f => here.get(f.path) !== f.sha).sort((a, b) => a.size - b.size);
  tell({ left: wanted.length });
  const get = async () => {
    for (let f; (f = wanted.shift());) {
      const blob = await call(`git/blobs/${f.sha}`, { raw: true });
      // This device's own file is different there, for example after a repair: take over what is missing here.
      if (f.path === mine) await store.saveAnswers(together(await store.myAnswers(), readAnswers(await blob.text())));
      await store.saveFile(f.path, f.sha, new Blob([blob], { type: typeOf(f.path) }));
      tell({ left: wanted.length });
      if (!wanted.length || f.path.endsWith('lesson.json')) onNews();
    }
  };
  await Promise.all([get(), get(), get(), get()]);
  if (!tree.truncated) for (const path of here.keys()) if (!there.has(path) && path !== mine) await store.removeFile(path);

  const answers = (await store.myAnswers()).filter(a => !a.q.startsWith('sample/')), text = writeAnswers(store.device, answers);
  if (answers.length && (!there.has(mine) || text !== await store.textOf(mine))) {
    const sha = there.get(mine)?.sha;
    const reply = await call(`contents/${mine}`, { method: 'PUT', body: JSON.stringify({ message: 'Save answers', content: toBase64(text), ...(sha && { sha }) }) });
    await store.saveFile(mine, reply.content.sha, new Blob([text], { type: typeOf(mine) }));
  }
}

export function sync() {
  if (!settings) return Promise.resolve();
  if (running) return running;
  clearTimeout(timer);
  tell({ busy: true });
  running = once().then(
    () => { localStorage.setItem(KEY + '-last', status.last = Date.now()); status.problem = ''; },
    e => { status.problem = REASONS[e.code] ?? `Sync failed${e.code ? ` (GitHub error ${e.code})` : `: ${e.message}`}.`; },
  ).then(() => { running = null; tell({ busy: false, left: 0 }); });
  return running;
}

// After an answer, wait for a quiet moment, so that a few answers make one change in GitHub.
export function soon() {
  if (!settings) return;
  clearTimeout(timer);
  timer = setTimeout(sync, 15000);
}

export async function connect(repo, token) {
  await running;
  settings = { repo: repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$|\.git$/g, ''), token: token.trim() };
  await sync();
  if (status.problem) { settings = null; return false; }
  localStorage.setItem(KEY, JSON.stringify(settings));
  tell({ on: true, repo: settings.repo });
  return true;
}

export async function disconnect() {
  await running;
  clearTimeout(timer);
  settings = null;
  localStorage.removeItem(KEY);
  tell({ on: false, problem: '' });
}
