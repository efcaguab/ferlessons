// Gets the lessons from a private GitHub repository, and keeps your answers there. Each device writes only its own file,
// progress/<device>.json, so two devices can never overwrite each other. The key is a GitHub token that can only reach
// that repository. It is kept on this device and sent only to api.github.com.
import * as store from './store.js';
import { readAnswers, typeOf, writeAnswers } from './format.js';
import { FEW, packsFor, unpack } from './packs.js';

const KEY = 'ferlessons-sync';
let settings = JSON.parse(localStorage.getItem(KEY) || 'null');  // { repo, token }
let running = null, timer, longest;
let failures = 0;  // in a row
let pending = false;  // whether there are answers that no sync has looked at yet

export const status = { on: Boolean(settings), repo: settings?.repo ?? '', busy: false, problem: '', passing: false, left: 0, last: Number(localStorage.getItem(KEY + '-last')) || 0 };
let onStatus = () => {}, onNews = () => {};
export const watch = (whenStatus, whenNews) => { onStatus = whenStatus; onNews = whenNews; };
const tell = changes => { Object.assign(status, changes); onStatus(); };

// What can go wrong, by its reason: the number that GitHub gives, or a word. `until` is when it makes sense to try again.
const problem = (reason, until) => Object.assign(new Error(), { reason, until });
const REASONS = {
  401: 'GitHub didn’t accept the token. Make a new one and connect again.',
  403: 'The token can’t write to this repository. Set its “Contents” to “Read and write”.',
  404: 'Repository not found. Check its name, and that the token can reach it.',
  public: 'That repository is public, so anyone could read the lessons. Make it private first.',
  offline: 'No connection with GitHub. The app will try again.',
  409: 'Another device was saving at the same moment. The app will try again in a few minutes.',
  wait: 'Too many requests to GitHub. The app will try again later.',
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
  throw reply.status === 429 || reply.status === 403 && /rate limit/i.test(text) ? problem('wait', waitUntil(reply.headers)) : problem(reply.status);
}

// GitHub says when it takes requests again: after some seconds, or at a time when all of this hour's are used. Asking
// earlier can make it worse. It is never more than an hour, so the clock of the device can't make the app wait for days.
function waitUntil(headers) {
  const seconds = Number(headers.get('retry-after')), full = headers.get('x-ratelimit-remaining') === '0' && Number(headers.get('x-ratelimit-reset'));
  const wait = seconds ? seconds * 1000 : full ? full * 1000 - Date.now() : 5 * 60000;
  return Date.now() + Math.min(Math.max(wait, 60000), 3600000);
}

const toBase64 = text => { let s = ''; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s); };
export const mine = `progress/${store.device}.json`;

async function once() {
  const about = await call('');
  if (!about.private) throw problem('public');
  const head = await call(`git/ref/heads/${about.default_branch}`).then(ref => ref.object.sha, e => { if (e.reason === 409) return ''; throw e; });  // 409: it is still empty
  keep();
  const here = new Map((await store.files(true)).map(f => [f.path, f.sha]));
  // The list of files is long, so get it only when something changed since the last complete sync.
  const changed = !head || !here.size || head !== localStorage.getItem(KEY + '-head');
  const files = changed ? await getTexts(head, here) : [];
  // The answers go before the pictures and the sound, which can take long or not fit. When GitHub doesn't take them, the
  // rest still comes in.
  let failed;
  const now = await sendAnswers(head).catch(e => { failed = e; });
  await download(files);
  if (failed) throw failed;
  localStorage.setItem(KEY + '-head', now);
}

// The repository can be read, so keep the connection, also when the rest fails: the next sync goes on with it.
function keep() {
  if (status.on) return;
  localStorage.setItem(KEY, JSON.stringify(settings));
  tell({ on: true, repo: settings.repo });
}

// Gets the lessons and the answers of other devices, so that there is something to do while the rest comes in, and removes
// what is gone. Returns the other files that are new or changed, the small ones first, each with its pack if it has one.
async function getTexts(head, here) {
  const tree = head ? await call(`git/trees/${head}?recursive=1`) : { tree: [] };
  const all = tree.tree.filter(f => f.type === 'blob'), there = new Map(all.filter(f => /^(courses\/|progress\/[\w-]+\.json$)/.test(f.path)).map(f => [f.path, f]));
  const wanted = [...there.values()].filter(f => here.get(f.path) !== f.sha).sort((a, b) => a.size - b.size), isText = f => f.path.endsWith('.json');
  tell({ left: wanted.length });
  await download(wanted.filter(isText).map(alone));
  if (!tree.truncated) for (const path of here.keys()) if (!there.has(path)) await store.removeFile(path);
  onNews();
  return inPacks(wanted.filter(f => !isText(f)), new Map(all.map(f => [f.path, f.sha])));
}

