// The player for the recording of an exercise: a large button, the place in the recording, the last five seconds again, and
// slower. The one that comes with the browser is small, and can't go back a little.
import { el, fill, icon } from './dom.js';

const AGAIN = 5, SPEEDS = [1, 0.8, 0.6];
let speed = SPEEDS[0];  // as you left it, for as long as the app is open

const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

// `audio` is an audio element, which shows nothing itself, and `play` starts it.
export function controlsOf(audio, play) {
  const main = el('button', { class: 'main', onclick: () => { if (audio.paused) play(); else audio.pause(); } });
  const bar = el('input', { type: 'range', step: 'any', 'aria-label': 'Place in the recording', oninput: () => { audio.currentTime = bar.value; } });
  const time = el('small');
  const again = el('button', { class: 'round', 'aria-label': `Back ${AGAIN} seconds`, onclick: () => { audio.currentTime = Math.max(0, audio.currentTime - AGAIN); play(); } }, icon('again'), el('small', {}, String(AGAIN)));
  const slower = el('button', { class: 'chip', onclick: () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; setSpeed(); } });
  const controls = el('div', { class: 'player', inert: true }, audio, main, bar, time, again, slower);
  audio.onloadstart = () => { controls.inert = false; };  // there is nothing to play before that
  audio.onplay = audio.onpause = showButton;
  audio.ontimeupdate = audio.ondurationchange = showPlace;
  setSpeed(); showButton(); showPlace();
  return controls;

  function showButton() {
    fill(main, icon(audio.paused ? 'play' : 'pause'));
    main.setAttribute('aria-label', audio.paused ? 'Play' : 'Pause');
  }
  // How long it is, until you start.
  function showPlace() {
    const at = audio.currentTime, length = audio.duration || 0;
    bar.max = length;
    bar.value = at;
    bar.style.setProperty('--at', `${length && 100 * at / length}%`);
    bar.setAttribute('aria-valuetext', `${clock(at)} of ${clock(length)}`);
    time.textContent = clock(at || length);
  }
  function setSpeed() {
    audio.defaultPlaybackRate = audio.playbackRate = speed;  // the first one is for when the file comes in
    slower.textContent = `${speed}×`;
    slower.setAttribute('aria-label', `Speed ${speed}×`);
  }
}
