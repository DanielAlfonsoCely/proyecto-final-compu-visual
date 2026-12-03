// Revuelto: todos los corredores (simulados aquí) intercambian al azar su lugar en la pista.
// Animación: los karts se encogen en un destello, un cometa vuela del lugar viejo al nuevo
// y reaparecen con un "pop" y un escudo corto para no chocar al caer junto a otro.
import * as THREE from 'three';
import { RACE_EVENTS } from './events.js';
import { sortRacers } from './standings.js';
import { CHARACTERS } from '../core/data.js';

export const SHUFFLE_FUSE = 2;     // s que dura el objeto en la mano antes de perderse
const SHRINK = 0.35;               // s encogiéndose (los karts siguen andando)
const FLY = 0.45;                  // s de vuelo del cometa (el kart ya está en su lugar nuevo, invisible)
const POP = 0.3;                   // s reapareciendo
const SHIELD_AFTER = 0.7;          // s de escudo al reaparecer
const TAIL = 9;                    // esferas por cometa
const MAX_KARTS = 12;

const _a = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const WHITE = new THREE.Color(0xffffff);

/** ¿Este corredor puede entrar al sorteo? */
export function canShuffle(r) {
  const k = r.kart;
  return !r.remote && !k.finished && !k.frozen && !(k.respawnTimer > 0) && !k.rescue?.active;
}

/** Permutación sin puntos fijos (nadie se queda en su lugar). */
function derangement(n) {
  const p = Array.from({ length: n }, (_, i) => i);
  for (let tries = 0; tries < 50; tries++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    if (p.every((v, i) => v !== i)) return p;
  }
  return p.map((_, i) => (i + 1) % n); // respaldo: rotación
}

const easeBack = (x) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2;

