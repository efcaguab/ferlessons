// The sound of a right answer, and the voice that says the answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { device, eventually } from './helpers/device.js';
import { exercise, githubWith, question, recording, section } from './helpers/lessons.js';

test('only a right answer makes a sound, and not through a recording or in a speaking exercise', async t => {
  const sky = n => Array.from({ length: n }, (_, i) => question(`${i + 1}`, 'Nebe', 'modré'));
  const it = await device(t, { github: githubWith([section('S', [
    exercise('a', { kind: 'type', options: undefined, items: sky(3) }),
    exercise('b', { options: ['modré', 'bílé'], audio: 'a.mp3', items: sky(2) }),
    exercise('c', { kind: 'self', options: undefined, items: sky(1) })])]) });
  await it.connect(); await it.press(/^Start/);
  const write = async text => { await it.write(text); await it.press('Check'); return it.colour(); };
  assert.equal(await write('bílé'), 'red'); assert.equal(await it.waves(), 0); await it.press('Next');
  assert.equal(await write('modre'), 'none'); assert.equal(await it.waves(), 0); await it.press('Next');
  assert.equal(await write('modré'), 'green'); assert.equal(await it.waves(), 6, 'two notes of three waves'); await it.press('Next');
  await it.press('Play'); await it.press('modré'); assert.equal(await it.verdict(), 'Right'); assert.equal(await it.waves(), 6); await it.press('Next');
  await it.press('Pause'); await it.press('modré'); assert.equal(await it.waves(), 12); await it.press('Next');
  // The missed one comes back after four others: here that is before the last exercise.
  assert.equal(await write('modré'), 'green'); assert.equal(await it.waves(), 18); await it.press('Next');
  await it.press('Show an example answer'); await it.press('Got it'); await it.sees('title', '3 of 5');
  assert.equal(await it.waves(), 18);
});

test('the sound of a right answer is two notes up, and that of the goal four, and then it is quiet', async t => {
  const it = await device(t), pitches = [784, 988, 1175, 1568];  // the G above middle C, B, D, and the next G
  // Plays it into a file instead of the air, and looks at every 50 milliseconds: which of these pitches is the loudest.
  // Returns them in order, when it is quiet again, and how loud it was at most.
  const listen = async name => {
    await it.reopen();
    const [loudest, moments] = await it.page.evaluate(async ([name, pitches]) => {
      const rate = 44100, moment = rate / 20;
      let file; window.AudioContext = class { constructor() { return file = new OfflineAudioContext(1, rate, rate); } };  // for one second
      (await import('/sound.js'))[name]();
      const wave = (await file.startRendering()).getChannelData(0);
      // How much of this pitch there is in the 50 milliseconds from here on: how far they go along with a wave of that pitch.
      const loud = (pitch, from) => {
        let a = 0, b = 0;
        for (let i = from; i < from + moment; i++) {
          const at = 2 * Math.PI * pitch * i / rate;
          a += wave[i] * Math.cos(at); b += wave[i] * Math.sin(at);
        }
        return Math.hypot(a, b) / moment;
      };
      const moments = Array.from({ length: 20 }, (_, i) => {
        const all = pitches.map(pitch => loud(pitch, i * moment)), most = Math.max(...all);
        return most > 0.001 && pitches[all.indexOf(most)];  // false when it is quiet
      });
      return [Math.max(...wave), moments];
    }, [name, pitches]);
    return { notes: moments.filter((m, i) => m && m !== moments[i - 1]), quiet: moments.indexOf(false) * 50, loudest };
  };
  const right = await listen('playRight'), goal = await listen('playGoal');
  assert.deepEqual(right.notes, [784, 1175]);
  assert(right.quiet > 200 && right.quiet <= 450, `the voice comes after 450 milliseconds: ${right.quiet}`);
  assert.deepEqual(goal.notes, [784, 988, 1175, 1568]);
  for (const { loudest } of [right, goal]) assert(loudest > 0.2 && loudest < 0.7, `how loud: ${loudest}`);
});

