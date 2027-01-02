// Where things are on the screen: nothing may jump, and what matters stays in sight. These tests measure the screens, so
// unlike the others they know what these are made of.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { rowsOf } from '../rules.js';
import { changed, device, eventually } from './helpers/device.js';
import { answersOf, exercise, githubWith, question, section } from './helpers/lessons.js';

// Gives the page a function for the place and size of everything that matches, on the screen.
const measure = it => it.page.evaluate(() => {
  window.places = selector => JSON.stringify([...document.querySelectorAll(selector)].map(e => {
    const { x, y, width, height } = e.getBoundingClientRect();
    return [x, y, width, height].map(Math.round);
  }));
});
const places = (it, selector) => it.page.evaluate(selector => window.places(selector), selector);
const scrollTo = (it, end) => it.page.locator('#practice').evaluate((e, end) => { e.scrollTop = end === 'bottom' ? e.scrollHeight : 0; }, end);
// Each of these has to be in sight, all of it: on the screen, and with nothing in front of it.
async function inSight(it, ...selectors) {
  for (const selector of selectors) assert(await it.page.evaluate(selector => {
    const r = document.querySelector(selector).getBoundingClientRect(), x = r.x + Math.min(r.width / 2, 40);
    return [r.top + 2, r.bottom - 2].every(y => document.elementFromPoint(x, y)?.closest(selector));
  }, selector), selector);
}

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

// Two questions with a picture and rather long choices, and one without a picture.
const OPTIONS = ['Vidím velkého psa.', 'Vidím velkou školu.', 'Vidím velké auto.', 'Vidím velkou kočku.'];
const withPicture = (...more) => githubWith([section('S', [
  exercise('e', { options: OPTIONS, items: [...['1', '2'].map(id => ({ ...question(id, 'Co je na obrázku?\n{}\nAno, to je pravda.', OPTIONS[3]), image: 'p.svg' })), question('3', 'Co vidíš?', OPTIONS[3])] }), ...more])],
{ 'courses/c/l1/p.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="240"/>' });

test('all choices are in sight when they can be', async t => {
  const long = OPTIONS.map(o => `${o} A taky malého psa.`), it = await device(t, { github: withPicture(
    exercise('f', { options: long, items: [question('1', 'Co vidíš?', long[0])] }), exercise('o', { kind: 'order', options: undefined, items: [question('1', '', ...OPTIONS)] })) });
  await it.connect();
  const open = async (height, task) => { await it.page.setViewportSize({ width: 390, height }); await it.press(task); await it.part('choice').first().waitFor(); };
  const stop = async () => { await it.press('Stop'); await it.button('Settings').waitFor(); };
  const looks = () => it.page.evaluate(() => {
    const boxes = selector => [...document.querySelectorAll(selector)].map(e => e.getBoundingClientRect());
    const choices = boxes('.choices button'), [picture] = boxes('.picture'), [question] = boxes('.sentence');
    return {
      inSight: choices.every(({ x, bottom }) => Boolean(document.elementFromPoint(x + 20, bottom - 3)?.closest('.choices button'))),
      sideBySide: new Set(choices.map(c => c.y)).size < choices.length,
      picture: `${picture.height} high, ${picture.bottom <= question.y ? 'above' : 'beside'}`,
    };
  });
  // The height of the phone, and what the question does to fit. At 620 its letters are smaller too.
  for (const [height, sideBySide, picture] of [[780, false, '200 high, above'], [700, true, '200 high, above'], [620, true, '200 high, above'], [480, true, '120 high, beside'], [570, true, '120 high, above']]) {
    await open(height, /Task e/); assert.deepEqual(await looks(), { inSight: true, sideBySide, picture }, `${height}`);
    if (height !== 570) await stop();
  }
  // How many different sizes and places there are: only one when they are below each other.
  const shapes = () => it.part('choice').evaluateAll(all => new Set(all.map(e => `${e.offsetLeft} ${e.offsetWidth} ${getComputedStyle(e).fontSize}`)).size);
  await it.press(OPTIONS[3]); await it.press('Next'); assert.deepEqual(await looks(), { inSight: true, sideBySide: true, picture: '120 high, above' }, 'the next one just like it');
  await it.press(OPTIONS[3]); await it.press('Next'); await it.sees('question', 'Co vidíš?'); assert.equal(await shapes(), 1, 'one with more room is as large as always');
  await it.press(OPTIONS[3]); await it.press('Next'); await stop();
  await open(330, /Task f/); assert.equal(await shapes(), 1, 'too long to be side by side'); await stop();
  await open(330, /Task o/); assert.equal(await shapes(), 1, 'lines to put in order');
});

