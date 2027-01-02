// The rules without a browser: checking, when a question comes back, and the format.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSet, alike, choicesFor, dayOf, daysOf, doneOn, dueOn, fromExercise, grade, lessonNow, MOST_CHOICES, MOST_ROWS, rowsOf, stateOf, statesOf, unanswered, weekOf } from '../rules.js';
import { problemsIn, problemsInCourse, readAnswers, together, writeAnswers } from '../format.js';

const at = (day, hour = 12) => new Date(2027, 0, day, hour).getTime();
const after = (...answers) => { const s = stateOf(answers.map(([day, r, hour]) => ({ t: at(day, hour), r }))); return s.due - dayOf(at(answers.at(-1)[0])); };

test('capitals, punctuation and spaces make no difference, accents do', () => {
  assert.equal(grade(['petr  pije limonádu'], ['Petr pije limonádu.']), 'right');
  assert.equal(grade(['cernou kavu'], ['černou kávu']), 'accents');
  assert.equal(grade(['černá káva'], ['černou kávu']), 'wrong');
  assert.equal(grade(['piji'], [['piju', 'piji']]), 'right');
  assert.equal(grade(['To', 'dobre'], ['To', 'dobré']), 'accents');
  assert.equal(grade(['Ta', 'dobre'], ['To', 'dobré']), 'wrong');
  assert.equal(grade([''], ['je']), 'wrong');
  assert.equal(grade(['c\u030Cerny\u0301'], ['černý']), 'right', 'some keyboards write an accent as a separate sign');
});

test('a question comes back later each time you know it, and soon after a miss', () => {
  assert.equal(after([1, 'right']), 7);
  assert.equal(after([1, 'right'], [8, 'right']), 21);
  assert.equal(after([1, 'right'], [8, 'right'], [29, 'right']), 60);
  assert.equal(after([1, 'accents']), 1);
  assert.equal(after([1, 'wrong', 9], [1, 'right', 10]), 1, 'put right the same day');
  assert.equal(after([1, 'wrong', 9], [1, 'right', 10], [2, 'right']), 3);
  assert.equal(after([1, 'right'], [8, 'wrong', 9], [8, 'right', 10]), 1);
});

test('a miss that was never put right is due at once', () => assert.equal(after([1, 'wrong']), 0));
test('practising too early changes nothing, unless you miss', () => {
  assert.equal(after([1, 'right'], [3, 'right']), 5);
  assert.equal(after([1, 'right'], [3, 'accents']), 1);
});

test('new questions keep the order of the book, and the longest overdue come first', () => {
  const questions = ['a', 'b', 'c'].map(key => ({ key })), states = new Map([['a', { due: 9 }], ['c', { due: 3 }]]);
  assert.deepEqual(unanswered(questions, states).map(q => q.key), ['b']);
  assert.deepEqual(dueOn(questions, states, 9).map(q => q.key), ['c', 'a']);
  assert.deepEqual(dueOn(questions, states, 8).map(q => q.key), ['c']);
});

test('you stay in the lesson of your last answer, also when others are added around it', () => {
  const [one, three, four] = ['1', '3', '4'].map(id => ({ id, questions: ['a', 'b'].map(q => ({ key: id + q })) }));
  const all = [one, three, four], now = (...answered) => lessonNow(all, new Map(answered.map((key, t) => [key, { first: t + 1 }])))?.id;
  assert.equal(now(), '1');
  assert.equal(now('3a'), '3');
  assert.equal(now('1a', '3a'), '3');
  assert.equal(now('3a', '1a'), '1', 'you opened the earlier one');
  assert.equal(now('3a', '3b'), '4', 'done, so the next');
  assert.equal(now('3a', '4a', '4b'), '1', 'after the last, from the start');
  assert.equal(now('1a', '1b', '3a', '3b', '4a', '4b'), undefined);
  assert.equal(lessonNow([], new Map()), undefined);
});

test('an exercise that you choose goes on into the next ones', () => {
  const all = ['a1', 'a2', 'b1', 'b2', 'c1'].map(key => ({ key })), a = all.slice(0, 2), known = (...keys) => new Map(keys.map(key => [key, { level: 2, due: 9 }]));
  const keys = (...args) => fromExercise(...args).map(q => q.key).join(' ');
  assert.equal(keys(a, all, known()), 'a1 a2 b1 b2 c1');
  assert.equal(keys(a, all, known('a1', 'b1')), 'a2 b2 c1');
  assert.equal(keys(a, all, known('a1', 'a2')), 'a1 a2 b1 b2 c1', 'all known, so again');
  assert.equal(keys(all.slice(4), all, known('a1')), 'c1');
});

