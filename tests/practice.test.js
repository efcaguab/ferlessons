// Answering questions, one on the screen at a time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device, eventually } from './helpers/device.js';
import { exercise, githubWith, question, section } from './helpers/lessons.js';

const DIALOGUE = ['– Ahoj, jak se máš?', '– Dobře, a ty?', '– Taky dobře, díky.'];  // from the sample, in the right order

test('all kinds: choose, miss, type with accents, put in order, and check yourself', async t => {
  const it = await device(t);
  await it.press(/^Start/);
  await it.press('green'); assert.equal(await it.verdict(), 'Not yet');
  await it.press('Next'); await it.press('green'); assert.equal(await it.verdict(), 'Right');
  await it.press('Next'); await it.write('jsme'); await it.key('Enter'); assert.equal(await it.verdict(), 'Right');
  await it.press('Next'); await it.write('je'); await it.key('Enter'); await it.page.keyboard.type('jsou');  // in the second gap
  await it.press('Check'); assert.equal(await it.verdict(), 'Right');
  await it.press('Next'); await it.write('dobry den'); await it.press('Check'); assert.equal(await it.verdict(), 'Check the accents');
  // The missed one is back, after four others.
  await it.press('Next'); await it.sees('place', /^Once more · /); await it.press('red'); assert.equal(await it.verdict(), 'Right');
  await it.press('Next'); for (const line of DIALOGUE) await it.press(line);
  await it.press('Check'); assert.equal(await it.verdict(), 'Right');
  await it.press('Next'); await it.sees('hint', /Say your answer/); await it.press('Show an example answer');
  assert.equal(await it.page.getByText(/no key/).count(), 0);
  await it.press('Got it');
  await it.sees('title', '4 of 6'); await it.press('Done');
  await it.sees('start', /All done for today/);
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
  await it.sees('start', 'Continue'); assert.doesNotMatch((await it.texts('start')).join(), /again/);
});

test('an answer without anything in it is a miss, and the exercise says that it isn’t from the book', async t => {
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { kind: 'type', options: undefined, added: true, items: [question('1', 'Ano?', 'ano')] })])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('place', 'p. 1 · not an exercise in the book');
  await it.press('Check'); assert.equal(await it.verdict(), 'Not yet'); await it.sees('verdict', 'You wrote: nothing');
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
  await it.press(/Mluvte/); await it.sees('hint', 'Name some food.');
  await it.write('guláš', 'jídlo'); await it.press('Show an example answer');
  await it.sees('model', 'knedlíky'); assert.equal(await it.page.getByText('From the manual.').count(), 0);
  assert.equal(await it.page.getByLabel('jídlo').inputValue(), 'guláš', 'yours stays, to compare');
  assert.equal(await it.page.getByLabel('pití').count(), 0);
  await it.press('Ask me again');
  await it.sees('context', 'Opakujte');  // on to the next exercise
  assert.equal(await it.count('box'), 0); await it.press('Got it');
  await it.sees('context', 'Mluvte'); await it.press('Show an example answer'); await it.press('Ask me again');  // the only one left
  await it.sees('context', /comes back the next time/); await it.sees('title', 'All done'); await it.press('Done');
  await it.sees('start', /1 question to see again/);
  await eventually(() => hub.answersTo('c/l1/e/1').some(({ a }) => a === 'jídlo: guláš'), true);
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
