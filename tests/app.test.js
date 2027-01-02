// Uses the whole app in a browser with the size of a phone, with the sample course and a pretend GitHub.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { rowsOf } from '../rules.js';
import { read, versionOf } from './helpers/version.js';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {
  throw new Error('This test needs Playwright. Run: npm install --no-save playwright && npx playwright install chromium');
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const changed = {};  // files that the server gives instead of the real ones: { name: text }
const server = createServer(async (request, reply) => {
  const name = new URL(request.url, 'http://x').pathname.slice(1) || 'index.html';
  try { const body = changed[name] ?? await readFile(new URL(`../${name}`, import.meta.url)); reply.writeHead(200, { 'content-type': TYPES[extname(name)], 'cache-control': 'no-cache' }).end(body); } catch { reply.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch();
after(async () => { await browser.close(); server.close(); server.closeAllConnections(); });

// A repository in memory: path → text. `fail` can give a status for a request, to see what the app does then, or 'hang'.
function github(files, { isPrivate = true } = {}) {
  const sha = text => createHash('sha1').update(text).digest('hex'), log = [];
  const head = () => sha(JSON.stringify([...files]));
  const hub = { files, log, fail: () => 0 };
  const answer = (path, method, body) => {
    log.push(`${method} ${path}`);
    if (path === 'git/ref/heads/main') return { object: { sha: head() } };
    if (path === '') return { private: isPrivate, default_branch: 'main' };
    if (path.startsWith('git/trees/')) return { tree: [...files].map(([p, text]) => ({ path: p, type: 'blob', sha: sha(text), size: text.length })) };
    if (path.startsWith('git/blobs/')) return [...files.values()].find(text => sha(text) === path.slice(10));
    const file = path.replace('contents/', ''), old = files.get(file);
    if ((old && sha(old)) !== body.sha) return null;
    const parent = head();
    files.set(file, Buffer.from(body.content, 'base64').toString());
    return { content: { sha: sha(files.get(file)) }, commit: { sha: head(), parents: [{ sha: parent }] } };
  };
  return Object.assign(hub, { route: route => {
    const r = route.request(), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (r.headers().authorization !== 'Bearer good') return route.fulfill({ status: 401, headers, body: '{}' });
    const path = new URL(r.url()).pathname.replace(/^\/repos\/[^/]+\/[^/]+\/?/, ''), status = hub.fail(path, r.method());
    if (status === 'hang') return;
    if (status) return route.fulfill({ status, headers, body: '{}' });
    const result = answer(path, r.method(), r.postDataJSON());
    return route.fulfill(result === null ? { status: 409, headers, body: '{}' } : { status: 200, headers, body: typeof result === 'string' ? result : JSON.stringify(result) });
  } });
}

async function phone(t, hub, more) {
  const context = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true, ...more });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(e.message));
  // Whether the app stopped the last tap on its way: then it arrives at the first of these, but not at the second.
  await context.addInitScript(() => { addEventListener('click', () => { window.ignored = true; }, true); addEventListener('click', () => { window.ignored = false; }); });
  await context.route('https://api.github.com/**', hub ? hub.route : route => route.abort());
  await page.goto(url);
  t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
  // The app ignores a second tap in the same place within a moment (screens/taps.js). Then tap again, as a person would.
  const tap = async what => {
    await what.click();
    if (await page.evaluate(() => window.ignored).catch(() => false)) { await page.waitForTimeout(450); await what.click(); }
  };
  const press = name => tap(page.getByRole('button', { name, exact: typeof name === 'string' }));
  return { page, context, press, tap, verdict: () => page.locator('#verdict b').first().textContent() };
}
// Waits until an element says what is expected, because the screen changes a moment after a tap.
const sees = (page, selector, text) => page.locator(selector, { hasText: text }).first().waitFor();

async function connect({ page, press }, token = 'good') {
  await press('Settings');
  await page.getByLabel('Repository').fill('me/data');
  await page.getByLabel('Token').fill(token);
  await press('Connect');
}

test('all kinds: choose, miss, type with accents, put in order, and check yourself', async t => {
  const { page, press, verdict } = await phone(t);
  await press(/^Start/);
  await press('green');
  assert.equal(await verdict(), 'Not yet');
  await press('Next'); await press('green'); assert.equal(await verdict(), 'Right');
  await press('Next'); await page.getByLabel('Gap 1').fill('jsme'); await page.keyboard.press('Enter'); assert.equal(await verdict(), 'Right');
  await press('Next'); await page.getByLabel('Gap 1').fill('je'); await page.keyboard.press('Enter'); await page.keyboard.type('jsou'); await press('Check'); assert.equal(await verdict(), 'Right');
  await press('Next'); await page.getByLabel('Gap 1').fill('dobry den'); await press('Check'); assert.equal(await verdict(), 'Check the accents');
  // The missed one is back, after four others.
  await press('Next'); await press('red'); assert.equal(await verdict(), 'Right');
  await press('Next');
  for (const line of ['– Ahoj, jak se máš?', '– Dobře, a ty?', '– Taky dobře, díky.']) await press(line);
  await press('Check'); assert.equal(await verdict(), 'Right');
  await press('Next'); await sees(page, '.hint', /Say your answer/); await press('Show an example answer'); assert.equal(await page.getByText(/no key/).count(), 0); await press('Got it');
  await sees(page, '#context h1', '4 of 6');
  await press('Done');
  await sees(page, '.start', /All done for today/);
});

test('an answer that is fine but not in the key can count as right', async t => {
  const { page, press, verdict } = await phone(t);
  await press(/Write the verb/);
  await page.getByLabel('Gap 1').fill('my jsme'); await press('Check'); assert.equal(await verdict(), 'Not yet');
  await twice(page, page.getByRole('button', { name: 'Count as right' }));
  await sees(page, '.sentence', /Vlak/);
  await page.getByLabel('Gap 1').fill('je'); await page.getByLabel('Gap 2').fill('jsou'); await press('Check'); await press('Next');
  await page.getByLabel('Gap 1').fill('dobrý den'); await press('Check'); await press('Next');
  // On into the next exercises. The last one, for speaking, has no score.
  for (const line of ['– Ahoj, jak se máš?', '– Dobře, a ty?', '– Taky dobře, díky.']) await press(line);
  await press('Check'); await press('Next'); await press('Show an example answer'); await press('Got it');
  await sees(page, '#context h1', '4 of 4'); await press('Done');
  assert.equal(await page.getByRole('button', { name: /^Review/ }).count(), 0);
});

// Waits until the app has a copy of its files on the device.
const kept = page => page.evaluate(async () => { await navigator.serviceWorker.ready; while (!navigator.serviceWorker.controller) await new Promise(r => setTimeout(r, 20)); });

test('you can stop anywhere, and go on after closing the app, also without a connection', async t => {
  const { page, context, press } = await phone(t);
  await press(/^Start/); await press('red');
  await press('Next'); await sees(page, '.sentence', 'zelený');  // the answer is saved by then
  await kept(page);
  await context.setOffline(true);
  await page.reload();
  await press(/^Continue/);
  await sees(page, '.sentence', 'zelený');
});

test('your own questions are there without being in the list of lessons', async t => {
  const own = JSON.stringify({ format: 1, id: 'own', title: 'Mine', sections: [{ title: 'Accusative', exercises: [{ id: 'a', source: 'Own', kind: 'pick', task: 'Choose mine', options: ['ano', 'ne'], items: [{ id: '1', q: 'Moje', a: ['ano'] }] }] }] });
  const it = await phone(t, github(new Map([...repository(), ['courses/c/own/lesson.json', own]])));
  await connect(it);
  await it.tap(it.page.locator('summary', { hasText: 'Mine' })); await it.tap(it.page.locator('summary', { hasText: 'Accusative' }));
  await it.press(/Choose mine/); await it.press('ano'); await it.press('Next'); await it.press('Done');
  await sees(it.page, '.lesson h3', /Mine.*1\/1/);
});

test('all choices are there, side by side, in the rows that they were counted for', async t => {
  const lists = [['jablko', 'hruška', 'švestka', 'třešeň', 'malina', 'jahoda', 'meruňka', 'broskev', 'angrešt', 'borůvka'], ['Vidím starou ženu.', 'Vidím starou školu.', 'Vidím psa.', 'Jedu vlakem do Brna za babičkou a dědou.', 'Jedu domů.', 'Nevím.', 'Vidím novou ženu.'], [...'abcdefghijklmnopqrst']];
  const own = JSON.stringify({ format: 1, id: 'own', title: 'Mine', sections: [{ title: 'S', exercises: lists.map((options, i) => ({ id: `e${i}`, source: 'Own', kind: 'pick', task: `List ${i}`, options, items: [{ id: '1', q: 'Co?', a: [options[0]] }] })) }] });
  const course = JSON.stringify({ format: 1, id: 'c', title: 'C', language: 'cs', lessons: [] });
  const it = await phone(t, github(new Map([['courses/c/course.json', course], ['courses/c/own/lesson.json', own]]))), { page, press } = it;
  await connect(it); await sees(page, '.lesson h3', /Mine/); await press(/^Start/);
  for (const options of lists) {
    await sees(page, '#context h2', `List ${lists.indexOf(options)}`); await page.evaluate(() => document.fonts.ready);
    const buttons = page.locator('.choices.short button');
    assert.deepEqual(await buttons.allTextContents(), options);
    const box = await page.locator('.choices').boundingBox();
    // A row is 48 high, with 8 between two rows.
    assert(Math.round((box.height + 8) / 56) <= rowsOf(options));
    await press(options[0]); await press('Next');
  }
});

test('lessons added around yours, a corrected one and a broken one change nothing in your progress', async t => {
  const make = (id, title, items, more = {}) => JSON.stringify({ format: 1, id, title, sections: [{ title: 'S', exercises: [{ id: 'e', source: 'p. 1', kind: 'pick', task: `Task ${title}`, options: ['ano', 'ne'], items }] }], ...more });
  const item = (id, q) => ({ id, q, a: ['ano'] }), hub = github(repository()), it = await phone(t, hub);
  await connect(it);
  await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  hub.files.set('courses/c/course.json', JSON.stringify({ format: 1, id: 'c', title: 'My course', language: 'cs', lessons: ['l0', 'l1', 'l2', 'l3', 'l4', 'l5'].map(id => ({ id, file: `${id}/lesson.json` })) }));
  hub.files.set('courses/c/l0/lesson.json', make('l0', 'Earlier', [item('1', 'Nula')]));
  hub.files.set('courses/c/l1/lesson.json', make('l1', 'First', [item('0', 'New one'), item('1', 'Jedna, corrected'), item('2', 'Dva')]));
  hub.files.set('courses/c/l2/lesson.json', '{ broken');
  hub.files.set('courses/c/l3/lesson.json', make('l3', 'Future', [item('1', 'Tři')], { format: 2 }));
  hub.files.set('courses/c/l5/lesson.json', make('l5', 'Mistake', [{ id: '1', q: 'Without an answer' }]));  // and l4 isn't there at all
  await it.press('Settings'); await it.press('Sync now'); await it.page.getByText(/Last sync/).waitFor(); await it.press('Back');
  await sees(it.page, '.lesson h3', /First.*1\/3/); await sees(it.page, '.lesson h3', /Earlier.*0\/1/);
  await sees(it.page, '[role=status]', /l2/); await sees(it.page, '[role=status]', /l3/); await sees(it.page, '[role=status]', /l5/);
  assert.equal(await it.page.locator('.lesson').count(), 2);
  await it.press(/^Continue/); await sees(it.page, '.sentence', 'New one'); await it.press('Stop');
  await it.page.locator('summary', { hasText: 'Earlier' }).click(); await it.press('Start this lesson'); await sees(it.page, '.sentence', 'Nula');
});

test('a speaking exercise: write, compare, and see it again later instead of over and over', async t => {
  const talk = JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [{ title: 'S', exercises: [
    { id: 'e', source: 'p. 1', kind: 'self', task: 'Mluvte', unkeyed: true, from: 'From the manual.', hint: 'Name some food.', write: ['jídlo', 'pití'], items: [{ id: '1', q: '', a: ['knedlíky'] }] },
    { id: 'f', source: 'p. 2', kind: 'self', task: 'Opakujte', with: true, write: [], items: [{ id: '1', q: 'Dobrý den' }] }] }] });
  const hub = github(new Map([...repository(), ['courses/c/l1/lesson.json', talk]])), it = await phone(t, hub);
  await connect(it); await sees(it.page, '.exercise:not(.with)', /^p\. 1\s*Mluvte/); await sees(it.page, '.exercise.with', /^p\. 2\s*Opakujte/);
  await it.press(/Mluvte/);
  await sees(it.page, '.hint', 'Name some food.');
  await it.page.getByLabel('jídlo').fill('guláš'); await it.press('Show an example answer');
  await sees(it.page, '.model', 'knedlíky'); assert.equal(await it.page.getByText('From the manual.').count(), 0);
  assert.equal(await it.page.getByLabel('jídlo').inputValue(), 'guláš', 'yours stays, to compare');
  assert.equal(await it.page.getByLabel('pití').count(), 0);
  await it.press('Ask me again');
  await sees(it.page, '#context', 'Opakujte');  // on to the next exercise
  assert.equal(await it.page.locator('textarea').count(), 0); await it.press('Got it');
  await sees(it.page, '#context', 'Mluvte'); await it.press('Show an example answer'); await it.press('Ask me again');  // the only one left
  await sees(it.page, '#context', /under Review/); await sees(it.page, '#context h1', 'All done'); await it.press('Done'); await sees(it.page, '.start', /1 question to see again/);
  await until('the text on GitHub', () => answersIn(hub).some(a => a.a === 'jídlo: guláš'));
});

