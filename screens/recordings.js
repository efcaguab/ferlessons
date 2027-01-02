// The recordings of a lesson: the sound of an exercise, with a player that you start yourself, and a voice that says the
// answer. The voice only speaks after you have answered, because before that it would give the answer away.
// Nothing goes through the sound of the exercise, and the voice waits for the notes of a right answer.
import { playRight, RIGHT_TAKES } from '../sound.js';
import { urlOf } from '../store.js';
import { el, icon, withFile } from './dom.js';

// ---- The sound of an exercise

let player = null;

export function playerFor({ exercise, lesson }) {
  player = el('audio', { controls: true, preload: 'metadata', onplay: hush });
  return withFile(player, lesson.folder + exercise.audio, 'sound');
}
export const isPlaying = () => Boolean(player && !player.paused);

// When you go to another exercise, or leave.
export function stop() {
  player?.pause();
  player = null;
  hush();
}

// ---- The voice

// The recording that says the answer to a question: { address }, or without it when there is none, or none on the device yet.
// It is looked up when the question shows, because an iPhone may refuse sound that comes later than the tap.
export function voiceOf({ voice, lesson }) {
  const found = {};
  found.ready = Promise.resolve(voice && urlOf(lesson.folder + voice)).catch(() => {}).then(address => { found.address = address; });
  return found;
}

// In a test there is nothing to hear.
export const SILENT = { ready: Promise.resolve() };

// What you hear when the answer shows: the two notes if you had it right, and then the voice. Never throws: without sound,
// all else still works.
export function playAnswer(voice, result) {
  if (isPlaying()) return;
  hush();
  if (result === 'right') playRight();
  if (voice.address) say(voice.address, result === 'right' ? RIGHT_TAKES : 0);
}

// A button to hear the voice again. Then it goes before the sound of the exercise.
export const hearButton = (voice, props, ...inside) => el('button', { ...props, onclick: () => { player?.pause(); say(voice.address); } }, icon('hear'), ...inside);

let speaker, waiting;

// `wait` in milliseconds. Without it the voice starts at once, inside the tap: an iPhone may refuse sound that no tap asked for.
function say(address, wait) {
  hush();
  if (wait) waiting = setTimeout(speak, wait, address); else speak(address);
}
function speak(address) {
  speaker ??= new Audio();
  if (speaker.src === address) speaker.currentTime = 0; else speaker.src = address;
  speaker.play().catch(() => {});
}
export function hush() {
  clearTimeout(waiting);
  speaker?.pause();
}

// Silent in the background. An iPhone can also leave the sound stuck after switching apps, so the next one gets a new speaker.
document.addEventListener('visibilitychange', () => { if (document.hidden) { hush(); speaker = null; } });
