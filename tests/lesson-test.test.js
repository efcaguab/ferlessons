// A test in a lesson: nothing about right or wrong until its end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device, eventually } from './helpers/device.js';
import { exercise, githubWith, question, section } from './helpers/lessons.js';

// A lesson with a question before the test, a test of three questions, and one after it.
const withTest = () => {
  const ask = (id, items) => [exercise(id, { note: `Rule ${id}`, unkeyed: true, from: 'Who wrote it.', items })];
  return githubWith([
    section('Before', ask('a', [question('1', 'Před', 'ano')])),
    section('The test', ask('t', [question('1', 'Jedna', 'ano'), question('2', 'Dva', 'ano'), question('3', 'Tři', 'ne')]), { test: true }),
    section('After', ask('z', [question('1', 'Po', 'ano')]))]);
};

test('a test gives nothing away until the end, then asks the misses again', async t => {
  const hub = withTest(), it = await device(t, { github: hub }), screen = () => it.page.locator('body').innerText();
  await it.connect(); await it.press(/^Start/);
  await it.press('ne'); assert.equal(await it.verdict(), 'Not yet'); await it.sees('rule', 'Rule a');
  assert.doesNotMatch(await screen(), /Who wrote it/);
  await it.press('Next'); await it.sees('question', 'Před'); await it.press('ano'); await it.press('Next');  // put right before the test, not in it
  const waves = await it.waves();
  await it.sees('context', /results at the end/); assert.deepEqual(await it.texts('place'), ['p. 1 · 1 of 3']);
  // Answers, and returns how that looks, without what you chose.
  const choose = async answer => {
    await it.press(answer); assert.deepEqual(await it.texts('chosen'), [answer]);
    for (const part of ['verdict', 'right', 'wrong', 'sign']) assert.equal(await it.count(part), 0, part);
    assert.doesNotMatch(await screen(), /Right|Not yet|Rule t/);
    return (await it.look('chosen')).replace(answer, '…');
  };
  assert(await it.button('Next').isDisabled()); const wrong = await choose('ne');
  assert.equal(await choose('ano'), wrong, 'a right answer looks the same'); await it.press('Next');  // another tap changes it
  await it.sees('question', 'Dva'); await choose('ne'); await it.press('Next');
  await it.sees('question', 'Tři'); await choose('ano');
  assert.equal(await it.waves(), waves, 'no sound');
  await it.press('Next'); await it.sees('title', '1 of 3'); assert.deepEqual(await it.texts('place'), [], 'nothing of the exercise');
  assert.deepEqual(await it.texts('solution'), ['Dva → ano', 'Tři → ne']); assert.doesNotMatch(await screen(), /Who wrote it/);
  await it.part('missed').last().getByRole('button', { name: 'Count as right' }).click(); await it.sees('title', '2 of 3');
  await it.press('Practise what you missed');
  await it.sees('question', 'Dva'); await it.press('ne'); assert.equal(await it.verdict(), 'Not yet'); await it.sees('rule', 'Rule t');
  await it.press('Next'); await it.sees('question', 'Po'); await it.press('ano'); await it.press('Next');
  await it.sees('question', 'Dva'); await it.press('ano'); assert.equal(await it.verdict(), 'Right'); await it.press('Next');
  await it.sees('title', '1 of 2'); await it.press('Done');
  await eventually(() => hub.answersTo('c/l1/t/3').map(a => a.r), ['right']);
});

test('a test that you stop half way goes on later, and its misses wait until the end', async t => {
  const it = await device(t, { github: withTest() });
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next');
  await it.press('ne'); await it.press('Next'); await it.sees('question', 'Dva'); await it.press('ne');
  await it.press('Stop');  // without “Next”, so it doesn’t count
  await it.sees('start', /^Continue First · The test$/);
  await it.press(/^Continue/); await it.sees('question', 'Dva'); await it.press('ano'); await it.press('Next'); await it.press('ne'); await it.press('Next');
  await it.sees('title', '2 of 3'); await it.sees('missed', /Jedna → ano.*You chose: ne/); await it.press('Stop');
  await it.sees('start', /^Continue 1 question to review, then First · After$/); await it.press(/^Continue/); await it.sees('question', 'Jedna'); await it.press('ano'); await it.sees('verdict', 'Right');
  await it.press('Next'); await it.sees('question', 'Po'); await it.press('Stop');
  // Taking it again leaves no trace until its end.
  await it.sees('lesson', /First/); await it.press(/Task t/);
  await it.press('ne'); await it.press('Next'); await it.sees('question', 'Dva'); await it.press('Stop');
  await it.sees('lesson', /First/); assert.doesNotMatch((await it.texts('start')).join(), /again/);
  await it.press(/Task t/); for (const answer of ['ne', 'ano', 'ne']) { await it.press(answer); await it.press('Next'); }
  await it.sees('title', '2 of 3'); await it.press('Count as right'); await it.sees('title', '3 of 3');
});

