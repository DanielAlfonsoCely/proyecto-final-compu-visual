// Prueba del protocolo de sala en modo 'local' (BroadcastChannel de Node).
// Uso: node tests/net-room.mjs
import { createNetSession, parseRoomCode } from '../src/net/index.js';
import { RACERS_PER_RACE } from '../src/core/data.js';

const timing = {
  pingMs: 200, rosterMs: 300, timeoutMs: 1200, watchMs: 100, joinRetryMs: 200,
  notFoundMs: 800, loadWaitMs: 1500, firstFinishWaitMs: 800, raceMaxMs: 20000,
};
const mk = (name, characterId) => createNetSession({ mode: 'local', name, characterId, timing });

let fails = 0;
function check(name, cond, extra = '') {
  console.log(`${cond ? 'OK   ' : 'FALLA'} ${name}${!cond && extra ? ` -> ${extra}` : ''}`);
  if (!cond) fails++;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function waitEvent(s, ev, pred = () => true, ms = 3000) {
  return new Promise((resolve) => {
    const t = setTimeout(() => { off(); resolve(null); }, ms);
    const off = s.on(ev, (p) => { if (pred(p)) { clearTimeout(t); off(); resolve(p ?? true); } });
  });
}
async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleep(30); }
  return fn();
}
function collect(s, ev) {
  const arr = [];
  s.on(ev, (p) => arr.push(p));
  return arr;
}
const state = (raceId, id, t) => ({ raceId, id, p: [1, 2, 3], q: [0, 0, 0, 1], v: 20, t, fl: 17 });

