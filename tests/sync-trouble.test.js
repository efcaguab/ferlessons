// The sync when something is in the way: GitHub's limit, no room, a token that can't write, files that don't come.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device, eventually } from './helpers/device.js';
import { shaOf } from './helpers/github.js';
import { answersOf, githubWith, ONE } from './helpers/lessons.js';

const limited = headers => ({ status: 403, body: '{ "message": "API rate limit exceeded" }', headers });

test('at GitHub’s limit the app asks nothing until GitHub says so, and then goes on by itself', async t => {
  const now = new Date('2027-01-02T12:00:00Z'), then = +now + 30000, minutes = n => String(then / 1000 + n * 60);  // `then` is when it happens
  const cases = [
    // what GitHub says, and after how many minutes it takes requests again
    [limited({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': minutes(40) }), 40],
    [{ status: 429, headers: { 'retry-after': '600' } }, 10],
    [limited({ 'retry-after': '1' }), 1],  // a minute at least
    [limited({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': minutes(60 * 24 * 365) }), 60],  // the clock of the phone is a year behind
    [limited({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': minutes(-600) }), 1],  // or ten hours ahead
    [limited({ 'x-ratelimit-remaining': '4000', 'x-ratelimit-reset': minutes(40) }), 5],  // another limit, without a time
  ];
  for (const [failure, wait] of cases) {
    const hub = githubWith(), it = await device(t, { github: hub, date: now });
    await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next');
    await it.page.clock.pauseAt(new Date(then));
    hub.fail = () => failure;
    await it.press('Stop'); await it.press('Settings'); await it.page.getByText(/Too many requests/).waitFor(); await it.press('Back');
    hub.fail = () => 0; hub.log.length = 0;
    await it.page.clock.runFor((wait - 0.9) * 60000); await it.comeBack(); await it.leave(); await it.comeBack();
    await it.page.waitForTimeout(100);
    assert.equal(hub.log.length, 0, `nothing before ${wait} minutes`);
    await it.page.clock.runFor(0.95 * 60000);  // some seconds past it, because after half a minute the app gives up on a request
    await eventually(() => hub.answers().length, 1);
  }
});

test('a new token works at once, also while the app waits for GitHub', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press('Settings');
  const connectAgain = async () => { await it.disconnect(); await it.press('Back'); await it.connect(); };
  for (const change of [() => it.useToken('good'), connectAgain]) {
    hub.fail = () => limited({ 'retry-after': '3000' });
    await it.press('Sync now'); await it.sees('notice', 'Too many requests');
    hub.fail = () => 0;
    await change(); await it.gone('notice');
  }
});

// A phone with an answer that isn't on GitHub yet, and a new recording that it doesn't have. Before the connection comes
// back, `more` can change something on GitHub. `room` is how much fits on the phone, in bytes.
async function behind(t, sound, { more, room } = {}) {
  const hub = githubWith(), it = await device(t, { github: hub });
  if (room) await it.room(room);
  await it.connect();
  hub.online = false; await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop'); await it.sees('lessonName', /1\/2/);
  hub.files.set('courses/c/l1/new.mp3', sound); await more?.(hub, it);
  hub.log.length = 0; hub.online = true;
  await it.comeBack();
  return { hub, it };
}

test('answers go to GitHub before the sound comes in, so they are safe when that fails', async t => {
  const { hub, it } = await behind(t, 'a new sound', { more: hub => { hub.fail = path => path === `git/blobs/${shaOf('a new sound')}` ? 500 : 0; } });
  await it.sees('notice', /GitHub error 500/);
  assert.equal(hub.answers().length, 1);
});

test('answers are safe on GitHub when the new sound doesn’t fit on the phone', async t => {
  const long = Array.from({ length: 60000 }, () => Math.random().toString(36).slice(2, 10)).join('');  // the database makes a text that repeats itself small
  const { hub, it } = await behind(t, long, { room: 200000 });
  await it.sees('notice', /no room left/);
  assert.equal(hub.answers().length, 1);
});

test('with a token that can’t write, the lessons and the sound still come in', async t => {
  const refused = { status: 403, body: '{ "message": "Resource not accessible by personal access token" }' };
  const { hub, it } = await behind(t, 'a new sound', { more: hub => { hub.fail = (path, method) => method === 'PUT' ? refused : 0; } });
  await it.sees('notice', /can’t write.*1 answer is only on this device/);
  assert.equal(hub.asked(`git/blobs/${shaOf('a new sound')}`), 1);
});

test('an answer that you give while files come in goes to GitHub soon after, without another tap', async t => {
  const hub = githubWith(), it = await device(t, { github: hub, date: '2027-01-02T12:00' });
  await it.connect();
  const go = hub.hold('a new sound');
  hub.files.set('courses/c/l1/new.mp3', 'a new sound'); await it.comeBack();
  await eventually(() => hub.asked(`git/blobs/${shaOf('a new sound')}`), 1);
  await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.sees('question', 'Dva');
  await it.page.clock.runFor(20000);  // the usual moment to send it passes
  assert.equal(hub.answers().length, 0);
  go(); await it.page.waitForTimeout(300); await it.page.clock.runFor(16000);
  await eventually(() => hub.answers().length, 1);
});

test('what is gone from the repository makes room, also when something new doesn’t come in', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect();
  hub.files.delete('courses/c/l1/a.mp3'); hub.files.set('courses/c/l1/new.mp3', 'a new sound');
  hub.fail = path => path === `git/blobs/${shaOf('a new sound')}` ? 500 : 0;
  await it.comeBack(); await it.sees('notice', /GitHub error 500/);
  await it.press(/^Start/); await it.sees('context', /recording isn’t on this device yet/);
});

test('what another device saves at the same moment comes in with the next sync', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next');
  const other = answersOf('other', [{ q: 'c/l1/e/2', t: Date.now(), r: 'right' }]);
  hub.fail = (path, method) => { if (method === 'PUT') for (const [path, text] of Object.entries(other)) hub.files.set(path, text); return 0; };
  await it.press('Stop'); await eventually(() => hub.answers().length, 2);
  await it.sync(); await it.sees('lessonName', /2\/2/);
});

test('when the list of files is cut off, nothing is removed from the phone', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect();
  hub.files.set('courses/c/l1/new.mp3', 'a new sound'); hub.cut = 2;  // the list has no sound any more
  await it.sync();
  await it.press(/^Start/); await it.press('Play'); assert.deepEqual(await it.playing(), ['the sound']);
});

test('after a failure the app asks for no more files', async t => {
  const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`courses/c/l1/v${i}.mp3`, `voice ${i}`]));
  const hub = githubWith(ONE, many), it = await device(t, { github: hub });
  hub.fail = path => path === `git/blobs/${shaOf('voice 0')}` ? 500 : 0;
  await it.connect(); await it.sees('notice', /GitHub error 500/);
  assert(hub.asked('git/blobs/') < 30, `${hub.asked('git/blobs/')} requests`);
});

test('the Settings screen counts down the files that are still to come', async t => {
  const hub = githubWith(ONE, { 'courses/c/l1/b.mp3': 'another sound' }), it = await device(t, { github: hub });
  const go = hub.hold('another sound');
  await it.tryToConnect(); await it.page.getByText('Getting 1 file…').waitFor();
  go(); await it.button('Settings').waitFor();
});

test('when the phone stops the app while the sound comes in, the rest comes when you open it again', async t => {
  const hub = githubWith(), first = await device(t, { github: hub }), go = hub.hold('the sound'), sound = `git/blobs/${shaOf('the sound')}`;
  await first.tryToConnect(); await eventually(() => hub.asked(sound), 1);
  const it = await first.stopAndOpen(); go();
  await it.sees('lessonName', 'First'); await eventually(() => hub.asked(sound), 2);
  await it.press(/^Start/); await it.press('Play'); assert.deepEqual(await it.playing(), ['the sound']);
});

test('the same when the phone had cleared the database before', async t => {
  const hub = githubWith(), first = await device(t, { github: hub }), sound = `git/blobs/${shaOf('the sound')}`;
  await first.connect();
  await first.page.evaluate(() => new Promise(done => { indexedDB.open('ferlessons').onsuccess = e => { const t = e.target.result.transaction(['files', 'shas'], 'readwrite'); t.objectStore('files').clear(); t.objectStore('shas').clear(); t.oncomplete = done; }; }));
  const go = hub.hold('the sound'), asked = hub.asked(sound);
  await first.reopen(); await eventually(() => hub.asked(sound), asked + 1);
  const it = await first.stopAndOpen(); go();
  await eventually(() => hub.asked(sound), asked + 2);
  await it.press(/^Start/); await it.press('Play'); assert.deepEqual(await it.playing(), ['the sound']);
});

test('a wait of more than an hour is not believed, because then the clock was changed', async t => {
  const { hub } = await behind(t, 'a new sound', { more: (hub, it) => it.page.evaluate(() => localStorage.setItem('ferlessons-sync-until', Date.now() + 2 * 3600000)) });
  await eventually(() => hub.answers().length, 1);
});

test('after a repair on GitHub, the next answers still go there', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop'); await eventually(() => hub.answers().length, 1);
  const path = [...hub.files.keys()].find(path => path.startsWith('progress/'));
  hub.files.set(path, JSON.stringify({ format: 1, device: 'mine', answers: [...hub.answers(), { q: 'c/l1/other/1', t: 5, r: 'right' }] }));
  await it.sync(); await it.press(/^Continue/); await it.press('ne'); await it.press('Next'); await it.press('Done');
  await eventually(() => hub.answers().length, 3);
});

test('opening the app again doesn’t end the wait for GitHub', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect();
  hub.fail = () => limited({ 'retry-after': '600' });
  await it.press('Settings'); await it.press('Sync now'); await it.page.getByText(/Too many requests/).waitFor();
  hub.fail = () => 0; hub.log.length = 0;
  await it.reopen(); await it.sees('lessonName', 'First'); await it.press('Settings'); await it.press('Sync now');
  await it.page.getByText(/Too many requests/).waitFor(); assert.equal(hub.log.length, 0);
});

