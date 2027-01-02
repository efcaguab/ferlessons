// The four kinds of questions, and all that is different between them. Whether an answer comes back, or is saved, is up to
// the screen that shows the question: practice.js, or together.js for several at once.
import { grade, gradeGap, MOST_CHOICES, shuffled } from '../rules.js';
import { AS_TYPED, el, icon } from './dom.js';
import { compared } from './text.js';

// Each kind makes a question, and calls answered(result, given) when you have answered. That happens once, because then it
// switches off its own buttons and fields. `given` is a list with what you typed or chose: one text for each gap. It returns
//   parts    the elements of the question
//   check    the button to tap when you are done. With one gap to choose for there is none, because the tap is the answer
//   mark     shows a result where you gave the answer, and after “Count as right” once more. Not for `self`
//   isFull   whether every gap has something in it, and `finish` does what the button does. Only for `pick` and `type`, and
//            for `type` also isRight, whether what is there now is right
// It gets
//   options  the choices to show
//   isTest   whether the result has to wait. Then there is always a button, “Next”, and you can change the answer until you tap it
//   hear     says the answer, and returns a button to hear it again, if there is a recording of it
export const kinds = { pick, type, order, self };

// The question as a line of text, with `gaps` (elements) in its gaps, or below it when it has none.
function sentence({ q, lesson }, gaps) {
  const parts = q.split('{}'), props = { class: 'sentence', lang: lesson.language };
  if (parts.length === 1) return [el('p', props, q), ...gaps.map(g => el('p', { class: 'below' }, g))];
  return [el('p', props, ...parts.flatMap((text, i) => i ? [gaps[i - 1], text] : [text]))];
}

// Green or red, where you gave the answer, with a small sign unless there is no room for it. A wrong accent is neither.
function show(element, result, hasRoom = true) {
  for (const r of ['right', 'wrong']) element.classList.toggle(r, r === result);
  element.querySelector('.sign')?.remove();
  if (result && hasRoom) element.append(el('i', { class: 'sign' }, icon(result)));
}

const doneButton = (isTest, onclick) => el('button', { class: 'main', onclick }, isTest ? 'Next' : 'Check');

// Tap the answers into the gaps, from the first to the last.
function pick(question, answered, { options, isTest }) {
  const { q, a, lesson } = question, given = a.map(() => null), isOne = a.length === 1;
  // Every choice is in each gap, unseen, so that a gap has room for any of them and nothing moves when you choose.
  const gaps = a.map((_, i) => el('button', { class: 'gap', 'aria-label': `Gap ${i + 1}`, onclick: () => { given[i] = null; draw(); } }, options.map(text => el('span', { 'aria-hidden': 'true' }, text)), el('b')));
  const choices = options.map(text => el('button', { onclick: () => {
    given[isOne ? 0 : given.indexOf(null)] = text;
    draw();
    if (isOne && !isTest) finish();
  } }, text));
  const check = doneButton(isTest, finish);
  function draw() {
    gaps.forEach((gap, i) => {
      gap.querySelector('b').textContent = given[i] ?? '';
      gap.setAttribute('aria-label', given[i] ? `Gap ${i + 1}: ${given[i]}` : `Gap ${i + 1}`);
      gap.classList.toggle('next', given.indexOf(null) === i);
    });
    choices.forEach((choice, i) => {
      choice.disabled = !isOne && !given.includes(null);
      choice.classList.toggle('chosen', given.includes(options[i]));
      if (isOne && isTest) choice.setAttribute('aria-pressed', given[0] === options[i]);
    });
    check.disabled = given.includes(null);
  }
  function finish() {
    check.disabled = true;
    if (!isTest) for (const b of [...gaps, ...choices]) b.disabled = true;
    answered(given.every(fits) ? 'right' : 'wrong', given);
  }
  // Here an accent can be the whole point, such as i or í, so there is no “nearly”.
  function fits(text, i) { return [a[i]].flat().includes(text); }
  // With one gap, on the choices too: what you tapped, and what is right.
  function mark(result) {
    gaps.forEach((gap, i) => show(gap, result === 'right' || fits(given[i], i) ? 'right' : 'wrong', !isOne));
    if (isOne) choices.forEach((choice, i) => show(choice, options[i] === given[0] ? result : result === 'wrong' && fits(options[i], 0) && 'right'));
  }
  draw();
  // Side by side when they are short, or when there are many.
  const short = choices.length > MOST_CHOICES || choices.every(c => c.textContent.length < 14);
  return {
    parts: [...sentence(question, q.includes('{}') ? gaps : []), el('div', { class: short ? 'choices short' : 'choices', lang: lesson.language }, choices)],
    check: (!isOne || isTest) && check,
    mark, finish, isFull: () => !given.includes(null),
  };
}