test('a page that goes on below fades out, with an arrow, until you are at the end', async t => {
  const it = await device(t, { github: withPicture(), viewport: { width: 390, height: 380 } });
  await it.connect(); await it.press(/^Start/);
  const goesOn = () => it.page.locator('#practice footer').evaluate(e => getComputedStyle(e, '::before').opacity === '1' && getComputedStyle(e, '::after').content !== 'none');
  await eventually(goesOn, true);
  await scrollTo(it, 'bottom'); await eventually(goesOn, false);
  await it.page.setViewportSize({ width: 390, height: 300 }); await eventually(goesOn, true);
  await it.page.setViewportSize({ width: 390, height: 760 }); await eventually(goesOn, false);
});

test('what matters stays in sight, however long the page is', async t => {
  const lines = Array.from({ length: 12 }, (_, i) => `A line of a long dialogue, number ${i}, that needs more than one row on a phone`);
  const hub = githubWith([section('S', [
    exercise('e', { note: `${'A rule.\n'.repeat(30)}This one.${'\nA rule.'.repeat(9)}\n\nThe rest.`, options: lines.slice(0, 6).concat('ano', 'ne'), items: ['1', '2'].map(id => ({ ...question(id, 'Jedna', 'ano'), rule: 'This one.' })) }),
    exercise('o', { kind: 'order', options: undefined, items: [question('1', '', ...lines)] }),
    exercise('s', { kind: 'self', options: undefined, note: 'A rule.', items: [question('1', lines.join(' '), 'An example')] })])]);
  const it = await device(t, { github: hub, viewport: { width: 320, height: 520 } });
  await it.connect(); await it.press(/^Start/);
  await it.sees('task', 'Task e'); await scrollTo(it, 'bottom'); await inSight(it, '#practice > header button', '.goal-line');
  await it.tap(it.part('choice').first()); await it.sees('verdict', /You chose: A line/);
  await inSight(it, '#verdict', '#verdict > .link', '.rule .link', '#practice footer > button', '.solution', '.rule .this');
  assert.deepEqual([await it.page.locator('.solution.more').count(), await it.page.locator('.rule .more').count()], [0, 1], 'only the rule is too long');
  await scrollTo(it, 'top'); await inSight(it, '#verdict');
  await it.press('Next'); await it.press('ano'); await it.press('Next');
  await it.sees('footer', /0 of 12/); await inSight(it, '#practice footer .main', '#practice footer small');
  for (const line of (await it.part('choice').all()).reverse()) await it.tap(line);
  await it.press('Check'); await it.sees('verdict', /Not yet/);
  await inSight(it, '#verdict', '#verdict .link', '#practice footer > button');
  assert(await it.page.locator('.solution.more').count(), 'shows that there is more');
  await it.page.locator('.solution').evaluate(e => { e.scrollTop = e.scrollHeight; }); await it.page.locator('.solution:not(.more)').waitFor();
  await it.press('Next'); await it.part('box').fill('mine'); await it.press('Show an example answer');
  await inSight(it, '.two');  // the buttons after the example
  await it.press('Got it'); await it.press('Stop');
  await eventually(() => hub.answersTo('c/l1/s/1').map(({ r, a }) => [r, a]), [['right', 'mine']]);
});

