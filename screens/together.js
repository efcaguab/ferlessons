// All questions of an exercise on one screen, for exercises with short questions. rules.js says which ones (fitsOneScreen).
// Nothing moves when a result shows: it has its room from the start, unseen, or it comes over the page.
import { answerTo, asRight, choicesFor } from '../rules.js';
import { AS_TYPED, el, fill, icon, say } from './dom.js';
import { explain, showPanel, VERDICTS } from './feedback.js';
import { kinds } from './kinds.js';
import { hearButton, playAnswer, voiceOf } from './recordings.js';
import { compared, gapsOf } from './text.js';

const longest = accepted => [accepted].flat().reduce((long, text) => text.length > long.length ? text : long);

// What it needs from practice.js:
// session            what you are practising, see session.js. It keeps the score
// save(...answers)   keeps answers
// next(again, left)  go on: the questions to ask again, and those without an answer
// Returns the elements for the page and the footer, and what to call when you go:
//   settle()  what you don't want to be asked again counts as done. Also for when the app goes to the background
//   leave()   the same, but first checks or shows what you filled in, so that none of it gets lost
export function askTogether(questions, { session, save, next }) {
  const { exercise, lesson } = questions[0], cs = { lang: lesson.language };
  const done = new Set(), again = new Set(), open = new Map();  // open: question → its answer that isn't settled yet
  const forms = new Map();  // question → its isFull() and finish(), see kinds.js, when its answer has to be checked or shown
  const isSpoken = exercise.kind === 'self';
  let misses = [];  // what shows each miss that you haven't seen yet
  let results = null;  // while you check several questions at once, how each of them went
  let writing = null;  // the question that you are in, such as to write, or were last
  const panel = el('div'), heard = el('p', { class: 'only-heard', role: 'status' });
  const count = el('small', { role: 'status' }), on = el('button');
  const rows = questions.map(q => el('li', {}, { pick: tapped, type: typed, self: spoken }[exercise.kind](q)));
  const list = el('ol', { class: 'rows', onclick: draw, oninput: draw }, rows);
  list.addEventListener('focusin', e => { writing = questions[rows.findIndex(row => row.contains(e.target))]; });
  draw();
  return { page: list, footer: [heard, panel, el('div', { class: 'foot' }, count, on)], settle, leave };

  // One button at the bottom, for what makes sense now.
  function draw() {
    const left = questions.length - done.size, full = filled(), name = isSpoken ? 'Show' : 'Check';
    const [text, act, isQuiet] = isCovered() ? ['OK', showMiss]
      : full.length ? [full.length > 1 ? `${name} ${full.length}` : name, () => check(full)]
      : left ? [done.size ? 'Skip the rest' : 'Skip this exercise', goOn, true]
      : [again.size ? `Ask me ${again.size} again` : 'Next', goOn];
    Object.assign(on, { textContent: text, onclick: act, className: isQuiet ? 'link' : 'main' });
    say(count, `${done.size} of ${questions.length} answered`);
    count.hidden = !left;
  }

  // Whether the panel about a miss is over questions that you still have to answer, or there is another miss to show. The
  // next answer takes the panel away too.
  function isCovered() { return misses.length > 0 || Boolean(panel.firstChild) && done.size < questions.length; }
  // At the end of the page the panel gives it room to scroll further. That room stays when the panel goes, so nothing moves.
  function showMiss() {
    const page = list.closest('main'), at = page.scrollTop;
    list.style.paddingBottom = '';
    fill(panel);
    misses.shift()?.();
    draw();
    const missing = at - (page.scrollHeight - page.clientHeight);
    if (missing > 0) { list.style.paddingBottom = `${missing}px`; page.scrollTop = at; }
  }

  // The questions that you filled in but didn't check yet.
  function filled() { return [...forms.keys()].filter(q => !done.has(q) && forms.get(q).isFull()); }

  // Several at once make only one sound, when all of them are right, and their misses show one after the other.
  function check(full) {
    if (full.length === 1) return forms.get(full[0]).finish();
    const right = finishAll(full).filter(r => r === 'right').length;
    if (!isSpoken) heard.textContent = `${right} of ${full.length} right`;
    if (right === full.length) playAnswer({}, 'right');
    showMiss();
  }
  function finishAll(full) {
    const all = results = [];
    misses = [];
    for (const q of full) forms.get(q).finish();
    results = null;
    return all;
  }

  async function goOn() {
    on.disabled = list.inert = true;
    await settle();
    next(questions.filter(q => again.has(q)), questions.filter(q => !done.has(q)));
  }

  // Counts and keeps an answer. `tell(result, answer, forgive)` shows it, and after “Count as right” once more.
  function answered(q, voice, result, given, tell) {
    const answer = answerTo(q, result, given), show = result => { tell(result, answer, forgive); if (!results) showMiss(); };
    function forgive() { again.delete(q); save(asRight(answer)); session.forgive(q); show('right'); }
    session.count(q, result);
    done.add(q);
    if (result === 'wrong') again.add(q);
    save(answer);
    if (results) results.push(result); else misses = [];
    show(result);
    if (!results) playAnswer(voice, result);
  }

  // The button has its room from the start too. It stays unseen when the voice isn't on the device yet.
  function hearAgain(q, voice) {
    const button = q.voice && hearButton(voice, { class: 'round', 'aria-label': 'Hear it' });
    if (button) voice.ready.then(() => button.classList.toggle('none', !voice.address));
    return button;
  }

  // What you tapped turns green or red, and all else about a miss comes over the page. With several gaps the button at the
  // bottom checks them.
  function tapped(q) {
    const voice = voiceOf(q), { parts, check, mark, ...form } = kinds.pick(q, (r, given) => answered(q, voice, r, given, (result, answer, forgive) => {
      mark(result);
      group.classList.add('done');
      heard.textContent = result === 'right' ? VERDICTS.right : '';  // a miss is in the panel
      if (result !== 'right') misses.push(() => showPanel(panel, q, answer, { forgive }));
    }), { options: choicesFor(q) });
    const group = el('div', { class: 'parts tapped' }, parts, hearAgain(q, voice));
    if (check) forms.set(q, form);
    return group;
  }

  // The result of a typed answer is right below it, because the keyboard is over the lower part of the screen.
  function typed(q) {
    const voice = voiceOf(q), sign = el('span', { class: 'mark' }, icon('wrong')), verdict = el('b', {}, `${VERDICTS.accents}: `), right = el('span', cs, q.a.map(longest).join(' … '));
    const why = el('button', { class: 'link' }, 'Why?'), line = el('div', { class: 'result', role: 'status' }, sign, el('p', {}, verdict, right), why, hearAgain(q, voice));
    const { parts, check, mark, ...form } = kinds.type(q, (r, given) => {
      answered(q, voice, r, given, (result, answer, forgive) => {
        mark(result);
        line.style.minHeight = `${line.getBoundingClientRect().height}px`;  // a shorter text keeps the room
        sign.replaceChildren(icon(result));
        verdict.textContent = result === 'right' ? VERDICTS.right : `${VERDICTS[result]}: `;
        fill(right, gapsOf(q, answer).flatMap((gap, i) => i ? [' … ', gap.right] : [gap.right]));
        for (const e of [right, why]) e.classList.toggle('none', result === 'right');
        why.textContent = result === 'wrong' && exercise.note ? 'Why?' : 'More';
        why.onclick = () => explain(q, answer, { forgive });
        line.className = `result shown ${result}`;
      });
      if (entered) goToNext(q);
    }, {});
    let entered = false;
    const group = el('div', { class: 'parts typed' }, parts, el('div', { class: 'swap' }, line, check));
    forms.set(q, form);
    check.className = '';  // the one at the bottom is the main button
    for (const input of group.querySelectorAll('input')) input.enterKeyHint = 'next';
    group.addEventListener('keydown', e => { entered = e.key === 'Enter' && e.target.matches('input'); }, true);  // before the box gets it
    group.addEventListener('keydown', () => { entered = false; });  // and after
    return group;
  }
  // After Enter, so that the keyboard stays. The button at the bottom may not be in front of it.
  function goToNext(q) {
    const input = rows.slice(questions.indexOf(q) + 1).map(row => row.querySelector('input:enabled')).find(Boolean);
    input?.focus();
    input?.scrollIntoView({ block: 'nearest' });
  }

  // Nothing to get right: say or write it, look at the example, and choose whether to be asked again.
  // Saved as “ask again” at first, and changed to right when you leave. The other order can't work, because when one answer
  // has two results, the app always takes “right” (mergeAnswers in format.js).
  function spoken(q) {
    const voice = voiceOf(q), [name] = exercise.write ?? [''];
    const box = name === undefined ? el('span') : el('textarea', { ...cs, ...AS_TYPED, rows: 1, 'aria-label': name || 'Your answer', placeholder: 'Say it, or write it', enterkeyhint: 'done',
      onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); show(); } } });
    const example = el('b', {}, q.a[0]), model = el('div', { class: 'result', role: 'status' }, hearAgain(q, voice), el('p', cs, example));
    const button = el('button', { onclick: () => done.has(q) ? toggle() : show() }, 'Show');
    if (name !== undefined) forms.set(q, { isFull: () => box.value.trim() !== '', finish: show });
    const keep = () => { const text = box.value?.trim(), saved = answerTo(q, 'wrong', text && [name ? `${name}: ${text}` : text]); open.set(q, saved); save(saved); };
    function show() {
      if (done.has(q)) return;
      box.blur();  // puts the keyboard away
      box.readOnly = true;
      const text = box.value?.trim(), marks = text && compared(text, q.a[0]);
      if (!text) box.placeholder = 'Said out loud';
      if (marks) { box.replaceWith(el('span', { class: 'mine', ...cs }, marks.given)); fill(example, marks.right); }
      session.count(q, 'right');
      done.add(q);
      keep();
      model.classList.add('shown');
      button.textContent = 'Ask again';
      button.setAttribute('aria-pressed', 'false');
      if (!results) playAnswer(voice);
      draw();
    }
    function toggle() {
      if (!again.delete(q)) { again.add(q); if (!open.has(q)) keep(); }  // not open when it was settled before, as you went to another app
      button.setAttribute('aria-pressed', String(again.has(q)));
      draw();
    }
    return el('div', { class: 'parts' }, el('p', { class: 'sentence', ...cs }, q.q), el('div', { class: 'line' }, box, button), model);
  }

  // You may stop in the middle of a word. So what you are writing only counts when it's right, or when there is no right or wrong.
  async function leave() {
    finishAll(filled().filter(q => q !== writing || isSpoken || forms.get(q).isRight()));
    await settle();
  }

  // What you don't want to be asked again counts as done.
  async function settle() {
    const known = [...open].filter(([q]) => !again.has(q));
    for (const [q] of known) open.delete(q);
    if (known.length) await save(...known.map(([, answer]) => ({ ...answer, r: 'right' })));
  }
}
