// Escultor SDF: cada piloto se describe como un campo de distancia con signo hecho de primitivas
// fundidas con uniones suaves (smooth min), y se convierte en UNA sola malla continua con
// "surface nets" (variante de marching cubes que da vértices compartidos y superficies suaves).
// Cada vértice lleva color, material (pelo, tela, cuero...) y pesos de hueso para el skinning.
import * as THREE from 'three';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

// ---------- distancias (p en coordenadas locales de la primitiva) ----------
function dEllipsoid(x, y, z, rx, ry, rz) {
  const k0 = Math.sqrt((x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2);
  const k1 = Math.sqrt((x / (rx * rx)) ** 2 + (y / (ry * ry)) ** 2 + (z / (rz * rz)) ** 2);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
function dRoundCone(x, y, z, a, b, ra, rb) {
  // cápsula cuyo radio va de ra a rb (aproximación suficiente para extremidades)
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = clamp01((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz));
  const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * t);
}

/**
 * Acumula operaciones. Opciones comunes de cada forma:
 * color (hex), mat (0 pelo, 1 franela, 2 tela/cuero, 3 brillante), bone (0 cuerpo, 1 cabeza, 2 cola),
 * k (radio de fusión: más grande = unión más blanda), q (THREE.Quaternion de la forma, solo elipsoides)
 */
export class Sculpt {
  constructor() {
    this.ops = [];
    this.paints = [];
  }

  _push(dist, box, o, kind = 'add') {
    const c = new THREE.Color(o.color ?? 0xffffff);
    this.ops.push({ dist, box, kind, k: o.k ?? 0.06, col: [c.r, c.g, c.b], mat: o.mat ?? 0, bone: o.bone ?? 0 });
    return this;
  }

  /** o.above: corta todo lo que quede por debajo de esa altura (cascos, gorros). */
  ellipsoid(c, r, o = {}) {
    const inv = o.q ? o.q.clone().invert() : null;
    const v = new THREE.Vector3();
    const base = inv
      ? (x, y, z) => { v.set(x - c[0], y - c[1], z - c[2]).applyQuaternion(inv); return dEllipsoid(v.x, v.y, v.z, r[0], r[1], r[2]); }
      : (x, y, z) => dEllipsoid(x - c[0], y - c[1], z - c[2], r[0], r[1], r[2]);
    const cut = o.above;
    const dist = cut == null ? base : (x, y, z) => Math.max(base(x, y, z), cut - y);
    const m = Math.max(...r);
    return this._push(dist, [c[0] - m, c[1] - m, c[2] - m, c[0] + m, c[1] + m, c[2] + m], o, o.sub ? 'sub' : 'add');
  }

  sphere(c, r, o = {}) {
    return this.ellipsoid(c, [r, r, r], o);
  }

  /** Aro de radio R y grosor r; su eje es el Y local girado por o.q (bordes de casco, marcos de gafas). */
  torus(c, R, r, o = {}) {
    const inv = o.q ? o.q.clone().invert() : null;
    const v = new THREE.Vector3();
    const dist = (x, y, z) => {
      v.set(x - c[0], y - c[1], z - c[2]);
      if (inv) v.applyQuaternion(inv);
      return Math.hypot(Math.hypot(v.x, v.z) - R, v.y) - r;
    };
    const m = R + r;
    return this._push(dist, [c[0] - m, c[1] - m, c[2] - m, c[0] + m, c[1] + m, c[2] + m], o, o.sub ? 'sub' : 'add');
  }

  /** Extremidad entre a y b con radio ra → rb. */
  limb(a, b, ra, rb = ra, o = {}) {
    const m = Math.max(ra, rb);
    const box = [Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.min(a[2], b[2]) - m,
      Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, Math.max(a[2], b[2]) + m];
    return this._push((x, y, z) => dRoundCone(x, y, z, a, b, ra, rb), box, o, o.sub ? 'sub' : 'add');
  }

  /** Talla: quita volumen con una forma (cuencas de los ojos, surcos). */
  carve(shape, args, o = {}) {
    return this[shape](...args, { ...o, sub: true });
  }

  /**
   * Pinta sin cambiar la forma: donde dist(x,y,z) < 0 el color/material pasa a ser el de la pintura.
   * soft: ancho del degradado del borde.
   */
  paint(dist, o = {}) {
    const c = new THREE.Color(o.color ?? 0xffffff);
    this.paints.push({ dist, soft: o.soft ?? 0.02, col: [c.r, c.g, c.b], mat: o.mat, colorFn: o.colorFn });
    return this;
  }

  // ---------- evaluación ----------
  /** Solo distancia (rápido, para la grilla). */
  distance(x, y, z) {
    let d = 1e9;
    for (const op of this.ops) {
      const b = op.box;
      // fuera de la caja ampliada por k la forma no influye en una unión: atajo barato
      if (op.kind === 'add' && d < 1e8) {
        const k = op.k;
        const ox = Math.max(b[0] - x, 0, x - b[3]);
        const oy = Math.max(b[1] - y, 0, y - b[4]);
        const oz = Math.max(b[2] - z, 0, z - b[5]);
        // la forma está al menos a esta distancia: si supera d + k, la unión suave no cambia nada
        if (Math.sqrt(ox * ox + oy * oy + oz * oz) > d + k) continue;
      }
      const s = op.dist(x, y, z);
      d = op.kind === 'add' ? smin(d, s, op.k) : smaxSub(d, s, op.k);
    }
    return d;
  }

  /** Distancia + color + material + pesos de hueso (solo en los vértices finales). */
  sample(x, y, z, out) {
    let d = 1e9;
    let r = 0, g = 0, bl = 0, mat = 0, w0 = 1, w1 = 0, w2 = 0;
    let first = true;
    for (const op of this.ops) {
      const s = op.dist(x, y, z);
      if (op.kind === 'sub') { d = smaxSub(d, s, op.k); continue; }
      if (first) {
        d = s; [r, g, bl] = op.col; mat = op.mat;
        w0 = op.bone === 0 ? 1 : 0; w1 = op.bone === 1 ? 1 : 0; w2 = op.bone === 2 ? 1 : 0;
        first = false;
        continue;
      }
      const h = clamp01(0.5 + 0.5 * (d - s) / op.k); // peso de la forma nueva
      // el color cambia en una franja más angosta que la forma: uniones blandas, bordes de color nítidos
      const hc = clamp01(0.5 + 0.5 * (d - s) / (op.k * 0.25));
      d = d * (1 - h) + s * h - op.k * h * (1 - h);
      r += (op.col[0] - r) * hc; g += (op.col[1] - g) * hc; bl += (op.col[2] - bl) * hc;
      if (hc > 0.5) mat = op.mat;
      w0 += ((op.bone === 0 ? 1 : 0) - w0) * h;
      w1 += ((op.bone === 1 ? 1 : 0) - w1) * h;
      w2 += ((op.bone === 2 ? 1 : 0) - w2) * h;
    }
    for (const p of this.paints) {
      const pd = p.dist(x, y, z);
      const t = clamp01(0.5 - pd / (2 * p.soft));
      if (t <= 0) continue;
      const col = p.colorFn ? p.colorFn(x, y, z) : p.col;
      r += (col[0] - r) * t; g += (col[1] - g) * t; bl += (col[2] - bl) * t;
      if (p.mat != null && t > 0.5) mat = p.mat;
    }
    out.d = d; out.r = r; out.g = g; out.b = bl; out.mat = mat;
    const sw = w0 + w1 + w2 || 1;
    out.w0 = w0 / sw; out.w1 = w1 / sw; out.w2 = w2 / sw;
    return out;
  }

  bounds(margin = 0.06) {
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (const op of this.ops) {
      if (op.kind !== 'add') continue;
      for (let i = 0; i < 3; i++) { b[i] = Math.min(b[i], op.box[i]); b[i + 3] = Math.max(b[i + 3], op.box[i + 3]); }
    }
    for (let i = 0; i < 3; i++) { b[i] -= margin; b[i + 3] += margin; }
    return b;
  }

  /**
   * Malla única con surface nets. cell: tamaño de celda (m); clipBelowY descarta caras ocultas. Devuelve BufferGeometry indexada con
   * position, normal, color, aMat (pesos de material: pelo, franela, tela, brillo), skinIndex y skinWeight.
   */
  toGeometry(cell = 0.034, { clipBelowY = -Infinity } = {}) {
    const [x0, y0, z0, x1, y1, z1] = this.bounds();
    const nx = Math.ceil((x1 - x0) / cell) + 1;
    const ny = Math.ceil((y1 - y0) / cell) + 1;
    const nz = Math.ceil((z1 - z0) / cell) + 1;
    const F = new Float32Array(nx * ny * nz);
    const id = (i, j, k) => i + nx * (j + ny * k);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      F[id(i, j, k)] = this.distance(x0 + i * cell, y0 + j * cell, z0 + k * cell);
    }

    // 1) un vértice por celda que cruza la superficie: promedio de los cruces en sus 12 aristas
    const vIndex = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
    const cid = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
    const pos = [];
    const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const cv = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let mask = 0;
      for (let c = 0; c < 8; c++) {
        cv[c] = F[id(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))];
        if (cv[c] < 0) mask |= 1 << c;
      }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (const [a, b] of EDGES) {
        if ((cv[a] < 0) === (cv[b] < 0)) continue;
        const t = cv[a] / (cv[a] - cv[b]);
        sx += (a & 1) + (((b & 1) - (a & 1)) * t);
        sy += ((a >> 1) & 1) + ((((b >> 1) & 1) - ((a >> 1) & 1)) * t);
        sz += ((a >> 2) & 1) + ((((b >> 2) & 1) - ((a >> 2) & 1)) * t);
        n++;
      }
      vIndex[cid(i, j, k)] = pos.length / 3;
      pos.push(x0 + (i + sx / n) * cell, y0 + (j + sy / n) * cell, z0 + (k + sz / n) * cell);
    }

    // 2) un quad por cada arista de la grilla que cruza la superficie (une las 4 celdas vecinas)
    const idx = [];
    const quad = (a, b, c, d, flip) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      // caras escondidas dentro del asiento: no se dibujan
      if (pos[a * 3 + 1] < clipBelowY && pos[b * 3 + 1] < clipBelowY && pos[c * 3 + 1] < clipBelowY && pos[d * 3 + 1] < clipBelowY) return;
      if (flip) idx.push(a, b, c, a, c, d);
      else idx.push(a, c, b, a, d, c);
    };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const f0 = F[id(i, j, k)] < 0, f1 = F[id(i + 1, j, k)] < 0;
      if (f0 === f1) continue;
      quad(vIndex[cid(i, j - 1, k - 1)], vIndex[cid(i, j, k - 1)], vIndex[cid(i, j, k)], vIndex[cid(i, j - 1, k)], f0);
    }
    for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const f0 = F[id(i, j, k)] < 0, f1 = F[id(i, j + 1, k)] < 0;
      if (f0 === f1) continue;
      quad(vIndex[cid(i - 1, j, k - 1)], vIndex[cid(i - 1, j, k)], vIndex[cid(i, j, k)], vIndex[cid(i, j, k - 1)], f0);
    }
    for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const f0 = F[id(i, j, k)] < 0, f1 = F[id(i, j, k + 1)] < 0;
      if (f0 === f1) continue;
      quad(vIndex[cid(i - 1, j - 1, k)], vIndex[cid(i, j - 1, k)], vIndex[cid(i, j, k)], vIndex[cid(i - 1, j, k)], f0);
    }

    // 3) atributos por vértice: normal por gradiente del campo, color, material y huesos
    const nv = pos.length / 3;
    const nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), mat = new Float32Array(nv * 4);
    const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
    const s = {};
    const e = cell * 0.5;
    for (let v = 0; v < nv; v++) {
      const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
      const gx = this.distance(x + e, y, z) - this.distance(x - e, y, z);
      const gy = this.distance(x, y + e, z) - this.distance(x, y - e, z);
      const gz = this.distance(x, y, z + e) - this.distance(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1;
      nor[v * 3] = gx / gl; nor[v * 3 + 1] = gy / gl; nor[v * 3 + 2] = gz / gl;
      this.sample(x, y, z, s);
      col[v * 3] = s.r; col[v * 3 + 1] = s.g; col[v * 3 + 2] = s.b;
      mat[v * 4 + s.mat] = 1; // uno por canal: al interpolar solo se mezclan los dos materiales vecinos
      si[v * 4] = 0; si[v * 4 + 1] = 1; si[v * 4 + 2] = 2;
      sw[v * 4] = s.w0; sw[v * 4 + 1] = s.w1; sw[v * 4 + 2] = s.w2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aMat', new THREE.BufferAttribute(mat, 4));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }
}

function smin(a, b, k) {
  const h = clamp01(0.5 + 0.5 * (b - a) / k);
  return b + (a - b) * h - k * h * (1 - h);
}
/** Resta suave: quita `s` de `d`. */
function smaxSub(d, s, k) {
  const h = clamp01(0.5 - 0.5 * (d + s) / k);
  return d + (-s - d) * h + k * h * (1 - h);
}
