// Tatuajes como calcomanías 3D: cada diseño se dibuja una vez con Canvas 2D en un atlas compartido
// y se proyecta sobre la malla del piloto con DecalGeometry. Un atlas + un material = un draw call
// extra por nodo (torso o cabeza), sin archivos externos.
import * as THREE from 'three';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CELL = 256;
const GRID = 5; // atlas de 5x5 celdas de 256 px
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
  // Nilo: carpa koi entre olas (espalda)
  koi(ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      for (let x = 10; x <= 246; x += 6) ctx.lineTo(x, 200 + i * 18 + Math.sin(x / 18 + i) * 8);
      ctx.strokeStyle = '#2d5d8a'; ctx.lineWidth = 9; ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(60, 150); ctx.bezierCurveTo(70, 70, 170, 40, 200, 90); ctx.bezierCurveTo(190, 140, 120, 180, 60, 150); ctx.closePath();
    ctx.fillStyle = '#e8743a'; ctx.fill(); stroke(ctx, 8);
    ctx.beginPath(); ctx.moveTo(62, 150); ctx.lineTo(18, 120); ctx.lineTo(26, 190); ctx.closePath(); ctx.fillStyle = '#e8743a'; ctx.fill(); stroke(ctx, 7);
    for (const [x, y] of [[110, 100], [140, 90], [125, 125], [160, 115]]) { ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fillStyle = '#f3e7d0'; ctx.fill(); }
    ctx.beginPath(); ctx.arc(182, 88, 6, 0, Math.PI * 2); ctx.fillStyle = INK; ctx.fill();
  },
  // Kiko: conteo de días a la cárcel (antebrazo)
  conteo(ctx) {
    ctx.strokeStyle = 'rgba(28,32,44,0.92)'; ctx.lineWidth = 11; ctx.lineCap = 'round';
    for (let g = 0; g < 3; g++) {
      const ox = 22 + g * 78;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(ox + i * 14, 70); ctx.lineTo(ox + i * 14 + 4, 186); ctx.stroke(); }
      if (g < 2) { ctx.beginPath(); ctx.moveTo(ox - 8, 160); ctx.lineTo(ox + 58, 92); ctx.stroke(); }
    }
  },
  // Pipo: ancla con brújula, estilo marinero
  ancla(ctx) {
    ctx.beginPath(); ctx.arc(128, 70, 46, 0, Math.PI * 2); ctx.fillStyle = '#f1e7cf'; ctx.fill(); stroke(ctx, 8);
    ctx.beginPath(); ctx.moveTo(128, 30); ctx.lineTo(140, 70); ctx.lineTo(128, 110); ctx.lineTo(116, 70); ctx.closePath(); ctx.fillStyle = '#b8332b'; ctx.fill(); stroke(ctx, 5);
    ctx.fillStyle = '#2d4f7a';
    ctx.fillRect(118, 112, 20, 110); ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.strokeRect(118, 112, 20, 110);
    ctx.fillRect(84, 128, 88, 16); ctx.strokeRect(84, 128, 88, 16);
    ctx.beginPath(); ctx.moveTo(40, 170); ctx.quadraticCurveTo(60, 246, 128, 236); ctx.quadraticCurveTo(196, 246, 216, 170);
    ctx.lineWidth = 20; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 11; ctx.strokeStyle = '#2d4f7a'; ctx.stroke();
  },
  // Lila: zanahoria old school con cinta TURBO
  zanahoria(ctx) {
    ctx.beginPath(); ctx.moveTo(84, 60); ctx.quadraticCurveTo(128, 40, 172, 60); ctx.lineTo(132, 236); ctx.quadraticCurveTo(128, 244, 124, 236); ctx.closePath();
    ctx.fillStyle = '#e8762a'; ctx.fill(); stroke(ctx, 9);
    for (const a of [-0.5, 0, 0.5]) { ctx.save(); ctx.translate(128, 54); ctx.rotate(a); ctx.beginPath(); ctx.ellipse(0, -26, 12, 30, 0, 0, Math.PI * 2); ctx.fillStyle = '#3f8a4a'; ctx.fill(); stroke(ctx, 6); ctx.restore(); }
    ctx.beginPath(); ctx.rect(26, 120, 204, 40); ctx.fillStyle = '#2b2f45'; ctx.fill(); stroke(ctx, 7);
    ctx.fillStyle = '#f1e7cf'; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('TURBO', 128, 141);
  },
  // Toto: insignia militar desvanecida (alfa bajo: tatuaje viejo)
  insignia(ctx) {
    ctx.globalAlpha = 0.6;
    ctx.beginPath(); ctx.moveTo(128, 20); ctx.lineTo(226, 70); ctx.lineTo(226, 150); ctx.lineTo(128, 236); ctx.lineTo(30, 150); ctx.lineTo(30, 70); ctx.closePath();
    ctx.fillStyle = '#5a6b4a'; ctx.fill(); stroke(ctx, 9);
    ctx.strokeStyle = '#1c2a3a'; ctx.lineWidth = 14;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(62, 110 + i * 34); ctx.lineTo(128, 80 + i * 34); ctx.lineTo(194, 110 + i * 34); ctx.stroke(); }
    ctx.globalAlpha = 1;
  },
  // Rufo: signo de pesos y un dado en los nudillos
  dolarDados(ctx) {
    ctx.fillStyle = 'rgba(24,30,46,0.92)'; ctx.font = 'bold 170px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('$', 70, 132);
    ctx.save(); ctx.translate(182, 128); ctx.rotate(0.25);
    ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(24,30,46,0.92)'; ctx.strokeRect(-48, -48, 96, 96);
    for (const [x, y] of [[-24, -24], [24, 24], [0, 0], [24, -24], [-24, 24]]) { ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  },
  // Zuri: quemadura de rayo (figura de Lichtenberg), ramas que se abren al azar
  lichtenberg(ctx) {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed % 1000) / 1000; };
    const branch = (x, y, a, w, depth) => {
      if (depth <= 0 || w < 1) return;
      const len = 18 + rnd() * 22;
      const nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny);
      ctx.strokeStyle = 'rgba(120,40,40,0.55)'; ctx.lineWidth = w + 4; ctx.stroke();
      ctx.strokeStyle = 'rgba(232,170,150,0.95)'; ctx.lineWidth = w; ctx.stroke();
      branch(nx, ny, a + (rnd() - 0.5) * 0.7, w * 0.88, depth - 1);
      if (rnd() < 0.45) branch(nx, ny, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.5), w * 0.6, depth - 2);
    };
    ctx.lineCap = 'round';
    for (const a of [-1.9, -1.4, -1.0, -2.3]) branch(128, 236, a, 12, 9);
  },
  // Misu: daga pequeña (cuello)
  daga(ctx) {
    ctx.save(); ctx.translate(128, 128); ctx.rotate(0.5);
    ctx.beginPath(); ctx.moveTo(0, -116); ctx.lineTo(18, -20); ctx.lineTo(-18, -20); ctx.closePath(); ctx.fillStyle = '#c9ced6'; ctx.fill(); stroke(ctx, 8);
    ctx.fillStyle = '#7a2a3a'; ctx.fillRect(-46, -22, 92, 18); ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.strokeRect(-46, -22, 92, 18);
    ctx.fillStyle = '#3a2418'; ctx.fillRect(-10, -4, 20, 70); ctx.strokeRect(-10, -4, 20, 70);
    ctx.beginPath(); ctx.arc(0, 78, 14, 0, Math.PI * 2); ctx.fillStyle = '#7a2a3a'; ctx.fill(); stroke(ctx, 6);
    ctx.restore();
  },
  // Gaspar: cumbre con nieve, la cota que coronó y una línea de ruta
  cumbre(ctx) {
    ctx.beginPath(); ctx.arc(128, 116, 100, 0, Math.PI * 2); ctx.fillStyle = '#e9e1cc'; ctx.fill(); stroke(ctx, 8);
    ctx.beginPath(); ctx.moveTo(36, 170); ctx.lineTo(104, 60); ctx.lineTo(136, 104); ctx.lineTo(160, 78); ctx.lineTo(220, 170); ctx.closePath();
    ctx.fillStyle = '#4a5a6e'; ctx.fill(); stroke(ctx, 7);
    ctx.beginPath(); ctx.moveTo(84, 92); ctx.lineTo(104, 60); ctx.lineTo(124, 88); ctx.lineTo(112, 84); ctx.lineTo(102, 96); ctx.lineTo(94, 86); ctx.closePath();
    ctx.fillStyle = '#f7f4ec'; ctx.fill(); stroke(ctx, 4);
    ctx.setLineDash([10, 9]); ctx.beginPath(); ctx.moveTo(60, 166); ctx.quadraticCurveTo(120, 140, 104, 64);
    ctx.lineWidth = 5; ctx.strokeStyle = '#b8332b'; ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = INK; ctx.font = 'bold 40px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('4810', 128, 222);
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
