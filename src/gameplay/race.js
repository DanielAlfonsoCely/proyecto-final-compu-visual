// Carrera completa: orquesta karts, catapulta, objetos, poderes, IA, posiciones y meta.
import * as THREE from 'three';
import { buildTrack } from '../track/index.js';
import { createKart, BASE_STATS, createChaseCamera } from '../physics/index.js';
import { createKartModel, createEnvironment, createParticles } from '../art/index.js';
import { audio } from '../audio/index.js';
import { CHARACTERS, RACERS_PER_RACE, PLACE_REWARDS } from '../core/data.js';
import { EVENTS } from '../core/contracts.js';
import { createModels } from './models.js';
import { makeRacer } from './state.js';
import { DIFFICULTIES, getDifficulty } from './difficulty.js';
import { makeBrain, shufflePersonas, launchFor } from './aiBrain.js';
import { createLaunch, COUNTDOWN_S } from './launch.js';
import { createItems } from './items.js';
import { createPowers } from './powers.js';
import { createAI } from './ai.js';
import { createFx } from './fx.js';
import { sortRacers, estimateTimes, progressOf } from './standings.js';
import { createRescueBubbles } from './rescue.js';
import { RACE_EVENTS } from './events.js';
import { createNetSync } from './netsync.js';

const STEP = 1 / 30;           // sub-paso máximo de simulación
const FINISH_T = 0.9999;
const GRACE = 5;               // s tras la meta del jugador antes de cerrar la carrera
const RUBBER_DIST = 80;        // m para el efecto completo del rubber-banding (cuánto, según la dificultad)
const THEME_DUST = { snow: 0xeaf6ff, jungle: 0xa58f5e, volcano: 0x6a5750, desert: 0xd9b47a };
const THEME_NAME = { pico: 'snow', selva: 'jungle', canon: 'volcano', dunas: 'desert' };

/**
 * @param {import('../core/game.js').Game} game
 * @param {{trackId:string, characterId:string, net?:object, start?:object, difficulty?:string}} opts
 *   net/start: multijugador (NetSession y NetStartInfo de src/net). Sin ellos, carrera contra la IA.
 *   difficulty: id de DIFFICULTIES; por defecto la guardada.
 */