async function main() {
  // --- códigos ---
  check('parseRoomCode normaliza', parseRoomCode(' abc-de ') === 'ABCDE' && parseRoomCode('ABCD') === null && parseRoomCode('ABCDI') === null && parseRoomCode(42) === null);

  // --- crear y unirse ---
  const host = mk('Anfitriona', 'tuko');
  const g1 = mk('Invitado uno con nombre largo', 'tuko');
  const g2 = mk('Dos', 'chispa');
  const code = await host.createRoom();
  check('createRoom da código de 5 letras y es anfitrión', parseRoomCode(code) === code && host.isHost && host.code === code);
  check('selfId de 8 caracteres', /^[a-z0-9]{8}$/.test(host.selfId));

  await g1.joinRoom(code.toLowerCase());
  await g2.joinRoom(code);
  await until(() => host.players.length === 3 && g1.players.length === 3 && g2.players.length === 3);
  const ids = (s) => s.players.map((p) => p.id).join(',');
  check('roster con 3 jugadores en todos', host.players.length === 3 && ids(g1) === ids(host) && ids(g2) === ids(host), ids(host));
  check('orden de llegada (joinedAt)', host.players[0].id === host.selfId && host.players[1].id === g1.selfId && host.players[2].id === g2.selfId);
  check('isHost solo en el anfitrión', g1.players.filter((p) => p.isHost).length === 1 && g1.players.find((p) => p.isHost).id === host.selfId && !g1.isHost);
  check('nombre recortado a 14', host.players[1].name === 'Invitado uno c', host.players[1].name);

  // --- cambio de personaje y ajustes ---
  g1.setCharacter('mora');
  const okChar = await until(() => host.players[1].characterId === 'mora' && g2.players[1].characterId === 'mora');
  check('setCharacter se propaga', okChar);
  g2.setName('Dos Renombrado');
  check('setName se propaga', await until(() => g1.players[2].name === 'Dos Renombrado'));
  host.setSettings({ trackId: 'selva', bots: true });
  check('setSettings se propaga', await until(() => g1.settings.trackId === 'selva' && g2.settings.bots === true));
  g1.setSettings({ trackId: 'canon' });
  await sleep(400);
  check('setSettings de invitado se ignora', host.settings.trackId === 'selva' && g1.settings.trackId === 'selva');

  // --- mensajes basura ---
  const raw = new BroadcastChannel(`cumbrerush-${code}`);
  let crashed = false;
  try {
    raw.postMessage('no es json');
    raw.postMessage(JSON.stringify({ type: 'roster', from: 'x' }));
    raw.postMessage(JSON.stringify({ type: 'state', from: 'zzzzzzzz', raceId: 1 }));
    raw.postMessage(JSON.stringify([1, 2]));
    raw.postMessage(JSON.stringify({ type: 'join', from: 'bad id!' }));
    await sleep(200);
  } catch { crashed = true; }
  check('mensajes mal formados se descartan', !crashed && host.players.length === 3);

  // --- carrera 1: start con bots ---
  const st = [waitEvent(host, 'start'), waitEvent(g1, 'start'), waitEvent(g2, 'start')];
  host.startRace();
  const [sh, s1, s2] = await Promise.all(st);
  check('todos reciben start (incluido anfitrión)', sh && s1 && s2 && sh.raceId === s1.raceId && s1.raceId === s2.raceId);
  const slots = sh.slots;
  check('6 slots en total', slots.length === RACERS_PER_RACE, String(slots.length));
  const bySlot = Object.fromEntries(slots.map((s) => [s.slot, s]));
  check('humanos atrás en orden de llegada (5,4,3)', bySlot[5].id === host.selfId && bySlot[4].id === g1.selfId && bySlot[3].id === g2.selfId);
  const bots = slots.filter((s) => s.bot);
  const humanChars = new Set(['tuko', 'mora', 'chispa']);
  check('bots adelante con id host-bN y personajes libres', bots.length === 3 && bots.every((b) => b.slot < 3 && b.id.startsWith(`${host.selfId}-b`) && !humanChars.has(b.characterId)) && new Set(bots.map((b) => b.characterId)).size === 3);
  check('trackId del start = settings', sh.trackId === 'selva');
  check('phase racing y currentRace', host.phase === 'racing' && g2.phase === 'racing' && g1.currentRace?.raceId === sh.raceId);
  const raceId = sh.raceId;

  // --- loaded -> go ---
  const t0 = Date.now();
  const gos = [waitEvent(host, 'go'), waitEvent(g1, 'go'), waitEvent(g2, 'go')];
  host.sendLoaded(raceId); g1.sendLoaded(raceId); g2.sendLoaded(raceId);
  const goRes = await Promise.all(gos);
  check('go en todos tras loaded', goRes.every((g) => g?.raceId === raceId));
  check('go antes del timeout de carga', Date.now() - t0 < timing.loadWaitMs, `${Date.now() - t0} ms`);

  // --- states ---
  const st1 = collect(g1, 'state');
  const sh2 = waitEvent(host, 'state', (s) => s.id === g1.selfId);
  const sg2 = waitEvent(g2, 'state', (s) => s.id === g1.selfId);
  g1.sendState(state(raceId, g1.selfId, 0.8));
  const [rs1, rs2] = await Promise.all([sh2, sg2]);
  check('state reenviado a los demás tal cual', rs1 && rs2 && rs1.t === 0.8 && rs2.fl === 17 && rs2.p.join() === '1,2,3' && rs2.q.length === 4 && rs2.raceId === raceId && rs2.v === 20 && !('type' in rs2));
  await sleep(150);
  check('state propio no se recibe', st1.length === 0);
  host.sendState(state(raceId, bots[1].id, 0.5));
  host.sendState(state(raceId, bots[2].id, 0.9));

  // --- finish y results (todos los humanos terminan) ---
  const fin2 = waitEvent(g1, 'finish', (f) => f.id === g2.selfId);
  const resAll = [waitEvent(host, 'results'), waitEvent(g1, 'results'), waitEvent(g2, 'results')];
  g2.sendFinish(raceId, g2.selfId, 50);
  check('finish llega a los demás', (await fin2)?.time === 50);
  host.sendFinish(raceId, bots[0].id, 52);
  host.sendFinish(raceId, host.selfId, 55);
  g1.sendFinish(raceId, g1.selfId, 61);
  const res = await Promise.all(resAll);
  check('results en todos', res.every((r) => r?.raceId === raceId));
  const order = res[0].list.map((r) => r.id);
  const expected = [g2.selfId, bots[0].id, host.selfId, g1.selfId, bots[2].id, bots[1].id];
  check('results ordenados (tiempo; luego por t)', order.join() === expected.join(), order.join());
  check('results: posiciones y time null', res[0].list.every((r, i) => r.position === i + 1) && res[0].list[4].time === null && res[0].list[0].time === 50);
  check('results iguales en todos', JSON.stringify(res[1]) === JSON.stringify(res[0]) && JSON.stringify(res[2]) === JSON.stringify(res[0]));
  check('phase sigue racing tras results', host.phase === 'racing' && g1.phase === 'racing');

  // --- backToLobby ---
  const lob = [waitEvent(host, 'lobby'), waitEvent(g1, 'lobby'), waitEvent(g2, 'lobby')];
  host.backToLobby();
  check('lobby en todos', (await Promise.all(lob)).every(Boolean));
  check('phase lobby y currentRace null', [host, g1, g2].every((s) => s.phase === 'lobby' && s.currentRace === null));

  // --- raceId viejo se ignora ---
  const stale = collect(g2, 'state');
  g1.sendState(state(raceId, g1.selfId, 0.3)); // no hay carrera: no se envía
  raw.postMessage(JSON.stringify({ type: 'state', from: g1.selfId, ...state(raceId, g1.selfId, 0.3) }));
  await sleep(200);
  check('state de carrera vieja se ignora', stale.length === 0);

  // --- carrera 2: sin bots, cierre 30 s (acortado) tras el primer humano ---
  host.setSettings({ bots: false });
  await until(() => g1.settings.bots === false);
  const st2 = waitEvent(g1, 'start');
  host.startRace();
  const r2 = await st2;
  check('start sin bots: solo humanos', r2 && r2.slots.length === 3 && r2.slots.every((s) => !s.bot) && r2.raceId !== raceId);
  // Solo el anfitrión carga: el go sale por timeout de carga.
  const goT = Date.now();
  const go2 = waitEvent(g2, 'go', () => true, 4000);
  host.sendLoaded(r2.raceId);
  check('go por timeout si faltan loaded', (await go2) && Date.now() - goT >= timing.loadWaitMs - 100);
  g1.sendState(state(r2.raceId, g1.selfId, 0.7));
  g2.sendState(state(r2.raceId, g2.selfId, 0.4));
  await sleep(100);
  const res2p = waitEvent(g2, 'results', () => true, 4000);
  const tf = Date.now();
  host.sendFinish(r2.raceId, host.selfId, 40);
  const res2 = await res2p;
  check('cierre tras espera del primer humano', res2 && Date.now() - tf >= timing.firstFinishWaitMs - 100, res2 ? `${Date.now() - tf} ms` : 'sin results');
  check('results 2 ordenados', res2 && res2.list.map((r) => r.id).join() === [host.selfId, g1.selfId, g2.selfId].join() && res2.list[1].time === null);
  host.backToLobby();
  await until(() => g1.phase === 'lobby' && g2.phase === 'lobby');

  // --- sala llena ---
  const extras = [mk('E3', 'tuko'), mk('E4', 'tuko'), mk('E5', 'tuko')];
  for (const e of extras) await e.joinRoom(code);
  await until(() => host.players.length === 6);
  check('6 humanos admitidos', host.players.length === 6);
  const e7 = mk('E7', 'tuko');
  let err7 = null;
  try { await e7.joinRoom(code); } catch (e) { err7 = e.message; }
  check("7.º humano: Error('full')", err7 === 'full', String(err7));
  for (const e of extras) e.leave();
  check('leave voluntario quita jugadores', await until(() => host.players.length === 3 && g2.players.length === 3));

  // --- not_found ---
  const lone = mk('Solo', 'tuko');
  let errNF = null;
  const tnf = Date.now();
  try { await lone.joinRoom('ZZZZZ'); } catch (e) { errNF = e.message; }
  check("sala inexistente: Error('not_found')", errNF === 'not_found' && Date.now() - tnf >= timing.notFoundMs - 50, String(errNF));
  let errBad = null;
  try { await lone.joinRoom('xx'); } catch (e) { errBad = e.message; }
  check('código inválido: not_found', errBad === 'not_found');

  // --- caída sin leave (timeout) ---
  const ghostId = 'ghost123';
  const leftGhost = waitEvent(host, 'left', (p) => p.id === ghostId, 4000);
  const leftGhostG = waitEvent(g1, 'left', (p) => p.id === ghostId, 4000);
  raw.postMessage(JSON.stringify({ type: 'join', from: ghostId, name: 'Fantasma', characterId: 'kiko' }));
  check('fantasma entra', await until(() => host.players.some((p) => p.id === ghostId)));
  check('sin noticias en timeout: el anfitrión lo quita y emite left', !!(await leftGhost) && !host.players.some((p) => p.id === ghostId));
  check('los invitados también emiten left', !!(await leftGhostG));

  // --- llega tarde durante una carrera ---
  host.setSettings({ bots: true });
  host.startRace();
  await waitEvent(g1, 'start');
  const late = mk('Tarde', 'nilo');
  await late.joinRoom(code);
  check('el que llega tarde ve phase racing y no está en slots', late.phase === 'racing' && late.currentRace === null && !host.currentRace.slots.some((s) => s.id === late.selfId));
  const lateLobby = waitEvent(late, 'lobby');
  host.backToLobby();
  check('el que llega tarde recibe lobby', !!(await lateLobby));
  late.leave();
  await until(() => host.players.length === 3);

  // --- migración de anfitrión ---
  const h1 = waitEvent(g1, 'host');
  const h2 = waitEvent(g2, 'host');
  const oldHost = host.selfId;
  host.leave();
  const [hh1, hh2] = await Promise.all([h1, h2]);
  check("todos emiten 'host' con el nuevo anfitrión", hh1?.id === g1.selfId && hh2?.id === g1.selfId && hh1.name === 'Invitado uno c');
  check('g1 es anfitrión y el viejo no está', g1.isHost && !g2.isHost && !g1.players.some((p) => p.id === oldHost) && g2.players.filter((p) => p.isHost).map((p) => p.id).join() === g1.selfId);
  check('anfitrión saliente queda fuera de sala', host.code === null && host.players.length === 0);
  await sleep(timing.timeoutMs + 300);
  check('g2 sigue en la sala del nuevo anfitrión', g2.players.length === 2 && g1.players.length === 2 && g2.code === code);
  const st3 = waitEvent(g2, 'start');
  g1.startRace();
  const r3 = await st3;
  check('el nuevo anfitrión puede iniciar carrera', r3 && r3.slots.length === 6 && r3.slots.find((s) => s.slot === 5).id === g1.selfId);

  // Migración en carrera: el nuevo anfitrión cierra la carrera.
  g1.sendLoaded(r3.raceId); g2.sendLoaded(r3.raceId);
  await waitEvent(g2, 'go');
  const h3 = waitEvent(g2, 'host');
  const res3 = waitEvent(g2, 'results', () => true, 4000);
  g2.sendFinish(r3.raceId, g2.selfId, 33);
  g1.leave();
  check('migración en carrera: g2 queda de anfitrión', (await h3)?.id === g2.selfId && g2.isHost);
  const rr3 = await res3;
  check('nuevo anfitrión cierra la carrera (omite al que se fue)', rr3 && rr3.list[0].id === g2.selfId && !rr3.list.some((r) => r.id === g1.selfId), rr3 ? rr3.list.map((r) => r.id).join() : 'sin results');

  // --- desuscribir ---
  let count = 0;
  const off = g2.on('roster', () => count++);
  off();
  g2.setSettings({ trackId: 'canon' });
  await sleep(100);
  check('on() devuelve desuscribir', count === 0 && g2.settings.trackId === 'canon');

  g2.leave();
  raw.close();
  await sleep(100);
}

