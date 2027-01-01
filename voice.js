// Says the answer, from a recording that belongs to the question. Only after you have answered: before that, it would
// give the answer away.
let player, address, latest = 0, waiting;

// Gets the recording of a question ready. `url` is a promise, or nothing for a question without one. A file that isn't
// on the device yet is the same as none. It isn't in the player before it may be heard, because a headset button or the
// lock screen can start what is in there.
export async function prepare(url) {
  const mine = ++latest;
  hush();
  address = undefined;
  const found = await Promise.resolve(url).catch(() => {});
  if (mine === latest) address = found;  // or you are at another question by now
}

export const canSay = () => Boolean(address);

// `wait` in milliseconds, such as to let another sound end first. Without one it starts at once, inside the tap: an
// iPhone may refuse sound that no tap asked for. Never throws: without the sound, all else still works.
// With several questions on the screen, `url` says which recording.
export function say(wait = 0, url = address) {
  hush();
  address = url;
  if (wait) waiting = setTimeout(play, wait); else play();
}

function play() {
  player ??= new Audio();
  if (player.src === address) player.currentTime = 0; else player.src = address;
  player.play().catch(() => {});
}

export function hush() {
  clearTimeout(waiting);
  player?.pause();
}

// Silent in the background. An iPhone can also leave the sound stuck after switching apps, so the next one gets a new player.
document.addEventListener('visibilitychange', () => { if (document.hidden) { hush(); player = null; } });
