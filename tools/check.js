// Checks lessons before they go to the private repository: node tools/check.js ../your-lessons
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { problemsIn, problemsInCourse, questionsIn } from '../format.js';

const root = join(process.argv[2] ?? '.', 'courses'), courseIds = new Set();
let problems = 0;
const report = (path, found) => { for (const p of found) console.log(`${path}: ${p}`); problems += found.length; };
const read = path => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch (e) { report(path, [e.message]); } };

for (const { name } of readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
  const path = join(root, name, 'course.json'), course = read(path);
  if (!course) continue;
  const wrong = problemsInCourse(course);
  if (courseIds.has(course.id)) wrong.push(`another course has the id ${course.id}`);
  courseIds.add(course.id);
  report(path, wrong);
  if (wrong.length) continue;

  const own = 'own/lesson.json', ids = new Set();
  for (const { id, file } of [...course.lessons, ...(existsSync(join(root, name, own)) ? [{ id: 'own', file: own }] : [])]) {
    const path = join(root, name, file), lesson = read(path);
    if (!lesson) continue;
    const found = problemsIn(lesson, f => existsSync(join(dirname(path), f)));
    // Answers are saved under the id of the lesson, so two lessons with one id would share them.
    if (ids.has(lesson.id)) found.push(`another lesson has the id ${lesson.id}`);
    ids.add(lesson.id);
    if (lesson.id !== id) found.push(`its id is ${lesson.id}, but it should be ${id}`);
    report(path, found);
    if (!found.length) console.log(`${course.title}, ${lesson.title}: ${questionsIn(course, lesson).length} questions`);
  }
}
console.log(`${problems} problems`);
process.exitCode = problems ? 1 : 0;
