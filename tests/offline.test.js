// Without a connection, and when a new version of the app is online.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changed, device, eventually } from './helpers/device.js';
import { githubWith } from './helpers/lessons.js';
import { read, versionOf } from './helpers/version.js';

const copies = it => it.page.evaluate(() => caches.keys()).catch(() => []);  // or it is loading again

// Puts a new version of the app online. Until complete(), the server still gives the old copy of one of its files.
function publish(t) {
  const text = `${read('rules.js')}\n// Newer`, version = versionOf({ 'rules.js': text });
  changed['sw.js'] = read('sw.js').replace(/VERSION = '\w+'/, `VERSION = '${version}'`);
  t.after(() => { for (const name in changed) delete changed[name]; });
  return { copy: `ferlessons-${version}`, complete: () => { changed['rules.js'] = text; } };
}

test('you can stop anywhere, and go on after closing the app, also without a connection', async t => {
  const it = await device(t);
  await it.press(/^Start/); await it.press('red');
  await it.press('Next'); await it.sees('question', 'zelený');  // the answer is saved by then
  await it.installed(); await it.context.setOffline(true);
  await it.reopen();
  await it.press(/^Continue/); await it.sees('question', 'zelený');
});

test('without a connection your lessons are there with their sound, and the app says nothing about it', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.installed();
  hub.online = false; await it.context.setOffline(true);
  await it.reopen(); await it.press(/^Start/);
  await it.press('Play'); assert.deepEqual(await it.playing(), ['the sound']);
  await it.press('ano'); await it.press('Next'); await it.press('Stop'); await it.sees('lessonName', /1\/2/);
  const failed = it.page.waitForEvent('requestfailed');  // the first look at GitHub
  await it.reopen(); await failed; await it.page.waitForTimeout(100); await it.sees('lessonName', /1\/2/); assert.equal(await it.count('notice'), 0);
});

test('a new version of the app comes in when you are on the first screen', async t => {
  const it = await device(t), old = () => it.page.evaluate(() => Boolean(window.old)).catch(() => true);
  await it.installed(); await it.reopen(); await it.press(/^Start/);
  const next = publish(t); next.complete();
  await it.page.evaluate(() => { window.old = true; });
  await it.comeBack(); await eventually(() => copies(it), [next.copy]);
  assert.equal(await old(), true, 'not in the middle of a question');
  await it.press('Stop'); await eventually(old, false);
  await it.sees('title', 'Ferlessons');
});

test('a new version waits until the server has all of its files, so that two versions are never mixed', async t => {
  const it = await device(t);
  await it.installed();
  const before = await copies(it), next = publish(t);
  const result = await it.page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration.update();
    const worker = registration.installing;
    while (worker.state === 'installing') await new Promise(done => worker.addEventListener('statechange', done, { once: true }));
    return worker.state;
  });
  assert.equal(result, 'redundant'); assert.deepEqual(await copies(it), before);
  await it.page.evaluate(() => { window.old = true; });
  next.complete(); await it.comeBack(); await eventually(() => copies(it), [next.copy]);
  await eventually(() => it.page.evaluate(() => Boolean(window.old)).catch(() => true), false);  // at once, because this is the first screen
  await it.sees('title', 'Ferlessons');
});
