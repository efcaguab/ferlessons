// The first screen: a random mix, go on where you were, practise what has come back, or choose an exercise.
import { dayOf, dueOn, fromExercise, mixed, unanswered } from '../rules.js';
import { el, icon, plural } from './dom.js';

const open = new Map();  // section → whether it is unfolded, for as long as the app is open

export function showHome(screen, { courses, states }, go) {
  const all = courses.flatMap(c => c.lessons.flatMap(l => l.questions));
  const fresh = unanswered(all, states), due = dueOn(all, states, dayOf(Date.now())), next = fresh[0];

  const start = [];
  if (next) start.push(el('button', { class: 'main big', onclick: () => go('practice', mixed(fresh)) },
    el('b', {}, 'Mix'), el('span', {}, 'New questions of all kinds, in random order')));
  if (next) start.push(el('button', { class: 'big', onclick: () => go('practice', fresh) },
    el('b', {}, fresh.length < all.length ? 'Continue' : 'Start'), el('span', {}, `${next.lesson.title} · ${next.section.title}`)));
  if (due.length) start.push(el('button', { class: 'big', onclick: () => go('practice', due) },
    el('b', {}, 'Review'), el('span', {}, `${plural(due.length, 'question')} to see again`)));
  if (!start.length) start.push(el('p', { class: 'soft' }, 'All done for today. Questions come back in the next days.'));

  screen.replaceChildren(
    el('header', {}, el('h1', {}, 'Ferlessons'), el('button', { class: 'round', 'aria-label': 'Settings', onclick: () => go('settings') }, icon('settings'))),
    el('div', { class: 'start' }, start),
    ...courses.flatMap(course => [el('h2', { class: 'soft' }, course.title), ...course.lessons.map(lesson => lessonBlock(lesson, next, states, go))]));
}

function lessonBlock(lesson, next, states, go) {
  const done = questions => questions.filter(q => states.has(q.key)).length;
  const count = questions => `${done(questions)}/${questions.length}`;
  return el('section', { class: 'lesson' },
    el('h3', {}, el('span', {}, lesson.number ? `${lesson.number}. ${lesson.title}` : lesson.title), el('small', {}, count(lesson.questions))),
    el('progress', { max: lesson.questions.length, value: done(lesson.questions), 'aria-label': 'Progress in this lesson' }),
    lesson.sections.map(section => {
      const id = `${lesson.folder}${section.title}`, mine = lesson.questions.filter(q => q.section === section);
      return el('details', { open: open.get(id) ?? next?.section === section, ontoggle: e => open.set(id, e.target.open) },
        el('summary', {}, el('span', {}, section.title), el('small', {}, count(mine))),
        section.exercises.map(exercise => {
          const questions = mine.filter(q => q.exercise === exercise);
          if (!questions.length) return;
          const finished = done(questions) === questions.length;
          return el('button', { class: 'exercise', onclick: () => go('practice', fromExercise(questions, states), questions[0].inExercise) },
            el('span', {}, exercise.task, el('small', {}, exercise.source)),
            finished ? el('small', { 'aria-label': 'Done' }, icon('right')) : el('small', {}, count(questions)));
        }));
    }));
}
