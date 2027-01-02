// Finding mistakes in a course or a lesson, and the tool that does it before a lesson goes online. No browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIELDS, problemsInCourse, problemsInLesson, unknownFields } from '../mistakes.js';

const course = { format: 1, id: 'c', title: 'C', language: 'cs', lessons: [{ id: 'l', file: 'l/lesson.json' }] };
const question = { id: '1', q: 'x {}', a: ['a'] }, exercise = { id: 'e', source: 's', task: 't', kind: 'pick', options: ['a', 'b'], items: [question] };
// A lesson with one exercise and one question, and something changed in one of them.
const lesson = more => ({ format: 1, id: 'l', title: 'L', sections: [{ title: 's', exercises: [exercise] }], ...more });
const withExercise = more => lesson({ sections: [{ title: 's', exercises: [{ ...exercise, ...more }] }] });
const withQuestion = (more, kind = 'pick') => withExercise({ kind, items: [{ ...question, ...more }] });
// Every field that there is.
const everything = lesson({ number: 3, about: 'What it is for', sections: [{ title: 's', test: true, exercises: [
  {
    ...exercise, example: 'Like this', note: 'A rule', text: 'Tea 20', textTitle: 'Menu', added: true, with: true, tip: 'Why', hint: 'Look',
    audio: 'a.mp3', listen: true, unkeyed: true, from: 'A guide', items: [{ ...question, options: ['a', 'c'], image: 'a.jpg', voice: 'a.m4a', rule: 'A' }],
  },
  { ...exercise, id: 'f', kind: 'self', write: ['One', ''] },
] }] });

test('a lesson without mistakes has none', () => {
  const other = [
    withQuestion({ a: [['a', 'b']] }), withQuestion({ q: '' }), withQuestion({ q: '{} {}', a: ['a', 'b'] }), withQuestion({ q: 'x' }, 'type'), withExercise({ kind: 'type', options: undefined }),
    withQuestion({ a: ['One', 'Two', 'One'] }, 'order'), withQuestion({ a: undefined }, 'self'), withExercise({ kind: 'self', write: [] }),
  ];
  for (const l of [lesson(), everything, ...other]) { assert.deepEqual(problemsInLesson(l), [], JSON.stringify(l)); assert.deepEqual(unknownFields(l), []); }
  const exercises = everything.sections[0].exercises;
  const used = { lesson: [everything], section: everything.sections, exercise: exercises, question: exercises.flatMap(e => e.items) };
  for (const [thing, fields] of Object.entries(FIELDS)) {
    assert.deepEqual(fields.filter(f => !used[thing].some(x => f in x)), [], `all fields of a ${thing} are in this test`);
  }
  assert.deepEqual(problemsInCourse(course), []);
});

