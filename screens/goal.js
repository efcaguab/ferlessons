// The goal for the day: how far you are, the week, and a moment when you get there. A day that you skipped is never shown as a miss.
import { dayOf, doneOn, GOAL, weekOf } from '../rules.js';
import { playGoal } from '../sound.js';
import { el, fill, icon, plural } from './dom.js';

const today = () => dayOf(Date.now());

// The day on which the goal was met here, until celebrate() has said so. It outlives the app, because after the last
// answer is a natural moment to close it. Without room to keep it, only the first screen says that the goal is met.
const MET = 'ferlessons-goal-met';
const setMet = day => { try { if (day === null) localStorage.removeItem(MET); else localStorage.setItem(MET, day); } catch { /* no room */ } };

// Call this with every answer that is saved. `state.days` is what daysOf() in rules.js gives.
export function countAnswers(state, answers) {
  for (const { q, t } of answers) {
    const day = dayOf(t), before = doneOn(state.days, day);
    if (!state.days.has(day)) state.days.set(day, new Set());
    state.days.get(day).add(q);
    if (before < GOAL && doneOn(state.days, day) >= GOAL) setMet(day);
  }
}

// The line at the top while you practise. It has its room from the start, so nothing moves.
export function goalLine(state) {
  const bar = el('progress', { max: GOAL, 'aria-label': 'Goal for today' }), text = el('small');
  const element = el('div', { class: 'goal-line' }, bar, text);
  element.update = () => {
    const done = doneOn(state.days, today());
    bar.value = Math.min(done, GOAL);
    fill(text, done < GOAL ? `${done}/${GOAL}` : [icon('right'), el('span', { class: 'only-heard' }, 'Goal met: '), done]);
  };
  element.update();
  line = element;
  looked = null;
  return element;
}
// You can come back to the same question on another day.
let line = null;
document.addEventListener('visibilitychange', () => { if (document.hidden) looked = null; line?.update(); });

const questions = n => n ? plural(n, 'question') : 'No questions';
const date = (day, parts) => new Date(day * 864e5).toLocaleDateString('en-GB', { ...parts, timeZone: 'UTC' });

// Monday to Sunday. A day without practice looks like a day that is still to come. With `look`, you can tap the days up to
// today: it gets the day, and says which one to mark as the one you look at.
function week(state, look) {
  const buttons = new Map(), mark = chosen => { for (const [day, button] of buttons) button.setAttribute('aria-pressed', day === chosen); };
  return el('ol', { class: 'week', role: 'list' }, weekOf(today()).map(day => {
    const done = doneOn(state.days, day), met = done >= GOAL, name = date(day, { weekday: 'long' }), result = met ? ': goal met' : done ? ': practised' : '';
    const circle = label => [el('i', label ? { role: 'img', 'aria-label': label } : {}, met && icon('right')), el('small', { 'aria-hidden': 'true' }, name[0])];
    const button = look && day <= today() && el('button', { 'aria-pressed': String(day === looked), 'aria-label': `${name}${result}, ${questions(done).toLowerCase()}`, onclick: () => mark(look(day)) }, circle());
    if (button) buttons.set(day, button);
    return el('li', { class: [met ? 'met' : done && 'some', day === today() && 'today'].filter(Boolean).join(' ') }, button || circle(name + result));
  }));
}

// The earlier day that you look at. It stays when news from the sync draws the first screen again, until you practise or leave
// the app.
let looked = null;

// For the first screen. `more` is whether there is anything left to practise today: without it, a goal makes no sense.
// Tap an earlier day to see its date and its number of questions in place of today’s, and tap it again, or today, to go back.
export function goalToday(state, more) {
  const now = today(), done = doneOn(state.days, now), withGoal = done >= GOAL || more;
  const row = (title, n) => el('p', {}, el('b', {}, title), n !== undefined && el('small', {}, questions(n)));
  // All lines are there from the start, unseen, so that the longest one has its room and nothing moves.
  const lines = new Map(weekOf(now).filter(day => day < now).map(day => [day, row(date(day, { weekday: 'short', day: 'numeric', month: 'short' }), doneOn(state.days, day))]));
  lines.set(now, withGoal ? row(done < GOAL ? `${done} of ${GOAL} today` : 'Done for today', done > GOAL ? done : undefined) : row('Today', done || undefined));
  const bar = withGoal && el('progress', { max: GOAL, 'aria-hidden': 'true' });
  let shown;
  const show = day => {
    shown = day;
    looked = day === now ? null : day;
    for (const [d, p] of lines) p.classList.toggle('shown', d === day);
    if (bar) bar.value = Math.min(doneOn(state.days, day), GOAL);
  };
  show(lines.has(looked) ? looked : now);
  const look = day => { show(day === shown ? now : day); return looked; };
  return el('section', { class: 'goal', 'aria-label': withGoal ? 'Goal for today' : 'This week' }, el('div', { class: 'lines' }, [...lines.values()]), bar, week(state, look));
}

// Once, when the goal was just met. It lies over the screen, so what is below stays as it is. `stop` is what to do when
// you have had enough. Without it, you have stopped already. `quiet` leaves out the tune, and `closed` is called when it
// goes away.
export function celebrate(state, { stop, quiet, closed } = {}) {
  const day = today();
  let met = null;
  try { met = localStorage.getItem(MET); } catch { /* not kept */ }
  if (met === null) return;
  setMet(null);
  if (Number(met) !== day || doneOn(state.days, day) < GOAL) return;
  const days = weekOf(day).filter(d => doneOn(state.days, d) >= GOAL).length;
  const away = () => { if (!cover.isConnected) return; cover.close(); cover.remove(); closed?.(); };
  const button = (text, then, main) => el('button', { class: main && 'main', onclick: () => { away(); then?.(); } }, text);
  const cover = el('dialog', { class: 'goal-met', 'aria-labelledby': 'goal-met', onclose: away },
    el('div', {}, el('span', { class: 'seal' }, icon('right')), el('h1', { id: 'goal-met' }, 'Done for today'),
      el('p', { class: 'soft' }, `${doneOn(state.days, day)} questions.${days > 1 ? ` That makes ${days} days this week.` : ''}`), week(state)),
    el('div', { class: 'buttons' }, stop ? [button('Keep going'), button('Stop here', stop, true)] : button('Done', null, true)));
  document.body.append(cover);
  cover.showModal();
  // When the app has only just opened, an iPhone would keep the tune until the first tap, which is too late.
  if (!quiet && navigator.userActivation?.hasBeenActive !== false) playGoal();
}
