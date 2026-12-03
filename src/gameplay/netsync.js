// Multijugador en carrera: envía el estado de los karts locales (jugador y, en el anfitrión, bots)
// y dibuja los karts remotos interpolados un instante en el pasado. No simula a los remotos.
// Todo se mide en tiempo real (performance.now), no en tiempo de juego: el tiempo de juego se
// frena cuando un equipo va a pocos fps y descuadraría los envíos y la interpolación.
import * as THREE from 'three';

const SEND_DT = 1 / 10;   // 10 envíos por segundo, un solo mensaje con todos los karts locales
const DELAY = 0.2;        // s de retraso de interpolación (> intervalo de envío + jitter de la red)
const MAX_EXTRA = 0.35;   // s máximos de extrapolación si dejan de llegar estados
const BUF = 24;
const OFFSET_RISE = 0.002; // s por estado: cuánto puede subir el desfase si la latencia crece
const nowS = () => performance.now() / 1000;

const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const r5 = (x) => Math.round(x * 100000) / 100000;
const _prev = new THREE.Vector3();

/**
 * @param {{racers:object[], net:import('../core/contracts.js').NetSession, start:import('../core/contracts.js').NetStartInfo}} o
 * @param {{onGo:Function, onLaunch:Function, onFinish:Function, onResults:Function}} cb
 */
export function createNetSync({ racers, net, start, loop = false }, cb) {
  const raceId = start.raceId;
  const byNet = new Map(racers.map((r) => [r.netId, r]));
  const local = racers.filter((r) => !r.remote);
  const remotes = racers.filter((r) => r.remote);
  for (const r of remotes) r.net = { buf: [], offset: null, gone: false };
  let lastSend = -Infinity;
  let go = false;
  const unsubs = [];

  const fireGo = () => { if (!go) { go = true; cb.onGo(); } };

  unsubs.push(net.on('go', (e) => { if (e?.raceId === raceId) fireGo(); }));
  unsubs.push(net.on('state', (s) => {
    if (s?.raceId !== raceId) return;
    const r = byNet.get(s.id);
    if (!r?.remote || r.net.gone || !Array.isArray(s.p) || !Array.isArray(s.q)) return;
    const now = nowS();
    const ts = Number.isFinite(s.ts) ? s.ts : now;
    // desfase reloj remoto -> local: el mínimo observado (menor latencia), que sube despacio si cambia
    const off = now - ts;
    const n = r.net;
    n.offset = n.offset == null ? off : Math.min(off, n.offset + OFFSET_RISE);
    const last = n.buf[n.buf.length - 1];
    if (last && ts <= last.ts) return; // fuera de orden
    n.buf.push({
      ts,
      p: new THREE.Vector3(s.p[0], s.p[1], s.p[2]),
      q: new THREE.Quaternion(s.q[0], s.q[1], s.q[2], s.q[3]).normalize(),
      v: +s.v || 0, t: +s.t || 0, fl: s.fl | 0,
    });
    if (n.buf.length > BUF) n.buf.shift();
  }));
  unsubs.push(net.on('finish', (e) => {
    if (e?.raceId !== raceId) return;
    const r = byNet.get(e.id);
    if (r?.remote && !r.kart.finished) cb.onFinish(r, e.time);
  }));
  unsubs.push(net.on('results', (res) => { if (res?.raceId === raceId) cb.onResults(res); }));
  unsubs.push(net.on('left', (e) => {
    // se fue un jugador: se ocultan su kart y, si era el anfitrión, sus bots (nadie más los simula)
    for (const r of remotes) {
      if (r.netId === e?.id || r.netId.startsWith(`${e?.id}-b`)) {
        r.net.gone = true;
        r.kart.finished = true;
        r.kart.object3D.visible = false;
      }
    }
  }));

  // En circuito el campo `t` de la red lleva el progreso continuo (vueltas + t): ordena bien los puestos
  // en la sala sin cambiar el protocolo y se interpola sin saltos al cruzar la meta.
  function setT(k, v) {
    k.progress = v;
    k.t = loop ? v - Math.floor(v) : Math.min(1, Math.max(0, v));
    k.lap = Math.max(1, Math.floor(v) + 1);
  }

  function applyRemote(r, dt) {
    const n = r.net;
    const buf = n.buf;
    if (n.gone || !buf.length) return;
    const k = r.kart;
    const rt = nowS() - n.offset - DELAY; // tiempo remoto a dibujar
    _prev.copy(k.position);
    let a = buf[0], b = null;
    for (let i = buf.length - 1; i >= 0; i--) {
      if (buf[i].ts <= rt) { a = buf[i]; b = buf[i + 1] ?? null; break; }
    }
    let s = a;
    if (b) {
      const u = (rt - a.ts) / Math.max(1e-4, b.ts - a.ts);
      k.position.lerpVectors(a.p, b.p, u);
      k.quaternion.slerpQuaternions(a.q, b.q, u);
      setT(k, a.t + (b.t - a.t) * u);
      s = b;
    } else if (buf.length >= 2 && rt > a.ts) {
      // sin estado nuevo: extrapola poco con la última velocidad conocida
      const p = buf[buf.length - 2];
      const u = Math.min(rt - a.ts, MAX_EXTRA) / Math.max(1e-4, a.ts - p.ts);
      k.position.copy(a.p).addScaledVector(_prev.subVectors(a.p, p.p), u);
      k.quaternion.copy(a.q);
      setT(k, a.t);
    } else {
      k.position.copy(a.p);
      k.quaternion.copy(a.q);
      setT(k, a.t);
    }
    if (dt > 0) k.velocity.subVectors(k.position, _prev).divideScalar(dt);
    // la primera vez evita una velocidad enorme desde la posición de salida
    if (!n.placed) { n.placed = true; k.velocity.set(0, 0, 0); }
    k.speed = s.v;
    k.drifting = !!(s.fl & 4);
    k.boostTimer = s.fl & 8 ? 0.2 : 0;
    k.grounded = !!(s.fl & 16);
    if (s.fl & 1 && !r.launched) cb.onLaunch(r);
  }

  function sendAll() {
    const karts = [];
    for (const r of local) {
      const k = r.kart;
      const fl = (r.launched ? 1 : 0) | (k.finished ? 2 : 0) | (k.drifting ? 4 : 0) | (k.boostTimer > 0 ? 8 : 0) | (k.grounded ? 16 : 0);
      karts.push({
        id: r.netId,
        p: [r2(k.position.x), r2(k.position.y), r2(k.position.z)],
        q: [r3(k.quaternion.x), r3(k.quaternion.y), r3(k.quaternion.z), r3(k.quaternion.w)],
        v: r1(k.speed), t: r5(k.progress ?? k.t), fl,
      });
    }
    net.sendStates({ raceId, ts: r3(nowS()), karts });
  }

  // la pista terminó de construirse; si el go ya ocurrió mientras cargaba, se arranca igual
  net.sendLoaded(raceId);
  if (net.goRaceId === raceId) queueMicrotask(fireGo);

  return {
    get go() { return go; },
    update(dt) {
      for (const r of remotes) applyRemote(r, dt);
      const now = nowS();
      if (now - lastSend >= SEND_DT) {
        // sin acumular retraso: a pocos fps se envía en cada frame
        lastSend = now - lastSend < SEND_DT * 2 ? lastSend + SEND_DT : now;
        sendAll();
      }
    },
    sendFinish(r, time) { net.sendFinish(raceId, r.netId, time); },
    dispose() { unsubs.forEach((u) => u()); },
  };
}
