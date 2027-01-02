// Answering questions, one on the screen at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device, eventually } from './helpers/device.js';
import { exercise, githubWith, question, section } from './helpers/lessons.js';

const DIALOGUE = ['– Ahoj, jak se máš?', '– Dobře, a ty?', '– Taky dobře, díky.'];  // from the sample, in the right order

test('all kinds: choose, miss, type with accents, put in order, and check yourself', async t => {
  const it = await device(t);
  await it.press(/^Start/); await it.sees('question', 'červený'); assert.equal(await it.button('Check').count(), 0, 'one tap is enough');
  await it.press('green'); assert.equal(await it.verdict(), 'Not yet');
  await it.press('Next'); await it.press('green'); assert.equal(await it.verdict(), 'Right');
  await it.press('Next'); await it.write('jsme'); await it.key('Enter'); assert.equal(await it.verdict(), 'Right');
  await it.key('Enter'); await it.write('je'); assert.equal(await it.enterKey(), 'next'); await it.key('Enter');
  await it.page.keyboard.type('jsou'); assert.equal(await it.enterKey(), 'go');  // in the second gap by now
  await it.press('Check'); assert.equal(await it.verdict(), 'Right');
  await it.press('Next'); await it.write('dobry den'); await it.press('Check'); assert.equal(await it.verdict(), 'Check the accents');
  // The missed one is back, after four others.
  await it.press('Next'); await it.press('red'); assert.equal(await it.verdict(), 'Right');
  await it.press('Next'); for (const line of DIALOGUE) await it.press(line);
  await it.press('Check'); assert.equal(await it.verdict(), 'Right');
  await it.press('Next'); await it.sees('hint', /Say your answer/); await it.write('Dobře.', 'Your answer'); await it.press('Show an example answer');
  await it.press('Got it');
  await it.sees('title', '4 of 6');
  assert.deepEqual(await it.texts('missed'), ['červený → red', 'How do you say “good day”? → Dobrý den'], 'what you had wrong the first time');
  await it.press('Done');
  await it.sees('start', /All done for today/);
});

test('an answer with several parts is as good as the worst of them', async t => {
  const type = { kind: 'type', options: undefined }, it = await device(t, { github: githubWith([section('S', [
    exercise('p', { note: 'A rule.', items: [question('1', '{} nebo {}?', 'ano', 'ne'), question('2', '{} i {}!', 'ano', 'ne')] }),
    exercise('w', { ...type, items: [question('1', '{} a {}', 'káva', 'čaj'), question('2', '{} a {}!', ['káva', 'kafe'], 'čaj')] }),
    exercise('o', { kind: 'order', options: undefined, items: [question('1', 'Seřaďte', '– A', '– B', '– C')] })])]) });
  const said = () => it.read('verdict'), check = it.button('Check');
  await it.connect(); await it.press(/^Start/);
  assert.equal(await it.part('nextGap').getAttribute('aria-label'), 'Gap 1');
  await it.press('ano'); assert.equal(await it.read('question'), 'ano nebo ?');
  assert.equal(await it.part('nextGap').getAttribute('aria-label'), 'Gap 2');
  assert.equal(await check.isEnabled(), false, 'there is another gap');
  await it.press('ano'); await it.press('Check');
  assert.equal(await said(), 'Not yet ano nebo ne? You chose: ano / ano Count as right Grammar from the book A rule.');
  assert.equal(await it.part('choice').first().isEnabled(), false); assert.equal(await check.count(), 0, 'you have answered');
  await it.press('Next'); await it.press('ano'); await it.press('ne'); await it.press('Check');
  assert.equal(await said(), 'Right', 'and no more than that');
  await it.press('Next'); assert(await it.leavesTypingAlone()); await it.write('káva'); await it.write(' caj ', 'Gap 2'); await it.press('Check');
  assert.equal(await said(), 'Check the accents káva a čaj You wrote: káva / caj Count as right');
  assert.equal(await it.page.getByLabel('Gap 1').isEnabled(), false); assert.equal(await check.count(), 0);
  await it.press('Next'); await it.write('kafe'); await it.write('rum', 'Gap 2'); await it.press('Check');
  assert.equal(await said(), 'Not yet káva a čaj! You wrote: kafe / rum Count as right', 'of several right answers, the first one');
  await it.press('Next'); assert.equal(await it.read('question'), 'Seřaďte');
  await it.press('– A'); await it.press('– C'); assert.equal(await check.isEnabled(), false, 'there is another line');
  await it.press('– B'); await it.press('Check'); assert.equal(await said(), 'Not yet – A – B – C Count as right');
  assert.equal(await it.part('placed').first().isEnabled(), false); assert.equal(await check.count(), 0);
});

