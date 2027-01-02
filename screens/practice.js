// One question on the screen at a time, or all questions of an exercise when they are short (together.js), for as long as
// you like. Every answer is saved at once, so you can stop anywhere.
// A question that you miss comes back a few questions later, until you get it right. A test shows its results only at the end.
import { answerTo, asRight, choicesFor, COMES_BACK, isSet } from '../rules.js';
import * as store from '../store.js';
import { soon } from '../sync.js';
import { el, icon, plural, withFile } from './dom.js';
import { celebrate, countAnswers, goalLine } from './goal.js';
import { hintFor, kinds, solution, VERDICTS, yours } from './kinds.js';
import * as recordings from './recordings.js';
import { askTogether } from './together.js';

let round = 0;  // another number for each start, so that what was still going on can't end up in a later one
let settle = null;  // what to do before you leave a screen with several questions

export function leavePractice() { round++; settle = null; recordings.stop(); }

// The app may not come back from the background, so what is on the screen is settled now.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') settle?.(); });

// `questions` is what to practise, in this order. In a review, questions from a test are like all others.
export function startPractice(screen, state, go, questions, { review = false } = {}) {
  const mine = ++round, queue = [...questions], missed = new Set(), { states } = state;
  let test = null;  // the section of the test you are in
  const sitting = new Map(), reported = new Set();  // question → answer in this test, and the tests whose results you have seen
  const partOf = section => state.courses.flatMap(c => c.lessons).flatMap(l => l.questions).filter(q => q.section === section);
  const takenBefore = section => { const all = partOf(section); return all.length > 0 && all.every(q => states.has(q.key)); };
  const inTest = q => Boolean(q.section.test) && !review, held = q => inTest(q) && !reported.has(q.section);
  // `skipped`: left without an answer on a screen with several. `scored`: the questions in the score at the end. Speaking and writing have no right answer, so they don't count, and a test has its own score.
  const scored = new Set(), skipped = new Set();
  const inSet = q => !review && !q.section.test && isSet(q.exercise);  // a review mixes exercises, so there it is always one at a time
  let shown = null;  // the exercise that is on the screen
  const goal = goalLine(state), context = el('div', { id: 'context' }), body = el('div', { id: 'question' }), foot = el('footer');
  const notice = el('p', { class: 'soft', role: 'status', hidden: true }, 'Your last answers aren’t saved yet. They are kept aside, and the app tries again with the next one.');
  screen.replaceChildren(el('header', {}, el('button', { class: 'round', 'aria-label': 'Stop', onclick: async () => { body.inert = true; await settle?.(); if (mine === round) go('home'); } }, icon('close')), goal), notice, context, body, foot);
  next();

  function next() {
    settle = null;
    context.classList.remove('set');
    foot.replaceChildren();
    recordings.hush();
    if (test && queue[0]?.section !== test) return showResults();
    // Not in the middle of a test, and without the tune over a recording that plays on.
    if (!test) celebrate(state, { stop: () => go('home'), quiet: recordings.isPlaying() && queue[0]?.exercise === shown });
    if (!queue.length) return finish();
    const question = queue[0];
    if (question.exercise !== shown) showContext(question); else foldContext();
    if (inSet(question)) showSet(question.exercise); else showQuestion(question);
    screen.scrollTop = 0;
  }

  // What belongs to the whole exercise. After the first question it folds (foldContext), but the sound stays and plays on.
  function showContext({ exercise: e, lesson }) {
    shown = e;
    recordings.stop();
    const fold = (title, text) => text && el('details', { class: 'fold' }, el('summary', {}, title), el('p', {}, text));
    context.replaceChildren(
      el('small', {}, e.added ? `${e.source} · not an exercise in the book` : e.source),
      el('h2', { lang: lesson.language }, e.task),
      ...(held(queue[0]) ? [el('p', { class: 'hint' }, 'This is a test. You see the results at the end.')] : []),
      ...[e.example && el('p', { class: 'example' }, e.example), fold('Grammar from the book', e.note), fold('From the teacher’s guide', e.tip), e.text && el('details', { class: 'fold text' }, el('summary', e.textTitle ? { lang: lesson.language } : {}, e.textTitle ?? 'Read the text'), el('p', {}, e.text))].filter(Boolean));
    if (e.audio) context.append(el('div', { class: 'player' }, recordings.playerFor(queue[0])));
  }

  // After the first question, the instructions are one line that opens with a tap. A text to read and the sound stay.
  function foldContext() {
    if (context.querySelector('.brief')) return;
    const parts = [...context.children].filter(e => !e.matches('h2, .text, .player'));
    context.querySelector('h2').remove();
    context.prepend(el('details', { class: 'fold brief' }, el('summary', {}, el('span', { lang: queue[0].lesson.language }, shown.task)), el('div', { class: 'inside' }, parts, el('p', { class: 'hint what' }))));
  }

  // What to do: with the question, or in the folded instructions.
  function hint(question) {
    const text = hintFor(question), folded = context.querySelector('.what');
    if (folded) folded.textContent = text; else return el('p', { class: 'hint' }, text);
  }

  const answered = new Set(), later = new Set();  // `later`: still to get right, on another occasion

  // Never stands in the way of the next question. An answer that can't be saved now is kept, and goes with the next one.
  async function save(...answers) {
    const saving = store.saveAnswers(answers);
    soon();  // before the wait, so that a sync when you leave the app takes these along
    countAnswers(state, answers);
    goal.update();
    try { await saving; notice.hidden = true; } catch { notice.hidden = false; }
  }

  // `before` is an answer in a test that you want to change: what was given, and the choices that were shown.
  function showQuestion(question, before) {
    const { exercise: { kind }, lesson } = question;
    const picture = question.image && el('div', { class: 'picture' }, withFile(el('img', { alt: 'The picture for this question' }), lesson.folder + question.image, 'picture'));
    const voice = held(question) ? {} : recordings.voiceOf(question);  // silent in a test
    let answeredNow = false;
    const options = before?.options ?? choicesFor(question);
    const { parts, check } = kinds[kind](question, answer, { options, before: before?.given, hear: () => hear(voice) });
    body.replaceChildren(...[hint(question), picture, ...parts, check].filter(Boolean));

    // `given` is what was typed or chosen, one text for each gap.
    async function answer(result, given) {
      if (answeredNow) return;  // a double tap
      answeredNow = true;
      const saved = answerTo(question, result, given);
      if (held(question)) test = question.section;
      if (held(question) && kind !== 'self') return hold(question, saved, given, options);
      const first = tally(question, result);
      queue.shift();
      // There is nothing to get right in a speaking exercise, so it doesn't come back when it is the only one left.
      if (result === 'wrong' && (kind !== 'self' || (queue.length && !held(question) && !held(queue[0])))) comesBack(question);
      else if (result === 'wrong') later.add(question);
      const write = save(saved);
      if (kind === 'self') { await write; if (mine === round) next(); return; }

      const on = el('button', { class: 'main', 'aria-describedby': 'said', onclick: async () => { on.disabled = true; await write; if (mine === round) next(); } }, 'Next');
      // A long text in the verdict scrolls on its own, and fades out at the bottom while there is more.
      const long = [], fade = p => p.classList.toggle('more', p.scrollHeight - p.scrollTop - p.clientHeight > 4);
      const scrolling = (props, ...text) => { const p = el('p', { ...props, onscroll: () => fade(p) }, ...text); long.push(p); return p; };
      const said = el('div', { id: 'said', role: 'status' }, el('p', {}, icon(result), el('b', {}, VERDICTS[result]))), verdict = el('div', { id: 'verdict', class: result, lang: 'en' }, said);
      if (result !== 'right') {
        said.append(scrolling({ class: 'solution', lang: lesson.language }, ...solution(question)));
        if (kind !== 'order') said.append(yours(question, saved));
      }
      if (result !== 'right') said.append(el('button', { class: 'link', onclick: async () => {
        for (const b of [on, ...verdict.querySelectorAll('button')]) b.disabled = true;
        await write;
        await save(asRight(saved));
        if (mine !== round) return;
        if (queue.includes(question)) queue.splice(queue.indexOf(question), 1);
        if (first) missed.delete(question);
        next();
      } }, 'Count as right'));
      const again = hear(voice, result);
      if (again) verdict.append(again);
      // After a miss, the rule is there without a tap.
      if (result === 'wrong' && question.exercise.note) verdict.append(el('div', { class: 'rule' }, el('small', {}, 'Grammar from the book'), scrolling({}, question.exercise.note)));
      foot.replaceChildren(verdict, on);  // together at the bottom, so that it shows however long the page is
      long.forEach(fade);
      on.focus({ preventScroll: true });
      // The page itself stays where it is: after a miss, the verdict has the whole sentence too.
    }
  }

  // Plays what there is to hear with an answer, and returns a button to hear the voice again.
  function hear(voice, result) {
    recordings.playAnswer(voice, result);
    return voice.address && recordings.hearButton(voice, { class: 'link hear' }, 'Hear it');
  }

  // Keeps the score. Returns whether this was the first answer to the question.
  function tally(question, result) {
    const first = !answered.has(question.key);
    answered.add(question.key);
    if (question.exercise.kind === 'self' || inTest(question)) return first;
    if (first) scored.add(question);
    if (result !== 'right') missed.add(question);
    return first;
  }

  // The next questions of this exercise, all on one screen. The misses come back together, right after it.
  function showSet(exercise) {
    const end = queue.findIndex(q => q.exercise !== exercise), questions = queue.splice(0, end < 0 ? queue.length : end);
    const set = askTogether(questions, {
      save, answered: tally, forgive: q => missed.delete(q),
      next: (again, left) => {
        if (mine !== round) return;
        for (const q of left) (answered.has(q.key) ? later : skipped).add(q);
        queue.unshift(...again);
        next();
      },
    });
    settle = set.settle;
    context.classList.add('set');
    body.replaceChildren(...[hint(questions[0]), set.page].filter(Boolean));
    foot.replaceChildren(...set.footer);
  }

  // A miss comes back after a few others, but never in the middle of a test: then just before it. Nor in the middle of
  // questions that share a screen: then just after them.
  function comesBack(question) {
    const test = queue.findIndex(held);
    let at = test < 0 ? COMES_BACK : Math.min(COMES_BACK, test);
    while (queue[at] && inSet(queue[at]) && queue[at].exercise === queue[at - 1]?.exercise) at++;
    queue.splice(at, 0, question);
  }

  // An answer in a test: nothing about right or wrong, and you can still change it. It is saved when you go on.
  // When you take a test again, the answers are saved at the end, so that one you stop leaves no trace.
  function hold(question, answer, given, options) {
    const on = el('button', { class: 'main', onclick: async () => {
      for (const b of foot.querySelectorAll('button')) b.disabled = true;
      queue.shift();
      answered.add(question.key);
      sitting.set(question, answer);
      if (!takenBefore(test)) await save(answer);
      if (mine === round) next();
    } }, 'Next');
    const change = el('button', { class: 'link', onclick: () => { foot.replaceChildren(); showQuestion(question, { given, options }); } }, 'Change my answer');
    foot.replaceChildren(el('div', { id: 'verdict', role: 'status', lang: 'en' }, question.exercise.kind === 'order' ? el('p', {}, 'Your order is noted.') : yours(question, { a: given.join(' / ') }), change), on);
    on.focus({ preventScroll: true });
  }

  // The end of a test: the score, and every miss with the right answer. Then the misses are asked again, now like other questions.
  function showResults() {
    const section = test;
    test = null;
    reported.add(section);
    // When you stopped half way, the answers from before count too.
    const again = takenBefore(section), earlier = again ? [] : partOf(section).filter(q => q.exercise.kind !== 'self' && !sitting.has(q) && states.has(q.key));
    const results = new Map([...earlier.map(q => [q, states.get(q.key).last]), ...sitting]);
    const write = again && save(...sitting.values());
    sitting.clear();
    if (!results.size) return next();
    shown = null;
    recordings.stop();
    let left = false;
    draw();
    screen.scrollTop = 0;

    function draw() {
      const more = scored.size > 0 || skipped.size > 0 || later.size > 0;  // something to say on the last screen
      const misses = [...results].filter(([, { r }]) => r !== 'right'), wrong = misses.filter(([, { r }]) => r === 'wrong').map(([q]) => q);
      context.replaceChildren(el('small', {}, section.title), el('h1', {}, `${results.size - misses.length} of ${results.size}`), el('p', {}, 'right in this test'));
      body.replaceChildren(...misses.map(([q, answer]) => el('div', { class: 'missed' },
        el('p', { class: 'solution', lang: q.lesson.language }, ...solution(q)),
        answer.r === 'accents' && el('p', { class: 'soft' }, VERDICTS.accents),
        q.exercise.kind !== 'order' && yours(q, answer),
        el('button', { class: 'link', onclick: async e => {
          e.target.disabled = true;
          const right = asRight(answer);
          results.set(q, right);
          await write;
          await save(right);
          if (mine === round && !left) draw();
        } }, 'Count as right'))));
      foot.replaceChildren(el('button', { class: 'main', onclick: () => {
        if (left) return;
        left = true;
        queue.unshift(...wrong.filter(q => results.get(q).r === 'wrong'));
        if (queue.length || more) next(); else go('home');
      } }, wrong.length ? 'Practise the misses' : queue.length || more ? 'Next' : 'Done'));
    }
  }

  function finish() {
    shown = null;
    recordings.stop();
    const total = scored.size, well = total - missed.size;
    context.replaceChildren(...(total ? [el('h1', {}, `${well} of ${total}`), el('p', {}, 'right the first time')] : [el('h1', {}, skipped.size ? 'Done for now' : 'All done')]), ...(skipped.size ? [el('p', { class: 'hint' }, `You skipped ${plural(skipped.size, 'question')}.`)] : []), ...(later.size ? [el('p', { class: 'hint' }, 'What you still want to practise is under Review on the first screen.')] : []));
    body.replaceChildren(...[...missed].map(q => el('p', { class: 'missed', lang: q.lesson.language }, ...solution(q))));
    foot.replaceChildren(el('button', { class: 'main', onclick: () => go('home') }, 'Done'));
  }
}
