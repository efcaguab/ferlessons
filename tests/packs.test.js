// Packs: many small files of a lesson in one, so that it comes in with few requests. They may never bring in a wrong file,
// and everything has to work without them too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { FEW, packsFor, shaOf as shaInApp, unpack } from '../packs.js';
import { device, eventually } from './helpers/device.js';
import { shaOf } from './helpers/github.js';
import { course, exercise, githubWith, lesson, ONE, question, section } from './helpers/lessons.js';

// A lesson with a picture or a voice for each of these questions, and GitHub with it.
const MANY = 40, voice = i => `courses/c/l1/v${i}.mp3`, says = i => `voice ${i} `.repeat(10);
const items = Array.from({ length: MANY }, (_, i) => ({ ...question(`${i}`, `Question ${i}`, 'ano'), voice: `v${i}.mp3` }));
const voices = (from = 0, to = MANY) => Object.fromEntries(Array.from({ length: to - from }, (_, i) => [voice(from + i), says(from + i)]));
const many = files => githubWith([section('S', [exercise('e', { items, example: 'x', text: 'So that they come one at a time' })])], { ...voices(), ...files });
const blobs = hub => hub.log.filter(line => line.includes('git/blobs/')).length, packs = hub => [...hub.files.keys()].filter(path => path.endsWith('.pack'));
const asked = (hub, path) => hub.asked(shaOf(hub.files.get(path)));
// What the phone has: path → text.
const onPhone = it => it.page.evaluate(() => new Promise(done => {
  indexedDB.open('ferlessons').onsuccess = e => {
    const files = e.target.result.transaction('files').objectStore('files'), found = {};
    files.openCursor().onsuccess = async e => {
      const cursor = e.target.result;
      if (cursor) { found[cursor.key] = cursor.value; cursor.continue(); return; }
      for (const path in found) found[path] = await found[path].text();
      done(found);
    };
  };
}));
// Whether all of the lessons are there, exactly as on GitHub, and nothing else.
const lessons = files => Object.fromEntries(Object.entries(files).filter(([path]) => path.startsWith('courses/')).sort());
const complete = async (it, hub) => assert.deepEqual(lessons(await onPhone(it)), lessons(Object.fromEntries(hub.files)));

test('a lesson with packs comes in completely, with a few requests', async t => {
  const hub = many(), it = await device(t, { github: hub });
  hub.pack();
  await it.connect(); await complete(it, hub);
  assert.equal(blobs(hub), 4, 'the course, the lesson, the list of packs and one pack');
  await it.press(/^Start/); await it.press('ano');
  await eventually(async () => (await it.heard()).includes(says(0)), true);
  hub.log.length = 0; await it.press('Stop'); await it.sync();
  assert.equal(blobs(hub), 0, 'nothing comes twice');
});

test('without packs, a large lesson comes in too', async t => {
  const hub = many(), it = await device(t, { github: hub });
  await it.connect(); await complete(it, hub);
});

test('after a small change only that file comes in, also when the packs have the old one', async t => {
  const hub = many(), it = await device(t, { github: hub });
  hub.pack();
  await it.connect();
  hub.files.set(voice(3), 'a better voice'); hub.log.length = 0;
  await it.sync(); await complete(it, hub); assert.equal(blobs(hub), 1);
  const other = await device(t, { github: hub });
  await other.connect(); await complete(other, hub);
});

test('after many new files a phone that has the others gets only the new pack', async t => {
  const hub = many(), it = await device(t, { github: hub });
  hub.pack();
  await it.connect();
  for (const [path, text] of Object.entries(voices(MANY, MANY + 20))) hub.files.set(path, text);
  hub.pack(); hub.log.length = 0;
  await it.sync(); await complete(it, hub);
  assert.deepEqual(packs(hub).map(path => asked(hub, path)), [0, 1]);
  assert.equal(blobs(hub), 2);
});

test('what a broken pack should have comes in by itself', async t => {
  const broken = [
    hub => hub.files.set(packs(hub)[0], hub.files.get(packs(hub)[0]).replace('voice 7 ', 'voice ? ')),
    hub => hub.files.set(packs(hub)[0], hub.files.get(packs(hub)[0]).slice(0, 200)),
    hub => hub.files.delete(packs(hub)[0]),
    hub => hub.files.set('packs/c/l1/index.json', '{ broken'),
    hub => hub.files.set('packs/c/l1/index.json', 'null'),
    hub => hub.files.set('packs/c/l1/index.json', '{ "1.pack": 5 }'),
  ];
  for (const damage of broken) {
    const hub = many(), it = await device(t, { github: hub });
    hub.pack(); damage(hub);
    await it.connect(); await complete(it, hub); assert.equal(await it.count('notice'), 0);
  }
});

