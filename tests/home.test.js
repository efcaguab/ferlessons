// The first screen: the lessons that are there, and what to do next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device } from './helpers/device.js';
import { answersOf, course, exercise, githubWith, lesson, ONE, question, section } from './helpers/lessons.js';

test('your own questions are there without being in the list of lessons', async t => {
  const own = lesson('own', 'Mine', [section('Accusative', [exercise('a', { task: 'Choose mine', items: [question('1', 'Moje', 'ano')] })])]);
  const it = await device(t, { github: githubWith(ONE, { 'courses/c/own/lesson.json': own }) });
  await it.connect();
  await it.unfold('Mine'); await it.unfold('Accusative');
  await it.press(/Choose mine/); await it.press('ano'); await it.press('Next'); await it.press('Done');
  await it.sees('lessonName', /Mine.*1\/1/);
});

test('lessons added around yours, a corrected one and a broken one change nothing in your progress', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect();
  await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  const add = (id, title, items, more) => hub.files.set(`courses/c/${id}/lesson.json`, lesson(id, title, [section('S', [exercise('e', { items })])], more));
  hub.files.set('courses/c/course.json', course('l0', 'l1', 'l2', 'l3', 'l4', 'l5'));
  add('l0', 'Earlier', [question('1', 'Nula', 'ano')]);
  add('l1', 'First', [question('0', 'New one', 'ano'), question('1', 'Jedna, corrected', 'ano'), question('2', 'Dva', 'ano')]);
  hub.files.set('courses/c/l2/lesson.json', '{ broken');
  add('l3', 'Future', [question('1', 'Tři', 'ano')], { format: 2 });
  add('l5', 'Mistake', [question('1', 'Without an answer')]);  // and l4 isn't there at all
  await it.sync();
  await it.sees('lessonName', /First.*1\/3/); await it.sees('lessonName', /Earlier.*0\/1/); assert.equal(await it.count('lesson'), 2);
  for (const broken of ['l2', 'l3', 'l5']) await it.sees('message', broken);
  await it.press(/^Continue/); await it.sees('question', 'New one'); await it.press('Stop');
  await it.unfold('Earlier'); await it.press('Start this lesson'); await it.sees('question', 'Nula');
});

test('an exercise of a kind that only a newer version of the app knows is left out, and the rest of the lesson works', async t => {
  const sections = [section('S', [exercise('e'), exercise('n', { kind: 'draw', items: [{ picture: 5 }] }), exercise('f')])];
  const it = await device(t, { github: githubWith(sections) });
  await it.connect(); await it.sees('lessonName', /First.*0\/4/); assert.equal(await it.count('message'), 0);
  assert.deepEqual(await it.texts('exercise'), ['p. 1 Task e 0/2', 'p. 1 Task f 0/2']);
  await it.press(/^Start/); for (const answer of ['ano', 'ne', 'ano', 'ne']) { await it.press(answer); await it.press('Next'); }
  await it.sees('title', '4 of 4');
});

test('a broken list of lessons says so, and a repaired one is picked up', async t => {
  const hub = githubWith(), it = await device(t, { github: hub }), good = hub.files.get('courses/c/course.json');
  await it.connect(); await it.sees('lessonName', /First/);
  for (const broken of ['{"format": 1, "id": "c"}', JSON.stringify({ ...JSON.parse(good), lessons: [null] }), 'null']) {
    hub.files.set('courses/c/course.json', broken); await it.sync();
    await it.sees('message', /Can’t read courses\/c\/course\.json/); assert.equal(await it.count('lesson'), 0, broken);
    await it.reopen(); await it.sees('message', /course\.json/);
    hub.files.set('courses/c/course.json', good); await it.sync();
    await it.sees('lessonName', /First/); assert.equal(await it.count('message'), 0);
  }
});

test('the first screen says what comes next, and how far you are', async t => {
  const number = (id, n, more) => [`courses/c/${id}/lesson.json`,
    lesson(id, n === 1 ? 'First' : 'Second', [section('S', [exercise('e', { task: 'Choose' })])], { number: n, ...more })];
  const files = [['courses/c/course.json', course('l1', 'l2')], number('l1', 1, { about: 'How to say yes.' }), number('l2', 2)];
  const it = await device(t, { github: githubWith(ONE, Object.fromEntries(files)) });
  const lessons = () => it.texts('lessonName'), exercises = () => it.texts('exercise');
  await it.connect(); assert.equal(await it.read('start'), 'Start 1. First · S');
  assert.deepEqual(await lessons(), ['1. First 0/2', '2. Second 0/2']);
  assert.deepEqual(await exercises(), ['p. 1 Choose 0/2'], 'the lesson that you are in is unfolded, and the other one is not');
  await it.unfold('About this lesson'); await it.sees('lesson', 'How to say yes.');
  await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await it.sees('start', 'Continue'); assert.equal(await it.read('start'), 'Continue 1. First · S');
  assert.deepEqual(await exercises(), ['p. 1 Choose 1/2']);
  // On to another lesson, which is then the one that you are in. What you have unfolded stays so.
  await it.unfold('2. Second'); await it.press('Start this lesson'); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await it.sees('start', '2. Second'); await it.press('Continue this lesson'); await it.sees('context', 'Choose'); await it.sees('question', 'Dva');
  await it.press('ne'); await it.press('Next'); await it.press('Done');
  await it.sees('start', '2. Second'); assert.equal(await it.read('start'), 'Continue 2. Second · S', 'the first one is done, so back to this one');
  await it.press(/^Continue/); await it.press('ne'); await it.press('Next'); await it.press('Done');
  await it.sees('start', 'All done'); assert.equal(await it.read('start'), 'All done for today. Questions come back in the next days.');
  assert.deepEqual(await lessons(), ['1. First 2/2', '2. Second 2/2']);
});

