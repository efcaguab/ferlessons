// Uses the whole app in a browser with the size of a phone, with the sample course and a pretend GitHub.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {
  throw new Error('This test needs Playwright. Run: npm install --no-save playwright && npx playwright install chromium');
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (request, reply) => {
  const name = new URL(request.url, 'http://x').pathname.slice(1) || 'index.html';
  try { const body = await readFile(new URL(`../${name}`, import.meta.url)); reply.writeHead(200, { 'content-type': TYPES[extname(name)] }).end(body); } catch { reply.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch();
after(async () => { await browser.close(); server.close(); server.closeAllConnections(); });

// A repository in memory: path → text.
function github(files, { isPrivate = true } = {}) {
  const sha = text => createHash('sha1').update(text).digest('hex'), log = [];
  const answer = (path, method, body) => {
    log.push(`${method} ${path}`);
    if (path === '') return { private: isPrivate, default_branch: 'main' };
    if (path.startsWith('git/trees/')) return { tree: [...files].map(([p, text]) => ({ path: p, type: 'blob', sha: sha(text), size: text.length })) };
    if (path.startsWith('git/blobs/')) return [...files.values()].find(text => sha(text) === path.slice(10));
    const file = path.replace('contents/', ''), old = files.get(file);
    if ((old && sha(old)) !== body.sha) return null;
    files.set(file, Buffer.from(body.content, 'base64').toString());
    return { content: { sha: sha(files.get(file)) } };
  };
  return { files, log, route: route => {
    const r = route.request(), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (r.headers().authorization !== 'Bearer good') return route.fulfill({ status: 401, headers, body: '{}' });
    const result = answer(new URL(r.url()).pathname.replace(/^\/repos\/[^/]+\/[^/]+\/?/, ''), r.method(), r.postDataJSON());
    return route.fulfill(result === null ? { status: 409, headers, body: '{}' } : { status: 200, headers, body: typeof result === 'string' ? result : JSON.stringify(result) });
  } };
}

async function phone(t, hub) {
  const context = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(e.message));
  await context.route('https://api.github.com/**', hub ? hub.route : route => route.abort());
  await page.goto(url);
  t.after(async () => { await context.close(); assert.deepEqual(errors, []); });
  const press = name => page.getByRole('button', { name, exact: typeof name === 'string' }).click();
  return { page, context, press, verdict: () => page.locator('#verdict b').first().textContent() };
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
  await press('Next'); await press('Show an answer'); await sees(page, '#question', /no key/); await press('Done');
  await sees(page, '#context h1', '5 of 7');
  await press('Done');
  await sees(page, '.start', /All done for today/);
});

test('an answer that is fine but not in the key can count as right', async t => {
  const { page, press, verdict } = await phone(t);
  await press(/^Write the verb/);
  await page.getByLabel('Gap 1').fill('my jsme'); await press('Check'); assert.equal(await verdict(), 'Not yet');
  await press('Count as right');
  await sees(page, '.sentence', /Vlak/);
});

test('you can stop anywhere, and go on after closing the app, also without a connection', async t => {
  const { page, context, press } = await phone(t);
  await press(/^Start/); await press('red');
  await press('Next'); await sees(page, '.sentence', 'zelený');  // the answer is saved by then
  await page.evaluate(async () => { await navigator.serviceWorker.ready; while (!navigator.serviceWorker.controller) await new Promise(r => setTimeout(r, 20)); });
  await context.setOffline(true);
  await page.reload();
  await press(/^Continue/);
  await sees(page, '.sentence', 'zelený');
});

test('your own questions are there without being in the list of lessons', async t => {
  const own = JSON.stringify({ format: 1, id: 'own', title: 'Mine', sections: [{ title: 'Accusative', exercises: [{ id: 'a', source: 'Own', kind: 'pick', task: 'Choose mine', options: ['ano'], items: [{ id: '1', q: 'Moje', a: ['ano'] }] }] }] });
  const it = await phone(t, github(new Map([...repository(), ['courses/c/own/lesson.json', own]])));
  await connect(it);
  await it.page.locator('summary', { hasText: 'Mine' }).click(); await it.page.locator('summary', { hasText: 'Accusative' }).click();
  await it.press(/^Choose mine/); await it.press('ano'); await it.press('Next'); await it.press('Done');
  await sees(it.page, '.lesson h3', /Mine.*1\/1/);
});

test('lessons added around yours, a corrected one and a broken one change nothing in your progress', async t => {
  const make = (id, title, items, more = {}) => JSON.stringify({ format: 1, id, title, sections: [{ title: 'S', exercises: [{ id: 'e', source: 'p. 1', kind: 'pick', task: `Task ${title}`, options: ['ano', 'ne'], items }] }], ...more });
  const item = (id, q) => ({ id, q, a: ['ano'] }), hub = github(repository()), it = await phone(t, hub);
  await connect(it);
  await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  hub.files.set('courses/c/course.json', JSON.stringify({ format: 1, id: 'c', title: 'My course', language: 'cs', lessons: ['l0', 'l1', 'l2', 'l3', 'l4'].map(id => ({ id, file: `${id}/lesson.json` })) }));
  hub.files.set('courses/c/l0/lesson.json', make('l0', 'Earlier', [item('1', 'Nula')]));
  hub.files.set('courses/c/l1/lesson.json', make('l1', 'First', [item('0', 'New one'), item('1', 'Jedna, corrected'), item('2', 'Dva')]));
  hub.files.set('courses/c/l2/lesson.json', '{ broken');
  hub.files.set('courses/c/l3/lesson.json', make('l3', 'Future', [item('1', 'Tři')], { format: 2 }));  // and l4 isn't there at all
  await it.press('Settings'); await it.press('Sync now'); await it.page.getByText(/Last sync/).waitFor(); await it.press('Back');
  await sees(it.page, '.lesson h3', /First.*1\/3/); await sees(it.page, '.lesson h3', /Earlier.*0\/1/);
  await sees(it.page, '[role=status]', /l2/); await sees(it.page, '[role=status]', /l3/);
  assert.equal(await it.page.locator('.lesson').count(), 2);
  await it.press(/^Continue/); await sees(it.page, '.sentence', 'New one'); await it.press('Stop');
  await it.page.locator('summary', { hasText: 'Earlier' }).click(); await it.press('Mix this lesson'); await sees(it.page, '.sentence', 'Nula');
});

test('a mix goes through all new questions', async t => {
  const it = await phone(t, github(repository()));
  await connect(it);
  await it.press(/^Mix/);
  for (let i = 0; i < 2; i++) { const q = await it.page.locator('.sentence').textContent(); await it.press(q === 'Jedna' ? 'ano' : 'ne'); await it.press('Next'); }
  await sees(it.page, '#context h1', '2 of 2');
});

const course = JSON.stringify({ format: 1, id: 'c', title: 'My course', language: 'cs', lessons: [{ id: 'l1', file: 'l1/lesson.json' }] });
const lesson = JSON.stringify({ format: 1, id: 'l1', title: 'First', sections: [{ title: 'S', exercises: [{ id: 'e', source: 'p. 1', kind: 'pick', task: 'Choose', options: ['ano', 'ne'], audio: 'a.mp3', items: [{ id: '1', q: 'Jedna', a: ['ano'] }, { id: '2', q: 'Dva', a: ['ne'] }] }] }] });
const repository = () => new Map([['courses/c/course.json', course], ['courses/c/l1/lesson.json', lesson], ['courses/c/l1/a.mp3', 'x'], ['README.md', 'hello']]);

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
