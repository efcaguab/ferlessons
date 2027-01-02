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
  const wrong = await device(t, { github: githubWith() }), refused = wrong.page.getByText(/didn’t accept the token/);
  await wrong.press('Settings'); await wrong.press('Connect'); await wrong.page.waitForTimeout(100);
  assert.equal(await refused.count(), 0, 'nothing is filled in yet'); await wrong.press('Back');
  await wrong.tryToConnect({ token: 'bad' }); await refused.waitFor();
  await wrong.press('Back'); await wrong.button('Settings').waitFor(); assert.equal(await wrong.count('notice'), 0, 'the app works without it');
  const open = githubWith();
  open.isPrivate = false;
  const other = await device(t, { github: open });
  await other.tryToConnect();
  await other.page.getByText(/repository is public/).waitFor(); await other.button('Connect').waitFor();
  assert.deepEqual(open.log, ['GET '], 'only a look at the repository itself');
  assert.equal(await other.page.evaluate(() => localStorage.getItem('ferlessons-sync')), null, 'the token isn’t kept');
});

test('the Settings screen says what to do, and about the Home Screen only when the app isn’t there yet', async t => {
  const it = await device(t), homeScreen = it.page.getByText(/first put the app on your Home Screen/);
  await it.press('Settings'); await homeScreen.waitFor();
  assert.match(await it.page.getByRole('link', { name: 'Create a token' }).getAttribute('href'), /^https:\/\/github\.com\/settings\/personal-access-tokens\/new/);
  await it.press('Back'); await it.button('Settings').waitFor();
  await it.page.evaluate(() => {  // as if opened from there
    const real = window.matchMedia;
    window.matchMedia = query => query === '(display-mode: standalone)' ? { matches: true } : real(query);
  });
  await it.press('Settings'); await it.button('Connect').waitFor(); assert.equal(await homeScreen.count(), 0);
});

test('when you practise while the app connects, it doesn’t take you away from that', async t => {
  const hub = githubWith(), it = await device(t, { github: hub }); let goOn; const slow = new Promise(done => { goOn = done; });
  await it.context.route('https://api.github.com/**', async route => { await slow; await hub.handle(route); });
  await it.tryToConnect(); await it.page.getByText('Syncing…').waitFor(); await it.press('Back');
  await it.press(/^Start/); await it.sees('question', 'červený');
  goOn(); await eventually(() => it.page.evaluate(() => Boolean(localStorage.getItem('ferlessons-sync-last'))), true);
  await it.page.waitForTimeout(100);
  assert.equal(await it.read('question'), 'červený'); await it.press('Stop'); await it.sees('lessonName', 'First');
});

test('the app can reach GitHub and nothing else, so your token and your answers go nowhere else', async t => {
  const it = await device(t), reach = address => it.page.evaluate(address => new Promise(done => {
    addEventListener('securitypolicyviolation', () => done('not allowed'), { once: true });
    fetch(address).then(() => done('reached'), () => setTimeout(done, 100, 'no connection'));
  }), address);
  assert.equal(await reach('https://api.github.com/'), 'no connection');
  assert.equal(await reach('https://example.org/'), 'not allowed');
});

test('a new repository without any files is fine too', async t => {
  const hub = new GitHub(new Map()), it = await device(t, { github: hub });
  await it.connect(); await it.page.getByText('Sample course').waitFor(); assert.equal(await it.count('notice'), 0);
  assert.equal(hub.files.size, 0, 'there is nothing to save yet');
  for (const [path, text] of githubWith().files) hub.files.set(path, text);
  await it.sync(); await it.sees('lessonName', 'First');
});

test('a first sync that stops half way keeps the connection, and goes on later', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  hub.fail = path => path === `git/blobs/${shaOf('the sound')}` ? 500 : 0;
  await it.connect();
  await it.sees('notice', /GitHub error 500/); await it.sees('lessonName', /First/);
  await it.press(/^Start/); await it.sees('context', /recording isn’t on this device yet/); await it.press('Stop');
  hub.fail = () => 0;
  await it.reopen(); await eventually(() => hub.asked(shaOf('the sound')), 1); await it.sync();
  assert.equal(await it.count('notice'), 0);
  await it.press(/^Start/); await it.press('Play'); assert.deepEqual(await it.playing(), ['the sound']);
});

