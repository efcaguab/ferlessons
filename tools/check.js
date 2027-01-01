// Checks lessons before they go to the private repository: node tools/check.js ../your-lessons
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { problemsIn, questionsIn } from '../format.js';

const root = join(process.argv[2] ?? '.', 'courses'), read = path => JSON.parse(readFileSync(path, 'utf8'));
let problems = 0;
for (const name of readdirSync(root)) {
  const course = read(join(root, name, 'course.json'));
  const own = 'own/lesson.json', ids = new Set();
  for (const { file } of [...course.lessons, ...(existsSync(join(root, name, own)) ? [{ file: own }] : [])]) {
    const path = join(root, name, file), lesson = read(path), found = problemsIn(lesson, f => existsSync(join(dirname(path), f)));
    // Answers are saved under the id of the lesson, so two lessons with one id would share them.
    if (ids.has(lesson.id)) found.push(`another lesson has the id ${lesson.id}`);
    ids.add(lesson.id);
    const listed = course.lessons.find(l => l.file === file);
    if (listed && listed.id !== lesson.id) found.push(`its id is ${lesson.id}, but course.json says ${listed.id}`);
    for (const p of found) console.log(`${path}: ${p}`);
    problems += found.length;
    console.log(`${course.title}, ${lesson.title}: ${questionsIn(course, lesson).length} questions, ${found.length} problems`);
  }
}
process.exitCode = problems ? 1 : 0;