test('when the connection breaks off, what came in stays, and the rest comes later', async t => {
  const big = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [voice(i), `${i} `.repeat(30000).slice(0, 60000)]));
  const hub = many(big), it = await device(t, { github: hub });
  hub.pack(); assert.equal(packs(hub).length, 2);
  const [first, last] = packs(hub);
  hub.fail = path => path === `git/blobs/${shaOf(hub.files.get(last))}` ? 500 : 0;
  await it.connect(); await it.sees('notice', /GitHub error 500/);
  hub.fail = () => 0; hub.log.length = 0;
  await it.sync(); await complete(it, hub);
  assert.deepEqual([asked(hub, first), asked(hub, last)], [0, 1]);
});

test('the lesson is there to practise before its pack has come in', async t => {
  const hub = many(), it = await device(t, { github: hub });
  hub.pack();
  const go = hub.hold(hub.files.get(packs(hub)[0]));
  await it.tryToConnect(); await it.press('Back');
  await it.sees('lessonName', 'First'); await it.press(/^Start/); await it.sees('question', 'Question 0');
  go(); await eventually(async () => Object.keys(lessons(await onPhone(it))).length, MANY + 4);
});

test('a new lesson shows on the first screen before its sound has come in', async t => {
  const hub = githubWith(), it = await device(t, { github: hub });
  await it.connect();
  const files = { 'courses/c/course.json': course('l1', 'l2'), 'courses/c/l2/lesson.json': lesson('l2', 'Second', ONE), 'courses/c/l2/a.mp3': 'a slow sound' };
  for (const [path, text] of Object.entries(files)) hub.files.set(path, text);
  const go = hub.hold('a slow sound');
  await it.comeBack(); await it.sees('lessonName', 'Second');
  go(); await eventually(async () => 'courses/c/l2/a.mp3' in await onPhone(it), true);
});

test('files from a pack are what they say they are: a picture or a recording', async t => {
  const hub = many({ 'courses/c/l1/images/a.jpg': 'a picture' }), it = await device(t, { github: hub });
  hub.pack();
  await it.connect(); await complete(it, hub);
  const types = await it.page.evaluate(() => new Promise(done => {
    indexedDB.open('ferlessons').onsuccess = e => {
      const files = e.target.result.transaction('files').objectStore('files'), a = files.get('courses/c/l1/images/a.jpg'), b = files.get('courses/c/l1/v0.mp3');
      b.onsuccess = () => done([a.result.type, b.result.type]);
    };
  }));
  assert.deepEqual(types, ['image/jpeg', 'audio/mpeg']);
});

test('a pack may take long on a slow connection', async t => {
  const hub = many({ 'courses/c/l1/large.jpg': 'x'.repeat(199000) }), it = await device(t, { github: hub, date: '2027-01-02T12:00' });
  hub.pack();
  const [pack] = packs(hub), go = hub.hold(hub.files.get(pack));
  await it.tryToConnect(); await eventually(() => asked(hub, pack), 1);
  await it.page.clock.runFor(200000); go();
  await eventually(async () => Object.keys(lessons(await onPhone(it))).length, MANY + 5); assert.equal(asked(hub, pack), 1);
});

test('the packs of January 2027 can still be read', async () => {
  // Made by tools/pack.js of that time, and not to be changed: the private repository has packs in this form.
  const index = JSON.parse('{"1.pack":[\n["43dd47ea691c90a5fa7827892c70241913351963",3],\n["0d8f9d804c1b8f944b039b4d76c58c359bdb2f09",4]]}\n'), pack = new TextEncoder().encode('onedvě').buffer;
  const wanted = Object.values(index).flat().map(([sha]) => ({ sha })), [{ name, list }] = packsFor(wanted, index);
  assert.equal(name, '1.pack');
  assert.deepEqual([...await unpack(pack, list)].map(([sha, bytes]) => [sha, new TextDecoder().decode(bytes)]), [[shaOf('one'), 'one'], [shaOf('dvě'), 'dvě']]);
});

// ---------- Without a browser ----------

test('the app names files as git does, also when they aren’t text', async () => {
  for (const bytes of [Buffer.alloc(0), Buffer.from('ahoj, světe'), randomBytes(5000)]) {
    assert.equal(await shaInApp(new Uint8Array(bytes)), createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes])).digest('hex'));
  }
  assert.equal(await shaInApp(new Uint8Array()), 'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391');  // from git itself
});