// Prueba real con brokers MQTT públicos (requiere internet): node tests/net-room.mjs --mqtt
async function mqttMain() {
  const a = createNetSession({ mode: 'mqtt', name: 'MQTT-A', characterId: 'tuko' });
  const b = createNetSession({ mode: 'mqtt', name: 'MQTT-B', characterId: 'mora' });
  const t0 = Date.now();
  const code = await a.createRoom();
  console.log(`sala ${code} en ${a.brokerUrl} (${Date.now() - t0} ms)`);
  await b.joinRoom(code);
  check('mqtt: unirse por código', await until(() => a.players.length === 2 && b.players.length === 2, 5000));
  const st = waitEvent(b, 'start', () => true, 5000);
  a.startRace();
  const info = await st;
  check('mqtt: start', info?.slots.length === RACERS_PER_RACE);
  const go = waitEvent(b, 'go', () => true, 5000);
  a.sendLoaded(info.raceId); b.sendLoaded(info.raceId);
  check('mqtt: go', !!(await go));
  const got = waitEvent(a, 'state', (s) => s.id === b.selfId, 5000);
  b.sendState(state(info.raceId, b.selfId, 0.42));
  check('mqtt: state intercambiado', (await got)?.t === 0.42);
  const h = waitEvent(b, 'host', () => true, 5000);
  a.leave();
  check('mqtt: migración al salir el anfitrión', (await h)?.id === b.selfId && b.isHost);
  b.leave();
  await sleep(300);
}

(process.argv.includes('--mqtt') ? mqttMain() : main())
  .catch((e) => { console.error(e); fails++; })
  .finally(() => {
    console.log(fails ? `\n${fails} FALLA(S)` : '\nTodo OK');
    process.exit(fails ? 1 : 0);
  });
