// A double tap: its second half lands on what has just come in the same place, and the app ignores it (screens/taps.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device } from './helpers/device.js';
import { answersOf, exercise, githubWith, question, section } from './helpers/lessons.js';

test('a double tap never counts a miss as right, and never answers the next question', async t => {
  // Long choices that go down to the end of the screen, where the verdict and “Next” come.
  const options = ['A', 'B', 'C', 'D', 'E', 'F'].map(name => `This is choice ${name}`), under = [];
  const items = [4, 5].map(lines => question(`${lines}`, `Question${'\n'.repeat(lines)}{}`, options[0]));
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { options, items })])]), viewport: { width: 390, height: 735 } });
  await it.connect();
  for (const wrong of options.slice(1)) {
    await it.press(/Task e/); await it.sees('question', 'Question');
    under.push(await it.twice(it.button(wrong)));
    assert.equal(await it.verdict(), 'Not yet', wrong);
    await it.press('Stop'); await it.sees('title', 'Ferlessons');
  }
  assert(under.includes('Count as right'), `a choice is where “Count as right” comes: ${under}`);
  await it.press(/^Review/); await it.press(options[0]);
  assert(options.includes(await it.twice(it.button('Next'))), 'a choice is where “Next” was');
  await it.sees('question', 'Question'); assert.equal(await it.count('verdict'), 0);
});

test('on a slow phone, tapping again doesn’t hit what comes up just then: the next question, or the goal', async t => {
  const noon = new Date(2027, 0, 6, 12).getTime(), today = Array.from({ length: 38 }, (_, i) => ({ q: `c/l1/old/${i}`, t: noon - 1000 + i, r: 'right' }));
  const options = ['A', 'B', 'C', 'D', 'E', 'F'].map(name => `This is choice ${name}`);
  const items = ['First', 'Second', 'Third'].map((q, i) => question(`${i}`, `${q}${'\n'.repeat(5)}{}`, options[0]));
  const it = await device(t, { date: noon, viewport: { width: 390, height: 735 }, github: githubWith([section('S', [exercise('e', { options, items })])], answersOf('other', today)) });
  await it.connect(); await it.press(/^Start/); await it.sees('question', 'First');
  // Answers, and taps on “Next” while the phone is still busy with saving that. Taps again in the same place as soon as
  // something new has come up. Returns that place, and the button that is there by then.
  const again = async (answer, from, comesUp) => {
    const done = await it.busy(); await answer();
    const place = await it.placeOf(it.button('Next'), from);
    await it.touch(place); await it.page.waitForTimeout(600); await done(); await comesUp();
    const there = await it.buttonAt(place);
    await it.touch(place); await it.page.waitForTimeout(450);
    return [place, there];
  };
  const [place, choice] = await again(() => it.press(options[0]), 60, () => it.sees('question', 'Second'));
  assert(options.includes(choice), 'a choice is where “Next” was'); assert.equal(await it.count('verdict'), 0);
  // You have seen the question now, so a tap in that place is an answer. With it you meet the goal.
  const [, button] = await again(() => it.touch(place), -60, () => it.sees('celebration', 'Done for today'));
  assert.equal(button, 'Stop here'); assert(await it.part('celebration').isVisible());
});

test('on a slow phone, tapping “Count as right” again in the results of a test doesn’t take the next miss with it', async t => {
  const items = ['Jedna', 'Dva', 'Tři'].map((q, i) => question(`${i}`, q, 'ano'));
  const it = await device(t, { github: githubWith([section('T', [exercise('t', { items })], { test: true })]) });
  await it.connect(); await it.press(/^Start/);
  for (const answer of ['ne', 'ne', 'ano']) { await it.press(answer); await it.press('Next'); }
  await it.sees('title', '1 of 3');
  const place = await it.placeOf(it.button('Count as right').first()), done = await it.busy();
  await it.touch(place); await it.page.waitForTimeout(600); await done(); await it.sees('title', '2 of 3');
  assert.equal(await it.buttonAt(place), 'Count as right', 'the other miss is there now');
  await it.touch(place); await it.page.waitForTimeout(450);
  assert.equal(await it.read('context'), 'T 2 of 3 right in this test');
});

test('a double tap on the first screen doesn’t answer the first question', async t => {
  const it = await device(t);
  assert(['red', 'green', 'black'].includes(await it.twice(it.button(/^Start/))), 'a choice is where “Start” was');
  await it.sees('question', 'červený'); assert.equal(await it.count('verdict'), 0);
});

test('on a slow phone, tapping “Done” again doesn’t open an exercise on the first screen', async t => {
  const exercises = Array.from({ length: 16 }, (_, i) => exercise(`e${i + 1}`, { items: [question('1', 'Jedna', 'ano')] }));
  const it = await device(t, { github: githubWith([section('S', exercises)]) });
  await it.connect(); await it.press(/Task e16/); await it.press('ano'); await it.press('Next');
  const place = await it.placeOf(it.button('Done')), done = await it.busy();
  await it.touch(place); await it.page.waitForTimeout(600); await done(); await it.sees('lessonName', '1/16');
  assert.match(await it.buttonAt(place), /Task/, 'an exercise is where “Done” was');
  await it.touch(place); await it.page.waitForTimeout(450); assert(await it.button('Settings').isVisible());
});

