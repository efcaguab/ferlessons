// The first screen: go on where you were, or choose a lesson or an exercise.
import { dayOf, fromExercise, toContinue, unanswered } from '../rules.js';
import { goalToday } from './goal.js';
import { el, icon, plural } from './dom.js';

const open = new Map();  // lesson or section → whether it is unfolded, for as long as the app is open
const nameOf = lesson => lesson.number ? `${lesson.number}. ${lesson.title}` : lesson.title;

export function showHome(screen, state, sync, go) {
  const { courses, states, problems, unsent } = state;
  const lessons = courses.flatMap(c => c.lessons), { lesson: now, back, fresh, rest } = toContinue(lessons, states, dayOf(Date.now())), next = fresh[0];

  // One button: first what came back, and then on with the lesson.
  const start = [], again = back.length > 0 && plural(back.length, 'question');
  if (next || again) start.push(el('button', { class: 'main big', onclick: () => go('practice', [...back, ...fresh, ...rest], { back, rest }) },
    el('b', {}, !next ? 'Review' : fresh.length < now.questions.length ? 'Continue' : 'Start'),
    again && el('span', {}, next ? `${again} to review, then` : again), next && el('span', {}, `${nameOf(now)} · ${next.section.title}`)));
  else start.push(el('p', { class: 'soft' }, lessons.length ? 'All done for today. Questions will come back over the next few days.' : 'No lessons here yet.'));

  // No internet is fine for a few days. A problem that doesn't pass by itself needs you now, and so do answers that are only
  // here because you disconnected.
  const stuck = !sync.on ? unsent : !sync.busy && (sync.passing ? unsent && Date.now() - sync.last > 3 * 864e5 : sync.problem);
  if (stuck) start.push(el('button', { class: 'notice', onclick: () => go('settings') }, el('b', {}, sync.on ? 'Sync isn’t working' : 'Not connected to GitHub'),
    sync.on && el('span', {}, sync.problem), unsent > 0 && el('span', {}, `${plural(unsent, 'answer is', 'answers are')} only on this device.`)));

  const day = [...screen.querySelectorAll('.week button')].indexOf(document.activeElement);  // for the keyboard and VoiceOver, which would lose their place
  screen.replaceChildren(...[
    el('header', {}, el('h1', {}, 'Ferlessons'), el('button', { class: 'round', 'aria-label': 'Settings', onclick: () => go('settings') }, icon('settings'))),
    lessons.length > 0 && goalToday(state, Boolean(next || again)),
    el('div', { class: 'start' }, start),
    ...problems.map(text => el('p', { class: 'soft', role: 'status' }, text)),
    ...courses.flatMap(course => [el('h2', { class: 'soft' }, course.title), ...course.lessons.map(lesson => lessonBlock(lesson, lesson === (now ?? lessons[0]), next, states, go))])].filter(Boolean));
  if (day >= 0) screen.querySelectorAll('.week button')[day]?.focus({ preventScroll: true });
}

// What you need to know before you choose an exercise: whether you can do it here and now.
const sign = (name, label) => el('i', { role: 'img', 'aria-label': label }, icon(name));

// Something that unfolds. What is in it is made when it opens, so that many lessons don't slow the screen down.
function fold(id, unfolded, props, summary, inside) {
  const element = el('details', { ...props, ontoggle: () => { open.set(id, element.open); fill(); } }, el('summary', {}, summary));
  let filled = false;
  const fill = () => { if (element.open && !filled) { filled = true; element.append(...inside().filter(Boolean)); } };
  element.open = open.get(id) ?? unfolded;
  fill();
  return element;
}

function lessonBlock(lesson, isNow, next, states, go) {
  const done = questions => questions.filter(q => states.has(q.key)).length;
  const count = questions => `${done(questions)}/${questions.length}`;
  const fresh = unanswered(lesson.questions, states);
  return fold(lesson.folder, isNow, { class: 'lesson' },
    [el('h3', {}, el('span', {}, nameOf(lesson)), el('small', {}, count(lesson.questions))),
      el('progress', { max: lesson.questions.length, value: done(lesson.questions), 'aria-label': 'Progress in this lesson' })],
    () => [
      lesson.about && fold(`${lesson.folder}about`, false, { class: 'fold' }, 'About this lesson', () => [el('p', {}, lesson.about)]),
      !isNow && fresh.length && el('button', { class: 'open', onclick: () => go('practice', fresh) }, `${fresh.length < lesson.questions.length ? 'Continue' : 'Start'} this lesson`),
      ...lesson.sections.map(section => {
        const mine = lesson.questions.filter(q => q.section === section);
        return fold(`${lesson.folder}${section.title}`, next?.section === section, {}, [el('span', {}, section.title), el('small', {}, count(mine))],
          () => section.exercises.map(exercise => {
            const questions = mine.filter(q => q.exercise === exercise);
            const finished = done(questions) === questions.length;
            return el('button', { class: exercise.with ? 'exercise with' : 'exercise', onclick: () => go('practice', fromExercise(questions, lesson.questions, states)) },
              el('span', {}, el('small', {}, exercise.source, exercise.audio && sign('listen', 'to listen to'), exercise.kind === 'self' && sign('speak', 'to say or write')), exercise.task),
              finished ? el('small', { 'aria-label': 'Done' }, icon('right')) : el('small', {}, count(questions)));
          }));
      }),
    ]);
}
