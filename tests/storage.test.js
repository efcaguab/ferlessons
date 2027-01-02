// What is kept on the device, also when something goes wrong there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device, eventually } from './helpers/device.js';
import { githubWith } from './helpers/lessons.js';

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

test('two tabs on one device lose nothing', async t => {
  const hub = githubWith(), one = await device(t, { github: hub });
  await one.connect(); await one.sees('lessonName', /First/);
  const two = await one.newTab(); await two.press(/^Start/);
  await one.press(/^Start/); await one.press('ano'); await one.press('Next'); await one.press('Stop');
  await eventually(() => hub.answers().length, 1);
  await two.press('ano'); await two.press('Next'); await two.press('Stop');
  await eventually(() => hub.answers().length, 2);
});

test('a full device says so, and goes on when there is room again', async t => {
  const it = await device(t, { github: githubWith() });
  await it.page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    window.full = true;
    IDBObjectStore.prototype.put = function (...what) {
      if (window.full && this.name === 'files') throw new DOMException('No room.', 'QuotaExceededError');
      return put.apply(this, what);
    };
  });
  await it.connect(); await it.sees('notice', /no room left/);
  await it.page.evaluate(() => { window.full = false; });
  await it.sync(); await it.sees('lessonName', 'First'); assert.equal(await it.count('notice'), 0);
});
