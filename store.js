// Keeps everything on the device, in the browser's database (IndexedDB): the answers given here, and a copy of the files
// in the private repository (lessons, pictures, sound, and the answers from other devices).
import { questionsIn, readAnswers, together } from './format.js';

const DEVICE = 'ferlessons-device';
export const device = localStorage.getItem(DEVICE) ?? crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0');
localStorage.setItem(DEVICE, device);

const db = await new Promise((done, failed) => {
  const request = indexedDB.open('ferlessons', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('answers', { keyPath: ['t', 'q'] });
    request.result.createObjectStore('files', { keyPath: 'path' });  // { path, sha, blob }
  };
  request.onsuccess = () => done(request.result);
  request.onerror = () => failed(request.error);
});
const run = (name, mode, action) => new Promise((done, failed) => {
  const t = db.transaction(name, mode), request = action(t.objectStore(name));
  t.oncomplete = () => done(request?.result);
  t.onerror = t.onabort = () => failed(t.error);
});

// ---- Answers
export const myAnswers = () => run('answers', 'readonly', s => s.getAll());
export const saveAnswers = list => run('answers', 'readwrite', s => { for (const a of list) s.put(a); });
export const removeAnswers = list => run('answers', 'readwrite', s => { for (const a of list) s.delete([a.t, a.q]); });

export async function allAnswers() {
  const lists = [await myAnswers()];
  for (const { path } of await files()) if (path.startsWith('progress/')) lists.push(readAnswers(await textOf(path)));
  return together(...lists);
}

// ---- Files
let known = null;  // path → sha, so that not every look needs the database
export async function files() {
  known ??= new Map((await run('files', 'readonly', s => s.getAll())).map(f => [f.path, f.sha]));
  return [...known].map(([path, sha]) => ({ path, sha }));
}
export async function saveFile(path, sha, blob) {
  await files();
  await run('files', 'readwrite', s => s.put({ path, sha, blob }));
  known.set(path, sha);
  forget(path);
}
export async function removeFile(path) {
  await files();
  await run('files', 'readwrite', s => s.delete(path));
  known.delete(path);
  forget(path);
}
const blobOf = async path => (await run('files', 'readonly', s => s.get(path)))?.blob;
export const textOf = async path => (await blobOf(path))?.text();

// Addresses for pictures and sound. Resolves to undefined when the file isn't on the device yet.
const urls = new Map();
const forget = path => { URL.revokeObjectURL(urls.get(path)); urls.delete(path); };
export async function urlOf(path) {
  if (path.startsWith('sample/')) return path;
  if (!urls.has(path)) { const blob = await blobOf(path); if (blob) urls.set(path, URL.createObjectURL(blob)); }
  return urls.get(path);
}

// ---- Courses
const OWN = 'own/lesson.json';
// The courses on the device: [{ id, title, language, lessons: [{ id, title, folder, sections, questions }] }].
// Without any, the sample that comes with the app.
export async function courses() {
  const found = (await files()).map(f => f.path).filter(p => /^courses\/[^/]+\/course\.json$/.test(p)).sort();
  const load = async (path, read, more = []) => {
    const folder = path.replace(/[^/]+$/, ''), course = JSON.parse(await read(path)), lessons = [];
    // Your own questions are a lesson like the others. Their file isn't in the list, so that new lessons never touch it.
    for (const { file } of [...course.lessons, ...more]) {
      const text = await read(folder + file);
      if (!text) continue;  // not here yet
      const lesson = { ...JSON.parse(text), language: course.language, folder: (folder + file).replace(/[^/]+$/, '') };
      lessons.push({ ...lesson, questions: questionsIn(course, lesson) });
    }
    return { ...course, lessons };
  };
  if (!found.length) return [await load('sample/course.json', async path => (await fetch(path)).text())];
  return Promise.all(found.map(path => load(path, textOf, [{ file: OWN }])));
}