test('each part and each exercise of a lesson says how far you are, and what is finished has a tick', async t => {
  const it = await device(t, { github: githubWith([section('Part one', [exercise('a'), exercise('b')]), section('Part two', [exercise('c')])]) });
  await it.connect(); assert.deepEqual(await it.texts('lessonPart'), ['Part one 0/4', 'Part two 0/2']);
  await it.press(/Task a/); for (const answer of ['ano', 'ne', 'ano']) { await it.press(answer); await it.press('Next'); }
  await it.press('Stop'); await it.sees('lessonName', '3/6');
  assert.deepEqual(await it.texts('lessonPart'), ['Part one 3/4', 'Part two 0/2']);
  assert.deepEqual(await it.texts('exercise'), ['p. 1 Task a', 'p. 1 Task b 1/2']); assert(await it.button(/Task a\s*Done$/).isVisible());
});

test('a second course has its own lessons and its own language, and comes after the first', async t => {
  const other = JSON.stringify({ format: 1, id: 'd', title: 'Other course', language: 'de', lessons: [{ id: 'l1', file: 'l1/lesson.json' }] });
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { items: [question('1', 'Jedna', 'ano')] })])],
    { 'courses/german/course.json': other, 'courses/german/l1/lesson.json': lesson('l1', 'Erste', ONE) }) });
  const language = () => it.part('question').getAttribute('lang');
  await it.connect(); assert.deepEqual(await it.texts('course'), ['My course', 'Other course']);
  assert.deepEqual(await it.texts('lessonName'), ['First 0/1', 'Erste 0/2']);
  await it.press(/^Start/); assert.equal(await language(), 'cs'); await it.press('ano'); await it.press('Next'); await it.press('Done');
  await it.sees('start', 'Erste');
  assert.deepEqual(await it.texts('lessonName'), ['First 1/1', 'Erste 0/2'], 'the same ids in another course are other questions');
  await it.press(/^Start/); assert.equal(await language(), 'de');
});

test('a course without lessons says so, and has no goal', async t => {
  const it = await device(t, { github: githubWith(ONE, { 'courses/c/course.json': course() }) });
  await it.connect(); assert.equal(await it.read('start'), 'No lessons here yet.'); assert.equal(await it.count('goal'), 0);
});

test('the list says which exercises have a recording, and which ones you say or write', async t => {
  const it = await device(t, { github: githubWith([section('S', [exercise('a', { audio: 'a.mp3' }), exercise('b', { kind: 'self', options: undefined }), exercise('c')])]) });
  await it.connect();
  for (const name of [/^p\. 1 to listen to Task a/, /^p\. 1 to say or write Task b/, /^p\. 1 Task c/]) assert.equal(await it.button(name).count(), 1, `${name}`);
});

test('on another day, “Continue” starts with what came back, also without a connection', async t => {
  const it = await device(t), start = async () => (await it.texts('start')).join();
  await it.press(/^Start/); await it.press('red'); await it.press('Next'); await it.press('Stop');
  await it.sees('start', 'Continue'); assert.doesNotMatch(await start(), /again/);
  await it.later(8); await it.comeBack();
  await it.sees('start', /^Continue 1 question to see again, then Try it out · One of each kind$/);
  await it.press(/^Continue/); await it.sees('place', /^To see again · 1 of 1 · Sample, ex. 1$/); await it.sees('question', 'červený');
  await it.press('green'); await it.press('Next'); await it.sees('question', 'zelený'); assert.deepEqual(await it.texts('place'), ['Sample, ex. 1 · 2 of 2'], 'this one is new');
  await it.press('green'); await it.press('Stop');
  await it.sees('start', /^Continue 1 question to see again, then/);  // missed, and not put right yet
});

test('after the last new question comes all else that came back', async t => {
  const known = Array.from({ length: 12 }, (_, i) => question(`${i + 1}`, `Known ${i + 1}`, 'ano'));
  const hub = githubWith([section('S', [exercise('e', { items: known })]), section('T', [exercise('n', { items: [question('1', 'Something new', 'ano')] })])],
    answersOf('other', known.map(({ id }) => ({ q: `c/l1/e/${id}`, t: Date.now() - 8 * 864e5, r: 'right' }))));
  const it = await device(t, { github: hub });
  await it.connect(); await it.sees('start', /^Continue 10 questions to see again, then First · T$/); await it.press(/^Continue/);
  for (let i = 1; i <= 10; i++) { await it.sees('place', `To see again · ${i} of 10`); await it.press('ano'); await it.press('Next'); }
  await it.sees('question', 'Something new'); await it.press('ano'); await it.press('Next');
  for (const n of [11, 12]) { await it.sees('question', `Known ${n}`); assert.deepEqual(await it.texts('place'), ['To see again · p. 1']); await it.press('ano'); await it.press('Next'); }
  await it.sees('title', '13 of 13');
});

test('when nothing is new, the button is for what came back', async t => {
  const it = await device(t, { github: githubWith(ONE, answersOf('other', ['1', '2'].map(id => ({ q: `c/l1/e/${id}`, t: Date.now() - 8 * 864e5, r: 'right' })))) });
  await it.connect(); await it.sees('start', /^Review 2 questions to see again$/);
  await it.sees('goal', '0 of 40 today');
  await it.press(/^Review/); await it.press('ne'); await it.press('Next'); await it.sees('place', 'To see again · 2 of 2 · p. 1'); await it.press('ne'); await it.press('Next');
  await it.sees('place', /^Once more · p\. 1$/); await it.press('ano'); await it.press('Next'); await it.sees('title', '1 of 2'); assert.deepEqual(await it.texts('place'), []); await it.press('Done');
  await it.sees('start', /All done for today/);
});
