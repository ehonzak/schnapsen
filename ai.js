// Computer players. They only use what their seat could know: their own hand, the cards
// already played, and what opponents have shown. Hidden cards are guessed by dealing the
// unseen ones out at random, many times, and playing each guess through.
(function () {
  'use strict';
  const G = window.Schnapsen;
  const { suit, rank, points, team } = G;

  // ---- guessing the hidden cards ----

  // Could anyone sensibly announce this from this hand? Used to decide what to announce,
  // and to guess what an opponent who announced it is holding.
  function plausible(type, hand, trump) {
    const aces = hand.filter((c) => rank(c) === G.ACE).length;
    const trumps = hand.filter((c) => suit(c) === trump).length;
    const tens = hand.filter((c) => rank(c) === G.TEN).length;
    if (type === 'gang') return aces >= 2;
    if (type === 'zehner') return tens >= 2;
    if (type === 'bauern' || type === 'kontraBauern') return trumps >= 3;
    if (type === 'schnapser' || type === 'kontraSchnapser') return trumps + aces >= 3;
    if (type === 'zusammen') return trumps + aces >= 2; // the partner brings the rest
    if (type === 'bettler') return hand.filter((c) => rank(c) <= G.K).length >= 4;
    if (type === 'asBettler') return aces >= 1 && hand.filter((c) => rank(c) <= G.K).length >= 3;
    return true;
  }

  const ASKS = 4.5; // what it takes to ask (on lead): a 40 in trumps with one more trump or ace
  // What a hand brings to a Schnapser played together: trumps and aces, the trump ten half, and
  // marriages, as either partner may announce them: a 40 hoping for the partner's ace is the classic.
  function together(hand, trump) {
    const has = (c) => hand.includes(c);
    let x = hand.filter((c) => suit(c) === trump || rank(c) === G.ACE).length + (has(trump * 5 + G.TEN) ? 0.5 : 0);
    for (let k = 0; k < 4; k++) if (has(k * 5 + G.K) && has(k * 5 + G.Q)) x += k === trump ? 1.5 : 0.5;
    return x;
  }

  // How likely is a player to announce this with this hand (as held when bidding)? Measured on
  // Hard's own bidding over a few thousand deals, with a little left for anyone who bids
  // otherwise. Hard uses it to guess the hand of whoever announced, which makes far better
  // sense of a Gang than "two aces or more": a Gang is nearly always three or more sure tricks.
  function announces(type, hand, trump) {
    const count = (f) => hand.filter(f).length;
    const aces = count((c) => rank(c) === G.ACE);
    if (type === 'gang') {
      let sure = 0; // cards from the top of each suit down, without a gap
      for (let x = 0; x < 4; x++) {
        let top = G.ACE;
        hand.filter((c) => suit(c) === x).map(rank).sort((a, b) => b - a).forEach((r) => { if (r === top) { sure++; top--; } });
      }
      return aces < 2 ? 0 : [0.01, 0.01, 0.02, 0.08, 0.35, 0.8][sure];
    }
    const strength = count((c) => suit(c) === trump) + aces + (hand.includes(trump * 5 + G.TEN) ? 0.5 : 0);
    if (type === 'schnapser') return strength < 3 ? 0.005 : strength < 4 ? 0.02 : strength < 4.5 ? 0.15 : strength < 5.5 ? 0.5 : 0.7;
    if (type === 'bauern') return strength < 5 ? 0.005 : strength < 5.5 ? 0.05 : strength < 6 ? 0.2 : 0.8;
    if (type === 'zusammen') { const x = together(hand, trump); return x < 3 ? 0.01 : x < 3.5 ? 0.05 : x < 4.5 ? 0.3 : 0.5; } // (a first guess)
    if (type === 'bettler') {
      const high = count((c) => rank(c) === G.TEN || rank(c) === G.K);
      return aces ? 0.02 : high <= 1 ? 1 : high === 2 ? 0.3 : 0.05;
    }
    return plausible(type, hand, trump) ? 1 : 0.02;
  }

  // How likely are the others, with the hands in this guess, to have bid as they did? Each
  // announcement counts as above; each pass as not announcing anything they could have; and
  // forehand, having named trumps, holds at least one and is likelier to hold more.
  // The hands are taken as they were when bidding: what they hold now and what they have played.
  function bidding(s, me, g) {
    const log = s.log;
    if (!log) return 1;
    const held = g.hands.map((h) => h.slice());
    s.taken.forEach((t) => t.cards.forEach((c, i) => held[t.players[i]].push(c)));
    s.trick.forEach((t) => held[t.p].push(t.c));
    let w = 1;
    let now = { type: 'normal', by: s.forehand };
    let asking = null; // asked of a partner, and announced only if they say yes
    for (const e of log) {
      if (e.phase === 'ask') {
        if (e.m.t === 'agree') now = asking;
        continue;
      }
      if (e.phase !== 'trump' && e.phase !== 'bid') continue; // (passes in the kontra round only mean no kontra)
      const ask = !!(e.m && e.m.t === 'bid' && G.CONTRACTS[e.m.type].ask);
      if (ask) asking = { type: e.m.type, by: e.p };
      if (e.p === me) {
        if (e.m && e.m.t === 'bid' && !ask) now = { type: e.m.type, by: e.p };
        continue;
      }
      const hand = held[e.p];
      if (e.m.t === 'trump' && e.m.suit !== 'turn') {
        const trumps = hand.filter((c) => suit(c) === e.m.suit).length;
        if (!trumps) return 0;
        w *= Math.min(1, 0.4 + 0.2 * trumps);
      } else if (e.m.t === 'bid') {
        w *= announces(e.m.type, hand, s.chosen);
        if (!ask) now = { type: e.m.type, by: e.p };
      } else if (e.m.t === 'pass') { // (people do sometimes keep quiet with a good hand)
        for (const type of G.bidsFor({ ...s, hands: held, contract: now, trump: s.chosen }, e.p)) {
          if (!G.CONTRACTS[type].shown) w *= 1 - 0.85 * announces(type, hand, s.chosen);
        }
      }
      if (!w) return 0;
    }
    return w;
  }

  let reading = false; // Hard: guesses fit what the others announced and how they played
  function guess(s, me) {
    const g = G.clone(s);
    g.log = null; // the play-throughs keep no record
    g.manual = false; // in the play-throughs everyone notices their 66
    const { type, by } = s.contract;
    const shown = s.trick.filter((t) => t.p === by).map((t) => t.c);
    // Medium only checks an announcement before the first trick; Hard keeps it in mind, with the
    // cards the announcer has played since.
    const announced = type !== 'normal' && by !== me && (reading || !s.taken.length);
    const played = [];
    s.taken.forEach((t) => t.cards.forEach((c, i) => { if (t.players[i] === by) played.push(c); }));
    const seen = new Set(s.hands[me]);
    for (const t of s.taken) t.cards.forEach((c) => seen.add(c));
    s.trick.forEach((t) => seen.add(t.c));
    if (s.n === 2 && s.talon.length) seen.add(s.trumpCard);
    const others = s.hands.map((_, p) => p).filter((p) => p !== me);
    others.forEach((p) => s.known[p].forEach((c) => seen.add(c)));
    const unseen = [];
    for (let c = 0; c < 20; c++) if (!seen.has(c)) unseen.push(c);

    const tries = reading && s.n === 4 ? 120 : 24;
    let fallback = null;
    for (let attempt = 0; attempt < tries; attempt++) {
      const pool = unseen.slice();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      let ok = true;
      const fits = (p, c) => rank(c) <= s.cap[p][suit(c)];
      // Deal to the most restricted player first.
      const order = others.slice().sort((a, b) =>
        pool.filter((c) => fits(a, c)).length - pool.filter((c) => fits(b, c)).length);
      for (const p of order) {
        const hand = s.known[p].slice();
        for (let i = pool.length - 1; i >= 0 && hand.length < s.hands[p].length; i--) {
          if (attempt === tries - 1 || fits(p, pool[i])) hand.push(pool.splice(i, 1)[0]);
        }
        if (hand.length < s.hands[p].length) { ok = false; break; }
        g.hands[p] = hand;
      }
      if (!ok) continue;
      if (s.talon.length) g.talon = s.n === 2 ? [s.trumpCard, ...pool] : pool;
      if (reading && s.n === 4) {
        // Keep a guess as often as the others, holding it, would have bid as they did.
        const w = bidding(s, me, g);
        if (Math.random() >= w) {
          if (!fallback || w > fallback.w) fallback = { w, g: { ...g, hands: g.hands.map((h) => h.slice()), talon: g.talon.slice() } };
          continue;
        }
      } else if (announced && attempt < 20 && !plausible(type, g.hands[by].concat(shown), s.chosen)) continue;
      return g;
    }
    return fallback ? fallback.g : g;
  }

  // ---- reading the play (Hard) ----

  // How well does a guess fit everything that happened this deal? The deal is played again from
  // the start with the guessed cards, and every move the others made is held against it:
  //  - a move that would have been impossible, or a marriage that would have been announced
  //    and was not (or the other way round), rules the guess out (0);
  //  - a card that a sensible player would have chosen with that hand makes it likelier, any
  //    other card less likely; open: how much the others' choices are put down to chance;
  //  - not swapping the trump jack while holding it makes it less likely.
  // Only what this seat saw is used: its own cards, and every move, which all can see.
  // In Schnapsen the guess also has to say when the other drew each card.
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  function weigh(s, me, g, open) {
    const log = s.log;
    if (!log || log.length < 2) return 1;
    const r = s.n === 2 ? startTwo(s, me, g) : startFour(s, me, g);
    if (!r) return 0;
    let w = 1;
    let said = 0; // marriages announced so far, which the replay must match
    for (let i = r.from; i < log.length; i++) {
      const e = log[i];
      if (e.draw || !e.m || !['play', 'exchange', 'close', 'declare'].includes(e.m.t)) continue;
      while (r.phase === 'settle') G.apply(r, { t: 'settle' });
      if (r.phase !== 'play' || r.turn !== e.p) return 0;
      const { m, p } = e;
      if (m.t === 'play') {
        const cards = G.legalCards(r, p);
        if (!cards.includes(m.c)) return 0;
        if (p !== me) {
          if (G.canExchange(r, p)) w *= 0.25;
          if (cards.length > 1) w *= open / cards.length + (quickCard(r) === m.c ? 1 - open : 0);
        }
      } else if (m.t === 'exchange' && !G.canExchange(r, p)) return 0;
      else if (m.t === 'close' && !G.canClose(r, p)) return 0;
      G.apply(r, m);
      const ms = r.marriages || [];
      if (ms.length > said) {
        const real = (s.marriages || [])[said];
        if (!real || real.p !== ms[said].p || real.suit !== ms[said].suit) return 0;
        said = ms.length;
      }
    }
    return said === (s.marriages || []).length ? w : 0;
  }

  // The deal as it was dealt, with the other's cards from the guess (Schnapsen).
  function startTwo(s, me, g) {
    const log = s.log;
    const first = log[0];
    if (!first.dealt) return null;
    const other = 1 - me;
    // What everyone saw: the face-up trump, each swap of the jack for it, and who drew it last.
    let face = first.trumpCard;
    let left = 10; // cards in the pile
    const leave = []; // the other's cards that left their hand: { c, at }
    const seen = []; // cards they got where everyone could see: { c, at }
    const slots = [-1, -1, -1, -1, -1]; // when each card they got unseen came to them
    const mine = []; // the cards drawn, in order: [player, card or null]
    log.forEach((e, i) => {
      if (e.draw) {
        left -= 2;
        e.draw.forEach(([q, c], k) => {
          if (q === me) mine.push([q, c]);
          else if (!left && k === 1) { mine.push([q, face]); seen.push({ c: face, at: i }); } // the face-up card, last of all
          else { mine.push([q, null]); slots.push(i); }
        });
      } else if (e.m && e.m.t === 'play' && e.p === other) leave.push({ c: e.m.c, at: i });
      else if (e.m && e.m.t === 'exchange') {
        const jack = suit(first.trumpCard) * 5 + G.J;
        if (e.p === other) {
          leave.push({ c: jack, at: i });
          seen.push({ c: face, at: i });
        }
        face = jack;
      }
    });
    // Every card they held, each time they held it (a swapped jack can come back as the last card),
    // except those they got in plain sight, needs a time it came to them.
    const held = leave.concat(g.hands[other].map((c) => ({ c, at: Infinity })));
    for (const x of seen) {
      const match = held.filter((h) => h.c === x.c && h.at > x.at).sort((a, b) => a.at - b.at)[0];
      if (!match) return null;
      held.splice(held.indexOf(match), 1);
    }
    if (held.length !== slots.length) return null;
    const free = slots.map((t, k) => k);
    const at = new Array(slots.length).fill(null);
    const gone = held.filter((h) => h.at < Infinity).sort((a, b) => a.at - b.at);
    for (const h of gone) {
      const ok = free.filter((k) => slots[k] < h.at);
      if (!ok.length) return null;
      const k = ok[Math.floor(Math.random() * ok.length)];
      at[k] = h.c;
      free.splice(free.indexOf(k), 1);
    }
    const rest = shuffle(held.filter((h) => h.at === Infinity).map((h) => h.c));
    free.forEach((k, i) => { at[k] = rest[i]; });
    // Put the pile back together: the draws come off the top in order, the cards still in it below.
    let next = 5;
    const drawn = mine.map(([q, c]) => (c === null ? at[next++] : c));
    if (!left) drawn.pop(); // the face-up card is the bottom of the pile
    const r = G.deal(2, s.dealer);
    r.log = null;
    r.manual = s.manual;
    r.hands = [];
    r.hands[me] = first.dealt[me].slice();
    r.hands[other] = at.slice(0, 5);
    r.trumpCard = first.trumpCard;
    r.trump = suit(first.trumpCard);
    r.talon = [first.trumpCard, ...(left ? g.talon.slice(1) : []), ...drawn.reverse()];
    r.from = 1;
    return r;
  }

  // The deal as it was when the first card was played, with the others' cards from the guess.
  function startFour(s, me, g) {
    const log = s.log;
    let from = log.findIndex((e) => e.m && e.m.t === 'play');
    if (from < 0) from = log.length;
    const r = G.clone(s);
    r.log = null;
    r.hands = g.hands.map((h) => h.slice());
    s.taken.forEach((t) => t.cards.forEach((c, i) => r.hands[t.players[i]].push(c)));
    s.trick.forEach((t) => r.hands[t.p].push(t.c));
    Object.assign(r, {
      trick: [], taken: [], tricks: [0, 0, 0, 0], points: [0, 0], pending: [0, 0], marriages: [],
      known: [[], [], [], []], cap: r.hands.map(() => [4, 4, 4, 4]), phase: 'play', result: null, from,
    });
    r.leader = r.turn = G.firstLead(r);
    return r;
  }

  // ---- quick judgement, used by itself on Easy and inside every play-through ----

  const low = (cards, trump) => cards.reduce((a, b) => {
    const cost = (c) => points(c) + (suit(c) === trump ? 8 : 0);
    return cost(b) < cost(a) ? b : a;
  });
  const high = (cards) => cards.reduce((a, b) => (points(b) > points(a) ? b : a));

  function quickCard(s) {
    const p = s.turn;
    const cards = G.legalCards(s, p);
    if (cards.length === 1) return cards[0];
    const hand = s.hands[p];
    const type = s.contract.type;
    const paired = (c) => (rank(c) === G.K || rank(c) === G.Q)
      && hand.includes(suit(c) * 5 + (rank(c) === G.K ? G.Q : G.K));
    const z = G.tenHigh(s); // Zehner-Gang: the ten is top, the ace bottom

    const lowest = (list) => list.reduce((a, b) => (rank(b) < rank(a) ? b : a));
    const highest = (list) => list.reduce((a, b) => (rank(b) > rank(a) ? b : a));
    if (G.CONTRACTS[type].beggar && p !== s.contract.by) {
      // Against a Bettler: make them take a trick. Lead low in a suit they still hold,
      // stay under their card, and throw away high cards once the trick is out of their reach.
      const by = s.contract.by;
      const theirs = s.trick.find((t) => t.p === by);
      if (!s.trick.length) {
        const open = cards.filter((c) => s.cap[by][suit(c)] >= 0);
        return lowest(open.length ? open : cards);
      }
      const top = G.best(s.trick, s.trump);
      if (theirs && top.p === by) {
        const under = cards.filter((c) => !G.beats(c, top.c, s.trump));
        return under.length ? highest(under) : lowest(cards);
      }
      if (theirs) return highest(cards); // someone is already over them: this trick is lost for them anyway
      // They play after us: a low card leaves them room to have to go over it.
      return lowest(cards);
    }
    if (G.CONTRACTS[type].beggar) {
      if (!s.trick.length) return lowest(cards);
      const top = G.best(s.trick, s.trump).c;
      const losing = cards.filter((c) => !G.beats(c, top, s.trump));
      return losing.length ? losing.reduce((a, b) => (rank(b) > rank(a) ? b : a))
        : cards.reduce((a, b) => (rank(b) < rank(a) ? b : a));
    }

    // Announced a Schnapser, Gang and the like: every trick has to be won, so lead strength.
    // (A boss king with its queen in hand still announces the marriage as it is led.)
    if (!s.trick.length && type !== 'normal' && (p === s.contract.by || (G.CONTRACTS[type].together && team(p) === team(s.contract.by)))) {
      const gone = new Set(hand);
      s.taken.forEach((t) => t.cards.forEach((c) => gone.add(c)));
      const top = (c) => [0, 1, 2, 3, 4].every((r) => G.power(suit(c) * 5 + r, z) <= G.power(c, z) || gone.has(suit(c) * 5 + r));
      const strongest = (list) => list.reduce((a, b) => (G.power(b, z) * 20 + points(b) > G.power(a, z) * 20 + points(a) ? b : a));
      const boss = cards.filter(top);
      const trumps = cards.filter((c) => suit(c) === s.trump);
      // Together: show the 40 first, its queen led into the partner's hoped-for ace.
      const forty = s.trump * 5 + G.Q;
      if (G.CONTRACTS[type].together && cards.includes(forty) && G.marriageMate(s, p, forty) !== null) return forty;
      if (boss.some((c) => suit(c) === s.trump)) return strongest(boss.filter((c) => suit(c) === s.trump));
      if (boss.length) return strongest(boss);
      return strongest(trumps.length ? trumps : cards);
    }

    if (!s.trick.length) {
      const marriages = cards.filter((c) => rank(c) === G.Q && G.marriageMate(s, p, c) !== null);
      if (marriages.length) return marriages.find((c) => suit(c) === s.trump) ?? marriages[0];
      if (G.strict(s)) {
        // Cash cards nothing can beat, longest strength first.
        const gone = new Set(hand);
        s.taken.forEach((t) => t.cards.forEach((c) => gone.add(c)));
        const boss = cards.filter((c) => {
          for (let r = 0; r < 5; r++) if (G.power(suit(c) * 5 + r, z) > G.power(c, z) && !gone.has(suit(c) * 5 + r)) return false;
          return true;
        });
        const trumps = boss.filter((c) => suit(c) === s.trump);
        if (trumps.length) return trumps[0];
        if (boss.length) return high(boss);
      }
      const plain = cards.filter((c) => suit(c) !== s.trump && !paired(c));
      return low(plain.length ? plain : cards, s.trump);
    }

    const top = G.best(s.trick, s.trump, z);
    const pot = s.trick.reduce((a, t) => a + points(t.c), 0);
    const winners = cards.filter((c) => G.beats(c, top.c, s.trump, z));
    if (s.n === 4 && team(top.p) === team(p) && (type === 'normal' || G.CONTRACTS[type].together)) {
      // Partner is winning: feed points if nobody can still beat them, else stay cheap.
      const lastSeat = s.trick.length === 3;
      return lastSeat || rank(top.c) === G.ACE ? high(cards) : low(cards, s.trump);
    }
    if (winners.length) {
      const plain = winners.filter((c) => suit(c) !== s.trump);
      if (plain.length) return G.strict(s) ? high(plain) : high(plain.filter((c) => !paired(c)).length ? plain.filter((c) => !paired(c)) : plain);
      const cheap = low(winners, NaN);
      if (G.strict(s) || pot >= 10 || (points(cheap) <= 3 && pot >= 4 && !paired(cheap))) return cheap;
    }
    const losers = cards.filter((c) => !winners.includes(c));
    const safe = losers.filter((c) => !paired(c));
    return low(safe.length ? safe : losers.length ? losers : cards, s.trump);
  }

  // ---- playing a guess through ----

  const worth = (s) => (s.result.winner === 0 ? s.result.value : -s.result.value);
  const cardsLeft = (s) => Math.max(...s.hands.map((h) => h.length));
  let nodes = 0;

  // Perfect play with all cards known. Team 0 wants a high value, team 1 a low one.
  function solve(s, alpha, beta) {
    while (s.phase === 'settle') G.apply(s, { t: 'settle' });
    if (s.phase === 'over') return worth(s);
    if (--nodes < 0) return playOut(s, 0);
    const cards = G.legalCards(s, s.turn);
    if (cards.length > 1) cards.sort((a, b) => points(b) - points(a));
    const max = team(s.turn) === 0;
    let bestValue = max ? -99 : 99;
    for (const c of cards) {
      const next = cards.length === 1 ? s : G.clone(s);
      G.apply(next, { t: 'play', c });
      const v = solve(next, alpha, beta);
      if (max) {
        if (v > bestValue) bestValue = v;
        if (v > alpha) alpha = v;
      } else {
        if (v < bestValue) bestValue = v;
        if (v < beta) beta = v;
      }
      if (alpha >= beta) break;
    }
    return bestValue;
  }

  // The same for Schnapsen once the pile is closed or empty, which is where Hard spends most of its
  // time. Hands are bit masks and nothing is copied, so it is about 14 times as fast as solve and
  // needs no limit. Only for a player on lead, with no announcement.
  // The rules are written out again here: keep them in step with engine.js.
  const VALUE = [2, 3, 4, 10, 11];
  // Masks cannot hold a card twice. A deal saved by an older version may have one listed twice in
  // s.known, and so in a guess: those few go to solve.
  const distinct = (s) => {
    let seen = 0;
    for (const h of s.hands) for (const c of h) { if (seen & (1 << c)) return false; seen |= 1 << c; }
    return true;
  };
  let two = null; // the deal being solved: { trump, closed, closer, closeValue, closeBlank }
  function solveTwo(s) {
    two = s;
    const mask = (h) => h.reduce((m, c) => m | (1 << c), 0);
    const p = s.turn;
    const q = 1 - p;
    return leadTwo(p, mask(s.hands[p]), mask(s.hands[q]), s.points[p], s.points[q],
      s.pending[p], s.pending[q], s.tricks[p], s.tricks[q], -99, 99);
  }
  // w wins, and the loser has these tricks and points; last: by the last trick, without 66.
  function scoreTwo(w, tricks, pts, last) {
    let v;
    if (two.closed) v = w === two.closer ? two.closeValue : two.closeBlank ? 3 : 2;
    else v = last ? 1 : !tricks ? 3 : pts < 33 ? 2 : 1;
    return w ? -v : v;
  }
  // p leads. Each pair is the leader's and the other's: hands, points, marriages not yet
  // counted, tricks.
  function leadTwo(p, hand, other, pts, pts2, wait, wait2, won, won2, alpha, beta) {
    let bestValue = p ? 99 : -99;
    for (let r = 4; r >= 0; r--) {
      for (let x = 0; x < 4; x++) {
        const c = x * 5 + r;
        if (!(hand & (1 << c))) continue;
        let now66 = pts;
        let waiting = wait;
        if ((r === G.K && hand & (1 << (c - 1))) || (r === G.Q && hand & (1 << (c + 1)))) {
          const worth = x === two.trump ? 40 : 20;
          if (won) now66 += worth;
          else waiting += worth;
        }
        const v = now66 > pts && now66 >= 66 ? scoreTwo(p, won2, pts2, false)
          : replyTwo(p, hand ^ (1 << c), other, now66, pts2, waiting, wait2, won, won2, c, alpha, beta);
        if (p ? v < bestValue : v > bestValue) bestValue = v;
        if (p) beta = Math.min(beta, v);
        else alpha = Math.max(alpha, v);
        if (alpha >= beta) return bestValue;
      }
    }
    return bestValue;
  }
  // The other answers the card led (hand is what the leader has left), and the trick is taken in.
  function replyTwo(p, hand, other, pts, pts2, wait, wait2, won, won2, led, alpha, beta) {
    const q = 1 - p;
    const x = Math.floor(led / 5);
    const trump = two.trump;
    const higher = ~((2 << led) - 1);
    const follow = other & (31 << (x * 5)); // follow suit, with a higher card if you can
    const cards = follow ? (follow & higher) || follow : (other & (31 << (trump * 5))) || other;
    let bestValue = q ? 99 : -99;
    for (let r = 4; r >= 0; r--) {
      for (let y = 0; y < 4; y++) {
        const c = y * 5 + r;
        if (!(cards & (1 << c))) continue;
        const left = other ^ (1 << c);
        const pot = VALUE[r] + VALUE[led % 5];
        let v;
        if (y === x ? c > led : y === trump) {
          const sum = pts2 + pot + wait2;
          if (sum >= 66) v = scoreTwo(q, won, pts, false);
          else if (!left) v = two.closed ? scoreTwo(1 - two.closer) : scoreTwo(q, won, pts, true);
          else v = leadTwo(q, left, hand, sum, pts, 0, wait, won2 + 1, won, alpha, beta);
        } else {
          const sum = pts + pot + wait;
          if (sum >= 66) v = scoreTwo(p, won2, pts2, false);
          else if (!left) v = two.closed ? scoreTwo(1 - two.closer) : scoreTwo(p, won2, pts2, true);
          else v = leadTwo(p, hand, left, sum, pts2, 0, wait2, won + 1, won2, alpha, beta);
        }
        if (q ? v < bestValue : v > bestValue) bestValue = v;
        if (q) beta = Math.min(beta, v);
        else alpha = Math.max(alpha, v);
        if (alpha >= beta) return bestValue;
      }
    }
    return bestValue;
  }

  // Quick judgement until few enough cards remain, then perfect play.
  function playOut(s, depth) {
    for (;;) {
      if (s.phase === 'over') return worth(s);
      if (s.phase === 'settle') G.apply(s, { t: 'settle' });
      else if (depth && G.strict(s) && !s.trick.length && cardsLeft(s) <= depth) {
        if (s.n === 2 && distinct(s)) return solveTwo(s);
        nodes = 4000;
        return solve(s, -99, 99);
      } else {
        // On Hard, players in the play-throughs also swap the trump jack, and close the pile when
        // they can count on 66 (see closeWorth): Hard expects that of its opponent too.
        if (smart && s.n === 2 && !s.trick.length) {
          const p = s.turn;
          if (G.canExchange(s, p)) { G.apply(s, { t: 'exchange' }); continue; }
          if (G.canClose(s, p) && closeWorth(s, p) >= smart) { G.apply(s, { t: 'close' }); continue; }
        }
        G.apply(s, { t: 'play', c: quickCard(s) });
      }
    }
  }
  let smart = 0; // see playOut; the level's smart, while choosing a card in Schnapsen

  // Roughly what a player on lead would end up with if they closed the pile now: their points,
  // the cards nobody can beat (those outside trumps may still be trumped), and any marriage.
  function closeWorth(s, p) {
    if (!s.tricks[p]) return 0;
    const hand = s.hands[p];
    const gone = new Set(hand);
    s.taken.forEach((t) => t.cards.forEach((c) => gone.add(c)));
    const boss = (c) => [0, 1, 2, 3, 4].every((r) => r <= rank(c) || gone.has(suit(c) * 5 + r));
    let worth = s.points[p];
    for (const c of hand) if (boss(c)) worth += (points(c) + 3) * (suit(c) === s.trump ? 1 : 0.6);
    for (const c of hand) if (rank(c) === G.K && hand.includes(c - 1)) worth += (suit(c) === s.trump ? 40 : 20) * 0.8;
    return worth;
  }

  // ---- for the table talk ----

  // What player p makes of the card c just led, by their own hand: 1 glad, -1 not, 0 neither.
  // Glad when they can take the trick, or put points on a trick their partner is sure of;
  // not glad when a ten of theirs may be caught, or a marriage broken up.
  function likes(s, p, c) {
    const hand = s.hands[p];
    const st = suit(c);
    const gone = new Set(hand);
    s.taken.forEach((t) => t.cards.forEach((x) => gone.add(x)));
    s.trick.forEach((t) => gone.add(t.c));
    const top = (x) => [0, 1, 2, 3, 4].every((r) => r <= rank(x) || gone.has(suit(x) * 5 + r));
    const follow = hand.filter((x) => suit(x) === st);
    const trumps = hand.filter((x) => suit(x) === s.trump);
    if (follow.some((x) => rank(x) === G.TEN && !hand.includes(st * 5 + G.ACE) && !gone.has(st * 5 + G.ACE))) return -1;
    if (follow.length === 2 && follow.includes(st * 5 + G.K) && follow.includes(st * 5 + G.Q)) return -1;
    if (st === s.trump) return trumps.length >= 3 || trumps.some(top) ? 1 : 0;
    if (follow.some((x) => top(x) && points(x) >= 10)) return 1; // theirs, whatever comes
    if (top(c) && follow.some((x) => points(x) >= 4)) return 1; // points on the partner's trick
    if (!follow.length && trumps.length) return 1; // a trump takes it
    return 0;
  }

  // What player me can work out about the hidden cards, for the table talk: from deals that fit
  // all they have seen (and with read, the bidding), how likely each other player holds each card,
  // and how the deal ends for their side with each card in the others' hands or not.
  // Returns { held: { card: [chance by player] }, win, split: { card: [wins, times, wins, times] } }:
  // split counts first the guesses with the card on the other side, then the rest.
  function outlook(s, me, samples = 40, read = false) {
    const keep = [reading, smart];
    reading = read && s.n === 4;
    smart = 0;
    const held = {};
    const split = {};
    let wins = 0;
    try {
      for (let i = 0; i < samples; i++) {
        const g = guess(s, me);
        const owner = new Map();
        g.hands.forEach((h, p) => { if (p !== me) h.forEach((c) => owner.set(c, p)); });
        (g.talon || []).forEach((c) => { if (!owner.has(c)) owner.set(c, -1); });
        const won = playOut(g, 0) * (team(me) === 0 ? 1 : -1) > 0 ? 1 : 0;
        wins += won;
        for (const [c, p] of owner) {
          if (p >= 0) (held[c] = held[c] || s.hands.map(() => 0))[p] += 1 / samples;
          const x = (split[c] = split[c] || [0, 0, 0, 0]);
          const k = p >= 0 && team(p) !== team(me) ? 0 : 2;
          x[k] += won;
          x[k + 1] += 1;
        }
      }
    } finally {
      [reading, smart] = keep;
    }
    return { held, win: wins / samples, split };
  }

  // ---- choosing ----

  const LEVELS = {
    easy: { slips: 0.3, samples: 0, time: 0, depth: 0 },
    medium: { slips: 0.1, samples: 4, time: 60, depth: 2, careful: true },
    // more: a slow phone runs out of time well short of the samples, and then picks the wrong card
    // of two close ones more often (tested). A choice still in doubt goes on for up to this long, in
    // ms; the game shows a computer thinking longest over a close choice anyway (ui.js, thinking).
    hard: { slips: 0, samples: 400, time: 420, more: 1200, depth: 5, read: true, smart: 72 },
  };
  const now = () => performance.now();

  // How clear the last choice was: points between the best card and the next, or null if unknown.
  let margin = null;

  // Is the best card still in doubt? Every guess is played with every card, so the lead of the best
  // over the next best is taken guess by guess: in doubt while that lead is under two of its standard
  // errors, and the error is big enough to matter (over a hundredth of a game point).
  function unsure(options, ws, bonus) {
    const W = ws.reduce((a, b) => a + b, 0);
    const mean = (o) => o.sum / W + bonus(o);
    const [a, b] = options.slice().sort((x, y) => mean(y) - mean(x));
    const lead = mean(a) - mean(b);
    let spread = 0;
    let w2 = 0;
    ws.forEach((w, i) => {
      const d = a.vals[i] - b.vals[i] - (lead - bonus(a) + bonus(b));
      spread += w * d * d;
      w2 += w * w;
    });
    const se = Math.sqrt((spread / W) * w2) / W;
    return se > 0.01 && lead < 2 * se;
  }

  function chooseCard(s, level) {
    margin = null;
    const me = s.turn;
    const sign = team(me) === 0 ? 1 : -1;
    const cards = G.legalCards(s, me);
    if (Math.random() < level.slips) return { t: 'play', c: cards[Math.floor(Math.random() * cards.length)] };
    if (G.canExchange(s, me)) return { t: 'exchange' };
    if (!level.samples) return { t: 'play', c: quickCard(s) };

    const options = cards.map((c) => ({ c, close: false, sum: 0, vals: [] }));
    if (G.canClose(s, me)) cards.forEach((c) => options.push({ c, close: true, sum: 0, vals: [] }));
    if (options.length === 1) return { t: 'play', c: options[0].c };
    // Announcements end within a few tricks, so they are worth looking all the way through.
    const depth = s.n === 2 ? level.depth : s.contract.type !== 'normal' ? 5 : Math.min(level.depth, 4);
    smart = s.n === 2 ? level.smart || 0 : 0;
    const quick = quickCard(s);
    // What the score adds to the average of the play-throughs: closing is a risk they do not show,
    // and the plain choice wins a tie.
    const bonus = (o) => (o.close ? -0.25 : 0) + (o.c === quick && !o.close ? 0.02 : 0);
    const start = now();
    const end = start + level.time;
    const last = start + (level.more || level.time);
    let count = 0;
    let tries = 0;
    let total = 0; // the weights of the guesses used
    const ws = []; // and each of them
    let doubt = true;
    let checked = -8;
    while (count < level.samples && tries < level.samples * 4) {
      if (count >= 4 && now() >= end) {
        // Out of its usual time: only a choice still in doubt goes on (see LEVELS, more).
        if (now() >= last) break;
        if (count >= checked + 8) { doubt = unsure(options, ws, bonus); checked = count; }
        if (!doubt) break;
      }
      tries++;
      const g = guess(s, me);
      // Hard reads the play: a guess that could not have led to what happened is dropped. With four,
      // following suit is always strict, so s.cap already holds what the play tells (tested: no gain
      // from the replay there, only time).
      const w = level.read && s.n === 2 ? weigh(s, me, g, 1) : 1;
      if (!w && tries < level.samples * 4 - 4) continue;
      for (const o of options) {
        const t = G.clone(g);
        if (o.close) G.apply(t, { t: 'close' });
        G.apply(t, { t: 'play', c: o.c });
        const v = sign * playOut(t, depth);
        o.sum += (w || 1e-6) * v;
        o.vals.push(v);
      }
      total += w || 1e-6;
      ws.push(w || 1e-6);
      count++;
    }
    options.forEach((o) => {
      o.score = o.sum / total + bonus(o);
    });
    const pick = options.reduce((a, b) => (b.score > a.score ? b : a));
    margin = pick.score - Math.max(...options.filter((o) => o !== pick).map((o) => o.score));
    return pick.close ? { t: 'close' } : { t: 'play', c: pick.c };
  }

  function chooseTrump(s) {
    const hand = s.hands[s.turn];
    const score = [0, 1, 2, 3].map((x) => {
      const own = hand.filter((c) => suit(c) === x);
      if (!own.length) return -1;
      const ranks = own.map(rank);
      return own.length * 6 + own.reduce((a, c) => a + points(c), 0) * 0.5
        + (ranks.includes(G.K) && ranks.includes(G.Q) ? 9 : 0);
    });
    return { t: 'trump', suit: score.indexOf(Math.max(...score)) };
  }

  // How often would this announcement succeed, over many guessed deals?
  function chance(s, type, samples) {
    const me = s.turn;
    const hand = s.hands[me];
    if (G.CONTRACTS[type].shown) return 1; // only offered when the cards are already held
    if (!plausible(type, hand, s.chosen)) return 0;
    let made = 0;
    for (let i = 0; i < samples; i++) {
      const g = guess(s, me);
      g.contract = { type, by: me };
      if (!G.CONTRACTS[type].trump) g.trump = G.NO_TRUMP;
      g.phase = 'play';
      g.leader = g.turn = G.firstLead(g);
      nodes = 3000;
      const v = solve(g, -99, 99);
      if ((v > 0) === (team(me) === 0)) made++;
    }
    return made / samples;
  }

  // The play-throughs see every card, which flatters a Schnapser: one wrong lead and it fails.
  // Measured on Medium's own play, it makes about three in four only with trumps plus aces
  // (the trump ten counting half) of 5.5 or more, and leading the first trick. An As-Bettler
  // with a second ace, or with a ten beside its ace, fails more often than not.
  // A plain Bettler is only for a really low hand: no ace, and no more than one ten or king,
  // so that it stays a surprise and not every other deal.
  function strongEnough(s, type) {
    if (type === 'bettler') {
      const r = s.hands[s.turn].map(rank);
      const count = (x) => r.filter((y) => y === x).length;
      return !count(G.ACE) && count(G.TEN) + count(G.K) <= 1;
    }
    if (type === 'asBettler') {
      const hand = s.hands[s.turn];
      const aces = hand.filter((c) => rank(c) === G.ACE);
      return aces.length === 1 && !hand.includes(suit(aces[0]) * 5 + G.TEN);
    }
    if (!G.CONTRACTS[type].three) return true;
    const hand = s.hands[s.turn];
    const score = hand.filter((c) => suit(c) === s.chosen).length + hand.filter((c) => rank(c) === G.ACE).length
      + (hand.includes(s.chosen * 5 + G.TEN) ? 0.5 : 0);
    const leads = G.firstLead({ ...s, contract: { type, by: s.turn } }) === s.turn;
    // Together, the partner brings their half (and says no when they can't): a good hand is enough to ask.
    if (G.CONTRACTS[type].together) return together(hand, s.chosen) >= (leads ? ASKS : ASKS + 0.5);
    return score >= (leads ? 5.5 : 6.5);
  }

  function chooseBid(s, level) {
    if (!level.samples) return { t: 'pass' };
    const samples = level.time > 200 ? 40 : 14;
    let pick = { t: 'pass' };
    let bestGain = 2;
    for (const type of G.bidsFor(s, s.turn)) {
      if ((level.careful || type === 'bettler' || G.CONTRACTS[type].together) && !strongEnough(s, type)) continue;
      const p = chance(s, type, samples);
      const gain = (2 * p - 1) * G.CONTRACTS[type].value;
      if (p >= (G.CONTRACTS[type].beggar ? 0.8 : 0.72) && gain > bestGain) {
        bestGain = gain;
        pick = { t: 'bid', type };
      }
      // Asking costs nothing if the partner says no, and they only say yes with their half of it:
      // so ask with less, as long as nothing better is on.
      // (A 40 in trumps with the ten, hoping for the partner's trump ace, makes it about one time in three.)
      else if (G.CONTRACTS[type].ask && pick.t === 'pass' && p >= 0.25) pick = { t: 'bid', type };
    }
    return pick;
  }

  // A partner asks to play an announcement together (a Schnapser zusammen): yes if the two hands
  // look likely to make it, theirs taken to be one worth asking with (see together). Holding just
  // the card they are hoping for, the trump ace say, that is a yes. Easy goes by trumps and aces.
  function chooseAgree(s, level) {
    const { type, by } = s.asking;
    const me = s.turn;
    if (!level.samples) {
      const hand = s.hands[me];
      return { t: hand.filter((c) => suit(c) === s.chosen || rank(c) === G.ACE).length >= 2 ? 'agree' : 'refuse' };
    }
    const samples = level.time > 200 ? 40 : 20;
    let made = 0;
    let tried = 0;
    for (let i = 0; i < samples * 10 && tried < samples; i++) {
      const g = guess(s, me);
      if (together(g.hands[by], s.chosen) < ASKS && i < samples * 9) continue;
      tried++;
      g.contract = { type, by };
      g.asking = null;
      g.phase = 'play';
      g.leader = g.turn = G.firstLead(g);
      nodes = 3000;
      const v = solve(g, -99, 99);
      if ((v > 0) === (team(me) === 0)) made++;
    }
    // (The play-throughs see every card, which flatters a Schnapser: hence the high bar.)
    return { t: tried && made / tried >= 0.75 ? 'agree' : 'refuse' };
  }

  function chooseKontra(s, level) {
    if (!level.samples) return { t: 'pass' };
    const me = s.turn;
    const samples = level.time > 200 ? 40 : 14;
    const sign = team(me) === 0 ? 1 : -1;
    let wins = 0;
    for (let i = 0; i < samples; i++) {
      const g = guess(s, me);
      g.phase = 'play';
      g.leader = g.turn = G.firstLead(g);
      // Announcements are judged on best play; they usually end after a trick or two.
      nodes = 3000;
      const v = g.contract.type === 'normal' ? playOut(g, 4) : solve(g, -99, 99);
      if (sign * v > 0) wins++;
    }
    return { t: wins / samples >= (s.contract.type === 'normal' || team(s.contract.by) === team(me) ? 0.8 : 0.9) ? 'kontra' : 'pass' };
  }

  window.SchnapsenAI = {
    levels: Object.keys(LEVELS),
    choose(s, name) {
      const level = LEVELS[name];
      reading = !!level.read;
      if (s.phase === 'trump') return chooseTrump(s);
      if (s.phase === 'bid') return chooseBid(s, level);
      if (s.phase === 'ask') return chooseAgree(s, level);
      if (s.phase === 'kontra') return chooseKontra(s, level);
      return chooseCard(s, level);
    },
    margin: () => margin,
    quickCard,
    chance: (s, type, samples) => chance(s, type, samples), // for testing the bidding
    weigh, guess, // for testing the reading
    likes, outlook, // for the table talk
  };
})();