test('a test stays out of the review until it is finished, and keeps its order when you take it again', () => {
  const section = { title: 'Test', test: true }, questions = ['a', 'b'].map(key => ({ key, section }));
  const miss = { q: 'a', t: Date.now(), r: 'wrong', a: 'x' }, half = statesOf([miss]), done = statesOf([miss, { q: 'b', t: Date.now(), r: 'right' }]), today = dayOf(Date.now());
  assert.deepEqual(dueOn(questions, half, today), []);
  assert.deepEqual(dueOn(questions, done, today), [questions[0]]);
  assert.deepEqual(half.get('a').last, miss);
  assert.deepEqual(fromExercise([...questions].reverse(), questions, done).map(q => q.key), ['b', 'a']);
});

test('the whole list of choices is there when it fits', () => {
  const words = ['jablko', 'hruška', 'švestka', 'třešeň', 'malina', 'jahoda', 'meruňka', 'broskev', 'rybíz', 'angrešt', 'ostružina', 'borůvka'];
  assert(rowsOf(words) <= MOST_ROWS);
  assert.deepEqual(choicesFor({ options: words, a: ['malina'] }), words);
  assert.equal(rowsOf(['a']), 1);
  assert.equal(rowsOf(['x'.repeat(60)]), 2);
  assert.equal(rowsOf(['a', 'x'.repeat(60), 'a']), 4);
});

test('a longer list is cut to what is right and the choices most like it', () => {
  const near = ['Vidím starou ženu.', 'Vidím starou školu.', 'Vidím starého muže.', 'Vidím starou knihu.', 'Vidím novou ženu.'];
  const far = Array.from({ length: 12 }, (_, i) => `${i} krát bych chtěl jet do Brna`);
  const options = [...far.slice(0, 6), ...near, 'Vidím mladou ženu.', ...far.slice(6)], question = { options, a: ['Vidím mladou ženu.'] };
  assert(rowsOf(options) > MOST_ROWS);
  for (let i = 0; i < 20; i++) assert.deepEqual(choicesFor(question), [...near, 'Vidím mladou ženu.']);  // in the order of the book
  // All that is right stays, and with more than one gap the whole list.
  const two = choicesFor({ options, a: [[far[11], near[0]]] });
  assert.equal(two.length, MOST_CHOICES);
  assert(two.includes(far[11]) && two.includes(near[0]));
  assert.equal(choicesFor({ options, a: [far] }).length, far.length + 3);
  assert.equal(choicesFor({ options, a: [near[0], near[1]] }).length, options.length);
});

test('choices look alike by their letters, also at the beginning and the end of a word', () => {
  assert.equal(alike('Káva', 'kava'), 1);
  assert.equal(alike('pes', 'dům'), 0);
  assert(alike('nová', 'stará') > alike('nová', 'starý'));
  assert(alike('nový', 'nové') > alike('nový', 'mladé'));
});

test('answers survive a file, and two devices go together', () => {
  const one = [{ q: 'x', t: 1, r: 'right' }], two = [{ q: 'x', t: 1, r: 'wrong' }, { q: 'y', t: 0, r: 'wrong', a: '“č”' }];
  assert.deepEqual(readAnswers(writeAnswers('d', two)), two);
  assert.deepEqual(readAnswers(writeAnswers('d', [])), []);
  assert.deepEqual(together(one, two), [two[1], one[0]]);
});

test('a damaged answer in a file is left out, and a file from a newer version is not read', () => {
  const good = { q: 'x', t: 1, r: 'right' }, file = (format, ...answers) => JSON.stringify({ format, device: 'd', answers });
  assert.deepEqual(readAnswers(file(1, null, good, {}, { ...good, q: 5 }, { ...good, t: '1' }, { q: 'x', t: 1 })), [good]);
  assert.throws(() => readAnswers(file(2, good)), /newer version/);
});

test('an answer that was counted as right on another device is right here too', () => {
  const miss = { q: 'a', t: 1, r: 'wrong' }, right = { q: 'a', t: 1, r: 'right' };
  for (const lists of [[[miss], [right]], [[right], [miss]]]) assert.deepEqual(together(...lists), [right]);
});

