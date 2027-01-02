// All questions of an exercise on one screen, for exercises with short questions. rules.js says which ones (isSet).
// Nothing moves when a result shows: it has its room from the start, unseen, or it comes over the page.
import { answerTo, asRight, choicesFor } from '../rules.js';
import { AS_TYPED, el, fill, icon } from './dom.js';
import { explain, showPanel, VERDICTS } from './feedback.js';
import { kinds } from './kinds.js';
import { hearButton, playAnswer, voiceOf } from './recordings.js';

// What it needs from practice.js:
// session            what you are practising, see session.js. It keeps the score
// save(...answers)   keeps answers
// next(again, left)  go on: the questions to ask again, and those without an answer
// Returns the elements for the page and the footer, and settle(), to call before you leave.
export function askTogether(questions, { session, save, next }) {
  const { exercise, lesson } = questions[0], cs = { lang: lesson.language };
  const done = new Set(), again = new Set(), open = new Map();  // open: question → its answer that isn't settled yet
  const panel = el('div'), heard = el('p', { class: 'only-heard', role: 'status' });
  const count = el('small', { role: 'status' }), on = el('button', { onclick: () => isCovered() ? uncover() : goOn() });
  const rows = questions.map(q => el('li', {}, { pick: tapped, type: typed, self: spoken }[exercise.kind](q))), list = el('ol', { class: 'rows' }, rows);
  draw();
  return { page: list, footer: [heard, panel, count, on], settle };

  function draw() {
    const left = questions.length - done.size;
    count.textContent = `${done.size} of ${questions.length} answered`;
    if (!left) on.textContent = again.size ? `Ask me ${again.size} again` : 'Next';
    else if (isCovered()) on.textContent = 'OK';
    else if (questions.length === 1) on.textContent = 'Skip this one';
    else if (!done.size) on.textContent = 'Skip these';
    else on.textContent = left === 1 ? 'Skip the last one' : `Skip the other ${left}`;
    on.classList.toggle('main', !left || isCovered());
  }

  // Whether the panel about a miss is over questions that you still have to answer. The next answer takes it away too.
  function isCovered() { return Boolean(panel.firstChild) && done.size < questions.length; }
  function uncover() { fill(panel); draw(); }

  async function goOn() {
    on.disabled = list.inert = true;
    await settle();
    next(questions.filter(q => again.has(q)), questions.filter(q => !done.has(q)));
  }

  // Counts and keeps an answer. `tell(result, answer, forgive)` shows it, and after “Count as right” once more.
  function answered(q, voice, result, given, tell) {
    const answer = answerTo(q, result, given), show = result => { tell(result, answer, forgive); draw(); };
    function forgive() { again.delete(q); save(asRight(answer)); session.forgive(q); show('right'); }
    session.count(q, result);
    done.add(q);
    if (result === 'wrong') again.add(q);
    save(answer);
    show(result);
    playAnswer(voice, result);
  }

  // The button has its room from the start too. It stays unseen when the voice isn't on the device yet.
  function hearAgain(q, voice) {
    const button = q.voice && hearButton(voice, { class: 'round', 'aria-label': 'Hear it' });
    if (button) voice.ready.then(() => button.classList.toggle('none', !voice.address));
    return button;
  }

  // What you tapped turns green or red, and all else about a miss comes over the page.
  function tapped(q) {
    const voice = voiceOf(q), { parts, check, mark } = kinds.pick(q, (r, given) => answered(q, voice, r, given, (result, answer, forgive) => {
      mark(result);
      group.classList.add('done');
      heard.textContent = result === 'right' ? VERDICTS.right : '';  // a miss is in the panel
      if (result === 'right') fill(panel); else showPanel(panel, q, answer, { forgive });
    }), { options: choicesFor(q) });
    const group = el('div', { class: 'parts tapped' }, parts, hearAgain(q, voice), check && el('div', { class: 'swap' }, check));
    return group;
  }

  // The result of a typed answer is right below it, because the keyboard is over the lower part of the screen.
  function typed(q) {
    const voice = voiceOf(q), sign = el('span', { class: 'mark' }, icon('wrong')), verdict = el('b', {}, `${VERDICTS.accents}: `), right = el('span', cs, q.a.map(a => [a].flat()[0]).join(' … '));
    const why = el('button', { class: 'link' }, 'Why?'), line = el('div', { class: 'result', role: 'status' }, sign, el('p', {}, verdict, right), why, hearAgain(q, voice));
    const { parts, check, mark } = kinds.type(q, (r, given) => {
      answered(q, voice, r, given, (result, answer, forgive) => {
        mark(result);
        line.style.minHeight = `${line.getBoundingClientRect().height}px`;  // a shorter text keeps the room
        sign.replaceChildren(icon(result));
        verdict.textContent = result === 'right' ? VERDICTS.right : `${VERDICTS[result]}: `;
        for (const e of [right, why]) e.classList.toggle('none', result === 'right');
        why.textContent = result === 'wrong' && exercise.note ? 'Why?' : 'More';
        why.onclick = () => explain(q, answer, { forgive });
        line.className = `result shown ${result}`;
      });
      // After Enter, on to the next question, so that the keyboard stays.
      if (entered) rows.slice(questions.indexOf(q) + 1).map(li => li.querySelector('input:enabled')).find(Boolean)?.focus();
    }, {});
    let entered = false;
    const group = el('div', { class: 'parts' }, parts, el('div', { class: 'swap' }, line, check));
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
      session.count(q, 'right');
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
