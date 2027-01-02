// All questions of an exercise on one screen, for exercises with short questions. rules.js says which ones (isSet).
// Every result has its room from the start, unseen, so that nothing moves when it shows.
import { answerTo, asRight, choicesFor } from '../rules.js';
import { AS_TYPED, el, icon } from './dom.js';
import { kinds, VERDICTS } from './kinds.js';
import { hearButton, playAnswer, voiceOf } from './recordings.js';

const verdictOn = result => result === 'right' ? VERDICTS.right : `${VERDICTS[result]}: `;  // with the right answer after it

// What it needs from practice.js:
// answered(question, result)  counts an answer, and returns whether it was the first one to that question
// forgive(question)           takes a miss out of the score
// save(...answers)            keeps answers
// next(again, left)           go on: the questions to ask again, and those without an answer
// Returns the elements for the page and the footer, and settle(), to call before you leave.
export function askTogether(questions, { answered, forgive, save, next }) {
  const { exercise, lesson } = questions[0], cs = { lang: lesson.language };
  const done = new Set(), again = new Set(), open = new Map();  // open: question → its answer that isn't settled yet
  const count = el('small', { role: 'status' }), on = el('button', { onclick: async () => {
    on.disabled = list.inert = true;
    await settle();
    next(questions.filter(q => again.has(q)), questions.filter(q => !done.has(q)));
  } });
  const rows = questions.map(q => el('li', {}, exercise.kind === 'self' ? spoken(q) : checked(q))), list = el('ol', { class: 'rows' }, rows);
  draw();
  return { page: list, footer: [count, on], settle };

  function draw() {
    const left = questions.length - done.size;
    count.textContent = `${done.size} of ${questions.length} answered`;
    if (!left) on.textContent = again.size ? `Ask me ${again.size} again` : 'Next';
    else if (questions.length === 1) on.textContent = 'Skip this one';
    else if (!done.size) on.textContent = 'Skip these';
    else on.textContent = left === 1 ? 'Skip the last one' : `Skip the other ${left}`;
    on.classList.toggle('main', !left);
  }

  // The button has its room from the start too. It stays unseen when the voice isn't on the device yet.
  function hearAgain(q, voice) {
    const button = q.voice && hearButton(voice, { class: 'round', 'aria-label': 'Hear it' });
    if (button) voice.ready.then(() => button.classList.toggle('none', !voice.address));
    return button;
  }

  function checked(q) {
    const voice = voiceOf(q);
    const mark = el('span', { class: 'mark' }, icon('wrong')), verdict = el('b', {}, verdictOn(exercise.kind === 'type' ? 'accents' : 'wrong')), solution = el('span', cs, q.a.map(a => [a].flat()[0]).join(' … '));
    const fine = el('button', { class: 'link' }, 'Count as right');
    const result = el('div', { class: 'result', role: 'status' }, mark, el('p', {}, verdict, solution), fine, hearAgain(q, voice));
    function show(r) {
      result.style.minHeight = `${result.getBoundingClientRect().height}px`;  // a shorter text keeps the room
      mark.replaceChildren(icon(r));
      verdict.textContent = verdictOn(r);
      if (r === 'right') { solution.classList.add('none'); fine.classList.add('none'); }
      result.className = `result shown ${r}`;
    }
    const { parts, check } = kinds[exercise.kind](q, (r, given) => {
      const saved = answerTo(q, r, given), first = answered(q, r);
      done.add(q);
      if (r === 'wrong') again.add(q);
      save(saved);
      show(r);
      for (const c of group.querySelectorAll('.choices button')) c.classList.toggle('chosen', given.includes(c.textContent));
      fine.onclick = () => { again.delete(q); save(asRight(saved)); if (first) forgive(q); show('right'); draw(); };
      playAnswer(voice, r);
      draw();
      // After Enter, on to the next question, so that the keyboard stays.
      if (entered) rows.slice(questions.indexOf(q) + 1).map(li => li.querySelector('input:enabled')).find(Boolean)?.focus();
    }, { options: choicesFor(q) });
    let entered = false;
    const group = el('div', { class: 'parts' }, parts, el('div', { class: 'swap' }, result, check));
    for (const input of group.querySelectorAll('input')) input.enterKeyHint = 'next';
    group.addEventListener('keydown', e => {
      entered = e.key === 'Enter' && e.target.matches('input');
      // Enter twice would answer the next question with nothing. “Check” can still do that.
      if (entered && (e.repeat || [...group.querySelectorAll('input')].every(i => !i.value.trim()))) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    group.addEventListener('click', () => { entered = false; }, true);
    return group;
  }

  // Nothing to get right: say or write it, look at the example, and choose whether to be asked again.
  // Saved as “ask again” at first, and changed to right when you leave. The other order can't work, because when one answer
  // has two results, the app always takes “right” (together() in format.js).
  function spoken(q) {
    const voice = voiceOf(q), [name] = exercise.write ?? [''];
    const box = name === undefined ? el('span') : el('textarea', { ...cs, ...AS_TYPED, rows: 1, 'aria-label': name || 'Your answer', placeholder: 'Say it, or write it', enterkeyhint: 'done',
      onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); show(); } } });
    const model = el('div', { class: 'result', role: 'status' }, hearAgain(q, voice), el('p', cs, el('b', {}, q.a[0])));
    const button = el('button', { onclick: () => done.has(q) ? toggle() : show() }, 'Show');
    const keep = () => { const text = box.value?.trim(), saved = answerTo(q, 'wrong', text && [name ? `${name}: ${text}` : text]); open.set(q, saved); save(saved); };
    function show() {
      if (done.has(q)) return;
      box.blur();  // puts the keyboard away
      box.readOnly = true;
      if (!box.value?.trim()) box.placeholder = 'Said out loud';
      answered(q, 'right');
      done.add(q);
      keep();
      model.classList.add('shown');
      button.textContent = 'Ask again';
      button.setAttribute('aria-pressed', 'false');
      playAnswer(voice);
      draw();
    }
    function toggle() {
      if (!again.delete(q)) { again.add(q); if (!open.has(q)) keep(); }  // not open when it was settled before, as you went to another app
      button.setAttribute('aria-pressed', String(again.has(q)));
      draw();
    }
    return el('div', { class: 'parts' }, el('p', { class: 'sentence', ...cs }, q.q), el('div', { class: 'line' }, box, button), model);
  }

  // What you don't want to be asked again counts as done.
  async function settle() {
    const fine = [...open].filter(([q]) => !again.has(q));
    for (const [q] of fine) open.delete(q);
    if (fine.length) await save(...fine.map(([, answer]) => ({ ...answer, r: 'right' })));
  }
}
