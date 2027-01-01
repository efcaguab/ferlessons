// The first screen: go on where you were, practise what has come back, or choose a lesson or an exercise.
import { dayOf, dueOn, fromExercise, lessonNow, unanswered } from '../rules.js';
import { goalToday } from './goal.js';
import { el, icon, plural } from './dom.js';

const open = new Map();  // lesson or section → whether it is unfolded, for as long as the app is open
const nameOf = lesson => lesson.number ? `${lesson.number}. ${lesson.title}` : lesson.title;

export function showHome(screen, state, sync, go) {
  const { courses, states, problems, unsent } = state;
  const lessons = courses.flatMap(c => c.lessons), now = lessonNow(lessons, states);
  const fresh = now ? unanswered(now.questions, states) : [], next = fresh[0];
  const due = dueOn(lessons.flatMap(l => l.questions), states, dayOf(Date.now()));

  const start = [];
  if (next) start.push(el('button', { class: 'main big', onclick: () => go('practice', fresh) },
    el('b', {}, fresh.length < now.questions.length ? 'Continue' : 'Start'), el('span', {}, `${nameOf(now)} · ${next.section.title}`)));
  if (due.length) start.push(el('button', { class: 'big', onclick: () => go('practice', due, { review: true }) },
    el('b', {}, 'Review'), el('span', {}, `${plural(due.length, 'question')} to see again`)));
  if (!start.length) start.push(el('p', { class: 'soft' }, lessons.length ? 'All done for today. Questions come back in the next days.' : 'No lessons here yet.'));

  // No connection is fine for a few days. A problem that doesn't pass by itself needs you now.
  const stuck = sync.on && !sync.busy && (sync.passing ? unsent && Date.now() - sync.last > 3 * 864e5 : sync.problem);
  if (stuck) start.push(el('button', { class: 'notice', onclick: () => go('settings') }, el('b', {}, 'Sync doesn’t work'),
    el('span', {}, sync.problem), unsent > 0 && el('span', {}, `${plural(unsent, 'answer')} only on this device.`)));

  screen.replaceChildren(...[
    el('header', {}, el('h1', {}, 'Ferlessons'), el('button', { class: 'round', 'aria-label': 'Settings', onclick: () => go('settings') }, icon('settings'))),
    lessons.length > 0 && goalToday(state, Boolean(next || due.length)),
    el('div', { class: 'start' }, start),
    ...problems.map(text => el('p', { class: 'soft', role: 'status' }, text)),
    ...courses.flatMap(course => [el('h2', { class: 'soft' }, course.title), ...course.lessons.map(lesson => lessonBlock(lesson, lesson === (now ?? lessons[0]), next, states, go))])].filter(Boolean));
}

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
            if (!questions.length) return;
            const finished = done(questions) === questions.length;
            return el('button', { class: exercise.with ? 'exercise with' : 'exercise', onclick: () => go('practice', fromExercise(questions, lesson.questions, states)) },
              el('span', {}, el('small', {}, exercise.source), exercise.task),
              finished ? el('small', { 'aria-label': 'Done' }, icon('right')) : el('small', {}, count(questions)));
          }));
      }),
    ]);
}
