// Selva Eco: jungla. Circuito alrededor de un templo: cuevas largas, dos puentes de madera sin baranda
// sobre el río, slalom entre árboles y una subida larga por la escalinata del templo.
// climb: true = subida calculada para cerrar la vuelta. edge: 'open' | 'openL' | 'openR' = borde sin pared (caída); en curvas va por dentro: cortar camino arriesga caerse.
export default {
  id: 'selva',
  seed: 2214,
  loop: true,
  laps: 3,
  // Atajo oculto: detrás de las lianas, un sendero con un puente colgante sin baranda y dos turbos.
  shortcuts: [
    { name: 'Sendero de lianas', from: 1540, to: 2170, side: 'L', angle: 30, k: 0.4, halfWidth: 4.2, pads: [200, 360] },
  ],
  segments: [
    { type: 'open', length: 90, slope: 2, halfWidth: 9.5, start: true },
    { type: 'open', length: 130, turn: -35, slope: 3 },
    { type: 'slalom', length: 190, slope: 3, wiggles: 3, amp: 12 },
    { type: 'cave', length: 220, turn: -40, slope: 2.5 },
    { type: 'narrow', length: 130, slope: 1.5, style: 'bridge', edge: 'open', halfWidth: 4.5 },
    { type: 'jump', gap: 16, vMin: 20, vMax: 40, maxLand: 18, rampAngle: 8, slope: 3 },
    { type: 'open', length: 120, turn: -45, slope: 2, edge: 'openL' },
    { type: 'boost', length: 80, climb: true },
    { type: 'narrow', length: 150, turn: -25, climb: true, style: 'ledgeR', edge: 'openL' },
    { type: 'cave', length: 200, turn: -35, climb: true },
    { type: 'slalom', length: 160, slope: 2, wiggles: 2.5, amp: 13 },
    { type: 'narrow', length: 110, turn: -20, slope: 1, style: 'bridge', edge: 'open', halfWidth: 4.5 },
    { type: 'jump', gap: 14, vMin: 18, vMax: 40, maxLand: 18, rampAngle: 8, slope: 3 },
    { type: 'open', length: 150, turn: -50, slope: 1, edge: 'openL' },
    { type: 'boost', length: 150, climb: true },
    { type: 'open', length: 300, turn: -30, climb: true },
    { type: 'slalom', length: 290, turn: -30, climb: true, wiggles: 2, amp: 8 },
    { type: 'open', length: 180, turn: -50, climb: true, edge: 'openL' },
    { type: 'open', length: 70, slope: 2, halfWidth: 9.5, finish: true },
  ],
};
