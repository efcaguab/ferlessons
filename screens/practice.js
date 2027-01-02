// One question on the screen at a time, or all questions of an exercise when they are short (together.js), for as long as
// you like. Every answer is saved at once, so you can stop anywhere.
// What is next, and how a test goes, is decided in session.js.
import { answerTo, asRight, choicesFor } from '../rules.js';
import { Session } from '../session.js';
import * as store from '../store.js';
import { soon } from '../sync.js';
import { el, fill, icon, plural, sheet, withFile } from './dom.js';
import { showPanel, VERDICTS, yours } from './feedback.js';
import { celebrate, countAnswers, goalLine } from './goal.js';
import { hintFor, kinds } from './kinds.js';
import * as recordings from './recordings.js';
import { fit, showMore } from './room.js';
import { newOnScreen } from './taps.js';
import { bookText, solution } from './text.js';
import { askTogether } from './together.js';

let current = null;  // the session on the screen. What was still going on in an earlier one sees here that it is over
let set = null;  // the questions that share the screen now, if there are several (together.js)

export function leavePractice() { current = null; set = null; recordings.stop(); }

// The app may not come back from the background, so what is on the screen is settled now.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') set?.settle(); });

// `questions` is what to practise, in this order. `back` are the first of them that came back from earlier, and `rest` the
// others that did.
export function startPractice(screen, state, go, questions, { back = [], rest = [] } = {}) {
  const session = current = new Session(questions, { back: [...back, ...rest], states: state.states, all: state.courses.flatMap(c => c.lessons).flatMap(l => l.questions) });
  let shown = null;  // the exercise that is on the screen
  const goal = goalLine(state), stop = el('button', { class: 'round', 'aria-label': 'Stop', onclick: leave }, icon('close'));
  const notice = el('p', { class: 'soft', role: 'status', hidden: true }, 'Your last answers aren’t saved yet. They are kept aside, and the app tries again with the next one.');
  // Where the question is from, what belongs to the whole exercise, with what to do in English, the question itself, and at the
  // bottom the verdict and the button to go on.
  const place = el('small', { class: 'place' }), what = el('p', { class: 'hint' });
  const context = el('div', { id: 'context' }), body = el('div', { id: 'question' }), foot = el('footer');
  fill(screen, el('header', {}, stop, goal, recordings.soundSwitch()), notice, place, context, body, foot);
  showMore(screen, foot, [context, body]);
  next();

  function next() {
    newOnScreen();
    set = null;
    keepStill(false);
    context.classList.remove('set');
    fill(foot);
    recordings.hush();
    if (session.testIsOver) return showResults();
    // Not in the middle of a test, and without the tune over a recording that plays on.
    if (!session.test) celebrate(state, { stop: () => go('home'), quiet: recordings.isPlaying() && session.queue[0]?.exercise === shown });
    const questions = session.take(), [question] = questions;
    if (!question) return finish();
    showPlace(question);
    if (question.exercise !== shown) showContext(question); else context.classList.add('later');
    what.textContent = hintFor(questions.find(q => q.a?.length > 1) ?? question);  // with several on the screen, this one needs the most words
    if (session.sharesScreen(question)) showSet(questions); else showQuestion(question);
    screen.scrollTop = 0;
  }

  // Goes on when an answer is saved, unless you have stopped in the meantime.
  async function nextAfter(saving) {
    keepStill(true);
    await saving;
    if (session === current) next();
  }

  // Until then nothing on the page can be tapped: to answer or to go on twice would leave a question out.
  function keepStill(still) { for (const part of [context, body, foot]) part.inert = still; }

  async function leave() {
    body.inert = true;
    await set?.leave();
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

  // Where the question is from, and how far you are. Before that, whether it came back.
  function showPlace(question) {
    const { source, added, items } = question.exercise, parts = [source, added && 'not an exercise in the book'];
    if (session.askedBefore(question)) parts.unshift('Once more');
    else if (session.back.has(question)) parts.unshift('To see again', back.includes(question) && `${back.indexOf(question) + 1} of ${back.length}`);
    else if (items.length > 1 && !session.sharesScreen(question)) parts.push(`${session.numberOf(question)} of ${items.length}`);
    place.textContent = parts.filter(Boolean).join('\u00a0· ');  // a line never begins with the dot
  }

  // The words of the book, and below them in English what to do. All else is behind a button, so that the question has room.
  // After the first question this gets smaller, and the example is behind a button too. The sound plays on.
  function showContext(question) {
    const { exercise, lesson } = question, { task, example, note, tip, text, textTitle, audio, listen } = exercise, { language: lang } = lesson;
    const chip = (name, title, inside, props) => el('button', { class: 'chip', 'aria-haspopup': 'dialog', onclick: () => sheet(title, inside), ...props }, name);
    const chips = [
      text && chip(textTitle ?? 'Read the text', textTitle ?? 'The text', el('p', { lang }, text), textTitle && { lang }),
      note && chip('Grammar', 'Grammar from the book', el('p', {}, bookText(note))),
      tip && chip('Teacher’s tip', 'From the teacher’s guide', el('p', {}, tip)),
      example && chip('Example', 'Example', el('p', { lang }, example), { class: 'chip only-later' }),
    ].filter(Boolean);
    shown = exercise;
    recordings.stop();
    context.className = '';
    fill(context,
      el('div', { class: 'task' }, el('h2', { lang }, task), what, session.inTest(question) && el('p', { class: 'hint' }, 'This is a test. You see the results at the end.')),
      example && el('p', { class: 'example', lang }, example),
      chips.length > 0 && el('div', { class: chips.length === 1 && example ? 'chips only-later' : 'chips' }, chips),
      audio && recordings.playerFor(question),
      // With several questions on the screen, the button at the bottom does this.
      listen && el('button', { class: 'link skip', onclick: () => { session.skipSound(); next(); } }, 'Can’t listen now? Skip this'));
  }

  // ---- One question

  function showQuestion(question) {
    const { image, exercise: { kind }, lesson } = question, isTest = session.inTest(question);
    const picture = image && el('div', { class: 'picture' }, withFile(el('img', { alt: 'The picture for this question' }), lesson.folder + image, 'picture'));
    const voice = isTest ? recordings.SILENT : recordings.voiceOf(question);
    const { parts, check, mark } = kinds[kind](question, answered, { options: kind === 'pick' ? choicesFor(question) : [], isTest, hear: () => hear(voice) });
    const isTyped = kind === 'type';  // then the keyboard is over the bottom of the screen
    fill(body, picture, parts, isTyped && check);
    fill(foot, !isTyped && check);
    fit(screen, body);

    // `given` is what was typed or chosen, one text for each gap.
    function answered(result, given) {
      const answer = answerTo(question, result, given);
      if (isTest && kind !== 'self') return nextAfter(session.note(question, answer) && save(answer));
      session.answer(question, result);
      const saving = save(answer);
      if (kind === 'self') return nextAfter(saving);
      mark?.(result);
      showVerdict(question, answer, saving, voice);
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
    const panel = el('div'), goOn = el('button', { class: 'main', 'aria-describedby': 'said', onclick: () => nextAfter(saving) }, 'Next');
    fill(foot, panel, goOn);
    showPanel(panel, question, answer, { hear: hear(voice, answer.r), forgive: () => {
      session.forgive(question);
      nextAfter(saving.then(() => save(asRight(answer))));
    } });
    goOn.focus({ preventScroll: true });
  }

  // ---- Several questions on one screen

  // The misses come back together, right after it.
  function showSet(questions) {
    set = askTogether(questions, {
      session, save,
      next: (again, left) => {
        if (session !== current) return;
        session.skip(left);
        session.askAgain(again);
        next();
      },
    });
    context.classList.add('set');
    fill(body, set.page);
    fill(foot, set.footer);
    fit(screen, body);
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

    // Again after each “Count as right”. By then the next miss is in the place of that one.
    function draw() {
      newOnScreen();
      const misses = [...results].filter(([, { r }]) => r !== 'right'), wrong = misses.filter(([, { r }]) => r === 'wrong').map(([q]) => q);
      fill(context, el('small', {}, section.title), el('h1', {}, `${results.size - misses.length} of ${results.size}`), el('p', {}, 'right in this test'));
      fill(body, misses.map(([question, answer]) => el('div', { class: 'missed' },
        el('p', { class: 'solution', lang: question.lesson.language }, solution(question, answer)),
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
    fill(body, missed.map(q => el('p', { class: 'missed', lang: q.lesson.language }, solution(q))));
    fill(foot, el('button', { class: 'main', onclick: () => go('home') }, 'Done'));
  }
}
