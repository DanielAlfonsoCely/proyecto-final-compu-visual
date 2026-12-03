// Utilidades de construcción procedural: cada pieza se hornea con su color en un atributo de
// vértice y todas las piezas que comparten material se fusionan en una sola geometría.
// Así un personaje completo cuesta pocos draw calls y todos comparten unos pocos materiales.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ---------- Materiales compartidos (vertexColors) ----------
const MATS = {};
/** Tiempo compartido (s) de los materiales animados 'cloth' y 'jet'; se actualiza solo al renderizar esas mallas. */
const ART_TIME = { value: 0 };
const GLSL_HASH = 'fract(sin(dot(wp.xz, vec2(12.9898, 78.233))) * 43758.5453)';
/**
 * Materiales globales compartidos por todo el arte.
 * smooth: personajes · flat: props low-poly · gloss: pintura del kart · glow: emisivo sin luz
 * ice: translúcido brillante · metal: cromados
 */
export function getMat(kind = 'smooth') {
  if (MATS[kind]) return MATS[kind];
  let m;
  switch (kind) {
    case 'flat':
      m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, flatShading: true });
      break;
    case 'gloss':
      m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.05 });
      break;
    case 'metal':
      m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.75 });
      break;
    case 'glow':
      m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
      break;
    case 'sculpt':
      // malla única de los pilotos esculpidos (sdf.js): el atributo aMat elige por vértice
      // 0 pelo (ruido de mechones) · 1 franela (cuadros) · 2 tela/cuero mate · 3 brillante (nariz)
      m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
      m.onBeforeCompile = (s) => {
        s.vertexShader = 'attribute vec4 aMat;\nvarying vec4 vMat;\nvarying vec3 vSP;\n' + s.vertexShader
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n vMat = aMat; vSP = position;');
        s.fragmentShader = 'varying vec4 vMat;\nvarying vec3 vSP;\n' + `
          float scHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float scNoise(vec3 p) {
            vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(scHash(i), scHash(i + vec3(1,0,0)), f.x), mix(scHash(i + vec3(0,1,0)), scHash(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(scHash(i + vec3(0,0,1)), scHash(i + vec3(1,0,1)), f.x), mix(scHash(i + vec3(0,1,1)), scHash(i + vec3(1,1,1)), f.x), f.y), f.z);
          }\n` + s.fragmentShader
          .replace('#include <color_fragment>', `#include <color_fragment>
            float isFur = vMat.x, isPlaid = vMat.y, isGloss = vMat.w;
            float fn = scNoise(vSP * vec3(22.0, 7.0, 22.0)) * 0.65 + scNoise(vSP * 60.0) * 0.35;
            diffuseColor.rgb *= mix(1.0, 0.86 + fn * 0.26, isFur);
            vec2 cell = fract(vSP.xy / 0.13);
            float bx = step(cell.x, 0.34), by = step(cell.y, 0.34);
            float thin = max(step(abs(cell.x - 0.67), 0.03), step(abs(cell.y - 0.67), 0.03));
            vec3 pl = diffuseColor.rgb * mix(1.0, 0.5, max(bx, by)) * mix(1.0, 0.55, bx * by);
            pl = mix(pl, vec3(0.08, 0.06, 0.05), thin * 0.6);
            diffuseColor.rgb = mix(diffuseColor.rgb, pl, isPlaid);`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            roughnessFactor = mix(roughnessFactor, clamp(0.68 + fn * 0.24, 0.0, 1.0), isFur);
            roughnessFactor = mix(roughnessFactor, 0.92, isPlaid + vMat.z);
            roughnessFactor = mix(roughnessFactor, 0.28, isGloss);`);
      };
      break;
    case 'ice':
      m = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.1, metalness: 0.1, flatShading: true,
        transparent: true, opacity: 0.82, emissive: 0x1b4a6b, emissiveIntensity: 0.35,
      });
      break;
    case 'glowFlat':
      // cristales: se iluminan pero también brillan por sí mismos
      m = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.25, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0.0,
      });
      m.onBeforeCompile = (s) => {
        // la emisión toma el color del vértice (multiplicado) para que cada cristal brille con su tono
        s.fragmentShader = s.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.55;',
        );
      };
      break;
    case 'cloth':
      // tela que ondea: el movimiento crece con la distancia al mástil (x local)
      m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
      m.onBeforeCompile = (s) => {
        s.uniforms.uTime = ART_TIME;
        s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          vec4 wp = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float ph = ${GLSL_HASH} * 6.28;
          float k = clamp(position.x / 1.9, 0.0, 1.2);
          transformed.z += sin(position.x * 3.2 - uTime * 7.0 + ph) * 0.2 * k;
          transformed.y += sin(position.x * 2.4 - uTime * 5.0 + ph) * 0.07 * k;`);
      };
      break;
    case 'jet':
      // chorro periódico (agua/vapor/lava): cada géiser tiene su fase según su posición en el mundo
      m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, transparent: true, opacity: 0.85, emissive: 0xffffff, emissiveIntensity: 0 });
      m.onBeforeCompile = (s) => {
        s.uniforms.uTime = ART_TIME;
        s.vertexShader = 'uniform float uTime;\nvarying float vJ;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          vec4 wp = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float p = fract(uTime / 5.0 + ${GLSL_HASH});
          float h = 0.1;
          if (p < 0.45) h += 0.9 * smoothstep(0.0, 0.1, p) * (1.0 - smoothstep(0.28, 0.45, p));
          float wob = 1.0 + 0.07 * sin(uTime * 14.0 + position.y * 3.0) * h;
          transformed.y = 0.4 + (position.y - 0.4) * h;
          transformed.xz *= mix(0.55, 1.0, h) * wob;
          vJ = h;`);
        s.fragmentShader = 'varying float vJ;\n' + s.fragmentShader
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.6;')
          .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a *= clamp(0.2 + vJ, 0.0, 1.0);');
      };
      break;
    default:
      m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
  }
  m.name = `art-${kind}`;
  MATS[kind] = m;
  return m;
}

// ---------- Colores ----------
const _c = new THREE.Color();
export function shade(hex, amount) {
  // amount > 0 aclara hacia blanco, < 0 oscurece
  _c.setHex(hex);
  const hsl = {};
  _c.getHSL(hsl);
  hsl.l = THREE.MathUtils.clamp(hsl.l + amount, 0, 1);
  return _c.setHSL(hsl.h, hsl.s, hsl.l).getHex();
}
export function mix(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
}

// ---------- Aleatorio con semilla ----------
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

// ---------- Deformación low-poly ----------
/** Desplaza vértices de forma consistente por posición (no rompe las caras compartidas). */
export function jitter(geo, amount, seed = 7) {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const h = hash3(Math.round(v.x * 1000), Math.round(v.y * 1000), Math.round(v.z * 1000), seed);
    pos.setXYZ(i, v.x + (h[0] - 0.5) * amount, v.y + (h[1] - 0.5) * amount, v.z + (h[2] - 0.5) * amount);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}
function hash3(x, y, z, s) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1442695041) | 0;
  const out = [];
  for (let k = 0; k < 3; k++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    out.push(((h >>> 0) % 10007) / 10007);
  }
  return out;
}

// ---------- Builder ----------
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Acumula piezas (geometría + color + transformación) agrupadas por material.
 * add(geo, color, {p:[x,y,z], r:[x,y,z], s:number|[x,y,z], q:Quaternion, mat:'smooth'})
 * color puede ser un número o una función (x,y,z) => hex evaluada por vértice (ya transformado).
 */
export class Builder {
  constructor() {
    this.parts = {};
  }

  add(geo, color, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (o.q) _q.copy(o.q);
    else _q.setFromEuler(_e.set(...(o.r ?? [0, 0, 0])));
    _p.set(...(o.p ?? [0, 0, 0]));
    if (typeof o.s === 'number') _s.setScalar(o.s);
    else _s.set(...(o.s ?? [1, 1, 1]));
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    const pos = g.attributes.position;
    for (let i = 0; i < n; i++) {
      if (typeof color === 'function') c.setHex(color(pos.getX(i), pos.getY(i), pos.getZ(i)));
      else c.setHex(color);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const key = o.mat ?? 'smooth';
    (this.parts[key] ??= []).push(g);
    return this;
  }

  /** Cilindro/cápsula entre dos puntos. */
  limb(a, b, radius, color, o = {}) {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    const geo = o.cyl
      ? new THREE.CylinderGeometry(o.r2 ?? radius, radius, len, o.seg ?? 6)
      : new THREE.CapsuleGeometry(radius, Math.max(0.001, len), 2, o.seg ?? 6);
    const q = new THREE.Quaternion().setFromUnitVectors(_up, dir.normalize());
    const mid = va.add(vb).multiplyScalar(0.5);
    return this.add(geo, color, { ...o, p: [mid.x, mid.y, mid.z], q });
  }

  isEmpty() {
    return Object.keys(this.parts).length === 0;
  }

  /** Geometrías fusionadas por material: {matKey: BufferGeometry} */
  geometries() {
    const out = {};
    for (const [k, list] of Object.entries(this.parts)) {
      const merged = mergeGeometries(list, false);
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      out[k] = merged;
      for (const g of list) g.dispose();
    }
    this.parts = {};
    return out;
  }
}

function tickArtTime() {
  ART_TIME.value = performance.now() / 1000;
}

/** Crea un Group con una malla por material a partir de geometrías ya fusionadas. */
export function meshesFrom(geos, { cast = true, receive = false } = {}) {
  const g = new THREE.Group();
  for (const [k, geo] of Object.entries(geos)) {
    const m = new THREE.Mesh(geo, getMat(k));
    const shadowless = k === 'glow' || k === 'ice' || k === 'jet' || k === 'cloth';
    if (k === 'cloth' || k === 'jet') m.onBeforeRender = tickArtTime;
    m.castShadow = cast && !shadowless;
    m.receiveShadow = receive && k !== 'glow';
    g.add(m);
  }
  return g;
}

/** Atajo: construye y devuelve el Group directamente. */
export function buildGroup(builder, opts) {
  return meshesFrom(builder.geometries(), opts);
}

// ---------- Texturas pequeñas compartidas ----------
let _dotTex = null;
/** Textura radial suave (para halos y sprites). */
export function getGlowTexture() {
  if (_dotTex) return _dotTex;
  const s = 64;
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const ctx = cv.getContext('2d');
  const grd = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, s, s);
  _dotTex = new THREE.CanvasTexture(cv);
  _dotTex.colorSpace = THREE.SRGBColorSpace;
  return _dotTex;
}