// A lesson with a question before the test, a test of three questions, and one after it.
const withTest = () => {
  const ask = (id, q, a) => ({ id, q, a: [a] }), part = (title, id, items, more) => ({ title, ...more, exercises: [{ id, source: 'p. 1', kind: 'pick', task: `Task ${id}`, options: ['ano', 'ne'], note: `Rule ${id}`, unkeyed: true, from: 'Who wrote it.', items }] });
  return github(new Map([...repository(), ['courses/c/l1/lesson.json', JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [
    part('Before', 'a', [ask('1', 'Před', 'ano')]), part('The test', 't', [ask('1', 'Jedna', 'ano'), ask('2', 'Dva', 'ano'), ask('3', 'Tři', 'ne')], { test: true }), part('After', 'z', [ask('1', 'Po', 'ano')])] })]]));
};

test('a text has its own name or the general one, and stays there after the first question', async t => {
  const items = ['1', '2'].map(id => ({ id, q: 'Čaj stojí {}.', a: ['20'] })), exercise = (id, more) => ({ id, source: 'p. 1', kind: 'pick', task: `Task ${id}`, options: ['20', '30'], text: 'čaj 20', items, ...more });
  const lesson = JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [{ title: 'S', exercises: [exercise('a', { textTitle: 'Jídelní lístek' }), exercise('b')] }] });
  const it = await phone(t, github(new Map([...repository(), ['courses/c/l1/lesson.json', lesson]])));
  await connect(it); await it.press(/^Start/);
  const title = it.page.locator('.text summary');
  assert.deepEqual([await title.textContent(), await title.getAttribute('lang')], ['Jídelní lístek', 'cs']);
  await title.click(); assert(await it.page.getByText('čaj 20').isVisible());
  await it.press('20'); await it.press('Next'); assert(await it.page.getByText('čaj 20').isVisible());
  await it.press('20'); await it.press('Next'); await sees(it.page, 'h2', 'Task b');
  assert.deepEqual([await title.textContent(), await title.getAttribute('lang')], ['Read the text', null]);
});

test('a test gives nothing away until the end, then asks the misses again', async t => {
  const hub = withTest(), it = await phone(t, hub), { page, press, verdict } = it;
  await page.evaluate(() => { window.notes = 0; const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (at) { window.notes++; return start.call(this, at); }; });
  await connect(it); await press(/^Start/);
  await press('ne'); assert.equal(await verdict(), 'Not yet'); await sees(page, '#verdict .rule', 'Rule a');
  const nobody = async () => assert.doesNotMatch(await page.locator('#practice').innerText(), /Who wrote it/); await nobody();
  await press('Next'); await sees(page, '.sentence', 'Před'); await press('ano'); await press('Next');  // put right before the test, not in it
  const notes = await page.evaluate(() => window.notes);
  await sees(page, '#context', /results at the end/);
  const quiet = async said => { await sees(page, '#verdict', said); assert.equal(await page.locator('#verdict').getAttribute('class'), null); assert.doesNotMatch(await page.locator('#practice').innerText(), /Right|Not yet|Rule t/); };
  await press('ne'); await quiet('You chose: ne'); await press('Change my answer'); await press('ano'); await quiet('You chose: ano'); await press('Next');
  await sees(page, '.sentence', 'Dva'); await press('ne'); await press('Next');
  await sees(page, '.sentence', 'Tři'); await press('ano'); await quiet('You chose: ano');
  assert.equal(await page.evaluate(() => window.notes), notes, 'no sound');
  await press('Next'); await sees(page, '#context h1', '1 of 3');
  assert.deepEqual(await page.locator('.missed .solution').allTextContents(), ['Dva → ano', 'Tři → ne']); await nobody();
  await page.getByRole('button', { name: 'Count as right' }).last().click(); await sees(page, '#context h1', '2 of 3');
  await press('Practise the misses'); await sees(page, '.sentence', 'Dva'); await press('ne'); assert.equal(await verdict(), 'Not yet'); await sees(page, '#verdict .rule', 'Rule t');
  await press('Next'); await sees(page, '.sentence', 'Po'); await press('ano'); await press('Next');
  await sees(page, '.sentence', 'Dva'); await press('ano'); assert.equal(await verdict(), 'Right'); await press('Next');
  await sees(page, '#context h1', '1 of 2'); await press('Done');
  await until('the answers on GitHub', () => answersIn(hub).filter(a => a.q === 'c/l1/t/3').map(a => a.r).join() === 'right');
});