test('each mistake in a lesson is named, and named once', () => {
  const texts = ['hint', 'tip', 'from', 'note', 'text', 'example'], truths = ['with', 'added', 'unkeyed', 'listen'];
  const exercises = list => lesson({ sections: [{ title: 's', exercises: list }] });
  const wrong = {
    'format should be 1': [lesson({ format: 2 }), lesson({ format: undefined })],
    'The lesson has no id, or one with other signs': [lesson({ id: undefined }), lesson({ id: 'a/b' })],
    'The lesson has no title': [lesson({ title: '' })],
    'about should be a text': [lesson({ about: 5 }), lesson({ about: null })],
    'sections should be a list': [lesson({ sections: undefined }), lesson({ sections: {} }), lesson({ sections: [null] }),
      exercises([null]), exercises(['e']), lesson({ sections: [{ exercises: [exercise] }] })],
    's: test should be true or false': ['yes', null].map(test => lesson({ sections: [{ title: 's', test, exercises: [exercise] }] })),
    'e: another exercise has this id': [exercises([exercise, exercise])],
    'the id may only have letters, digits, _ and -': [withExercise({ id: 'a b' })],
    'e: unknown kind “draw”': [withExercise({ kind: 'draw' })],
    'e: needs a task and a source': [withExercise({ task: undefined }), withExercise({ source: '' })],
    ...Object.fromEntries(texts.map(field => [`e: ${field} should be a text`, [5, ['a'], null].map(value => withExercise({ [field]: value }))])),
    'e: textTitle should be a text': [withExercise({ text: 'Tea 20', textTitle: 5 })],
    'e: textTitle needs a text': [withExercise({ textTitle: 'Menu' })],
    'e: textTitle is empty': [withExercise({ text: 'Tea 20', textTitle: '' })],
    ...Object.fromEntries(truths.map(field => [`e: ${field} should be true or false`, ['x', 1, null].map(value => withExercise({ audio: 'a.mp3', [field]: value }))])),
    'e: listen needs an audio': [withExercise({ listen: true })],
    'e: write is only for self': [withExercise({ write: ['a'] })],
    'e: write should be a list of headings': ['a', [1], null].map(write => withExercise({ kind: 'self', write })),
    'e: items should be a list of questions': [withExercise({ items: [] }), withExercise({ items: 'abc' }), withExercise({ items: [null] })],
    'the id is missing, used twice, or has other signs': [withQuestion({ id: undefined }), withQuestion({ id: 1 }), withExercise({ items: [question, question] })],
    'e question 1: has no q': [withQuestion({ q: undefined }), withQuestion({ q: 5 })],
    'e question 1: a should be a list with an answer for each gap':
      [withQuestion({ a: undefined }), withQuestion({ a: 'a' }), withQuestion({ a: [] }), withQuestion({ a: 'text' }, 'self')],
    'e question 1: each answer should be a text, or a list of texts':
      [withQuestion({ a: [[]] }), withQuestion({ a: [3] }), withQuestion({ q: '{} {}', a: ['a', 3] }), withQuestion({ a: [['a', 3]] })],
    'e question 1: a should be a list with one text': [withQuestion({ a: ['one', 'two'] }, 'self'), withQuestion({ a: [['one', 'two']] }, 'self')],
    'e question 1: each line should be one text': [withQuestion({ a: ['One', ['Two', 'Three']] }, 'order')],
    'e question 1: 2 answers for 1 gaps': [withQuestion({ a: ['a', 'b'] })],
    'e question 1: 1 answers for 2 gaps': [withQuestion({ q: '{} {}' })],
    'e question 1: “c” is not one of the options': [withQuestion({ a: ['c'] }), withQuestion({ a: [['a', 'c']] })],
    'e question 1: options should be a list of texts': [withExercise({ options: 'ab' }), withExercise({ options: [1, 2] }), withQuestion({ options: 'ab' })],
    'e question 1: needs at least two options': [withQuestion({ options: ['a'] })],
    'e question 1: the same option is there twice': [withQuestion({ options: ['a', 'b', 'a'] })],
    'e: audio should be a file': [5, '', null].map(audio => withExercise({ audio })),
    'e: the app can\'t show or play a.jpg': [withExercise({ audio: 'a.jpg' })],
    'e question 1: image should be a file': [withQuestion({ image: 5 })],
    'e question 1: audio should be a file': [withQuestion({ voice: 3 })],
    'e question 1: a voice needs an answer to say': [withQuestion({ voice: 'a.mp3', a: undefined }, 'self')],
    'e question 1: the app can\'t show or play a.bmp': [withQuestion({ image: 'a.bmp' })],
    'e question 1: the app can\'t show or play a.jpg': [withQuestion({ voice: 'a.jpg' })],
  };
  for (const [mistake, lessons] of Object.entries(wrong)) for (const l of lessons) {
    const problems = problemsInLesson(l);
    assert(problems.length === 1 && problems[0].includes(mistake), `${JSON.stringify(l)}\n  should say: ${mistake}\n  and says: ${problems.join('; ')}`);
  }
  assert(problemsInLesson(null).length);
  assert.deepEqual(problemsInLesson(everything, file => file !== 'a.jpg'), ['e question 1: no file a.jpg']);
});

test('a rule is how one line of the grammar box begins', () => {
  const problems = (rule, note) => problemsInLesson(withExercise({ note, items: [{ ...question, rule }] }));
  const note = 'Vidím…\nMa: psa\nF: kočku\n\nF: also this';
  for (const rule of ['Ma:', ['Ma:', 'Vidím'], []]) assert.deepEqual(problems(rule, note), []);
  assert.deepEqual(problems(['Ma:', 'N:', 'F:'], note), ['e question 1: “N:” should be how one line of the note begins', 'e question 1: “F:” should be how one line of the note begins']);
  assert.deepEqual(problems('Ma:'), ['e question 1: “Ma:” should be how one line of the note begins']);
  for (const rule of ['', 5, [5], null]) assert.deepEqual(problems(rule, note), ['e question 1: rule should be a text, or a list of texts']);
  assert.deepEqual(problemsInLesson(withExercise({ note, kind: 'self', items: [{ ...question, rule: 'Ma:' }] })), ['e question 1: a rule explains a miss, and here there is none']);
});

