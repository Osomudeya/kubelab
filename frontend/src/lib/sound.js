/** Short lesson sounds, made with Web Audio so there are no files to load. Silent where audio isn't available. */
const KEY = 'kubelab_muted';
const LEVEL = 0.5;

let ctx = null;
let out = null;
let muted = (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();

/** Browsers only allow sound after a click, so call this from a click handler. */
function unlock() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  if (!ctx) {
    ctx = new Audio();
    out = ctx.createGain();
    out.gain.value = muted ? 0 : LEVEL;
    out.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function fade(at, peak, seconds) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  gain.connect(out);
  return gain;
}

function tone({ from, to = from, delay = 0, seconds, peak, type = 'sine' }) {
  const at = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + seconds);
  osc.connect(fade(at, peak, seconds));
  osc.start(at);
  osc.stop(at + seconds);
}

function noise({ seconds, peak, type, frequency }) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  source.connect(filter);
  filter.connect(fade(ctx.currentTime, peak, seconds));
  source.start();
}

const play = (make) => () => { if (ctx && !muted) make(); };

export const sound = {
  unlock,
  /** A pod is killed: a thump, with glass breaking on top. */
  kill: play(() => {
    tone({ from: 170, to: 42, seconds: 0.45, peak: 0.9 });
    noise({ seconds: 0.35, peak: 0.5, type: 'highpass', frequency: 2500 });
    [2100, 3150, 2650, 3900].forEach((f, i) => tone({ from: f, to: f * 0.8, delay: 0.04 + i * 0.05, seconds: 0.18, peak: 0.1, type: 'triangle' }));
  }),
  /** A computer starts to empty: a falling hum. */
  drain: play(() => tone({ from: 260, to: 70, seconds: 0.9, peak: 0.3, type: 'triangle' })),
  /** Memory fills up: a slow rising hum. */
  fill: play(() => [0, 1, 2, 3].forEach((i) => tone({ from: 110 + i * 60, to: 170 + i * 60, delay: i, seconds: 1, peak: 0.22, type: 'triangle' }))),
  /** One of its pods has stopped: a switch clicks off. */
  stop: play(() => tone({ from: 560, to: 180, seconds: 0.16, peak: 0.4 })),
  /** The replacement is Ready: a soft rising chime. */
  alive: play(() => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone({ from: f, delay: i * 0.1, seconds: 0.7, peak: 0.28 }))),
  /** No pod is left: everything powers down. */
  down: play(() => tone({ from: 320, to: 55, delay: 0.25, seconds: 1.1, peak: 0.22, type: 'sawtooth' })),
  /** One order fails: a short dull buzz. */
  fail: play(() => tone({ from: 150, to: 110, seconds: 0.22, peak: 0.16, type: 'square' })),
  /** The card touches the reader. */
  tap: play(() => tone({ from: 1400, seconds: 0.09, peak: 0.18 })),
  /** Payment approved: a cash register. */
  paid: play(() => {
    noise({ seconds: 0.09, peak: 0.25, type: 'bandpass', frequency: 3500 });
    [[1318.5, 0.07], [1975.5, 0.15], [2637, 0.15]].forEach(([from, delay]) => tone({ from, delay, seconds: 0.55, peak: 0.2, type: 'triangle' }));
  }),
  /** The course is finished: a short fanfare, a last chord, and some sparkle. */
  win: play(() => {
    [[523.25, 0], [659.25, 0.14], [783.99, 0.28], [1046.5, 0.42], [783.99, 0.62], [1046.5, 0.76]].forEach(([from, delay]) => tone({ from, delay, seconds: 0.4, peak: 0.24, type: 'triangle' }));
    [523.25, 659.25, 783.99, 1046.5].forEach((from) => tone({ from, delay: 0.95, seconds: 1.8, peak: 0.16, type: 'triangle' }));
    [2093, 2637, 3136, 4186, 3136].forEach((from, i) => tone({ from, delay: 1.1 + i * 0.12, seconds: 0.5, peak: 0.06 }));
  }),
  isMuted: () => muted,
  setMuted(value) {
    muted = value;
    if (out) out.gain.value = muted ? 0 : LEVEL;
    try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* not remembered, still works */ }
  },
};
