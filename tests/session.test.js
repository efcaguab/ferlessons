// A practice session: what comes next, when a miss comes back, how a test goes, and the score. No browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { questionsIn } from '../format.js';
import { Session } from '../session.js';
import { anyOf, chance } from './helpers/chance.js';
import { exercise, question, section } from './helpers/lessons.js';

// An exercise with so many questions. With a picture each question has its own screen, and without one they share it.
const many = (id, n, more) => exercise(id, { items: Array.from({ length: n }, (_, i) => question(String(i + 1), 'Jedna', 'ano')), ...more });
const single = (id, n, more) => { const e = many(id, n, more); return { ...e, items: e.items.map(i => ({ ...i, image: 'a.jpg' })) }; };
const speaking = (id, n) => single(id, n, { kind: 'self' });
const all = (...sections) => questionsIn({ id: 'c' }, { id: 'l1', sections });
const from = (...exercises) => all(section('S', exercises));
const nameOf = q => q.exercise.id + q.id;  // such as a1, for question 1 of exercise a

// Goes through a session, and says what was on each screen: one question, or several in brackets, and the score of a test,
// after which the misses are asked again. `misses` has what you miss, twice if it is there twice, and `skipped` what you
// leave without an answer on a shared screen.
function play(session, { misses = '', skipped = '' } = {}) {
  const left = misses.split(' ');
  return walk(session, q => {
    if (skipped.split(' ').includes(nameOf(q))) return null;
    return left.includes(nameOf(q)) ? left.splice(left.indexOf(nameOf(q)), 1) && 'wrong' : 'right';
  }).join(' ');
}
// The same with any answers: `answer(question)` gives a result, or null to skip it.
function walk(session, answer) {
  const screens = [];
  while (screens.length < 1000) {
    if (session.testIsOver) {
      const { results } = session.endTest(), wrong = [...results].filter(([, a]) => a.r === 'wrong').map(([q]) => q);
      screens.push(`${results.size - wrong.length}/${results.size}`);
      session.askAgain(wrong);
      continue;
    }
    const questions = session.take(), [first] = questions;
    if (!first) return screens;
    if (session.sharesScreen(first)) {
      const results = new Map(questions.map(q => [q, answer(q)])), those = r => questions.filter(q => results.get(q) === r);
      for (const [q, r] of results) if (r) session.count(q, r);
      session.skip(those(null));
      session.askAgain(those('wrong'));
      screens.push(`(${questions.map(nameOf).join(' ')})`);
    } else {
      const r = answer(first) ?? 'right';
      if (session.inTest(first) && first.exercise.kind !== 'self') session.note(first, { q: first.key, t: 1, r }); else session.answer(first, r);
      screens.push(nameOf(first));
    }
  }
  throw new Error(`It never ends: ${screens.slice(0, 50).join(' ')} …`);
}

test('the number of a question in its exercise goes up by one each time, whatever you did before', () => {
  const numbers = (session, missed = []) => {
    const all = [];
    for (let [q] = session.take(); q; [q] = session.take()) {
      all.push(session.askedBefore(q) ? 'once more' : session.back.has(q) ? 'back' : session.numberOf(q));
      session.answer(q, missed.includes(nameOf(q)) && !session.askedBefore(q) ? 'wrong' : 'right');
    }
    return all;
  };
  const questions = from(single('a', 7)), [one, two, ...others] = questions;
  assert.deepEqual(numbers(new Session(questions.slice(1)), ['a3']), [2, 3, 4, 5, 6, 7, 'once more'], 'the first one was on another day');
  assert.deepEqual(numbers(new Session([one, ...others, two], { back: [one, two] })), ['back', 3, 4, 5, 6, 7, 'back']);
});

test('a miss comes back after four others, or at the end when fewer are left, until you get it right', () => {
  assert.equal(play(new Session(from(single('a', 7))), { misses: 'a1 a6' }), 'a1 a2 a3 a4 a5 a1 a6 a7 a6');
  assert.equal(play(new Session(from(single('a', 6))), { misses: 'a1 a1 a1' }), 'a1 a2 a3 a4 a5 a1 a6 a1 a1');
});

