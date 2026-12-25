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
//
// Two kinds of remark do use a speaker's own cards, as players do at a real table:
// - With four, when someone leads, their partner shows what they make of it (a smile or a frown,
//   and now and then a word), and in a game of two Poldi does too, bluffing a third of the time.
// - Players say what they have worked out about the others' cards, and which card decides the deal,
//   from everything they have seen and their own hand (see outlook in ai.js). Easy players don't.
// The computer players don't listen to any of it. Online, the server sends the smiles and frowns
// (s.led); the working out happens only in games against the computer.
(function () {
  'use strict';
  const G = window.Schnapsen;
  const AI = window.SchnapsenAI;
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
      1: ['New cards, new luck. Mine, hopefully.', 'This is the one. I can feel it.', 'Let\'s see what we have here…', 'No peeking.', 'Right. Concentrate, Poldi.', 'Cut them thin, I always say.'],
      2: ['Fresh start.', 'Good luck, partner.', 'Let\'s see what we\'ve got, partner.', ['Nice and steady this time.', 1, 'That\'s what you said last time.']],
      3: ['Five cards and not one of them any use.', 'My knee hurts. That means bad cards.', 'Same rubbish, different order.', ['Who dealt this?', 2, 'Does it matter? You always ask.']],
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
      1: ['The {card}! Too kind.', 'Thank you for the {card}. I\'ll take good care of it.', 'Come to Poldi, little {rank}.', 'That {rank} looks much better over here.', 'Mine now. Thank you kindly.'],
      2: ['We\'ll have that {rank}, thank you.', 'Lovely. Thanks for the {card}.', 'That {rank} will do nicely.'],
      3: ['Ha! The {card}. Finally something.', 'I\'ll have that.', 'About time something came my way.', ['Got the {rank}!', 1, 'Well done, Ferdl. Even a blind hen…']],
    }],
    lostBig: [0.6, { // the speaker just lost their own ace or ten
      1: ['My {card}! You\'ll pay for that.', 'Ouch. I was fond of that {rank}.', 'Na geh! Not the {rank}!', 'Fine. Keep it. I have others. Maybe.', 'Robbed! In broad daylight!'],
      2: ['There goes my {rank}. Sorry, partner.', 'Hm. I had plans for that {rank}.', 'Never mind. Easy come, easy go.'],
      3: ['My {rank}! Highway robbery.', 'Typical. Just typical.', 'And there goes my evening.', ['There goes my {card}.', 1, 'You had ONE good card, Ferdl.']],
    }],
    trumped: [0.55, { // you trumped an ace or ten of theirs
      1: ['Trumped! Really? On my {rank}?', 'Of course you had a trump. Of course.', 'That hurt. Nicely done, though.', 'Rude. Effective, but rude.'],
      3: ['Trumps, trumps. Always they have trumps.', 'Trumped. I should have stayed home.', 'Trumped again. I\'m being punished.'],
      2: ['Beautifully trumped, partner.', 'That is what trumps are for. Nice.', 'Partner, that was lovely.'],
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
      1: ['Not much missing now…', 'One more decent trick and that\'s that.', 'I can count to 66, you know. Almost there.', 'Getting warm over here.', 'Smell that? That\'s victory.'],
      3: ['We\'re nearly there. Careful now.', 'A bit more and I can go home.', 'Close. Nobody jinx it.'],
      2: ['We\'re close, partner.', 'Not much missing. Keep going.', 'Steady, partner. Nearly there.'],
    }],
    youNear: [0.7, { // your side has 50 or more
      1: ['You\'re getting close. I don\'t like it.', 'Careful, Poldi, careful…', 'One more trick for you and I\'m in trouble.'],
      3: ['They\'re close, Poldi. Wake up.', 'It\'s slipping away again. I can feel it.', 'Poldi, they\'re almost there.'],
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
    mateYes: [0.8, { // asked to play a Schnapser together, a computer partner says yes
      2: ['With pleasure, partner.', 'I was hoping you\'d ask.', 'Together? Gladly.'],
      1: ['Go on then, Ferdl.', 'Together? Why not, Ferdl.', 'Ferdl, I thought you\'d never ask.'],
      3: ['Fine, Poldi. Together.', 'Hm. All right, Poldi.', 'For you, Poldi, yes.'],
    }],
    mateNo: [0.8, { // or no
      2: ['Not with these cards, partner. Sorry.', 'Better not, partner.', 'I can\'t help you there, partner.'],
      1: ['Not today, Ferdl.', 'With these? No, Ferdl.', 'Ferdl, I love you, but no.'],
      3: ['No, Poldi. Not with this.', 'Don\'t look at me like that, Poldi. No.', 'No. Next question.'],
    }],
    youYes: [0.7, { 2: ['Thank you, partner! Let\'s do it.', 'Lovely. Off we go, partner.'], 1: ['The two of them together? Hm.'], 3: ['Together. Wonderful. For them.'] }],
    youNo: [0.7, { 2: ['Pity. Another time, partner.', 'Fair enough, partner.'], 1: ['Ha! Turned down, Resi.'], 3: ['Turned down. I like that.'] }],
    youBid: [0.9, {
      1: ['{an} {contract}? You?', '{contract}. This I have to see.'],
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
      1: ['Take your time. I\'ll order another coffee.', 'Still there?', 'The cards won\'t get better by staring at them.', 'My beer is getting warm.', 'Shall I get you a cushion?'],
      2: ['No hurry, partner.', 'Trust your first idea.', 'Take your time, partner. I trust you.'],
      3: ['I\'ve grown a beard waiting.', 'Hm? Is it my turn?', 'I\'m not getting any younger.', ['Is it still the same trick?', 1, 'Let them think, Ferdl. It\'s new to them.']],
    }],
    // ---- a partner on the suit just led (four players), or Poldi on yours (two) ----
    likeLead: [0.5, {
      2: ['{suit}! Just what I wanted, partner.', 'Oh, {suit}. Lovely.', 'Good lead, partner.', 'Now you\'re talking.', 'Mm, {suit}. I like that.', 'You read my mind, partner.'],
      1: ['{suit}, Ferdl! Good man.', 'Ha, {suit}. Perfect, Ferdl.', 'That\'s the one, Ferdl.', 'Ferdl, I could kiss you.'],
      3: ['{suit}. Finally, Poldi, something sensible.', 'Not bad, Poldi. Not bad at all.', 'Ha, {suit}. Good.', 'Now we\'re getting somewhere, Poldi.'],
    }],
    hateLead: [0.5, {
      2: ['{suit}? Hm.', 'Oh dear, {suit}.', 'Not quite what I hoped, partner.', 'If you say so, partner…', 'Ah, {suit}. Well.'],
      1: ['{suit}, Ferdl? Really?', 'Of all the suits, Ferdl…', 'Hm. Thank you, Ferdl. I think.', 'Ferdl, we need to talk.'],
      3: ['{suit}? Why {suit}, Poldi?', 'Poldi, what are you doing to me?', 'Of course, {suit}. Why not.', 'Wonderful, {suit}. Just wonderful.'],
    }],
    likeLead2: [0.6, { 1: ['{suit}? Thank you very much.', 'Oh, {suit}. How kind of you.', 'I was hoping you\'d say that.', 'Mm, {suit}. Good choice. For me.'] }],
    hateLead2: [0.6, { 1: ['{suit}. Hm. Clever.', 'Ah, {suit}. Of course.', 'Not {suit}. Anything but {suit}.', 'Hm. I didn\'t want to see that.'] }],
    trumpLead: [0.3, { // trumps led by the other side
      1: ['Trumps already? Somebody\'s confident.', 'Pulling trumps, are we?', 'Trumps! Hide the children.'],
      2: ['Trumps out. Careful, partner.', 'They\'re after the trumps, partner.'],
      3: ['Trumps. Here we go.', 'Trumps! I knew it.', 'Trumps. Of course.'],
    }],

    // ---- what they have worked out ----
    sureYou: [1, { // about your cards, as good as certain
      1: ['You have the {card}. Don\'t bother hiding it.', 'The {card} is with you. I\'d put my house on it.', 'I know where the {card} is, my friend.', 'The {card}? Sitting in your hand. I can count.'],
      3: ['You have the {card}. I can count too, you know.', 'The {card} is over there, Poldi. Has to be.'],
    }],
    betYou: [1, { // about your cards, a good guess
      1: ['I\'d bet you\'re sitting on the {card}.', 'Something tells me you have the {card}.', 'You\'re keeping the {card} back, aren\'t you?', 'I have a feeling about the {card}. And about you.'],
      3: ['You have the {card}. I can smell it.', 'Poldi, I think the {card} is over there.', 'I bet you have the {card}. I bet a lot.'],
    }],
    sureThem: [1, { // about another player's cards: Resi tells you, Poldi and Ferdl each other
      2: ['{name} has the {card}, partner. No doubt about it.', 'Mind the {card}, partner. {name} has it.', 'The {card} is with {name}. I\'ve been counting.'],
      1: ['{name} has the {card}, Ferdl. Count on it.', 'Careful, Ferdl. The {card} is with {name}.'],
      3: ['Poldi, {name} has the {card}. Mark my words.', 'The {card} is with {name}, Poldi. I\'ve been watching.'],
    }],
    betThem: [1, {
      2: ['I think {name} has the {card}, partner.', 'Watch out for the {card}, partner. My guess is {name}.', 'I\'d bet {name} still has the {card}.'],
      1: ['I\'d bet {name} has the {card}, Ferdl.', 'Ferdl, keep an eye out for the {card}. {name}, I think.'],
      3: ['Poldi, I think {name} has the {card}.', 'The {card}… {name}, I\'d say. Probably. Maybe.'],
    }],
    decides2: [1, { // two players: whether you have it decides the deal
      1: ['If you have the {card}, this one is yours. If it\'s still in the pile, it\'s mine.', 'It all comes down to the {card}. Where is it, hm?', 'Tell me the {card} is still in the pile.', 'The {card} decides this one. Do you have it? Don\'t answer.'],
    }],
    decidesYou: [1, { // four players: it decides the deal, and you are the one who may have it
      1: ['If you have the {card}, you\'ve won. If not, we have.', 'It all hangs on the {card}, Ferdl.', 'Whoever has the {card} wins this one.'],
      3: ['The {card} decides it, Poldi. Who has it?', 'If you have the {card}, I give up now.'],
      2: ['Partner, if you have the {card}, this one is ours.', 'It comes down to the {card}, partner.'],
    }],
    decidesThem: [1, { // four players: it decides the deal, and {name} may have it
      1: ['If {name} has the {card}, we\'re done for, Ferdl.', 'Whoever has the {card} wins this one.', 'Ferdl, please have the {card}.'],
      3: ['If {name} has the {card}, I\'m going home.', 'Poldi, tell me you have the {card}.', 'The {card}. Everything hangs on the {card}.'],
      2: ['If {name} has the {card}, we\'re in trouble, partner.', 'It all comes down to the {card}, partner.', 'Partner, I hope you have the {card}.'],
    }],
    sureWin: [1, { // they have counted it out: the deal is theirs
      1: ['I wouldn\'t bet against me now.', 'This one\'s in the bag.', 'Ferdl, I think we have them.', 'Relax, everyone. I\'ve got this.'],
      2: ['I think we have this, partner.', 'Keep going, partner. It\'s looking good.', 'Partner, I\'ve counted. We\'re fine.'],
      3: ['We have this, Poldi. Don\'t mess it up.', 'For once, the cards like me.', 'I\'ve counted, Poldi. It\'s ours.'],
    }],
    sureLoss: [1, { // and here it is gone
      1: ['This one is gone. Let\'s be quick.', 'I\'ve seen enough. Next deal, please.', 'Ferdl, we\'re lost.', 'Well. You can\'t win them all. Apparently.'],
      2: ['I\'m afraid this one is gone, partner.', 'Let\'s save our strength for the next one, partner.'],
      3: ['Lost. I can feel it.', 'Poldi, it\'s gone. Admit it.', 'Why do I even play?'],
    }],

    // ---- what everyone sees ----
    fedTo: [0.55, { // your partner put an ace or ten on your trick: the winner thanks them
      1: ['Thanks for the {rank}, Ferdl!', 'Ferdl, you\'re a gentleman.', 'The {rank}! That\'s my Ferdl.'],
      2: ['Thank you for the {rank}, partner!', 'Lovely, partner. Pile them on.', 'That\'s what I call teamwork.'],
      3: ['Thanks, Poldi. About time.', 'The {rank}! Poldi, I could kiss you.', 'Now that\'s a partner.'],
    }],
    fedBy: [0.5, { // or the one who fed it says so
      1: ['Here, Ferdl, take the {rank}.', 'A little present for you, Ferdl.', 'Don\'t say I never give you anything, Ferdl.'],
      2: ['There you go, partner. A little present.', 'I thought you could use the {rank}, partner.', 'For you, partner.'],
      3: ['Here, Poldi. Don\'t say I never give you anything.', 'Take the {rank}, Poldi. I\'m feeling generous.'],
    }],
    trumpsGone: [0.6, { // the last trump has been played
      1: ['That\'s the last of the trumps.', 'No more trumps. Now the aces are in charge.', 'All the trumps gone. Now it gets interesting.'],
      2: ['All the trumps are out, partner.', 'No trumps left. Count your aces.'],
      3: ['No trumps left. Finally.', 'That was the last trump. I counted.'],
    }],

    // ---- announced games ----
    caught: [0.8, { // the Bettler took a trick: those against them
      1: ['Caught!', 'There goes the Bettler!', 'Gotcha. A trick for the Bettler.', 'Ha! Nobody escapes Poldi.'],
      2: ['Caught! Well played, partner.', 'There it is. A trick for the Bettler.'],
      3: ['Ha! Caught.', 'That\'s the Bettler done.', 'Got one. Finally.'],
    }],
    caughtMe: [0.8, { // and the Bettler themselves
      1: ['Oh no. Oh no no no.', 'I knew that card would be trouble.', 'Well, it was fun while it lasted.'],
      2: ['Oh dear. Sorry, partner.', 'I tried, partner. I really tried.'],
      3: ['Typical. Just typical.', 'I should never have said Bettler.'],
    }],
    clean: [0.35, { // the Bettler got through another trick: those against them
      1: ['Slippery, aren\'t you?', '{left} more tricks. Plenty of time.', 'Wriggle all you like. We\'ll get you.'],
      2: ['Keep at it, partner. We\'ll catch it yet.', 'Still clean. Hm.'],
      3: ['Still nothing? Hm.', 'Not for long. Not for long.'],
    }],
    cleanMe: [0.35, { // the Bettler
      1: ['Still clean!', 'Phew.', 'Not yet, my friends. Not yet.'],
      2: ['So far, so good.', 'Phew. {left} to go.'],
      3: ['Phew. Still alive.', 'Hm. {left} more.'],
    }],
    cleanMate: [0.35, { // the Bettler\'s partner, who sits out
      1: ['Go on, Ferdl. Duck!', 'Keep ducking, Ferdl.'],
      2: ['Careful now, partner.', 'Well ducked, partner.', 'You\'re doing fine, partner.'],
      3: ['Careful, Poldi.', 'Don\'t you dare take one, Poldi.'],
    }],
    broken: [0.8, { // a trick for those against a Gang, Bauernschnapser and the like
      1: ['Got one! That\'s the end of the {contract}.', 'A trick for us! {contract} over.', 'There it is!'],
      2: ['That\'s it, partner! The {contract} is gone.', 'One trick is all it takes. Well done.'],
      3: ['Ha! There goes the {contract}.', 'One trick. That\'s all we needed.'],
    }],
    brokenMe: [0.8, { // and the one who announced it
      1: ['Ah. Well, it was worth a try.', 'So close. So very close.', 'I demand a recount.'],
      2: ['Ah. Sorry, partner.', 'Well, that was brave of me.'],
      3: ['Typical.', 'I knew it. I knew it the moment I said it.'],
    }],
    allMine: [0.4, { // the one who announced it took another
      1: ['{left} to go.', 'All mine so far.', 'Keep them coming.'],
      2: ['{left} more, partner.', 'So far, so good.'],
      3: ['{left} more. Don\'t talk to me.', 'Still going.'],
    }],
    lastOne: [0.6, { 1: ['One more!', 'Just one more trick…'], 2: ['One more, partner!'], 3: ['One more. Nobody breathe.'] }],
    noneForUs: [0.35, { // those against it, still waiting for a trick
      1: ['Still nothing for us?', 'Come on, one trick…', 'Ferdl, do something.'],
      2: ['Patience, partner. One will come.', 'Still nothing. Hm.'],
      3: ['Not one trick. Not one.', 'Poldi, I have nothing. You?'],
    }],
    schnapserOn: [0.45, { // a Schnapser: 66 in the first three tricks
      1: ['{need} more, and {left} to find them in.', 'Getting there.', '{need} to go. Easy.'],
      2: ['{need} more, partner. Come on.', 'Getting there, partner.'],
      3: ['{need} more. I can do {need}.', 'Hm. {need} more.'],
    }],
    schnapserDoubt: [0.4, { // those against it
      1: ['{need} more in {left}? Good luck.', 'You\'ll never find {need} in {left}.'],
      2: ['They still need {need}, partner.', '{need} in {left}? I don\'t think so.'],
      3: ['{need} more. Never.', 'Not a chance.'],
    }],
    short: [0.7, { // a Schnapser three tricks in, short of 66
      1: ['Not enough! That\'s the {contract} gone.', 'Three tricks and not 66. Too bad.'],
      2: ['Not enough, partner! We\'ve got them.', 'Short! The {contract} is gone.'],
      3: ['Ha! Not enough.', 'Short. Lovely.'],
    }],
    shortMe: [0.7, { 1: ['Ah. Not quite.', 'So close.'], 2: ['Not quite enough. Sorry, partner.'], 3: ['Short. Of course.'] }],

    // after the deal, shown with the result
    iWon: [1, {
      1: ['That\'s how we do it in Vienna.', 'Close. Well, not really.', 'You played well. I played better.', 'Another one? I have all evening.', 'Another one for the book.'],
      3: ['Even I was surprised.', 'So. That was that.', 'Well, well. Ferdl wins one.'],
      2: ['Never mind, partner. Next one is ours.', 'Bad luck. It happens.'],
    }],
    iWonBig: [1, {
      1: ['Not one trick? I almost feel bad. Almost.', 'That went quickly. Did you even sit down?'],
      3: ['Not a single trick. I remember days like that.'],
      2: ['Ouch. Let\'s never talk about that one.'],
    }],
    youWon: [1, {
      1: ['All right, that was decent.', 'Lucky cards. Very lucky cards.', 'Fine. One for you. Don\'t get used to it.', 'I let you have that one.', 'Enjoy it while it lasts.'],
      2: ['Well played, partner.', 'See? We\'re good together.', 'Very nice.', 'Lovely, partner!'],
      3: ['Beaten again. It\'s the cards, not me.', 'I blame Poldi.', 'Again? Really?'],
    }],
    youWonBig: [1, {
      1: ['Not one trick for me? I want a recount.', 'We will never speak of this again.', 'Who taught you to play like that?'],
      2: ['They didn\'t get a single trick! Magnificent.'],
      3: ['Not one trick. I\'m going home.'],
    }],
    youMade: [1, { // you made what you announced
      1: ['{an} {contract}, and you made it. Respect.', 'Fine. That was quite something.', 'I did not see that coming.'],
      2: ['What {an} {contract}, partner!', 'Beautiful. I never doubted you.'],
      3: ['Hmph. {contract}. Lucky.', '{an} {contract}. I need a schnapps.'],
    }],
    youFailed: [1, {
      1: ['{an} {contract}? With those cards? Thank you very much.', 'Big words, small result.', 'Brave. Wrong, but brave.'],
      2: ['Brave try, partner.', 'Next time, partner.'],
      3: ['Ha! I knew it.', 'That\'s what you get.'],
    }],
    resiMade: [1, { 2: ['Did you see that, partner? {an} {contract}!', 'Not bad, hm?'], 1: ['Resi, you\'re a menace.'], 3: ['Resi. Always Resi.'] }],
    resiFailed: [1, { 2: ['Sorry, partner. I was too greedy.', 'Well. That was a mistake.'], 1: ['Thank you, Resi!'], 3: ['Ha. Even Resi.'] }],
    theyMade: [1, { // Poldi or Ferdl made it
      1: ['That\'s how you play {an} {contract}.', 'Easy. Next.', 'Did everybody see that?'],
      3: ['Ha! {contract}. Did you see that?', 'For once, it worked.'],
      2: ['Well, they earned that one.', 'Hm. Well played, I suppose.'],
    }],
    theyFailed: [1, {
      1: ['Well. It looked better in my head.', 'Nobody saw that. Agreed?'],
      3: ['Don\'t say anything.', 'Not one word, Poldi.'],
      2: ['Not this time!', 'That\'ll teach them, partner.'],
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
  // With two, Poldi talks to nobody but you.
  const usable = (x, n) => (typeof x === 'string' ? !taken.some((p) => NAME[p].test(x)) && (n === 4 || !/Ferdl|Resi|partner/.test(x))
    : n === 4 && !taken.includes(x[1]) && !taken.some((p) => NAME[p].test(x[0] + x[2])));

  // real: everyone's cards are here (a game against the computer), not stand-ins (online).
  // level(p): how well seat p plays, which is also how well they work things out.
  let real = true;
  let level = () => 'medium';
  const table = (o) => { real = o.real; level = o.level; };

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
  // An announcement by name, with "a" or "an" to go before it.
  const called = (type, names) => { const contract = names.contract(type); return { contract, an: /^[aeiou]/i.test(contract) ? 'an' : 'a' }; };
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
    if (move.t === 'bid' && G.CONTRACTS[move.type].ask) return null; // a question for the partner: their answer comes next
    if (move.t === 'agree' || move.t === 'refuse') { // p answers their partner
      const yes = move.t === 'agree';
      return you ? say(yes ? 'youYes' : 'youNo', n, [1, 2, 3], {}, mood) : say(yes ? 'mateYes' : 'mateNo', n, [p], {}, mood);
    }
    if (move.t === 'bid') return say(you ? 'youBid' : 'theyBid', n, you ? [1, 2, 3] : [p], called(move.type, names), mood);
    // Four players: everyone has their five cards and play is about to begin.
    if (move.t === 'pass' && before.phase === 'kontra' && s.phase === 'play' && s.contract.type === 'normal') return feeling(s, [1, 2, 2, 3], mood * 1.4);
    if (move.t === 'kontra') return say(you ? 'youDouble' : 'theyDouble', n, you ? [1, 2, 3] : [p], {}, mood);
    return null;
  }

  // When a trick is complete but still lies on the table.
  // level: how well Poldi plays. capBefore: what the table knew of each hand before the trick.
  function trick(s, names, mood, level, capBefore) {
    if (s.contract.type !== 'normal') return contract(s, names, mood);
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
      () => fed(s, win, names, mood),
      () => trumpsGone(s, names, mood),
      () => reckon(s, names, mood),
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

  // With four: someone put an ace or ten of their own on a trick their partner wins.
  function fed(s, win, names, mood) {
    if (s.n !== 4) return null;
    const gift = s.trick.find((t, i) => i && t.p === (win.p + 2) % 4 && points(t.c) >= 10); // put on, not led
    if (!gift) return null;
    const w = words(gift.c, names);
    if (gift.p === 0) return say('fedTo', 4, [2], w, mood);
    if (win.p === 0) return say('fedBy', 4, [2], w, mood);
    return Math.random() < 0.5 ? say('fedTo', 4, [win.p], w, mood) : say('fedBy', 4, [gift.p], w, mood);
  }

  // The trick that holds the last trump.
  function trumpsGone(s, names, mood) {
    if (!s.trick.some((t) => suit(t.c) === s.trump)) return null;
    let out = s.trick.filter((t) => suit(t.c) === s.trump).length;
    s.taken.forEach((t) => t.cards.forEach((c) => { if (suit(c) === s.trump) out++; }));
    return out === 5 ? say('trumpsGone', s.n, s.n === 4 ? [1, 2, 3] : [1], {}, mood) : null;
  }

  // Announced games: a Bettler caught or clean, a Gang broken or going on, a Schnapser counting.
  function contract(s, names, mood) {
    const n = s.n;
    const { type, by } = s.contract;
    const c = G.CONTRACTS[type];
    const win = G.best(s.trick, s.trump, G.tenHigh(s));
    const left = s.hands[by].length;
    const against = [1, 2, 3].filter((p) => team(p) !== team(by));
    const w = { ...called(type, names), left, name: names.player(by) };
    const me = (key) => (by ? say(key, n, [by], w, mood) : null);
    if (c.beggar) {
      if (win.p === by) return first([() => say('caught', n, against, w, mood), () => me('caughtMe')]);
      if (!left) return null;
      const options = [() => say('clean', n, against, w, mood), () => me('cleanMe'), () => say('cleanMate', n, [(by + 2) % 4], w, mood)];
      return first(Math.random() < 0.5 ? options : options.reverse());
    }
    if (!G.ownTrick(s, win.p)) return first([() => say(c.three ? 'short' : 'broken', n, against, w, mood), () => me(c.three ? 'shortMe' : 'brokenMe')]);
    if (c.three) {
      const side = team(by);
      const pot = s.trick.reduce((a, t) => a + points(t.c), 0);
      const need = 66 - s.points[side] - s.pending[side] - pot;
      const tricks = 2 - s.taken.length;
      if (need <= 0) return null;
      if (!tricks) return first([() => say('short', n, against, w, mood), () => me('shortMe')]);
      const v = { ...w, need, left: tricks === 1 ? 'one' : 'two' };
      return Math.random() < 0.5 ? say('schnapserOn', n, by ? [by, (by + 2) % 4] : [2], v, mood) : say('schnapserDoubt', n, against, v, mood);
    }
    if (!left) return null;
    if (left === 1) return say('lastOne', n, by ? [by] : [2], w, mood);
    return Math.random() < 0.5 ? me('allMine') : say('noneForUs', n, against, w, mood);
  }

  // What a computer player has worked out about the others' cards: who holds a big card, which
  // card decides the deal, or that the deal is as good as won or lost. Only from their own cards
  // and what everyone has seen; once each per deal.
  const told = new Set();
  let mark = null; // the deal they were told in
  function reckon(s, names, mood) {
    if (!real || !s.log || Math.random() > 0.5 * mood) return null;
    if (s.log[0] !== mark) { mark = s.log[0]; told.clear(); }
    const n = s.n;
    const who = (n === 4 ? [1, 2, 3] : [1]).filter((p) => !taken.includes(p) && s.hands[p].length >= 2 && level(p) !== 'easy');
    if (!who.length || (n === 2 && s.talon.length > 4)) return null;
    const me = who[Math.floor(Math.random() * who.length)];
    const o = AI.outlook(s, me, 50, level(me) === 'hard');
    const known = new Set(s.known.flat());
    if (s.n === 2 && s.talon.length) known.add(s.trumpCard);
    const big = (c) => points(c) >= 10 || (suit(c) === s.trump && rank(c) >= G.Q);
    const options = [];
    // A card that decides the deal: they win far more often when it is not on the other side.
    let best = null;
    for (const [k, x] of Object.entries(o.split)) {
      const c = +k;
      if (!big(c) && suit(c) !== s.trump) continue;
      if (known.has(c) || told.has(`d${c}`) || x[1] < 8 || x[3] < 8) continue;
      const swing = x[2] / x[3] - x[0] / x[1];
      if (swing >= 0.45 && (!best || swing > best.swing)) best = { c, swing };
    }
    if (best) {
      const held = o.held[best.c] || [];
      const theirs = [0, 1, 2, 3].filter((q) => q < n && team(q) !== team(me)).sort((a, b) => (held[b] || 0) - (held[a] || 0));
      const q = theirs[0];
      // Resi talks to you when you may be the one with it.
      const key = n === 2 ? 'decides2' : q === 0 || (me === 2 && (held[0] || 0) >= 0.3) ? 'decidesYou' : 'decidesThem';
      options.push(() => { told.add(`d${best.c}`); return say(key, n, [me], { ...words(best.c, names), name: names.player(q) }); });
    }
    // Who holds a big card: as good as certain, or a fair bet.
    const guesses = [];
    for (const [k, held] of Object.entries(o.held)) {
      const c = +k;
      if (!big(c) || known.has(c)) continue;
      held.forEach((x, q) => {
        if (q === me || x < 0.75 || team(q) === team(me) || told.has(`h${c}`)) return;
        guesses.push({ c, q, x, worth: points(c) + (suit(c) === s.trump ? 5 : 0) });
      });
    }
    guesses.sort((a, b) => b.worth - a.worth);
    const g = guesses[0];
    if (g) {
      const sure = g.x >= 0.95;
      const key = g.q === 0 ? (sure ? 'sureYou' : 'betYou') : sure ? 'sureThem' : 'betThem';
      options.push(() => { told.add(`h${g.c}`); return say(key, n, [me], { ...words(g.c, names), name: names.player(g.q) }); });
    }
    // The deal as good as decided.
    if (s.taken.length && !told.has(`w${me}`) && (o.win >= 0.92 || o.win <= 0.08)) {
      options.push(() => { told.add(`w${me}`); return say(o.win >= 0.92 ? 'sureWin' : 'sureLoss', n, [me]); });
    }
    if (!options.length) return null;
    return options[Math.floor(Math.random() * options.length)]();
  }

  // Someone has just led. Their partner (with four) shows what they make of it; with two, Poldi,
  // now and then, about your lead, and a third of the time it is a bluff. Returns
  // { face: { p, mood } | null, line } or null.
  function led(before, s, move, names, mood) {
    if (move.t !== 'play' || before.trick.length || s.contract.type !== 'normal' || s.phase !== 'play') return null;
    const n = s.n;
    const by = before.turn;
    const q = n === 4 ? (by + 2) % 4 : 1 - by;
    const w = words(move.c, names);
    const trumps = () => (suit(move.c) === s.trump && Math.random() < 0.6
      ? { face: null, line: say('trumpLead', n, [1, 2, 3].filter((p) => p < n && team(p) !== team(by)), w, mood) } : null);
    if (!q || taken.includes(q) || Math.random() > (n === 2 ? 0.4 * mood : 0.35 + 0.65 * mood)) return trumps();
    let like = s.led && s.led.c === move.c ? s.led.like : real ? AI.likes(s, q, move.c) : 0;
    if (n === 2 && Math.random() < 0.33) like = Math.random() < 0.5 ? 1 : -1;
    if (!like) return trumps();
    const key = (like > 0 ? 'likeLead' : 'hateLead') + (n === 2 ? '2' : '');
    return { face: { p: q, mood: like > 0 ? 'happy' : 'grumble' }, line: say(key, n, [q], w, mood) };
  }

  // While you think.
  const slow = (n) => say('slow', n, n === 4 ? [1, 2, 3] : [1]);

  // A closing word for the result. done: the match is decided too.
  function over(s, done, names) {
    const n = s.n;
    const r = s.result;
    const all = n === 4 ? [1, 2, 3] : [1];
    if (done) return say(r.winner === 0 ? 'youWonMatch' : 'iWonMatch', n, all);
    const { type, by } = s.contract;
    if (type !== 'normal' && names) {
      const made = r.winner === team(by);
      const key = by === 0 ? 'you' : by === 2 ? 'resi' : 'they';
      return say(key + (made ? 'Made' : 'Failed'), n, all, called(type, names));
    }
    if (r.reason === 'closed') return say(s.closer === 0 ? 'closeFailed' : 'iCloseFailed', n, [1]);
    const big = s.contract.type === 'normal' && !r.loserTricks && r.reason !== 'false';
    return say(r.winner === 0 ? (big ? 'youWonBig' : 'youWon') : big ? 'iWonBig' : 'iWon', n, all);
  }

  window.SchnapsenTalk = { start, moved, trick, led, slow, over, people, table, SAID };
})();
