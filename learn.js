// Lessons: short, rigged deals played on the real table. ui.js runs them.
//
// Cards are suit * 5 + rank, as in engine.js. In texts, {c:14} is a card's name, {r:0} a rank,
// {s:2} a suit and {pts} your points, so they always match the chosen deck.
// A step with "want" waits for that move (c may list several cards); "free" lets you finish
// on your own; any other step waits for Next. "point" makes cards glow.
// "replies" are the cards the others play, in order.
(function () {
  'use strict';
  const G = window.Schnapsen;

  // A fresh deal with the cards put where the lesson needs them.
  function rig(n, dealer, change) {
    const s = G.deal(n, dealer);
    return Object.assign(s, change);
  }
  const two = (trumpCard, you, them, pile) => () => rig(2, 1, {
    hands: [you.slice(), them.slice()], trumpCard, trump: G.suit(trumpCard), talon: [trumpCard, ...pile],
  });
  const trick = (w, a, b) => ({ w, cards: [a, b], players: [w, 1 - w] });

  window.SchnapsenLessons = [
    {
      id: 'tricks', title: 'Cards and tricks', about: 'What cards are worth, and how trumps work',
      build: two(2, [14, 16, 5, 1, 12], [10, 8, 19, 17, 15], [0, 3, 4, 11, 9, 13, 7, 6, 18]),
      replies: [10, 8, 19],
      steps: [
        { text: 'You collect points by winning tricks. An ace is worth <b>11</b>, a ten <b>10</b>, a king <b>4</b>, a {r:1} <b>3</b> and a {r:0} <b>2</b>. That is also their order, so a ten beats a king. First to <b>66</b> wins the deal.' },
        { text: 'The card turned up under the pile sets <b>trumps</b>: here, {s:0}. Any trump beats any card of another suit. The sign at the top reminds you.', point: [2] },
        { text: 'You lead. Play your <b>{c:14}</b>. It is the top card of its suit, so only a trump could beat it.', want: { t: 'play', c: 14 } },
        { text: 'You won both cards: 13 points. Then you each drew a card, the winner first, and the winner leads again. Now lead a cheap card, the <b>{c:5}</b>. If you lose it, you lose little.', want: { t: 'play', c: 5 } },
        { text: 'Poldi won that one and leads the {c:19}, worth 11. While there is a pile to draw from you may play <b>any card</b>, so take it with a trump: your <b>{c:1}</b>.', want: { t: 'play', c: 1 } },
      ],
      done: 'A small trump just caught an ace. You have {pts} points. Lead, win, draw: that is the heart of the game.',
    },
    {
      id: 'marriages', title: 'Twenty and forty', about: 'A king and queen together are worth a lot',
      build: two(18, [2, 1, 17, 16, 9], [5, 10, 11, 6, 13], [15, 19, 3, 4, 8, 14, 12, 7, 0]),
      replies: [5, 10],
      steps: [
        { text: 'A king and {r:1} of the same suit are a <b>marriage</b>. They are ringed in gold when you lead. Announcing one is worth <b>20</b> points, or <b>40</b> in trumps. Here you hold two, and {s:3} are trumps.', point: [1, 2, 16, 17] },
        { text: 'Those points only count once you have won a trick. So win one first: lead the <b>{c:9}</b>.', want: { t: 'play', c: 9 } },
        { text: 'Now the trumps. Lead the <b>{c:16}</b>, the cheaper of the two, and choose <b>Announce 40</b>.', want: { t: 'play', c: [16, 17], announce: true }, point: [16] },
        { text: 'You already have {pts}. Lead the <b>{c:1}</b> and announce 20. That takes you past 66, and the deal ends at once.', want: { t: 'play', c: [1, 2], announce: true }, point: [1] },
      ],
      done: '{pts} points, and the deal is over. It is worth <b>3</b> match points because Poldi took no trick. It would be 2 if Poldi had a trick but under 33 points, and otherwise 1. First to 7 wins the match.',
    },
    {
      id: 'closing', title: 'Swapping and closing', about: 'Two things only the player on lead may do',
      build: two(14, [10, 13, 4, 9, 3], [11, 12, 2, 6, 15], [0, 1, 5, 7, 8, 16, 17, 18, 19]),
      replies: [11, 12],
      steps: [
        { text: 'You hold the trump {r:0}. On lead, you may <b>swap</b> it for the card turned up, here the {c:14}. Tap the turned-up card, or drag your {r:0} onto it.', want: { t: 'exchange' }, point: [14] },
        { text: 'What a hand: aces and tens. Drawing more cards could only help Poldi. So you can <b>close</b> the pile: nobody draws any more. But you are promising to reach 66. Fail, and Poldi scores 2 or 3.' },
        { text: 'Tap the pile, then <b>Close it</b>.', want: { t: 'close' }, point: 'pile' },
        { text: 'From now on both of you must follow suit. Lead your <b>{c:14}</b> to pull out Poldi\'s trumps.', want: { t: 'play', c: 14 } },
        { text: 'Poldi may have another trump. Draw that too, with the <b>{c:13}</b>.', want: { t: 'play', c: 13 } },
        { text: 'All five trumps are now accounted for, except one {r:0} under the pile. Nothing can beat your last three cards. Play them in any order.', free: true },
      ],
      done: '{pts} points and Poldi has nothing: 3 match points. Close when you can see the way to 66, or when your opponent is still low.',
    },
    {
      id: 'follow', title: 'When the pile is gone', about: 'Now you must follow suit',
      build: () => rig(2, 0, {
        hands: [[3, 0, 6], [1, 4, 17]], trump: 1, trumpCard: 7, talon: [], points: [46, 41], tricks: [4, 3],
        taken: [trick(0, 9, 5), trick(1, 19, 15), trick(0, 14, 10), trick(0, 8, 7), trick(1, 18, 2), trick(1, 13, 12), trick(0, 11, 16)],
      }),
      replies: [1, 4, 17],
      steps: [
        { text: 'The pile is used up, so the rules get strict. Poldi led the {c:1}. You must <b>follow suit</b>, and <b>beat it</b> if you can. Cards you may not play are dark. Play the <b>{c:3}</b>.', want: { t: 'play', c: 3 } },
        { text: 'You lead. Poldi must follow suit too. Play the <b>{c:0}</b>: it is worth little, and it keeps your trump for the end.', want: { t: 'play', c: 0 } },
        { text: 'You have no {s:3}. If you can\'t follow suit, you <b>must trump</b>. That suits you very well: play the <b>{c:6}</b>.', want: { t: 'play', c: 6 } },
      ],
      done: 'Exactly {pts}, with the last card. If nobody reaches 66, whoever wins the last trick wins the deal, so a trump kept back is worth having.',
    },
    {
      id: 'partners', title: 'Four at the table', about: 'Bauernschnapsen, with a partner',
      build: () => rig(4, 3, {
        hands: [[2, 1, 4], [0, 11, 17], [3, 12, 7], [10, 6, 16]], talon: [15, 9, 18, 13, 8, 14, 5, 19],
      }),
      replies: [0, 3, 10, 11, 13, 15],
      steps: [
        { text: 'In Bauernschnapsen, <b>Resi</b> opposite is your partner. You add your points together, against Poldi and Ferdl. Everyone gets five cards and nobody draws.' },
        { text: 'The player after the dealer sees three cards and names trumps. You have three good {s:0}, so choose <b>{s:0}</b>.', want: { t: 'trump', suit: 0 } },
        { text: 'Now you may announce something harder for more points, such as winning every trick. Until you know the game, choose <b>Normal game</b>.', want: { t: 'pass' } },
        { text: 'The strict rules always apply here: follow suit, beat the card if you can, and trump if you can\'t follow. Lead your <b>{c:4}</b>.', want: { t: 'play', c: 4 } },
        { text: 'You won, and Resi added a ten: {pts} points for your side. You have a marriage in trumps, so lead the <b>{c:1}</b> and announce 40.', want: { t: 'play', c: [1, 2], announce: true }, point: [1] },
      ],
      done: 'Your side has {pts} points and wins the deal. Here a match goes to 24. The Rules in the menu explain Bettler, Gang and the other announcements.',
    },
  ];
})();
