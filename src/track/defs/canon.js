// Cañón Brasa: cañón volcánico. Circuito: baja del cráter con saltos grandes, cruza un lago de lava por cornisas
// sin baranda y sube en espiral por la ladera del volcán hasta la salida.
// climb: true = subida calculada para cerrar la vuelta. edge: 'open' | 'openL' | 'openR' = borde sin pared (caída); en curvas va por dentro: cortar camino arriesga caerse.
export default {
  id: 'canon',
  seed: 9907,
  loop: true,
  laps: 3,
  // Atajo oculto: tras la cortina de ceniza, un puente de basalto sobre la lava con dos turbos.
  shortcuts: [
    { name: 'Puente de basalto', from: 1000, to: 1580, side: 'R', angle: 30, k: 0.4, halfWidth: 4.2, pads: [160, 340] },
  ],
  segments: [
    { type: 'open', length: 90, slope: 2, halfWidth: 9.5, start: true },
    { type: 'open', length: 140, turn: 30, slope: 3.5 },
    { type: 'jump', gap: 20, vMin: 22, vMax: 40, maxLand: 18, rampAngle: 8, slope: 3.5 },
    { type: 'cave', length: 190, turn: 20, slope: 2.5 },
    { type: 'boost', length: 90, slope: 2 },
    { type: 'narrow', length: 140, turn: 20, slope: 1, style: 'bridge', edge: 'open', halfWidth: 4.5 },
    { type: 'jump', gap: 22, vMin: 24, vMax: 40, maxLand: 20, rampAngle: 8, slope: 3 },
    { type: 'slalom', length: 170, turn: 30, slope: 1.5, wiggles: 2, amp: 12, edge: 'openR' },
    { type: 'open', length: 250, turn: 50, slope: 1, edge: 'openR' },
    { type: 'boost', length: 150, climb: true },
    { type: 'narrow', length: 160, turn: 25, climb: true, style: 'ledgeL', edge: 'openR' },
    { type: 'cave', length: 180, turn: 35, climb: true },
    { type: 'open', length: 130, turn: 45, slope: 1, edge: 'openR' },
    { type: 'boost', length: 160, climb: true },
    { type: 'open', length: 330, climb: true },
    { type: 'open', length: 270, turn: 55, climb: true, edge: 'openR' },
    { type: 'open', length: 180, turn: 50, climb: true },
    { type: 'open', length: 70, slope: 2, halfWidth: 9.5, finish: true },
  ],
};