test('a test that you stop half way goes on later, and its misses wait until the end', async t => {
  const it = await phone(t, withTest()), { page, press } = it;
  await connect(it); await press(/^Start/); await press('ano'); await press('Next');
  await press('ne'); await press('Next'); await sees(page, '.sentence', 'Dva'); await press('Stop');
  await sees(page, '.start', 'The test'); assert.equal(await page.getByRole('button', { name: /^Review/ }).count(), 0);
  await press(/^Continue/); await sees(page, '.sentence', 'Dva'); await press('ano'); await press('Next'); await press('ne'); await press('Next');
  await sees(page, '#context h1', '2 of 3'); await sees(page, '.missed', /Jedna → ano.*You chose: ne/); await press('Stop');
  await press(/^Review/); await sees(page, '.sentence', 'Jedna'); await press('ano'); await sees(page, '#verdict', 'Right'); await press('Next'); await press('Done');
  // Taking it again leaves no trace until its end.
  await sees(page, '.lesson', /First/); await press(/Task t/);
  await press('ne'); await press('Next'); await sees(page, '.sentence', 'Dva'); await press('Stop');
  await sees(page, '.lesson', /First/); assert.equal(await page.getByRole('button', { name: /^Review/ }).count(), 0);
  await press(/Task t/); await press('ne'); await press('Next'); await press('ano'); await press('Next'); await press('ne'); await press('Next');
  await sees(page, '#context h1', '2 of 3'); await press('Count as right'); await sees(page, '#context h1', '3 of 3');
});

test('a test with all kinds: answers can be changed, and speaking can be last', async t => {
  const many = Array.from({ length: 14 }, (_, i) => `slovo ${i}`), exercise = (id, kind, items, more) => ({ id, source: 'p. 1', kind, task: `Task ${id}`, items, ...more });
  const hub = github(new Map([...repository(), ['courses/c/l1/lesson.json', JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [{ title: 'The test', test: true, exercises: [
    exercise('p', 'pick', [{ id: '1', q: 'Jedna', a: ['slovo 3'] }], { options: many }), exercise('w', 'type', [{ id: '1', q: '{} a {}', a: ['káva', 'čaj'] }]),
    exercise('o', 'order', [{ id: '1', q: '', a: ['– A', '– B'] }]), exercise('s', 'self', [{ id: '1', q: 'Mluvte' }])] }] })]]));
  const it = await phone(t, hub), { page, press } = it, choices = () => page.locator('.choices button').allTextContents();
  await connect(it); await press(/^Start/);
  await sees(page, '.sentence', 'Jedna');
  const shown = await choices(); await press('slovo 3'); await press('Change my answer'); assert.deepEqual(await choices(), shown, 'the same choices');
  await press('slovo 3'); await press('Next');
  await page.getByLabel('Gap 1').fill('kava'); await page.getByLabel('Gap 2').fill('caj'); await press('Check'); await press('Change my answer');
  assert.equal(await page.getByLabel('Gap 1').inputValue(), 'kava'); await page.getByLabel('Gap 2').fill('čaj'); await press('Check'); await press('Next');
  await press('– B'); await press('– A'); await press('Check'); await press('Change my answer'); assert.deepEqual(await page.locator('.placed button').allTextContents(), ['– B', '– A']);
  await press('Check'); await press('Next'); await sees(page, '.sentence', 'Mluvte'); await press('Stop');
  await press(/^Continue/); await press('Got it');  // only the speaking question was left
  await sees(page, '#context h1', '1 of 3'); await sees(page, '.missed', /káva.*Check the accents/); await press('Practise the misses');
  await press('– A'); await press('– B'); await press('Check'); await press('Next'); await sees(page, '#context h1', 'All done'); await press('Done');
});

test('only a right answer makes a sound, and not through a recording or in a speaking exercise', async t => {
  const exercise = (id, kind, items, more) => ({ id, source: 'p. 1', kind, task: `Task ${id}`, items, ...more }), sky = [{ id: '1', q: 'Nebe', a: ['modré'] }];
  const talk = JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [{ title: 'S', exercises: [
    exercise('a', 'type', [...sky, { ...sky[0], id: '2' }, { ...sky[0], id: '3' }]), exercise('b', 'pick', [...sky, { ...sky[0], id: '2' }], { options: ['modré', 'bílé'], audio: 'a.mp3' }), exercise('c', 'self', sky)] }] });
  const it = await phone(t, github(new Map([...repository(), ['courses/c/l1/lesson.json', talk]])));
  await it.page.evaluate(() => {
    window.notes = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (at) { window.notes++; return start.call(this, at); };
  });
  const sounds = () => it.page.evaluate(() => window.notes), colour = () => it.page.locator('#verdict').evaluate(e => getComputedStyle(e.querySelector('b')).color);
  await connect(it); await it.press(/^Start/);
  const write = async text => { await it.page.getByLabel('Gap 1').fill(text); await it.press('Check'); await it.page.locator('#verdict').waitFor(); };
  await write('bílé'); assert.deepEqual([await sounds(), await colour()], [0, 'rgb(179, 39, 24)']); await it.press('Next');
  await write('modre'); assert.deepEqual([await sounds(), await colour()], [0, 'rgb(22, 22, 24)']); await it.press('Next');
  await write('modré'); const one = await sounds(); assert(one > 0); assert.equal(await colour(), 'rgb(31, 122, 63)'); await it.press('Next');
  const playing = on => it.page.locator('audio').evaluate((e, on) => Object.defineProperty(e, 'paused', { configurable: true, value: !on }), on);
  await playing(true); await it.press('modré'); assert.equal(await it.verdict(), 'Right'); assert.equal(await sounds(), one); await it.press('Next');
  await playing(false); await it.press('modré'); assert.equal(await sounds(), 2 * one); await it.press('Next');
  // The missed one comes back after four others, or at the end.
  for (let i = 0; i < 2; i++) {
    if (await it.page.getByLabel('Gap 1').count()) { await write('modré'); await it.press('Next'); } else { const before = await sounds(); await it.press('Show an example answer'); await it.press('Got it'); assert.equal(await sounds(), before); }
  }
  await sees(it.page, '#context h1', '3 of 5');
});

test('the voice says the answer after you answer, but not in a test or through a recording', async t => {
  const exercise = (id, kind, items, more) => ({ id, source: 'p. 1', kind, task: `Task ${id}`, items: items.map((voice, i) => ({ id: `${i}`, q: 'Nebe je {}.', a: ['modré'], voice })), ...(kind === 'pick' && { options: ['modré', 'bílé'] }), ...more });
  const talk = JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [{ title: 'S', exercises: [
    exercise('a', 'pick', ['one.mp3', 'two.mp3', 'gone.mp3']), exercise('e', 'pick', [undefined]), exercise('b', 'self', ['three.mp3']), exercise('c', 'pick', ['four.mp3'], { audio: 'a.mp3' })] }, { title: 'T', test: true, exercises: [exercise('d', 'pick', ['five.mp3'])] }] });
  const files = new Map([...repository(), ['courses/c/l1/lesson.json', talk]]);
  for (const name of ['one', 'two', 'three', 'four', 'five']) files.set(`courses/c/l1/${name}.mp3`, name);
  const it = await phone(t, github(files)), { page, press } = it;
  // Nothing really plays. `heard` has the note of the marimba and what each recording says, with the time.
  await page.evaluate(() => {
    window.heard = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (at) { window.heard.push(['note', performance.now()]); return start.call(this, at); };
    const blobs = new Map(), create = URL.createObjectURL;
    URL.createObjectURL = blob => { const url = create(blob); blobs.set(url, blob); return url; };
    HTMLMediaElement.prototype.play = async function () { const at = performance.now(); window.heard.push([await blobs.get(this.src).text(), at]); };
    HTMLMediaElement.prototype.pause = function () { if (this.isConnected) window.paused = true; };
  });
  const heard = () => page.evaluate(() => window.heard.map(([what]) => what).filter((what, i, all) => what !== all[i - 1])), quiet = () => page.waitForTimeout(600);
  const hear = page.getByRole('button', { name: 'Hear it' });
  await connect(it); await sees(page, '.lesson h3', 'First'); await page.waitForFunction(() => !/left|Getting/.test(document.body.innerText));
  await press(/^Start/); await quiet(); assert.deepEqual(await heard(), []);
  await press('modré'); await page.waitForFunction(() => window.heard.at(-1)[0] === 'one');
  assert(await page.evaluate(() => window.heard.at(-1)[1] - window.heard[0][1]) >= 440, 'after the two notes');
  await hear.click(); await page.waitForFunction(() => window.heard.filter(([what]) => what === 'one').length === 2);
  await press('Next'); await press('bílé'); await quiet(); assert.deepEqual(await heard(), ['note', 'one', 'two'], 'also after a miss');
  await press('Next'); await press('modré'); assert.equal(await it.verdict(), 'Right'); assert.equal(await hear.count(), 0, 'not on the device');
  await press('Next'); await press('modré'); assert.equal(await hear.count(), 0, 'without a voice');
  await press('Next'); await press('Show an example answer'); await hear.waitFor(); await quiet();
  assert.deepEqual(await heard(), ['note', 'one', 'two', 'note', 'three']); await press('Got it');
  await sees(page, '#context h2', 'Task c');
  await page.locator('audio').evaluate(e => Object.defineProperty(e, 'paused', { configurable: true, value: false }));
  await press('modré'); await quiet(); assert.equal((await heard()).at(-1), 'three', 'not through the recording');
  await page.evaluate(() => { window.paused = false; }); await hear.click(); await page.waitForFunction(() => window.heard.at(-1)[0] === 'four'); assert(await page.evaluate(() => window.paused));
  await press('Next'); await press('modré'); await press('Next');  // the missed one
  await sees(page, '#context h2', 'Task d'); await press('modré'); await quiet(); assert.equal(await hear.count(), 0); assert(!(await heard()).includes('five'));
});

