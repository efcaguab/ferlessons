// What the app plays by itself: whether you have it on, and the sounds that it makes.

// ---- On or off

// This is also about the voice that says an answer (screens/recordings.js). It stays as you left it on this device.
const OFF = 'ferlessons-sound-off';
let on = !localStorage.getItem(OFF);
export const isOn = () => on;
export function turn(to) {
  on = to;
  try { if (on) localStorage.removeItem(OFF); else localStorage.setItem(OFF, 'yes'); } catch { /* no room: it counts until you close the app */ }
}

// ---- The notes

// The short sound for a right answer, the same as in Fercards: two rising notes, like a marimba. The browser makes it
// from sine waves, so there is no audio file, and it works offline.
const NOTES = [[784, 0], [1175, 0.085]];  // pitch in Hz (G5, then D6), and when it starts, in seconds
export const RIGHT_TAKES = 450;  // how long they take until the next sound can start, in milliseconds
// For the goal of the day: the same wood, four notes up.
const GOAL_NOTES = [[784, 0], [988, 0.11], [1175, 0.22], [1568, 0.36]];
// Every note is three waves: a multiple of its pitch, how loud, and the seconds to fade out.
// The two high ones that fade at once are what makes it sound like wood.
const WAVES = [[1, 0.34, 0.26], [3.93, 0.095, 0.07], [9.2, 0.027, 0.03]];

let audio = null, made = 0;  // `made`: when, in milliseconds

function drop() {
  audio?.close().catch(() => {});
  audio = null;
}

// An iPhone can leave the sound stuck after switching apps. So it is dropped when
// the app goes to the background, and made again at the next tap.
document.addEventListener('visibilitychange', () => { if (document.hidden) drop(); });

// The browser may refuse to start sound outside a tap or key press. So every tap already gets it ready.
function ready() {
  if (!window.AudioContext) return;
  // Notes given to a paused one, after a call for example, would all play at once later.
  // One that was only just made may still be starting, which takes Safari a moment.
  if (audio && audio.state !== 'running' && performance.now() - made > 1000) drop();
  if (!audio) { audio = new AudioContext(); made = performance.now(); }
  if (audio.state !== 'running') audio.resume().catch(() => {});
}
window.addEventListener('click', () => { try { ready(); } catch {} }, true);

// Can be called from anywhere, such as after a question or at the end of a test. Never throws: without the sound, the
// answer still counts.
export const playRight = () => play(NOTES);
export const playGoal = () => play(GOAL_NOTES);
function play(notes) {
  if (!on) return;
  try {
    ready();
    if (!audio) return;
    for (const [pitch, start] of notes) for (const [multiple, loud, fade] of WAVES) {
      const wave = audio.createOscillator(), volume = audio.createGain(), at = audio.currentTime + start;
      wave.frequency.value = pitch * multiple;
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(loud, at + 0.004);  // starting at full volume would click
      volume.gain.exponentialRampToValueAtTime(0.0005, at + fade);
      wave.connect(volume).connect(audio.destination);
      wave.start(at);
      wave.stop(at + fade);
    }
  } catch {}
}
