// The sounds of the table. The shuffle and the cards dealt and played are recordings; everything else is
// worked out here from how the real thing behaves.
// Paper sliding is noise that swells and fades, a card landing is a click, a few stiff paper tones and
// a thud from the felt, and the zither is a plucked string (Karplus-Strong). Card sounds come in
// several versions, and no two plays are quite alike.
// The shuffle is a recording, sounds/riffle.wav and bridge.wav: from "Playing Card Sounds" by BMacZero
// (Brian MacIntosh), CC0, https://opengameart.org/node/118338, cut in two and the first tap softened.
// The cards are sounds/cards.wav: single lifts and slaps cut from the shuffle in "Casino Audio" by Kenney
// (kenney.nl), CC0, https://opengameart.org/content/54-casino-sound-effects-cards-dice-chips.
(function () {
  'use strict';
  let ctx = null;
  let out = null;      // everything goes through here
  let room = null;     // and a little of it through a small wooden room
  let on = () => true;
  const made = new Map(); // name -> its versions, as AudioBuffers
  const latest = {};      // name -> the version played last

  const R = Math.random;
  const near = (x, by) => x * (1 + (R() * 2 - 1) * by);
  const TAU = Math.PI * 2;

  // ---- making samples ----
  const blank = (sec) => new Float32Array(Math.ceil(sec * ctx.sampleRate));
  // A band of noise round f(k), k running 0..1.
  function band(d, f, q) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, a0 = 1, a1 = 0, a2 = 0, b0 = 0;
    for (let i = 0; i < d.length; i++) {
      if (i % 32 === 0) {
        const w = TAU * Math.min(0.45, f(i / d.length) / ctx.sampleRate);
        const al = Math.sin(w) / (2 * q);
        a0 = 1 + al; a1 = -2 * Math.cos(w) / a0; a2 = (1 - al) / a0; b0 = al / a0;
      }
      const x = d[i];
      const y = b0 * (x - x2) - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      d[i] = y;
    }
    return d;
  }
  function add(d, e, at = 0, gain = 1) {
    const o = Math.round(at * ctx.sampleRate);
    for (let i = 0; i < e.length && i + o < d.length; i++) d[i + o] += e[i] * gain;
    return d;
  }
  function level(d, peak) {
    let m = 1e-9;
    for (const x of d) m = Math.max(m, Math.abs(x));
    const n = Math.min(d.length, Math.round(ctx.sampleRate * 0.004)); // no click where it is cut off
    for (let i = 0; i < d.length; i++) d[i] *= peak / m * Math.min(1, (d.length - i) / n);
    return d;
  }

  // Takes the edge off: less and less above hz.
  function soften(d, hz) {
    let a = 0, b = 0;
    const k = 1 - Math.exp(-TAU * hz / ctx.sampleRate);
    for (let i = 0; i < d.length; i++) { a += (d[i] - a) * k; b += (a - b) * k; d[i] = b; }
    return d;
  }

  // Paper over cloth: the threads make it slightly rough.
  function slide(sec, low, high, peak = 0.35) {
    const d = blank(sec);
    const thread = near(210, 0.2);
    let rough = 0;
    for (let i = 0; i < d.length; i++) {
      const k = i / d.length;
      rough += (R() * 2 - 1 - rough) * 0.01;
      const swell = Math.min(1, k / near(0.35, 0.001)) ** 1.5 * Math.cos(Math.max(0, k - 0.35) / 0.65 * Math.PI / 2) ** 1.6;
      d[i] = (R() * 2 - 1) * swell * (0.72 + 0.18 * Math.sin(TAU * thread * i / ctx.sampleRate) + rough * 2.5);
    }
    band(d, (k) => low + (high - low) * Math.sin(k * Math.PI * 0.75), 0.75);
    return level(soften(d, 2600), peak); // soft paper, not hiss
  }
  // Something struck: tones [hertz, loudness, seconds to fade], and a click of noise.
  function strike(sec, tones, click, fade) {
    const d = blank(sec);
    const sr = ctx.sampleRate;
    tones.forEach(([f, g, t]) => {
      const w = TAU * near(f, 0.07) / sr;
      const a = R() * 0.6;
      for (let i = 0; i < d.length; i++) d[i] += Math.sin(w * i + a) * g * Math.exp(-i / sr / t) * Math.min(1, i / 20);
    });
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      lp += (R() * 2 - 1 - lp) * 0.55;
      d[i] += lp * click * Math.exp(-i / sr / fade);
    }
    return d;
  }
  const snap = (sec = 0.05) => strike(sec, [[1150, 0.16, 0.008], [2350, 0.14, 0.005], [4100, 0.1, 0.003]], 0.9, 0.0022);
  // A card on the table. force 0 (laid down) .. 1 (slapped down).
  function land(force, peak) {
    const d = blank(0.24);
    add(d, strike(0.24, [[near(128, 0.08), 0.5 + force * 0.6, 0.026 + force * 0.02], [235, 0.22 + force * 0.25, 0.016]], 0.25, 0.012), 0.001);
    add(d, snap(), 0, 0.35 + force * 0.75);
    if (force > 0.6) add(d, snap(), 0.006 + R() * 0.004, 0.4); // the far edge follows
    return level(d, peak);
  }
  // One card dropping onto the packet as they are shuffled: a flap, duller than the snap of one on the table.
  const flap = (pitch) => strike(0.05, [[400 * pitch, 0.24, 0.01], [830 * pitch, 0.3, 0.0075], [1480 * pitch, 0.18, 0.005]], 0.85, 0.004);
  // Two packets falling into each other, then the bridge, then squared up. pitch: of the cards; soft: the edge
  // taken off above this many hertz; n cards, gap seconds apart; bridge: how loud, over m cards; tap: at the end.
  function riffle({ pitch = 1, soft = 2800, n = 20, gap = 0.0135, bridge = 0.16, m = 16, tap = 0.4 } = {}) {
    const d = blank(n * gap + m * 0.0085 + 0.21);
    let t = 0.01;
    for (let i = 0; i < n; i++) { add(d, flap(pitch), t, 0.25 + R() * 0.35); t += near(gap * (1 - i / n * 0.3), 0.35); }
    for (let i = 0; i < m; i++) { add(d, flap(pitch), t + 0.04, bridge * (1 + Math.sin(i / m * Math.PI))); t += 0.0085; }
    add(d, slide(0.14, 700 * pitch, 1500 * pitch, 0.16), t - 0.12);
    add(d, land(0.25, tap), t + 0.05);
    return level(soften(d, soft), 0.42);
  }
  // Knuckles on a wooden table.
  function knocks(times, peak) {
    const d = blank(times[times.length - 1] + 0.3);
    times.forEach((t, i) => add(d, strike(0.28, [[172, 0.9, 0.045], [338, 0.55, 0.03], [610, 0.3, 0.016], [1180, 0.12, 0.008]], 0.35, 0.004), t, i ? 1 : 0.8));
    return level(d, peak);
  }

  // One zither note: two strings very nearly in tune, plucked with a ring near the end.
  function pluck(f, sec) {
    const d = blank(sec);
    const sr = ctx.sampleRate;
    for (const off of [0.9994, 1.0007]) {
      const period = sr / (f * off) - 0.38; // the softening below delays it by the rest
      const N = Math.floor(period - 0.1);
      const frac = period - N;
      const c = (1 - frac) / (1 + frac); // fine tuning, by an all-pass filter
      const line = new Float32Array(N);
      let lp = 0;
      for (let i = 0; i < N; i++) { lp += (R() * 2 - 1 - lp) * 0.62; line[i] = lp; }
      const at = Math.max(1, Math.round(N * 0.17)); // where it is plucked
      const dry = line.slice();
      for (let i = 0; i < N; i++) line[i] = dry[i] - dry[(i + at) % N] * 0.85;
      const keep = 0.001 ** (1 / (f * near(2.1, 0.05) * Math.min(1.3, (440 / f) ** 0.35)));
      let prev = 0, x1 = 0, y1 = 0;
      for (let i = 0, j = 0; i < d.length; i++) {
        const v = line[j];
        d[i] += v * 0.5;
        const x = (v * 0.62 + prev * 0.38) * keep;
        prev = v;
        const y = c * x + x1 - c * y1;
        x1 = x; y1 = y;
        line[j] = y;
        j = j + 1 === N ? 0 : j + 1;
      }
    }
    return level(d, 1);
  }
  // notes: [semitones from the A of 440 Hz, when, how loud]
  function zither(notes, sec, peak) {
    const d = blank(sec);
    notes.forEach(([n, t, g]) => add(d, pluck(440 * 2 ** (n / 12), Math.min(sec - t, 1.9)), t, g));
    const fade = Math.round(ctx.sampleRate * 0.35);
    for (let i = 0; i < fade; i++) d[d.length - 1 - i] *= i / fade;
    return level(d, peak);
  }
  const strum = (ns, t = 0, g = 0.7, gap = 0.032) => ns.map((n, i) => [n, t + i * gap, g * (0.8 + 0.2 * i / ns.length)]);

  // In G: -14 G3, -7 D4, -2 G4, 2 B4, 5 D5, 10 G5, 14 B5, 17 D6
  const MAKE = {
    slide: [4, () => slide(near(0.2, 0.12), 1500, 4200, 0.26)],
    flick: [6, () => add(slide(near(0.12, 0.12), 1200, 2900, 0.28), soften(snap(0.03), 2600), 0.075, 0.16)],
    land: [6, () => land(near(0.3, 0.3), 0.5)],
    slam: [4, () => land(near(0.9, 0.08), 0.85)],
    gather: [3, () => add(add(slide(0.2, 1300, 3000, 0.3), snap(0.03), 0.09, 0.16), snap(0.03), 0.14, 0.2)],
    sweep: [3, () => slide(near(0.34, 0.08), 900, 2900, 0.36)],
    riffle: [3, () => riffle()],
    shut: [2, () => { const d = blank(0.5); add(d, slide(0.16, 1500, 3600, 0.22)); add(d, land(1, 0.85), 0.12); add(d, knocks([0], 0.4), 0.125); return level(d, 0.8); }],
    thud: [4, () => level(soften(strike(0.2, [[near(125, 0.06), 0.9, 0.034], [240, 0.35, 0.018]], 0.12, 0.01), 900), 0.5)],
    say: [1, () => zither([[5, 0, 0.7], [10, 0.09, 0.8]], 0.9, 0.16)],
    twenty: [1, () => zither([...strum([-2, 2, 5, 10]), [14, 0.3, 0.75], [12, 0.45, 0.6], [10, 0.6, 0.8]], 2.1, 0.36)],
    forty: [1, () => zither([...strum([-14, -7, -2, 2, 5, 10], 0, 0.8), [14, 0.3, 0.8], [17, 0.45, 0.9], ...strum([-7, -2, 2, 5, 10, 14, 22], 0.66, 0.8, 0.026)], 2.7, 0.46)],
    // Lub-dub, four times: low, with enough above it for a phone to play.
    heart: [1, () => {
      const d = blank(3.7);
      for (let i = 0; i < 4; i++) for (const [t, g] of [[0, 1], [0.27, 0.65]]) add(d, soften(strike(0.3, [[62, 0.9, 0.075], [118, 0.75, 0.055], [205, 0.35, 0.03]], 0.1, 0.02), 700), i * 0.9 + t, g);
      return level(d, 0.42);
    }],
    knock: [1, () => knocks([0, 0.15], 0.6)],
    won: [1, () => zither([...strum([-14, -7, -2, 2, 5]), [10, 0.24, 0.8], [9, 0.36, 0.6], [10, 0.48, 0.7], ...strum([2, 5, 10, 14], 0.64, 0.8)], 2.3, 0.4)],
    lost: [1, () => zither([[5, 0, 0.8], [3, 0.2, 0.7], [1, 0.4, 0.7], ...strum([-14, -7, -4], 0.62, 0.7, 0.05)], 2, 0.28)],
    // Four bars in three-four time for a match won, and a wry two for one lost.
    match: [1, () => {
      const q = 0.2;
      const bars = [[-14, [2, 5, 10]], [-9, [3, 7, 12]], [-7, [5, 9, 15]], [-14, [5, 10, 14]]];
      const tune = [[14, 0], [17, 1], [14, 2], [15, 3], [19, 4], [15, 5], [21, 6], [17, 7], [15, 8]];
      return zither([...bars.flatMap(([b, ch], i) => [[b, i * 3 * q, 0.75], ...strum(ch, (i * 3 + 1) * q, 0.3, 0.008), ...strum(ch, (i * 3 + 2) * q, 0.26, 0.008)]),
        ...tune.map(([n, t]) => [n, t * q, 0.7]), ...strum([10, 14, 17, 22], 9 * q, 0.8)], 4.2, 0.46);
    }],
    matchlost: [1, () => zither([[-14, 0, 0.7], [5, 0.2, 0.6], [3, 0.4, 0.6], [1, 0.6, 0.6], [-2, 0.85, 0.6], ...strum([-16, -9, -4, -1], 1.2, 0.6, 0.06)], 2.9, 0.3)],
  };
  const WET = { say: 0.25, twenty: 0.35, forty: 0.4, won: 0.35, lost: 0.35, match: 0.35, matchlost: 0.35, knock: 0.2, shut: 0.16 };

  // The recordings are fetched at once, and take the place of the made sound as soon as there is sound at all.
  const LIFTS = [[0.2116, 0.0778], [0.531, 0.0898], [1.0301, 0.0858], [1.2897, 0.0739], [1.5173, 0.0699]]; // where in cards.wav: start, length
  const SHARP = [[0, 0.2016, 0.144], [0.2995, 0.2216, 0.1], [1.5971, 0.1697, 0.088]];                      // start, length, when it hits
  const SOFT = [[0.6308, 0.1617, 0.104], [1.1259, 0.1537, 0.104], [1.3735, 0.1338, 0.084]];
  const part = (gain) => ([from, len, hit = 0]) => ({ from, len, hit, gain });
  const FILES = {
    riffle: () => ({ riffle: [{}] }),
    bridge: () => ({ bridge: [{}] }),
    cards: () => ({
      flick: LIFTS.map(part(1)), lay: SOFT.map(part(0.45)), slap: SHARP.map(part(0.95)), gather: SOFT.map(part(0.3)),
      land: SOFT.map(([from, len, hit]) => ({ from: from + hit - 0.012, len: len - hit + 0.012, hit: 0, gain: 0.45 })),
    }),
  };
  const fetched = Object.keys(FILES).map((n) => [n, fetch(`sounds/${n}.wav`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).catch(() => null)]);
  const tape = {}; // name -> its versions: { b, and the part of it to play }
  function load() {
    fetched.forEach(([n, f]) => f.then((b) => b && ctx.decodeAudioData(b)).then((b) => {
      if (b) Object.entries(FILES[n]()).forEach(([name, list]) => { tape[name] = list.map((v) => ({ from: 0, len: b.duration, hit: 0, gain: 1, ...v, b })); });
    }).catch(() => {}));
  }

  function make(name) {
    if (!MAKE[name]) return [];
    const have = made.get(name) || [];
    if (have.length < MAKE[name][0]) {
      const d = MAKE[name][1]();
      const b = ctx.createBuffer(1, d.length, ctx.sampleRate);
      b.copyToChannel(d, 0);
      have.push(b);
      made.set(name, have);
    }
    return have;
  }
  // The rest are made ahead in small bites, so nothing stutters.
  function ahead() {
    const name = Object.keys(MAKE).find((k) => (made.get(k) || []).length < MAKE[k][0]);
    if (!name) return;
    make(name);
    setTimeout(ahead, 40);
  }

  function open() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!ctx) {
      ctx = new Ctx();
      out = ctx.createDynamicsCompressor(); // two things at once never crackle
      out.threshold.value = -10;
      out.ratio.value = 5;
      out.connect(ctx.destination);
      const echo = ctx.createBuffer(2, Math.round(ctx.sampleRate * 0.7), ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = echo.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < d.length; i++) { lp += (R() * 2 - 1 - lp) * 0.35; d[i] = lp * Math.exp(-i / ctx.sampleRate / 0.13); }
      }
      room = ctx.createConvolver();
      room.buffer = echo;
      room.connect(out);
      load();
      setTimeout(ahead, 60);
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }
  document.addEventListener('pointerdown', open, { capture: true });

  // pan -1 left .. 1 right, or [from, to]; at: seconds from now; far: across the table, so softer; hits: seconds
  // from now when the card should touch the table, for the sounds that end in that.
  function play(name, { pan = 0, at = 0, gain = 1, far = false, hits = null } = {}) {
    if (!ctx || ctx.state !== 'running' || !on()) return;
    const all = tape[name] || make(name).map((b) => ({ b, from: 0, len: b.duration, hit: 0, gain: 1 }));
    if (!all.length) return;
    let i = Math.floor(R() * all.length);
    if (all.length > 1 && i === latest[name]) i = (i + 1) % all.length;
    latest[name] = i;
    const v = all[i];
    const src = ctx.createBufferSource();
    src.buffer = v.b;
    const rate = tape[name] || MAKE[name][0] > 1 ? near(1, 0.045) : 1;
    src.playbackRate.value = rate;
    const t = ctx.currentTime + (hits === null ? at : Math.max(0, hits - v.hit / rate));
    const g = ctx.createGain();
    g.gain.value = v.gain * gain * (far ? 0.72 : 1);
    let end = src.connect(g);
    if (far) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 5200;
      end = end.connect(f);
    }
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      const [a, b] = [].concat(pan, pan);
      p.pan.setValueAtTime(a, t);
      if (Array.isArray(pan)) p.pan.linearRampToValueAtTime(b, t + v.len / rate);
      end = end.connect(p);
    }
    end.connect(out);
    const wet = ctx.createGain();
    wet.gain.value = WET[name] || 0.09;
    end.connect(wet).connect(room);
    src.start(t, v.from, v.len);
  }

  // A card played: taken up, then laid or slapped down at `hits`, with some weight from the table under it.
  function card({ from, to, hits, force, far }) {
    const hard = force > 0.65;
    if (!tape.lay) { // the recording is not here yet
      play('slide', { pan: [from, to], far });
      play(hard ? 'slam' : 'land', { at: hits, pan: to, gain: hard ? 0.55 + force * 0.45 : 0.65 + force * 0.5, far });
      return;
    }
    if (hits > 0.2) play('flick', { pan: from, gain: 0.5, far });
    play(hard ? 'slap' : 'lay', { hits, pan: to, gain: hard ? 0.6 + force * 0.4 : 0.7 + force * 0.5, far });
    play('thud', { at: hits, pan: to, gain: 0.25 + force * 0.75, far });
  }

  window.SchnapsenSound = { init(o) { on = o.on; }, play, card, MAKE, use(c) { ctx = c; }, make, parts: { riffle, slide, land, add, blank, level, soften } }; // from MAKE on: for trying sounds out
})();