test('going on at once leaves the voice behind', async t => {
  const talk = JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [{ title: 'S', exercises: [{ id: 'a', source: 'p. 1', kind: 'pick', task: 'A', options: ['ano', 'ne'], items: ['1', '2'].map(id => ({ id, q: `Otázka ${id}`, a: ['ano'], voice: 'v.mp3' })) }] }] });
  const it = await phone(t, github(new Map([...repository(), ['courses/c/l1/lesson.json', talk], ['courses/c/l1/v.mp3', 'v']])));
  await it.page.evaluate(() => { window.played = 0; HTMLMediaElement.prototype.play = async () => { window.played++; }; });
  await connect(it); await it.press(/^Start/); await sees(it.page, '.sentence', 'Otázka 1');
  await it.page.evaluate(() => [...document.querySelectorAll('.choices button')].find(b => b.textContent === 'ano').click());
  await it.page.evaluate(() => document.querySelector('#practice footer .main').click()); await sees(it.page, '.sentence', 'Otázka 2');
  await it.page.waitForTimeout(600); assert.equal(await it.page.evaluate(() => window.played), 0);
});

test('the voice stops when you stop, play the recording or leave the app, and a speaking question in a test has none', async t => {
  const item = { id: '1', q: 'Nebe?', a: ['ano'], voice: 'v.mp3' }, e = { source: 'p. 1', kind: 'pick', options: ['ano', 'ne'] };
  const talk = JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [{ title: 'S', exercises: [{ ...e, id: 'a', task: 'Alone', items: [item] }, { ...e, id: 'b', task: 'Sound', audio: 'a.mp3', items: [item] }] }, { title: 'T', test: true, exercises: [{ id: 's', source: 'p. 1', kind: 'self', task: 'Speak', items: [item] }] }] });
  const it = await phone(t, github(new Map([...repository(), ['courses/c/l1/lesson.json', talk], ['courses/c/l1/v.mp3', 'v']]))), { page, press } = it;
  await page.evaluate(() => {
    window.played = 0; window.stopped = 0;
    HTMLMediaElement.prototype.play = async function () { window.played++; };
    HTMLMediaElement.prototype.pause = function () { if (!this.isConnected) window.stopped++; };
  });
  const played = () => page.evaluate(() => window.played), wait = () => page.waitForTimeout(600), tap = name => page.evaluate(name => [...document.querySelectorAll('#practice button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === name).click(), name);
  await connect(it); await press(/Alone/); await wait();
  await tap('ano'); await tap('Stop'); await wait(); assert.equal(await played(), 0, 'stopped while it waits');
  await press(/Alone/); await wait(); await tap('ne'); assert.equal(await played(), 1, 'at once after a miss');
  const stops = await page.evaluate(() => window.stopped);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; });
  assert(await page.evaluate(() => window.stopped) > stops, 'another app'); await tap('Hear it'); assert.equal(await played(), 2, 'works after that');
  await tap('Stop'); await press(/Sound/); await wait(); await tap('ano'); await page.locator('audio').dispatchEvent('play'); await wait(); assert.equal(await played(), 2, 'the recording starts while it waits');
  await tap('Stop'); await press(/Speak/); await wait(); await tap('Show an example answer'); await wait(); assert.equal(await played(), 2, 'in a test');
});

// Short questions, four in an exercise, so that they share a screen. `p` is an exercise with one question at a time.
const withSets = () => {
  const four = (q, a) => ['1', '2', '3', '4'].map(id => ({ id, q: `${q} ${id} {}`, a: [a], voice: 'v.mp3' })), e = { source: 'p. 1', note: 'A rule.' };
  return github(new Map([...repository(), ['courses/c/l1/v.mp3', 'v'], ['courses/c/l1/lesson.json', JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [{ title: 'S', exercises: [
    { ...e, id: 'p', kind: 'pick', task: 'One by one', example: 'Like this', options: ['ano', 'ne'], items: four('Jedna', 'ano').slice(0, 2) },
    { ...e, id: 'c', kind: 'pick', task: 'Choose', options: ['ano', 'ne'], audio: 'a.mp3', items: four('Volba', 'ano') },
    { ...e, id: 't', kind: 'type', task: 'Write', items: four('Slovo', 'čaj') },
    { ...e, id: 's', kind: 'self', task: 'Say it', items: four('Cena', 'sto korun').map(i => ({ ...i, q: i.q.replace(' {}', '') })) }] }] })]]));
};

test('short questions share a screen: nothing moves, the misses come back together, and what you skip stays new', async t => {
  const hub = withSets(), it = await phone(t, hub), { page, press } = it, row = n => page.locator('.rows li').nth(n - 1), foot = page.locator('#practice footer');
  await connect(it); await sees(page, '.lesson h3', 'First'); await page.waitForFunction(() => !/left|Getting/.test(document.body.innerText));
  await press(/^Start/); await sees(page, '.example', 'Like this'); await press('ne'); await press('Next');
  await sees(page, '.brief summary', 'One by one'); assert(!await page.getByText('Like this').isVisible()); await page.locator('.brief summary').first().click(); await page.getByText('Like this').waitFor();
  await press('ano'); await press('Next');
  // The miss waits until after the four that belong together.
  await sees(page, '#context h2', 'Choose'); assert.equal(await page.locator('.rows li').count(), 4); await sees(page, 'footer', /0 of 4 answered.*Skip these/);
  const places = () => page.evaluate(() => JSON.stringify([...document.querySelectorAll('.rows li, .rows button:not(.swap *)')].map(e => [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight]))), start = await places();
  const tap = (n, name) => it.tap(row(n).getByRole('button', { name, exact: true }));
  await tap(1, 'ano'); await sees(page, '.result.right', 'Right'); assert(!await row(1).getByText('Count as right').isVisible());
  await tap(2, 'ne'); await sees(page, '.result.wrong', /Not yet: ano/); await tap(3, 'ne'); await tap(3, 'Count as right'); await row(3).locator('.result.right').waitFor();
  assert.equal(await places(), start);
  await page.locator('#practice').evaluate(e => { e.scrollTop = e.scrollHeight; });
  assert((await page.locator('audio').boundingBox()).y < 40, 'the sound stays in sight');
  await foot.getByText('Skip the last one').click();
  await sees(page, 'footer', '0 of 1 answered'); await sees(page, '.rows', 'Volba 2'); await tap(1, 'ano'); await foot.getByText('Next').click();
  await sees(page, '.sentence', 'Jedna 1'); await press('ano'); await press('Next');
  await sees(page, '#context h2', 'Write');
  await page.keyboard.press('Tab'); await row(1).locator('input').fill('čaj'); await page.keyboard.press('Enter');
  assert(await row(2).locator('input').evaluate(e => e === document.activeElement), 'Enter goes on'); await page.keyboard.type('caj'); await page.keyboard.press('Enter'); await sees(page, '.result.accents', 'Check the accents: čaj');
  for (const n of [3, 4]) { await row(n).locator('input').fill('čaj'); await tap(n, 'Check'); }
  await foot.getByText('Next').click();
  await sees(page, '#context h2', 'Say it');
  await row(1).getByLabel('Your answer').fill('sto'); await page.keyboard.press('Enter'); await row(1).getByText('sto korun').waitFor();
  for (const n of [2, 3, 4]) await tap(n, 'Show');
  await tap(2, 'Ask again'); await tap(3, 'Ask again'); await tap(3, 'Ask again'); await it.tap(foot.getByText('Ask me 1 again'));
  await sees(page, '.rows', 'Cena 2'); await tap(1, 'Show'); await foot.getByText('Next').click();
  await sees(page, '#context h1', '6 of 9'); await sees(page, '#context', 'You skipped 1 question.'); await press('Done');
  await sees(page, '.start', 'Continue'); assert.equal(await page.getByRole('button', { name: /^Review/ }).count(), 0);
  const last = q => answersIn(hub).filter(a => a.q === `c/l1/${q}`).map(a => a.r).join();
  await until('the answers on GitHub', () => last('s/4'));
  assert.deepEqual(['c/2', 'c/3', 'c/4', 's/1', 's/2', 's/3'].map(last), ['wrong,right', 'right', '', 'right', 'wrong,right', 'right']); assert.equal(answersIn(hub).find(a => a.q === 'c/l1/s/1').a, 'sto');
});

