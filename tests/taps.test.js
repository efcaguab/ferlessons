// A double tap: its second half lands on what has just come in the same place, and the app ignores it (screens/taps.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device } from './helpers/device.js';
import { exercise, githubWith, question, section } from './helpers/lessons.js';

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

test('a double tap on the first screen doesn’t answer the first question', async t => {
  const it = await device(t);
  assert(['red', 'green', 'black'].includes(await it.twice(it.button(/^Start/))), 'a choice is where “Start” was');
  await it.sees('question', 'červený'); assert.equal(await it.count('verdict'), 0);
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