test('short questions share a screen, the misses come back at once, and another miss waits until they are done', () => {
  assert.equal(play(new Session(from(many('a', 4), single('b', 1))), { misses: 'a2 a4' }), '(a1 a2 a3 a4) (a2 a4) b1');
  assert.equal(play(new Session(from(single('a', 2), many('b', 5), single('c', 2))), { misses: 'a1' }), 'a1 a2 (b1 b2 b3 b4 b5) a1 c1 c2');
  assert.equal(play(new Session(from(single('a', 5), many('b', 4))), { misses: 'a1' }), 'a1 a2 a3 a4 a5 a1 (b1 b2 b3 b4)', 'just before them is fine');
  assert.equal(play(new Session(from(many('a', 4), many('b', 4)))), '(a1 a2 a3 a4) (b1 b2 b3 b4)', 'each exercise has its own screen');
  assert.equal(play(new Session(from(many('a', 3)))), 'a1 a2 a3', 'too few to share one');
});

test('a speaking question comes back too, but not when it is the last one: then it waits for another day', () => {
  const session = new Session(from(speaking('a', 2)));
  assert.equal(play(session, { misses: 'a1' }), 'a1 a2 a1');
  assert.deepEqual(session.summary(), { asked: 0, right: 0, missed: [], skipped: 0, later: 0 }, 'there is nothing to get right, so no score');
  const last = new Session(from(speaking('a', 2)));
  assert.equal(play(last, { misses: 'a2' }), 'a1 a2');
  assert.equal(last.summary().later, 1);
  const before = new Session(all(section('S', [speaking('a', 1)]), section('Test', [many('t', 2)], { test: true })));
  assert.equal(play(before, { misses: 'a1' }), 'a1 t1 t2 2/2');
  assert.equal(before.summary().later, 1, 'the last one before a test');
});

test('the score counts what you had right the first time', () => {
  const session = new Session(from(single('a', 3), speaking('b', 1)));
  play(session, { misses: 'a1' });
  const { missed, ...rest } = session.summary();
  assert.deepEqual(rest, { asked: 3, right: 2, skipped: 0, later: 0 });
  assert.deepEqual(missed.map(nameOf), ['a1']);
});

test('“Count as right” takes the miss back, but not when it was missed before', () => {
  const session = new Session(from(single('a', 3)));
  const [first] = session.take();
  session.answer(first, 'wrong'); session.forgive(first);
  assert.equal(play(session), 'a2 a3', 'it doesn’t come back');
  assert.equal(session.summary().right, 3);
  const other = new Session(from(single('a', 1)));
  for (let i = 0; i < 2; i++) other.answer(other.take()[0], 'wrong');
  const [again] = other.queue; other.forgive(again);
  assert.deepEqual([other.take(), other.summary().right], [[], 0]);
});

test('what you skip stays new, and what you missed and then skip is for another day', () => {
  const session = new Session(from(many('a', 5)));
  play(session, { skipped: 'a4 a5' });
  assert.deepEqual(session.summary(), { asked: 3, right: 3, missed: [], skipped: 2, later: 0 });
  const other = new Session(from(many('a', 4))), questions = other.take();
  for (const q of questions) other.count(q, 'wrong');
  other.askAgain(questions); other.skip(other.take());
  assert.deepEqual([other.summary().skipped, other.summary().later], [0, 4]);
});

test('a test gives its results at the end, and then asks the misses again', () => {
  const questions = all(section('S', [single('a', 1)]), section('Test', [many('t', 4), speaking('s', 1)], { test: true }), section('S2', [single('b', 1)]));
  const session = new Session(questions);
  assert.equal(play(session, { misses: 'a1 t1 t3 s1' }), 'a1 a1 t1 t2 t3 t4 s1 2/4 t1 t3 b1', 'a miss from before doesn’t come in the middle');
  assert.deepEqual([session.summary().asked, session.summary().later], [2, 1], 'a test has its own score');
});

