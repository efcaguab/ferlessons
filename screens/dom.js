// Makes elements: el('button', { class: 'main', onclick }, 'Text', child, ...). Texts are never read as HTML.
export function el(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (name.startsWith('on')) element[name] = value; else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children.flat().filter(c => c !== undefined && c !== null && c !== false));
  return element;
}

const SHAPES = {
  back: 'M15 5l-7 7 7 7',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5M8 14.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5',
  right: 'M4.500 12.500l5 5L19.500 7',
  wrong: 'M6 6l12 12M18 6L6 18',
  accents: 'M7 19h10M12 5l4-2M12 9v6',
  close: 'M6 6l12 12M18 6L6 18',
  hear: 'M5 9.500v5h3.500l4.500 4v-13l-4.500 4zM16.500 9a4.200 4.200 0 0 1 0 6M19 6.500a7.800 7.800 0 0 1 0 11',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', SHAPES[name]);
  svg.append(path);
  return svg;
}

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
