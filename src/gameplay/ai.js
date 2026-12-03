// IA de los rivales (y autopiloto del jugador). Cada piloto tiene un "cerebro" (aiBrain.js) con
// personalidad y habilidad: elige su trazada por curva, se equivoca a veces, adelanta por el lado
// libre, defiende su línea y usa objetos y poderes con intención. El volante se calcula con
// persecución pura + amortiguación con la velocidad angular, para tolerar la inercia de las físicas v2.
import * as THREE from 'three';
import { dT } from './standings.js';
import { TURN_RATE, TURN_FULL_SPEED, TURN_SPEED_FALLOFF } from '../physics/constants.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const rnd = (a, b) => a + Math.random() * (b - a);
const mk = () => ({ position: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3() });
const sNear = mk(), sTgt = mk(), sMid = mk(), sFar = mk(), sEnd = mk(), sScan = mk(), sSc = mk();
const scQ = {}; // consulta de atajo (se reutiliza)

const YAW_DAMP = 0.35;    // corrección por error de velocidad angular (compensa el retraso del volante)
const EDGE_MARGIN = 2.0;  // m al borde con pared
const OPEN_MARGIN = 3.6;  // m extra en bordes sin pared (más con personalidad cautelosa)

/** Giro máximo en rad/s a velocidad v (misma curva que src/physics/kart.js). */
function turnRate(v) {
  v = Math.abs(v);
  return (TURN_RATE * Math.min(1, v / TURN_FULL_SPEED)) / (1 + v / TURN_SPEED_FALLOFF);
}