test('when GitHub takes no more answers for a while, the app asks for no sound either', async t => {
  const { hub, it } = await behind(t, 'a new sound', { more: hub => { hub.fail = (path, method) => method === 'PUT' ? limited({ 'retry-after': '600' }) : 0; } });
  await it.press('Settings'); await it.page.getByText(/Too many requests/).waitFor();
  assert.equal(hub.asked(`git/blobs/${shaOf('a new sound')}`), 0);
});

test('a token that can’t write is named, also when the connection is lost after that', async t => {
  const { it } = await behind(t, 'a new sound', { more: hub => { hub.fail = (path, method) => { if (method !== 'PUT') return 0; hub.online = false; return 403; }; } });
  await it.sees('notice', /can’t write/);
});

test('answers go to GitHub also when the list of packs or a new lesson doesn’t come', async t => {
  const voices = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`courses/c/l1/v${i}.mp3`, `voice ${i}`]));
  for (const path of ['packs/c/l1/index.json', 'courses/c/l1/lesson.json']) {
    const { hub, it } = await behind(t, 'a new sound', { more: hub => {
      for (const [path, text] of Object.entries(voices)) hub.files.set(path, text);
      hub.files.set('courses/c/l1/lesson.json', hub.files.get('courses/c/l1/lesson.json') + ' '); hub.pack();
      const broken = `git/blobs/${shaOf(hub.files.get(path))}`;
      hub.fail = path => path === broken ? 500 : 0;
    } });
    await it.sees('notice', /GitHub error 500/); assert.equal(hub.answers().length, 1);
  }
});