test('whatever fails on GitHub, your lessons and answers stay', async t => {
  const hub = githubWith(), it = await device(t, { github: hub }), path = 'courses/c/l1/lesson.json', text = hub.files.get(path);
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop'); await it.sync();
  let name = 'First';
  for (const part of ['the repository', 'git/ref', 'git/trees', 'git/blobs']) {
    hub.files.set(path, text.replace('First', `New since ${part}`));  // so that there is something to get
    hub.fail = path => (path || 'the repository').startsWith(part) ? 500 : 0;
    await it.comeBack(); await it.sees('notice', /GitHub error 500/); assert.deepEqual(await it.texts('lessonName'), [`${name} 1/2`]);
    hub.fail = () => 0;
    name = `New since ${part}`; await it.sync(); await it.sees('lessonName', name); assert.equal(await it.count('notice'), 0);
  }
});

test('lessons come in before the sound, also when the sound is smaller', async t => {
  const hub = githubWith(), it = await device(t, { github: hub }), at = path => hub.log.indexOf(`GET git/blobs/${shaOf(hub.files.get(path))}`);
  hub.files = new Map([...hub.files].sort());  // GitHub’s list is in the order of the names, and there a.mp3 is before lesson.json
  await it.connect();
  const lesson = at('courses/c/l1/lesson.json'); assert(lesson >= 0);
  for (const sound of ['a.mp3', 'v.mp3']) assert(at(`courses/c/l1/${sound}`) > lesson, sound);
});

test('a lesson shows as soon as it is there, and you can start while its sound is still coming in', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  const lessonComes = hub.hold(hub.files.get('courses/c/l1/lesson.json')), soundComes = hub.hold('the sound');
  await it.tryToConnect(); await it.press('Back'); await it.button('Settings').waitFor();
  lessonComes(); await it.sees('lessonName', 'First');
  await it.press(/^Start/); await it.sees('context', /recording isn’t on this device yet/); await it.press('ano'); await it.press('Next');
  await it.press('Stop'); soundComes(); await it.sync();
  await it.press(/^Continue/); await it.press('Play'); assert.deepEqual(await it.playing(), ['the sound']);
});

test('a token that stops working shows on the first screen, with what is not saved on GitHub', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/);
  hub.fail = () => 401;
  await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await it.sees('notice', /didn’t accept the token.*1 answer is only on this device/); assert.equal(hub.answers().length, 0);
  await it.press(/Sync isn’t working/); await it.sees('title', 'Settings'); await it.press('Back');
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
  const saved = hub.asked('PUT'); await it.sync(); await it.reopen(); await it.sync();
  assert.equal(hub.asked('PUT'), saved, 'no new answers, so nothing to save');
});

test('without a connection the app says nothing, until answers have waited for three days', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await it.sync();  // this one is on GitHub
  hub.online = false; await it.context.setOffline(true);
  await it.press(/^Continue/); await it.press('ne'); await it.press('Next');
  const failed = it.page.waitForEvent('requestfailed'); await it.press('Done'); await failed; await it.page.waitForTimeout(100);
  await it.sees('lessonName', /2\/2/); assert.equal(await it.count('notice'), 0);
  await it.later(4); await it.comeBack();
  await it.sees('notice', /No connection to GitHub.*1 answer is only on this device/);
  hub.online = true; await it.context.setOffline(false);
  await eventually(() => hub.answers().length, 2); await it.gone('notice');
});

