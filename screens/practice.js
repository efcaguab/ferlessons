// One question on the screen at a time, or all questions of an exercise when they are short (together.js), for as long as
// you like. Every answer is saved at once, so you can stop anywhere.
// A question that you miss comes back a few questions later, until you get it right. A test shows its results only at the end.
import { choicesFor, COMES_BACK, grade, isSet, MOST_CHOICES, shuffled } from '../rules.js';
import { playRight } from '../sound.js';
import * as store from '../store.js';
import { soon } from '../sync.js';
import * as voice from '../voice.js';
import { el, icon, plural } from './dom.js';
import { celebrate, countAnswers, goalLine } from './goal.js';
import { askTogether } from './together.js';

const MARIMBA = 450;  // the voice waits this long after a right answer, in milliseconds, so that the two don't mix
const VERDICTS = { right: 'Right', accents: 'Check the accents', wrong: 'Not yet' };

let round = 0;  // another number for each start, so that a slow picture can't end up in a later question
let player;  // the recording of the exercise
let settle = null;  // what to do before you leave a screen with several questions

export function leavePractice() { round++; player?.pause(); player = null; settle = null; voice.prepare(); }

// The app may not come back from the background, so what is on the screen is settled now.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') settle?.(); });

// Says the answer, and gives a button to hear it again. Nothing when the question has no recording of its own.
function sayIt(wait) {
  if (!voice.canSay()) return false;
  if (!player || player.paused) voice.say(wait);  // never through the recording of the exercise
  return el('button', { class: 'link hear', onclick: () => { player?.pause(); voice.say(); } }, icon('hear'), 'Hear it');
}

