// The goal for the day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device as anyDevice } from './helpers/device.js';
import { answersOf, exercise, githubWith, question, section } from './helpers/lessons.js';

const many = n => Array.from({ length: n }, (_, i) => question(`${i + 1}`, `Question ${i + 1}`, 'ano'));
// Each question is an exercise of its own here, so they come one at a time.
const single = n => [section('Part', many(n).map(item => exercise(`e${item.id}`, { items: [item] })))];
// Here it is always Wednesday 6 January 2027, at noon.
const noon = day => new Date(2027, 0, day, 12).getTime(), TODAY = 6;
const device = (t, options) => anyDevice(t, { date: noon(TODAY), ...options });
// `n` answers from the morning of a day, to questions that aren’t in the lesson any more.
const answersOn = (day, n) => Array.from({ length: n }, (_, i) => ({ q: `c/l1/old/${i}`, t: noon(day) - 36e5 + i, r: 'right' }));
// GitHub with these sections, and `today` answers of another device.
const withAnswers = (sections, today, earlier = []) => githubWith(sections, answersOf('other', [...earlier, ...answersOn(TODAY, today)]));
const line = it => it.part('goalLine').textContent();

test('the goal counts every question once, also from another device, and says so once when it is met', async t => {
  const it = await device(t, { github: withAnswers(single(8), 37, answersOn(TODAY - 1, 40)) });
  await it.connect(); await it.sees('goal', '37 of 40 today');
  await it.press(/^Start/); assert.equal(await line(it), '37/40');
  await it.press('ne'); assert.equal(await it.verdict(), 'Not yet'); assert.equal(await line(it), '38/40');
  await it.press('Count as right'); await it.sees('question', 'Question 2'); assert.equal(await line(it), '38/40');
  await it.press('ano'); await it.press('Next'); await it.press('ano'); assert.equal(await line(it), 'Goal met: 40');
  assert.equal(await it.count('celebration'), 0, 'not over the verdict');
  const waves = await it.waves();
  await it.press('Next'); await it.sees('celebration', /Done for today[^]*40 questions\. That makes 2 days this week\./);
  assert.equal(await it.waves() - waves, 12, 'four notes of three waves');
  await it.press('Keep going'); assert.equal(await it.count('celebration'), 0);
  await it.sees('question', 'Question 4');
  await it.press('ano'); await it.press('Next'); assert.equal(await line(it), 'Goal met: 41'); assert.equal(await it.count('celebration'), 0);
  await it.press('Stop'); await it.sees('goal', /Done for today[^]*41 questions/); assert.equal(await it.count('celebration'), 0);
});

test('stopping right after the answer that meets the goal, and stopping from there', async t => {
  const first = await device(t, { github: withAnswers(single(8), 39) });
  await first.connect(); await first.press(/^Start/); await first.press('Sound'); await first.press('ano'); await first.press('Stop');
  await first.sees('celebration', 'Done for today'); assert.equal(await first.waves(), 0, 'no tune with the sound off'); await first.press('Done');
  await first.sees('goal', 'Done for today'); assert.equal(await first.count('celebration'), 0);
  const second = await device(t, { github: withAnswers(single(8), 39) });
  await second.connect(); await second.press(/^Start/); await second.press('ano'); await second.press('Next');
  await second.sees('celebration', 'Done for today'); await second.press('Stop here');
  await second.sees('start', 'Continue'); assert.equal(await second.count('celebration'), 0);
});

test('stopping while the answer that meets the goal is still being saved', async t => {
  const it = await device(t, { github: withAnswers(single(8), 39) });
  await it.connect(); await it.press(/^Start/); await it.sees('question', 'Question 1');
  const saved = await it.busy();
  await it.press('ano'); await it.press('Next'); await it.press('Stop'); await saved();
  await it.sees('celebration', 'Done for today'); assert.equal(await it.button('Keep going').count(), 0, 'you have stopped already');
  await it.press('Done'); await it.sees('start', 'Continue'); assert.equal(await it.count('celebration'), 0);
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
  assert.equal(await line(it), 'Goal met: 42'); assert.equal(await it.count('celebration'), 0);
  await it.press('Next'); await it.sees('celebration', /42 questions/);
});

test('the week shows days with the goal and days with some practice, and a new day starts at nothing', async t => {
  const it = await device(t, { github: withAnswers(single(8), 5, [...answersOn(TODAY - 3, 40), ...answersOn(TODAY - 2, 40), ...answersOn(TODAY - 1, 3)]) });
  await it.connect(); await it.sees('goal', '5 of 40 today');
  assert.deepEqual(await it.part('weekday').evaluateAll(all => all.map(day => day.className)), ['met', 'some', 'some today', '', '', '', '']);
  await it.later(1); await it.comeBack();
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
  const earlier = many(4).map(({ id }) => ({ q: `c/l1/e/${id}`, t: noon(TODAY - 9), r: 'right' }));
  const it = await device(t, { github: withAnswers([section('Test', [exercise('e', { items: many(4) })], { test: true })], 37, earlier) });
  await it.connect(); await it.unfold('Test'); await it.press(/Task e/);
  const top = async () => (await it.part('question').boundingBox()).y, before = await top();
  await it.press('ano'); assert.equal(await top(), before); await it.press('Next');
  for (let i = 1; i < 4; i++) { await it.press('ano'); await it.press('Next'); assert.equal(await it.count('celebration'), 0); }
  await it.sees('title', '4 of 4'); assert.equal(await line(it), 'Goal met: 41');
  await it.press('Done'); await it.sees('celebration', /41 questions/);
});