test('when the connection fails, the app tries again soon, and after that every five minutes', async t => {
  const exercises = ['1', '2', '3'].map(n => exercise(`e${n}`, { items: [question('1', `Question ${n}`, 'ano')] }));
  const hub = githubWith([section('S', exercises)]), it = await device(t, { github: hub, date: '2027-01-06T12:00' }), { clock } = it.page;
  // Answers a question and stops, but that answer doesn’t get to GitHub.
  const fail = async n => {
    await it.press(/^(Start|Continue)/); await it.sees('question', `Question ${n}`); await it.press('ano'); await it.press('Next');
    await it.sees('question', `Question ${n + 1}`);
    hub.online = false; const failed = it.page.waitForEvent('requestfailed'); await it.press('Stop'); await failed;
    await it.sees('start', 'Continue');
  };
  const sent = () => hub.answers().length;
  await it.connect(); await clock.pauseAt('2027-01-06T12:10');
  await fail(1); hub.online = true; await clock.runFor(29000); assert.equal(sent(), 0); await clock.runFor(1000); await eventually(sent, 1);
  await fail(2); const again = it.page.waitForEvent('requestfailed'); await clock.runFor(30000); await again;
  hub.online = true; await clock.runFor(4 * 60000); assert.equal(sent(), 1); await clock.runFor(60000); await eventually(sent, 2);
});

test('connecting without a connection says so, and then it is up to you', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  hub.online = false; await it.tryToConnect(); await it.page.getByText('No connection to GitHub. Try again.').waitFor();
  hub.online = true; await it.comeBack(); await it.page.waitForTimeout(200); assert.deepEqual(hub.log, [], 'the app doesn’t connect by itself');
  await it.press('Connect'); await it.sees('lessonName', 'First');
});

test('an answer goes to GitHub after 15 seconds, and while you go on without a pause after two minutes', async t => {
  const exercises = Array.from({ length: 30 }, (_, i) => exercise(`e${i}`, { items: [question('1', `Question ${i}`, 'ano')] }));
  const hub = githubWith([section('S', exercises)]), it = await device(t, { github: hub, date: '2027-01-06T12:00' }), { clock } = it.page;
  const answer = async i => {
    await it.sees('question', `Question ${i}`); await it.press('ano'); await it.press('Next');
    await it.sees('question', `Question ${i + 1}`);
  };
  await it.connect(); await it.press(/^Start/); await clock.pauseAt('2027-01-06T12:10');  // from here time only goes on when the test says so
  await answer(0); await clock.runFor(14000); assert.equal(hub.answers().length, 0); await clock.runFor(1000);
  await eventually(() => hub.answers().length, 1);
  // Now an answer every ten seconds, so there are never 15 seconds without one.
  for (let i = 1; i <= 12; i++) { await answer(i); assert.equal(hub.answers().length, 1, `after ${i} answers`); await clock.runFor(10000); }
  await eventually(() => hub.answers().length, 13);
});

test('when another device saves at the same moment, the app tries again by itself, or when you leave', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  const fail = async stop => {
    hub.fail = (path, method) => method === 'PUT' ? 409 : 0;
    await it.press(stop); await it.press('Settings'); await it.page.getByText(/Another device was saving/).waitFor(); await it.press('Back');
    await it.button('Settings').waitFor(); assert.equal(await it.count('notice'), 0);
    hub.fail = () => 0;
  };
  await it.page.clock.install(); await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next');
  await fail('Stop'); await it.page.clock.runFor(5 * 60000); await eventually(() => hub.answers().length, 1);
  await it.press(/^Continue/); await it.press('ne'); await it.press('Next');
  await fail('Done'); await it.leave(); await eventually(() => hub.answers().length, 2);
});

test('what another device saves while this one is saving comes in with the next sync', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  const [[path, other]] = Object.entries(answersOf('other', [{ q: 'c/l1/e/2', t: 5, r: 'right' }]));
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next');
  hub.fail = (_, method) => { if (method === 'PUT') hub.files.set(path, other); return 0; };  // just before the file of this device
  await it.press('Stop'); await eventually(() => hub.answers().length, 2);
  await it.sync(); await it.sees('lessonName', '2/2');
});