test('mistakes in a lesson are found', () => {
  const lesson = items => ({ format: 1, id: 'l', title: 'L', sections: [{ title: 's', exercises: [{ id: 'e', source: 's', task: 't', kind: 'pick', options: ['a', 'b'], items }] }] });
  assert.deepEqual(problemsIn(lesson([{ id: '1', q: 'x {}', a: ['a'] }])), []);
  for (const item of [{ id: '1', q: 'x {}', a: ['c'] }, { id: '1', q: '{} {}', a: ['a'] }, { q: 'x', a: ['a'] }, { id: '1', q: 'x' }]) assert.equal(problemsIn(lesson([item])).length, 1);
  for (const item of [{ id: '1', q: 'x', a: [3] }, { id: '1', q: 'x', a: ['a'], options: ['a'] }, { id: '1', q: 'x', a: ['a'], image: 'a.bmp' }, { id: '1', q: 'x', a: ['a'], voice: 'a.jpg' }, { id: '1', q: 'x', a: ['a'], voice: 3 }]) assert(problemsIn(lesson([item])).length, JSON.stringify(item));
  const self = a => problemsIn({ ...lesson([]), sections: [{ title: 's', exercises: [{ id: 'e', source: 's', task: 't', kind: 'self', items: [{ id: '1', q: 'x', a }] }] }] });
  assert.deepEqual([self(['text']), self(undefined)], [[], []]);
  assert.equal(self('text').length, 1);
  assert.equal(problemsIn({ ...lesson([{ id: '1', q: 'x', a: ['a'] }]), about: 5 }).length, 1);
  for (const more of [{ hint: 5 }, { tip: ['a'] }, { from: {} }, { write: ['a'] }, { with: 'x' }, { textTitle: 'Menu' }, { text: 'Tea 20', textTitle: 5 }, { text: 'Tea 20', textTitle: '' }, { kind: 'self', write: 'a' }, { kind: 'self', write: [1] }]) {
    const wrong = lesson([{ id: '1', q: 'x', a: ['a'] }]);
    Object.assign(wrong.sections[0].exercises[0], more);
    assert.equal(problemsIn(wrong).length, 1, JSON.stringify(more));
  }
  assert.equal(problemsIn({ format: 1, id: 'l', title: 'L' }).length, 1);
  assert.equal(problemsIn(lesson([{ id: '1', q: 'x', a: ['a'], image: 'no.jpg' }]), () => false).length, 1);
  const course = { format: 1, id: 'c', title: 'C', language: 'cs', lessons: [{ id: 'l', file: 'l/lesson.json' }] };
  assert.deepEqual(problemsInCourse(course), []);
  for (const wrong of [null, {}, { ...course, id: undefined }, { ...course, lessons: undefined }, { ...course, lessons: [null] }, { ...course, format: 2 }]) assert(problemsInCourse(wrong).length);
});

test('an exercise goes on one screen when it has at least four short questions', () => {
  const items = ['1', '2', '3', '4'].map(id => ({ id, q: 'Co?', a: ['ano'] })), e = { kind: 'pick', options: ['ano', 'ne'], items }, long = ['Vidím starou ženu.', 'Vidím starou školu.', 'Vidím psa.', 'Jedu domů.', 'Nevím nic.'];
  for (const more of [{}, { kind: 'type' }, { kind: 'self' }, { kind: 'self', write: [] }, { text: 'Ahoj', audio: 'a.mp3' }]) assert(isSet({ ...e, ...more }), JSON.stringify(more));
  for (const more of [{ items: items.slice(1) }, { kind: 'order' }, { options: long }, { text: 'Ahoj' }, { items: [...items, { id: '5', q: '', a: ['ano'], image: 'a.jpg' }] },
    { kind: 'self', write: ['jídlo', 'pití'] }, { kind: 'self', items: items.map(({ id, q }) => ({ id, q })) }, { items: [...items, { id: '5', q: 'Co?', a: ['ano'], options: long }] }]) assert(!isSet({ ...e, ...more }), JSON.stringify(more));
});

test('the goal counts different questions of a day, right or wrong, and a week starts on Monday', () => {
  const day = dayOf(at(1)), days = daysOf([['a', 1, 'wrong'], ['a', 1, 'right'], ['b', 1, 'wrong'], ['a', 2, 'right']].map(([q, d, r]) => ({ q, t: at(d), r })));
  assert.deepEqual([doneOn(days, day), doneOn(days, day + 1), doneOn(days, day + 2)], [2, 1, 0]);
  // 1 January 2027 was a Friday, and 4 January a Monday.
  assert.deepEqual(weekOf(day), [-4, -3, -2, -1, 0, 1, 2].map(n => day + n));
  assert.equal(weekOf(day + 3)[0], day + 3);
  assert.equal(weekOf(day + 2)[0], day - 4);
});
