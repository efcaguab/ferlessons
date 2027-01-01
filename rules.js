// What counts as right, when a question comes back, and which questions are next. No screens and no storage here,
// only values in and values out. Start reading here.

// An answer is { q: key of the question, t: time in ms, r: result, a: what was typed or chosen, if it was not right }.
// The results: 'right', 'accents' (right apart from the accents) and 'wrong'.

// ---- Checking

const tidy = text => String(text).normalize('NFC').toLowerCase().replace(/[.,!?…„“”"'’–-]/g, ' ').replace(/\s+/g, ' ').trim();
const bare = text => tidy(text).normalize('NFD').replace(/\p{M}/gu, '');

// One gap. `accepted` is a text, or a list of texts that are all right.
export function gradeGap(given, accepted) {
  const all = [accepted].flat();
  if (all.some(a => tidy(a) === tidy(given))) return 'right';
  return all.some(a => bare(a) === bare(given)) ? 'accents' : 'wrong';
}

// A question is as good as its worst gap.
export function grade(given, answers) {
  const results = answers.map((a, i) => gradeGap(given[i] ?? '', a));
  return ['wrong', 'accents'].find(r => results.includes(r)) ?? 'right';
}

// ---- When a question comes back

// Days to wait at each level. A right answer goes one level up, and a miss goes back to the first.
export const WAITS = [1, 3, 7, 21, 60];
const FIRST_TIME_RIGHT = 2;  // the level to start at

// The number of the day on this device's calendar.
export const dayOf = time => { const d = new Date(time); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };

// From all answers to one question, oldest first, to { level, due, first }. `due` is the number of a day, `first` the time of
// the first answer.
// Only the first answer of a day moves the level: getting it right a minute after a miss proves little.
// Practising before the question is due doesn't move it up either, but a miss then does count, when it is the first answer
// of that day or isn't put right.
export function stateOf(answers) {
  let level = null, due = null, last = null;
  for (const { t, r } of answers) {
    const day = dayOf(t), again = last !== null && dayOf(last.t) === day;
    last = { t, r };
    if (again && level !== null) continue;
    if (r === 'wrong' || r === 'accents') level = 0;
    else if (level === null) level = FIRST_TIME_RIGHT;
    else if (day >= due) level = Math.min(level + 1, WAITS.length - 1);
    else continue;
    due = day + WAITS[level];
  }
  // Missed, and never put right that day, for example because the app was closed: it can come back at once.
  if (last?.r === 'wrong') due = dayOf(last.t);
  return last && { level, due, first: answers[0].t };
}

// Key of a question → its state, for the questions that have answers.
export function statesOf(answers) {
  const byQuestion = Map.groupBy ? Map.groupBy(answers, a => a.q) : answers.reduce((m, a) => m.set(a.q, [...(m.get(a.q) ?? []), a]), new Map());
  return new Map([...byQuestion].map(([q, list]) => [q, stateOf(list.sort((a, b) => a.t - b.t))]));
}

// ---- Which questions are next

export const unanswered = (questions, states) => questions.filter(q => !states.has(q.key));

// The lesson that you are in: the one with the last question that was new to you, so a review doesn't change it. When that has no new questions left, the next one that has.
// So lessons can be added in any order, and an earlier or later one doesn't come in between until you open it yourself.
export function lessonNow(lessons, states) {
  const last = lessons.map(l => Math.max(0, ...l.questions.map(q => states.get(q.key)?.first ?? 0)));
  const at = Math.max(0, last.indexOf(Math.max(...last)));
  return [...lessons.slice(at), ...lessons.slice(0, at)].find(l => unanswered(l.questions, states).length);
}

// The longest overdue first.
export const dueOn = (questions, states, day) => questions.filter(q => states.get(q.key)?.due <= day).sort((a, b) => states.get(a.key).due - states.get(b.key).due);

// An exercise that you choose yourself: what is left of it, or else the questions that you know least well.
export function fromExercise(questions, states) {
  const left = unanswered(questions, states);
  return (left.length ? left : [...questions].sort((a, b) => states.get(a.key).level - states.get(b.key).level || states.get(a.key).due - states.get(b.key).due));
}

// A mix: random questions, where the next one looks as different as possible. Questions that look alike go into one pile
// (same kind, and the same parts: picture, sound, one gap or more), and the mix takes one from each pile in turn.
export function mixed(questions, random = Math.random) {
  const piles = new Map();
  for (const q of shuffled(questions, random)) {
    const look = [q.exercise.kind, Boolean(q.image), Boolean(q.exercise.audio), q.a?.length > 1].join();
    piles.set(look, [...(piles.get(look) ?? []), q]);
  }
  const mix = [];
  for (let left = shuffled([...piles.values()], random); left.length; left = left.filter(p => p.length)) for (const pile of left) mix.push(pile.pop());
  return mix;
}

// In one go, a missed question comes back after this many others.
export const COMES_BACK = 4;

// ---- Choices

// A phone has little room. With one gap and a long list, show the right choice and a few others, in the order of the book.
export const MOST_CHOICES = 6;
export function choicesFor(question, random = Math.random) {
  const { options, a } = question;
  if (a.length > 1 || options.length <= MOST_CHOICES) return options;
  const right = [a[0]].flat(), others = options.filter(o => !right.includes(o));
  while (others.length + right.length > MOST_CHOICES) others.splice(Math.floor(random() * others.length), 1);
  return options.filter(o => right.includes(o) || others.includes(o));
}

export function shuffled(list, random = Math.random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
  return copy;
}
