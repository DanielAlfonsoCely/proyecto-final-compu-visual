// Atajos ocultos: caminos alternos que salen por el lado interior de una curva y vuelven más adelante.
// La entrada se esconde tras una cortina (carámbanos, lianas o ceniza) y el camino corre por una cañada
// tallada en la ladera; donde pasa sobre el abismo es un puente angosto sin baranda (te puedes caer).
// Cada atajo tiene su propia tabla de puntos con los mismos campos que los frames de la pista
// (px, py, pz, tx, tz, rx, rz, hw, s), así sirven sweepGeometry y las consultas de física e IA.

const STEP = 1;                 // separación de los puntos del atajo (m)
export const SHORTCUT = {
  FLOOR_PAD: 7,                 // la cañada es plana hasta hw + 7 m del centro del atajo
  CARVE_DEPTH: 1.2,             // el fondo de la cañada queda 1.2 m bajo el camino
  WALL_SLOPE: 0.9,              // pendiente de las paredes de la cañada
  CARVE_REACH: 60,              // hasta dónde llega el tallado (m desde el borde plano)
  CORRIDOR: 2.5,                // margen lateral para considerar que el kart está en el atajo
  BRIDGE_REACH: 50,             // sobre un borde abierto, a menos de hw + 50 m de la pista es abismo
};

/**
 * Calcula los caminos de los atajos de la definición. No crea mallas (sirve también en node para las pruebas).
 * @param {object} f frames de la pista (path.js)
 * @param {object} def definición de la pista (def.shortcuts)
 */
