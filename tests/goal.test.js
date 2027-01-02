// The goal for the day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device } from './helpers/device.js';
import { answersOf, exercise, githubWith, question, section } from './helpers/lessons.js';

const many = n => Array.from({ length: n }, (_, i) => question(`${i + 1}`, `Question ${i + 1}`, 'ano'));
// Each question is an exercise of its own here, so they come one at a time.
const single = n => [section('Part', many(n).map(item => exercise(`e${item.id}`, { items: [item] })))];
// `n` answers from this moment on, to questions that aren’t in the lesson any more.
const answersAt = (t, n, name = 'old') => Array.from({ length: n }, (_, i) => ({ q: `c/l1/${name}/${i}`, t: t + i, r: 'right' }));
const daysAgo = n => { const noon = new Date(); noon.setHours(12, 0, 0, 0); return noon.setDate(noon.getDate() - n); };
// GitHub with these sections, and `today` answers of another device from a moment ago.
const withAnswers = (sections, today, earlier = []) => githubWith(sections, answersOf('other', [...earlier, ...answersAt(Date.now() - 1000, today)]));
const line = it => it.part('goalLine').textContent();

test('the goal counts every question once, also from another device, and says so once when it is met', async t => {
  const it = await device(t, { github: withAnswers(single(8), 37) });
  await it.connect(); await it.sees('goal', '37 of 40 today');
  await it.press(/^Start/); assert.equal(await line(it), '37/40');
  await it.press('ne'); assert.equal(await it.verdict(), 'Not yet'); assert.equal(await line(it), '38/40');
  await it.press('Count as right'); await it.sees('question', 'Question 2'); assert.equal(await line(it), '38/40');
  await it.press('ano'); await it.press('Next'); await it.press('ano'); assert.equal(await line(it), '40/40');
  assert.equal(await it.count('celebration'), 0, 'not over the verdict');
  const waves = await it.waves();
  await it.press('Next'); await it.sees('celebration', /Done for today[^]*40 questions/);
  assert.equal(await it.waves() - waves, 12, 'four notes of three waves');
  await it.press('Keep going'); assert.equal(await it.count('celebration'), 0);
  await it.sees('question', 'Question 4');
  await it.press('ano'); await it.press('Next'); assert.equal(await line(it), '41/40'); assert.equal(await it.count('celebration'), 0);
  await it.press('Stop'); await it.sees('goal', /Done for today[^]*41 questions/); assert.equal(await it.count('celebration'), 0);
});

test('stopping right after the answer that meets the goal, and stopping from there', async t => {
  const first = await device(t, { github: withAnswers(single(8), 39) });
  await first.connect(); await first.press(/^Start/); await first.press('ano'); await first.press('Stop');
  await first.sees('celebration', 'Done for today'); await first.press('Done');
  await first.sees('goal', 'Done for today'); assert.equal(await first.count('celebration'), 0);
  const second = await device(t, { github: withAnswers(single(8), 39) });
  await second.connect(); await second.press(/^Start/); await second.press('ano'); await second.press('Next');
  await second.sees('celebration', 'Done for today'); await second.press('Stop here');
  await second.sees('start', 'Continue'); assert.equal(await second.count('celebration'), 0);
});

test('a test isn’t interrupted by the goal', async t => {
  const it = await device(t, { github: withAnswers([{ ...single(4)[0], test: true }], 38) });
  await it.connect(); await it.press(/^Start/);
  for (let i = 0; i < 4; i++) { assert.equal(await it.count('celebration'), 0); await it.press('ano'); await it.press('Next'); }
  await it.sees('title', '4 of 4'); assert.equal(await it.count('celebration'), 0);
  await it.press('Done'); await it.sees('celebration', /42 questions/);
});

test('with several questions on one screen, the goal waits until you go on', async t => {
  const it = await device(t, { github: withAnswers([section('Part', [exercise('e', { items: many(5) })])], 37) });
  await it.connect(); await it.press(/^Start/);
  for (const n of [1, 2, 3, 4, 5]) await it.row(n).press('ano');
  assert.equal(await line(it), '42/40'); assert.equal(await it.count('celebration'), 0);
  await it.press('Next'); await it.sees('celebration', /42 questions/);
});

test('the week shows days with the goal and days with some practice, and a new day starts at nothing', async t => {
  const weekday = (new Date().getDay() + 6) % 7, before = Array.from({ length: weekday }, (_, i) => i + 1);  // days ago, this week
  const met = n => n % 2 === 1, earlier = before.flatMap(n => answersAt(daysAgo(n), met(n) ? 40 : 3, `day${n}`));
  const it = await device(t, { github: withAnswers(single(8), 5, earlier) });
  await it.connect(); await it.sees('goal', '5 of 40 today');
  const week = await it.part('weekday').evaluateAll(all => all.map(day => day.className));
  assert.deepEqual(week, [...before.map(n => met(n) ? 'met' : 'some').reverse(), 'some today', ...Array(6 - weekday).fill('')]);
  await it.later(26 / 24); await it.comeBack();  // also a day later when the clocks go back
  await it.sees('goal', '0 of 40 today');
});

test('a double tap on Next doesn’t close the goal, and Escape does', async t => {
  const it = await device(t, { github: withAnswers(single(4), 39) });
  await it.connect(); await it.press(/^Start/); await it.press('ano');
  assert.equal(await it.twice(it.button('Next')), 'Keep going'); assert(await it.part('celebration').isVisible());
  await it.key('Escape'); await it.gone('celebration');
  await it.sees('question', 'Question 2');
});

test('the goal is still celebrated when the app closes right after the answer that meets it, and only once', async t => {
  const it = await device(t, { github: withAnswers(single(4), 39) });
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.verdict();
  await it.page.waitForTimeout(200);  // the answer goes to the database
  await it.page.close();
  // Playwright’s own questions to the page count as a tap, so the page is told that there was none.
  const open = () => it.newTab(() => { Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: false } }); });
  const again = await open();
  await again.sees('celebration', /40 questions/); await again.press('Done'); await again.gone('celebration');
  assert.equal(await again.waves(), 0, 'no tune before the first tap, and none that comes late');
  await again.page.close();
  const third = await open(); await third.sees('goal', 'Done for today'); assert.equal(await third.count('celebration'), 0);
});

test('answers to the sample don’t count once there are real lessons', async t => {
  const it = await device(t, { github: withAnswers(single(4), 3) });
  await it.press(/^Start/); await it.press('green'); assert.equal(await line(it), '1/40');
  await it.press('Stop'); await it.sees('goal', '1 of 40 today');
  await it.connect(); await it.sees('goal', '3 of 40 today');
});

test('a finished test that is taken again counts at its end, and the line above moves nothing', async t => {
  const earlier = many(4).map(({ id }, i) => ({ q: `c/l1/e/${id}`, t: daysAgo(9) + i, r: 'right' }));
  const it = await device(t, { github: withAnswers([section('Test', [exercise('e', { items: many(4) })], { test: true })], 37, earlier) });
  await it.connect(); await it.unfold('Test'); await it.press(/Task e/);
  const top = async () => (await it.part('question').boundingBox()).y, before = await top();
  await it.press('ano'); assert.equal(await top(), before); await it.press('Next');
  for (let i = 1; i < 4; i++) { await it.press('ano'); await it.press('Next'); assert.equal(await it.count('celebration'), 0); }
  await it.sees('title', '4 of 4'); assert.equal(await line(it), '41/40');
  await it.press('Done'); await it.sees('celebration', /41 questions/);
});