export function createRace(game, { trackId, characterId, net = null, start = null, difficulty = null }) {
  const mp = net && start ? start : null;
  const tune = globalThis.__tune ?? {}; // solo para pruebas de balance: {rubber, pace}
  const diffId = DIFFICULTIES[difficulty] ? difficulty : getDifficulty(game.save);
  const diff = DIFFICULTIES[diffId];
  const scene = new THREE.Scene();
  const env = createEnvironment(THEME_NAME[trackId] ?? 'snow');
  env.apply(scene);
  scene.add(env.group);
  const track = buildTrack(trackId);
  scene.add(track.group);
  const particles = createParticles(scene, track.theme);
  const models = createModels();
  const fx = createFx(models);
  const dustColor = THEME_DUST[track.theme] ?? 0xd9c8a9;
  const L = track.length;
  const LAPS = track.laps ?? 1;
  const finishAt = track.loop ? LAPS : FINISH_T; // progreso que cuenta como meta

  // --- karts y corredores ---
  // rivales al azar entre los demás personajes
  const rivals = CHARACTERS.filter((c) => c.id !== characterId)
    .map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1])
    .slice(0, RACERS_PER_RACE - 1);
  const grid = track.spawnGrid(RACERS_PER_RACE);
  const idle = { steer: 0, drift: false, trick: false, useItem: false, usePower: false, launchHold: false, pause: false };
  const personas = shufflePersonas();
  // corredores: kind 'player' (este equipo), 'ai' (simulado aquí) o 'remote' (llega por la red)
  let entries;
  if (mp) {
    const me = mp.slots.find((s) => s.id === net.selfId);
    entries = [me, ...mp.slots.filter((s) => s !== me)].map((s) => ({
      cid: s === me ? characterId : s.characterId, slot: s.slot, netId: s.id, name: s.name,
      kind: s === me ? 'player' : s.bot && net.isHost ? 'ai' : 'remote',
    }));
  } else {
    // el jugador sale atrás
    entries = [characterId, ...rivals.map((r) => r.id)].map((cid, i) => ({ cid, slot: RACERS_PER_RACE - 1 - i, kind: i === 0 ? 'player' : 'ai' }));
  }
  const racers = entries.map((e, i) => {
    const cid = e.cid;
    const spawn = grid[e.slot];
    // todos los karts son iguales; la IA lleva un pequeño ajuste de ritmo según la dificultad
    const brain = makeBrain(diffId, personas[(i - 1 + personas.length) % personas.length], i === 0);
    const pace = i === 0 ? 1 : brain.pace * (tune.pace ?? 1);
    const kart = createKart({
      id: i === 0 ? 'player' : e.kind === 'remote' ? `net${i}` : `ai${i}`,
      characterId: cid,
      stats: { ...BASE_STATS, topSpeed: BASE_STATS.topSpeed * pace, accel: BASE_STATS.accel * pace },
      position: spawn.position,
      quaternion: spawn.quaternion,
    });
    const model = createKartModel(cid);
    kart.object3D.add(model.group);
    kart.model = model;
    scene.add(kart.object3D);
    kart.update(1e-4, idle, track); // apoya el kart en el suelo antes de crear la catapulta
    const r = makeRacer(kart, i, i === 0);
    r.remote = e.kind === 'remote';
    r.netId = e.netId ?? null;
    r.name = e.name ?? null;
    r.base.copy(kart.position);
    r.ai = brain;
    const lf = launchFor(brain);
    r.launchAt = lf.at;
    r.aim = (Math.random() - 0.5) * 0.3 * (1.2 - brain.skill);
    r.launchPower = lf.power;
    return r;
  });
  const player = racers[0];
  const karts = racers.map((r) => r.kart);
  const byId = new Map(racers.map((r) => [r.id, r]));
  const order = racers.slice();
  const cam = createChaseCamera(game.camera);
  cam.snap(player.kart);

  const ctx = { game, track, scene, models, particles, racers, cam };
  // en línea: corredores por id de red y envío de las acciones (objetos y poderes) de los karts de aquí
  ctx.byNet = new Map(racers.filter((r) => r.netId).map((r) => [r.netId, r]));
  ctx.netAct = mp ? (r, a, d) => sync?.sendAct(r, a, d) : null;
  const bubbles = createRescueBubbles(scene, track.theme, racers);
  track.setActors?.(racers.map((r) => r.kart.position), game.camera.position); // las cortinas de los atajos se apartan al pasar
  // vueltas: inicio de la vuelta actual y mejor vuelta de cada corredor
  for (const r of racers) { r.lap = 1; r.lapStart = 0; r.bestLap = null; r.lastLap = null; }
  let rescueCam = null; // cámara propia mientras el jugador cae y vuela en la burbuja
  let rescueSnap = false;
  const _camT = new THREE.Vector3();
  const launch = createLaunch(ctx);
  const items = createItems(ctx);
  const powers = createPowers(ctx);
  ctx.items = items;
  ctx.powers = powers;
  const ai = createAI(ctx);
  racers.forEach((r) => fx.attach(r));

  // --- estado de la carrera ---
  let phase = 'countdown';       // 'countdown' | 'racing' | 'finished'
  let waiting = !!mp;            // multijugador: esperando el 'go' de la sala
  let raceTime = 0;
  let finishedCount = 0;
  let graceT = 0;
  let ended = false;
  let paused = false;
  let lastPlayerPos = 0;
  let lastCharge = -1;
  let orbit = 0;
  let lookBack = false;
  let engineOff = false;
  const api = {
    scene, track, karts, player: player.kart,
    autopilot: new URLSearchParams(globalThis.location?.search ?? '').get('autopilot') === '1',
    get phase() { return waiting ? 'waiting' : phase; },
    multiplayer: !!mp,
    difficulty: diffId,
    get raceTime() { return raceTime; },
    pause(p) {
      paused = !!p;
      if (paused) { audio.setEngine(null); engineOff = true; }
    },
  };

  // --- eventos de físicas -> eventos de juego y partículas ---
  for (const r of racers) {
    r.kart.onEvent = (type, ev) => {
      const k = r.kart;
      if (type === 'land') {
        particles.emit('landing', k.position, { color: dustColor, scale: Math.min(1.5, 0.6 + ev.impact * 0.08) });
        game.events.emit(EVENTS.LAND, { kartId: r.id, impact: Math.min(1, ev.impact / 15) });
      } else if (type === 'driftBoost') {
        particles.emit('boostFlame', k.position, { count: 10, direction: k.forward });
        game.events.emit(EVENTS.DRIFT_BOOST, { kartId: r.id, level: ev.level });
      } else if (type === 'trick') {
        game.events.emit(EVENTS.TRICK, { kartId: r.id, success: ev.success });
      } else if (type === 'wallHit') {
        if (r.isPlayer) game.events.emit(EVENTS.HIT, { kartId: r.id, by: 'wall' });
        particles.emit('hit', k.position, { count: 6 });
      } else if (type === 'kartHit') {
        const other = byId.get(ev.by);
        if (other && other.kart.effects.ram > 0 && !(k.effects.shield > 0)) {
          game.events.emit(EVENTS.HIT, { kartId: r.id, by: ev.by });
          particles.emit('hit', k.position, { count: 10 });
          if (r.isPlayer) cam.shake(0.4);
        }
      } else if (type === 'spinOut') {
        particles.emit('hit', k.position, { count: 8 });
        if (r.isPlayer) cam.shake(0.35);
      } else if (type === 'boostPad') {
        particles.emit('boostFlame', k.position, { count: 6, direction: k.forward });
      } else if (type === 'rescue' || type === 'rescueCatch' || type === 'rescuePop' || type === 'rescueEnd') {
        const phase = type === 'rescue' ? 'fall' : type === 'rescueCatch' ? 'catch' : type === 'rescuePop' ? 'pop' : 'end';
        if (phase === 'catch') particles.emit('itemBox', k.position, { count: r.isPlayer ? 18 : 6 });
        if (phase === 'pop') particles.emit('hit', k.position, { count: r.isPlayer ? 18 : 8, color: 0xd8f4ff });
        if (phase === 'end') particles.emit('landing', k.position, { color: dustColor, scale: 0.8 });
        game.events.emit(RACE_EVENTS.RESCUE, { kartId: r.id, phase, t: k.t });
      }
    };
  }

  // Tras la meta el kart frena hasta detenerse (velocidad máx. 0) en unos 20 m: la recta de
  // frenado mide 110 m y en multijugador la carrera puede seguir abierta hasta 30 s.
  // Se asigna directo (no slowDown) para que un escudo activo no lo impida.
  function stopAfterFinish(k) {
    k.slowFactor = 0;
    k.slowTimer = 99;
    k.boostTimer = 0;
  }

  /** Vuelta nueva: guarda tiempos y avisa (la meta la decide finishKart). */
  function checkLap(r) {
    const lap = Math.min(LAPS + 1, r.kart.lap);
    if (lap <= r.lap) return;
    const lapTime = raceTime - r.lapStart;
    r.lap = lap;
    r.lapStart = raceTime;
    r.lastLap = lapTime;
    if (r.bestLap == null || lapTime < r.bestLap) r.bestLap = lapTime;
    if (lap <= LAPS) game.events.emit(RACE_EVENTS.LAP, { kartId: r.id, lap, laps: LAPS, lapTime, bestLap: r.bestLap, final: lap === LAPS });
  }

  function finishKart(r) {
    const k = r.kart;
    k.finished = true;
    r.finishOrder = ++finishedCount;
    r.finishTime = raceTime;
    r.item = null;
    stopAfterFinish(k);
    game.events.emit(EVENTS.FINISH, { kartId: r.id, position: r.finishOrder, time: raceTime });
    if (r === player) { phase = 'finished'; graceT = 0; }
    if (sync && !r.remote) sync.sendFinish(r, raceTime);
  }

  // --- multijugador ---
  // En línea el tiempo de carrera se ancla al reloj real desde el 'go': un frame lento (p. ej. al
  // compilar shaders durante la cuenta) no atrasa el reloj de este equipo respecto al de los demás,
  // que es la base para dibujar y ordenar a los remotos y para los tiempos de llegada.
  let goReal = null;
  let goSkip = 0;
  const sync = mp ? createNetSync({ racers, net, start: mp, loop: !!track.loop, raceTime: () => raceTime }, {
    onGo() {
      waiting = false;
      // si el 'go' llegó tarde (red, o la pestaña ocupada compilando la pista), la cuenta regresiva se
      // adelanta para salir a la vez que los demás; con más de 3.6 s de retraso se sale directamente
      const late = Math.min(10, Math.max(0, performance.now() / 1000 - (net.goWall ?? Infinity)));
      goReal = game.realNow() - late * game.timeScale;
      goSkip = late * game.timeScale;
    },
    onLaunch(r) { launch.release(r); },
    onAct(r, a, d) {
      if (a === 'pw') powers.replay(r, d);
      else if (a === 'it') items.replay(r, d);
      else if (a === 'sh') items.shuffle.replay(r, d);
    },
    onFinish(r, time) {
      r.kart.finished = true;
      r.finishOrder = ++finishedCount;
      r.finishTime = time;
    },
    onResults(res) {
      if (ended) return;
      ended = true;
      const results = res.list.map((x) => {
        const r = racers.find((o) => o.netId === x.id);
        return {
          kartId: r?.id ?? x.id, characterId: x.characterId, position: x.position, time: x.time,
          isPlayer: x.id === net.selfId, name: x.name, bot: x.bot,
        };
      });
      const me = results.find((x) => x.isPlayer);
      game.events.emit(EVENTS.RACE_END, {
        results, coinsCollected: player.coins, multiplayer: true, bestLap: player.bestLap,
        reward: (PLACE_REWARDS[(me?.position ?? results.length) - 1] ?? 0) + player.coins,
      });
    },
  }) : null;

  function endRace() {
    if (ended) return;
    ended = true;
    sortRacers(order);
    const times = estimateTimes(order, raceTime, L, LAPS);
    const results = order.map((r, i) => ({
      kartId: r.id, characterId: r.kart.characterId, position: i + 1, time: times[i], isPlayer: r === player,
    }));
    const pos = player.position;
    game.events.emit(EVENTS.RACE_END, {
      results, coinsCollected: player.coins, bestLap: player.bestLap,
      reward: (PLACE_REWARDS[pos - 1] ?? 0) + player.coins,
    });
  }

  const pc = { steer: 0, drift: false, trick: false, useItem: false, usePower: false, launchHold: false, pause: false };

  /** Un sub-paso de simulación. `first` indica si es el primero del frame (aristas de input). */
  function step(h, first, human) {
    if (phase === 'countdown' || phase === 'racing') {
      // jugador humano
      if (human) {
        const c = game.input.getControls();
        pc.steer = c.steer; pc.drift = c.drift; pc.launchHold = c.launchHold; lookBack = !!c.lookBack;
        pc.trick = first && c.trick; pc.useItem = first && c.useItem; pc.usePower = first && c.usePower;
        player.controls = pc;
      }
    }
    const holdKey = human ? pc.launchHold : false;
    launch.update(h, holdKey, human, human ? pc.steer : 0);
    if (phase === 'countdown' && launch.go) phase = 'racing';
    if (phase !== 'countdown') raceTime += h;

    // controles
    for (const r of racers) {
      if (r.remote || (r === player && human && !r.kart.finished)) continue;
      ai.control(r, h, raceTime, r.controls);
    }
    // rubber-banding de la IA respecto al jugador
    for (const r of racers) {
      if (r === player || r.remote) continue;
      const d = (progressOf(r) - progressOf(player)) * L; // + = va por delante del jugador
      const rb = d > 0 ? -Math.min(1, d / RUBBER_DIST) * diff.rubberSlow : Math.min(1, -d / RUBBER_DIST) * diff.rubberFast;
      const target = player.kart.finished ? 0 : rb * (tune.rubber ?? 1);
      r.rubber += (target - r.rubber) * Math.min(1, h * 0.8);
      r.kart.stats.topSpeed = r.baseTop * (1 + r.rubber);
      r.kart.stats.accel = r.baseAccel * (1 + r.rubber);
    }
    // objetos y poderes por input
    for (const r of racers) {
      if (r.kart.finished || r.remote) continue;
      const c = r.controls;
      if (c.useItem) items.use(r);
      if (c.usePower) powers.use(r);
      powers.charge(r, h);
    }
    for (const r of racers) {
      if (r.remote) continue;
      if (r.kart.finished) stopAfterFinish(r.kart); // un respawn o un objeto no lo vuelven a arrancar
      r.kart.update(h, r.controls, track);
    }
    // choques kart-kart (una vez por par). Con un remoto solo se mueve el kart de aquí: el remoto lo
    // mueve su equipo, que calcula el mismo choque desde su lado.
    for (let i = 0; i < racers.length; i++) {
      const ri = racers[i];
      if (ri.kart.finished) continue;
      for (let j = i + 1; j < racers.length; j++) {
        const rj = racers[j];
        if (rj.kart.finished || (ri.remote && rj.remote) || rj.net?.gone || ri.net?.gone) continue;
        if (!ri.remote && !rj.remote) { ri.kart.collideWith(rj.kart); continue; }
        const [loc, rem] = ri.remote ? [rj.kart, ri.kart] : [ri.kart, rj.kart];
        _remPos.copy(rem.position);
        _remVel.copy(rem.velocity);
        loc.collideWith(rem);
        rem.position.copy(_remPos);
        rem.velocity.copy(_remVel);
        rem.pushVelocity.set(0, 0, 0);
      }
    }
    for (const r of racers) items.collect(r, h); // los remotos solo hacen desaparecer monedas y cajas
    items.update(h);
    powers.update(h);

    // meta
    if (phase === 'racing' || phase === 'finished') {
      for (const r of racers) {
        if (r.remote || r.kart.finished || r.kart.frozen) continue;
        if (track.loop) checkLap(r);
        if (progressOf(r) >= finishAt) finishKart(r);
      }
    }
    if (mp) return; // en multijugador el anfitrión cierra la carrera (evento 'results')
    if (phase === 'finished' && !ended) {
      graceT += h;
      if (graceT >= GRACE || finishedCount >= racers.length) endRace();
    }
    if (raceTime > 600) endRace();
  }
  const _remPos = new THREE.Vector3();
  const _remVel = new THREE.Vector3();
  const clampN = (x, a, b) => (x < a ? a : x > b ? b : x);

  api.update = function update(dt, time) {
    if (paused || dt <= 0) return;
    if (engineOff) engineOff = false;
    const human = !api.autopilot;
    if (waiting) {
      launch.update(0, false, human, 0); // karts sobre la catapulta, sin cuenta regresiva
    } else {
      const dtSim = dt + goSkip;
      goSkip = 0;
      const n = Math.max(1, Math.ceil(dtSim / STEP));
      const h = dtSim / n;
      for (let i = 0; i < n; i++) step(h, i === 0, human);
      if (goReal != null && phase !== 'countdown') raceTime = Math.max(0, game.realTime - goReal - COUNTDOWN_S);
    }
    sync?.update(dt);

    sortRacers(order);

    for (const r of racers) {
      const k = r.kart;
      k.model.update(dt, k);
      if (k.drifting && k.grounded) {
        const col = k.driftLevel === 2 ? 0xff9a2a : 0x2fb4ff;
        if (k.driftLevel > 0) particles.emit('driftSpark', k.position, { count: 1, color: col });
        particles.emit('dust', k.position, { count: 1, color: dustColor });
      }
    }
    fx.update(dt, time);
    bubbles.update(dt, time);
    track.update(dt, time);
    env.update(dt, game.camera.position);
    particles.update(dt);

    // cámara: órbita si el jugador ganó
    if (player.kart.finished && player.position === 1) {
      orbit += dt * 0.6;
      const p = player.kart.position;
      game.camera.position.set(p.x + Math.cos(orbit) * 9, p.y + 3.6, p.z + Math.sin(orbit) * 9);
      game.camera.lookAt(p.x, p.y + 1, p.z);
    } else if (player.kart.rescue?.active && (player.kart.rescue.phase === 'fall' || player.kart.rescue.phase === 'catch')) {
      // rescate: la cámara se queda arriba mirando caer al kart
      if (!rescueCam) rescueCam = game.camera.position.clone();
      game.camera.position.copy(rescueCam);
      const p = player.kart.position;
      game.camera.lookAt(p.x, p.y + 0.8, p.z);
    } else if (player.kart.rescue?.active) {
      // vuelo de la burbuja: cámara alta detrás, siguiéndola con suavidad
      const k = player.kart;
      if (!rescueCam) rescueCam = game.camera.position.clone();
      _camT.copy(k.position).addScaledVector(k.forward, -10);
      _camT.y = k.position.y + 6;
      rescueCam.lerp(_camT, 1 - Math.exp(-5 * dt));
      game.camera.position.copy(rescueCam);
      game.camera.lookAt(k.position.x, k.position.y + 0.8, k.position.z);
      rescueSnap = true;
    } else {
      rescueCam = null;
      if (rescueSnap) { rescueSnap = false; cam.snap(player.kart); }
      if (typeof cam.setLookBack === 'function') cam.setLookBack(lookBack && !player.kart.finished);
      cam.follow(player.kart, dt);
    }

    // posición y carga del jugador
    if (phase !== 'countdown' && player.position !== lastPlayerPos) {
      lastPlayerPos = player.position;
      game.events.emit(EVENTS.POSITION, { position: player.position, total: racers.length });
    }
    if (Math.abs(player.charge - lastCharge) > 0.004) {
      lastCharge = player.charge;
      game.events.emit(EVENTS.POWER_CHARGE, { value: player.charge });
    }

    // motor
    if (phase === 'finished' || ended) {
      if (!engineOff) { audio.setEngine(null); engineOff = true; }
    } else {
      const k = player.kart;
      audio.setEngine(Math.min(1, k.speed / k.stats.topSpeed), k.boostTimer > 0, k.drifting);
    }
  };

  api.debug = { racers, items, powers }; // para pruebas desde la consola (__game.mode.race.debug)

  api.getStandings = () => order.map((r) => ({
    kartId: r.id, characterId: r.kart.characterId, position: r.position, t: r.kart.t,
    progress: progressOf(r), lap: Math.min(LAPS, r.remote ? r.kart.lap ?? 1 : r.lap), bestLap: r.bestLap,
    finished: r.kart.finished, time: r.finishOrder ? r.finishTime : null, isPlayer: r === player,
    name: r.name, remote: !!r.remote,
  }));

  api.getPlayerState = () => ({
    position: player.position,
    total: racers.length,
    time: raceTime,
    coins: player.coins,
    item: player.item,
    itemTimer: player.item === 'revuelto' ? Math.max(0, player.itemTimer) : null, // mecha del revuelto (s)
    powerCharge: player.charge,
    powerReady: player.charge >= 1,
    phase,
    launchMeter: player.launched ? 0 : launch.meter,
    launchLocked: !player.launched && launch.locked,
    launchHolding: !player.launched && launch.holding,
    launched: player.launched,
    reward: (PLACE_REWARDS[player.position - 1] ?? 0) + player.coins, // provisional
    speedKmh: Math.round(player.kart.speed * 3.6),
    progress: track.loop ? Math.max(0, progressOf(player)) / LAPS : player.kart.t,
    // vueltas (en pistas abiertas laps = 1)
    lap: Math.min(LAPS, player.lap),
    laps: LAPS,
    lapTime: phase === 'countdown' ? 0 : (player.kart.finished ? player.lastLap ?? 0 : raceTime - player.lapStart),
    lastLap: player.lastLap,
    bestLap: player.bestLap,
    rescuing: !!player.kart.rescue?.active,
  });

  api.dispose = () => {
    sync?.dispose();
    audio.setEngine(null);
    launch.dispose();
    items.dispose();
    powers.dispose();
    fx.dispose();
    bubbles.dispose();
    models.dispose();
    particles.dispose();
    env.dispose?.();
    track.dispose();
  };

  game.events.emit(EVENTS.RACE_START, { trackId, characterId });
  return api;
}