export function buildShortcutPaths(f, def) {
  const list = def.shortcuts ?? [];
  const M = f.finishIndex;
  const wrap = (i) => (f.loop ? ((i % M) + M) % M : Math.max(0, Math.min(f.N - 1, i)));
  f.scGap = new Uint8Array(f.N); // bordes de la pista abiertos hacia un atajo: bit 1 izq, bit 2 der
  return list.map((d, id) => {
    const side = d.side === 'L' ? -1 : 1;
    const hwSc = d.halfWidth ?? 4.2;
    const i0 = wrap(Math.round(d.from / f.ds)), i1 = wrap(Math.round(d.to / f.ds));
    const A = ((d.angle ?? 25) * Math.PI) / 180;
    // extremos: sobre el carril interior de la pista
    const end = (i, sgn) => {
      const lat = side * Math.max(0, f.hw[i] - hwSc - 0.3);
      const hl = Math.hypot(f.tx[i], f.tz[i]) || 1;
      const tx = f.tx[i] / hl, tz = f.tz[i] / hl;
      // tangente girada hacia el lado del atajo (a la salida, viniendo desde ese lado)
      const dx = tx * Math.cos(A) + f.rx[i] * side * sgn * Math.sin(A);
      const dz = tz * Math.cos(A) + f.rz[i] * side * sgn * Math.sin(A);
      return { x: f.px[i] + f.rx[i] * lat, y: f.py[i], z: f.pz[i] + f.rz[i] * lat, dx, dz, slope: f.ty[i] / hl };
    };
    const a = end(i0, 1), b = end(i1, -1);
    const C = Math.hypot(b.x - a.x, b.z - a.z);
    const m = (d.k ?? 0.45) * C;
    // Hermite en XZ muestreado fino → largo de arco
    const FINE = 2000;
    const hx = new Float64Array(FINE + 1), hz = new Float64Array(FINE + 1), hs = new Float64Array(FINE + 1);
    for (let n = 0; n <= FINE; n++) {
      const u = n / FINE, u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      hx[n] = h00 * a.x + h10 * a.dx * m + h01 * b.x + h11 * b.dx * m;
      hz[n] = h00 * a.z + h10 * a.dz * m + h01 * b.z + h11 * b.dz * m;
      hs[n] = n ? hs[n - 1] + Math.hypot(hx[n] - hx[n - 1], hz[n] - hz[n - 1]) : 0;
    }
    const Lh = hs[FINE];
    const N = Math.max(2, Math.round(Lh / STEP) + 1);
    const ds = Lh / (N - 1);
    const p = {
      id, name: d.name ?? `atajo ${id + 1}`, style: d.style, side, N, ds, length: Lh, from: f.s[i0], to: f.s[i1], i0, i1,
      px: new Float32Array(N), py: new Float32Array(N), pz: new Float32Array(N),
      tx: new Float32Array(N), ty: new Float32Array(N), tz: new Float32Array(N),
      rx: new Float32Array(N), rz: new Float32Array(N), hw: new Float32Array(N), s: new Float32Array(N),
      bridge: new Uint8Array(N), t: new Float32Array(N), near: new Int32Array(N),
    };
    // largo sobre la pista que se salta (para mapear el progreso)
    let span = f.s[i1] - f.s[i0];
    if (f.loop && span < 0) span += f.length;
    p.mainSpan = span;
    p.t0 = f.s[i0] / f.length;
    let n = 0;
    for (let k = 0; k < N; k++) {
      const s = k * ds;
      while (n < FINE - 1 && hs[n + 1] < s) n++;
      const w = hs[n + 1] > hs[n] ? (s - hs[n]) / (hs[n + 1] - hs[n]) : 0;
      p.px[k] = hx[n] + (hx[n + 1] - hx[n]) * w;
      p.pz[k] = hz[n] + (hz[n + 1] - hz[n]) * w;
      // altura: Hermite en s con las pendientes de la pista en los extremos
      const v = s / Lh, v2 = v * v, v3 = v2 * v;
      p.py[k] = (2 * v3 - 3 * v2 + 1) * a.y + (v3 - 2 * v2 + v) * a.slope * Lh + (-2 * v3 + 3 * v2) * b.y + (v3 - v2) * b.slope * Lh;
      p.s[k] = s;
      p.hw[k] = hwSc;
      p.t[k] = p.t0 + (v * span) / f.length; // sin dar la vuelta (se envuelve al usarlo)
    }
    for (let k = 0; k < N; k++) {
      const k0 = Math.max(0, k - 1), k1 = Math.min(N - 1, k + 1);
      let tx = p.px[k1] - p.px[k0], ty = p.py[k1] - p.py[k0], tz = p.pz[k1] - p.pz[k0];
      const l = Math.hypot(tx, ty, tz) || 1;
      tx /= l; ty /= l; tz /= l;
      p.tx[k] = tx; p.ty[k] = ty; p.tz[k] = tz;
      const hl = Math.hypot(tx, tz) || 1;
      p.rx[k] = -tz / hl; p.rz[k] = tx / hl;
    }
    // Frame de la pista más cercano a cada punto (búsqueda local que avanza con el atajo)
    let hint = i0;
    for (let k = 0; k < N; k++) {
      let best = Infinity, bi = hint;
      for (let o = -80; o <= 80; o++) {
        const i = wrap(hint + o);
        const dd = (f.px[i] - p.px[k]) ** 2 + (f.pz[i] - p.pz[k]) ** 2;
        if (dd < best) { best = dd; bi = i; }
      }
      p.near[k] = hint = bi;
    }
    // Puente: donde el lado de la pista es abismo (borde abierto, cornisa o hueco de salto)
    for (let k = 0; k < N; k++) {
      const i = p.near[k];
      const lat = (p.px[k] - f.px[i]) * f.rx[i] + (p.pz[k] - f.pz[i]) * f.rz[i];
      const bit = lat < 0 ? 1 : 2;
      const abyss = (f.open[i] & bit) || !f.ground[i] || f.type[i] === 1;
      p.bridge[k] = abyss && Math.abs(lat) > f.hw[i] + 1 && Math.abs(lat) < f.hw[i] + SHORTCUT.BRIDGE_REACH ? 1 : 0;
    }
    cleanRuns(p.bridge, 12, 10);
    // Huecos en el borde de la pista donde el atajo se junta (sin bordillo ni pared)
    const R = hwSc + 0.8;
    for (const [c, lo, hi] of [[i0, -30, 90], [i1, -90, 30]]) {
      for (let o = lo; o <= hi; o++) {
        const i = wrap(c + o);
        const ex = f.px[i] + f.rx[i] * side * (f.hw[i] + 0.6), ez = f.pz[i] + f.rz[i] * side * (f.hw[i] + 0.6);
        const q = nearestPoint(p, ex, ez, -1);
        if (q.d2 < R * R) f.scGap[i] |= side < 0 ? 1 : 2;
      }
    }
    // Punto donde el atajo cruza el borde de la pista (ahí va la cortina que lo esconde)
    p.curtainK = 0;
    for (let k = 0; k < N; k++) {
      const i = p.near[k];
      const lat = Math.abs((p.px[k] - f.px[i]) * f.rx[i] + (p.pz[k] - f.pz[i]) * f.rz[i]);
      if (lat > f.hw[i] + 3.5) { p.curtainK = k; break; }
    }
    // Caja envolvente para descartar rápido
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < N; k++) {
      x0 = Math.min(x0, p.px[k]); x1 = Math.max(x1, p.px[k]);
      z0 = Math.min(z0, p.pz[k]); z1 = Math.max(z1, p.pz[k]);
      y0 = Math.min(y0, p.py[k]); y1 = Math.max(y1, p.py[k]);
    }
    const pad = hwSc + 12;
    p.box = { x0: x0 - pad, x1: x1 + pad, z0: z0 - pad, z1: z1 + pad, y0: y0 - 30, y1: y1 + 12 };
    return p;
  });
}

