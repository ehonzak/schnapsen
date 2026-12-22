// Table talk: what Poldi, Resi and Ferdl say while they play.
//
// They only use what the whole table can see: cards played, marriages shown, points taken.
// When they say what you hold, they have worked it out. Nothing here reads a hidden card
// that the speaker could not name, so a remark never gives away more than it should.
// With "I count", nobody mentions anyone's points.
//
// Remarks about their own hand stay fair table talk: never a suit, a card or a number, said
// aloud to everyone, and a third of the time it is just a bluff. The computer players do not
// listen to them either.
//
// Online, only computer seats talk (see people), and how they like their hand comes from the server
// (s.feel), as their cards are not known here.
(function () {
  'use strict';
  const G = window.Schnapsen;
  const { suit, rank, points, team } = G;

  // Each entry: [how often, { speaker: lines }]. Speakers: 1 Poldi (cheeky), 2 Resi (your
  // partner, dry and kind), 3 Ferdl (grumbles). An array is a line with an answer:
  // [line, who answers, answer]. Answers need four players.
  const SAID = {
    hello: [1, {
      1: ['Servus! I hope you brought your lucky shirt.', 'Servus! Loser buys the drinks.', 'Ah, a new victim. Sit down, sit down.', 'Good, you\'re here. I was getting bored of winning alone.',
        ['Servus, everyone! Ferdl, try to stay awake.', 3, 'I win more in my sleep than you do.']],
      2: ['Servus, partner. Let\'s teach those two something.', 'You and me, then. Good.', ['Hello, partner. Don\'t listen to Poldi.', 1, 'I haven\'t even said anything yet!']],
      3: ['Evening. Deal before my soup gets cold.', 'Right. Who shuffled this? Looks suspicious already.'],
    }],
    deal: [0.3, {
      1: ['New cards, new luck. Mine, hopefully.', 'This is the one. I can feel it.', 'Let\'s see what we have here…', 'No peeking.'],
      2: ['Fresh start.', 'Good luck, partner.', ['Nice and steady this time.', 1, 'That\'s what you said last time.']],
      3: ['Five cards and not one of them any use.', 'My knee hurts. That means bad cards.', ['Who dealt this?', 2, 'Does it matter? You always ask.']],
    }],
    feelGood: [0.5, {
      1: ['I have a pretty good hand, just so you know.', 'Oh, I like this one.', 'You might want to be careful this time.', ['Can\'t complain about these, Ferdl.', 3, 'You\'d complain in heaven.'], ['This could be fun, Ferdl.', 3, 'For whom?']],
      2: ['I have a pretty good hand, partner.', 'I can work with this.', 'Not bad at all, this.', 'You can count on me this time, I think.', ['I\'m quite happy with mine.', 1, 'You always say that.'], ['This might be our round, partner.', 3, 'We\'ll see about that.']],
      3: ['Well, well. Not bad, for once.', 'I\'ve had worse. Much worse.', ['I could do something with this, Poldi.', 1, 'Then do, Ferdl. For once.']],
    }],
    feelBad: [0.5, {
      1: ['Who dealt me this?', 'Let\'s call this a practice round.', 'I\'ve seen better hands on a clock.', ['I hope yours is better, Ferdl.', 3, 'Don\'t look at me.'], ['Ferdl, this one is up to you.', 3, 'Then we\'re lost.']],
      2: ['I hope yours is better than mine, partner.', 'You may have to carry this one.', 'Well. We\'ll make the best of it.', ['Hm. Don\'t expect miracles, partner.', 1, 'Music to my ears.']],
      3: ['Rubbish. As always.', 'I\'ve nothing to say about these.', ['Poldi, I hope you have something.', 1, 'I always have something, Ferdl.']],
    }],
    ahead: [0.7, { // the other side is close to winning the match
      1: ['One good deal and I\'m done here. No pressure.', 'I can almost taste that beer.'],
      3: ['Nearly home. Don\'t ruin it, Poldi.', 'We\'re close. I won\'t say it out loud.'],
      2: ['They\'re close. We need a good one now.'],
    }],
    behind: [0.7, { // you are close to winning the match
      1: ['You\'re nearly there. I\'d better start playing properly.', 'Right. No more Mister Nice Poldi.', 'Don\'t celebrate yet.'],
      3: ['They\'re nearly there, Poldi. Do something.'],
      2: ['One more good deal, partner.', 'Almost. Let\'s not get silly now.'],
    }],
    gotBig: [0.6, { // the speaker\'s side caught an ace or ten
      1: ['The {card}! Too kind.', 'Thank you for the {card}. I\'ll take good care of it.', 'Come to Poldi, little {rank}.', 'That {rank} looks much better over here.'],
      2: ['We\'ll have that {rank}, thank you.', 'Lovely. Thanks for the {card}.'],
      3: ['Ha! The {card}. Finally something.', 'I\'ll have that.', ['Got the {rank}!', 1, 'Well done, Ferdl. Even a blind hen…']],
    }],
    lostBig: [0.6, { // the speaker just lost their own ace or ten
      1: ['My {card}! You\'ll pay for that.', 'Ouch. I was fond of that {rank}.', 'Na geh! Not the {rank}!', 'Fine. Keep it. I have others. Maybe.'],
      2: ['There goes my {rank}. Sorry, partner.', 'Hm. I had plans for that {rank}.'],
      3: ['My {rank}! Highway robbery.', 'Typical. Just typical.', ['There goes my {card}.', 1, 'You had ONE good card, Ferdl.']],
    }],
    trumped: [0.55, { // you trumped an ace or ten of theirs
      1: ['Trumped! Really? On my {rank}?', 'Of course you had a trump. Of course.', 'That hurt. Nicely done, though.'],
      3: ['Trumps, trumps. Always they have trumps.', 'Trumped. I should have stayed home.'],
      2: ['Beautifully trumped, partner.', 'That is what trumps are for. Nice.'],
    }],
    mateFed: [0.5, { // you and your partner made a fat trick
      2: ['That\'s how it\'s done, partner.', 'Teamwork.', 'A nice fat one. Well played.', ['Good trick, partner.', 1, 'Yes, yes, very touching.']],
    }],
    small: [0.25, { // hardly any points
      1: ['{pot} points. Try to stay calm.', 'A fortune! Don\'t spend it all at once.', 'We\'re playing for crumbs now?'],
      2: ['Small steps.'],
      3: ['For that I got out of my chair?', 'Crumbs. Nothing but crumbs.'],
    }],
    usNear: [0.7, { // the speaker\'s side has 50 or more
      1: ['Not much missing now…', 'One more decent trick and that\'s that.', 'I can count to 66, you know. Almost there.', 'Getting warm over here.'],
      3: ['We\'re nearly there. Careful now.', 'A bit more and I can go home.'],
      2: ['We\'re close, partner.', 'Not much missing. Keep going.'],
    }],
    youNear: [0.7, { // your side has 50 or more
      1: ['You\'re getting close. I don\'t like it.', 'Careful, Poldi, careful…', 'One more trick for you and I\'m in trouble.'],
      3: ['They\'re close, Poldi. Wake up.', 'It\'s slipping away again. I can feel it.'],
    }],
    loneKing: [0.6, { // you threw a king while anything could be played
      1: ['A king on its own? Then the {queen} isn\'t with you.', 'Throwing kings away? No marriage in {suit}, then.', 'If you had the {queen} of {suit}, you\'d have kept that. Noted.'],
    }],
    noTrump: [0.5, { // you let an ace or ten go untrumped
      1: ['You let my {card} through. No trumps, hm?', 'Nobody trumps it? I think I know something about your hand.', 'Either you\'re out of trumps or you\'re being clever.'],
    }],
    gone: [0.6, { // everyone saw that you have none of a suit
      1: ['No {suit} left? I\'ll remember that.', 'So, no {suit}. Interesting.'],
      3: ['No {suit} over there, Poldi. Are you watching?', 'No {suit}. I saw that.'],
    }],
    goneThem: [0.5, { // an opponent has none of a suit
      2: ['{name} has no more {suit}. Did you see?', 'Remember that: no {suit} with {name}.'],
    }],
    counted: [0.75, { // pile gone: what is left can be worked out exactly
      1: ['I\'ve been counting. You still have the {card}.', 'The {card} is with you. Where else could it be?', 'No secrets any more. I know you\'re holding the {card}.'],
    }],
    lostCount: [0.5, {
      1: ['Is the {rank} of {suit} gone already? I\'ve lost count.', 'I stopped counting three tricks ago, to be honest.', 'Wait, how many trumps were there again?'],
    }],
    yourTwenty: [0.6, {
      1: ['Twenty already? Who invited the happy couple?', 'Congratulations to the bride and groom.', 'A wedding! And nobody told me.'],
      2: ['Nice, partner. Twenty helps.'],
      3: ['Another wedding. And who pays?'],
    }],
    yourForty: [0.9, {
      1: ['Forty?! Jessas.', 'Forty. I need a schnapps.', 'Forty, just like that. Rude.'],
      2: ['Forty! I knew I liked you.', 'Forty! Wonderful.'],
      3: ['Forty. Of course. Why not fifty?', ['Forty… I want to go home.', 1, 'Sit down, Ferdl.']],
    }],
    myMarriage: [0.6, {
      1: ['They were made for each other.', 'Look at them. Such a lovely couple.', 'I do enjoy a good wedding.'],
      2: ['There, partner. A little present.', 'Look what I had.'],
      3: ['Thirty years married, and this is the only marriage that pays.', 'See? I can do it too.'],
    }],
    youClose: [0.9, {
      1: ['Closing already? Big words.', 'Brave. Let\'s see it, then.', 'Oh, you\'re very sure of yourself.', 'Closed! Now I\'m nervous.'],
    }],
    iClose: [0.9, {
      1: ['I\'ve seen enough.', 'Shop\'s closed.', 'No more cards for you.', 'I like what I have.'],
    }],
    youSwap: [0.45, { 1: ['Oh, you had that {jack}. I was wondering.', 'A fine swap. I\'ll remember that {rank}.'] }],
    iSwap: [0.45, { 1: ['I\'ll just take that, thank you.', 'Better with me than under the pile.'] }],
    youBid: [0.9, {
      1: ['A {contract}? You?', '{contract}. This I have to see.'],
      2: ['{contract}? Good luck, partner!'],
      3: ['{contract}. Young people and their ideas.'],
    }],
    theyBid: [0.8, {
      1: ['Watch and learn.', 'Don\'t worry, I know what I\'m doing.'],
      2: ['Trust me, partner.'],
      3: ['Now you\'ll see something.', ['Right. I\'m doing it.', 1, 'Ferdl? Are you feeling all right?']],
    }],
    youDouble: [0.9, {
      1: ['Doubling me? Interesting choice.', 'Oh, now it\'s getting serious.'],
      3: ['They\'re doubling. I don\'t like it.'],
      2: ['Double! I like your style.'],
    }],
    theyDouble: [0.9, {
      1: ['I don\'t think you\'ll manage it. Simple as that.', 'Let\'s make it interesting.'],
      3: ['That can\'t work. Double.'],
      2: ['Let\'s raise the price a little.'],
    }],
    slow: [1, {
      1: ['Take your time. I\'ll order another coffee.', 'Still there?', 'The cards won\'t get better by staring at them.', 'My beer is getting warm.'],
      2: ['No hurry, partner.', 'Trust your first idea.'],
      3: ['I\'ve grown a beard waiting.', 'Hm? Is it my turn?', ['Is it still the same trick?', 1, 'Let them think, Ferdl. It\'s new to them.']],
    }],
    // after the deal, shown with the result
    iWon: [1, {
      1: ['That\'s how we do it in Vienna.', 'Close. Well, not really.', 'You played well. I played better.', 'Another one? I have all evening.'],
      3: ['Even I was surprised.', 'So. That was that.'],
      2: ['Never mind, partner. Next one is ours.', 'Bad luck. It happens.'],
    }],
    iWonBig: [1, {
      1: ['Not one trick? I almost feel bad. Almost.', 'That went quickly. Did you even sit down?'],
      3: ['Not a single trick. I remember days like that.'],
      2: ['Ouch. Let\'s never talk about that one.'],
    }],
    youWon: [1, {
      1: ['All right, that was decent.', 'Lucky cards. Very lucky cards.', 'Fine. One for you. Don\'t get used to it.', 'I let you have that one.'],
      2: ['Well played, partner.', 'See? We\'re good together.', 'Very nice.'],
      3: ['Beaten again. It\'s the cards, not me.', 'I blame Poldi.'],
    }],
    youWonBig: [1, {
      1: ['Not one trick for me? I want a recount.', 'We will never speak of this again.', 'Who taught you to play like that?'],
      2: ['They didn\'t get a single trick! Magnificent.'],
      3: ['Not one trick. I\'m going home.'],
    }],
    closeFailed: [1, { 1: ['Closing is easy. Finishing is the hard part.', 'You closed it. Thank you very much.', 'A little early, that closing, no?'] }],
    iCloseFailed: [1, { 1: ['I really thought I had it.', 'Nobody saw me close that. Agreed?'] }],
    iWonMatch: [1, {
      1: ['Match! Same time tomorrow?', 'And that\'s the match. Drinks are on you.'],
      3: ['We won? We won! Ha!'],
      2: ['They got us today. Revenge?'],
    }],
    youWonMatch: [1, {
      1: ['Your match. I\'ll buy the first round. Only the first.', 'Respect. I demand a rematch.'],
      2: ['We did it! I\'d sit opposite you any day.'],
      3: ['Good match. Don\'t tell my wife I lost again.'],
    }],
  };

  // No line comes back until plenty of others have been used.
  const recent = [];
  function fresh(lines) {
    const left = lines.filter((x) => !recent.includes(x));
    const from = left.length ? left : lines;
    const line = from[Math.floor(Math.random() * from.length)];
    recent.push(line);
    if (recent.length > 70) recent.shift();
    return line;
  }

  // Seats held by people say nothing here, and nobody talks to them by a computer player's name.
  let taken = [];
  const people = (list) => { taken = list; };
  const NAME = { 1: /Poldi/, 2: /Resi/, 3: /Ferdl/ };
  const usable = (x, n) => (typeof x === 'string' ? !taken.some((p) => NAME[p].test(x))
    : n === 4 && !taken.includes(x[1]) && !taken.some((p) => NAME[p].test(x[0] + x[2])));

  // who: the players allowed to say it. Returns { p, text, reply } or null.
  function say(key, n, who, words = {}, mood = 1) {
    const [odds, by] = SAID[key];
    if (Math.random() > odds * mood) return null;
    const able = who.filter((p) => p < n && !taken.includes(p) && by[p] && by[p].some((x) => usable(x, n)));
    if (!able.length) return null;
    const p = able[Math.floor(Math.random() * able.length)];
    const line = fresh(by[p].filter((x) => usable(x, n)));
    const fill = (t) => {
      const out = t.replace(/\{(\w+)\}/g, (_, k) => words[k]);
      return out[0].toUpperCase() + out.slice(1);
    };
    return typeof line === 'string' ? { p, text: fill(line), reply: null }
      : { p, text: fill(line[0]), reply: { p: line[1], text: fill(line[2]) } };
  }

  // names: { suit(i), rank(i), player(p), contract(type) } from the table, so words match the deck.
  function words(c, names) {
    const x = names.suit(suit(c)).toLowerCase();
    return { card: `${names.rank(rank(c))} of ${x}`, rank: names.rank(rank(c)), suit: x, queen: names.rank(G.Q), jack: names.rank(G.J) };
  }
  const them = (s) => (s.n === 4 ? [1, 3] : [1]);
  const first = (tries) => {
    for (const t of tries) {
      const got = t();
      if (got) return got;
    }
    return null;
  };

  // How somebody likes their hand, in the vaguest way, and not always honestly.
  function feeling(s, who, mood) {
    const p = who[Math.floor(Math.random() * who.length)];
    if (s.feel) return s.feel[p] === null ? null : say(s.feel[p] ? 'feelGood' : 'feelBad', s.n, [p], {}, mood);
    const worth = s.hands[p].reduce((a, c) => a + points(c) + (suit(c) === s.trump ? 5 : 0), 0);
    const good = Math.random() < 0.33 ? Math.random() < 0.5 : worth > 37;
    return say(good ? 'feelGood' : 'feelBad', s.n, [p], {}, mood);
  }

  // At the start of a deal. target: points needed for the match.
  function start(match, target, mood) {
    const { n, score } = match;
    const near = target - 3 * (n === 4 ? 2 : 1);
    const all = n === 4 ? [1, 2, 3] : [1];
    if (!score[0] && !score[1]) return say('hello', n, all);
    if (score[1] >= near && score[1] > score[0]) return say('ahead', n, all, {}, mood);
    if (score[0] >= near && score[0] > score[1]) return say('behind', n, all, {}, mood);
    return (n === 2 && feeling(match.s, all, mood * 0.6)) || say('deal', n, all, {}, mood);
  }

  // After a move. before and s: the deal before and after it.
  function moved(before, s, move, names, mood) {
    const p = before.turn;
    const n = s.n;
    const you = p === 0;
    if (move.t === 'play') {
      const told = s.marriages.length > before.marriages.length && s.marriages[s.marriages.length - 1];
      if (!told || s.phase === 'over') return null;
      if (you) return say(told.worth === 40 ? 'yourForty' : 'yourTwenty', n, n === 4 ? [1, 2, 3] : [1], {}, mood);
      return say('myMarriage', n, [p], {}, mood);
    }
    if (move.t === 'close') return say(you ? 'youClose' : 'iClose', n, [1], {}, mood);
    if (move.t === 'exchange') return say(you ? 'youSwap' : 'iSwap', n, [1], words(before.trumpCard, names), mood);
    if (move.t === 'bid') return say(you ? 'youBid' : 'theyBid', n, you ? [1, 2, 3] : [p], { contract: names.contract(move.type) }, mood);
    // Four players: everyone has their five cards and play is about to begin.
    if (move.t === 'pass' && before.phase === 'kontra' && s.phase === 'play' && s.contract.type === 'normal') return feeling(s, [1, 2, 2, 3], mood * 1.4);
    if (move.t === 'kontra') return say(you ? 'youDouble' : 'theyDouble', n, you ? [1, 2, 3] : [p], {}, mood);
    return null;
  }

  // When a trick is complete but still lies on the table.
  // level: how well Poldi plays. capBefore: what the table knew of each hand before the trick.
  function trick(s, names, mood, level, capBefore) {
    if (s.contract.type !== 'normal') return null;
    const n = s.n;
    const win = G.best(s.trick, s.trump, G.tenHigh(s));
    const side = team(win.p);
    const pot = s.trick.reduce((a, t) => a + points(t.c), 0);
    const led = suit(s.trick[0].c);
    const lost = s.trick.filter((t) => team(t.p) !== side && rank(t.c) >= G.TEN).sort((a, b) => points(b.c) - points(a.c))[0];
    const mine = s.trick.find((t) => t.p === 0);
    const strict = G.strict(s);
    const left = s.hands[0].length;
    const total = s.points[side] + pot + s.pending[side];
    const open = !s.manual;

    return first([
      // what they can tell about your hand
      () => (n === 2 && !s.closed && !s.talon.length && left >= 2 && left <= 4
        ? level === 'easy' ? say('lostCount', n, [1], words(suit(s.trick[0].c) * 5 + G.TEN, names), mood)
          : say('counted', n, [1], words(s.hands[0].reduce((a, b) => (points(b) > points(a) ? b : a)), names), mood) : null),
      () => {
        if (!strict || !capBefore) return null;
        const out = s.trick.find((t) => suit(t.c) !== led && capBefore[t.p][led] >= 0 && s.hands[t.p].length);
        if (!out) return null;
        const w = { suit: names.suit(led).toLowerCase(), name: names.player(out.p) };
        if (out.p === 0) return say('gone', n, them(s), w, mood);
        return team(out.p) === 1 ? say('goneThem', n, [2], w, mood) : null;
      },
      () => (n === 2 && !strict && mine !== s.trick[0] && rank(mine.c) === G.K && win.p !== 0
        ? say('loneKing', n, [1], words(mine.c, names), mood) : null),
      () => (n === 2 && !strict && s.trick[0].p === 1 && win.p === 1 && rank(win.c) >= G.TEN && suit(win.c) !== s.trump
        ? say('noTrump', n, [1], words(win.c, names), mood) : null),
      // big cards changing hands
      () => {
        if (!lost) return null;
        const w = words(lost.c, names);
        if (win.p === 0 && suit(win.c) === s.trump && suit(lost.c) !== s.trump) return say('trumped', n, n === 4 ? [lost.p, 2] : [1], w, mood);
        if (win.p !== 0 && (lost.p === 0 || Math.random() < 0.5)) return say('gotBig', n, [win.p], w, mood);
        return lost.p !== 0 ? say('lostBig', n, [lost.p], w, mood) : null;
      },
      // how the points stand
      () => (open && total >= 50 && total < 66 && left
        ? side === 1 ? say('usNear', n, them(s), {}, mood)
          : n === 4 && Math.random() < 0.4 ? say('usNear', n, [2], {}, mood) : say('youNear', n, them(s), {}, mood) : null),
      () => (n === 4 && side === 0 && pot >= 20 ? say('mateFed', n, [2], {}, mood) : null),
      () => (open && pot <= 5 ? say('small', n, n === 4 ? [1, 2, 3] : [1], { pot }, mood) : null),
    ]);
  }

  // While you think.
  const slow = (n) => say('slow', n, n === 4 ? [1, 2, 3] : [1]);

  // A closing word for the result. done: the match is decided too.
  function over(s, done) {
    const n = s.n;
    const r = s.result;
    const all = n === 4 ? [1, 2, 3] : [1];
    if (done) return say(r.winner === 0 ? 'youWonMatch' : 'iWonMatch', n, all);
    if (r.reason === 'closed') return say(s.closer === 0 ? 'closeFailed' : 'iCloseFailed', n, [1]);
    const big = s.contract.type === 'normal' && !r.loserTricks && r.reason !== 'false';
    return say(r.winner === 0 ? (big ? 'youWonBig' : 'youWon') : big ? 'iWonBig' : 'iWon', n, all);
  }

  window.SchnapsenTalk = { start, moved, trick, slow, over, people, SAID };
})();
