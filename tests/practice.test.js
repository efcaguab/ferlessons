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
  await it.press('Next'); await it.sees('place', /^Once more · /); await it.press('red'); assert.equal(await it.verdict(), 'Right');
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
  assert.equal(await said(), 'Not yet ano nebo ne? You chose: ano / ano A rule. Count as right');
  assert.equal(await it.part('choice').first().isEnabled(), false); assert.equal(await check.count(), 0, 'you have answered');
  await it.press('Next'); await it.press('ano'); await it.press('ne'); await it.press('Check');
  assert.equal(await said(), 'Right', 'and no more than that');
  await it.press('Next'); assert(await it.leavesTypingAlone()); await it.write(' caj ', 'Gap 2'); await it.key('Enter'); assert.equal(await it.count('verdict'), 0, 'not with an empty gap');
  await it.page.keyboard.type('káva'); await it.press('Check');  // in that gap by now
  assert.equal(await said(), 'Check the accents káva a čaj You wrote: káva / caj Count as right');
  assert.equal(await it.page.getByLabel('Gap 1').isEnabled(), false); assert.equal(await check.count(), 0);
  await it.press('Next'); await it.write('kafe'); await it.write('rum', 'Gap 2'); await it.press('Check');
  assert.equal(await said(), 'Not yet kafe a čaj! You wrote: kafe / rum Count as right', 'of several right answers, the one that is most like yours');
  await it.press('Next'); assert.equal(await it.read('question'), 'Seřaďte');
  await it.press('– A'); await it.press('– C'); assert.equal(await check.isEnabled(), false, 'there is another line');
  await it.press('– B'); await it.press('Check'); assert.equal(await said(), 'Not yet 1. – A 2. – B 3. – C Count as right');
  assert.equal(await it.part('choice').first().isEnabled(), false); assert.equal(await check.count(), 0);
});

test('each kind of question says what to do, and the exercise can say it better', async t => {
  const one = (id, q, a, more) => exercise(id, { options: undefined, items: [question('1', q, ...a)], ...more }), choose = { kind: 'pick', options: ['ano', 'ne'] };
  const all = [
    [one('a', 'Jedna', ['ano'], choose), 'Tap the right answer.'],
    [one('b', '{} a {}', ['ano', 'ne'], choose), 'Tap the answers, from the first gap to the last. Tap a gap to empty it.'],
    [one('c', '{} dům', ['ten'], { kind: 'type' }), 'Type what goes in the gap.'], [one('d', 'Dům?', ['ano'], { kind: 'type' }), 'Type your answer.'],
    [one('e', '', ['– A', '– B'], { kind: 'order' }), 'Tap the lines in the right order. Tap one again to take its number back.'],
    [one('f', 'Mluvte', [], { kind: 'self' }), 'Say your answer out loud, or write it here.'],
    [one('g', 'Opakujte', [], { kind: 'self', write: [] }), 'Say it out loud.'],
    [one('h', 'Tři', ['ano'], { ...choose, hint: 'Look at the menu.' }), 'Look at the menu.'],
    [one('i', '{} i {}', ['ano', 'ne'], { ...choose, hint: 'Yes or no?' }), 'Yes or no? Tap a gap to empty it.']];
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
  await it.page.waitForTimeout(700); await it.twice(it.button('Count as right'));
  await it.sees('question', /Vlak/); await it.write('je'); await it.write('jsou', 'Gap 2'); await it.press('Check'); await it.press('Next');
  await it.write('dobrý den'); await it.press('Check'); await it.press('Next');
  // On into the next exercises. The last one, for speaking, has no score.
  for (const line of DIALOGUE) await it.press(line);
  await it.press('Check'); await it.press('Next'); await it.press('Show an example answer'); await it.press('Got it');
  await it.sees('title', '4 of 4'); await it.press('Done');
  await it.sees('start', 'Continue'); assert.doesNotMatch((await it.texts('start')).join(), /again/, 'it was saved as right');
});

