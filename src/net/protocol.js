// Validación de mensajes entrantes. Todo lo que llega por la red es no confiable:
// se parsea con JSON.parse, se comprueban tipos y se recortan textos. Si algo no cuadra, null.

import { CHARACTERS, TRACK_ORDER, RACERS_PER_RACE } from '../core/data.js';

export const NAME_MAX = 14;
const CHAR_IDS = new Set(CHARACTERS.map((c) => c.id));
const TRACK_IDS = new Set(TRACK_ORDER);

const isStr = (v, max = 64) => typeof v === 'string' && v.length > 0 && v.length <= max;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const MAX_PROGRESS = 20;
const isId = (v) => isStr(v, 40) && /^[A-Za-z0-9_-]+$/.test(v);

export function cleanName(v, fallback = 'Piloto') {
  if (typeof v !== 'string') return fallback;
  // Sin caracteres de control; máximo 14.
  const s = v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, NAME_MAX);
  return s || fallback;
}

export const validCharacter = (v) => typeof v === 'string' && CHAR_IDS.has(v);
export const validTrack = (v) => typeof v === 'string' && TRACK_IDS.has(v);

function cleanPlayer(p) {
  if (!p || typeof p !== 'object' || !isId(p.id) || !isNum(p.joinedAt)) return null;
  return {
    id: p.id,
    name: cleanName(p.name),
    characterId: validCharacter(p.characterId) ? p.characterId : CHARACTERS[0].id,
    isHost: p.isHost === true,
    joinedAt: p.joinedAt,
  };
}

function cleanSettings(s) {
  if (!s || typeof s !== 'object' || !validTrack(s.trackId)) return null;
  return { trackId: s.trackId, bots: s.bots === true };
}

function cleanSlots(list) {
  if (!Array.isArray(list) || list.length === 0 || list.length > RACERS_PER_RACE) return null;
  const out = [];
  const seenSlot = new Set();
  for (const s of list) {
    if (!s || typeof s !== 'object' || !isId(s.id) || !Number.isInteger(s.slot)) return null;
    if (s.slot < 0 || s.slot >= RACERS_PER_RACE || seenSlot.has(s.slot)) return null;
    seenSlot.add(s.slot);
    out.push({
      id: s.id,
      name: cleanName(s.name),
      characterId: validCharacter(s.characterId) ? s.characterId : CHARACTERS[0].id,
      bot: s.bot === true,
      slot: s.slot,
    });
  }
  return out;
}

function cleanVec(v, n) {
  if (!Array.isArray(v) || v.length !== n) return null;
  for (const x of v) if (!isNum(x)) return null;
  return v.slice();
}

