// The format of lessons and of saved answers. FORMAT.md explains it. This file checks lessons, and makes one flat list
// of questions from them.
export const FORMAT = 1;  // a new number when older versions of the app can't read the lessons any more
export const KINDS = ['pick', 'type', 'order', 'self'];
export const gapsIn = text => text.split('{}').length - 1;

// What is wrong with a lesson, as a list of sentences. `has` says whether a file exists, by its path from the lesson.
export function problemsIn(lesson, has = () => true) {
  const problems = [], seen = new Set();
  if (lesson.format !== FORMAT) problems.push(`format should be ${FORMAT}`);
  for (const field of ['id', 'title']) if (!lesson[field]) problems.push(`The lesson has no ${field}`);
  for (const section of lesson.sections ?? []) for (const e of section.exercises) {
    const say = (text, item) => problems.push(`${e.id}${item ? ` question ${item.id}` : ''}: ${text}`);
    if (!/^[\w-]+$/.test(e.id ?? '')) say('the id may only have letters, digits, _ and -');
    if (seen.has(e.id)) say('another exercise has this id');
    seen.add(e.id);
    if (!KINDS.includes(e.kind)) say(`unknown kind “${e.kind}”`);
    if (!e.task || !e.source) say('needs a task and a source');
    if (e.audio && !has(e.audio)) say(`no file ${e.audio}`);
    if (!e.items?.length) say('has no questions');
    const ids = new Set();
    for (const item of e.items ?? []) {
      if (!/^[\w-]+$/.test(item.id ?? '') || ids.has(item.id)) say('the id is missing, used twice, or has other signs than letters, digits, _ and -', item);
      ids.add(item.id);
      if (typeof item.q !== 'string') say('has no q', item);
      if (item.image && !has(item.image)) say(`no file ${item.image}`, item);
      if (e.kind === 'self') continue;
      if (!Array.isArray(item.a) || !item.a.length) { say('a should be a list with an answer for each gap', item); continue; }
      if (e.kind !== 'order' && item.a.length !== Math.max(1, gapsIn(item.q ?? ''))) say(`${item.a.length} answers for ${gapsIn(item.q)} gaps`, item);
      const options = item.options ?? e.options ?? [];
      if (new Set(options).size < options.length) say('the same option is there twice', item);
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
export function readAnswers(text) {
  const { format, answers } = JSON.parse(text);
  if (format !== 1 || !Array.isArray(answers)) throw new Error('These answers are from a newer version of the app.');
  return answers;
}

// Puts lists of answers together. The same question at the same time is the same answer, and the first list wins.
export function together(...lists) {
  const all = new Map();
  for (const a of lists.flat()) { const id = `${a.t} ${a.q}`; if (!all.has(id)) all.set(id, a); }
  return [...all.values()].sort((a, b) => a.t - b.t);
}
