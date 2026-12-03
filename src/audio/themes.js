// Temas musicales originales, tono adulto: tonalidades menores/frigias, guitarra distorsionada,
// bajo reese, arpegios con delay y batería con pegada. Notación compacta:
//  - chords: grado del acorde por compás (tríada diatónica de la escala).
//  - melody: un string por compás con tokens separados por espacio (8 = corcheas, 16 = semicorcheas).
//    Número = grado de la escala (1 = tónica, 8 = tónica una octava arriba, 0 = séptimo grado abajo),
//    sufijo '#'/'b' altera medio tono, '-' sostiene la nota anterior, '.' silencio.
//  - bass: 16 caracteres por compás: R raíz, 3 tercera, 5 quinta, O octava, '-' sostener, '.' silencio.
//  - chordRhythm / padRhythm: 'x' ataca el acorde, '-' sostiene, '.' silencio.
//  - powerRhythm: guitarra en quintas sobre la raíz del acorde: 'x'/'X' abierta, 'm' palm mute, '-' sostiene.
//  - arp: 16 chars, 1-3 = notas del acorde, 4-6 = las mismas una octava arriba, '.' nada.
//  - drums: {instrumento: 16 chars}, 'X' acento, 'x' normal, 'g' fantasma, '.' nada.
//    Instrumentos: b bombo, n caja, h hat, o hat abierto, y ride, t tom, f tom de piso, x platillo
//    (k, s, c, r, z, p, l siguen disponibles).
//  - fill: batería que reemplaza a la de la sección en su último compás.
//  - root: nota MIDI base; leadOct/bassOct/powerOct/arpOct: desplazamiento en semitonos.
//  - delay: {mix, feedback} eco de corchea con puntillo para lead y arpegio.

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  phrygianDom: [0, 1, 4, 5, 7, 8, 10], // aire desértico (segundo grado bemol, tercera mayor)
};

// ---------------- MENÚ: nocturno, synthwave oscuro (La menor) ----------------
const menuA = {
  chords: [1, 6, 7, 1, 1, 6, 4, 5],
  melody: [
    '. . . . . . . .',
    '. . . . . . . .',
    '5 - - - 3 - 2 -',
    '1 - - - - - . .',
    '. . . . . . . .',
    '3 - - - 5 - 6 -',
    '4 - - - 3 - 2 -',
    '2 - - - - - . .',
  ],
  bass: 'R-------R---5---',
  padRhythm: 'x---------------',
  arp: '1453145314531453',
  drums: { b: 'x.......x.......', h: 'g.g.g.g.g.g.g.g.' },
  fill: { b: 'x.......x.......', h: 'g.g.g.g.g.g.g.g.', n: '............g.x.' },
};
const menuB = {
  chords: [4, 6, 3, 7, 4, 6, 5, 5],
  melody: [
    '8 - - - 7 - 6 -',
    '6 - - - 5 - - -',
    '5 - 3 - 5 - 8 -',
    '7 - - - - - . .',
    '8 - - - 10 - 9 -',
    '8 - - - 6 - - -',
    '7 - - - 5 - 7 -',
    '5 - - - - - . .',
  ],
  bass: 'R-.R-.R-R-.R-.5-',
  padRhythm: 'x-------x-------',
  arp: '1453145314531453',
  drums: { b: 'x.......x.......', n: '....x.......x...', h: 'x.g.x.g.x.g.x.g.' },
  fill: { b: 'x.......x.x.....', n: '....x.......xgxX', h: 'x.g.x.g.x.g.....' },
};