test('each kind of question says what to do, and the exercise can say it better', async t => {
  const one = (id, q, a, more) => exercise(id, { options: undefined, items: [question('1', q, ...a)], ...more }), choose = { kind: 'pick', options: ['ano', 'ne'] };
  const all = [
    [one('a', 'Jedna', ['ano'], choose), 'Tap the right answer.'],
    [one('b', '{} a {}', ['ano', 'ne'], choose), 'Tap the answers, from the first gap to the last. Tap a gap to empty it.'],
    [one('c', '{} dům', ['ten'], { kind: 'type' }), 'Type what goes in the gap.'], [one('d', 'Dům?', ['ano'], { kind: 'type' }), 'Type your answer.'],
    [one('e', '', ['– A', '– B'], { kind: 'order' }), 'Tap the lines in the right order. Tap a placed line to take it back.'],
    [one('f', 'Mluvte', [], { kind: 'self' }), 'Say your answer out loud, or write it here.'],
    [one('g', 'Opakujte', [], { kind: 'self', write: [] }), 'Say it out loud.'],
    [one('h', 'Tři', ['ano'], { ...choose, hint: 'Look at the menu.' }), 'Look at the menu.']];
  const it = await device(t, { github: githubWith(all.map(([e]) => section(`Part ${e.id}`, [e]))) });
  await it.connect();
  for (const [{ id, task }, hint] of all) {
    if (id !== 'a') await it.unfold(`Part ${id}`);
    await it.press(new RegExp(task)); await it.sees('context', task); assert.equal(await it.read('hint'), hint, task);
    await it.press('Stop'); await it.button('Settings').waitFor();
  }
});

test('an answer that is fine but not in the key can count as right', async t => {
  const it = await device(t);
  await it.press(/Write the verb/);
  await it.write('my jsme'); await it.press('Check'); assert.equal(await it.verdict(), 'Not yet');
  await it.twice(it.button('Count as right'));
  await it.sees('question', /Vlak/); await it.write('je'); await it.write('jsou', 'Gap 2'); await it.press('Check'); await it.press('Next');
  await it.write('dobrý den'); await it.press('Check'); await it.press('Next');
  // On into the next exercises. The last one, for speaking, has no score.
  for (const line of DIALOGUE) await it.press(line);
  await it.press('Check'); await it.press('Next'); await it.press('Show an example answer'); await it.press('Got it');
  await it.sees('title', '4 of 4'); await it.press('Done');
  await it.sees('start', 'Continue'); assert.equal(await it.button(/^Review/).count(), 0, 'it was saved as right');
});

test('an answer without anything in it is a miss, and the exercise says that it isn’t from the book', async t => {
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { kind: 'type', options: undefined, added: true, items: [question('1', 'Ano?', 'ano')] })])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('context', 'not an exercise in the book');
  await it.write('  '); await it.press('Check'); assert.equal(await it.read('verdict'), 'Not yet Ano? → ano You wrote: nothing Count as right');
});

test('a speaking exercise: write, compare, and see it again later instead of over and over', async t => {
  const hub = githubWith([section('S', [
    exercise('e', {
      kind: 'self', options: undefined, task: 'Mluvte', unkeyed: true, from: 'From the manual.', hint: 'Name some food.',
      write: ['jídlo', 'pití'], items: [question('1', '', 'knedlíky')],
    }),
    exercise('f', { kind: 'self', options: undefined, task: 'Opakujte', source: 'p. 2', with: true, write: [], items: [question('1', 'Dobrý den')] })])]);
  const it = await device(t, { github: hub });
  await it.connect();
  await it.sees('exercise', /^p\. 1\s*Mluvte/); await it.sees('exerciseBelow', /^p\. 2\s*Opakujte/); assert.equal(await it.count('exerciseBelow'), 1);
  await it.press(/Mluvte/); await it.sees('hint', 'Name some food.'); assert(await it.leavesTypingAlone());
  await it.write(' guláš ', 'jídlo'); await it.write('  ', 'pití'); await it.press('Show an example answer');
  await it.sees('model', 'knedlíky'); assert.equal(await it.page.getByText('From the manual.').count(), 0);
  assert.equal(await it.page.getByLabel('jídlo').inputValue(), ' guláš ', 'yours stays, to compare');
  assert.equal(await it.page.getByLabel('jídlo').isEditable(), false);
  assert.equal(await it.page.getByLabel('pití').count(), 0);
  await it.press('Ask me again');
  await it.sees('context', 'Opakujte');  // on to the next exercise
  assert.equal(await it.count('box'), 0); await it.press('Got it');
  await it.sees('context', 'Mluvte'); await it.press('Show an example answer'); await it.press('Ask me again');  // the only one left
  await it.sees('title', 'All done');
  assert.equal(await it.read('context'), 'All done What you still want to practise is under Review on the first screen.'); await it.press('Done');
  await it.sees('start', /1 question to see again/);
  await eventually(() => hub.answersTo('c/l1/e/1').some(({ a }) => a === 'jídlo: guláš'), true);
});

