// IA: persecución con lookahead, línea interior, búsqueda de cajas/pads, derrape, trucos,
// uso de objetos y poderes. Sirve también para el autopiloto del jugador.
import * as THREE from 'three';
import { dT } from './standings.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mk = () => ({ position: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3() });
const sNear = mk(), sFar = mk(), sTgt = mk(), sEnd = mk(), sSc = mk();
const scQ = {};

export function createAI(ctx) {
  const { track, racers, items, powers } = ctx;
  const L = track.length;
  const boxes = track.itemBoxes;
  const dist = (a, b) => dT(a.kart.t, b.kart.t) * L; // + = b va adelante de a (da la vuelta en circuito)

  function nearestRivals(r) {
    let ahead = Infinity, behind = Infinity;
    for (const o of racers) {
      if (o === r || o.kart.finished) continue;
      const d = dist(r, o);
      if (d >= 0 && d < ahead) ahead = d;
      else if (d < 0 && -d < behind) behind = -d;
    }
    return { ahead, behind };
  }

  /** Controles de un corredor ya terminado: sigue recto más allá de la meta. */
  function finishControls(r, out) {
    const k = r.kart;
    if (track.loop) {
      // circuito: sigue la pista despacio por el centro
      track.sample(k.t + 25 / L, sEnd);
      _tmp.copy(sEnd.position).addScaledVector(sEnd.right, clamp(k.lateral, -4, 4) * 0.5);
      out.steer = steerTo(k, _tmp, 2.2);
      out.drift = out.trick = out.useItem = out.usePower = out.launchHold = false;
      return;
    }
    track.sample(1, sEnd);
    const beyond = _dot(k.position, sEnd);
    _tmp.copy(sEnd.position).addScaledVector(sEnd.tangent, beyond + 25);
    _tmp.addScaledVector(sEnd.right, clamp(k.lateral, -6, 6) * 0.5);
    out.steer = steerTo(k, _tmp, 2.2);
    out.drift = out.trick = out.useItem = out.usePower = out.launchHold = false;
  }
  const _tmp = new THREE.Vector3();
  const _d = new THREE.Vector3();
  function _dot(p, s) { return _d.subVectors(p, s.position).dot(s.tangent); }

  function steerTo(k, target, gain) {
    const fx = k.forward.x, fz = k.forward.z;
    const dx = target.x - k.position.x, dz = target.z - k.position.z;
    const tf = dx * fx + dz * fz;
    const tr = -dx * fz + dz * fx;
    return clamp(Math.atan2(tr, tf) * gain, -1, 1);
  }

  /**
   * Atajos ocultos: decide una vez por vuelta si toma cada atajo (según ai.shortcutSkill) y, si va a tomarlo
   * o ya va dentro, devuelve la distancia (m) dentro del atajo hacia la que apuntar; si no, null.
   */
  const shortcuts = track.shortcuts ?? [];
  function shortcutAim(r, look) {
    const k = r.kart, ai = r.ai;
    if (k.shortcut >= 0) return { id: k.shortcut, d: k.shortcutD + look };
    for (let n = 0; n < shortcuts.length; n++) {
      const p = shortcuts[n];
      const dist = dT(k.t, p.t0) * L; // + = la entrada está adelante
      if (dist > 80 || dist < -45) continue;
      if (ai.scLap[n] !== k.lap && dist > 0) {
        ai.scLap[n] = k.lap;
        ai.scTake[n] = Math.random() < (ai.shortcutSkill ?? 0);
      }
      if (!ai.scTake[n]) continue;
      // ya pasó el punto de entrada pero sigue sobre la pista: posición real dentro del atajo
      const q = dist <= 0 ? track.shortcutAt(k.position, n, -1, scQ) : null;
      const d0 = q && q.id === n ? q.d : -dist;
      if (d0 > p.curtainK * p.ds + 10) continue; // se pasó de la entrada sin entrar
      return { id: n, d: Math.max(0, d0) + look };
    }
    return null;
  }

  /** Rellena `out` (Controls) para el corredor. */
  function control(r, h, raceTime, out) {
    const k = r.kart;
    const ai = r.ai;
    if (k.finished) { finishControls(r, out); return; }
    out.launchHold = false;
    out.pause = false;
    const v = k.speed;
    const look = 10 + 0.55 * v;
    track.sample(k.t, sNear);
    // sample() recorta t en pistas abiertas y da la vuelta en circuitos
    track.sample(k.t + look / L, sTgt);
    track.sample(k.t + 40 / L, sFar);
    const curv = sFar.tangent.dot(sNear.right); // + = curva a la derecha
    const hw = sTgt.halfWidth;

    // línea: interior de la curva + ruido + carril propio
    let off = clamp(curv * 2.2, -1, 1) * hw * 0.5 + Math.sin(raceTime * 0.6 + ai.seed) * hw * 0.15 + ai.lane * hw * 0.12;

    // cajas (si no tiene objeto) y pads cercanos
    let boxPicked = false;
    if (!r.item) {
      let best = 1e9, bl = 0;
      for (let i = 0; i < boxes.length; i++) {
        if (!boxes[i].active) continue;
        const d = dT(k.t, items.boxT[i]) * L;
        if (d < 4 || d > 55) continue;
        const sc = d * 0.15 + Math.abs(items.boxLat[i] - k.lateral);
        if (sc < best) { best = sc; bl = items.boxLat[i]; }
      }
      if (best < 1e9) { off = bl; boxPicked = true; }
    }
    // monedas: la fila más cercana por delante, si no hay caja que buscar
    if (!boxPicked && ai.coinLove > 0.25) {
      const co = items.coinOrder;
      let bs = 1e9, bl = 0;
      for (let q = items.coinFrom(k.t + 5 / L); q < co.length; q++) {
        const i = co[q];
        const d = dT(k.t, items.coinT[i]) * L;
        if (d > 48) break;
        if (!items.coins[i].collected && items.coinGround[i]) {
          const sc = d * 0.12 + Math.abs(items.coinLat[i] - k.lateral);
          if (sc < bs) { bs = sc; bl = items.coinLat[i]; }
        }
      }
      if (bs < 1e9) off = bl;
    }
    if (r.item && ai.padLove > 0.4) {
      let bd = 1e9;
      for (let i = 0; i < items.padT.length; i++) {
        const d = dT(k.t, items.padT[i]) * L;
        if (d < 4 || d > 40 || d > bd) continue;
        bd = d;
        off = items.padLat[i];
      }
    }
    // evitar miel
    for (const tr of items.traps) {
      const d = dT(k.t, tr.t) * L;
      if (d < 0 || d > 28 || (tr.owner === r && tr.grace > 0)) continue;
      if (Math.abs(tr.lat - off) < 3.4) off = tr.lat + (off >= tr.lat ? 3.9 : -3.9);
    }
    // bordes sin pared: más margen para no caerse
    const mL = sTgt.openLeft || sNear.openLeft ? 4.2 : 2.2, mR = sTgt.openRight || sNear.openRight ? 4.2 : 2.2;
    off = clamp(off, -(hw - mL), hw - mR);
    if (hw - mL < -(hw - mR)) off = 0;
    _tmp.copy(sTgt.position).addScaledVector(sTgt.right, off);

    // atajo oculto: apunta al centro del atajo (con un poco de carril propio en tierra)
    const aim = shortcuts.length ? shortcutAim(r, look) : null;
    let scEdgeL = false, scEdgeR = false;
    if (aim) {
      track.shortcutSample(aim.id, aim.d, sSc);
      _tmp.copy(sSc.position).addScaledVector(sSc.right, sSc.open ? 0 : ai.lane * 0.8);
      if (k.shortcut >= 0) {
        const q = track.shortcutAt(k.position, k.shortcut, k.shortcutD, scQ);
        if (q && q.open) { scEdgeL = q.lateral < -(q.halfWidth - 1.6); scEdgeR = q.lateral > q.halfWidth - 1.6; }
      }
    }

    let steer = steerTo(k, _tmp, 2.2);
    if (!k.grounded) steer *= 0.35;
    // cerca de un borde sin pared: volver al centro y no derrapar (el derrape desliza hacia afuera)
    const onMain = k.shortcut < 0;
    const edgeL = (onMain && sNear.openLeft && k.lateral < -(sNear.halfWidth - 2.8)) || scEdgeL;
    const edgeR = (onMain && sNear.openRight && k.lateral > sNear.halfWidth - 2.8) || scEdgeR;
    if (edgeL && k.grounded) steer = Math.max(steer, 0.55);
    if (edgeR && k.grounded) steer = Math.min(steer, -0.55);
    out.steer = steer;

    // derrape
    const ac = Math.abs(curv);
    if (aim) ai.driftHold = k.drifting ? Math.abs(steer) > 0.4 : Math.abs(steer) > 0.6 && v > 14 && k.grounded; // el atajo tiene sus propias curvas
    else if (k.drifting) ai.driftHold = ac > 0.08 || Math.abs(steer) > 0.35;
    else ai.driftHold = ac > 0.18 && v > 14 && k.grounded && Math.abs(steer) > 0.32;
    if (edgeL || edgeR) ai.driftHold = false;
    out.drift = ai.driftHold;

    // trucos
    if (k.lastTakeoff.n !== ai.takeoffN) {
      ai.takeoffN = k.lastTakeoff.n;
      ai.willTrick = Math.random() < 0.7;
      ai.trickDone = false;
    }
    out.trick = false;
    if (!k.grounded && ai.willTrick && !ai.trickDone && !k.doingTrick && k.airTime > 0.15 && k.velocity.y > 3) {
      out.trick = true;
      ai.trickDone = true;
    }

    // objeto
    out.useItem = false;
    if (r.item !== ai.lastItem) { ai.lastItem = r.item; ai.itemAge = 0; ai.itemWait = 0.8 + Math.random() * 2.5; }
    const { ahead, behind } = nearestRivals(r);
    if (r.item) {
      ai.itemAge += h;
      if (ai.itemAge > ai.itemWait && k.grounded) {
        const forced = ai.itemAge > 7;
        if (r.item === 'bolaNieve') out.useItem = ahead < 70 || forced;
        else if (r.item === 'miel') out.useItem = behind < 45 || forced;
        else out.useItem = true;
      }
    }

    // poder
    out.usePower = false;
    if (r.charge >= 1) {
      if (!ai.wasReady) { ai.wasReady = true; ai.powerAge = 0; ai.powerWait = 0.5 + Math.random() * 3.5; }
      ai.powerAge += h;
      if (ai.powerAge > ai.powerWait) {
        const forced = ai.powerAge > 9;
        switch (powers.powerOf(r)) {
          case 'sismo': out.usePower = ahead < 14 || behind < 14 || forced; break;
          case 'embestida': out.usePower = ahead < 10 || behind < 10 || forced; break;
          case 'humo': out.usePower = behind < 14 || forced; break;
          case 'brinco': out.usePower = (ahead < 70 || ai.powerAge > 9) && k.grounded && ac < 0.15 && (track.loop || k.t < 0.88) && sNear.ceilingHeight == null && sNear.hasGround; break;
          case 'turbo': case 'zanahoria': out.usePower = k.grounded && ac < 0.25; break;
          case 'ventisca': out.usePower = ahead < 50 || forced; break;
          case 'rayo': out.usePower = ahead < 120 || forced; break;
          case 'garra': out.usePower = (!r.item && ahead < 40) || forced; break;
          case 'caparazon': out.usePower = ahead < 12 || behind < 12 || forced; break;
          default: out.usePower = true; // burbuja
        }
      }
    } else ai.wasReady = false;

    // atasco: si casi no avanza, reaparece
    if (!k.frozen && k.respawnTimer <= 0 && k.spinTimer <= 0 && v < 4) {
      ai.stuck += h;
      if (ai.stuck > 2.5) { ai.stuck = 0; k.respawn(track); }
    } else ai.stuck = 0;
  }

  return { control };
}
