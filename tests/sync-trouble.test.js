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
  await it.connect();
  hub.fail = () => limited({ 'retry-after': '3000' });
  await it.press('Settings'); await it.press('Sync now'); await it.page.getByText(/Too many requests/).waitFor();
  hub.fail = () => 0;
  await it.press('Disconnect'); await it.button('Connect').waitFor(); await it.press('Back'); await it.connect();
  assert.equal(await it.count('notice'), 0);
});

// A phone with an answer that isn't on GitHub yet, and a new recording that it doesn't have. Before the connection comes
// back, `more` can change something on GitHub. `room` is how much fits on the phone, in bytes.
async function behind(t, sound, { more, room } = {}) {
  const hub = githubWith(), it = await device(t, { github: hub });
  if (room) await it.room(room);
  await it.connect();
  hub.online = false; await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop'); await it.sees('lessonName', /1\/2/);
  hub.files.set('courses/c/l1/new.mp3', sound); more?.(hub);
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
  await it.sees('notice', /can’t write.*1 answer only on this device/);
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
  await it.press(/^Start/); await it.sees('context', /sound isn’t on this device yet/);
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
  await it.press(/^Start/); await it.playSound(); assert.deepEqual(await it.playing(), ['the sound']);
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
  await it.tryToConnect(); await it.page.getByText('Getting 1 files…').waitFor();
  go(); await it.button('Settings').waitFor();
});