/** Parsea y valida. Devuelve el mensaje limpio o null. */
export function parseMessage(raw) {
  let m;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object' || Array.isArray(m) || !isStr(m.type, 16) || !isId(m.from)) return null;
  const base = { type: m.type, from: m.from };
  if (m.to !== undefined) {
    if (!isId(m.to)) return null;
    base.to = m.to;
  }
  // reloj del emisor (s, performance.now): sirve para estimar el desfase entre equipos
  if (isNum(m.ts)) base.ts = m.ts;

  switch (m.type) {
    case 'ping':
    case 'leave':
    case 'lobby':
      return base;

    case 'join':
      return { ...base, name: cleanName(m.name), characterId: validCharacter(m.characterId) ? m.characterId : CHARACTERS[0].id };

    case 'update': {
      const out = { ...base };
      if (m.name !== undefined) out.name = cleanName(m.name);
      if (validCharacter(m.characterId)) out.characterId = m.characterId;
      return out;
    }

    case 'reject':
      return m.reason === 'full' ? { ...base, reason: 'full' } : null;

    case 'roster': {
      const settings = cleanSettings(m.settings);
      if (!settings || !Array.isArray(m.players) || m.players.length > RACERS_PER_RACE + 2) return null;
      if (m.phase !== 'lobby' && m.phase !== 'racing') return null;
      const players = [];
      for (const p of m.players) {
        const c = cleanPlayer(p);
        if (!c) return null;
        if (!players.some((q) => q.id === c.id)) players.push(c);
      }
      const raceId = isId(m.raceId) ? m.raceId : null;
      return { ...base, players, settings, phase: m.phase, raceId };
    }

    case 'start': {
      const slots = cleanSlots(m.slots);
      if (!isId(m.raceId) || !validTrack(m.trackId) || !slots) return null;
      return { ...base, raceId: m.raceId, trackId: m.trackId, slots };
    }

    case 'loaded':
      return isId(m.raceId) ? { ...base, raceId: m.raceId } : null;

    case 'go': {
      if (!isId(m.raceId)) return null;
      // off: desfase de reloj que mide el anfitrión para cada jugador {id: s}
      const off = {};
      if (m.off && typeof m.off === 'object' && !Array.isArray(m.off)) {
        for (const [id, v] of Object.entries(m.off).slice(0, RACERS_PER_RACE)) if (isId(id) && isNum(v)) off[id] = v;
      }
      return { ...base, raceId: m.raceId, off };
    }

    case 'st': {
      // Todos los karts de un emisor en un solo mensaje compacto. ts: reloj del emisor;
      // rt: su tiempo de carrera (s desde su salida).
      // k = [[slot, px,py,pz, qx,qy,qz,qw, v, prog, fl, lat, item], ...]
      // prog: progreso continuo (en circuito vueltas + t, de −1 a ~4); lat: desplazamiento lateral;
      // item: 0 = nada, si no índice + 1 en la lista de objetos.
      if (!isId(m.raceId) || !isNum(m.ts) || !isNum(m.rt) || !Array.isArray(m.k) || m.k.length === 0 || m.k.length > RACERS_PER_RACE) return null;
      const karts = [];
      for (const e of m.k) {
        const a = cleanVec(e, 13);
        if (!a || !Number.isInteger(a[0]) || a[0] < 0 || a[0] >= RACERS_PER_RACE || !Number.isInteger(a[10]) || !Number.isInteger(a[12])) return null;
        karts.push({
          slot: a[0], p: [a[1], a[2], a[3]], q: [a[4], a[5], a[6], a[7]],
          v: a[8], t: Math.max(-1, Math.min(MAX_PROGRESS, a[9])), fl: a[10],
          lat: Math.max(-50, Math.min(50, a[11])), item: Math.max(0, Math.min(15, a[12])),
        });
      }
      return { ...base, raceId: m.raceId, ts: m.ts, rt: m.rt, karts };
    }

    case 'act': {
      // acción de un kart (objeto o poder): la reproduce cada equipo. d se valida campo a campo en gameplay.
      if (!isId(m.raceId) || !isId(m.id) || !isStr(m.a, 12) || !m.d || typeof m.d !== 'object' || Array.isArray(m.d)) return null;
      return { ...base, raceId: m.raceId, id: m.id, a: m.a, d: m.d };
    }

    case 'finish':
      if (!isId(m.raceId) || !isId(m.id) || !isNum(m.time) || m.time < 0) return null;
      return { ...base, raceId: m.raceId, id: m.id, time: m.time };

    case 'results': {
      if (!isId(m.raceId) || !Array.isArray(m.list) || m.list.length > RACERS_PER_RACE) return null;
      const list = [];
      for (const r of m.list) {
        if (!r || typeof r !== 'object' || !isId(r.id) || !Number.isInteger(r.position)) return null;
        if (r.time !== null && !isNum(r.time)) return null;
        list.push({
          id: r.id,
          name: cleanName(r.name),
          characterId: validCharacter(r.characterId) ? r.characterId : CHARACTERS[0].id,
          bot: r.bot === true,
          position: r.position,
          time: r.time,
        });
      }
      return { ...base, raceId: m.raceId, list };
    }

    default:
      return null;
  }
}
