// Tatuajes como calcomanías 3D: cada diseño se dibuja una vez con Canvas 2D en un atlas compartido
// y se proyecta sobre la malla del piloto con DecalGeometry. Un atlas + un material = un draw call
// extra por nodo (torso o cabeza), sin archivos externos.
import * as THREE from 'three';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CELL = 256;
const GRID = 4; // atlas de 4x4 celdas de 256 px
const INK = '#14171f';

// ---------- diseños (cada uno dibuja en una celda de 256x256 con origen arriba a la izquierda) ----------
/** Trazo "old school": contorno negro grueso sobre el relleno. */
function stroke(ctx, w = 9) {
  ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = INK; ctx.stroke();
}

const DESIGNS = {
  // Bruno: hacha cruzada sobre un pino, dentro de un escudo
  hachaPino(ctx) {
    // escudo de fondo
    ctx.beginPath();
    ctx.moveTo(128, 18); ctx.lineTo(222, 52); ctx.quadraticCurveTo(222, 170, 128, 238);
    ctx.quadraticCurveTo(34, 170, 34, 52); ctx.closePath();
    ctx.fillStyle = '#d8c79a'; ctx.fill(); stroke(ctx, 10);
    // pino: tres pisos de triángulos
    ctx.fillStyle = '#2f6b45';
    for (const [y, w] of [[60, 34], [95, 50], [132, 66]]) {
      ctx.beginPath(); ctx.moveTo(128, y - 22); ctx.lineTo(128 + w, y + 34); ctx.lineTo(128 - w, y + 34); ctx.closePath();
      ctx.fill(); stroke(ctx, 7);
    }
    ctx.fillStyle = '#5a3a1e'; ctx.fillRect(118, 166, 20, 34); ctx.strokeRect(118, 166, 20, 34);
    // hacha cruzada en diagonal
    ctx.save(); ctx.translate(128, 128); ctx.rotate(-0.75);
    ctx.fillStyle = '#7a4f2a'; ctx.fillRect(-8, -96, 16, 192); ctx.lineWidth = 7; ctx.strokeRect(-8, -96, 16, 192);
    ctx.beginPath(); ctx.moveTo(8, -92); ctx.quadraticCurveTo(70, -100, 66, -40); ctx.quadraticCurveTo(36, -54, 8, -50); ctx.closePath();
    ctx.fillStyle = '#c9ced6'; ctx.fill(); stroke(ctx, 7);
    ctx.restore();
    // cinta con texto
    ctx.beginPath(); ctx.rect(30, 196, 196, 34); ctx.fillStyle = '#b8332b'; ctx.fill(); stroke(ctx, 7);
    ctx.fillStyle = '#f3ead2'; ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('MONTE', 128, 214);
  },
  // cicatrices: tres zarpazos paralelos en diagonal, piel clara con borde rosado y puntos de sutura viejos
  zarpazos(ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const x = 70 + i * 52;
      ctx.beginPath();
      ctx.moveTo(x, 18); ctx.quadraticCurveTo(x + 6, 128, x - 34, 238);
      ctx.strokeStyle = 'rgba(120,52,48,0.55)'; ctx.lineWidth = 17; ctx.stroke();
      ctx.strokeStyle = 'rgba(196,140,116,0.95)'; ctx.lineWidth = 9; ctx.stroke();
    }
  },
  // boca seria con las comisuras hacia abajo
  bocaSeria(ctx) {
    ctx.beginPath();
    ctx.moveTo(24, 150); ctx.quadraticCurveTo(70, 118, 128, 124); ctx.quadraticCurveTo(186, 118, 232, 150);
    ctx.strokeStyle = 'rgba(40,18,16,0.95)'; ctx.lineWidth = 24; ctx.lineCap = 'round'; ctx.stroke();
  },
  // Tuko: llamas de picadas nocturnas, para el antebrazo (largas en vertical)
  llamas(ctx) {
    const tongue = (x, w, h, fill) => {
      ctx.beginPath();
      ctx.moveTo(x - w, 246);
      ctx.bezierCurveTo(x - w * 1.2, 170, x + w * 0.6, 150, x - w * 0.2, 246 - h);
      ctx.bezierCurveTo(x + w * 1.3, 160, x + w * 1.1, 200, x + w, 246);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); stroke(ctx, 7);
    };
    tongue(70, 40, 190, '#e8562a'); tongue(186, 40, 170, '#e8562a'); tongue(128, 52, 236, '#f08a24');
    tongue(128, 24, 140, '#f6cf3c');
  },
  // Tuko: su número de carreras, estilo placa de competencia
  num77(ctx) {
    ctx.beginPath(); ctx.arc(128, 128, 104, 0, Math.PI * 2); ctx.fillStyle = '#f1e7cf'; ctx.fill(); stroke(ctx, 12);
    ctx.font = 'bold italic 128px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 10; ctx.strokeStyle = INK; ctx.strokeText('77', 124, 136);
    ctx.fillStyle = '#c23a2b'; ctx.fillText('77', 124, 136);
  },
  // media sonrisa ladeada (sube la comisura derecha de la cara, que en la textura queda a la izquierda)
  bocaLadeada(ctx) {
    ctx.beginPath();
    ctx.moveTo(14, 104); ctx.quadraticCurveTo(70, 150, 150, 140); ctx.quadraticCurveTo(206, 134, 242, 150);
    ctx.strokeStyle = 'rgba(30,24,16,0.95)'; ctx.lineWidth = 16; ctx.lineCap = 'round'; ctx.stroke();
  },
  // Mora: pico y pala cruzados con la cinta de su mina
  picoPala(ctx) {
    ctx.save(); ctx.translate(128, 112);
    for (const sgn of [-1, 1]) {
      ctx.save(); ctx.rotate(sgn * 0.7);
      ctx.fillStyle = '#7a5532'; ctx.fillRect(-7, -86, 14, 160); ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.strokeRect(-7, -86, 14, 160);
      ctx.beginPath();
      if (sgn < 0) { ctx.moveTo(-62, -70); ctx.quadraticCurveTo(0, -112, 62, -70); ctx.quadraticCurveTo(0, -92, -62, -70); }
      else { ctx.moveTo(-26, -92); ctx.lineTo(26, -92); ctx.lineTo(22, -40); ctx.quadraticCurveTo(0, -24, -22, -40); ctx.closePath(); }
      ctx.fillStyle = '#9aa3ad'; ctx.fill(); stroke(ctx, 7);
      ctx.restore();
    }
    ctx.restore();
    ctx.beginPath(); ctx.rect(26, 186, 204, 42); ctx.fillStyle = '#2f4a66'; ctx.fill(); stroke(ctx, 7);
    ctx.fillStyle = '#efe4c8'; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('MINA 7', 128, 208);
  },
  // corte recto en la mejilla con puntos de sutura viejos
  cortada(ctx) {
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(40, 200); ctx.lineTo(216, 56);
    ctx.strokeStyle = 'rgba(110,50,52,0.6)'; ctx.lineWidth = 18; ctx.stroke();
    ctx.strokeStyle = 'rgba(205,150,140,0.95)'; ctx.lineWidth = 9; ctx.stroke();
    ctx.strokeStyle = 'rgba(90,40,40,0.8)'; ctx.lineWidth = 5;
    for (let i = 1; i < 6; i++) {
      const x = 40 + i * 29, y = 200 - i * 24;
      ctx.beginPath(); ctx.moveTo(x - 12, y - 14); ctx.lineTo(x + 12, y + 14); ctx.stroke();
    }
  },
  // lente estrellado
  grieta(ctx) {
    ctx.strokeStyle = 'rgba(240,248,255,0.95)'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    const c = [150, 100];
    for (const [x, y] of [[20, 40], [240, 30], [230, 200], [60, 236], [10, 150], [128, 250]]) {
      ctx.beginPath(); ctx.moveTo(c[0], c[1]);
      ctx.lineTo((c[0] + x) / 2 + 10, (c[1] + y) / 2 - 8); ctx.lineTo(x, y); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(c[0], c[1], 30, 0, Math.PI * 2); ctx.stroke();
  },
  // Chispa: parche de bandera a cuadros (pecho)
  parcheBandera(ctx) {
    ctx.beginPath(); ctx.roundRect(28, 52, 200, 152, 22); ctx.fillStyle = '#f1ead8'; ctx.fill(); stroke(ctx, 10);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
      if ((i + j) % 2) continue;
      ctx.fillStyle = '#1c1c22'; ctx.fillRect(50 + i * 26, 76 + j * 26, 26, 26);
    }
  },
  // Chispa: parche de rally del hombro
  parcheRally(ctx) {
    ctx.beginPath(); ctx.arc(128, 116, 100, 0, Math.PI * 2); ctx.fillStyle = '#f1ead8'; ctx.fill(); stroke(ctx, 10);
    ctx.beginPath();
    ctx.moveTo(150, 30); ctx.lineTo(92, 124); ctx.lineTo(130, 124); ctx.lineTo(104, 204); ctx.lineTo(170, 104); ctx.lineTo(132, 104); ctx.closePath();
    ctx.fillStyle = '#e39a2c'; ctx.fill(); stroke(ctx, 7);
    ctx.beginPath(); ctx.rect(30, 206, 196, 42); ctx.fillStyle = '#1c1c22'; ctx.fill(); stroke(ctx, 6);
    ctx.fillStyle = '#f1ead8'; ctx.font = 'bold 32px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('RALLY', 128, 228);
  },
};
const ORDER = Object.keys(DESIGNS);

