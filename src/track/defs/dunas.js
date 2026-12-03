// Dunas Espejismo: desierto de arenisca al mediodía. Circuito: baja por las dunas entre cactus, salta un cauce seco,
// cruza una mesa por un túnel, pasa un puente colgante sobre el oasis y sube por una cornisa del cañón hasta la salida.
// climb: true = subida calculada para cerrar la vuelta. edge: 'open' | 'openL' | 'openR' = borde sin pared (caída); en curvas va por dentro: cortar camino arriesga caerse.
export default {
  id: 'dunas',
  seed: 5183,
  loop: true,
  laps: 3,
  // Atajo oculto: tras la cortina de hojas de palma secas, un paso entre dunas corta por dentro la curva de la cornisa
  // (con un puente corto de tablones sobre el barranco y dos turbos).
  shortcuts: [
    { name: 'Paso del espejismo', from: 1140, to: 1580, side: 'L', angle: 30, k: 0.35, halfWidth: 4.2, pads: [120, 260] },
  ],
  segments: [
    { type: 'open', length: 90, slope: 2, halfWidth: 9.5, start: true },
    { type: 'open', length: 140, turn: -40, slope: 3 },
    { type: 'slalom', length: 180, slope: 2.5, wiggles: 2.5, amp: 12 },
    { type: 'jump', gap: 16, vMin: 20, vMax: 40, maxLand: 18, rampAngle: 8, slope: 3 },
    { type: 'open', length: 140, turn: 25, slope: 2, edge: 'openR' },
    { type: 'cave', length: 200, turn: -65, slope: 2 },
    { type: 'narrow', length: 150, slope: 1.5, style: 'bridge', edge: 'open', halfWidth: 4.5 },
    { type: 'boost', length: 100, climb: true },
    { type: 'open', length: 180, turn: -70, slope: 1, edge: 'openL' },
    { type: 'narrow', length: 160, turn: -30, climb: true, style: 'ledgeR', edge: 'openL' },
    { type: 'slalom', length: 150, slope: 1.5, wiggles: 2, amp: 12 },
    { type: 'jump', gap: 16, vMin: 20, vMax: 40, maxLand: 18, rampAngle: 8, slope: 3 },
    { type: 'open', length: 200, turn: -45, slope: 1 },
    { type: 'boost', length: 150, climb: true },
    { type: 'open', length: 300, turn: -25, climb: true, edge: 'openL' },
    { type: 'cave', length: 160, turn: -10, climb: true },
    { type: 'open', length: 260, turn: -50, climb: true, edge: 'openL' },
    { type: 'open', length: 140, turn: -50, climb: true },
    { type: 'open', length: 70, slope: 2, halfWidth: 9.5, finish: true },
  ],
};
