// Posiciones: terminados primero (por tiempo de llegada), luego por progreso (vueltas + t en circuitos).

/** Diferencia corta con signo b - a en t de circuito (en [-0.5, 0.5)). */
export function dT(a, b) {
  const d = b - a;
  return d - Math.round(d);
}

/** Progreso continuo del corredor (vueltas en circuito; t en pistas abiertas). */
export function progressOf(r) {
  return r.kart.progress ?? r.kart.t;
}

export function sortRacers(arr) {
  arr.sort((a, b) => {
    // por tiempo de llegada, no por orden de aviso: en línea la llegada de un remoto se conoce tarde
    if (a.finishOrder && b.finishOrder) return a.finishTime - b.finishTime || a.finishOrder - b.finishOrder;
    if (a.finishOrder) return -1;
    if (b.finishOrder) return 1;
    return progressOf(b) - progressOf(a);
  });
  for (let i = 0; i < arr.length; i++) arr[i].position = i + 1;
}

/** Tiempos de los que no terminaron: estimados y siempre crecientes en el orden de llegada. */
export function estimateTimes(sorted, raceTime, length, laps = 1) {
  const out = [];
  let prev = 0;
  for (const r of sorted) {
    const left = Math.max(0, laps - progressOf(r));
    let time = r.finishOrder ? r.finishTime : raceTime + (left * length) / Math.max(r.kart.speed, 20);
    time = Math.max(time, prev + 0.01);
    prev = time;
    out.push(time);
  }
  return out;
}
