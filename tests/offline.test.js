// Without a connection, and when a new version of the app is online.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changed, device, eventually } from './helpers/device.js';
import { read, versionOf } from './helpers/version.js';

// Waits until the app has a copy of its files on the device.
const installed = it => it.page.evaluate(async () => {
  await navigator.serviceWorker.ready;
  while (!navigator.serviceWorker.controller) await new Promise(next => setTimeout(next, 20));
});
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
  await installed(it); await it.context.setOffline(true);
  await it.reopen();
  await it.press(/^Continue/); await it.sees('question', 'zelený');
});

test('a new version of the app comes in when you are on the first screen', async t => {
  const it = await device(t), old = () => it.page.evaluate(() => Boolean(window.old)).catch(() => true);
  await installed(it); await it.reopen(); await it.press(/^Start/);
  const next = publish(t); next.complete();
  await it.page.evaluate(() => { window.old = true; });
  await it.comeBack(); await eventually(() => copies(it), [next.copy]);
  assert.equal(await old(), true, 'not in the middle of a question');
  await it.press('Stop'); await eventually(old, false);
  await it.sees('title', 'Ferlessons');
});

test('a new version waits until the server has all of its files, so that two versions are never mixed', async t => {
  const it = await device(t);
  await installed(it);
  const before = await copies(it), next = publish(t);
  const result = await it.page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration.update();
    const worker = registration.installing;
    while (worker.state === 'installing') await new Promise(done => worker.addEventListener('statechange', done, { once: true }));
    return worker.state;
  });
  assert.equal(result, 'redundant'); assert.deepEqual(await copies(it), before);
  next.complete(); await it.comeBack(); await eventually(() => copies(it), [next.copy]);
  await it.sees('title', 'Ferlessons');
});