test('lines to put in order get a number where they are', async t => {
  const lines = ['– Ahoj!', '– Ahoj!', '– Jak se máš?', '– Dobře.'];  // the same words twice
  const hub = githubWith([section('S', [exercise('o', { kind: 'order', options: undefined, items: ['1', '2'].map(id => question(id, `Dialog ${id}`, ...lines)) })])]), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/);
  const line = (text, n = 0) => it.part('choice').filter({ hasText: text }).nth(n), number = (...which) => line(...which).locator('b').textContent();
  const places = () => it.part('choice').evaluateAll(all => all.map(e => `${e.querySelector('span').textContent} ${e.getBoundingClientRect().y}`));
  await line('Dobře').waitFor(); const before = await places();
  await it.tap(line('Dobře')); await it.tap(line('Jak')); await it.sees('footer', /2 of 4/); assert(await it.button('Check').isDisabled());
  await it.tap(line('Dobře'));  // takes the 1 back, and the next one gets it
  await it.tap(line('Ahoj', 1)); await it.tap(line('Ahoj')); await it.tap(line('Dobře'));
  assert.deepEqual([await number('Ahoj', 1), await number('Jak'), await number('Ahoj'), await number('Dobře')], ['1', '2', '3', '4']);
  await it.press('Check'); await it.sees('verdict', 'Not yet 1. – Ahoj! 2. – Ahoj! 3. – Jak se máš? 4. – Dobře.');
  // Now each has the number that it should have, and says whether it had it.
  const marks = async (...which) => [await number(...which), await line(...which).getAttribute('class')];
  assert.deepEqual([await marks('Ahoj', 1), await marks('Ahoj'), await marks('Jak'), await marks('Dobře')], [['1', 'chosen right'], ['2', 'chosen wrong'], ['3', 'chosen wrong'], ['4', 'chosen right']]);
  assert.deepEqual(await places(), before, 'nothing moved');
  await it.press('Next'); await it.sees('question', 'Dialog 2');  // now the other way round
  for (const which of [['Ahoj'], ['Jak'], ['Dobře'], ['Ahoj', 1]]) await it.tap(line(...which));
  await it.press('Check'); assert.deepEqual([await marks('Ahoj'), await marks('Ahoj', 1), await marks('Jak'), await marks('Dobře')], [['1', 'chosen right'], ['2', 'chosen wrong'], ['3', 'chosen wrong'], ['4', 'chosen wrong']]);
  await it.press('Count as right'); await it.press('Stop');
  await eventually(() => hub.answers().map(({ q, r, a }) => [q, r, a]), [['c/l1/o/1', 'wrong', '1 / 3 / 1 / 4'], ['c/l1/o/2', 'right', undefined]]);
});

test('what you wrote is compared with the example, letter by letter, when they are nearly the same', async t => {
  const talk = { kind: 'self', options: undefined };
  const it = await device(t, { github: githubWith([section('S', [
    exercise('e', { ...talk, items: [question('1', 'Co si dáš?', 'Dám si kávu.'), question('2', 'A ty?', 'Dám si čaj.')] }),
    exercise('f', { ...talk, items: ['1', '2', '3', '4'].map(id => question(id, `Cena ${id}`, 'sto korun')) })])]) });
  await it.connect(); await it.press(/^Start/);
  await it.write('dam si kavu', 'Your answer'); await it.press('Show an example answer');
  assert.deepEqual([await it.texts('mine'), await it.texts('letters')], [['dam si kavu'], ['a', 'a', 'á', 'á']]); await it.press('Got it');
  await it.sees('question', 'A ty?'); await it.write('Nic, děkuju.', 'Your answer'); await it.press('Show an example answer'); await it.sees('model', 'Dám si čaj.');
  assert.equal(await it.part('box').inputValue(), 'Nic, děkuju.'); assert.deepEqual([await it.count('mine'), await it.count('letters')], [0, 0], 'something else');
  await it.press('Got it'); await it.row(1).write('sto korum', 'Your answer'); await it.row(1).press('Show');  // several questions on one screen
  assert.deepEqual([await it.row(1).texts('mine'), await it.row(1).texts('letters')], [['sto korum'], ['m', 'n']]);
});

test('an answer without anything in it is a miss, and the exercise says that it isn’t from the book', async t => {
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { kind: 'type', options: undefined, added: true, items: [question('1', 'Ano?', 'ano')] })])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('place', /^p\. 1 · not an exercise in the book$/);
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
  assert.equal(await it.read('context'), 'All done What you still want to practise comes back the next time.'); await it.press('Done');
  await it.sees('start', /1 question to see again/);
  await eventually(() => hub.answersTo('c/l1/e/1').some(({ a }) => a === 'jídlo: guláš'), true);
});

