// The sync, and the way to put the app on the Home Screen.
import { connect, disconnect, status, sync } from '../sync.js';
import { el, icon } from './dom.js';

const typed = { repo: '', token: '' };  // what is in the fields, because the screen is drawn again during a sync

export function showSettings(screen, go, isOpen) {
  const field = (name, props) => el('input', { required: true, autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', value: typed[name], oninput: e => { typed[name] = e.target.value; }, ...props });
  const progress = status.busy && (status.left ? `Getting ${status.left} files…` : 'Syncing…');
  const line = progress || status.problem || (status.last && status.on ? `Last sync: ${new Date(status.last).toLocaleString()}` : '');
  const out = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
  screen.replaceChildren(
    el('header', {}, el('button', { class: 'round', 'aria-label': 'Back', onclick: () => go('home') }, icon('back')), el('h1', {}, 'Settings')),
    el('h2', {}, 'Lessons and sync'),
    ...status.on ? [
      el('p', {}, `Connected to ${status.repo}.`), el('p', { class: 'soft', role: 'status' }, line),
      el('div', { class: 'two' }, el('button', { disabled: status.busy, onclick: () => sync({ asked: true }) }, 'Sync now'), el('button', { disabled: status.busy, onclick: disconnect }, 'Disconnect')),
    ] : [
      el('p', {}, 'Your lessons and answers live in a private GitHub repository.'),
      !matchMedia('(display-mode: standalone)').matches && el('p', { class: 'soft' }, 'On an iPhone, first put the app on your Home Screen (Share, then Add to Home Screen) and connect there. Safari and the Home Screen app keep separate copies.'),
      el('p', {}, out('https://github.com/settings/personal-access-tokens/new?name=Ferlessons&contents=write&expires_in=366', 'Create a token'), '. Choose “Only select repositories”, then the one with your lessons.'),
      el('form', { onsubmit: async e => { e.preventDefault(); if (await connect(typed.repo, typed.token)) { typed.token = ''; if (isOpen()) go('home'); } } },
        el('label', {}, 'Repository', field('repo', { placeholder: 'your-name/your-lessons' })),
        el('label', {}, 'Token', field('token', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off' })),
        el('button', { class: 'main', disabled: status.busy }, 'Connect')),
      el('p', { role: 'status' }, line),
    ].filter(Boolean));
}
