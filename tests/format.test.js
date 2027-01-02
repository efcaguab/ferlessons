// The form in which answers are saved, and how the answers of several devices go together. No browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readAnswers, together, writeAnswers } from '../format.js';

test('answers survive a file, and two devices go together', () => {
  const one = [{ q: 'x', t: 1, r: 'right' }], two = [{ q: 'x', t: 1, r: 'wrong' }, { q: 'y', t: 0, r: 'wrong', a: '“č”' }];
  assert.deepEqual(readAnswers(writeAnswers('d', two)), two);
  assert.deepEqual(readAnswers(writeAnswers('d', [])), []);
  assert.deepEqual(together(one, two), [two[1], one[0]]);
});

test('a damaged answer in a file is left out, and a file from a newer version is not read', () => {
  const good = { q: 'x', t: 1, r: 'right' }, file = (format, ...answers) => JSON.stringify({ format, device: 'd', answers });
  assert.deepEqual(readAnswers(file(1, null, good, {}, { ...good, q: 5 }, { ...good, t: '1' }, { q: 'x', t: 1 })), [good]);
  assert.throws(() => readAnswers(file(2, good)), /newer version/);
});

test('an answer that was counted as right on another device is right here too', () => {
  const miss = { q: 'a', t: 1, r: 'wrong' }, right = { q: 'a', t: 1, r: 'right' };
  for (const lists of [[[miss], [right]], [[right], [miss]]]) assert.deepEqual(together(...lists), [right]);
});
