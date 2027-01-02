// What the app says about an answer: green or red where you gave it, and after a miss what explains it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device } from './helpers/device.js';
import { exercise, githubWith, question, section } from './helpers/lessons.js';

// A box with a table of endings, and three questions: a line of it explains the first, two parts the second, and nothing the third.
const NOTE = 'The one that you see.\n\nVidím…\nMa: malého psa\nF: malou kočku (F)\n\nvidět: vidím, vidíš\n\nIt can also be different.';
const more = more => ({ note: NOTE, ...more }), why = (item, rule) => ({ ...item, rule });
const table = ['Vidím…', 'Ma: malého psa', 'F: malou kočku (F)'];

test('a miss shows the lines of the grammar that explain it, and the whole box after a tap', async t => {
  const items = [why(question('1', 'Vidím {}.', 'školu'), 'F:'), why(question('2', 'Vidíš {}?', 'školu'), ['Ma:', 'vidět:']), question('3', 'Jdu do {}.', 'školu')];
  const it = await device(t, { github: githubWith([section('S', [exercise('e', more({ options: ['škola', 'školu'], items })), exercise('f', { note: 'One.\n\nTwo.', items: [question('1', 'Co?', 'ano')] })])]) });
  await it.connect(); await it.press(/^Start/);
  await it.press('Grammar'); assert.deepEqual(await it.part('sheet').locator('.row b').allTextContents(), ['Ma: ', 'F: ']); await it.press('Close');
  await it.press('škola'); await it.sees('verdict', /Not yet.*Vidím školu\..*You chose: škola/);
  assert.deepEqual([await it.texts('wrong'), await it.texts('right')], [['škola', 'škola'], ['školu']], 'in the gap and on the choices');
  const lines = part => it.part(part).locator('.row').allTextContents(), marked = () => it.texts('marked');
  assert.deepEqual([await lines('rule'), await marked()], [table, [table[2]]]);
  await it.press('More grammar'); assert.deepEqual(await lines('sheet'), NOTE.split('\n'));
  await it.press('Close'); await it.gone('sheet'); await it.press('Next');
  await it.press('škola'); assert.deepEqual([await lines('rule'), await marked()], [[...table, '', 'vidět: vidím, vidíš'], [table[1]]], 'a line that stands alone has no mark'); await it.press('Next');
  await it.press('škola'); assert.deepEqual(await lines('rule'), [], 'no line explains it'); await it.press('Grammar from the book'); await it.sees('sheet', /The one that you see/);
  await it.page.mouse.click(190, 60); await it.gone('sheet');  // above it
  await it.press('Next'); await it.sees('question', 'Co?'); await it.press('ne');
  assert.deepEqual(await lines('rule'), ['One.', '', 'Two.'], 'all of it, when the exercise doesn’t say which lines'); assert.equal(await it.button('More grammar').count(), 0);
});

test('each gender has its own colour', async t => {
  for (const colorScheme of ['light', 'dark']) {
    const it = await device(t, { github: githubWith([section('S', [exercise('e', { note: 'Ma: psa\nMi: dům\nF: kočku\nN: auto' })])]), colorScheme });
    await it.connect(); await it.press(/^Start/); await it.press('Grammar');
    assert.equal(new Set(await it.part('gender').evaluateAll(all => all.map(e => getComputedStyle(e).color))).size, 4, colorScheme);
  }
});

test('with several gaps each one is green or red', async t => {
  const items = [question('1', '{} pes je {}.', 'Ten', 'malý')], it = await device(t, { github: githubWith([section('S', [
    exercise('e', { options: ['Ten', 'Ta', 'malý', 'malá'], items }), exercise('f', { kind: 'type', options: undefined, items })])]) });
  await it.connect(); await it.press(/^Start/);
  await it.press('Ten'); await it.press('malá'); assert.deepEqual(await it.texts('chosen'), ['Ten', 'malá']); assert.equal(await it.count('sign'), 0, 'not before you check');
  await it.press('Check'); assert.deepEqual([await it.texts('right'), await it.texts('wrong')], [['Ten'], ['malá']]);
  await it.press('Next'); await it.write('Ta'); await it.write('maly', 'Gap 2'); await it.press('Check'); assert.equal(await it.verdict(), 'Not yet');
  await it.sees('verdict', /Ten pes je malý\..*You wrote: Ta \/ maly/); assert.deepEqual(await it.texts('letters'), ['ý', 'y'], 'Ta is too different from Ten');
  const typed = part => it.part(part).evaluateAll(all => all.map(e => e.value));
  assert.deepEqual([await typed('wrong'), await typed('right')], [['Ta'], []], 'an accent is neither');
});

test('on a screen with several questions a miss comes over the page, until “OK” or the next answer', async t => {
  const items = ['1', '2', '3', '4'].map(id => why(question(id, `Vidím ${id} {}.`, 'školu'), 'F:'));
  const it = await device(t, { github: githubWith([section('S', [exercise('e', more({ options: ['škola', 'školu'], items }))])]) });
  await it.connect(); await it.press(/^Start/);
  await it.row(1).press('škola'); await it.sees('verdict', /Not yet.*Vidím 1 školu.*You chose: škola/); await it.sees('marked', 'F: malou');
  await it.press('OK'); await it.gone('verdict'); await it.sees('footer', /1 of 4 answered.*Skip the rest/);
  await it.row(2).press('škola'); await it.sees('verdict', /Vidím 2/); await it.row(3).press('školu'); await it.gone('verdict');
  await it.row(3).sees('right', 'školu'); await it.sees('heard', 'Right'); assert.equal(await it.row(3).count('wrong'), 0);
  // Nothing is left behind it, so one tap is enough.
  await it.row(4).press('škola'); await it.sees('verdict', /Vidím 4/); await it.press('Ask me 3 again');
  await it.sees('footer', /0 of 3 answered/); assert.equal(await it.count('verdict'), 0);
});

test('with a typed answer, “Why?” is next to it, and it can count as right there', async t => {
  const items = ['1', '2', '3', '4'].map(id => why(question(id, `Vidím ${id} {}.`, ['školu', 'základní školu']), 'F:'));
  const it = await device(t, { github: githubWith([section('S', [exercise('e', more({ kind: 'type', options: undefined, items }))])]) });
  await it.connect(); await it.press(/^Start/);
  await it.row(1).write('škola'); await it.row(1).press('Check'); await it.row(1).sees('result', 'Not yet: školu'); assert.equal(await it.count('verdict'), 0);
  await it.row(1).press('Why?'); await it.sees('sheet', /Not yet.*Vidím 1 školu.*You wrote: škola/); await it.sees('marked', 'F: malou'); await it.press('Close'); await it.gone('sheet');
  await it.row(2).write('skolu'); await it.row(2).press('Check'); await it.row(2).sees('result', 'Check the accents: školu');
  assert.deepEqual([await it.row(1).texts('letters'), await it.row(2).texts('letters')], [['u'], ['š']], 'what was different');
  await it.row(2).press('More'); await it.sees('sheet', /You wrote: skolu/); assert.equal(await it.count('rule'), 0);
  await it.press('Count as right'); await it.gone('sheet'); await it.row(2).sees('result', 'Right'); assert.equal(await it.row(2).count('right'), 1);
  // Of several right answers it shows the one that is most like yours.
  await it.row(3).write('zakladní skolu'); await it.row(3).press('Check'); await it.row(3).sees('result', 'Check the accents: základní školu'); assert.deepEqual(await it.row(3).texts('letters'), ['á', 'š']);
  assert(!await it.row(2).button('More').isVisible());
});