// Touches the same place twice, as in a double tap: 60 points from the left of something, or with -60 from the right.
// Returns what is there by then. The app sees the times that are given here, so a busy computer makes no difference.
async function twice(page, what, from = 60) {
  const finger = await page.context().newCDPSession(page), { x, y, width, height } = await what.boundingBox();
  const place = { x: from < 0 ? x + width + from : x + from, y: y + height / 2 }, now = Date.now() / 1000;
  const touch = async timestamp => {
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', timestamp, touchPoints: [place] });
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', timestamp: timestamp + 0.02, touchPoints: [] });
  };
  await touch(now); await page.waitForTimeout(100);
  const there = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).closest('button')?.textContent, place);
  await touch(now + 0.12);
  return there;
}

test('a double tap or a double Enter on a shared screen answers and skips nothing by accident', async t => {
  const it = await phone(t, withSets()), { page, press } = it, row = n => page.locator('.rows li').nth(n - 1);
  await connect(it); await press(/Choose/);
  for (const n of [1, 2, 3, 4]) { await row(n).getByRole('button', { name: 'ano', exact: true }).click(); await row(n).locator('.result.right').waitFor(); }
  assert.equal(await twice(page, page.locator('#practice footer button')), 'Skip these');
  await sees(page, '#context h2', 'Write');
  await row(1).locator('input').fill('káva');
  assert.equal(await twice(page, row(1).getByText('Check', { exact: true }), -60), 'Count as right'); await row(1).locator('.result.wrong').waitFor();
  await row(2).locator('input').fill('čaj'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  await row(2).locator('.result.right').waitFor(); assert.equal(await page.locator('.result.shown').count(), 2);
});

test('a double tap never counts a miss as right, and never answers the next question', async t => {
  // Long choices that go down to the end of the screen, where the verdict and “Next” come.
  const options = ['A', 'B', 'C', 'D', 'E', 'F'].map(name => `This is choice ${name}`), items = [4, 5].map(lines => ({ id: `${lines}`, q: `Question${'\n'.repeat(lines)}{}`, a: [options[0]] }));
  const lesson = { format: 1, id: 'l1', title: 'First', sections: [{ title: 'S', exercises: [{ id: 'e', source: 'p. 1', kind: 'pick', task: 'Choose', options, items }] }] };
  const it = await phone(t, github(new Map([...repository(), ['courses/c/l1/lesson.json', JSON.stringify(lesson)]]))), { page, press, verdict } = it, under = [];
  await connect(it);
  for (const wrong of options.slice(1)) {
    await press(/p\. 1/); await sees(page, '.sentence', 'Question');
    under.push(await twice(page, page.getByRole('button', { name: wrong })));
    assert.equal(await verdict(), 'Not yet', wrong);
    await press('Stop'); await sees(page, 'h1', 'Ferlessons');
  }
  assert(under.includes('Count as right'), `a choice is where “Count as right” comes: ${under}`);
  await press(/^Review/); await press(options[0]);
  assert(options.includes(await twice(page, page.getByRole('button', { name: 'Next' }))), 'a choice is where “Next” was');
  await sees(page, '.sentence', 'Question'); assert.equal(await page.locator('#verdict').count(), 0);
});

test('a double tap on the first screen doesn’t answer the first question', async t => {
  const { page } = await phone(t);
  assert(['red', 'green', 'black'].includes(await twice(page, page.getByRole('button', { name: /^Start/ }))), 'a choice is where “Start” was');
  await sees(page, '.sentence', 'červený'); assert.equal(await page.locator('#verdict').count(), 0);
});

test('the same choice goes in two gaps with two quick taps', async t => {
  const exercise = { id: 'e', source: 'p. 1', kind: 'pick', task: 'Choose', options: ['ano', 'ne'], items: [{ id: '1', q: '{}, {}!', a: ['ano', 'ano'] }] };
  const it = await phone(t, github(new Map([...repository(), ['courses/c/l1/lesson.json', JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [{ title: 'S', exercises: [exercise] }] })]])));
  await connect(it); await it.press(/^Start/); await sees(it.page, '.sentence', '!');
  await twice(it.page, it.page.getByRole('button', { name: 'ano', exact: true }));
  await it.press('Check'); assert.equal(await it.verdict(), 'Right');
});

test('speaking questions on one screen are kept when you stop or leave the app, and a review goes one by one', async t => {
  const hub = withSets(), it = await phone(t, hub), { page, press } = it, row = n => page.locator('.rows li').nth(n - 1);
  await page.clock.install(); await connect(it); await press(/Say it/); await row(1).getByText('Show').click(); await row(2).getByText('Show').click(); await row(1).getByText('Ask again').click();
  await turnTo(page, 'hidden'); await until('the answers on GitHub', () => answersIn(hub).length === 2);
  assert.deepEqual(answersIn(hub).map(a => a.r).sort(), ['right', 'wrong']); await turnTo(page, 'visible');
  await row(2).getByText('Ask again').click();  // after it was kept as right
  // Also when a sync had taken them before they were settled.
  await row(3).getByText('Show').click(); await page.clock.runFor(16000);
  const third = () => answersIn(hub).find(a => a.q === 'c/l1/s/3')?.r;
  await until('the sync while you go on', () => third() === 'wrong'); await turnTo(page, 'hidden'); await until('the sync when you leave', () => third() === 'right'); await turnTo(page, 'visible');
  await press('Stop');
  await press(/^Review.*2 questions/); await sees(page, '.sentence', 'Cena'); assert.equal(await page.locator('.rows').count(), 0);
});

test('lessons come in before the sound, also when the sound is smaller', async t => {
  const files = new Map([...repository(), ['courses/c/l1/v.mp3', 'v']]), hub = github(files), it = await phone(t, hub);
  await connect(it); await sees(it.page, '.lesson h3', 'First');
  const id = name => hub.log.indexOf(`GET git/blobs/${createHash('sha1').update(files.get(name)).digest('hex')}`);
  for (let i = 0; i < 50 && id('courses/c/l1/v.mp3') < 0; i++) await it.page.waitForTimeout(50);
  assert(id('courses/c/l1/lesson.json') < id('courses/c/l1/v.mp3'));
});

test('the sound waits for a slow start as in Safari, and works again after another app', async t => {
  const it = await phone(t, undefined, { colorScheme: 'dark' });
  // Safari says “suspended” for a moment after a new one is made. `heard` has the ones that got notes, `gone` the closed ones.
  await it.page.evaluate(() => {
    window.made = []; window.gone = []; window.heard = [];
    window.AudioContext = class extends AudioContext {
      constructor() { super(); this.at = performance.now(); window.made.push(this); }
      get state() { return performance.now() - this.at < 300 ? 'suspended' : super.state; }
      createOscillator() { window.heard.push(this); return super.createOscillator(); }
      close() { window.gone.push(this); return super.close(); }
    };
  });
  const look = () => it.page.evaluate(() => [window.made.length, window.gone.length, window.heard.length > 0 && !window.gone.includes(window.heard.at(-1))]);
  const colour = () => it.page.locator('#verdict b').first().evaluate(e => getComputedStyle(e).color);
  await it.press(/^Start/); await it.press('red'); assert.equal(await colour(), 'rgb(99, 201, 138)');
  await it.press('Next'); assert.deepEqual(await look(), [1, 0, true]);
  await it.press('black'); assert.equal(await colour(), 'rgb(255, 138, 122)'); await it.press('Next');
  await it.page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, value: false }); document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.deepEqual(await look(), [1, 1, false]);
  await it.page.getByLabel('Gap 1').fill('jsme'); await it.press('Check'); await it.page.locator('#verdict.right').waitFor();
  await it.press('Next'); assert.deepEqual(await look(), [2, 1, true]);
});