test('a list of words to use in your own answer changes nothing in the exercise', async t => {
  const words = Array.from({ length: 12 }, (_, i) => `a long expression to use, number ${i}`), talk = { kind: 'self', options: words, items: [question('1', 'Mluvte')] };
  const it = await device(t, { github: githubWith([section('S', [exercise('s', talk)])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('question', 'Mluvte'); assert.equal(await it.count('choice'), 0); await it.press('Got it');
  await it.sees('title', 'All done');
});

test('an exercise has what the lesson gives with it, behind a button when it is long, and nothing empty', async t => {
  // The last two are notes for whoever edits the lesson, so they don’t show.
  const more = { example: 'Já jsem doma.', note: 'být: jsem, jsi, je', tip: 'Say it out loud too.', unkeyed: true, from: 'Who wrote it.' };
  const it = await device(t, { github: githubWith([section('S', [exercise('a', more), exercise('b')])]) });
  await it.connect(); await it.press(/^Start/);
  await it.sees('context', 'Task a');
  assert.equal(await it.read('context'), 'Task a Tap the right answer. Já jsem doma. Grammar Teacher’s tip');
  const inside = async name => { await it.press(name); const text = await it.read('sheet'); await it.press('Close'); await it.gone('sheet'); return text; };
  assert.equal(await inside('Grammar'), 'Grammar from the book být: jsem, jsi, je');
  assert.equal(await inside('Teacher’s tip'), 'From the teacher’s guide Say it out loud too.');
  // For the next questions the example is behind a button too.
  await it.press('ano'); await it.press('Next'); await it.sees('question', 'Dva');
  assert.equal(await it.read('context'), 'Task a Tap the right answer. Grammar Teacher’s tip Example');
  assert.equal(await inside('Example'), 'Example Já jsem doma.');
  await it.press('ne'); await it.press('Next');
  await it.sees('context', 'Task b'); assert.equal(await it.read('context'), 'Task b Tap the right answer.');
});

test('a text from a lesson shows as it is, also when it looks like a part of a web page', async t => {
  const odd = '<b>5 < 6</b> & <img src="x">';
  const sections = [section(odd, [exercise('e', { task: odd, note: odd, options: [odd, 'ne'], items: [question('1', `${odd} {}`, 'ne')] })])];
  const it = await device(t, { github: githubWith(sections) });
  await it.connect(); assert.equal(await it.read('start'), `Start First · ${odd}`);
  await it.press(/^Start/); assert.deepEqual([await it.read('task'), await it.texts('choice')], [odd, [odd, 'ne']]);
  await it.press(odd); assert.equal(await it.read('verdict'), `Not yet ${odd} ne You chose: ${odd} ${odd} Count as right`);
});

test('a text has its own name or the general one, also after the first question', async t => {
  const items = [question('1', 'Čaj stojí {}.', '20'), question('2', 'Káva stojí {}.', '20')], menu = { options: ['20', '30'], text: 'čaj 20\nkáva 30', items };
  const it = await device(t, { github: githubWith([section('S', [exercise('a', { ...menu, textTitle: 'Jídelní lístek' }), exercise('b', { ...menu, example: 'Mléko stojí 20.' })])]) });
  await it.connect(); await it.press(/^Start/);
  const name = async () => [await it.part('chip').textContent(), await it.part('chip').getAttribute('lang')];
  for (const drink of ['Čaj', 'Káva']) {
    await it.sees('question', drink); assert.deepEqual(await name(), ['Jídelní lístek', 'cs']);
    await it.press('Jídelní lístek'); assert.match(await it.part('sheet').innerText(), /^Jídelní lístek\s+čaj 20\nkáva 30$/); await it.press('Close'); await it.press('20'); await it.press('Next');
  }
  await it.sees('task', 'Task b'); await it.sees('example', 'Mléko'); assert.deepEqual([await it.part('chip').first().textContent(), await it.part('chip').first().getAttribute('lang')], ['Read the text', null]);
});