/** Cierra huecos cortos (< gap) y quita tramos cortos (< min) de una máscara 0/1; los extremos quedan en 0. */
function cleanRuns(mask, gap, min) {
  const N = mask.length;
  const runs = (val) => {
    const out = [];
    for (let k = 0; k < N;) {
      if (mask[k] !== val) { k++; continue; }
      let e = k;
      while (e + 1 < N && mask[e + 1] === val) e++;
      out.push([k, e]);
      k = e + 1;
    }
    return out;
  };
  for (const [a, b] of runs(0)) if (a > 0 && b < N - 1 && b - a + 1 < gap) mask.fill(1, a, b + 1);
  for (const [a, b] of runs(1)) if (b - a + 1 < min) mask.fill(0, a, b + 1);
  const ends = 25;
  mask.fill(0, 0, Math.min(N, ends));
  mask.fill(0, Math.max(0, N - ends), N);
}

const _np = { k: 0, d2: 0 };
/** Punto del atajo más cercano en XZ (hint = índice aproximado o -1 para buscar en todo). */
function nearestPoint(p, x, z, hint) {
  let best = Infinity, bk = 0;
  if (hint >= 0) {
    const lo = Math.max(0, hint - 40), hi = Math.min(p.N - 1, hint + 40);
    for (let k = lo; k <= hi; k++) {
      const dd = (p.px[k] - x) ** 2 + (p.pz[k] - z) ** 2;
      if (dd < best) { best = dd; bk = k; }
    }
    if ((bk === lo && lo > 0) || (bk === hi && hi < p.N - 1)) return nearestPoint(p, x, z, -1);
  } else {
    for (let k = 0; k < p.N; k += 3) {
      const dd = (p.px[k] - x) ** 2 + (p.pz[k] - z) ** 2;
      if (dd < best) { best = dd; bk = k; }
    }
    for (let k = Math.max(0, bk - 3); k <= Math.min(p.N - 1, bk + 3); k++) {
      const dd = (p.px[k] - x) ** 2 + (p.pz[k] - z) ** 2;
      if (dd < best) { best = dd; bk = k; }
    }
  }
  _np.k = bk; _np.d2 = best;
  return _np;
}

/**
 * Consultas de los atajos para física e IA.
 * at(pos, hintD, out): el atajo bajo pos (o null). out.d = metros recorridos en el atajo, out.lateral,
 * out.halfWidth, out.open (puente sin baranda), out.y (altura del camino), out.t (t de la pista equivalente),
 * out.inside (dentro del corredor). sample(p, d, out): punto del atajo a d metros (para la IA).
 */
export function createShortcutQueries(paths, f) {
  function at(pos, hintId, hintD, out) {
    for (let q = 0; q < paths.length; q++) {
      const p = paths[q];
      const b = p.box;
      if (pos.x < b.x0 || pos.x > b.x1 || pos.z < b.z0 || pos.z > b.z1 || pos.y < b.y0 || pos.y > b.y1) continue;
      const h = hintId === p.id && hintD >= 0 ? Math.round(hintD / p.ds) : -1;
      const { k } = nearestPoint(p, pos.x, pos.z, h);
      const dx = pos.x - p.px[k], dz = pos.z - p.pz[k];
      const hl = Math.hypot(p.tx[k], p.tz[k]) || 1;
      const along = (dx * p.tx[k] + dz * p.tz[k]) / hl;
      const lateral = dx * p.rx[k] + dz * p.rz[k];
      const d = p.s[k] + along;
      if (d < 0 || d > p.length) continue;
      const y = p.py[k] + (p.ty[k] / hl) * along;
      if (Math.abs(pos.y - y) > 8 && pos.y > y) continue;
      if (Math.abs(lateral) > p.hw[k] + 10) continue;
      out.id = p.id;
      out.d = d;
      out.lateral = lateral;
      out.halfWidth = p.hw[k];
      out.open = p.bridge[k] === 1;
      out.y = y;
      out.k = k;
      out.inside = Math.abs(lateral) <= p.hw[k] + SHORTCUT.CORRIDOR && pos.y > y - 6;
      out.rx = p.rx[k]; out.rz = p.rz[k];
      const tt = p.t0 + (d / p.length) * p.mainSpan / f.length;
      out.t = f.loop ? tt - Math.floor(tt) : Math.min(1, tt);
      return out;
    }
    return null;
  }

  function sample(p, d, out) {
    const dd = Math.max(0, Math.min(p.length, d));
    const fk = dd / p.ds;
    const k = Math.min(p.N - 2, Math.floor(fk)), w = fk - k;
    out.position.set(
      p.px[k] + (p.px[k + 1] - p.px[k]) * w,
      p.py[k] + (p.py[k + 1] - p.py[k]) * w,
      p.pz[k] + (p.pz[k + 1] - p.pz[k]) * w,
    );
    out.tangent.set(p.tx[k], p.ty[k], p.tz[k]);
    out.right.set(p.rx[k], 0, p.rz[k]);
    out.halfWidth = p.hw[k];
    out.open = p.bridge[w < 0.5 ? k : k + 1] === 1;
    return out;
  }

  return { at, sample };
}

