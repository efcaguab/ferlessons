// Ignores the second half of a double tap, on every screen. It would land on what has just come in the same place, such as
// “Count as right” where a choice was, or a choice of the next question where “Next” was. On a slow phone that can come long
// after the tap that asked for it, so there is the same pause after something new has come: see newOnScreen().
const SOON = 400, NEAR = 30;  // in milliseconds, and in points on the screen

let last = { at: -Infinity };  // the last tap that counted

// Something new has just come on the screen. Whoever taps again in the same place right now, hasn't seen it yet.
export function newOnScreen() { last.at = performance.now(); }

document.addEventListener('click', e => {
  if (!e.detail) return;  // a key press, which has no place
  if (e.timeStamp === last.at) return;  // the same tap: on a label, it goes on to the box that belongs to it
  const tap = { at: e.timeStamp, x: e.clientX, y: e.clientY, group: e.target.closest('.choices, .player') };
  const again = tap.at - last.at < SOON && Math.hypot(tap.x - last.x, tap.y - last.y) < NEAR;
  // The same choice can go in two gaps, and a recording can go back twice. So within a list of choices or the player of a
  // recording, a quick second tap counts.
  if (!again || (tap.group && tap.group === last.group)) { last = tap; return; }
  e.preventDefault();
  e.stopPropagation();
}, true);
