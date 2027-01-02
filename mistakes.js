// What is wrong with a course or a lesson, as a list of sentences. The app leaves out what has a mistake, and says so.
// tools/check.js finds the same mistakes before a lesson goes to the private repository. FORMAT.md explains all fields.
import { FORMAT, gapsIn, KINDS, typeOf } from './format.js';

const isString = x => typeof x === 'string';  // it may be empty
const isText = x => isString(x) && x !== '';
const isId = x => isString(x) && /^[\w-]+$/.test(x);
const isThing = x => typeof x === 'object' && x !== null;
const isListOf = (is, x) => Array.isArray(x) && x.every(is);
const isTruth = x => typeof x === 'boolean';
const isOptional = (is, x) => x === undefined || is(x);  // a field that isn't needed is left out, and not empty

// A course.json.
export function problemsInCourse(course) {
  const problems = [];
  if (course?.format !== FORMAT) problems.push(`format should be ${FORMAT}`);
  for (const field of ['id', 'title', 'language']) if (!isText(course?.[field])) problems.push(`The course has no ${field}`);
  if (!isListOf(l => isString(l?.id) && isString(l.file), course?.lessons)) problems.push('lessons should be a list, and each lesson needs an id and a file');
  return problems;
}

// A lesson.json. `has` says whether a file exists, by its path from the lesson.
export function problemsInLesson(lesson, has = () => true) {
  const problems = [], ids = new Set();
  if (lesson?.format !== FORMAT) problems.push(`format should be ${FORMAT}`);
  if (!isId(lesson?.id)) problems.push('The lesson has no id, or one with other signs than letters, digits, _ and -');
  if (!isText(lesson?.title)) problems.push('The lesson has no title');
  if (!isOptional(isString, lesson?.about)) problems.push('about should be a text');
  if (!isListOf(s => isText(s?.title) && isListOf(isThing, s.exercises), lesson?.sections)) return [...problems, 'sections should be a list, and each section needs a title and exercises'];
  for (const { title, test, exercises } of lesson.sections) {
    if (!isOptional(isTruth, test)) problems.push(`${title}: test should be true or false`);
    for (const e of exercises) {
      if (ids.has(e.id)) problems.push(`${e.id}: another exercise has this id`);
      ids.add(e.id);
      problems.push(...problemsInExercise(e, has));
    }
  }
  return problems;
}

function problemsInExercise(e, has) {
  const problems = [], say = (text, item) => problems.push(`${e.id}${item ? ` question ${item.id}` : ''}: ${text}`), ids = new Set();
  if (!isId(e.id)) say('the id may only have letters, digits, _ and -');
  if (!KINDS.includes(e.kind)) say(`unknown kind “${e.kind}”`);
  if (!isText(e.task) || !isText(e.source)) say('needs a task and a source');
  for (const field of ['hint', 'tip', 'from', 'note', 'text', 'textTitle', 'example']) if (!isOptional(isString, e[field])) say(`${field} should be a text`);
  for (const field of ['with', 'added', 'unkeyed', 'listen']) if (!isOptional(isTruth, e[field])) say(`${field} should be true or false`);
  if (e.textTitle !== undefined && !e.text) say('textTitle needs a text');
  if (e.textTitle === '') say('textTitle is empty');
  if (e.listen && !e.audio) say('listen needs an audio');
  if (e.write !== undefined && e.kind !== 'self') say('write is only for self');
  if (!isOptional(x => isListOf(isString, x), e.write)) say('write should be a list of headings');
  for (const text of problemsWithFile(e.audio, 'audio', has)) say(text);
  if (!isListOf(isThing, e.items) || !e.items.length) { say('items should be a list of questions'); return problems; }
  for (const item of e.items) {
    if (!isId(item.id) || ids.has(item.id)) say('the id is missing, used twice, or has other signs than letters, digits, _ and -', item);
    ids.add(item.id);
    for (const text of problemsInQuestion(item, e, has)) say(text, item);
  }
  return problems;
}