test('the sound waits for a slow start as in Safari, and works again after another app or a call', async t => {
  const it = await device(t, { colorScheme: 'dark' });
  // In Safari a new one is “suspended” until the app asks it to start, and for a moment after that. A call can leave it stuck.
  await it.page.evaluate(() => {
    window.made = [];
    window.AudioContext = class extends AudioContext {
      constructor() { super(); window.made.push(this); }
      resume() { this.asked ??= performance.now(); return super.resume(); }
      get state() { return this.stuck || !(performance.now() - this.asked > 300) ? 'suspended' : super.state; }
      createOscillator() { window.used = this; return super.createOscillator(); }
      close() { this.closed = true; return super.close(); }
    };
  });
  // How many were made, how many are closed, and whether the last notes came from one that is open and was asked to start.
  const look = () => it.page.evaluate(() => [window.made.length, window.made.filter(a => a.closed).length, Boolean(window.used?.asked && !window.used.closed)]);
  await it.press(/^Start/); assert.deepEqual(await look(), [1, 0, false], 'ready from the first tap on');
  await it.press('red'); assert.equal(await it.colour(), 'green');
  await it.press('Next'); assert.deepEqual(await look(), [1, 0, true]);
  await it.press('black'); assert.equal(await it.colour(), 'red'); await it.press('Next');
  await it.leave(); await it.comeBack();
  assert.deepEqual(await look(), [1, 1, false]);
  await it.write('jsme'); await it.press('Check'); assert.equal(await it.verdict(), 'Right');
  await it.press('Next'); assert.deepEqual(await look(), [2, 1, true]);
  await it.page.evaluate(() => { window.made.at(-1).stuck = true; }); await it.page.waitForTimeout(1000);
  await it.write('je'); await it.write('jsou', 'Gap 2'); await it.press('Check'); assert.equal(await it.verdict(), 'Right');
  assert.deepEqual(await look(), [3, 2, true]);
});

test('a recording plays on while you answer its questions, and stops when they are over', async t => {
  const exercises = [exercise('a', { audio: 'a.mp3' }), exercise('b', { audio: 'a.mp3', items: [question('1', 'Tři', 'ano')] })];
  const it = await device(t, { github: githubWith([section('S', exercises)]) });
  await it.connect(); await it.press(/^Start/);
  await it.press('Play'); await it.press('ano'); await it.press('Next'); await it.sees('question', 'Dva');
  assert.deepEqual(await it.playing(), ['the sound']);
  await it.press('ne'); await it.press('Next'); await it.sees('task', 'Task b');
  assert.deepEqual(await it.playing(), [], 'another exercise, so it starts when you want');
  await it.press('Play'); await it.press('ano'); await it.press('Next'); await it.sees('title', '3 of 3');
  assert.deepEqual(await it.playing(), [], 'the end');
});

test('without sound on the device, answers still count', async t => {
  const it = await device(t);
  await it.page.evaluate(() => { window.AudioContext = class { constructor() { throw new Error('no sound'); } }; });
  await it.press(/^Start/); await it.press('red'); assert.equal(await it.verdict(), 'Right');
});

test('the voice says the answer after you answer, but not in a test or through a recording', async t => {
  const sky = (id, voices, more) => exercise(id, {
    options: ['modré', 'bílé'], items: voices.map((voice, i) => ({ ...question(`${i}`, 'Nebe je {}.', 'modré'), voice })), ...more,
  });
  const files = Object.fromEntries(['one', 'two', 'three', 'four', 'five'].map(name => [`courses/c/l1/${name}.mp3`, name]));
  const it = await device(t, { github: githubWith([
    section('S', [
      sky('a', ['one.mp3', 'two.mp3', 'gone.mp3']), sky('b', [undefined]), sky('c', ['three.mp3'], { kind: 'self', options: undefined }),
      sky('d', ['four.mp3'], { audio: 'a.mp3' })]),
    section('T', [sky('e', ['five.mp3'])], { test: true })], files) }), hear = it.button('Hear it');
  await it.connect();
  await it.press(/^Start/); assert.deepEqual(await it.listen(), []);
  await it.press('modré'); assert.deepEqual(await it.listen(), ['notes', 'one']);
  assert(await it.page.evaluate(() => window.heard.at(-1).at - window.heard[0].at) >= 440, 'after the two notes');
  await it.press('Hear it'); assert.deepEqual(await it.heard(), ['notes', 'one', 'one']);
  await it.press('Next'); await it.press('bílé'); assert.deepEqual(await it.listen(), ['notes', 'one', 'one', 'two'], 'also after a miss');
  await it.press('Next'); await it.press('modré'); assert.equal(await it.verdict(), 'Right'); assert.equal(await hear.count(), 0, 'not on the device');
  await it.press('Next'); await it.press('modré'); assert.equal(await hear.count(), 0, 'without a voice');
  await it.press('Next'); await it.press('Show an example answer'); await hear.waitFor();
  assert.deepEqual(await it.listen(), ['notes', 'one', 'one', 'two', 'notes', 'three']); await it.press('Got it');
  await it.sees('task', 'Task d'); await it.press('Play');
  await it.press('modré'); assert.equal((await it.listen()).at(-1), 'the sound', 'not through the recording');
  await it.press('Hear it'); assert.deepEqual(await it.playing(), ['four'], 'and the recording stops');
  await it.press('Next'); await it.press('modré'); await it.press('Next');  // the missed one
  await it.sees('task', 'Task e'); await it.press('bílé'); await it.listen(); assert.equal(await hear.count(), 0);
  await it.press('Next'); await it.sees('title', '0 of 1'); assert(!(await it.listen()).includes('five'), 'nothing in a test');
  await it.press('Practise what you missed'); await it.press('modré'); assert.equal((await it.listen()).at(-1), 'five', 'and like all others after it');
});