test('after the results of a test there is more when questions are left, or the last screen has something to say', () => {
  const test = section('Test', [speaking('s', 1)], { test: true });
  const goesOn = (result, before, ...after) => {
    const session = new Session(all(section('S', before), test, section('S2', after)));
    for (let q; ([q] = session.take()) && !session.test;) if (result === 'skipped') session.skip([q]); else session.answer(q, 'right');
    session.answer(session.all.find(q => q.section.test), result === 'wrong' ? 'wrong' : 'right');
    session.endTest();
    return session.goesOn;
  };
  assert.equal(goesOn('right', []), false);
  assert.equal(goesOn('right', [], single('a', 1)), true);
  assert.equal(goesOn('right', [single('a', 1)]), true, 'the score');
  assert.equal(goesOn('skipped', [single('a', 1)]), true, 'what you skipped');
  assert.equal(goesOn('wrong', []), true, 'what is for another day');
});

test('when you stopped a test half way, the results have the answers from before too', () => {
  const questions = all(section('Test', [speaking('s', 1), many('t', 4)], { test: true }), section('S', [single('a', 1)]));
  const before = { s1: 'right', t1: 'wrong', t2: 'right', a1: 'wrong' };
  const states = new Map(questions.filter(q => nameOf(q) in before).map(q => [q.key, { last: { q: q.key, t: 1, r: before[nameOf(q)] } }]));
  const session = new Session(questions.slice(3, 5), { states, all: questions });
  assert.equal(play(session, { misses: 't3' }), 't3 t4 2/4 t1 t3', 'not speaking, and nothing from outside the test');
});

test('the answers of a test that you take again are saved at the end', () => {
  const everything = all(section('Test', [many('t', 2)], { test: true }), section('S', [single('a', 1)])), questions = everything.slice(0, 2);
  const answer = q => ({ q: q.key, t: 1, r: 'right' });
  const known = new Map(questions.map(q => [q.key, { last: answer(q) }]));
  for (const [states, now] of [[new Map(), true], [known, false]]) {
    const session = new Session(questions, { states, all: everything });
    for (let i = 0; i < 2; i++) { const [q] = session.take(); assert.equal(session.note(q, answer(q)), now); }
    assert.deepEqual(session.endTest().unsaved, now ? [] : questions.map(answer));
  }
});

test('a test is a new one when its questions aren’t in your lessons any more, so each answer is saved at once', () => {
  const [q] = all(section('Test', [many('t', 1)], { test: true })), session = new Session([q], { all: [] });
  session.take(); assert.equal(session.note(q, { q: q.key, t: 1, r: 'right' }), true); assert.deepEqual(session.endTest().unsaved, []);
});

// A session with these questions, of which the first `n` came back.
const startingWith = (n, questions) => new Session(questions, { back: questions.slice(0, n) });

test('what came back goes first, one at a time, and then the new questions', () => {
  const questions = from(many('a', 6), single('b', 1)), [a1, a2, ...others] = questions;
  assert.equal(play(startingWith(2, questions)), 'a1 a2 (a3 a4 a5 a6) b1');
  assert.equal(play(new Session(questions, { back: [a1, others.at(-1)] })), 'a1 (a2 a3 a4 a5 a6) b1', 'others can come back after the new ones');
  assert.equal(play(startingWith(4, questions.slice(0, 4))), 'a1 a2 a3 a4');
});

