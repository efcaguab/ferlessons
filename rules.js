// What counts as right, when a question comes back, and which questions are next. No screens and no storage here,
// only values in and values out. Start reading here.

// An answer is { q: key of the question, t: time in ms, r: result, a: what was typed or chosen if it was not right, or
// what was written in a speaking or writing exercise }.
// The results: 'right', 'accents' (right apart from the accents) and 'wrong'.

// The answer to keep. `given` is a list: one text for each gap, or for each box that you wrote in.
export function answerTo({ key, exercise }, result, given, now = Date.now()) {
  const answer = { q: key, t: now, r: result };
  if (given && (result !== 'right' || exercise.kind === 'self')) answer.a = given.join(' / ');
  return answer;
}
// “Count as right”. The time stays, because that makes it the same answer, now with another result.
export const asRight = ({ q, t }) => ({ q, t, r: 'right' });

// ---- Checking

const tidy = text => String(text).normalize('NFC').toLowerCase().replace(/[.,:;!?…„“”"‚‘’'()–—-]/g, ' ').replace(/\s+/g, ' ').trim();
const bare = text => tidy(text).normalize('NFD').replace(/\p{M}/gu, '');

// One gap. `accepted` is a text, or a list of texts that are all right.
export function gradeGap(given, accepted) {
  const all = [accepted].flat();
  if (all.some(a => tidy(a) === tidy(given))) return 'right';
  return all.some(a => bare(a) === bare(given)) ? 'accents' : 'wrong';
}

// A question is as good as its worst gap. Both lists have one text or more for each gap.
export function grade(given, answers) {
  const results = answers.map((a, i) => gradeGap(given[i], a));
  return ['wrong', 'accents'].find(r => results.includes(r)) ?? 'right';
}

// ---- When a question comes back

// Days to wait at each level. A right answer goes one level up, and a miss goes back to the first.
export const WAITS = [1, 3, 7, 21, 60];
const FIRST_TIME_RIGHT = 2;  // the level to start at

// The number of the day on this device's calendar.
export const dayOf = time => { const d = new Date(time); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };

// From all answers to one question, oldest first, to { level, due, first, last }. `due` is the number of a day, `first` the
// time of the first answer, and `last` the whole last answer.
// Only the first answer of a day moves the level: getting it right a minute after a miss proves little.
// Practising before the question is due doesn't move it up either, but a miss then does count, when it is the first answer
// of that day or isn't put right.
export function stateOf(answers) {
  let level = null, due = null, day = null;
  for (const { t, r } of answers) {
    const sameDay = dayOf(t) === day;
    day = dayOf(t);
    if (sameDay) continue;
    if (r !== 'right') level = 0;
    else if (level === null) level = FIRST_TIME_RIGHT;
    else if (day >= due) level = Math.min(level + 1, WAITS.length - 1);
    else continue;
    due = day + WAITS[level];
  }
  const first = answers[0].t, last = answers.at(-1);
  // Missed, and never put right that day, for example because the app was closed: it can come back at once.
  if (last.r === 'wrong') due = day;
  return { level, due, first, last };
}

// Key of a question → its state, for the questions that have answers. `answers` has those to all questions, oldest first.
export function statesOf(answers) {
  const lists = new Map();
  for (const a of answers) { if (!lists.has(a.q)) lists.set(a.q, []); lists.get(a.q).push(a); }
  return new Map([...lists].map(([q, list]) => [q, stateOf(list)]));
}

// ---- The goal for a day

// So many different questions, right or wrong: a miss is practice too, and one that comes back counts once. Speaking counts
// as well. It is worked out from the answers, so it is the same on every device after a sync (in the same time zone).
export const GOAL = 40;
// The number of a day → the questions with an answer on it.
export function daysOf(answers) {
  const days = new Map();
  for (const { q, t } of answers) { const day = dayOf(t); if (!days.has(day)) days.set(day, new Set()); days.get(day).add(q); }
  return days;
}
export const doneOn = (days, day) => days.get(day)?.size ?? 0;
// The days of the week around a day, from Monday. Day 4 was a Monday.
export const weekOf = day => { const monday = day - (day + 3) % 7; return [0, 1, 2, 3, 4, 5, 6].map(i => monday + i); };

// ---- Which questions are next

export const unanswered = (questions, states) => questions.filter(q => !states.has(q.key));

// The lesson that you are in: the one with the last question that was new to you, so what came back doesn't change it. When
// that has no new questions left, it is the next one that has any, or else the first one that has.
// So lessons can be added in any order, and an earlier or later one doesn't come in between until you open it yourself.
export function lessonNow(lessons, states) {
  const last = lessons.map(l => Math.max(0, ...l.questions.map(q => states.get(q.key)?.first ?? 0)));
  const at = Math.max(0, last.indexOf(Math.max(...last)));
  return [...lessons.slice(at), ...lessons].find(l => unanswered(l.questions, states).length);
}

// The longest overdue first. A test that isn't finished stays out, because its misses would give results away.
export function dueOn(questions, states, day) {
  const unfinished = new Set(unanswered(questions, states).map(q => q.section).filter(s => s?.test));
  return questions.filter(q => states.get(q.key)?.due <= day && !unfinished.has(q.section)).sort((a, b) => states.get(a.key).due - states.get(b.key).due);
}

// What “Continue” asks, in this order: `back`, some of what came back; `fresh`, what is new in the lesson that you are in;
// and `rest`, all else that came back, when nothing else is new. Without anything new, `back` has all of it.
export function toContinue(lessons, states, day) {
  const all = lessons.flatMap(l => l.questions), lesson = lessonNow(lessons, states);
  const fresh = lesson ? unanswered(lesson.questions, states) : [], waiting = inTurn(all, states, day);
  const many = fresh.length ? beforeNew(waiting, all, states, day) : waiting.length;
  const last = fresh.length === unanswered(all, states).length;
  return { lesson, back: waiting.slice(0, many), fresh, rest: last ? waiting.slice(many) : [] };
}

// What you missed, until you have had it right on two other days.
const isMiss = ({ level }) => level < FIRST_TIME_RIGHT;

// What came back, in the order to ask it. First what you missed, and of that speaking last, because it takes longer. Then
// one question from each exercise in turn, beginning with the exercise that you haven't seen for the longest time.
export function inTurn(all, states, day) {
  const due = dueOn(all, states, day), state = q => states.get(q.key), spoken = q => q.exercise.kind === 'self';
  const misses = due.filter(q => isMiss(state(q))), others = due.filter(q => !isMiss(state(q)));
  const seen = new Map();  // exercise → when you last saw it
  for (const q of all) if (state(q)) seen.set(q.exercise, Math.max(seen.get(q.exercise) ?? 0, state(q).last.t));
  const turn = new Map(), turns = new Map();  // question → its turn, and exercise → how many of its questions have one
  for (const q of others) { turn.set(q, turns.get(q.exercise) ?? 0); turns.set(q.exercise, turn.get(q) + 1); }
  return [...misses.sort((a, b) => spoken(a) - spoken(b)),
    ...others.sort((a, b) => turn.get(a) - turn.get(b) || seen.get(a.exercise) - seen.get(b.exercise))];
}

// How many of those go before what is new: at most MOST_BACK in one go, so that you get to something new. What you missed
// is always among them. The others stop when you have seen MOST_BACK questions again that day. It counts for the whole
// day, because otherwise a day with many short sittings would bring nothing new.
export const MOST_BACK = 10;
function beforeNew(waiting, all, states, day) {
  const misses = waiting.filter(q => isMiss(states.get(q.key))).length;
  const today = all.map(q => states.get(q.key)).filter(s => s && dayOf(s.first) < day && dayOf(s.last.t) === day).length;
  return Math.min(MOST_BACK, Math.max(misses, MOST_BACK - today));
}

// An exercise that you choose yourself: what is left of it, or else all of it, with what you know least well first. A test
// that you take again keeps its order. After it come the new questions of the next exercises, so that it never just stops.
// `all` has the questions of the whole lesson.
export function fromExercise(questions, all, states) {
  const next = unanswered(all.slice(all.indexOf(questions.at(-1)) + 1), states), left = unanswered(questions, states);
  if (left.length) return [...left, ...next];
  if (questions[0].section?.test) return [...questions, ...next];
  const of = q => states.get(q.key);
  return [...[...questions].sort((a, b) => of(a).level - of(b).level || of(a).due - of(b).due), ...next];
}

// In one go, a missed question comes back after this many others.
export const COMES_BACK = 4;

// ---- Choices

// With one gap, show the whole list of the book when it fits on a phone below the question: in at most MOST_ROWS rows.
// A longer list is cut to MOST_CHOICES: what is right, and the wrong choices that look most like it, in the order of the book.
export const MOST_CHOICES = 6, MOST_ROWS = 7;
export function choicesFor(question, random = Math.random) {
  const { options, a } = question;
  if (options.length <= MOST_CHOICES || a.length > 1 || rowsOf(options) <= MOST_ROWS) return options;
  const right = [a[0]].flat();
  const likeness = o => Math.max(...right.map(r => alike(o, r)));
  // At least three, also when much is right. Shuffled first, so that chance decides between choices that are equally alike.
  const others = shuffled(options.filter(o => !right.includes(o)), random).sort((x, y) => likeness(y) - likeness(x)).slice(0, Math.max(3, MOST_CHOICES - right.length));
  return options.filter(o => right.includes(o) || others.includes(o));
}

// About how many rows the choices take next to each other on an iPhone (358 points wide, in the font of the app).
// The same sizes as .choices.short in style.css.
const ROW = 358, LETTER = 8, AROUND = 34, NARROWEST = 64, BETWEEN = 8;
export function rowsOf(options) {
  let rows = 1, used = 0;
  for (const o of options) {
    const width = Math.max(NARROWEST, o.length * LETTER + AROUND);
    if (used && used + width > ROW) { rows++; used = 0; }
    rows += Math.ceil(width / ROW) - 1;  // a long one needs more than one row of its own
    used += width + BETWEEN;
  }
  return rows;
}

// ---- Several questions on one screen

// Whether all questions of an exercise go on one screen. There are at least four, without what makes a question tall: no
// pictures, and choices that fit in two rows side by side (.rows .choices in style.css). A text to look back at would be out
// of sight, unless there is a recording of it, because the player stays at the top.
const FEWEST = 4, SHARED_ROWS = 2;
export function fitsOneScreen({ kind, items, options, text, audio, write = [''] }) {
  if (items.length < FEWEST || items.some(i => i.image) || (text && !audio)) return false;
  if (kind === 'pick') return items.every(i => rowsOf(i.options ?? options) <= SHARED_ROWS);
  return kind === 'type' || (kind === 'self' && write.length < 2 && items.every(i => i.a));
}

// How much two texts look alike, from 0 to 1: the part of their pairs of letters that they share. Spaces count as letters, so
// the same beginning or ending of a word counts too, and with it the same case or gender.
export function alike(x, y) {
  const pairs = text => { const t = ` ${bare(text)} `; return [...t].slice(1).map((c, i) => t[i] + c); };
  const one = pairs(x), two = pairs(y), all = one.length + two.length;
  const shared = one.filter(p => { const i = two.indexOf(p); if (i >= 0) two.splice(i, 1); return i >= 0; }).length;
  return 2 * shared / all;
}

// Compares two texts. Both come back in parts, { text, differs }: the letters that differ are not in the other one, and a
// space can differ too. `common` is how much of them is the same, from 0 to 1. Capitals and punctuation make no difference,
// as in gradeGap().
export function letterByLetter(one, two) {
  const a = [...one.normalize('NFC')], b = [...two.normalize('NFC')], same = (i, j) => a[i].toLowerCase() === b[j].toLowerCase();
  // How many letters they share, in the same order, from letter i of one and letter j of the other.
  const shared = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) shared[i][j] = same(i, j) ? shared[i + 1][j + 1] + 1 : Math.max(shared[i + 1][j], shared[i][j + 1]);
  const inA = new Set(), inB = new Set();  // the places of those letters
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (same(i, j)) { inA.add(i++); inB.add(j++); } else if (shared[i + 1][j] >= shared[i][j + 1]) i++; else j++;
  }
  return { one: inParts(a, inA), two: inParts(b, inB), common: 2 * inA.size / (a.length + b.length || 1) };
}
function inParts(letters, shared) {
  const parts = [];
  letters.forEach((letter, i) => {
    const differs = !shared.has(i) && /[\p{L}\d ]/u.test(letter);
    if (parts.at(-1)?.differs === differs) parts.at(-1).text += letter; else parts.push({ text: letter, differs });
  });
  return parts;
}

export function shuffled(list, random = Math.random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
  return copy;
}
