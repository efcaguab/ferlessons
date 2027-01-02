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
  const lists = [['jablko', 'hruška', 'švestka', 'třešeň', 'malina', 'jahoda', 'meruňka', 'broskev', 'angrešt', 'borůvka'],
    ['Vidím starou ženu.', 'Vidím starou školu.', 'Vidím psa.', 'Jedu vlakem do Brna za babičkou a dědou.', 'Jedu domů.', 'Nevím.', 'Vidím novou ženu.'],
    [...'abcdefghijklmnopqrst']];
  const exercises = lists.map((options, i) => exercise(`e${i}`, { options, items: [question('1', 'Co?', options[0])] }));
  const it = await device(t, { github: githubWith([section('S', exercises)]) });
  await it.connect(); await it.press(/^Start/);
  for (const options of lists) {
    await it.sees('task', `Task e${lists.indexOf(options)}`); await it.page.evaluate(() => document.fonts.ready);
    assert.deepEqual(await it.page.locator('.choices.short button').allTextContents(), options);
    const { height } = await it.page.locator('.choices').boundingBox();
    assert(Math.round((height + 8) / 56) <= rowsOf(options));  // a row is 48 high, with 8 between two rows
    await it.press(options[0]); await it.press('Next');
  }
});

test('what matters stays in sight, however long the page is', async t => {
  const lines = Array.from({ length: 12 }, (_, i) => `A line of a long dialogue, number ${i}, that needs more than one row on a phone`);
  const hub = githubWith([section('S', [
    exercise('e', { note: `${'A rule.\n'.repeat(30)}This one.${'\nA rule.'.repeat(9)}\n\nThe rest.`, options: lines.slice(0, 6).concat('ano', 'ne'), items: ['1', '2'].map(id => ({ ...question(id, 'Jedna', 'ano'), rule: 'This one.' })) }),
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
  await inSight('#verdict', '#verdict > .link', '.rule .link', '#practice footer > button', '.solution', '.rule .this');
  await scrollTo(it, 'top'); await inSight('#verdict');
  await it.press('Next'); await it.press('ano'); await it.press('Next');
  while (await it.count('choice')) await it.tap(it.part('choice').last());
  await it.press('Check'); await it.sees('verdict', /Not yet/);
  await inSight('#verdict', '#verdict .link', '#practice footer > button');
  assert(await it.page.locator('.solution.more').count(), 'shows that there is more');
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
    exercise('g', { task: 'Low', items: [question('1', `${'Jedna\n'.repeat(9)}{}`, 'ano')] })])],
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
});

test('nothing moves on a screen with several questions, and its sound stays in sight', async t => {
  const items = ['1', '2', '3', '4'].map(id => question(id, `Volba ${id} {}`, 'ano'));
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { audio: 'a.mp3', items })])]) });
  await it.connect(); await measure(it); await it.press(/^Start/); await it.sees('row', 'Volba 4');
  const now = async () => { await scrollTo(it, 'top'); return places(it, '.rows li, .rows .sentence, .rows .choices button'); }, start = await now();
  await it.row(1).press('ano'); await it.row(1).sees('right', 'ano'); assert.equal(await now(), start, 'right');
  await it.row(2).press('ne'); await it.sees('verdict', 'Not yet'); assert.equal(await now(), start, 'a miss');
  await it.press('Count as right'); await it.row(2).sees('right', 'ne'); assert.equal(await now(), start, 'counted as right');
  await it.page.setViewportSize({ width: 390, height: 400 }); await scrollTo(it, 'bottom');
  assert((await it.part('sound').boundingBox()).y < 40);
});
