// Ignores the second half of a double tap, on every screen. It would land on what has just come in the same place, such as
// “Count as right” where a choice was, or a choice of the next question where “Next” was.
const SOON = 400, NEAR = 30;  // in milliseconds, and in points on the screen

let last = { at: -Infinity };  // the last tap that counted
document.addEventListener('click', e => {
  if (!e.detail) return;  // a key press, which has no place
  if (e.timeStamp === last.at) return;  // the same tap: on a label, it goes on to the box that belongs to it
  const tap = { at: e.timeStamp, x: e.clientX, y: e.clientY, choices: e.target.closest('.choices') };
  const again = tap.at - last.at < SOON && Math.hypot(tap.x - last.x, tap.y - last.y) < NEAR;
  // The same choice can go in two gaps, so within one list of choices a quick second tap counts.
  if (!again || (tap.choices && tap.choices === last.choices)) { last = tap; return; }
  e.preventDefault();
  e.stopPropagation();
}, true);
