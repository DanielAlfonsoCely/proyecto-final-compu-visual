// Pilotos extra (grupo B). Mismo formato que CHARACTER_DEFS en characters.js.
import * as THREE from 'three';
import { shade } from './builder.js';
import {
  WHITE, INK, CREAM, PINK, sph, cone, rbox,
  eyes, brows, smile, mouthWrap, blush, torso, tailChain, pawFingers, wingSpoiler,
} from './charParts.js';

void mouthWrap; void wingSpoiler; void CREAM; void PINK;

const GOLD = 0xffc93c;

/**
 * Ojos con iris de color (búho, gata): iris + pupila (redonda o rasgada) + brillos.
 * Mismo esquema que eyes() de charParts pero con la esclerótica teñida.
 */
function irisEyes(b, { spread, r, iris, y = 0, z = 0, out = 0.15, pupil = 0.55, pupilS = [1, 1.08, 0.5], ring = null, lid = null }) {
  for (const sx of [-1, 1]) {
    const ex = sx * spread;
    const dir = new THREE.Vector3(sx * Math.sin(out) * 0.6, 0.02, -1).normalize();
    if (ring != null) b.add(sph(r * 1.12, 16, 12), ring, { p: [ex, y, z + r * 0.3] });
    b.add(sph(r, 16, 12), iris, { p: [ex, y, z] });
    const pc = new THREE.Vector3(ex, y, z).addScaledVector(dir, r * 0.82);
    pc.x -= sx * r * 0.06;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    b.add(sph(r * pupil, 12, 9), INK, { p: pc.toArray(), q, s: pupilS });
    b.add(sph(r * 0.17, 10, 8), WHITE, { p: [pc.x + r * 0.22, pc.y + r * 0.26, pc.z - r * 0.24], mat: 'glow' });
    b.add(sph(r * 0.08, 8, 6), WHITE, { p: [pc.x - r * 0.18, pc.y - r * 0.22, pc.z - r * 0.22], mat: 'glow' });
    if (lid != null) {
      const lidGeo = new THREE.SphereGeometry(r * 1.06, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.3);
      b.add(lidGeo, lid, { p: [ex, y, z], r: [-0.12, 0, sx * -0.22] });
    }
  }
}

/** Rayo en zigzag (Shape extruida), centrado aprox. en el origen, plano XY. */
function boltGeometry(h = 0.8, depth = 0.06) {
  const s = new THREE.Shape();
  const k = h / 0.8;
  const P = [[0.12, 0.4], [-0.16, -0.02], [0.0, -0.02], [-0.12, -0.4], [0.18, 0.06], [0.03, 0.06], [0.16, 0.4]];
  P.forEach(([x, y], i) => (i ? s.lineTo(x * k, y * k) : s.moveTo(x * k, y * k)));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1 });
  g.center();
  return g;
}

/** Huella de pata: almohadilla + 4 deditos, plano XY mirando a +Z. */
function pawPrint(b, color, { p, r = [0, 0, 0], s = 1, mat = 'gloss' }) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(s, s, s));
  const put = (x, y, rr, sc) => {
    const v = new THREE.Vector3(x, y, 0).applyMatrix4(m);
    b.add(sph(rr, 10, 8), color, { p: v.toArray(), r, s: sc.map((c) => c * s), mat });
  };
  put(0, -0.04, 0.09, [1.15, 0.9, 0.35]);
  for (let i = 0; i < 4; i++) {
    const a = (i - 1.5) * 0.5;
    put(Math.sin(a) * 0.14, 0.06 + Math.cos(a) * 0.07, 0.04, [1, 1.2, 0.4]);
  }
}