test('without sound on the device, answers still count', async t => {
  const it = await phone(t);
  await it.page.evaluate(() => { window.AudioContext = class { constructor() { throw new Error('no sound'); } }; });
  await it.press(/^Start/); await it.press('red'); assert.equal(await it.verdict(), 'Right');
});

const course = JSON.stringify({ format: 1, id: 'c', title: 'My course', language: 'cs', lessons: [{ id: 'l1', file: 'l1/lesson.json' }] });
const lesson = JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [{ title: 'S', exercises: [{ id: 'e', source: 'p. 1', kind: 'pick', task: 'Choose', options: ['ano', 'ne'], audio: 'a.mp3', items: [{ id: '1', q: 'Jedna', a: ['ano'] }, { id: '2', q: 'Dva', a: ['ne'] }] }] }] });
const repository = () => new Map([['courses/c/course.json', course], ['courses/c/l1/lesson.json', lesson], ['courses/c/l1/a.mp3', 'x'], ['README.md', 'hello']]);

test('what matters stays in sight, however long the page is', async t => {
  const files = repository(), long = JSON.parse(lesson), [e] = long.sections[0].exercises;
  const lines = Array.from({ length: 12 }, (_, i) => `A line of a long dialogue, number ${i}, that needs more than one row on a phone`);
  Object.assign(e, { note: 'A rule.\n'.repeat(40), options: lines.slice(0, 6).concat('ano', 'ne') });
  long.sections[0].exercises.push({ id: 'o', source: 'p. 2', kind: 'order', task: 'Order', items: [{ id: '1', q: '', a: lines }] },
    { id: 's', source: 'p. 3', kind: 'self', task: 'Speak', note: 'A rule.', items: [{ id: '1', q: lines.join(' '), a: ['An example'] }] });
  files.set('courses/c/l1/lesson.json', JSON.stringify(long));
  const hub = github(files), it = await phone(t, hub), { page, press } = it;
  await page.setViewportSize({ width: 320, height: 520 });
  await connect(it); await press(/^Start/); await page.getByText('Grammar from the book').click();
  // Whether all of it can be seen: on the screen, and with nothing in front of it.
  const seen = selector => page.evaluate(selector => {
    const r = document.querySelector(selector).getBoundingClientRect(), x = r.x + Math.min(r.width / 2, 40);
    return [r.top + 2, r.bottom - 2].every(y => document.elementFromPoint(x, y)?.closest(selector));
  }, selector);
  await page.locator('.choices button').first().click();
  await sees(page, '#verdict', /You chose: A line/);
  for (const part of ['#verdict', '#verdict .link', '#practice footer > button', '.solution']) assert(await seen(part), part);
  await page.locator('#practice').evaluate(e => { e.scrollTop = 0; }); assert(await seen('#verdict'), 'also after scrolling up');
  await press('Next'); await press('ne'); await press('Next');
  while (await page.locator('.choices button').count()) await page.locator('.choices button').last().click();
  await press('Check'); await sees(page, '#verdict', /Not yet/);
  for (const part of ['#verdict', '#verdict .link', '#practice footer > button']) assert(await seen(part), part);
  assert(await page.locator('.solution.more').count(), 'shows that there is more');
  await press('Next'); await page.locator('textarea').fill('mine'); await press('Show an example answer');
  assert(await seen('.two'), 'the buttons after the example');
  await press('Got it'); await press('Stop');
  await until('the text on GitHub', () => answersIn(hub).some(a => a.q === 'c/l1/s/1' && a.r === 'right' && a.a === 'mine'));
});

test('nothing moves when a picture comes in, or when you choose, take back or check an answer', async t => {
  const files = repository(), e = { source: 'p. 1', kind: 'pick' }, long = 'a choice that is so long that it needs two lines';
  files.set('courses/c/l1/p.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="240"/>');
  files.set('courses/c/l1/lesson.json', JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [{ title: 'S', exercises: [
    { ...e, id: 'e', task: 'Several', options: ['a', 'dobrý', long], items: [{ id: '1', q: 'Ten {} čaj je {}, a káva je taky {}.', a: ['dobrý', 'a', long] }] },
    { ...e, id: 'f', task: 'Photo', options: ['ano', long], items: [{ id: '1', q: 'Je to {}?', a: ['ano'], image: 'p.svg' }] },
    { ...e, id: 'h', task: 'No photo yet', options: ['ano', long], items: [{ id: '1', q: 'Co {}?', a: ['ano'], image: 'gone.svg' }] },
    { ...e, id: 'g', task: 'Low', options: ['ano', 'ne'], items: [{ id: '1', q: `${'Jedna\n'.repeat(9)}{}`, a: ['ano'] }] }] }] }));
  const it = await phone(t, github(files));
  await connect(it);
  // Keeps the place of the text, the gaps and the choices at each step, from before the picture is there.
  await it.page.evaluate(() => {
    window.places = () => JSON.stringify([...document.querySelectorAll('#question .sentence, #question .gap, .choices button')].map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }));
    new MutationObserver(() => { if (document.querySelector('#question img:not([src])')) window.early = places(); }).observe(document.querySelector('#practice'), { childList: true, subtree: true });
  });
  const places = () => it.page.evaluate(() => window.places());
  const tap = name => it.page.locator('#practice').getByRole('button', { name, exact: true }).dispatchEvent('click');  // without scrolling to it first
  await it.press(/Several/);
  await sees(it.page, '.sentence', /Ten/);
  const start = await places();
  for (const name of ['dobrý', 'a', long]) { await tap(name); assert.equal(await places(), start, name); }
  await tap('Gap 2: a'); assert.equal(await places(), start, 'taken back');
  await tap('a'); await tap('Check'); assert.equal(await it.verdict(), 'Right'); assert.equal(await places(), start, 'checked');
  await it.press('Next'); await it.page.waitForFunction(() => document.querySelector('#question img')?.naturalWidth);
  const photo = await places();
  assert.equal(await it.page.evaluate(() => window.early), photo, 'the picture');
  await tap('ano'); assert.equal(await places(), photo, 'the only gap');
  await it.press('Next'); await sees(it.page, '.picture', /isn’t on this device yet/);
  assert.equal(await places(), await it.page.evaluate(() => window.early), 'a picture that isn’t there');
  await tap('ano'); await it.press('Next'); await sees(it.page, '#context', 'Low');
  await it.page.setViewportSize({ width: 390, height: 640 });
  const low = await places();
  await tap('ne'); assert.equal(await it.verdict(), 'Not yet'); assert.equal(await places(), low, 'the verdict');
});

test('lessons come from GitHub, answers go there, and another device goes on from them', async t => {
  const hub = github(repository()), first = await phone(t, hub);
  await connect(first);
  await first.press(/^Start/); await first.press('ano'); await first.press('Next'); await first.press('Stop');
  await first.press('Settings'); await first.press('Sync now');
  await first.page.getByText(/Last sync/).waitFor();
  const saved = [...hub.files].filter(([path]) => path.startsWith('progress/'));
  assert.equal(saved.length, 1);
  assert.deepEqual(JSON.parse(saved[0][1]).answers.map(({ q, r }) => [q, r]), [['c/l1/e/1', 'right']]);
  assert(!hub.log.some(l => l.includes('README')));

  const second = await phone(t, hub);
  await connect(second);
  await second.press(/^Continue/);
  await sees(second.page, '.sentence', 'Dva');
  await second.press('ne'); await second.press('Next'); await second.press('Done'); await second.press('Settings'); await second.press('Sync now');
  await second.page.getByText(/Last sync/).waitFor();
  assert.equal([...hub.files.keys()].filter(p => p.startsWith('progress/')).length, 2, 'each device has its own file');
});

test('a wrong token and a public repository are refused', async t => {
  const wrong = await phone(t, github(repository()));
  await connect(wrong, 'bad');
  await wrong.page.getByText(/didn’t accept the token/).waitFor();
  const open = await phone(t, github(repository(), { isPrivate: false }));
  await connect(open);
  await open.page.getByText(/repository is public/).waitFor();
});

// As when a phone goes to another app and back.
const turnTo = (page, state) => page.evaluate(state => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}, state);
const answersIn = hub => [...hub.files].filter(([path]) => path.startsWith('progress/')).flatMap(([, text]) => JSON.parse(text).answers);
const until = async (what, check) => { for (let i = 0; i < 250; i++) { if (await check()) return; await new Promise(r => setTimeout(r, 20)); } assert.fail(what); };

test('a broken list of lessons says so, and a repaired one is picked up', async t => {
  const hub = github(repository()), it = await phone(t, hub);
  await connect(it); await sees(it.page, '.lesson h3', /First/);
  for (const broken of ['{"format": 1, "id": "c"}', JSON.stringify({ ...JSON.parse(course), lessons: [null] }), 'null']) {
    hub.files.set('courses/c/course.json', broken);
    await it.page.reload();
    await sees(it.page, '[role=status]', /course.json/);
    await it.page.reload(); await sees(it.page, '[role=status]', /course.json/);
  }
  hub.files.set('courses/c/course.json', course);
  await it.page.reload();
  await sees(it.page, '.lesson h3', /First/);
});

