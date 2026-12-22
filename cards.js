// Three decks: pictures in cards/, made by the code in mockups/photoreal/ (figure.js, stage.js, alps.js, acts.js).
// Picture cards also have a short film of the same name (.webm), shown by motion.js.
//   'schnaps'   Schnapskarten Franzoesisch, letters B D K, living portraits before the Alps
//   'standard'  international deck, letters J Q K, gold and enamel; its files start with s
//   'doppel'    Doppeldeutsche, German suits, letters U O K, carved wood, seasons on the aces; files start with t
(function () {
  'use strict';
  // Suit shapes for the score bar and buttons, in a box from -50 to 50.
  const PIP = [
    'M0 46C-14 26-48 6-48-18C-48-36-35-46-22-46C-11-46-3-39 0-29C3-39 11-46 22-46C35-46 48-36 48-18C48 6 14 26 0 46Z',
    'M0-48C12-28 46-12 46 12C46 27 35 35 24 35C15 35 8 31 4 24C5 34 9 42 17 48H-17C-9 42-5 34-4 24C-8 31-15 35-24 35C-35 35-46 27-46 12C-46-12-12-28 0-48Z',
    'M0-50C9-32 22-14 37 0C22 14 9 32 0 50C-9 32-22 14-37 0C-22-14-9-32 0-50Z',
    'M0-48C13-48 23-38 23-26C23-19 20-13 15-9C19-11 23-12 27-12C39-12 48-2 48 9C48 21 39 31 27 31C17 31 8 25 4 17C5 31 9 41 17 48H-17C-9 41-5 31-4 17C-8 25-17 31-27 31C-39 31-48 21-48 9C-48-2-39-12-27-12C-23-12-19-11-15-9C-20-13-23-19-23-26C-23-38-13-48 0-48Z',
  ];
  // German suits, in colour.
  const O = 'stroke="#241d22" stroke-width="5" stroke-linejoin="round"';
  const LEAF = 'M0-30C-6-40-12-46-20-49C-22-40-28-34-40-30C-47-8-40 16 0 34C40 16 47-8 40-30C28-34 22-40 20-49C12-46 6-40 0-30Z';
  const GERMAN = [
    `<path d="${PIP[0]}" fill="#e02b33"/><path d="M0 46C14 26 48 6 48-18C48-36 35-46 22-46C11-46 3-39 0-29Z" fill="#8e1524"/><path d="${PIP[0]}" fill="none" ${O}/>`,
    `<path d="M0 30Q1 42 12 48" fill="none" stroke="#7a5230" stroke-width="7"/><path d="${LEAF}" fill="#e6b950"/><path d="M0-30C6-40 12-46 20-49C22-40 28-34 40-30C47-8 40 16 0 34Z" fill="#2f6a55"/><path d="${LEAF}" fill="none" ${O}/>`,
    `<circle cy="42" r="7" fill="#d8382f" ${O}/><circle cy="-3" r="42" fill="#e8bd55"/><path d="M-41 8Q0 28 41 8A42 42 0 0 1-41 8Z" fill="#68b0a4"/><path d="M-42-8Q0 12 42-8L41 8Q0 28-41 8Z" fill="#d42c34" ${O}/><circle cx="-3" cy="-26" r="7" fill="#241d22"/><circle cy="-3" r="42" fill="none" ${O}/>`,
    `<path d="M0 36Q0 45 12 49" fill="none" stroke="#7a5230" stroke-width="7"/><path d="M-21 4C-24-18-22-36-14-44C-6-49 6-49 14-44C22-36 24-18 21 4Z" fill="#e8bd55"/><path d="M0 4V-48C6-48 10-47 14-44C22-36 24-18 21 4Z" fill="#a21d2c"/><path d="M-21 4C-24-18-22-36-14-44C-6-49 6-49 14-44C22-36 24-18 21 4Z" fill="none" ${O}/><path d="M-31 8C-32-4 32-4 31 8C31 28 16 40 0 40C-16 40-31 28-31 8Z" fill="#68b0a4" ${O}/>`,
  ];
  const PRE = { standard: 's', doppel: 't' };
  const image = (name) => `<img src="cards/${name}.webp" alt="" draggable="false" decoding="sync">`;
  window.SchnapsenCards = {
    // The film of a card, or null. The Doppeldeutsche aces are people too: the four seasons.
    film: (c, deck) => (c % 5 < 3 || (deck === 'doppel' && c % 5 === 4) ? `cards/${PRE[deck] || ''}${c}.webm` : null),
    face: (c, deck) => image((PRE[deck] || '') + c),
    back: (deck) => image((PRE[deck] || '') + 'back'),
    pip: (s, size = 20, deck) => `<svg viewBox="-52 -52 104 104" width="${size}" height="${size}" aria-hidden="true">${deck === 'doppel' ? GERMAN[s] : `<path d="${PIP[s]}" fill="currentColor"/>`}</svg>`,
  };
})();
