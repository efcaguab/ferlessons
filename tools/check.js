// Checks lessons before they go to the private repository: node tools/check.js ../your-lessons
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { problemsIn, questionsIn } from '../format.js';

const root = join(process.argv[2] ?? '.', 'courses'), read = path => JSON.parse(readFileSync(path, 'utf8'));
let problems = 0;
for (const name of readdirSync(root)) {
  const course = read(join(root, name, 'course.json'));
  const own = 'own/lesson.json';
  for (const { file } of [...course.lessons, ...(existsSync(join(root, name, own)) ? [{ file: own }] : [])]) {
    const path = join(root, name, file), lesson = read(path), found = problemsIn(lesson, f => existsSync(join(dirname(path), f)));
    for (const p of found) console.log(`${path}: ${p}`);
    problems += found.length;
    console.log(`${course.title}, ${lesson.title}: ${questionsIn(course, lesson).length} questions, ${found.length} problems`);
  }
}
process.exitCode = problems ? 1 : 0;