test('going on at once leaves the voice behind', async t => {
  const items = ['1', '2'].map(id => ({ ...question(id, `Otázka ${id}`, 'ano'), voice: 'v.mp3' }));
  const it = await device(t, { github: githubWith([section('S', [exercise('a', { items })])]) });
  await it.connect(); await it.press(/^Start/); await it.sees('question', 'Otázka 1'); await it.listen();
  await it.button('ano').press('Enter'); await it.button('Next').press('Enter'); await it.sees('question', 'Otázka 2');
  assert.deepEqual(await it.listen(), ['notes']);
});

test('the voice stops when you stop, play the recording or leave the app, and a speaking question in a test has none', async t => {
  const items = [{ ...question('1', 'Nebe?', 'ano'), voice: 'v.mp3' }];
  const it = await device(t, { github: githubWith([
    section('S', [exercise('a', { task: 'Alone', items }), exercise('b', { task: 'Recorded', audio: 'a.mp3', items })]),
    section('T', [exercise('s', { task: 'Speak', kind: 'self', options: undefined, items })], { test: true })]) });
  await it.connect();
  await it.press(/Alone/); await it.listen();
  await it.button('ano').press('Enter'); await it.button('Stop').press('Enter'); assert.deepEqual(await it.listen(), ['notes'], 'stopped while it waits');
  await it.press(/Alone/); await it.listen();
  await it.press('ne'); assert.deepEqual(await it.playing(), ['a voice'], 'at once after a miss');
  await it.leave(); assert.deepEqual(await it.playing(), [], 'another app'); await it.comeBack();
  await it.press('Hear it'); assert.deepEqual(await it.playing(), ['a voice'], 'works after that');
  await it.press('Stop'); assert.deepEqual(await it.playing(), []);
  await it.press(/Recorded/); await it.listen();
  await it.button('ano').press('Enter'); await it.press('Play'); await it.listen();
  assert.deepEqual(await it.playing(), ['the sound'], 'the recording starts while it waits');
  await it.press('Stop'); await it.press(/Speak/); await it.listen();
  await it.press('Show an example answer'); await it.listen(); assert.deepEqual(await it.playing(), [], 'in a test');
});

test('the speaker at the top turns off what plays by itself, and keeps it off', async t => {
  const items = ['1', '2', '3', '4', '5', '6'].map(id => ({ ...question(id, `Otázka ${id} {}`, 'ano'), voice: 'v.mp3', image: 'a.jpg' }));
  const it = await device(t, { github: githubWith([section('S', [exercise('a', { items })])]) });
  await it.connect(); await it.press(/^Start/);
  await it.press('ano'); await it.press('Hear it'); await it.press('Sound'); assert.deepEqual(await it.playing(), [], 'stops at once');
  await it.press('Next'); const before = await it.listen();
  await it.press('ano'); assert.deepEqual(await it.listen(), before); await it.press('Next'); await it.press('ne'); assert.deepEqual(await it.listen(), before);
  await it.press('Hear it'); assert.deepEqual(await it.playing(), ['a voice'], 'what you tap always plays');
  await it.reopen(); await it.press(/^Continue/); await it.press('ano'); assert.deepEqual(await it.listen(), [], 'as you left it');
  await it.press('Next'); await it.press('Sound'); await it.press('ano'); assert.deepEqual(await it.listen(), ['notes', 'a voice']);
  await it.reopen(); await it.press(/^Continue/); await it.press('ano'); assert.deepEqual(await it.listen(), ['notes', 'a voice']);
});

