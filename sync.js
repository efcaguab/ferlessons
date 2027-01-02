// Gets the lessons from a private GitHub repository, and keeps your answers there. Each device writes only its own file,
// progress/<device>.json, so two devices can never overwrite each other. The key is a GitHub token that can only reach
// that repository. It is kept on this device and sent only to api.github.com.
import * as store from './store.js';
import { readAnswers, typeOf, writeAnswers } from './format.js';
import { FEW, packsFor, unpack } from './packs.js';

const KEY = 'ferlessons-sync';
let settings = JSON.parse(localStorage.getItem(KEY) || 'null');  // { repo, token }
let kept = settings;  // the ones that work. New ones take their place once they can read and write
let running = null, timer, longest;
let failures = 0;  // in a row
let noRoom = false;  // on a full device, pictures and sound wait until you ask, or each sync would download the same ones again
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
  wait: 'Too many requests to GitHub. The app will try again later.',
  full: 'This device has no room left for the lessons. Make some room on it, then sync again.',
};
// The browser has its own errors too, and its own name for a full device.
const reasonOf = e => e.reason ?? (e.name === 'QuotaExceededError' ? 'full' : null);
const inWords = e => REASONS[reasonOf(e)] ?? (e.reason ? `Sync failed (GitHub error ${e.reason}).` : `Sync failed: ${(e.message || e.name).replace(/\.?$/, '.')}`);

// `size` is how much is to come, in bytes.
async function call(path, { raw, size = 0, ...options } = {}) {
  // Without a limit, a request that never ends would block every later sync. Files can take a while, and large ones
  // longer: on a very slow connection four at a time come in with 2 KB a second each.
  const signal = AbortSignal.timeout(raw ? 120000 + size / 2 : 30000), offline = () => { throw problem('offline'); };
  const reply = await fetch(`https://api.github.com/repos/${settings.repo}${path && `/${path}`}`, {
    cache: 'no-store', signal, ...options,
    headers: { Accept: `application/vnd.github${raw ? '.raw' : ''}+json`, Authorization: `Bearer ${settings.token}` },
  }).catch(offline);
  if (reply.ok) return (raw ? reply.blob() : reply.json()).catch(offline);
  const text = await reply.text().catch(() => '');
  if (reply.status !== 429 && !(reply.status === 403 && /rate limit/i.test(text))) throw problem(reply.status);
  localStorage.setItem(KEY + '-until', waitUntil(reply.headers));
  throw problem('wait');
}

// GitHub says when it takes requests again: after some seconds, or at a time when all of this hour's are used. Asking
// earlier can make it worse. It is never more than an hour, so the clock of the device can't make the app wait for days.
function waitUntil(headers) {
  const seconds = Number(headers.get('retry-after')), full = headers.get('x-ratelimit-remaining') === '0' && Number(headers.get('x-ratelimit-reset'));
  const wait = seconds ? seconds * 1000 : full ? full * 1000 - Date.now() : 5 * 60000;
  return Date.now() + Math.min(Math.max(wait, 60000), HOUR);
}
const HOUR = 3600000;
// How long to wait, in milliseconds. More than an hour means that the clock was changed since then.
const toWait = () => { const wait = Number(localStorage.getItem(KEY + '-until')) - Date.now(); return wait > 0 && wait <= HOUR ? wait : 0; };

const toBase64 = text => { let s = ''; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s); };
export const mine = `progress/${store.device}.json`;

async function once() {
  const about = await call('');
  if (!about.private) throw problem('public');
  const head = await call(`git/ref/heads/${about.default_branch}`).then(ref => ref.object.sha, e => { if (e.reason === 409) return ''; throw e; });  // 409: it is still empty
  // A new token has to be able to write too, or it would take the place of one that can. This makes something that no file in
  // the repository uses. An empty one doesn't take it yet.
  if (settings !== kept && head) await call('git/blobs', { method: 'POST', body: JSON.stringify({ content: 'Ferlessons' }) });
  keep();
  const here = new Map((await store.files(true)).map(f => [f.path, f.sha]));
  // The list of files is long, so get it only when something changed since the last complete sync.
  const changed = !head || !here.size || head !== localStorage.getItem(KEY + '-head');
  if (changed) localStorage.removeItem(KEY + '-head');  // from here on something can be missing, also when the app is closed half way
  // The answers go before the pictures and the sound, which can take long or not fit. When one of the three fails, the
  // others still go on, unless GitHub can't be reached at all. The first problem is the one to tell.
  let failed;
  const goOn = e => { failed ??= e; if (['offline', 'wait', 401].includes(e.reason)) throw failed; };
  repaired = null;
  const files = changed ? await getTexts(head, here).catch(goOn) : [];
  const now = await sendAnswers(head).catch(goOn);
  if (noRoom && files?.length) goOn(problem('full'));
  else await download(files ?? []).catch(goOn);
  if (failed) throw failed;
  localStorage.setItem(KEY + '-head', now);
}

// The connection works, so keep it, also when the rest fails: the next sync goes on with it.
function keep() {
  if (settings === kept) return;
  localStorage.setItem(KEY, JSON.stringify(settings));
  kept = settings;
  tell({ on: true, repo: settings.repo });
}