test('a list of words to use in your own answer changes nothing in the exercise', async t => {
  const words = Array.from({ length: 12 }, (_, i) => `a long expression to use, number ${i}`), talk = { kind: 'self', options: words, items: [question('1', 'Mluvte')] };
  const it = await device(t, { github: githubWith([section('S', [exercise('s', talk)])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('question', 'Mluvte'); assert.equal(await it.count('choice'), 0); await it.press('Got it');
  await it.sees('title', 'All done');
});

test('an exercise has what the lesson gives with it, folded when it is long, and nothing empty', async t => {
  // The last two are notes for whoever edits the lesson, so they don’t show.
  const more = { example: 'Já jsem doma.', note: 'být: jsem, jsi, je', tip: 'Say it out loud too.', unkeyed: true, from: 'Who wrote it.' };
  const it = await device(t, { github: githubWith([section('S', [exercise('a', more), exercise('b')])]) });
  await it.connect(); await it.press(/^Start/);
  await it.sees('context', 'Task a');
  assert.equal(await it.read('context'), 'p. 1 Task a Já jsem doma. Grammar from the book From the teacher’s guide');
  await it.unfold('Grammar from the book'); await it.unfold('From the teacher’s guide');
  assert.equal(await it.read('context'), 'p. 1 Task a Já jsem doma. Grammar from the book být: jsem, jsi, je From the teacher’s guide Say it out loud too.');
  // For the next questions all of this is one line, with the general hint in it too.
  await it.press('ano'); await it.press('Next'); await it.sees('question', 'Dva'); assert.equal(await it.read('context'), 'Task a');
  assert(!await it.part('hint').isVisible());
  await it.unfold('Task a');
  assert.equal(await it.read('context'),
    'Task a p. 1 Já jsem doma. Grammar from the book být: jsem, jsi, je From the teacher’s guide Say it out loud too. Tap the right answer.');
  await it.press('ne'); await it.press('Next');
  await it.sees('context', 'Task b'); assert.equal(await it.read('context'), 'p. 1 Task b');
});

test('a text from a lesson shows as it is, also when it looks like a part of a web page', async t => {
  const odd = '<b>5 < 6</b> & <img src="x">';
  const sections = [section(odd, [exercise('e', { task: odd, note: odd, options: [odd, 'ne'], items: [question('1', `${odd} {}`, 'ne')] })])];
  const it = await device(t, { github: githubWith(sections) });
  await it.connect(); assert.equal(await it.read('start'), `Start First · ${odd}`);
  await it.press(/^Start/); assert.deepEqual([await it.read('task'), await it.texts('choice')], [odd, [odd, 'ne']]);
  await it.press(odd); assert.equal(await it.read('verdict'), `Not yet ${odd} ne You chose: ${odd} Count as right Grammar from the book ${odd}`);
});

test('a text has its own name or the general one, and stays there after the first question', async t => {
  const items = [question('1', 'Čaj stojí {}.', '20'), question('2', 'Čaj stojí {}.', '20')], menu = { options: ['20', '30'], text: 'čaj 20', items };
  const it = await device(t, { github: githubWith([section('S', [exercise('a', { ...menu, textTitle: 'Jídelní lístek' }), exercise('b', menu)])]) });
  await it.connect(); await it.press(/^Start/);
  const title = async () => [await it.part('textTitle').textContent(), await it.part('textTitle').getAttribute('lang')];
  assert.deepEqual(await title(), ['Jídelní lístek', 'cs']);
  await it.unfold('Jídelní lístek'); assert(await it.page.getByText('čaj 20').isVisible());
  await it.press('20'); await it.press('Next'); assert(await it.page.getByText('čaj 20').isVisible());
  await it.press('20'); await it.press('Next'); await it.sees('task', 'Task b');
  assert.deepEqual(await title(), ['Read the text', null]);
});
