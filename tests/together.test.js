// Several short questions on one screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device, eventually } from './helpers/device.js';
import { exercise, githubWith, question, section } from './helpers/lessons.js';

// Four short questions in an exercise share a screen. `p` has only two, so these come one at a time.
const four = (q, a) => ['1', '2', '3', '4'].map(id => ({ ...question(id, `${q} ${id} {}`, a), voice: 'v.mp3' }));
const withSets = () => githubWith([section('S', [
  exercise('p', { task: 'One by one', example: 'Like this', note: 'A rule.', items: four('Jedna', 'ano').slice(0, 2) }),
  exercise('c', { task: 'Choose', source: 'p. 2', note: 'A rule.', audio: 'a.mp3', items: four('Volba', 'ano') }),
  exercise('t', { task: 'Write', kind: 'type', options: undefined, items: four('Slovo', 'čaj') }),
  exercise('s', { task: 'Say it', kind: 'self', options: undefined, items: four('Cena', 'sto korun').map(i => ({ ...i, q: i.q.replace(' {}', '') })) })])]);

test('short questions share a screen: the misses come back together, and what you skip stays new', async t => {
  const hub = withSets(), it = await device(t, { github: hub });
  await it.connect();
  await it.press(/^Start/); await it.sees('example', 'Like this'); await it.press('ne'); await it.press('Next');
  await it.sees('question', 'Jedna 2'); assert(!await it.page.getByText('Like this').isVisible());
  await it.press('Example'); await it.sees('sheet', 'Like this'); await it.press('Close');
  await it.press('ano'); await it.press('Next');
  // The miss waits until after the four that belong together.
  await it.sees('task', 'Choose'); assert.equal(await it.count('row'), 4); assert.deepEqual(await it.texts('place'), ['p. 2']); await it.sees('footer', /0 of 4 answered.*Skip these/);
  await it.row(1).press('ano'); await it.row(1).sees('right', 'ano'); assert.equal(await it.count('verdict'), 0);
  await it.row(2).press('ne'); await it.row(2).sees('wrong', 'ne'); await it.press('OK');
  await it.row(3).press('ne'); await it.press('Count as right'); await it.row(3).sees('right', 'ne');
  assert.deepEqual([await it.row(3).texts('right'), await it.row(3).count('wrong'), await it.row(3).count('sign')], [['ne', 'ne'], 0, 1], 'green in the gap and on the choice');
  await it.press('Skip the last one');
  await it.sees('footer', '0 of 1 answered'); await it.sees('row', 'Volba 2'); await it.row(1).press('ano'); await it.press('Next');
  await it.sees('question', 'Jedna 1'); await it.press('ano'); await it.press('Next');
  await it.sees('task', 'Write');
  await it.row(1).write('čaj'); await it.key('Enter');
  await it.page.keyboard.type('caj'); await it.key('Enter');  // Enter goes on to the next one
  await it.row(2).sees('result', 'Check the accents: čaj');
  for (const n of [3, 4]) { await it.row(n).write('čaj'); await it.row(n).press('Check'); }
  await it.press('Next');
  await it.sees('task', 'Say it');
  await it.row(1).write('sto', 'Your answer'); await it.key('Enter'); await it.row(1).sees('result', 'sto korun');
  for (const n of [2, 3, 4]) await it.row(n).press('Show');
  await it.row(2).press('Ask again'); await it.row(3).press('Ask again'); await it.row(3).press('Ask again'); await it.press('Ask me 1 again');
  await it.sees('row', 'Cena 2'); await it.row(1).press('Show'); await it.press('Next');
  await it.sees('title', '6 of 9'); await it.sees('context', 'You skipped 1 question.'); await it.press('Done');
  await it.sees('start', 'Continue'); assert.doesNotMatch((await it.texts('start')).join(), /again/);
  const results = question => hub.answersTo(`c/l1/${question}`).map(a => a.r).join();
  await eventually(() => ['c/2', 'c/3', 'c/4', 's/1', 's/2', 's/3', 's/4'].map(results), ['wrong,right', 'right', '', 'right', 'wrong,right', 'right', 'right']);
  assert.equal(hub.answersTo('c/l1/s/1')[0].a, 'sto');
});

