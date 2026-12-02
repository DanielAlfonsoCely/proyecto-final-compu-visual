// Eventos de carrera nuevos (circuitos). Propuestos para EVENTS de src/core/contracts.js;
// mientras tanto viven aquí y viajan por game.events igual que los demás.
export const RACE_EVENTS = {
  LAP: 'race:lap',       // ({kartId, lap, laps, lapTime, bestLap, final})  lap = vuelta que empieza (2..laps)
  RESCUE: 'race:rescue', // ({kartId, phase:'fall'|'catch'|'pop'|'end'})  caída fuera de la pista y rescate en burbuja
};
