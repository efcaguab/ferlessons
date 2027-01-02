// The four kinds of questions, and all that is different between them. Whether an answer comes back, or is saved, is up to
// the screen that shows the question: practice.js, or together.js for several at once.
import { grade, MOST_CHOICES, shuffled } from '../rules.js';
import { AS_TYPED, el } from './dom.js';

// Each kind makes a question, and calls answered(result, given) when you have answered. That happens once, because then it
// switches off its own buttons and fields. `given` is a list with what you typed or chose: one text for each gap. It returns
//   parts    the elements of the question
//   check    the button to tap when you are done. With one gap to choose for there is none, because the tap is the answer
// It gets
//   options  the choices to show
//   before   what was given, when you change an answer in a test
//   hear     says the answer, and returns a button to hear it again, if there is a recording of it
export const kinds = { pick, type, order, self };

// The question as a line of text, with `gaps` (elements) in its gaps, or below it when it has none.
function sentence({ q, lesson }, gaps) {
  const parts = q.split('{}'), props = { class: 'sentence', lang: lesson.language };
  if (parts.length === 1) return [el('p', props, q), ...gaps.map(g => el('p', { class: 'below' }, g))];
  return [el('p', props, ...parts.flatMap((text, i) => i ? [gaps[i - 1], text] : [text]))];
}

// Tap the answers into the gaps, from the first to the last.
function pick(question, answered, { options, before }) {
  const { q, a, lesson } = question, given = a.map((_, i) => a.length > 1 ? before?.[i] ?? null : null);
  // Every choice is in each gap, unseen, so that a gap has room for any of them and nothing moves when you choose.
  const gaps = a.map((_, i) => el('button', { class: 'gap', 'aria-label': `Gap ${i + 1}`, onclick: () => { given[i] = null; draw(); } }, options.map(text => el('span', { 'aria-hidden': 'true' }, text)), el('b')));
  const choices = options.map(text => el('button', { onclick: () => {
    given[given.indexOf(null)] = text;
    draw();
    if (given.length === 1) finish();
  } }, text));
  const check = el('button', { class: 'main', onclick: finish }, 'Check');
  function draw() {
    gaps.forEach((gap, i) => {
      gap.lastChild.textContent = given[i] ?? '';
      gap.setAttribute('aria-label', given[i] ? `Gap ${i + 1}: ${given[i]}` : `Gap ${i + 1}`);
      gap.classList.toggle('next', given.indexOf(null) === i);
    });
    for (const c of choices) c.disabled = !given.includes(null);
    check.disabled = given.includes(null);
  }
  function finish() {
    for (const b of [...gaps, ...choices]) b.disabled = true;
    check.remove();
    // Here an accent can be the whole point, such as i or í, so there is no “nearly”.
    answered(a.every((x, i) => [x].flat().includes(given[i])) ? 'right' : 'wrong', given);
  }
  draw();
  // Side by side when they are short, or when there are many.
  const short = choices.length > MOST_CHOICES || choices.every(c => c.textContent.length < 14);
  return {
    parts: [...sentence(question, q.includes('{}') ? gaps : []), el('div', { class: short ? 'choices short' : 'choices', lang: lesson.language }, choices)],
    check: a.length > 1 && check,
  };
}

function type(question, answered, { before }) {
  const { a } = question, size = x => Math.max(...[x].flat().map(t => t.length));
  const inputs = a.map((x, i) => el('input', { ...AS_TYPED, 'aria-label': `Gap ${i + 1}`, size: Math.min(size(x) + 2, 26), enterkeyhint: i < a.length - 1 ? 'next' : 'go',
    onkeydown: e => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); if (inputs[i + 1]) inputs[i + 1].focus(); else finish(); } }));
  inputs.forEach((input, i) => { input.value = before?.[i] ?? ''; });
  const check = el('button', { class: 'main', onclick: finish }, 'Check');
  function finish() {
    const given = inputs.map(i => i.value.trim());
    for (const i of inputs) i.disabled = true;
    check.remove();
    answered(grade(given, a), given);
  }
  return { parts: sentence(question, inputs), check };
}

