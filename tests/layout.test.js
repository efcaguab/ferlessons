// Where things are on the screen: nothing may jump, and what matters stays in sight. These tests measure the screens, so
// unlike the others they know what these are made of.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowsOf } from '../rules.js';
import { device, eventually } from './helpers/device.js';
import { exercise, githubWith, question, section } from './helpers/lessons.js';

// Gives the page a function for the place and size of everything that matches, on the screen.
const measure = it => it.page.evaluate(() => {
  window.places = selector => JSON.stringify([...document.querySelectorAll(selector)].map(e => {
    const { x, y, width, height } = e.getBoundingClientRect();
    return [x, y, width, height].map(Math.round);
  }));
});
const places = (it, selector) => it.page.evaluate(selector => window.places(selector), selector);
const scrollTo = (it, end) => it.page.locator('#practice').evaluate((e, end) => { e.scrollTop = end === 'bottom' ? e.scrollHeight : 0; }, end);

test('all choices are there, side by side, in the rows that they were counted for', async t => {
  const few = [['ano', 'ne'], ['Jedu domů na kole.', 'Jedu domů vlakem.', 'Nejedu.']];  // short ones side by side, and long ones below each other
  const lists = [['jablko', 'hruška', 'švestka', 'třešeň', 'malina', 'jahoda', 'meruňka', 'broskev', 'angrešt', 'borůvka'],
    ['Vidím starou ženu.', 'Vidím starou školu.', 'Vidím psa.', 'Jedu vlakem do Brna za babičkou a dědou.', 'Jedu domů.', 'Nevím.', 'Vidím novou ženu.'],
    [...'abcdefghijklmnopqrst']];
  const exercises = [...lists, ...few].map((options, i) => exercise(`e${i}`, { options, items: [question('1', 'Co?', options[0])] }));
  const it = await device(t, { github: githubWith([section('S', exercises)]) });
  await it.connect(); await it.press(/^Start/);
  for (const options of lists) {
    await it.sees('task', `Task e${lists.indexOf(options)}`); await it.page.evaluate(() => document.fonts.ready);
    assert.deepEqual(await it.page.locator('.choices.short button').allTextContents(), options);
    const { height } = await it.page.locator('.choices').boundingBox();
    assert(Math.round((height + 8) / 56) <= rowsOf(options));  // a row is 48 high, with 8 between two rows
    await it.press(options[0]); await it.press('Next');
  }
  const tops = () => it.part('choice').evaluateAll(all => new Set(all.map(e => e.offsetTop)).size);
  await it.sees('task', 'Task e3'); assert.equal(await tops(), 1); await it.press('ano'); await it.press('Next');
  await it.sees('task', 'Task e4'); assert.equal(await tops(), 3);
});

test('a field to write in has room for the whole answer, and not much more', async t => {
  const answers = ['a', 'knedlíky', 'bílá káva bez mléka'], widths = [];
  const width = it => it.page.getByLabel('Gap 1').evaluate(e => [e.scrollWidth > e.clientWidth, e.clientWidth]);
  const items = answers.map((a, i) => question(`${i}`, `Otázka ${i}: {}`, [a, 'x']));
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { kind: 'type', options: undefined, items })])]) });
  await it.connect(); await it.press(/^Start/);
  for (const [i, answer] of answers.entries()) {
    await it.sees('question', `Otázka ${i}`); await it.write(answer);
    const [cut, wide] = await width(it); assert(!cut, answer); widths.push(wide);
    await it.press('Check'); await it.press('Next');
  }
  assert(widths[0] < 80 && widths[0] < widths[1] && widths[1] < widths[2], widths.join());
});

test('what matters stays in sight, however long the page is', async t => {
  const lines = Array.from({ length: 12 }, (_, i) => `A line of a long dialogue, number ${i}, that needs more than one row on a phone`);
  const hub = githubWith([section('S', [
    exercise('e', { note: 'A rule.\n'.repeat(40), options: lines.slice(0, 6).concat('ano', 'ne') }),
    exercise('o', { kind: 'order', options: undefined, items: [question('1', '', ...lines)] }),
    exercise('s', { kind: 'self', options: undefined, note: 'A rule.', items: [question('1', lines.join(' '), 'An example')] })])]);
  const it = await device(t, { github: hub, viewport: { width: 320, height: 520 } });
  await it.connect(); await it.press(/^Start/); await it.unfold('Grammar from the book');
  // Whether all of it can be seen: on the screen, and with nothing in front of it.
  const inSight = async (...selectors) => {
    for (const selector of selectors) assert(await it.page.evaluate(selector => {
      const r = document.querySelector(selector).getBoundingClientRect(), x = r.x + Math.min(r.width / 2, 40);
      return [r.top + 2, r.bottom - 2].every(y => document.elementFromPoint(x, y)?.closest(selector));
    }, selector), selector);
  };
  await it.tap(it.part('choice').first()); await it.sees('verdict', /You chose: A line/);
  await inSight('#verdict', '#verdict .link', '#practice footer > button', '.solution');
  assert.deepEqual([await it.page.locator('.solution.more').count(), await it.page.locator('.rule .more').count()], [0, 1], 'only the rule is too long');
  await scrollTo(it, 'top'); await inSight('#verdict');
  await it.press('Next'); await it.press('ne'); await it.press('Next');
  while (await it.count('choice')) await it.tap(it.part('choice').last());
  await it.press('Check'); await it.sees('verdict', /Not yet/);
  await inSight('#verdict', '#verdict .link', '#practice footer > button');
  assert(await it.page.locator('.solution.more').count(), 'shows that there is more');
  await it.page.locator('.solution').evaluate(e => { e.scrollTop = e.scrollHeight; }); await it.page.locator('.solution:not(.more)').waitFor();
  await it.press('Next'); await it.part('box').fill('mine'); await it.press('Show an example answer');
  await inSight('.two');  // the buttons after the example
  await it.press('Got it'); await it.press('Stop');
  await eventually(() => hub.answersTo('c/l1/s/1').map(({ r, a }) => [r, a]), [['right', 'mine']]);
});

