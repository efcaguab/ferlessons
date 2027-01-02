// Runs in the page before the app does. A test can't hear, so this writes down in `heard` what a person would: 'notes' for each
// wave that the app makes, and the text in the file of each recording that starts. `playing` has the recordings that
// haven't been paused since, by their player.
export function ears() {
  const heard = window.heard = [], playing = window.playing = new Map();
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (at) { heard.push({ what: 'notes', at: performance.now() }); return start.call(this, at); };

  const files = new Map(), create = URL.createObjectURL;
  URL.createObjectURL = file => { const url = create(file); files.set(url, file); return url; };
  Object.assign(HTMLMediaElement.prototype, {
    async play() {
      const recording = { at: performance.now() };
      heard.push(recording);
      playing.set(this, recording);
      this.dispatchEvent(new Event('play'));
      recording.what = await files.get(this.src).text();
    },
    pause() { playing.delete(this); },
  });
  Object.defineProperty(HTMLMediaElement.prototype, 'paused', { configurable: true, get() { return !playing.has(this); } });
}
