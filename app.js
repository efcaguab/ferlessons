// Starts the app, and switches between the three screens.
import * as store from './store.js';
import * as sync from './sync.js';
import { daysOf, statesOf } from './rules.js';
import { celebrate } from './screens/goal.js';
import { showHome } from './screens/home.js';
import { leavePractice, startPractice } from './screens/practice.js';
import { showSettings } from './screens/settings.js';
import { newOnScreen } from './screens/taps.js';

// What the screens show. refresh() makes it from the lessons and the answers on the device, so call that after they change.
const state = {
  courses: [],        // with their lessons and questions, see courses() in store.js
  states: new Map(),  // key of a question → when it comes back, and its first and last answer, see stateOf() in rules.js
  days: new Map(),    // number of a day → the questions answered on it, for the goal
  problems: [],       // sentences about what can't be read
  unsent: 0,          // how many answers are only on this device
};
const screens = Object.fromEntries(['home', 'practice', 'settings'].map(id => [id, document.getElementById(id)]));
let current = 'home', turn = 0;
let newVersion = false;  // whether the files of a new version are on the device

async function refresh() {
  const problems = [];
  try {
    const courses = await store.courses(problems), answers = await store.allAnswers(problems), states = statesOf(answers);
    // With real lessons, answers to the sample don't count for the goal any more, because other devices don't have them.
    const real = courses.some(c => c.lessons.some(l => l.questions.some(q => !q.key.startsWith('sample/'))));
    Object.assign(state, { courses, states, days: daysOf(real ? store.forRepository(answers) : answers), unsent: await store.unsent(sync.mine) });
  } catch { problems.push('Can’t read what is stored on this device. Close the app and open it again. Your answers are kept.'); }
  state.problems = problems;
}

async function go(name, ...details) {
  const mine = ++turn;
  if (current === 'practice') { leavePractice(); sync.now(); }
  current = name;
  await refresh();
  if (mine !== turn) return;  // another screen was opened in the meantime
  for (const [id, element] of Object.entries(screens)) element.hidden = id !== name;
  draw(...details);
  newOnScreen();
  screens[name].scrollTop = 0;
  if (name === 'home') celebrate(state, { closed: update });  // met with the last answer before you stopped
  update();
}

function draw(...details) {
  if (current === 'home') showHome(screens.home, state, sync.status, go);
  if (current === 'practice') startPractice(screens.practice, state, go, ...details);
  if (current === 'settings') showSettings(screens.settings, go, () => current === 'settings');
}

// News from the sync never redraws a question that you are working on.
async function news() {
  if (current !== 'home') return;
  const mine = turn;
  await refresh();
  if (mine === turn) draw();
}
sync.watch(() => { if (current === 'settings') draw(); }, news);

// Goes over to a new version, but never in the middle of something.
function update() { if (newVersion && current === 'home' && !document.querySelector('dialog') && store.allSaved()) location.reload(); }
const worker = navigator.serviceWorker;
let installed = Boolean(worker?.controller);  // the first one that comes is not a new version
worker?.register('sw.js').catch(() => {});
worker?.addEventListener('controllerchange', () => { if (installed) { newVersion = true; update(); } installed = true; });

go('home').finally(() => sync.sync());
// A Home Screen app is rarely started and mostly comes back, perhaps on another day.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { sync.now(); return; }
  news();
  sync.sync();
  worker?.getRegistration().then(r => r?.update()).catch(() => {});
});
addEventListener('online', () => sync.sync());
navigator.storage?.persist?.();  // asks the browser not to clear the lessons when it needs room