export const CHARACTER_DEFS_B = {
  // ------------------------------------------------------------- Rufo, cerdito ahorrador
  rufo: {
    accent: 0xff5d8f,
    hub: 0xff5d8f,
    eyesPos: [0, 0.1, -0.34],
    tailPos: [0, 0.4, 0.36],
    head(b, fur) {
      const dark = shade(fur, -0.14);
      const deep = 0xb8355e;
      b.add(sph(0.45, 22, 16), fur, { s: [1.12, 0.94, 1.0] });
      // papada/mejillas gorditas
      for (const sx of [-1, 1]) b.add(sph(0.2, 14, 10), fur, { p: [sx * 0.25, -0.17, -0.24], s: [1, 0.85, 0.9] });
      // hocico grande y redondo (disco al frente)
      b.add(new THREE.CylinderGeometry(0.2, 0.22, 0.2, 18), dark, { p: [0, -0.1, -0.45], r: [Math.PI / 2, 0, 0], s: [1.15, 1, 0.85] });
      b.add(new THREE.CylinderGeometry(0.19, 0.2, 0.02, 18), shade(fur, -0.07), { p: [0, -0.1, -0.555], r: [Math.PI / 2, 0, 0], s: [1.15, 1, 0.85] });
      for (const sx of [-1, 1]) b.add(sph(0.05, 10, 8), deep, { p: [sx * 0.08, -0.1, -0.56], s: [0.75, 1.15, 0.45] });
      smile(b, { r: 0.12, tube: 0.022, y: -0.27, z: -0.43, arc: Math.PI * 0.75 });
      blush(b, { spread: 0.33, y: -0.12, z: -0.34, r: 0.07 });
      // orejas puntiagudas que caen hacia adelante
      for (const sx of [-1, 1]) {
        b.add(cone(0.15, 0.3, 6), fur, { p: [sx * 0.3, 0.4, -0.06], r: [-0.55, 0, -sx * 0.75], s: [1, 1, 0.45] });
        b.add(cone(0.09, 0.2, 6), dark, { p: [sx * 0.3, 0.39, -0.1], r: [-0.55, 0, -sx * 0.75], s: [1, 1, 0.3] });
      }
      // sombrerito de copa con cinta dorada (cerdito millonario)
      const hat = { p: [0.06, 0.43, 0.04], r: [0.05, 0, -0.16] };
      const up = (d) => [hat.p[0] + Math.sin(0.16) * d, hat.p[1] + Math.cos(0.16) * d, hat.p[2]];
      b.add(new THREE.CylinderGeometry(0.28, 0.28, 0.03, 16), 0x2b2d42, { p: up(0.0), r: hat.r, mat: 'gloss' });
      b.add(new THREE.CylinderGeometry(0.16, 0.17, 0.26, 14), 0x2b2d42, { p: up(0.14), r: hat.r, mat: 'gloss' });
      b.add(new THREE.CylinderGeometry(0.172, 0.172, 0.06, 14), GOLD, { p: up(0.05), r: hat.r, mat: 'metal' });
    },
    eyes(b) {
      eyes(b, { spread: 0.17, r: 0.12, out: 0.2 });
    },
    browsFn(b) { brows(b, { spread: 0.18, y: 0.24, z: -0.42, len: 0.1, thick: 0.03, color: 0xb8355e, tilt: 0.3 }); },
    torso(b, fur) {
      // cerdito rechoncho; pezuñas oscuras
      torso(b, fur, 0xffc8d6, { scale: 1.18, armR: 0.1, handFn: (bb, hd) => {
        bb.add(sph(0.105, 14, 10), fur, { p: hd, s: [1.05, 0.9, 1] });
        for (const sx of [-1, 1]) bb.add(sph(0.05, 8, 6), 0x7a3b4f, { p: [hd[0] + sx * 0.035, hd[1] + 0.05, hd[2] - 0.08], s: [0.9, 1.1, 1] });
      } });
      // medalla de moneda dorada al cuello
      b.add(new THREE.TorusGeometry(0.2, 0.025, 4, 14), 0xe0a800, { p: [0, 0.58, -0.04], r: [Math.PI / 2 + 0.25, 0, 0], mat: 'metal' });
      b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 14), GOLD, { p: [0, 0.4, -0.31], r: [Math.PI / 2 - 0.3, 0, 0], mat: 'metal' });
      b.add(new THREE.TorusGeometry(0.07, 0.012, 4, 12), 0xe0a800, { p: [0, 0.4, -0.33], r: [-0.3, 0, 0], mat: 'metal' });
    },
    tail(b, fur) {
      // colita de tirabuzón
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const a = k * 0.95;
        const rr = 0.09 - k * 0.003;
        pts.push([Math.sin(a) * rr, k * 0.01 + (1 - Math.cos(a)) * rr, k * 0.03]);
      }
      tailChain(b, pts, 0.045, 0.032, () => shade(fur, -0.04), 26);
    },
    kart(b) {
      // alcancía dorada gigante atrás, con ranura y moneda entrando
      const C = [0, 1.2, 1.12];
      const gm = 'gloss';
      b.add(sph(0.34, 18, 14), GOLD, { p: C, s: [0.95, 0.82, 1.15], mat: gm });
      b.add(new THREE.CylinderGeometry(0.12, 0.13, 0.1, 12), 0xf2b21b, { p: [0, 1.18, 1.5], r: [Math.PI / 2, 0, 0], mat: gm });
      for (const sx of [-1, 1]) {
        b.add(sph(0.03, 6, 6), 0x9c6b1e, { p: [sx * 0.045, 1.18, 1.555] });
        b.add(cone(0.08, 0.14, 5), 0xf2b21b, { p: [sx * 0.17, 1.44, 1.3], r: [0.5, 0, -sx * 0.4], mat: gm });
        b.add(sph(0.035, 8, 6), INK, { p: [sx * 0.12, 1.3, 1.46] });
        for (const fz of [-1, 1]) b.add(new THREE.CylinderGeometry(0.06, 0.07, 0.14, 8), 0xf2b21b, { p: [sx * 0.18, 0.95, C[2] + fz * 0.22], mat: gm });
      }
      // ranura y moneda
      b.add(rbox(0.26, 0.03, 0.05, 0.01), 0x6b4a10, { p: [0, 1.475, 1.1] });
      b.add(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 14), 0xffe066, { p: [0, 1.56, 1.1], r: [Math.PI / 2, 0, 0], mat: 'gloss' });
      b.add(new THREE.TorusGeometry(0.075, 0.012, 4, 12), 0xe0a800, { p: [0, 1.56, 1.118], mat: 'metal' });
      // monedas pegadas a los lados del kart
      for (const sx of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          b.add(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 12), 0xffe066, { p: [sx * 0.815, 0.56, -0.12 + i * 0.26], r: [0, 0, Math.PI / 2], mat: 'gloss' });
          b.add(new THREE.TorusGeometry(0.065, 0.012, 4, 10), 0xe0a800, { p: [sx * 0.83, 0.56, -0.12 + i * 0.26], r: [0, Math.PI / 2, 0], mat: 'metal' });
        }
      }
    },
  },

  // ------------------------------------------------------------- Zuri, búho eléctrico
  zuri: {
    accent: 0xffd60a,
    hub: 0xffd60a,
    eyesPos: [0, 0.06, -0.41],
    tailPos: [0, 0.1, 0.34],
    head(b, fur) {
      const dark = shade(fur, -0.15);
      const disc = 0xf1d9b5;
      b.add(sph(0.45, 22, 16), fur, { s: [1.14, 0.96, 1.0] });
      // disco facial (dos lóbulos claros con borde oscuro)
      for (const sx of [-1, 1]) {
        b.add(sph(0.25, 16, 12), dark, { p: [sx * 0.17, 0.05, -0.34], s: [1, 1.05, 0.42] });
        b.add(sph(0.23, 16, 12), disc, { p: [sx * 0.17, 0.05, -0.365], s: [1, 1.03, 0.42] });
      }
      // "V" de plumas en la frente
      for (const sx of [-1, 1]) b.add(cone(0.06, 0.24, 4), dark, { p: [sx * 0.07, 0.3, -0.37], r: [0, 0, sx * 0.9], s: [1, 1, 0.4] });
      // pico ganchudo pequeño
      b.add(cone(0.065, 0.2, 8), 0xffa31a, { p: [0, -0.09, -0.43], r: [-Math.PI / 2 - 0.55, 0, 0], s: [1, 1, 0.8] });
      b.add(sph(0.065, 10, 8), 0xffa31a, { p: [0, -0.04, -0.4] });
      // penachos de las orejas
      for (const sx of [-1, 1]) {
        b.add(cone(0.12, 0.34, 5), fur, { p: [sx * 0.34, 0.43, -0.02], r: [-0.15, 0, -sx * 0.55], s: [1, 1, 0.55] });
        b.add(cone(0.07, 0.24, 5), dark, { p: [sx * 0.43, 0.5, 0.0], r: [-0.1, 0, -sx * 0.85], s: [1, 1, 0.5] });
      }
      // motitas en la coronilla
      for (const [x, y, z] of [[0.18, 0.36, 0.06], [-0.2, 0.34, 0.1], [0.02, 0.4, 0.2], [0.32, 0.18, 0.22], [-0.33, 0.16, 0.25]]) {
        b.add(sph(0.04, 8, 6), disc, { p: [x, y, z], s: [1, 0.5, 1] });
      }
    },
    eyes(b) {
      // ojazos ámbar
      irisEyes(b, { spread: 0.17, r: 0.155, iris: 0xffc300, out: 0.18, pupil: 0.52, ring: 0x5a3a20 });
    },
    browsFn() {},
    torso(b, fur) {
      const dark = shade(fur, -0.15);
      const belly = 0xf1d9b5;
      // alas como brazos: plumas largas en la "mano" agarrando el volante
      torso(b, fur, belly, { scale: 1.05, armR: 0.095, handFn: (bb, hd, sx) => {
        bb.add(sph(0.1, 14, 10), fur, { p: hd, s: [1.1, 0.85, 1] });
        for (let k = 0; k < 3; k++) {
          bb.add(sph(0.05, 8, 6), dark, { p: [hd[0] + sx * (0.03 + k * 0.03), hd[1] + 0.05 - k * 0.02, hd[2] - 0.07 + k * 0.03], s: [0.8, 0.7, 1.6] });
        }
      } });
      // plumas del ala sobre el hombro
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          b.add(sph(0.08, 10, 8), k % 2 ? fur : dark, { p: [sx * (0.37 + k * 0.01), 0.36 - k * 0.07, 0.02 + k * 0.08], r: [0.3, 0, sx * 0.2], s: [0.45, 1.3, 0.9] });
        }
      }
      // patrón de plumas en la panza (chevrones)
      const bc = [0, 0.27, -0.1];
      const R = [0.27 * 0.95 * 1.05, 0.27 * 1.05, 0.27 * 0.7];
      for (const [row, n] of [[0.18, 2], [0.06, 3], [-0.06, 2]]) {
        for (let i = 0; i < n; i++) {
          const x = (i - (n - 1) / 2) * 0.11;
          const y = bc[1] + row;
          const t = 1 - (x / R[0]) ** 2 - ((y - bc[1]) / R[1]) ** 2;
          const z = bc[2] - R[2] * Math.sqrt(Math.max(0, t)) - 0.005;
          for (const sx of [-1, 1]) {
            b.add(new THREE.CapsuleGeometry(0.012, 0.045, 2, 4), 0xa8774f, { p: [x + sx * 0.02, y, z], r: [0, 0, sx * 0.8] });
          }
        }
      }
    },
    tail(b, fur) {
      // abanico de plumas de la cola
      const dark = shade(fur, -0.15);
      for (let k = -2; k <= 2; k++) {
        b.add(sph(0.08, 10, 8), Math.abs(k) % 2 ? dark : fur, { p: [k * 0.07, -0.08, 0.1], r: [0.9, 0, k * 0.18], s: [0.55, 1.6, 0.35] });
      }
    },
    kart(b, ch) {
      // alerón con forma de rayo + antena con rayo brillante
      const bolt = 0xffe14d;
      for (const sx of [-1, 1]) b.limb([sx * 0.28, 0.86, 1.08], [sx * 0.28, 1.28, 1.2], 0.04, 0x3a3f4f, { cyl: true });
      b.add(rbox(1.2, 0.07, 0.36, 0.03), shade(ch.kartColor, 0.1), { p: [0, 1.3, 1.22], r: [-0.12, 0, 0], mat: 'gloss' });
      // rayos laterales como placas del alerón
      for (const sx of [-1, 1]) {
        b.add(boltGeometry(0.62, 0.04), bolt, { p: [sx * 0.62, 1.3, 1.22], r: [0, Math.PI / 2, sx * 0.0], mat: 'glow' });
      }
      // gran rayo vertical en el centro
      b.add(boltGeometry(0.75, 0.06), bolt, { p: [0, 1.72, 1.24], r: [0, 0, -0.15], mat: 'glow' });
      b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 6), 0x3a3f4f, { p: [0, 1.38, 1.24] });
      // rayos pintados en los costados
      for (const sx of [-1, 1]) {
        b.add(boltGeometry(0.42, 0.02), bolt, { p: [sx * 0.815, 0.55, -0.02], r: [0, sx * Math.PI / 2, Math.PI / 2 - 0.2], mat: 'gloss' });
      }
    },
  },

  // ------------------------------------------------------------- Misu, gata calicó
  misu: {
    accent: 0xff5d8f,
    hub: 0xff5d8f,
    eyesPos: [0, 0.07, -0.32],
    tailPos: [0, 0.14, 0.34],
    head(b, fur) {
      const ORANGE = 0xf4a261;
      const DARK = 0x3d3a40;
      // manchas calicó por vértice: naranja sobre el ojo/oreja derecha, oscura en la nuca izquierda
      const calico = (x, y, z) => {
        if (x > 0.06 && y > -0.02 && z < 0.25) return ORANGE;
        if (x < -0.05 && z > 0.05 && y > -0.05) return DARK;
        return fur;
      };
      b.add(sph(0.43, 22, 16), calico, { s: [1.12, 0.92, 1.0] });
      // mejillas esponjosas laterales (con sombra gris para que se lea sobre la nieve)
      for (const sx of [-1, 1]) b.add(cone(0.14, 0.26, 6), 0xe9ecef, { p: [sx * 0.44, -0.12, -0.06], r: [0, 0, sx * 1.8], s: [1, 1, 0.7] });
      // hocico: dos almohadillas + naricita rosa + boquita en "w"
      for (const sx of [-1, 1]) b.add(sph(0.1, 12, 10), WHITE, { p: [sx * 0.075, -0.17, -0.38], s: [1, 0.8, 0.8] });
      b.add(cone(0.05, 0.06, 3), 0xff7aa8, { p: [0, -0.1, -0.45], r: [Math.PI / 2 + 0.2, Math.PI, Math.PI], s: [1.3, 1, 1] });
      b.add(sph(0.035, 8, 6), 0xff7aa8, { p: [0, -0.095, -0.44], s: [1.4, 0.8, 0.9] });
      for (const sx of [-1, 1]) {
        b.add(new THREE.TorusGeometry(0.045, 0.013, 5, 10, Math.PI * 0.85), 0x6b2b3a, { p: [sx * 0.045, -0.15, -0.455], r: [0.15, 0, Math.PI + Math.PI * 0.075] });
      }
      // bigotes
      for (const sx of [-1, 1]) {
        for (let k = -1; k <= 1; k++) {
          b.limb([sx * 0.16, -0.15 + k * 0.03, -0.4], [sx * 0.48, -0.11 + k * 0.08, -0.36], 0.007, 0x495057, { cyl: true, seg: 4 });
        }
      }
      blush(b, { spread: 0.3, y: -0.1, z: -0.33, r: 0.06 });
      // orejas puntiagudas con interior rosa
      for (const sx of [-1, 1]) {
        const col = sx > 0 ? ORANGE : DARK;
        b.add(cone(0.16, 0.32, 4), col, { p: [sx * 0.27, 0.42, 0.0], r: [0, Math.PI / 4, -sx * 0.32], s: [1, 1, 0.55] });
        b.add(cone(0.095, 0.21, 4), 0xffb3c6, { p: [sx * 0.265, 0.4, -0.05], r: [0, Math.PI / 4, -sx * 0.32], s: [1, 1, 0.3] });
      }
      // lacito rosa junto a la oreja
      for (const sx of [-1, 1]) b.add(cone(0.06, 0.12, 4), 0xff5d8f, { p: [-0.25 + sx * 0.07, 0.36, -0.2], r: [0, 0, sx * Math.PI / 2], s: [1, 1, 0.5] });
      b.add(sph(0.03, 8, 6), 0xd63a6f, { p: [-0.25, 0.36, -0.21] });
    },
    eyes(b) {
      // ojos verdes con pupila rasgada y pestañas
      irisEyes(b, { spread: 0.165, r: 0.13, iris: 0x7bd88f, out: 0.25, pupil: 0.5, pupilS: [0.45, 1.25, 0.5], lid: null });
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          b.add(new THREE.CapsuleGeometry(0.012, 0.05, 2, 4), INK, { p: [sx * (0.27 + k * 0.02), 0.09 - k * 0.05, 0.03], r: [0, 0, -sx * (1.0 + k * 0.4)] });
        }
      }
    },
    browsFn() {},
    torso(b, fur) {
      const ORANGE = 0xf4a261;
      const DARK = 0x3d3a40;
      // mancha naranja en la espalda y oscura en el hombro izquierdo
      const calico = (x, y, z) => {
        if (z > 0.18 && x > -0.05 && y > 0.12) return ORANGE;
        if (x < -0.25 && y > 0.3 && z > -0.1) return DARK;
        return fur;
      };
      torso(b, calico, 0xfff0f3, { scale: 0.98, armR: 0.08, handFn: pawFingers(fur, 3, 0xffb3c6, 0.04) });
      // collar rosa con cascabel dorado
      b.add(new THREE.TorusGeometry(0.2, 0.045, 5, 14), 0xff5d8f, { p: [0, 0.58, -0.03], r: [Math.PI / 2 + 0.15, 0, 0] });
      b.add(sph(0.06, 10, 8), GOLD, { p: [0, 0.52, -0.25], mat: 'metal' });
      b.add(new THREE.TorusGeometry(0.06, 0.008, 3, 10), 0x9c6b1e, { p: [0, 0.52, -0.25], r: [Math.PI / 2, 0, 0] });
    },
    tail(b, fur) {
      // cola larga que sube y se curva como un signo de interrogación
      const ORANGE = 0xf4a261;
      const DARK = 0x3d3a40;
      tailChain(b, [[0, 0, 0], [0.12, 0.08, 0.3], [0.35, 0.3, 0.45], [0.55, 0.62, 0.45], [0.6, 0.9, 0.34], [0.5, 1.0, 0.24]],
        (t) => 0.07 + Math.sin(t * Math.PI) * 0.025, 0, (t) => (t > 0.82 ? DARK : t > 0.35 && t < 0.55 ? ORANGE : fur), 22);
    },
    kart(b) {
      const pinkC = 0xff5d8f;
      // aletas traseras con forma de orejas de gato
      for (const sx of [-1, 1]) {
        b.add(cone(0.2, 0.5, 4), 0x3a4256, { p: [sx * 0.3, 1.18, 1.18], r: [0, Math.PI / 4, -sx * 0.2], s: [1, 1, 0.35], mat: 'gloss' });
        b.add(cone(0.12, 0.32, 4), 0xffb3c6, { p: [sx * 0.3, 1.14, 1.12], r: [0, Math.PI / 4, -sx * 0.2], s: [1, 1, 0.2], mat: 'gloss' });
      }
      // huella de pata en la parte trasera del motor
      pawPrint(b, pinkC, { p: [0, 1.05, 1.27], r: [0, 0, 0], s: 0.9 });
      // arañazos (zarpazo) en los costados
      for (const sx of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          b.add(rbox(0.03, 0.4, 0.06, 0.01), i === 1 ? WHITE : pinkC, { p: [sx * 0.81, 0.58, -0.25 + i * 0.13], r: [0.55, 0, 0], mat: 'gloss' });
        }
      }
      // garras en la nariz
      for (let i = -1; i <= 1; i++) b.add(cone(0.035, 0.14, 5), 0xe9ecef, { p: [i * 0.12, 0.42, -1.48], r: [-Math.PI / 2 - 0.4, 0, 0], mat: 'metal' });
    },
  },
};
