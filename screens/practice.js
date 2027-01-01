// Up to ten questions, one on the screen at a time. Every answer is saved at once, so you can stop anywhere. A question
// that you miss comes back at the end, until you get it right.
import { BITE, choicesFor, grade, shuffled, unanswered } from '../rules.js';
import * as store from '../store.js';
import { soon } from '../sync.js';
import { el, icon, plural } from './dom.js';

const ACCENTS = { cs: 'áčďéěíňóřšťúůýž' };
const NO_KEY = 'The book has no key for this one. Claude wrote the answer.';
const VERDICTS = { right: 'Right', accents: 'Check the accents', wrong: 'Not yet' };

let round = 0;  // another number for each start, so that a slow picture can't end up in a later question
let player;

export function leavePractice() { round++; player?.pause(); player = null; }

// `questions` is what to practise. `chosen` is the key of an exercise that you chose yourself: then it goes on with that one.
export function startPractice(screen, state, go, questions, chosen) {
  const mine = ++round, queue = [...questions], missed = new Set(), total = queue.length;
  let done = 0, shown = null;  // shown: the exercise that is on the screen
  const everything = () => state.courses.flatMap(c => c.lessons.flatMap(l => l.questions));
  const bar = el('progress', { max: total, value: 0, 'aria-label': 'Progress' });
  const context = el('div', { id: 'context' }), body = el('div', { id: 'question' }), foot = el('footer');
  screen.replaceChildren(el('header', {}, el('button', { class: 'round', 'aria-label': 'Stop', onclick: () => go('home') }, icon('close')), bar), context, body, foot);
  next();

  function next() {
    bar.value = done;
    foot.replaceChildren();
    if (!queue.length) return finish();
    const question = queue[0];
    if (question.exercise !== shown) showContext(question);
    showQuestion(question);
    screen.scrollTop = 0;
  }

  // What belongs to the whole exercise. It stays as it is from question to question, so that the sound plays on.
  function showContext({ exercise: e, lesson, inExercise }) {
    shown = e;
    player?.pause();
    player = null;
    const fold = (title, text) => text && el('details', { class: 'fold' }, el('summary', {}, title), el('p', {}, text));
    context.replaceChildren(
      el('p', { class: 'source' }, el('small', {}, e.source), e.kind !== 'self' && el('button', { class: 'link', onclick: e => onPaper(inExercise, e.currentTarget) }, 'Done on paper')),
      el('h2', {}, e.task),
      ...[e.example && el('p', { class: 'example' }, e.example), fold('Grammar', e.note), fold('Read the text', e.text)].filter(Boolean));
    if (!e.audio) return;
    const audio = player = el('audio', { controls: true, preload: 'metadata' });
    context.append(audio);
    store.urlOf(lesson.folder + e.audio).then(url => { if (url) audio.src = url; else audio.replaceWith(el('p', { class: 'soft' }, 'The sound isn’t on this device yet. It comes with the next sync.')); });
  }

  // Everything in this exercise that has no answer yet counts as done in the book. It comes back in a few days.
  // The first tap only asks: the button then says what a second tap will do.
  async function onPaper(exercise, button) {
    const left = unanswered(everything().filter(q => q.inExercise === exercise), state.states).filter(q => !answered.has(q.key)), t = Date.now();
    const ask = `Mark ${plural(left.length, 'question')} as done?`;
    if (left.length && button.textContent !== ask) { button.textContent = ask; return; }
    await store.saveAnswers(left.map(q => ({ q: q.key, t, r: 'paper' })));
    soon();
    go('home');
  }

  const answered = new Set();

  function showQuestion(question) {
    const { exercise: { kind, unkeyed }, lesson } = question;
    const picture = question.image && el('img', { alt: '' });
    if (picture) store.urlOf(lesson.folder + question.image).then(url => { if (url && mine === round) picture.src = url; });
    const parts = { pick, type, order, self }[kind](question, answer);
    body.replaceChildren(...[picture, ...parts].filter(Boolean));
    body.querySelector('input')?.focus();

    // `given` is what was typed or chosen, one text for each gap.
    async function answer(result, given) {
      const saved = { q: question.key, t: Date.now(), r: result, ...(result !== 'right' && given && { a: given.join(' / ') }) };
      const first = !answered.has(question.key);
      answered.add(question.key);
      queue.shift();
      if (result === 'wrong') { missed.add(question); queue.push(question); } else { if (result === 'accents') missed.add(question); done++; }
      bar.value = done;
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
        if (result === 'wrong') { queue.splice(queue.lastIndexOf(question), 1); done++; }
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
    // The states from before this round, and what was answered since.
    const left = unanswered(everything().filter(q => !chosen || q.inExercise === chosen), state.states).filter(q => !answered.has(q.key));
    const more = left.slice(0, BITE);
    foot.replaceChildren(...[
      more.length && el('button', { class: 'main', onclick: () => go('practice', more, chosen) }, `Next ${plural(more.length, 'question')}`),
      el('button', { class: more.length ? '' : 'main', onclick: () => go('home') }, 'Done for now')].filter(Boolean));
  }
}

// The whole sentence with the right answers in bold.
function solution({ q, a, exercise }) {
  if (exercise.kind === 'self') return [q];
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

function type(question, answer) {
  const { q, a, lesson } = question;
  const size = x => Math.max(...[x].flat().map(t => t.length));
  const inputs = a.map((x, i) => el('input', { 'aria-label': `Gap ${i + 1}`, size: Math.min(size(x) + 2, 26), autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: i < a.length - 1 ? 'next' : 'go',
    onfocus: () => { last = inputs[i]; },
    onkeydown: e => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); if (inputs[i + 1]) inputs[i + 1].focus(); else finish(); } }));
  let last = inputs[0], finished = false;
  // Keeps the keyboard open, because the field keeps the focus.
  const keys = [...ACCENTS[lesson.language] ?? ''].map(letter => el('button', { tabindex: -1, onpointerdown: e => e.preventDefault(), onclick: () => { last.setRangeText(letter, last.selectionStart, last.selectionEnd, 'end'); last.focus(); } }, letter));
  const check = el('button', { class: 'main', onclick: finish }, 'Check');
  function finish() {
    if (finished) return;
    finished = true;
    const given = inputs.map(i => i.value.trim());
    for (const i of inputs) i.disabled = true;
    board.remove();
    check.remove();
    answer(grade(given, a), given);
  }
  const board = el('div', { class: 'keys' }, keys);
  return [...sentence(q, inputs), board, check];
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
  return [el('p', { class: 'sentence' }, q), a ? show : buttons];
}

