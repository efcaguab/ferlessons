// Someone who taps on anything, such as a child who has found the phone. Nothing may break by it, and no answer may get lost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anyOf, chance } from './helpers/chance.js';
import { device } from './helpers/device.js';
import { answersOf, exercise, githubWith, question, section } from './helpers/lessons.js';

const NOON = new Date(2027, 0, 6, 12).getTime();
// All kinds of questions, alone, several on a screen, and in a test.
const many = (n, q, ...a) => Array.from({ length: n }, (_, i) => ({ ...question(`${i + 1}`, `${q} ${i + 1}`, ...a), voice: 'v.mp3' }));
const write = { kind: 'type', options: undefined }, speak = { kind: 'self', options: undefined }, order = { kind: 'order', options: undefined };
const lesson = () => [
  section('Alone', [
    exercise('a', { audio: 'a.mp3', note: 'A rule.', items: many(3, 'Volba', 'ano') }),
    exercise('b', { items: many(2, '{} nebo {}', 'ano', 'ne') }),
    exercise('c', { ...order, items: many(1, 'Pořadí', '– A', '– B', '– C') }),
    exercise('d', { ...speak, write: ['jídlo', 'pití'], items: many(2, 'Mluvte', 'Ano.') }),
  ]),
  section('Together', [
    exercise('e', { items: many(5, 'Volba {}', 'ne') }),
    exercise('f', { ...write, items: many(4, 'Slovo {}', 'čaj') }),
    exercise('g', { ...speak, items: many(4, 'Cena', 'sto korun') }),
  ]),
  section('The test', [
    exercise('h', { items: many(2, 'Volba', 'ano') }),
    exercise('i', { ...write, items: many(2, 'Slovo', 'čaj') }),
    exercise('j', { ...order, items: many(1, 'Pořadí', '– A', '– B') }),
    exercise('k', { ...speak, items: many(1, 'Mluvte', 'Ano.') }),
  ], { test: true }),
];

for (const seed of [1, 2]) {
  test(`whatever you tap, the first screen is the same after closing the app, and on another phone (${seed})`, async t => {
    const today = Array.from({ length: 30 }, (_, i) => ({ q: `c/l1/old/${i}`, t: NOON - 1000 + i, r: 'right' }));  // so that the goal is met on the way
    const hub = githubWith(lesson(), answersOf('other', today)), random = chance(seed), it = await device(t, { github: hub, date: NOON });
    const firstScreen = async it => [await it.read('start'), await it.read('goal'), await it.texts('lessonName')];
    await it.connect();
    // 300 taps, and more when too little is on GitHub by then, because chance can keep you busy on one screen for long.
    const done = [], isEnough = () => hub.answers().length > today.length + 30;
    while (done.length < 300 || !isEnough() && done.length < 2000) done.push(await it.tapAnything(random, ['ano', 'čaj', 'caj', '']));
    await it.goHome(); await it.sync();
    await it.press(/^Wednesday/);  // about today again: an earlier day that you look at isn’t kept when the app closes
    const now = await firstScreen(it);
    assert(isEnough(), `too little was answered: ${done.join(', ')}`);
    await it.reopen(); await it.sees('lessonName', 'First'); assert.deepEqual(await firstScreen(it), now, done.join(', '));
    const other = await device(t, { github: hub, date: NOON });
    await other.connect(); assert.deepEqual(await firstScreen(other), now, done.join(', '));
  });
}
