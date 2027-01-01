// Starts the app, and switches between the three screens. What is known about the lessons and your answers is in `state`,
// which the screens read. After a change in the database, call refresh().
import * as store from './store.js';
import * as sync from './sync.js';
import { statesOf } from './rules.js';
import { showHome } from './screens/home.js';
import { leavePractice, startPractice } from './screens/practice.js';
import { showSettings } from './screens/settings.js';

const state = { courses: [], states: new Map(), problems: [] };
const screens = Object.fromEntries(['home', 'practice', 'settings'].map(id => [id, document.getElementById(id)]));
let current = 'home';

async function refresh() {
  const problems = [];
  state.courses = await store.courses(problems);
  state.states = statesOf(await store.allAnswers(problems));
  state.problems = problems;
}

async function go(name, ...details) {
  if (current === 'practice') leavePractice();
  current = name;
  await refresh();
  for (const [id, element] of Object.entries(screens)) element.hidden = id !== name;
  draw(...details);
  screens[name].scrollTop = 0;
}

function draw(...details) {
  if (current === 'home') showHome(screens.home, state, go);
  if (current === 'practice') startPractice(screens.practice, state, go, ...details);
  if (current === 'settings') showSettings(screens.settings, go);
}

// News from the sync never redraws a question that you are working on.
sync.watch(
  () => { if (current === 'settings') draw(); },
  async () => { if (current !== 'home') return; await refresh(); if (current === 'home') draw(); });

await go('home');
sync.sync();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync.sync(); });
navigator.serviceWorker?.register('sw.js');
navigator.storage?.persist?.();  // asks the browser not to clear the lessons when it needs room
