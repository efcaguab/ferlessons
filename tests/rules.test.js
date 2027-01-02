// The rules: checking an answer, when a question comes back, and what there is to do next. No browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSet, alike, answerTo, asRight, choicesFor, dayOf, daysOf, doneOn, dueOn, fromExercise, grade, inTurn, lessonNow, letterByLetter, MOST_BACK, MOST_CHOICES, MOST_ROWS, rowsOf, stateOf, statesOf, toContinue, unanswered, weekOf } from '../rules.js';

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

test('an answer keeps what you gave when it was not right, and what you wrote for yourself', () => {
  const question = kind => ({ key: 'course/l01/a/1', exercise: { kind } }), q = 'course/l01/a/1';
  assert.deepEqual(answerTo(question('type'), 'wrong', ['ma', 'jsou'], 5), { q, t: 5, r: 'wrong', a: 'ma / jsou' });
  assert.deepEqual(answerTo(question('type'), 'right', ['má', 'jsem'], 5), { q, t: 5, r: 'right' });
  assert.deepEqual(answerTo(question('self'), 'right', ['Venku prší.'], 5), { q, t: 5, r: 'right', a: 'Venku prší.' });
  assert.deepEqual(answerTo(question('self'), 'right', undefined, 5), { q, t: 5, r: 'right' }, 'said out loud');
  assert.deepEqual(asRight({ q, t: 5, r: 'wrong', a: 'ma / jsou' }), { q, t: 5, r: 'right' }, 'the time says that it is the same answer');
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

// For what came back: `n` questions of an exercise, and what the app knows about them: the level, and the days in January
// when they were last seen, come back and were first seen.
const of = (id, n, kind = 'pick') => { const exercise = { id, kind }; return Array.from({ length: n }, (_, i) => ({ key: `${id}${i + 1}`, exercise })); };
const known = (questions, level, seen, due = 10, first = 1) => questions.map(q => [q.key, { level, due: dayOf(at(due)), first: at(first), last: { t: at(seen) } }]);
const keysOf = questions => questions.map(q => q.key).join(' '), TENTH = dayOf(at(10));

test('of what came back, misses come first, and then one question from each exercise in turn', () => {
  const a = of('a', 4), b = of('b', 2), c = of('c', 2), s = of('s', 1, 'self'), all = [...a, ...b, ...s, ...c];
  const states = new Map([...known(a, 2, 5), ...known(b, 3, 3), ...known(s, 0, 9), ...known(c, 0, 9)]);
  assert.equal(keysOf(inTurn(all, states, TENTH)), 'c1 c2 s1 b1 a1 b2 a2 a3 a4', 'speaking after the other misses, and b before a because you saw it longer ago');
  assert.equal(keysOf(inTurn(all, states, TENTH - 1)), '');
});

test('an exercise that you saw earlier today waits for the others, and what you missed and had right once since is still a miss', () => {
  const a = of('a', 3), b = of('b', 3);
  const states = new Map([...known(a.slice(0, 1), 3, 10, 31), ...known(a.slice(1), 2, 4), ...known(b.slice(0, 2), 2, 6), ...known(b.slice(2), 1, 6)]);
  assert.equal(keysOf(inTurn([...a, ...b], states, TENTH)), 'b3 b1 a2 b2 a3');
});

test('“Continue” starts with at most ten that came back in a day, but with every miss', () => {
  const a = of('a', 30), c = of('c', 12), lessons = [{ questions: [...a, ...c, ...of('new', 1)] }], back = states => keysOf(toContinue(lessons, new Map(states), TENTH).back);
  const waiting = known(a.slice(8), 2, 3), seen = known(a.slice(0, 8), 3, 10, 31);
  assert.equal(back(waiting).split(' ').length, MOST_BACK);
  assert.equal(back([...waiting, ...seen]), 'a9 a10', 'eight came earlier today');
  assert.equal(back([...waiting, ...seen, ...known(c.slice(0, 4), 0, 9)]), 'c1 c2 c3 c4');
  assert.equal(back([...waiting, ...seen, ...known(c, 0, 9)]), keysOf(c.slice(0, 10)), 'never more than ten in one go');
  assert.equal(back([...waiting, ...known(a.slice(0, 8), 2, 10, 17, 10)]).split(' ').length, MOST_BACK, 'new ones of today don’t count');
});

test('“Continue” goes on with the new questions, and then with all else that came back when nothing else is new', () => {
  const a = of('a', 15), b = of('b', 2), c = of('c', 1), lessons = [a, b, c].map((questions, i) => ({ id: `${i + 1}`, questions })), states = known(a, 2, 3);
  const go = (...more) => { const { lesson, back, fresh, rest } = toContinue(lessons, new Map(more.flat()), TENTH); return [lesson?.id, back.length, keysOf(fresh), rest.length]; };
  assert.deepEqual(go(states), ['2', 10, 'b1 b2', 0], 'the next lesson is new too, so the rest waits');
  assert.deepEqual(go(states, known(c, 2, 2, 30)), ['2', 10, 'b1 b2', 5]);
  assert.deepEqual(go(states, known(c, 2, 2, 30), known(b, 2, 3)), [undefined, 17, '', 0]);
  assert.deepEqual(go(), ['1', 0, keysOf(a), 0]);
  assert.deepEqual(toContinue([], new Map(), TENTH), { lesson: undefined, back: [], fresh: [], rest: [] });
});

test('an exercise that you choose goes on into the next ones', () => {
  const all = ['a1', 'a2', 'b1', 'b2', 'c1'].map(key => ({ key })), a = all.slice(0, 2), known = (...keys) => new Map(keys.map(key => [key, { level: 2, due: 9 }]));
  const keys = (...args) => fromExercise(...args).map(q => q.key).join(' ');
  assert.equal(keys(a, all, known()), 'a1 a2 b1 b2 c1');
  assert.equal(keys(a, all, known('a1', 'b1')), 'a2 b2 c1');
  assert.equal(keys(a, all, known('a1', 'a2')), 'a1 a2 b1 b2 c1', 'all known, so again');
  assert.equal(keys(all.slice(4), all, known('a1')), 'c1');
});

test('the misses of a test come back only when it is finished, and it keeps its order when you take it again', () => {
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

test('two texts are compared letter by letter, without capitals and punctuation', () => {
  const look = (...texts) => { const { one, two, common } = letterByLetter(...texts); return [...[one, two].map(parts => parts.map(p => p.differs ? `[${p.text}]` : p.text).join('')), Math.round(100 * common)]; };
  assert.deepEqual(look('polevka', 'polévku'), ['pol[e]vk[a]', 'pol[é]vk[u]', 71]);
  assert.deepEqual(look('dám si osum piv', 'Dám si osm piv!'), ['dám si os[u]m piv', 'Dám si osm piv!', 93]);
  assert.deepEqual(look('čaj'.normalize('NFD'), 'čaje'), ['čaj', 'čaj[e]', 86], 'an accent can be a sign of its own');
  assert.deepEqual(look('', 'ano'), ['', '[ano]', 0]); assert.deepEqual(look('', ''), ['', '', 0]);
});

test('choices look alike by their letters, also at the beginning and the end of a word', () => {
  assert.equal(alike('Káva', 'kava'), 1);
  assert.equal(alike('pes', 'dům'), 0);
  assert(alike('nová', 'stará') > alike('nová', 'starý'));
  assert(alike('nový', 'nové') > alike('nový', 'mladé'));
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
