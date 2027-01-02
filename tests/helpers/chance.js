// Chance that goes the same way every time, so that a test that fails can be run again. chance(1) gives a function like
// Math.random, and other numbers give other ones.
export function chance(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), seed | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  };
}
export const anyOf = (list, random) => list[Math.floor(random() * list.length)];
