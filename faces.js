// The other players' faces beside their names. Poldi, Resi and Ferdl move: a still picture, and films of five
// seconds (faces/NAME-MOOD.webm) that begin and end as the still. They look about now and then, think, and show
// what they feel about a trick everybody has seen, never about cards nobody has. People online get a letter.
(function () {
  'use strict';
  const NAMES = ['poldi', 'resi', 'ferdl'];
  const seats = new Map(); // player -> { el, key, video, mood, box }
  const films = new Map(); // file -> address of the film once fetched, or a promise of it
  let host = null;
  let moves = () => 'off'; // 'lively' | 'played' | 'off', as for the cards
  let able = true;
  let timer = 0;

  function film(name) {
    if (!films.has(name)) {
      films.set(name, fetch(name).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
        .then((b) => { const u = URL.createObjectURL(new Blob([b], { type: 'video/webm' })); films.set(name, u); return u; })
        .catch(() => { films.delete(name); return null; }));
    }
    return films.get(name);
  }
  function still(seat, now) {
    const v = seat.video;
    seat.video = null;
    seat.mood = '';
    if (!v) return;
    v.style.opacity = 0;
    setTimeout(() => { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); }, now ? 0 : 220);
  }

  // list: [{ p, who (0..2) or letter, x, y, d }]: everyone to be seen, with the middle and width of the face.
  function place(list) {
    seats.forEach((seat, p) => { if (!list.some((f) => f.p === p)) { still(seat, true); seat.el.remove(); seats.delete(p); } });
    list.forEach((f) => {
      const key = f.letter || NAMES[f.who];
      let seat = seats.get(f.p);
      if (!seat || seat.key !== key) {
        if (seat) { still(seat, true); seat.el.remove(); }
        const el = document.createElement('div');
        el.className = `face${f.letter ? ' letter' : ''}`;
        el.setAttribute('aria-hidden', 'true');
        if (f.letter) el.textContent = f.letter;
        else { const i = new Image(); i.src = `faces/${key}.webp`; i.alt = ''; el.append(i); }
        host.append(el);
        seat = { el, key, video: null, mood: '', box: null, who: f.letter ? null : f.who };
        seats.set(f.p, seat);
      }
      seat.box = { x: f.x, y: f.y, d: f.d };
      Object.assign(seat.el.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.d}px`, height: `${f.d}px`, fontSize: `${f.d * 0.46}px` });
    });
  }

  // Pleased or not, the ring round the face turns green or red for a moment, so it shows at any
  // size, and also with the films off.
  const GLAD = ['happy', 'laugh', 'sly'], CROSS = ['grumble', 'worry', 'surprise'];
  function tint(seat, name) {
    clearTimeout(seat.tinted);
    seat.el.classList.toggle('glad', GLAD.includes(name));
    seat.el.classList.toggle('cross', CROSS.includes(name));
    seat.tinted = setTimeout(() => seat.el.classList.remove('glad', 'cross'), 2600);
  }

  // mood: 'think' | 'idle' | 'happy' | 'grumble' | 'laugh' | 'sly' | 'worry' | 'surprise'.
  // Thinking and looking about never cut a feeling short.
  async function mood(p, name) {
    const seat = seats.get(p);
    if (seat && seat.who !== null && (GLAD.includes(name) || CROSS.includes(name))) tint(seat, name);
    if (!seat || seat.who === null || !able || document.hidden || moves() === 'off') return;
    const mild = name === 'think' || name === 'idle';
    if (seat.mood === name || (mild && seat.mood && seat.mood !== 'idle')) return;
    still(seat);
    seat.mood = name;
    const src = await film(`faces/${seat.key}-${name}.webm`);
    if (seat.mood !== name || seats.get(p) !== seat || seat.video) return;
    if (!src) { seat.mood = ''; return; }
    const v = document.createElement('video');
    seat.video = v;
    v.muted = v.playsInline = true;
    v.disablePictureInPicture = true;
    v.src = src;
    v.addEventListener('playing', () => { v.style.opacity = 1; }, { once: true });
    v.addEventListener('ended', () => { if (seat.video === v) still(seat); });
    v.addEventListener('error', () => { if (seat.video === v) { able = false; still(seat, true); } });
    seat.el.append(v);
    v.play().catch(() => { if (seat.video === v) still(seat, true); });
  }

  // Now and then one of them looks about.
  function later() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (moves() === 'lively' && !document.hidden && !document.querySelector('dialog[open]')) {
        const free = [...seats].filter(([, x]) => x.who !== null && !x.mood);
        if (free.length) mood(free[Math.random() * free.length | 0][0], 'idle');
      }
      later();
    }, 5000 + Math.random() * 6000);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) seats.forEach((x) => still(x, true)); });

  window.SchnapsenFaces = {
    init(o) { ({ host, moves } = o); later(); },
    place,
    mood,
    box: (p) => (seats.get(p) || {}).box || null,
    stop() { seats.forEach((x) => still(x)); },
  };
})();
