// The Settings screen: a new token, and what it says. What a sync does is in sync.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device, eventually } from './helpers/device.js';
import { githubWith } from './helpers/lessons.js';

const connected = it => it.page.getByText('Connected to me/data.').waitFor();

test('a new token takes the place of one that GitHub refuses, without disconnecting', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press(/^Start/);
  hub.token = 'new';
  await it.press('ano'); await it.press('Next'); await it.press('Stop'); await it.press(/Sync doesn’t work/);
  await it.sees('notice', 'GitHub didn’t accept the token. Make a new one. 1 answer only on this device.'); await connected(it);
  // The fields are open by now, because this is what to do.
  await it.write('wrong', 'New token'); await it.press('Use this token');
  await it.page.locator('form', { hasText: 'GitHub didn’t accept the token.' }).waitFor(); assert.equal(hub.answers().length, 0);
  await it.write(' new ', 'New token'); await it.press('Use this token');
  await it.gone('notice'); assert.equal(hub.answers().length, 1); assert.equal(await it.button('Use this token').count(), 0, 'put away');
  await it.unfold('Use a new token'); assert.equal(await it.page.getByLabel('New token').inputValue(), '');
  hub.online = false; await it.press('Sync now'); await eventually(() => it.texts('notice'), ['No connection with GitHub. The app will try again.']);  // and no longer that an answer is only here
  hub.online = true; hub.token = 'newer'; await it.press('Sync now'); await it.sees('notice', 'GitHub didn’t accept the token. Make a new one.');
  await it.write('newer', 'New token'); await it.press('Use this token'); await it.gone('notice');
  await it.press('Back'); await it.press('Settings'); await connected(it); assert.equal(await it.button('Use this token').count(), 0, 'not needed any more');
  await it.press('Back'); await it.reopen(); await it.press(/^Continue/); await it.press('ne'); await it.press('Next'); await it.press('Done');
  await eventually(() => hub.answers().length, 2); assert.equal(await it.count('notice'), 0);
});

test('a new token that doesn’t work leaves the old one in its place', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press('Settings'); assert.equal(await it.button('Use this token').count(), 0);
  await it.unfold('Use a new token'); await it.write('wrong', 'New token'); await it.press('Use this token');
  await it.page.getByText('GitHub didn’t accept the token. Make a new one.').waitFor(); assert.equal(await it.count('notice'), 0, 'the old one still works');
  hub.online = false; await it.press('Use this token'); await it.page.getByText('No connection with GitHub. Try again.').waitFor();
  hub.online = true; await it.press('Back'); await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop');
  await eventually(() => hub.answers().length, 1); await it.reopen(); await it.sync();
});

test('a token that can only read is refused, and so is a text that is no token', async t => {
  const hub = githubWith(), it = await device(t, { github: hub }), refused = text => it.page.locator('form', { hasText: text }).waitFor();
  const READS = 'The token can’t write to this repository. Set its “Contents” to “Read and write”.', NONE = 'GitHub didn’t accept the token. Make a new one.';
  await it.tryToConnect({ token: 'reader' }); await refused(READS);
  await it.write('github_pat_…', 'Token'); await it.press('Connect'); await refused(NONE);
  await it.write('good', 'Token'); await it.press('Connect'); await it.button('Settings').waitFor();
  await it.press('Settings'); await it.useToken('reader'); await refused(READS); await connected(it); assert.equal(await it.count('notice'), 0, 'the old one still works');
  await it.press('Back'); await it.press(/^Start/); await it.press('ano'); await it.press('Next'); await it.press('Stop'); await eventually(() => hub.answers().length, 1);
});

test('you can go on with a question while the app connects', async t => {
  const hub = githubWith(), it = await device(t, { github: hub }); let answer;
  hub.slow = new Promise(done => { answer = done; });
  await it.tryToConnect(); await eventually(() => it.button('Connect').isDisabled(), true);
  await it.press('Back'); await it.press(/^Start/); await it.sees('question', 'červený');
  answer(); await it.page.waitForFunction(() => localStorage.getItem('ferlessons-sync-last'));
  await it.press('red'); assert.equal(await it.verdict(), 'Right');
  await it.press('Stop'); await it.sees('lessonName', /First/);
});

test('a sync in the background leaves alone what you are typing', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect(); await it.press('Settings'); await it.unfold('Use a new token');
  await it.write('github_', 'New token'); const asked = hub.log.length;
  await it.comeBack(); await eventually(() => hub.log.length > asked, true); await it.page.getByText(/Last sync/).waitFor();
  await it.key('p'); assert.equal(await it.page.getByLabel('New token').inputValue(), 'github_p');
});

test('the sound can be turned off here too, and the screen says from when the app is', async t => {
  const it = await device(t), sound = it.page.getByLabel('Sound after an answer');
  await it.press('Settings'); await eventually(() => sound.isChecked(), true); await sound.uncheck();
  await it.page.getByText(/^App version: January [12], 2027 at /).waitFor();  // what device.js says about its files, in the time zone of this computer
  await it.press('Back'); await it.press(/^Start/); assert.equal(await it.button('Sound').getAttribute('aria-pressed'), 'false');
  await it.press('red'); assert.equal(await it.verdict(), 'Right'); assert.equal(await it.waves(), 0);
  await it.press('Sound'); await it.press('Stop'); await it.press('Settings'); await eventually(() => sound.isChecked(), true);
});
