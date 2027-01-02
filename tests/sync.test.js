// Lessons come from GitHub, and answers go there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device, eventually } from './helpers/device.js';
import { GitHub, shaOf } from './helpers/github.js';
import { answersOf, course, exercise, githubWith, lesson, ONE, question, section } from './helpers/lessons.js';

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
  await wrong.tryToConnect({ token: 'bad' });
  await wrong.page.getByText(/didn’t accept the token/).waitFor();
  const open = githubWith();
  open.isPrivate = false;
  const other = await device(t, { github: open });
  await other.tryToConnect();
  await other.page.getByText(/repository is public/).waitFor();
});

test('a new repository without any files is fine too', async t => {
  const hub = new GitHub(new Map()), it = await device(t, { github: hub });
  await it.connect(); await it.page.getByText('Sample course').waitFor(); assert.equal(await it.count('notice'), 0);
  for (const [path, text] of githubWith().files) hub.files.set(path, text);
  await it.sync(); await it.sees('lessonName', 'First');
});

test('a first sync that stops half way keeps the connection, and goes on later', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  hub.fail = path => path === `git/blobs/${shaOf('the sound')}` ? 500 : 0;
  await it.connect();
  await it.sees('notice', /GitHub error 500/); await it.sees('lessonName', /First/);
  await it.press(/^Start/); await it.sees('context', /sound isn’t on this device yet/); await it.press('Stop');
  hub.fail = () => 0;
  await it.reopen(); await it.gone('notice');
  await it.press(/^Start/); await it.press('Play'); assert.deepEqual(await it.playing(), ['the sound']);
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
  await it.press(/Sync doesn’t work/); await it.sees('title', 'Settings'); await it.press('Back');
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

test('without a connection the app says nothing, until answers have waited for three days', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect();
  hub.online = false; await it.context.setOffline(true);
  await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await it.sees('lessonName', /1\/2/); assert.equal(await it.count('notice'), 0);
  await it.later(4); await it.comeBack();
  await it.sees('notice', /No connection with GitHub.*1 answer only on this device/);
  hub.online = true; await it.context.setOffline(false);
  await eventually(() => hub.answers().length, 1); await it.gone('notice');
});

test('while you go on without a pause, answers go along every two minutes', async t => {
  const exercises = Array.from({ length: 14 }, (_, i) => exercise(`e${i}`, { items: [question('1', `Question ${i}`, 'ano')] }));
  const hub = githubWith([section('S', exercises)]), it = await device(t, { github: hub });
  await it.page.clock.install(); await it.connect(); await it.press(/^Start/);
  for (let i = 0; i < 12; i++) {
    assert.equal(hub.answers().length, 0);
    await it.sees('question', `Question ${i}`); await it.press('ano'); await it.press('Next'); await it.page.clock.runFor(10000);
  }
  await eventually(() => hub.answers().length, 12);
});

test('when another device saves at the same moment, the app tries again by itself', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.page.clock.install(); await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next');
  hub.fail = (path, method) => method === 'PUT' ? 409 : 0;
  await it.press('Stop'); await it.press('Settings'); await it.page.getByText(/Another device was saving/).waitFor(); await it.press('Back');
  await it.button('Settings').waitFor(); assert.equal(await it.count('notice'), 0);
  hub.fail = () => 0;
  await it.page.clock.runFor(5 * 60000); await eventually(() => hub.answers().length, 1);
});

test('after Disconnect nothing goes to GitHub, but your answers stay, and go along when you connect again', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await eventually(() => hub.answers().length, 1);
  await it.press('Settings'); await it.press('Disconnect this device'); await it.sees('sheet', /Your answers stay on this device/);
  await it.press('Cancel'); await it.gone('sheet'); await it.page.getByText('Connected to me/data.').waitFor();
  await it.press('Disconnect this device'); await it.press('Disconnect'); await it.button('Connect').waitFor(); await it.press('Back');
  await it.button('Settings').waitFor(); assert.equal(await it.count('notice'), 0, 'all answers are on GitHub');
  const asked = hub.log.length;
  await it.press(/^Continue/); await it.press('ne'); await it.press('Next'); await it.press('Done'); await it.sees('lessonName', /2\/2/);
  await it.sees('notice', /Not connected to GitHub.*1 answer only on this device/);
  await it.tryToConnect({ token: 'wrong' }); await it.page.getByText('GitHub didn’t accept the token.').waitFor(); await it.comeBack();
  await it.reopen(); await it.sees('lessonName', /2\/2/); assert.equal(hub.log.length, asked, 'the old token is not used any more');
  await it.tryToConnect({ repository: 'https://github.com/me/data.git' }); await it.button('Settings').waitFor();
  assert.equal(hub.answers().length, 2);
  await it.press('Settings'); await it.page.getByText('Connected to me/data.').waitFor();
});

test('a lesson that is gone from the repository goes away here, and your answers wait for it', async t => {
  const second = lesson('l2', 'Second', ONE), hub = githubWith(ONE, { 'courses/c/course.json': course('l1', 'l2'), 'courses/c/l2/lesson.json': second });
  const it = await device(t, { github: hub });
  await it.connect(); await it.unfold('Second'); await it.press('Start this lesson'); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  hub.files.delete('courses/c/l2/lesson.json');
  await it.sync(); assert.deepEqual(await it.texts('lessonName'), ['First0/2']);
  hub.files.set('courses/c/l2/lesson.json', second);
  await it.sync(); assert.deepEqual(await it.texts('lessonName'), ['First0/2', 'Second1/2']);
});

test('what was added to the file of this device on GitHub comes in, for example after a repair', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await eventually(() => hub.answers().length, 1);
  const path = [...hub.files.keys()].find(path => path.startsWith('progress/')), repaired = [...hub.answers(), { q: 'c/l1/e/2', t: 5, r: 'right' }];
  hub.files.set(path, JSON.stringify({ format: 1, device: 'mine', answers: repaired }));
  await it.sync(); await it.sees('lessonName', /2\/2/);
  assert.deepEqual(hub.answers().map(a => a.q), ['c/l1/e/2', 'c/l1/e/1']);
});

test('a damaged answer of another device hides nothing, and a file that can’t be read is named', async t => {
  const other = answersOf('other', [null, { q: 'c/l1/e/1', t: Date.now(), r: 'right' }, { q: 5 }]), hub = githubWith(ONE, other);
  const it = await device(t, { github: hub });
  await it.connect(); await it.sees('lessonName', /First.*1\/2/); assert.equal(await it.count('message'), 0);
  hub.files.set('progress/newer.json', '{ "format": 2, "answers": [] }');
  await it.sync(); await it.sees('message', 'Can’t read the answers in progress/newer.json.'); await it.sees('lessonName', /First.*1\/2/);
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
