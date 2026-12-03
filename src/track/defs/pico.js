// Pico Escarcha: montaña nevada. Circuito: baja por la ladera con saltos y un puente de hielo sin baranda,
// cruza una cueva y vuelve a subir por un valle con turbos hasta la cima.
// Tramos: length (m), turn (grados de giro total, + = derecha; en circuito suman 360), slope (grados de bajada).
// climb: true = subida calculada para cerrar la vuelta. edge: 'open' | 'openL' | 'openR' = borde sin pared (caída); en curvas va por dentro: cortar camino arriesga caerse.
export default {
  id: 'pico',
  seed: 7341,
  loop: true,
  laps: 3,
  // Atajo oculto: tras la cortina de ramas escarchadas, una grieta corta la curva de la cueva por dentro (con un turbo).
  shortcuts: [
    { name: 'Grieta escondida', from: 800, to: 1320, side: 'R', angle: 25, k: 0.45, halfWidth: 4.2, pads: [140] },
  ],
  segments: [
    { type: 'open', length: 90, slope: 2, halfWidth: 9.5, start: true },
    { type: 'open', length: 150, turn: 35, slope: 2.5 },
    { type: 'jump', gap: 14, vMin: 18, vMax: 40, maxLand: 18, rampAngle: 8, slope: 2.5 },
    { type: 'open', length: 130, turn: 40, slope: 2, edge: 'openR' },
    { type: 'narrow', length: 140, slope: 2, style: 'bridge', edge: 'open', halfWidth: 4.5 },
    { type: 'slalom', length: 170, slope: 2, wiggles: 2, amp: 12 },
    { type: 'boost', length: 100, turn: 30, slope: 2 },
    { type: 'cave', length: 180, turn: 45, slope: 2 },
    { type: 'open', length: 130, turn: 35, slope: 1 },
    { type: 'boost', length: 160, climb: true },
    { type: 'open', length: 260, turn: 45, climb: true, edge: 'openR' },
    { type: 'narrow', length: 170, turn: 15, climb: true, style: 'ledgeL', edge: 'openR' },
    { type: 'jump', gap: 16, vMin: 20, vMax: 40, maxLand: 18, rampAngle: 8, slope: 3 },
    { type: 'slalom', length: 110, turn: 35, slope: 1, wiggles: 1.5, amp: 10 },
    { type: 'boost', length: 120, climb: true },
    { type: 'open', length: 270, turn: 50, climb: true, edge: 'openR' },
    { type: 'open', length: 110, turn: 30, climb: true },
    { type: 'open', length: 60, slope: 2, halfWidth: 9.5, finish: true },
  ],
};
