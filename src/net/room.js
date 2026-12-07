// Lógica de sala sin servidor: el anfitrión es dueño del roster, los ajustes y el cierre de carrera.
// Si el anfitrión desaparece, el jugador con menor joinedAt toma su lugar.

import { CHARACTERS, RACERS_PER_RACE } from '../core/data.js';
import { makeRoomCode, parseRoomCode, brokerIndexFromCode, randomId } from './codes.js';
import { openLocalTransport, openMqttTransport, openFirstMqtt } from './transport.js';
import { parseMessage, cleanName, validCharacter, validTrack } from './protocol.js';

// Tiempos por defecto (ms). Los tests pueden acortarlos con la opción `timing`.
export const DEFAULT_TIMING = {
  pingMs: 2000,          // ping de todos
  rosterMs: 2000,        // roster periódico del anfitrión
  timeoutMs: 8000,       // sin noticias => se fue
  watchMs: 500,          // frecuencia del vigilante
  resendMs: 1000,        // repetición de 'finish' (invitados) y 'results' (anfitrión)
  joinRetryMs: 1000,     // reintento de join
  notFoundMs: 6000,      // sin anfitrión => not_found
  connectTimeoutMs: 5000,// por broker
  errorAfterMs: 10000,   // sin reconectar => 'error'
  loadWaitMs: 8000,      // espera de 'loaded' antes del go
  firstFinishWaitMs: 30000, // tras el primer humano que termina
  raceMaxMs: 600000,     // tope tras el go
};

