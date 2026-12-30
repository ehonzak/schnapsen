// Playing at an online table: the connection, and turning what the server sends into a deal the
// table can draw. The server sends each seat its own view, with cards it may not see as -1.
// Here that view is turned round so that you are seat 0, as in a game against the computer, and
// each hidden card gets a stand-in: one of the cards you cannot see, face down. When a hidden card
// turns out to be a real one (played, drawn, shown), its stand-in is first swapped into the place
// the card really came from, so it moves from the right hand or the pile.
(function () {
  'use strict';
  const G = window.Schnapsen;
  const HIDDEN = -1;
  // The version of the messages to and from the server (see schnapsen-server/src/room.js). A copy
  // of the game that is too old for the server is told so.
  const PROTOCOL = 2;
  const STORE = 'schnapsen.online.v1'; // { name, tokens: { CODE: token } }

  // Where the table server is: on Cloudflare. While testing on this PC, the local one (port 8787,
  // or ?server=PORT), or the real one with ?server=live.
  const LIVE = 'https://schnapsen-tables.schnapsen-tables.workers.dev';
  // Invitations always point at the public page, also from the Android app (whose own address,
  // schnapsen.invalid, is only inside the app) and from a test copy on this PC.
  const PAGE = 'https://ehonzak.github.io/schnapsen/';
  const inviteLink = (code) => `${location.hostname === 'ehonzak.github.io' ? location.origin + location.pathname : PAGE}#join=${code}`;
  const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
  const asked = new URLSearchParams(location.search).get('server');
  const SERVER = !local || asked === 'live' ? LIVE : `http://${location.hostname}:${Number(asked) || 8787}`;

  const load = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
  const keep = (v) => { try { localStorage.setItem(STORE, JSON.stringify(v)); } catch { /* fine */ } };

  // ---- turning the table round ----

  // Seat p as seen from seat me, and back.
  const from = (me, n) => (p) => (p === null || p === undefined ? p : (p - me + n) % n);
  // Teams: yours is always 0.
  const sideOf = (me) => (t) => (me % 2 ? 1 - t : t);

  function turnRound(v, me) {
    const n = v.n;
    const P = from(me, n);
    const T = sideOf(me);
    const byPlayer = (a) => a.map((_, i) => a[(i + me) % n]);
    const byTeam = (a) => (me % 2 ? [a[1], a[0]] : a.slice());
    return {
      ...v,
      hands: byPlayer(v.hands).map((h) => h.slice()),
      known: byPlayer(v.known).map((h) => h.slice()),
      cap: byPlayer(v.cap).map((h) => h.slice()),
      tricks: byPlayer(v.tricks),
      points: byTeam(v.points),
      pending: byTeam(v.pending),
      talon: v.talon.slice(),
      turn: P(v.turn), leader: P(v.leader), dealer: P(v.dealer), forehand: P(v.forehand), closer: P(v.closer),
      contract: { ...v.contract, by: P(v.contract.by) },
      passed: v.passed.map(P), asked: v.asked.map(P),
      asking: v.asking && { ...v.asking, by: P(v.asking.by) },
      refused: (v.refused || []).map(T),
      trick: v.trick.map((x) => ({ ...x, p: P(x.p) })),
      taken: v.taken.map((t) => ({ ...t, w: P(t.w), cards: t.cards.slice(), players: t.players.map(P) })),
      feel: v.feel && byPlayer(v.feel),
      marriages: (v.marriages || []).map((x) => ({ ...x, p: P(x.p) })),
      result: v.result && { ...v.result, winner: T(v.result.winner), by: P(v.result.by) },
      manual: !!v.manual, // you count for yourself
    };
  }

  // ---- stand-ins for hidden cards ----

  const shown = (v) => {
    const set = new Set();
    v.hands.flat().concat(v.talon, v.trick.map((x) => x.c), v.taken.flatMap((t) => t.cards)).forEach((c) => { if (c !== HIDDEN) set.add(c); });
    if (v.trumpCard !== null && v.trumpCard !== undefined) set.add(v.trumpCard);
    return set;
  };

  // Before drawing the change from `was` (stand-ins filled in) to `now` (fresh from the server,
  // turned round, not filled): put every card that has just become visible where it came from.
  function settleSources(was, now, move) {
    const fake = was.fake || new Set();
    const actor = move && move.seat;
    const swapInto = (c, list, prefer) => {
      if (!list || list.includes(c)) return;
      const slots = list.map((x, i) => (fake.has(x) ? i : -1)).filter((i) => i >= 0);
      if (!slots.length) return;
      const i = prefer === 'top' ? slots[slots.length - 1] : prefer === 'second' && slots.length > 1 ? slots[slots.length - 2] : slots[0];
      const x = list[i];
      // Wherever c sat as a stand-in, x takes its place.
      const at = locate(was, c);
      if (!at) return;
      at.list[at.i] = x;
      list[i] = c;
    };
    const newly = (c) => c !== HIDDEN && fake.has(c);
    now.trick.forEach(({ c }) => { if (newly(c)) swapInto(c, was.hands[actor]); });
    now.talon.forEach((c) => { if (newly(c)) swapInto(c, was.hands[actor]); });
    now.hands.forEach((h, q) => h.forEach((c) => {
      if (!newly(c)) return;
      if (move && move.t === 'trump') swapInto(c, was.talon, 'top'); // the last cards dealt round
      else if (q === actor || (now.phase === 'over' && q !== 0)) swapInto(c, was.hands[q]);
      else if (q === 0 && move && move.t === 'settle') swapInto(c, was.talon, now.turn === 0 ? 'top' : 'second');
      else swapInto(c, was.talon, 'top');
    }));
  }
  function locate(v, c) {
    for (const list of [...v.hands, v.talon, ...v.taken.map((t) => t.cards)]) {
      const i = list.indexOf(c);
      if (i >= 0) return { list, i };
    }
    return null;
  }

  // Fill the hidden cards of `now` with stand-ins, keeping those of `was` where they still fit.
  function fill(now, was, move) {
    const v = { ...now, hands: now.hands.map((h) => h.slice()), talon: now.talon.slice(), taken: now.taken.map((t) => ({ ...t, cards: t.cards.slice() })) };
    // Tricks taken face down: you saw them played, so they keep their real cards.
    v.taken.forEach((t, k) => {
      if (!t.cards.includes(HIDDEN)) return;
      const before = was && (was.taken[k] ? was.taken[k].cards : k === was.taken.length && was.trick.length ? was.trick.map((x) => x.c) : null);
      if (before && before.length === t.cards.length) t.cards = before.slice();
    });
    const used = shown(v);
    const pool = [];
    for (let c = 0; c < 20; c++) if (!used.has(c)) pool.push(c);
    const free = new Set(pool);
    const take = (c) => (free.has(c) ? (free.delete(c), c) : null);
    const fake = new Set();
    const put = (list, i, c) => { list[i] = c; fake.add(c); };
    // The pile keeps its stand-ins from the bottom up.
    v.talon.forEach((c, i) => { if (c === HIDDEN && was && was.talon[i] !== undefined && take(was.talon[i]) !== null) put(v.talon, i, was.talon[i]); });
    // Hands keep theirs; new cards come off the top of the pile, the winner of the trick first.
    const drawnFromPile = was ? was.talon.filter((c) => !v.talon.includes(c)).reverse() : [];
    const order = v.hands.map((_, p) => (v.turn + p) % v.n);
    for (const p of order) {
      const h = v.hands[p];
      const keepers = was ? was.hands[p].slice() : [];
      h.forEach((c, i) => {
        if (c !== HIDDEN) return;
        const old = keepers.find((x) => free.has(x));
        if (old !== undefined) { take(old); put(h, i, old); keepers.splice(keepers.indexOf(old), 1); return; }
        const top = drawnFromPile.find((x) => free.has(x));
        if (top !== undefined) { take(top); put(h, i, top); }
      });
    }
    // Anything still hidden gets whatever is left.
    const rest = () => { const c = [...free][0]; free.delete(c); return c; };
    v.hands.forEach((h) => h.forEach((c, i) => { if (c === HIDDEN) put(h, i, rest()); }));
    v.talon.forEach((c, i) => { if (c === HIDDEN) put(v.talon, i, rest()); });
    v.taken.forEach((t) => t.cards.forEach((c, i) => { if (c === HIDDEN) put(t.cards, i, rest()); }));
    v.fake = fake;
    return v;
  }

  // ---- the connection ----

  // handlers: { table(info), state(msg), error(why), status(text), react(msg), old(), counting() }
  function connect(code, handlers) {
    let ws = null;
    let closed = false;
    let tries = 0;
    let me = null; // your seat, or null
    let info = null;
    let retry = 0;
    let hiddenAt = 0;
    let watch = false; // you chose to watch: do not give me a seat when reconnecting
    const self = {
      code,
      get seat() { return me; },
      get info() { return info; },
      // Leaving on purpose: the seat is free at once instead of being held for a while.
      leave() { self.send({ t: 'leave' }); self.close(); },
      send(msg) {
        if (msg.t === 'stand') watch = true;
        if (msg.t === 'sit') watch = false;
        if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
      },
      close() {
        closed = true;
        clearTimeout(retry);
        document.removeEventListener('visibilitychange', wake);
        window.removeEventListener('online', wake);
        window.removeEventListener('app-pause', sleep);
        window.removeEventListener('app-resume', wake);
        if (ws) ws.close();
      },
    };
    // A phone that was locked or lost its signal: reconnect at once when it is back, rather than
    // waiting for the next try. After a long sleep the old connection may be dead without knowing.
    // The Android app says so itself (app-pause, app-resume): its page may not notice being hidden.
    function sleep() { if (!hiddenAt) hiddenAt = Date.now(); }
    function wake() {
      if (closed) return;
      if (document.hidden) { sleep(); return; }
      const long = hiddenAt && Date.now() - hiddenAt > 15000;
      hiddenAt = 0;
      if (ws && ws.readyState === 1 && !long) return;
      clearTimeout(retry);
      tries = 0;
      if (ws) { ws.onclose = null; ws.close(); }
      handlers.status('Reconnecting…');
      open();
    }
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    window.addEventListener('app-pause', sleep);
    window.addEventListener('app-resume', wake);
    function open() {
      ws = new WebSocket(`${SERVER.replace(/^http/, 'ws')}/table/${code}`);
      ws.onopen = () => {
        tries = 0;
        handlers.status('');
        const now = load();
        self.send({ t: 'hello', name: now.name || 'Player', token: (now.tokens || {})[code], v: PROTOCOL, watch, count: handlers.counting() });
      };
      ws.onmessage = (e) => {
        let msg;
        try { msg = JSON.parse(e.data); } catch { return; }
        if (msg.t === 'welcome') {
          const now = load();
          now.tokens = { ...(now.tokens || {}), [code]: msg.token };
          // Only the last few tables are remembered.
          const keys = Object.keys(now.tokens);
          if (keys.length > 8) delete now.tokens[keys[0]];
          keep(now);
          self.you = msg.you;
        } else if (msg.t === 'table') {
          info = msg;
          me = msg.seat;
          handlers.table(msg);
        } else if (msg.t === 'state') {
          me = msg.seat;
          handlers.state(msg);
        } else if (msg.t === 'react') handlers.react(msg);
        else if (msg.t === 'old') { self.close(); handlers.old(); }
        else if (msg.t === 'error') handlers.error(msg.why);
      };
      ws.onclose = () => {
        if (closed) return;
        // Try again, a little slower each time.
        handlers.status('Connection lost. Reconnecting…');
        clearTimeout(retry);
        retry = setTimeout(() => { if (!closed) open(); }, Math.min(8000, 800 * 2 ** tries++));
      };
    }
    open();
    return self;
  }

  async function newCode() {
    const r = await fetch(`${SERVER}/new`);
    if (!r.ok) throw new Error('The table server did not answer.');
    return (await r.json()).code;
  }

  // Quick reactions, by number: the server only passes the number on. [said, meaning]
  const REACTIONS = [
    ['Servus!', 'Hello'], ['Gut gespielt!', 'Well played'], ['Bravo!', 'Bravo'], ['Pech!', 'Bad luck'],
    ['Oje!', 'Oh dear'], ['Glück gehabt!', 'Lucky!'], ['Na geh!', 'Come on!'], ['Danke!', 'Thanks'],
  ];

  window.SchnapsenNet = {
    available: !!SERVER,
    REACTIONS, inviteLink,
    HIDDEN, turnRound, fill, settleSources, connect, newCode,
    from, sideOf,
    name: () => load().name || '',
    setName: (name) => keep({ ...load(), name }),
    codeOk: (c) => /^[A-HJ-NP-Z2-9]{4}$/.test(c),
  };
})();
