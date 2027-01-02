// The settings: the sound, the connection with GitHub, and how to put the app on the Home Screen.
import { isOn, turn } from '../sound.js';
import { connect, disconnect, status, sync } from '../sync.js';
import { el, icon, plural, say, sheet } from './dom.js';

// Shows what a sync changes on this screen. It leaves the fields alone, because you may be typing.
let update = () => {};
export const showSync = () => update();

const dateOf = time => new Date(time).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' });
const progress = () => status.left ? `Getting ${plural(status.left, 'file')}…` : 'Syncing…';

// `unsent` is how many answers are only on this device.
export function showSettings(screen, { unsent }, go, isOpen) {
  const { on } = status, { parts, show } = on ? connected(unsent) : notConnected(() => { if (isOpen()) go('home'); });
  screen.replaceChildren(
    el('header', {}, el('button', { class: 'round', 'aria-label': 'Back', onclick: () => go('home') }, icon('back')), el('h1', {}, 'Settings')),
    el('div', {},
      el('label', { class: 'switch' }, 'Sound after an answer', el('input', { type: 'checkbox', switch: true, checked: isOn(), onchange: e => turn(e.target.checked) })),
      el('p', { class: 'hint' }, 'A chime when you are right, and a voice that says the answer. On an iPhone, silent mode mutes these too. Recordings that you start yourself always play.')),
    el('h2', {}, 'Lessons and sync'), ...parts.filter(Boolean),
    el('small', {}, `App version: ${dateOf(document.lastModified)}`));  // when it was put online
  update = () => { if (status.on === on) show(); else showSettings(screen, { unsent }, go, isOpen); };
  update();
}

function connected(unsent) {
  const line = el('p', { class: 'soft', role: 'status' }), trouble = el('p', { class: 'notice', role: 'status' });
  const syncNow = el('button', { onclick: () => sync({ asked: true }) }, 'Sync now'), leave = el('button', { class: 'link', onclick: askToDisconnect }, 'Disconnect this device');
  const { form, button } = connectForm({ repo: status.repo, text: 'Use this token', then: () => { form.reset(); fold.open = false; } });
  const fold = el('details', { class: 'fold' }, el('summary', {}, 'Use a new token'), aboutToken(status.repo), form);
  const last = status.last;
  let wasRefused = false;
  return {
    parts: [el('p', {}, `Connected to ${status.repo}.`), line, trouble, syncNow, fold, leave],
    show() {
      for (const b of [syncNow, button, leave]) b.disabled = status.busy;
      say(line, status.busy ? progress() : status.last ? `Last sync: ${dateOf(status.last)}` : '');
      trouble.hidden = !status.problem;
      const waiting = status.last === last && unsent;  // a sync since then has sent them
      say(trouble, `${status.problem}${waiting ? ` ${plural(waiting, 'answer is', 'answers are')} only on this device.` : ''}`);
      if (status.refused && !wasRefused) fold.open = true;
      wasRefused = status.refused;
    },
  };
}

function askToDisconnect() {
  const close = sheet('Disconnect this device?',
    el('p', {}, 'Your answers stay on this device, and those already synced stay on GitHub. You need a new token to connect again. Until then, new answers are saved only on this device.'),
    // In this order, because “Cancel” comes near “Disconnect this device”, where you may tap once more.
    el('div', { class: 'two' }, el('button', { class: 'main', onclick: () => close() }, 'Cancel'), el('button', { onclick: () => { close(); disconnect(); } }, 'Disconnect')));
}

function notConnected(then) {
  const line = el('p', { class: 'soft', role: 'status' }), { form, button } = connectForm({ text: 'Connect', then });
  return {
    parts: [
      el('p', {}, 'Your lessons and answers live in a private GitHub repository.'),
      !matchMedia('(display-mode: standalone)').matches && el('p', { class: 'soft' }, 'On an iPhone, first put the app on your Home Screen (Share, then Add to Home Screen) and connect there. Safari and the Home Screen app keep separate copies.'),
      aboutToken('the one with your lessons'), form, line],
    show() { button.disabled = status.busy; say(line, status.busy ? progress() : ''); },
  };
}

const aboutToken = repository => el('p', {},
  el('a', { href: 'https://github.com/settings/personal-access-tokens/new?name=Ferlessons&contents=write&expires_in=366', target: '_blank', rel: 'noopener' }, 'Create a token'),
  `. Choose “Only select repositories”, then ${repository}.`);

// The fields to connect with, and below them what is wrong. With a `repo` it only asks for a new token. `then` is what to do
// when it works.
function connectForm({ repo, text, then }) {
  const field = props => el('input', { required: true, autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', ...props });
  const repository = field({ placeholder: 'your-name/your-lessons' }), token = field({ type: 'password', placeholder: 'github_pat_…' });
  const button = el('button', { class: 'main' }, text), wrong = el('p', { role: 'status' });
  const form = el('form', { onsubmit: async e => {
    e.preventDefault();
    wrong.textContent = '';
    wrong.textContent = await connect(repo ?? repository.value, token.value);
    if (!wrong.textContent) then();
  } }, !repo && el('label', {}, 'Repository', repository), el('label', {}, repo ? 'New token' : 'Token', token), button, wrong);
  return { form, button };
}
