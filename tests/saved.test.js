// What the app of January 2027 saved, on a phone and on GitHub. Phones in use have all of it in this form, so every later
// version has to go on from it, and may not lose or change anything.
//
// saved-2027-01.json was made by using the app of that time with made-up lessons. The last three answers were given without
// a connection, so they are only on the phone. The database didn't take the very last one, which met the goal for the day,
// and then the app was closed. Never change that file to make a test pass. When the form changes, add a new one next to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readAnswers, writeAnswers } from '../format.js';
import { device, eventually } from './helpers/device.js';
import { GitHub } from './helpers/github.js';

const phone = JSON.parse(readFileSync(new URL('saved-2027-01.json', import.meta.url), 'utf8')), { files } = phone;
const mine = 'progress/e3c91a29.json', all = [...phone.answers, ...JSON.parse(phone.localStorage['ferlessons-unsaved'])];

// GitHub with the files of that time. The stand-in for GitHub gave them names in another way than git does, and the phone
// still has those.
function githubOfThen() {
  const hub = new GitHub(new Map(Object.entries(files).map(([path, { text }]) => [path, text])));
  hub.shaOf = text => createHash('sha1').update(text).digest('hex');
  return hub;
}

// Runs in the browser, and makes its database as the app of that time did.
const put = ({ localStorage: kept, answers, files, shas }) => new Promise((done, failed) => {
  for (const [name, value] of Object.entries(kept)) localStorage.setItem(name, value);
  const request = indexedDB.open('ferlessons', 1);
  request.onerror = () => failed(request.error);
  request.onupgradeneeded = () => {
    const db = request.result;
    const store = db.createObjectStore('answers', { keyPath: ['t', 'q'] });
    for (const answer of answers) store.put(answer);
    const [blobs, versions] = ['files', 'shas'].map(name => db.createObjectStore(name));
    for (const [path, { type, text }] of Object.entries(files)) { blobs.put(new Blob([text], { type }), path); versions.put(shas[path], path); }
  };
  request.onsuccess = () => { request.result.close(); done(); };
});

test('a phone goes on where it was in January 2027, and brings all of its answers to GitHub', async t => {
  const hub = githubOfThen();
  const it = await device(t, { github: hub, date: '2027-01-02T20:45+01:00', timezoneId: 'Europe/Prague', before: page => page.evaluate(put, phone) });
  await it.sees('celebration', /40 questions/); await it.press('Done');
  await it.sees('goal', 'Done for today');
  assert.deepEqual(await it.texts('lessonName'), ['1. First 16/18', '2. Second 0/2', 'Mine 1/1']);
  await it.sees('start', 'Continue 3 questions to see again, then 1. First · Together');
  await eventually(() => readAnswers(hub.files.get(mine)), all);
  assert.equal(hub.asked('git/blobs'), 0, 'no file comes again');
  await it.press('Settings'); await it.page.getByText('Connected to me/data.').waitFor(); await it.press('Back');
  await it.press(/^Continue/); await it.sees('question', 'Volba 3');
});

test('a new phone goes on from what was on GitHub in January 2027', async t => {
  const hub = githubOfThen();
  const it = await device(t, { github: hub, date: '2027-01-02T20:45+01:00', timezoneId: 'Europe/Prague' });
  await it.connect();
  assert.deepEqual(await it.texts('lessonName'), ['1. First 13/18', '2. Second 0/2', 'Mine 1/1']);
  await it.sees('goal', '37 of 40 today');
});

test('the file with the answers of a device is still written in the same way', () => {
  assert.equal(writeAnswers('e3c91a29', readAnswers(files[mine].text)), files[mine].text);
});