test('unpacking gives every file back, byte for byte, and leaves out what is damaged', async () => {
  const files = [randomBytes(300), Buffer.alloc(0), randomBytes(1), randomBytes(70000)].map(b => new Uint8Array(b)), shas = await Promise.all(files.map(shaInApp));
  const list = files.map((f, i) => [shas[i], f.length]), pack = new Uint8Array(Buffer.concat(files));
  const found = async (pack, list) => [...await unpack(pack.buffer, list)].map(([sha, bytes]) => [shas.indexOf(sha), Buffer.compare(Buffer.from(bytes), files[shas.indexOf(sha)])]);
  assert.deepEqual(await found(pack, list), [[0, 0], [1, 0], [2, 0], [3, 0]]);
  const damaged = pack.slice(); damaged[300] ^= 1;  // the file with one byte
  assert.deepEqual(await found(damaged, list), [[0, 0], [1, 0], [3, 0]]);
  assert.deepEqual(await found(pack.slice(0, -1), list), [[0, 0], [1, 0], [2, 0]], 'cut off');
});

test('a pack is only worth it for more than a few files, and no file comes from two packs', () => {
  const files = Array.from({ length: 2 * FEW + 2 }, (_, i) => ({ sha: `s${i}` })), listed = (from, to) => files.slice(from, to).map(({ sha }) => [sha, 1]);
  const chosen = index => packsFor(files, index).map(({ name, files: [first, ...others] }) => [name, first.sha, others.length + 1]);
  assert.deepEqual(chosen({ a: listed(0, 3 * FEW).concat(Array.from({ length: FEW }, (_, i) => [`gone${i}`, 1])) }), [['a', 's0', 2 * FEW + 2]]);
  assert.deepEqual(chosen({ a: listed(0, FEW) }), [['a', 's0', FEW]], 'a small pack, when it is all needed');
  assert.deepEqual(chosen({ a: listed(0, 3).concat([['x', 1], ['y', 1], ['z', 1]]) }), [['a', 's0', 3]], 'or half of it');
  assert.deepEqual(chosen({ a: listed(0, 1) }), [], 'one file is as quick by itself');
  assert.deepEqual(chosen({ a: listed(0, FEW + 1) }), [['a', 's0', FEW + 1]]);
  assert.deepEqual(chosen({ a: listed(0, FEW + 1), b: listed(0, 2 * FEW + 2) }), [['a', 's0', FEW + 1], ['b', `s${FEW + 1}`, FEW + 1]]);
  const old = Array.from({ length: FEW + 1 }, (_, i) => [`old${i}`, 1]);
  assert.deepEqual(chosen({ a: [...listed(0, FEW), ...old] }), [], 'old files in a pack don’t count');
  const twins = files.map(() => ({ sha: 'same' }));
  assert.deepEqual(packsFor(twins, { a: [['same', 1]] })[0].files, twins, 'equal files all come from the one in the pack');
});

test('the tool leaves packs as they are, and makes a new one only for many new files', () => {
  const hub = many({ 'courses/c/l1/long.mp3': 'x'.repeat(200001), 'courses/c/l1/medium.mp3': 'x'.repeat(200000), 'courses/c/l1/images/a.jpg': 'a picture', 'courses/c/l1/.DS_Store': 'rubbish' });
  hub.pack();
  const packed = () => Object.fromEntries([...hub.files].filter(([path]) => path.startsWith('packs/'))), before = packed(), index = () => JSON.parse(hub.files.get('packs/c/l1/index.json'));
  assert.deepEqual(Object.keys(before).sort(), ['packs/c/l1/1.pack', 'packs/c/l1/index.json']);
  const shas = Object.values(index()).flat().map(([sha]) => sha);
  assert(shas.includes(shaOf(hub.files.get('courses/c/l1/images/a.jpg'))), 'also from a folder in the lesson');
  assert(shas.includes(shaOf(hub.files.get('courses/c/l1/medium.mp3'))));
  for (const path of ['courses/c/l1/long.mp3', 'courses/c/l1/lesson.json', 'courses/c/l1/.DS_Store']) assert(!shas.includes(shaOf(hub.files.get(path))), `${path} isn’t in a pack`);
  assert(shas.includes(shaOf(says(0))));
  hub.pack(); assert.deepEqual(packed(), before, 'a second time changes nothing');
  for (const [path, text] of Object.entries(voices(MANY, MANY + FEW))) hub.files.set(path, text);
  hub.pack(); assert.deepEqual(packed(), before, 'a few come by themselves');
  hub.files.set(voice(999), 'one more');
  hub.pack();
  assert.equal(hub.files.get('packs/c/l1/1.pack'), before['packs/c/l1/1.pack']);
  assert.equal(index()['2.pack'].length, FEW + 1);
});