test('nothing moves when you look at an earlier day, also with large letters', async t => {
  const date = new Date(2027, 0, 8, 12).getTime(), old = Array.from({ length: 41 }, (_, i) => ({ q: `c/l1/old/${i}`, t: date - 864e5 + i, r: 'right' }));
  const it = await device(t, { date, github: githubWith([section('S', [exercise('e', {})])], answersOf('other', old)) });
  await it.connect(); await it.sees('goal', '0 of 40 today'); await it.page.evaluate(() => document.fonts.ready);
  for (const size of ['', '53px']) {
    await it.page.evaluate(size => { document.documentElement.style.fontSize = size; }, size); await measure(it);
    const all = '.goal progress, .week i, .start button, .lesson', before = await places(it, all);
    for (const day of [/^Monday/, /^Thursday/, /^Thursday/]) { await it.press(day); assert.equal(await places(it, all), before, `${day} ${size}`); }
  }
});

test('all letters follow the text size of the phone, and nothing gets wider than the screen', async t => {
  const four = ['1', '2', '3', '4'].map(id => question(id, `Cena ${id} {}`, 'sto korun')), own = kind => ({ kind, options: undefined }), note = 'A rule.\nF: one';
  const it = await device(t, { github: githubWith([section('S', [
    exercise('e', { note, example: 'Ano.', audio: 'a.mp3', options: ['ano', 'ne', 'nejneobhospodařovávatelnějšími'] }), exercise('p', { note, options: ['sto korun', 'dvě koruny'], items: four }), exercise('t', { ...own('type'), note, items: four }),
    exercise('o', { ...own('order'), items: [question('1', '', '– A', '– B')] }), exercise('s', { ...own('self'), items: four.map(({ id, a }) => question(id, 'Cena', ...a)) })])]) });
  await it.connect();
  const width = async what => (await it.page.locator(what).boundingBox()).width;
  assert.equal(await width('.lesson summary progress'), await width('.lesson'), 'the bar of a lesson is as wide as the lesson');
  // On an iPhone its settings change the size of the first element, from 17 to 53 at most. Here the test does it. Only the title stops growing when it's as wide as the screen.
  const look = size => it.page.evaluate(size => {
    document.documentElement.style.fontSize = size;
    const letters = [...document.querySelectorAll('main:not([hidden]) *, .sheet *')].filter(e => e.checkVisibility() && !e.closest('.round') && (e.matches('input, textarea') || [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())));
    return { sizes: letters.filter(e => !e.matches('h1')).map(e => [e.textContent, parseFloat(getComputedStyle(e).fontSize)]), wide: [document.querySelector('main:not([hidden])'), ...letters].filter(e => !e.matches('input, .only-heard, .right, .wrong') && e.scrollWidth > e.clientWidth).map(e => e.textContent) };
  }, size);
  const check = async name => {
    const normal = await look(''), large = await look('53px'); await look('');
    assert(normal.sizes.length > 3); assert.deepEqual([normal.wide, large.wide], [[], []], `${name}: too wide`);
    for (const [i, [text, size]] of large.sizes.entries()) assert(Math.abs(size / normal.sizes[i][1] - 53 / 17) < .01, `${name}: “${text}” is ${size}`);
  };
  await check('the first screen'); await it.press(/Task e/); await check('a question'); await it.press('ne'); await it.sees('verdict', 'Not yet'); await check('a miss');
  await look('53px'); await inSight(it, '#practice > header button', '#practice > footer > button');
  const [head, room, foot] = await it.page.evaluate(() => [document.querySelector('#practice > header').offsetHeight, parseFloat(getComputedStyle(document.querySelector('#context h2')).scrollMarginTop) - 8, document.querySelector('#practice > footer').getBoundingClientRect().top]);
  assert(Math.abs(head - room) < 1, `the first line is ${head} high, and the page leaves ${room} for it`); assert(foot >= head - 1, 'the panel ends below it'); await look(''); await it.press('Stop');
  await it.press(/Task t/); await it.row(1).write('sto korum'); await it.row(1).press('Check'); await it.row(1).sees('result', 'Not yet'); await check('typing');
  await it.row(1).press('Why?'); await it.sees('sheet', 'Not yet'); await check('why it is a miss'); await it.press('Close'); await it.press('Stop');
  await it.press(/Task o/); await it.press('– A'); await check('lines'); await it.press('Stop');
  await it.press(/Task p/); await it.row(1).press('dvě koruny'); await it.sees('verdict', 'Not yet'); await check('several questions'); await look('53px'); await it.press('OK'); await look(''); await it.press('Stop');
  await it.press(/Task s/); await it.row(1).press('Show'); await check('speaking'); await it.press('Stop');
  await it.press('Settings'); await it.page.getByText('Connected to me/data.').waitFor(); await it.unfold('Use a new token'); await check('the settings');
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
  const test = await now(); await tap('ne'); await it.sees('chosen', 'ne'); assert.equal(await now(), test, 'in a test');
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

test('with several questions on a screen, choices come closer together when that puts them on one line', async t => {
  const rows = [];
  for (const options of [['jablečný', 'hruškový', 'švestkový', 'meruňkový'], ['jablečný', 'hruškový', 'švestkový', 'meruňkový', 'jahodový']]) {
    const it = await device(t, { github: githubWith([section('S', [exercise('e', { options, items: ['1', '2', '3', '4', '5', '6'].map(id => question(id, 'Jaký je?', options[0])) })])]) });
    await it.connect(); await it.press(/^Start/); await it.sees('choice', options[3]);
    rows.push(await it.row(1).part('choice').evaluateAll(all => [new Set(all.map(e => e.offsetTop)).size, getComputedStyle(all[0]).paddingLeft]));
  }
  assert.deepEqual(rows, [[1, '8px'], [2, '12px']]);
});

test('nothing moves on a screen with several questions, and its sound stays in sight', async t => {
  const items = ['1', '2', '3', '4'].map(id => question(id, `Volba ${id} {}`, 'ano')), long = 'zelený čaj s citronem a taky s medem, ale bez mléka, prosím';
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { audio: 'a.mp3', items }),
    exercise('f', { kind: 'type', options: undefined, items: items.map(i => ({ ...i, a: [['čaj', long]] })) })])]) });
  await it.connect(); await measure(it); await it.press(/^Start/); await it.sees('row', 'Volba 4');
  const now = async () => { await scrollTo(it, 'top'); return places(it, '.rows li, .rows .sentence, .rows .choices button'); }, start = await now();
  await it.row(1).press('ano'); await it.row(1).sees('right', 'ano'); assert.equal(await now(), start, 'right');
  await it.row(2).press('ne'); await it.sees('verdict', 'Not yet'); assert.equal(await now(), start, 'a miss');
  await it.press('Count as right'); await it.row(2).sees('right', 'ne'); assert.equal(await now(), start, 'counted as right');
  await it.page.setViewportSize({ width: 390, height: 400 }); await scrollTo(it, 'bottom');
  const [stop, sound] = await Promise.all([it.button('Stop'), it.part('player')].map(part => part.boundingBox()));
  assert(stop.y < 20 && sound.y >= stop.y + stop.height && sound.y < 80, 'the sound is right below the first line');
  await it.press('Stop'); await it.press(/Task f/); await it.sees('row', 'Volba 4'); const typed = await now();
  await it.row(1).write(long.replace('ý', 'y')); await it.row(1).press('Check'); await it.row(1).sees('result', long); assert.equal(await now(), typed, 'the longest of the right answers');
});

