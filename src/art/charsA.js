// Pilotos extra (grupo A). Mismo formato que CHARACTER_DEFS en characters.js.
import * as THREE from 'three';
import { shade } from './builder.js';
import {
  WHITE, INK, sph, cone, rbox, eyes, smile, blush, torso, pawFingers, wingSpoiler,
} from './charParts.js';

const BEAK = 0xff9f1c;
const ICE = 0xbde8ff;

/** Pestañas de caricatura (tres rayitas por ojo, hacia afuera). */
function lashes(b, { spread, y, z, color = INK }) {
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const a = 0.35 + k * 0.38;
      b.add(new THREE.CapsuleGeometry(0.014, 0.06, 2, 4), color, {
        p: [sx * (spread + 0.06 + k * 0.035), y - k * 0.035, z], r: [0.2, 0, sx * -a],
      });
    }
  }
}

/** Placa aplanada orientada según la normal de un elipsoide (caparazones, armaduras). */
function plate(b, center, radii, dir, size, color, mat) {
  const d = new THREE.Vector3(...dir).normalize();
  const p = new THREE.Vector3(d.x * radii[0], d.y * radii[1], d.z * radii[2]).add(new THREE.Vector3(...center));
  const n = new THREE.Vector3(d.x / radii[0], d.y / radii[1], d.z / radii[2]).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  b.add(new THREE.CylinderGeometry(size, size * 1.05, 0.05, 6).rotateX(Math.PI / 2), color, { p: p.toArray(), q, mat });
}