test('a first sync that stops half way keeps the connection, and goes on later', async t => {
  const hub = github(repository()), it = await phone(t, hub), audio = createHash('sha1').update('x').digest('hex');
  hub.fail = path => path === `git/blobs/${audio}` ? 500 : 0;
  await connect(it);
  await sees(it.page, '.notice', /GitHub error 500/); await sees(it.page, '.lesson h3', /First/);
  await it.press(/^Start/); await sees(it.page, '#context', /sound isn’t on this device yet/); await it.press('Stop');
  hub.fail = () => 0;
  await it.page.reload();
  await it.page.locator('.notice').waitFor({ state: 'detached' });
  await it.press(/^Start/); await it.page.locator('audio[src]').waitFor();
});

test('a token that stops working shows on the first screen, with what is not saved on GitHub', async t => {
  const hub = github(repository()), it = await phone(t, hub);
  await connect(it); await it.press(/^Start/);
  hub.fail = () => 401;
  await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await sees(it.page, '.notice', /didn’t accept the token.*1 answer only on this device/);
  assert.equal(answersIn(hub).length, 0);
  hub.fail = () => 0;
  await turnTo(it.page, 'visible');
  // The notice also goes away while a sync is busy, so wait for the answer itself.
  await until('the answer on GitHub', () => answersIn(hub).length === 1);
  await it.page.locator('.notice').waitFor({ state: 'detached' });
});

test('a damaged answer of another device hides nothing', async t => {
  const files = repository().set('progress/other.json', JSON.stringify({ format: 1, device: 'other', answers: [null, { q: 'c/l1/e/1', t: Date.now(), r: 'right' }, { q: 5 }] }));
  const it = await phone(t, github(files));
  await connect(it);
  await sees(it.page, '.lesson h3', /First.*1\/2/); assert.equal(await it.page.locator('#home [role=status]').count(), 0);
});

test('answers from a newer version of the app are never overwritten', async t => {
  const hub = github(repository()), it = await phone(t, hub), newer = '{ "format": 2, "answers": [] }';
  const mine = `progress/${await it.page.evaluate(() => localStorage.getItem('ferlessons-device'))}.json`;
  hub.files.set(mine, newer);
  await connect(it); await sees(it.page, '.notice', /Sync failed: These answers are from a newer version of the app\.$/);
  await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await sees(it.page, '.notice', /1 answer only on this device/);
  assert.equal(hub.files.get(mine), newer);
});

test('a full device says so, and goes on when there is room again', async t => {
  const it = await phone(t, github(repository()));
  await it.page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...what) { if (this.name === 'files' && window.full) throw new DOMException('No room.', 'QuotaExceededError'); return put.apply(this, what); };
    window.full = true;
  });
  await connect(it); await sees(it.page, '.notice', /no room left/);
  await it.page.evaluate(() => { window.full = false; });
  await it.press('Settings'); await it.press('Sync now'); await it.page.getByText(/Last sync/).waitFor(); await it.press('Back');
  await sees(it.page, '.lesson h3', 'First'); assert.equal(await it.page.locator('.notice').count(), 0);
});

test('answers go to GitHub when you stop and when you leave the app, and only then is the list of files read again', async t => {
  const hub = github(repository()), it = await phone(t, hub);
  await connect(it); await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await sees(it.page, '.sentence', 'Dva');
  await turnTo(it.page, 'hidden');
  await until('one answer on GitHub', () => answersIn(hub).length === 1);
  await it.press('ne'); await it.press('Next'); await it.press('Done');
  await until('two answers on GitHub', () => answersIn(hub).length === 2);
  assert.equal(hub.log.filter(l => l.includes('git/trees')).length, 1);
  hub.files.set('courses/c/l1/lesson.json', lesson.replace('First', 'Renamed'));
  await until('the changed lesson', async () => { await turnTo(it.page, 'visible'); return it.page.locator('.lesson h3', { hasText: 'Renamed' }).count(); });
});

test('coming back on another day shows what is due', async t => {
  const it = await phone(t, github(repository()));
  await connect(it); await it.press(/^Start/);
  await it.press('ano'); await it.press('Next'); await it.press('ne'); await it.press('Next'); await it.press('Done');
  await sees(it.page, '.start', /All done for today/);
  await it.page.evaluate(() => { const now = Date.now; Date.now = () => now() + 8 * 864e5; });
  await turnTo(it.page, 'visible');
  await sees(it.page, '.start', /2 questions to see again/);
});

test('an answer that the database doesn’t take is kept, also when you close the app', async t => {
  const hub = github(repository()), it = await phone(t, hub);
  await connect(it); await it.press(/^Start/);
  await it.page.evaluate(() => { IDBDatabase.prototype.transaction = () => { throw new DOMException('gone', 'InvalidStateError'); }; });
  await it.press('ano'); await it.press('Next');
  await sees(it.page, '[role=status]', /aren’t saved yet/); await sees(it.page, '.sentence', 'Dva');
  await it.page.reload();  // closed before the next answer
  await sees(it.page, '.lesson h3', /1\/2/);
  await until('the answer on GitHub', () => answersIn(hub).length === 1);
  await until('nothing left aside', () => it.page.evaluate(() => localStorage.getItem('ferlessons-unsaved') === '[]'));
  await it.page.reload(); await sees(it.page, '.lesson h3', /1\/2/);
  await it.press('Settings'); await it.press('Sync now'); await it.page.getByText(/Last sync/).waitFor();
  assert.equal(answersIn(hub).length, 1);
});

test('two tabs on one device lose nothing', async t => {
  const hub = github(repository()), one = await phone(t, hub);
  await connect(one); await sees(one.page, '.lesson h3', /First/);
  const two = await one.context.newPage();
  await two.goto(url); await two.getByRole('button', { name: /^Start/ }).click();
  await one.press(/^Start/); await one.press('ano'); await one.press('Next'); await one.press('Stop');
  await until('the answer of the first tab', () => answersIn(hub).length === 1);
  await two.getByRole('button', { name: 'ano' }).click(); await two.getByRole('button', { name: 'Next' }).click(); await two.getByRole('button', { name: 'Stop' }).click();
  await until('both answers', () => answersIn(hub).length === 2);
});

// Puts a new version of the app online. Until all of its files are there, the server still gives the old copy of one.
function publish(t) {
  const text = `${read('rules.js')}\n// Newer`, version = versionOf({ 'rules.js': text });
  changed['sw.js'] = read('sw.js').replace(/VERSION = '\w+'/, `VERSION = '${version}'`);
  t.after(() => { for (const name in changed) delete changed[name]; });
  return { cache: `ferlessons-${version}`, complete: () => { changed['rules.js'] = text; } };
}
const cachesOf = page => page.evaluate(async () => (await caches.keys()).join()).catch(() => '');  // or it is loading again

test('a new version of the app comes in when you are on the first screen', async t => {
  const it = await phone(t);
  await kept(it.page);
  await it.page.reload(); await sees(it.page, 'h1', 'Ferlessons');
  await it.press(/^Start/);
  const next = publish(t); next.complete();
  await it.page.evaluate(() => { window.old = true; });
  await turnTo(it.page, 'visible');
  await until('the new files', async () => await cachesOf(it.page) === next.cache);
  assert.equal(await it.page.evaluate(() => window.old), true, 'not in the middle of a question');
  await it.press('Stop');
  await until('a reload', () => it.page.evaluate(() => !window.old).catch(() => false));
  await sees(it.page, 'h1', 'Ferlessons');
});

test('a new version waits until the server has all of its files, so that two versions are never mixed', async t => {
  const { page } = await phone(t);
  await kept(page);
  const old = await cachesOf(page), next = publish(t);
  const result = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration.update();
    const worker = registration.installing;
    while (worker.state === 'installing') await new Promise(done => worker.addEventListener('statechange', done, { once: true }));
    return worker.state;
  });
  assert.equal(result, 'redundant'); assert.equal(await cachesOf(page), old);
  next.complete(); await turnTo(page, 'visible');
  await until('the new files', async () => await cachesOf(page) === next.cache);
  await sees(page, 'h1', 'Ferlessons');
});

