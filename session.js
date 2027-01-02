// One practice session, from the first question until you stop: what is next, when a miss comes back, how a test goes, and
// the score at the end. No screen code here, and nothing is saved here: screens/practice.js does both.
import { COMES_BACK, fitsOneScreen } from './rules.js';

export class Session {
  // `questions` is what to practise, in this order. Those that are also in `back` came back from earlier. They go one at a
  // time, and when they are from a test, they are like all others.
  // `states` is what earlier answers say about a question, by its key (statesOf in rules.js), and `all` has the questions of
  // all lessons. They are for a test of which you did a part before.
  constructor(questions, { back = [], states = new Map(), all = questions } = {}) {
    this.back = new Set(back);
    this.states = states;
    this.all = all;
    this.queue = [...questions];  // still to ask
    this.taken = [];  // on the screen now
    this.test = null;  // the section of the test that you are in the middle of
    this.noted = new Map();  // question → its answer in that test
    this.reported = new Set();  // the tests whose results you have seen
    this.tries = new Map();  // question → how often you have answered it
    this.scored = new Set();  // the questions in the score at the end
    this.missed = new Set();  // those of them that you missed
    this.skipped = new Set();  // left without an answer
    this.later = new Set();  // still to get right, on another occasion
  }

  // ---- What is next

  // Takes the questions for the next screen: one, or all that come next of an exercise with short ones. None at the end.
  // Look at testIsOver first, because then the results of the test come before the next question. And take them once for each
  // screen, because they aren't in the queue any more after this.
  take() {
    const [first] = this.queue;
    if (first && this.inTest(first)) this.test = first.section;
    return this.taken = this.takeWhile(q => q === first || (q.exercise === first.exercise && this.sharesScreen(first) && this.sharesScreen(q)));
  }

  // Takes the first ones of the queue, for as long as `fits` says yes.
  takeWhile(fits) {
    const end = this.queue.findIndex(q => !fits(q));
    return this.queue.splice(0, end < 0 ? this.queue.length : end);
  }

  // Whether a question shares its screen with the others of its exercise. A test, and what came back, always go one at a time.
  sharesScreen(question) { return !this.back.has(question) && !question.section.test && fitsOneScreen(question.exercise); }

  // The number of a question in its exercise, as you go through it. Those that you answered on another day count too.
  numberOf({ exercise }) {
    return exercise.items.length - this.queue.filter(q => q.exercise === exercise && !this.back.has(q) && !this.askedBefore(q)).length;
  }

  // Whether you have answered a question before in this session. After the results of a test, its misses are asked again.
  askedBefore(question) { return this.tries.has(question) || this.reported.has(question.section); }

  // Misses that come back at once, all together: after a test, or after a screen with several questions.
  askAgain(questions) { this.queue.unshift(...questions); }

  // ---- Answers

  // Speaking and writing have no right answer, so they aren't in the score, and a test has its own.
  count(question, result) {
    this.tries.set(question, (this.tries.get(question) ?? 0) + 1);
    if (question.exercise.kind === 'self' || (question.section.test && !this.back.has(question))) return;
    this.scored.add(question);
    if (result !== 'right') this.missed.add(question);
  }

  // An answer to a question that was on the screen alone.
  answer(question, result) {
    this.count(question, result);
    if (result !== 'wrong') return;
    // There is nothing to get right in a speaking exercise, so it doesn't come back when it is the only one left.
    const last = !this.queue.length || this.inTest(question) || this.inTest(this.queue[0]);
    if (question.exercise.kind === 'self' && last) this.later.add(question); else this.putBack(question);
  }

  // A miss comes back after a few others, but never in the middle of a test: then just before it. Nor in the middle of
  // questions that share a screen: then just after them.
  putBack(question) {
    const { queue } = this, test = queue.findIndex(q => this.inTest(q));
    const inMiddle = at => [queue[at - 1], queue[at]].every(q => q && this.sharesScreen(q)) && queue[at - 1].exercise === queue[at].exercise;
    let at = test < 0 ? COMES_BACK : Math.min(COMES_BACK, test);
    while (inMiddle(at)) at++;
    queue.splice(at, 0, question);
  }

  // “Count as right”. When it was missed before, it stays a miss in the score.
  forgive(question) {
    this.queue = this.queue.filter(q => q !== question);
    if (this.tries.get(question) === 1) this.missed.delete(question);
  }

  // Questions that you left without an answer on a screen with several. Those that you had missed before are for another day.
  skip(questions) { for (const q of questions) (this.tries.has(q) ? this.later : this.skipped).add(q); }

  // When you can't listen now: skips what is on the screen, and what comes right after it and needs sound too.
  skipSound() { this.skip([...this.taken, ...this.takeWhile(q => q.exercise.listen)]); }

  // ---- Tests

  // Whether the result has to wait until the end of a test. When you have seen the results, its questions are like others.
  inTest(question) { return Boolean(question.section.test) && !this.back.has(question) && !this.reported.has(question.section); }

  // Keeps an answer in a test. Returns whether to save it now. When you take a test again, its answers are saved at the end,
  // so that one you stop leaves no trace.
  note(question, answer) {
    this.noted.set(question, answer);
    return !this.takenBefore(this.test);
  }

  takenBefore(test) { const mine = this.all.filter(q => q.section === test); return mine.length > 0 && mine.every(q => this.states.has(q.key)); }

  get testIsOver() { return this.test !== null && this.queue[0]?.section !== this.test; }

  // Ends the test. `results` has each question with its answer, and `unsaved` the answers that still have to be saved.
  endTest() {
    const { test: section, noted } = this, again = this.takenBefore(section);
    // When you stopped half way, the answers from before count too.
    const earlier = again ? [] : this.all.filter(q => q.section === section && q.exercise.kind !== 'self' && !noted.has(q) && this.states.has(q.key));
    this.test = null;
    this.noted = new Map();
    this.reported.add(section);
    return { section, results: new Map([...earlier.map(q => [q, this.states.get(q.key).last]), ...noted]), unsaved: again ? [...noted.values()] : [] };
  }

  // ---- The end

  // Whether anything comes after the results of a test: more questions, or a last screen with something to say.
  get goesOn() { return Boolean(this.queue.length || this.scored.size || this.skipped.size || this.later.size); }

  // `right` is the number that you had right the first time, and `missed` has the other questions.
  summary() {
    const { scored, missed, skipped, later } = this;
    return { asked: scored.size, right: scored.size - missed.size, missed: [...missed], skipped: skipped.size, later: later.size };
  }
}
