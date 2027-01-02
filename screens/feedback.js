// What the app says about an answer: whether it is right, and if not, what is right, what you gave, and the rule.
import { el, fill, icon, sheet } from './dom.js';
import { bookText, explains, gapsOf, ruleFor, solution } from './text.js';

export const VERDICTS = { right: 'Right', accents: 'Check the accents', wrong: 'Not yet' };

// What you answered, to compare. `answer` is what is saved, here and below.
export function yours(question, answer) {
  const { exercise, lesson } = question, given = gapsOf(question, answer).flatMap(({ given }, i) => i ? [' / ', given] : [given]);
  return el('p', { class: 'yours soft' }, exercise.kind === 'type' ? 'You wrote: ' : 'You chose: ',
    el('span', { lang: lesson.language }, !answer.a ? 'nothing' : given.includes(undefined) ? answer.a : given));
}

// Shows it in `place`, at the bottom of the screen. `hear` is a button to hear the right answer, if there is a recording of
// it, and `forgive` is what “Count as right” does.
export function showPanel(place, question, answer, { hear, forgive }) {
  const { r: result } = answer, isMiss = result !== 'right';
  fill(place, el('div', { id: 'verdict', class: result, lang: 'en' },
    el('div', { id: 'said', role: 'status' }, el('p', {}, icon(result), el('b', {}, VERDICTS[result])), isMiss && whatIsRight(question, answer)),
    hear,
    isMiss && whatToDo(question, answer, forgive)));
  for (const text of place.querySelectorAll('.solution, .rule p')) fadeOut(text);
}

// The same over the page, for when the keyboard would be in front of the panel.
export function explain(question, answer, { forgive }) {
  const close = sheet(VERDICTS[answer.r], whatIsRight(question, answer), whatToDo(question, answer, () => { close(); forgive(); }));
}

const whatIsRight = (question, answer) => [
  el('p', { class: 'solution', lang: question.lesson.language }, solution(question, answer)),
  question.exercise.kind !== 'order' && yours(question, answer),
];
const whatToDo = (question, answer, forgive) => [
  answer.r === 'wrong' && question.exercise.note && rule(question),
  el('button', { class: 'link', onclick: forgive }, 'Count as right'),
];

// The lines of the grammar box that explain it, and a button for the whole box.
function rule(question) {
  const { note } = question.exercise, lines = ruleFor(question), isAll = lines?.length === note.split('\n').length;
  const more = el('button', { class: 'link', onclick: () => sheet('Grammar from the book', el('p', {}, bookText(note, explains(question)))) }, lines ? 'More grammar' : 'Grammar from the book');
  return el('div', { class: 'rule' }, lines && el('p', {}, lines), !isAll && more);
}

// A long text scrolls on its own, and fades out at the bottom while there is more: the lower part of it, see .more in
// style.css. When a marked line would be there, or out of sight, the text begins with the first of them.
function fadeOut(text) {
  const more = () => text.scrollHeight - text.scrollTop - text.clientHeight > 4, fade = () => text.classList.toggle('more', more());
  const marked = [...text.querySelectorAll('.this')], top = line => line.offsetTop - text.offsetTop;
  if (more() && marked.some(line => top(line) + line.offsetHeight > .6 * text.clientHeight)) text.scrollTop = top(marked[0]);
  text.onscroll = fade;
  fade();
}
