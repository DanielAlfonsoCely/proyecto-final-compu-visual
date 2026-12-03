// Los pilotos. Cada uno se describe con funciones que llenan Builders:
// torso (con brazos), cabeza, ojos (nodo propio para parpadear), cola (nodo propio) y extras del kart.
// Espacios: torso en coordenadas del nodo "driver" (origen en el asiento), cabeza centrada en su origen,
// ojos relativos a `eyesPos` dentro de la cabeza, cola relativa a `tailPos` dentro del driver.
// Las piezas comunes están en charParts.js.
import * as THREE from 'three';
import { shade } from './builder.js';
import {
  DRIVER_ORIGIN, WHITE, INK, CREAM, sph, cone, rbox,
  eyes, brows, smile, mouthWrap, blush, torso, tailChain, pawFingers, wingSpoiler,
} from './charParts.js';
import { CHARACTER_DEFS_A } from './charsA.js';
import { CHARACTER_DEFS_B } from './charsB.js';
import { CHARACTER_DEFS_ADULT } from './charsAdult.js';

export { DRIVER_ORIGIN };

// =================================================================================
const CHARACTER_DEFS_OLD = {
  // ------------------------------------------------------------- Nilo, rana saltarina
  nilo: {
    accent: 0x3a86ff,
    hub: 0x3a86ff,
    eyesPos: [0, 0.27, -0.16],
    tailPos: [0, 0, 0.3],
    head(b, fur) {
      const belly = 0xfff1a8;
      b.add(sph(0.42, 22, 16), fur, { s: [1.32, 0.74, 1.08] });
      // mandíbula clara
      b.add(sph(0.4, 20, 12), belly, { p: [0, -0.1, -0.06], s: [1.22, 0.5, 1.05] });
      // bultos de los ojos encima de la cabeza
      for (const sx of [-1, 1]) b.add(sph(0.18, 16, 12), fur, { p: [sx * 0.24, 0.2, -0.12] });
      // sonrisota
      mouthWrap(b, { rx: 0.545, rz: 0.45, y: -0.04, arc: Math.PI * 0.62, tube: 0.026, curl: 0.07 });
      blush(b, { spread: 0.42, y: -0.04, z: -0.24, r: 0.08, yaw: 0.8 });
      // manchas
      for (const [x, y, z, r] of [[0.3, 0.18, 0.18, 0.06], [-0.28, 0.2, 0.22, 0.05], [0.0, 0.29, 0.1, 0.055], [-0.42, 0.06, 0.05, 0.045]]) {
        b.add(sph(r, 10, 8), 0x1f4fbf, { p: [x, y, z], s: [1, 0.45, 1] });
      }
      for (const sx of [-1, 1]) b.add(sph(0.02, 6, 6), 0x1f4fbf, { p: [sx * 0.06, 0.06, -0.44] });
    },
    eyes(b) {
      eyes(b, { spread: 0.24, r: 0.15, out: 0.3, lid: 0x3a86ff });
    },
    browsFn() {},
    torso(b, fur) {
      torso(b, fur, 0xfff1a8, { handFn: (bb, hd) => {
        bb.add(sph(0.09, 12, 8), fur, { p: hd });
        for (let k = -1; k <= 1; k++) bb.add(sph(0.05, 8, 6), 0xffb703, { p: [hd[0] + k * 0.08, hd[1] + 0.05, hd[2] - 0.08] });
      } });
      for (const [x, y, z] of [[0.18, 0.45, 0.25], [-0.2, 0.3, 0.27]]) b.add(sph(0.06, 8, 6), 0x1f4fbf, { p: [x, y, z], s: [1, 1, 0.4] });
    },
    tail() {},
    kart(b) {
      // resorte gigante con nenúfar de alerón
      const pts = [];
      for (let i = 0; i <= 60; i++) {
        const a = (i / 60) * Math.PI * 2 * 4;
        pts.push(new THREE.Vector3(Math.cos(a) * 0.17, 0.92 + (i / 60) * 0.55, 1.15 + Math.sin(a) * 0.17));
      }
      b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, 0.04, 4), 0xd9dde6, { mat: 'metal' });
      const pad = new THREE.CylinderGeometry(0.62, 0.62, 0.06, 14, 1, false, 0.35, Math.PI * 2 - 0.7);
      b.add(pad, 0x52b788, { p: [0, 1.5, 1.15], r: [0.08, Math.PI / 2, 0], mat: 'gloss' });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.5;
        b.add(new THREE.BoxGeometry(0.5, 0.02, 0.025), 0x40916c, { p: [Math.cos(a) * 0.28, 1.535, 1.15 + Math.sin(a) * 0.28], r: [0, -a, 0] });
      }
      b.add(sph(0.11, 12, 8), 0xff70a6, { p: [0.3, 1.6, 1.3], s: [1, 0.7, 1] });
    },
  },

  // ------------------------------------------------------------- Kiko, mapache travieso
  kiko: {
    accent: 0xe9ecef,
    hub: 0xe9ecef,
    eyesPos: [0, 0.06, -0.33],
    tailPos: [0, 0.14, 0.32],
    head(b, fur) {
      b.add(sph(0.43, 22, 16), fur, { s: [1.1, 0.95, 1.0] });
      // mejillas peludas laterales
      for (const sx of [-1, 1]) b.add(cone(0.16, 0.3, 6), 0xe9ecef, { p: [sx * 0.43, -0.1, -0.05], r: [0, 0, sx * 1.75], s: [1, 1, 0.7] });
      // antifaz
      b.add(sph(0.3, 20, 12), 0x2b2d42, { p: [0, 0.06, -0.22], s: [1.45, 0.5, 0.75] });
      // cejas blancas
      for (const sx of [-1, 1]) b.add(sph(0.09, 12, 8), 0xf8f9fa, { p: [sx * 0.15, 0.25, -0.34], s: [1.3, 0.5, 0.6] });
      // hocico blanco con nariz
      b.add(cone(0.18, 0.3, 12), 0xf8f9fa, { p: [0, -0.14, -0.46], r: [-Math.PI / 2, 0, 0], s: [1.2, 1, 0.85] });
      b.add(sph(0.065, 12, 10), INK, { p: [0, -0.12, -0.62], s: [1.25, 0.9, 1] });
      smile(b, { r: 0.08, tube: 0.018, y: -0.24, z: -0.52, arc: Math.PI * 0.85 });
      // colmillito
      b.add(cone(0.025, 0.05, 4), WHITE, { p: [0.04, -0.29, -0.53], r: [Math.PI, 0, 0] });
      // orejas
      for (const sx of [-1, 1]) {
        b.add(cone(0.16, 0.26, 6), fur, { p: [sx * 0.27, 0.4, 0.02], r: [0, 0, -sx * 0.45], s: [1, 1, 0.6] });
        b.add(cone(0.1, 0.17, 6), 0x2b2d42, { p: [sx * 0.265, 0.39, -0.03], r: [0, 0, -sx * 0.45], s: [1, 1, 0.4] });
      }
    },
    eyes(b) {
      eyes(b, { spread: 0.16, r: 0.135, out: 0.2 });
    },
    browsFn() {},
    torso(b, fur) {
      torso(b, fur, 0xd9dee6, { hand: 0x2b2d42 });
      // bufanda morada
      b.add(new THREE.TorusGeometry(0.21, 0.07, 5, 12), 0xc77dff, { p: [0, 0.59, -0.02], r: [Math.PI / 2, 0, 0] });
      b.add(rbox(0.13, 0.3, 0.06, 0.03), 0xc77dff, { p: [0.15, 0.42, 0.24], r: [0.3, 0, -0.2] });
    },
    tail(b) {
      // cola anillada esponjosa
      tailChain(b, [[0, 0, 0], [-0.05, 0.25, 0.3], [-0.2, 0.45, 0.62], [-0.38, 0.6, 0.78], [-0.5, 0.8, 0.75]],
        (t) => 0.1 + Math.sin(t * Math.PI * 0.9) * 0.12, 0, (t) => (Math.floor(t * 6.99) % 2 ? 0x3d4352 : 0xb8c1cf), 18);
    },
    kart(b) {
      // botes de humo
      for (const sx of [-1, 1]) {
        b.add(new THREE.CylinderGeometry(0.15, 0.15, 0.5, 9), 0x5a189a, { p: [sx * 0.5, 0.98, 1.05], r: [0.35, 0, 0], mat: 'gloss' });
        b.add(new THREE.CylinderGeometry(0.155, 0.155, 0.08, 9), 0xd9dde6, { p: [sx * 0.5, 1.2, 0.97], r: [0.35, 0, 0], mat: 'metal' });
        b.add(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 8), 0x3a3f4f, { p: [sx * 0.5, 1.28, 0.94], r: [0.35, 0, 0] });
      }
      // antena con banderín
      b.limb([0.38, 0.9, 1.3], [0.42, 2.0, 1.4], 0.015, 0x3a3f4f, { cyl: true });
      b.add(cone(0.15, 0.4, 3), 0xc77dff, { p: [0.62, 1.88, 1.4], r: [0, 0, -Math.PI / 2], s: [1, 1, 0.15] });
    },
  },
  ...CHARACTER_DEFS_A,
  ...CHARACTER_DEFS_B,
};

// La versión esculpida (charsAdult.js) reemplaza cuerpo y cabeza; del def viejo se conservan
// los extras del kart (accent, hub, kart) que la nueva no define.
export const CHARACTER_DEFS = { ...CHARACTER_DEFS_OLD };
for (const [id, def] of Object.entries(CHARACTER_DEFS_ADULT)) {
  const old = CHARACTER_DEFS_OLD[id] ?? {};
  CHARACTER_DEFS[id] = { accent: old.accent, hub: old.hub, kart: old.kart, ...def };
}
