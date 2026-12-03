// Pilotos rediseñados con el estilo "cartoon adulto" (ver charAdult.js y marks.js).
// Mismo formato que CHARACTER_DEFS, con dos campos opcionales nuevos:
// headPos (posición de la cabeza en el nodo driver, para que se vea el cuello) y
// tattoos: {torso:[...], head:[...]} con calcomanías proyectadas (ver buildTattoos).
import * as THREE from 'three';
import { shade } from './builder.js';
import { INK, HAND, rbox, sph, cone, wingSpoiler } from './charParts.js';
import { adultEyes } from './charAdult.js';

/** Punto sobre la cara frontal de un elipsoide centrado en el origen (radio r, escala s), un poco afuera. */
function onFace(x, y, r, s, lift = 1.012) {
  const nx = x / (r * s[0]);
  const ny = y / (r * s[1]);
  const z = -Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) * r * s[2];
  return [x * lift, y * lift, z * lift];
}

/**
 * Brazos esculpidos agarrando el volante: deltoides, brazo, antebrazo y una mano a medida.
 * r: [deltoides, hombro, codo, muñeca] · hand(S, hd, sx, wrist) dibuja la mano en hd.
 */
function sculptArms(S, { color, sh = 0.384, el = 0.439, r = [0.15, 0.125, 0.105, 0.085], hand }) {
  for (const sx of [-1, 1]) {
    const pS = [sx * sh, 0.5, 0], pE = [sx * el, 0.34, -0.34], hd = [sx * HAND[0], HAND[1], HAND[2]];
    S.sphere(pS, r[0], { color, k: 0.08 });
    S.limb(pS, pE, r[1], r[2], { color, k: 0.06 });
    S.limb(pE, hd, r[2], r[3], { color, k: 0.05 });
    hand(S, hd, sx, pE.map((v, i) => v + (hd[i] - v) * 0.8));
  }
}

/** Baja la saturación de un color (los verdes y naranjas de juguete pasan a tonos más sobrios). */
function desat(hex, amount = 0.3, light = 0) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  return c.setHSL(hsl.h, hsl.s * (1 - amount), THREE.MathUtils.clamp(hsl.l + light, 0, 1)).getHex();
}

/** Distancia a una esfera (para pintar manchas y zonas). */
const ball = (c, r) => (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;

/** Distancia a una polilínea con grosor r (tirantes, franjas pintadas). */
function strip(pts, r) {
  return (x, y, z) => {
    let best = 1e9;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
      const px = x - a[0], py = y - a[1], pz = z - a[2];
      const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
      best = Math.min(best, Math.hypot(px - bx * t, py - by * t, pz - bz * t));
    }
    return best - r;
  };
}

/** Rotación desde ángulos de Euler (atajo para orientar aros y discos). */
const rot = (x, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));

/** Atajo: convierte coordenadas de la cabeza en coordenadas del driver. */
const headSpace = (H) => (x, y, z) => [x + H[0], y + H[1], z + H[2]];

/** Elipsoide del tronco (para limitar pinturas al pecho y no mancharlas en brazos o cuello). */
const torsoShell = (r = [0.42, 0.42, 0.36], pad = 1.08) => (x, y, z) => Math.hypot(x / r[0], (y - 0.3) / r[1], (z - 0.03) / r[2]) - pad;

/** Tronco con trapecios y cuello. */
function torsoBase(S, { color, mat = 2, r = [0.42, 0.42, 0.36], neck, neckR = 0.14 }) {
  S.ellipsoid([0, 0.3, 0.03], r, { color, mat, k: 0.08 });
  for (const sx of [-1, 1]) S.ellipsoid([sx * 0.2, 0.54, 0.05], [0.17, 0.1, 0.13], { color, mat, k: 0.1 });
  S.limb([0, 0.5, 0.02], [0, 0.85, -0.03], neckR, neckR - 0.01, { color: neck, k: 0.07 });
}

/** Cola como cadena de extremidades sobre una curva suave (hueso 2). */
function sculptTail(S, T, pts, radius, colorAt, { n = 8, k = 0.05 } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0] + T[0], p[1] + T[1], p[2] + T[2])));
  for (let i = 0; i < n; i++) {
    const a = curve.getPoint(i / n), b = curve.getPoint((i + 1) / n);
    S.limb(a.toArray(), b.toArray(), radius(i / n), radius((i + 1) / n), { color: colorAt(i, n), bone: 2, k });
  }
}

/** Antebrazo descubierto (manga arremangada): pinta el antebrazo con el color de la piel. */
function bareForearms(S, color, r = 0.11) {
  for (const sx of [-1, 1]) S.paint(strip([[sx * 0.43, 0.35, -0.3], [sx * 0.17, 0.34, -0.69]], r), { color, mat: 0, soft: 0.012 });
}

// posiciones de calcomanía que se repiten
/** Color de párpado a partir del color de piel original. */
const mixLid = (hex) => desat(hex, 0.4, -0.08);

const RIGHT_FOREARM = { p: [0.33, 0.39, -0.5], n: [0.6, 0.7, -0.3], rot: 0.6 };
const RIGHT_UPPERARM = { p: [0.5, 0.44, -0.16], n: [1, 0.25, 0.2], rot: 0.15 };

