// Lessons come from GitHub, and answers go there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device, eventually } from './helpers/device.js';
import { shaOf } from './helpers/github.js';
import { answersOf, githubWith, ONE } from './helpers/lessons.js';

test('lessons come from GitHub, answers go there, and another device goes on from them', async t => {
  const hub = githubWith(), progress = () => [...hub.files].filter(([path]) => path.startsWith('progress/'));
  const saved = () => progress().map(([, text]) => JSON.parse(text).answers.map(({ q, r }) => `${q} ${r}`));
  const first = await device(t, { github: hub });
  await first.connect();
  await first.press(/^Start/); await first.press('ano'); await first.press('Next'); await first.press('Stop'); await first.sync();
  assert.deepEqual(saved(), [['c/l1/e/1 right']]);
  assert.equal(hub.asked(shaOf('hello')), 0, 'the README isn’t a part of the lessons');

  const second = await device(t, { github: hub });
  await second.connect();
  await second.press(/^Continue/); await second.sees('question', 'Dva');
  await second.press('ne'); await second.press('Next'); await second.press('Done'); await second.sync();
  assert.deepEqual(saved(), [['c/l1/e/1 right'], ['c/l1/e/2 right']], 'each device has its own file');
});

test('a wrong token and a public repository are refused', async t => {
  const wrong = await device(t, { github: githubWith() });
  await wrong.tryToConnect('bad');
  await wrong.page.getByText(/didn’t accept the token/).waitFor();
  const open = githubWith();
  open.isPrivate = false;
  const other = await device(t, { github: open });
  await other.tryToConnect();
  await other.page.getByText(/repository is public/).waitFor();
});

test('a first sync that stops half way keeps the connection, and goes on later', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  hub.fail = path => path === `git/blobs/${shaOf('the sound')}` ? 500 : 0;
  await it.connect();
  await it.sees('notice', /GitHub error 500/); await it.sees('lessonName', /First/);
  await it.press(/^Start/); await it.sees('context', /sound isn’t on this device yet/); await it.press('Stop');
  hub.fail = () => 0;
  await it.reopen(); await it.gone('notice');
  await it.press(/^Start/); await it.playSound(); assert.deepEqual(await it.playing(), ['the sound']);
});

test('lessons come in before the sound, also when the sound is smaller', async t => {
  const hub = githubWith(), it = await device(t, { github: hub }), at = path => hub.log.indexOf(`GET git/blobs/${shaOf(hub.files.get(path))}`);
  await it.connect();
  assert(at('courses/c/l1/v.mp3') > at('courses/c/l1/lesson.json') && at('courses/c/l1/lesson.json') >= 0);
});

test('a token that stops working shows on the first screen, with what is not saved on GitHub', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/);
  hub.fail = () => 401;
  await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await it.sees('notice', /didn’t accept the token.*1 answer only on this device/); assert.equal(hub.answers().length, 0);
  hub.fail = () => 0;
  await it.comeBack();
  // The notice also goes away while a sync is busy, so look at the answer itself first.
  await eventually(() => hub.answers().length, 1);
  await it.gone('notice');
});

test('answers go to GitHub when you stop and when you leave the app, and only then is the list of files read again', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.sees('question', 'Dva');
  await it.leave(); await eventually(() => hub.answers().length, 1); await it.comeBack();
  await it.press('ne'); await it.press('Next'); await it.press('Done'); await eventually(() => hub.answers().length, 2);
  assert.equal(hub.asked('git/trees'), 1);
  hub.files.set('courses/c/l1/lesson.json', hub.files.get('courses/c/l1/lesson.json').replace('First', 'Renamed'));
  await eventually(async () => { await it.comeBack(); return (await it.texts('lessonName')).some(text => text.includes('Renamed')); }, true);
});

test('a damaged answer of another device hides nothing', async t => {
  const it = await device(t, { github: githubWith(ONE, answersOf('other', [null, { q: 'c/l1/e/1', t: Date.now(), r: 'right' }, { q: 5 }])) });
  await it.connect();
  await it.sees('lessonName', /First.*1\/2/); assert.equal(await it.count('message'), 0);
});

test('answers from a newer version of the app are never overwritten', async t => {
  const hub = githubWith(), it = await device(t, { github: hub }), newer = '{ "format": 2, "answers": [] }';
  const mine = `progress/${await it.page.evaluate(() => localStorage.getItem('ferlessons-device'))}.json`;
  hub.files.set(mine, newer);
  await it.connect(); await it.sees('notice', /Sync failed: These answers are from a newer version of the app\.$/);
  await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await it.sees('notice', /1 answer only on this device/);
  assert.equal(hub.files.get(mine), newer);
});
