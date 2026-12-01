// Piezas comunes para modelar pilotos (ojos, cejas, sonrisas, torso con brazos, colas, alerones).
// Las usan characters.js y los archivos de personajes extra.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { KART } from './kart.js';

export const DRIVER_ORIGIN = [0, 0.7, KART.seatZ];
export const HEAD_POS = [0, 0.98, -0.02];
export const SHOULDER = [0.3, 0.46, 0.0];
export const HAND = [0.17, KART.steer.y - DRIVER_ORIGIN[1] + 0.02, KART.steer.z - KART.seatZ + 0.03];

export const WHITE = 0xffffff;
export const INK = 0x1d1b26;
export const PINK = 0xff8fab;
export const CREAM = 0xfff1d6;

// esferas con detalle según tamaño (las pequeñas no necesitan tantos polígonos)
export const sph = (r, w = 16, h = 12) => {
  const k = r < 0.05 ? 0.5 : r < 0.1 ? 0.7 : r < 0.2 ? 0.85 : 1;
  return new THREE.SphereGeometry(r, Math.max(6, Math.round(w * k * 0.5)), Math.max(4, Math.round(h * k * 0.5)));
};
export const cone = (r, h, s = 10) => new THREE.ConeGeometry(r, h, s);
export const rbox = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 1, r);

// ---------- piezas comunes ----------
/** Ojos grandes: esclerótica + pupila + brillo (+ párpado superior opcional). */
export function eyes(b, { spread, r, y = 0, z = 0, lid = null, out = 0.12, pupil = 0.52 }) {
  for (const sx of [-1, 1]) {
    const ex = sx * spread;
    const dir = new THREE.Vector3(sx * Math.sin(out) * 0.6, 0.02, -1).normalize();
    b.add(sph(r, 16, 12), WHITE, { p: [ex, y, z] });
    const pc = new THREE.Vector3(ex, y, z).addScaledVector(dir, r * 0.8);
    pc.x -= sx * r * 0.08; // pupilas un poco hacia el centro: mirada concentrada
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    b.add(sph(r * pupil, 12, 9), INK, { p: pc.toArray(), q, s: [1, 1.08, 0.5] });
    // brillo (mismo lado para ambos ojos, como una luz arriba a la derecha)
    b.add(sph(r * 0.17, 10, 8), WHITE, { p: [pc.x + r * 0.2, pc.y + r * 0.24, pc.z - r * 0.24], mat: 'glow' });
    b.add(sph(r * 0.08, 8, 6), WHITE, { p: [pc.x - r * 0.16, pc.y - r * 0.2, pc.z - r * 0.22], mat: 'glow' });
    if (lid != null) {
      // párpado superior del color de la piel (da expresión de "concentrado")
      const lidGeo = new THREE.SphereGeometry(r * 1.06, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.3);
      b.add(lidGeo, lid, { p: [ex, y, z], r: [-0.12, 0, sx * -0.22] });
    }
  }
}

/** Ceja inclinada (decidida). */
export function brows(b, { spread, y, z, len = 0.16, thick = 0.035, color = INK, tilt = 0.3 }) {
  for (const sx of [-1, 1]) {
    b.add(new THREE.CapsuleGeometry(thick, len, 4, 8), color, { p: [sx * spread, y, z], r: [0.25, 0, Math.PI / 2 + sx * tilt] });
  }
}

/** Sonrisa: arco de toro mirando al frente (-Z). */
export function smile(b, { r, tube = 0.025, y, z, color = 0x5a1f2b, arc = Math.PI * 0.8, sx = 1 }) {
  const g = new THREE.TorusGeometry(r, tube, 6, 16, arc);
  b.add(g, color, { p: [0, y, z], r: [0.15, 0, Math.PI + (Math.PI - arc) / 2], s: [sx, 1, 1] });
}

