// Checks lessons before they go to the private repository: node tools/check.js ../your-lessons
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { questionsIn } from '../format.js';
import { problemsInCourse, problemsInLesson, unknownFields } from '../mistakes.js';

const root = join(process.argv[2] ?? '.', 'courses'), courseIds = new Set();
let problems = 0;
const report = (path, found) => { for (const p of found) console.log(`${path}: ${p}`); problems += found.length; };
const read = path => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch (e) { report(path, [e.message]); } };

for (const { name } of readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
  const folder = join(root, name), list = join(folder, 'course.json'), course = read(list);
  if (course === undefined) continue;
  const wrong = problemsInCourse(course);
  if (!wrong.length && courseIds.has(course.id)) wrong.push(`another course has the id ${course.id}`);
  report(list, wrong);
  if (wrong.length) continue;
  courseIds.add(course.id);

  const own = { id: 'own', file: 'own/lesson.json' }, ids = new Set();
  for (const { id, file } of [...course.lessons, ...(existsSync(join(folder, own.file)) ? [own] : [])]) {
    const path = join(folder, file), lesson = read(path);
    if (lesson === undefined) continue;
    const found = problemsInLesson(lesson, f => existsSync(join(dirname(path), f)));
    if (!found.length) {
      found.push(...unknownFields(lesson));
      // Answers are saved under the id of the lesson, so two lessons with one id would share them.
      if (ids.has(lesson.id)) found.push(`another lesson has the id ${lesson.id}`);
      if (lesson.id !== id) found.push(`its id is ${lesson.id}, but it should be ${id}`);
      ids.add(lesson.id);
    }
    report(path, found);
    if (!found.length) console.log(`${course.title}, ${lesson.title}: ${questionsIn(course, lesson).length} questions`);
  }
}
console.log(`${problems} problems`);
process.exitCode = problems ? 1 : 0;