test('each mistake in a list of lessons is named', () => {
  for (const [wrong, mistake] of [
    [{ ...course, format: 2 }, 'format should be 1'], [{ ...course, id: undefined }, 'The course has no id'],
    [{ ...course, title: '' }, 'The course has no title'], [{ ...course, language: undefined }, 'The course has no language'],
    ...[undefined, {}, [null], [{ id: 'l' }], [{ file: 'l/lesson.json' }]]
      .map(lessons => [{ ...course, lessons }, 'lessons should be a list, and each lesson needs an id and a file']),
  ]) assert.deepEqual(problemsInCourse(wrong), [mistake]);
  assert(problemsInCourse(null).length);
});

test('a typing mistake in the name of a field is found, and FORMAT.md explains every field', () => {
  assert.deepEqual(unknownFields({ ...withExercise({ hnit: 'Look' }), secton: 1 }), ['The lesson: there is no field “secton”', 'e: there is no field “hnit”']);
  assert.deepEqual(unknownFields(withQuestion({ voise: 'a.mp3' })), ['e question 1: there is no field “voise”']);
  const part = { title: 's', tset: true, exercises: [exercise] };  // would be no test
  assert.deepEqual(unknownFields(lesson({ sections: [part] })), ['s: there is no field “tset”']);
  const text = readFileSync(new URL('../FORMAT.md', import.meta.url), 'utf8');
  assert.deepEqual(Object.values(FIELDS).flat().filter(field => !text.includes(`\`${field}\``) && !text.includes(`"${field}"`)), []);
});

test('the tool checks a whole folder, and ends with an error when something is wrong', t => {
  const folder = mkdtempSync(join(tmpdir(), 'lessons-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const write = files => { for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(folder, path)), { recursive: true }); writeFileSync(join(folder, path), text); } };
  const check = () => { const { status, stdout } = spawnSync('node', [fileURLToPath(new URL('../tools/check.js', import.meta.url)), folder], { encoding: 'utf8' }); return [status, stdout.replaceAll(join(folder, 'courses/'), '').trim().split('\n')]; };
  write({ 'courses/c/course.json': JSON.stringify(course), 'courses/c/l/lesson.json': JSON.stringify(lesson()), 'courses/c/own/lesson.json': JSON.stringify(lesson({ id: 'own', title: 'Mine' })) });
  assert.deepEqual(check(), [0, ['C, L: 1 questions', 'C, Mine: 1 questions', '0 problems']]);
  write({ 'courses/c/l/lesson.json': JSON.stringify(withExercise({ hnit: 'Look' })), 'courses/c/own/lesson.json': JSON.stringify(lesson()), 'courses/d/course.json': '{ broken', 'courses/e/course.json': 'null' });
  const [status, lines] = check();
  assert.equal(status, 1);
  const expected = [
    'c/l/lesson.json: e: there is no field “hnit”', 'c/own/lesson.json: another lesson has the id l', 'c/own/lesson.json: its id is l, but it should be own',
    'd/course.json: ', 'e/course.json: format should be 1',
  ];
  for (const part of expected) assert(lines.some(line => line.startsWith(part)), `${part} in ${lines.join('\n')}`);
  // All mistakes in one lesson at once, and none of these stops the tool.
  const several = { ...withQuestion({ a: ['c'], voise: 'a.mp3' }), id: 'x' };
  write({ 'courses/c/l/lesson.json': JSON.stringify(several), 'courses/c/own/lesson.json': 'null' });
  const all = check()[1].filter(line => line.startsWith('c/l/')).map(line => line.replace('c/l/lesson.json: ', ''));
  assert.deepEqual(all, ['e question 1: “c” is not one of the options', 'e question 1: there is no field “voise”', 'its id is x, but it should be l']);
  for (const sections of [undefined, 'x', [null, 5], [{ exercises: [null, 'x'] }], [{ exercises: [{ items: [null, 'x'] }] }]]) {
    write({ 'courses/c/l/lesson.json': JSON.stringify(lesson({ sections })) });
    const [status, said] = check(); assert.equal(status, 1); assert(said.at(-1).endsWith('problems'));
  }
});