test('nothing moves when a picture comes in, or when you choose, take back or check an answer', async t => {
  const long = 'a choice that is so long that it needs two lines', one = { options: ['ano', long] };
  const it = await device(t, { github: githubWith([section('S', [
    exercise('e', { task: 'Several', options: ['a', 'dobrý', long], items: [question('1', 'Ten {} čaj je {}, a káva je taky {}.', 'dobrý', 'a', long)] }),
    exercise('f', { ...one, task: 'Photo', items: [{ ...question('1', 'Je to {}?', 'ano'), image: 'p.svg' }] }),
    exercise('h', { ...one, task: 'No photo yet', items: [{ ...question('1', 'Co {}?', 'ano'), image: 'gone.svg' }] }),
    exercise('g', { task: 'Low', items: [question('1', `${'Jedna\n'.repeat(9)}{}`, 'ano')] })]),
  section('The test', [exercise('t', { task: 'Low in a test', items: [question('1', `${'Jedna\n'.repeat(9)}{}`, 'ano')] })], { test: true })],
  { 'courses/c/l1/p.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="240"/>' }) });
  await it.connect(); await measure(it);
  const PARTS = '#question .sentence, #question .gap, .choices button', now = () => places(it, PARTS);
  // Also keeps the places from before the picture is there.
  await it.page.evaluate(selector => new MutationObserver(() => {
    if (document.querySelector('#question img:not([src])')) window.early = window.places(selector);
  }).observe(document.querySelector('#practice'), { childList: true, subtree: true }), PARTS);
  const early = () => it.page.evaluate(() => window.early);
  const tap = name => it.page.locator('#practice').getByRole('button', { name, exact: true }).dispatchEvent('click');  // without scrolling to it first
  await it.press(/Several/); await it.sees('question', /Ten/);
  const start = await now();
  for (const name of ['dobrý', 'a', long]) { await tap(name); assert.equal(await now(), start, name); }
  await tap('Gap 2: a'); assert.equal(await now(), start, 'taken back');
  await tap('a'); await tap('Check'); assert.equal(await it.verdict(), 'Right'); assert.equal(await now(), start, 'checked');
  await it.press('Next'); await it.page.waitForFunction(() => document.querySelector('#question img')?.naturalWidth);
  const photo = await now(); assert.equal(await early(), photo, 'the picture');
  await tap('ano'); assert.equal(await now(), photo, 'the only gap');
  await it.press('Next'); await it.page.getByText(/picture isn’t on this device yet/).waitFor();
  assert.equal(await now(), await early(), 'a picture that isn’t there');
  await tap('ano'); await it.press('Next'); await it.sees('context', 'Low'); await it.page.setViewportSize({ width: 390, height: 640 });
  const low = await now();
  await tap('ne'); assert.equal(await it.verdict(), 'Not yet'); assert.equal(await now(), low, 'the verdict');
  await it.press('Stop'); await it.press(/Low in a test/); await it.sees('context', 'Low in a test');
  const test = await now(); await tap('ne'); await it.sees('verdict', 'You chose: ne'); assert.equal(await now(), test, 'in a test');
});

test('nothing moves on a screen with several questions to write, however long the answer is', async t => {
  const answers = Array.from({ length: 12 }, (_, i) => Array(i + 1).fill('káva').join(' '));  // up to three lines
  const items = answers.map((answer, i) => question(`${i + 1}`, 'Dám si {}.', answer));
  const ways = { right: a => a, accents: a => a.replaceAll('á', 'a'), wrong: () => 'čaj' };
  const it = await device(t, { github: githubWith([section('S', Object.keys(ways).map(way => exercise(way, { kind: 'type', options: undefined, items })))]) });
  await it.connect(); await measure(it);
  for (const [way, given] of Object.entries(ways)) {
    await it.press(new RegExp(`Task ${way}`)); await it.sees('task', `Task ${way}`);
    const now = async () => { await scrollTo(it, 'top'); return places(it, '.rows li, .rows .sentence, .rows input'); }, start = await now();
    for (const [i, answer] of answers.entries()) { await it.row(i + 1).write(given(answer)); await it.row(i + 1).press('Check'); }
    assert.equal(await it.count('result'), answers.length); assert.equal(await now(), start, way);
    await it.press('Stop');
  }
});

test('nothing moves on a screen with several questions, and its sound stays in sight', async t => {
  const items = ['1', '2', '3', '4'].map(id => question(id, `Volba ${id} {}`, 'ano'));
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { audio: 'a.mp3', items })])]) });
  await it.connect(); await measure(it); await it.press(/^Start/); await it.sees('row', 'Volba 4');
  const now = async () => { await scrollTo(it, 'top'); return places(it, '.rows li, .rows .sentence, .rows .choices button'); }, start = await now();
  await it.row(1).press('ano'); await it.row(1).sees('result', 'Right'); assert.equal(await now(), start, 'right');
  await it.row(2).press('ne'); await it.row(2).sees('result', 'Not yet'); assert.equal(await now(), start, 'a miss');
  await it.row(2).press('Count as right'); await it.row(2).sees('resultRight', 'Right'); assert.equal(await now(), start, 'counted as right');
  await it.page.setViewportSize({ width: 390, height: 400 }); await scrollTo(it, 'bottom');
  assert((await it.part('sound').boundingBox()).y < 40);
});
