// One question on the screen at a time, for as long as you like. Every answer is saved at once, so you can stop anywhere.
// A question that you miss comes back a few questions later, until you get it right. A test shows its results only at the end.
import { choicesFor, COMES_BACK, grade, shuffled } from '../rules.js';
import { playRight } from '../sound.js';
import * as store from '../store.js';
import { soon } from '../sync.js';
import { el, icon } from './dom.js';

const NO_KEY = 'The book has no key for this one. Claude wrote this answer.';
const VERDICTS = { right: 'Right', accents: 'Check the accents', wrong: 'Not yet' };

let round = 0;  // another number for each start, so that a slow picture can't end up in a later question
let player;

export function leavePractice() { round++; player?.pause(); player = null; }

// `questions` is what to practise, in this order. In a review, questions from a test are like all others.
export function startPractice(screen, state, go, questions, { review = false } = {}) {
  const mine = ++round, queue = [...questions], missed = new Set(), { states } = state;
  const sitting = new Map(), reported = new Set();  // the test you are in: question → answer. And the tests whose results you have seen
  const inTest = q => Boolean(q.section.test) && !review, held = q => inTest(q) && !reported.has(q.section);
  // Speaking and writing have no right answer, so they don't count in the score at the end. A test has its own score.
  const total = queue.filter(q => q.exercise.kind !== 'self' && !inTest(q)).length;
  let shown = null;  // the exercise that is on the screen
  const context = el('div', { id: 'context' }), body = el('div', { id: 'question' }), foot = el('footer');
  const notice = el('p', { class: 'soft', role: 'status', hidden: true }, 'Your last answers aren’t saved yet. They are kept aside, and the app tries again with the next one.');
  screen.replaceChildren(el('header', {}, el('button', { class: 'round', 'aria-label': 'Stop', onclick: () => go('home') }, icon('close'))), notice, context, body, foot);
  next();

  function next() {
    foot.replaceChildren();
    const test = [...sitting.keys()][0]?.section;
    if (test && queue[0]?.section !== test) return showResults(test);
    if (!queue.length) return finish();
    const question = queue[0];
    if (question.exercise !== shown) showContext(question);
    showQuestion(question);
    screen.scrollTop = 0;
  }

  // What belongs to the whole exercise. It stays as it is from question to question, so that the sound plays on.
  function showContext({ exercise: e, lesson }) {
    shown = e;
    player?.pause();
    player = null;
    const fold = (title, text) => text && el('details', { class: 'fold' }, el('summary', {}, title), el('p', {}, text));
    context.replaceChildren(
      el('small', {}, e.added ? `${e.source} · not an exercise in the book` : e.source),
      el('h2', { lang: lesson.language }, e.task),
      ...(held(queue[0]) ? [el('p', { class: 'hint' }, 'This is a test. You see the results at the end.')] : []),
      ...[e.example && el('p', { class: 'example' }, e.example), fold('Grammar from the book', e.note), fold('From the teacher’s guide', e.tip), fold('Read the text', e.text)].filter(Boolean));
    if (!e.audio) return;
    const audio = player = el('audio', { controls: true, preload: 'metadata' });
    context.append(audio);
    store.urlOf(lesson.folder + e.audio).catch(() => {}).then(url => { if (url) audio.src = url; else audio.replaceWith(el('p', { class: 'soft' }, 'The sound isn’t on this device yet. It comes with the next sync.')); });
  }

  const answered = new Set(), later = new Set();  // `later`: still to get right, on another occasion

  // Never stands in the way of the next question. An answer that can't be saved now is kept, and goes with the next one.
  async function save(answer) {
    try { await store.saveAnswers([answer]); notice.hidden = true; } catch { notice.hidden = false; }
    soon();
  }

  function showQuestion(question) {
    const { exercise: { kind, unkeyed }, lesson } = question;
    const picture = question.image && el('img', { alt: 'The picture for this question' });
    if (picture) store.urlOf(lesson.folder + question.image).catch(() => {}).then(url => { if (url) picture.src = url; else picture.replaceWith(el('p', { class: 'soft' }, 'The picture isn’t on this device yet. It comes with the next sync.')); });
    let answeredNow = false;
    const parts = { pick, type, order, self }[kind](question, answer);
    body.replaceChildren(...[el('p', { class: 'hint' }, hintFor(question)), picture, ...parts].filter(Boolean));
    for (const e of body.querySelectorAll('.sentence, .choices, .placed, label, textarea')) e.lang = lesson.language;

    // `given` is what was typed or chosen, one text for each gap.
    async function answer(result, given) {
      if (answeredNow) return;  // a double tap
      answeredNow = true;
      const saved = { q: question.key, t: Date.now(), r: result, ...((result !== 'right' || kind === 'self') && given && { a: given.join(' / ') }) };
      if (held(question) && kind !== 'self') return hold(question, saved, given);
      const first = !answered.has(question.key);
      answered.add(question.key);
      queue.shift();
      if (result !== 'right' && kind !== 'self' && !inTest(question)) missed.add(question);
      // There is nothing to get right in a speaking exercise, so it doesn't come back when it is the only one left.
      if (result === 'wrong' && (kind !== 'self' || (queue.length && !held(question)))) comesBack(question);
      else if (result === 'wrong') later.add(question);
      const write = save(saved);
      if (kind === 'self') { await write; if (mine === round) next(); return; }

      // Not through a recording that is playing. A miss is silent, and so is an answer with the wrong accents.
      if (result === 'right' && (!player || player.paused)) playRight();
      const on = el('button', { class: 'main', 'aria-describedby': 'verdict', onclick: async () => { on.disabled = true; await write; if (mine === round) next(); } }, 'Next');
      const verdict = el('div', { id: 'verdict', role: 'status', class: result, lang: 'en' }, el('p', {}, icon(result), el('b', {}, VERDICTS[result])));
      if (result !== 'right') {
        verdict.append(el('p', { class: 'solution', lang: lesson.language }, ...solution(question)));
        if (kind !== 'order') verdict.append(yours(question, saved));
      }
      if (unkeyed) verdict.append(el('p', { class: 'soft' }, question.exercise.from ?? NO_KEY));
      if (result !== 'right') verdict.append(el('button', { class: 'link', onclick: async () => {
        for (const b of [on, ...verdict.querySelectorAll('button')]) b.disabled = true;
        await write;
        await save({ q: saved.q, t: saved.t, r: 'right' });
        if (mine !== round) return;
        if (queue.includes(question)) queue.splice(queue.indexOf(question), 1);
        if (first) missed.delete(question);
        next();
      } }, 'Count as right'));
      // After a miss, the rule is there without a tap.
      if (result === 'wrong' && question.exercise.note) verdict.append(el('div', { class: 'rule' }, el('small', {}, 'Grammar from the book'), el('p', {}, question.exercise.note)));
      foot.replaceChildren(verdict, on);  // together at the bottom, so that it shows however long the page is
      on.focus({ preventScroll: true });
      // Keep the sentence in sight, above the verdict.
      const hidden = (body.querySelector('.sentence, .placed') ?? body).getBoundingClientRect().bottom + 8 - foot.getBoundingClientRect().top;
      if (hidden > 0) screen.scrollTop += hidden;
    }
  }

  // A miss comes back after a few others, but never in the middle of a test: then just before it.
  function comesBack(question) {
    const test = queue.findIndex(held);
    queue.splice(test < 0 ? COMES_BACK : Math.min(COMES_BACK, test), 0, question);
  }

  // An answer in a test: nothing about right or wrong, and you can still change it. It is saved when you go on.
  function hold(question, answer, given) {
    const on = el('button', { class: 'main', onclick: async () => {
      for (const b of foot.querySelectorAll('button')) b.disabled = true;
      queue.shift();
      answered.add(question.key);
      sitting.set(question, answer);
      await save(answer);
      if (mine === round) next();
    } }, 'Next');
    const change = el('button', { class: 'link', onclick: () => { foot.replaceChildren(); showQuestion(question); } }, 'Change my answer');
    foot.replaceChildren(el('div', { id: 'verdict', role: 'status', lang: 'en' }, question.exercise.kind === 'order' ? el('p', {}, 'Your order is noted.') : yours(question, { a: given.join(' / ') }), change), on);
    on.focus({ preventScroll: true });
  }

  // The end of a test: the score, and every miss with the right answer. Then the misses are asked again, now like other questions.
  function showResults(test) {
    shown = null;
    player?.pause();
    // When you stopped half way, the answers from before count too.
    const all = state.courses.flatMap(c => c.lessons).flatMap(l => l.questions).filter(q => q.section === test), halfWay = all.some(q => !states.has(q.key));
    const results = new Map(all.filter(q => q.exercise.kind !== 'self').map(q => [q, sitting.get(q) ?? (halfWay && states.get(q.key)?.last)]).filter(([, answer]) => answer));
    sitting.clear();
    reported.add(test);
    draw();
    screen.scrollTop = 0;

    function draw() {
      const misses = [...results].filter(([, { r }]) => r !== 'right'), again = misses.filter(([, { r }]) => r === 'wrong').map(([q]) => q);
      const from = new Set(misses.filter(([q]) => q.exercise.unkeyed).map(([q]) => q.exercise.from ?? NO_KEY));
      context.replaceChildren(el('small', {}, test.title), el('h1', {}, `${results.size - misses.length} of ${results.size}`), el('p', {}, 'right in this test'), ...[...from].map(text => el('p', { class: 'soft' }, text)));
      body.replaceChildren(...misses.map(([q, answer]) => el('div', { class: 'missed' },
        el('p', { class: 'solution', lang: q.lesson.language }, ...solution(q)),
        answer.r === 'accents' && el('p', { class: 'soft' }, VERDICTS.accents),
        q.exercise.kind !== 'order' && yours(q, answer),
        el('button', { class: 'link', onclick: async e => {
          e.target.disabled = true;
          const right = { q: answer.q, t: answer.t, r: 'right' };
          await save(right);
          if (mine !== round || !reported.has(test)) return;
          results.set(q, right);
          draw();
        } }, 'Count as right'))));
      foot.replaceChildren(el('button', { class: 'main', onclick: () => {
        for (const b of screen.querySelectorAll('#question button, footer button')) b.disabled = true;
        queue.unshift(...again);
        if (queue.length) next(); else go('home');
      } }, again.length ? 'Practise the misses' : queue.length ? 'Next' : 'Done'));
    }
  }

  function finish() {
    shown = null;
    player?.pause();
    const well = total - missed.size;
    context.replaceChildren(...(total ? [el('h1', {}, `${well} of ${total}`), el('p', {}, 'right the first time')] : [el('h1', {}, 'All done')]), ...(later.size ? [el('p', { class: 'hint' }, 'What you still want to practise is under Review on the first screen.')] : []));
    body.replaceChildren(...[...missed].map(q => el('p', { class: 'missed', lang: q.lesson.language }, ...solution(q))));
    foot.replaceChildren(el('button', { class: 'main', onclick: () => go('home') }, 'Done'));
  }
}