// `questions` is what to practise, in this order. In a review, questions from a test are like all others.
export function startPractice(screen, state, go, questions, { review = false } = {}) {
  const mine = ++round, queue = [...questions], missed = new Set(), { states } = state;
  let test = null;  // the section of the test you are in
  const sitting = new Map(), reported = new Set();  // question → answer in this test, and the tests whose results you have seen
  const partOf = section => state.courses.flatMap(c => c.lessons).flatMap(l => l.questions).filter(q => q.section === section);
  const takenBefore = section => { const all = partOf(section); return all.length > 0 && all.every(q => states.has(q.key)); };
  const inTest = q => Boolean(q.section.test) && !review, held = q => inTest(q) && !reported.has(q.section);
  // `skipped`: left without an answer on a screen with several. `scored`: the questions in the score at the end. Speaking and writing have no right answer, so they don't count, and a test has its own score.
  const scored = new Set(), skipped = new Set();
  const inSet = q => !review && !q.section.test && isSet(q.exercise);  // a review mixes exercises, so there it is always one at a time
  let shown = null;  // the exercise that is on the screen
  const goal = goalLine(state), context = el('div', { id: 'context' }), body = el('div', { id: 'question' }), foot = el('footer');
  const notice = el('p', { class: 'soft', role: 'status', hidden: true }, 'Your last answers aren’t saved yet. They are kept aside, and the app tries again with the next one.');
  screen.replaceChildren(el('header', {}, el('button', { class: 'round', 'aria-label': 'Stop', onclick: async () => { body.inert = true; await settle?.(); if (mine === round) go('home'); } }, icon('close')), goal), notice, context, body, foot);
  // The second tap of a double tap would land on what has just come in the same place: “Count as right” instead of “Check”,
  // or “Skip these” instead of “Next”. The same choice can go in two gaps, so there
  // a quick second tap counts. A key press has no place, and its `detail` is 0.
  let tap = { at: -Infinity };
  for (const part of [body, foot]) part.addEventListener('click', e => {
    if (!e.detail) return;
    const before = tap;
    tap = { at: e.timeStamp, x: e.clientX, y: e.clientY };
    if (settle && !e.target.closest('.choices') && tap.at - before.at < 400 && Math.hypot(tap.x - before.x, tap.y - before.y) < 30) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  next();

  function next() {
    settle = null;
    context.classList.remove('set');
    foot.replaceChildren();
    voice.prepare();
    if (test && queue[0]?.section !== test) return showResults();
    // Not in the middle of a test, and without the tune over a recording that plays on.
    if (!test) celebrate(state, { stop: () => go('home'), quiet: player && !player.paused && queue[0]?.exercise === shown });
    if (!queue.length) return finish();
    const question = queue[0];
    if (question.exercise !== shown) showContext(question); else foldContext();
    if (inSet(question)) showSet(question.exercise); else showQuestion(question);
    screen.scrollTop = 0;
  }

  // What belongs to the whole exercise. After the first question it folds (foldContext), but the sound stays and plays on.
  function showContext({ exercise: e, lesson }) {
    shown = e;
    player?.pause();
    player = null;
    const fold = (title, text) => text && el('details', { class: 'fold' }, el('summary', {}, title), el('p', {}, text));
    context.replaceChildren(
      el('small', {}, e.added ? `${e.source} · not an exercise in the book` : e.source),
      el('h2', { lang: lesson.language }, e.task),
      ...(held(queue[0]) ? [el('p', { class: 'hint' }, 'This is a test. You see the results at the end.')] : []),
      ...[e.example && el('p', { class: 'example' }, e.example), fold('Grammar from the book', e.note), fold('From the teacher’s guide', e.tip), e.text && el('details', { class: 'fold text' }, el('summary', e.textTitle ? { lang: lesson.language } : {}, e.textTitle ?? 'Read the text'), el('p', {}, e.text))].filter(Boolean));
    if (!e.audio) return;
    const audio = player = el('audio', { controls: true, preload: 'metadata', onplay: voice.hush });
    context.append(el('div', { class: 'player' }, audio));
    store.urlOf(lesson.folder + e.audio).catch(() => {}).then(url => { if (url) audio.src = url; else audio.replaceWith(el('p', { class: 'soft' }, 'The sound isn’t on this device yet. It comes with the next sync.')); });
  }

  // After the first question, the instructions are one line that opens with a tap. A text to read and the sound stay.
  function foldContext() {
    if (context.querySelector('.brief')) return;
    const parts = [...context.children].filter(e => !e.matches('h2, .text, .player'));
    context.querySelector('h2').remove();
    context.prepend(el('details', { class: 'fold brief' }, el('summary', {}, el('span', { lang: queue[0].lesson.language }, shown.task)), el('div', { class: 'inside' }, parts, el('p', { class: 'hint what' }))));
  }

  // What to do: with the question, or in the folded instructions.
  function hint(question) {
    const text = hintFor(question), folded = context.querySelector('.what');
    if (folded) folded.textContent = text; else return el('p', { class: 'hint' }, text);
  }

  const answered = new Set(), later = new Set();  // `later`: still to get right, on another occasion

  // Never stands in the way of the next question. An answer that can't be saved now is kept, and goes with the next one.
  async function save(...answers) {
    const saving = store.saveAnswers(answers);
    soon();  // before the wait, so that a sync when you leave the app takes these along
    countAnswers(state, answers);
    goal.update();
    try { await saving; notice.hidden = true; } catch { notice.hidden = false; }
  }

  // `before` is an answer in a test that you want to change: what was given, and the choices that were shown.
  function showQuestion(question, before) {
    const { exercise: { kind }, lesson } = question;
    const picture = question.image && el('img', { alt: 'The picture for this question' });
    if (picture) store.urlOf(lesson.folder + question.image).catch(() => {}).then(url => { if (url) picture.src = url; else picture.replaceWith(el('p', { class: 'soft' }, 'The picture isn’t on this device yet. It comes with the next sync.')); });
    voice.prepare(question.voice && !held(question) ? store.urlOf(lesson.folder + question.voice) : undefined);  // silent in a test
    let answeredNow = false;
    const options = before?.options ?? (kind === 'pick' ? choicesFor(question) : []);
    const parts = { pick, type, order, self }[kind](question, answer, before?.given, options);
    body.replaceChildren(...[hint(question), picture && el('div', { class: 'picture' }, picture), ...parts].filter(Boolean));
    for (const e of body.querySelectorAll('.sentence, .choices, .placed, label, textarea')) e.lang = lesson.language;

    // `given` is what was typed or chosen, one text for each gap.
    async function answer(result, given) {
      if (answeredNow) return;  // a double tap
      answeredNow = true;
      const saved = { q: question.key, t: Date.now(), r: result, ...((result !== 'right' || kind === 'self') && given && { a: given.join(' / ') }) };
      if (held(question)) test = question.section;
      if (held(question) && kind !== 'self') return hold(question, saved, given, options);
      const first = tally(question, result);
      queue.shift();
      // There is nothing to get right in a speaking exercise, so it doesn't come back when it is the only one left.
      if (result === 'wrong' && (kind !== 'self' || (queue.length && !held(question) && !held(queue[0])))) comesBack(question);
      else if (result === 'wrong') later.add(question);
      const write = save(saved);
      if (kind === 'self') { await write; if (mine === round) next(); return; }

      const on = el('button', { class: 'main', 'aria-describedby': 'said', onclick: async () => { on.disabled = true; await write; if (mine === round) next(); } }, 'Next');
      // A long text in the verdict scrolls on its own, and fades out at the bottom while there is more.
      const long = [], fade = p => p.classList.toggle('more', p.scrollHeight - p.scrollTop - p.clientHeight > 4);
      const scrolling = (props, ...text) => { const p = el('p', { ...props, onscroll: () => fade(p) }, ...text); long.push(p); return p; };
      const said = el('div', { id: 'said', role: 'status' }, el('p', {}, icon(result), el('b', {}, VERDICTS[result]))), verdict = el('div', { id: 'verdict', class: result, lang: 'en' }, said);
      if (result !== 'right') {
        said.append(scrolling({ class: 'solution', lang: lesson.language }, ...solution(question)));
        if (kind !== 'order') said.append(yours(question, saved));
      }
      if (result !== 'right') said.append(el('button', { class: 'link', onclick: async () => {
        for (const b of [on, ...verdict.querySelectorAll('button')]) b.disabled = true;
        await write;
        await save({ q: saved.q, t: saved.t, r: 'right' });
        if (mine !== round) return;
        if (queue.includes(question)) queue.splice(queue.indexOf(question), 1);
        if (first) missed.delete(question);
        next();
      } }, 'Count as right'));
      const hear = sayIt(result === 'right' ? MARIMBA : 0);
      if (hear) verdict.append(hear);
      // After a miss, the rule is there without a tap.
      if (result === 'wrong' && question.exercise.note) verdict.append(el('div', { class: 'rule' }, el('small', {}, 'Grammar from the book'), scrolling({}, question.exercise.note)));
      foot.replaceChildren(verdict, on);  // together at the bottom, so that it shows however long the page is
      long.forEach(fade);
      // Not through a recording that is playing. A miss is silent, and so is an answer with the wrong accents.
      if (result === 'right' && (!player || player.paused)) playRight();
      on.focus({ preventScroll: true });
      // The page itself stays where it is: after a miss, the verdict has the whole sentence too.
    }
  }

  // Keeps the score. Returns whether this was the first answer to the question.
  function tally(question, result) {
    const first = !answered.has(question.key);
    answered.add(question.key);
    if (question.exercise.kind === 'self' || inTest(question)) return first;
    if (first) scored.add(question);
    if (result !== 'right') missed.add(question);
    return first;
  }

  // The next questions of this exercise, all on one screen. The misses come back together, right after it.
  function showSet(exercise) {
    const end = queue.findIndex(q => q.exercise !== exercise), questions = queue.splice(0, end < 0 ? queue.length : end);
    const set = askTogether(questions, {
      save, marimba: MARIMBA, kinds: { pick, type }, player: () => player,
      urlOf: q => store.urlOf(q.lesson.folder + q.voice),
      answered: tally, forgive: q => missed.delete(q),
      next: (again, left) => {
        if (mine !== round) return;
        for (const q of left) (answered.has(q.key) ? later : skipped).add(q);
        queue.unshift(...again);
        next();
      },
    });
    settle = set.settle;
    context.classList.add('set');
    body.replaceChildren(...[hint(questions[0]), set.page].filter(Boolean));
    foot.replaceChildren(...set.footer);
  }

  // A miss comes back after a few others, but never in the middle of a test: then just before it. Nor in the middle of
  // questions that share a screen: then just after them.
  function comesBack(question) {
    const test = queue.findIndex(held);
    let at = test < 0 ? COMES_BACK : Math.min(COMES_BACK, test);
    while (queue[at] && inSet(queue[at]) && queue[at].exercise === queue[at - 1]?.exercise) at++;
    queue.splice(at, 0, question);
  }

  // An answer in a test: nothing about right or wrong, and you can still change it. It is saved when you go on.
  // When you take a test again, the answers are saved at the end, so that one you stop leaves no trace.
  function hold(question, answer, given, options) {
    const on = el('button', { class: 'main', onclick: async () => {
      for (const b of foot.querySelectorAll('button')) b.disabled = true;
      queue.shift();
      answered.add(question.key);
      sitting.set(question, answer);
      if (!takenBefore(test)) await save(answer);
      if (mine === round) next();
    } }, 'Next');
    const change = el('button', { class: 'link', onclick: () => { foot.replaceChildren(); showQuestion(question, { given, options }); } }, 'Change my answer');
    foot.replaceChildren(el('div', { id: 'verdict', role: 'status', lang: 'en' }, question.exercise.kind === 'order' ? el('p', {}, 'Your order is noted.') : yours(question, { a: given.join(' / ') }), change), on);
    on.focus({ preventScroll: true });
  }

  // The end of a test: the score, and every miss with the right answer. Then the misses are asked again, now like other questions.
  function showResults() {
    const section = test;
    test = null;
    reported.add(section);
    // When you stopped half way, the answers from before count too.
    const again = takenBefore(section), earlier = again ? [] : partOf(section).filter(q => q.exercise.kind !== 'self' && !sitting.has(q) && states.has(q.key));
    const results = new Map([...earlier.map(q => [q, states.get(q.key).last]), ...sitting]);
    const write = again && save(...sitting.values());
    sitting.clear();
    if (!results.size) return next();
    shown = null;
    player?.pause();
    let left = false;
    draw();
    screen.scrollTop = 0;

    function draw() {
      const more = scored.size > 0 || skipped.size > 0 || later.size > 0;  // something to say on the last screen
      const misses = [...results].filter(([, { r }]) => r !== 'right'), wrong = misses.filter(([, { r }]) => r === 'wrong').map(([q]) => q);
      context.replaceChildren(el('small', {}, section.title), el('h1', {}, `${results.size - misses.length} of ${results.size}`), el('p', {}, 'right in this test'));
      body.replaceChildren(...misses.map(([q, answer]) => el('div', { class: 'missed' },
        el('p', { class: 'solution', lang: q.lesson.language }, ...solution(q)),
        answer.r === 'accents' && el('p', { class: 'soft' }, VERDICTS.accents),
        q.exercise.kind !== 'order' && yours(q, answer),
        el('button', { class: 'link', onclick: async e => {
          e.target.disabled = true;
          const right = { q: answer.q, t: answer.t, r: 'right' };
          results.set(q, right);
          await write;
          await save(right);
          if (mine === round && !left) draw();
        } }, 'Count as right'))));
      foot.replaceChildren(el('button', { class: 'main', onclick: () => {
        if (left) return;
        left = true;
        queue.unshift(...wrong.filter(q => results.get(q).r === 'wrong'));
        if (queue.length || more) next(); else go('home');
      } }, wrong.length ? 'Practise the misses' : queue.length || more ? 'Next' : 'Done'));
    }
  }

  function finish() {
    shown = null;
    player?.pause();
    const total = scored.size, well = total - missed.size;
    context.replaceChildren(...(total ? [el('h1', {}, `${well} of ${total}`), el('p', {}, 'right the first time')] : [el('h1', {}, skipped.size ? 'Done for now' : 'All done')]), ...(skipped.size ? [el('p', { class: 'hint' }, `You skipped ${plural(skipped.size, 'question')}.`)] : []), ...(later.size ? [el('p', { class: 'hint' }, 'What you still want to practise is under Review on the first screen.')] : []));
    body.replaceChildren(...[...missed].map(q => el('p', { class: 'missed', lang: q.lesson.language }, ...solution(q))));
    foot.replaceChildren(el('button', { class: 'main', onclick: () => go('home') }, 'Done'));
  }
}

// The whole sentence with the right answers in bold.
function solution({ q, a, exercise }) {
  if (exercise.kind === 'order') return a.flatMap(line => [line, el('br')]);
  const first = a.map(x => el('b', {}, [x].flat()[0])), parts = q.split('{}');
  return parts.length === 1 ? [q, ' → ', first[0]] : parts.flatMap((text, i) => i ? [first[i - 1], text] : [text]);
}

// What you answered, to compare.
const yours = ({ exercise, lesson }, { a }) => el('p', { class: 'soft' }, exercise.kind === 'type' ? 'You wrote: ' : 'You chose: ', el('span', { lang: lesson.language }, a || 'nothing'));

// The question as a line of text, with `gaps` (elements) in its gaps, or below it when it has none.
function sentence(q, gaps) {
  const parts = q.split('{}');
  if (parts.length === 1) return [el('p', { class: 'sentence' }, q), ...gaps.map(g => el('p', { class: 'below' }, g))];
  return [el('p', { class: 'sentence' }, ...parts.flatMap((text, i) => i ? [gaps[i - 1], text] : [text]))];
}

// Each kind of question: returns its elements, and calls answer(result, given) once. `before` is what was given when you
// change an answer in a test.

// Tap the answers into the gaps, from the first to the last. With one gap, the tap is the answer.
function pick(question, answer, before, options) {
  const { q, a } = question, given = a.map((_, i) => a.length > 1 ? before?.[i] ?? null : null);
  // Every choice is in each gap, unseen, so that a gap has room for any of them and nothing moves when you choose.
  const gaps = a.map((_, i) => el('button', { class: 'gap', 'aria-label': `Gap ${i + 1}`, onclick: () => { given[i] = null; draw(); } }, options.map(text => el('span', { 'aria-hidden': 'true' }, text)), el('b')));
  const choices = options.map(text => el('button', { onclick: () => {
    given[given.indexOf(null)] = text;
    draw();
    if (given.length === 1) finish();
  } }, text));
  const check = el('button', { class: 'main', onclick: finish }, 'Check');
  function draw() {
    gaps.forEach((g, i) => { g.lastChild.textContent = given[i] ?? ''; g.setAttribute('aria-label', `Gap ${i + 1}${given[i] ? `: ${given[i]}` : ''}`); g.classList.toggle('next', given.indexOf(null) === i); });
    for (const c of choices) c.disabled = !given.includes(null);
    check.disabled = given.includes(null);
  }
  function finish() {
    for (const b of [...gaps, ...choices]) b.disabled = true;
    check.remove();
    // Here an accent can be the whole point, such as i or í, so there is no “nearly”.
    answer(a.every((x, i) => [x].flat().includes(given[i])) ? 'right' : 'wrong', given);
  }
  draw();
  // Side by side when they are short, or when there are many.
  const short = choices.length > MOST_CHOICES || choices.every(c => c.textContent.length < 14);
  const showGaps = q.includes('{}');
  return [...sentence(q, showGaps ? gaps : []), el('div', { class: short ? 'choices short' : 'choices' }, choices), a.length > 1 && check];
}

function type({ q, a }, answer, before) {
  const size = x => Math.max(...[x].flat().map(t => t.length));
  const inputs = a.map((x, i) => el('input', { 'aria-label': `Gap ${i + 1}`, size: Math.min(size(x) + 2, 26), autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: i < a.length - 1 ? 'next' : 'go',
    onkeydown: e => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); if (inputs[i + 1]) inputs[i + 1].focus(); else finish(); } }));
  inputs.forEach((input, i) => { input.value = before?.[i] ?? ''; });
  let finished = false;
  const check = el('button', { class: 'main', onclick: finish }, 'Check');
  function finish() {
    if (finished) return;
    finished = true;
    const given = inputs.map(i => i.value.trim());
    for (const i of inputs) i.disabled = true;
    check.remove();
    answer(grade(given, a), given);
  }
  return [...sentence(q, inputs), check];
}

