// Datos de diseño compartidos (ver docs/DISENO.md). Fuente única de verdad para personajes,
// objetos, mejoras y recompensas.

export const CHARACTERS = [
  { id: 'tuko',   name: 'Tuko',   animal: 'geco',    furColor: 0x9be33a, kartColor: 0xffd23f, power: 'turbo',   cost: 0 },
  { id: 'mora',   name: 'Mora',   animal: 'topo',    furColor: 0x8e5cc4, kartColor: 0x2ec4b6, power: 'sismo',   cost: 0 },
  { id: 'chispa', name: 'Chispa', animal: 'zorro',   furColor: 0xff8c2b, kartColor: 0xe63946, power: 'burbuja', cost: 0 },
  { id: 'bruno',  name: 'Bruno',  animal: 'oso',     furColor: 0x8b5a2b, kartColor: 0x2d6a4f, power: 'embestida', cost: 600 },
  { id: 'nilo',   name: 'Nilo',   animal: 'rana',    furColor: 0x3a86ff, kartColor: 0xff9f1c, power: 'brinco',  cost: 900 },
  { id: 'kiko',   name: 'Kiko',   animal: 'mapache', furColor: 0x8d99ae, kartColor: 0x7b2cbf, power: 'humo',    cost: 1200 },
  { id: 'pipo',   name: 'Pipo',   animal: 'pinguino', furColor: 0x2b3a55, kartColor: 0x4cc9f0, power: 'ventisca', cost: 800 },
  { id: 'lila',   name: 'Lila',   animal: 'conejo',  furColor: 0xf4c6dc, kartColor: 0xf15bb5, power: 'zanahoria', cost: 1000 },
  { id: 'toto',   name: 'Toto',   animal: 'tortuga', furColor: 0x7cb518, kartColor: 0x8d5524, power: 'caparazon', cost: 1400 },
  { id: 'rufo',   name: 'Rufo',   animal: 'cerdo',   furColor: 0xff9eb5, kartColor: 0xffbe0b, power: 'alcancia', cost: 1600 },
  { id: 'zuri',   name: 'Zuri',   animal: 'buho',    furColor: 0x9c6644, kartColor: 0x3a0ca3, power: 'rayo',    cost: 1800 },
  { id: 'misu',   name: 'Misu',   animal: 'gato',    furColor: 0xf8f9fa, kartColor: 0x111827, power: 'garra',   cost: 2000 },
  { id: 'gaspar', name: 'Cris Valencia', animal: 'cabra',   furColor: 0xb9a58a, kartColor: 0x3d5a80, power: 'cabezazo', cost: 2200 },
];

export const POWERS = {
  turbo:     { name: 'Lengüetazo Turbo', description: 'Dash fuerte de 1.2 s' },
  sismo:     { name: 'Sismo',            description: 'Onda que hace girar a los rivales cercanos' },
  burbuja:   { name: 'Burbuja',          description: 'Escudo de 5 s con boost suave' },
  embestida: { name: 'Embestida',        description: 'Empuja rivales y no frena en paredes por 4 s' },
  brinco:    { name: 'Superbrinco',      description: 'Salto enorme hacia adelante' },
  humo:      { name: 'Bomba de humo',    description: 'Nube que frena a quien la cruce' },
  ventisca:  { name: 'Ventisca',         description: 'Frena 2 s a los rivales que van delante (hasta 60 m)' },
  zanahoria: { name: 'Zanahorias',       description: 'Tres turbos seguidos' },
  caparazon: { name: 'Caparazón',        description: 'Escudo y embestida por 3 s' },
  alcancia:  { name: 'Alcancía',         description: '+10 monedas e imán por 8 s' },
  rayo:      { name: 'Rayo',             description: 'Hace girar a los 2 rivales más cercanos por delante' },
  garra:     { name: 'Zarpazo',          description: 'Roba el objeto del rival de adelante y da un turbo' },
  cabezazo:  { name: 'Cabezazo',         description: 'Embiste al rival de adelante (hasta 30 m): lo hace girar y te da un turbo' },
};

export const POWER_CHARGE_TIME = 14;      // s para cargar al 100 %
export const POWER_CHARGE_PER_COIN = 0.04;

export const ITEMS = {
  cohete:    { name: 'Cohete',          icon: '🚀' },
  bolaNieve: { name: 'Bola de nieve',   icon: '❄️' },
  miel:      { name: 'Charco de miel',  icon: '🍯' },
  iman:      { name: 'Imán',            icon: '🧲' },
  revuelto:  { name: 'Revuelto',        icon: '🔀' }, // dura 2 s: si no se usa, se pierde
};

export const UPGRADES = {
  engine:   { name: 'Motor',       perLevel: 0.025 },
  accel:    { name: 'Aceleración', perLevel: 0.045 },
  handling: { name: 'Manejo',      perLevel: 0.06 },
  boost:    { name: 'Turbo',       perLevel: 0.035 },
};
export const UPGRADE_COSTS = [100, 200, 400, 700, 1100];
export const MAX_UPGRADE_LEVEL = UPGRADE_COSTS.length;

export const PLACE_REWARDS = [150, 100, 70, 40, 20, 20];
export const RACERS_PER_RACE = 6;

// Nivel de mejoras de la IA por pista [min, max]
export const AI_UPGRADE_RANGE = { pico: [0, 1], selva: [1, 3], canon: [3, 5], dunas: [4, 5] };
export const TRACK_ORDER = ['pico', 'selva', 'canon', 'dunas'];