test('a miss among what came back is never one of the questions that share a screen, but can come just before them', () => {
  const [a1, a2, ...others] = from(many('a', 6), single('b', 1));
  assert.equal(play(startingWith(2, [a1, a2, ...others]), { misses: 'a1' }), 'a1 a2 (a3 a4 a5 a6) a1 b1');
  assert.equal(play(startingWith(1, [a1, ...others.slice(0, 2), a2]), { misses: 'a1' }), 'a1 (a3 a4 a2) a1');
  assert.equal(play(startingWith(5, from(single('m', 1), single('x', 3), many('c', 6))), { misses: 'm1' }), 'm1 x1 x2 x3 c1 m1 (c2 c3 c4 c5 c6)');
  assert.equal(play(startingWith(1, from(single('m', 1), many('b', 4), many('c', 4))), { misses: 'm1' }), 'm1 (b1 b2 b3 b4) m1 (c1 c2 c3 c4)', 'or between two of these screens');
});

test('what came back from a test is like all other questions', () => {
  const session = startingWith(6, all(section('Test', [many('t', 6)], { test: true })));
  assert.equal(play(session, { misses: 't1' }), 't1 t2 t3 t4 t5 t1 t6');
  assert.equal(session.summary().asked, 6);
});

test('it knows which questions you have answered before', () => {
  const session = new Session(all(section('S', [single('a', 1)]), section('Test', [many('t', 1)], { test: true }))), seen = [];
  const [a] = session.take(); seen.push(session.askedBefore(a)); session.answer(a, 'wrong'); seen.push(session.askedBefore(session.take()[0]));
  const [t] = session.take(); seen.push(session.askedBefore(t)); session.note(t, { q: t.key, t: 1, r: 'wrong' });
  session.endTest(); session.askAgain([t]); seen.push(session.askedBefore(session.take()[0]));
  assert.deepEqual(seen, [false, true, false, true]);
});

// Sessions that nobody thought of, with the promises of the README that hold for all of them.
test('whatever the exercises and your answers, nothing is left out, a test is never interrupted, and it ends', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const random = chance(seed), number = n => 1 + Math.floor(random() * n);
    const exercises = s => Array.from({ length: number(3) }, (_, e) => anyOf([many, single, speaking], random)(`${'abcd'[s]}${'xyz'[e]}`, number(6)));
    const sections = Array.from({ length: number(4) }, (_, s) => section(`S${s}`, exercises(s), { test: random() < 0.3 }));
    // Some came back from earlier, and go first.
    const everything = all(...sections), back = random() < 0.5 ? everything.filter(() => random() < 0.3) : [];
    const questions = [...back, ...everything.filter(q => !back.includes(q))], session = new Session(questions, { back }), results = new Map(questions.map(q => [nameOf(q), []]));
    const screens = walk(session, q => {
      const r = anyOf(['right', 'right', 'accents', 'wrong', ...(session.sharesScreen(q) ? [null] : [])], random);
      results.get(nameOf(q)).push(r);
      return r;
    });
    const names = screens.flatMap(s => s.replace(/[()]/g, '').split(' ')), here = `seed ${seed}: ${screens.join(' ')}`;
    assert.deepEqual([...new Set(names.filter(n => !n.includes('/')))], questions.map(nameOf), `in the order that it was given, ${here}`);
    for (const q of questions) {
      const all = results.get(nameOf(q)), last = all.at(-1);
      if (q.exercise.kind !== 'self') assert(last !== 'wrong', `until you get it right, ${here}`);
      assert(all.slice(0, -1).every(r => r === 'wrong'), `only a miss comes back, ${here}`);
    }
    for (const s of sections.filter(s => s.test)) {
      const own = questions.filter(q => q.section === s && !back.includes(q)).map(nameOf), from = Math.max(0, names.indexOf(own[0]));
      assert.deepEqual(names.slice(from, from + own.length), own, `a test is never interrupted, ${here}`);
    }
    const first = q => results.get(nameOf(q))[0], score = session.summary();
    const counts = questions.filter(q => q.exercise.kind !== 'self' && (back.includes(q) || !q.section.test)).map(first);
    assert.deepEqual([score.asked, score.right, score.skipped],
      [counts.filter(Boolean).length, counts.filter(r => r === 'right').length, questions.filter(q => first(q) === null).length], `the score, ${here}`);
  }
});
