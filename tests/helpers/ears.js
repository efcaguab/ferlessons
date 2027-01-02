// Runs in the page before the app does. A test can't hear, so this writes down in `heard` what a person would: 'notes' for each
// wave that the app makes, and the text in the file of each recording that starts. `alone` is whether an iPhone would play it
// in silent mode too. `playing` has the recordings that haven't been paused since, by their player.
export function ears() {
  const heard = window.heard = [], playing = window.playing = new Map();
  const phone = { type: 'auto' }, now = () => ({ at: performance.now(), alone: phone.type === 'playback' });  // only Safari has this one
  Object.defineProperty(navigator, 'audioSession', { value: phone });
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (at) { heard.push({ what: 'notes', ...now() }); return start.call(this, at); };

  const files = new Map(), create = URL.createObjectURL;
  URL.createObjectURL = file => { const url = create(file); files.set(url, file); return url; };
  Object.assign(HTMLMediaElement.prototype, {
    async play() {
      const recording = now();
      heard.push(recording);
      playing.set(this, recording);
      setTimeout(() => this.dispatchEvent(new Event('play')));
      recording.what = await files.get(this.src).text();
    },
    pause() { if (playing.delete(this)) setTimeout(() => this.dispatchEvent(new Event('pause'))); },
  });
  Object.defineProperty(HTMLMediaElement.prototype, 'paused', { configurable: true, get() { return !playing.has(this); } });
}
