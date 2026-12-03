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
};
