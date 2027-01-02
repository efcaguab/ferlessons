// One question on the screen at a time, or all questions of an exercise when they are short (together.js), for as long as
// you like. Every answer is saved at once, so you can stop anywhere.
// What is next, and how a test goes, is decided in session.js.
import { answerTo, asRight, choicesFor } from '../rules.js';
import { Session } from '../session.js';
import * as store from '../store.js';
import { soon } from '../sync.js';
import { el, fill, icon, plural, withFile } from './dom.js';
import { celebrate, countAnswers, goalLine } from './goal.js';
import { hintFor, kinds, solution, VERDICTS, yours } from './kinds.js';
import * as recordings from './recordings.js';
import { askTogether } from './together.js';

let current = null;  // the session on the screen. What was still going on in an earlier one sees here that it is over
let settle = null;  // what to do before you leave a screen with several questions

export function leavePractice() { current = null; settle = null; recordings.stop(); }

// The app may not come back from the background, so what is on the screen is settled now.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') settle?.(); });

// `questions` is what to practise, in this order. `back` are the first of them that came back from earlier, and `rest` the
// others that did.
export function startPractice(screen, state, go, questions, { back = [], rest = [] } = {}) {
  const session = current = new Session(questions, { back: [...back, ...rest], states: state.states, all: state.courses.flatMap(c => c.lessons).flatMap(l => l.questions) });
  let shown = null;  // the exercise that is on the screen
  const goal = goalLine(state), stop = el('button', { class: 'round', 'aria-label': 'Stop', onclick: leave }, icon('close'));
  const notice = el('p', { class: 'soft', role: 'status', hidden: true }, 'Your last answers aren’t saved yet. They are kept aside, and the app tries again with the next one.');
  // Where the question is from, what belongs to the whole exercise, the question itself, and at the bottom the verdict and the
  // button to go on.
  const place = el('small', { class: 'place' }), context = el('div', { id: 'context' }), body = el('div', { id: 'question' }), foot = el('footer');
  fill(screen, el('header', {}, stop, goal), notice, place, context, body, foot);
  next();

  function next() {
    settle = null;
    context.classList.remove('set');
    fill(foot);
    recordings.hush();
    if (session.testIsOver) return showResults();
    // Not in the middle of a test, and without the tune over a recording that plays on.
    if (!session.test) celebrate(state, { stop: () => go('home'), quiet: recordings.isPlaying() && session.queue[0]?.exercise === shown });
    const questions = session.take(), [question] = questions;
    if (!question) return finish();
    showPlace(question);
    if (question.exercise !== shown) showContext(question); else foldContext(question);
    if (session.sharesScreen(question)) showSet(questions); else showQuestion(question);
    screen.scrollTop = 0;
  }

  // Goes on when an answer is saved, unless you have stopped in the meantime.
  async function nextAfter(saving) {
    await saving;
    if (session === current) next();
  }

  async function leave() {
    body.inert = true;
    await settle?.();
    if (session === current) go('home');
  }

  // Never stands in the way of the next question. An answer that can't be saved now is kept, and goes with the next one.
  async function save(...answers) {
    const saving = store.saveAnswers(answers);
    soon();  // before the wait, so that a sync when you leave the app takes these along
    countAnswers(state, answers);
    goal.update();
    try { await saving; notice.hidden = true; } catch { notice.hidden = false; }
  }

  // ---- The exercise

  // Where the question is from, and before that, whether it came back.
  function showPlace(question) {
    const { source, added } = question.exercise, parts = [source, added && 'not an exercise in the book'];
    if (session.askedBefore(question)) parts.unshift('Once more');
    else if (session.back.has(question)) parts.unshift('To see again', back.includes(question) && `${back.indexOf(question) + 1} of ${back.length}`);
    place.textContent = parts.filter(Boolean).join(' · ');
  }

  // After the first question this folds (foldContext), but the sound stays and plays on.
  function showContext(question) {
    const { exercise, lesson } = question, { task, example, note, tip, text, textTitle, audio } = exercise, { language: lang } = lesson;
    const box = (title, inside) => inside && el('details', { class: 'fold' }, el('summary', {}, title), el('p', {}, inside));
    shown = exercise;
    recordings.stop();
    fill(context,
      el('h2', { lang }, task),
      session.inTest(question) && el('p', { class: 'hint' }, 'This is a test. You see the results at the end.'),
      example && el('p', { class: 'example' }, example),
      box('Grammar from the book', note),
      box('From the teacher’s guide', tip),
      text && el('details', { class: 'fold text' }, el('summary', textTitle ? { lang } : {}, textTitle ?? 'Read the text'), el('p', {}, text)),
      audio && el('div', { class: 'player' }, recordings.playerFor(question)));
  }

  // After the first question, the instructions are one line that opens with a tap. A text to read and the sound stay.
  function foldContext({ lesson }) {
    if (context.querySelector('.brief')) return;
    const parts = [...context.children].filter(e => !e.matches('h2, .text, .player'));
    context.querySelector('h2').remove();
    context.prepend(el('details', { class: 'fold brief' },
      el('summary', {}, el('span', { lang: lesson.language }, shown.task)),
      el('div', { class: 'inside' }, parts, el('p', { class: 'hint what' }))));
  }

  // What to do: with the question, or in the folded instructions.
  function hint(question) {
    const text = hintFor(question), folded = context.querySelector('.what');
    if (folded) folded.textContent = text; else return el('p', { class: 'hint' }, text);
  }

  // ---- One question

  // `before` is an answer in a test that you want to change: what was given, and the choices that were shown.
  function showQuestion(question, before) {
    const { image, exercise: { kind }, lesson } = question, options = before?.options ?? choicesFor(question);
    const picture = image && el('div', { class: 'picture' }, withFile(el('img', { alt: 'The picture for this question' }), lesson.folder + image, 'picture'));
    const voice = session.inTest(question) ? {} : recordings.voiceOf(question);  // silent in a test
    const { parts, check } = kinds[kind](question, answered, { options, before: before?.given, hear: () => hear(voice) });
    fill(body, hint(question), picture, parts, check);

    // `given` is what was typed or chosen, one text for each gap.
    function answered(result, given) {
      const answer = answerTo(question, result, given);
      if (session.inTest(question) && kind !== 'self') return showNoted(question, answer, { given, options });
      session.answer(question, result);
      const saving = save(answer);
      if (kind === 'self') nextAfter(saving); else showVerdict(question, answer, saving, voice);
    }
  }

  // Plays what there is to hear with an answer, and returns a button to hear the voice again.
  function hear(voice, result) {
    recordings.playAnswer(voice, result);
    return voice.address && recordings.hearButton(voice, { class: 'link hear' }, 'Hear it');
  }

  // Right or not, and what it should have been. This is at the bottom, so that it shows however long the page is. The page
  // itself stays where it is, because after a miss the whole sentence is here too.
  function showVerdict(question, answer, saving, voice) {
    const { exercise: { kind, note }, lesson } = question, { r: result } = answer;
    const on = el('button', { class: 'main', 'aria-describedby': 'said', onclick: () => { on.disabled = true; nextAfter(saving); } }, 'Next');
    const fine = el('button', { class: 'link', onclick: () => {
      for (const b of foot.querySelectorAll('button')) b.disabled = true;
      session.forgive(question);
      nextAfter(saving.then(() => save(asRight(answer))));
    } }, 'Count as right');
    const said = el('div', { id: 'said', role: 'status' }, el('p', {}, icon(result), el('b', {}, VERDICTS[result])), result !== 'right' && [
      el('p', { class: 'solution', lang: lesson.language }, ...solution(question)),
      kind !== 'order' && yours(question, answer),
      fine,
    ]);
    // After a miss, the rule is there without a tap.
    const rule = result === 'wrong' && note && el('div', { class: 'rule' }, el('small', {}, 'Grammar from the book'), el('p', {}, note));
    fill(foot, el('div', { id: 'verdict', class: result, lang: 'en' }, said, hear(voice, result), rule), on);
    for (const text of foot.querySelectorAll('.solution, .rule p')) fadeOut(text);
    on.focus({ preventScroll: true });
  }

  // An answer in a test: nothing about right or wrong, and you can still change it. It is saved when you go on.
  function showNoted(question, answer, before) {
    const on = el('button', { class: 'main', onclick: () => {
      for (const b of foot.querySelectorAll('button')) b.disabled = true;
      nextAfter(session.note(question, answer) && save(answer));
    } }, 'Next');
    const change = el('button', { class: 'link', onclick: () => { fill(foot); showQuestion(question, before); } }, 'Change my answer');
    const noted = question.exercise.kind === 'order' ? el('p', {}, 'Your order is noted.') : yours(question, { a: before.given.join(' / ') });
    fill(foot, el('div', { id: 'verdict', role: 'status', lang: 'en' }, noted, change), on);
    on.focus({ preventScroll: true });
  }

  // ---- Several questions on one screen

  // The misses come back together, right after it.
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
    fill(body, hint(questions[0]), set.page);
    fill(foot, set.footer);
  }

  // ---- The end

  // Nothing of an exercise stays on these screens.
  function clear() {
    shown = null;
    place.textContent = '';
    recordings.stop();
  }

  // The end of a test: the score, and every miss with the right answer. Then the misses are asked again, now like other questions.
  function showResults() {
    const { section, results, unsaved } = session.endTest(), saving = unsaved.length && save(...unsaved);
    if (!results.size) return next();
    clear();
    let left = false;
    draw();
    screen.scrollTop = 0;

    function draw() {
      const misses = [...results].filter(([, { r }]) => r !== 'right'), wrong = misses.filter(([, { r }]) => r === 'wrong').map(([q]) => q);
      fill(context, el('small', {}, section.title), el('h1', {}, `${results.size - misses.length} of ${results.size}`), el('p', {}, 'right in this test'));
      fill(body, misses.map(([question, answer]) => el('div', { class: 'missed' },
        el('p', { class: 'solution', lang: question.lesson.language }, ...solution(question)),
        answer.r === 'accents' && el('p', { class: 'soft' }, VERDICTS.accents),
        question.exercise.kind !== 'order' && yours(question, answer),
        el('button', { class: 'link', onclick: async e => {
          e.target.disabled = true;
          results.set(question, asRight(answer));
          await saving;
          await save(asRight(answer));
          if (session === current && !left) draw();
        } }, 'Count as right'))));
      fill(foot, el('button', { class: 'main', onclick: () => {
        if (left) return;
        left = true;
        session.askAgain(wrong.filter(q => results.get(q).r === 'wrong'));
        if (session.goesOn) next(); else go('home');
      } }, wrong.length ? 'Practise the misses' : session.goesOn ? 'Next' : 'Done'));
    }
  }

  // The last screen: the score, and what you missed.
  function finish() {
    const { asked, right, missed, skipped, later } = session.summary();
    clear();
    fill(context,
      el('h1', {}, asked ? `${right} of ${asked}` : skipped ? 'Done for now' : 'All done'),
      asked > 0 && el('p', {}, 'right the first time'),
      skipped > 0 && el('p', { class: 'hint' }, `You skipped ${plural(skipped, 'question')}.`),
      later > 0 && el('p', { class: 'hint' }, 'What you still want to practise comes back the next time.'));
    fill(body, missed.map(q => el('p', { class: 'missed', lang: q.lesson.language }, ...solution(q))));
    fill(foot, el('button', { class: 'main', onclick: () => go('home') }, 'Done'));
  }
}

// A long text scrolls on its own, and fades out at the bottom while there is more.
function fadeOut(text) {
  const fade = () => text.classList.toggle('more', text.scrollHeight - text.scrollTop - text.clientHeight > 4);
  text.onscroll = fade;
  fade();
}
