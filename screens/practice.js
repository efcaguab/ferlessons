// One question on the screen at a time, or all questions of an exercise when they are short (together.js), for as long as
// you like. Every answer is saved at once, so you can stop anywhere.
// What is next, and how a test goes, is decided in session.js.
import { answerTo, asRight, choicesFor } from '../rules.js';
import { Session } from '../session.js';
import * as store from '../store.js';
import { soon } from '../sync.js';
import { el, icon, plural, withFile } from './dom.js';
import { celebrate, countAnswers, goalLine } from './goal.js';
import { hintFor, kinds, solution, VERDICTS, yours } from './kinds.js';
import * as recordings from './recordings.js';
import { askTogether } from './together.js';

let current = null;  // the session on the screen. What was still going on in an earlier one sees here that it is over
let settle = null;  // what to do before you leave a screen with several questions

export function leavePractice() { current = null; settle = null; recordings.stop(); }

// The app may not come back from the background, so what is on the screen is settled now.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') settle?.(); });

// `questions` is what to practise, in this order.
export function startPractice(screen, state, go, questions, { review = false } = {}) {
  const session = current = new Session(questions, { review, states: state.states, all: state.courses.flatMap(c => c.lessons).flatMap(l => l.questions) });
  let shown = null;  // the exercise that is on the screen
  const goal = goalLine(state), context = el('div', { id: 'context' }), body = el('div', { id: 'question' }), foot = el('footer');
  const notice = el('p', { class: 'soft', role: 'status', hidden: true }, 'Your last answers aren’t saved yet. They are kept aside, and the app tries again with the next one.');
  screen.replaceChildren(el('header', {}, el('button', { class: 'round', 'aria-label': 'Stop', onclick: async () => { body.inert = true; await settle?.(); if (session === current) go('home'); } }, icon('close')), goal), notice, context, body, foot);
  next();

  function next() {
    settle = null;
    context.classList.remove('set');
    foot.replaceChildren();
    recordings.hush();
    if (session.testIsOver) return showResults();
    // Not in the middle of a test, and without the tune over a recording that plays on.
    if (!session.test) celebrate(state, { stop: () => go('home'), quiet: recordings.isPlaying() && session.queue[0]?.exercise === shown });
    const questions = session.take(), [question] = questions;
    if (!question) return finish();
    if (question.exercise !== shown) showContext(question); else foldContext(question);
    if (session.sharesScreen(question)) showSet(questions); else showQuestion(question);
    screen.scrollTop = 0;
  }

  // What belongs to the whole exercise. After the first question it folds (foldContext), but the sound stays and plays on.
  function showContext(question) {
    const { exercise: e, lesson } = question;
    shown = e;
    recordings.stop();
    const fold = (title, text) => text && el('details', { class: 'fold' }, el('summary', {}, title), el('p', {}, text));
    context.replaceChildren(
      el('small', {}, e.added ? `${e.source} · not an exercise in the book` : e.source),
      el('h2', { lang: lesson.language }, e.task),
      ...(session.inTest(question) ? [el('p', { class: 'hint' }, 'This is a test. You see the results at the end.')] : []),
      ...[e.example && el('p', { class: 'example' }, e.example), fold('Grammar from the book', e.note), fold('From the teacher’s guide', e.tip), e.text && el('details', { class: 'fold text' }, el('summary', e.textTitle ? { lang: lesson.language } : {}, e.textTitle ?? 'Read the text'), el('p', {}, e.text))].filter(Boolean));
    if (e.audio) context.append(el('div', { class: 'player' }, recordings.playerFor(question)));
  }

  // After the first question, the instructions are one line that opens with a tap. A text to read and the sound stay.
  function foldContext({ lesson }) {
    if (context.querySelector('.brief')) return;
    const parts = [...context.children].filter(e => !e.matches('h2, .text, .player'));
    context.querySelector('h2').remove();
    context.prepend(el('details', { class: 'fold brief' }, el('summary', {}, el('span', { lang: lesson.language }, shown.task)), el('div', { class: 'inside' }, parts, el('p', { class: 'hint what' }))));
  }

  // What to do: with the question, or in the folded instructions.
  function hint(question) {
    const text = hintFor(question), folded = context.querySelector('.what');
    if (folded) folded.textContent = text; else return el('p', { class: 'hint' }, text);
  }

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
    const voice = session.inTest(question) ? {} : recordings.voiceOf(question);  // silent in a test
    let answeredNow = false;
    const options = before?.options ?? choicesFor(question);
    const { parts, check } = kinds[kind](question, answer, { options, before: before?.given, hear: () => hear(voice) });
    body.replaceChildren(...[hint(question), picture, ...parts, check].filter(Boolean));

    // `given` is what was typed or chosen, one text for each gap.
    async function answer(result, given) {
      if (answeredNow) return;  // a double tap
      answeredNow = true;
      const saved = answerTo(question, result, given);
      if (session.inTest(question) && kind !== 'self') return hold(question, saved, given, options);
      session.answer(question, result);
      const write = save(saved);
      if (kind === 'self') { await write; if (session === current) next(); return; }

      const on = el('button', { class: 'main', 'aria-describedby': 'said', onclick: async () => { on.disabled = true; await write; if (session === current) next(); } }, 'Next');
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
        session.forgive(question);
        if (session === current) next();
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

  // Several questions on one screen. The misses come back together, right after it.
  function showSet(questions) {
    const set = askTogether(questions, {
      session, save,
      next: (again, left) => {
        if (session !== current) return;
        session.skip(left);
        session.askAgain(again);
        next();
      },
    });
    settle = set.settle;
    context.classList.add('set');
    body.replaceChildren(...[hint(questions[0]), set.page].filter(Boolean));
    foot.replaceChildren(...set.footer);
  }

  // An answer in a test: nothing about right or wrong, and you can still change it. It is saved when you go on.
  function hold(question, answer, given, options) {
    const on = el('button', { class: 'main', onclick: async () => {
      for (const b of foot.querySelectorAll('button')) b.disabled = true;
      if (session.note(question, answer)) await save(answer);
      if (session === current) next();
    } }, 'Next');
    const change = el('button', { class: 'link', onclick: () => { foot.replaceChildren(); showQuestion(question, { given, options }); } }, 'Change my answer');
    foot.replaceChildren(el('div', { id: 'verdict', role: 'status', lang: 'en' }, question.exercise.kind === 'order' ? el('p', {}, 'Your order is noted.') : yours(question, { a: given.join(' / ') }), change), on);
    on.focus({ preventScroll: true });
  }

  // The end of a test: the score, and every miss with the right answer. Then the misses are asked again, now like other questions.
  function showResults() {
    const { section, results, unsaved } = session.endTest(), write = unsaved.length && save(...unsaved);
    if (!results.size) return next();
    shown = null;
    recordings.stop();
    let left = false;
    draw();
    screen.scrollTop = 0;

    function draw() {
      const { asked, skipped, later } = session.summary(), more = asked || skipped || later;  // something to say on the last screen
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
          if (session === current && !left) draw();
        } }, 'Count as right'))));
      foot.replaceChildren(el('button', { class: 'main', onclick: () => {
        if (left) return;
        left = true;
        session.askAgain(wrong.filter(q => results.get(q).r === 'wrong'));
        if (session.queue.length || more) next(); else go('home');
      } }, wrong.length ? 'Practise the misses' : session.queue.length || more ? 'Next' : 'Done'));
    }
  }

  function finish() {
    shown = null;
    recordings.stop();
    const { asked, right, missed, skipped, later } = session.summary();
    context.replaceChildren(...[
      el('h1', {}, asked ? `${right} of ${asked}` : skipped ? 'Done for now' : 'All done'),
      asked > 0 && el('p', {}, 'right the first time'),
      skipped > 0 && el('p', { class: 'hint' }, `You skipped ${plural(skipped, 'question')}.`),
      later > 0 && el('p', { class: 'hint' }, 'What you still want to practise is under Review on the first screen.'),
    ].filter(Boolean));
    body.replaceChildren(...missed.map(q => el('p', { class: 'missed', lang: q.lesson.language }, ...solution(q))));
    foot.replaceChildren(el('button', { class: 'main', onclick: () => go('home') }, 'Done'));
  }
}