test('a phone without any room still sends each new answer, and loses none that are on GitHub', async t => {
  const hub = githubWith(), it = await device(t, { github: hub }), mine = () => hub.answers().map(({ q }) => q);
  await it.connect(); await it.press(/^Start/);
  await it.page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await it.press('ano'); await it.press('Next'); await it.sees('question', 'Dva'); await it.leave(); await eventually(() => mine().length, 1); await it.comeBack();
  for (let i = 0; i < 9; i++) for (const [path, text] of Object.entries(answersOf(`${i}`, []))) hub.files.set(path, text);
  await it.press('ne'); await it.press('Next'); await it.press('Done');
  await eventually(() => mine().sort(), ['c/l1/e/1', 'c/l1/e/2']);
});

test('a full phone doesn’t download the same sound again and again', async t => {
  const long = Array.from({ length: 60000 }, () => Math.random().toString(36).slice(2, 10)).join('');
  const { hub, it } = await behind(t, long, { room: 200000 });
  await it.sees('notice', /no room left/);
  const asked = () => hub.asked(`git/blobs/${shaOf(long)}`), before = asked();
  await it.press(/^Continue/); await it.press('ne'); await it.press('Next'); await it.press('Done'); await eventually(() => hub.answers().length, 2);
  await it.sees('notice', /no room left/); assert.equal(asked(), before, 'not by itself');
  await it.press('Settings'); await it.press('Sync now'); await eventually(asked, before + 1);
});

test('after you made room and connected again, the sound comes in', async t => {
  const long = Array.from({ length: 60000 }, () => Math.random().toString(36).slice(2, 10)).join('');
  const { hub, it } = await behind(t, long, { room: 200000 });
  await it.sees('notice', /no room left/);
  hub.files.set('courses/c/l1/new.mp3', 'a short sound');  // now it fits
  await it.press('Settings'); await it.disconnect(); await it.press('Back'); await it.connect();
  assert.equal(hub.asked(`git/blobs/${shaOf('a short sound')}`), 1); assert.equal(await it.count('notice'), 0);
});
