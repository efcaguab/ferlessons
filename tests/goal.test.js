// The goal for the day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device as anyDevice, eventually } from './helpers/device.js';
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
// The line at the top while you practise, such as '38/40' or 'Goal met: 41'. Its bar has to say the same.
async function line(it) {
  const text = await it.read('goalLine'), [done, goal = 40] = text.match(/\d+/g).map(Number);
  assert.equal(await it.filled('goalLineBar'), Math.min(done / goal, 1), 'the bar at the top');
  return text;
}

test('the goal counts every question once, also from another device, and says so once when it is met', async t => {
  const it = await device(t, { github: withAnswers(single(8), 37, answersOn(TODAY - 1, 40)) });
  await it.connect(); await it.sees('goal', '37 of 40 today'); assert.equal(await it.filled('goalBar'), 37 / 40);
  await it.press(/^Start/); assert.equal(await line(it), '37/40');
  await it.press('ne'); assert.equal(await it.verdict(), 'Not yet'); assert.equal(await line(it), '38/40');
  await it.press('Count as right'); await it.sees('question', 'Question 2'); assert.equal(await line(it), '38/40');
  await it.press('ano'); await it.press('Next'); await it.press('ano'); assert.equal(await line(it), 'Goal met: 40');
  assert.equal(await it.count('celebration'), 0, 'not over the verdict');
  const waves = await it.waves();
  await it.press('Next'); await it.sees('celebration', /Done for today[^]*40 questions\. That makes 2 days this week\./);
  assert.equal(await it.part('celebration').getByRole('button').count(), 2, 'its days can’t be tapped');
  assert.equal(await it.waves() - waves, 12, 'four notes of three waves');
  await it.press('Keep going'); assert.equal(await it.count('celebration'), 0);
  await it.sees('question', 'Question 4');
  await it.press('ano'); await it.press('Next'); assert.equal(await line(it), 'Goal met: 41'); assert.equal(await it.count('celebration'), 0);
  await it.press('Stop'); await it.sees('goal', 'Done for today 41 questions'); assert.equal(await it.count('celebration'), 0);
  assert.equal(await it.filled('goalBar'), 1);
});

test('a question that comes back counts once, and speaking counts too', async t => {
  const speak = exercise('s', { kind: 'self', options: undefined, items: [question('1', 'Mluvte')] });
  const it = await device(t, { github: withAnswers([section('Part', [exercise('e', { items: many(1) }), speak])], 5) });
  await it.connect(); await it.press(/^Start/); await it.press('ne'); assert.equal(await line(it), '6/40'); await it.press('Next');
  await it.sees('question', 'Mluvte'); await it.press('Got it');
  await it.sees('question', 'Question 1'); assert.equal(await line(it), '7/40');
  await it.press('ano'); assert.equal(await it.verdict(), 'Right'); assert.equal(await line(it), '7/40', 'the same question');
  await it.press('Next'); await it.press('Done'); await it.sees('start', 'All done for today');
  assert.equal((await it.week())[2], 'Wednesday: practised, 7 questions (today)');
});

test('at midnight a new day starts, also in the middle of it, and the goal of yesterday isn’t celebrated today', async t => {
  const night = new Date(2027, 0, TODAY, 23, 59), it = await device(t, { date: night, github: withAnswers(single(8), 39) });
  await it.connect(); await it.press(/^Start/); await it.press('ano'); assert.equal(await line(it), 'Goal met: 40');
  await it.page.clock.runFor(2 * 60000);
  await it.press('Next'); await it.sees('question', 'Question 2'); assert.equal(await it.count('celebration'), 0);
  await it.press('ano'); assert.equal(await line(it), '1/40'); await it.press('Next'); await it.sees('question', 'Question 3');
  await it.press('Stop'); await it.sees('goal', '1 of 40 today');
  assert.deepEqual((await it.week()).slice(1, 4), ['Tuesday, no questions', '✓ Wednesday: goal met, 40 questions', 'Thursday: practised, 1 question (today)']);
});

test('stopping right after the answer that meets the goal, and stopping from there', async t => {
  const first = await device(t, { github: withAnswers(single(8), 39) });
  await first.connect(); await first.press(/^Start/); await first.press('Sound'); await first.press('ano'); await first.press('Stop');
  await first.sees('celebration', 'Done for today'); assert.equal(await first.waves(), 0, 'no tune with the sound off');
  assert.equal(await first.read('celebration'), 'Done for today 40 questions. M T W T F S S Done', 'the first day of this week');
  await first.press('Done');
  await first.sees('goal', 'Done for today'); assert.equal(await first.read('goal'), 'Done for today M T W T F S S');
  assert.equal(await first.count('celebration'), 0);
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
  // The same below several questions on one screen.
  const speak = exercise('s', { kind: 'self', options: undefined, items: many(4) });
  const other = await device(t, { github: withAnswers([section('Part', [speak, ...single(1)[0].exercises])], 36) });
  await other.connect(); await other.press(/^Start/); for (const n of [1, 2, 3, 4]) await other.row(n).press('Show');
  const kept = await other.busy();
  await other.press('Next'); await other.press('Stop'); await kept();
  await other.sees('celebration', 'Done for today'); assert.equal(await other.button('Keep going').count(), 0);
});