// ---------------- PICO: hard rock de bajada (Mi menor) ----------------
const picoA = {
  chords: [1, 1, 6, 7, 1, 1, 4, 5],
  melody: [
    '8 - - - 7 - 5 -',
    '. . . . . . . .',
    '6 - - - 5 - 3 -',
    '4 - 5 - . . . .',
    '8 - - - 7 - 5 -',
    '. . . . 10 - 9 -',
    '8 - 7 - 6 - 4 -',
    '5 - - - - - . .',
  ],
  bass: 'R.R.R.R.R.R.R.O.',
  powerRhythm: 'x-mmx-mmx-mmx-m.',
  drums: { b: 'x.x...x.x.x...x.', n: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
  fill: { b: 'x.x...x.x.......', n: '....x...xxxxXXXX', f: '........x.x.x.x.' },
};
const picoB = {
  chords: [6, 7, 1, 1, 6, 7, 5, 5],
  melody: [
    '10 - - - 9 - 8 -',
    '9 - - - 8 - 7 -',
    '8 - - - - - 5 -',
    '7 - 8 - . . . .',
    '10 - - - 12 - 10 -',
    '11 - - - 10 - 9 -',
    '9 - - - 7 - - -',
    '7# - - - - - . .',
  ],
  bass: 'R.R.R.R.R.R.R.R.',
  powerRhythm: 'X-------x-----m.',
  drums: { b: 'x.x...x.x.x...x.', n: '....X.......X...', y: 'x.x.x.x.x.x.x.x.', o: '..............x.' },
  fill: { b: 'x.x...x.x.......', n: '....X...xxxxXXXX', f: '........x.x.x.x.', x: '..............x.' },
};

// ---------------- SELVA: techno tribal oscuro (Re frigio) ----------------
const selvaA = {
  chords: [1, 2, 1, 2, 1, 7, 6, 2],
  melody: [
    '. . . . . . . .',
    '. . . . . . . .',
    '8 - - - 9 - 8 -',
    '5 - - - - - . .',
    '. . . . . . . .',
    '. . . . . . . .',
    '8 - - - 9 - 10 -',
    '9 - - - - - . .',
  ],
  bass: '..R...R...R...R.',
  arp: '1.41.43.1.41.45.',
  padRhythm: 'x---------------',
  drums: { b: 'x...x...x...x...', h: '..x...x...x...x.', t: '......x......x..', f: 'x.........x.....' },
  fill: { b: 'x...x...x...x...', t: '......x...x.x.x.', f: '........x.x.x.xx', h: '..x...x.........' },
};
const selvaB = {
  chords: [1, 2, 1, 2, 6, 7, 2, 2],
  melody: [
    '8 - - - 9 - 8 -',
    '9 - - - 10 - 9 -',
    '8 - - - 12 - 11 -',
    '10 - - - 9 - - -',
    '8 - - - 6 - 8 -',
    '9 - - - 7 - 9 -',
    '9 - - - - - - -',
    '9 - - - 8 - - .',
  ],
  bass: '..R.R.R...R.R.R.',
  arp: '1.41.43.1.41.45.',
  powerRhythm: 'x..x..x...x.....',
  drums: { b: 'x...x...x...x...', n: '....x.......x...', h: '..x...x...x...x.', o: '..x...x...x...x.', t: '......x......x..' },
  fill: { b: 'x...x...x...x...', n: '....x.......xxXX', f: '........x.x.x.xx', x: '..............x.' },
};

// ---------------- CAÑÓN: metal industrial, el más rápido (Mi frigio) ----------------
const canonA = {
  chords: [1, 1, 2, 1, 1, 1, 7, 2],
  melody: [
    '1 . 2 . 1 . 5 4',
    '3 - 2 - 1 - . .',
    '2 . 3 . 2 . 6 5',
    '4 - 3 - 2 - . .',
    '8 . 9 . 8 . 12 11',
    '10 - 9 - 8 - 5 -',
    '7 - - - 6 - 7 -',
    '9 - - - - - . .',
  ],
  bass: 'RRRRRRRRRRRRR.R.',
  powerRhythm: 'mmmmmmmmmmmmx-x-',
  drums: { b: 'x.x.x.x.x.x.x.x.', n: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
  fill: { b: 'x.x.x.x.........', n: '....x...xxxxXXXX', f: '........x.x.x.x.' },
};
const canonB = {
  chords: [6, 7, 1, 1, 6, 7, 2, 2],
  melody: [
    '13 - - - 12 - - -',
    '14 - - - 12 - - -',
    '12 - 11 - 10 - 9 -',
    '8 - - - - - . .',
    '13 - - - 15 - - -',
    '14 - - - 12 - 11 -',
    '9 - - - 10 - 9 -',
    '8 - - - - - . .',
  ],
  bass: 'R.R.R.R.R.R.R.R.',
  powerRhythm: 'X-----x-----x-m.',
  padRhythm: 'x-------x-------',
  drums: { b: 'xxxxxxxxxxxxxxxx', n: '....X.......X...', y: 'x.x.x.x.x.x.x.x.' },
  fill: { b: 'xxxxxxxx........', n: 'x.x.x.x.xxxxXXXX', f: '........x.x.x.x.', x: '..............x.' },
};

// ---------------- DUNAS: rock desértico con delay, pesado y caluroso (Re frigio dominante) ----------------
const dunasA = {
  chords: [1, 2, 1, 2, 1, 2, 7, 1],
  melody: [
    '. . . . . . . .',
    '. . . . . . . .',
    '5 - 6 - 5 - 3 -',
    '2 - - - 1 - . .',
    '. . . . . . . .',
    '. . . . . . . .',
    '8 - 9 - 10 - 9 -',
    '8 - - - - - . .',
  ],
  bass: 'R..R..R.R..R.5O.',
  arp: '1.3.5.3.1.3.6.5.',
  powerRhythm: 'm.m.m.mmm.m.x---',
  padRhythm: 'x---------------',
  drums: { b: 'x.....x...x.....', n: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', p: '..x..x.x..x..x.x', l: 'x.......x...x...' },
  fill: { b: 'x.....x.x.......', n: '....x...xxxxXXXX', p: 'x.x.x.x.........', f: '........x.x.x.x.' },
};
const dunasB = {
  chords: [6, 7, 1, 1, 4, 5, 2, 1],
  melody: [
    '8 - - 9 8 - 6 .',
    '7 - 6 - 5 - . .',
    '8 . 9 10 9 8 6 5',
    '5 - - - - - . .',
    '11 - 10 - 9 - 8 -',
    '9 - 8 - 7 - 5 .',
    '6 - 5 - 2 - 3 2',
    '1 - - - - - . .',
  ],
  bass: 'R.R.R.R.R.R.R5O.',
  powerRhythm: 'X-----x-----x-m.',
  padRhythm: 'x-------x-------',
  drums: { b: 'x.x...x.x.x...x.', n: '....X.......X...', y: 'x.x.x.x.x.x.x.x.', l: 'x.......x...x...', o: '..............x.' },
  fill: { b: 'x.x...x.x.......', n: '....X...xxxxXXXX', f: '........x.x.x.x.', x: '..............x.' },
};

export const THEMES = {
  menu: {
    bpm: 96, swing: 0, root: 57, scale: 'minor',
    lead: 'darkLead', padInst: 'darkPad', bassInst: 'reese', arpInst: 'arpPluck',
    leadOct: 12, bassOct: -24, arpOct: 12, powerOct: -12, gain: 0.5, crash: false,
    delay: { mix: 0.35, feedback: 0.4 },
    sections: { A: menuA, B: menuB },
    order: ['A', 'B', 'A', 'B'],
  },
  pico: {
    bpm: 150, swing: 0, root: 52, scale: 'minor',
    lead: 'darkLead', padInst: 'darkPad', bassInst: 'reese', arpInst: 'arpPluck',
    leadOct: 12, bassOct: -24, powerOct: -12, gain: 0.42, crash: true,
    delay: { mix: 0.2, feedback: 0.25 },
    sections: { A: picoA, B: picoB },
    order: ['A', 'B', 'A', 'B'],
  },
  selva: {
    bpm: 124, swing: 0.08, root: 50, scale: 'phrygian',
    lead: 'darkLead', padInst: 'darkPad', bassInst: 'reese', arpInst: 'acid',
    leadOct: 12, bassOct: -24, arpOct: 0, powerOct: -12, gain: 0.45, crash: true,
    delay: { mix: 0.3, feedback: 0.35 },
    sections: { A: selvaA, B: selvaB },
    order: ['A', 'B', 'A', 'B'],
  },
  canon: {
    bpm: 168, swing: 0, root: 52, scale: 'phrygian',
    lead: 'darkLead', padInst: 'darkPad', bassInst: 'reese', arpInst: 'arpPluck',
    leadOct: 12, bassOct: -24, powerOct: -12, gain: 0.38, crash: true,
    delay: { mix: 0.15, feedback: 0.2 },
    sections: { A: canonA, B: canonB },
    order: ['A', 'B', 'A', 'B'],
  },
  dunas: {
    bpm: 132, swing: 0.06, root: 50, scale: 'phrygianDom',
    lead: 'darkLead', padInst: 'darkPad', bassInst: 'reese', arpInst: 'arpPluck',
    leadOct: 12, bassOct: -24, arpOct: 12, powerOct: -12, gain: 0.42, crash: true,
    delay: { mix: 0.32, feedback: 0.38 },
    sections: { A: dunasA, B: dunasB },
    order: ['A', 'B', 'A', 'B'],
  },
};
