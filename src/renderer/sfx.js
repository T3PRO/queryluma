// Synthesized game sounds (Web Audio, no sound files): pick up, drop, run, match, miss, stars, level clear, rank up, medal.
let ctx = null;
let out = null;
let enabled = true;

export const setSound = on => { enabled = !!on; };
export const soundOn = () => enabled;

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain();
    out.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    out.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, { type = 'sine', vol = 0.06, at = 0, slide = null, attack = 0.006 } = {}) {
  const c = audio();
  const t0 = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(out);
  o.start(t0);
  o.stop(t0 + dur + 0.03);
}

function noise(dur, { vol = 0.03, at = 0, freq = 2400 } = {}) {
  const c = audio();
  const t0 = c.currentTime + at;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(out);
  src.start(t0);
}

const arp = (notes, step, opts) => notes.forEach((n, i) => tone(n, opts.dur || 0.22, { ...opts, at: (opts.at || 0) + i * step }));

const SOUNDS = {
  hover: () => tone(1400, 0.03, { type: 'sine', vol: 0.012 }),
  click: () => tone(720, 0.05, { type: 'triangle', vol: 0.04 }),
  pick: () => { tone(480, 0.08, { type: 'triangle', vol: 0.05, slide: 760 }); },
  drop: () => { tone(260, 0.09, { type: 'square', vol: 0.025, slide: 150 }); tone(980, 0.07, { type: 'triangle', vol: 0.045, at: 0.025 }); },
  back: () => tone(420, 0.14, { type: 'sine', vol: 0.04, slide: 200 }),
  remove: () => { noise(0.12, { vol: 0.05, freq: 900 }); tone(300, 0.12, { type: 'triangle', vol: 0.03, slide: 120 }); },
  run: () => { tone(200, 0.2, { type: 'sawtooth', vol: 0.02, slide: 820 }); noise(0.18, { vol: 0.02, freq: 3000 }); },
  ok: () => arp([523, 659, 784, 1047], 0.075, { type: 'triangle', vol: 0.06, dur: 0.24 }),
  fail: () => { tone(233, 0.15, { type: 'square', vol: 0.03 }); tone(175, 0.24, { type: 'square', vol: 0.03, at: 0.13 }); },
  error: () => { tone(140, 0.22, { type: 'sawtooth', vol: 0.03, slide: 90 }); noise(0.15, { vol: 0.03, freq: 500 }); },
  hint: () => { tone(880, 0.12, { type: 'sine', vol: 0.04 }); tone(1320, 0.18, { type: 'sine', vol: 0.035, at: 0.08 }); },
  star: i => { const f = [784, 988, 1175][i % 3]; tone(f, 0.32, { type: 'triangle', vol: 0.07 }); tone(f * 2, 0.22, { type: 'sine', vol: 0.03, at: 0.03 }); noise(0.1, { vol: 0.02, freq: 6000 }); },
  nostar: () => tone(330, 0.16, { type: 'sine', vol: 0.025 }),
  clear: () => { arp([392, 523, 659, 784], 0.09, { type: 'square', vol: 0.03, dur: 0.18 }); arp([1047, 1319], 0.12, { type: 'triangle', vol: 0.05, dur: 0.5, at: 0.38 }); },
  rankup: () => { arp([523, 659, 784, 1047, 1319, 1568], 0.08, { type: 'square', vol: 0.03, dur: 0.2 }); tone(2093, 0.8, { type: 'triangle', vol: 0.04, at: 0.5 }); },
  medal: () => { arp([1175, 1568, 2093], 0.07, { type: 'sine', vol: 0.05, dur: 0.4 }); noise(0.25, { vol: 0.015, freq: 7000, at: 0.1 }); },
  tick: () => tone(1800, 0.02, { type: 'square', vol: 0.012 }),
  open: () => { tone(330, 0.12, { type: 'triangle', vol: 0.035, slide: 660 }); },
};

export function sfx(name, arg) {
  if (!enabled || !SOUNDS[name]) return;
  try { SOUNDS[name](arg); } catch { }
}
