// Gets the lessons from a private GitHub repository, and keeps your answers there. Each device writes only its own file,
// progress/<device>.json, so two devices can never overwrite each other. The key is a GitHub token that can only reach
// that repository. It is kept on this device and sent only to api.github.com.
import * as store from './store.js';
import { readAnswers, typeOf, writeAnswers } from './format.js';

const KEY = 'ferlessons-sync';
let settings = JSON.parse(localStorage.getItem(KEY) || 'null');  // { repo, token }
let kept = settings;  // the ones that work. New ones take their place once the repository can be read with them
let running = null, timer, longest;
let failures = 0;  // in a row
let pending = false;  // whether there are answers that no sync has looked at yet

export const status = { on: Boolean(settings), repo: settings?.repo ?? '', busy: false, problem: '', passing: false, refused: false, left: 0, last: Number(localStorage.getItem(KEY + '-last')) || 0 };
let onStatus = () => {}, onNews = () => {};
export const watch = (whenStatus, whenNews) => { onStatus = whenStatus; onNews = whenNews; };
const tell = changes => { Object.assign(status, changes); onStatus(); };

// What can go wrong, by its reason: the number that GitHub gives, or a word.
const problem = reason => Object.assign(new Error(), { reason });
const REASONS = {
  401: 'GitHub didn’t accept the token. Make a new one.',
  403: 'The token can’t write to this repository. Set its “Contents” to “Read and write”.',
  404: 'Repository not found. Check its name, and that the token can reach it.',
  public: 'That repository is public, so anyone could read the lessons. Make it private first.',
  offline: 'No connection with GitHub. The app will try again.',
  409: 'Another device was saving at the same moment. The app will try again in a few minutes.',
  wait: 'Too many requests to GitHub. The app will try again in a few minutes.',
  full: 'This device has no room left for the lessons. Make some room on it, then sync again.',
};
// The browser has its own errors too, and its own name for a full device.
const reasonOf = e => e.reason ?? (e.name === 'QuotaExceededError' ? 'full' : null);
const inWords = e => REASONS[reasonOf(e)] ?? (e.reason ? `Sync failed (GitHub error ${e.reason}).` : `Sync failed: ${(e.message || e.name).replace(/\.?$/, '.')}`);

async function call(path, { raw, ...options } = {}) {
  // Without a limit, a request that never ends would block every later sync. Sound can take a while.
  const signal = AbortSignal.timeout(raw ? 120000 : 30000), offline = () => { throw problem('offline'); };
  const reply = await fetch(`https://api.github.com/repos/${settings.repo}${path && `/${path}`}`, {
    cache: 'no-store', signal, ...options,
    headers: { Accept: `application/vnd.github${raw ? '.raw' : ''}+json`, Authorization: `Bearer ${settings.token}` },
  }).catch(offline);
  if (reply.ok) return (raw ? reply.blob() : reply.json()).catch(offline);
  const text = await reply.text().catch(() => '');
  throw problem(reply.status === 429 || reply.status === 403 && /rate limit/i.test(text) ? 'wait' : reply.status);
}

const toBase64 = text => { let s = ''; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s); };
export const mine = `progress/${store.device}.json`;

async function once() {
  const about = await call('');
  if (!about.private) throw problem('public');
  const head = await call(`git/ref/heads/${about.default_branch}`).then(ref => ref.object.sha, e => { if (e.reason === 409) return ''; throw e; });  // 409: it is still empty
  const here = new Map((await store.files(true)).map(f => [f.path, f.sha]));
  // The list of files is long, so get it only when something changed since the last complete sync.
  if (!head || !here.size || head !== localStorage.getItem(KEY + '-head')) await getFiles(head, here);
  else keep();
  await sendAnswers(head);
}

// The repository can be read, so keep the connection, also when the rest fails: the next sync goes on with it.
function keep() {
  if (settings === kept) return;
  kept = settings;
  localStorage.setItem(KEY, JSON.stringify(settings));
  tell({ on: true, repo: settings.repo });
}

