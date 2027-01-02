// The questions of a lesson, the form in which answers are saved, and how the answers of several devices go together.
// No browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeAnswers, questionsIn, readAnswers, typeOf, writeAnswers } from '../format.js';
import { anyOf, chance } from './helpers/chance.js';

test('a question has a key made of the ids, and its own choices or those of its exercise', () => {
  const a = { id: 'a', kind: 'pick', options: ['ano', 'ne'], items: [{ id: '1', q: 'Jedna' }, { id: '2', q: 'Dva', options: ['on', 'ona'] }] };
  const b = { id: 'b', kind: 'type', items: [{ id: '1', q: 'Tři' }] };
  const lesson = { id: 'l03', sections: [{ title: 'S', exercises: [a] }, { title: 'T', exercises: [b] }] }, questions = questionsIn({ id: 'czech' }, lesson);
  assert.deepEqual(questions.map(q => [q.key, q.q, q.options]),
    [['czech/l03/a/1', 'Jedna', ['ano', 'ne']], ['czech/l03/a/2', 'Dva', ['on', 'ona']], ['czech/l03/b/1', 'Tři', []]]);
  assert(questions[2].exercise === b && questions[2].section === lesson.sections[1] && questions[2].lesson === lesson);
});

test('the browser hears what kind of file it gets', () => {
  const types = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav',
  };
  for (const [name, type] of Object.entries(types)) assert.equal(typeOf(`images/a.b.${name}`), type);
  assert.deepEqual(['notes.txt', 'README'].map(typeOf), ['', ''], 'the app has no use for these');
});

test('answers survive a file, and two devices go together', () => {
  const one = [{ q: 'x', t: 1, r: 'right' }], two = [{ q: 'x', t: 1, r: 'wrong' }, { q: 'y', t: 0, r: 'wrong', a: '“č”' }];
  assert.deepEqual(readAnswers(writeAnswers('d', two)), two);
  assert.deepEqual(readAnswers(writeAnswers('d', [])), []);
  const odd = [{ q: 'x', t: 1, r: 'wrong', a: 'a "b" \\ c\nd\u2028 🍺 / }' }];
  assert.deepEqual(readAnswers(writeAnswers('d', odd)), odd);
  assert.equal(writeAnswers('d', two).split('\n').filter(line => line.includes('"q"')).length, 2, 'one answer on a line, so that a change is easy to read');
  assert.deepEqual(mergeAnswers(one, two), [two[1], one[0]]);
});

test('a damaged answer in a file is left out, and a file from a newer version is not read', () => {
  const good = { q: 'x', t: 1, r: 'right' }, file = (format, ...answers) => JSON.stringify({ format, device: 'd', answers });
  assert.deepEqual(readAnswers(file(1, null, good, {}, { ...good, q: 5 }, { ...good, t: '1' }, { q: 'x', t: 1 })), [good]);
  assert.throws(() => readAnswers(file(2, good)), /newer version/);
});

test('an answer that was counted as right on another device is right here too', () => {
  const miss = { q: 'a', t: 1, r: 'wrong' }, right = { q: 'a', t: 1, r: 'right' };
  for (const lists of [[[miss], [right]], [[right], [miss]]]) assert.deepEqual(mergeAnswers(...lists), [right]);
});

test('however devices go together, nothing is lost, each answer is there once, and right stays right', () => {
  const plain = answers => answers.map(({ q, t, r }) => `${t} ${q} ${r}`);
  for (let seed = 1; seed <= 300; seed++) {
    const random = chance(seed), given = Array.from({ length: 12 }, (_, i) => ({ q: anyOf(['x', 'y'], random), t: Math.floor(random() * 6), r: 'wrong', a: `${i}` }));
    // Each device has some of them, and on each one some may be counted as right.
    const lists = Array.from({ length: 3 }, () => given.filter(() => random() < 0.6)
      .map(({ q, t, ...rest }) => random() < 0.3 ? { q, t, r: 'right' } : { q, t, ...rest }));
    const all = mergeAnswers(...lists), ids = new Set(lists.flat().map(a => `${a.t} ${a.q}`));
    assert.deepEqual([all.length, new Set(all.map(a => `${a.t} ${a.q}`))], [ids.size, ids]);
    assert(all.every((a, i) => !i || all[i - 1].t <= a.t), 'the oldest first');
    for (const a of all) assert.equal(a.r, lists.flat().some(b => b.t === a.t && b.q === a.q && b.r === 'right') ? 'right' : 'wrong');
    assert.deepEqual(plain(mergeAnswers(...lists.reverse())).sort(), plain(all).sort(), 'in any order');
    assert.deepEqual(mergeAnswers(all, ...lists), all, 'once more changes nothing');
  }
});