export const CHARACTER_DEFS_A = {
  // ------------------------------------------------------------- Pipo, pingüino friolento
  pipo: {
    accent: ICE,
    hub: 0x4cc9f0,
    eyesPos: [0, 0.1, -0.33],
    tailPos: [0, 0.02, 0.34],
    head(b, fur) {
      b.add(sph(0.43, 22, 16), fur, { s: [1.05, 1.0, 1.0] });
      // antifaz blanco en forma de corazón (dos lóbulos sobre los ojos + mentón)
      for (const sx of [-1, 1]) b.add(sph(0.22, 16, 12), WHITE, { p: [sx * 0.15, 0.06, -0.24], s: [1, 1.1, 0.8] });
      b.add(sph(0.28, 18, 12), WHITE, { p: [0, -0.12, -0.2], s: [1.15, 0.85, 0.85] });
      // pico naranja (dos mitades: la de abajo más corta, con sonrisa entre ellas)
      b.add(cone(0.12, 0.3, 10), BEAK, { p: [0, -0.06, -0.52], r: [-Math.PI / 2, 0, 0], s: [1.3, 1, 0.65] });
      b.add(cone(0.09, 0.18, 10), shade(BEAK, -0.12), { p: [0, -0.14, -0.47], r: [-Math.PI / 2, 0, 0], s: [1.2, 1, 0.5] });
      blush(b, { spread: 0.27, y: -0.1, z: -0.33, r: 0.06 });
      // gorro tejido con borde enrollado y pompón
      const hat = 0xe63946;
      b.add(new THREE.SphereGeometry(0.45, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), hat, { p: [0, 0.24, 0.02], s: [1.02, 0.95, 1.02] });
      b.add(new THREE.TorusGeometry(0.43, 0.07, 6, 20), WHITE, { p: [0, 0.28, 0.04], r: [Math.PI / 2 - 0.12, 0, 0], s: [1.0, 1.0, 1] });
      // canalé del gorro (franjas verticales)
      for (let i = 0; i < 5; i++) {
        const a = -0.9 + i * 0.45;
        b.add(new THREE.TorusGeometry(0.455, 0.014, 3, 10, Math.PI * 0.42), shade(hat, -0.15), {
          p: [0, 0.26, 0.02], r: [0, -Math.PI / 2 + a, Math.PI * 0.08], s: [1, 0.95, 1],
        });
      }
      b.add(sph(0.12, 12, 10), WHITE, { p: [0, 0.72, 0.04] });
    },
    eyes(b) {
      eyes(b, { spread: 0.15, r: 0.125, out: 0.18 });
    },
    browsFn() {},
    torso(b, fur) {
      torso(b, fur, WHITE, { scale: 1.05, handFn: (bb, hd, sx) => {
        // aleta que abraza el volante, con punta naranja
        bb.add(sph(0.11, 12, 10), fur, { p: hd, s: [0.8, 0.7, 1.25], r: [0, sx * 0.3, 0] });
        bb.add(sph(0.06, 10, 8), BEAK, { p: [hd[0] - sx * 0.02, hd[1] + 0.05, hd[2] - 0.1], s: [1.2, 0.7, 1] });
      } });
      // bufanda celeste con flecos
      b.add(new THREE.TorusGeometry(0.21, 0.07, 5, 12), 0x4cc9f0, { p: [0, 0.6, -0.02], r: [Math.PI / 2, 0, 0] });
      b.add(rbox(0.13, 0.32, 0.06, 0.03), 0x4cc9f0, { p: [-0.14, 0.44, -0.27], r: [-0.3, 0, 0.15] });
      for (let i = 0; i < 3; i++) b.add(rbox(0.03, 0.07, 0.03, 0.01), WHITE, { p: [-0.18 + i * 0.04, 0.27, -0.32], r: [-0.3, 0, 0.15] });
    },
    tail(b, fur) {
      // colita triangular
      b.add(cone(0.1, 0.2, 6), fur, { p: [0, 0, 0.06], r: [Math.PI / 2 + 0.4, 0, 0], s: [1.3, 1, 0.5] });
    },
    kart(b, ch) {
      // alerón de hielo con cristales encima
      wingSpoiler(b, ICE, ch.kartColor, { y: 1.3 });
      const crystals = [[0, 0.38, 0], [-0.22, 0.26, 0.3], [0.22, 0.28, -0.3], [-0.45, 0.18, 0.5], [0.45, 0.2, -0.45]];
      for (const [x, h, tilt] of crystals) {
        b.add(new THREE.OctahedronGeometry(0.1, 0), 0xe0f7ff, { p: [x, 1.36 + h * 0.5, 1.22], s: [0.8, h * 5, 0.8], r: [0, 0.4, tilt], mat: 'ice' });
      }
      // cañón de nieve pequeño en la parte trasera
      b.add(new THREE.CylinderGeometry(0.11, 0.14, 0.42, 9), 0xe9f4fb, { p: [0.42, 0.98, 1.1], r: [-0.6, 0, 0], mat: 'gloss' });
      b.add(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 9), 0x3a3f4f, { p: [0.42, 1.15, 1.22], r: [-0.6, 0, 0], mat: 'metal' });
      for (const [x, y, z] of [[0.42, 1.24, 1.3], [0.36, 1.32, 1.38], [0.48, 1.36, 1.34]]) b.add(sph(0.05, 8, 6), WHITE, { p: [x, y, z] });
      // escarcha en la nariz
      for (const sx of [-1, 1]) b.add(cone(0.05, 0.16, 4), ICE, { p: [sx * 0.42, 0.55, -1.3], r: [Math.PI, 0, 0], mat: 'ice' });
    },
  },

  // ------------------------------------------------------------- Lila, coneja saltarina
  lila: {
    accent: WHITE,
    hub: 0xf15bb5,
    eyesPos: [0, 0.06, -0.31],
    tailPos: [0, 0.06, 0.36],
    head(b, fur) {
      const inner = 0xff8fc4;
      b.add(sph(0.42, 22, 16), fur, { s: [1.06, 0.95, 1.0] });
      // mofletes blancos y nariz rosada
      for (const sx of [-1, 1]) b.add(sph(0.14, 14, 10), WHITE, { p: [sx * 0.1, -0.16, -0.36], s: [1.1, 0.85, 0.9] });
      b.add(sph(0.06, 10, 8), 0xff5d8f, { p: [0, -0.08, -0.47], s: [1.3, 0.9, 0.9] });
      // dientes de conejo
      for (const sx of [-1, 1]) b.add(rbox(0.055, 0.09, 0.035, 0.014), WHITE, { p: [sx * 0.032, -0.3, -0.44] });
      smile(b, { r: 0.07, tube: 0.016, y: -0.22, z: -0.47, arc: Math.PI * 0.7 });
      // bigotes
      for (const sx of [-1, 1]) {
        for (const k of [-1, 1]) b.add(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 4), 0xd47aa3, { p: [sx * 0.3, -0.13 + k * 0.03, -0.38], r: [0, 0, Math.PI / 2 + k * sx * 0.15] });
      }
      blush(b, { spread: 0.3, y: -0.1, z: -0.3, r: 0.07 });
      // orejas altísimas (la silueta), un poco abiertas y hacia atrás
      for (const sx of [-1, 1]) {
        const r = [-0.18, 0, -sx * 0.2];
        b.add(new THREE.CapsuleGeometry(0.1, 0.5, 3, 8), fur, { p: [sx * 0.2, 0.7, 0.06], r, s: [1, 1, 0.55] });
        b.add(new THREE.CapsuleGeometry(0.06, 0.4, 2, 6), inner, { p: [sx * 0.2, 0.7, 0.025], r, s: [1, 1, 0.35] });
      }
      // lazo fucsia sobre la frente
      const bow = 0xf15bb5;
      for (const sx of [-1, 1]) b.add(cone(0.1, 0.2, 8), bow, { p: [sx * 0.1, 0.38, -0.2], r: [0.5, 0, sx * Math.PI / 2], s: [1, 1, 0.6], mat: 'gloss' });
      b.add(sph(0.05, 10, 8), shade(bow, -0.15), { p: [0, 0.39, -0.22], mat: 'gloss' });
      // flequillo
      for (let i = -1; i <= 1; i++) b.add(sph(0.07, 10, 8), shade(fur, 0.05), { p: [i * 0.08, 0.3, -0.3], s: [1, 0.8, 0.8] });
    },
    eyes(b) {
      eyes(b, { spread: 0.16, r: 0.135, out: 0.2, pupil: 0.58 });
    },
    browsFn(b) { lashes(b, { spread: 0.16, y: 0.19, z: -0.4, color: 0x5a1f3b }); },
    torso(b, fur) {
      torso(b, fur, WHITE, { handFn: pawFingers(fur, 3, WHITE, 0.045) });
      // collar con corazón
      b.add(new THREE.TorusGeometry(0.2, 0.04, 5, 12), 0xf15bb5, { p: [0, 0.6, -0.02], r: [Math.PI / 2, 0, 0] });
      b.add(sph(0.045, 8, 6), 0xffd166, { p: [0, 0.52, -0.24], mat: 'metal' });
    },
    tail(b) {
      // pompón de algodón
      b.add(sph(0.13, 12, 10), WHITE, { p: [0, 0, 0.04] });
      for (const [x, y, z] of [[0.08, 0.06, 0.1], [-0.08, 0.05, 0.1], [0, -0.07, 0.12], [0, 0.09, 0.08]]) b.add(sph(0.07, 8, 6), WHITE, { p: [x, y, z] });
    },
    kart(b) {
      // zanahorias-cohete a los lados (punta adelante, hojas atrás)
      const carrot = 0xff8c2b;
      for (const sx of [-1, 1]) {
        const x = sx * 0.56, y = 1.0, z = 0.85;
        b.add(cone(0.14, 0.7, 8), carrot, { p: [x, y, z - 0.25], r: [-Math.PI / 2, 0, 0], mat: 'gloss' });
        for (let i = 0; i < 3; i++) b.add(new THREE.TorusGeometry(0.1 - i * 0.025, 0.012, 3, 8), shade(carrot, -0.2), { p: [x, y, z - 0.08 - i * 0.14], mat: 'gloss' });
        for (let k = 0; k < 3; k++) b.add(cone(0.045, 0.24, 5), 0x52b788, { p: [x + (k - 1) * 0.05, y + (k - 1) * 0.03, z + 0.17], r: [Math.PI / 2 - (k - 1) * 0.4, 0, (k - 1) * 0.3] });
        b.limb([x * 0.8, 0.82, z], [x, y - 0.1, z - 0.1], 0.035, 0x3a3f4f, { cyl: true });
      }
      // canasta trasera con zanahorias
      b.add(new THREE.CylinderGeometry(0.28, 0.22, 0.24, 10), 0xc68b59, { p: [0, 0.98, 1.18] });
      b.add(new THREE.TorusGeometry(0.28, 0.035, 4, 12), 0x8b5a2b, { p: [0, 1.1, 1.18], r: [Math.PI / 2, 0, 0] });
      for (const [x, z, t] of [[-0.1, 1.15, -0.3], [0.08, 1.22, 0.2], [0.02, 1.08, 0.05]]) {
        b.add(cone(0.06, 0.3, 8), carrot, { p: [x, 1.1, z], r: [Math.PI, 0, t] });
        b.add(cone(0.04, 0.14, 5), 0x52b788, { p: [x - Math.sin(t) * 0.2, 1.3, z], r: [0, 0, t] });
      }
    },
  },

  // ------------------------------------------------------------- Toto, tortuga acorazada
  toto: {
    accent: 0xffd166,
    hub: 0xffd166,
    eyesPos: [0, 0.08, -0.3],
    tailPos: [0, -0.02, 0.5],
    head(b, fur) {
      const jaw = 0xd8ec9a;
      b.add(sph(0.42, 22, 16), fur, { s: [1.05, 0.95, 1.05] });
      // hocico redondo claro con fosas nasales
      b.add(sph(0.3, 18, 12), jaw, { p: [0, -0.14, -0.2], s: [1.15, 0.68, 0.95] });
      for (const sx of [-1, 1]) b.add(sph(0.02, 6, 6), shade(fur, -0.4), { p: [sx * 0.05, -0.02, -0.46] });
      smile(b, { r: 0.15, tube: 0.022, y: -0.14, z: -0.44, arc: Math.PI * 0.8 });
      blush(b, { spread: 0.3, y: -0.08, z: -0.32, r: 0.06 });
      // manchitas en la coronilla
      for (const [x, y, z, r] of [[0.15, 0.33, -0.05, 0.06], [-0.2, 0.3, 0.05, 0.05], [0.0, 0.36, 0.16, 0.055]]) b.add(sph(r, 10, 8), shade(fur, -0.18), { p: [x, y, z], s: [1, 0.4, 1] });
      // gafas de aviador sobre la frente (correa de cuero)
      b.add(new THREE.TorusGeometry(0.42, 0.035, 4, 18), 0x6b3f1d, { p: [0, 0.26, 0.0], r: [Math.PI / 2, 0, 0], s: [0.9, 0.86, 1] });
      for (const sx of [-1, 1]) {
        b.add(new THREE.TorusGeometry(0.1, 0.035, 5, 10), 0xc9a227, { p: [sx * 0.14, 0.3, -0.34], r: [-0.55, sx * 0.2, 0], mat: 'metal' });
        b.add(new THREE.CircleGeometry(0.09, 14), 0x9be7ff, { p: [sx * 0.14, 0.3, -0.35], r: [-0.55 + Math.PI, sx * 0.2, 0], mat: 'gloss' });
      }
    },
    eyes(b) {
      eyes(b, { spread: 0.17, r: 0.125, out: 0.2, lid: 0x7cb518 });
    },
    browsFn() {},
    torso(b, fur) {
      const shell = 0x6b4226;
      const plateCol = 0x9c6b30;
      torso(b, fur, 0xe9d8a6, { handFn: pawFingers(fur, 3, 0xe9d8a6, 0.04) });
      // plastrón con surcos
      for (let i = 0; i < 2; i++) b.add(new THREE.BoxGeometry(0.34, 0.018, 0.02), 0xc8b27a, { p: [0, 0.2 + i * 0.14, -0.29 + i * 0.01] });
      // caparazón en la espalda: domo + borde + placas hexagonales
      const C = [0, 0.42, 0.2], R = [0.5, 0.47, 0.3];
      b.add(sph(1, 20, 14), shell, { p: C, s: R });
      b.add(new THREE.TorusGeometry(1, 0.08, 5, 18), 0xe9d8a6, { p: [0, 0.42, 0.16], s: [0.52, 0.49, 1] });
      plate(b, C, R, [0, 0, 1], 0.12, plateCol);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        plate(b, C, R, [Math.cos(a) * 0.75, Math.sin(a) * 0.75, 0.66], 0.1, plateCol);
      }
      // placas altas: lo que asoma sobre el respaldo
      for (const x of [-0.45, 0, 0.45]) plate(b, C, R, [x, 1, 0.35], 0.09, plateCol);
      // pañuelo rojo al cuello
      b.add(new THREE.TorusGeometry(0.2, 0.06, 5, 12), 0xe63946, { p: [0, 0.6, -0.02], r: [Math.PI / 2, 0, 0] });
      b.add(cone(0.12, 0.2, 3), 0xe63946, { p: [0, 0.5, -0.25], r: [Math.PI + 0.4, 0, 0], s: [1, 1, 0.4] });
      for (let i = 0; i < 3; i++) b.add(sph(0.02, 6, 4), WHITE, { p: [(i - 1) * 0.06, 0.6 - Math.abs(i - 1) * 0.01, -0.22] });
    },
    tail(b, fur) {
      // colita corta asomando bajo el caparazón
      b.add(cone(0.06, 0.16, 6), fur, { p: [0, -0.04, 0.04], r: [Math.PI / 2 + 0.6, 0, 0] });
    },
    kart(b, ch) {
      // defensa delantera en forma de caparazón con placas y remaches
      const shell = 0x6b4226;
      const C = [0, 0.5, -1.42], R = [0.72, 0.32, 0.2];
      b.add(sph(1, 18, 12), shell, { p: C, s: R, mat: 'gloss' });
      b.add(new THREE.TorusGeometry(1, 0.05, 5, 20), 0xe9d8a6, { p: [0, 0.5, -1.4], s: [0.72, 0.32, 1], mat: 'gloss' });
      plate(b, C, R, [0, 0, -1], 0.12, 0x9c6b30, 'gloss');
      for (const sx of [-1, 1]) {
        plate(b, C, R, [sx * 0.62, 0.15, -0.7], 0.1, 0x9c6b30, 'gloss');
        b.add(sph(0.035, 6, 4), 0xd9dde6, { p: [sx * 0.62, 0.5, -1.5], mat: 'metal' });
        b.limb([sx * 0.38, 0.45, -1.36], [sx * 0.35, 0.5, -1.12], 0.045, 0x3a3f4f, { cyl: true });
      }
      // placas laterales de blindaje
      for (const sx of [-1, 1]) b.add(rbox(0.06, 0.24, 0.7, 0.03), shade(ch.kartColor, -0.25), { p: [sx * 0.82, 0.55, 0.0], mat: 'metal' });
    },
  },
};
