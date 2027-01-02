// What is kept on the device, also when something goes wrong there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device, eventually } from './helpers/device.js';
import { exercise, githubWith, ONE, question, section } from './helpers/lessons.js';

test('an answer that the database doesn’t take is kept, also when you close the app', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/);
  await it.page.evaluate(() => { IDBDatabase.prototype.transaction = () => { throw new DOMException('gone', 'InvalidStateError'); }; });
  await it.press('ano'); await it.press('Next');
  await it.sees('message', /aren’t saved yet/); await it.sees('question', 'Dva');
  await it.reopen();  // closed before the next answer
  await it.sees('lessonName', /1\/2/);
  await eventually(() => hub.answers().length, 1);
  await eventually(() => it.page.evaluate(() => localStorage.getItem('ferlessons-unsaved')), '[]');
  await it.reopen(); await it.sees('lessonName', /1\/2/);
  await it.sync(); assert.equal(hub.answers().length, 1);
});

// Taps on all of these while the phone is still busy with saving. Some of them may be switched off by then.
async function whileBusy(it, first, ...names) {
  const done = await it.busy();
  await it.press(first); await it.page.waitForTimeout(750);
  for (const name of names) { await it.button(name).click({ force: true }); await it.page.waitForTimeout(450); }
  await done();
}

test('on a slow phone, tapping again neither answers nor skips the next question', async t => {
  const three = (id, a, more) => exercise(id, { items: ['Jedna', 'Dva', 'Tři'].map((q, i) => question(`${i + 1}`, q, ...a)), ...more });
  const it = await device(t, { github: githubWith([
    section('S', [three('s', [], { kind: 'self', options: undefined }), three('p', ['ano'])]), section('T', [three('t', ['ano'])], { test: true })]) });
  await it.connect(); await it.press(/^Start/); await it.sees('question', 'Jedna');
  await whileBusy(it, 'Got it', 'Got it'); await it.sees('question', 'Dva');
  await whileBusy(it, 'Got it', 'Ask me again'); await it.sees('question', 'Tři'); await it.press('Got it');
  await it.sees('task', 'Task p');
  await whileBusy(it, 'ano', 'Next', 'Next'); await it.sees('question', 'Dva');
  await whileBusy(it, 'ne', 'Count as right', 'Count as right'); await it.sees('question', 'Tři');
  await whileBusy(it, 'ne', 'Count as right', 'Next'); await it.sees('task', 'Task t'); await it.sees('question', 'Jedna');
  await whileBusy(it, 'ano', 'Next', 'ne', 'Next'); await it.sees('question', 'Dva');
  await it.press('ano'); await it.press('Next'); await it.sees('question', 'Tři'); await it.press('ne'); await it.press('Next');
  await it.sees('title', '2 of 3'); await whileBusy(it, 'Count as right', 'Practise what you missed');
  await it.page.waitForTimeout(100);
  assert.equal(await it.read('context'), '3 of 3 right the first time', 'it isn’t a miss any more, so this is the end');
});

