// Keeps everything on the device, in the browser's database (IndexedDB): the answers given here, and a copy of the files
// in the private repository (lessons, pictures, sound, and the answers from other devices).
import { FORMAT, questionsIn, readAnswers, together } from './format.js';

const DEVICE = 'ferlessons-device';
export const device = localStorage.getItem(DEVICE) ?? crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0');
localStorage.setItem(DEVICE, device);

const db = await new Promise((done, failed) => {
  const request = indexedDB.open('ferlessons', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('answers', { keyPath: ['t', 'q'] });
    request.result.createObjectStore('files');  // path → blob
    request.result.createObjectStore('shas');   // path → sha, apart from the files, so that a look at the list loads no sound
  };
  request.onsuccess = () => done(request.result);
  request.onerror = () => failed(request.error);
});
const run = (names, mode, action) => new Promise((done, failed) => {
  const t = db.transaction(names, mode), request = action(...[names].flat().map(n => t.objectStore(n)));
  t.oncomplete = () => done(request?.result);
  t.onerror = t.onabort = () => failed(t.error);
});

// ---- Answers
export const myAnswers = () => run('answers', 'readonly', s => s.getAll());
export const saveAnswers = list => run('answers', 'readwrite', s => { for (const a of list) s.put(a); });
export const removeAnswers = list => run('answers', 'readwrite', s => { for (const a of list) s.delete([a.t, a.q]); });

// Answers from all devices. A file that can't be read, for example from a newer app, is left out and named in `problems`.
export async function allAnswers(problems = []) {
  const lists = [await myAnswers()];
  for (const { path } of await files()) if (path.startsWith('progress/')) {
    try { lists.push(readAnswers(await textOf(path))); } catch { problems.push(`Can’t read the answers in ${path}.`); }
  }
  return together(...lists);
}

// ---- Files
let known = null;  // path → sha, so that not every look needs the database
export async function files() {
  if (!known) {
    const [paths, shas] = await Promise.all([run('shas', 'readonly', s => s.getAllKeys()), run('shas', 'readonly', s => s.getAll())]);
    known = new Map(paths.map((path, i) => [path, shas[i]]));
  }
  return [...known].map(([path, sha]) => ({ path, sha }));
}
export async function saveFile(path, sha, blob) {
  await files();
  await run(['files', 'shas'], 'readwrite', (f, s) => { f.put(blob, path); s.put(sha, path); });
  known.set(path, sha);
  forget(path);
}
export async function removeFile(path) {
  await files();
  await run(['files', 'shas'], 'readwrite', (f, s) => { f.delete(path); s.delete(path); });
  known.delete(path);
  forget(path);
}
const blobOf = path => run('files', 'readonly', s => s.get(path));
export const textOf = async path => (await blobOf(path))?.text();

// Addresses for pictures and sound. Resolves to undefined when the file isn't on the device yet.
const urls = new Map();
const forget = path => { URL.revokeObjectURL(urls.get(path)); urls.delete(path); parsed.delete(path); };
export async function urlOf(path) {
  if (path.startsWith('sample/')) return path;
  if (!urls.has(path)) { const blob = await blobOf(path); if (blob) urls.set(path, URL.createObjectURL(blob)); }
  return urls.get(path);
}

// ---- Courses
const OWN = 'own/lesson.json';
const parsed = new Map();  // path of a lesson → the lesson, until its file changes

// The courses on the device: [{ id, title, language, lessons: [{ id, title, folder, sections, questions }] }], with the
// lessons in the order of course.json. Without any, the sample that comes with the app.
// A lesson that isn't here yet is left out. One that can't be read is left out too, and named in `problems`.
export async function courses(problems = []) {
  const found = (await files()).map(f => f.path).filter(p => /^courses\/[^/]+\/course\.json$/.test(p)).sort();
  if (!found.length) return [await load('sample/course.json', async path => (await fetch(path)).text(), [], problems)];
  // Your own questions are a lesson like the others. Their file isn't in the list, so that new lessons never touch it.
  return (await Promise.all(found.map(path => load(path, textOf, [{ file: OWN }], problems)))).filter(Boolean);
}

async function load(path, read, more, problems) {
  let course;
  try { course = JSON.parse(await read(path)); } catch { problems.push(`Can’t read ${path}.`); return; }
  const folder = path.replace(/[^/]+$/, ''), lessons = [];
  for (const { file } of [...course.lessons, ...more]) {
    try {
      if (!parsed.has(folder + file)) {
        const text = await read(folder + file);
        if (!text) continue;
        const lesson = { ...JSON.parse(text), language: course.language, folder: (folder + file).replace(/[^/]+$/, '') };
        if (lesson.format !== FORMAT) throw new Error();
        parsed.set(folder + file, { ...lesson, questions: questionsIn(course, lesson) });
      }
      lessons.push(parsed.get(folder + file));
    } catch { problems.push(`Can’t read ${folder + file}. It has a mistake, or needs a newer version of the app.`); }
  }
  return { ...course, lessons };
}