function type(question, answered, { isTest }) {
  const { a } = question, size = x => Math.max(...[x].flat().map(t => t.length)), came = performance.now();
  const inputs = a.map((x, i) => el('input', { ...AS_TYPED, 'aria-label': `Gap ${i + 1}`, size: Math.min(size(x) + 2, 26), enterkeyhint: i < a.length - 1 ? 'next' : 'go', onkeydown: e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    if (!e.repeat) onEnter(i);
  } }));
  const given = () => inputs.map(i => i.value.trim()), isFull = () => given().every(Boolean);
  // Goes to the next gap, and at the end checks. Never with an empty gap, because after Enter twice that is the next question.
  // Only the button can give an answer with nothing in it.
  function onEnter(i) {
    const next = inputs[i + 1] ?? inputs.find(input => !input.value.trim());
    if (next) next.focus(); else finish();
  }
  // In a test “Next” is in the same place again for the next question, so another tap on it right away is no answer.
  const check = doneButton(isTest, () => { if (!isTest || given().some(Boolean) || performance.now() - came > 1500) finish(); });
  function finish() {
    const texts = given();
    for (const i of inputs) i.disabled = true;
    check.remove();
    answered(grade(texts, a), texts);
  }
  const mark = result => inputs.forEach((input, i) => show(input, result === 'right' ? result : gradeGap(input.value, a[i]), false));
  return { parts: sentence(question, inputs), check, mark, finish, isFull, isRight: () => grade(given(), a) === 'right' };
}

// Tap the lines in the right order. Each gets its number where it is, so nothing moves. Another tap takes the number back,
// and the next line that you tap gets it. Here `given` has the places that the lines should have.
function order({ q, a, lesson }, answered, { isTest }) {
  const lines = shuffled(a), given = a.map(() => null), { language: lang } = lesson;  // place → the number of a line in `lines`
  const numbers = lines.map(() => el('b', { class: 'number' })), buttons = lines.map((text, i) => el('button', { onclick: () => tap(i) }, numbers[i], el('span', {}, text)));
  const count = el('small', { role: 'status' }), check = doneButton(isTest, finish);
  function tap(i) {
    const place = given.indexOf(i);
    if (place < 0) given[given.indexOf(null)] = i; else given[place] = null;
    draw();
  }
  function draw() {
    const placed = given.filter(i => i !== null).length;
    buttons.forEach((button, i) => {
      numbers[i].textContent = given.includes(i) ? given.indexOf(i) + 1 : '';
      button.classList.toggle('chosen', given.includes(i));
    });
    count.textContent = `${placed} of ${a.length}`;
    count.hidden = placed === a.length;
    check.disabled = placed < a.length;
  }
  function finish() {
    check.disabled = true;
    if (!isTest) for (const b of buttons) b.disabled = true;
    answered(given.every(fits) ? 'right' : 'wrong', given.map(i => a.indexOf(lines[i]) + 1));
  }
  function fits(i, place) { return lines[i] === a[place]; }
  // Each line shows the number that it should have. When two lines are the same, one that is right keeps its own.
  function mark() {
    const should = given.map((i, place) => fits(i, place) ? i : null);
    a.forEach((text, place) => { should[place] ??= lines.findIndex((line, i) => line === text && !should.includes(i)); });
    should.forEach((i, place) => { numbers[i].textContent = place + 1; show(buttons[i], given[place] === i ? 'right' : 'wrong'); });
  }
  draw();
  return { parts: [q && el('p', { class: 'sentence', lang }, q), el('div', { class: 'choices lines', lang }, buttons)], check: el('div', { class: 'foot' }, count, check), mark };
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
    const [first] = boxes, text = boxes.length === 1 && first.box.value.trim(), marks = text && compared(text, a[0]);
    for (const { box } of boxes) if (box.value.trim()) box.readOnly = true; else (box.closest('label') ?? box).remove();
    if (marks) first.box.replaceWith(el('span', { class: 'mine', lang }, marks.given));
    show.replaceWith(el('div', { class: 'model' }, el('small', {}, 'Example answer'), el('p', { lang }, marks ? marks.right : a[0]), hear()), buttons);
    buttons.scrollIntoView({ block: 'nearest' });
  } }, 'Show an example answer');
  return { parts: [q && el('p', { class: 'sentence', lang }, q), ...boxes.map(({ name, box }) => name ? el('label', { lang }, name, box) : box), a ? show : buttons] };
}

// What to do, in the app's own words. An exercise can have its own `hint`. How to take something back is always added here.
export function hintFor({ exercise: { kind, hint, write }, a, q }) {
  const several = kind === 'pick' && a.length > 1;
  const what = hint || {
    pick: several ? 'Tap the answers, from the first gap to the last.' : 'Tap the right answer.',
    type: q.includes('{}') ? 'Type what goes in the gap.' : 'Type your answer.',
    order: 'Tap the lines in the right order.',
    self: write?.length === 0 ? 'Say it out loud.' : 'Say your answer out loud, or write it here.',
  }[kind];
  return what + (several ? ' Tap a gap to empty it.' : kind === 'order' ? ' Tap a line again to remove its number.' : '');
}
