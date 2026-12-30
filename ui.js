// Table, animation, turns, saving. The rules live in engine.js and the players in ai.js.
(function () {
  'use strict';
  const G = window.Schnapsen;
  const AI = window.SchnapsenAI;
  const Art = window.SchnapsenCards;
  const Talk = window.SchnapsenTalk;
  const LESSONS = window.SchnapsenLessons;
  const Net = window.SchnapsenNet;
  const Motion = window.SchnapsenMotion;
  const Sound = window.SchnapsenSound;
  const Moments = window.SchnapsenMoments;
  const Faces = window.SchnapsenFaces;
  const $ = (id) => document.getElementById(id);
  const OPTIONS = 'schnapsen.options.v1';
  const MATCH = 'schnapsen.match.v1';
  const LEARNT = 'schnapsen.learnt.v1';

  const load = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const store = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* play on unsaved */ } };

  const opts = Object.assign({ mode: '2', level: 'medium', partner: 'medium', deck: 'standard', speed: 'normal', sound: 'on', hold: 'pause', count: 'game', talk: 'lively', last: 'auto', rules: {}, motion: 'lively', buzz: 'on', table: 'cloth', faces: 'on' }, load(OPTIONS));
  // Extra rules, each switched on in the menu. Only Schneider applies to both games.
  const EXTRAS = ['schneider', 'zehner', 'farben', 'herren', 'kontraSchnapser', 'kontraBauern', 'asBettler', 'zusammen', 'subkontra', 'claimAsIf'];
  // Clear what a removed feature (online AI opponents) may have saved here, API keys included.
  ['schnapsen.keys.v1', 'schnapsen.test.v1'].forEach((k) => { try { localStorage.removeItem(k); } catch { /* storage is off */ } });
  // Each computer player has their own difficulty. Older saves had one for both opponents and one for the partner.
  const SEATS = [null, 'poldi', 'resi', 'ferdl'];
  if (!opts.poldi) Object.assign(opts, { poldi: opts.level, ferdl: opts.level, resi: opts.partner });
  delete opts.level;
  delete opts.partner;
  SEATS.slice(1).forEach((k) => { if (!AI.levels.includes(opts[k])) opts[k] = 'medium'; });
  let match = null;   // { n, score, dealer, scored, s }
  let s = null;       // the deal being played
  let run = 0;        // goes up to cancel whatever the table was doing
  let waiting = false; // true while it is your move
  let reveal = new Set();
  let lesson = null;  // { i, def, step, replies, old }: a lesson uses the table, and old is the match it interrupted
  let net = null;     // the online table you are at, if any (see net.js); null against the computer
  const save = () => { if (!lesson && !net) store(MATCH, match); };
  let choice = null;  // a king or queen you have put down while deciding whether to announce
  const pace = () => (opts.speed === 'fast' ? 0.5 : 1);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms * pace()));
  const COMPUTER = ['You', 'Poldi', 'Resi', 'Ferdl'];
  // At an online table without a seat of your own: you see it from seat 0, but that is not you.
  const watching = () => !!(net && net.info && net.seat === null);
  const isYou = (p) => p === 0 && !watching();
  // Online, the others are called by their names, and computer seats keep the usual ones.
  function names() {
    if (!net || !net.info) return match.n === 2 ? COMPUTER.slice(0, 2) : COMPUTER;
    const { n, seats } = net.info;
    const me = net.seat === null ? 0 : net.seat;
    return Array.from({ length: n }, (_, i) => {
      const x = seats[(i + me) % n];
      return isYou(i) ? 'You' : x.human ? x.name : i === 0 ? 'Computer' : COMPUTER[n === 2 ? 1 : i];
    });
  }
  // Names come from other people's phones: as text only, never as part of the page.
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  function sides() {
    const who = names();
    return who.length === 2 ? who : [`${who[0]} & ${who[2]}`, `${who[1]} & ${who[3]}`];
  }
  const LABEL = {
    normal: 'Normal game', bettler: 'Bettler', asBettler: 'As-Bettler', schnapser: 'Schnapser', zusammen: 'Schnapser zusammen', gang: 'Gang', zehner: 'Zehner-Gang',
    kontraSchnapser: 'Kontra-Schnapser', bauern: 'Bauernschnapser', farben: 'Farben-Gang', kontraBauern: 'Kontra-Bauernschnapser', herren: 'Herren-Schnapser',
  };
  // Cards are called what the chosen deck calls them.
  const german = () => opts.deck === 'doppel';
  const suitName = (i) => (german() ? ['Hearts', 'Leaves', 'Bells', 'Acorns'] : ['Hearts', 'Spades', 'Diamonds', 'Clubs'])[i];
  const rankName = (i) => (german() ? ['Unter', 'Ober', 'king', 'ten', 'ace'] : ['jack', 'queen', 'king', 'ten', 'ace'])[i];

  let closing = false; // the trump is turned over on the pile while you confirm closing it
  let fresh = null;    // the card you drew last, kept raised until you play

  // ---- sound and touch ----
  Sound.init({ on: () => opts.sound === 'on' });
  const sound = Sound.play;
  // Sounds come from where things happen on the table.
  const side = (x) => Math.max(-0.7, Math.min(0.7, (x / window.innerWidth * 2 - 1) * 0.8));
  const sideOf = (p) => side(seat(p, measure())[0]);
  // A light tap in the hand, on phones that can.
  const canBuzz = 'vibrate' in navigator && window.matchMedia('(pointer: coarse)').matches;
  const buzz = (ms) => { if (canBuzz && opts.buzz === 'on') navigator.vibrate(ms); };
  // Slaps, light and banners go with the moving pictures.
  const showy = () => opts.motion !== 'off';

  // ---- cards on the table: twenty elements that only ever move ----

  const cards = Array.from({ length: 20 }, (_, c) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'card still';
    el.innerHTML = '<span class="flip"><span class="front"></span><span class="back"></span></span>';
    el.addEventListener('click', () => tapCard(c));
    $('table').append(el);
    return el;
  });
  function dressCards() {
    Motion.change();
    cards.forEach((el, c) => {
      el.querySelector('.front').innerHTML = Art.face(c, opts.deck);
      el.querySelector('.back').innerHTML = Art.back(opts.deck);
    });
  }

  Motion.init({
    cards,
    file: (c) => Art.film(c, opts.deck),
    mode: () => opts.motion,
    // Only cards you hold yourself, and only while you are looking at the table.
    idle: () => (current && !drag && !document.querySelector('dialog[open]') && ['play', 'settle', 'kontra', 'bid'].includes(current.phase)
      ? current.hands[0].filter((c) => cards[c].classList.contains('up') && !cards[c].classList.contains('cannot')) : []),
  });

  // Sizes for the current window, worked out from the space that is left.
  function measure() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const ch = Math.min(Math.max(96, H * 0.24), 215, ((W - 20) / 4.2) * 1.5);
    const cw = ch / 1.5;
    const top = 60;
    const far = match && match.n === 4 ? 0.5 : 0.6; // size of the hand opposite
    const under = top + ch * far + 32;
    const over = H - ch - 26 - 62;
    const wide = W > 760;
    const edge = wide ? Math.max(0, (W - 1120) / 2) : 0; // keeps wide windows from spreading out
    return { edge, W, H, cw, ch, top, far, wide, cy: (under + over) / 2, under, over,
      cx: match && match.n === 2 && !wide ? W / 2 + cw * 0.62 : W / 2,
      trick: Math.min(1, (over - under) / (ch * 1.3)) };
  }

  // Where every card of state v belongs: { x, y, rot, size, up, z }.
  function places(v) {
    const m = measure();
    const at = new Array(20);
    const { W, H, cw, ch, edge } = m;
    const four = v.n === 4;

    v.hands.forEach((hand, p) => {
      const n = hand.length;
      const mid = (n - 1) / 2;
      const order = p === 0 ? handOrder(v) : hand.slice().sort((a, b) => key(v, a) - key(v, b));
      const open = v.phase === 'over';
      order.forEach((c, i) => {
        const k = i - mid;
        const shown = reveal.has(c);
        if (p === 0) {
          const gap = handGap(n, m);
          at[c] = { x: W / 2 + k * gap, y: H - ch / 2 - 14 + k * k * ch * 0.009 - (shown ? ch * 0.16 : c === fresh ? ch * 0.11 : 0), rot: k * 2, size: 1, up: !watching() || open || shown, z: 60 + i };
        } else if (!four || p === 2) {
          at[c] = { x: W / 2 + k * cw * m.far * (open ? 0.85 : 0.55), y: m.top + ch * m.far / 2 + (shown ? 10 : 0), rot: -k * 3, size: m.far, up: open || shown, z: 20 + i + (shown ? 10 : 0) };
        } else {
          const left = p === 1;
          at[c] = { x: left ? edge + cw * 0.34 : W - edge - cw * 0.34, y: m.cy + (left ? k : -k) * cw * 0.5 * (open ? 0.62 : 0.4), rot: (left ? 90 : -90) + k * 3, size: 0.5, up: open || shown, z: 20 + i };
        }
      });
    });

    // Draw pile. While Bauernschnapsen is being dealt it waits in the middle.
    const px = four ? W / 2 : m.wide ? W / 2 - cw * 3.2 : cw * 0.72;
    const ps = four ? 0.8 : Math.min(m.wide ? 0.95 : 0.86, m.trick * 1.05);
    v.talon.forEach((c, i) => {
      if (!four && i === 0) {
        at[c] = v.closed || closing ? { x: px, y: m.cy, rot: 90, size: ps, up: false, z: 19 }
          : { x: px + cw * ps * (m.wide ? 0.5 : 0.34), y: m.cy, rot: 90, size: ps, up: true, z: 1 };
      } else {
        at[c] = { x: px - i * 0.8, y: m.cy - i * 1.5, rot: 0, size: ps, up: false, z: 2 + i }; // thicker the more is left
      }
    });

    v.trick.forEach(({ p, c }, i) => { at[c] = { ...trickSpot(v, p, c, m), z: 100 + i }; });
    if (choice !== null && v.hands[0].includes(choice)) at[choice] = { ...trickSpot(v, 0, choice, m), z: 100 };

    // Won tricks: small piles, yours low on the right and theirs high.
    const count = [0, 0];
    v.taken.forEach((t) => {
      const side = G.team(t.w);
      const n = count[side]++;
      t.cards.forEach((c, i) => {
        at[c] = {
          x: (!four && m.wide ? W / 2 + cw * 3.4 : side === 0 || !four ? W - edge - cw * 0.3 : edge + cw * (m.wide ? 1.35 : 0.3)) - (side === 0 || !four ? 1 : -1) * n * cw * 0.1,
          y: side === 0 ? m.over + (m.wide ? ch * 0.15 : -ch * 0.06) : m.under - (four ? ch * 0.1 : 0),
          rot: n % 2 ? 80 : 96, size: 0.36, up: false, z: 4 + n * 4 + i,
        };
      });
    });
    return at;
  }
  // Where a player's card lands in the middle. No two land at quite the same angle.
  function trickSpot(v, p, c, m) {
    const four = v.n === 4;
    const [dx, dy, rot] = (four
      ? [[0, 0.34, 2], [-0.72, 0, -7], [0, -0.34, -3], [0.72, 0, 6]]
      : [[0.36, 0.14, 4], [-0.36, -0.14, -5]])[p];
    return { x: m.cx + dx * m.cw * m.trick, y: m.cy + dy * m.ch * m.trick, rot: rot + ((c * 7) % 9) - 4, size: m.trick * (four ? 0.88 : 1), up: true };
  }
  // Trumps first, then alternating colours, high to low.
  const key = (v, c) => (G.suit(c) === v.trump ? -1 : G.suit(c)) * 10 + (4 - G.rank(c));

  // ---- arranging your hand ----
  // Cards are sorted for you until you drag one; from then on your order is kept for the
  // rest of the deal, and cards you draw go on the right.
  const handGap = (n, m) => Math.min(m.cw * 1.03, (m.W - 20 - m.cw) / Math.max(1, n - 1));
  function handOrder(v) {
    const sorted = v.hands[0].slice().sort((a, b) => key(v, a) - key(v, b));
    if (!match.order) return sorted;
    sorted.forEach((c) => { if (!match.order.includes(c)) match.order.push(c); });
    return match.order.filter((c) => sorted.includes(c));
  }
  // Dragged up out of the hand, a card is played, or a trump jack swapped.
  let drag = null; // { c, id, x, y, dx, dy, moving, zone }
  let current = null; // the view last drawn, which can lag behind s while cards are moving
  function startDrag(c, e) {
    if (drag || e.button || !current || current.phase === 'over' || !(current.hands[0].includes(c) || (c === s.trumpCard && canShut() && !closing))) return;
    drag = { c, id: e.pointerId, x: e.clientX, y: e.clientY, dx: last[c].x - e.clientX, dy: last[c].y - e.clientY, moving: false, zone: '' };
    cards[c].setPointerCapture(e.pointerId);
  }
  function moveDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moving && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 9) return; // still a tap
    drag.moving = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (choice !== null || closing) { choice = null; closing = false; askYou(); }
    const order = handOrder(current);
    const m = measure();
    drag.zone = '';
    if (s.talon.includes(drag.c)) { // the turned-up trump, on its way over the pile
      const t = last[s.talon[s.talon.length - 1]];
      if (Math.hypot(drag.x + drag.dx - t.x, drag.y + drag.dy - t.y) < m.cw * 0.36) drag.zone = 'close';
    } else if (drag.y + drag.dy < m.H - m.ch * 1.05) {
      const t = canSwap() && last[s.trumpCard];
      drag.zone = t && drag.c === s.trump * 5 + G.J && Math.hypot(drag.x + drag.dx - t.x, drag.y + drag.dy - t.y) < m.cw * 0.85 ? 'swap' : 'play';
    } else if (order.includes(drag.c)) {
      const n = order.length;
      const slot = Math.round((drag.x + drag.dx - m.W / 2) / handGap(n, m) + (n - 1) / 2);
      const to = Math.max(0, Math.min(n - 1, slot));
      if (order.indexOf(drag.c) !== to) {
        order.splice(order.indexOf(drag.c), 1);
        order.splice(to, 0, drag.c);
        match.order = order;
      }
    }
    render(current);
  }
  let justDragged = false; // swallows the click that follows a drag, so it does not play the card
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { c, moving, zone } = drag;
    drag = null;
    if (!moving) return;
    justDragged = true;
    setTimeout(() => { justDragged = false; }, 0);
    save();
    if (e.type === 'pointerup' && zone === 'close' && canShut()) { askClose(); return; }
    if (e.type === 'pointerup' && zone && waiting && s.phase === 'play' && s.hands[0].includes(c)) {
      if (zone === 'swap') { act({ t: 'exchange' }); return; }
      if (G.legalCards(s, 0).includes(c)) { playCard(c); return; }
      refuse(c);
    }
    render(current);
  }
  const canSwap = () => waiting && G.canExchange(s, 0);
  const canShut = () => waiting && G.canClose(s, 0);
  // Outline in the middle that shows where a dragged card will land.
  const spot = document.createElement('div');
  spot.id = 'spot';
  $('table').append(spot);
  function renderSpot(v, m) {
    const on = drag && drag.moving && waiting && v.phase === 'play' && v.turn === 0 && G.legalCards(v, 0).includes(drag.c);
    spot.className = on ? (drag.zone === 'play' ? 'on hot' : 'on') : '';
    if (!on) return;
    const a = trickSpot(v, 0, drag.c, m);
    spot.style.transform = `translate(${a.x}px, ${a.y}px) rotate(${a.rot}deg) scale(${a.size})`;
  }
  cards.forEach((el, c) => {
    el.addEventListener('pointerdown', (e) => startDrag(c, e));
    el.addEventListener('pointermove', moveDrag);
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => el.addEventListener(t, endDrag));
  });

  let last = new Array(20).fill(null);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  // A travelling card is picked up off the table and set down again; with force, slapped down.
  const LANDS = 0.86; // how far into its journey a card touches the table
  function lift(el, far, ms, delay, force = 0) {
    const flip = el.firstChild;
    if (force) {
      flip.animate([{ translate: '0 0', scale: 1, rotate: '0deg', easing: 'ease-out' },
        { translate: `0 ${-far * 0.07}px`, scale: 1.12 + force * 0.2, rotate: `${(Math.random() - 0.5) * 14}deg`, offset: 0.5, easing: 'ease-in' },
        { translate: '0 0', scale: 1 - force * 0.045, rotate: '0deg', offset: LANDS, easing: 'ease-out' }, { translate: '0 0', scale: 1, rotate: '0deg' }], { duration: ms, delay });
      for (const face of flip.children) face.animate([{}, { boxShadow: `0 2px 3px #0004, 0 ${20 + force * 16}px ${28 + force * 14}px #0007`, offset: 0.5 }, { boxShadow: '0 1px 2px #0009, 0 2px 4px #0005', offset: LANDS }, {}], { duration: ms, delay });
      return;
    }
    const how = { duration: ms, delay, easing: 'ease-in-out' };
    const turn = (Math.random() - 0.5) * 12;
    flip.animate([{ translate: '0 0', scale: 1, rotate: '0deg' }, { translate: `0 ${-far * 0.06}px`, scale: 1.12, rotate: `${turn}deg`, offset: 0.45 }, { translate: '0 0', scale: 1, rotate: '0deg' }], how);
    for (const side of flip.children) side.animate([{}, { boxShadow: '0 2px 3px #0004, 0 20px 28px #0006', offset: 0.45 }, {}], how);
  }
  // put: places that override the usual ones. move: how long a card travels, in ms. force: cards that land hard, 0..1.
  function render(v = s, { delays = {}, still = false, put = {}, move = 440, force = {} } = {}) {
    const m = measure();
    const at = places(v);
    Object.entries(put).forEach(([c, a]) => { at[c] = a; });
    current = v;
    const shut = !!drag && v.talon.includes(drag.c);
    const held = drag && drag.moving && (shut || v.hands[0].includes(drag.c)) ? drag.c : -1;
    if (held >= 0) at[held] = { x: drag.x + drag.dx, y: drag.y + drag.dy, rot: shut ? 90 : 0, size: shut ? at[held].size : 1.05, up: drag.zone !== 'close', z: 290 };
    document.documentElement.style.setProperty('--cw', `${m.cw}px`);
    document.documentElement.style.setProperty('--cy', `${m.cy}px`);
    document.documentElement.style.setProperty('--move', `${move * pace()}ms`);
    const mine = waiting && v.phase === 'play' && v.turn === 0;
    const legal = mine ? G.legalCards(v, 0) : [];
    const swap = mine && canSwap() && !closing ? v.trumpCard : -1;
    const shutters = mine && canShut() ? v.talon : []; // tap the pile to close it
    const top = shutters[shutters.length - 1];
    renderSpot(v, m);
    // With four at the table, the hand of whoever plays next glows.
    const next = v.n === 4 && ['trump', 'bid', 'ask', 'kontra', 'play'].includes(v.phase) && !isYou(v.turn) ? v.hands[v.turn] : [];
    cards.forEach((el, c) => {
      const a = at[c];
      const was = last[c];
      const travels = was && Math.hypot(was.x - a.x, was.y - a.y) > m.cw * 0.7;
      const inHand = v.hands[0].includes(c);
      if (travels && !still && c !== held && !calm.matches) lift(el, Math.hypot(was.x - a.x, was.y - a.y), move * pace(), (delays[c] || 0) * pace(), force[c]);
      el.classList.toggle('swap', c === swap);
      el.classList.toggle('shut', shutters.includes(c));
      el.classList.toggle('fresh', c === fresh && inHand);
      el.classList.toggle('target', c === swap && held >= 0 && drag.zone === 'swap');
      el.classList.toggle('still', still || c === held);
      el.classList.toggle('held', c === held);
      el.classList.toggle('mine', inHand);
      el.classList.toggle('next', next.includes(c));
      el.classList.toggle('up', a.up);
      el.classList.toggle('can', mine && legal.includes(c));
      el.classList.toggle('cannot', inHand && ((mine && !legal.includes(c)) || (G.sitsOut(v, 0) && ['kontra', 'play', 'settle'].includes(v.phase))));
      el.classList.toggle('pair', mine && legal.includes(c) && G.marriageMate(v, 0, c) !== null);
      el.style.transitionDelay = `${(delays[c] || 0) * pace()}ms`;
      el.style.transform = `translate3d(${a.x}px, ${a.y}px, 0) rotate(${a.rot}deg) scale(${a.size})`;
      el.style.zIndex = a.z + (travels ? 200 - (delays[c] ? delays[c] / 10 : 0) | 0 : 0);
      el.tabIndex = (inHand && mine) || c === swap || c === top ? 0 : -1;
      el.setAttribute('aria-hidden', String(!a.up && c !== top));
      const pair = mine && G.marriageMate(v, 0, c) !== null;
      el.setAttribute('aria-label', a.up ? `${rankName(G.rank(c))} of ${suitName(G.suit(c))}${pair ? ', marriage' : ''}${c === swap ? ', swap your ' + rankName(0) + ' for it' : ''}` : c === top ? 'Draw pile, close it' : 'face-down card');
    });
    last = at;
    renderBar(v);
    renderPlates(v, m);
    renderFaces(v, m);
    renderPeek(v, at, m);
    renderMine(v, at, m);
    renderLeft(v, at, m);
    renderReact(m);
    $('actions').style.top = `${H(m)}px`;
  }
  const H = (m) => m.H - m.ch - 24 - Math.max(50, $('actions').offsetHeight || 0);

  // A side's score warms up on its way to 66. Not while you count for yourself, nor in games that are not about points.
  const about66 = (v) => !v.manual && v.phase !== 'over' && ['normal', 'schnapser', 'zusammen', 'kontraSchnapser'].includes(v.contract.type);
  const near = (v, t) => (!about66(v) || v.points[t] < 50 ? '' : v.points[t] < 58 ? 'warm' : v.points[t] < 62 ? 'hot' : 'burning');
  // With both sides close, a few heartbeats before the next trick.
  function heart() {
    if (about66(s) && s.phase === 'play' && Math.min(s.points[0], s.points[1]) >= 50 && Math.max(s.points[0], s.points[1]) >= 58) sound('heart');
  }
  function renderBar(v) {
    const block = (t) => {
      const pend = v.pending[t] ? ` (+${v.pending[t]})` : '';
      const won = v.tricks[t] + (v.n === 4 ? v.tricks[t + 2] : 0);
      const tally = v.manual && v.phase !== 'over' ? `${won} ${won === 1 ? 'trick' : 'tricks'}` : `${v.points[t]}${pend} of 66`;
      const info = `<div><span>${esc(sides()[t])}</span><small class="${near(v, t)}">${tally}</small></div>`;
      const score = `<strong>${match.score[t]}</strong>`;
      return t === 0 ? score + info : info + score;
    };
    $('us').innerHTML = block(0);
    $('them').innerHTML = block(1);
    const type = v.contract.type;
    const t = v.trump;
    $('middle').innerHTML = (v.phase === 'trump' ? '' : t === G.NO_TRUMP
      ? '<span>No trumps</span>'
      : `<span class="trump ${t % 2 ? '' : 'r'}" role="img" aria-label="Trumps: ${suitName(t)}" title="Trumps: ${suitName(t)}">${Art.pip(t, 24, opts.deck)}</span>`)
      + (match.n === 4 && type !== 'normal' ? `<span class="contract">${LABEL[type]}</span>` : '')
      + (v.closed ? '<span class="contract">Closed</span>' : '')
      + (v.mult > 1 ? `<span class="double">×${v.mult}</span>` : '');
  }

  // On a phone the other side's won tricks lie above Poldi, the First trick button under them:
  // the foot of that button, which his name and face keep clear of.
  const pileFoot = (m) => m.under - m.ch * 0.1 + m.cw * 0.26 + 34;
  const pileAbove = (v, p, m) => p === 1 && match.n === 4 && !m.wide && v.taken.some((t) => G.team(t.w) === 1);
  function seat(p, m) {
    if (p === 0) return [m.W / 2, m.H - 14];
    if (match.n === 2 || p === 2) return [m.W / 2, m.top + m.ch * m.far + 14];
    const in_ = m.edge + Math.max(54, m.cw * 0.5);
    return [p === 1 ? in_ : m.W - in_, m.cy - m.cw * 0.85];
  }
  function renderPlates(v, m) {
    const live = ['trump', 'bid', 'ask', 'kontra', 'play'].includes(v.phase);
    // (Played together, both partners carry a short "zusammen": the full name is at the top.)
    const together = match.n === 4 && v.phase !== 'trump' && G.CONTRACTS[v.contract.type].together;
    const tag = (p) => (together && G.team(p) === G.team(v.contract.by) ? ' <small>zusammen</small>'
      : match.n === 4 && v.phase !== 'trump' && v.contract.type !== 'normal' && v.contract.by === p ? ` <small>${LABEL[v.contract.type]}</small>`
      : p === v.dealer ? ' <small>dealer</small>' : '');
    $('plates').querySelectorAll('.plate, .led').forEach((el) => el.remove());
    if (v.n === 4 && v.trick.length) { // who led this trick
      const { p, c } = v.trick[0];
      const a = trickSpot(v, p, c, m);
      const [dx, dy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][p];
      const el = document.createElement('div');
      el.className = 'led';
      el.textContent = 'Led';
      el.style.left = `${a.x + dx * m.cw * 0.5 * a.size}px`;
      el.style.top = `${a.y + dy * m.ch * 0.5 * a.size}px`;
      $('plates').append(el);
    }
    // With four at the table, whoever leads the trick wears a badge until the next one is led; from
    // the deal on, whoever will lead the first trick (forehand, or as an announcement changes it).
    const leads = v.n !== 4 ? null : ['play', 'settle'].includes(v.phase) ? v.leader
      : ['trump', 'bid', 'ask', 'kontra'].includes(v.phase) ? G.firstLead(v) : null;
    for (let p = 0; p < match.n; p++) {
      // Twenties and forties stay beside the name until the next deal.
      const called = (v.marriages || []).filter((x) => x.p === p).map((x) =>
        `<span class="called ${x.suit % 2 ? '' : 'r'}" role="img" aria-label="${x.worth} in ${suitName(x.suit).toLowerCase()}">${x.worth}${Art.pip(x.suit, german() ? 17 : 13, opts.deck)}</span>`).join('');
      const badge = leads === p ? `<span class="leads">${isYou(p) ? 'lead' : 'leads'}</span>` : '';
      if (isYou(p) && !called && !badge) continue; // your own name only appears to carry these
      const [x, y] = p ? seat(p, m) : [m.wide ? m.W / 2 - m.cw * 3.2 : 8, m.over - m.ch * 0.06];
      const el = document.createElement('div');
      const spot = p === 0 ? (m.wide ? '' : ' left') : match.n === 4 && p !== 2 ? ' side-seat' : '';
      el.className = `plate${live && p && v.turn === p ? ' turn' : ''}${spot}`;
      el.dataset.p = p;
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      // At the sides, what they play and the lead badge go under the name, keeping the plate narrow.
      const extra = `${isYou(p) ? '' : tag(p)}${badge}`.trim();
      const name = spot === ' side-seat' && extra ? `<span>${esc(names()[p])}</span><span class="play">${extra}</span>`
        : `<span>${esc(names()[p])}${isYou(p) ? '' : tag(p)}${badge}</span>`;
      el.innerHTML = `${name}${called ? `<span class="calls">${called}</span>` : ''}`;
      $('plates').append(el);
      // Keep it on the screen: beside a side seat a long plate (name, announcement and badge) would
      // run off the edge, so slide it back in.
      const r = el.getBoundingClientRect();
      const edge = 4;
      const shift = r.left < edge ? edge - r.left : r.right > m.W - edge ? m.W - edge - r.right : 0;
      if (shift) el.style.left = `${x + shift}px`;
      // Nor over the First trick button above Poldi: there it moves down, towards his cards.
      const down = pileAbove(v, p, m) ? pileFoot(m) + 2 - r.top : 0;
      if (down > 0) el.style.top = `${y + down}px`;
    }
  }
  // Faces: opposite, to the left of the hand; at the sides, above the name, or beside it on a short screen.
  function renderFaces(v, m) {
    if (opts.faces !== 'on' || lesson) { Faces.place([]); return; }
    const list = [];
    for (let p = 1; p < match.n; p++) {
      const x = net && net.info ? net.info.seats[(p + (net.seat || 0)) % net.info.n] : null;
      const f = x && x.human ? { p, letter: Array.from(names()[p])[0].toUpperCase() } : { p, who: match.n === 2 ? 0 : p - 1 };
      if (match.n === 2 || p === 2) {
        const n = Math.max(1, v.hands[p].length);
        const open = v.phase === 'over';
        const hand = m.W / 2 - m.cw * m.far * ((n - 1) / 2 * (open ? 0.85 : 0.55) + 0.56);
        f.d = Math.max(44, Math.min(m.ch * m.far * 0.96, match.n === 4 && m.wide && m.W < 1000 ? 68 : 104, hand - 14)); // on a tablet a trick pile is near
        f.x = Math.max(f.d / 2 + 6, hand - 8 - f.d / 2);
        f.y = m.top + Math.max(m.ch * m.far, f.d) / 2 + 2;
      } else {
        const plate = $('plates').querySelector(`.plate[data-p="${p}"]`);
        const [px, py] = seat(p, m);
        // (Where the name plate really is: it may have moved to stay on screen or clear of a pile.)
        const r = plate ? plate.getBoundingClientRect() : { top: py - 14, bottom: py + 14, left: px - 30, right: px + 30 };
        const room = r.top - 4 - (pileAbove(v, p, m) ? pileFoot(m) : m.top + 4); // on a phone their tricks lie above him
        f.d = Math.min(m.cw * 0.7, 92);
        if (room >= 46) { f.d = Math.min(f.d, room); f.x = px; f.y = r.top - 5 - f.d / 2; }
        else { // no room above: beside the name
          f.d = 42;
          f.x = p === 1 ? r.right + 24 : r.left - 24;
          f.y = Math.min((r.top + r.bottom) / 2, r.bottom - 21);
        }
      }
      list.push(f);
    }
    Faces.place(list);
  }
  // Everybody at the table but you, by the side they are on.
  function feel(team, ours, theirs) {
    for (let p = 1; p < match.n; p++) { const m = G.team(p) === team ? ours : theirs; if (m) Faces.mood(p, m); }
  }
  // How they take a move everybody saw. Whoever announces a game, doubles or closes looks sly and the
  // other side worries; a 40 takes the other side by surprise. An ace or a trump is now and then led
  // slyly: a feeling about the card on the table, never about cards nobody has seen.
  function react(before, move, married) {
    const p = before.turn, t = G.team(p);
    if (married) { feel(t, 'happy', married.worth === 40 ? 'surprise' : 'grumble'); Faces.mood(p, 'sly'); }
    else if (move.t === 'close' || move.t === 'kontra' || (move.t === 'bid' && !G.CONTRACTS[move.type].ask)) { feel(t, null, 'worry'); Faces.mood(p, 'sly'); }
    else if (move.t === 'bid') Faces.mood((p + 2) % 4, 'think'); // asked to play it together
    else if (move.t === 'agree') feel(t, 'sly', 'worry');
    else if (move.t === 'refuse') Faces.mood(before.asking.by, 'grumble');
    else if (move.t === 'play' && !before.trick.length && (G.rank(move.c) === G.ACE || G.suit(move.c) === before.trump) && Math.random() < 0.35) Faces.mood(p, 'sly');
  }
  // You may always look again at the first trick the other side won.
  const firstLost = (v) => v.taken.find((t) => G.team(t.w) === 1);
  function renderPeek(v, at, m) {
    const t = !watching() && firstLost(v);
    $('peek').hidden = !t;
    if (!t) return;
    const a = at[t.cards[0]];
    $('peek').style.left = `${Math.min(m.W - 52, Math.max(52, a.x))}px`;
    $('peek').style.top = `${a.y - m.cw * 0.26}px`;
    $('peek').style.paddingTop = `${m.cw * 0.52}px`;
  }
  // Your own side's won tricks can be looked at any time during the deal.
  function renderMine(v, at, m) {
    const t = !watching() && v.phase !== 'over' && v.taken.find((x) => G.team(x.w) === 0);
    const can = v === s && can66();
    $('mine').hidden = !t;
    $('mine').classList.toggle('can66', can);
    $('mine').querySelector('span').textContent = `${v.n === 4 ? 'Our tricks' : 'Your tricks'}${can ? ' · 66?' : ''}`;
    if (!t) return;
    const a = at[t.cards[0]];
    const n = v.taken.filter((x) => G.team(x.w) === 0).length;
    // Above the pile, clear of the hint text under the table; the pile itself can be tapped too.
    const half = $('mine').offsetWidth / 2 + 4;
    $('mine').style.left = `${Math.min(m.W - half, Math.max(half, a.x - (n - 1) * m.cw * 0.05))}px`;
    $('mine').style.top = `${a.y + m.cw * 0.2}px`;
    $('mine').style.paddingBottom = `${m.cw * 0.4 + 4}px`;
  }
  // How many cards are left to draw, written under the pile.
  function renderLeft(v, at, m) {
    const k = v.talon.length;
    const show = v.n === 2 && k > 0 && ['play', 'settle'].includes(v.phase);
    $('left').hidden = !show;
    if (!show) return;
    const a = at[v.talon[k - 1]];
    $('left').textContent = v.closed ? 'Closed' : k === 2 ? 'Last 2 cards' : `${k} cards left`;
    $('left').classList.toggle('low', !v.closed && k <= 4);
    $('left').style.left = `${Math.max(52, a.x)}px`;
    $('left').style.top = `${m.cy + m.ch * a.size / 2 + 6}px`;
  }
  // The cards of a trick in the order they were played, with the winner marked.
  function trickCards(t) {
    const top = t.w === null ? null : G.best(t.cards.map((c) => ({ c })), s.trump, G.tenHigh(s)).c;
    return t.cards.map((c, i) => `<figure${c === top ? ' class="top"' : ''}><div role="img" aria-label="${rankName(G.rank(c))} of ${suitName(G.suit(c))}${c === top ? ', won' : ''}">${Art.face(c, opts.deck)}</div><figcaption>${t.players ? esc(names()[t.players[i]]) : ''}</figcaption></figure>`).join('');
  }
  // With "I count": may you declare 66 now?
  const can66 = () => waiting && !lesson && s.phase === 'play' && s.turn === 0 && G.legalMoves(s).some((m) => m.t === 'declare');
  // Every trick of the deal once it is over; during it, only your own side's.
  function showTricks(ours) {
    const worth = (t) => t.cards.reduce((a, c) => a + G.points(c), 0);
    const hide = ours && s.manual; // with "I count" you add them up yourself
    const trumps = s.trump === G.NO_TRUMP ? 'No trumps.' : `Trumps ${ours ? 'are' : 'were'} ${suitName(s.trump).toLowerCase()}.`;
    let about = `${trumps} Cards are in the order they were played.`;
    if (ours && !hide) {
      const cards = s.taken.filter((t) => G.team(t.w) === 0).reduce((a, t) => a + worth(t), 0);
      const said = s.points[0] - cards;
      about = `${trumps} ${cards} points in cards${said > 0 ? `, ${said} announced` : ''}: ${s.points[0]} of 66.${s.pending[0] ? ` Your ${s.pending[0]} counts once you win a trick.` : ''}`;
    } else if (hide) about = `${trumps} You chose to count for yourself, so no totals here.`;
    $('tricks-title').textContent = ours ? (s.n === 4 ? `Tricks you and ${names()[2]} won` : 'Tricks you won') : 'Tricks in this deal';
    $('tricks-close').textContent = ours ? 'Back to game' : 'Back to result';
    $('tricks-declare').hidden = !(ours && can66());
    $('tricks-trump').textContent = about;
    const rows = s.taken.map((t, i) => ({ t, title: `${i + 1}. ${esc(names()[t.w])} won`, note: hide ? '' : `${worth(t)} points` }))
      .filter(({ t }) => !ours || G.team(t.w) === 0);
    // A marriage can end the deal before its trick is finished.
    if (s.trick.length && !ours) {
      rows.push({ t: { w: null, cards: s.trick.map((x) => x.c), players: s.trick.map((x) => x.p) }, title: `${rows.length + 1}. Not finished`, note: 'A marriage ended the deal' });
    }
    $('tricks-list').className = `scroll n${s.n}`;
    $('tricks-list').innerHTML = rows.map(({ t, title, note }) =>
      `<section><h3>${title} <small>${note}</small></h3><div class="trick">${trickCards(t)}</div></section>`).join('');
    $('tricks').showModal();
    $('tricks-list').scrollTop = 0;
  }
  $('tricks-btn').addEventListener('click', () => showTricks(false));
  $('mine').addEventListener('click', () => showTricks(true));
  $('tricks-declare').addEventListener('click', () => {
    $('tricks').close();
    if (can66()) askDeclare();
  });
  $('tricks-close').addEventListener('click', () => $('tricks').close());

  function showFirstTrick() {
    const t = firstLost(s);
    if (!t) return;
    $('first-title').textContent = `First trick won by ${sides()[1]}`;
    $('first-cards').innerHTML = trickCards(t);
    $('first').showModal();
  }
  $('peek').addEventListener('click', showFirstTrick);
  $('first-close').addEventListener('click', () => $('first').close());

  function bubble(p, text, quiet) {
    const m = measure();
    let [x, y] = seat(p, m);
    if (p === 0) {
      y = m.over + 8;
      // Above your buttons when there are some, e.g. a long row of announcements.
      if ($('buttons').children.length) y = Math.min(y, $('actions').getBoundingClientRect().top - 40);
    } else if (match.n === 2) y += 34;
    else if (p === 2) y = m.top + m.ch * m.far * 0.5; // over the hand, clear of the side players' remarks
    else { y += m.cw * 0.95; x += (p === 1 ? 1 : -1) * Math.min(70, m.W * 0.12); }
    if (speaker === p) hush(); // an announcement replaces this player's own remark
    const el = document.createElement('div');
    el.className = 'say';
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    $('plates').append(el);
    setTimeout(() => el.remove(), 1750);
    if (!quiet) sound('say', { pan: sideOf(p) * 0.6 });
  }
  // ---- table talk ----
  // One remark at a time, over the speaker's hidden cards, so it never covers the trick.
  const GAP = { lively: 5000, some: 16000 }; // quiet time after a remark, in ms
  const say = document.createElement('p');
  say.id = 'talk';
  say.setAttribute('role', 'status');
  $('plates').append(say);
  let quietUntil = 0;
  let speaker = -1; // who the remark on show belongs to
  let talkTimer = 0;
  let slowTimer = 0;
  const mood = () => (opts.talk === 'some' ? 0.55 : 1);
  const named = { suit: suitName, rank: rankName, player: (p) => names()[p], contract: (t) => LABEL[t] };
  function hush() {
    clearTimeout(talkTimer);
    clearTimeout(slowTimer);
    say.className = '';
    speaker = -1;
  }
  // Online, the seats held by people do not talk, and Poldi's level is that of the seat to your left.
  function whoTalks() {
    const at = (p) => net.info.seats[(p + (net.seat || 0)) % net.info.n];
    Talk.people(net && net.info ? [1, 2, 3].filter((p) => p < net.info.n && at(p).human) : []);
    Talk.table({ real: !net, level: (p) => opts[SEATS[p]] });
    return net && net.info ? at(1).level : opts.poldi;
  }
  function chat(get, delay = 0) {
    if (lesson || watching() || opts.talk === 'off' || performance.now() < quietUntil) return;
    whoTalks();
    const it = get();
    if (!it) return;
    const length = (t) => 1500 + t.length * 50;
    const ends = delay + length(it.text) + (it.reply ? 300 + length(it.reply.text) : 0);
    quietUntil = performance.now() + ends + GAP[opts.talk];
    clearTimeout(talkTimer);
    const speak = ({ p, text }, then) => {
      const m = measure();
      const [x, y] = seat(p, m);
      const side = match.n === 4 && p !== 2;
      const called = (s.marriages || []).some((q) => q.p === p);
      say.textContent = text;
      speaker = p;
      say.className = `on${side ? (p === 1 ? ' west' : ' east') : ''}`;
      say.style.left = side ? (p === 1 ? `${m.edge + 8}px` : 'auto') : `${x}px`;
      say.style.right = side && p === 3 ? `${m.edge + 8}px` : 'auto';
      say.style.top = `${side ? y - (called ? 46 : 20) : m.top + m.ch * m.far * 0.5}px`;
      say.style.maxWidth = '';
      const face = Faces.box(p);
      if (face && side) say.style.top = `${Math.min(y - (called ? 46 : 20), face.y - face.d / 2 - 6)}px`;
      else if (face) { // to the right of the face, over the hidden cards
        const left = face.x + face.d / 2 + 11;
        say.className = 'on face-on';
        say.style.left = `${left}px`;
        say.style.maxWidth = `${Math.min(330, m.W - left - 10)}px`;
      }
      talkTimer = setTimeout(() => { say.className = ''; speaker = -1; if (then) talkTimer = setTimeout(then, 300); }, length(text));
    };
    talkTimer = setTimeout(() => speak(it, it.reply && (() => speak(it.reply))), delay);
  }

  const SAY = {
    trump: (e) => `${suitName(e.suit)} are trumps`, pass: () => 'Pass', normal: () => 'Normal game',
    bettler: () => 'Bettler!', schnapser: () => 'Schnapser!', gang: () => 'Gang!', bauern: () => 'Bauernschnapser!',
    zusammen: () => 'Schnapser zusammen!', propose: () => 'Schnapser zusammen?', agree: () => 'Yes, together!', refuse: () => 'No',
    asBettler: () => 'As-Bettler!', zehner: () => 'Zehner-Gang!', kontraSchnapser: () => 'Kontra-Schnapser!',
    farben: () => 'Farben-Gang! (shows five of a suit)', kontraBauern: () => 'Kontra-Bauernschnapser!', herren: () => 'Herren-Schnapser! (shows all five trumps)',
    kontra: () => 'Kontra!', rekontra: () => 'Rekontra!', subkontra: () => 'Subkontra!', exchange: (e) => (e.c >= 0 ? `Swaps the ${rankName(0)} for the ${rankName(G.rank(e.c))} of ${suitName(G.suit(e.c))}` : `Swaps the trump ${rankName(0)}`), close: () => 'Closed!',
    marriage: (e) => (e.worth === 40 ? 'Forty!' : 'Twenty!'),
  };

  // ---- dealing and turns ----

  // given: online, the deal as the server sent it (turned round and filled in).
  async function newDeal(given) {
    Motion.ready();
    const me = ++run;
    if (release) release();
    hush();
    Moments.clear();
    quietUntil = 0;
    cards.forEach((el) => el.classList.remove('won'));
    choice = null;
    closing = false;
    fresh = null;
    reveal.clear();
    if (given) s = given;
    else {
      s = G.deal(match.n, match.dealer);
      s.manual = opts.count === 'own';
      s.rules = { ...opts.rules };
    }
    match.s = s;
    match.scored = false;
    match.order = null;
    match.word = null;
    drag = null;
    save();
    waiting = false;
    ask('');
    // Everything starts in one pile, then goes out in the order it is dealt.
    const order = [];
    const first = s.hands.map((h) => h.slice(0, 3));
    const rest = s.hands.map((h) => h.slice(3));
    for (const part of [first, rest]) {
      for (let i = 0; i < s.n; i++) order.push(...part[(s.forehand + i) % s.n]);
      if (part === first && s.trumpCard !== null) order.push(s.trumpCard);
    }
    const under = s.talon.filter((c) => !order.includes(c));
    const pile = { ...s, phase: 'trump', hands: s.hands.map(() => []), trumpCard: null, talon: under.concat(order.slice().reverse()), closed: false };
    const deckView = { ...pile, n: 4 }; // the pile sits in the middle
    last = places(deckView);
    render(deckView, { still: true });
    renderBar(s);
    void $('table').offsetWidth;
    await wait(250);
    // One real shuffle, timed to its recording: two packets, riffled into each other, then bent up in a
    // bridge and let fall together. On Fast the bridge is left out; the rest keeps the recording's time.
    const { cw, ch } = measure();
    const real = (ms) => ms / pace();
    const pack = deckView.talon;
    const half = (c, k, x, y, rot) => { const left = k % 2; return { ...last0[c], x: last0[c].x + (left ? -x : x), y: last0[c].y - y, rot: left ? -rot : rot }; };
    const last0 = last;
    const heap = (x, y, rot) => Object.fromEntries(pack.map((c, k) => [c, half(c, k, x, y, rot)]));
    const stagger = (ms) => Object.fromEntries(pack.map((c, k) => [c, real(k * ms)]));
    sound('flick');
    render(deckView, { put: heap(cw * 0.56, 0, 7), move: real(190) });
    await wait(real(210));
    if (me !== run) return;
    sound('riffle');
    const quick = opts.speed === 'fast';
    render(deckView, { put: quick ? {} : heap(cw * 0.2, 0, 4), delays: stagger(22), move: real(170) });
    await wait(real(quick ? 620 : 610));
    if (me !== run) return;
    if (!quick) {
      render(deckView, { put: heap(cw * 0.13, ch * 0.13, 9), move: real(150) });
      await wait(real(110));
      if (me !== run) return;
      sound('bridge');
      await wait(real(120));
      if (me !== run) return;
      render(deckView, { delays: stagger(14), move: real(190) });
      await wait(real(470));
    }
    if (me !== run) return;
    const delays = {};
    order.forEach((c, i) => { delays[c] = i * 95; });
    render(s, { delays });
    dealt(order, 95);
    await wait(order.length * 95 + 500);
    if (me !== run) return;
    chat(() => Talk.start(match, G.TARGET[match.n], mood()));
    if (net) return; // the server's next message carries on
    turns(me);
  }

  // One small sound for every card dealt, from the side it goes to.
  function dealt(list, gap) {
    list.forEach((c, i) => sound('flick', { at: (i * gap + 40) / 1000 * pace(), pan: side(last[c].x), gain: 0.75, far: !s.hands[0].includes(c) }));
  }

  async function turns(me) {
    while (me === run) {
      if (s.phase === 'over') return endDeal(me);
      if (s.phase === 'settle') {
        const won = showWinner();
        chat(() => Talk.trick(s, named, mood(), opts.poldi, capBefore), 350);
        await hold(opts.hold === 'tap' ? 0 : acting ? 4000 : 2600);
        won.classList.remove('won');
        if (me !== run) return undefined;
        ask('');
        await settleTrick(me);
        continue;
      }
      if (s.turn === 0) {
        waiting = true;
        render();
        askYou();
        yourTurn(me);
        return undefined; // tapping carries on from here
      }
      render();
      ask('');
      await wait(60);
      if (me !== run) return undefined;
      if (G.legalMoves(s).length > 1 && Math.random() < 0.6) Faces.mood(s.turn, 'think');
      const level = opts[SEATS[s.turn]];
      const began = performance.now();
      const move = lesson ? scripted() : AI.choose(s, level);
      await wait(Math.max(0, thinking() - (performance.now() - began) / pace()));
      if (me !== run) return undefined;
      await perform(move, me);
    }
    return undefined;
  }

  // Your turn has begun: a remark if you take long, and your very last card can go by itself (not
  // while you could still declare 66).
  function yourTurn(me) {
    clearTimeout(slowTimer);
    slowTimer = setTimeout(() => { if (me === run && waiting && !document.hidden && !document.querySelector('dialog[open]')) chat(() => Talk.slow(match.n)); }, 28000);
    const lone = () => me === run && waiting && s.phase === 'play' && s.hands[0].length === 1;
    if (opts.last !== 'auto' || lesson || !lone() || G.legalMoves(s).some((m) => m.t === 'declare')) return;
    setTimeout(() => { if (lone() && !drag) act({ t: 'play', c: s.hands[0][0] }); }, 700 * pace());
  }

  // How long a player seems to think, in ms: no time over a forced card, longer over a close choice.
  function thinking() {
    if (s.phase !== 'play') return 700;
    if (G.legalMoves(s).length === 1) return 350;
    const gap = AI.margin();
    const base = gap === null ? 450 + Math.random() * 700 : 550 + 950 * Math.max(0, 1 - gap / 0.7);
    return base * (0.85 + Math.random() * 0.3);
  }

  // Leaves a finished trick on the table. A tap moves on early; with ms 0, only a tap does.
  let release = null;
  function hold(ms) {
    return new Promise((r) => {
      let timer = 0;
      release = () => {
        clearTimeout(timer);
        release = null;
        r();
      };
      if (ms) timer = setTimeout(release, ms * pace());
    });
  }
  document.addEventListener('click', (e) => {
    if (release && !justDragged && !e.target.closest('dialog, #bar, #peek, #mine, #react-btn, #reacts')) release();
  });

  // Ring the winning card and say whose it is, and whether a trump did it.
  let acting = false; // the winning card is a picture that moves: the trick stays a little longer
  function showWinner() {
    const w = G.best(s.trick, s.trump, G.tenHigh(s));
    const trumped = G.suit(w.c) === s.trump && G.suit(s.trick[0].c) !== s.trump;
    cards[w.c].classList.add('won');
    acting = Motion.won(w.c);
    const worth = s.trick.reduce((a, t) => a + G.points(t.c), 0);
    const by = s.contract.by;
    // In a Bettler every trick the others take is one more the Bettler did not have to: they grumble, the Bettler's side smiles.
    if (G.CONTRACTS[s.contract.type].beggar) { if (w.p !== by) feel(G.team(by), 'happy', 'grumble'); }
    else if (s.contract.type !== 'normal' && !G.ownTrick(s, w.p)) feel(1 - G.team(by), 'happy', 'grumble'); // the announcement is broken
    else if (worth >= 10) feel(G.team(w.p), trumped || worth >= 14 ? 'happy' : null, 'grumble');
    // An ace or a ten trumped takes whoever played it by surprise.
    if (trumped) s.trick.forEach((t) => { if (G.team(t.p) !== G.team(w.p) && G.suit(t.c) !== s.trump && [G.ACE, G.TEN].includes(G.rank(t.c))) Faces.mood(t.p, 'surprise'); });
    // A card that already led is lifted and slapped down once more; one that has just landed has done it.
    if (s.trick[s.trick.length - 1].c !== w.c && showy()) {
      const a = last[w.c];
      cards[w.c].firstChild.animate([{ scale: 1, easing: 'ease-out' }, { scale: 1.13, offset: 0.55, easing: 'ease-in' }, { scale: 0.97, offset: 0.85 }, { scale: 1 }], { duration: 300 * pace() });
      sound('land', { at: 0.25 * pace(), pan: side(a.x), gain: 0.8 });
      setTimeout(() => Moments.thump(a.x, a.y, measure().cw * a.size, 0.45), 250 * pace());
    }
    if (isYou(w.p) || (s.n === 4 && w.p === 2 && !watching())) buzz(18);
    // With four, say who leads next, unless this trick ends the deal.
    const t = G.team(w.p);
    const goesOn = s.n === 4 && s.contract.type === 'normal' && s.hands[w.p].length && (s.manual || s.points[t] + s.pending[t] + worth < 66);
    const next = goesOn ? ` and ${isYou(w.p) ? 'lead' : 'leads'} next` : '';
    ask(`${names()[w.p]} ${isYou(w.p) ? 'take' : 'takes'} the trick${trumped ? ` with a trump (${suitName(s.trump).toLowerCase()})` : ''}${next}`,
      opts.hold === 'tap' ? [{ label: 'Continue', main: true, run: () => {} }] : []);
    return cards[w.c];
  }

  let capBefore = null; // what everyone knew about each hand when the trick began
  // given: online, { next, said }: the deal after the move and what was said, from the server.
  async function perform(move, me, given) {
    const before = G.clone(s);
    if (!before.trick.length) capBefore = before.cap;
    cards.forEach((el) => el.classList.remove('hint'));
    const said = given ? given.said : G.apply(s, move);
    if (given) { s = given.next; match.s = s; }
    if (move.t === 'exchange' && before.turn === 0) fresh = before.trumpCard;
    if (move.t === 'exchange' && before.turn === 0 && match.order) { // the new trump takes the jack's place
      match.order = match.order.map((c) => (c === s.trumpCard ? before.trumpCard : c));
    }
    save();
    const married = said.find((e) => e.say === 'marriage');
    if (married && move.t === 'play') {
      const c = move.c;
      reveal.add(G.suit(c) * 5 + (G.rank(c) === G.K ? G.Q : G.K));
    }
    // Someone else swaps the trump jack: first the jack is laid beside the trump, then the trump goes
    // into their hand face up and stays so a moment, so there is time to see which card they took.
    const swapped = move.t === 'exchange' && !isYou(before.turn) ? before.trumpCard : -1;
    if (swapped >= 0) {
      const m = measure(), t = places(before)[swapped], jack = before.trump * 5 + G.J;
      const x = t.x + (m.ch * 0.5 + m.cw * 0.62) * t.size, out = last[jack].x;
      render(before, { put: { [jack]: { x, y: t.y, rot: -5, size: t.size, up: true, z: 30 } } });
      Sound.card({ from: side(out), to: side(x), hits: 0.44 * pace(), force: 0.3, far: true });
      said.forEach((e) => bubble(e.p, SAY[e.say]({ ...e, c: swapped })));
      await wait(1100);
      if (me !== run) return;
      reveal.add(swapped);
    }
    const delays = {};
    if (move.t === 'trump') {
      // The last two cards each go round.
      let i = 0;
      for (let k = 0; k < 4; k++) {
        const p = (s.forehand + k) % 4;
        s.hands[p].filter((c) => !before.hands[p].includes(c)).forEach((c) => { delays[c] = i++ * 90; });
      }
      if (move.suit === 'turn') reveal.add(s.trumpCard);
    } else if (move.t === 'exchange') sound('gather', { pan: side(last[before.trumpCard].x) });
    const pair = married && move.t === 'play' && showy() ? marriagePair(move.c) : null;
    const from = move.t === 'play' ? last[move.c] : null;
    const force = move.t === 'play' ? weight(before, move.c) : 0;
    render(s, { delays, put: pair ? pair.put : {}, force: force && showy() ? { [move.c]: force } : {} });
    react(before, move, married);
    if (move.t === 'play') {
      Motion.played(move.c);
      landing(me, move.c, from, pair ? 0.3 : force, before.turn);
    } else if (move.t === 'trump') dealt(Object.keys(delays).map(Number), 90);
    else if (move.t === 'close') {
      const top = last[s.talon[s.talon.length - 1]];
      sound('shut', { pan: side(top.x) });
      buzz(25);
      if (showy()) setTimeout(() => { if (me === run) Moments.shut(top.x, top.y, measure().cw * top.size); }, 130);
    }
    const quietPass = move.t === 'pass' && before.phase === 'kontra';
    if (swapped < 0) said.forEach((e) => bubble(e.p, SAY[e.say](e), ['marriage', 'close'].includes(e.say)));
    if (married) sound(married.worth === 40 ? 'forty' : 'twenty', { at: pair ? 0.3 * pace() : 0.05 });
    if (s.phase !== 'over') chat(() => Talk.moved(before, s, move, named, mood()), said.length ? 1800 : 100);
    // A card led: the leader's partner smiles or frowns at it, and may say so (see Talk.led).
    if (move.t === 'play' && !before.trick.length && opts.talk !== 'off' && !lesson && !watching()) {
      whoTalks();
      const r = Talk.led(before, s, move, named, mood());
      if (r && r.face) setTimeout(() => { if (me === run) Faces.mood(r.face.p, r.face.mood); }, 350);
      if (r && r.line) chat(() => r.line, 650);
    }
    if (pair) {
      const ms = net ? 1300 : 1900;
      buzz([20, 70, 20]);
      Moments.marriage(pair.x, pair.y, pair.cw, married.worth, ms * pace());
      await wait(ms);
      if (me !== run) return;
      render(); // one stays on the table, the other goes back to its hand
      await wait(380);
      return;
    }
    await wait(move.t === 'trump' ? 1500 : swapped >= 0 ? 1700 : said.length ? 950 : quietPass ? 60 : 430);
    if (swapped >= 0) reveal.delete(swapped); // the trump they took turns over in their hand
    if (me !== run) return;
    if (move.t === 'trump' && reveal.size) {
      reveal.clear();
      render();
    }
    if (swapped >= 0) {
      render();
      await wait(300);
    }
  }

  // How hard a card comes down: harder for an ace or ten, for one that beats the trick, most with a trump.
  function weight(v, c) {
    let f = 0.35 + (G.rank(c) >= G.K + 1 ? 0.12 : 0);
    if (v.trick.length && G.best(v.trick.concat({ p: v.turn, c }), v.trump, G.tenHigh(v)).c === c) {
      f += 0.22 + (G.suit(c) === v.trump && G.suit(v.trick[0].c) !== v.trump ? 0.3 : 0);
    }
    return Math.min(1, f);
  }
  // The sound of a card going to the table, and what happens when it gets there.
  function landing(me, c, from, force, p) {
    const to = last[c];
    const far = !isYou(p);
    if (from && Math.hypot(from.x - to.x, from.y - to.y) < measure().cw * 0.7) return; // it was put down before
    const ms = (calm.matches ? 60 : 440 * LANDS) * pace();
    const hard = force > 0.65;
    Sound.card({ from: side(from ? from.x : to.x), to: side(to.x), hits: ms / 1000, force, far });
    setTimeout(() => {
      if (me !== run) return;
      if (showy()) Moments.thump(to.x, to.y, measure().cw * to.size, force);
      if (hard) buzz(24);
      else if (isYou(p)) buzz(8);
    }, ms);
  }
  // King and queen meet in the middle.
  function marriagePair(c) {
    const m = measure();
    const mate = G.suit(c) * 5 + (G.rank(c) === G.K ? G.Q : G.K);
    const size = m.trick;
    const [k, q] = G.rank(c) === G.K ? [c, mate] : [mate, c];
    const dx = m.cw * size * 0.53;
    const spot = (x, rot, z) => ({ x, y: m.cy, rot, size, up: true, z });
    return { x: m.cx, y: m.cy, cw: m.cw * size, put: { [k]: spot(m.cx - dx, 3, 250), [q]: spot(m.cx + dx, -3, 251) } };
  }

  async function settleTrick(me, next) {
    Motion.stop();
    const before = G.clone(s);
    if (next) { s = next; match.s = s; } else G.apply(s, { t: 'settle' });
    save();
    reveal.clear();
    // The winner pulls the trick together before taking it away.
    const won = G.best(before.trick, before.trump, G.tenHigh(before)).c;
    const to = last[won];
    const put = {};
    before.trick.forEach(({ c }, i) => { put[c] = { ...to, x: to.x + i * 2, y: to.y + i * 2, rot: to.rot + i * 3 - 4, z: c === won ? 110 : 100 + i }; });
    sound('gather', { pan: side(to.x), at: 0.05 });
    render(before, { put, move: 260 });
    $('plates').querySelectorAll('.led').forEach((el) => el.remove());
    await wait(300);
    if (me !== run) return;
    const drawn = s.n === 2 ? [s.turn, 1 - s.turn].map((p) => s.hands[p].find((c) => !before.hands[p].includes(c))) : [];
    const off = () => {
      const a = last[won];
      sound('sweep', { pan: [side(to.x), side(a.x)] });
      sound('land', { at: 0.36 * pace(), pan: side(a.x), gain: 0.4, far: true });
    };
    if (drawn[0] === undefined) {
      render();
      off();
      await wait(480);
      heart();
      return;
    }
    // Show the trick going away first, then the winner's draw, then the loser's.
    const view = G.clone(s);
    view.talon = before.talon;
    view.hands = before.hands;
    render(view);
    off();
    await wait(430);
    for (let i = 0; i < 2; i++) {
      if (me !== run) return;
      const p = i === 0 ? s.turn : 1 - s.turn;
      if (p === 0) fresh = drawn[i];
      view.hands = view.hands.map((h, q) => (q === p ? h.concat(drawn[i]) : h));
      view.talon = view.talon.filter((c) => c !== drawn[i]);
      render(view);
      sound('flick', { pan: side(last[drawn[i]].x), far: p !== 0 });
      await wait(380);
    }
    await wait(160);
    heart();
  }

  // ---- asking you ----

  function ask(text, buttons = []) {
    $('prompt').textContent = text;
    $('buttons').replaceChildren(...buttons.map(({ label, small, move, main, pip, run: go }) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `${main ? 'main' : ''} ${pip !== undefined && pip % 2 === 0 ? 'r' : ''}`;
      b.innerHTML = `${pip !== undefined ? Art.pip(pip, german() ? 26 : 22, opts.deck) : ''}<span>${label}${small ? ` <small>${small}</small>` : ''}</span>`;
      b.addEventListener('click', () => (go ? go() : act(move)));
      return b;
    }));
    $('actions').style.top = `${H(measure())}px`;
  }

  function askYou() {
    if (lesson) { teach(); return; }
    const moves = G.legalMoves(s);
    const has = (t) => moves.some((m) => m.t === t);
    // Who will lead the first trick, as things stand (said unless the announcer leads it anyway).
    const lead = (p = G.firstLead(s)) => (isYou(p) ? 'You lead. ' : `${names()[p]} leads. `);
    const leadIf = () => (G.firstLead(s) === s.contract.by ? '' : lead());
    if (s.phase === 'trump') {
      ask('Choose trumps. You lead.', moves.map((m) => (m.suit === 'turn'
        ? { label: 'Turn one up', move: m } : { label: suitName(m.suit), pip: m.suit, move: m })));
    } else if (s.phase === 'bid') {
      const first = s.contract.type === 'normal' && s.forehand === 0 && !s.passed.length;
      ask(s.contract.type === 'normal' ? `${lead()}Announce anything?` : `${names()[s.contract.by]}: ${LABEL[s.contract.type]}. ${leadIf()}Go higher?`, moves.map((m) => (m.t === 'pass'
        ? { label: first ? 'Normal game' : 'Pass', move: m, main: true }
        : { label: G.CONTRACTS[m.type].ask ? `${LABEL[m.type]}?` : LABEL[m.type], small: G.CONTRACTS[m.type].ask ? `${G.CONTRACTS[m.type].value}, asks ${names()[2]}` : String(G.CONTRACTS[m.type].value), move: m })));
    } else if (s.phase === 'ask') {
      // Your partner asks to play it together: three tricks with 66 between you, none for the others.
      ask(`${names()[s.asking.by]} asks: ${LABEL[s.asking.type]}? Together you take the first three tricks with 66, and they take none.`, [
        { label: 'Yes, together', move: { t: 'agree' }, main: true },
        { label: 'No', move: { t: 'refuse' } }]);
    } else if (s.phase === 'kontra') {
      const what = s.contract.type === 'normal' ? 'a normal game' : LABEL[s.contract.type];
      const word = { 1: 'Kontra', 2: 'Rekontra', 4: 'Subkontra' }[s.mult];
      ask(s.mult === 1 ? `${names()[s.contract.by]} ${s.contract.by ? 'plays' : 'play'} ${what}. ${leadIf()}Double it?`
        : `They said ${s.mult === 2 ? 'Kontra' : 'Rekontra'}. Answer?`, [
        { label: s.mult === 1 ? 'No' : 'Leave it', move: { t: 'pass' }, main: true },
        { label: word, small: `×${s.mult * 2}`, move: { t: 'kontra' } }]);
    } else {
      // Declaring 66 is done from Your tricks, where you can count them first.
      ask(s.trick.length ? 'Your turn' : has('exchange') ? `Your lead. Tap the trump to swap your ${rankName(0)}, or the pile to close it.`
        : has('close') ? 'Your lead. Tap the pile to close it.' : 'Your lead', []);
    }
  }

  async function act(move) {
    if (!waiting) return;
    clearTimeout(slowTimer);
    if (net) {
      // The server checks the move and sends it back to everyone, this table included.
      waiting = false;
      choice = null;
      closing = false;
      if (move.t === 'play') fresh = null;
      ask('');
      render();
      net.send({ t: 'move', seq: netSeq, m: move });
      return;
    }
    if (lesson && !allowed(move)) { notYet(); return; }
    if (lesson && !lesson.def.steps[lesson.step].free) lesson.step++;
    waiting = false;
    choice = null;
    closing = false;
    if (move.t === 'play') fresh = null;
    ask('');
    const me = run;
    await perform(move, me);
    if (me === run) turns(me);
  }

  function tapCard(c) {
    if (justDragged || !waiting || s.phase !== 'play') return;
    if (s.talon.includes(c)) {
      if (closing) undo();
      else if (canSwap() && c === s.trumpCard) act({ t: 'exchange' });
      else if (canShut()) askClose();
    } else if (!s.hands[0].includes(c)) return;
    else if (c === choice) undo();
    else if (G.legalCards(s, 0).includes(c)) playCard(c);
    else refuse(c);
  }

  // A king or queen led with its partner in hand is put down first, then you say which it is.
  function playCard(c) {
    if (lesson && !allowed({ t: 'play', c })) { notYet(); return; }
    if (G.marriageMate(s, 0, c) === null) {
      act({ t: 'play', c });
      return;
    }
    const worth = G.suit(c) === s.trump ? 40 : 20;
    const tricks = s.tricks[0] + (s.n === 4 ? s.tricks[2] : 0);
    choice = c;
    closing = false;
    const from = last[c];
    render();
    landing(run, c, from, 0.3, 0);
    ask(`${suitName(G.suit(c))} marriage?`, [
      { label: `Announce ${worth}`, move: { t: 'play', c }, main: true },
      ...(s.manual && tricks && s.contract.type === 'normal' ? [{ label: `${worth} and 66`, move: { t: 'play', c, declare: true } }] : []),
      { label: `Just the ${rankName(G.rank(c))}`, move: { t: 'play', c, quiet: true } },
      { label: 'Undo', run: undo }]);
  }
  function undo() {
    choice = null;
    closing = false;
    render();
    askYou();
  }
  // Closing is done by turning the trump over onto the pile, then confirmed.
  function askClose() {
    if (lesson && !allowed({ t: 'close' })) { notYet(); return; }
    choice = null;
    closing = true;
    sound('flick', { pan: side(last[s.trumpCard].x) });
    render();
    ask('Close the pile? Nobody draws any more.', [
      { label: 'Close it', move: { t: 'close' }, main: true }, { label: 'Undo', run: undo }]);
  }
  function askDeclare() {
    choice = null;
    closing = false;
    render();
    const lose = s.closed ? (s.closer === 1 ? s.closeValue : s.closeBlank ? 3 : 2) : s.tricks[1] + (s.n === 4 ? s.tricks[3] : 0) ? 2 : 3;
    ask(`Do you have 66? If not, ${sides()[1]} ${s.n === 4 ? 'score' : 'scores'} ${lose * s.mult}.`, [
      { label: 'Declare 66', move: { t: 'declare' }, main: true }, { label: 'Undo', run: undo }]);
  }

  // Say why a card can't be played.
  function refuse(c) {
    const led = G.suit(s.trick[0].c);
    const follows = s.hands[0].some((x) => G.suit(x) === led);
    $('prompt').textContent = !follows ? 'You must play a trump'
      : G.suit(c) === led ? 'You must beat the card if you can' : `You must follow ${suitName(led).toLowerCase()}`;
    cards[c].classList.remove('nudge');
    void cards[c].offsetWidth;
    cards[c].classList.add('nudge');
  }

  // ---- lessons ----

  const learnt = () => load(LEARNT) || [];
  function showLearn() {
    const seen = learnt();
    $('lessons').innerHTML = LESSONS.map((l, i) =>
      `<button type="button" data-i="${i}"><span><b>${i + 1}. ${l.title}</b>${l.about}</span>${seen.includes(l.id) ? '<em>Done</em>' : ''}</button>`).join('');
    $('learn').showModal();
  }
  function startLesson(i) {
    if (net) leaveOnline();
    ['learn', 'menu', 'result'].forEach((d) => $(d).close());
    const old = lesson ? lesson.old : match;
    const def = LESSONS[i];
    lesson = { i, def, step: 0, replies: def.replies.slice(), old };
    s = def.build();
    match = { n: s.n, score: [0, 0], dealer: s.dealer, scored: false, s, order: null };
    toTable();
    coach(def.about + '.', []);
    turns(++run);
  }
  // Puts the deal in s on the table at once, without dealing it out.
  function toTable() {
    run++;
    if (release) release();
    hush();
    cards.forEach((el) => el.classList.remove('won', 'hint'));
    choice = null;
    closing = false;
    fresh = null;
    drag = null;
    waiting = false;
    reveal.clear();
    ask('');
    last = places(s);
    render(s, { still: true });
  }
  // Back to the match that was going on, if any.
  function leaveLesson() {
    if (!lesson) return;
    match = lesson.old;
    lesson = null;
    $('coach').hidden = true;
    s = match && match.s;
    if (s) {
      toTable();
      if (!match.scored) turns(++run);
      return;
    }
    run++;
    if (release) release();
    waiting = false;
    ask('');
    $('plates').querySelectorAll('.plate, .led').forEach((el) => el.remove());
    $('peek').hidden = true;
    $('mine').hidden = true;
    $('left').hidden = true;
    $('bar').hidden = true;
    cards.forEach((el) => { el.classList.remove('hint'); el.style.transform = 'translate(-300px, -300px)'; });
  }
  // What the others play in a lesson.
  function scripted() {
    if (s.phase !== 'play') return { t: 'pass' };
    const c = lesson.replies[0];
    if (!G.legalCards(s, s.turn).includes(c)) return { t: 'play', c: AI.quickCard(s), quiet: true };
    lesson.replies.shift();
    return { t: 'play', c, quiet: true };
  }
  function allowed(move) {
    const step = lesson.def.steps[lesson.step];
    if (!step) return false;
    if (step.free) return true;
    const w = step.want;
    return !!w && w.t === move.t && (w.c === undefined || [].concat(w.c).includes(move.c))
      && (w.suit === undefined || w.suit === move.suit) && !(w.announce && move.quiet);
  }
  function notYet() {
    undo();
    const box = $('coach');
    box.classList.remove('nudge');
    void box.offsetWidth;
    box.classList.add('nudge');
  }
  function coach(text, buttons) {
    $('coach').hidden = false;
    $('coach-title').textContent = `${lesson.i + 1}. ${lesson.def.title}`;
    $('coach-text').innerHTML = text.replace(/\{(\w+)(?::(\d+))?\}/g, (_, k, x) => (k === 'pts' ? s.points[0]
      : k === 'c' ? `${rankName(G.rank(+x))} of ${suitName(G.suit(+x)).toLowerCase()}` : k === 'r' ? rankName(+x) : suitName(+x).toLowerCase()));
    $('coach-buttons').replaceChildren(...buttons.map(([label, go, main]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.className = main ? 'main' : '';
      b.addEventListener('click', go);
      return b;
    }));
  }
  function teach() {
    const step = lesson.def.steps[lesson.step];
    ask('');
    if (!step) { endLesson(); return; }
    const glow = step.point === 'pile' ? s.talon.slice(-1) : step.point || (step.want && step.want.c !== undefined ? [].concat(step.want.c) : []);
    cards.forEach((el, c) => el.classList.toggle('hint', glow.includes(c)));
    coach(step.text, step.want || step.free ? [] : [['Next', () => { lesson.step++; teach(); }, true]]);
    if (step.want && step.want.t !== 'play' && s.phase !== 'play') {
      ask('', G.legalMoves(s).map((m) => (m.t === 'trump'
        ? (m.suit === 'turn' ? { label: 'Turn one up', move: m } : { label: suitName(m.suit), pip: m.suit, move: m })
        : m.t === 'pass' ? { label: 'Normal game', move: m, main: true } : { label: LABEL[m.type], small: String(G.CONTRACTS[m.type].value), move: m })));
    }
  }
  function endLesson() {
    waiting = false;
    const { i, def } = lesson;
    if (!learnt().includes(def.id)) store(LEARNT, learnt().concat(def.id));
    const next = LESSONS[i + 1];
    coach(def.done, [['All lessons', quitLesson], next ? [`Next: ${next.title}`, () => startLesson(i + 1), true] : ['Play a match', () => { leaveLesson(); showMenu(); }, true]]);
  }
  function quitLesson() {
    leaveLesson();
    showMenu();
    showLearn();
  }
  $('learn-btn').addEventListener('click', showLearn);
  $('learn-close').addEventListener('click', () => $('learn').close());
  $('lessons').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (net && !b.dataset.sure) { b.dataset.sure = '1'; b.querySelector('b').textContent = 'Tap again to leave the online table'; return; }
    startLesson(Number(b.dataset.i));
  });
  $('coach-quit').addEventListener('click', quitLesson);

  // ---- your record ----
  // A rating on the Elo scale, updated after every deal. The computer levels were measured by
  // playing them against each other: Hard wins 64% of deals against Medium, Medium 61% against Easy.
  const RECORD = 'schnapsen.record.v1';
  const STRENGTH = { easy: 1000, medium: 1080, hard: 1180 };
  const START = 1000;
  const blank = () => ({ rating: START, best: START, deals: 0, won: 0, trail: [START], groups: {}, matches: [] });
  const record = () => Object.assign(blank(), load(RECORD));
  const chanceOf = (a, b) => 1 / (1 + 10 ** ((b - a) / 400)); // how often a beats b
  // Who you were up against in this deal, as a group of the record.
  function lineUp(n) {
    const key = n === 2 ? `2:${opts.poldi}` : `4:${opts.poldi}:${opts.ferdl}:${opts.resi}`;
    const label = n === 2 ? `Poldi, ${opts.poldi}` : `Poldi ${opts.poldi}, Ferdl ${opts.ferdl}; Resi ${opts.resi}`;
    const them = n === 2 ? STRENGTH[opts.poldi] : (STRENGTH[opts.poldi] + STRENGTH[opts.ferdl]) / 2;
    return { key, label, them, mate: n === 4 ? STRENGTH[opts.resi] : null };
  }
  // Called once for every deal you finish (not in lessons). Returns the change in rating.
  function recordDeal(won, done) {
    const rec = record();
    const who = lineUp(match.n);
    const us = who.mate === null ? rec.rating : (rec.rating + who.mate) / 2;
    const k = rec.deals < 20 ? 32 : 16; // settles faster at first
    const change = Math.round(k * ((won ? 1 : 0) - chanceOf(us, who.them)));
    rec.rating += change;
    rec.best = Math.max(rec.best, rec.rating);
    rec.deals++;
    if (won) rec.won++;
    rec.trail = rec.trail.concat(rec.rating).slice(-80);
    const g = rec.groups[who.key] || (rec.groups[who.key] = { label: who.label, n: match.n, deals: 0, won: 0, matches: 0, matchesWon: 0 });
    g.deals++;
    if (won) g.won++;
    if (done) {
      const mine = match.score[0] > match.score[1];
      const count = match.schneider ? 2 : 1;
      g.matches += count;
      if (mine) g.matchesWon += count;
      rec.matches = [{ at: Date.now(), label: who.label, n: match.n, score: match.score.slice(), won: mine, rating: rec.rating, schneider: !!match.schneider }].concat(rec.matches).slice(0, 30);
    }
    store(RECORD, rec);
    return change;
  }
  // Where a rating sits among the computer levels, in words.
  function standing(r) {
    const near = Object.entries(STRENGTH).reduce((a, b) => (Math.abs(b[1] - r) < Math.abs(a[1] - r) ? b : a));
    if (r < STRENGTH.easy - 40) return 'Still learning: Easy has the edge for now.';
    if (r > STRENGTH.hard + 40) return 'Stronger than Hard. Well played!';
    if (Math.abs(near[1] - r) <= 20) return `About as strong as ${near[0][0].toUpperCase() + near[0].slice(1)}.`;
    const [lo, hi] = r < STRENGTH.medium ? ['Easy', 'Medium'] : ['Medium', 'Hard'];
    return `Between ${lo} and ${hi}.`;
  }
  function showRecord() {
    const rec = record();
    const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
    const sure = rec.deals >= 20;
    $('rec-rating').textContent = rec.rating;
    $('rec-words').textContent = rec.deals ? standing(rec.rating) + (sure ? '' : ` (A first guess: it settles after 20 deals, ${20 - rec.deals} to go.)`)
      : 'Finish a deal against the computer to get a rating.';
    // The scale: Easy, Medium and Hard marked, and you.
    const lo = Math.min(960, rec.rating - 25);
    const hi = Math.max(1220, rec.rating + 25);
    const at = (r) => `${(100 * (r - lo)) / (hi - lo)}%`;
    $('rec-scale').innerHTML = Object.entries(STRENGTH).map(([k, v]) => `<span class="lv" style="left:${at(v)}">${k[0].toUpperCase() + k.slice(1)}</span>`).join('')
      + (rec.deals ? `<span class="you" style="left:${at(rec.rating)}">You</span>` : '');
    $('rec-odds').textContent = rec.deals ? `At this rating you would win about ${Math.round(100 * chanceOf(rec.rating, STRENGTH.easy))}% of deals against Easy, ${Math.round(100 * chanceOf(rec.rating, STRENGTH.medium))}% against Medium and ${Math.round(100 * chanceOf(rec.rating, STRENGTH.hard))}% against Hard.` : '';
    // The rating over the last deals.
    const tr = rec.trail;
    const top = Math.max(...tr, STRENGTH.hard) + 10;
    const bottom = Math.min(...tr, STRENGTH.easy) - 10;
    const y = (r) => (60 * (top - r)) / (top - bottom);
    const x = (i) => (tr.length < 2 ? 0 : (300 * i) / (tr.length - 1));
    $('rec-graph').innerHTML = tr.length < 2 ? '' : `<svg viewBox="-2 -2 304 64" preserveAspectRatio="none" role="img" aria-label="Your rating over the last ${tr.length - 1} deals">${
      Object.values(STRENGTH).map((v) => `<line x1="0" x2="300" y1="${y(v)}" y2="${y(v)}"/>`).join('')
    }<polyline points="${tr.map((r, i) => `${x(i).toFixed(1)},${y(r).toFixed(1)}`).join(' ')}"/></svg>`;
    $('rec-totals').innerHTML = `<b>${rec.won}</b> of ${rec.deals} deals won (${pct(rec.won, rec.deals)}). Best rating <b>${rec.best}</b>.`;
    const groups = Object.values(rec.groups).sort((a, b) => b.deals - a.deals);
    $('rec-groups').innerHTML = groups.length ? `<thead><tr><th>Against</th><th>Matches won</th><th>Deals won</th></tr></thead><tbody>${
      groups.map((g) => `<tr><th>${g.n === 4 ? 'Four: ' : ''}${g.label}</th><td>${g.matchesWon} of ${g.matches}</td><td>${pct(g.won, g.deals)} of ${g.deals}</td></tr>`).join('')}</tbody>` : '';
    const day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    $('rec-matches').innerHTML = rec.matches.slice(0, 10).map((m) =>
      `<li><span>${day(m.at)}</span><span>${m.n === 4 ? 'Four: ' : ''}${m.label}</span><b class="${m.won ? 'w' : 'l'}">${m.won ? 'Won' : 'Lost'} ${m.score[0]}–${m.score[1]}${m.schneider ? ' ×2' : ''}</b></li>`).join('');
    $('rec-recent').hidden = !rec.matches.length;
    $('rec-clear').textContent = 'Clear record';
    $('record').showModal();
  }
  $('record-btn').addEventListener('click', showRecord);
  $('rec-close').addEventListener('click', () => $('record').close());
  $('rec-clear').addEventListener('click', (e) => {
    if (e.target.textContent === 'Clear record') { e.target.textContent = 'Tap again to clear'; return; }
    store(RECORD, blank());
    showRecord();
  });

  // ---- results ----

  async function endDeal(me) {
    const r = s.result;
    hush();
    if (net) { // scored by the server
      waiting = false;
      ask('');
      render();
      await celebrate(me);
      if (me === run) showResult();
      return;
    }
    if (!match.scored && !lesson) {
      match.score[r.winner] += r.value;
      match.dealer = (match.dealer + 1) % match.n;
      match.scored = true;
      const over = match.score[r.winner] >= G.TARGET[match.n];
      // Schneider: winning a match while the losers are still on nothing counts as two.
      match.schneider = over && !!(s.rules && s.rules.schneider) && !match.score[1 - r.winner];
      match.change = recordDeal(r.winner === 0, over);
      save();
    }
    waiting = false;
    ask('');
    render();
    if (lesson) {
      sound(r.winner === 0 ? 'won' : 'lost');
      await wait(900);
      if (me === run) endLesson();
      return;
    }
    await celebrate(me);
    if (me === run) showResult();
  }

  // The end of a deal, before its result: 66 or an announcement made, then the match if that decides it.
  // A tap moves on.
  async function celebrate(me) {
    const r = s.result;
    const ours = r.winner === 0 && !watching();
    const done = match.score[r.winner] >= G.TARGET[match.n];
    const who = sides()[r.winner];
    const wins = match.n === 4 || ours ? 'win' : 'wins';
    feel(r.winner, done || r.value >= 3 ? 'laugh' : 'happy', 'grumble'); // a big win, or the match: they laugh
    const text = ['points', 'marriage'].includes(r.reason) ? '66!' : r.reason === 'made' ? `${LABEL[s.contract.type]}!` : '';
    const score = document.querySelector(r.winner ? '#them strong' : '#us strong');
    if (score && showy()) score.animate([{ scale: 1 }, { scale: 1.6, color: '#efbd45' }, { scale: 1 }], { duration: 600, delay: 250 });
    if (text) {
      sound('knock');
      buzz(ours ? [25, 90, 25] : 15);
      if (showy()) Moments.banner(text, `${who} ${wins} ${r.value} ${r.value === 1 ? 'point' : 'points'}`, { ours });
    }
    if (!done || !text) sound(done ? (ours ? 'match' : 'matchlost') : ours ? 'won' : 'lost', { at: text ? 0.35 : 0 });
    if (!done || text) await hold(done ? 1500 : net ? 1900 : 2300);
    if (me !== run || !done) { Moments.clear(); return; }
    if (text) sound(ours ? 'match' : 'matchlost');
    if (showy()) {
      const marks = match.schneider ? 'Two Bummerl' : 'A Bummerl';
      const loser = sides()[1 - r.winner];
      Moments.banner(ours ? 'Match won!' : watching() ? 'Match over' : 'Match lost', `${marks} for ${loser === 'You' ? 'you' : loser}`, { ours, flowers: ours });
    }
    if (ours) buzz([30, 60, 30, 60, 80]);
    await hold(3000);
    Moments.clear();
  }

  function showResult() {
    const r = s.result;
    const side = sides();
    const won = r.winner === 0;
    const target = G.TARGET[match.n];
    const done = match.score[r.winner] >= target;
    const many = match.n === 4 || (won && !watching());
    const pts = `${r.value} ${r.value === 1 ? 'point' : 'points'}`;
    $('result-title').textContent = done ? `${side[r.winner]} ${many ? 'win' : 'wins'} the match!`
      : `${side[r.winner]} ${many ? 'win' : 'wins'} ${pts}`;
    const by = names()[s.contract.by];
    const what = LABEL[s.contract.type];
    const loserSide = side[1 - r.winner];
    const under = r.value / s.mult === 3 ? `${loserSide} took no trick.` : r.value / s.mult === 2 ? `${loserSide} had under 33.` : '';
    const missed = s.manual && !won && s.points[0] >= 66;
    $('result-why').textContent = {
      points: `${s.points[r.winner]} points. ${s.closed ? '' : under}`,
      marriage: `${s.points[r.winner]} points with a marriage. ${s.closed ? '' : under}`,
      last: missed ? `You had ${s.points[0]} points but did not declare 66.` : 'Nobody reached 66, so the last trick decides.',
      closed: missed && s.closer === 0 ? `You closed the pile and had ${s.points[0]} points, but did not declare 66.`
        : `${names()[s.closer || 0]} closed the pile but did not reach 66 first.`,
      false: `${names()[r.by || 0]} declared 66 with only ${s.points[(r.by || 0) % 2]} points.`,
      made: `${by === 'You' ? 'Your' : `${by}'s`} ${what} succeeded.`,
      failed: `${by === 'You' ? 'Your' : `${by}'s`} ${what} failed.`,
    }[r.reason] + (s.mult > 1 ? ` Doubled ×${s.mult}.` : '')
      + (done && match.schneider ? ` Schneider! ${side[1 - r.winner]} ${many ? 'have' : 'has'} no points, so it counts as two matches.` : '');
    $('result-table').innerHTML = `<thead><tr><th></th><th>${esc(side[0])}</th><th>${esc(side[1])}</th></tr></thead><tbody>
      <tr><th>Card points</th><td>${s.points[0]}</td><td>${s.points[1]}</td></tr>
      <tr class="total"><th>Match, to ${target}</th><td>${match.score[0]}</td><td>${match.score[1]}</td></tr></tbody>`;
    // What the others have to say about it; kept, so it reads the same when you come back.
    if (!match.word && !watching()) {
      whoTalks();
      match.word = Talk.over(s, done, named);
    }
    const word = opts.talk !== 'off' && match.word;
    $('result-word').hidden = !word;
    if (word) $('result-word').innerHTML = [word, word.reply].filter(Boolean).map((w) => `<b>${esc(names()[w.p])}:</b> ${w.text}`).join('<br>');
    // How this deal moved your rating.
    const change = match.change;
    $('result-rating').hidden = typeof change !== 'number';
    if (typeof change === 'number') $('result-rating').innerHTML = `Your rating: <b>${record().rating}</b> (${change >= 0 ? '+' : '−'}${Math.abs(change)})`;
    $('next-btn').textContent = done ? (net ? 'Back to the table' : 'New match') : watching() ? 'Keep watching' : 'Next deal';
    $('result-deals').hidden = !net || !netDeals.length;
    if (net) $('result-deals').querySelector('ol').innerHTML = dealLines();
    $('first').close();
    if (!$('result').open) $('result').show(); // not modal: the table stays in view
  }

  function newMatch() {
    if (net) leaveOnline();
    $('result').close();
    lesson = null;
    $('coach').hidden = true;
    const n = Number(opts.mode);
    match = { n, score: [0, 0], dealer: Math.floor(Math.random() * n), scored: false, s: null };
    newDeal();
  }

  // ---- the table ----
  function layTable() {
    document.body.dataset.table = opts.table;
    const edge = opts.table === 'cloth' ? '#16305a' : '#23120a';
    document.querySelector('meta[name="theme-color"]').content = edge;
    const app = window.SchnapsenApp;
    if (app && app.tint) app.tint(edge); // round the page, on Android
  }

  // ---- menu ----

  let leaving = false;
  function showMenu() {
    leaving = false;
    $('start-btn').textContent = 'New match';
    for (const [k, v] of Object.entries(opts)) {
      const input = document.querySelector(`input[name="${k}"][value="${v}"]`);
      if (input) input.checked = true;
    }
    document.querySelectorAll('input[name="rule"]').forEach((el) => { el.checked = !!opts.rules[el.value]; });
    $('resume-btn').hidden = !s || (match.scored && match.score.some((x) => x >= G.TARGET[match.n]));
    $('learn-btn').classList.toggle('gold', !learnt().length);
    refreshMenu();
    if (!$('menu').open) $('settings').open = false; // tidy again each time
    if (!$('menu').open) $('menu').showModal();
  }
  function refreshMenu() {
    $('buzz-set').hidden = !canBuzz;
    $('motion-note').hidden = !calm.matches || opts.motion === 'off';
    document.querySelectorAll('.four').forEach((el) => { el.hidden = opts.mode !== '4'; });
    document.querySelectorAll('.two-only').forEach((el) => { el.hidden = opts.mode === '4'; });
    const used = EXTRAS.filter((k) => opts.rules[k] && (opts.mode === '4' || k === 'schneider')).length;
    $('extras-count').textContent = used ? `${used} on` : 'none';
    $('poldi-legend').textContent = opts.mode === '4' ? 'Poldi, opponent' : 'Poldi';
    $('menu-fan').innerHTML = [10, 1, 7, 18, 4].map((c, i) =>
      Art.face(c, opts.deck).replace('<img', `<img style="transform:rotate(${(i - 2) * 17}deg)"`)).join('');
  }
  $('options').addEventListener('change', (e) => {
    if (e.target.name === 'rule') opts.rules = { ...opts.rules, [e.target.value]: e.target.checked };
    else opts[e.target.name] = e.target.value;
    store(OPTIONS, opts);
    if (e.target.name === 'deck') {
      dressCards();
      if (waiting) undo(); // your move: show it again in the new deck's names and suits
    }
    if (e.target.name === 'rule') hostSetup({ rule: [e.target.value, e.target.checked] });
    else if (e.target.name === 'mode') hostSetup({ n: Number(opts.mode) });
    else if (SEATS.includes(e.target.name)) hostSetup({ level: true });
    if (e.target.name === 'count' && net) net.send({ t: 'count', on: opts.count === 'own' });
    if (e.target.name === 'motion') Motion.stop();
    if (e.target.name === 'buzz') buzz(18);
    if (e.target.name === 'table') layTable();
    if (e.target.name === 'faces' && s) render();
    if (e.target.name === 'motion') Faces.stop();
    if (['motion', 'deck'].includes(e.target.name)) Motion.ready();
    if (e.target.name === 'talk') { hush(); quietUntil = 0; }
    refreshMenu();
  });
  $('menu-btn').addEventListener('click', showMenu);
  // Your own match against the computer, still to be finished: a new one would replace it.
  function unfinished() {
    const m = net ? load(MATCH) : lesson ? lesson.old : match;
    return !!(m && m.s && !(m.scored && m.score.some((x) => x >= G.TARGET[m.n])));
  }
  // Leaving an online table, or giving up a match, takes a second tap.
  $('start-btn').addEventListener('click', () => {
    if (!leaving && (net || unfinished())) {
      leaving = true;
      $('start-btn').textContent = !net ? 'Give up this match?'
        : unfinished() ? 'Leave table and give up your own match?' : 'Tap again to leave the online table';
      return;
    }
    $('menu').close();
    newMatch();
  });
  $('resume-btn').addEventListener('click', () => $('menu').close());
  // Leaving the menu after a finished deal brings its result back.
  $('menu').addEventListener('close', () => { if (s && s.phase === 'over' && match.scored && match.s === s) showResult(); });
  $('menu').addEventListener('cancel', (e) => { if (!s) e.preventDefault(); });
  // The rules come as a quick summary and as the full story with background and variants.
  function rulesTab(full) {
    $('tab-quick').setAttribute('aria-pressed', String(!full));
    $('tab-full').setAttribute('aria-pressed', String(full));
    $('rules-quick').hidden = full;
    $('rules-full').hidden = !full;
    (full ? $('rules-full') : $('rules-quick')).scrollTop = 0;
  }
  function showRules(full) {
    rulesTab(full);
    $('rules').showModal();
  }
  $('rules-btn').addEventListener('click', () => showRules(false));
  $('tab-quick').addEventListener('click', () => rulesTab(false));
  $('tab-full').addEventListener('click', () => rulesTab(true));
  $('learn-story').addEventListener('click', () => showRules(true));
  $('extras-help').addEventListener('click', () => {
    showRules(true);
    const box = $('rules-full');
    box.scrollTop = $('rules-extras').offsetTop - box.offsetTop;
  });
  $('rules-close').addEventListener('click', () => $('rules').close());
  $('result').addEventListener('cancel', (e) => e.preventDefault());
  $('result-menu').addEventListener('click', () => { $('result').close(); showMenu(); });
  $('next-btn').addEventListener('click', () => {
    $('result').close();
    if (net) { // the next deal starts once everyone at the table is ready
      if (!watching()) net.send({ t: 'next' });
      ask(waitingText());
      return;
    }
    if (match.score.some((x) => x >= G.TARGET[match.n])) newMatch();
    else newDeal();
  });

  let resizing = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(() => { if (s) render(s, { still: true }); });
  });


  // ---- playing online ----
  // The server keeps the deal and sends every change; each one is drawn here in turn, with the
  // same animations as a game against the computer. Your moves go to the server, which sends them
  // back to everyone. Nothing about the online table is saved here but your name and the token to
  // rejoin with; a match against the computer stays saved as it was.
  let netSeq = 0;      // the server's number for the deal as last received
  let netLegal = [];   // your moves, when it is your turn
  let netScore = null; // the match score, kept until the deal that made it has been shown
  let netDeadline = null; // when the computer plays for whoever's turn it is
  let netDeals = [];      // the match so far, deal by deal, as the server keeps it
  const steps = [];
  let pumping = false;

  // Your time ran out, or you were gone: the computer has your seat until you take it back.
  const away = () => !!(net && net.info && net.info.match && net.seat !== null && net.info.seats[net.seat] && net.info.seats[net.seat].away);

  function waitingText() {
    if (!net || !net.info) return '';
    if (away() && s && s.phase !== 'over') return 'The computer is playing for you.';
    if (s && s.phase === 'over') {
      const m = net.info.match;
      const left = m ? net.info.seats.filter((x, i) => x.human && x.online && i !== net.seat && !m.ready.includes(i)).length : 0;
      return left ? `Waiting for ${left === 1 ? 'one more player' : `${left} players`}…` : '';
    }
    if (!s || !['trump', 'bid', 'ask', 'kontra', 'play'].includes(s.phase) || isYou(s.turn)) return '';
    const who = names()[s.turn];
    const x = net.info.seats[(s.turn + net.seat) % s.n];
    return x.human && x.online && !x.away ? `${who} to play…` : '';
  }
  // ---- quick reactions ----
  function renderReact(m) {
    const on = !!(net && match && match.online && net.seat !== null && s);
    $('react-btn').hidden = !on;
    if (!on) { closeReacts(); return; }
    const top = m.over - 54;
    $('react-btn').style.top = `${top}px`;
    $('reacts').style.top = `${top - 8}px`;
    $('reacts').style.transform = 'translateY(-100%)';
  }
  function closeReacts() {
    $('reacts').hidden = true;
    $('react-btn').setAttribute('aria-expanded', 'false');
  }
  $('reacts').append(...Net.REACTIONS.map(([text, meaning], i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.innerHTML = `${text}<small>${meaning}</small>`;
    b.addEventListener('click', () => { if (net) net.send({ t: 'react', i }); closeReacts(); });
    return b;
  }));
  $('react-btn').addEventListener('click', () => {
    const open = $('reacts').hidden;
    $('reacts').hidden = !open;
    $('react-btn').setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (e) => { if (!$('reacts').hidden && !e.target.closest('#reacts, #react-btn')) closeReacts(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('reacts').hidden) closeReacts(); });
  function onReact(msg) {
    if (!s || !match || !match.online || !Net.REACTIONS[msg.i]) return;
    bubble(Net.from(net.seat === null ? 0 : net.seat, s.n)(msg.seat), Net.REACTIONS[msg.i][0]);
  }

  // The match so far, one line a deal, from your side of the table.
  function dealLines() {
    const me = net && net.seat !== null ? net.seat : 0;
    const side = sides();
    return netDeals.map((d) => {
      const w = me % 2 ? 1 - d.winner : d.winner;
      const by = names()[Net.from(me, match.n)(d.by)];
      const what = d.type !== 'normal' ? ` · ${by === 'You' ? 'your' : `${by}'s`} ${LABEL[d.type]} ${d.reason === 'made' ? 'made' : 'failed'}` : '';
      return `<li><b>${esc(side[w])}</b> +${d.value}${esc(what)}${d.mult > 1 ? ` ×${d.mult}` : ''}</li>`;
    }).join('');
  }

  function showWait() {
    tickClock();
    ask(waitingText(), away() && s && s.phase !== 'over' ? [{ label: "I'm back", main: true, run: () => net && net.send({ t: 'back' }) }] : []);
  }

  // The last seconds of your time for a move.
  function tickClock() {
    const el = $('prompt');
    const mine = net && netDeadline && waiting && s && s.turn === 0 && netLegal.length;
    const left = mine ? Math.ceil((netDeadline - Date.now()) / 1000) : null;
    if (left === null || left > 20 || left < 0) { delete el.dataset.clock; delete el.dataset.low; return; }
    el.dataset.clock = `${left} s`;
    if (left <= 5) el.dataset.low = ''; else delete el.dataset.low;
  }
  setInterval(tickClock, 250);

  function onState(msg) {
    msg.at = Date.now(); // the time left runs from now, however long it waits to be drawn
    steps.push(msg);
    if (!pumping) pump();
  }
  async function pump() {
    pumping = true;
    while (steps.length && net) {
      try { await drawStep(steps.shift()); } catch (e) { console.error(e); }
    }
    pumping = false;
  }

  async function drawStep(msg) {
    let me = run;
    const seat = msg.seat === null ? 0 : msg.seat;
    const view = Net.turnRound(msg.view, seat);
    const turn = Net.from(seat, view.n);
    const step = msg.step;
    const move = step && step.move ? { ...step.move, seat: turn(step.move.seat) } : null;
    const said = step ? step.said.map((e) => ({ ...e, p: turn(e.p) })) : [];
    netSeq = msg.seq;
    netLegal = msg.legal;
    netDeadline = msg.timeLeft === null || msg.timeLeft === undefined ? null : msg.at + msg.timeLeft;
    if (!match || !match.online || match.n !== view.n) {
      match = { n: view.n, score: [0, 0], dealer: 0, scored: true, s: null, order: null, online: true };
    }
    if (!move) match.word = null;
    // A new deal, or arriving at the table, brings you to the cards.
    if (!move || move.t === 'deal' || !s) ['menu', 'online', 'result'].forEach((d) => { if ($(d).open) $(d).close(); });
    if (netScore) match.score = netScore.slice();
    if (net.info && net.info.match) match.schneider = net.info.match.schneider;
    if (move && move.t === 'deal') {
      await newDeal(Net.fill(view, null, null));
      me = run;
    } else if (!s || !move || s.n !== view.n || move.t === 'deal') {
      // Joining or rejoining: put the deal on the table as it is.
      s = Net.fill(view, null, null);
      match.s = s;
      toTable();
      me = run;
    } else {
      Net.settleSources(s, view, move);
      render(s, { still: true });
      const next = Net.fill(view, s, move);
      if (move.t === 'settle') await settleTrick(me, next);
      else {
        const { seat: _who, ...m } = move;
        await perform(m, me, { next, said });
      }
    }
    if (me !== run || !net) return;
    if (s.phase === 'settle') {
      const won = showWinner();
      chat(() => Talk.trick(s, named, mood(), whoTalks(), capBefore), 350);
      await hold(opts.hold === 'tap' ? 0 : acting ? 2600 : 1600);
      won.classList.remove('won');
      ask('');
    } else if (s.phase === 'over') {
      await endDeal(me);
    } else if (netLegal.length && s.turn === 0) {
      waiting = true;
      render();
      askYou();
      yourTurn(me);
      tickClock();
    } else {
      waiting = false;
      render();
      if (s.turn) Faces.mood(s.turn, 'think');
      showWait();
    }
  }

  // The screen stays on while you play online, as a sleeping phone loses its seat to the computer.
  // Not while the computer plays for you anyway, or while the connection is down.
  let connected = false;
  let lock = null; // the browser's wake lock
  let locking = false;
  let awake = false;
  async function keepAwake() {
    const on = !!(net && connected && net.info && net.info.match && net.seat !== null && !away());
    const app = window.SchnapsenApp;
    if (app) {
      if (app.awake && on !== awake) app.awake(on);
      awake = on;
      return;
    }
    if (!navigator.wakeLock || locking) return;
    if (!on) { if (lock) lock.release().catch(() => {}); lock = null; return; }
    if ((lock && !lock.released) || document.hidden) return;
    locking = true;
    try { lock = await navigator.wakeLock.request('screen'); } catch { lock = null; /* not allowed: battery saver, say */ }
    locking = false;
    if (lock && !(net && net.info && net.info.match)) keepAwake(); // left meanwhile
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });

  let lastSetup = '';
  let ours = false; // you set this table up, so it follows your menu; one you took over stays as it was
  function onTable(info) {
    const me = net.seat === null ? 0 : net.seat;
    hostSetup();
    netScore = info.match ? (me % 2 ? [info.match.score[1], info.match.score[0]] : info.match.score.slice()) : null;
    if (info.match) netDeals = info.match.deals || [];
    renderLobby();
    keepAwake();
    // Back from a finished match: everyone returns to the table's lobby.
    if (!info.match && match && match.online && s) {
      if (!$('result').open && !$('online').open) showOnline();
    }
    // Who is waited for, and whether the computer has your seat, change with the table.
    if (s && match && match.online && !waiting && !pumping && !steps.length && s.phase !== 'settle') showWait();
  }

  function onError(why) {
    $('on-status').textContent = why;
    // A move the server turned down: it is still your turn.
    if (s && net && netLegal.length && s.turn === 0 && ['trump', 'bid', 'ask', 'kontra', 'play'].includes(s.phase)) {
      waiting = true;
      render();
      askYou();
      $('prompt').textContent = why;
    }
  }

  // The computer seats take the difficulties from your menu, counted round from where you sit.
  // change: what you have just changed in the menu, as { n }, { rule: [name, on] } or { level: true }.
  function hostSetup(change) {
    if (!net || !net.info || net.info.match) return;
    if (net.info.host !== net.you) { if (net.info.host !== null) ours = false; return; }
    if (!net.info.set) ours = true;
    const n = ours ? Number(opts.mode) : net.info.n;
    const mine = net.seat === null || net.seat >= n ? 0 : net.seat;
    const levels = Array.from({ length: n }, (_, i) => opts[SEATS[(i - mine + n) % n]] || 'medium');
    if (!ours) {
      if (!change) return;
      const part = change.n ? { n: change.n } : change.rule ? { rules: { ...net.info.rules, [change.rule[0]]: change.rule[1] } } : { levels };
      net.send({ t: 'setup', ...part });
      return;
    }
    const setup = { t: 'setup', n, rules: opts.rules, levels };
    const key = JSON.stringify(setup);
    if (key === lastSetup && net.info.n === n) return; // sent already
    lastSetup = key;
    net.send(setup);
  }

  function showOnline() {
    $('on-name').value = Net.name();
    renderLobby();
    if (!$('online').open) $('online').showModal();
  }
  function renderLobby() {
    const at = !!net;
    $('on-start').hidden = at;
    $('on-lobby').hidden = !at;
    if (!at) return;
    $('on-codeshow').textContent = net.code;
    const info = net.info;
    if (!info) { $('on-seats').innerHTML = ''; return; }
    const host = info.host === net.you;
    const mySeat = net.seat === undefined ? null : net.seat;
    document.querySelectorAll('input[name="on-mode"]').forEach((el) => { el.checked = el.value === String(info.n); });
    $('on-seats').innerHTML = info.seats.map((x, i) => {
      const mineSeat = i === mySeat;
      const who = x.human ? `${esc(x.name)}${mineSeat ? ' (you)' : ''}${!x.online ? ' · away' : x.away && info.match ? ' · computer playing' : ''}` : `Computer · ${x.level}`;
      const team = info.n === 4 ? ` <small>${i % 2 ? 'team B' : 'team A'}</small>` : '';
      const btn = !info.match && mineSeat ? '<button type="button" data-watch>Just watch</button>' : !info.match && !x.human ? `<button type="button" data-seat="${i}">Sit here</button>` : '';
      return `<li class="${x.human ? 'human' : ''}${mineSeat ? ' me' : ''}"><span>Seat ${i + 1}${team}</span><b>${who}</b>${btn}</li>`;
    }).join('');
    const rules = Object.keys(info.rules).length;
    $('on-game').textContent = `${info.n === 2 ? 'Schnapsen, two players' : 'Bauernschnapsen, four players'}${rules ? `, ${rules} extra ${rules === 1 ? 'rule' : 'rules'}` : ''}.`;
    $('on-hostnote').hidden = !host || !!info.match;
    $('on-go').hidden = !host || !!info.match;
    $('on-go').textContent = info.last ? 'Play again' : 'Start';
    // The match just played, with the names of those who played it.
    const last = info.last;
    $('on-last').hidden = !last || !!info.match;
    if (last) {
      // Computer seats by the names you saw them under: Poldi, Resi, Ferdl counted round from you.
      const at = (i) => Net.from(mySeat === null ? 0 : mySeat, last.n)(i);
      const who = (i) => esc(last.names[i] || (at(i) && COMPUTER[at(i)]) || 'Computer');
      // People first, then the computers in the order the game names them.
      const rank = (i) => (last.names[i] ? -1 : at(i));
      const team = (t) => (last.n === 4 ? [t, t + 2].sort((x, y) => rank(x) - rank(y)).map(who).join(' & ') : who(t));
      $('on-last').innerHTML = `Last match: <b>${team(0)}</b> ${last.score[0]} – ${last.score[1]} <b>${team(1)}</b>${last.schneider ? ' (Schneider)' : ''}`;
    }
    const someone = info.seats.some((x) => x.human);
    $('on-go').disabled = !someone;
    $('on-app').hidden = !!info.match || !toApp(net.code);
    $('on-note').textContent = info.match ? 'A match is being played.' : info.host === null ? 'The host is away for a moment.' : host ? (!someone ? 'Take a seat, then start.' : 'Start when everyone is seated.')
      : mySeat === null ? 'You are watching. To play, take a free seat.' : 'The host starts the match.';
    $('on-watch').textContent = info.watching.length ? `Watching: ${info.watching.join(', ')}` : '';
  }

  function joinTable(code) {
    const name = $('on-name').value.trim().slice(0, 16);
    if (!name) { $('on-status').textContent = 'Type your name first.'; $('on-name').focus(); return; }
    Net.setName(name);
    if (net) { if (net.code === code) net.close(); else net.leave(); }
    $('on-status').textContent = 'Connecting…';
    steps.length = 0;
    lastSetup = '';
    ours = false;
    net = Net.connect(code, {
      table: (info) => { if (net) onTable(info); },
      state: onState,
      error: onError,
      react: onReact,
      old: onOld,
      counting: () => opts.count === 'own',
      status: (text) => { $('on-status').textContent = text; if (text && s) ask(text); connected = !text; keepAwake(); },
    });
    $('on-status').textContent = '';
    history.replaceState(null, '', `#join=${code}`);
    renderLobby();
  }

  // This copy of the game is too old for the table server.
  function onOld() {
    const { code } = net;
    leaveOnline();
    if ($('result').open) $('result').close();
    showOnline();
    $('on-code').value = code;
    $('on-status').textContent = window.SchnapsenApp
      ? 'This app is too old to play online. Get the newest version from whoever shared it with you.'
      : 'This page is out of date. Reload it to play online.';
    // Fetch the new one now, so that a reload shows it.
    if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {});
  }

  function leaveOnline() {
    if (!net) return;
    net.leave();
    net = null;
    keepAwake();
    steps.length = 0;
    netScore = null;
    netDeadline = null;
    netDeals = [];
    closeReacts();
    history.replaceState(null, '', location.pathname + location.search);
    run++;
    if (release) release();
    waiting = false;
    ask('');
    // Back to your own match against the computer, if there was one.
    const saved = load(MATCH);
    if (saved && saved.s && Array.isArray(saved.s.hands) && saved.s.hands.length === saved.n) {
      match = saved;
      s = match.s;
      toTable();
      if (!match.scored) turns(++run);
    } else {
      match = null;
      s = null;
      $('plates').querySelectorAll('.plate, .led').forEach((el) => el.remove());
      ['peek', 'mine', 'left', 'bar'].forEach((id) => { $(id).hidden = true; });
      cards.forEach((el) => { el.classList.remove('hint', 'won'); el.style.transform = 'translate(-300px, -300px)'; });
    }
  }

  $('online-btn').hidden = !Net.available;
  $('online-btn').addEventListener('click', () => { $('menu').close(); showOnline(); });
  $('on-new').addEventListener('click', async () => {
    try { joinTable(await Net.newCode()); } catch (e) { $('on-status').textContent = e.message; }
  });
  $('on-join').addEventListener('click', () => {
    const code = $('on-code').value.trim().toUpperCase();
    if (!Net.codeOk(code)) { $('on-status').textContent = 'A table code has four letters or numbers.'; return; }
    joinTable(code);
  });
  $('on-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('on-join').click(); });
  $('on-seats').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !net) return;
    if (b.dataset.watch !== undefined) { net.send({ t: 'stand' }); return; }
    net.send({ t: 'sit', seat: Number(b.dataset.seat) });
  });
  $('on-go').addEventListener('click', () => { if (net) { hostSetup(); net.send({ t: 'start' }); } });
  $('on-share').addEventListener('click', async () => {
    const link = Net.inviteLink(net.code);
    try {
      // The Android app hands it to the phone's share sheet.
      if (window.SchnapsenApp) window.SchnapsenApp.share(`Join my Schnapsen table: ${net.code} ${link}`);
      else if (navigator.share) await navigator.share({ title: 'Schnapsen', text: `Join my Schnapsen table: ${net.code}`, url: link });
      else { await navigator.clipboard.writeText(link); $('on-status').textContent = 'Invite link copied.'; }
    } catch { /* the share sheet was closed */ }
  });
  $('on-leave').addEventListener('click', () => { leaveOnline(); $('online').close(); showMenu(); });
  $('on-close').addEventListener('click', () => { $('online').close(); if (!s) showMenu(); });
  $('online').addEventListener('cancel', (e) => { e.preventDefault(); $('on-close').click(); });
  // The game for the table follows the host's Game choice in the lobby.
  $('on-hostnote').addEventListener('change', (e) => { opts.mode = e.target.value; store(OPTIONS, opts); hostSetup({ n: Number(opts.mode) }); });

  // ---- start up ----

  Moments.init({ table: $('table'), calm: () => calm.matches });
  Faces.init({ host: $('plates'), moves: () => opts.motion });
  layTable();
  dressCards();
  $('bar').hidden = true;
  const showBar = new MutationObserver(() => { $('bar').hidden = !s; });
  showBar.observe($('us'), { childList: true });

  const saved = load(MATCH);
  if (saved && saved.s && Array.isArray(saved.s.hands) && saved.s.hands.length === saved.n) {
    match = saved;
    s = match.s;
    last = places(s);
    render(s, { still: true });
    Motion.ready();
    turns(++run);
  } else {
    cards.forEach((el) => { el.style.transform = 'translate(-300px, -300px)'; });
    showMenu();
  }

  // An invitation link: #join=CODE.
  const invited = (location.hash.match(/^#join=([A-Za-z0-9]{4})$/) || [])[1];
  if (invited && Net.available) invite(invited.toUpperCase());
  // Another one while the game is open: a link tapped in this tab, or handed over by the Android app.
  window.addEventListener('hashchange', () => { const m = location.hash.match(/^#join=([A-Za-z0-9]{4})$/); if (m) invite(m[1].toUpperCase()); });
  window.addEventListener('app-join', (e) => { if (Net.codeOk(e.detail)) invite(e.detail); });
  function invite(code) {
    if (net && net.code === code) { if (!net.info || !net.info.match) showOnline(); return; }
    if (net && net.info && net.info.match && net.seat !== null) { // not out of a match without asking
      history.replaceState(null, '', `#join=${net.code}`); // a reload comes back to this one
      showOnline();
      $('on-status').textContent = `You are in a match. To join table ${code}, leave this one first.`;
      return;
    }
    if (net) leaveOnline();
    if (lesson) leaveLesson();
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    showOnline();
    $('on-code').value = code;
    $('on-app').hidden = !toApp(code);
    if (Net.name()) joinTable(code);
  }
  // On an Android phone's browser: a link that opens this table in the app, if it is installed.
  function toApp(code) {
    if (window.SchnapsenApp || !/Android/.test(navigator.userAgent)) return false;
    const back = encodeURIComponent(Net.inviteLink(code).replace('#', '?browser#'));
    $('on-app').href = `intent://join/${code}#Intent;scheme=schnapsen;package=app.schnapsen;S.browser_fallback_url=${back};end`;
    return true;
  }
  $('on-app').addEventListener('click', () => { if (net) net.leave(); }); // the app takes the seat instead

  // The offline copy (sw.js). The Android app has its files anyway.
  if ('serviceWorker' in navigator && !window.SchnapsenApp) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // A new version has arrived. In the menu it can be shown at once; otherwise the next visit has it.
      if (had && !net && !lesson && $('menu').open && document.querySelectorAll('dialog[open]').length === 1) location.reload();
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch((err) => console.warn('Offline mode unavailable:', err));
  }
})();
