// Multijugador en carrera: envía el estado de los karts locales (jugador y, en el anfitrión, bots)
// y reconstruye los karts remotos. No simula a los remotos.
//
// Cada estado lleva el tiempo de carrera del emisor (`rt`, segundos desde su propia salida). Los
// remotos se dibujan en el tiempo de carrera LOCAL actual: se interpola si ya llegó un estado de ese
// instante y, si no, se predice desde el último con su velocidad (máx. MAX_PREDICT). Así los dos
// equipos comparan a todos en el mismo instante de carrera y coinciden en quién va delante, en la
// pantalla y en el marcador. Antes se dibujaban ~0.3 s en el pasado (latencia + retraso de
// interpolación) y, con karts parejos, cada uno se veía primero.
// Las correcciones cuando llega un estado nuevo se suavizan para que no se noten saltos.
import * as THREE from 'three';
import { ITEMS } from '../core/data.js';

const ITEM_IDS = Object.keys(ITEMS);
// bits de `fl`
const F = { LAUNCHED: 1, FINISHED: 2, DRIFT: 4, BOOST: 8, GROUND: 16, SHIELD: 32, RAM: 64, MAGNET: 128, SPIN: 256 };

const SEND_DT = 1 / 10;     // 10 envíos por segundo, un solo mensaje con todos los karts locales
const MAX_PREDICT = 0.5;    // s máximos de predicción si dejan de llegar estados
const ERR_DECAY = 8;        // 1/s: rapidez con que se absorbe el error de predicción
const SNAP_DIST = 10;       // m: un error mayor (respawn, rescate) se corrige de golpe
const MAX_STEP = 6;         // m entre estados seguidos: más es un salto (no se usa como velocidad)
const ROT_RATE = 14;        // 1/s: suavizado de la orientación
const BUF = 24;

const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const r5 = (x) => Math.round(x * 100000) / 100000;
const _pos = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _prev = new THREE.Vector3();

/**
 * @param {{racers:object[], net:import('../core/contracts.js').NetSession, start:import('../core/contracts.js').NetStartInfo,
 *   loop?:boolean, raceTime:() => number}} o
 * @param {{onGo:Function, onLaunch:Function, onFinish:Function, onResults:Function}} cb
 */
