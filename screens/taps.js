// Ignores a tap that was meant for what was there a moment ago, on every screen. The second half of a double tap would land on
// what has just come in the same place, such as “Count as right” where a choice was, or a choice of the next question where
// “Next” was. On a slow phone that can come long after the tap that asked for it, so there is the same pause after something
// new has come: see newOnScreen().
const SOON = 400, NEAR = 30;  // in milliseconds, and in points on the screen
// The panel about a miss comes over questions that you may be tapping already, so there the pause is for any place, and long
// enough to see that it is there. What you skip is gone, so after “OK” a few times that button has a longer pause too.
const ON_PANEL = 700, BEFORE_SKIP = 1000, SKIPS = '.skip, .foot > .link';

let last = { at: -Infinity };  // the last tap that counted. `again` is when another one in the same place was ignored

// Something new has just come on the screen. Whoever taps again in the same place right now, hasn't seen it yet.
export function newOnScreen() { last.at = performance.now(); }

document.addEventListener('click', e => {
  if (!e.detail) return;  // a key press, which has no place
  if (e.timeStamp === last.at) return;  // the same tap: on a label, it goes on to the box that belongs to it
  const tap = { at: e.timeStamp, x: e.clientX, y: e.clientY, group: e.target.closest('.choices:not(.lines), .player') };
  const isNear = Math.hypot(tap.x - last.x, tap.y - last.y) < NEAR, within = pause => tap.at - last.at < pause;
  // Many taps in one place, one soon after the other, are one tap.
  const pause = e.target.closest(SKIPS) ? BEFORE_SKIP : SOON, isAgain = isNear && (within(pause) || tap.at - last.again < pause);
  // The same choice can go in two gaps, and a recording can go back twice. So within a list of choices or the player of a
  // recording, a quick second tap counts.
  const counts = !isAgain || (tap.group && tap.group === last.group);
  if (counts && !(e.target.closest('#verdict') && within(ON_PANEL))) { last = tap; return; }
  if (isNear) last.again = tap.at;
  e.preventDefault();
  e.stopPropagation();
}, true);
