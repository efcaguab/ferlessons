// One question on the screen at a time, for as long as you like. Every answer is saved at once, so you can stop anywhere.
// A question that you miss comes back a few questions later, until you get it right.
import { choicesFor, COMES_BACK, grade, shuffled } from '../rules.js';
import * as store from '../store.js';
import { soon } from '../sync.js';
import { el, icon } from './dom.js';

const NO_KEY = 'There is no key for this one. Claude wrote the answer.';
const VERDICTS = { right: 'Right', accents: 'Check the accents', wrong: 'Not yet' };

let round = 0;  // another number for each start, so that a slow picture can't end up in a later question
let player;

export function leavePractice() { round++; player?.pause(); player = null; }

// `questions` is what to practise, in this order.
export function startPractice(screen, state, go, questions) {
  const mine = ++round, queue = [...questions], missed = new Set(), total = queue.length;
  let shown = null;  // the exercise that is on the screen
  const context = el('div', { id: 'context' }), body = el('div', { id: 'question' }), foot = el('footer');
  screen.replaceChildren(el('header', {}, el('button', { class: 'round', 'aria-label': 'Stop', onclick: () => go('home') }, icon('close'))), context, body, foot);
  next();

  function next() {
    foot.replaceChildren();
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
      ...[e.example && el('p', { class: 'example' }, e.example), fold('Grammar', e.note), fold('Read the text', e.text)].filter(Boolean));
    if (!e.audio) return;
    const audio = player = el('audio', { controls: true, preload: 'metadata' });
    context.append(audio);
    store.urlOf(lesson.folder + e.audio).then(url => { if (url) audio.src = url; else audio.replaceWith(el('p', { class: 'soft' }, 'The sound isn’t on this device yet. It comes with the next sync.')); });
  }

  const answered = new Set();

  function showQuestion(question) {
    const { exercise: { kind, unkeyed }, lesson } = question;
    const picture = question.image && el('img', { alt: '' });
    if (picture) store.urlOf(lesson.folder + question.image).then(url => { if (url && mine === round) picture.src = url; });
    const parts = { pick, type, order, self }[kind](question, answer);
    body.replaceChildren(...[picture, ...parts].filter(Boolean));

    // `given` is what was typed or chosen, one text for each gap.
    async function answer(result, given) {
      const saved = { q: question.key, t: Date.now(), r: result, ...(result !== 'right' && given && { a: given.join(' / ') }) };
      const first = !answered.has(question.key);
      answered.add(question.key);
      queue.shift();
      if (result !== 'right') missed.add(question);
      if (result === 'wrong') queue.splice(COMES_BACK, 0, question);
      const write = store.saveAnswers([saved]).then(soon);
      if (kind === 'self') { await write; if (mine === round) next(); return; }

      const verdict = el('div', { id: 'verdict', role: 'status', class: result }, el('p', {}, icon(result), el('b', {}, VERDICTS[result])));
      if (result !== 'right') {
        verdict.append(el('p', { class: 'solution' }, ...solution(question)));
        if (kind === 'type') verdict.append(el('p', { class: 'soft' }, 'You wrote: ', given.join(' / ') || 'nothing'));
      }
      if (unkeyed) verdict.append(el('p', { class: 'soft' }, NO_KEY));
      if (kind === 'type' && result !== 'right') verdict.append(el('button', { class: 'link', onclick: async () => {
        await write;
        await store.saveAnswers([{ q: saved.q, t: saved.t, r: 'right' }]);
        if (result === 'wrong') queue.splice(queue.indexOf(question), 1);
        if (first) missed.delete(question);
        next();
      } }, 'Count as right'));
      body.append(verdict);
      const on = el('button', { class: 'main', onclick: async () => { await write; next(); } }, 'Next');
      foot.replaceChildren(on);
      on.focus({ preventScroll: true });
      verdict.scrollIntoView({ block: 'nearest' });
    }
  }

  function finish() {
    shown = null;
    player?.pause();
    const well = total - missed.size;
    context.replaceChildren(el('h1', {}, `${well} of ${total}`), el('p', {}, 'right the first time'));
    body.replaceChildren(...[...missed].map(q => el('p', { class: 'missed' }, ...solution(q))));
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
    gaps.forEach((g, i) => { g.textContent = given[i] ?? ''; g.classList.toggle('next', given.indexOf(null) === i); });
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

// Speak or write for yourself, compare, and say how it went.
function self({ q, a, exercise }, answer) {
  const show = el('button', { class: 'main', onclick: () => {
    show.replaceWith(el('p', { class: 'model' }, a[0]), ...[exercise.unkeyed && el('p', { class: 'soft' }, NO_KEY)].filter(Boolean), buttons);
  } }, 'Show an answer');
  const buttons = el('div', { class: 'two' }, el('button', { onclick: () => answer('wrong') }, 'Again'), el('button', { class: 'main', onclick: () => answer('right') }, 'Done'));
  return [q && el('p', { class: 'sentence' }, q), a ? show : buttons];
}

