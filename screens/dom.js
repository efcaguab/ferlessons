// Small things that the screens share.
import { urlOf } from '../store.js';

// Makes elements: el('button', { class: 'main', onclick }, 'Text', child, ...). Texts are never read as HTML.
export function el(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (name.startsWith('on')) element[name] = value; else element.setAttribute(name, value === true ? '' : value);
  }
  fill(element, ...children);
  return element;
}
// Puts these in an element, in place of what was there. A child that is false, null or undefined is left out.
export function fill(element, ...children) { element.replaceChildren(...children.flat().filter(c => c !== undefined && c !== null && c !== false)); }

// Changes a line of text that VoiceOver reads aloud each time that it changes, and only then.
export function say(element, text) { if (element.textContent !== text) element.textContent = text; }

// For a field whose text has to stay as you type it: the phone doesn't correct it or finish it for you.
export const AS_TYPED = { autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' };

// Gives a picture or a recording its file. When that isn't on the device yet, a line of text comes in the place of `whole`.
export function withFile(element, path, name, whole = element) {
  urlOf(path).catch(() => {}).then(url => {
    if (url) element.src = url;
    else whole.replaceWith(el('p', { class: 'soft' }, `The ${name} isn’t on this device yet. It will come with the next sync.`));
  });
  return whole;
}

const SHAPES = {
  back: 'M15 5l-7 7 7 7',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5M8 14.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5',
  right: 'M4.500 12.500l5 5L19.500 7',
  wrong: 'M6 6l12 12M18 6L6 18',
  accents: 'M7 19h10M12 5l4-2M12 9v6',
  close: 'M6 6l12 12M18 6L6 18',
  hear: 'M5 9.500v5h3.500l4.500 4v-13l-4.500 4zM16.500 9a4.200 4.200 0 0 1 0 6M19 6.500a7.800 7.800 0 0 1 0 11',
  listen: 'M4 15v-2.500a8 8 0 0 1 16 0V15M4 14.500h3v5H5.500A1.500 1.500 0 0 1 4 18zM20 14.500h-3v5h1.500A1.500 1.500 0 0 0 20 18z',
  speak: 'M4.500 5h15v10.500h-8L7 19.500v-4H4.500z',
  mute: 'M5 9.500v5h3.500l4.500 4v-13l-4.500 4zM16.500 9.500l5 5M21.500 9.500l-5 5',
  play: 'M8 5.500l11 6.500-11 6.500z',
  pause: 'M8.500 5.500v13M15.500 5.500v13',
  again: 'M4.500 12a7.500 7.500 0 1 0 2.300-5.400M4.500 3.500v4h4',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', SHAPES[name]);
  svg.append(path);
  return svg;
}

// Opens something over the lower part of the screen, such as the grammar, until you close it or tap above it. What is
// under it stays where it is. Returns a function that closes it.
export function sheet(title, ...content) {
  const close = () => cover.close(), cover = el('dialog', { class: 'sheet', 'aria-label': title, onclose: () => cover.remove(), onclick: e => { if (e.target === cover) close(); } },
    el('div', {},
      el('header', {}, el('b', {}, title), el('button', { class: 'round', 'aria-label': 'Close', onclick: close }, icon('close'))),
      el('div', { class: 'text' }, ...content)));
  document.body.append(cover);
  cover.showModal();
  return close;
}

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