test('after Disconnect nothing goes to GitHub, but your answers stay, and go along when you connect again', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await eventually(() => hub.answers().length, 1);
  await it.press('Settings'); await it.press('Disconnect this device'); await it.sees('sheet', /Your answers stay on this device/);
  const [cancel, disconnect] = await Promise.all(['Cancel', 'Disconnect'].map(name => it.placeOf(it.button(name)))); assert(cancel.x < disconnect.x, 'on the side of the first button');
  await it.press('Cancel'); await it.gone('sheet'); await it.page.getByText('Connected to me/data.').waitFor();
  await it.press('Disconnect this device'); await it.press('Disconnect'); await it.button('Connect').waitFor();
  assert.equal(await it.page.getByText(/Last sync/).count(), 0); await it.press('Back');
  await it.button('Settings').waitFor(); assert.equal(await it.count('notice'), 0, 'all answers are on GitHub');
  const asked = hub.log.length;
  await it.press(/^Continue/); await it.press('ne'); await it.press('Next'); await it.press('Done'); await it.sees('lessonName', /2\/2/);
  await it.sees('notice', /Not connected to GitHub.*1 answer is only on this device/);
  await it.tryToConnect({ token: 'wrong' }); await it.page.getByText('GitHub didn’t accept the token.').waitFor(); await it.comeBack();
  await it.reopen(); await it.sees('lessonName', /2\/2/); assert.equal(hub.log.length, asked, 'the old token is not used any more');
  // Its address is fine too, and so are the spaces that come along when you paste something.
  await it.tryToConnect({ repository: ' https://github.com/me/my.github.io.git ', token: ' good ' }); await it.button('Settings').waitFor();
  assert.equal(hub.answers().length, 2);
  await it.press('Settings'); await it.page.getByText('Connected to me/my.github.io.').waitFor(); await it.page.getByText(/Last sync/).waitFor();
  await it.disconnect(); await it.press('Back'); hub.fail = path => path.startsWith('git/trees/') ? 500 : 0;
  await it.tryToConnect({ repository: 'me/other' });
  for (const again of [false, true]) {
    if (again) await it.reopen();
    await it.press('Settings'); await it.page.getByText('Connected to me/other.').waitFor(); await it.sees('notice', /./);
    assert.equal(await it.page.getByText(/Last sync/).count(), 0, 'this repository has had none');
  }
});

test('a recording that was replaced on GitHub sounds new at once', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  const play = async () => {
    await it.press(/^Start/); await it.sees('question', 'Jedna'); await it.press('Play');
    const playing = await it.playing(); await it.press('Stop');
    return playing;
  };
  await it.connect(); assert.deepEqual(await play(), ['the sound']);
  hub.files.set('courses/c/l1/a.mp3', 'a better sound'); await it.sync(); assert.deepEqual(await play(), ['a better sound']);
});

test('a lesson that is gone from the repository goes away here, and your answers wait for it', async t => {
  const second = lesson('l2', 'Second', ONE), hub = githubWith(ONE, { 'courses/c/course.json': course('l1', 'l2'), 'courses/c/l2/lesson.json': second });
  const it = await device(t, { github: hub });
  await it.connect(); await it.unfold('Second'); await it.press('Start this lesson'); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  hub.files.delete('courses/c/l2/lesson.json');
  await it.sync(); assert.deepEqual(await it.texts('lessonName'), ['First 0/2']);
  hub.files.set('courses/c/l2/lesson.json', second);
  await it.sync(); assert.deepEqual(await it.texts('lessonName'), ['First 0/2', 'Second 1/2']);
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
  await it.sync(); await it.sees('message', /Can’t read .*progress\/newer\.json/); await it.sees('lessonName', /First.*1\/2/);
});

test('answers from a newer version of the app are never overwritten', async t => {
  const hub = githubWith(), it = await device(t, { github: hub }), newer = '{ "format": 2, "answers": [] }';
  const mine = `progress/${await it.page.evaluate(() => localStorage.getItem('ferlessons-device'))}.json`;
  hub.files.set(mine, newer);
  await it.connect(); await it.sees('notice', /Sync failed: These answers are from a newer version of the app\.$/);
  await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await it.sees('notice', /1 answer is only on this device/);
  assert.equal(hub.files.get(mine), newer);
});