let ATLAS = null;
function atlas() {
  if (ATLAS) return ATLAS;
  const cv = document.createElement('canvas');
  cv.width = cv.height = CELL * GRID;
  const ctx = cv.getContext('2d');
  ORDER.forEach((k, i) => {
    ctx.save();
    ctx.translate((i % GRID) * CELL, Math.floor(i / GRID) * CELL);
    ctx.beginPath(); ctx.rect(0, 0, CELL, CELL); ctx.clip();
    DESIGNS[k](ctx);
    ctx.restore();
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({
    map: tex, transparent: true, alphaTest: 0.04, depthWrite: false, roughness: 0.75,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  mat.name = 'art-tattoo';
  ATLAS = { tex, mat };
  return ATLAS;
}

const _o = new THREE.Object3D();
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();

/**
 * Proyecta los tatuajes de una lista sobre las geometrías de un nodo.
 * geos: {matKey: BufferGeometry} tal como salen de Builder · list: [{design, p, n, size:[w,h], depth, rot}]
 * Devuelve una geometría con UV al atlas, o null.
 */
export function buildTattoos(geos, list) {
  if (!geos || !list?.length) return null;
  atlas();
  const targets = Object.entries(geos).filter(([k]) => k === 'fur' || k === 'smooth').map(([, g]) => new THREE.Mesh(g));
  const out = [];
  for (const t of list) {
    const idx = ORDER.indexOf(t.design);
    if (idx < 0) continue;
    _p.set(...t.p);
    _n.set(...t.n).normalize();
    // el proyector mira a lo largo de la normal (+Z del objeto apunta hacia afuera de la piel)
    _o.position.copy(_p);
    _o.lookAt(_p.clone().add(_n));
    _o.rotateZ(t.rot ?? 0);
    const size = new THREE.Vector3(t.size[0], t.size[1], t.depth ?? 0.2);
    for (const m of targets) {
      const g = new DecalGeometry(m, _p, _o.rotation.clone(), size);
      if (!g.attributes.position.count) continue;
      // UV 0..1 del proyector → celda del atlas (v crece hacia arriba en WebGL)
      const uv = g.attributes.uv;
      const u0 = (idx % GRID) / GRID;
      const v0 = 1 - (Math.floor(idx / GRID) + 1) / GRID;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) / GRID, v0 + uv.getY(i) / GRID);
      out.push(g);
    }
  }
  if (!out.length) return null;
  const merged = mergeGeometries(out, false);
  out.forEach((g) => g.dispose());
  return merged;
}

/** Malla de tatuajes lista para colgar del mismo nodo que la geometría proyectada. */
export function tattooMesh(geo) {
  const m = new THREE.Mesh(geo, atlas().mat);
  m.name = 'tattoos';
  return m;
}
