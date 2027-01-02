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

test('on a slow phone, a second tap doesn’t answer the next question', async t => {
  const items = ['Jedna', 'Dva', 'Tři'].map((q, i) => question(`${i + 1}`, q));
  const it = await device(t, { github: githubWith([section('S', [exercise('s', { kind: 'self', options: undefined, items })])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('question', 'Jedna');
  const done = await it.busy();
  await it.press('Got it'); await it.page.waitForTimeout(450); await it.press('Got it'); await it.sees('question', 'Jedna');
  await done(); await it.sees('question', 'Dva'); await it.press('Got it'); await it.sees('question', 'Tři');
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
  await it.room(100000); await it.connect();
  await it.sees('notice', /no room left/); await it.sees('lessonName', 'First');  // that one still fitted
  await it.room(1); await it.press(/^Start/); await it.press('ano'); await it.press('Next');
  await it.sees('message', /aren’t saved yet/); await it.sees('question', 'Dva');
  await it.room(); await it.press('ne'); await it.press('Next'); await it.press('Done');
  await it.sync(); await it.sees('lessonName', /2\/2/); assert.equal(await it.count('notice'), 0);
  assert.equal(hub.answers().length, 2);
});
