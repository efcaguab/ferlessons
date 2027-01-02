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
  await it.sees('task', 'Write'); assert(await it.leavesTypingAlone());
  await it.row(1).write('čaj'); await it.key('Enter');
  await it.page.keyboard.type('caj'); await it.key('Enter');  // Enter goes on to the next one
  await it.row(2).sees('result', 'Check the accents: čaj');
  for (const n of [3, 4]) { await it.row(n).write('čaj'); await it.row(n).press('Check'); }
  await it.press('Next');
  await it.sees('task', 'Say it'); assert(await it.leavesTypingAlone());
  await it.row(1).write('sto', 'Your answer'); await it.key('Enter'); await it.row(1).sees('result', 'sto korun');
  for (const n of [2, 3, 4]) await it.row(n).press('Show');
  await it.row(2).press('Ask again'); await it.row(3).press('Ask again'); await it.row(3).press('Ask again'); await it.press('Ask me 1 again');
  await it.sees('row', 'Cena 2'); await it.row(1).press('Show'); await it.press('Next');
  await it.sees('title', '6 of 9'); assert.equal(await it.read('context'), '6 of 9 right the first time You skipped 1 question.');
  await it.press('Done');
  await it.sees('start', 'Continue'); assert.doesNotMatch((await it.texts('start')).join(), /again/);
  const expected = { 'c/2': 'wrong right', 'c/3': 'right', 'c/4': '', 's/1': 'right', 's/2': 'wrong right', 's/3': 'right', 's/4': 'right' };
  await eventually(() => Object.fromEntries(Object.keys(expected).map(q => [q, hub.answersTo(`c/l1/${q}`).map(a => a.r).join(' ')])), expected);
  assert.equal(hub.answersTo('c/l1/s/1')[0].a, 'sto');
});

