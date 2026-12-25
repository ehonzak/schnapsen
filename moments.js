// What the table shows beside the cards themselves: a card slapped down, a marriage, the pile closed,
// 66 reached and a match won. All of it is decoration, drawn over or under the cards and gone again.
(function () {
  'use strict';
  let table = null;       // the element holding the cards
  let calm = () => false; // the device asks for less animation: light, but no shaking and nothing flying
  const over = document.createElement('div'); // in front of the cards
  over.id = 'fx';
  over.setAttribute('aria-hidden', 'true');

  function show(cls, parent, x, y, frames, how) {
    const el = document.createElement('div');
    el.className = cls;
    el.setAttribute('aria-hidden', 'true');
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    parent.append(el);
    if (frames) el.animate(frames, { fill: 'both', ...how }).onfinish = () => el.remove();
    return el;
  }

  // A card hits the table at x, y. force 0..1.
  function thump(x, y, size, force) {
    const el = show('thump', table, x, y, [
      { scale: 0.86, opacity: 0.35 + force * 0.5 }, { scale: 1.12 + force * 0.3, opacity: 0 }], { duration: 260 + force * 160, easing: 'cubic-bezier(.1,.7,.3,1)' });
    el.style.width = `${size}px`;
    el.style.height = `${size * 1.5}px`;
    if (force > 0.6 && !calm()) {
      const d = (force - 0.4) * 7;
      table.animate([{ translate: '0 0' }, { translate: `0 ${d}px`, offset: 0.25 }, { translate: `0 ${-d * 0.35}px`, offset: 0.6 }, { translate: '0 0' }], { duration: 190 });
    }
  }

  // Sparks of light rising from round x, y.
  function sparks(x, y, wide, n, ms) {
    if (calm()) return;
    for (let i = 0; i < n; i++) {
      const dx = (Math.random() - 0.5) * wide;
      const up = 60 + Math.random() * wide * 0.55;
      const size = 3 + Math.random() * 5;
      const el = show('spark', over, x + dx, y + (Math.random() - 0.3) * wide * 0.35, [
        { opacity: 0, translate: '0 0', scale: 0.4 }, { opacity: 1, scale: 1, offset: 0.25 },
        { opacity: 0, translate: `${(Math.random() - 0.5) * 50}px ${-up}px`, scale: 0.5 }],
      { duration: ms * (0.55 + Math.random() * 0.45), delay: Math.random() * ms * 0.4, easing: 'ease-out' });
      el.style.width = el.style.height = `${size}px`;
    }
  }

  // King and queen side by side in warm light; brighter for a forty.
  function marriage(x, y, cw, worth, ms) {
    const big = worth === 40;
    const el = show(`glow${big ? ' big' : ''}`, table, x, y, [
      { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, offset: 0.25 }, { opacity: 0.85, scale: 1.05, offset: 0.75 }, { opacity: 0, scale: 1.15 }], { duration: ms, easing: 'ease-in-out' });
    el.style.width = el.style.height = `${cw * (big ? 5.4 : 4.4)}px`;
    setTimeout(() => sparks(x, y, cw * 3, big ? 26 : 12, ms), ms * 0.15);
  }

  // The pile is closed: the light round it draws in for a moment.
  function shut(x, y, size) {
    thump(x, y, size, 0.85);
    const el = show('dusk', table, 0, 0, [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: 1300, easing: 'ease-in-out' });
    el.style.background = `radial-gradient(circle at ${x}px ${y}px, #0000 ${size * 1.1}px, #03081299 ${size * 3.4}px)`;
  }

  // Large gold letters across the table. ours: a warm light with them. Text only.
  let sign = null;
  function banner(text, sub, { ours = false, flowers = false } = {}) {
    clear();
    sign = show(`banner${ours ? ' ours' : ''}${text.length > 4 ? ' long' : ''}`, over, 0, 0);
    const b = document.createElement('b');
    b.textContent = text;
    const small = document.createElement('span');
    small.textContent = sub;
    sign.append(b, small);
    // Long words such as Kontra-Bauernschnapser! shrink until they fit the screen.
    // Very long ones break after the hyphen first.
    const room = window.innerWidth - 24;
    if (b.scrollWidth > room * 1.6 && text.includes('-')) {
      b.textContent = text.replace('-', '-\n');
      b.style.whiteSpace = 'pre';
    }
    const wide = b.scrollWidth;
    if (wide > room) b.style.fontSize = `${parseFloat(getComputedStyle(b).fontSize) * room / wide}px`;
    sign.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, fill: 'both' });
    if (!calm()) b.animate([{ scale: 1.7 }, { scale: 0.96, offset: 0.7 }, { scale: 1 }], { duration: 300, easing: 'ease-in' });
    const { innerWidth: W, innerHeight: H } = window;
    if (ours) setTimeout(() => sparks(W / 2, H * 0.46, Math.min(W, 620), 24, 1700), 200);
    if (flowers && !calm()) {
      for (let i = 0; i < 30; i++) {
        const el = show('flower', over, Math.random() * W, -30, [
          { translate: '0 0', rotate: '0deg' }, { translate: `${(Math.random() - 0.5) * 160}px ${H + 80}px`, rotate: `${(Math.random() - 0.5) * 540}deg` }],
        { duration: 2600 + Math.random() * 1900, delay: Math.random() * 1500, easing: 'linear' });
        el.style.width = el.style.height = `${16 + Math.random() * 18}px`;
      }
    }
  }
  function clear() {
    if (!sign) return;
    const el = sign;
    sign = null;
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'both' }).onfinish = () => el.remove();
  }

  window.SchnapsenMoments = {
    init(o) { ({ table, calm } = o); document.body.append(over); },
    thump, marriage, shut, banner, clear,
  };
})();