export function createAI(ctx) {
  const { track, racers, items, powers } = ctx;
  const L = track.length;
  const boxes = track.itemBoxes;
  const dist = (a, b) => dT(a.kart.t, b.kart.t) * L; // + = b va adelante de a (da la vuelta en circuito)
  const _tmp = new THREE.Vector3();
  const _d = new THREE.Vector3();
  const near = { ahead: Infinity, behind: Infinity, rA: null, rB: null };

  function nearestRivals(r) {
    near.ahead = near.behind = Infinity;
    near.rA = near.rB = null;
    for (const o of racers) {
      if (o === r || o.kart.finished) continue;
      const d = dist(r, o);
      if (d >= 0 && d < near.ahead) { near.ahead = d; near.rA = o; }
      else if (d < 0 && -d < near.behind) { near.behind = -d; near.rB = o; }
    }
    return near;
  }

  /** Volante hacia un punto: persecución pura con la física de giro del kart. + = derecha. */
  function steerTo(k, target, damp = true) {
    const fx = k.forward.x, fz = k.forward.z;
    const dx = target.x - k.position.x, dz = target.z - k.position.z;
    const tf = dx * fx + dz * fz;
    const tr = -dx * fz + dz * fx;
    const alpha = Math.atan2(tr, tf);
    const v = Math.max(0, k.speed);
    const turn = turnRate(v) * (k.stats.handling ?? 1);
    if (v < 4 || turn < 0.05) return clamp(alpha * 2.2, -1, 1);
    const ld = Math.max(4, Math.hypot(tr, tf));
    const want = (2 * Math.sin(alpha) * v) / ld;   // velocidad angular deseada (rad/s, + = derecha)
    let q = want / turn;                            // fracción del giro máximo
    if (damp && k.yawRate != null && k.grounded && !k.drifting) q += YAW_DAMP * (want + k.yawRate) / turn;
    if (k.drifting && k.driftDir) {
      // en derrape el giro es driftDir·(0.72 + 0.45·steer·driftDir) del máximo
      const dd = k.driftDir;
      return clamp(dd * (q * dd - 0.72) / 0.45, -1, 1);
    }
    return clamp(q, -1, 1);
  }

  /** Controles de un corredor ya terminado: sigue recto más allá de la meta. */
  function finishControls(r, out) {
    const k = r.kart;
    if (track.loop) {
      // circuito: sigue la pista despacio por el centro
      track.sample(k.t + 25 / L, sEnd);
      _tmp.copy(sEnd.position).addScaledVector(sEnd.right, clamp(k.lateral, -4, 4) * 0.5);
    } else {
      track.sample(1, sEnd);
      const beyond = _d.subVectors(k.position, sEnd.position).dot(sEnd.tangent);
      _tmp.copy(sEnd.position).addScaledVector(sEnd.tangent, beyond + 25);
      _tmp.addScaledVector(sEnd.right, clamp(k.lateral, -6, 6) * 0.5);
    }
    out.steer = steerTo(k, _tmp);
    out.drift = out.trick = out.useItem = out.usePower = out.launchHold = false;
  }

  /** ¿Hay borde sin pared a la izquierda/derecha en los próximos `ahead` m? */
  function openAhead(t, ahead, res) {
    res.l = res.r = false;
    for (let m = 0; m <= ahead; m += 12) {
      track.sample(t + m / L, sScan);
      if (sScan.openLeft) res.l = true;
      if (sScan.openRight) res.r = true;
    }
    return res;
  }
  const open = { l: false, r: false };

  /** Elige un error humano. Nunca hacia un borde sin pared. */
  function startMistake(ai, curv, k) {
    const out = curv > 0 ? -1 : 1; // lado de afuera de la curva (+ = derecha)
    const outerOpen = out > 0 ? open.r : open.l;
    const innerOpen = out > 0 ? open.l : open.r;
    const roll = Math.random();
    let kind;
    if (Math.abs(curv) > 0.1 && roll < 0.4 && !outerOpen) kind = 'ancho';
    else if (Math.abs(curv) > 0.1 && roll < 0.55 && !innerOpen) kind = 'corto';
    else if (roll < 0.75 && k.drifting) kind = 'derrape';
    else if (!open.l && !open.r) kind = 'dormido';
    else return;
    ai.mistake = { kind, time: kind === 'dormido' ? rnd(0.35, 0.8) : rnd(0.7, 1.4), side: out, steer: 0 };
    ai.mistakeCool = rnd(4, 10);
  }

  /** Línea de carrera: trazada por curva + carril propio que deriva. Devuelve el desplazamiento lateral. */
  function racingLine(ai, curvMid, curvFar, hw, raceTime) {
    const cSign = Math.abs(curvFar) > 0.12 ? Math.sign(curvFar) : 0;
    if (cSign !== 0 && cSign !== ai.cornerSign) {
      // curva nueva: cada piloto decide cómo tomarla (los hábiles van más por dentro y con vértice tardío)
      const s = ai.skill;
      ai.lineInside = clamp(rnd(0.15, 0.6) + s * rnd(0.1, 0.45), -0.2, 1);
      ai.lineLate = Math.random() < 0.3 + 0.5 * s ? rnd(0.3, 0.8) : rnd(0, 0.3);
      ai.cornerDrift = Math.random() < 0.25 + 0.55 * ai.p.drift * (0.4 + 0.6 * s);
    }
    ai.cornerSign = cSign;
    const c = curvMid * ai.lineLate + curvFar * (1 - ai.lineLate);
    const inside = clamp(c * 2.4, -1, 1) * hw * 0.55 * ai.lineInside;
    const straight = 1 - Math.min(1, Math.abs(c) * 6);
    const lane = (ai.laneHome * 0.45 + ai.laneAmp * Math.sin(raceTime * ai.laneFreq * 6.283 + ai.lanePhase)) * hw * (0.4 + 0.6 * straight);
    return inside + lane;
  }

  /** Rellena `out` (Controls) para el corredor. */
  /**
   * Atajos ocultos: decide una vez por vuelta si toma cada atajo (según ai.shortcutSkill) y, si va a tomarlo
   * o ya va dentro, devuelve hacia qué punto del atajo apuntar ({ id, d } en metros); si no, null.
   */
  const shortcuts = track.shortcuts ?? [];
  const _aim = { id: -1, d: 0 };
  function shortcutAim(r, look) {
    const k = r.kart, ai = r.ai;
    if (k.shortcut >= 0) { _aim.id = k.shortcut; _aim.d = k.shortcutD + look; return _aim; }
    for (let n = 0; n < shortcuts.length; n++) {
      const p = shortcuts[n];
      const d = dT(k.t, p.t0) * L; // + = la entrada está adelante
      if (d > 80 || d < -45) continue;
      if (ai.scLap[n] !== k.lap && d > 0) {
        ai.scLap[n] = k.lap;
        ai.scTake[n] = Math.random() < (ai.shortcutSkill ?? 0);
      }
      if (!ai.scTake[n]) continue;
      // ya pasó el punto de entrada pero sigue sobre la pista: posición real dentro del atajo
      const q = d <= 0 ? track.shortcutAt(k.position, n, -1, scQ) : null;
      const d0 = q && q.id === n ? q.d : -d;
      if (d0 > p.curtainK * p.ds + 10) continue; // se pasó de la entrada sin entrar
      _aim.id = n; _aim.d = Math.max(0, d0) + look;
      return _aim;
    }
    return null;
  }

  function control(r, h, raceTime, out) {
    const k = r.kart;
    const ai = r.ai;
    if (k.finished) { finishControls(r, out); return; }
    out.launchHold = false;
    out.pause = false;
    const p = ai.p;
    const v = k.speed;
    const look = 9 + 0.5 * v;
    track.sample(k.t, sNear);
    track.sample(k.t + look / L, sTgt);
    track.sample(k.t + (18 + 0.55 * v) / L, sMid);
    track.sample(k.t + (38 + 0.8 * v) / L, sFar);
    // + = curva a la derecha (algunas muestras justo en la costura de la vuelta pueden venir sin tangente)
    let curvMid = sMid.tangent.dot(sNear.right), curvFar = sFar.tangent.dot(sNear.right);
    if (!Number.isFinite(curvMid)) curvMid = 0;
    if (!Number.isFinite(curvFar)) curvFar = curvMid;
    const curv = Math.abs(curvMid) > Math.abs(curvFar) ? curvMid : curvFar;
    const ac = Math.abs(curv);
    const hw = sTgt.halfWidth;
    openAhead(k.t, look + 30, open);
    const { ahead, behind, rA, rB } = nearestRivals(r);

    // --- errores humanos ---
    ai.mistakeCool -= h;
    if (ai.mistake) {
      ai.mistake.time -= h;
      if (ai.mistake.time <= 0) ai.mistake = null;
    } else if (ai.mistakeCool <= 0 && k.grounded && v > 12 && Math.random() < ai.mistakeRate * h) {
      startMistake(ai, curv, k);
    }
    const mk = ai.mistake;

    // --- a dónde ir: línea de carrera y luego, por prioridad, cajas/monedas/pads, adelantar, peligros ---
    let off = racingLine(ai, curvMid, curvFar, hw, raceTime);
    const reach = hw * 0.75;
    if (!r.item && p.boxes > 0.3) {
      let best = 1e9, bl = 0;
      for (let i = 0; i < boxes.length; i++) {
        if (!boxes[i].active) continue;
        const d = dT(k.t, items.boxT[i]) * L;
        if (d < 4 || d > 55) continue;
        const dl = Math.abs(items.boxLat[i] - off);
        if (dl > reach * p.boxes + 1.5) continue;
        const sc = d * 0.15 + dl;
        if (sc < best) { best = sc; bl = items.boxLat[i]; }
      }
      if (best < 1e9) off = bl;
    } else if (p.coins > 0.35) {
      const co = items.coinOrder;
      let bs = 1e9, bl = 0;
      for (let q = items.coinFrom(k.t + 5 / L); q < co.length; q++) {
        const i = co[q];
        const d = dT(k.t, items.coinT[i]) * L;
        if (d > 45 || d < 0) break;
        if (!items.coins[i].collected && items.coinGround[i]) {
          const dl = Math.abs(items.coinLat[i] - off);
          if (dl > reach * p.coins) continue;
          const sc = d * 0.12 + dl;
          if (sc < bs) { bs = sc; bl = items.coinLat[i]; }
        }
      }
      if (bs < 1e9) off = off * 0.3 + bl * 0.7;
    }
    if (p.pads > 0.35) {
      let bd = 1e9;
      for (let i = 0; i < items.padT.length; i++) {
        const d = dT(k.t, items.padT[i]) * L;
        if (d < 4 || d > 45 || d > bd || Math.abs(items.padLat[i] - off) > reach * p.pads + 1) continue;
        bd = d;
        off = items.padLat[i];
      }
    }

    // adelantar: si alguien va delante, cerca y en la misma línea, buscar el lado libre
    if (ai.passTarget && (ai.passTime -= h) <= 0) ai.passTarget = null;
    if (rA && ahead < 22 && Math.abs(rA.kart.lateral - off) < 2.8 && !rA.kart.finished) {
      if (ai.passTarget !== rA) {
        const lo = -(hw - EDGE_MARGIN - (open.l ? OPEN_MARGIN : 0)), hi = hw - EDGE_MARGIN - (open.r ? OPEN_MARGIN : 0);
        const roomL = rA.kart.lateral - lo, roomR = hi - rA.kart.lateral;
        let side = roomR > roomL ? 1 : -1;
        // los agresivos se meten por dentro de la curva si cabe
        if (p.aggro > 0.6 && ac > 0.1 && (curv > 0 ? roomR : roomL) > 3.2) side = curv > 0 ? 1 : -1;
        ai.passTarget = rA;
        ai.passSide = side;
        ai.passTime = 2.5 + Math.random();
      }
    }
    if (ai.passTarget && dist(r, ai.passTarget) > -3) off = ai.passTarget.kart.lateral + ai.passSide * 3.4;
    else if (ai.passTarget) ai.passTarget = null;
    // defender: en recta, cerrarle la puerta al que viene detrás (solo pilotos con malicia)
    else if (rB && behind > 3 && behind < 14 && ac < 0.1 && p.aggro * ai.smarts > 0.35) {
      off += clamp(rB.kart.lateral - off, -1.6, 1.6) * 0.5;
    }

    // peligros: miel y karts girando por delante
    for (const tr of items.traps) {
      const d = dT(k.t, tr.t) * L;
      if (d < 0 || d > 30 || (tr.owner === r && tr.grace > 0)) continue;
      if (Math.abs(tr.lat - off) < 3.4 && Math.random() < 0.5 + 0.5 * ai.skill) off = tr.lat + (off >= tr.lat ? 3.9 : -3.9);
    }
    if (rA && ahead < 25 && rA.kart.spinTimer > 0 && Math.abs(rA.kart.lateral - off) < 2.6) off = rA.kart.lateral + (off >= rA.kart.lateral ? 3 : -3);

    // error: abrirse o cerrarse de más en la curva
    if (mk && mk.kind === 'ancho') off = mk.side * hw * 0.75;
    else if (mk && mk.kind === 'corto') off = -mk.side * hw * 0.95;

    // límites: más margen en bordes sin pared, y más aún para los cautelosos
    const openM = OPEN_MARGIN + p.caution * 1.2 + Math.max(0, v - 30) * 0.12; // más rápido = más margen
    const mL = EDGE_MARGIN + (open.l ? openM : 0), mR = EDGE_MARGIN + (open.r ? openM : 0);
    off = clamp(off, -(hw - mL), hw - mR);
    if (hw - mL < -(hw - mR)) off = 0;

    // reacción: el objetivo lateral se mueve suave (los menos hábiles reaccionan tarde)
    if (!Number.isFinite(off)) off = 0;
    ai.offS += (off - ai.offS) * Math.min(1, h * ai.react);
    if (!Number.isFinite(ai.offS)) ai.offS = 0;
    _tmp.copy(sTgt.position).addScaledVector(sTgt.right, ai.offS);

    // atajo oculto: apunta al camino del atajo (al centro en los puentes, con un poco de carril en tierra)
    const aim = shortcuts.length ? shortcutAim(r, look) : null;
    const onMain = k.shortcut < 0;
    let scEdgeL = false, scEdgeR = false;
    if (aim) {
      track.shortcutSample(aim.id, aim.d, sSc);
      _tmp.copy(sSc.position).addScaledVector(sSc.right, sSc.open ? 0 : clamp(ai.offS, -1, 1));
      if (!onMain) {
        const q = track.shortcutAt(k.position, k.shortcut, k.shortcutD, scQ);
        if (q && q.open) {
          const lv = k.velocity.x * q.rx + k.velocity.z * q.rz, lp = q.lateral + lv * 0.6;
          scEdgeL = lp < -(q.halfWidth - 1.4); scEdgeR = lp > q.halfWidth - 1.4;
        }
      }
    }

    let steer = steerTo(k, _tmp);
    // temblor de manos (poco y lento; nada en el aire)
    steer += ai.wobAmp * Math.sin(raceTime * 2.3 + ai.wobPhase) * Math.sin(raceTime * 0.7 + ai.wobPhase * 1.7);
    if (mk && mk.kind === 'dormido') steer = mk.steer = mk.steer || steer * 0.4;
    if (!k.grounded) steer *= 0.35;

    // seguridad: si va hacia un borde sin pared, corregir ya (predice 0.5 s)
    const latV = k.velocity.dot(sNear.right);
    const latP = k.lateral + latV * 0.6;
    const edgeL = (onMain && sNear.openLeft && latP < -(sNear.halfWidth - 2.6)) || scEdgeL;
    const edgeR = (onMain && sNear.openRight && latP > sNear.halfWidth - 2.6) || scEdgeR;
    if (k.grounded && edgeL) { steer = Math.max(steer, 0.6); ai.mistake = null; }
    if (k.grounded && edgeR) { steer = Math.min(steer, -0.6); ai.mistake = null; }
    out.steer = clamp(steer, -1, 1);

    // --- derrape: según la curva, la personalidad y la habilidad ---
    const outerOpenNow = curv > 0 ? open.l : open.r;
    if (aim) {
      // dentro del atajo (o entrando) solo derrapa en sus propias curvas y nunca en los puentes
      ai.driftHold = !sSc.open && k.grounded && v > 14 && Math.abs(out.steer) > (k.drifting ? 0.4 : 0.6);
    } else if (k.drifting) {
      ai.driftTime += h;
      const want = ac > 0.07 || Math.abs(out.steer) > 0.3;
      // soltar en nivel 2 si la curva se acaba; los menos hábiles sueltan antes de tiempo
      const enough = ai.driftTime > ai.driftQuit && (k.driftLevel >= 2 || ac < 0.1);
      ai.driftHold = want && !enough && !(mk && mk.kind === 'derrape');
    } else {
      ai.driftTime = 0;
      ai.driftQuit = ai.skill > 0.6 ? rnd(1.5, 2.6) : rnd(0.5, 1.8);
      const safe = !outerOpenNow || (ai.skill > 0.75 && Math.abs(k.lateral) < hw * 0.35);
      ai.driftHold = ai.cornerDrift && safe && ac > 0.16 && v > 14 && k.grounded && Math.abs(out.steer) > 0.32 && Math.sign(out.steer) === Math.sign(curv);
    }
    if (edgeL || edgeR) ai.driftHold = false;
    out.drift = ai.driftHold;

    // --- trucos: los hábiles casi siempre y a tiempo; los demás a veces y tarde ---
    if (k.lastTakeoff.n !== ai.takeoffN) {
      ai.takeoffN = k.lastTakeoff.n;
      ai.willTrick = Math.random() < 0.35 + 0.6 * ai.skill;
      ai.trickDelay = 0.12 + rnd(0, 0.35) * (1 - ai.skill);
      ai.trickDone = false;
    }
    out.trick = false;
    if (!k.grounded && ai.willTrick && !ai.trickDone && !k.doingTrick && k.airTime > ai.trickDelay && k.velocity.y > 3 * ai.skill) {
      out.trick = true;
      ai.trickDone = true;
    }

    // --- objeto ---
    out.useItem = false;
    if (r.item !== ai.lastItem) {
      ai.lastItem = r.item;
      ai.itemAge = 0;
      ai.itemDecided = false;
      ai.itemWait = r.item === 'revuelto' ? rnd(0.3, 1.2) : rnd(0.3, 0.9) + (1 - ai.smarts) * rnd(0, 2.5) + p.hoard * rnd(0, 1.5);
    }
    if (r.item) {
      ai.itemAge += h;
      if (ai.itemAge > ai.itemWait) out.useItem = shouldUseItem(r, ac);
    }

    // --- poder ---
    out.usePower = false;
    if (r.charge >= 1) {
      if (!ai.wasReady) {
        ai.wasReady = true;
        ai.powerAge = 0;
        ai.powerWait = rnd(0.3, 1.2) + (1 - ai.smarts) * rnd(0, 3);
        ai.powerSloppy = Math.random() > 0.35 + 0.65 * ai.smarts; // lo usa sin esperar el momento
      }
      ai.powerAge += h;
      if (ai.powerAge > ai.powerWait) out.usePower = ai.powerSloppy ? powerOk(r, ac, true) : powerOk(r, ac, ai.powerAge > 6 + 6 * ai.smarts);
    } else ai.wasReady = false;

    // atasco: si casi no avanza, reaparece
    if (!k.frozen && k.respawnTimer <= 0 && k.spinTimer <= 0 && !k.rescue?.active && v < 4) {
      ai.stuck += h;
      if (ai.stuck > 2.5) { ai.stuck = 0; k.respawn(track); }
    } else ai.stuck = 0;
  }

  /** Cuántas monedas en el suelo hay en los próximos m. */
  function coinsAhead(k, m) {
    let n = 0;
    const co = items.coinOrder;
    for (let q = items.coinFrom(k.t); q < co.length; q++) {
      const i = co[q];
      const d = dT(k.t, items.coinT[i]) * L;
      if (d > m || d < 0) break;
      if (!items.coins[i].collected) n++;
    }
    return n;
  }

  /**
   * ¿Usar el objeto ahora? (hook: aquí se ajusta la lógica de cada objeto).
   * @param {object} r corredor  @param {number} ac |curvatura| próxima
   */
  function shouldUseItem(r, ac = 0) {
    const k = r.kart, ai = r.ai, p = ai.p;
    const { ahead, behind, rA, rB } = near;
    const forced = ai.itemAge > 5 + 9 * p.hoard * ai.smarts;
    const sloppy = Math.random() < (1 - ai.smarts) * 0.02; // a veces lo tira sin pensar
    switch (r.item) {
      case 'revuelto': {
        // 2 s para decidir: atrás lo usa, 3.º a veces, adelante nunca
        if (!ai.itemDecided) {
          ai.itemDecided = true;
          const back = r.position > Math.ceil(racers.length / 2);
          ai.itemGo = back || (r.position === 3 && Math.random() < 0.5);
        }
        return ai.itemGo; // si decidió usarlo, insiste hasta que salga (p. ej. tras un rescate)
      }
      case 'cohete': {
        if (!k.grounded) return false;
        const safe = ac < 0.12 && !(open.l || open.r) || ac < 0.05;
        if (!safe && !forced) return false;
        // los listos lo guardan si van primeros y nadie aprieta; si no, lo usan para pasar
        if (r.position === 1 && p.hoard * ai.smarts > 0.4 && behind > 15 && !forced) return false;
        return sloppy || forced || ahead < 45 || r.position > 1 || ai.smarts < 0.5;
      }
      case 'bolaNieve':
        if (sloppy || forced) return true;
        if (!rA) return false;
        return ahead < 20 + 40 * (1 - ai.smarts * p.hoard * 0.6) && (ai.smarts < 0.5 || Math.abs(rA.kart.lateral - k.lateral) < 5);
      case 'miel':
        if (forced && r.position !== 1) return true;
        if (!rB) return forced;
        // en la línea del que viene detrás
        return behind < 25 && (ai.smarts < 0.5 || Math.abs(rB.kart.lateral - k.lateral) < 3.2);
      case 'iman':
        return sloppy || forced || coinsAhead(k, 70) >= 3 || ai.smarts < 0.4;
      default:
        return true;
    }
  }

  /** ¿Es buen momento para el poder? (con `any`, solo se exigen las condiciones de seguridad). */
  function powerOk(r, ac, any) {
    const k = r.kart;
    const { ahead, behind } = near;
    switch (powers.powerOf(r)) {
      case 'sismo': return any || ahead < 14 || behind < 14;
      case 'embestida': return any || ahead < 10 || behind < 10;
      case 'humo': return any || behind < 14;
      case 'brinco': return (ahead < 70 || any) && k.grounded && ac < 0.15 && (track.loop || k.t < 0.88) && sNear.ceilingHeight == null && sNear.hasGround && !(open.l || open.r);
      case 'turbo': case 'zanahoria': return k.grounded && ac < (any ? 0.25 : 0.12) && (!(open.l || open.r) || ac < 0.05);
      case 'ventisca': return any || ahead < 50;
      case 'rayo': return any || ahead < 120;
      case 'garra': return any || (!r.item && ahead < 40);
      case 'caparazon': return any || ahead < 12 || behind < 12;
      case 'cabezazo': return any || ahead < 26;
      default: return true; // burbuja, alcancía
    }
  }

  return { control, shouldUseItem };
}
