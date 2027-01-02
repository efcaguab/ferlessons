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
  if (date) {
    // This clock also gives taps its own times, and then a double tap on a slow computer looks like two taps. So put the real ones back.
    await context.addInitScript(() => {
      window.real = { timeStamp: Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp'), now: performance.now.bind(performance) };
    });
    await context.clock.install({ time: new Date(date) });
    await context.addInitScript(() => { Object.defineProperty(Event.prototype, 'timeStamp', window.real.timeStamp); performance.now = window.real.now; });
  }
  if (before) { const page = await context.newPage(); await page.goto(`${url}manifest.webmanifest`); await before(page); await page.close(); }
  await context.addInitScript(ears);
  // No screen may ever show something like “undefined”, which is how a mistake in the code looks.
  await context.addInitScript(() => {
    new MutationObserver(() => {
      const [odd] = document.body?.textContent.match(/undefined|null|NaN|true|false|\[object/) ?? [];
      if (odd) setTimeout(() => { throw new Error(`“${odd}” is on the screen`); });
    }).observe(document, { childList: true, characterData: true, subtree: true });
  });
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
  start: '.start', notice: 'main:not([hidden]) .notice:not([hidden])', goal: '.goal', goalBar: '.goal progress', weekday: '.week li',
  course: '#home h2', lesson: '.lesson', lessonName: '.lesson h3', lessonPart: '.lesson details:not(.fold) > summary',
  exercise: '.exercise', exerciseBelow: '.exercise.with',
  // What belongs to the exercise. A `chip` opens more of it over the page. `place` says where a question is from, and
  // whether you have seen it before.
  context: '#context', task: '#context h2', place: '.place', example: '.example', chip: '.chip', player: '.player', playerAt: '.player > small',
  goalLine: '.goal-line small', goalLineBar: '.goal-line progress',
  // A question and its answer. `model` is the example answer. After an answer, what you gave is green (`right`) or red
  // (`wrong`), with a small `sign`, and `heard` says it to VoiceOver on a screen with several questions. After a miss, `rule`
  // has what the grammar says about it. There, the line that explains it is `marked`, and each `gender` has its colour.
  // In what you wrote, and in what is right, the `letters` that differ have a line below them.
  question: '.sentence', hint: '.hint', choice: '.choices button', gap: '.gap', nextGap: '.gap.next', number: '.number', box: '#question textarea',
  model: '.model', verdict: '#verdict',
  right: '.gap.right b, .choices .right, input.right', wrong: '.gap.wrong b, .choices .wrong, input.wrong', sign: '.sign', heard: '.only-heard',
  chosen: '.choices .chosen', rule: '.rule', marked: '.rule .this', gender: '.row b', letters: 'u', mine: '.mine',
  // Several questions on one screen. `row` is one of them. What you type or say has its result below it. `goOn` is the
  // button at the bottom, once it stands out.
  row: '.rows li', result: '.result.shown', footer: '#practice footer', goOn: '#practice footer .main',
  // The end.
  missed: '.missed', solution: '.missed .solution',
};

const oneLine = text => text.replace(/\s+/g, ' ').trim();
// The first screen can be drawn again at any moment, such as after a sync, and what was there can’t be read any more then.
// `read` gives false when that happens, so try again.
async function untilThere(read) { for (;;) { const found = await read(); if (found) return found; } }

class Device {
  // `where` is the part of the screen that it looks at. Without it, that is all of it.
  constructor(page, where = page) { Object.assign(this, { page, where, context: page.context() }); }

  // ---------- What a person does ----------

  // The app ignores a tap that comes too soon after another one (screens/taps.js). Then this taps again, as a person would:
  // after half a second, and if need be after a second more.
  async tap(what) {
    await what.click();
    for (const wait of [450, 1050, 1050]) {
      if (!await this.page.evaluate(() => window.ignored).catch(() => false)) return;
      await this.page.waitForTimeout(wait);
      await what.click();
    }
  }
  press = name => this.tap(this.button(name));
  unfold = title => this.tap(this.where.locator('summary', { hasText: title }));
  write = (text, box = 'Gap 1') => this.where.getByLabel(box).fill(text);
  key = name => this.page.keyboard.press(name);

  // Touches a place on the screen, whatever is there. The app sees the time that is given here, in seconds.
  async touch(place, timestamp = Date.now() / 1000) {
    const finger = await this.context.newCDPSession(this.page);
    await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', timestamp, touchPoints: [place] });
    await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', timestamp: timestamp + 0.02, touchPoints: [] });
  }
  // The place of something: 60 points from its left side, or with -60 from its right side. And which button is in a place.
  async placeOf(what, from = 60) { const { x, y, width, height } = await what.boundingBox(); return { x: from < 0 ? x + width + from : x + from, y: y + height / 2 }; }
  buttonAt = place => this.page.evaluate(({ x, y }) => document.elementFromPoint(x, y).closest('button')?.textContent, place);
  // Touches the same place twice, as in a double tap. Returns the button that is there by then. A busy computer makes no
  // difference, because it gives the times itself.
  async twice(what, from) {
    const place = await this.placeOf(what, from), now = Date.now() / 1000;
    await this.touch(place, now); await this.page.waitForTimeout(100);
    const there = await this.buttonAt(place);
    await this.touch(place, now + 0.12); await this.page.waitForTimeout(50);  // until the app knows about it
    return there;
  }

  // Taps anywhere on the screen, or writes one of `words` there. It stays away from the settings, and rarely stops. Returns
  // what it was.
  tapAnything = (random, words) => this.page.evaluate(async ([where, word, stop]) => {
    const screen = document.querySelector('dialog') ?? document.querySelector('main:not([hidden])'), not = ['Settings', ...(stop ? [] : ['Stop'])];
    const all = [...screen.querySelectorAll('button:enabled, summary, input:enabled, textarea')]
      .filter(e => e.checkVisibility({ visibilityProperty: true }) && !e.closest('[inert]') && !not.includes(e.ariaLabel));
    const one = all[Math.floor(where * all.length)];
    if (one?.matches('input, textarea')) one.value = word; else one?.click();
    await new Promise(next => setTimeout(next, 10));
    return one && (one.ariaLabel ?? one.textContent);
  }, [random(), words[Math.floor(random() * words.length)], random() < 0.1]);
  // Stops, if you are not on the first screen yet, or on your way to it.
  async goHome() {
    if (await this.count('celebration')) await this.part('celebration').locator('button').first().click();
    const isHome = () => this.button('Settings').isVisible();
    await eventually(async () => await isHome() || this.button('Stop').click({ timeout: 250 }).then(isHome, isHome), true);
  }

  // Connects with GitHub. The app goes back to the first screen when all files are on the phone.
  async connect() { await this.tryToConnect(); await this.button('Settings').waitFor(); }
  async tryToConnect({ repository = 'me/data', token = 'good' } = {}) {
    await this.press('Settings');
    await this.write(repository, 'Repository');
    await this.write(token, 'Token');
    await this.press('Connect');
  }
  // These two start on the Settings screen, and stay there.
  async useToken(token) { await this.unfold('Use a new token'); await this.write(token, 'New token'); await this.press('Use this token'); }
  async disconnect() { await this.press('Disconnect this device'); await this.press('Disconnect'); await this.button('Connect').waitFor(); }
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
  // Waits until the phone has its own copy of the app, for when there is no connection. It never gets one while VERSION in
  // sw.js is wrong.
  installed = () => eventually(() => this.page.evaluate(() => Boolean(navigator.serviceWorker.controller)), true);
  // Leaves so much room on the phone, in bytes, besides what is there already. Without a number there is plenty again.
  async room(bytes) {
    const browser = await this.context.newCDPSession(this.page), { origin } = new URL(this.page.url());
    const { usage } = await this.page.evaluate(() => navigator.storage.estimate());
    await browser.send('Storage.overrideQuotaForOrigin', { origin, ...(bytes && { quotaSize: usage + bytes }) });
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
  // Stops the app at once, as a phone does when it needs the memory: nothing in it goes on. Opens it again, as another page.
  async stopAndOpen() {
    const browser = await this.context.newCDPSession(this.page), stopped = this.page.waitForEvent('crash');
    browser.send('Page.crash').catch(() => {});
    await stopped;
    return this.newTab();
  }
  // Opens the app once more on this phone. `before` runs in the new page before the app does.
  newTab = before => openTab(this.context, before);

  // ---------- What a person sees ----------

  button = name => this.where.getByRole('button', { name, exact: typeof name === 'string' });
  part = name => this.where.locator(PARTS[name]);
  // Waits until you can read this in a part of the screen, because the screen changes a moment after a tap. Something that is
  // folded away, or hidden in another way, can’t be read. When it never comes, the test fails with what was there instead.
  sees = (name, text) => eventually(async () => {
    const all = await this.part(name).evaluateAll(all => all.filter(e => e.checkVisibility()).map(e => e.innerText)).catch(() => []);
    const lines = all.map(oneLine);
    return lines.some(line => typeof text === 'string' ? line.includes(text) : text.test(line)) || lines;
  }, true);
  // Waits until a part of the screen isn’t there any more.
  gone = name => this.part(name).first().waitFor({ state: 'detached' });
  count = name => this.part(name).count();
  // What you can read in a part of the screen, on one line. What is there but hidden is left out. `texts` does this for all
  // parts with this name.
  async read(name) {
    const [text] = await untilThere(() => this.part(name).first().evaluate(e =>
      e.isConnected && [e.checkVisibility() ? e.innerText : `(hidden) ${e.textContent}`]));
    return oneLine(text);
  }
  texts = async name => (await untilThere(() => this.part(name).evaluateAll(all =>
    all.every(e => e.isConnected) && all.filter(e => e.checkVisibility()).map(e => e.innerText)))).map(oneLine);
  // How much of a bar is filled, from 0 to 1.
  filled = name => this.part(name).evaluate(bar => bar.position);
  // The little drawing in front of a result, and all that a part of the screen is made of. They are only good to compare
  // with another one.
  mark = () => this.where.locator('.mark path').getAttribute('d');
  look = name => this.part(name).first().evaluate(e => e.outerHTML);
  // The days of the week on the first screen, as someone hears them who can’t see them, with a ✓ for a tick and “today” for
  // the one that stands out.
  week = () => untilThere(() => this.part('weekday').evaluateAll(all => all.every(e => e.isConnected) && all.map(day => {
    const tick = day.querySelector('svg') ? '✓ ' : '', bold = getComputedStyle(day.querySelector('small')).fontWeight > 500;
    return `${tick}${day.querySelector('[aria-label]').ariaLabel}${bold ? ' (today)' : ''}`;
  })));
  // The day of the week that is marked because you look at it, if any.
  dayLookedAt = () => this.page.locator('.week [aria-pressed=true]').evaluateAll(all => all.map(e => e.ariaLabel).join());
  // What a key press goes to, such as “Monday: goal met, 41 questions”.
  inFocus = () => this.page.evaluate(() => document.activeElement.ariaLabel);
  // Whether the phone shows its keyboard, because you are in something to write in. The browser needs a moment to leave a
  // field that was switched off.
  keyboardIsUp = () => this.page.evaluate(() => new Promise(done => {
    requestAnimationFrame(() => setTimeout(() => done(document.activeElement.matches('input, textarea'))));
  }));
  // What it then has on its Enter key, such as 'next'.
  enterKey = () => this.page.evaluate(() => document.activeElement.enterKeyHint);
  // Whether it keeps its hands off all that you write on this screen: no corrections, no capitals, no red lines.
  leavesTypingAlone = () => this.page.locator('#practice').locator('input, textarea').evaluateAll(all => all.length > 0 && all.every(e =>
    ['autocorrect', 'autocapitalize', 'autocomplete'].every(name => e.getAttribute(name) === 'off') && !e.spellcheck));
  verdict = () => this.page.locator('#verdict b').first().textContent();
  // The colour of the verdict: 'green', 'red' or 'none', which is black, white or grey.
  colour = () => this.page.locator('#verdict b').first().evaluate(e => {
    const [red, green, blue] = getComputedStyle(e).color.match(/\d+/g).map(Number);
    return Math.max(red, green, blue) - Math.min(red, green, blue) < 10 ? 'none' : green > red ? 'green' : 'red';
  });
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