test('on an iPhone, what you tap to hear plays alone and in silent mode, and what plays by itself does not', async t => {
  const items = ['1', '2', '3', '4'].map(id => ({ ...question(id, `Otázka ${id} {}`, 'ano'), voice: 'v.mp3' }));
  const it = await device(t, { github: githubWith([section('S', [exercise('a', { audio: 'a.mp3', items })])]) }), heard = () => it.heard({ silent: true });
  await it.connect(); await it.press(/^Start/);
  await it.row(1).press('ano'); assert.deepEqual(await it.listen(), ['notes', 'a voice']); assert.deepEqual(await heard(), []);
  await it.press('Play'); assert.deepEqual(await heard(), ['the sound']);
  const asks = () => it.page.evaluate(() => navigator.audioSession.type); assert.equal(await asks(), 'playback'); await it.press('Pause'); await eventually(asks, 'ambient');  // or your own music stays off
  await it.row(2).press('ano'); assert.equal((await it.listen()).length, 5); assert.deepEqual(await heard(), ['the sound'], 'when the recording stops, it is as before');
  for (const button of [it.row(1).button('Hear it'), it.row(2).button('Hear it'), it.button('Play'), it.row(1).button('Hear it')]) await it.tap(button);
  await it.row(3).press('ano'); assert.equal((await it.listen()).length, 11);
  assert.deepEqual(await heard(), ['the sound', 'a voice', 'a voice', 'the sound', 'a voice'], 'not the notes that come right after it');
});

test('the player says where you are, goes back five seconds, and plays slower', async t => {
  const exercises = ['a', 'b'].map(id => exercise(id, { audio: 'minute.wav', items: [question('1', 'Co?', 'ano')] }));
  const it = await device(t, { github: githubWith([section('S', exercises)], { 'courses/c/l1/minute.wav': recording(60) }) });
  await it.connect(); await it.press(/^Start/);
  await it.sees('playerAt', '1:00'); assert.equal(await it.speed(), 1);
  await it.write('30', 'Place in the recording'); await it.sees('playerAt', '0:30');
  await it.press('Back 5 seconds'); await it.sees('playerAt', '0:25'); await it.button('Pause').waitFor();
  await it.twice(it.button('Back 5 seconds'), 20); await it.sees('playerAt', '0:15');
  await it.write('3', 'Place in the recording'); await it.press('Back 5 seconds'); await it.sees('playerAt', '1:00');
  await it.press('Pause'); await it.button('Play').waitFor(); assert.deepEqual(await it.playing(), []);
  await it.press('Speed 1×'); assert.equal(await it.speed(), 0.8);
  await it.press('ano'); await it.press('Next'); await it.sees('task', 'Task b'); await it.sees('playerAt', '1:00'); assert.equal(await it.speed(), 0.8, 'as you left it');
  await it.press('Speed 0.8×'); await it.press('Speed 0.6×'); assert.equal(await it.speed(), 1);
});

test('when you can’t listen now, one tap skips what needs sound', async t => {
  const four = ['1', '2', '3', '4'].map(id => question(id, `Otázka ${id}`, 'ano')), sound = (id, more) => exercise(id, { audio: 'a.mp3', listen: true, items: four.slice(0, 1), ...more });
  const it = await device(t, { github: githubWith([section('S', [exercise('a', { audio: 'a.mp3', items: four.slice(0, 1) }), sound('b'), sound('s', { kind: 'self', options: undefined }), sound('c'), sound('d', { items: four }), exercise('e', { items: four.slice(0, 1) }), sound('f', { items: four })])]) });
  const skip = it.button('Can’t listen now? Skip this');
  await it.connect(); await it.press(/^Start/); await it.sees('task', 'Task a'); assert.equal(await skip.count(), 0, 'this one can do without');
  await it.press('ano'); await it.press('Next'); await it.sees('task', 'Task b'); await skip.waitFor(); await it.press('ano'); assert.equal(await skip.count(), 0, 'too late for that');
  await it.press('Next'); await it.sees('task', 'Task s'); await skip.waitFor(); await it.press('Show an example answer'); assert.equal(await skip.count(), 0, 'nor after the example'); await it.press('Got it');
  await it.sees('task', 'Task c'); await it.tap(skip); await it.sees('task', 'Task e'); await it.press('ano'); await it.press('Next');
  await it.sees('task', 'Task f'); assert.equal(await skip.count(), 0, 'the button at the bottom does this'); await it.press('Skip this exercise');
  await it.sees('title', '3 of 3'); await it.sees('context', 'You skipped 9 questions.'); await it.press('Done');
  await it.press(/^Continue/); await it.sees('task', 'Task c');
});