async function getFiles(head, here) {
  const tree = head ? await call(`git/trees/${head}?recursive=1`) : { tree: [] };
  keep();
  const there = new Map(tree.tree.filter(f => f.type === 'blob' && /^(courses\/|progress\/[\w-]+\.json$)/.test(f.path)).map(f => [f.path, f]));

  // Only files that are new or changed. Lessons first, then the small ones, so that there is something to do while the sound comes in.
  const wanted = [...there.values()].filter(f => here.get(f.path) !== f.sha).sort((a, b) => b.path.endsWith('.json') - a.path.endsWith('.json') || a.size - b.size);
  tell({ left: wanted.length });
  const get = async () => {
    for (let f; (f = wanted.shift());) {
      const blob = await call(`git/blobs/${f.sha}`, { raw: true });
      // This device's own file is different there, for example after a repair: take over what is missing here.
      if (f.path === mine) await store.addAnswers(readAnswers(await blob.text()));
      await store.saveFile(f.path, f.sha, new Blob([blob], { type: typeOf(f.path) }));
      tell({ left: wanted.length });
      if (!wanted.length || f.path.endsWith('lesson.json')) onNews();
    }
  };
  // When one fails, the others finish the file that they have and stop.
  const results = await Promise.allSettled([1, 2, 3, 4].map(() => get().catch(e => { wanted.length = 0; throw e; })));
  const failed = results.find(r => r.status === 'rejected');
  if (failed) throw failed.reason;
  if (!tree.truncated) for (const path of here.keys()) if (!there.has(path)) await store.removeFile(path);
  localStorage.setItem(KEY + '-head', head);
  onNews();
}

async function sendAnswers(head) {
  pending = false;
  clearTimeout(longest);
  longest = null;
  await store.saveAnswers([]).catch(() => {});  // what the database didn't take before
  const answers = store.forRepository(await store.myAnswers()), text = writeAnswers(store.device, answers);
  // The copy here is the file as it is in the repository.
  const sha = (await store.files()).find(f => f.path === mine)?.sha;
  if (answers.length && (!sha || text !== await store.textOf(mine))) {
    const reply = await call(`contents/${mine}`, { method: 'PUT', body: JSON.stringify({ message: 'Save answers', content: toBase64(text), ...(sha && { sha }) }) });
    await store.saveFile(mine, reply.content.sha, new Blob([text], { type: typeOf(mine) }));
    // Nothing else changed in the meantime, so there is nothing to get next time.
    if (head && reply.commit?.parents?.[0]?.sha === head) localStorage.setItem(KEY + '-head', reply.commit.sha);
  }
}

export function sync() {
  if (!settings) return Promise.resolve();
  if (running) return running;
  clearTimeout(timer);
  clearTimeout(longest);
  longest = null;
  tell({ busy: true });
  running = once().then(
    () => { failures = 0; localStorage.setItem(KEY + '-last', status.last = Date.now()); Object.assign(status, { problem: '', passing: false, refused: false }); },
    e => {
      pending = true;
      localStorage.removeItem(KEY + '-head');  // look at everything again
      status.passing = ['offline', 'wait', 409].includes(e.reason);
      status.refused = e.reason === 401;  // the token
      // The first time soon, because it may be a hiccup.
      if (status.passing) timer = setTimeout(() => { if (document.visibilityState === 'visible') sync(); }, e.reason === 'offline' && !failures++ ? 30000 : 5 * 60000);
      status.problem = inWords(e);
    },
  ).then(() => { running = null; tell({ busy: false, left: 0 }); onNews(); });
  return running;
}

// After an answer, wait for a quiet moment, so that a few answers make one change in GitHub. But not longer than 2 minutes.
export function soon() {
  pending = true;
  if (!settings) return;
  clearTimeout(timer);
  timer = setTimeout(sync, 15000);
  longest ??= setTimeout(sync, 120000);
}

// When you stop or leave the app: send what is waiting, now.
export async function now() {
  if (!pending) return;
  await running;
  if (pending) await sync();
}

// Also for a new token. What there was before stays until the new one works. Returns what is wrong, or nothing when it works.
export async function connect(repo, token) {
  await running;
  const { problem, passing, refused } = status;
  settings = { repo: repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$|\.git$/g, ''), token: token.trim() };
  localStorage.removeItem(KEY + '-head');
  await sync();
  if (settings === kept) return '';
  const wrong = status.problem.replace(/The app will try again/, 'Try again');
  settings = kept;
  tell({ problem, passing, refused });
  return wrong;
}

export async function disconnect() {
  await running;
  clearTimeout(timer);
  clearTimeout(longest);
  longest = null;
  settings = kept = null;
  localStorage.removeItem(KEY);
  localStorage.removeItem(KEY + '-head');
  tell({ on: false, problem: '', passing: false, refused: false });
}
