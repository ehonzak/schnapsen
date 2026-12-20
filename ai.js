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
    if (type === 'bettler') return hand.filter((c) => rank(c) <= G.K).length >= 4;
    if (type === 'asBettler') return aces >= 1 && hand.filter((c) => rank(c) <= G.K).length >= 3;
    return true;
  }

  function guess(s, me) {
    const g = G.clone(s);
    g.manual = false; // in the play-throughs everyone notices their 66
    const { type, by } = s.contract;
    const shown = s.trick.filter((t) => t.p === by).map((t) => t.c);
    const announced = type !== 'normal' && by !== me && !s.taken.length;
    const seen = new Set(s.hands[me]);
    for (const t of s.taken) t.cards.forEach((c) => seen.add(c));
    s.trick.forEach((t) => seen.add(t.c));
    if (s.n === 2 && s.talon.length) seen.add(s.trumpCard);
    const others = s.hands.map((_, p) => p).filter((p) => p !== me);
    others.forEach((p) => s.known[p].forEach((c) => seen.add(c)));
    const unseen = [];
    for (let c = 0; c < 20; c++) if (!seen.has(c)) unseen.push(c);

    for (let attempt = 0; attempt < 24; attempt++) {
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
          if (attempt === 23 || fits(p, pool[i])) hand.push(pool.splice(i, 1)[0]);
        }
        if (hand.length < s.hands[p].length) { ok = false; break; }
        g.hands[p] = hand;
      }
      if (!ok) continue;
      if (announced && attempt < 20 && !plausible(type, g.hands[by].concat(shown), s.chosen)) continue;
      if (s.talon.length) g.talon = s.n === 2 ? [s.trumpCard, ...pool] : pool;
      return g;
    }
    return g;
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

    if (G.CONTRACTS[type].beggar) {
      if (!s.trick.length) return cards.reduce((a, b) => (rank(b) < rank(a) ? b : a));
      const top = G.best(s.trick, s.trump).c;
      const losing = cards.filter((c) => !G.beats(c, top, s.trump));
      return losing.length ? losing.reduce((a, b) => (rank(b) > rank(a) ? b : a))
        : cards.reduce((a, b) => (rank(b) < rank(a) ? b : a));
    }

    // Announced a Schnapser, Gang and the like: every trick has to be won, so lead strength.
    // (A boss king with its queen in hand still announces the marriage as it is led.)
    if (!s.trick.length && type !== 'normal' && p === s.contract.by) {
      const gone = new Set(hand);
      s.taken.forEach((t) => t.cards.forEach((c) => gone.add(c)));
      const top = (c) => [0, 1, 2, 3, 4].every((r) => G.power(suit(c) * 5 + r, z) <= G.power(c, z) || gone.has(suit(c) * 5 + r));
      const strongest = (list) => list.reduce((a, b) => (G.power(b, z) * 20 + points(b) > G.power(a, z) * 20 + points(a) ? b : a));
      const boss = cards.filter(top);
      const trumps = cards.filter((c) => suit(c) === s.trump);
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
    if (s.n === 4 && team(top.p) === team(p) && type === 'normal') {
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

  // Quick judgement until few enough cards remain, then perfect play.
  function playOut(s, depth) {
    for (;;) {
      if (s.phase === 'over') return worth(s);
      if (s.phase === 'settle') G.apply(s, { t: 'settle' });
      else if (depth && G.strict(s) && !s.trick.length && cardsLeft(s) <= depth) {
        nodes = 4000;
        return solve(s, -99, 99);
      } else {
        G.apply(s, { t: 'play', c: quickCard(s) });
      }
    }
  }

  // ---- choosing ----

  const LEVELS = {
    easy: { slips: 0.3, samples: 0, time: 0, depth: 0 },
    medium: { slips: 0.1, samples: 4, time: 60, depth: 2, careful: true },
    hard: { slips: 0, samples: 400, time: 420, depth: 5 },
  };
  const now = () => performance.now();

  // How clear the last choice was: points between the best card and the next, or null if unknown.
  let margin = null;

  function chooseCard(s, level) {
    margin = null;
    const me = s.turn;
    const sign = team(me) === 0 ? 1 : -1;
    const cards = G.legalCards(s, me);
    if (Math.random() < level.slips) return { t: 'play', c: cards[Math.floor(Math.random() * cards.length)] };
    if (G.canExchange(s, me)) return { t: 'exchange' };
    if (!level.samples) return { t: 'play', c: quickCard(s) };

    const options = cards.map((c) => ({ c, close: false, sum: 0 }));
    if (G.canClose(s, me)) cards.forEach((c) => options.push({ c, close: true, sum: 0 }));
    if (options.length === 1) return { t: 'play', c: options[0].c };
    // Announcements end within a few tricks, so they are worth looking all the way through.
    const depth = s.n === 2 ? level.depth : s.contract.type !== 'normal' ? 5 : Math.min(level.depth, 4);
    const end = now() + level.time;
    let count = 0;
    while (count < level.samples && (count < 4 || now() < end)) {
      const g = guess(s, me);
      for (const o of options) {
        const t = G.clone(g);
        if (o.close) G.apply(t, { t: 'close' });
        G.apply(t, { t: 'play', c: o.c });
        o.sum += sign * playOut(t, depth);
      }
      count++;
    }
    const quick = quickCard(s);
    options.forEach((o) => {
      o.score = o.sum / count - (o.close ? 0.25 : 0) + (o.c === quick && !o.close ? 0.02 : 0);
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
  function strongEnough(s, type) {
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
    return score >= (leads ? 5.5 : 6.5);
  }

  function chooseBid(s, level) {
    if (!level.samples) return { t: 'pass' };
    const samples = level.time > 200 ? 40 : 14;
    let pick = { t: 'pass' };
    let bestGain = 2;
    for (const type of G.bidsFor(s, s.turn)) {
      if (level.careful && !strongEnough(s, type)) continue;
      const p = chance(s, type, samples);
      const gain = (2 * p - 1) * G.CONTRACTS[type].value;
      if (p >= 0.72 && gain > bestGain) {
        bestGain = gain;
        pick = { t: 'bid', type };
      }
    }
    return pick;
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
      if (s.phase === 'trump') return chooseTrump(s);
      if (s.phase === 'bid') return chooseBid(s, level);
      if (s.phase === 'kontra') return chooseKontra(s, level);
      return chooseCard(s, level);
    },
    margin: () => margin,
    quickCard,
    chance: (s, type, samples) => chance(s, type, samples), // for testing the bidding
  };
})();
