// Made-up lessons for the tests, in the form that FORMAT.md explains.
import { GitHub } from './github.js';

// `a` is the answer, one for each gap. For more, such as a recording: { ...question(…), voice: 'v.mp3' }.
export const question = (id, q, ...a) => ({ id, q, ...(a.length && { a }) });
// Two questions to answer with “ano” (yes) or “ne” (no), unless `more` says something else.
export const exercise = (id, more) => ({
  id, source: 'p. 1', kind: 'pick', task: `Task ${id}`, options: ['ano', 'ne'], items: [question('1', 'Jedna', 'ano'), question('2', 'Dva', 'ne')], ...more,
});
export const section = (title, exercises, more) => ({ title, exercises, ...more });
export const lesson = (id, title, sections, more) => JSON.stringify({ format: 1, id, title, sections, ...more });
export const course = (...ids) => JSON.stringify({ format: 1, id: 'c', title: 'My course', language: 'cs', lessons: ids.map(id => ({ id, file: `${id}/lesson.json` })) });

// A recording that a browser can really play, with so many seconds of silence. It is a WAV file with only such signs that it
// can be a text, like all other files here.
export function recording(seconds) {
  const size = 8000 * seconds, number = (n, bytes) => String.fromCharCode(...Array.from({ length: bytes }, (_, i) => (n >> (8 * i)) & 255));
  return `RIFF${number(size + 36, 4)}WAVEfmt ${[[16, 4], [1, 2], [1, 2], [8000, 4], [8000, 4], [1, 2], [8, 2]].map(([n, bytes]) => number(n, bytes)).join('')}data${number(size, 4)}${'@'.repeat(size)}`;
}

// GitHub with one course, and in it the lesson “First” with these sections. Its recordings are the sound of an exercise, and
// a voice that says an answer. `files` has others to put there, or null to leave one out.
export const ONE = [section('S', [exercise('e', { task: 'Choose', audio: 'a.mp3' })])];
export function githubWith(sections = ONE, files = {}) {
  const all = {
    'courses/c/course.json': course('l1'), 'courses/c/l1/lesson.json': lesson('l1', 'First', sections),
    'courses/c/l1/a.mp3': 'the sound', 'courses/c/l1/v.mp3': 'a voice', 'README.md': 'hello', ...files,
  };
  return new GitHub(new Map(Object.entries(all).filter(([, text]) => text !== null)));
}
// What another device saved: a file for `files` above. Each answer is { q, t, r }, such as { q: 'c/l1/e/1', t: 0, r: 'right' }.
export const answersOf = (device, answers) => ({ [`progress/${device}.json`]: JSON.stringify({ format: 1, device, answers }) });