// Gets the lessons and the answers of other devices, so that there is something to do while the rest comes in, and removes
// what is gone. Returns what else to download: for each lesson its packs, and then the files that are in none.
async function getTexts(head, here) {
  const tree = head ? await call(`git/trees/${head}?recursive=1`) : { tree: [] };
  const all = tree.tree.filter(f => f.type === 'blob'), there = new Map(all.filter(f => /^(courses\/|progress\/[\w-]+\.json$)/.test(f.path)).map(f => [f.path, f]));
  const wanted = [...there.values()].filter(f => here.get(f.path) !== f.sha).sort((a, b) => (b.path === mine) - (a.path === mine) || a.size - b.size), isText = f => f.path.endsWith('.json');
  tell({ left: wanted.length });
  await download(wanted.filter(isText).map(alone));
  if (!tree.truncated) for (const path of here.keys()) if (!there.has(path)) await store.removeFile(path);
  onNews();
  return inPacks(wanted.filter(f => !isText(f)), new Map(all.map(f => [f.path, f])));
}

// What to download: [{ sha, size, files, list }]. That is a file, or a pack with many of them, and then `list` has what is in it.
const alone = file => ({ sha: file.sha, size: file.size, files: [file] });
async function inPacks(wanted, there) {
  const lessons = Map.groupBy(wanted, f => f.path.split('/').slice(1, 3).join('/')), downloads = [];
  for (const [lesson, files] of lessons) {
    const folder = `packs/${lesson}/`, index = there.get(`${folder}index.json`);
    let packs = [];
    if (index && files.length > FEW) {
      const text = await (await call(`git/blobs/${index.sha}`, { raw: true })).text();
      try { packs = packsFor(files, JSON.parse(text)).filter(({ name }) => there.has(folder + name)); } catch { /* it has a mistake, so the files come one by one */ }
    }
    const packed = new Set(packs.flatMap(p => p.files));
    downloads.push(...packs.map(({ name, list, files }) => ({ ...there.get(folder + name), files, list })), ...files.filter(f => !packed.has(f)).map(alone));
  }
  return downloads;
}

async function download(wanted) {
  const get = async () => {
    for (let next; (next = wanted.shift());) {
      const blob = await call(`git/blobs/${next.sha}`, { raw: true, size: next.size }), found = next.list && await unpack(await blob.arrayBuffer(), next.list);
      for (const f of next.files) {
        const content = found ? found.get(f.sha) : blob;
        if (!content) { wanted.push(alone(f)); continue; }  // damaged in the pack
        // This device's own file is different there, for example after a repair: take over what is missing here.
        if (f.path === mine) {
          const text = await blob.text();
          await store.addAnswers(readAnswers(text));
          repaired = { sha: f.sha, text };
        }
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

// This device's own file as this sync found it on GitHub, when that was different. All of it is here by then. A full
// device can't keep the copy, and can still send its answers with this.
let repaired = null;

// Returns the head of the repository after it.
async function sendAnswers(head) {
  pending = false;
  clearTimeout(longest);
  longest = null;
  await store.saveAnswers([]).catch(() => {});  // what the database didn't take before
  const answers = store.forRepository(await store.myAnswers()), text = writeAnswers(store.device, answers);
  // The copy here is the file as it is in the repository.
  const sha = repaired?.sha ?? (await store.files()).find(f => f.path === mine)?.sha;
  if (answers.length && (!sha || text !== (repaired?.text ?? await store.textOf(mine)))) {
    const reply = await call(`contents/${mine}`, { method: 'PUT', body: JSON.stringify({ message: 'Save answers', content: toBase64(text), ...(sha && { sha }) }) });
    await store.saveFile(mine, reply.content.sha, new Blob([text], { type: typeOf(mine) }));
    // Nothing else changed in the meantime, so there is nothing to get next time.
    if (head && reply.commit?.parents?.[0]?.sha === head) return reply.commit.sha;
  }
  return head;
}

const tryAgain = wait => { timer = setTimeout(() => { if (document.visibilityState === 'visible') sync(); }, wait); };

// `asked` is whether you tapped “Sync now”.
export function sync({ asked } = {}) {
  if (!settings) return Promise.resolve();
  if (running) return running;
  clearTimeout(timer);
  clearTimeout(longest);
  longest = null;
  if (toWait()) { tryAgain(toWait()); tell({ problem: REASONS.wait, passing: true }); return Promise.resolve(); }
  if (asked) noRoom = false;
  tell({ busy: true });
  running = once().then(
    () => { failures = 0; localStorage.setItem(KEY + '-last', status.last = Date.now()); Object.assign(status, { problem: '', passing: false, refused: false }); if (pending) soon(); },  // answers that were given in the meantime
    e => {
      pending = true;
      if (reasonOf(e) === 'full') noRoom = true;
      localStorage.removeItem(KEY + '-head');  // look at everything again
      status.passing = ['offline', 'wait', 409].includes(e.reason);
      status.refused = e.reason === 401;  // the token
      // The first time soon, because it may be a hiccup.
      if (status.passing) tryAgain(toWait() || (e.reason === 'offline' && !failures++ ? 30000 : 5 * 60000));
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
  if (!/^[\x21-\x7e]+$/.test(token.trim())) return REASONS[401];  // with other signs in it, it can't even be sent
  await running;
  const { problem, passing, refused } = status;
  settings = { repo: repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$|\.git$/g, ''), token: token.trim() };
  localStorage.removeItem(KEY + '-head');
  localStorage.removeItem(KEY + '-until');
  noRoom = false;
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
  localStorage.removeItem(KEY + '-last');
  tell({ on: false, problem: '', passing: false, refused: false, last: 0 });
}