test('each question says how it went, and the button below says what comes next', async t => {
  const items = four('Volba', 'ano').map(({ voice, ...item }) => item);
  const it = await device(t, { github: githubWith([section('S', [exercise('c', { note: 'A rule.', items })])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('row', 'Volba 4');
  const footer = () => it.read('footer'), heard = () => it.read('heard'), all = async n => [await it.row(n).texts('right'), await it.row(n).texts('wrong')];
  assert.equal(await footer(), '0 of 4 answered Skip this exercise'); assert.equal(await it.count('goOn'), 0);
  await it.row(1).press('ano'); assert.deepEqual(await all(1), [['ano', 'ano'], []], 'in the gap and on the choice'); assert.equal(await heard(), 'Right');
  assert.equal(await footer(), 'Right 1 of 4 answered Skip the rest'); assert.equal(await it.count('goOn'), 0);
  await it.row(2).press('ne'); assert.deepEqual(await all(2), [['ano'], ['ne', 'ne']]);
  assert.equal(await footer(), 'Not yet Volba 2 ano You chose: ne A rule. Count as right 2 of 4 answered OK'); assert.equal(await it.count('goOn'), 1, 'stands out now');
  await it.press('OK'); assert.equal(await footer(), '2 of 4 answered Skip the rest');
  await it.row(3).press('ano');
  await it.row(4).press('ne'); assert.equal(await footer(), 'Not yet Volba 4 ano You chose: ne A rule. Count as right Ask me 2 again', 'the last one needs no OK');
  await it.press('Count as right'); assert.deepEqual(await all(4), [['ne', 'ne'], []]); assert.equal(await footer(), 'Right Ask me 1 again');
  await it.press('Ask me 1 again');
  await it.sees('footer', '0 of 1'); assert.equal(await footer(), '0 of 1 answered Skip this exercise');
  await it.row(1).press('ne'); await it.press('Count as right'); assert.equal(await footer(), 'Right Next');
  await it.press('Next'); assert.equal(await it.read('context'), '3 of 4 right the first time');
});

test('Enter goes to the next gap and then to the next question, and after a tap on Check the keyboard goes away', async t => {
  const items = ['1', '2', '3', '4'].map(id => question(id, `Slovo ${id} {} a {}`, 'káva', 'čaj'));
  const hub = githubWith([section('S', [exercise('t', { kind: 'type', options: undefined, items })])]);
  const it = await device(t, { github: hub }), type = async (...words) => { for (const word of words) { await it.page.keyboard.type(word); await it.key('Enter'); } };
  await it.connect(); await it.press(/^Start/);
  await it.tap(it.row(2).where.getByLabel('Gap 1'));
  await type('káva'); assert.equal(await it.enterKey(), 'next', 'there is another question');
  await type('čaj'); assert.equal(await it.row(2).read('result'), 'Right');
  await type('káva'); await it.page.keyboard.type('caj'); await it.row(3).press('Check');  // in the next question by now
  assert.equal(await it.row(3).read('result'), 'Check the accents: káva … čaj More'); assert.equal(await it.keyboardIsUp(), false);
  // With the second gap filled already, Enter in the first one and then a tap is still a tap.
  await it.row(1).write('čaj', 'Gap 2'); await it.row(1).write('káva'); await it.key('Enter'); await it.tap(it.part('goOn'));
  assert.equal(await it.row(1).read('result'), 'Right'); assert.equal(await it.keyboardIsUp(), false, 'not on to the one that is left');
  await it.row(4).write(' '); await it.key('Enter'); await it.key('Enter');
  assert.equal(await it.count('result'), 3, 'nothing but a space is no answer');
  await it.row(4).write('káva'); await it.key('Enter'); await type('čaj'); assert.equal(await it.row(4).read('result'), 'Right');
  assert.equal(await it.keyboardIsUp(), false, 'this was the last one');
  await it.press('Next'); await it.sees('title', '3 of 4');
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
  await it.sees('start', /^Continue 2 questions to see again/); await it.press(/^Continue/); await it.sees('question', 'Cena'); assert.equal(await it.count('row'), 0);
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
  await it.press('Stop'); await it.sees('start', /^Continue 1 question to see again/); await it.sees('goal', '2 of 40');
  await eventually(() => ['1', '2', '3'].map(id => hub.answersTo(`c/l1/t/${id}`).map(({ r, a }) => [r, a].join(' ')).join()), ['right ', 'wrong čaj / ka', '']);  // the third one isn't complete, so it stays new
  assert.deepEqual(await it.heard(), []);
});

test('each of several questions has its own voice, and the recording of the exercise goes first', async t => {
  const items = ['1', '2', '3', '4'].map(id => ({ ...question(id, `Volba ${id} {}`, 'ano'), voice: `${id}.mp3` }));
  const voices = Object.fromEntries(['1', '2', '3'].map(id => [`courses/c/l1/${id}.mp3`, `voice ${id}`]));  // the last one isn’t there yet
  const exercises = [exercise('e', { audio: 'a.mp3', items }), exercise('s', { kind: 'self', options: undefined, items })];
  const it = await device(t, { github: githubWith([section('S', exercises)], voices) });
  await it.connect(); await it.press(/^Start/); await it.sees('row', 'Volba 4');
  assert(!await it.row(1).button('Hear it').isVisible(), 'it would give the answer away');
  await it.row(1).press('ano'); assert.deepEqual(await it.listen(), ['notes', 'voice 1']);
  await it.row(2).press('ne'); assert.deepEqual(await it.heard(), ['notes', 'voice 1', 'voice 2'], 'at once after a miss');
  await it.row(1).press('Hear it'); assert.deepEqual(await it.playing(), ['voice 1']);
  await it.press('Play'); await it.row(3).press('ano'); await it.listen(); assert.deepEqual(await it.playing(), ['the sound']);
  await it.row(3).press('Hear it'); assert.deepEqual(await it.playing(), ['voice 3']);
  await it.row(4).press('ano'); await it.row(4).sees('right', 'ano'); assert(!await it.row(4).button('Hear it').isVisible());
  await it.press('Ask me 1 again'); await it.row(1).press('ano'); await it.press('Next');
  // A speaking question says its example.
  await it.sees('task', 'Task s'); await it.listen(); const before = (await it.heard()).length;
  await it.row(1).press('Show'); assert.deepEqual((await it.heard()).slice(before), ['voice 1']);
});

test('what you write for a speaking question stays as you wrote it, and counts once', async t => {
  const hub = githubWith([section('S', [exercise('s', { kind: 'self', options: undefined, items: four('Cena', 'sto korun') })])]), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/);
  const box = n => it.row(n).where.getByLabel('Your answer');
  await it.tap(box(1)); await it.page.keyboard.type(' dvě  stě '); assert.equal(await it.count('result'), 0, 'only Enter shows the example');
  await it.key('Enter'); assert.equal(await it.row(1).read('result'), 'sto korun'); assert.equal(await it.keyboardIsUp(), false);
  assert.equal(await box(1).isEditable(), false); await it.tap(box(1)); await it.key('Enter');
  await it.row(2).write('  ', 'Your answer'); await it.row(2).press('Show'); assert.equal(await box(2).getAttribute('placeholder'), 'Said out loud');
  await it.press('Skip the rest'); await it.press('Done');
  await eventually(() => hub.answers().map(({ q, r, a }) => [q, r, a]), [['c/l1/s/1', 'right', 'dvě  stě'], ['c/l1/s/2', 'right', undefined]]);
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

test('when you check several at once, a wrong accent isn’t right', async t => {
  const it = await device(t, { github: githubWith([section('S', [exercise('t', { kind: 'type', options: undefined, items: four('Slovo', 'čaj') })])]) });
  await it.connect(); await it.press(/^Start/); await it.row(1).write('caj'); await it.row(2).write('čaj');
  await it.press('Check 2'); await it.row(1).sees('result', 'Check the accents'); await it.row(2).sees('result', 'Right');
  assert.equal(await it.read('heard'), '1 of 2 right'); assert.equal(await it.waves(), 0);
});

test('what you write for speaking questions is never lost: one button shows the examples, and it is kept when you stop', async t => {
  const hub = githubWith([section('S', [exercise('s', { kind: 'self', options: undefined, items: four('Cena', 'sto korun') })])], { 'courses/c/l1/v.mp3': 'the voice' }), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/); await it.sees('footer', 'Skip this exercise');
  await it.row(1).write('jedna', 'Your answer'); await it.sees('footer', /answered Show$/); await it.row(2).write('dvě', 'Your answer');
  await it.press('Show 2'); await it.sees('footer', '2 of 4 answered Skip the rest'); assert.equal(await it.count('result'), 2);
  assert.deepEqual([await it.listen(), await it.read('heard')], [[], ''], 'nothing here is right or wrong');
  await it.row(3).write('tři', 'Your answer'); await it.tap(it.part('footer').getByRole('button')); assert.deepEqual(await it.listen(), ['the voice'], 'as always when it is only one');
  await it.row(4).write('čtyři', 'Your answer'); await it.press('Stop');
  await eventually(() => hub.answers().map(({ r, a }) => [r, a]), ['jedna', 'dvě', 'tři', 'čtyři'].map(text => ['right', text]));
});

test('when you stop in the middle of a word, that is no miss, and a right answer counts', async t => {
  let hub, it;
  for (const word of ['', 'ča']) {  // the second word. Once you are in its box, the first one is done
    hub = githubWith([section('S', [exercise('t', { kind: 'type', options: undefined, items: four('Slovo', 'čaj') })])]); it = await device(t, { github: hub });
    await it.connect(); await it.press(/^Start/); await it.row(1).write('káva'); await it.tap(it.row(2).where.getByLabel('Gap 1')); await it.page.keyboard.type(word);
    await it.press('Stop'); await eventually(() => hub.answers().map(({ q, r }) => [q, r]), [['c/l1/t/1', 'wrong']]);
  }
  await it.press(/^Continue/); await it.sees('question', 'Slovo 1'); await it.write('čaj'); await it.press('Check'); await it.press('Next');
  await it.sees('row', 'Slovo 2'); await it.row(1).write('čaj'); await it.press('Stop'); await eventually(() => hub.answersTo('c/l1/t/2').map(({ r }) => r), ['right']);
});

test('what to do is right for all questions on the screen', async t => {
  const items = four('Dám si', 'ano'); items[2] = question('3', '{} nebo {}?', 'ano', 'ne');
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { items, hint: 'Yes or no?' })])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('row', 'nebo'); assert.equal(await it.read('hint'), 'Yes or no? Tap a gap to empty it.');
});
