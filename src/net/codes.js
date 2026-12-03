// Códigos de sala e ids aleatorios.

// Brokers MQTT públicos por WebSocket seguro, en orden de preferencia.
// shiftr va primero: aguanta la carga de una sala completa y es el único en el puerto 443, que pasa
// por redes Wi-Fi que bloquean puertos raros (universidades, oficinas). broker.emqx.io queda fuera:
// con salas llenas limita a los clientes que publican seguido y pierde mensajes (30-38 %).
export const BROKERS = [
  { url: 'wss://public.cloud.shiftr.io', username: 'public', password: 'public' },
  { url: 'wss://test.mosquitto.org:8081' },
  { url: 'wss://broker.hivemq.com:8884/mqtt' },
];

// Sin I ni O (se confunden con 1 y 0).
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 5;

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

function randInt(n) {
  if (globalThis.crypto?.getRandomValues) {
    const a = new Uint32Array(1);
    globalThis.crypto.getRandomValues(a);
    return a[0] % n;
  }
  return Math.floor(Math.random() * n);
}

export function randomId(len = 8) {
  let s = '';
  for (let i = 0; i < len; i++) s += ID_CHARS[randInt(ID_CHARS.length)];
  return s;
}

/** Normaliza lo que escribe el usuario a 5 letras mayúsculas válidas, o null. */
export function parseRoomCode(str) {
  if (typeof str !== 'string') return null;
  const s = str.toUpperCase().replace(/[\s\-_.]/g, '');
  if (s.length !== CODE_LENGTH) return null;
  for (const ch of s) if (!CODE_ALPHABET.includes(ch)) return null;
  return s;
}

/** La primera letra codifica el broker: índice en el alfabeto mod nº de brokers. */
export function brokerIndexFromCode(code) {
  return CODE_ALPHABET.indexOf(code[0]) % BROKERS.length;
}

/** Genera un código cuya primera letra apunta al broker indicado. */
export function makeRoomCode(brokerIndex = 0) {
  const firsts = [...CODE_ALPHABET].filter((_, i) => i % BROKERS.length === brokerIndex % BROKERS.length);
  let s = firsts[randInt(firsts.length)];
  for (let i = 1; i < CODE_LENGTH; i++) s += CODE_ALPHABET[randInt(CODE_ALPHABET.length)];
  return s;
}

export function roomTopic(code) {
  return `cumbrerush/v2/${code}`;
}