// The whole sentence with the right answers in bold.
function solution({ q, a, exercise }) {
  if (exercise.kind === 'self') return [q || exercise.task];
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

// Each kind of question: returns its elements, and calls answer(result, given) once.

// Tap the answers into the gaps, from the first to the last. With one gap, the tap is the answer.
function pick(question, answer) {
  const { q, a } = question, given = a.map(() => null);
  const gaps = a.map((_, i) => el('button', { class: 'gap', 'aria-label': `Gap ${i + 1}`, onclick: () => { given[i] = null; draw(); } }));
  const choices = choicesFor(question).map(text => el('button', { onclick: () => {
    given[given.indexOf(null)] = text;
    draw();
    if (given.length === 1) finish();
  } }, text));
  const check = el('button', { class: 'main', onclick: finish }, 'Check');
  function draw() {
    gaps.forEach((g, i) => { g.textContent = given[i] ?? ''; g.setAttribute('aria-label', `Gap ${i + 1}${given[i] ? `: ${given[i]}` : ''}`); g.classList.toggle('next', given.indexOf(null) === i); });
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
  const short = choices.every(c => c.textContent.length < 14);
  const showGaps = q.includes('{}');
  return [...sentence(q, showGaps ? gaps : []), el('div', { class: short ? 'choices short' : 'choices' }, choices), a.length > 1 && check];
}

function type({ q, a }, answer) {
  const size = x => Math.max(...[x].flat().map(t => t.length));
  const inputs = a.map((x, i) => el('input', { 'aria-label': `Gap ${i + 1}`, size: Math.min(size(x) + 2, 26), autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: i < a.length - 1 ? 'next' : 'go',
    onkeydown: e => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); if (inputs[i + 1]) inputs[i + 1].focus(); else finish(); } }));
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
function order(question, answer) {
  const placed = [], rest = shuffled(question.a);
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
  const boxes = (exercise.write ?? ['']).map(name => ({ name, box: el('textarea', { rows: 2, 'aria-label': name || 'Your answer (you can leave it empty)', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }) }));
  const written = () => boxes.filter(b => b.box.value.trim()).map(b => `${b.name && `${b.name}: `}${b.box.value.trim()}`);
  const rate = result => () => answer(result, written().length ? written() : undefined);
  const buttons = el('div', { class: 'two' }, el('button', { onclick: rate('wrong') }, 'Ask me again'), el('button', { class: 'main', onclick: rate('right') }, 'Got it'));
  const show = el('button', { class: 'main', onclick: () => {
    for (const { box } of boxes) if (box.value.trim()) box.readOnly = true; else (box.closest('label') ?? box).remove();
    show.replaceWith(el('div', { class: 'model' }, el('small', {}, 'Example answer'), el('p', { lang: lesson.language }, a[0]), exercise.unkeyed && el('small', {}, exercise.from ?? NO_KEY)), buttons);
    buttons.scrollIntoView({ block: 'nearest' });
  } }, 'Show an example answer');
  return [q && el('p', { class: 'sentence' }, q), ...boxes.map(({ name, box }) => name ? el('label', {}, name, box) : box), a ? show : buttons];
}

// What to do, in the app's own words. An exercise can have its own `hint`.
function hintFor({ exercise: { kind, hint }, a, q }) {
  return hint ?? {
    pick: a?.length > 1 ? 'Tap the answers, from the first gap to the last. Tap a gap to empty it.' : 'Tap the right answer.',
    type: q.includes('{}') ? 'Type what goes in the gap.' : 'Type your answer.',
    order: 'Tap the lines in the right order. Tap a placed line to take it back.',
    self: 'Say your answer out loud, or write it here.',
  }[kind];
}