test('a test with all kinds: answers can be changed, and speaking can be last', async t => {
  const many = Array.from({ length: 14 }, (_, i) => `slovo ${i}`);
  const it = await device(t, { github: githubWith([section('The test', [
    exercise('p', { options: many, items: [question('1', 'Jedna', 'slovo 3')] }),
    exercise('g', { items: [question('1', '{}, nebo {}?', 'ano', 'ne')] }),
    exercise('w', { kind: 'type', options: undefined, items: [question('1', '{} a {}', 'káva', 'čaj')] }),
    exercise('o', { kind: 'order', options: undefined, items: [question('1', '', '– A', '– B')] }),
    exercise('s', { kind: 'self', options: undefined, items: [question('1', 'Mluvte')] })], { test: true })]) });
  await it.connect(); await it.press(/^Start/);
  await it.sees('question', 'Jedna'); await it.tap(it.part('choice').last()); await it.press('slovo 3'); await it.press('Next');
  await it.press('ne'); await it.press('ano'); await it.press('Gap 1: ne'); await it.press('Gap 2: ano'); assert(await it.button('Next').isDisabled());
  await it.press('ano'); await it.press('ne'); await it.press('Next');
  await it.sees('question', /^\s*a\s*$/); await it.write('kava'); await it.write('caj', 'Gap 2'); await it.write('čaj', 'Gap 2'); await it.press('Next');
  await it.press('– B'); await it.press('– A'); assert.deepEqual((await it.texts('number')).sort(), ['1', '2']);
  await it.press('Next'); await it.sees('question', 'Mluvte'); await it.press('Stop');
  await it.press(/^Continue/); await it.press('Got it');  // only the speaking question was left
  await it.sees('title', '2 of 4');
  assert.deepEqual(await it.texts('missed'), ['káva a čaj Check the accents You wrote: kava / čaj Count as right', '1. – A 2. – B Count as right']);
  await it.press('Practise what you missed');  // only what was wrong. The accents come back tomorrow
  await it.press('– A'); await it.press('– B'); await it.press('Check'); await it.press('Next'); await it.sees('title', 'All done'); await it.press('Done');
});

test('when only accents were wrong in a test, there is nothing to practise again yet', async t => {
  const write = exercise('w', { kind: 'type', options: undefined, items: [question('1', 'Co pijete?', 'káva')] });
  const it = await device(t, { github: githubWith([section('The test', [write], { test: true })]) });
  await it.connect(); await it.press(/^Start/); await it.write('kava'); await it.press('Next');
  await it.sees('title', '0 of 1'); assert.equal(await it.button('Practise what you missed').count(), 0);
  await it.press('Done'); await it.sees('start', 'All done for today');
});

test('a test without misses ends on the first screen, and one with only speaking has no score', async t => {
  const talk = { kind: 'self', options: undefined, items: [question('1', 'Mluvte')] };
  const it = await device(t, { github: githubWith([
    section('The test', [exercise('e', { audio: 'a.mp3', items: [question('1', 'Jedna', 'ano')] })], { test: true }),
    section('Talking', [exercise('s', talk)], { test: true }),
  ]) });
  await it.connect(); await it.unfold('Talking'); await it.press(/Task s/); await it.press('Got it'); await it.sees('title', 'All done');
  await it.press('Done');
  await it.sees('lessonName', 'First'); await it.press(/^Continue/); await it.press('Play'); await it.press('ano'); await it.press('Next');
  await it.sees('title', '1 of 1'); assert.equal(await it.read('context'), 'The test 1 of 1 right in this test');
  assert.deepEqual(await it.playing(), [], 'the recording isn’t on the screen any more');
  await it.press('Done'); await it.sees('start', 'All done for today');
});
