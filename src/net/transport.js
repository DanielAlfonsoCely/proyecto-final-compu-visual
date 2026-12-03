// Transportes: MQTT público (wss) o BroadcastChannel local. Misma interfaz:
//   send(obj), close(farewellObj?), y callbacks onMessage(raw) / onStatus('up'|'down').
// Los mensajes viajan como texto JSON; el parseo y la validación los hace room.js.

import { BROKERS, roomTopic } from './codes.js';

const MAX_PAYLOAD = 16 * 1024;

// Carga diferida de mqtt: solo se descarga al usar multijugador.
let mqttModule = null;
async function loadMqtt() {
  if (!mqttModule) {
    const m = await import('mqtt');
    mqttModule = m.connect ? m : m.default;
  }
  return mqttModule;
}

/** BroadcastChannel entre pestañas del mismo navegador (o sesiones del mismo proceso Node). */
export async function openLocalTransport(code, handlers) {
  if (typeof BroadcastChannel === 'undefined') throw new Error('network');
  const ch = new BroadcastChannel(`cumbrerush-${code}`);
  let closed = false;
  ch.onmessage = (ev) => {
    if (!closed && typeof ev.data === 'string' && ev.data.length <= MAX_PAYLOAD) handlers.onMessage(ev.data);
  };
  return {
    brokerIndex: -1,
    send(obj) {
      if (!closed) ch.postMessage(JSON.stringify(obj));
    },
    close(farewell) {
      if (closed) return;
      if (farewell) ch.postMessage(JSON.stringify(farewell));
      closed = true;
      // Deja salir el último mensaje antes de cerrar el canal.
      setTimeout(() => ch.close(), 50);
    },
  };
}

/**
 * Conecta a un broker MQTT y se suscribe al topic de la sala.
 * Rechaza si no conecta en `timeoutMs`.
 */
export async function openMqttTransport(brokerIndex, code, selfId, handlers, timeoutMs = 5000) {
  const mqtt = await loadMqtt();
  const topic = roomTopic(code);
  const { url, username, password } = BROKERS[brokerIndex];

  const client = mqtt.connect(url, {
    username,
    password,
    clientId: `cr_${selfId}_${Math.random().toString(36).slice(2, 8)}`,
    clean: true,
    keepalive: 15,
    connectTimeout: timeoutMs,
    reconnectPeriod: 0, // se activa recién tras la primera conexión
    protocolVersion: 4,
    queueQoSZero: false, // sin conexión, los estados viejos se descartan en vez de llegar en ráfaga
    will: { topic, payload: JSON.stringify({ type: 'leave', from: selfId }), qos: 0, retain: false },
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail(new Error('timeout')), timeoutMs);
    const fail = (err) => {
      clearTimeout(timer);
      client.removeAllListeners('connect');
      client.end(true);
      reject(err || new Error('network'));
    };
    client.once('error', fail);
    client.once('close', () => fail(new Error('closed')));
    client.once('connect', () => {
      client.subscribe(topic, { qos: 0 }, (err) => {
        clearTimeout(timer);
        client.removeAllListeners('error');
        client.removeAllListeners('close');
        if (err) fail(err);
        else resolve();
      });
    });
  });

  // Ya conectado: reconexión automática y aviso de estado.
  let closed = false;
  client.options.reconnectPeriod = 2000;
  client.on('message', (t, payload) => {
    if (closed || t !== topic || payload.length > MAX_PAYLOAD) return;
    handlers.onMessage(payload.toString());
  });
  client.on('error', () => {});
  client.on('offline', () => !closed && handlers.onStatus?.('down'));
  client.on('close', () => !closed && handlers.onStatus?.('down'));
  client.on('connect', () => {
    if (closed) return;
    client.subscribe(topic, { qos: 0 });
    handlers.onStatus?.('up');
  });

  return {
    brokerIndex,
    url,
    send(obj) {
      if (!closed && client.connected) client.publish(topic, JSON.stringify(obj), { qos: 0, retain: false });
    },
    close(farewell) {
      if (closed) return;
      closed = true;
      const end = () => client.end(false);
      if (farewell && client.connected) client.publish(topic, JSON.stringify(farewell), { qos: 0 }, end);
      else end();
    },
  };
}

/** Prueba los brokers en orden hasta que uno conecte. `makeCode(i)` da un código para el broker i. */
export async function openFirstMqtt(makeCode, selfId, handlers, timeoutMs) {
  for (let i = 0; i < BROKERS.length; i++) {
    const c = makeCode(i);
    try {
      const t = await openMqttTransport(i, c, selfId, handlers, timeoutMs);
      return { transport: t, code: c };
    } catch {
      // siguiente broker
    }
  }
  throw new Error('network');
}
