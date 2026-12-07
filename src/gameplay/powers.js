// Los poderes de personaje y su carga.
import * as THREE from 'three';
import { EVENTS } from '../core/contracts.js';
import { CHARACTERS, POWER_CHARGE_TIME } from '../core/data.js';
import { dT } from './standings.js';
import { RACE_EVENTS } from './events.js';

const SISMO_R = 22, SMOKE_R = 6, SMOKE_LIFE = 4;
const VENTISCA_AHEAD = 60, RAYO_AHEAD = 150, GARRA_AHEAD = 45, CABEZAZO_AHEAD = 30;
const CARROT_GAP = 0.6; // s entre los turbos de Zanahorias
const _p = new THREE.Vector3();

export function createPowers(ctx) {
  const { game, track, particles, racers } = ctx;
  const smokes = [];
  const self = { smokes };

  self.powerOf = (r) => CHARACTERS.find((c) => c.id === r.kart.characterId)?.power;

  /** Carga por tiempo. */
  self.charge = (r, h) => {
    if (r.kart.frozen || r.kart.finished) return;
    r.charge = Math.min(1, r.charge + h / POWER_CHARGE_TIME);
  };

  // En línea cada equipo simula solo sus karts. Quien usa el poder elige los objetivos entre todos
  // (también los remotos) y manda la acción; cada equipo aplica el efecto a sus propios karts y
  // muestra los efectos visuales de todos.
  const L = () => track.length;
  const vec = (a) => (Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) ? new THREE.Vector3(a[0], a[1], a[2]) : null);
  const arr = (v) => [Math.round(v.x * 100) / 100, Math.round(v.y * 100) / 100, Math.round(v.z * 100) / 100];
  const near = (v) => v.distanceToSquared(game.camera.position) > 12 * 12;

  function spin(o, by, dur, scale = 1) {
    particles.emit('hit', o.kart.position, { scale });
    if (o.remote) return; // lo aplica su equipo
    if (o.kart.spinOut(dur)) game.events.emit(EVENTS.HIT, { kartId: o.id, by: by.id });
    if (o.isPlayer) ctx.cam.shake(0.5);
  }

  function sismo(r, pos) {
    if (r.isPlayer || near(pos)) particles.emit('shockwave', pos, { scale: 1 });
    for (const o of racers) {
      if (o === r || o.remote || o.kart.finished) continue;
      const dx = o.kart.position.x - pos.x, dz = o.kart.position.z - pos.z;
      if (dx * dx + dz * dz > SISMO_R * SISMO_R || Math.abs(o.kart.position.y - pos.y) > 8) continue;
      if (o.kart.spinOut(1.2)) game.events.emit(EVENTS.HIT, { kartId: o.id, by: r.id });
      if (o.isPlayer) ctx.cam.shake(0.5);
    }
  }

  function ventisca(r, targets) {
    if (r.isPlayer || near(r.kart.position)) particles.emit('snow', r.kart.position, { scale: 3 });
    for (const o of targets) {
      particles.emit('snow', o.kart.position, { scale: 2 });
      if (!o.remote) o.kart.slowDown(0.65, 2);
    }
  }

  /** Usa el poder si está cargado. @returns {boolean} */
  self.use = function use(r) {
    const k = r.kart;
    if (r.charge < 1 || k.frozen || k.finished || k.respawnTimer > 0) return false;
    const id = self.powerOf(r);
    if (id === 'brinco' && !k.grounded) return false;
    r.charge = 0;
    game.events.emit(EVENTS.POWER_USE, { kartId: r.id, powerId: id });
    const d = { w: id };
    if (id === 'turbo') {
      k.applyBoost(1.9, 1.5);
    } else if (id === 'sismo') {
      d.p = arr(k.position);
      sismo(r, k.position);
      if (r.isPlayer) ctx.cam.shake(0.4);
      k.applyBoost(1.0, 0.9);
    } else if (id === 'burbuja') {
      k.effects.shield = 5;
      k.applyBoost(5, 0.375);
    } else if (id === 'embestida') {
      k.effects.ram = 4;
      k.applyBoost(1.4, 0.9);
    } else if (id === 'brinco') {
      k.jump(9, 6);
    } else if (id === 'humo') {
      const t = track.loop ? k.t - 4 / L() : Math.max(0, k.t - 4 / L()); // sample() da la vuelta en circuito
      const s = track.sample(t);
      _p.copy(s.position).addScaledVector(s.right, k.lateral);
      d.p = arr(_p);
      smokes.push({ pos: _p.clone(), life: SMOKE_LIFE, owner: r, puff: 0 });
    } else if (id === 'ventisca') {
      const targets = ahead(r, VENTISCA_AHEAD);
      d.ids = targets.map((o) => o.netId);
      ventisca(r, targets);
      k.applyBoost(0.8, 0.8);
    } else if (id === 'zanahoria') {
      k.applyBoost(0.7, 1.1);
      r.carrots = [CARROT_GAP, CARROT_GAP * 2];
    } else if (id === 'caparazon') {
      k.effects.shield = 3;
      k.effects.ram = 3;
      k.applyBoost(1.0, 0.8);
    } else if (id === 'alcancia') {
      r.coins += 10;
      r.charge = 0;
      k.effects.magnet = Math.max(k.effects.magnet ?? 0, 8);
      game.events.emit(EVENTS.COIN, { kartId: r.id, total: r.coins });
      particles.emit('coin', k.position, { scale: 1.5 });
    } else if (id === 'rayo') {
      const targets = ahead(r, RAYO_AHEAD).slice(0, 2);
      d.ids = targets.map((o) => o.netId);
      for (const o of targets) spin(o, r, 1.3, 1.6);
    } else if (id === 'garra') {
      const victim = ahead(r, GARRA_AHEAD).find((o) => o.item);
      if (victim) {
        d.ids = [victim.netId];
        particles.emit('hit', victim.kart.position, { scale: 1 });
        if (!r.item) {
          // de un remoto se sabe qué objeto lleva (viaja en su estado), no cuánto le queda al revuelto
          r.item = victim.item;
          r.itemTimer = victim.remote ? 2 : victim.itemTimer; // el revuelto robado conserva su mecha
          r.itemTick = victim.remote ? 2 : victim.itemTick;
          game.events.emit(EVENTS.ITEM_PICKUP, { kartId: r.id, itemId: r.item });
        }
        victim.item = null;
      }
      k.applyBoost(1.1, 1.1);
    } else if (id === 'cabezazo') {
      const victim = ahead(r, CABEZAZO_AHEAD)[0];
      if (victim) {
        d.ids = [victim.netId];
        spin(victim, r, 1.4, 1.4);
      }
      if (r.isPlayer) ctx.cam.shake(0.3);
      k.applyBoost(1.3, 1.0);
    }
    ctx.netAct?.(r, 'pw', d);
    return true;
  };

  /** Reproduce el poder que usó un kart remoto: efectos en los karts de aquí y visuales de todos. */
  self.replay = function replay(r, d) {
    const id = d?.w;
    if (id !== self.powerOf(r)) return; // cada personaje tiene un solo poder
    const ids = Array.isArray(d.ids) ? d.ids.slice(0, 6).map((x) => ctx.byNet?.get(x)).filter((o) => o && o !== r && !o.kart.finished) : [];
    game.events.emit(EVENTS.POWER_USE, { kartId: r.id, powerId: id });
    const k = r.kart;
    if (id === 'sismo') {
      sismo(r, vec(d.p) ?? k.position);
    } else if (id === 'humo') {
      const p = vec(d.p);
      if (p) smokes.push({ pos: p, life: SMOKE_LIFE, owner: r, puff: 0 });
    } else if (id === 'ventisca') {
      ventisca(r, ids);
    } else if (id === 'alcancia') {
      particles.emit('coin', k.position, { scale: 1.5 });
    } else if (id === 'rayo') {
      for (const o of ids.slice(0, 2)) spin(o, r, 1.3, 1.6);
    } else if (id === 'garra') {
      const victim = ids[0];
      if (victim) {
        particles.emit('hit', victim.kart.position, { scale: 1 });
        if (!victim.remote && victim.item) {
          if (victim.isPlayer) game.events.emit(RACE_EVENTS.ITEM_LOST, { kartId: victim.id, itemId: victim.item });
          victim.item = null;
        }
      }
    } else if (id === 'cabezazo') {
      if (ids[0]) spin(ids[0], r, 1.4, 1.4);
    }
    // turbo, burbuja, embestida, brinco, zanahoria, caparazón: solo afectan al que los usa; su
    // estado (turbo, escudo, embestida) llega con cada estado del kart
  };

  /** Rivales (de aquí o remotos) que van delante de `r`, a menos de `maxAhead` m, del más cercano al más lejano. */
  function ahead(r, maxAhead) {
    const out = [];
    for (const o of racers) {
      if (o === r || o.kart.finished || o.kart.frozen || o.net?.gone) continue;
      const gap = dT(r.kart.t, o.kart.t) * L();
      if (gap > 0 && gap <= maxAhead) out.push({ o, gap });
    }
    return out.sort((a, b) => a.gap - b.gap).map((x) => x.o);
  }

  self.update = function update(h) {
    for (let i = smokes.length - 1; i >= 0; i--) {
      const s = smokes[i];
      s.life -= h;
      if (s.life <= 0) { smokes.splice(i, 1); continue; }
      if ((s.puff -= h) <= 0) {
        s.puff = 0.9;
        // sin humo cerca de la cámara: taparía el kart del jugador
        if (s.pos.distanceToSquared(game.camera.position) > 14 * 14) particles.emit('smoke', s.pos, { scale: 0.8 });
      }
      for (const o of racers) {
        const k = o.kart;
        if (o === s.owner || o.remote || k.finished || k.frozen) continue;
        const dx = k.position.x - s.pos.x, dz = k.position.z - s.pos.z;
        if (dx * dx + dz * dz < SMOKE_R * SMOKE_R && Math.abs(k.position.y - s.pos.y) < 6) k.slowDown(0.6, 1.5);
      }
    }
    for (const r of racers) {
      if (r.carrots?.length) {
        for (let i = 0; i < r.carrots.length; i++) r.carrots[i] -= h;
        while (r.carrots.length && r.carrots[0] <= 0) {
          r.carrots.shift();
          if (!r.kart.finished && !r.kart.frozen) r.kart.applyBoost(0.7, 1.1);
        }
      }
      const e = r.kart.effects;
      if (e.shield > 0) e.shield = Math.max(0, e.shield - h);
      if (e.ram > 0) e.ram = Math.max(0, e.ram - h);
    }
  };
  self.dispose = () => { smokes.length = 0; };
  return self;
}
