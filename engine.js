// Schnapsen and Bauernschnapsen rules. No DOM in here, so it can be simulated and tested.
//
// Cards are numbers 0-19: suit * 5 + rank, with ranks J Q K 10 A = 0-4.
// Players are 0 (you), then clockwise. Teams are player % 2 in both games.
(function () {
  'use strict';

  const SUITS = ['hearts', 'spades', 'diamonds', 'clubs'];
  const POINTS = [2, 3, 4, 10, 11];
  const [J, Q, K, TEN, ACE] = [0, 1, 2, 3, 4];
  const NO_TRUMP = -1;
  const suit = (c) => Math.floor(c / 5);
  const rank = (c) => c % 5;
  const points = (c) => POINTS[c % 5];
  const team = (p) => p % 2;

  const TARGET = { 2: 7, 4: 24 };
  // Bauernschnapsen announcements, lowest to highest, after pagat.com. Those with a rule
  // are house rules, only on when s.rules turns them on.
  //   who: forehandTeam, otherTeam (forehand's opponents), notForehand, forehand
  //   beggar: lose every trick, partner sits out. three: first three tricks with 66.
  //   tenHigh: the ten ranks top and the ace bottom. shown: held, not played; needs: what.
  //   together: the partners play it as a pair, and either may take its tricks.
  //   ask: only with the partner's yes (see 'ask' below).
  const CONTRACTS = {
    normal: { order: 0, value: 0, trump: true },
    bettler: { order: 1, value: 5, beggar: true },
    asBettler: { order: 2, value: 5, beggar: true, needs: 'ace', rule: 'asBettler' },
    schnapser: { order: 3, value: 6, trump: true, who: 'forehandTeam', three: true },
    zusammen: { order: 3.5, value: 6, trump: true, who: 'forehandTeam', three: true, together: true, ask: true, rule: 'zusammen' },
    gang: { order: 4, value: 9 },
    zehner: { order: 5, value: 10, tenHigh: true, rule: 'zehner' },
    kontraSchnapser: { order: 6, value: 12, trump: true, who: 'otherTeam', three: true, rule: 'kontraSchnapser' },
    bauern: { order: 7, value: 12, trump: true, who: 'forehandTeam' },
    farben: { order: 8, value: 18, who: 'notForehand', needs: 'suit', shown: true, rule: 'farben' },
    kontraBauern: { order: 9, value: 24, trump: true, who: 'otherTeam', rule: 'kontraBauern' },
    herren: { order: 10, value: 24, trump: true, who: 'forehand', needs: 'trumps', shown: true, rule: 'herren' },
  };
  const on = (s, rule) => !!(s.rules && s.rules[rule]);
  // In a Zehner-Gang the order within a suit is ten, king, queen, jack, ace.
  const TEN_HIGH = [1, 2, 3, 4, 0];
  const tenHigh = (s) => !!CONTRACTS[s.contract.type].tenHigh;
  const power = (c, z) => (z ? TEN_HIGH[rank(c)] : rank(c));

  function shuffled(rng) {
    const d = Array.from({ length: 20 }, (_, i) => i);
    for (let i = 19; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [d[i], d[j]] = [d[j], d[i]];
    }
    return d;
  }

  // phase: 'trump' (forehand picks), 'bid', 'ask' (a partner is asked to play an announcement
  // together, see CONTRACTS), 'kontra', 'play', 'settle' (trick complete), 'over'
  function deal(n, dealer, rng = Math.random) {
    const deck = shuffled(rng);
    const lead = (dealer + 1) % n;
    const s = {
      n, dealer, forehand: lead,
      hands: Array.from({ length: n }, () => []),
      talon: [],            // 2 players: [0] is the face-up trump, the end is the top
      trump: null, trumpCard: null, chosen: null,
      closed: false, closer: null, closeValue: 0,
      phase: 'play', turn: lead, leader: lead,
      trick: [], taken: [], tricks: new Array(n).fill(0),
      points: [0, 0], pending: [0, 0],
      marriages: [],        // announced so far: { p, suit, worth }
      contract: { type: 'normal', by: lead }, passed: [], mult: 1, asked: [],
      asking: null,         // { type, by }: the announcement a partner is being asked to play together
      refused: [],          // sides whose partner said no to it: they may not ask again this deal
      known: Array.from({ length: n }, () => []),              // cards everyone knows they hold
      cap: Array.from({ length: n }, () => [4, 4, 4, 4]),      // highest rank they can still hold
      manual: false,        // true: player 0 counts and must declare 66 (online: a list, one per player)
      result: null,
      // Everything that happened, for the computer players to read back (see ai.js): every move, and
      // in Schnapsen the hands dealt and each card drawn. Never sent to anyone's phone online. The
      // computer only reads its own cards from it; null in the play-throughs.
      log: [],
    };
    const give = (count) => {
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < count; k++) s.hands[(lead + i) % n].push(deck.pop());
      }
    };
    give(3);
    if (n === 2) {
      s.trumpCard = deck.pop();
      s.trump = suit(s.trumpCard);
      give(2);
      s.talon = [s.trumpCard, ...deck];
    } else {
      s.talon = deck; // the last two cards each wait here until trumps are named
      s.phase = 'trump';
    }
    s.log.push({ dealt: s.hands.map((h) => h.slice()), trumpCard: s.trumpCard });
    return s;
  }

  function clone(s) {
    return {
      ...s,
      hands: s.hands.map((h) => h.slice()), talon: s.talon.slice(), trick: s.trick.slice(),
      tricks: s.tricks.slice(), points: s.points.slice(), pending: s.pending.slice(),
      marriages: (s.marriages || []).slice(), passed: s.passed.slice(), asked: s.asked.slice(),
      known: s.known.map((k) => k.slice()), cap: s.cap.map((c) => c.slice()),
    };
  }

  const strict = (s) => s.n === 4 || s.closed || !s.talon.length;
  const sitsOut = (s, p) => s.n === 4 && !!CONTRACTS[s.contract.type].beggar && p === (s.contract.by + 2) % 4;
  const trickSize = (s) => (s.n === 2 ? 2 : CONTRACTS[s.contract.type].beggar ? 3 : 4);
  function nextPlayer(s, p) {
    let q = (p + 1) % s.n;
    if (sitsOut(s, q)) q = (q + 1) % s.n;
    return q;
  }

  // z: a Zehner-Gang is being played (see tenHigh).
  const beats = (a, b, trump, z) =>
    suit(a) === suit(b) ? power(a, z) > power(b, z) : suit(a) === trump;
  function best(trick, trump, z) {
    let w = trick[0];
    for (const t of trick) if (t !== w && beats(t.c, w.c, trump, z)) w = t;
    return w;
  }

  function legalCards(s, p) {
    const hand = s.hands[p];
    if (!s.trick.length || !strict(s)) return hand.slice();
    const led = suit(s.trick[0].c);
    const z = tenHigh(s);
    const top = best(s.trick, s.trump, z).c;
    const follow = hand.filter((c) => suit(c) === led);
    if (follow.length) {
      const over = suit(top) === led ? follow.filter((c) => power(c, z) > power(top, z)) : [];
      return over.length ? over : follow;
    }
    const trumps = hand.filter((c) => suit(c) === s.trump);
    if (!trumps.length) return hand.slice();
    const over = suit(top) === s.trump ? trumps.filter((c) => power(c, z) > power(top, z)) : [];
    return over.length ? over : trumps;
  }

  // The other half of a marriage this card would announce if led now, or null.
  function marriageMate(s, p, c) {
    if (s.trick.length || (rank(c) !== K && rank(c) !== Q)) return null;
    const type = s.contract.type;
    if (type !== 'normal' && !(CONTRACTS[type].three && ownTrick(s, p))) return null;
    const mate = suit(c) * 5 + (rank(c) === K ? Q : K);
    return s.hands[p].includes(mate) ? mate : null;
  }

  // In an announcement: is a trick taken by w one the announcer's side may take?
  const ownTrick = (s, w) => (CONTRACTS[s.contract.type].together ? team(w) === team(s.contract.by) : w === s.contract.by);

  const onLead = (s, p) => s.phase === 'play' && s.turn === p && !s.trick.length;
  // Swapping and closing need more than the last two cards in the draw pile.
  const canExchange = (s, p) =>
    s.n === 2 && onLead(s, p) && !s.closed && s.talon.length >= 2 && s.hands[p].includes(s.trump * 5 + J);
  const canClose = (s, p) => s.n === 2 && onLead(s, p) && !s.closed && s.talon.length >= 2;

  // Does this player count for themselves?
  const counts = (s, p) => (Array.isArray(s.manual) ? !!s.manual[p] : !!s.manual && p === 0);
  const sideTricks = (s, t) => s.tricks[t] + (s.n === 4 ? s.tricks[t + 2] : 0);
  // When you count for yourself you may declare 66 while on lead, once your side has a trick.
  const canDeclare = (s, p) => counts(s, p) && s.contract.type === 'normal' && onLead(s, p) && sideTricks(s, team(p)) > 0;

  function bidsFor(s, p) {
    const now = CONTRACTS[s.contract.type].order;
    const hand = s.hands[p];
    const may = { forehandTeam: team(p) === team(s.forehand), otherTeam: team(p) !== team(s.forehand), notForehand: p !== s.forehand, forehand: p === s.forehand };
    const has = {
      ace: hand.some((c) => rank(c) === ACE),
      suit: [0, 1, 2, 3].some((x) => hand.filter((c) => suit(c) === x).length === 5),
      trumps: hand.filter((c) => suit(c) === s.trump).length === 5,
    };
    return Object.keys(CONTRACTS).filter((k) => {
      const c = CONTRACTS[k];
      return c.order > now && (!c.rule || on(s, c.rule)) && (!c.who || may[c.who]) && (!c.needs || has[c.needs])
        && !(c.ask && (s.refused || []).includes(team(p)));
    });
  }

  function legalMoves(s) {
    const p = s.turn;
    switch (s.phase) {
      case 'trump':
        return [...new Set(s.hands[p].map(suit))].map((x) => ({ t: 'trump', suit: x })).concat({ t: 'trump', suit: 'turn' });
      case 'bid':
        return [{ t: 'pass' }, ...bidsFor(s, p).map((type) => ({ t: 'bid', type }))];
      case 'ask':
        return [{ t: 'agree' }, { t: 'refuse' }];
      case 'kontra':
        return [{ t: 'pass' }, { t: 'kontra' }];
      case 'play': {
        const moves = legalCards(s, p).map((c) => ({ t: 'play', c }));
        if (canExchange(s, p)) moves.push({ t: 'exchange' });
        if (canClose(s, p)) moves.push({ t: 'close' });
        if (canDeclare(s, p)) moves.push({ t: 'declare' });
        return moves;
      }
      case 'settle':
        return [{ t: 'settle' }];
      default:
        return [];
    }
  }

  // Changes s in place. Returns a list of things worth announcing.
  function apply(s, m) {
    const p = s.turn;
    const said = [];
    if (s.log && m.t !== 'settle') s.log = s.log.concat({ p, m, phase: s.phase });
    switch (m.t) {
      case 'trump': {
        for (let i = 0; i < 4; i++) {
          const q = (s.forehand + i) % 4;
          const two = [s.talon.pop(), s.talon.pop()];
          if (i === 0 && m.suit === 'turn') {
            s.trumpCard = two[0];
            s.known[q].push(two[0]);
          }
          s.hands[q].push(...two);
        }
        s.chosen = m.suit === 'turn' ? suit(s.trumpCard) : m.suit;
        s.trump = s.chosen;
        s.phase = 'bid';
        said.push({ p, say: 'trump', suit: s.trump });
        break;
      }
      case 'bid':
        if (CONTRACTS[m.type].ask) { // asked, not announced: the partner answers first
          s.asking = { type: m.type, by: p };
          s.phase = 'ask';
          s.turn = (p + 2) % 4;
          said.push({ p, say: 'propose', type: m.type });
          break;
        }
        s.contract = { type: m.type, by: p };
        said.push({ p, say: m.type });
        nextBidder(s);
        break;
      case 'agree': // yes: it is announced, and the bidding goes on from the one who asked
        s.contract = { ...s.asking };
        s.turn = s.asking.by;
        s.asking = null;
        s.phase = 'bid';
        said.push({ p, say: 'agree' }, { p: s.turn, say: s.contract.type });
        nextBidder(s);
        break;
      case 'refuse': // no: the one who asked bids again, and their side may not ask again
        s.refused = (s.refused || []).concat(team(p));
        s.turn = s.asking.by;
        s.asking = null;
        s.phase = 'bid';
        said.push({ p, say: 'refuse' });
        break;
      case 'kontra':
        // Kontra (the opponents), Rekontra (the announcing side), and as a house rule Subkontra.
        s.mult *= 2;
        said.push({ p, say: { 2: 'kontra', 4: 'rekontra', 8: 'subkontra' }[s.mult] });
        if (s.mult === (on(s, 'subkontra') ? 8 : 4)) startPlay(s);
        else {
          s.asked = [];
          s.turn = s.mult === 2 ? s.contract.by : (s.contract.by + 1) % 4;
        }
        break;
      case 'pass':
        if (s.phase === 'bid') {
          said.push({ p, say: p === s.forehand && s.contract.type === 'normal' && !s.passed.length ? 'normal' : 'pass' });
          s.passed.push(p);
          nextBidder(s);
        } else {
          s.asked.push(p);
          const mate = (p + 2) % 4;
          if (s.asked.length < 2) s.turn = mate;
          else startPlay(s);
        }
        break;
      case 'exchange': {
        const jack = s.trump * 5 + J;
        s.hands[p].splice(s.hands[p].indexOf(jack), 1, s.trumpCard);
        s.known[p].push(s.trumpCard);
        s.talon[0] = jack;
        s.trumpCard = jack;
        said.push({ p, say: 'exchange' });
        break;
      }
      case 'close': {
        const other = 1 - p;
        s.closed = true;
        s.closer = p;
        // What the closer stands to win is fixed by the opponent's position right now.
        s.closeValue = !s.tricks[other] ? 3 : s.points[other] < 33 ? 2 : 1;
        s.closeBlank = !s.tricks[other];
        said.push({ p, say: 'close' });
        break;
      }
      case 'play':
        play(s, p, m.c, said, m);
        break;
      case 'declare':
        claim(s, p, 'points');
        break;
      case 'settle':
        settle(s);
        break;
    }
    return said;
  }

  function nextBidder(s) {
    for (let i = 1; i <= 4; i++) {
      const q = (s.turn + i) % 4;
      if (q === s.contract.by && s.contract.type !== 'normal') return endBidding(s);
      if (!s.passed.includes(q) && bidsFor(s, q).length) {
        s.turn = q;
        return undefined;
      }
    }
    return endBidding(s);
  }
  function endBidding(s) {
    if (!CONTRACTS[s.contract.type].trump) s.trump = NO_TRUMP;
    // A Farben-Gang or Herren-Schnapser is shown, not played: it has already been made.
    if (CONTRACTS[s.contract.type].shown) return finish(s, team(s.contract.by), 'contract');
    s.phase = 'kontra';
    s.turn = (s.contract.by + 1) % 4;
  }
  // Who leads the first trick: forehand, unless the other side announced, or there are no trumps.
  const firstLead = (s) => (CONTRACTS[s.contract.type].trump && team(s.contract.by) === team(s.forehand) ? s.forehand : s.contract.by);
  function startPlay(s) {
    s.phase = 'play';
    s.leader = firstLead(s);
    s.turn = s.leader;
  }

  const drop = (list, c) => {
    const i = list.indexOf(c);
    if (i >= 0) list.splice(i, 1);
  };

  // quiet: lead a king or queen without announcing the marriage.
  // declare: announce it and declare 66 in the same breath.
  function play(s, p, c, said, { quiet, declare } = {}) {
    const mate = quiet ? null : marriageMate(s, p, c);
    if (strict(s) && s.trick.length) learn(s, p, c);
    drop(s.hands[p], c);
    drop(s.known[p], c);
    s.trick.push({ p, c });
    if (mate !== null) {
      const worth = suit(c) === s.trump ? 40 : 20;
      const t = team(p);
      if (!s.known[p].includes(mate)) s.known[p].push(mate); // (known already if it was swapped for the jack)
      s.marriages = (s.marriages || []).concat({ p, suit: suit(c), worth });
      if (s.tricks[t] || (s.n === 4 && s.tricks[t + 2])) s.points[t] += worth;
      else s.pending[t] += worth; // counts once this side has a trick
      said.push({ p, say: 'marriage', worth });
      if (counts(s, p) && s.contract.type === 'normal') {
        if (declare) return claim(s, p, 'marriage');
      } else if (s.points[t] >= 66) return finish(s, t, 'marriage');
    }
    if (s.trick.length === trickSize(s)) s.phase = 'settle';
    else s.turn = nextPlayer(s, p);
    return undefined;
  }

  // Under strict rules, every card played also shows what that player does not hold.
  function learn(s, p, c) {
    const led = suit(s.trick[0].c);
    const z = tenHigh(s);
    const top = best(s.trick, s.trump, z).c;
    const cap = s.cap[p];
    const limit = (x, r) => { cap[x] = Math.min(cap[x], r); };
    if (suit(c) === led) {
      // (In a Zehner-Gang the order is different, so only missing suits are noted.)
      if (!z && suit(top) === led && rank(c) < rank(top)) limit(led, rank(top));
    } else {
      limit(led, -1);
      if (s.trump !== NO_TRUMP) {
        if (suit(c) !== s.trump) limit(s.trump, -1);
        else if (suit(top) === s.trump && rank(c) < rank(top)) limit(s.trump, rank(top));
      }
    }
  }

  function settle(s) {
    const w = best(s.trick, s.trump, tenHigh(s)).p;
    const t = team(w);
    s.points[t] += s.trick.reduce((a, x) => a + points(x.c), 0) + s.pending[t];
    s.pending[t] = 0;
    s.tricks[w]++;
    s.taken = s.taken.concat({ w, cards: s.trick.map((x) => x.c), players: s.trick.map((x) => x.p) });
    s.trick = [];
    s.leader = w;
    s.turn = w;
    s.phase = 'play';

    if (s.contract.type !== 'normal') return settleContract(s, w);
    // Counting for yourself, you have to notice it, except after the very last trick.
    if (s.points[t] >= 66 && !(counts(s, w) && s.hands[w].length)) return finish(s, t, 'points');
    if (s.n === 2 && !s.closed && s.talon.length) {
      const first = s.talon.pop();
      s.hands[w].push(first);
      const last = s.talon.pop();
      s.hands[1 - w].push(last);
      if (s.log) s.log = s.log.concat({ draw: [[w, first], [1 - w, last]] });
      if (last === s.trumpCard) s.known[1 - w].push(last);
    }
    if (!s.hands[w].length) {
      if (s.closed) return finish(s, 1 - s.closer, 'closed');
      return finish(s, t, 'last');
    }
    return undefined;
  }

  function settleContract(s, w) {
    const { type, by } = s.contract;
    const done = s.taken.length;
    const mine = team(by);
    if (CONTRACTS[type].beggar) {
      if (w === by) return finish(s, 1 - mine, 'contract');
      return done === 5 ? finish(s, mine, 'contract') : undefined;
    }
    if (!ownTrick(s, w)) return finish(s, 1 - mine, 'contract');
    if (CONTRACTS[type].three) {
      if (s.points[mine] >= 66) return finish(s, mine, 'contract');
      return done === 3 ? finish(s, 1 - mine, 'contract') : undefined;
    }
    return done === 5 ? finish(s, mine, 'contract') : undefined;
  }

  // Player p says they have 66. If they are short, the other side wins.
  function claim(s, p, why) {
    const t = team(p);
    if (s.points[t] >= 66) return finish(s, t, why);
    return finish(s, 1 - t, 'false', p);
  }

  // by: who declared 66 without having it.
  function finish(s, winner, why, by = null) {
    const loser = 1 - winner;
    const loserTricks = s.tricks[loser] + (s.n === 4 ? s.tricks[loser + 2] : 0);
    let value;
    let reason = why;
    if (s.contract.type !== 'normal') {
      value = CONTRACTS[s.contract.type].value;
      // A marriage can complete a Schnapser.
      reason = winner === team(s.contract.by) ? 'made' : 'failed';
    } else if (s.closed) {
      value = winner === s.closer ? s.closeValue : s.closeBlank ? 3 : 2;
      reason = winner === s.closer || why === 'false' ? why : 'closed';
    } else if (why === 'false' && s.n === 4 && on(s, 'claimAsIf')) {
      // House rule (pagat.com): the others score what the claim would have been worth.
      value = !sideTricks(s, winner) ? 3 : s.points[winner] < 33 ? 2 : 1;
    } else if (why === 'false') value = sideTricks(s, winner) ? 2 : 3;
    else if (why === 'last') value = 1;
    else value = !loserTricks ? 3 : s.points[loser] < 33 ? 2 : 1;
    s.phase = 'over';
    s.result = { winner, value: value * s.mult, reason, loserTricks, by };
  }

  window.Schnapsen = {
    SUITS, CONTRACTS, TARGET, NO_TRUMP, J, Q, K, TEN, ACE,
    suit, rank, points, team, deal, clone, strict, sitsOut, best, beats, legalCards, legalMoves, tenHigh, power, firstLead,
    marriageMate, canExchange, canClose, canDeclare, counts, bidsFor, apply, ownTrick,
  };
})();
