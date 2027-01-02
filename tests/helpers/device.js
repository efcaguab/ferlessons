// A phone with the app on it. The tests use it the way a person does: they tap, write, and read what is on the screen.
// Only this file and layout.test.js know what the screens are made of. When a screen changes, change it here and leave
// the other tests as they are.
import assert from 'node:assert/strict';
import { after } from 'node:test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname } from 'node:path';
import { ears } from './ears.js';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {
  throw new Error('This test needs Playwright. Run: npm install --no-save playwright && npx playwright install chromium');
}

// Puts the app online, on this computer only. `changed` has files that it gives instead of the real ones: { name: text }.
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.woff2': 'font/woff2',
};
export const changed = {};
const server = createServer(async (request, reply) => {
  const name = new URL(request.url, 'http://x').pathname.slice(1) || 'index.html';
  try {
    const body = changed[name] ?? await readFile(new URL(`../../${name}`, import.meta.url));
    reply.writeHead(200, { 'content-type': TYPES[extname(name)], 'cache-control': 'no-cache', 'last-modified': 'Fri, 01 Jan 2027 23:59:00 GMT' }).end(body);
  } catch { reply.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${server.address().port}/`, browser = await chromium.launch();
after(async () => { await browser.close(); server.close(); server.closeAllConnections(); });

// Reads until it is as expected, for things that take a moment. After some seconds it fails with the difference.
export async function eventually(read, expected, seconds = 5) {
  for (const end = Date.now() + 1000 * seconds; ;) {
    const actual = await read();
    try { return assert.deepEqual(actual, expected); } catch (e) { if (Date.now() > end) throw e; }
    await new Promise(next => setTimeout(next, 25));
  }
}

// Opens the app on a new phone, which is thrown away when the test `t` ends.
//   github    takes the place of api.github.com, see github.js. Without it there is no connection to GitHub
//   date      sets the clock, such as '2027-01-02T20:00'
//   before    runs on an empty page, before the app opens for the first time
// Other options go to Playwright. An error in the app makes the test fail.
export async function device(t, { github, date, before, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true, ...options }), errors = [];
  context.setDefaultTimeout(5000);
  context.on('weberror', e => errors.push(String(e.error())));
  t.after(async () => { await context.close(); assert.deepEqual(errors, [], 'errors in the app'); });
  await context.route('https://api.github.com/**', route => github ? github.handle(route) : route.abort());
  if (date) await context.clock.install({ time: new Date(date) });
  if (before) { const page = await context.newPage(); await page.goto(`${url}manifest.webmanifest`); await before(page); await page.close(); }
  await context.addInitScript(ears);
  // Whether the app stopped the last tap on its way: then it arrives at the first of these, but not at the second.
  await context.addInitScript(() => {
    addEventListener('click', () => { window.ignored = true; }, true);
    addEventListener('click', () => { window.ignored = false; });
  });
  return openTab(context);
}
async function openTab(context, before) {
  const page = await context.newPage();
  if (before) await page.addInitScript(before);
  await page.goto(url);
  return new Device(page);
}

// What the tests call the parts of the screens.
const PARTS = {
  title: 'h1', message: 'main:not([hidden]) > [role=status]', celebration: '.goal-met', sheet: '.sheet',
  // The first screen. `start` has the large buttons at the top, and `notice` says that the sync doesn’t work, like on the
  // Settings screen.
  start: '.start', notice: 'main:not([hidden]) .notice:not([hidden])', goal: '.goal', weekday: '.week li',
  lesson: '.lesson', lessonName: '.lesson h3', exercise: '.exercise', exerciseBelow: '.exercise.with',
  // What belongs to the exercise. A `chip` opens more of it over the page. `place` says where a question is from, and whether you have seen it before.
  context: '#context', task: '#context h2', place: '.place', example: '.example', chip: '.chip', player: '.player', playerAt: '.player > small',
  goalLine: '.goal-line small',
  // A question and its answer. `model` is the example answer. After an answer, what you gave is green (`right`) or red
  // (`wrong`), with a small `sign`, and `heard` says it to VoiceOver on a screen with several questions. After a miss, `rule`
  // has what the grammar says about it. There, the line that explains it is `marked`, and each `gender` has its colour.
  // In what you wrote, and in what is right, the `letters` that differ have a line below them.
  question: '.sentence', hint: '.hint', choice: '.choices button', number: '.number', box: '#question textarea',
  model: '.model', verdict: '#verdict',
  right: '.gap.right b, .choices .right, input.right', wrong: '.gap.wrong b, .choices .wrong, input.wrong', sign: '.sign', heard: '.only-heard',
  chosen: '.choices .chosen', rule: '.rule', marked: '.rule .this', gender: '.row b', letters: 'u', mine: '.mine',
  // Several questions on one screen. `row` is one of them. What you type or say has its result below it.
  row: '.rows li', result: '.result.shown', footer: '#practice footer',
  // The end.
  missed: '.missed', solution: '.missed .solution',
};

class Device {
  // `where` is the part of the screen that it looks at. Without it, that is all of it.
  constructor(page, where = page) { Object.assign(this, { page, where, context: page.context() }); }

  // ---------- What a person does ----------

  // The app ignores a second tap in the same place within a moment (screens/taps.js). Then tap again, as a person would.
  async tap(what) {
    await what.click();
    if (await this.page.evaluate(() => window.ignored).catch(() => false)) { await this.page.waitForTimeout(450); await what.click(); }
  }
  press = name => this.tap(this.button(name));
  unfold = title => this.tap(this.where.locator('summary', { hasText: title }));
  write = (text, box = 'Gap 1') => this.where.getByLabel(box).fill(text);
  key = name => this.page.keyboard.press(name);

  // Touches the same place twice, as in a double tap: 60 points from the left of something, or with -60 from the right.
  // Returns what is there by then. The app sees the times that are given here, so a busy computer makes no difference.
  async twice(what, from = 60) {
    const finger = await this.context.newCDPSession(this.page), { x, y, width, height } = await what.boundingBox();
    const place = { x: from < 0 ? x + width + from : x + from, y: y + height / 2 }, now = Date.now() / 1000;
    const touch = async timestamp => {
      await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', timestamp, touchPoints: [place] });
      await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', timestamp: timestamp + 0.02, touchPoints: [] });
    };
    await touch(now); await this.page.waitForTimeout(100);
    const there = await this.page.evaluate(({ x, y }) => document.elementFromPoint(x, y).closest('button')?.textContent, place);
    await touch(now + 0.12);
    return there;
  }

  // Connects with GitHub. The app goes back to the first screen when all files are on the phone.
  async connect() { await this.tryToConnect(); await this.button('Settings').waitFor(); }
  async tryToConnect({ repository = 'me/data', token = 'good' } = {}) {
    await this.press('Settings');
    await this.write(repository, 'Repository');
    await this.write(token, 'Token');
    await this.press('Connect');
  }
  // Syncs from the Settings screen, and goes back.
  async sync() {
    await this.press('Settings'); await this.press('Sync now');
    await this.page.getByText(/Last sync/).waitFor();
    await this.press('Back'); await this.button('Settings').waitFor();
  }

  // Goes to another app, and comes back.
  leave = () => this.#show(false);
  comeBack = () => this.#show(true);
  #show = visible => this.page.evaluate(visible => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: !visible });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: visible ? 'visible' : 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  }, visible);
  // Makes the clock of the phone go ahead.
  later = days => this.page.evaluate(days => { const now = Date.now; Date.now = () => now() + days * 864e5; }, days);
  // Limits how much the phone can keep, in bytes. Without a number there is room again.
  async room(bytes) {
    const browser = await this.context.newCDPSession(this.page), { origin } = new URL(this.page.url());
    await browser.send('Storage.overrideQuotaForOrigin', { origin, ...(bytes && { quotaSize: bytes }) });
  }
  // Keeps the database busy, as on a slow phone, until you call what this returns.
  async busy() {
    await this.page.evaluate(() => new Promise(done => {
      indexedDB.open('ferlessons').onsuccess = e => {
        const db = e.target.result, answers = db.transaction('answers', 'readwrite').objectStore('answers');
        window.busy = true;
        const goOn = () => { if (window.busy) answers.count().onsuccess = goOn; else db.close(); };
        goOn(); done();
      };
    }));
    return () => this.page.evaluate(() => { window.busy = false; });
  }
  reopen = () => this.page.reload();
  // Opens the app once more on this phone. `before` runs in the new page before the app does.
  newTab = before => openTab(this.context, before);

  // ---------- What a person sees ----------

  button = name => this.where.getByRole('button', { name, exact: typeof name === 'string' });
  part = name => this.where.locator(PARTS[name]);
  // Waits until a part of the screen says this, because the screen changes a moment after a tap.
  sees = (name, text) => this.where.locator(PARTS[name], { hasText: text }).first().waitFor();
  // Waits until a part of the screen isn’t there any more.
  gone = name => this.part(name).first().waitFor({ state: 'detached' });
  count = name => this.part(name).count();
  texts = name => this.part(name).allTextContents();
  verdict = () => this.page.locator('#verdict b').first().textContent();
  colour = () => this.page.locator('#verdict b').first().evaluate(e => getComputedStyle(e).color);
  // One of several questions on the screen, from 1. It has the same functions, such as row(2).press('yes').
  row = n => new Device(this.page, this.part('row').nth(n - 1));

  // ---------- What a person hears ----------

  // Everything so far, in order: 'notes' for a sound that the app makes, or the text in the file of a recording (see ears.js).
  // `silent` is for what you would also hear in the silent mode of an iPhone.
  async heard({ silent = false } = {}) {
    await this.page.waitForFunction(() => window.heard.every(({ what }) => what));
    return this.page.evaluate(silent => window.heard.filter(({ alone }) => alone || !silent).map(({ what }) => what).filter((what, i, all) => what !== 'notes' || all[i - 1] !== 'notes'), silent);
  }
  // The voice waits for the sound of a right answer, so this waits a little longer before it says what there was to hear.
  listen = async () => { await this.page.waitForTimeout(600); return this.heard(); };
  // The recordings that play now.
  playing = async () => { await this.heard(); return this.page.evaluate(() => [...window.playing.values()].map(({ what }) => what)); };
  // How fast the recording of the exercise plays, such as 0.8.
  speed = () => this.page.locator('.player audio').evaluate(e => e.playbackRate);
  // How many waves the app has made for its own sounds. Each note is three of them.
  waves = () => this.page.evaluate(() => window.heard.filter(({ what }) => what === 'notes').length);
}