test('speaking questions on one screen are kept when you stop or leave the app, and come back one by one', async t => {
  const hub = withSets(), it = await device(t, { github: hub });
  await it.page.clock.install(); await it.connect(); await it.press(/Say it/);
  await it.row(1).press('Show'); await it.row(2).press('Show'); await it.row(1).press('Ask again');
  await it.leave(); await eventually(() => hub.answers().map(a => a.r).sort(), ['right', 'wrong']); await it.comeBack();
  await it.row(2).press('Ask again');  // after it was kept as right
  // Also when a sync had taken them before they were settled.
  await it.row(3).press('Show'); await it.page.clock.runFor(16000);
  const third = () => hub.answersTo('c/l1/s/3').map(a => a.r);
  await eventually(third, ['wrong']); await it.leave(); await eventually(third, ['right']); await it.comeBack();
  await it.row(4).press('Show'); await it.press('Stop');  // this one counts as right too
  await it.sees('start', /^Continue2 questions to see again/); await it.press(/^Continue/); await it.sees('question', 'Cena'); assert.equal(await it.count('row'), 0);
});

test('each of several questions has its own voice, and the recording of the exercise goes first', async t => {
  const items = ['1', '2', '3', '4'].map(id => ({ ...question(id, `Volba ${id} {}`, 'ano'), voice: `${id}.mp3` }));
  const voices = Object.fromEntries(['1', '2', '3'].map(id => [`courses/c/l1/${id}.mp3`, `voice ${id}`]));  // the last one isn’t there yet
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { audio: 'a.mp3', items })])], voices) });
  await it.connect(); await it.press(/^Start/); await it.sees('row', 'Volba 4');
  assert(!await it.row(1).button('Hear it').isVisible(), 'it would give the answer away');
  await it.row(1).press('ano'); assert.deepEqual(await it.listen(), ['notes', 'voice 1']);
  await it.row(2).press('ne'); assert.deepEqual(await it.heard(), ['notes', 'voice 1', 'voice 2'], 'at once after a miss');
  await it.row(1).press('Hear it'); assert.deepEqual(await it.playing(), ['voice 1']);
  await it.playSound(); await it.row(3).press('ano'); await it.listen(); assert.deepEqual(await it.playing(), ['the sound']);
  await it.row(3).press('Hear it'); assert.deepEqual(await it.playing(), ['voice 3']);
  await it.row(4).press('ano'); await it.row(4).sees('right', 'ano'); assert(!await it.row(4).button('Hear it').isVisible());
});

test('speaking questions on one screen can have a name for the box to write in, or no box', async t => {
  const talk = more => ({ kind: 'self', options: undefined, items: ['1', '2', '3', '4'].map(id => question(id, `Cena ${id}`, 'sto korun')), ...more });
  const hub = githubWith([section('S', [exercise('e', talk({ write: ['číslo'] })), exercise('f', talk({ write: [] }))])]), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/);
  await it.row(1).write('sto', 'číslo'); await it.row(1).press('Show'); await it.press('Skip the other 3');
  await it.sees('task', 'Task f'); assert.equal(await it.part('box').count(), 0);
  for (const n of [1, 2, 3, 4]) { await it.row(n).press('Show'); await it.row(n).sees('result', 'sto korun'); }
  await it.press('Next'); await it.sees('context', 'You skipped 3 questions.'); await it.press('Done');
  await eventually(() => hub.answersTo('c/l1/e/1').map(({ r, a }) => [r, a]), [['right', 'číslo: sto']]);
});

test('when you skip everything there is no score', async t => {
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { items: four('Volba', 'ano') })])]) });
  await it.connect(); await it.press(/^Start/); await it.press('Skip these');
  await it.sees('title', 'Done for now'); await it.sees('context', 'You skipped 4 questions.'); await it.press('Done');
  await it.sees('lessonName', /0\/4/);
});
