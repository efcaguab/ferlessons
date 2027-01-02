// Finding mistakes in a course or a lesson, and the tool that does it before a lesson goes online. No browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { problemsInCourse, problemsInLesson, unknownFields } from '../mistakes.js';

const course = { format: 1, id: 'c', title: 'C', language: 'cs', lessons: [{ id: 'l', file: 'l/lesson.json' }] };
const question = { id: '1', q: 'x {}', a: ['a'] }, exercise = { id: 'e', source: 's', task: 't', kind: 'pick', options: ['a', 'b'], items: [question] };
// A lesson with one exercise and one question, and something changed in one of them.
const lesson = more => ({ format: 1, id: 'l', title: 'L', sections: [{ title: 's', exercises: [exercise] }], ...more });
const withExercise = more => lesson({ sections: [{ title: 's', exercises: [{ ...exercise, ...more }] }] });
const withQuestion = (more, kind = 'pick') => withExercise({ kind, items: [{ ...question, ...more }] });

test('a lesson without mistakes has none', () => {
  const other = [
    lesson({ number: 3, about: 'What it is for' }), withExercise({ with: true, added: true, unkeyed: true, from: 'A guide', hint: 'Look', text: 'Tea 20', textTitle: 'Menu', audio: 'a.mp3', listen: true }),
    withQuestion({ a: [['a', 'b']], image: 'a.jpg', voice: 'a.mp3' }), withQuestion({ q: '' }), withQuestion({ q: 'x' }, 'type'), withQuestion({ a: ['One', 'Two', 'One'] }, 'order'), withQuestion({ a: undefined }, 'self'),
  ];
  for (const l of [lesson(), ...other]) { assert.deepEqual(problemsInLesson(l), []); assert.deepEqual(unknownFields(l), []); }
  assert.deepEqual(problemsInCourse(course), []);
});

test('each mistake in a lesson is named once', () => {
  const wrong = [
    { format: 1, id: 'l', title: 'L' }, lesson({ id: undefined }), lesson({ id: 'a/b' }), lesson({ title: '' }), lesson({ format: 2 }), lesson({ about: 5 }), lesson({ sections: {} }), lesson({ sections: [null] }),
    lesson({ sections: [{ title: 's', exercises: [null] }] }), lesson({ sections: [{ title: 's', exercises: [exercise, exercise] }] }), lesson({ sections: [{ title: 's', test: 'yes', exercises: [exercise] }] }),
    ...[{ id: 'a b' }, { kind: 'draw' }, { task: undefined }, { hint: 5 }, { tip: ['a'] }, { from: {} }, { write: ['a'] }, { with: 'x' }, { added: 1 }, { audio: 'a.mp3', listen: 'yes' }, { listen: true }, { textTitle: 'Menu' }, { text: 'Tea 20', textTitle: 5 }, { text: 'Tea 20', textTitle: '' },
      { options: 'ab' }, { options: [1, 2] }, { audio: 5 }, { audio: 'a.jpg' }, { items: [] }, { items: 'abc' }, { items: [null] }, { items: [question, question] },
      { kind: 'self', write: 'a' }, { kind: 'self', write: [1] }].map(withExercise),
    ...[{ id: undefined }, { id: 1 }, { q: undefined }, { q: 5 }, { a: undefined }, { a: 'a' }, { a: [] }, { a: [[]] }, { a: [3] }, { a: ['c'] }, { a: ['a', 'b'] }, { q: '{} {}' },
      { options: 'ab' }, { options: ['a'] }, { options: ['a', 'b', 'a'] }, { image: 'a.bmp' }, { image: 5 }, { voice: 'a.jpg' }, { voice: 3 }].map(more => withQuestion(more)),
    withQuestion({ a: 'text' }, 'self'), withQuestion({ a: ['one', 'two'] }, 'self'), withQuestion({ a: [['one', 'two']] }, 'order'),
  ];
  for (const l of wrong) assert.equal(problemsInLesson(l).length, 1, `${JSON.stringify(l)}: ${problemsInLesson(l).join('; ')}`);
  assert(problemsInLesson(null).length);
  assert.deepEqual(problemsInLesson(withQuestion({ image: 'no.jpg' }), () => false), ['e question 1: no file no.jpg']);
});

test('a rule is how one line of the grammar box begins', () => {
  const problems = (rule, note) => problemsInLesson(withExercise({ note, items: [{ ...question, rule }] }));
  const note = 'Vidím…\nMa: psa\nF: kočku\n\nF: also this';
  for (const rule of ['Ma:', ['Ma:', 'Vidím'], []]) assert.deepEqual(problems(rule, note), []);
  assert.deepEqual(problems(['Ma:', 'N:', 'F:'], note), ['e question 1: “N:” should be how one line of the note begins', 'e question 1: “F:” should be how one line of the note begins']);
  assert.deepEqual(problems('Ma:'), ['e question 1: “Ma:” should be how one line of the note begins']);
  for (const rule of ['', 5, [5], null]) assert.deepEqual(problems(rule, note), ['e question 1: rule should be a text, or a list of texts']);
});

test('each mistake in a list of lessons is named', () => {
  for (const wrong of [null, {}, { ...course, id: undefined }, { ...course, lessons: undefined }, { ...course, lessons: [null] }, { ...course, format: 2 }]) assert(problemsInCourse(wrong).length);
});

test('a typing mistake in the name of a field is found, and FORMAT.md explains every field', () => {
  assert.deepEqual(unknownFields({ ...withExercise({ hnit: 'Look' }), secton: 1 }), ['The lesson: there is no field “secton”', 'e: there is no field “hnit”']);
  assert.deepEqual(unknownFields(withQuestion({ voise: 'a.mp3' })), ['e question 1: there is no field “voise”']);
  const known = readFileSync(new URL('../mistakes.js', import.meta.url), 'utf8').match(/const FIELDS = {([^]*?)\n};/)[1], text = readFileSync(new URL('../FORMAT.md', import.meta.url), 'utf8');
  assert.deepEqual([...known.matchAll(/'(\w+)'/g)].map(([, field]) => field).filter(field => !text.includes(`\`${field}\``) && !text.includes(`"${field}"`)), []);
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
  for (const part of ['c/l/lesson.json: e: there is no field “hnit”', 'c/own/lesson.json: another lesson has the id l', 'c/own/lesson.json: its id is l, but it should be own', 'd/course.json: ', 'e/course.json: format should be 1']) assert(lines.some(line => line.startsWith(part)), `${part} in ${lines.join('\n')}`);
});
