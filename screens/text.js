// The texts of a lesson on the screen: the grammar box, the lines of it that explain a miss, and the right answer, with the
// letters that were different in yours.
import { alike, letterByLetter } from '../rules.js';
import { el } from './dom.js';

// The signs for the genders in a grammar box: “F: …” at the beginning of a line, or “(F)” after a word. Each has its own
// colour (.Ma, .Mi, .F and .N in style.css). Nothing depends on the colour, because the sign stays.
const ROW = /^(Ma|Mi|F|N): (.*)$/, SIGN = /\((Ma|Mi|F|N)\)/;

// A grammar box, one element for each line. `isMarked` says which lines stand out.
export function bookText(text, isMarked = () => false) {
  return text.split('\n').map(line => {
    const [, sign, ending] = line.match(ROW) ?? [], name = ['row', sign && 'gendered', isMarked(line) && 'this'].filter(Boolean).join(' ');
    if (sign) return el('span', { class: name }, el('b', { class: sign }, `${sign}: `), el('span', {}, ending));
    return el('span', { class: name }, line.split(SIGN).flatMap((part, i) => i % 2 ? ['(', el('b', { class: part }, part), ')'] : [part]));
  });
}

// Whether a line of the grammar box explains a question. Its `rule` says how those lines begin.
export const explains = ({ rule = [] }) => line => [rule].flat().some(start => line.startsWith(start));

// What to show of the grammar box after a miss: the lines that explain it, with those around them, up to the next empty one.
// Nothing when only other questions of the exercise have a `rule`, and the whole box when none has.
export function ruleFor(question) {
  const { note, items } = question.exercise, isRule = explains(question);
  if (!items.some(item => item.rule)) return bookText(note);
  const parts = note.split('\n\n').filter(part => part.split('\n').some(isRule));
  // A line that stands alone needs no mark.
  return parts.length ? bookText(parts.join('\n\n'), line => isRule(line) && !parts.includes(line)) : undefined;
}

// The whole sentence with the right answers in bold. With the `answer` that you typed, its letters are compared with yours.
export function solution(question, answer) {
  const { q, a, exercise } = question;
  if (exercise.kind === 'order') return a.map((line, i) => el('span', { class: 'row' }, `${i + 1}. ${line}`));
  const right = gapsOf(question, answer).map(gap => el('b', {}, gap.right)), parts = q.split('{}');
  return parts.length === 1 ? [q, ' → ', right[0]] : parts.flatMap((text, i) => i ? [right[i - 1], text] : [text]);
}

// For each gap what is `right`, and what was `given`. What was typed is compared letter by letter with the right answer that
// looks most like it. Of what was chosen, or without an `answer`, it is the first one in the lesson.
export function gapsOf({ a, exercise }, answer) {
  const given = exercise.kind === 'type' && answer?.a?.split(' / ') || [];
  if (given.length !== a.length) return a.map(accepted => ({ right: [accepted].flat()[0] }));
  return a.map((accepted, i) => {
    const right = [accepted].flat().reduce((best, text) => alike(text, given[i]) > alike(best, given[i]) ? text : best);
    return compared(given[i], right, .5) ?? { given: given[i], right };  // a few letters, so half of them is enough
  });
}

// What you wrote and what is right, with a line below the letters that the other one doesn't have. Nothing when they have less
// than `least` of their letters in common, because then you wrote something else.
export function compared(given, right, least = .75) {
  const parts = letterByLetter(given, right);
  return parts.common < least ? undefined : { given: underlined(parts.one), right: underlined(parts.two) };
}
// VoiceOver would read the parts of a word one by one, so it gets the whole text.
const underlined = parts => el('span', { role: 'text', 'aria-label': parts.map(p => p.text).join('') }, parts.map(({ text, differs }) => differs ? el('u', {}, text) : text));