// ---- The goal for the day
const many = (n, from = 1) => Array.from({ length: n }, (_, i) => ({ id: String(from + i), q: `Question ${from + i}`, a: ['ano'] }));
const answersAt = (t, n, name = 'old') => Array.from({ length: n }, (_, i) => ({ q: `c1/l01/${name}/${i}`, t: t + i, r: 'right' }));
const daysAgo = n => { const d = new Date(); d.setHours(12, 0, 0, 0); return d.setDate(d.getDate() - n); };
// A course with these sections, and `today` answers of another device from a moment ago.
function goalRepository(sections, today, more = []) {
  return new Map([
    ['courses/c1/course.json', JSON.stringify({ format: 1, id: 'c1', title: 'Course', language: 'cs', lessons: [{ id: 'l01', file: 'l01/lesson.json' }] })],
    ['courses/c1/l01/lesson.json', JSON.stringify({ format: 1, id: 'l01', title: 'First', number: 1, sections })],
    ['progress/other.json', JSON.stringify({ format: 1, device: 'other', answers: [...more, ...answersAt(Date.now() - 1000, today)] })],
  ]);
}
// Each question is an exercise of its own, so they come one at a time.
const single = items => [{ title: 'Part', exercises: items.map(i => ({ id: `e${i.id}`, source: 'p. 1', task: 'Choose', kind: 'pick', options: ['ano', 'ne'], items: [i] })) }];
const line = page => page.locator('.goal-line small').textContent();

test('the goal counts every question once, also from another device, and says so once when it is met', async t => {
  const it = await phone(t, github(goalRepository(single(many(8)), 37))), { page, press, verdict } = it;
  await connect(it); await sees(page, '.goal', '37 of 40 today');
  await press(/^Start/);
  assert.equal(await line(page), '37/40');
  await press('ne'); assert.equal(await verdict(), 'Not yet'); assert.equal(await line(page), '38/40');
  await press('Count as right'); assert.equal(await line(page), '38/40');
  await press('ano'); await press('Next'); await press('ano'); assert.equal(await line(page), '40/40');
  assert.equal(await page.locator('dialog').count(), 0, 'not over the verdict');
  await page.evaluate(() => { window.notes = 0; const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (at) { window.notes++; return start.call(this, at); }; });
  await press('Next');
  await sees(page, 'dialog', /Done for today[^]*40 questions/);
  assert.equal(await page.evaluate(() => window.notes), 12, 'four notes of three waves');
  await press('Keep going'); assert.equal(await page.locator('dialog').count(), 0);
  await sees(page, '.sentence', 'Question 4');
  await press('ano'); await press('Next'); assert.equal(await line(page), '41/40'); assert.equal(await page.locator('dialog').count(), 0);
  await press('Stop'); await sees(page, '.goal', /Done for today[^]*41 questions/); assert.equal(await page.locator('dialog').count(), 0);
});

test('stopping right after the answer that meets the goal, and stopping from there', async t => {
  const first = await phone(t, github(goalRepository(single(many(8)), 39)));
  await connect(first); await sees(first.page, '.goal', '39 of 40'); await first.press(/^Start/); await first.press('ano'); await first.press('Stop');
  await sees(first.page, 'dialog', 'Done for today'); await first.press('Done');
  await sees(first.page, '.goal', 'Done for today'); assert.equal(await first.page.locator('dialog').count(), 0);
  const second = await phone(t, github(goalRepository(single(many(8)), 39)));
  await connect(second); await sees(second.page, '.goal', '39 of 40'); await second.press(/^Start/); await second.press('ano'); await second.press('Next');
  await sees(second.page, 'dialog', 'Done for today'); await second.press('Stop here');
  await sees(second.page, '.start', 'Continue'); assert.equal(await second.page.locator('dialog').count(), 0);
});

test('a test isn’t interrupted by the goal', async t => {
  const [part] = single(many(4));
  const it = await phone(t, github(goalRepository([{ ...part, title: 'Test', test: true }], 38))), { page, press } = it;
  await connect(it); await sees(page, '.goal', '38 of 40'); await press(/^Start/);
  for (let i = 0; i < 4; i++) { assert.equal(await page.locator('dialog').count(), 0); await press('ano'); await press('Next'); }
  await sees(page, '#context h1', '4 of 4'); assert.equal(await page.locator('dialog').count(), 0);
  await press('Done'); await sees(page, 'dialog', /42 questions/);
});

test('with several questions on one screen, the goal waits until you go on', async t => {
  const items = many(5).map(i => ({ ...i, q: `${i.id}?` }));
  const it = await phone(t, github(goalRepository([{ title: 'Part', exercises: [{ id: 'e1', source: 'p. 1', task: 'Choose', kind: 'pick', options: ['ano', 'ne'], items }] }], 37))), { page, press } = it;
  await connect(it); await sees(page, '.goal', '37 of 40'); await press(/^Start/);
  for (let i = 0; i < 5; i++) await page.locator('.rows li').nth(i).getByRole('button', { name: 'ano', exact: true }).click();
  assert.equal(await line(page), '42/40'); assert.equal(await page.locator('dialog').count(), 0);
  await it.tap(page.locator('footer button')); await sees(page, 'dialog', /42 questions/);
});

test('the week shows days with the goal and days with some practice, and a new day starts at nothing', async t => {
  const weekday = (new Date().getDay() + 6) % 7, earlier = [...Array(weekday).keys()].map(i => i + 1);  // days ago, this week
  const old = earlier.flatMap(n => answersAt(daysAgo(n), n % 2 ? 40 : 3, `day${n}`));
  const it = await phone(t, github(goalRepository(single(many(8)), 5, old))), { page } = it;
  await connect(it); await sees(page, '.goal', '5 of 40 today');
  assert.equal(await page.locator('.week li').count(), 7);
  assert.equal(await page.locator('.week li').nth(weekday).getAttribute('class'), 'some today');
  assert.equal(await page.locator('.week .met').count(), earlier.filter(n => n % 2).length);
  assert.equal(await page.locator('.week .some').count(), earlier.filter(n => !(n % 2)).length + 1);
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 26 * 36e5; });  // also a day later when the clocks go back
  await turnTo(page, 'visible');
  await sees(page, '.goal', '0 of 40 today');
});

test('a double tap on Next doesn’t close the goal, and Escape does', async t => {
  const it = await phone(t, github(goalRepository(single(many(4)), 39))), { page, press } = it;
  await connect(it); await sees(page, '.goal', '39 of 40'); await press(/^Start/); await press('ano');
  assert.equal(await twice(page, page.getByRole('button', { name: 'Next' })), 'Keep going');
  assert(await page.locator('dialog').isVisible());
  await page.keyboard.press('Escape'); await page.locator('dialog').waitFor({ state: 'detached' });
  await sees(page, '.sentence', 'Question 2');
});

test('the goal is still celebrated when the app closes right after the answer that meets it, and only once', async t => {
  const it = await phone(t, github(goalRepository(single(many(4)), 39))), { page, press } = it;
  await connect(it); await sees(page, '.goal', '39 of 40'); await press(/^Start/); await press('ano'); await page.locator('#verdict').waitFor();
  await page.waitForTimeout(200);  // the answer goes to the database
  await page.close();
  // Playwright’s own questions to the page count as a tap, so the page is told that there was none.
  const open = async () => { const p = await it.context.newPage(); await p.addInitScript(() => { window.notes = 0; Object.defineProperty(navigator, 'userActivation', { value: { hasBeenActive: false } }); const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (at) { window.notes++; return start.call(this, at); }; }); await p.goto(url); return p; };
  const again = await open(); await sees(again, 'dialog', /40 questions/);
  await again.getByRole('button', { name: 'Done', exact: true }).click(); await again.locator('dialog').waitFor({ state: 'detached' });
  assert.equal(await again.evaluate(() => window.notes), 0, 'no tune before the first tap, and none that comes late');
  await again.close();
  const third = await open(); await sees(third, '.goal', 'Done for today'); assert.equal(await third.locator('dialog').count(), 0);
});

test('answers to the sample don’t count once there are real lessons', async t => {
  const it = await phone(t, github(goalRepository(single(many(4)), 3))), { page, press } = it;
  await press(/^Start/); await press('green'); assert.equal(await line(page), '1/40'); await press('Stop'); await sees(page, '.goal', '1 of 40 today');
  await connect(it); await sees(page, '.goal', '3 of 40 today');
});

test('a finished test that is taken again counts at its end, and the line above moves nothing', async t => {
  const [part] = single(many(1)), old = Array.from({ length: 4 }, (_, i) => ({ q: `c1/l01/e1/${i + 1}`, t: daysAgo(9) + i, r: 'right' }));
  const it = await phone(t, github(goalRepository([{ title: 'Test', test: true, exercises: [{ ...part.exercises[0], items: many(4) }] }], 37, old))), { page, press } = it;
  await connect(it); await sees(page, '.goal', '37 of 40');
  await page.locator('summary', { hasText: 'Test' }).click(); await page.locator('.exercise').first().click();
  const top = () => page.locator('.sentence').evaluate(e => e.getBoundingClientRect().top), before = await top();
  await press('ano'); assert.equal(await top(), before); await press('Next');
  for (let i = 1; i < 4; i++) { await press('ano'); await press('Next'); assert.equal(await page.locator('dialog').count(), 0); }
  await sees(page, '#context h1', '4 of 4'); assert.equal(await line(page), '41/40');
  await press('Done'); await sees(page, 'dialog', /41 questions/);
});
