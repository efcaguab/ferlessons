// Says the answer, from a recording that belongs to the question. Only after you have answered: before that, it would
// give the answer away.
//
// One player for all questions. An iPhone lets sound start outside a tap only on a player that has already played, or
// soon after the tap.
const player = new Audio();
let latest = 0, waiting, ready = false;

// Gets the recording of a question ready. `url` is a promise, or nothing for a question without one. A file that isn't
// on the device yet is the same as none.
export async function prepare(url) {
  const mine = ++latest;
  hush();
  ready = false;
  const address = await Promise.resolve(url).catch(() => {});
  if (mine !== latest || !address) return;  // you are at another question by now
  player.src = address;
  player.load();
  ready = true;
}

export const canSay = () => ready;

// `wait` in milliseconds, such as to let another sound end first. Never throws: without the sound, all else still works.
export function say(wait = 0) {
  hush();
  waiting = setTimeout(() => { player.currentTime = 0; player.play().catch(() => {}); }, wait);
}

export function hush() {
  clearTimeout(waiting);
  player.pause();
}
