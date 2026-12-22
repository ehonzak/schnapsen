// The picture cards act: each has a six-second film (cards/N.webm) that starts and ends as its still picture.
// One card at a time: a card that is played, then the one that takes the trick, and now and then one you hold.
(function () {
  'use strict';
  const films = new Map(); // file -> address of the film once fetched, or a promise of it
  let cards = [];          // the twenty card elements
  let file = () => null;   // file(c): the film of card c in the chosen deck, or null
  let mode = () => 'off';  // 'lively' | 'played' | 'off'
  let idle = () => [];     // cards that may act by themselves just now
  let now = null;          // { c, video }: the card acting
  let timer = 0;
  let able = true;         // false once this browser turns out not to show such films
  let lastIdle = -1;

  // Films are fetched whole, so they play without a gap and work with the saved copy.
  function film(name) {
    if (!films.has(name)) {
      films.set(name, fetch(name).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
        .then((b) => { const u = URL.createObjectURL(new Blob([b], { type: 'video/webm' })); films.set(name, u); return u; })
        .catch(() => { films.delete(name); return null; }));
    }
    return films.get(name);
  }

  function end(a, quick) {
    if (now === a) now = null;
    const v = a.video;
    if (!v) return;
    a.video = null;
    v.style.opacity = 0; // fades back into the still picture
    setTimeout(() => { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); }, quick ? 0 : 260);
  }
  function stop() { if (now) end(now); }

  async function act(c, { from = 0, rate = 1 } = {}) {
    const name = able && mode() !== 'off' && !document.hidden ? file(c) : null;
    stop();
    if (!name) return;
    const a = now = { c, video: null };
    const src = await film(name);
    if (now !== a) return;
    if (!src || file(c) !== name) { now = null; return; }
    const v = document.createElement('video');
    a.video = v;
    v.muted = v.playsInline = true;
    v.disablePictureInPicture = true;
    v.setAttribute('aria-hidden', 'true');
    v.src = src;
    v.playbackRate = rate;
    if (from) v.currentTime = from;
    v.addEventListener('playing', () => { v.style.opacity = 1; }, { once: true });
    v.addEventListener('ended', () => { end(a); later(); });
    v.addEventListener('error', () => { if (a.video) { able = false; end(a, true); } });
    cards[c].querySelector('.front').append(v);
    v.play().catch(() => { if (a.video) end(a, true); });
  }

  // Now and then a picture card in your hand acts by itself.
  function later() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!now && mode() === 'lively' && !document.hidden) {
        const all = idle().filter((c) => file(c));
        const some = all.length > 1 ? all.filter((c) => c !== lastIdle) : all;
        if (some.length) act(lastIdle = some[Math.random() * some.length | 0]);
      }
      later();
    }, 3500 + Math.random() * 3500);
  }

  // Fetches the films of the deck in use quietly, one after another, so they are there when needed.
  let round = 0;
  async function ready() {
    const me = ++round;
    if (!able || mode() === 'off' || (navigator.connection && navigator.connection.saveData)) return;
    for (let c = 0; c < 20 && me === round; c++) {
      const name = file(c);
      if (name) await film(name);
    }
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.SchnapsenMotion = {
    init(o) { ({ cards, file, mode, idle } = o); later(); },
    // A card has been played: it acts at once.
    played: (c) => act(c),
    // It takes the trick: carries on if it is acting, else acts, a little faster to fit the pause.
    // Tells whether there is something to watch.
    won(c) {
      if (!able || mode() === 'off' || !file(c)) { return false; }
      if (now && now.c === c) { if (now.video) now.video.playbackRate = 1.4; } else act(c, { from: 0.4, rate: 1.4 });
      return true;
    },
    stop,
    ready,
    // Another deck: its films only.
    change() {
      stop();
      films.forEach((u, name) => { if (typeof u === 'string') { URL.revokeObjectURL(u); films.delete(name); } });
    },
  };
})();
