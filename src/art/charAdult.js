// Piezas para el estilo "cartoon adulto" que van aparte de la malla esculpida (sdf.js):
// los ojos, que necesitan su propio nodo para parpadear.
import * as THREE from 'three';
import { INK, sph } from './charParts.js';

const SCLERA = 0xece6d8;

/**
 * Ojos pequeños con iris, párpado superior caído y párpado inferior que recorta el círculo.
 * lid: color de la piel · drop: [izq, der] cuánto cae el párpado (0 alerta, 1 casi cerrado)
 * slit: pupila rasgada vertical · bar: pupila horizontal (cabras) · tilt: el párpado baja hacia la nariz (ceño) · flat: aplana el
 * ojo en Z para que quede metido en la cara y no parezca una canica pegada.
 */
export function adultEyes(b, {
  spread, r, y = 0, z = 0, out = 0.15, lid, iris = 0x6b4a1e, drop = [0.45, 0.45],
  slit = false, bar = false, tilt = 0.22, low = 32, flat = 0.6,
}) {
  for (const sx of [-1, 1]) {
    const ex = sx * spread;
    const d = drop[sx < 0 ? 0 : 1];
    const dir = new THREE.Vector3(sx * Math.sin(out) * 0.6, 0.02, -1).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
    const ry = [0, -sx * out * 0.6, 0];
    b.add(sph(r, 18, 14), SCLERA, { p: [ex, y, z], r: ry, s: [1, 1, flat] });
    // iris y pupila: discos aplastados justo delante de la esclerótica
    const ic = new THREE.Vector3(ex - sx * r * 0.05, y, z - r * flat * 0.92);
    b.add(sph(r * 0.6, 12, 9), iris, { p: ic.toArray(), q, s: [1, 1, 0.22] });
    const pc = ic.clone().add(new THREE.Vector3(0, 0, -r * 0.05));
    b.add(sph(r * 0.3, 10, 8), INK, { p: pc.toArray(), q, s: slit ? [0.36, 1.2, 0.2] : bar ? [1.5, 0.42, 0.2] : [1, 1, 0.2] });
    // brillo bajo el borde del párpado (si el ojo está casi cerrado no se ve)
    if (d < 0.8) b.add(sph(r * 0.09, 6, 5), 0xffffff, { p: [pc.x + r * 0.18, pc.y - r * 0.02, pc.z - r * 0.03], mat: 'glow' });
    // párpado superior: el borde cruza el ojo a una altura que baja con `drop` (grados sobre el horizonte)
    const edge = 42 - d * 48;
    const cover = THREE.MathUtils.degToRad(90 - edge);
    const lidGeo = new THREE.SphereGeometry(r * 1.08, 12, 5, 0, Math.PI * 2, 0, cover);
    b.add(lidGeo, lid, { p: [ex, y, z], r: [-0.12, ry[1], sx * -tilt], s: [1, 1, flat * 1.12] });
    // párpado inferior: recorta el ojo por abajo (quita lo redondo de caricatura)
    if (low > 0) {
      const lowCover = THREE.MathUtils.degToRad(90 - low);
      const lowGeo = new THREE.SphereGeometry(r * 1.06, 12, 3, 0, Math.PI * 2, Math.PI - lowCover, lowCover);
      b.add(lowGeo, lid, { p: [ex, y, z], r: [0.1, ry[1], sx * 0.08], s: [1, 1, flat * 1.1] });
    }
  }
}