// Tap the lines in the right order. A tap on a placed line takes it back.
function order(question, answer, before = []) {
  const placed = before.map(n => question.a[n - 1]), rest = before.length ? [] : shuffled(question.a);
  const top = el('ol', { class: 'placed' }), below = el('div', { class: 'choices' });
  const check = el('button', { class: 'main', onclick: () => { for (const b of top.querySelectorAll('button')) b.disabled = true; check.remove(); answer(placed.every((l, i) => l === question.a[i]) ? 'right' : 'wrong', placed.map(l => question.a.indexOf(l) + 1)); } }, 'Check');
  function draw() {
    const line = (text, from, to) => el('button', { onclick: () => { from.splice(from.indexOf(text), 1); to.push(text); draw(); } }, text);
    top.replaceChildren(...placed.map(t => el('li', {}, line(t, placed, rest))));
    below.replaceChildren(...rest.map(t => line(t, rest, placed)));
    check.disabled = rest.length > 0;
  }
  draw();
  return [question.q && el('p', { class: 'sentence' }, question.q), top, below, check];
}

// Speak or write for yourself, compare, and say how it went. What you write is never checked.
// `write` has the headings of the boxes to write in. An empty list: nothing to write, such as when you repeat after the sound.
function self({ q, a, exercise, lesson }, answer) {
  const boxes = (exercise.write ?? ['']).map(name => ({ name, box: el('textarea', { rows: 2, 'aria-label': name || 'Your answer', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) }));
  const written = () => boxes.filter(b => b.box.value.trim()).map(b => `${b.name && `${b.name}: `}${b.box.value.trim()}`);
  const rate = result => () => answer(result, written().length ? written() : undefined);
  const buttons = el('div', { class: 'two' }, el('button', { onclick: rate('wrong') }, 'Ask me again'), el('button', { class: 'main', onclick: rate('right') }, 'Got it'));
  const show = el('button', { class: 'main', onclick: () => {
    document.activeElement?.blur();  // puts the keyboard away
    for (const { box } of boxes) if (box.value.trim()) box.readOnly = true; else (box.closest('label') ?? box).remove();
    show.replaceWith(el('div', { class: 'model' }, el('small', {}, 'Example answer'), el('p', { lang: lesson.language }, a[0]), sayIt()), buttons);
    buttons.scrollIntoView({ block: 'nearest' });
  } }, 'Show an example answer');
  return [q && el('p', { class: 'sentence' }, q), ...boxes.map(({ name, box }) => name ? el('label', {}, name, box) : box), a ? show : buttons];
}

// What to do, in the app's own words. An exercise can have its own `hint`.
function hintFor({ exercise: { kind, hint, write }, a, q }) {
  return hint || {
    pick: a?.length > 1 ? 'Tap the answers, from the first gap to the last. Tap a gap to empty it.' : 'Tap the right answer.',
    type: q.includes('{}') ? 'Type what goes in the gap.' : 'Type your answer.',
    order: 'Tap the lines in the right order. Tap a placed line to take it back.',
    self: write?.length === 0 ? 'Say it out loud.' : 'Say your answer out loud, or write it here.',
  }[kind];
}