test('on a slow phone, “Next” and then “Count as right” goes on once, and the miss stays a miss', async t => {
  const it = await device(t, { github: githubWith([section('S', [exercise('e', { items: ['Jedna', 'Dva', 'Tři'].map((q, i) => question(`${i + 1}`, q, 'ano')) })])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('question', 'Jedna');
  await whileBusy(it, 'ne', 'Next', 'Count as right');
  for (const q of ['Dva', 'Tři', 'Jedna']) { await it.sees('question', q); await it.press('ano'); await it.press('Next'); }
  await it.sees('title', '2 of 3');
});

test('on a slow phone, a second tap below several questions doesn’t skip the next ones', async t => {
  const four = q => ({ kind: 'self', options: undefined, items: ['1', '2', '3', '4'].map(id => question(id, `${q} ${id}`, 'Ano.')) });
  const it = await device(t, { github: githubWith([section('S', [exercise('s', four('Jedna')), exercise('u', four('Dva')), exercise('v', four('Tři'))])]) });
  await it.connect(); await it.press(/^Start/);
  for (const n of [1, 2, 3, 4]) await it.row(n).press('Show');
  const done = await it.busy(), next = it.button('Next');
  await it.press('Next'); await it.page.waitForTimeout(450); await next.click({ force: true });
  await done(); await it.sees('row', 'Dva 4'); await it.press('Skip this exercise'); await it.sees('row', 'Tři 4');
  // After “Stop” nothing counts any more.
  await it.row(1).press('Show'); const stopped = await it.busy();
  await it.press('Stop'); await it.row(2).button('Show').click({ force: true });
  await stopped(); await it.sees('lessonName', 'First'); assert.deepEqual(await it.texts('lessonName'), ['First 5/12']);
});

test('when the phone doesn’t open the database, the app says what to do', async t => {
  const it = await device(t);
  await it.page.addInitScript(() => { IDBFactory.prototype.open = () => { const request = {}; setTimeout(() => request.onerror()); return request; }; });
  await it.reopen(); await it.sees('message', 'Close the app and open it again. Your answers are kept.');
  assert(await it.button('Settings').isVisible());
});

test('when the phone has closed the database behind the app’s back, the app opens it again and goes on', async t => {
  const it = await device(t);
  await it.press(/^Start/); await it.sees('question', 'červený');
  await it.page.evaluate(() => {
    const { transaction } = IDBDatabase.prototype; let closed;
    IDBDatabase.prototype.transaction = function (...args) {
      closed ??= this;  // the one that the app has open now
      if (this === closed) throw new DOMException('The connection is closing.', 'InvalidStateError');
      return transaction.apply(this, args);
    };
  });
  await it.press('red'); await it.press('Next'); await it.sees('question', 'zelený'); assert.equal(await it.part('message').isVisible(), false);
  await it.reopen(); await it.sees('lessonName', /1\/7/);
});

test('what one tab gets from GitHub shows in the other one too', async t => {
  const hub = githubWith(), one = await device(t, { github: hub }), path = 'courses/c/l1/lesson.json';
  await one.connect(); const two = await one.newTab(); await two.sees('lessonName', 'First');
  hub.files.set(path, hub.files.get(path).replace('First', 'Renamed'));
  await one.sync(); await one.sees('lessonName', 'Renamed');
  await two.comeBack(); await two.sees('lessonName', 'Renamed');
});

test('two tabs on one device lose nothing', async t => {
  const hub = githubWith(), one = await device(t, { github: hub });
  await one.connect(); await one.sees('lessonName', /First/);
  const two = await one.newTab(); await two.press(/^Start/);
  await one.press(/^Start/); await one.press('ano'); await one.press('Next'); await one.press('Stop');
  await eventually(() => hub.answers().length, 1);
  await two.press('ano'); await two.press('Next'); await two.press('Stop');
  await eventually(() => hub.answers().length, 2);
});

test('a full phone says so, still takes your answers, and goes on when there is room again', async t => {
  const hub = githubWith(ONE, { 'courses/c/l1/long.mp3': 'A long recording. '.repeat(20000) }), it = await device(t, { github: hub });
  await it.installed(); await it.room(100000); await it.connect();
  await it.sees('notice', /no room left/); await it.sees('lessonName', 'First');  // that one still fitted
  await it.room(1); await it.press(/^Start/); await it.press('ano'); await it.press('Next');
  await it.sees('message', /aren’t saved yet/); await it.sees('question', 'Dva');
  await it.press('Stop'); await it.sees('lessonName', /1\/2/);  // it counts all the same
  await it.press(/^Continue/); await it.sees('question', 'Dva');
  await it.room(); await it.press('ne'); await it.press('Next'); await it.press('Done');
  await it.sync(); await it.sees('lessonName', /2\/2/); assert.equal(await it.count('notice'), 0);
  assert.equal(hub.answers().length, 2);
});
