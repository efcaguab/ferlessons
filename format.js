// The format of lessons and of saved answers. FORMAT.md explains it, and mistakes.js checks it.
export const FORMAT = 1;  // a new number when older versions of the app can't read the lessons any more
export const KINDS = ['pick', 'type', 'order', 'self'];
export const gapsIn = text => text.split('{}').length - 1;

// The files that a lesson can use, and their types.
export const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', json: 'application/json' };
export const typeOf = path => TYPES[path.split('.').pop()] ?? '';

// All questions of a lesson in the order of the book. Each one knows its exercise, and has a key that stays the same
// for as long as the ids do: course/lesson/exercise/question. Saved answers point to that key.
// Exercises of a kind that this version of the app doesn't know are left out.
export const questionsIn = (course, lesson) => lesson.sections.flatMap(section => section.exercises.filter(e => KINDS.includes(e.kind)).flatMap(exercise =>
  exercise.items.map(item => ({ ...item, options: item.options ?? exercise.options ?? [], section, exercise, lesson, inExercise: `${course.id}/${lesson.id}/${exercise.id}`, key: `${course.id}/${lesson.id}/${exercise.id}/${item.id}` }))));

// Saved answers: one file for each device, with one answer on a line, so that a change in GitHub is easy to read.
export const writeAnswers = (device, answers) => `{\n"format": 1,\n"device": ${JSON.stringify(device)},\n"answers": [\n${answers.map(a => JSON.stringify(a)).join(',\n')}\n]\n}\n`;
// A damaged answer, for example after a change by hand in GitHub, is left out, so that the others still count.
export function readAnswers(text) {
  const { format, answers } = JSON.parse(text);
  if (format !== 1 || !Array.isArray(answers)) throw new Error('These answers are from a newer version of the app.');
  return answers.filter(a => typeof a?.q === 'string' && Number.isFinite(a.t) && typeof a.r === 'string');
}

// Puts lists of answers together. The same question at the same time is the same answer. Then the first list wins, but
// “right” always does: “Count as right” may have been tapped on another device.
export function together(...lists) {
  const all = new Map();
  for (const a of lists.flat()) { const id = `${a.t} ${a.q}`; if (!all.has(id) || (a.r === 'right' && all.get(id).r !== 'right')) all.set(id, a); }
  return [...all.values()].sort((a, b) => a.t - b.t);
}
