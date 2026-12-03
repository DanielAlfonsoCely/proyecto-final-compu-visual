// "Cerebro" de cada piloto de la IA: personalidad + habilidad según la dificultad.
// Dos bots nunca manejan igual: cambian su carril preferido, su trazada, sus errores y cómo usan objetos.
import { DIFFICULTIES, DEFAULT_DIFFICULTY } from './difficulty.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const rnd = (a, b) => a + Math.random() * (b - a);

/**
 * boxes/coins/pads: cuánto se desvía por cajas, monedas y pads de turbo (0..1).
 * aggro: ganas de atacar (objetos ofensivos pronto, adelantar por dentro, cerrar la puerta).
 * caution: margen extra con bordes y menos errores. drift: gusto por derrapar.
 * hoard: guarda el objeto esperando el mejor momento.
 */
export const PERSONAS = {
  agresivo:     { name: 'Agresivo',     boxes: 0.9, coins: 0.3, pads: 0.5, aggro: 1.0, caution: 0.2, drift: 0.8, hoard: 0.2 },
  cauteloso:    { name: 'Cauteloso',    boxes: 0.5, coins: 0.5, pads: 0.4, aggro: 0.2, caution: 1.0, drift: 0.4, hoard: 0.6 },
  coleccionista:{ name: 'Coleccionista',boxes: 0.7, coins: 1.0, pads: 0.4, aggro: 0.4, caution: 0.6, drift: 0.5, hoard: 0.4 },
  turbero:      { name: 'Turbero',      boxes: 0.5, coins: 0.2, pads: 1.0, aggro: 0.5, caution: 0.4, drift: 1.0, hoard: 0.3 },
  saboteador:   { name: 'Saboteador',   boxes: 1.0, coins: 0.3, pads: 0.3, aggro: 0.7, caution: 0.5, drift: 0.6, hoard: 1.0 },
};
const PERSONA_IDS = Object.keys(PERSONAS);

/** Reparte personalidades sin repetir mientras alcancen (orden al azar). */
export function shufflePersonas() {
  return PERSONA_IDS.map((id) => [Math.random(), id]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

/**
 * @param {string} difficultyId
 * @param {string} [personaId]
 * @param {boolean} [isPlayer] autopiloto del jugador: piloto sólido y sin errores raros
 */
export function makeBrain(difficultyId = DEFAULT_DIFFICULTY, personaId, isPlayer = false) {
  const d = DIFFICULTIES[difficultyId] ?? DIFFICULTIES[DEFAULT_DIFFICULTY];
  const pid = personaId ?? PERSONA_IDS[Math.floor(Math.random() * PERSONA_IDS.length)];
  const p = PERSONAS[pid];
  const skill = isPlayer ? 0.9 : clamp(d.skill + rnd(-1, 1) * d.skillSpread, 0.05, 1);
  return {
    difficulty: difficultyId,
    persona: pid, p,
    skill,
    smarts: isPlayer ? 0.8 : clamp(d.smarts + rnd(-0.12, 0.12), 0, 1),
    pace: isPlayer ? 1 : d.pace * (1 + rnd(-1, 1) * d.paceSpread),
    // errores por segundo (los cautelosos se equivocan menos)
    mistakeRate: isPlayer ? 0 : (d.mistakes / 60) * (1.25 - 0.5 * p.caution) * (1.3 - 0.6 * skill),
    // carril preferido que deriva lento: cada bot tiene su propio "estilo" de ir por la pista
    laneHome: rnd(-0.55, 0.55),
    laneAmp: rnd(0.08, 0.3),
    laneFreq: rnd(0.07, 0.22),
    lanePhase: rnd(0, 100),
    // trazada por curva: se re-elige al entrar a cada curva
    cornerSign: 0, lineInside: 0.5, lineLate: 0,
    // reacción: el objetivo lateral se suaviza (más lento = menos hábil)
    react: 1.6 + 4.5 * skill,
    offS: 0,
    // temblor de manos al volante (amplitud baja con la habilidad)
    wobAmp: 0.1 * (1 - skill) + 0.015, wobPhase: rnd(0, 100),
    // error en curso: { kind: 'ancho'|'dormido'|'derrape'|'corto', time }
    mistake: null, mistakeCool: rnd(3, 8),
    // adelantamiento en curso
    passSide: 0, passTime: 0, passTarget: null,
    // objetos y poderes
    itemAge: 0, itemWait: 1, lastItem: null, itemDecided: false,
    powerAge: 0, powerWait: 1, wasReady: false,
    // trucos y derrape
    takeoffN: -1, willTrick: false, trickDone: false, trickDelay: 0.2,
    driftHold: false, driftTime: 0, driftQuit: 2,
    stuck: 0,
    // atajos ocultos: probabilidad de tomarlos en cada vuelta (los hábiles los conocen; los cautelosos les temen
    // a los puentes sin baranda) y la decisión de esta vuelta por atajo
    shortcutSkill: isPlayer ? 0.9 : clamp(0.05 + 0.9 * skill + 0.12 * (p.aggro - p.caution), 0.05, 0.95),
    scLap: [], scTake: [],
  };
}

/** Ajuste de la catapulta según la habilidad: los buenos cargan cerca del punto perfecto. */
export function launchFor(brain) {
  const s = brain.skill;
  const ideal = 0.87;
  const spread = 0.05 + 0.5 * (1 - s);
  return {
    power: clamp(ideal + rnd(-1, 1) * spread - (Math.random() < 0.3 * (1 - s) ? 0.35 : 0), 0.25, 1),
    at: rnd(0, 0.12 + 0.35 * (1 - s)),
  };
}
