// Interruptor de sensación de manejo: 'v2' (por defecto) o 'v1' (manejo original) con ?fisica=v1.
const qs = globalThis.location?.search ?? '';

export const feel = {
  v2: new URLSearchParams(qs).get('fisica') !== 'v1',
};

/** Para pruebas: setPhysicsFeel('v1' | 'v2'). */
export function setPhysicsFeel(version) {
  feel.v2 = version !== 'v1';
}
