// Eventos de carrera nuevos (circuitos). Propuestos para EVENTS de src/core/contracts.js;
// mientras tanto viven aquí y viajan por game.events igual que los demás.
export const RACE_EVENTS = {
  LAP: 'race:lap',       // ({kartId, lap, laps, lapTime, bestLap, final})  lap = vuelta que empieza (2..laps)
  RESCUE: 'race:rescue', // ({kartId, phase:'fall'|'catch'|'pop'|'end'})  caída fuera de la pista y rescate en burbuja
  // Revuelto (objeto con mecha de 2 s que intercambia al azar el lugar de los corredores)
  ITEM_TICK: 'race:itemTick',   // ({kartId, left})  tic del contador
  ITEM_LOST: 'race:itemLost',   // ({kartId, itemId})  se acabó el tiempo sin usarlo
  SHUFFLE: 'race:shuffle',      // ({by, phase:'start'|'swap'|'end', moves:[{kartId, from, to}]})  from/to = puestos
};