export function createRoomSession({ mode = 'mqtt', name, characterId, timing } = {}) {
  const T = { ...DEFAULT_TIMING, ...(timing || {}) };
  const selfId = randomId(8);
  const listeners = new Map();

  let myName = cleanName(name);
  let myChar = validCharacter(characterId) ? characterId : CHARACTERS[0].id;

  // Estado de sala
  let code = null;
  let transport = null;
  let isHost = false;
  let hostId = null;
  let players = [];
  let settings = { trackId: 'pico', bots: true };
  let phase = 'lobby';
  let currentRace = null;
  let lastRosterKey = '';
  const lastSeen = new Map();
  // desfase de reloj por emisor: mínimo de (reloj local − reloj del emisor), o sea diferencia de
  // relojes + la menor latencia vista. Permite saber cuándo envió el anfitrión el 'go'.
  const clockOff = new Map();
  const clockNow = () => performance.now() / 1000;
  let timers = [];
  let downTimer = null;
  let joinWaiter = null; // {resolve, reject} mientras joinRoom espera

  // Estado de carrera (lo llevan todos, para que un nuevo anfitrión pueda cerrarla)
  let race = null;
  const oldRaceIds = new Set();

  function newRaceState(info) {
    return {
      info,
      loaded: new Set(),
      goDone: false,
      goAt: 0,
      finishes: new Map(), // id -> time
      lastT: new Map(),    // id -> t
      firstHumanFinishAt: 0,
      resultsDone: false,
      timers: [],
    };
  }

  // ---------- eventos ----------
  function on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(fn);
    return () => listeners.get(event)?.delete(fn);
  }
  function emit(event, payload) {
    const set = listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[net] error en listener '${event}'`, err);
      }
    }
  }

  // ---------- utilidades ----------
  const now = () => Date.now();
  const send = (obj) => transport?.send({ ...obj, from: selfId });
  const findPlayer = (id) => players.find((p) => p.id === id);
  const copyPlayers = () => players.map((p) => ({ ...p }));
  const humansInRace = () => (race ? race.info.slots.filter((s) => !s.bot && findPlayer(s.id)) : []);

  function every(ms, fn) {
    const h = setInterval(fn, ms);
    timers.push(h);
    return h;
  }
  function raceTimeout(ms, fn) {
    if (!race) return;
    const r = race;
    const h = setTimeout(() => race === r && fn(), Math.max(0, ms));
    r.timers.push(h);
  }
  function clearRace() {
    if (race) for (const h of race.timers) clearTimeout(h);
    race = null;
  }

  function rosterPayload() {
    return { players: copyPlayers(), settings: { ...settings }, phase };
  }
  function emitRosterIfChanged() {
    const key = JSON.stringify(rosterPayload());
    if (key === lastRosterKey) return;
    lastRosterKey = key;
    emit('roster', rosterPayload());
  }
  function broadcastRoster() {
    if (!isHost) return;
    send({ type: 'roster', ...rosterPayload(), raceId: currentRace?.raceId ?? null });
    emitRosterIfChanged();
  }

  function setHostFlags() {
    for (const p of players) p.isHost = p.id === hostId;
  }

  // Quita a un jugador y emite 'left'. Devuelve true si estaba.
  function removePlayer(id) {
    const p = findPlayer(id);
    if (!p) return false;
    players = players.filter((q) => q.id !== id);
    lastSeen.delete(id);
    emit('left', { id: p.id, name: p.name });
    return true;
  }

  // ---------- migración de anfitrión ----------
  function hostGone(oldId) {
    removePlayer(oldId);
    const t = now();
    const candidates = players
      .filter((p) => p.id === selfId || t - (lastSeen.get(p.id) ?? 0) < T.timeoutMs)
      .sort((a, b) => a.joinedAt - b.joinedAt);
    const next = candidates[0];
    if (!next) return;
    hostId = next.id;
    setHostFlags();
    emit('host', { id: next.id, name: next.name });
    if (next.id === selfId) becomeHost();
    else lastSeen.set(next.id, t); // margen para que el nuevo anfitrión se anuncie
  }

  function becomeHost() {
    isHost = true;
    hostId = selfId;
    setHostFlags();
    const t = now();
    for (const p of players) lastSeen.set(p.id, t);
    broadcastRoster();
    // Retoma la carrera donde quedó.
    if (race && !race.resultsDone) {
      if (!race.goDone) {
        raceTimeout(T.loadWaitMs, sendGo);
        checkAllLoaded();
      } else {
        raceTimeout(T.raceMaxMs - (t - race.goAt), closeRace);
        if (race.firstHumanFinishAt) raceTimeout(T.firstFinishWaitMs - (t - race.firstHumanFinishAt), closeRace);
        checkClose();
      }
    }
  }

  // ---------- carrera (anfitrión) ----------
  function buildSlots() {
    const humans = [...players].sort((a, b) => a.joinedAt - b.joinedAt).slice(0, RACERS_PER_RACE);
    const slots = humans.map((p, i) => ({
      id: p.id, name: p.name, characterId: p.characterId, bot: false, slot: RACERS_PER_RACE - 1 - i,
    }));
    if (settings.bots) {
      const used = new Set(humans.map((p) => p.characterId));
      const free = CHARACTERS.filter((c) => !used.has(c.id))
        .map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      const nBots = RACERS_PER_RACE - humans.length;
      for (let n = 0; n < nBots; n++) {
        // Primero personajes libres; si no alcanzan, se repiten.
        const c = n < free.length ? free[n] : CHARACTERS[(n - free.length) % CHARACTERS.length];
        slots.push({ id: `${selfId}-b${n + 1}`, name: c.name, characterId: c.id, bot: true, slot: n });
      }
    }
    return slots.sort((a, b) => a.slot - b.slot);
  }

  function beginRace(info) {
    if (race) oldRaceIds.add(race.info.raceId);
    clearRace();
    race = newRaceState(info);
    currentRace = info;
    phase = 'racing';
  }

  function checkAllLoaded() {
    if (!isHost || !race || race.goDone) return;
    if (humansInRace().every((s) => race.loaded.has(s.id))) sendGo();
  }

  function sendGo() {
    if (!isHost || !race || race.goDone) return;
    const off = {};
    for (const s of humansInRace()) if (clockOff.has(s.id)) off[s.id] = clockOff.get(s.id);
    send({ type: 'go', raceId: race.info.raceId, ts: clockNow(), off });
    onGo(race.info.raceId, clockNow());
  }

  /**
   * Momento local (s) en que el anfitrión envió el 'go'. clockOff[anfitrión] = relojes + latencia de ida y
   * el anfitrión manda su clockOff[yo] = −relojes + latencia de vuelta: la suma es la ida y vuelta, y su
   * mitad estima la latencia. Así todos salen a la vez aunque el aviso llegue tarde (red o pestaña ocupada).
   */
  function goMoment(m) {
    const t = clockNow();
    const mine = clockOff.get(m.from);
    if (m.ts === undefined || mine === undefined) return t;
    const theirs = m.off?.[selfId];
    const lat = theirs !== undefined ? Math.min(Math.max(0, (mine + theirs) / 2), 1) : 0;
    return Math.min(t, m.ts + mine - lat);
  }

  /** @param {number} wall momento local (s, performance.now) en que se dio el 'go' */
  function onGo(raceId, wall) {
    if (!race || race.info.raceId !== raceId || race.goDone) return;
    race.goDone = true;
    race.goAt = now();
    race.goWall = wall;
    if (isHost) raceTimeout(T.raceMaxMs, closeRace);
    emit('go', { raceId });
  }

  function onFinish(raceId, id, time) {
    if (!race || race.info.raceId !== raceId || race.finishes.has(id)) return;
    if (!race.info.slots.some((s) => s.id === id)) return;
    race.finishes.set(id, time);
    const slot = race.info.slots.find((s) => s.id === id);
    if (!slot.bot && !race.firstHumanFinishAt) {
      race.firstHumanFinishAt = now();
      if (isHost) raceTimeout(T.firstFinishWaitMs, closeRace);
    }
    emit('finish', { raceId, id, time });
    checkClose();
  }

  function checkClose() {
    if (!isHost || !race || !race.goDone || race.resultsDone) return;
    if (humansInRace().every((s) => race.finishes.has(s.id))) closeRace();
  }

  function closeRace() {
    if (!isHost || !race || race.resultsDone) return;
    const r = race;
    // Se omiten los humanos que se fueron; los bots siempre cuentan.
    const entries = r.info.slots.filter((s) => s.bot || findPlayer(s.id));
    const done = entries.filter((s) => r.finishes.has(s.id)).sort((a, b) => r.finishes.get(a.id) - r.finishes.get(b.id));
    const rest = entries.filter((s) => !r.finishes.has(s.id)).sort((a, b) => (r.lastT.get(b.id) ?? 0) - (r.lastT.get(a.id) ?? 0));
    const list = [...done, ...rest].map((s, i) => ({
      id: s.id, name: s.name, characterId: s.characterId, bot: s.bot,
      position: i + 1, time: r.finishes.has(s.id) ? r.finishes.get(s.id) : null,
    }));
    const results = { raceId: r.info.raceId, list };
    r.results = results;
    send({ type: 'results', ...results });
    onResults(results);
  }

  function onResults(results) {
    if (!race || race.info.raceId !== results.raceId || race.resultsDone) return;
    race.resultsDone = true;
    for (const h of race.timers) clearTimeout(h);
    race.timers = [];
    emit('results', results);
  }

  function goLobby() {
    if (race) oldRaceIds.add(race.info.raceId);
    clearRace();
    phase = 'lobby';
    currentRace = null;
    emit('lobby');
  }

  // ---------- recepción ----------
  function handleRaw(raw) {
    const m = parseMessage(raw);
    if (!m || m.from === selfId) return;
    if (m.to && m.to !== selfId) return;
    lastSeen.set(m.from, now());
    if (m.ts !== undefined) {
      const off = clockNow() - m.ts;
      const o = clockOff.get(m.from);
      // el mínimo, que puede subir despacio si la ruta se vuelve más lenta
      clockOff.set(m.from, o === undefined ? off : Math.min(off, o + 0.002));
    }
    if (m.raceId && oldRaceIds.has(m.raceId)) return; // carrera vieja
    const fromHost = m.from === hostId;

    switch (m.type) {
      case 'ping':
        break;

      case 'leave':
        if (fromHost && !isHost) hostGone(m.from);
        else if (isHost) {
          if (removePlayer(m.from)) {
            broadcastRoster();
            checkAllLoaded();
            checkClose();
          }
        } else removePlayer(m.from);
        break;

      case 'join': {
        if (!isHost) break;
        const p = findPlayer(m.from);
        if (p) {
          p.name = m.name;
          p.characterId = m.characterId;
        } else {
          if (players.length >= RACERS_PER_RACE) {
            send({ type: 'reject', to: m.from, reason: 'full' });
            break;
          }
          const joinedAt = Math.max(0, ...players.map((q) => q.joinedAt)) + 1;
          players.push({ id: m.from, name: m.name, characterId: m.characterId, isHost: false, joinedAt });
        }
        broadcastRoster();
        break;
      }

      case 'update': {
        if (!isHost) break;
        const p = findPlayer(m.from);
        if (!p) break;
        if (m.name !== undefined) p.name = m.name;
        if (m.characterId !== undefined) p.characterId = m.characterId;
        broadcastRoster();
        break;
      }

      case 'roster':
        handleRoster(m);
        break;

      case 'reject':
        joinWaiter?.reject(new Error('full'));
        break;

      case 'start':
        if (!fromHost || isHost) break;
        if (currentRace?.raceId === m.raceId) break;
        beginRace({ raceId: m.raceId, trackId: m.trackId, slots: m.slots });
        emit('start', { ...currentRace, slots: currentRace.slots.map((s) => ({ ...s })) });
        break;

      case 'loaded':
        if (!race || race.info.raceId !== m.raceId) break;
        race.loaded.add(m.from);
        checkAllLoaded();
        break;

      case 'go':
        if (fromHost) onGo(m.raceId, goMoment(m));
        break;

      case 'st': {
        if (!race || race.info.raceId !== m.raceId) break;
        for (const k of m.karts) {
          const slot = race.info.slots.find((s) => s.slot === k.slot);
          // solo el propio kart, o los bots del emisor
          if (!slot || (slot.id !== m.from && !slot.id.startsWith(`${m.from}-b`))) continue;
          race.lastT.set(slot.id, k.t);
          emit('state', { raceId: m.raceId, id: slot.id, ts: m.ts, rt: m.rt, p: k.p, q: k.q, v: k.v, t: k.t, fl: k.fl, lat: k.lat, item: k.item });
        }
        break;
      }

      case 'act':
        // solo el propio kart, o el anfitrión por sus bots
        if (!race || race.info.raceId !== m.raceId) break;
        if (m.id !== m.from && !(fromHost && m.id.startsWith(`${m.from}-b`))) break;
        emit('act', { raceId: m.raceId, id: m.id, a: m.a, d: m.d });
        break;

      case 'finish':
        // Solo el propio jugador, o el anfitrión por sus bots.
        if (m.id !== m.from && !(fromHost && m.id.startsWith(`${m.from}-b`))) break;
        onFinish(m.raceId, m.id, m.time);
        break;

      case 'results':
        if (fromHost) onResults({ raceId: m.raceId, list: m.list });
        break;

      case 'lobby':
        if (fromHost && phase !== 'lobby') goLobby();
        break;
    }
  }

  function handleRoster(m) {
    const senderEntry = m.players.find((p) => p.id === m.from);
    if (!senderEntry?.isHost) return;
    // Se acepta del anfitrión actual, durante el join, o de un anfitrión con menor joinedAt (conflicto).
    const curHost = findPlayer(hostId);
    const accept = joinWaiter || m.from === hostId || !curHost || senderEntry.joinedAt < curHost.joinedAt;
    if (!accept) return;
    if (isHost && m.from !== selfId) isHost = false; // cede ante el anfitrión más antiguo

    const before = players;
    hostId = m.from;
    players = m.players;
    settings = m.settings;
    const me = findPlayer(selfId);

    if (joinWaiter) {
      if (me) {
        const w = joinWaiter;
        joinWaiter = null;
        w.resolve();
      } else return; // aún no nos agregó
    } else {
      for (const p of before) if (!findPlayer(p.id) && p.id !== selfId) emit('left', { id: p.id, name: p.name });
      if (!me) {
        // Nos sacó (p. ej. por timeout); volvemos a pedir entrar.
        send({ type: 'join', name: myName, characterId: myChar });
      }
    }
    const t = now();
    for (const p of players) if (!lastSeen.has(p.id)) lastSeen.set(p.id, t);

    // Fase: si el anfitrión volvió al lobby y nos perdimos el aviso, lo aplicamos.
    if (m.phase === 'lobby' && phase === 'racing') goLobby();
    else if (m.phase === 'racing' && phase === 'lobby') phase = 'racing'; // llegamos tarde: esperamos
    emitRosterIfChanged();
  }

  // ---------- vigilante ----------
  function watch() {
    const t = now();
    if (isHost) {
      let changed = false;
      for (const p of [...players]) {
        if (p.id !== selfId && t - (lastSeen.get(p.id) ?? 0) > T.timeoutMs) changed = removePlayer(p.id) || changed;
      }
      if (changed) {
        broadcastRoster();
        checkAllLoaded();
        checkClose();
      }
    } else if (hostId && t - (lastSeen.get(hostId) ?? 0) > T.timeoutMs) {
      hostGone(hostId);
    }
  }

  function startLoops() {
    every(T.pingMs, () => send({ type: 'ping', ts: clockNow() }));
    every(T.rosterMs, () => isHost && broadcastRoster());
    every(T.watchMs, watch);
    every(T.resendMs, resendRaceEnd);
  }

  function onStatus(s) {
    if (s === 'up') {
      clearTimeout(downTimer);
      downTimer = null;
    } else if (!downTimer && transport) {
      downTimer = setTimeout(() => {
        downTimer = null;
        emit('error', { message: 'Se perdió la conexión con el servidor de salas.' });
      }, T.errorAfterMs);
    }
  }

  const handlers = { onMessage: handleRaw, onStatus };

  function resetRoom() {
    for (const h of timers) clearInterval(h);
    timers = [];
    clearTimeout(downTimer);
    downTimer = null;
    clearRace();
    code = null;
    transport = null;
    isHost = false;
    hostId = null;
    players = [];
    phase = 'lobby';
    currentRace = null;
    lastRosterKey = '';
    lastSeen.clear();
    clockOff.clear();
  }

  // ---------- API pública ----------

  async function createRoom() {
    if (transport) leave();
    if (mode === 'local') {
      code = makeRoomCode(0);
      transport = await openLocalTransport(code, handlers);
    } else {
      const r = await openFirstMqtt((i) => makeRoomCode(i), selfId, handlers, T.connectTimeoutMs);
      code = r.code;
      transport = r.transport;
    }
    isHost = true;
    hostId = selfId;
    players = [{ id: selfId, name: myName, characterId: myChar, isHost: true, joinedAt: 0 }];
    phase = 'lobby';
    startLoops();
    broadcastRoster();
    return code;
  }

  async function joinRoom(input) {
    const c = parseRoomCode(input);
    if (!c) throw new Error('not_found');
    if (transport) leave();
    try {
      transport = mode === 'local'
        ? await openLocalTransport(c, handlers)
        : await openMqttTransport(brokerIndexFromCode(c), c, selfId, handlers, T.connectTimeoutMs);
    } catch {
      resetRoom();
      throw new Error('network');
    }
    code = c;
    const started = now();
    try {
      await new Promise((resolve, reject) => {
        joinWaiter = { resolve, reject };
        const sendJoin = () => send({ type: 'join', name: myName, characterId: myChar });
        sendJoin();
        const retry = setInterval(sendJoin, T.joinRetryMs);
        // Sin anfitrión en notFoundMs => not_found (si hay anfitrión pero no responde, el doble).
        const check = setInterval(() => {
          const heard = hostId !== null;
          const limit = heard ? T.notFoundMs * 2 : T.notFoundMs;
          if (now() - started > limit) joinWaiter?.reject(new Error('not_found'));
        }, 200);
        const done = () => {
          clearInterval(retry);
          clearInterval(check);
        };
        joinWaiter = {
          resolve: () => { done(); resolve(); },
          reject: (e) => { done(); joinWaiter = null; reject(e); },
        };
      });
    } catch (e) {
      transport?.close();
      resetRoom();
      throw e;
    }
    startLoops();
    emitRosterIfChanged();
  }

  function leave() {
    if (joinWaiter) joinWaiter.reject(new Error('not_found'));
    if (!transport) return;
    transport.close({ type: 'leave', from: selfId });
    resetRoom();
  }

  function setName(n) {
    myName = cleanName(n, myName);
    pushSelfUpdate({ name: myName });
  }

  function setCharacter(id) {
    if (!validCharacter(id)) return;
    myChar = id;
    pushSelfUpdate({ characterId: myChar });
  }

  function pushSelfUpdate(changes) {
    if (!transport) return;
    if (isHost) {
      Object.assign(findPlayer(selfId) || {}, changes);
      broadcastRoster();
    } else send({ type: 'update', ...changes });
  }

  function setSettings(s) {
    if (!isHost || !s || typeof s !== 'object') return;
    if (validTrack(s.trackId)) settings.trackId = s.trackId;
    if (typeof s.bots === 'boolean') settings.bots = s.bots;
    broadcastRoster();
  }

  function startRace() {
    if (!isHost || phase !== 'lobby') return;
    const info = { raceId: randomId(8), trackId: settings.trackId, slots: buildSlots() };
    beginRace(info);
    send({ type: 'start', ...info });
    raceTimeout(T.loadWaitMs, sendGo);
    broadcastRoster();
    emit('start', { ...info, slots: info.slots.map((s) => ({ ...s })) });
  }

  function sendLoaded(raceId) {
    if (!race || race.info.raceId !== raceId) return;
    race.loaded.add(selfId);
    send({ type: 'loaded', raceId });
    checkAllLoaded();
  }

  function sendState(s) {
    if (!s) return;
    sendStates({ raceId: s.raceId, ts: s.ts, rt: s.rt, karts: [s] });
  }

  /** Todos los karts locales en un único mensaje (menos mensajes = menos throttling del broker). */
  function sendStates({ raceId, ts, rt, karts } = {}) {
    if (!race || raceId !== race.info.raceId || !Array.isArray(karts)) return;
    const k = [];
    for (const s of karts) {
      const slot = race.info.slots.find((x) => x.id === s.id);
      if (!slot) continue;
      if (typeof s.t === 'number') race.lastT.set(s.id, s.t);
      k.push([slot.slot, ...s.p, ...s.q, s.v, s.t, s.fl, s.lat ?? 0, s.item ?? 0]);
    }
    if (k.length) send({ type: 'st', raceId, ts: Number.isFinite(ts) ? ts : now() / 1000, rt: Number.isFinite(rt) ? rt : 0, k });
  }

  /** Acción de un kart local (objeto o poder) para que los demás la reproduzcan. */
  function sendAct(raceId, id, a, d) {
    if (!race || race.info.raceId !== raceId) return;
    send({ type: 'act', raceId, id, a, d });
  }

  function sendFinish(raceId, id, time) {
    if (!race || race.info.raceId !== raceId) return;
    send({ type: 'finish', raceId, id, time });
    onFinish(raceId, id, time);
  }

  // QoS 0 puede perder mensajes: los invitados repiten sus 'finish' y el anfitrión los 'results'
  // hasta volver al lobby. Los duplicados se ignoran al recibir.
  function resendRaceEnd() {
    if (!race) return;
    if (isHost) {
      if (race.results) send({ type: 'results', ...race.results });
    } else if (!race.resultsDone) {
      for (const [id, time] of race.finishes) {
        if (id === selfId) send({ type: 'finish', raceId: race.info.raceId, id, time });
      }
    }
  }

  function backToLobby() {
    if (!isHost || phase === 'lobby') return;
    send({ type: 'lobby' });
    goLobby();
    broadcastRoster();
  }

  return {
    get selfId() { return selfId; },
    get code() { return code; },
    get isHost() { return isHost; },
    get players() { return copyPlayers(); },
    get settings() { return { ...settings }; },
    get phase() { return phase; },
    get currentRace() { return currentRace; },
    /** raceId de la carrera cuyo 'go' ya ocurrió (o null): evita perder el go si la pista tardó en cargar. */
    get goRaceId() { return race?.goDone ? race.info.raceId : null; },
    /** momento local (s, performance.now) del 'go' de la carrera en curso, o null */
    get goWall() { return race?.goDone ? race.goWall : null; },
    get mode() { return mode; },
    get brokerUrl() { return transport?.url ?? null; },
    createRoom,
    joinRoom,
    leave,
    setName,
    setCharacter,
    setSettings,
    startRace,
    sendLoaded,
    sendState,
    sendStates,
    sendAct,
    sendFinish,
    backToLobby,
    on,
  };
}
