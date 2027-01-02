// The format of lessons and of saved answers. FORMAT.md explains it. This file checks lessons, and makes one flat list
// of questions from them.
export const FORMAT = 1;  // a new number when older versions of the app can't read the lessons any more
export const KINDS = ['pick', 'type', 'order', 'self'];
export const gapsIn = text => text.split('{}').length - 1;

// The files that a lesson can use, and their types.
export const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', json: 'application/json' };
export const typeOf = path => TYPES[path.split('.').pop()] ?? '';

// What is wrong with a course.json, as a list of sentences. The app leaves out a course that has any of these.
export function problemsInCourse(course) {
  const problems = [];
  if (course?.format !== FORMAT) problems.push(`format should be ${FORMAT}`);
  for (const field of ['id', 'title', 'language']) if (!course?.[field] || typeof course[field] !== 'string') problems.push(`The course has no ${field}`);
  if (!Array.isArray(course?.lessons)) problems.push('lessons should be a list');
  else if (course.lessons.some(l => typeof l?.id !== 'string' || typeof l?.file !== 'string')) problems.push('each lesson needs an id and a file');
  return problems;
}

// What is wrong with a lesson, as a list of sentences. `has` says whether a file exists, by its path from the lesson.
export function problemsIn(lesson, has = () => true) {
  const problems = [], seen = new Set();
  if (lesson.format !== FORMAT) problems.push(`format should be ${FORMAT}`);
  if (lesson.about !== undefined && typeof lesson.about !== 'string') problems.push('about should be a text');
  for (const field of ['id', 'title']) if (!lesson[field]) problems.push(`The lesson has no ${field}`);
  if (!Array.isArray(lesson.sections) || lesson.sections.some(s => !s?.title || !Array.isArray(s.exercises))) return [...problems, 'sections should be a list, and each section needs a title and exercises'];
  const file = (path, type) => !has(path) ? `no file ${path}` : !typeOf(path).startsWith(type) && `the app can't show or play ${path}`;
  for (const section of lesson.sections) if (section.test !== undefined && typeof section.test !== 'boolean') problems.push(`${section.title}: test should be true or false`);
  for (const section of lesson.sections) for (const e of section.exercises) {
    const say = (text, item) => problems.push(`${e.id}${item ? ` question ${item.id}` : ''}: ${text}`);
    if (!/^[\w-]+$/.test(e.id ?? '')) say('the id may only have letters, digits, _ and -');
    if (seen.has(e.id)) say('another exercise has this id');
    seen.add(e.id);
    if (!KINDS.includes(e.kind)) say(`unknown kind “${e.kind}”`);
    if (!e.task || !e.source) say('needs a task and a source');
    for (const field of ['hint', 'tip', 'from', 'note', 'text', 'textTitle', 'example']) if (e[field] !== undefined && typeof e[field] !== 'string') say(`${field} should be a text`);
    if (e.textTitle !== undefined && !e.text) say('textTitle needs a text');
    if (e.textTitle === '') say('textTitle is empty');
    if (e.write !== undefined && e.kind !== 'self') say('write is only for self');
    if (e.write !== undefined && !(Array.isArray(e.write) && e.write.every(name => typeof name === 'string'))) say('write should be a list of headings');
    if (e.with !== undefined && typeof e.with !== 'boolean') say('with should be true or false');
    if (e.audio && file(e.audio, 'audio/')) say(file(e.audio, 'audio/'));
    if (!e.items?.length) say('has no questions');
    const ids = new Set();
    for (const item of e.items ?? []) {
      if (!/^[\w-]+$/.test(item.id ?? '') || ids.has(item.id)) say('the id is missing, used twice, or has other signs than letters, digits, _ and -', item);
      ids.add(item.id);
      if (typeof item.q !== 'string') say('has no q', item);
      if (item.image && file(item.image, 'image/')) say(file(item.image, 'image/'), item);
      if (item.voice !== undefined && (typeof item.voice !== 'string' || file(item.voice, 'audio/'))) say(typeof item.voice !== 'string' ? 'voice should be a file' : file(item.voice, 'audio/'), item);
      if (e.kind === 'self' && item.a === undefined) continue;
      if (!Array.isArray(item.a) || !item.a.length) { say('a should be a list with an answer for each gap', item); continue; }
      if (item.a.some(a => ![a].flat().length || [a].flat().some(text => typeof text !== 'string' || !text))) { say('each answer should be a text, or a list of texts', item); continue; }
      if (e.kind === 'self') { if (item.a.length > 1 || typeof item.a[0] !== 'string') say('a should be a list with one text', item); continue; }
      if (e.kind !== 'order' && item.a.length !== Math.max(1, gapsIn(item.q ?? ''))) say(`${item.a.length} answers for ${gapsIn(item.q)} gaps`, item);
      const options = item.options ?? e.options ?? [];
      if (new Set(options).size < options.length) say('the same option is there twice', item);
      if (e.kind === 'pick' && options.length < 2) say('needs at least two options', item);
      if (e.kind === 'pick') for (const a of item.a.flat()) if (!options.includes(a)) say(`“${a}” is not one of the options`, item);
    }
  }
  return problems;
}

// All questions of a lesson in the order of the book. Each one knows its exercise, and has a key that stays the same
// for as long as the ids do: course/lesson/exercise/question. Saved answers point to that key.
// Exercises of a kind that this version of the app doesn't know are left out.
export const questionsIn = (course, lesson) => lesson.sections.flatMap(section => section.exercises.filter(e => KINDS.includes(e.kind)).flatMap(exercise =>
  exercise.items.map(item => ({ ...item, options: item.options ?? exercise.options ?? [], section, exercise, lesson, inExercise: `${course.id}/${lesson.id}/${exercise.id}`, key: `${course.id}/${lesson.id}/${exercise.id}/${item.id}` }))));

// Saved answers: one file for each device, with one answer on a line, so that a change in GitHub is easy to read.
export const writeAnswers = (device, answers) => `{\n"format": 1,\n"device": ${JSON.stringify(device)},\n"answers": [\n${answers.map(a => JSON.stringify(a)).join(',\n')}\n]\n}\n`;
// A damaged answer, for example after a change by hand in GitHub, is left out, so that the others still count.
export function readAnswers(text) {
  const { format, answers } = JSON.parse(text);
  if (format !== 1 || !Array.isArray(answers)) throw new Error('These answers are from a newer version of the app.');
  return answers.filter(a => typeof a?.q === 'string' && Number.isFinite(a.t) && typeof a.r === 'string');
}

// Puts lists of answers together. The same question at the same time is the same answer. Then the first list wins, but
// “right” always does: “Count as right” may have been tapped on another device.
export function together(...lists) {
  const all = new Map();
  for (const a of lists.flat()) { const id = `${a.t} ${a.q}`; if (!all.has(id) || (a.r === 'right' && all.get(id).r !== 'right')) all.set(id, a); }
  return [...all.values()].sort((a, b) => a.t - b.t);
}
