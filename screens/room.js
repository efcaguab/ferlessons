// Keeps all the choices of a question in sight, as far as they fit, because what you don't see you can't choose. And when a
// page goes on below the edge, it shows that.

// What helps when a question is too long for the screen, from what changes least to what changes most. Each of them is a class
// of #question in style.css:
//   abreast  long choices side by side
//   tight    smaller letters, with less room around the choices
//   low      a lower picture
//   beside   the picture beside the question, instead of above it
const STEPS = ['abreast', 'tight', 'low', 'beside'];

// Takes the steps one by one, and undoes each that doesn't help, which is all of them when the question fits already.
export function fit(screen, question) {
  const over = () => screen.scrollHeight - screen.clientHeight;
  question.className = '';
  for (const step of STEPS) {
    const before = over();
    question.classList.add(step);
    if (over() >= before) question.classList.remove(step);
  }
}

// Lets the page fade out above `foot` for as long as there is more below. `parts` are what can get longer or shorter.
export function showMore(screen, foot, parts) {
  const look = () => foot.classList.toggle('more', screen.scrollHeight - screen.scrollTop - screen.clientHeight > 12);
  const sizes = new ResizeObserver(look);
  for (const part of [...parts, foot]) sizes.observe(part);
  screen.onscroll = window.onresize = look;
}