export function createShuffle(ctx) {
  const { game, track, scene, particles, racers } = ctx;

  // cometas: un InstancedMesh para todos (cabeza + cola por kart)
  const geo = new THREE.SphereGeometry(0.55, 10, 8);
  const mat = new THREE.MeshBasicMaterial({
    transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const comets = new THREE.InstancedMesh(geo, mat, MAX_KARTS * TAIL);
  comets.frustumCulled = false;
  comets.renderOrder = 7;
  comets.count = 0;
  comets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < MAX_KARTS * TAIL; i++) comets.setColorAt(i, _c.set(0xffffff));
  scene.add(comets);

  const snaps = racers.map(() => ({}));        // lugares (reutilizados)
  const laps = racers.map(() => ({ lap: 1, lapStart: 0 }));
  const from = racers.map(() => new THREE.Vector3());
  const color = racers.map((r) => new THREE.Color(CHARACTERS.find((c) => c.id === r.kart.characterId)?.kartColor ?? 0xffffff));

  let state = null; // {by, el, phase:'shrink'|'fly'|'pop', group:[racers]}
  const self = {
    get active() { return !!state; },
    /** Cuántos corredores entrarían al sorteo ahora. */
    eligible() { let n = 0; for (const r of racers) if (canShuffle(r)) n++; return n; },
  };

  /** Empieza el Revuelto. @returns {boolean} false si no hay con quién intercambiar. */
  self.start = function start(by) {
    if (state || self.eligible() < 2) return false;
    state = { by, el: 0, phase: 'shrink', group: racers.filter(canShuffle) };
    for (const r of state.group) particles.emit('itemBox', r.kart.position, { count: r.isPlayer ? 20 : 8 });
    if (state.group.some((r) => r.isPlayer)) ctx.cam.shake(0.25);
    game.events.emit(RACE_EVENTS.SHUFFLE, { by: by.id, phase: 'start', moves: [] });
    return true;
  };

  function swap() {
    // quien cayó o terminó mientras se encogía, se queda fuera
    const g = state.group.filter(canShuffle);
    for (const r of state.group) if (!g.includes(r)) r.kart.model.group.scale.setScalar(1);
    state.group = g;
    if (g.length < 2) { finish(); return; }
    const before = new Map(racers.map((r) => [r, r.position]));
    for (const r of g) {
      const i = racers.indexOf(r);
      r.kart.snapshotPlace(snaps[i]);
      laps[i].lap = r.lap ?? 1;
      laps[i].lapStart = r.lapStart ?? 0;
      from[i].copy(r.kart.position);
    }
    const perm = derangement(g.length);
    for (let j = 0; j < g.length; j++) {
      const r = g[j];
      const src = racers.indexOf(g[perm[j]]);
      r.kart.placeAt(snaps[src], track);
      // la vuelta y su cronómetro viajan con el lugar (si no, ganaría o perdería una vuelta entera)
      if (r.lap != null) { r.lap = laps[src].lap; r.lapStart = laps[src].lapStart; }
      r.kart.boostTimer = 0;
      r.kart.spinTimer = 0;
    }
    const sorted = racers.slice();
    sortRacers(sorted);
    const moves = g.map((r) => ({ kartId: r.id, from: before.get(r), to: r.position }));
    const me = g.find((r) => r.isPlayer);
    if (me) ctx.cam.snap(me.kart);
    game.events.emit(RACE_EVENTS.SHUFFLE, { by: state.by.id, phase: 'swap', moves });
  }

  function finish() {
    if (state) {
      for (const r of state.group) {
        r.kart.model.group.scale.setScalar(1);
        r.kart.effects.shield = Math.max(r.kart.effects.shield ?? 0, SHIELD_AFTER);
        particles.emit('itemBox', r.kart.position, { count: r.isPlayer ? 24 : 10 });
      }
      game.events.emit(RACE_EVENTS.SHUFFLE, { by: state.by.id, phase: 'end', moves: [] });
    }
    state = null;
    comets.count = 0;
  }

  function drawComets(u) {
    let n = 0;
    for (const r of state.group) {
      const i = racers.indexOf(r);
      const a = from[i], b = r.kart.position;
      const d = a.distanceTo(b);
      const arc = Math.min(40, 4 + d * 0.25);
      for (let s = 0; s < TAIL; s++) {
        const x = Math.max(0, Math.min(1, u - s * 0.045));
        const e = x * x * (3 - 2 * x);
        _a.lerpVectors(a, b, e);
        _a.y += Math.sin(Math.PI * e) * arc + 0.8;
        const sc = (1 - s / TAIL) * (s === 0 ? 1.4 : 1) * (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, u * 1.2)));
        _m.compose(_a, _q, _s.setScalar(Math.max(0.01, sc)));
        comets.setMatrixAt(n, _m);
        comets.setColorAt(n, _c.copy(color[i]).lerp(WHITE, s === 0 ? 0.6 : 0.1));
        n++;
      }
    }
    comets.count = n;
    comets.instanceMatrix.needsUpdate = true;
    if (comets.instanceColor) comets.instanceColor.needsUpdate = true;
  }

  /** Avanza la animación (tiempo de simulación). */
  self.update = function update(h) {
    if (!state) return;
    state.el += h;
    if (state.phase === 'shrink') {
      const x = Math.min(1, state.el / SHRINK);
      const sc = 1 - x * x;
      for (const r of state.group) {
        r.kart.model.group.scale.setScalar(Math.max(0.001, sc));
        r.kart.model.group.rotation.y = x * x * 9;
      }
      if (x >= 1) {
        for (const r of state.group) r.kart.model.group.rotation.y = 0;
        swap();
        if (!state) return;
        state.phase = 'fly';
        state.el = 0;
      }
    } else if (state.phase === 'fly') {
      const u = Math.min(1, state.el / FLY);
      drawComets(u);
      if (u >= 1) {
        comets.count = 0;
        state.phase = 'pop';
        state.el = 0;
        for (const r of state.group) particles.emit('hit', r.kart.position, { count: r.isPlayer ? 16 : 6, color: 0xffffff });
      }
    } else {
      const x = Math.min(1, state.el / POP);
      for (const r of state.group) r.kart.model.group.scale.setScalar(Math.max(0.001, easeBack(x)));
      if (x >= 1) finish();
    }
  };

  self.dispose = () => {
    if (state) for (const r of state.group) r.kart.model.group.scale.setScalar(1);
    state = null;
    scene.remove(comets);
    geo.dispose();
    mat.dispose();
  };
  return self;
}
