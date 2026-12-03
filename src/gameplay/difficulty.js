// Dificultad de la IA. Todos los karts son iguales: la dificultad cambia cómo manejan los rivales
// (precisión, errores, uso de objetos), un pequeño ajuste de ritmo y la ayuda de "rubber-banding".

/**
 * pace: multiplicador base de topSpeed/accel de la IA (± paceSpread por bot).
 * skill: 0..1 habilidad media (± skillSpread por bot): precisión de línea, derrapes, trucos, catapulta.
 * mistakes: errores por minuto (abrirse en curva, soltar el derrape, dormirse con el volante).
 * smarts: 0..1 qué tan bien eligen el momento de los objetos y poderes.
 * rubberSlow/rubberFast: cuánto frena la IA que va delante del jugador / acelera la rezagada.
 */
export const DIFFICULTIES = {
  facil: {
    name: 'Fácil', blurb: 'Rivales relajados que se equivocan seguido.',
    pace: 0.93, paceSpread: 0.025, skill: 0.25, skillSpread: 0.15, mistakes: 3.2, smarts: 0.25,
    rubberSlow: 0.12, rubberFast: 0.02,
  },
  normal: {
    name: 'Normal', blurb: 'Carreras parejas: se puede ganar sin ser perfecto.',
    pace: 0.975, paceSpread: 0.02, skill: 0.55, skillSpread: 0.15, mistakes: 1.6, smarts: 0.55,
    rubberSlow: 0.07, rubberFast: 0.04,
  },
  dificil: {
    name: 'Difícil', blurb: 'Buena línea, derrapes cargados y objetos con malicia.',
    pace: 1.0, paceSpread: 0.015, skill: 0.8, skillSpread: 0.1, mistakes: 0.7, smarts: 0.8,
    rubberSlow: 0.03, rubberFast: 0.05,
  },
  experto: {
    name: 'Experto', blurb: 'Casi sin errores y sin ayuda. Hay que correr perfecto.',
    pace: 1.025, paceSpread: 0.01, skill: 0.95, skillSpread: 0.05, mistakes: 0.25, smarts: 1,
    rubberSlow: 0, rubberFast: 0.06,
  },
};
export const DIFFICULTY_ORDER = ['facil', 'normal', 'dificil', 'experto'];
export const DEFAULT_DIFFICULTY = 'normal';

/** Dificultad guardada (o la de ?dificultad= en la URL, para pruebas). */
export function getDifficulty(save) {
  let id = null;
  try { id = new URLSearchParams(globalThis.location?.search ?? '').get('dificultad'); } catch { /* sin location */ }
  id ??= save?.data?.difficulty;
  return DIFFICULTIES[id] ? id : DEFAULT_DIFFICULTY;
}

export function setDifficulty(save, id) {
  if (!DIFFICULTIES[id]) return;
  save.data.difficulty = id;
  save.persist();
}
