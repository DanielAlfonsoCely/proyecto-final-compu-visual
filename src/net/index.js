// API pública de multijugador (ver contrato MULTIJUGADOR en src/core/contracts.js).
import { createRoomSession } from './room.js';

export { parseRoomCode, BROKERS } from './codes.js';

/**
 * Crea una sesión de red.
 * @param {{mode?: 'mqtt'|'local', name?: string, characterId?: string, timing?: object}} opts
 *   `timing` (interno, para tests) acorta los tiempos de DEFAULT_TIMING en room.js.
 * @returns {import('../core/contracts.js').NetSession}
 */
export function createNetSession({ mode = 'mqtt', name, characterId, timing } = {}) {
  return createRoomSession({ mode: mode === 'local' ? 'local' : 'mqtt', name, characterId, timing });
}