function problemsInQuestion({ q, a, image, voice, options, rule }, e, has) {
  const problems = [...problemsWithFile(image, 'image', has), ...problemsWithFile(voice, 'audio', has), ...problemsInRule(rule, e.note)];
  const choices = options ?? e.options ?? [];
  if (e.kind === 'self' && voice !== undefined && a === undefined) problems.push('a voice needs an answer to say');
  if (e.kind === 'self' && rule !== undefined) problems.push('a rule explains a miss, and here there is none');
  if (!isString(q)) problems.push('has no q');
  else if (!isListOf(isString, choices)) problems.push('options should be a list of texts');
  else problems.push(...problemsInAnswers(a, { kind: e.kind, gaps: gapsIn(q), choices }));
  return problems;
}

function problemsInAnswers(a, { kind, gaps, choices }) {
  const problems = [];
  if (kind === 'self' && a === undefined) return [];
  if (!Array.isArray(a) || !a.length) return ['a should be a list with an answer for each gap'];
  if (!a.every(x => [x].flat().length && [x].flat().every(isText))) return ['each answer should be a text, or a list of texts'];
  if (kind === 'self') return a.length === 1 && isText(a[0]) ? [] : ['a should be a list with one text'];
  if (kind === 'order') return a.every(isText) ? [] : ['each line should be one text'];
  if (a.length !== Math.max(1, gaps)) problems.push(`${a.length} answers for ${gaps} gaps`);
  if (new Set(choices).size < choices.length) problems.push('the same option is there twice');
  if (kind === 'pick' && choices.length < 2) problems.push('needs at least two options');
  if (kind === 'pick') for (const text of a.flat()) if (!choices.includes(text)) problems.push(`“${text}” is not one of the options`);
  return problems;
}

// Each text of a rule is how one line of the note begins, and only that one.
function problemsInRule(rule = [], note = '') {
  const starts = [rule].flat(), lines = String(note).split('\n');
  if (!isListOf(isText, starts)) return ['rule should be a text, or a list of texts'];
  return starts.filter(start => lines.filter(line => line.startsWith(start)).length !== 1).map(start => `“${start}” should be how one line of the note begins`);
}

// `type` is what it should be: image or audio.
function problemsWithFile(path, type, has) {
  if (path === undefined) return [];
  if (!isText(path)) return [`${type} should be a file`];
  if (!has(path)) return [`no file ${path}`];
  return typeOf(path).startsWith(`${type}/`) ? [] : [`the app can't show or play ${path}`];
}

// A typing mistake in the name of a field. Only tools/check.js asks for these: the app goes past a field that it doesn't
// know, because a newer version can have more of them.
export const FIELDS = {
  lesson: ['format', 'id', 'title', 'number', 'about', 'sections'],
  section: ['title', 'test', 'exercises'],
  exercise: ['id', 'source', 'kind', 'task', 'items', 'options', 'example', 'note', 'text', 'textTitle', 'added', 'with', 'tip', 'hint', 'write', 'audio', 'listen', 'unkeyed', 'from'],
  question: ['id', 'q', 'a', 'options', 'image', 'voice', 'rule'],
};
export function unknownFields(lesson) {
  const problems = [];
  const look = (thing, known, name) => { for (const field of Object.keys(thing)) if (!known.includes(field)) problems.push(`${name}: there is no field “${field}”`); };
  const things = x => Array.isArray(x) ? x.filter(isThing) : [];  // anything else is a mistake that problemsInLesson() names
  if (isThing(lesson)) look(lesson, FIELDS.lesson, 'The lesson');
  for (const section of things(lesson?.sections)) {
    look(section, FIELDS.section, section.title);
    for (const e of things(section.exercises)) {
      look(e, FIELDS.exercise, e.id);
      for (const item of things(e.items)) look(item, FIELDS.question, `${e.id} question ${item.id}`);
    }
  }
  return problems;
}