// What to download: [{ sha, files, list }]. That is a file, or a pack with many of them, and then `list` has what is in it.
const alone = file => ({ sha: file.sha, files: [file] });
async function inPacks(wanted, shas) {
  const lessons = Map.groupBy(wanted, f => f.path.split('/').slice(1, 3).join('/')), downloads = [];
  for (const [lesson, files] of lessons) {
    const folder = `packs/${lesson}/`, sha = shas.get(`${folder}index.json`);
    let packs = [];
    if (sha && files.length > FEW) {
      const text = await (await call(`git/blobs/${sha}`, { raw: true })).text();
      try { packs = packsFor(files, JSON.parse(text)).filter(({ name }) => shas.has(folder + name)); } catch { /* it has a mistake, so the files come one by one */ }
    }
    const packed = new Set(packs.flatMap(p => p.files));
    downloads.push(...packs.map(({ name, list, files }) => ({ sha: shas.get(folder + name), files, list })), ...files.filter(f => !packed.has(f)).map(alone));
  }
  return downloads;
}

async function download(wanted) {
  const get = async () => {
    for (let next; (next = wanted.shift());) {
      const blob = await call(`git/blobs/${next.sha}`, { raw: true }), found = next.list && await unpack(await blob.arrayBuffer(), next.list);
      for (const f of next.files) {
        const content = found ? found.get(f.sha) : blob;
        if (!content) { wanted.push(alone(f)); continue; }  // damaged in the pack
        // This device's own file is different there, for example after a repair: take over what is missing here.
        if (f.path === mine) await store.addAnswers(readAnswers(await blob.text()));
        await store.saveFile(f.path, f.sha, new Blob([content], { type: typeOf(f.path) }));
        tell({ left: status.left - 1 });
      }
    }
  };
  // When one fails, the others finish what they have and stop.
  const results = await Promise.allSettled([1, 2, 3, 4].map(() => get().catch(e => { wanted.length = 0; throw e; })));
  const failed = results.find(r => r.status === 'rejected');
  if (failed) throw failed.reason;
}

// Returns the head of the repository after it.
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
    if (head && reply.commit?.parents?.[0]?.sha === head) return reply.commit.sha;
  }
  return head;
}

const tryAgain = wait => { timer = setTimeout(() => { if (document.visibilityState === 'visible') sync(); }, wait); };

export function sync() {
  if (!settings) return Promise.resolve();
  if (running) return running;
  clearTimeout(timer);
  clearTimeout(longest);
  longest = null;
  if (Date.now() < settings.until) { tryAgain(settings.until - Date.now()); return Promise.resolve(); }
  tell({ busy: true });
  running = once().then(
    () => { failures = 0; localStorage.setItem(KEY + '-last', status.last = Date.now()); Object.assign(status, { problem: '', passing: false }); if (pending) soon(); },  // answers that were given in the meantime
    e => {
      pending = true;
      localStorage.removeItem(KEY + '-head');  // look at everything again
      status.passing = ['offline', 'wait', 409].includes(e.reason);
      // The first time soon, because it may be a hiccup.
      if (status.passing) tryAgain(e.until ? e.until - Date.now() : e.reason === 'offline' && !failures++ ? 30000 : 5 * 60000);
      settings.until = e.until;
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

export async function connect(repo, token) {
  await running;
  settings = { repo: repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$|\.git$/g, ''), token: token.trim() };
  localStorage.removeItem(KEY + '-head');
  await sync();
  if (!status.on) { settings = null; if (status.passing) tell({ problem: status.problem.replace(/The app will try again/, 'Try again') }); }
  return status.on;
}

export async function disconnect() {
  await running;
  clearTimeout(timer);
  clearTimeout(longest);
  longest = null;
  settings = null;
  localStorage.removeItem(KEY);
  localStorage.removeItem(KEY + '-head');
  tell({ on: false, problem: '', passing: false });
}