test('nothing moves at the end of a page either, when the panel about a miss goes away', async t => {
  const items = Array.from({ length: 9 }, (_, i) => question(`${i + 1}`, `Volba ${i + 1} {}`, 'ano'));
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { items })])]), viewport: { width: 390, height: 500 } });
  await it.connect(); await measure(it); await it.press(/^Start/); await it.sees('row', 'Volba 9');
  await it.row(8).press('ne'); await it.sees('verdict', 'Not yet'); await scrollTo(it, 'bottom'); const before = await places(it, '.rows li');
  await it.press('OK'); await it.gone('verdict'); assert.equal(await places(it, '.rows li'), before);
  await it.row(7).press('ne'); await it.sees('verdict', 'Not yet'); assert.equal(await it.page.locator('.rows').evaluate(e => e.style.paddingBottom), '', 'the panel takes that room again');
});

test('after Enter you see what you write next', async t => {
  const items = Array.from({ length: 8 }, (_, i) => question(`${i + 1}`, `Slovo ${i + 1} {}`, 'čaj'));
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { kind: 'type', options: undefined, items })])]), viewport: { width: 390, height: 480 } });
  // Safari goes to a field without leaving room for the button at the bottom, so here the browser doesn’t scroll to it at all.
  await it.page.evaluate(() => { const { focus } = HTMLElement.prototype; HTMLElement.prototype.focus = function () { focus.call(this, { preventScroll: true }); }; });
  await it.connect(); await it.press(/^Start/); await it.tap(it.row(1).where.getByLabel('Gap 1'));
  for (const _ of items.slice(1)) { await it.page.keyboard.type('čaj'); await it.key('Enter'); await inSight(it, 'input:focus', '#practice footer small'); }
});

