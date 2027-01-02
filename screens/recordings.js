// The recordings of a lesson: the sound of an exercise, with a player that you start yourself, and a voice that says the
// answer. The voice only speaks after you have answered, because before that it would give the answer away.
// Nothing goes through the sound of the exercise, and the voice waits for the notes of a right answer.
import { isOn, playRight, RIGHT_TAKES, turn } from '../sound.js';
import { urlOf } from '../store.js';
import { el, fill, icon, withFile } from './dom.js';
import { controlsOf } from './player.js';

let player = null;  // the sound of the exercise
let speaker = null, waiting;  // the voice, and when it has to wait, the timer
let isAsked = false;  // whether you tapped to hear the voice

// ---- What you tap to hear, and what plays by itself

// The speaker at the top turns off what plays by itself: the notes, and the voice after an answer.
export function soundSwitch() {
  const button = el('button', { class: 'round', 'aria-label': 'Sound', onclick: () => { turn(!isOn()); if (!isOn()) hush(); draw(); } });
  function draw() { fill(button, icon(isOn() ? 'hear' : 'mute')); button.setAttribute('aria-pressed', isOn()); }
  draw();
  return button;
}

// An iPhone can treat the two differently. What plays by itself goes along with your own music, and silent mode mutes it.
// What you tap to hear plays alone, also in silent mode. Call this whenever something starts or stops.
function tellPhone(asked = isPlaying() || Boolean(isAsked && speaker && !speaker.paused)) {
  if (navigator.audioSession) navigator.audioSession.type = asked ? 'playback' : 'ambient';
}
tellPhone();

// ---- The sound of an exercise

export function playerFor({ exercise, lesson }) {
  const audio = player = el('audio', { preload: 'metadata' });
  audio.addEventListener('play', () => { hush(); tellPhone(); });  // this can also come from the lock screen
  audio.addEventListener('pause', () => tellPhone());  // also at its end
  return withFile(audio, lesson.folder + exercise.audio, 'recording', controlsOf(audio, () => { tellPhone(true); audio.play().catch(() => {}); }));
}
export function isPlaying() { return Boolean(player && !player.paused); }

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
  if (isPlaying() || !isOn()) return;
  hush();
  if (result === 'right') playRight();
  if (!voice.address) return;
  if (result === 'right') waiting = setTimeout(speak, RIGHT_TAKES, voice.address, false); else speak(voice.address, false);
}

// A button to hear the voice again. Then it goes before the sound of the exercise.
export const hearButton = (voice, props, ...inside) => el('button', { ...props, onclick: () => { player?.pause(); speak(voice.address, true); } }, icon('hear'), ...inside);

// When it doesn't have to wait, the voice starts inside the tap: an iPhone may refuse sound that no tap asked for.
function speak(address, asked) {
  hush();
  speaker ??= el('audio', { onpause: () => tellPhone() });
  if (speaker.src === address) speaker.currentTime = 0; else speaker.src = address;
  isAsked = asked;
  tellPhone(asked);
  speaker.play().catch(() => {});
}
export function hush() {
  clearTimeout(waiting);
  speaker?.pause();
  tellPhone();
}

// Silent in the background. An iPhone can also leave the sound stuck after switching apps, so the next one gets a new speaker.
document.addEventListener('visibilitychange', () => { if (document.hidden) { hush(); speaker = null; } });