export const CHARACTER_DEFS_ADULT = {
  // ------------------------------------------------------------- Bruno, leñador callado
  // Tres zarpazos sobre el ojo izquierdo (el ojo queda entrecerrado), barba, camisa de franela
  // sin mangas y un tatuaje de hacha y pino en el brazo derecho, que se ve desde la cámara de carrera.
  bruno: {
    accent: 0xc9a227,
    hub: 0xc9a227,
    headPos: [0, 1.04, -0.03],
    eyesPos: [0, 0.07, -0.36],
    tailPos: [0, 0.1, 0.36],
    // Todo el cuerpo es una sola malla esculpida (sdf.js): las formas se funden con uniones suaves.
    sculpt(S, furIn) {
      const fur = shade(furIn, -0.07);
      const dark = shade(fur, -0.035);
      const brow = 0x3b2413;
      const muzzle = 0xb48d66;
      const leather = 0x2f241c;
      const shirt = 0xa8302f;
      const H = this.headPos;
      const hp = (x, y, z) => [x + H[0], y + H[1], z + H[2]];
      const HS = [1.08, 0.97, 1.0];
      const face = (x, y, lift) => { const [a, b, c] = onFace(x, y, 0.46, HS, lift); return hp(a, b, c); };
      // tronco con camisa de franela (mat 1) y trapecios
      S.ellipsoid([0, 0.3, 0.03], [0.46, 0.42, 0.39], { color: shirt, mat: 1, k: 0.08 });
      for (const sx of [-1, 1]) S.ellipsoid([sx * 0.22, 0.55, 0.06], [0.2, 0.11, 0.15], { color: shirt, mat: 1, k: 0.1 });
      // cuello grueso que se funde con tronco y cabeza
      S.limb([0, 0.52, 0.02], [0, 0.9, -0.03], 0.17, 0.16, { color: fur, k: 0.08 });
      // cabeza (hueso 1): cráneo, pómulos, hocico y nariz
      S.ellipsoid(hp(0, 0, 0), [0.497, 0.446, 0.46], { color: fur, bone: 1, k: 0.1 });
      for (const sx of [-1, 1]) S.ellipsoid(hp(sx * 0.24, -0.14, -0.18), [0.2, 0.16, 0.2], { color: fur, bone: 1, k: 0.1 });
      S.ellipsoid(hp(0, -0.15, -0.38), [0.246, 0.18, 0.238], { color: muzzle, bone: 1, k: 0.05 });
      S.ellipsoid(hp(0, -0.07, -0.6), [0.11, 0.072, 0.081], { color: INK, mat: 3, bone: 1, k: 0.025 });
      // orejas cortas con interior claro pintado
      for (const sx of [-1, 1]) {
        S.ellipsoid(hp(sx * 0.35, 0.34, 0.04), [0.13, 0.117, 0.078], { color: fur, bone: 1, k: 0.05 });
        const c = hp(sx * 0.35, 0.33, -0.04);
        S.paint((x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - 0.07, { color: muzzle, soft: 0.015 });
      }
      // arco de las cejas (relieve oscuro); el izquierdo más alto por la cicatriz
      for (const sx of [-1, 1]) {
        const up = sx < 0 ? 0.02 : 0;
        S.limb(face(sx * 0.08, 0.16 + up, 1.0), face(sx * 0.27, 0.23 + up, 1.0), 0.05, 0.04, { color: brow, bone: 1, k: 0.02 });
      }
      // cuencas de los ojos
      for (const sx of [-1, 1]) S.carve('sphere', [hp(sx * 0.17, 0.07, -0.385), 0.105], { bone: 1, k: 0.035 });
      // pelo revuelto en la coronilla
      for (const [x, z] of [[-0.13, -0.06], [0.02, -0.12], [0.15, -0.03], [-0.03, 0.08]]) {
        S.limb(hp(x, 0.38, z), hp(x * 1.4, 0.55, z + 0.04), 0.07, 0.02, { color: dark, bone: 1, k: 0.05 });
      }
      // barba: mechones que cuelgan de la mandíbula
      for (let i = 0; i < 9; i++) {
        const a = -1.05 + (i / 8) * 2.1;
        const x = Math.sin(a) * 0.36, z = -0.1 - Math.cos(a) * 0.33;
        S.limb(hp(x, -0.24, z), hp(x * 1.06, -0.41 + Math.abs(a) * 0.05, z - 0.03), 0.075, 0.025, { color: dark, bone: 1, k: 0.05 });
      }
      // brazos con guantes de cuero sin dedos
      sculptArms(S, { color: fur, hand(S2, hd, sx, wr) {
        S2.sphere(wr, 0.095, { color: leather, mat: 2, k: 0.02 });
        S2.ellipsoid(hd, [0.115, 0.095, 0.11], { color: leather, mat: 2, k: 0.035 });
        for (let f = 0; f < 4; f++) {
          const a = (f - 1.5) * 0.35;
          S2.sphere([hd[0] + Math.sin(a) * 0.08, hd[1] + 0.07, hd[2] - Math.cos(a) * 0.06], 0.042, { color: fur, k: 0.02 });
        }
      } });
      // colita (hueso 2)
      S.sphere(this.tailPos, 0.11, { color: fur, bone: 2, k: 0.05 });
    },
    eyes(b) {
      // el izquierdo casi cerrado por la cicatriz
      adultEyes(b, { spread: 0.17, r: 0.088, out: 0.18, lid: shade(0x8b5a2b, -0.07), iris: 0x8a5a1c, drop: [0.95, 0.5], tilt: 0.3 });
    },
    tattoos: {
      // brazo derecho, cara externa del bíceps
      torso: [{ design: 'hachaPino', p: [0.52, 0.44, -0.16], n: [1, 0.25, 0.2], size: [0.2, 0.2], depth: 0.3, rot: 0.15 }],
      // en espacio del driver: se proyectan sobre la malla y luego viajan con la cabeza
      head: [
        { design: 'zarpazos', p: [-0.16, 1.15, -0.43], n: [-0.35, 0.25, -1], size: [0.3, 0.38], depth: 0.2, rot: 0.1 },
        { design: 'bocaSeria', p: [0, 0.8, -0.6], n: [0, -0.25, -1], size: [0.2, 0.1], depth: 0.12, rot: -0.04 },
      ],
    },
    kart(b) {
      // defensa de embestida con franjas de peligro
      b.add(rbox(1.5, 0.3, 0.22, 0.08), 0x3a3f4f, { p: [0, 0.5, -1.5], mat: 'metal' });
      for (let i = 0; i < 6; i++) {
        b.add(rbox(0.13, 0.31, 0.05, 0.02), i % 2 ? INK : 0xc9a227, { p: [-0.62 + i * 0.25, 0.5, -1.615], r: [0, 0, 0.5], mat: 'gloss' });
      }
      for (const sx of [-1, 1]) b.limb([sx * 0.4, 0.45, -1.4], [sx * 0.35, 0.5, -1.15], 0.05, 0x3a3f4f, { cyl: true });
      // troncos atrás (detalle de leñador)
      for (const [x, y] of [[-0.2, 1.05], [0.2, 1.05], [0, 1.25]]) {
        b.add(new THREE.CylinderGeometry(0.13, 0.13, 0.6, 8), 0x6b4423, { p: [x, y, 1.15], r: [0, 0, Math.PI / 2] });
        b.add(new THREE.CylinderGeometry(0.11, 0.11, 0.61, 8), 0xcfae84, { p: [x, y, 1.15], r: [0, 0, Math.PI / 2] });
      }
    },
  },
  // ------------------------------------------------------------- Tuko, corredor de picadas nocturnas
  // Geco flaco y ágil: chaqueta de cuero sin mangas sobre camiseta, pupila rasgada, media sonrisa,
  // lengua con piercing, llamas en el antebrazo derecho y su "77" en el hombro izquierdo.
  tuko: {
    accent: 0x5f8f2a,
    hub: 0x5f8f2a,
    headPos: [0, 1.0, -0.03],
    eyesPos: [0, 0.12, -0.34],
    tailPos: [0, 0.18, 0.3],
    sculpt(S, furIn) {
      const skin = desat(furIn, 0.35, -0.08);
      const dark = shade(skin, -0.12);
      const belly = desat(0xd8e89a, 0.3, -0.04);
      const crest = desat(0xffa62b, 0.3, -0.12);
      const leather = 0x231f1d;
      const tee = 0xd6d0c2;
      const H = this.headPos;
      const hp = (x, y, z) => [x + H[0], y + H[1], z + H[2]];
      // tronco con chaqueta de cuero (mat 2) y camiseta clara asomando al frente
      S.ellipsoid([0, 0.3, 0.03], [0.4, 0.42, 0.34], { color: leather, mat: 2, k: 0.08 });
      for (const sx of [-1, 1]) {
        S.ellipsoid([sx * 0.2, 0.54, 0.05], [0.17, 0.1, 0.13], { color: leather, mat: 2, k: 0.1 });
        // solapas del cuello de la chaqueta
        S.limb([sx * 0.11, 0.64, -0.1], [sx * 0.2, 0.55, 0.1], 0.05, 0.04, { color: leather, mat: 2, k: 0.03 });
      }
      // camiseta: franja en V al frente, entre las solapas
      S.paint((x, y, z) => Math.max(Math.abs(x) - (0.07 + (0.64 - y) * 0.22), y - 0.64, z + 0.08), { color: tee, mat: 2, soft: 0.015 });
      S.limb([0, 0.5, 0.02], [0, 0.85, -0.03], 0.14, 0.13, { color: skin, k: 0.07 });
      // cabeza ancha y plana de geco, mandíbula clara
      S.ellipsoid(hp(0, 0, 0), [0.53, 0.36, 0.48], { color: skin, bone: 1, k: 0.1 });
      S.ellipsoid(hp(0, -0.13, -0.12), [0.45, 0.2, 0.39], { color: belly, bone: 1, k: 0.05 });
      // arco sobre cada ojo y cuencas (el ojo asoma por delante de la cara)
      for (const sx of [-1, 1]) {
        S.limb(hp(sx * 0.12, 0.25, -0.36), hp(sx * 0.37, 0.24, -0.27), 0.06, 0.045, { color: skin, bone: 1, k: 0.05 });
        S.carve('sphere', [hp(sx * 0.25, 0.12, -0.34), 0.13], { bone: 1, k: 0.02 });
        S.paint(ball(hp(sx * 0.07, 0.02, -0.48), 0.022), { color: dark, soft: 0.01 }); // fosas nasales
      }
      // cresta de púas que baja por la nuca
      for (let i = 0; i < 6; i++) {
        const z = -0.22 + i * 0.13, h = 0.2 - i * 0.02;
        const y = 0.36 * Math.sqrt(Math.max(0, 1 - (z / 0.48) ** 2)) - 0.04; // sobre la superficie del cráneo
        S.limb(hp(0, y, z), hp(0, y + h, z + h * 0.6), 0.075, 0.02, { color: crest, bone: 1, k: 0.03 });
      }
      // lengua de fuera con piercing (su poder es el lengüetazo)
      S.limb(hp(0.08, -0.13, -0.48), hp(0.13, -0.21, -0.52), 0.05, 0.045, { color: 0xb8506a, bone: 1, k: 0.03 });
      S.sphere(hp(0.125, -0.19, -0.56), 0.022, { color: 0xcfd3da, mat: 3, bone: 1, k: 0.005 });
      // manchas oscuras pintadas
      for (const [c, r] of [[hp(0.33, 0.16, 0.05), 0.06], [hp(-0.36, 0.12, 0.12), 0.05], [hp(0.2, 0.26, 0.25), 0.05], [hp(-0.18, 0.28, 0.2), 0.055], [[0.37, 0.43, -0.15], 0.04], [[-0.4, 0.38, -0.2], 0.045]]) {
        S.paint(ball(c, r), { color: dark, soft: 0.015 });
      }
      // brazos delgados con manos de tres dedos y yemas
      sculptArms(S, { color: skin, sh: 0.33, el: 0.4, r: [0.12, 0.1, 0.085, 0.072], hand(S2, hd) {
        S2.ellipsoid(hd, [0.1, 0.08, 0.1], { color: skin, k: 0.03 });
        for (let f = 0; f < 3; f++) {
          const a = (f - 1) * 0.45;
          S2.sphere([hd[0] + Math.sin(a) * 0.09, hd[1] + 0.06, hd[2] - Math.cos(a) * 0.07], 0.045, { color: belly, k: 0.02 });
        }
      } });
      // cola larga (hueso 2)
      const T = this.tailPos;
      const tp = [[0, 0, 0], [0.05, 0.25, 0.28], [0.15, 0.3, 0.62], [0.3, 0.12, 0.85], [0.42, 0.18, 1.0], [0.38, 0.32, 0.95]].map((p) => [p[0] + T[0], p[1] + T[1], p[2] + T[2]]);
      for (let i = 0; i < tp.length - 1; i++) {
        const r0 = 0.13 * (1 - i / 5) + 0.035, r1 = 0.13 * (1 - (i + 1) / 5) + 0.035;
        S.limb(tp[i], tp[i + 1], r0, r1, { color: i % 2 ? dark : skin, bone: 2, k: 0.05 });
      }
    },
    eyes(b) {
      adultEyes(b, { spread: 0.25, r: 0.12, out: 0.35, flat: 0.75, lid: desat(0x9be33a, 0.35, -0.08), iris: 0xd99a2b, drop: [0.62, 0.66], slit: true, tilt: 0.2 });
    },
    tattoos: {
      torso: [
        { design: 'llamas', p: [0.33, 0.39, -0.5], n: [0.6, 0.7, -0.3], size: [0.15, 0.24], depth: 0.2, rot: 0.6 },
        { design: 'num77', p: [-0.43, 0.53, 0.02], n: [-1, 0.45, 0.35], size: [0.15, 0.15], depth: 0.16, rot: 0 },
      ],
      head: [{ design: 'bocaLadeada', p: [0, 0.96, -0.53], n: [0, 0, -1], size: [0.4, 0.12], depth: 0.12, rot: 0 }],
    },
    kart(b, ch) {
      wingSpoiler(b, 0x5f8f2a, ch.kartColor);
    },
  },
  // ------------------------------------------------------------- Mora, minera veterana
  // Jefa de cuadrilla: casco abollado con linterna, gafas subidas con un lente estrellado, corte en la
  // mejilla por un derrumbe, hollín en la cara, overol de mezclilla y "MINA 7" en el antebrazo.
  mora: {
    accent: 0x6e5a80,
    hub: 0x6e5a80,
    headPos: [0, 1.0, -0.03],
    eyesPos: [0, 0.05, -0.36],
    tailPos: [0, 0.1, 0.34],
    sculpt(S, furIn) {
      const fur = desat(furIn, 0.65, -0.12);
      const snout = desat(0xc9a9ec, 0.6, -0.08);
      const pink = desat(0xff7aa8, 0.5, -0.1);
      const shirt = 0x46403b, denim = 0x3b5068, helmet = desat(0xffc93c, 0.3, -0.12), metal = 0x4a4f5e;
      const soot = 0x2a2626;
      const H = this.headPos;
      const hp = (x, y, z) => [x + H[0], y + H[1], z + H[2]];
      // tronco: camisa oscura, overol de mezclilla con tirantes y hebillas
      S.ellipsoid([0, 0.3, 0.03], [0.43, 0.42, 0.37], { color: shirt, mat: 2, k: 0.08 });
      for (const sx of [-1, 1]) S.ellipsoid([sx * 0.21, 0.54, 0.05], [0.18, 0.1, 0.14], { color: shirt, mat: 2, k: 0.1 });
      S.paint((x, y, z) => Math.max(Math.abs(x) - 0.2, y - 0.56, z + 0.1), { color: denim, mat: 2, soft: 0.012 });
      for (const sx of [-1, 1]) {
        S.paint(strip([[sx * 0.15, 0.55, -0.36], [sx * 0.19, 0.66, -0.05], [sx * 0.15, 0.55, 0.36]], 0.04), { color: denim, mat: 2, soft: 0.01 });
        S.sphere([sx * 0.15, 0.555, -0.36], 0.026, { color: 0x9aa1aa, mat: 3, k: 0.006 });
      }
      S.limb([0, 0.5, 0.02], [0, 0.85, -0.03], 0.15, 0.14, { color: fur, k: 0.08 });
      // cabeza y hocico largo con la nariz de estrella
      S.ellipsoid(hp(0, 0, 0), [0.45, 0.41, 0.44], { color: fur, bone: 1, k: 0.1 });
      S.limb(hp(0, -0.12, -0.3), hp(0, -0.15, -0.55), 0.17, 0.11, { color: snout, bone: 1, k: 0.06 });
      S.sphere(hp(0, -0.15, -0.64), 0.05, { color: pink, bone: 1, k: 0.02 });
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        S.sphere(hp(Math.cos(a) * 0.075, -0.15 + Math.sin(a) * 0.07, -0.63), 0.03, { color: pink, bone: 1, k: 0.015 });
      }
      // ojos pequeños hundidos y cejas pobladas
      for (const sx of [-1, 1]) {
        S.carve('sphere', [hp(sx * 0.16, 0.05, -0.36), 0.085], { bone: 1, k: 0.02 });
        S.limb(hp(sx * 0.07, 0.15, -0.4), hp(sx * 0.25, 0.17, -0.33), 0.04, 0.03, { color: shade(fur, -0.1), bone: 1, k: 0.025 });
      }
      // hollín en mejillas y hocico
      for (const [c, r] of [[hp(-0.25, -0.12, -0.3), 0.09], [hp(0.08, -0.2, -0.45), 0.06], [hp(0.3, 0.02, -0.25), 0.06]]) {
        S.paint(ball(c, r), { color: soot, soft: 0.05 });
      }
      // casco de minera (brillante) con borde, cresta, abolladuras y linterna
      S.ellipsoid(hp(0, 0.18, 0.02), [0.49, 0.44, 0.49], { color: helmet, mat: 3, bone: 1, k: 0.012, above: H[1] + 0.17 });
      S.torus(hp(0, 0.19, 0.01), 0.5, 0.04, { color: shade(helmet, -0.05), mat: 3, bone: 1, k: 0.01 });
      S.limb(hp(0, 0.6, -0.25), hp(0, 0.63, 0.05), 0.035, 0.035, { color: shade(helmet, -0.05), mat: 3, bone: 1, k: 0.02 });
      S.limb(hp(0, 0.63, 0.05), hp(0, 0.56, 0.32), 0.035, 0.035, { color: shade(helmet, -0.05), mat: 3, bone: 1, k: 0.02 });
      for (const [c, r] of [[hp(0.27, 0.52, -0.18), 0.07], [hp(-0.33, 0.45, 0.12), 0.06], [hp(0.1, 0.6, 0.25), 0.05]]) {
        S.carve('sphere', [c, r], { bone: 1, k: 0.02 });
      }
      S.limb(hp(0, 0.42, -0.42), hp(0, 0.37, -0.53), 0.085, 0.095, { color: metal, mat: 3, bone: 1, k: 0.015 });
      S.ellipsoid(hp(0, 0.365, -0.56), [0.075, 0.075, 0.025], { color: 0xf2e2a0, mat: 3, bone: 1, k: 0.006, q: rot(-0.45) });
      // gafas subidas sobre el borde del casco
      for (const sx of [-1, 1]) {
        S.torus(hp(sx * 0.16, 0.3, -0.42), 0.085, 0.022, { color: 0x6b4a22, mat: 3, bone: 1, k: 0.01, q: rot(Math.PI / 2 - 0.5, sx * 0.3) });
        S.ellipsoid(hp(sx * 0.16, 0.3, -0.425), [0.08, 0.08, 0.018], { color: 0x5f7f8c, mat: 3, bone: 1, k: 0.005, q: rot(-0.5, sx * 0.3) });
      }
      // brazos con las mangas arremangadas y manos enormes de cavar
      sculptArms(S, { color: fur, r: [0.14, 0.115, 0.1, 0.085], hand(S2, hd, sx) {
        S2.ellipsoid(hd, [0.13, 0.09, 0.12], { color: snout, k: 0.04 });
        for (let f = 0; f < 4; f++) {
          const a = (f - 1.5) * 0.32;
          const base = [hd[0] + Math.sin(a) * 0.09, hd[1] + 0.05, hd[2] - Math.cos(a) * 0.08];
          S2.limb(base, [base[0] + Math.sin(a) * 0.04, base[1] - 0.02, base[2] - 0.1], 0.028, 0.008, { color: 0xe3d6b8, mat: 3, k: 0.01 });
        }
        void sx;
      } });
      for (const sx of [-1, 1]) {
        S.paint(strip([[sx * 0.384, 0.5, 0], [sx * 0.43, 0.37, -0.27]], 0.15), { color: shirt, mat: 2, soft: 0.012 });
        S.torus([sx * 0.432, 0.36, -0.29], 0.11, 0.03, { color: shade(shirt, 0.05), mat: 2, k: 0.02, q: rot(1.1, 0, -sx * 0.15) });
      }
      S.sphere(this.tailPos, 0.06, { color: pink, bone: 2, k: 0.04 });
    },
    eyes(b) {
      adultEyes(b, { spread: 0.16, r: 0.075, out: 0.2, lid: desat(0x8e5cc4, 0.65, -0.12), iris: 0x3a2a20, drop: [0.55, 0.6], tilt: 0.15 });
    },
    tattoos: {
      torso: [{ design: 'picoPala', p: [0.36, 0.42, -0.5], n: [0.55, 0.75, -0.3], size: [0.17, 0.17], depth: 0.2, rot: 0.6 }],
      head: [
        { design: 'cortada', p: [0.27, 0.92, -0.31], n: [0.6, -0.1, -0.8], size: [0.17, 0.17], depth: 0.12, rot: 0 },
        { design: 'grieta', p: [0.16, 1.3, -0.47], n: [0.2, 0.5, -1], size: [0.16, 0.16], depth: 0.06, rot: 0 },
        { design: 'bocaSeria', p: [0, 0.8, -0.52], n: [0, -0.5, -1], size: [0.15, 0.075], depth: 0.1, rot: 0 },
      ],
    },
    kart(b) {
      // taladro delantero, ya gastado
      b.add(new THREE.CylinderGeometry(0.16, 0.2, 0.18, 9), 0x4a4f5e, { p: [0, 0.48, -1.5], r: [Math.PI / 2, 0, 0], mat: 'metal' });
      b.add(cone(0.18, 0.62, 12), 0xa9a59c, { p: [0, 0.48, -1.88], r: [-Math.PI / 2, 0, 0], mat: 'metal' });
      for (let i = 0; i < 4; i++) {
        const r = 0.17 - i * 0.04;
        b.add(new THREE.TorusGeometry(r, 0.022, 4, 10), 0x9c7a3c, { p: [0, 0.48, -1.66 - i * 0.12], r: [0.2, 0, 0], mat: 'metal' });
      }
      // linterna sobre el motor
      b.add(new THREE.CylinderGeometry(0.035, 0.035, 0.45, 8), 0x3a3f4f, { p: [0.3, 1.05, 1.15] });
      b.add(rbox(0.16, 0.2, 0.16, 0.04), 0xc9a23a, { p: [0.3, 1.32, 1.15], mat: 'gloss' });
      b.add(sph(0.06, 10, 8), 0xfff3a6, { p: [0.3, 1.32, 1.06], mat: 'glow' });
    },
  },
  // ------------------------------------------------------------- Chispa, piloto de rally
  // Presumida y sin un rasguño (nunca se ha estrellado): chaqueta de rally con parches y franjas,
  // guantes de piloto, gafas en la frente, aretes en la oreja izquierda y media sonrisa.
  chispa: {
    accent: 0xe8e2d4,
    hub: 0xd9a441,
    headPos: [0, 1.0, -0.03],
    eyesPos: [0, 0.07, -0.34],
    tailPos: [0, 0.16, 0.32],
    sculpt(S, furIn) {
      const fur = desat(furIn, 0.3, -0.06);
      const cream = 0xeadfc8;
      const tip = 0x2b1d14;
      const jacket = 0x8f2f33, stripe = 0xe8e2d4, glove = 0x1f1c1c;
      const H = this.headPos;
      const hp = (x, y, z) => [x + H[0], y + H[1], z + H[2]];
      // chaqueta de rally con cuello alto y dos franjas
      S.ellipsoid([0, 0.3, 0.03], [0.4, 0.42, 0.35], { color: jacket, mat: 2, k: 0.08 });
      for (const sx of [-1, 1]) {
        S.ellipsoid([sx * 0.2, 0.54, 0.05], [0.17, 0.1, 0.13], { color: jacket, mat: 2, k: 0.1 });
        // franja vertical solo sobre el pecho (no en brazos ni cuello)
        S.paint((x, y, z) => Math.max(Math.abs(x - sx * 0.1) - 0.028, z + 0.05, y - 0.64, -0.05 - y, Math.hypot(x / 0.4, (y - 0.3) / 0.42, (z - 0.03) / 0.35) - 1.08), { color: stripe, mat: 2, soft: 0.008 });
      }
      S.torus([0, 0.62, 0.0], 0.15, 0.045, { color: jacket, mat: 2, k: 0.04, q: rot(0.15) });
      S.limb([0, 0.5, 0.02], [0, 0.85, -0.03], 0.13, 0.12, { color: fur, k: 0.07 });
      S.paint((x, y, z) => Math.max(Math.abs(x) - 0.07, z + 0.02, -0.26 - z, y - 0.95, 0.6 - y), { color: cream, soft: 0.03 });
      // cabeza: hocico largo, mejillas con mechones, orejas altas de punta oscura
      S.ellipsoid(hp(0, 0, 0), [0.44, 0.4, 0.42], { color: fur, bone: 1, k: 0.1 });
      S.limb(hp(0, -0.07, -0.28), hp(0, -0.12, -0.66), 0.2, 0.06, { color: fur, bone: 1, k: 0.07 });
      S.paint((x, y, z) => Math.max(y - (H[1] - 0.1), z - (H[2] - 0.2), H[1] - 0.32 - y, (H[2] - 0.62) - z), { color: cream, soft: 0.03 });
      S.ellipsoid(hp(0, -0.11, -0.7), [0.075, 0.06, 0.06], { color: 0x1b1716, mat: 3, bone: 1, k: 0.02 });
      for (const sx of [-1, 1]) {
        S.ellipsoid(hp(sx * 0.26, -0.16, -0.2), [0.18, 0.13, 0.15], { color: cream, bone: 1, k: 0.06 });
        S.limb(hp(sx * 0.36, -0.18, -0.14), hp(sx * 0.5, -0.25, -0.06), 0.08, 0.015, { color: cream, bone: 1, k: 0.04 });
        const base = hp(sx * 0.2, 0.28, 0.03), top = hp(sx * 0.32, 0.72, 0.06);
        S.limb(base, top, 0.15, 0.02, { color: fur, bone: 1, k: 0.06 });
        S.paint(ball(hp(sx * 0.3, 0.64, 0.05), 0.1), { color: tip, soft: 0.02 });
        S.carve('sphere', [hp(sx * 0.16, 0.07, -0.34), 0.1], { bone: 1, k: 0.02 });
      }
      // aretes: tres argollitas en la oreja izquierda
      for (let i = 0; i < 3; i++) {
        S.torus(hp(-0.32 + i * 0.02, 0.36 + i * 0.09, -0.05), 0.045, 0.02, { color: 0xd8c27a, mat: 3, bone: 1, k: 0.004, q: rot(0, 0, Math.PI / 2 - 0.3) });
      }
      // gafas de rally en la frente, con su correa
      for (const sx of [-1, 1]) {
        S.torus(hp(sx * 0.14, 0.31, -0.36), 0.09, 0.036, { color: 0x3a3f4f, mat: 3, bone: 1, k: 0.01, q: rot(Math.PI / 2 - 0.6, sx * 0.2) });
        S.ellipsoid(hp(sx * 0.14, 0.31, -0.365), [0.08, 0.08, 0.032], { color: 0x6fa9c2, mat: 3, bone: 1, k: 0.005, q: rot(-0.6, sx * 0.2) });
      }
      // brazos con mangas de la chaqueta y guantes de piloto
      sculptArms(S, { color: jacket, sh: 0.33, el: 0.4, r: [0.13, 0.105, 0.09, 0.08], hand(S2, hd, sx, wr) {
        S2.sphere(wr, 0.09, { color: glove, mat: 2, k: 0.02 });
        S2.ellipsoid(hd, [0.105, 0.085, 0.1], { color: glove, mat: 2, k: 0.03 });
        for (let f = 0; f < 4; f++) {
          const a = (f - 1.5) * 0.35;
          S2.sphere([hd[0] + Math.sin(a) * 0.075, hd[1] + 0.065, hd[2] - Math.cos(a) * 0.06], 0.036, { color: glove, mat: 2, k: 0.015 });
        }
        void sx;
      } });
      for (const sx of [-1, 1]) S.paint((x, y, z) => (Math.sign(x) === sx ? Math.hypot(x - sx * 0.384, y - 0.5, z) - 0.12 : 1), { color: jacket, mat: 2, soft: 0.01 });
      // cola esponjosa con punta blanca (hueso 2)
      const T = this.tailPos;
      const tp = [[0, 0, 0], [0.02, 0.18, 0.3], [0.1, 0.45, 0.55], [0.18, 0.78, 0.6], [0.2, 0.98, 0.45]].map((p) => [p[0] + T[0], p[1] + T[1], p[2] + T[2]]);
      const rad = (t) => 0.07 + Math.sin(t * Math.PI) * 0.09;
      for (let i = 0; i < tp.length - 1; i++) {
        S.limb(tp[i], tp[i + 1], rad(i / 4), rad((i + 1) / 4) + (i === 3 ? 0.03 : 0), { color: i === 3 ? cream : fur, bone: 2, k: 0.08 });
      }
    },
    eyes(b) {
      adultEyes(b, { spread: 0.16, r: 0.1, out: 0.2, lid: desat(0xff8c2b, 0.3, -0.06), iris: 0x8a9a3a, drop: [0.45, 0.55], slit: true, tilt: 0.3 });
    },
    tattoos: {
      // no son tatuajes: los parches de la chaqueta usan el mismo sistema de calcomanías
      torso: [
        { design: 'parcheBandera', p: [-0.2, 0.42, -0.33], n: [-0.3, 0.2, -1], size: [0.15, 0.15], depth: 0.12, rot: 0 },
        { design: 'parcheRally', p: [0.42, 0.53, -0.02], n: [1, 0.55, -0.1], size: [0.14, 0.14], depth: 0.14, rot: 0 },
      ],
      head: [{ design: 'bocaLadeada', p: [0, 0.85, -0.5], n: [0, -0.7, -1], size: [0.22, 0.08], depth: 0.14, rot: 0 }],
    },
    kart(b, ch) {
      // aleta trasera y llamitas pintadas
      const fin = new THREE.Shape();
      fin.moveTo(0, 0); fin.lineTo(0.55, 0); fin.quadraticCurveTo(0.6, 0.45, 0.15, 0.7); fin.lineTo(0, 0);
      const finGeo = new THREE.ExtrudeGeometry(fin, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 });
      b.add(finGeo, shade(ch.kartColor, -0.12), { p: [-0.04, 0.88, 0.9], r: [0, Math.PI / 2, 0], mat: 'gloss' });
      for (const sx of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          b.add(cone(0.07, 0.32 - i * 0.06, 3), i % 2 ? 0xd9a441 : 0xc8642a, {
            p: [sx * 0.81, 0.52 + (i - 1) * 0.07, -0.1 + i * 0.05], r: [Math.PI / 2 + 0.1, 0, sx * Math.PI / 2], s: [1, 1, 0.3], mat: 'gloss',
          });
        }
      }
    },
  },
  // ------------------------------------------------------------- Nilo, ex acróbata de circo
  // Rana seria y fibrosa: cinta en las muñecas, carpa koi entre olas en la espalda (asoma sobre el
  // respaldo, se ve desde la cámara de carrera), mirada de quien ya se cayó del trapecio.
  nilo: {
    headPos: [0, 0.98, -0.03],
    eyesPos: [0, 0.25, -0.22],
    tailPos: [0, 0, 0.3],
    sculpt(S, furIn) {
      const skin = desat(furIn, 0.45, -0.1), belly = desat(0xfff1a8, 0.5, -0.1), spot = shade(skin, -0.14);
      const tape = 0xd8d4c8;
      const hp = headSpace(this.headPos);
      torsoBase(S, { color: skin, mat: 0, r: [0.42, 0.4, 0.36], neck: skin, neckR: 0.19 });
      S.paint((x, y, z) => Math.max(Math.hypot(x / 0.3, (y - 0.3) / 0.36) - 1, z + 0.12, torsoShell()(x, y, z)), { color: belly, soft: 0.03 });
      S.ellipsoid(hp(0, 0, 0), [0.55, 0.3, 0.46], { color: skin, bone: 1, k: 0.12 });
      S.ellipsoid(hp(0, -0.1, -0.06), [0.5, 0.19, 0.45], { color: belly, bone: 1, k: 0.05 });
      for (const sx of [-1, 1]) {
        S.sphere(hp(sx * 0.24, 0.2, -0.13), 0.17, { color: skin, bone: 1, k: 0.06 });
        S.limb(hp(sx * 0.13, 0.36, -0.25), hp(sx * 0.36, 0.34, -0.17), 0.05, 0.04, { color: spot, bone: 1, k: 0.04 });
        S.carve('sphere', [hp(sx * 0.24, 0.25, -0.22), 0.125], { bone: 1, k: 0.02 });
        S.paint(ball(hp(sx * 0.06, 0.06, -0.45), 0.02), { color: spot, soft: 0.008 });
      }
      for (const [c, r] of [[hp(0.3, 0.16, 0.18), 0.06], [hp(-0.28, 0.18, 0.22), 0.05], [hp(0, 0.27, 0.1), 0.055], [[0.2, 0.42, 0.26], 0.06], [[-0.22, 0.3, 0.3], 0.06], [[0.36, 0.44, -0.12], 0.04]]) {
        S.paint(ball(c, r), { color: spot, soft: 0.015 });
      }
      sculptArms(S, { color: skin, sh: 0.34, el: 0.41, r: [0.13, 0.105, 0.085, 0.072], hand(S2, hd, sx, wr) {
        S2.sphere(wr, 0.088, { color: tape, mat: 2, k: 0.015 });
        S2.sphere(hd, 0.085, { color: skin, k: 0.03 });
        for (let f = 0; f < 3; f++) {
          const a = (f - 1) * 0.45;
          S2.sphere([hd[0] + Math.sin(a) * 0.08, hd[1] + 0.05, hd[2] - Math.cos(a) * 0.08], 0.048, { color: desat(0xffb703, 0.45, -0.1), k: 0.02 });
        }
        void sx;
      } });
    },
    eyes(b) {
      adultEyes(b, { spread: 0.24, r: 0.11, out: 0.3, flat: 0.8, lid: desat(0x3a86ff, 0.45, -0.1), iris: 0xb08a2a, drop: [0.55, 0.6], tilt: 0.15 });
    },
    tattoos: {
      torso: [{ design: 'koi', p: [0, 0.6, 0.26], n: [0, 0.6, 1], size: [0.3, 0.3], depth: 0.2, rot: 0 }],
      head: [{ design: 'bocaSeria', p: [0, 0.96, -0.5], n: [0, 0, -1], size: [0.44, 0.1], depth: 0.12, rot: 0 }],
    },
  },

  // ------------------------------------------------------------- Kiko, contrabandista
  // Mapache de gorro de lana y chaqueta militar: oreja mordida, corte en la nariz, diente de oro,
  // palillo en la boca y el conteo de días tatuado en el antebrazo.
  kiko: {
    headPos: [0, 1.0, -0.03],
    eyesPos: [0, 0.06, -0.36],
    tailPos: [0, 0.14, 0.32],
    sculpt(S, furIn) {
      const fur = desat(furIn, 0.4, -0.08), mask = 0x24262e, white = 0xd8d6d0, jacket = 0x4b5136, cap = 0x2b2a30;
      const H = this.headPos, hp = headSpace(H);
      torsoBase(S, { color: jacket, neck: fur });
      S.torus([0, 0.62, 0], 0.16, 0.05, { color: shade(jacket, -0.04), mat: 2, k: 0.04, q: rot(0.15) });
      S.ellipsoid(hp(0, 0, 0), [0.47, 0.42, 0.45], { color: fur, bone: 1, k: 0.1 });
      S.limb(hp(0, -0.1, -0.3), hp(0, -0.13, -0.56), 0.15, 0.08, { color: white, bone: 1, k: 0.06 });
      S.ellipsoid(hp(0, -0.11, -0.62), [0.065, 0.05, 0.05], { color: 0x1b1a1c, mat: 3, bone: 1, k: 0.02 });
      for (const sx of [-1, 1]) {
        S.limb(hp(sx * 0.36, -0.08, -0.1), hp(sx * 0.52, -0.16, -0.02), 0.1, 0.02, { color: white, bone: 1, k: 0.04 });
        S.limb(hp(sx * 0.33, 0.28, 0.02), hp(sx * 0.48, 0.5, 0.03), 0.13, 0.03, { color: fur, bone: 1, k: 0.05 });
        S.paint(ball(hp(sx * 0.15, 0.22, -0.37), 0.055), { color: white, soft: 0.015 });
        S.carve('sphere', [hp(sx * 0.16, 0.06, -0.36), 0.09], { bone: 1, k: 0.02 });
      }
      S.carve('sphere', [hp(-0.5, 0.47, 0.0), 0.06], { bone: 1, k: 0.01 }); // mordida en la oreja izquierda
      // antifaz oscuro sobre los ojos
      S.paint((x, y, z) => Math.max(Math.abs(y - (H[1] + 0.06)) - 0.1 + Math.abs(x) * 0.15, z - (H[2] - 0.15), Math.abs(x) - 0.36), { color: mask, soft: 0.02 });
      // gorro de lana con borde enrollado
      S.ellipsoid(hp(0, 0.12, 0.03), [0.5, 0.42, 0.5], { color: cap, mat: 2, bone: 1, k: 0.015, above: H[1] + 0.22 });
      S.torus(hp(0, 0.23, 0.03), 0.47, 0.055, { color: shade(cap, 0.04), mat: 2, bone: 1, k: 0.015 });
      // diente de oro y palillo
      S.sphere(hp(0.04, -0.2, -0.5), 0.026, { color: 0xd4af37, mat: 3, bone: 1, k: 0.004 });
      S.limb(hp(-0.05, -0.2, -0.52), hp(-0.2, -0.17, -0.62), 0.02, 0.016, { color: 0xd8b98a, bone: 1, k: 0.004 });
      sculptArms(S, { color: jacket, hand(S2, hd) {
        S2.ellipsoid(hd, [0.1, 0.08, 0.1], { color: 0x3a3c44, k: 0.03 });
        for (let f = 0; f < 5; f++) {
          const a = (f - 2) * 0.3;
          S2.sphere([hd[0] + Math.sin(a) * 0.08, hd[1] + 0.06, hd[2] - Math.cos(a) * 0.06], 0.032, { color: 0x3a3c44, k: 0.015 });
        }
      } });
      bareForearms(S, fur);
      sculptTail(S, this.tailPos, [[0, 0, 0], [-0.05, 0.25, 0.3], [-0.2, 0.45, 0.62], [-0.38, 0.6, 0.78], [-0.5, 0.8, 0.75]],
        (t) => 0.08 + Math.sin(t * Math.PI * 0.9) * 0.08, (i) => (i % 2 ? 0x34383f : 0x9aa1ab), { n: 8 });
    },
    eyes(b) {
      adultEyes(b, { spread: 0.16, r: 0.085, out: 0.2, lid: mixLid(0x8d99ae), iris: 0x5a3a1c, drop: [0.6, 0.55], tilt: 0.28 });
    },
    tattoos: {
      torso: [{ design: 'conteo', ...RIGHT_FOREARM, size: [0.15, 0.15], depth: 0.2 }],
      head: [
        { design: 'cortada', p: [0.03, 0.97, -0.56], n: [0, 0.6, -1], size: [0.11, 0.11], depth: 0.1, rot: 0.5 },
        { design: 'bocaLadeada', p: [0, 0.8, -0.55], n: [0, -0.5, -1], size: [0.16, 0.07], depth: 0.1, rot: 0 },
      ],
    },
  },

  // ------------------------------------------------------------- Pipo, veterano polar
  // Pingüino de expediciones: gorro de lana gastado sin pompón, bufanda raída, pico astillado y
  // ancla con brújula tatuada en la aleta.
  pipo: {
    headPos: [0, 1.0, -0.03],
    eyesPos: [0, 0.08, -0.37],
    tailPos: [0, 0.02, 0.34],
    sculpt(S) {
      const body = 0x1f2a3a, white = 0xd9d6cc, beak = desat(0xff9f1c, 0.45, -0.12), cap = 0x5a6b78, scarf = 0x7a8fa0;
      const H = this.headPos, hp = headSpace(H);
      torsoBase(S, { color: body, mat: 0, neck: body, neckR: 0.17 });
      S.paint((x, y, z) => Math.max(Math.hypot(x / 0.3, (y - 0.32) / 0.4) - 1, z + 0.1, torsoShell()(x, y, z)), { color: white, soft: 0.03 });
      S.ellipsoid(hp(0, 0, 0), [0.45, 0.43, 0.45], { color: body, bone: 1, k: 0.1 });
      // antifaz blanco: dos lóbulos sobre los ojos y la barbilla
      for (const [c, r] of [[hp(-0.15, 0.06, -0.3), 0.2], [hp(0.15, 0.06, -0.3), 0.2], [hp(0, -0.14, -0.27), 0.24]]) {
        S.paint((x, y, z) => Math.max(ball(c, r)(x, y, z), z - (H[2] - 0.12)), { color: white, soft: 0.02 });
      }
      // pico con la punta astillada
      S.limb(hp(0, -0.03, -0.38), hp(0, -0.08, -0.64), 0.11, 0.03, { color: beak, mat: 3, bone: 1, k: 0.04 });
      S.limb(hp(0, -0.11, -0.38), hp(0, -0.14, -0.56), 0.08, 0.03, { color: shade(beak, -0.08), mat: 3, bone: 1, k: 0.03 });
      S.carve('sphere', [hp(0.05, -0.06, -0.6), 0.045], { bone: 1, k: 0.01 });
      for (const sx of [-1, 1]) S.carve('sphere', [hp(sx * 0.15, 0.08, -0.37), 0.088], { bone: 1, k: 0.02 });
      // gorro gastado y bufanda raída
      S.ellipsoid(hp(0, 0.12, 0.02), [0.49, 0.44, 0.49], { color: cap, mat: 2, bone: 1, k: 0.015, above: H[1] + 0.2 });
      S.torus(hp(0, 0.21, 0.02), 0.46, 0.055, { color: shade(cap, -0.04), mat: 2, bone: 1, k: 0.015 });
      S.carve('sphere', [hp(0.3, 0.45, 0.15), 0.05], { bone: 1, k: 0.01 }); // agujero en el gorro
      S.torus([0, 0.66, -0.01], 0.17, 0.07, { color: scarf, mat: 2, k: 0.03, q: rot(0.12) });
      S.limb([0.12, 0.62, -0.18], [0.18, 0.36, -0.3], 0.065, 0.055, { color: scarf, mat: 2, k: 0.03 });
      for (let i = 0; i < 4; i++) S.limb([0.13 + i * 0.03, 0.34, -0.3], [0.12 + i * 0.035, 0.27, -0.31], 0.018, 0.012, { color: scarf, mat: 2, k: 0.008 });
      // aletas
      sculptArms(S, { color: body, r: [0.12, 0.1, 0.085, 0.07], hand(S2, hd, sx) {
        S2.ellipsoid(hd, [0.13, 0.05, 0.13], { color: body, k: 0.03, q: rot(0, 0, sx * 0.3) });
      } });
      S.limb([0, 0.05, 0.36], [0, -0.05, 0.5], 0.08, 0.02, { color: body, bone: 2, k: 0.04 });
    },
    eyes(b) {
      adultEyes(b, { spread: 0.15, r: 0.08, out: 0.2, lid: 0x1f2a3a, iris: 0x2a2626, drop: [0.62, 0.6], tilt: 0.18 });
    },
    tattoos: {
      torso: [{ design: 'ancla', ...RIGHT_UPPERARM, p: [0.47, 0.44, -0.16], size: [0.18, 0.18], depth: 0.3 }],
      head: [{ design: 'bocaSeria', p: [0, 0.87, -0.55], n: [0, -0.4, -1], size: [0.14, 0.06], depth: 0.1, rot: 0 }],
    },
  },

  // ------------------------------------------------------------- Lila, mecánica de motocross
  // Coneja de overol con grasa: bandana en vez de lazo, varios piercings en la oreja derecha y una
  // zanahoria old school con cinta "TURBO" en el antebrazo.
  lila: {
    headPos: [0, 1.0, -0.03],
    eyesPos: [0, 0.07, -0.325],
    tailPos: [0, 0.1, 0.36],
    sculpt(S, furIn) {
      const fur = desat(furIn, 0.6, -0.15), inner = desat(0xff8fab, 0.5, -0.12), suit = 0x5b6b7a, grease = 0x2a2828, band = 0x2f3e5e;
      const H = this.headPos, hp = headSpace(H);
      torsoBase(S, { color: suit, neck: fur, r: [0.4, 0.42, 0.35] });
      S.paint((x, y, z) => Math.max(Math.abs(x) - 0.014, z + 0.1, y - 0.62, -y), { color: 0x2a2f36, mat: 3, soft: 0.006 }); // cremallera
      S.ellipsoid(hp(0, 0, 0), [0.42, 0.4, 0.42], { color: fur, bone: 1, k: 0.1 });
      for (const sx of [-1, 1]) {
        S.ellipsoid(hp(sx * 0.1, -0.14, -0.33), [0.12, 0.1, 0.1], { color: 0xe3ddd2, bone: 1, k: 0.05 });
        S.ellipsoid(hp(sx * 0.025, -0.25, -0.38), [0.024, 0.04, 0.016], { color: 0xf2efe6, bone: 1, k: 0.005 });
        // orejas largas con el interior pintado
        const a = hp(sx * 0.14, 0.3, 0.05), b = hp(sx * 0.24, 0.95, 0.12);
        S.limb(a, b, 0.1, 0.065, { color: fur, bone: 1, k: 0.05 });
        S.paint((x, y, z) => Math.max(strip([a, b], 0.075)(x, y, z), z - (a[2] - 0.03)), { color: inner, soft: 0.015 });
        S.carve('sphere', [hp(sx * 0.15, 0.07, -0.325), 0.095], { bone: 1, k: 0.02 });
      }
      S.ellipsoid(hp(0, -0.08, -0.43), [0.045, 0.035, 0.03], { color: inner, mat: 3, bone: 1, k: 0.01 });
      for (let i = 0; i < 4; i++) {
        S.torus(hp(0.27 + i * 0.005, 0.45 + i * 0.1, 0.08 + i * 0.005), 0.035, 0.016, { color: 0xc8ccd2, mat: 3, bone: 1, k: 0.003, q: rot(0, 0, Math.PI / 2) });
      }
      // bandana con nudo atrás
      S.torus(hp(0, 0.17, 0.02), 0.41, 0.05, { color: band, mat: 2, bone: 1, k: 0.012, q: rot(0.25) });
      S.sphere(hp(0, 0.12, 0.44), 0.065, { color: band, mat: 2, bone: 1, k: 0.02 });
      for (const sx of [-1, 1]) S.limb(hp(0, 0.1, 0.46), hp(sx * 0.1, -0.1, 0.52), 0.045, 0.025, { color: band, mat: 2, bone: 1, k: 0.015 });
      // grasa en la mejilla y el pecho
      S.paint(ball(hp(0.22, -0.1, -0.32), 0.05), { color: grease, soft: 0.035 });
      S.paint(ball([0.15, 0.36, -0.33], 0.06), { color: grease, soft: 0.04 });
      sculptArms(S, { color: suit, sh: 0.34, el: 0.41, r: [0.13, 0.105, 0.088, 0.075], hand(S2, hd) {
        S2.ellipsoid(hd, [0.095, 0.08, 0.1], { color: fur, k: 0.03 });
        for (let f = 0; f < 4; f++) {
          const a = (f - 1.5) * 0.33;
          S2.sphere([hd[0] + Math.sin(a) * 0.075, hd[1] + 0.06, hd[2] - Math.cos(a) * 0.06], 0.034, { color: fur, k: 0.015 });
        }
      } });
      bareForearms(S, fur, 0.1);
      S.sphere(this.tailPos, 0.1, { color: 0xe3ddd2, bone: 2, k: 0.04 });
    },
    eyes(b) {
      adultEyes(b, { spread: 0.15, r: 0.085, out: 0.2, flat: 0.55, lid: desat(0xf4c6dc, 0.6, -0.15), iris: 0x5a4a7a, drop: [0.45, 0.5], tilt: 0.25 });
    },
    tattoos: {
      torso: [{ design: 'zanahoria', ...RIGHT_FOREARM, size: [0.15, 0.15], depth: 0.2 }],
      head: [{ design: 'bocaLadeada', p: [0, 0.77, -0.43], n: [0, -0.4, -1], size: [0.15, 0.06], depth: 0.1, rot: 0 }],
    },
  },

  // ------------------------------------------------------------- Toto, ex tanquista
  // El mayor de la parrilla: caparazón agrietado con parches soldados y remaches, cejas blancas
  // pobladas, gafas de soldador y una insignia militar ya desvanecida en el brazo.
  toto: {
    headPos: [0, 1.02, -0.06],
    eyesPos: [0, 0.06, -0.36],
    tailPos: [0, 0.0, 0.5],
    sculpt(S, furIn) {
      const skin = desat(furIn, 0.5, -0.1), light = shade(skin, 0.1), shell = 0x5a4632, plast = 0xb8a57a, metal = 0x6a6e74;
      const H = this.headPos, hp = headSpace(H);
      torsoBase(S, { color: skin, mat: 0, neck: skin, neckR: 0.13 });
      S.paint((x, y, z) => Math.max(Math.hypot(x / 0.32, (y - 0.3) / 0.4) - 1, z + 0.1, torsoShell()(x, y, z)), { color: plast, mat: 2, soft: 0.02 });
      // caparazón: domo con surcos, grietas y parches soldados
      S.ellipsoid([0, 0.42, 0.24], [0.5, 0.48, 0.32], { color: shell, mat: 2, k: 0.04 });
      for (const y of [0.3, 0.55]) S.carve('limb', [[-0.45, y, 0.5], [0.45, y, 0.5], 0.028, 0.028], { k: 0.01 });
      S.carve('limb', [[0, 0.1, 0.55], [0, 0.85, 0.5], 0.028, 0.028], { k: 0.01 });
      S.carve('limb', [[-0.3, 0.75, 0.42], [-0.18, 0.62, 0.53], 0.024, 0.02], { k: 0.008 });
      S.carve('limb', [[-0.18, 0.62, 0.53], [-0.24, 0.45, 0.55], 0.02, 0.016], { k: 0.008 });
      for (const [c, q] of [[[0.24, 0.66, 0.46], rot(-0.6, 0.4)], [[-0.3, 0.22, 0.48], rot(0.2, -0.5)]]) {
        S.ellipsoid(c, [0.11, 0.09, 0.03], { color: metal, mat: 3, k: 0.01, q });
        for (const [dx, dy] of [[-0.07, -0.05], [0.07, -0.05], [-0.07, 0.05], [0.07, 0.05]]) {
          S.sphere([c[0] + dx, c[1] + dy, c[2] + 0.02], 0.022, { color: shade(metal, 0.1), mat: 3, k: 0.004 });
        }
      }
      // cabeza: hocico de pico, fosas, cejas blancas y gafas de soldador
      S.ellipsoid(hp(0, 0, 0), [0.4, 0.36, 0.42], { color: skin, bone: 1, k: 0.1 });
      S.ellipsoid(hp(0, -0.08, -0.32), [0.22, 0.17, 0.18], { color: light, bone: 1, k: 0.06 });
      for (const sx of [-1, 1]) {
        S.paint(ball(hp(sx * 0.05, -0.02, -0.49), 0.02), { color: shade(skin, -0.2), soft: 0.008 });
        S.carve('sphere', [hp(sx * 0.15, 0.06, -0.36), 0.09], { bone: 1, k: 0.02 });
        S.limb(hp(sx * 0.06, 0.16, -0.38), hp(sx * 0.24, 0.2, -0.31), 0.05, 0.04, { color: 0xe8e4da, bone: 1, k: 0.02 });
        S.limb(hp(sx * 0.24, 0.2, -0.31), hp(sx * 0.31, 0.14, -0.26), 0.035, 0.015, { color: 0xe8e4da, bone: 1, k: 0.015 });
        S.torus(hp(sx * 0.13, 0.27, -0.33), 0.08, 0.03, { color: 0x8a6a2a, mat: 3, bone: 1, k: 0.01, q: rot(Math.PI / 2 - 0.6, sx * 0.25) });
        S.ellipsoid(hp(sx * 0.13, 0.27, -0.335), [0.07, 0.07, 0.025], { color: 0x2f4a3a, mat: 3, bone: 1, k: 0.005, q: rot(-0.6, sx * 0.25) });
      }
      S.torus(hp(0, 0.24, 0.0), 0.38, 0.03, { color: 0x3a2a1e, mat: 2, bone: 1, k: 0.01, q: rot(0.3) });
      sculptArms(S, { color: skin, hand(S2, hd) {
        S2.ellipsoid(hd, [0.11, 0.085, 0.11], { color: skin, k: 0.03 });
        for (let f = 0; f < 3; f++) {
          const a = (f - 1) * 0.4;
          const b0 = [hd[0] + Math.sin(a) * 0.08, hd[1] + 0.05, hd[2] - Math.cos(a) * 0.08];
          S2.limb(b0, [b0[0], b0[1] - 0.02, b0[2] - 0.06], 0.026, 0.01, { color: 0xd9ceb0, mat: 3, k: 0.01 });
        }
      } });
      S.limb([0, 0.02, 0.48], [0, -0.06, 0.62], 0.07, 0.02, { color: skin, bone: 2, k: 0.04 });
    },
    eyes(b) {
      adultEyes(b, { spread: 0.15, r: 0.085, out: 0.2, lid: desat(0x7cb518, 0.5, -0.1), iris: 0x3a2a1a, drop: [0.62, 0.6], tilt: 0.12 });
    },
    tattoos: {
      torso: [{ design: 'insignia', ...RIGHT_UPPERARM, p: [0.5, 0.43, -0.16], size: [0.18, 0.18], depth: 0.3 }],
      head: [{ design: 'bocaSeria', p: [0, 0.86, -0.5], n: [0, -0.4, -1], size: [0.18, 0.08], depth: 0.1, rot: 0 }],
    },
  },

  // ------------------------------------------------------------- Rufo, prestamista de barrio
  // Cerdo con chaleco y sombrero de ala corta: cadena gruesa de oro, anillos, diente de oro, corte en
  // el hocico y "$" con un dado tatuados en los nudillos de la mano derecha.
  rufo: {
    headPos: [0, 1.0, -0.04],
    eyesPos: [0, 0.07, -0.37],
    tailPos: [0, 0.1, 0.38],
    sculpt(S, furIn) {
      const skin = desat(furIn, 0.55, -0.12), snout = shade(skin, 0.06), shirt = 0xd6d0c2, vest = 0x3a2f2a, hat = 0x2b2826, gold = 0xc9a23a;
      const H = this.headPos, hp = headSpace(H);
      torsoBase(S, { color: shirt, neck: skin, r: [0.48, 0.44, 0.4], neckR: 0.17 });
      S.paint((x, y, z) => Math.max(0.09 - Math.abs(x), torsoShell([0.48, 0.44, 0.4], 1.06)(x, y, z), y - 0.62), { color: vest, mat: 2, soft: 0.01 });
      S.ellipsoid(hp(0, 0, 0), [0.47, 0.43, 0.45], { color: skin, bone: 1, k: 0.1 });
      for (const sx of [-1, 1]) {
        S.ellipsoid(hp(sx * 0.22, -0.16, -0.15), [0.2, 0.17, 0.2], { color: skin, bone: 1, k: 0.1 });
        S.limb(hp(sx * 0.28, 0.3, -0.02), hp(sx * 0.4, 0.4, -0.2), 0.1, 0.02, { color: skin, bone: 1, k: 0.04 });
        S.carve('sphere', [hp(sx * 0.05, -0.08, -0.56), 0.035], { bone: 1, k: 0.01 });
        S.carve('sphere', [hp(sx * 0.16, 0.07, -0.37), 0.09], { bone: 1, k: 0.02 });
        S.limb(hp(sx * 0.07, 0.18, -0.4), hp(sx * 0.25, 0.2, -0.32), 0.035, 0.03, { color: shade(skin, -0.2), bone: 1, k: 0.02 });
      }
      S.limb(hp(0, -0.08, -0.38), hp(0, -0.08, -0.52), 0.16, 0.15, { color: snout, bone: 1, k: 0.04 });
      // sombrero de ala corta con cinta
      S.ellipsoid(hp(0, 0.38, 0.02), [0.32, 0.22, 0.32], { color: hat, mat: 2, bone: 1, k: 0.01, above: H[1] + 0.3 });
      S.ellipsoid(hp(0, 0.31, 0.02), [0.5, 0.03, 0.5], { color: hat, mat: 2, bone: 1, k: 0.02 });
      S.torus(hp(0, 0.35, 0.02), 0.315, 0.035, { color: 0x7a2a2a, mat: 2, bone: 1, k: 0.006 });
      S.sphere(hp(0.04, -0.21, -0.48), 0.026, { color: gold, mat: 3, bone: 1, k: 0.004 });
      // monóculo de oro en el ojo izquierdo, con cadenita que baja por la mejilla
      S.torus(hp(-0.16, 0.07, -0.475), 0.105, 0.026, { color: gold, mat: 3, bone: 1, k: 0.004, q: rot(Math.PI / 2, -0.25) });
      const chain = new THREE.CatmullRomCurve3([[-0.25, -0.01, -0.47], [-0.38, -0.12, -0.4], [-0.42, -0.28, -0.27], [-0.36, -0.42, -0.14]]
        .map(([x, y, z]) => new THREE.Vector3(...hp(x, y, z))));
      for (let i = 0; i <= 15; i++) S.sphere(chain.getPoint(i / 15).toArray(), 0.022, { color: gold, mat: 3, bone: 1, k: 0.002 });
      // cadena gruesa de oro
      for (let i = 0; i < 9; i++) {
        const a = -1.2 + (i / 8) * 2.4;
        S.torus([Math.sin(a) * 0.25, 0.6 - Math.cos(a) * 0.06, -Math.cos(a) * 0.28 + 0.02], 0.04, 0.02, { color: gold, mat: 3, k: 0.004, q: rot(i % 2 ? 0 : Math.PI / 2, a) });
      }
      sculptArms(S, { color: shirt, r: [0.15, 0.13, 0.11, 0.09], hand(S2, hd) {
        S2.ellipsoid(hd, [0.12, 0.095, 0.11], { color: skin, k: 0.035 });
        for (let f = 0; f < 4; f++) {
          const a = (f - 1.5) * 0.35;
          const c = [hd[0] + Math.sin(a) * 0.085, hd[1] + 0.065, hd[2] - Math.cos(a) * 0.065];
          S2.sphere(c, 0.042, { color: skin, k: 0.02 });
          if (f % 2) S2.torus([c[0], c[1] - 0.01, c[2] + 0.02], 0.04, 0.016, { color: gold, mat: 3, k: 0.004, q: rot(Math.PI / 2, a) });
        }
      } });
      sculptTail(S, this.tailPos, [[0, 0, 0], [0.08, 0.06, 0.06], [0.04, 0.14, 0.1], [-0.04, 0.1, 0.06]], () => 0.035, () => skin, { n: 4, k: 0.02 });
    },
    eyes(b) {
      adultEyes(b, { spread: 0.16, r: 0.08, out: 0.2, lid: desat(0xff9eb5, 0.55, -0.12), iris: 0x4a3420, drop: [0.6, 0.55], tilt: 0.3 });
    },
    tattoos: {
      torso: [{ design: 'dolarDados', p: [0.17, 0.43, -0.69], n: [0, 1, 0.15], size: [0.17, 0.17], depth: 0.1, rot: Math.PI }],
      head: [
        { design: 'cortada', p: [-0.06, 0.97, -0.6], n: [0, 0.3, -1], size: [0.12, 0.12], depth: 0.1, rot: 0 },
        { design: 'bocaLadeada', p: [0, 0.79, -0.48], n: [0, -0.4, -1], size: [0.18, 0.07], depth: 0.1, rot: 0 },
      ],
    },
  },

  // ------------------------------------------------------------- Zuri, ingeniera alcanzada por un rayo
  // Búho con guantes aislantes y gafas de protección: el ala izquierda tiene la quemadura ramificada que
  // deja un rayo (figura de Lichtenberg) y plumas chamuscadas.
  zuri: {
    headPos: [0, 1.0, -0.03],
    eyesPos: [0, 0.05, -0.36],
    tailPos: [0, 0.05, 0.38],
    sculpt(S, furIn) {
      const fur = desat(furIn, 0.3, -0.05), disc = 0xd9c7a8, rim = 0x5a3a24, belly = 0xcbb894, burnt = 0x2a2220, glove = 0xb8692a;
      const H = this.headPos, hp = headSpace(H);
      torsoBase(S, { color: fur, mat: 0, neck: fur, neckR: 0.18 });
      S.paint((x, y, z) => Math.max(Math.hypot(x / 0.3, (y - 0.3) / 0.4) - 1, z + 0.1, torsoShell()(x, y, z)), { color: belly, soft: 0.03 });
      S.paint(strip([[-0.3, 0.6, -0.25], [0.25, 0.1, -0.36]], 0.04), { color: 0x3e3a32, mat: 2, soft: 0.008 }); // correa de herramientas
      S.ellipsoid(hp(0, 0, 0), [0.46, 0.44, 0.44], { color: fur, bone: 1, k: 0.1 });
      // disco facial de dos lóbulos con borde oscuro
      for (const sx of [-1, 1]) {
        const c = hp(sx * 0.15, 0.03, -0.3);
        S.paint((x, y, z) => Math.max(ball(c, 0.23)(x, y, z), z - (H[2] - 0.15)), { color: rim, soft: 0.01 });
        S.paint((x, y, z) => Math.max(ball(c, 0.2)(x, y, z), z - (H[2] - 0.15)), { color: disc, soft: 0.015 });
        S.limb(hp(sx * 0.27, 0.3, -0.06), hp(sx * 0.38, 0.56, 0), 0.08, 0.015, { color: fur, bone: 1, k: 0.04 });
        S.carve('sphere', [hp(sx * 0.15, 0.05, -0.36), 0.12], { bone: 1, k: 0.02 });
        S.torus(hp(sx * 0.15, 0.3, -0.34), 0.09, 0.03, { color: 0x3a3f4f, mat: 3, bone: 1, k: 0.01, q: rot(Math.PI / 2 - 0.6, sx * 0.25) });
        S.ellipsoid(hp(sx * 0.15, 0.3, -0.345), [0.08, 0.08, 0.025], { color: 0xbfd6dc, mat: 3, bone: 1, k: 0.005, q: rot(-0.6, sx * 0.25) });
      }
      S.limb(hp(0, -0.02, -0.42), hp(0, -0.15, -0.48), 0.06, 0.015, { color: 0x3a3330, mat: 3, bone: 1, k: 0.02 });
      // plumas chamuscadas: penacho izquierdo y punta del ala
      S.paint(ball(hp(-0.38, 0.55, 0), 0.07), { color: burnt, soft: 0.03 });
      S.paint(ball([-0.42, 0.36, -0.3], 0.08), { color: burnt, soft: 0.04 });
      sculptArms(S, { color: fur, r: [0.15, 0.125, 0.1, 0.085], hand(S2, hd, sx, wr) {
        S2.sphere(wr, 0.1, { color: glove, mat: 2, k: 0.02 });
        S2.ellipsoid(hd, [0.115, 0.095, 0.11], { color: glove, mat: 2, k: 0.035 });
        for (let f = 0; f < 3; f++) {
          const a = (f - 1) * 0.42;
          S2.sphere([hd[0] + Math.sin(a) * 0.08, hd[1] + 0.07, hd[2] - Math.cos(a) * 0.06], 0.045, { color: glove, mat: 2, k: 0.02 });
        }
        void sx;
      } });
      for (let i = 0; i < 5; i++) {
        const a = (i - 2) * 0.3;
        S.limb([0, 0.05, 0.36], [Math.sin(a) * 0.22, -0.02, 0.36 + Math.cos(a) * 0.22], 0.05, 0.03, { color: i === 0 ? burnt : fur, bone: 2, k: 0.03 });
      }
    },
    eyes(b) {
      adultEyes(b, { spread: 0.15, r: 0.11, out: 0.2, lid: desat(0x9c6644, 0.3, -0.05), iris: 0xd99a2b, drop: [0.5, 0.42], tilt: 0.2 });
    },
    tattoos: {
      torso: [{ design: 'lichtenberg', p: [-0.5, 0.42, -0.18], n: [-1, 0.3, 0.1], size: [0.26, 0.26], depth: 0.32, rot: -0.3 }],
    },
  },

  // ------------------------------------------------------------- Misu, ladrona callejera
  // Gata calicó de camiseta negra: punta de la oreja izquierda cortada (marca de gato callejero),
  // corte que le cruza el ojo derecho, collar de cuero con tachas y una daga pequeña en el cuello.
  misu: {
    headPos: [0, 1.0, -0.03],
    eyesPos: [0, 0.07, -0.325],
    tailPos: [0, 0.16, 0.34],
    sculpt(S, furIn) {
      const fur = desat(furIn, 0.2, -0.1), orange = desat(0xff9f43, 0.4, -0.1), dark = 0x3a3330, top = 0x1e1c1f, inner = desat(0xff8fab, 0.5, -0.12);
      const hp = headSpace(this.headPos);
      torsoBase(S, { color: top, neck: fur, r: [0.4, 0.42, 0.35] });
      S.ellipsoid(hp(0, 0, 0), [0.44, 0.4, 0.42], { color: fur, bone: 1, k: 0.1 });
      for (const sx of [-1, 1]) {
        S.ellipsoid(hp(sx * 0.3, -0.12, -0.18), [0.16, 0.12, 0.14], { color: fur, bone: 1, k: 0.06 });
        S.ellipsoid(hp(sx * 0.06, -0.14, -0.38), [0.08, 0.07, 0.07], { color: shade(fur, 0.04), bone: 1, k: 0.04 });
        const a = hp(sx * 0.22, 0.28, 0), b = hp(sx * 0.3, 0.64, 0.03);
        S.limb(a, b, 0.13, 0.02, { color: fur, bone: 1, k: 0.05 });
        S.paint((x, y, z) => Math.max(strip([a, b], 0.08)(x, y, z), z - (a[2] - 0.03)), { color: inner, soft: 0.015 });
        S.carve('sphere', [hp(sx * 0.15, 0.07, -0.325), 0.09505], { bone: 1, k: 0.02 });
      }
      S.carve('sphere', [hp(-0.32, 0.68, 0.03), 0.08], { bone: 1, k: 0.01 }); // punta cortada
      S.ellipsoid(hp(0, -0.06, -0.43), [0.04, 0.03, 0.03], { color: inner, mat: 3, bone: 1, k: 0.01 });
      // manchas calicó
      S.paint(ball(hp(0.25, 0.25, -0.1), 0.2), { color: orange, soft: 0.03 });
      S.paint(ball(hp(-0.2, 0.2, 0.3), 0.22), { color: dark, soft: 0.03 });
      // collar de cuero con tachas
      S.torus([0, 0.64, -0.01], 0.15, 0.04, { color: 0x2a1e18, mat: 2, k: 0.02, q: rot(0.12) });
      for (let i = 0; i < 7; i++) {
        const a = -1.3 + (i / 6) * 2.6;
        S.sphere([Math.sin(a) * 0.19, 0.645 - Math.cos(a) * 0.02, -Math.cos(a) * 0.19 - 0.01], 0.024, { color: 0xc8ccd2, mat: 3, k: 0.004 });
      }
      sculptArms(S, { color: fur, sh: 0.34, el: 0.41, r: [0.13, 0.1, 0.085, 0.075], hand(S2, hd) {
        S2.ellipsoid(hd, [0.095, 0.08, 0.1], { color: fur, k: 0.03 });
        for (let f = 0; f < 4; f++) {
          const a = (f - 1.5) * 0.33;
          S2.sphere([hd[0] + Math.sin(a) * 0.075, hd[1] + 0.06, hd[2] - Math.cos(a) * 0.06], 0.034, { color: fur, k: 0.015 });
        }
      } });
      for (const sx of [-1, 1]) S.paint(ball([sx * 0.33, 0.5, 0], 0.16), { color: top, mat: 2, soft: 0.01 });
      S.paint(ball([-0.38, 0.4, -0.15], 0.1), { color: orange, soft: 0.03 });
      sculptTail(S, this.tailPos, [[0, 0, 0], [0.05, 0.3, 0.25], [0.1, 0.7, 0.35], [0.05, 0.95, 0.2], [-0.1, 0.95, 0.05]],
        (t) => 0.075 - t * 0.02, (i, n) => (i >= n - 2 ? orange : fur), { n: 8 });
    },
    eyes(b) {
      adultEyes(b, { spread: 0.15, r: 0.088, out: 0.2, flat: 0.55, lid: desat(0xf8f9fa, 0.2, -0.1), iris: 0x6a9a3a, drop: [0.45, 0.72], slit: true, tilt: 0.3 });
    },
    tattoos: {
      torso: [{ design: 'daga', p: [-0.13, 0.75, -0.12], n: [-1, 0.1, -0.6], size: [0.13, 0.13], depth: 0.12, rot: 0 }],
      head: [
        { design: 'cortada', p: [0.15, 1.08, -0.4], n: [0.35, 0, -1], size: [0.24, 0.24], depth: 0.14, rot: 0.9 },
        { design: 'bocaLadeada', p: [0, 0.8, -0.44], n: [0, -0.4, -1], size: [0.12, 0.05], depth: 0.1, rot: 0 },
      ],
    },
  },

  // ------------------------------------------------------------- Gaspar, guía de alta montaña
  // Cabra montés veterana: cuernos anillados (el izquierdo despuntado por una caída), pupila horizontal,
  // perilla canosa, poncho de lana con arnés de escalada y la cumbre que coronó tatuada en el antebrazo.
  gaspar: {
    accent: 0xf4a261,
    hub: 0xf4a261,
    headPos: [0, 1.02, -0.03],
    eyesPos: [0, 0.06, -0.3],
    tailPos: [0, 0.12, 0.36],
    sculpt(S, furIn) {
      const fur = desat(furIn, 0.25, -0.06), pale = shade(fur, 0.12), dark = shade(fur, -0.16), muzzle = desat(0xd8cbb4, 0.2, -0.04);
      const horn = 0x6e6250, hornRing = 0x564b3d, poncho = 0x7a3b2e, strap = 0x2b2622, steel = 0xb9c0c8, glove = 0x3a3430;
      const H = this.headPos, hp = headSpace(H);
      // tronco con poncho de lana (cuadros) y cuello con melena
      torsoBase(S, { color: poncho, mat: 1, r: [0.44, 0.43, 0.38], neck: fur, neckR: 0.15 });
      S.ellipsoid([0, 0.66, 0.03], [0.3, 0.1, 0.26], { color: dark, k: 0.08 });
      // arnés: dos tirantes cruzados y un mosquetón en el pecho
      for (const sx of [-1, 1]) {
        S.paint((x, y, z) => Math.max(strip([[sx * 0.2, 0.62, -0.1], [-sx * 0.1, 0.15, -0.38]], 0.035)(x, y, z), torsoShell([0.44, 0.43, 0.38], 1.07)(x, y, z)), { color: strap, mat: 2, soft: 0.006 });
      }
      S.torus([0.02, 0.33, -0.4], 0.05, 0.014, { color: steel, mat: 3, k: 0.004, q: rot(Math.PI / 2, 0, 0.3) });
      // cabeza (hueso 1): cráneo, hocico largo hacia abajo, nariz oscura y fosas
      S.ellipsoid(hp(0, 0.02, 0), [0.36, 0.38, 0.4], { color: fur, bone: 1, k: 0.1 });
      S.limb(hp(0, -0.02, -0.22), hp(0, -0.2, -0.56), 0.2, 0.13, { color: fur, bone: 1, k: 0.08 });
      S.paint((x, y, z) => Math.max(ball(hp(0, -0.22, -0.58), 0.13)(x, y, z), H[2] - 0.63 - z), { color: muzzle, soft: 0.02 }); // sin tapar la nariz
      S.ellipsoid(hp(0, -0.17, -0.67), [0.09, 0.05, 0.05], { color: 0x2a2624, mat: 3, bone: 1, k: 0.03 });
      for (const sx of [-1, 1]) S.carve('sphere', [hp(sx * 0.04, -0.17, -0.71), 0.022], { bone: 1, k: 0.008 });
      // cuencas a los lados (ojos de presa) y arco de las cejas
      for (const sx of [-1, 1]) {
        S.carve('sphere', [hp(sx * 0.2, 0.06, -0.3), 0.09], { bone: 1, k: 0.03 });
        S.limb(hp(sx * 0.1, 0.17, -0.33), hp(sx * 0.29, 0.17, -0.22), 0.04, 0.03, { color: dark, bone: 1, k: 0.03 });
      }
      // orejas horizontales
      for (const sx of [-1, 1]) {
        S.limb(hp(sx * 0.3, 0.12, 0.02), hp(sx * 0.55, 0.06, -0.04), 0.07, 0.035, { color: fur, bone: 1, k: 0.04 });
        const a = hp(sx * 0.32, 0.12, 0.0), b = hp(sx * 0.53, 0.06, -0.06);
        S.paint((x, y, z) => Math.max(strip([a, b], 0.035)(x, y, z), z - (a[2] - 0.03)), { color: dark, soft: 0.01 });
      }
      // cuernos anillados hacia atrás; el izquierdo despuntado
      const up = new THREE.Vector3(0, 1, 0), tan = new THREE.Vector3();
      for (const sx of [-1, 1]) {
        const pts = [[0.12, 0.26, -0.12], [0.17, 0.52, -0.06], [0.22, 0.68, 0.14], [0.27, 0.64, 0.42], [0.3, 0.42, 0.56]]
          .map(([x, y, z]) => new THREE.Vector3(...hp(sx * x, y, z)));
        const curve = new THREE.CatmullRomCurve3(pts);
        const n = 10, end = sx < 0 ? 0.72 : 1;
        for (let i = 0; i < n; i++) {
          const t0 = (i / n) * end, t1 = ((i + 1) / n) * end;
          const r0 = 0.085 - t0 * 0.06, r1 = 0.085 - t1 * 0.06;
          S.limb(curve.getPoint(t0).toArray(), curve.getPoint(t1).toArray(), r0, r1, { color: horn, mat: 2, bone: 1, k: 0.02 });
          if (i > 0) {
            curve.getTangent(t0, tan);
            S.torus(curve.getPoint(t0).toArray(), r0 * 0.92, 0.014, { color: hornRing, mat: 2, bone: 1, k: 0.01, q: new THREE.Quaternion().setFromUnitVectors(up, tan) });
          }
        }
        if (sx < 0) S.carve('sphere', [curve.getPoint(end + 0.05).toArray(), 0.05], { bone: 1, k: 0.01 });
      }
      // perilla canosa
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 0.03;
        S.limb(hp(x, -0.3, -0.48), hp(x * 0.6, -0.56 + Math.abs(i - 2) * 0.04, -0.46), 0.05, 0.015, { color: pale, bone: 1, k: 0.04 });
      }
      // brazos con mangas del poncho arremangadas y guantes sin dedos
      sculptArms(S, { color: poncho, r: [0.14, 0.12, 0.1, 0.085], hand(S2, hd, sx, wr) {
        S2.sphere(wr, 0.09, { color: glove, mat: 2, k: 0.02 });
        S2.ellipsoid(hd, [0.11, 0.09, 0.105], { color: glove, mat: 2, k: 0.035 });
        for (let f = 0; f < 3; f++) {
          const a = (f - 1) * 0.42;
          S2.sphere([hd[0] + Math.sin(a) * 0.08, hd[1] + 0.07, hd[2] - Math.cos(a) * 0.06], 0.045, { color: dark, mat: 3, k: 0.02 });
        }
      } });
      bareForearms(S, fur, 0.105);
      // colita corta hacia arriba
      sculptTail(S, this.tailPos, [[0, 0, 0], [0, 0.08, 0.06], [0, 0.18, 0.08]], (t) => 0.06 - t * 0.03, () => dark, { n: 3, k: 0.03 });
    },
    eyes(b) {
      adultEyes(b, { spread: 0.2, r: 0.075, out: 0.5, flat: 0.6, lid: desat(0xb9a58a, 0.25, -0.1), iris: 0xc9922a, drop: [0.5, 0.42], bar: true, tilt: 0.18 });
    },
    tattoos: {
      torso: [{ design: 'cumbre', ...RIGHT_FOREARM, size: [0.17, 0.17], depth: 0.12 }],
      head: [
        { design: 'cortada', p: [0.06, 0.98, -0.55], n: [0.2, 0.5, -1], size: [0.16, 0.16], depth: 0.12, rot: 0.7 },
        { design: 'bocaSeria', p: [0, 0.77, -0.6], n: [0, -0.5, -1], size: [0.14, 0.06], depth: 0.1, rot: 0 },
      ],
    },
    kart(b) {
      // rollo de cuerda atrás, piolet cruzado y cencerro colgando adelante
      for (let i = 0; i < 4; i++) {
        b.add(new THREE.TorusGeometry(0.3, 0.045, 6, 18), i % 2 ? 0xd9a441 : 0xc0392b, { p: [0, 1.0 + i * 0.03, 1.15 + i * 0.01], r: [Math.PI / 2 - 0.15, 0, 0] });
      }
      b.limb([-0.5, 0.85, 1.35], [0.45, 1.45, 1.3], 0.03, 0x6b4423, { cyl: true });
      b.add(rbox(0.34, 0.07, 0.05, 0.02), 0x9aa3ad, { p: [0.45, 1.47, 1.3], r: [0, 0, 0.55], mat: 'metal' });
      b.add(cone(0.06, 0.12, 6), 0x9aa3ad, { p: [-0.52, 0.8, 1.35], r: [0, 0, 2.6], mat: 'metal' });
      b.add(new THREE.CylinderGeometry(0.07, 0.11, 0.16, 10, 1, true), 0xc9a23a, { p: [0, 0.42, -1.48], mat: 'metal' });
      b.add(sph(0.03, 6, 5), 0x3a3f4f, { p: [0, 0.32, -1.48] });
    },
  },
};