// Tap the lines in the right order. A tap on a placed line takes it back. Here `given` has the numbers of the lines.
function order({ q, a, lesson }, answered, { before = [] }) {
  const placed = before.map(n => a[n - 1]), rest = before.length ? [] : shuffled(a), { language: lang } = lesson;
  const top = el('ol', { class: 'placed', lang }), below = el('div', { class: 'choices', lang });
  const check = el('button', { class: 'main', onclick: () => {
    for (const b of top.querySelectorAll('button')) b.disabled = true;
    check.remove();
    answered(placed.every((line, i) => line === a[i]) ? 'right' : 'wrong', placed.map(line => a.indexOf(line) + 1));
  } }, 'Check');
  function draw() {
    const line = (text, from, to) => el('button', { onclick: () => { from.splice(from.indexOf(text), 1); to.push(text); draw(); } }, text);
    top.replaceChildren(...placed.map(t => el('li', {}, line(t, placed, rest))));
    below.replaceChildren(...rest.map(t => line(t, rest, placed)));
    check.disabled = rest.length > 0;
  }
  draw();
  return { parts: [q && el('p', { class: 'sentence', lang }, q), top, below], check };
}

// Speak or write for yourself, compare, and say how it went. What you write is never checked.
// `write` has the headings of the boxes to write in. An empty list: nothing to write, such as when you repeat after the sound.
function self({ q, a, exercise, lesson }, answered, { hear }) {
  const { language: lang } = lesson;
  const boxes = (exercise.write ?? ['']).map(name => ({ name, box: el('textarea', { ...AS_TYPED, rows: 2, 'aria-label': name || 'Your answer', lang }) }));
  const rate = result => () => {
    for (const b of buttons.children) b.disabled = true;
    const written = boxes.filter(b => b.box.value.trim()).map(b => `${b.name && `${b.name}: `}${b.box.value.trim()}`);
    answered(result, written.length ? written : undefined);
  };
  const buttons = el('div', { class: 'two' }, el('button', { onclick: rate('wrong') }, 'Ask me again'), el('button', { class: 'main', onclick: rate('right') }, 'Got it'));
  const show = el('button', { class: 'main', onclick: () => {
    document.activeElement?.blur();  // puts the keyboard away
    for (const { box } of boxes) if (box.value.trim()) box.readOnly = true; else (box.closest('label') ?? box).remove();
    show.replaceWith(el('div', { class: 'model' }, el('small', {}, 'Example answer'), el('p', { lang }, a[0]), hear()), buttons);
    buttons.scrollIntoView({ block: 'nearest' });
  } }, 'Show an example answer');
  return { parts: [q && el('p', { class: 'sentence', lang }, q), ...boxes.map(({ name, box }) => name ? el('label', { lang }, name, box) : box), a ? show : buttons] };
}

// What to do, in the app's own words. An exercise can have its own `hint`.
export function hintFor({ exercise: { kind, hint, write }, a, q }) {
  return hint || {
    pick: a?.length > 1 ? 'Tap the answers, from the first gap to the last. Tap a gap to empty it.' : 'Tap the right answer.',
    type: q.includes('{}') ? 'Type what goes in the gap.' : 'Type your answer.',
    order: 'Tap the lines in the right order. Tap a placed line to take it back.',
    self: write?.length === 0 ? 'Say it out loud.' : 'Say your answer out loud, or write it here.',
  }[kind];
}

// What the app says about each result.
export const VERDICTS = { right: 'Right', accents: 'Check the accents', wrong: 'Not yet' };

// The whole sentence with the right answers in bold.
export function solution({ q, a, exercise }) {
  if (exercise.kind === 'order') return a.flatMap(line => [line, el('br')]);
  const first = a.map(x => el('b', {}, [x].flat()[0])), parts = q.split('{}');
  return parts.length === 1 ? [q, ' → ', first[0]] : parts.flatMap((text, i) => i ? [first[i - 1], text] : [text]);
}

// What you answered, to compare.
export const yours = ({ exercise, lesson }, { a }) => el('p', { class: 'soft' }, exercise.kind === 'type' ? 'You wrote: ' : 'You chose: ', el('span', { lang: lesson.language }, a || 'nothing'));
