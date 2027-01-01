// The goal for the day: how far you are, the week, and a moment when you get there. A day that you skipped is never shown as a miss.
import { dayOf, doneOn, GOAL, weekOf } from '../rules.js';
import { playGoal } from '../sound.js';
import { el, icon } from './dom.js';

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
  element.update = () => { const done = doneOn(state.days, today()); bar.value = Math.min(done, GOAL); text.textContent = `${done}/${GOAL}`; };
  element.update();
  line = element;
  return element;
}
// You can come back to the same question on another day.
let line = null;
document.addEventListener('visibilitychange', () => line?.update());

// Monday to Sunday. A day without practice looks like a day that is still to come.
function week(state) {
  return el('ol', { class: 'week', role: 'list' }, weekOf(today()).map(day => {
    const done = doneOn(state.days, day), met = done >= GOAL, name = new Date(day * 864e5).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
    return el('li', { class: [met ? 'met' : done && 'some', day === today() && 'today'].filter(Boolean).join(' ') }, el('i', { role: 'img', 'aria-label': `${name}${met ? ': goal met' : done ? ': practised' : ''}` }, met && icon('right')), el('small', { 'aria-hidden': 'true' }, name[0]));
  }));
}

// For the first screen. `more` is whether there is anything left to practise today: without it, a goal makes no sense.
export function goalToday(state, more) {
  const done = doneOn(state.days, today());
  if (done < GOAL && !more) return el('section', { class: 'goal', 'aria-label': 'This week' }, week(state));
  return el('section', { class: 'goal', 'aria-label': 'Goal for today' },
    el('p', {}, el('b', {}, done < GOAL ? `${done} of ${GOAL} today` : 'Done for today'), done > GOAL && el('small', {}, `${done} questions`)),
    el('progress', { max: GOAL, value: Math.min(done, GOAL), 'aria-hidden': 'true' }), week(state));
}

// Once, when the goal was just met. It lies over the screen, so what is below stays as it is. `stop` is what to do when
// you have had enough. Without it, you have stopped already. `quiet` leaves out the tune, and `closed` is
// called when it goes away.
const DOUBLE_TAP = 400;  // the second half of a double tap on Next, in milliseconds, would land on a button here
export function celebrate(state, { stop, quiet, closed } = {}) {
  const day = today();
  let met = null;
  try { met = localStorage.getItem(MET); } catch { /* not kept */ }
  if (met === null) return;
  setMet(null);
  if (Number(met) !== day || doneOn(state.days, day) < GOAL) return;
  const shown = performance.now(), days = weekOf(day).filter(d => doneOn(state.days, d) >= GOAL).length;
  const away = () => { if (!cover.isConnected) return; cover.close(); cover.remove(); closed?.(); };
  const button = (text, then, main) => el('button', { class: main && 'main', onclick: () => { if (performance.now() - shown < DOUBLE_TAP) return; away(); then?.(); } }, text);
  const cover = el('dialog', { class: 'goal-met', 'aria-labelledby': 'goal-met', onclose: away },
    el('div', {}, el('span', { class: 'seal' }, icon('right')), el('h1', { id: 'goal-met' }, 'Done for today'),
      el('p', { class: 'soft' }, `${doneOn(state.days, day)} questions.${days > 1 ? ` That makes ${days} days this week.` : ''}`), week(state)),
    el('div', { class: 'buttons' }, stop ? [button('Keep going'), button('Stop here', stop, true)] : button('Done', null, true)));
  document.body.append(cover);
  cover.showModal();
  // When the app has only just opened, an iPhone would keep the tune until the first tap, which is too late.
  if (!quiet && navigator.userActivation?.hasBeenActive !== false) playGoal();
}
