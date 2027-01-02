// Keeps everything on the device, in the browser's database (IndexedDB): the answers given here, and a copy of the files
// in the private repository (lessons, pictures, sound, and the answers from other devices).
import { idOf, KINDS, mergeAnswers, questionsIn, readAnswers } from './format.js';
import { problemsInCourse, problemsInLesson } from './mistakes.js';

const DEVICE = 'ferlessons-device';
export const device = localStorage.getItem(DEVICE) ?? crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0');
localStorage.setItem(DEVICE, device);

// The database opens at the first use. A phone can close it behind the app's back, so after a failure it is opened again.
let opening = null;
const open = () => opening ??= new Promise((done, failed) => {
  const request = indexedDB.open('ferlessons', 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore('answers', { keyPath: ['t', 'q'] });
    request.result.createObjectStore('files');  // path → blob
    request.result.createObjectStore('shas');   // path → sha, apart from the files, so that a look at the list loads no sound
  };
  request.onsuccess = () => done(request.result);
  request.onerror = () => failed(request.error);
});
async function run(names, mode, action, again = true) {
  const mine = open();
  try {
    const db = await mine;
    return await new Promise((done, failed) => {
      const t = db.transaction(names, mode), request = action(...[names].flat().map(n => t.objectStore(n)));
      t.oncomplete = () => done(request?.result);
      t.onerror = t.onabort = e => failed(t.error ?? e.target.error ?? new Error('The database stopped.'));
    });
  } catch (e) {
    if (opening === mine) { opening = null; mine.then(db => db.close(), () => {}); }
    if (again) return run(names, mode, action, false);
    throw e;
  }
}

// ---- Answers

// Answers that the database didn't take yet. They go along with the next one, and with the next sync. Until then they are
// also in localStorage, so that closing the app doesn't lose them.
const UNSAVED = 'ferlessons-unsaved';
const unsaved = new Map(JSON.parse(localStorage.getItem(UNSAVED) ?? '[]').map(a => [idOf(a), a]));
let aside = unsaved.size > 0;  // whether localStorage has any
export const allSaved = () => !unsaved.size;
export const myAnswers = async () => mergeAnswers([...unsaved.values()], await run('answers', 'readonly', s => s.getAll()));
export async function saveAnswers(list) {
  for (const a of list) unsaved.set(idOf(a), a);
  const now = [...unsaved.values()];
  try {
    await run('answers', 'readwrite', s => { for (const a of now) s.put(a); });
    for (const a of now) if (unsaved.get(idOf(a)) === a) unsaved.delete(idOf(a));
  } catch (e) { aside = true; throw e; } finally {
    if (aside) localStorage.setItem(UNSAVED, JSON.stringify([...unsaved.values()]));
    aside = unsaved.size > 0 && aside;
  }
}
// Adds only the answers that aren't here yet, and leaves the others as they are. The unsaved ones are here too.
export const addAnswers = list => run('answers', 'readwrite', s => {
  for (const a of list) if (!unsaved.has(idOf(a))) s.getKey([a.t, a.q]).onsuccess = e => { if (e.target.result === undefined) s.put(a); };
});

// Answers from all devices. A file that can't be read is left out, and named in `problems`.
export async function allAnswers(problems = []) {
  const lists = [await myAnswers()];
  for (const { path } of await files()) if (path.startsWith('progress/')) lists.push(await contentsOf(path, textOf, readAnswers, problems) ?? []);
  return mergeAnswers(...lists);
}

// How many answers are only on this device. `path` is the file with this device's answers, as it is in the repository.
export async function unsent(path) {
  let sent = [];
  try { sent = readAnswers(await textOf(path)); } catch { /* nothing was sent yet */ }
  const there = new Set(sent.map(a => `${idOf(a)} ${a.r}`));
  return forRepository(await myAnswers()).filter(a => !there.has(`${idOf(a)} ${a.r}`)).length;
}
export const forRepository = answers => answers.filter(a => !a.q.startsWith('sample/'));

// ---- Files
let known = null;  // path → sha, so that not every look needs the database
// With `again` it looks in the database, because another tab can have changed the files.
export async function files(again) {
  if (!known || again) {
    let keys;
    const shas = await run('shas', 'readonly', s => { keys = s.getAllKeys(); return s.getAll(); }), paths = keys.result;
    const before = known ?? new Map();
    known = new Map(paths.map((path, i) => [path, shas[i]]));
    for (const [path, sha] of before) if (known.get(path) !== sha) forget(path);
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

// What is in a file, as `parse` makes it from the text. It is kept until the file changes, because there can be many lessons.
// Undefined when the file isn't here (yet), or when it has a mistake: then that is added to `problems`.
const parsed = new Map();
async function contentsOf(path, read, parse, problems) {
  if (!parsed.has(path)) {
    const text = await read(path);
    if (text === undefined) return;
    try { parsed.set(path, parse(text)); } catch { problems.push(`Can’t read ${path}. It has a mistake, or needs a newer version of the app.`); return; }
  }
  return parsed.get(path);
}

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

// The courses on the device: [{ id, title, language, lessons: [{ id, title, folder, sections, questions }] }], with the
// lessons in the order of course.json. Without any, the sample that comes with the app.
// A lesson that isn't here yet is left out. One that can't be read is left out too, and named in `problems`.
export async function courses(problems = []) {
  const found = (await files()).map(f => f.path).filter(p => /^courses\/[^/]+\/course\.json$/.test(p)).sort();
  if (!found.length) return [await load('sample/course.json', async path => (await fetch(path)).text(), [], problems)].filter(Boolean);
  // Your own questions are a lesson like the others. Their file isn't in the list, so that new lessons never touch it.
  return (await Promise.all(found.map(path => load(path, textOf, [{ file: OWN }], problems)))).filter(Boolean);
}

// `read` gives the text in a file, and `more` has lessons that aren't in the list, and don't have to be there.
async function load(path, read, more, problems) {
  const folder = folderOf(path), course = await contentsOf(path, read, readCourse, problems);
  if (!course) return;
  const lessons = [];
  for (const { file } of [...course.lessons, ...more]) {
    const lesson = await contentsOf(folder + file, read, text => readLesson(text, course, folderOf(folder + file)), problems);
    if (lesson) lessons.push(lesson);
  }
  return { ...course, lessons };
}
const folderOf = path => path.replace(/[^/]+$/, '');

function readCourse(text) {
  const course = JSON.parse(text);
  if (problemsInCourse(course).length) throw new Error();
  return course;
}
function readLesson(text, course, folder) {
  const lesson = { ...JSON.parse(text), language: course.language, folder };
  // Exercises of a kind from a newer version of the app are left out, and don't count as a mistake.
  lesson.sections = lesson.sections.map(s => ({ ...s, exercises: s.exercises.filter(e => KINDS.includes(e.kind)) }));
  if (problemsInLesson(lesson).length) throw new Error();
  return { ...lesson, questions: questionsIn(course, lesson) };
}