export function createNetSync({ racers, net, start, loop = false, raceTime }, cb) {
  const raceId = start.raceId;
  const byNet = new Map(racers.map((r) => [r.netId, r]));
  const local = racers.filter((r) => !r.remote);
  const remotes = racers.filter((r) => r.remote);
  for (const r of remotes) {
    r.net = { buf: [], gone: false, placed: false, fresh: false, err: new THREE.Vector3(), vel: new THREE.Vector3() };
  }
  const nowS = () => performance.now() / 1000;
  let lastSend = -Infinity;
  let go = false;
  const unsubs = [];

  const fireGo = () => { if (!go) { go = true; cb.onGo(); } };

  unsubs.push(net.on('go', (e) => { if (e?.raceId === raceId) fireGo(); }));
  unsubs.push(net.on('state', (s) => {
    if (s?.raceId !== raceId) return;
    const r = byNet.get(s.id);
    if (!r?.remote || r.net.gone || !Array.isArray(s.p) || !Array.isArray(s.q) || !Number.isFinite(s.rt)) return;
    const n = r.net;
    const last = n.buf[n.buf.length - 1];
    if (last && s.rt < last.rt) return; // fuera de orden
    if (last && s.rt === last.rt) {
      // en la cuenta regresiva rt vale 0: vale el más reciente; en carrera es un duplicado
      if (s.rt > 0 || !(s.ts > last.ts)) return;
      n.buf.pop();
    }
    n.buf.push({
      rt: s.rt, ts: s.ts,
      p: new THREE.Vector3(s.p[0], s.p[1], s.p[2]),
      q: new THREE.Quaternion(s.q[0], s.q[1], s.q[2], s.q[3]).normalize(),
      v: +s.v || 0, t: +s.t || 0, fl: s.fl | 0, lat: +s.lat || 0, item: s.item | 0,
    });
    if (n.buf.length > BUF) n.buf.shift();
    n.fresh = true;
  }));
  unsubs.push(net.on('act', (e) => {
    if (e?.raceId !== raceId) return;
    const r = byNet.get(e.id);
    if (r?.remote && !r.net.gone) cb.onAct?.(r, e.a, e.d);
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

  /**
   * Pose del remoto en el tiempo de carrera `at`: interpolada entre estados o predicha desde el último.
   * Escribe en _pos/_q/_vel y devuelve {s, prog} (estado de referencia y progreso).
   */
  function poseAt(buf, at) {
    const last = buf[buf.length - 1];
    const prev = buf.length >= 2 ? buf[buf.length - 2] : null;
    // velocidad y ritmo de progreso a partir de los dos últimos estados
    let rate = 0;
    _vel.set(0, 0, 0);
    if (prev && last.rt > prev.rt && last.rt - prev.rt < 0.6 && last.p.distanceTo(prev.p) < MAX_STEP * (last.rt - prev.rt) / SEND_DT) {
      const d = last.rt - prev.rt;
      _vel.subVectors(last.p, prev.p).divideScalar(d);
      rate = (last.t - prev.t) / d;
    }
    if (at >= last.rt || !prev) {
      const h = Math.min(Math.max(0, at - last.rt), MAX_PREDICT);
      _pos.copy(last.p).addScaledVector(_vel, h);
      _q.copy(last.q);
      return { s: last, prog: last.t + rate * h };
    }
    let i = buf.length - 2;
    while (i > 0 && buf[i].rt > at) i--;
    const a = buf[i], b = buf[i + 1];
    if (at <= a.rt) {
      _pos.copy(a.p);
      _q.copy(a.q);
      return { s: a, prog: a.t };
    }
    const u = (at - a.rt) / Math.max(1e-4, b.rt - a.rt);
    _pos.lerpVectors(a.p, b.p, u);
    _q.slerpQuaternions(a.q, b.q, u);
    if (b.rt - a.rt > 1e-4 && b.p.distanceTo(a.p) < MAX_STEP * (b.rt - a.rt) / SEND_DT) _vel.subVectors(b.p, a.p).divideScalar(b.rt - a.rt);
    return { s: b, prog: a.t + (b.t - a.t) * u };
  }

  function applyRemote(r, dt) {
    const n = r.net;
    const buf = n.buf;
    if (n.gone || !buf.length) return;
    const k = r.kart;
    const last = buf[buf.length - 1];
    // en la cuenta regresiva (rt = 0) se muestra el último estado tal cual
    const at = last.rt > 0 ? raceTime() : last.rt;
    _prev.copy(k.position);
    const { s, prog } = poseAt(buf, at);
    if (!n.placed) {
      n.placed = true;
      n.err.set(0, 0, 0);
      k.quaternion.copy(_q);
    } else if (n.fresh) {
      // llegó un estado nuevo: lo que se mostraba (avanzado un frame) menos la nueva predicción
      n.err.copy(_prev).addScaledVector(n.vel, dt).sub(_pos);
      if (n.err.length() > SNAP_DIST) n.err.set(0, 0, 0);
    }
    n.fresh = false;
    n.err.multiplyScalar(Math.exp(-ERR_DECAY * dt));
    n.vel.copy(_vel);
    k.position.copy(_pos).add(n.err);
    k.quaternion.slerp(_q, 1 - Math.exp(-ROT_RATE * dt));
    setT(k, prog);
    k.velocity.copy(_vel);
    k.speed = s.v;
    const fl = s.fl;
    k.drifting = !!(fl & F.DRIFT);
    k.boostTimer = fl & F.BOOST ? 0.2 : 0;
    k.grounded = !!(fl & F.GROUND);
    k.lateral = last.lat;
    // efectos y estado que usan los objetos, los poderes, los choques y los dibujos del kart
    const e = k.effects;
    e.shield = fl & F.SHIELD ? Math.max(e.shield ?? 0, 1.5) : 0;
    e.ram = fl & F.RAM ? Math.max(e.ram ?? 0, 1) : 0;
    e.magnet = fl & F.MAGNET ? Math.max(e.magnet ?? 0, 1) : 0;
    k.spinTimer = fl & F.SPIN ? Math.max(k.spinTimer, 0.3) : 0;
    r.item = last.item > 0 ? ITEM_IDS[last.item - 1] ?? null : null;
    if (fl & F.LAUNCHED) {
      k.frozen = false;
      if (!r.launched) cb.onLaunch(r);
    }
  }

  function sendAll() {
    const karts = [];
    for (const r of local) {
      const k = r.kart;
      const e = k.effects;
      const fl = (r.launched ? F.LAUNCHED : 0) | (k.finished ? F.FINISHED : 0) | (k.drifting ? F.DRIFT : 0)
        | (k.boostTimer > 0 ? F.BOOST : 0) | (k.grounded ? F.GROUND : 0) | (e.shield > 0 ? F.SHIELD : 0)
        | (e.ram > 0 ? F.RAM : 0) | (e.magnet > 0 ? F.MAGNET : 0) | (k.spinTimer > 0 ? F.SPIN : 0);
      karts.push({
        id: r.netId,
        p: [r2(k.position.x), r2(k.position.y), r2(k.position.z)],
        q: [r3(k.quaternion.x), r3(k.quaternion.y), r3(k.quaternion.z), r3(k.quaternion.w)],
        v: r1(k.speed), t: r5(k.progress ?? k.t), fl, lat: r2(k.lateral ?? 0),
        item: r.item ? ITEM_IDS.indexOf(r.item) + 1 : 0,
      });
    }
    net.sendStates({ raceId, ts: r3(nowS()), rt: r3(raceTime()), karts });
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
    /** Acción de un kart local: a = 'pw' (poder) | 'it' (objeto) | 'sh' (revuelto). */
    sendAct(r, a, d) { if (!r.remote) net.sendAct(raceId, r.netId, a, d); },
    dispose() { unsubs.forEach((u) => u()); },
  };
}