test('the line that explains a miss is never where the text fades out, and “Why?” shows all of it', async t => {
  const lines = Array.from({ length: 14 }, (_, i) => `Line ${i + 1}.`), note = lines.join('\n'), long = 'zelený čaj s citronem a taky s medem '.repeat(6).trim();
  const items = lines.map((line, i) => ({ ...question(`${i + 1}`, 'Co {}?', 'ano'), rule: line }));
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { note, items }), exercise('t', { kind: 'type', options: undefined, note, items: items.slice(0, 4).map(({ id }) => question(id, 'Dám si {}.', ['čaj', long])) })])]), viewport: { width: 320, height: 520 } });
  await it.connect(); await it.press(/^Start/);
  for (const [i, line] of lines.entries()) {
    await it.row(i + 1).press('ne'); await it.sees('marked', line);
    const [fades, at] = await it.page.evaluate(() => { const text = document.querySelector('.rule p'), { bottom } = text.querySelector('.this').getBoundingClientRect(); return [text.matches('.more'), (bottom - text.getBoundingClientRect().top) / text.clientHeight]; });
    assert(!fades || at < .61, `${line} ${at}`); await inSight(it, '.rule .this'); await it.press(i < 13 ? 'OK' : 'Stop');
  }
  await it.press(/Task t/); await it.row(1).write(long.replace('medem', 'mlékem')); await it.row(1).press('Check'); await it.row(1).press('Why?'); await it.sees('sheet', 'Not yet');
  assert.deepEqual(await it.page.locator('.sheet .solution, .sheet .rule p').evaluateAll(all => all.map(e => e.scrollHeight - e.clientHeight)), [0, 0], 'only the whole sheet scrolls');
});

test('on an iPhone the text has the size that is set there', async t => {
  // No other browser knows this name for it, so here it is a size of our own.
  const css = await readFile(new URL('../style.css', import.meta.url), 'utf8');
  changed['style.css'] = css.replace('@supports (-webkit-touch-callout: none)', '@supports (color: red)').replace('-apple-system-body', '23px serif'); t.after(() => { delete changed['style.css']; });
  const it = await device(t), [size, font] = await it.page.evaluate(() => { const { fontSize, fontFamily } = getComputedStyle(document.body); return [fontSize, fontFamily]; });
  assert.equal(size, '23px'); assert.match(font, /^Jost/);
});
