// The texts of a lesson on the screen: the grammar box, the lines of it that explain a miss, and the right answer.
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

// The whole sentence with the right answers in bold.
export function solution({ q, a, exercise }) {
  if (exercise.kind === 'order') return a.flatMap(line => [line, el('br')]);
  const first = a.map(x => el('b', {}, [x].flat()[0])), parts = q.split('{}');
  return parts.length === 1 ? [q, ' → ', first[0]] : parts.flatMap((text, i) => i ? [first[i - 1], text] : [text]);
}