test('the tune for the goal doesn’t go over a recording that plays on', async t => {
  const meet = async items => {
    const it = await device(t, { github: withAnswers([section('Part', [exercise('e', { audio: 'a.mp3', items }), ...single(1)[0].exercises])], 39) });
    await it.connect(); await it.press(/^Start/); await it.press('Play'); await it.press('ano');
    const waves = await it.waves();
    await it.press('Next'); await it.sees('celebration', 'Done for today');
    return [await it.waves() - waves, await it.playing()];
  };
  assert.deepEqual(await meet(many(2)), [0, ['the sound']], 'the next question is about the same recording');
  assert.deepEqual(await meet(many(1)), [12, []], 'the next one isn’t, so the recording stops anyway');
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
  // Here it is Friday. There was nothing on Wednesday, and Sunday is in the week before.
  const before = [[3, 40], [4, 40], [5, 3], [7, 41], [8, 5]].flatMap(([day, n]) => answersOn(day, n));
  const it = await device(t, { date: noon(8), github: githubWith(single(8), answersOf('other', before)) });
  await it.connect(); await it.sees('goal', '5 of 40 today');
  assert.deepEqual(await it.texts('weekday'), ['M', 'T', 'W', 'T', 'F', 'S', 'S']);
  assert.deepEqual(await it.week(), ['✓ Monday: goal met, 40 questions', 'Tuesday: practised, 3 questions', 'Wednesday, no questions', '✓ Thursday: goal met, 41 questions', 'Friday: practised, 5 questions (today)', 'Saturday', 'Sunday']);
  await it.press(/^Start/); assert.equal(await line(it), '5/40');
  await it.later(1); await it.comeBack(); assert.equal(await line(it), '0/40', 'you come back to the same question on another day');
  await it.press('Stop'); await it.sees('goal', '0 of 40 today');
});

test('a tap on a day shows its date and its number of questions, and another tap goes back to today', async t => {
  // Here it is Friday again, with nothing on Wednesday.
  const before = [[4, 41], [5, 1], [7, 40], [8, 5]].flatMap(([day, n]) => answersOn(day, n)), hub = githubWith(single(8), answersOf('other', before));
  const it = await device(t, { date: noon(8), github: hub }), goal = async () => (await it.read('goal')).replace(' M T W T F S S', '');
  await it.connect(); await it.sees('goal', '5 of 40 today'); assert.equal(await it.dayLookedAt(), '');
  await it.press(/^Monday/); assert.equal(await goal(), 'Mon 4 Jan 41 questions'); assert.equal(await it.filled('goalBar'), 1);
  assert.equal(await it.dayLookedAt(), 'Monday: goal met, 41 questions');
  await it.press(/^Tuesday/); assert.equal(await goal(), 'Tue 5 Jan 1 question'); assert.equal(await it.filled('goalBar'), 1 / 40);
  await it.press(/^Wednesday/); assert.equal(await goal(), 'Wed 6 Jan No questions'); assert.equal(await it.filled('goalBar'), 0);
  await it.press(/^Wednesday/); assert.equal(await goal(), '5 of 40 today'); assert.equal(await it.dayLookedAt(), '');
  await it.press(/^Thursday/); assert.equal(await goal(), 'Thu 7 Jan 40 questions');
  await it.press(/^Friday/); assert.equal(await goal(), '5 of 40 today'); assert.equal(await it.dayLookedAt(), '');
  assert.equal(await it.button(/^(Saturday|Sunday)/).count(), 0, 'the days to come can’t be tapped');
  // After practising, it is about today again.
  await it.press(/^Monday/); await it.press(/^Start/); await it.press('ano'); await it.press('Stop'); await it.sees('goal', '6 of 40 today');
});

test('the day that you look at stays when a sync brings news, and is gone when you come back to the app', async t => {
  const hub = githubWith(single(8), answersOf('other', [...answersOn(4, 41), ...answersOn(TODAY, 5)])), it = await device(t, { github: hub });
  const MONDAY = 'Monday: goal met, 41 questions';
  await it.connect(); await it.sees('goal', '5 of 40 today'); await it.press(/^Monday/); await it.sees('goal', 'Mon 4 Jan');
  for (const [path, text] of Object.entries(answersOf('third', answersOn(5, 3)))) hub.files.set(path, text);
  await it.comeBack();  // without having left, so this only makes it sync
  await eventually(async () => (await it.week())[1], 'Tuesday: practised, 3 questions');
  await it.sees('goal', 'Mon 4 Jan'); assert.equal(await it.dayLookedAt(), MONDAY); assert.equal(await it.inFocus(), MONDAY, 'the keyboard and VoiceOver keep their place');
  await it.leave(); await it.comeBack(); await it.sees('goal', '5 of 40 today'); assert.equal(await it.dayLookedAt(), '');
});

test('when nothing is left to practise, the first screen asks for no more, and shows the week', async t => {
  const it = await device(t, { github: githubWith([section('Part', [exercise('e', { items: many(1) })])]) });
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Done');
  await it.sees('start', /All done for today/); assert.equal(await it.read('goal'), 'Today 1 question M T W T F S S');
  // But when that was enough for the goal, it says so.
  const other = await device(t, { github: withAnswers(single(1), 39) });
  await other.connect(); await other.press(/^Start/); await other.press('ano'); await other.press('Next'); await other.press('Stop here');
  await other.sees('start', /All done for today/); assert.equal(await other.read('goal'), 'Done for today M T W T F S S');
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
  const hub = withAnswers(single(4), 3), it = await device(t, { github: hub });
  await it.press(/^Start/); await it.press('green'); assert.equal(await line(it), '1/40');
  await it.press('Stop'); await it.sees('goal', '1 of 40 today');
  await it.connect(); await it.sees('goal', '3 of 40 today'); assert.equal(hub.answers().length, 3, 'and they don’t go to GitHub');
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
