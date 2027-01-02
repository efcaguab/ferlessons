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
  await it.sees('task', 'Choose'); assert.equal(await it.count('row'), 4); assert.deepEqual(await it.texts('place'), ['p. 2']); await it.sees('footer', /0 of 4 answered.*Skip this exercise/);
  await it.row(1).press('ano'); await it.row(1).sees('right', 'ano'); assert.equal(await it.count('verdict'), 0);
  await it.row(2).press('ne'); await it.row(2).sees('wrong', 'ne'); await it.press('OK');
  await it.row(3).press('ne'); await it.press('Count as right'); await it.row(3).sees('right', 'ne');
  assert.deepEqual([await it.row(3).texts('right'), await it.row(3).count('wrong'), await it.row(3).count('sign')], [['ne', 'ne'], 0, 1], 'green in the gap and on the choice');
  await it.press('Skip the rest');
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

test('one button checks all that you filled in, and its misses show one after the other', async t => {
  const pair = id => question(id, `{} pes je ${id} {}.`, 'Ten', 'malý'), pick = (id, items) => exercise(id, { options: ['Ten', 'Ta', 'malý', 'malá'], items });
  const it = await device(t, { github: githubWith([section('S', [pick('g', ['1', '2', '3', '4'].map(pair)), pick('h', [...['1', '2', '3'].map(pair), question('4', 'Ten pes je 4 {}.', 'malý')]),
    exercise('t', { kind: 'type', options: undefined, items: four('Slovo', 'čaj') })])], { 'courses/c/l1/v.mp3': 'the voice' }) });
  const fill = async (n, ...words) => { for (const word of words) await it.row(n).press(word); }, button = it.part('footer').getByRole('button');
  await it.connect(); await it.press(/^Start/);
  await fill(1, 'Ten'); await it.sees('footer', 'Skip this exercise'); await fill(1, 'malý'); assert.equal(await it.row(1).count('right'), 0, 'not before you check');
  await it.press('Check'); assert.deepEqual(await it.row(1).texts('right'), ['Ten', 'malý']); await it.sees('footer', 'Skip the rest'); const sound = await it.waves();
  await fill(2, 'Ta', 'malá'); await fill(3, 'Ten', 'malý'); await fill(4, 'Ten', 'malá');
  await it.press('Check 3'); await it.sees('verdict', /Ten pes je 2 malý/); await it.sees('heard', '1 of 3 right'); assert.equal(await it.waves(), sound, 'silent when there is a miss');
  await it.press('OK'); await it.sees('verdict', /Ten pes je 4 malý.*You chose: Ten \/ malá/); await it.press('Count as right'); await it.gone('verdict');
  await it.press('Ask me 1 again'); await it.sees('question', /pes je 2/); await fill(1, 'Ten'); await it.press('malý'); await it.press('Check'); await it.press('Next');
  // The next answer takes all of them away. Here the last question needs only one tap.
  await it.sees('task', 'Task h'); await fill(1, 'Ta', 'malá'); await fill(2, 'Ta', 'malá');
  await it.press('Check 2'); await it.sees('verdict', /pes je 1/); await fill(4, 'malý'); await it.gone('verdict'); await it.press('Skip the rest'); await it.press('Skip this exercise');
  await it.sees('task', 'Task t'); const before = await it.waves();
  for (const n of [1, 2]) await it.row(n).write('čaj');
  await it.press('Check 2'); await it.row(2).sees('result', 'Right'); assert.equal((await it.listen()).at(-1), 'notes', 'no voice'); assert.equal(await it.waves(), before + sound, 'one sound for both');
  await it.row(3).write('čaj'); await it.tap(button); assert.equal((await it.listen()).at(-1), 'the voice', 'as always when it is only one');
});

test('what you filled in is checked when you stop, and only then', async t => {
  const hub = githubWith([section('S', [exercise('t', { kind: 'type', options: undefined, items: ['1', '2', '3', '4'].map(id => question(id, `Slovo ${id} {} {}`, 'čaj', 'káva')) })])]), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/);
  const write = async (n, first, second) => { await it.row(n).write(first); await it.row(n).write(second, 'Gap 2'); };
  await write(1, 'čaj', 'káva'); await write(2, 'čaj', 'ka'); await write(3, 'čaj', '');
  await it.leave(); await it.comeBack(); assert.equal(await it.count('result'), 0, 'not when you go to another app'); await it.sees('footer', 'Check 2');
  await it.press('Stop'); await it.sees('start', /^Continue1 question to see again/); await it.sees('goal', '2 of 40');
  await eventually(() => ['1', '2', '3'].map(id => hub.answersTo(`c/l1/t/${id}`).map(({ r, a }) => [r, a].join(' ')).join()), ['right ', 'wrong čaj / ka', '']);  // the third one isn't complete, so it stays new
  assert.deepEqual(await it.heard(), []);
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
  await it.press('Play'); await it.row(3).press('ano'); await it.listen(); assert.deepEqual(await it.playing(), ['the sound']);
  await it.row(3).press('Hear it'); assert.deepEqual(await it.playing(), ['voice 3']);
  await it.row(4).press('ano'); await it.row(4).sees('right', 'ano'); assert(!await it.row(4).button('Hear it').isVisible());
});

test('speaking questions on one screen can have a name for the box to write in, or no box', async t => {
  const talk = more => ({ kind: 'self', options: undefined, items: ['1', '2', '3', '4'].map(id => question(id, `Cena ${id}`, 'sto korun')), ...more });
  const hub = githubWith([section('S', [exercise('e', talk({ write: ['číslo'] })), exercise('f', talk({ write: [] }))])]), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/);
  await it.row(1).write('sto', 'číslo'); await it.row(1).press('Show'); await it.press('Skip the rest');
  await it.sees('task', 'Task f'); assert.equal(await it.part('box').count(), 0);
  for (const n of [1, 2, 3, 4]) { await it.row(n).press('Show'); await it.row(n).sees('result', 'sto korun'); }
  await it.press('Next'); await it.sees('context', 'You skipped 3 questions.'); await it.press('Done');
  await eventually(() => hub.answersTo('c/l1/e/1').map(({ r, a }) => [r, a]), [['right', 'číslo: sto']]);
});

test('when you skip everything there is no score', async t => {
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { items: four('Volba', 'ano') })])]) });
  await it.connect(); await it.press(/^Start/); await it.press('Skip this exercise');
  await it.sees('title', 'Done for now'); await it.sees('context', 'You skipped 4 questions.'); await it.press('Done');
  await it.sees('lessonName', /0\/4/);
});
