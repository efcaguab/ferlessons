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
  await it.sees('context', /results at the end/); assert.deepEqual(await it.texts('place'), ['p. 1']);
  const quiet = async said => {
    await it.sees('verdict', said);
    assert.equal(await it.part('verdict').getAttribute('class'), null, 'without a colour');
    assert.doesNotMatch(await screen(), /Right|Not yet|Rule t/);
  };
  await it.press('ne'); await quiet('You chose: ne');
  await it.press('Change my answer'); await it.press('ano'); await quiet('You chose: ano'); await it.press('Next');
  await it.sees('question', 'Dva'); await it.press('ne'); await it.press('Next');
  await it.sees('question', 'Tři'); await it.press('ano'); await quiet('You chose: ano');
  assert.equal(await it.waves(), waves, 'no sound');
  await it.press('Next'); await it.sees('title', '1 of 3'); assert.deepEqual(await it.texts('place'), ['']);
  assert.deepEqual(await it.texts('solution'), ['Dva → ano', 'Tři → ne']); assert.doesNotMatch(await screen(), /Who wrote it/);
  await it.part('missed').last().getByRole('button', { name: 'Count as right' }).click(); await it.sees('title', '2 of 3');
  await it.press('Practise the misses');
  await it.sees('question', 'Dva'); await it.press('ne'); assert.equal(await it.verdict(), 'Not yet'); await it.sees('rule', 'Rule t');
  await it.press('Next'); await it.sees('question', 'Po'); await it.press('ano'); await it.press('Next');
  await it.sees('question', 'Dva'); await it.press('ano'); assert.equal(await it.verdict(), 'Right'); await it.press('Next');
  await it.sees('title', '1 of 2'); await it.press('Done');
  await eventually(() => hub.answersTo('c/l1/t/3').map(a => a.r), ['right']);
});

test('a test that you stop half way goes on later, and its misses wait until the end', async t => {
  const it = await device(t, { github: withTest() });
  await it.connect(); await it.press(/^Start/); await it.press('ano'); await it.press('Next');
  await it.press('ne'); await it.press('Next'); await it.sees('question', 'Dva'); await it.press('Stop');
  await it.sees('start', /^ContinueFirst · The test$/);
  await it.press(/^Continue/); await it.sees('question', 'Dva'); await it.press('ano'); await it.press('Next'); await it.press('ne'); await it.press('Next');
  await it.sees('title', '2 of 3'); await it.sees('missed', /Jedna → ano.*You chose: ne/); await it.press('Stop');
  await it.sees('start', /^Continue1 question to see again, thenFirst · After$/); await it.press(/^Continue/); await it.sees('question', 'Jedna'); await it.press('ano'); await it.sees('verdict', 'Right');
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
  await it.sees('question', 'Jedna');
  const shown = await it.texts('choice'); await it.press('slovo 3'); await it.press('Change my answer');
  assert.deepEqual(await it.texts('choice'), shown, 'the same choices'); assert.equal(await it.button('Next').count(), 0);
  await it.press('slovo 3'); await it.press('Next');
  await it.press('ne'); await it.press('ano'); await it.press('Check'); await it.press('Change my answer');
  await it.press('Gap 1: ne'); await it.press('Gap 2: ano'); await it.press('ano'); await it.press('ne'); await it.press('Check'); await it.press('Next');
  await it.write('kava'); await it.write('caj', 'Gap 2'); await it.press('Check'); await it.press('Change my answer');
  assert.equal(await it.page.getByLabel('Gap 1').inputValue(), 'kava');
  await it.write('čaj', 'Gap 2'); await it.press('Check'); await it.press('Next');
  await it.press('– B'); await it.press('– A'); await it.press('Check'); await it.press('Change my answer');
  assert.deepEqual(await it.texts('placed'), ['– B', '– A']);
  await it.press('Check'); await it.press('Next'); await it.sees('question', 'Mluvte'); await it.press('Stop');
  await it.press(/^Continue/); await it.press('Got it');  // only the speaking question was left
  await it.sees('title', '2 of 4'); await it.sees('missed', /káva.*Check the accents/); await it.press('Practise the misses');
  await it.press('– A'); await it.press('– B'); await it.press('Check'); await it.press('Next'); await it.sees('title', 'All done'); await it.press('Done');
});