/** Línea de boca que envuelve la cara (horizontal), para ranas/gecos. */
export function mouthWrap(b, { rx, rz, y, z = 0, arc = Math.PI * 0.7, tube = 0.024, color = 0x5a1f2b, curl = 0.05 }) {
  const g = new THREE.TorusGeometry(1, tube / rx, 6, 24, arc);
  b.add(g, color, { p: [0, y, z], r: [Math.PI / 2, 0, -Math.PI / 2 - arc / 2], s: [rx, rz, rx] });
  // comisuras hacia arriba
  for (const sx of [-1, 1]) {
    const a = -Math.PI / 2 + sx * arc / 2;
    b.add(new THREE.CapsuleGeometry(tube, curl, 3, 6), color, { p: [Math.cos(a) * rx * 0.98, y + curl * 0.5, z + Math.sin(a) * rz * 0.98], r: [0, 0, sx * 0.5] });
  }
}

export function blush(b, { spread, y, z, r = 0.07, yaw = 0.5 }) {
  for (const sx of [-1, 1]) b.add(sph(r, 12, 8), PINK, { p: [sx * spread, y, z], r: [0, sx * yaw, 0], s: [1, 0.6, 0.35] });
}

/** Torso + brazos + manos agarrando el volante. */
export function torso(b, fur, belly, { scale = 1, hand = fur, handFn = null, armR = 0.085 } = {}) {
  b.add(sph(0.34, 18, 14), fur, { p: [0, 0.28, 0.02], s: [1.08 * scale, 1.12, 0.95 * scale] });
  b.add(sph(0.27, 16, 12), belly, { p: [0, 0.27, -0.1], s: [0.95 * scale, 1.05, 0.7] });
  for (const sx of [-1, 1]) {
    const sh = [sx * SHOULDER[0] * scale, SHOULDER[1], SHOULDER[2]];
    const el = [sx * 0.34 * scale, 0.36, -0.36];
    const hd = [sx * HAND[0], HAND[1], HAND[2]];
    b.limb(sh, el, armR, fur);
    b.limb(el, hd, armR * 0.92, fur);
    if (handFn) handFn(b, hd, sx);
    else b.add(sph(0.105, 14, 10), hand, { p: hd });
  }
}

/** Cola como cadena de esferas a lo largo de una curva suave. */
export function tailChain(b, pts, r0, r1, colorFn, n = 14) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const p = curve.getPoint(t);
    // radio con panza en el medio (colas esponjosas)
    const r = typeof r0 === 'function' ? r0(t) : THREE.MathUtils.lerp(r0, r1, t);
    b.add(sph(r, 10, 8), colorFn(t, i), { p: p.toArray() });
  }
}

export function pawFingers(color, n = 3, tipColor = color, size = 0.045) {
  return (b, hd, sx) => {
    b.add(sph(0.1, 14, 10), color, { p: hd, s: [1.05, 0.9, 1] });
    for (let k = 0; k < n; k++) {
      const a = (k - (n - 1) / 2) * 0.45;
      b.add(sph(size, 8, 6), tipColor, { p: [hd[0] + Math.sin(a) * 0.09, hd[1] + 0.06, hd[2] - Math.cos(a) * 0.07] });
    }
    void sx;
  };
}

// ---------- extras del kart ----------
export function wingSpoiler(b, wingColor, plateColor, { y = 1.32, z = 1.22, w = 1.32 } = {}) {
  for (const sx of [-1, 1]) b.limb([sx * 0.3, 0.86, z - 0.08], [sx * 0.3, y - 0.02, z], 0.04, 0x3a3f4f, { cyl: true });
  b.add(rbox(w, 0.07, 0.4, 0.03), wingColor, { p: [0, y, z], r: [-0.12, 0, 0], mat: 'gloss' });
  for (const sx of [-1, 1]) b.add(rbox(0.05, 0.3, 0.46, 0.02), plateColor, { p: [sx * w / 2, y + 0.04, z], mat: 'gloss' });
}