test('a double tap or a double Enter on a shared screen answers and skips nothing by accident', async t => {
  const four = (q, a) => ['1', '2', '3', '4'].map(id => question(id, `${q} ${id} {}`, a));
  const it = await device(t, { github: githubWith([section('S', [
    exercise('c', { items: four('Volba', 'ano') }), exercise('t', { kind: 'type', options: undefined, items: four('Slovo', 'čaj') })])]) });
  await it.connect(); await it.press(/^Start/);
  for (const n of [1, 2, 3, 4]) { await it.row(n).press('ano'); await it.row(n).sees('right', 'ano'); }
  assert.equal(await it.twice(it.button('Next'), -60), 'Skip this exercise');
  await it.sees('task', 'Task t');
  await it.row(1).write('káva');
  await it.twice(it.row(1).button('Check')); await it.row(1).sees('result', 'Not yet'); assert.equal(await it.count('sheet'), 0);
  await it.row(2).write('čaj'); await it.key('Enter'); await it.key('Enter');
  await it.row(2).sees('result', 'Right'); assert.equal(await it.count('result'), 2);
  await it.row(3).write('čaj');
  assert.equal(await it.twice(it.part('footer').getByRole('button'), -60), 'Skip the rest');
  await it.row(3).sees('result', 'Right'); assert.equal(await it.count('row'), 4, 'nothing was skipped');
});

test('the same choice goes in two gaps with two quick taps', async t => {
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { items: [question('1', '{}, {}!', 'ano', 'ano')] })])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('question', '!');
  await it.twice(it.button('ano'));
  await it.press('Check'); assert.equal(await it.verdict(), 'Right');
});

test('a quick tap on the next question doesn’t count the miss as right that has just come over it', async t => {
  const items = Array.from({ length: 8 }, (_, i) => question(`${i + 1}`, `Volba ${i + 1} {}`, 'ano'));
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { items })])]), viewport: { width: 390, height: 700 } });
  await it.connect(); await it.press(/^Start/); await it.sees('row', 'Volba 8');
  await it.row(1).press('ne'); const under = await it.placeOf(it.button('Count as right')); await it.press('OK');
  assert.equal(await it.buttonAt(under), 'ne', 'another question is where “Count as right” comes');
  const miss = await it.placeOf(it.row(2).button('ne'), 20), now = Date.now() / 1000;
  await it.touch(miss, now); await it.page.waitForTimeout(500);
  assert.equal(await it.buttonAt(under), 'Count as right'); await it.touch(under, now + 0.5); await it.page.waitForTimeout(300);
  assert.equal(await it.row(2).count('wrong'), 2, 'it is still a miss'); assert.equal(await it.count('verdict'), 1);
  await it.touch(under, now + 0.8); await it.gone('verdict'); assert.equal(await it.row(2).count('wrong'), 0, 'by now you have seen it');
});

test('“OK” again and again shows each miss, and doesn’t skip the rest', async t => {
  const items = ['1', '2', '3', '4'].map(id => question(id, `{} ${id} {}`, 'ano', 'ano'));
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { items })])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('row', '4');
  for (const n of [1, 2]) for (const _ of [1, 2]) await it.row(n).press('ne');
  await it.press('Check 2'); await it.page.waitForTimeout(450);
  const ok = await it.placeOf(it.button('OK'), -60), now = Date.now() / 1000;
  // Each time after so many seconds, what is on the button by then.
  const buttons = []; let at = 0;
  for (const wait of [0, 0.45, 0.45, 0.3, 0.3]) { at += wait; await it.page.waitForTimeout(wait * 1000); buttons.push(await it.buttonAt(ok)); await it.touch(ok, now + at); }
  await it.page.waitForTimeout(50); assert.deepEqual(buttons, ['OK', 'OK', 'Skip the rest', 'Skip the rest', 'Skip the rest']); assert.equal(await it.count('row'), 4);
  await it.press('Skip the rest'); await it.sees('footer', '0 of 2 answered');  // the two misses
});

test('a double tap on a line to put in order gives it a number, and doesn’t take it back', async t => {
  const it = await device(t, { github: githubWith([section('S', [exercise('o', { kind: 'order', options: undefined, items: [question('1', '', '– A', '– B')] })])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('choice', '– B');
  await it.twice(it.button('– B')); assert.deepEqual((await it.texts('number')).filter(Boolean), ['1']);
  await it.press(/– B$/); assert.deepEqual((await it.texts('number')).filter(Boolean), [], 'a tap after that does');
});

test('in a test, tapping “Next” again doesn’t answer the next question with nothing', async t => {
  const items = ['Jedna', 'Dva', 'Tři'].map((q, i) => question(`${i + 1}`, q, 'ano'));
  const hub = githubWith([section('T', [exercise('t', { kind: 'type', options: undefined, items })], { test: true })]), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/); await it.write('ano'); await it.press('Next'); await it.sees('question', 'Dva');
  const next = await it.placeOf(it.button('Next'));
  for (const _ of [1, 2]) { await it.page.waitForTimeout(550); await it.touch(next); }
  await it.page.waitForTimeout(100); assert.equal(await it.read('question'), 'Dva');
  await it.page.waitForTimeout(400); await it.press('Next'); await it.sees('question', 'Tři');  // that is someone who doesn’t know it
  await it.key('Enter'); await it.write('ne'); await it.key('Enter'); await it.sees('title', '1 of 3');
  await it.sees('missed', 'Dva → ano You wrote: nothing');
});