/** Distancia horizontal de (x, z) al atajo más cercano y altura de su camino ahí (para tallar el terreno). */
export function shortcutDistance(paths, x, z, out) {
  out.d = Infinity;
  for (const p of paths) {
    const b = p.box, m = SHORTCUT.FLOOR_PAD + SHORTCUT.CARVE_REACH;
    if (x < b.x0 - m || x > b.x1 + m || z < b.z0 - m || z > b.z1 + m) continue;
    const { k } = nearestPoint(p, x, z, -1);
    // proyección sobre el tramo vecino para una distancia continua
    let best = Infinity, by = p.py[k], bu = k;
    for (const k0 of [k - 1, k]) {
      if (k0 < 0 || k0 + 1 >= p.N) continue;
      const ax = p.px[k0], az = p.pz[k0], bx = p.px[k0 + 1] - ax, bz = p.pz[k0 + 1] - az;
      const l2 = bx * bx + bz * bz || 1;
      const u = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / l2));
      const dd = (ax + bx * u - x) ** 2 + (az + bz * u - z) ** 2;
      if (dd < best) { best = dd; by = p.py[k0] + (p.py[k0 + 1] - p.py[k0]) * u; bu = k0 + u; }
    }
    const dist = Math.sqrt(best);
    if (dist < out.d) { out.d = dist; out.y = by; out.k = bu; out.hw = p.hw[k]; out.path = p; }
  }
  return out;
}

/** Altura máxima permitida del terreno en (x, z) para que la cañada del atajo quede despejada (Infinity = libre). */
export function carveLimit(paths, x, z, tmp) {
  const q = shortcutDistance(paths, x, z, tmp);
  if (q.d === Infinity) return Infinity;
  // junto a la pista (entrada y salida) la cañada es poco profunda y angosta: no deja zanjas al lado del camino
  const p = q.path, c = p.curtainK;
  const ramp = Math.min(rampUp(q.k - (c - 10), 25), rampUp(p.N - 1 - q.k - (c - 10), 25));
  const depth = 0.2 + (SHORTCUT.CARVE_DEPTH - 0.2) * ramp;
  const flat = q.hw + 1.5 + (SHORTCUT.FLOOR_PAD - 1.5) * ramp;
  if (q.d > flat + SHORTCUT.CARVE_REACH) return Infinity;
  return q.y - depth + Math.max(0, q.d - flat) * SHORTCUT.WALL_SLOPE;
}
const rampUp = (x, w) => { const t = Math.min(1, Math.max(0, x / w)); return t * t * (3 - 2 * t); };

/** Baja los vértices (posiciones en mundo) que tapan la cañada de algún atajo. Devuelve si cambió algo. */
export function carveTerrain(paths, pos) {
  if (!paths.length) return false;
  const tmp = {};
  let changed = false;
  for (let v = 0; v < pos.length; v += 3) {
    const lim = carveLimit(paths, pos[v], pos[v + 2], tmp);
    if (pos[v + 1] > lim) { pos[v + 1] = lim; changed = true; }
  }
  return changed;
}

/** true si un adorno en (x, y, z) estorbaría en el atajo o quedaría flotando sobre la cañada tallada. */
export function shortcutBlocks(paths, x, z, y, tmp = {}) {
  if (!paths.length) return false;
  const q = shortcutDistance(paths, x, z, tmp);
  if (q.d === Infinity) return false;
  if (q.d < q.hw + SHORTCUT.FLOOR_PAD + 2 && y > q.y - 12) return true;
  return y > carveLimit(paths, x, z, tmp) + 0.2;
}
