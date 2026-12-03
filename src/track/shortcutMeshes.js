// Mallas de los atajos ocultos: camino (suelo de física), bancos de la cañada, puentes con pilares,
// balizas de caída y la cortina que esconde la entrada (se aparta cuando un kart la cruza).
import * as THREE from 'three';
import { sweepGeometry, chunkRun, runsBy } from './geom.js';
import { roadTexture, deckTexture, curtainTexture } from './textures.js';
import { THEMES } from './themes.js';
import { FLOOR } from './terrain.js';

const COLS = [-1, -0.9, -0.5, 0, 0.5, 0.9, 1];
const MARGIN = 0.6;

/** Suelo de los atajos (antes de ground.build()). Devuelve las mallas de suelo. */
export function buildShortcutGround(paths, ctx) {
  const { theme, group, res, ground } = ctx;
  if (!paths.length) return [];
  const pal = THEMES[theme];
  // un poco detrás de la pista principal donde se solapan (polygonOffset positivo)
  const mats = {
    land: res.mat(new THREE.MeshStandardMaterial({ map: res.tex(roadTexture(theme, ctx.def.seed + 77)), roughness: 0.95, vertexColors: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })),
    bridge: res.mat(new THREE.MeshStandardMaterial({ map: res.tex(deckTexture(theme, 9)), roughness: 0.8, vertexColors: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })),
  };
  const tint = new THREE.Color(pal.terrainSteep).lerp(new THREE.Color(0xffffff), 0.55);
  const out = [];
  for (const p of paths) {
    for (const run of runsBy(p, (k) => (p.bridge[k] ? 'bridge' : 'land'))) {
      for (const frames of chunkRun(run.frames, 60)) {
        const geo = sweepGeometry(p, frames, COLS.length, (k, c, o) => {
          o[0] = COLS[c] * (p.hw[k] + MARGIN);
          o[1] = -0.04;
          o[2] = (COLS[c] + 1) / 2;
        }, {
          vScale: run.key === 'bridge' ? 4 : 10,
          color: (k, c, x, y, z, o) => {
            // bordes más oscuros (oclusión falsa) y camino de tierra/hielo teñido
            const e = 1 - Math.abs(COLS[c]) * 0.25;
            const t = run.key === 'land' ? tint : null;
            o[0] = (t ? t.r : 1) * e; o[1] = (t ? t.g : 1) * e; o[2] = (t ? t.b : 1) * e;
          },
        });
        const mesh = new THREE.Mesh(res.geo(geo), mats[run.key]);
        mesh.receiveShadow = true;
        mesh.name = `shortcut-${run.key}`;
        mesh.userData.surface = run.key === 'bridge' ? 'deck' : 'road';
        group.add(mesh);
        ground.addMesh(mesh);
        out.push(mesh);
      }
    }
  }
  return out;
}

/** Bancos de la cañada, puentes (faldón, pilares, balizas) y cortinas. Después del terreno. */
export function buildShortcutDressing(paths, ctx) {
  const { theme, group, res } = ctx;
  if (!paths.length) return { update() {} };
  const pal = THEMES[theme];
  const bankCol = new THREE.Color(pal.terrainSteep).lerp(new THREE.Color(pal.terrainFlat), 0.35);
  const BANK = [[0.15, -0.3], [0.6, 0.7], [1.4, 1.3], [2.8, 1.25], [4.6, 0.3], [7, -1.4]];
  const skirtMat = res.mat(new THREE.MeshStandardMaterial({ color: pal.skirt, roughness: 0.85, side: THREE.DoubleSide }));
  const pillarMat = res.mat(new THREE.MeshStandardMaterial({ color: pal.pillar, roughness: 0.8 }));
  const pillarGeo = res.geo(new THREE.CylinderGeometry(0.35, 0.5, 1, 7).translate(0, -0.5, 0));
  const markGeo = res.geo(new THREE.CylinderGeometry(0.12, 0.16, 0.8, 6).translate(0, 0.4, 0));
  const markMat = res.mat(new THREE.MeshStandardMaterial({ color: 0xff3b2f, emissive: 0xff2a10, emissiveIntensity: 0.55, roughness: 0.5 }));
  const pillars = [], marks = [];
  const curtains = [];

  for (const p of paths) {
    // Bancos a ambos lados del camino en tierra: marcan la pared invisible
    for (const side of [-1, 1]) {
      for (const run of runsBy(p, (k) => (p.bridge[k] ? null : 'b'))) {
        const fr = run.frames.filter((k) => k >= p.curtainK - 2 && k <= p.N - 1 - Math.max(8, p.curtainK - 4));
        if (fr.length < 2) continue;
        for (const frames of chunkRun(fr, 70)) {
          const geo = sweepGeometry(p, frames, BANK.length, (k, c, o) => {
            const b = side < 0 ? BANK[BANK.length - 1 - c] : BANK[c];
            o[0] = side * (p.hw[k] + b[0]);
            o[1] = b[1];
            o[2] = c / (BANK.length - 1);
          }, { vScale: 9, color: (k, c, x, y, z, o) => { const n = 0.85 + ((k * 13 + c * 7) % 10) * 0.025; o[0] = bankCol.r * n; o[1] = bankCol.g * n; o[2] = bankCol.b * n; } });
          const m = new THREE.Mesh(res.geo(geo), ctx.terrainMat);
          m.receiveShadow = true;
          m.name = 'shortcut-bank';
          group.add(m);
        }
      }
    }
    // Puentes: faldón bajo el tablero, pilares hasta el fondo y balizas en los bordes
    for (const run of runsBy(p, (k) => (p.bridge[k] ? 'r' : null))) {
      for (const frames of chunkRun(run.frames, 60)) {
        const geo = sweepGeometry(p, frames, 4, (k, c, o) => {
          const w = p.hw[k] + MARGIN;
          const pts = [[-w, -0.06], [-w, -1.3], [w, -1.3], [w, -0.06]];
          o[0] = pts[c][0]; o[1] = pts[c][1]; o[2] = c / 3;
        }, { vScale: 4 });
        const m = new THREE.Mesh(res.geo(geo), skirtMat);
        m.castShadow = true;
        group.add(m);
      }
      for (let k = run.frames[0] + 4; k < run.frames[run.frames.length - 1]; k += 14) {
        const near = p.near[k];
        const depth = Math.max(6, p.py[k] - (ctx.frames.py[near] + FLOOR) + 2);
        for (const side of [-1, 1]) pillars.push([p.px[k] + p.rx[k] * side * (p.hw[k] - 0.4), p.py[k] - 1.2, p.pz[k] + p.rz[k] * side * (p.hw[k] - 0.4), depth]);
      }
      for (let k = run.frames[0]; k <= run.frames[run.frames.length - 1]; k += 8) {
        for (const side of [-1, 1]) marks.push([p.px[k] + p.rx[k] * side * (p.hw[k] + 0.3), p.py[k], p.pz[k] + p.rz[k] * side * (p.hw[k] + 0.3)]);
      }
    }
    curtains.push(buildCurtain(p, ctx));
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3();
  if (pillars.length) {
    const im = new THREE.InstancedMesh(pillarGeo, pillarMat, pillars.length);
    pillars.forEach(([x, y, z, d], n) => im.setMatrixAt(n, m4.compose(v.set(x, y, z), q, s.set(1, d, 1))));
    im.castShadow = true;
    im.computeBoundingSphere();
    group.add(im);
    res.disposables.push(im);
  }
  if (marks.length) {
    const im = new THREE.InstancedMesh(markGeo, markMat, marks.length);
    marks.forEach(([x, y, z], n) => im.setMatrixAt(n, m4.compose(v.set(x, y, z), q, s.set(1, 1, 1))));
    im.computeBoundingSphere();
    im.name = 'edge-markers';
    group.add(im);
    res.disposables.push(im);
  }

  return {
    update(dt, time, actors, viewer) {
      for (const c of curtains) c.update(dt, time, actors, viewer);
    },
  };
}

// Cortina: un tronco/roca de dintel entre dos postes y tiras que cuelgan. Se mece con el viento y las
// tiras se apartan cuando pasa un kart (resorte por tira).
function buildCurtain(p, ctx) {
  const { theme, group, res } = ctx;
  const pal = THEMES[theme];
  const k = Math.max(2, p.curtainK);
  const w = p.hw[k] + 1.2, H = 4.6;
  const root = new THREE.Group();
  root.name = 'shortcut-curtain';
  root.position.set(p.px[k], p.py[k], p.pz[k]);
  root.rotation.y = Math.atan2(-p.tx[k], -p.tz[k]);
  group.add(root);
  // arco de rocas (parece parte de la ladera): dos pilas a los lados y un dintel irregular
  const rockCol = new THREE.Color(pal.terrainSteep).lerp(new THREE.Color(pal.terrainFlat), theme === 'snow' ? 0.15 : 0.25);
  const rockMat = res.mat(new THREE.MeshStandardMaterial({ color: rockCol, roughness: 0.95, flatShading: true }));
  const rockGeo = res.geo(new THREE.DodecahedronGeometry(1, 0));
  const capMat = theme === 'snow' ? res.mat(new THREE.MeshStandardMaterial({ color: 0xf6fbff, roughness: 0.7, flatShading: true })) : null;
  const rocks = [];
  let seed = (ctx.def.seed + p.id * 31) % 997;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) % 1000) / 1000;
  for (const side of [-1, 1]) {
    for (let n = 0; n < 4; n++) rocks.push([side * (w + 0.9 + rnd() * 0.6), 0.6 + n * 1.25, (rnd() - 0.5) * 1.2, 1.1 + rnd() * 0.7]);
  }
  for (let x = -w - 0.6; x <= w + 0.6; x += 1.5) rocks.push([x, H + 0.35 + rnd() * 0.5, (rnd() - 0.5) * 0.8, 0.95 + rnd() * 0.6]);
  for (const [x, y, z, r] of rocks) {
    const m = new THREE.Mesh(rockGeo, rockMat);
    m.position.set(x, y, z);
    m.scale.set(r * (0.9 + rnd() * 0.3), r * (0.75 + rnd() * 0.3), r * (0.9 + rnd() * 0.3));
    m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    m.castShadow = true;
    root.add(m);
    if (capMat && y > H) {
      const cap = new THREE.Mesh(rockGeo, capMat);
      cap.position.set(x, y + r * 0.55, z);
      cap.scale.set(r * 0.95, r * 0.35, r * 0.95);
      root.add(cap);
    }
  }
  // tiras (una sola geometría instanciada; pivote arriba)
  const STRIPS = Math.round((2 * w) / 0.42);
  const stripGeo = res.geo(new THREE.PlaneGeometry(0.62, H - 0.25).translate(0, -(H - 0.25) / 2, 0));
  const stripMat = res.mat(new THREE.MeshStandardMaterial({
    map: res.tex(curtainTexture(theme, ctx.def.seed + p.id)), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide,
    roughness: 0.8, emissive: theme === 'volcano' ? 0x401808 : 0x000000,
  }));
  const strips = new THREE.InstancedMesh(stripGeo, stripMat, STRIPS * 2);
  strips.castShadow = true;
  root.add(strips);
  res.disposables.push(strips);
  const st = [];
  for (let n = 0; n < STRIPS * 2; n++) {
    const row = n % 2; // dos filas para que no se vea a través
    const x = -w + ((n >> 1) + 0.5 + row * 0.5) * ((2 * w) / STRIPS);
    st.push({ x, z: row ? 0.25 : -0.25, ang: 0, vel: 0, phase: n * 1.7, len: 0.8 + ((n * 37) % 10) * 0.02 });
  }
  const local = new THREE.Vector3();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();

  // empujón de algo cercano (en coordenadas de la cortina: -Z es hacia el atajo); la cámara aparta más ancho
  const pushFrom = (pos, it, reach, depth, force) => {
    local.copy(pos).applyMatrix4(inv);
    const dx = local.x - it.x;
    if (Math.abs(dx) > reach || Math.abs(local.z) > depth || local.y < -1 || local.y > H + 2) return 0;
    return (local.z > 0 ? 1 : -1) * (1 - Math.abs(dx) / reach) * force;
  };
  function update(dt, time, actors, viewer) {
    const h = Math.min(dt, 0.05);
    for (const it of st) {
      let push = 0;
      if (actors) for (let a = 0; a < actors.length; a++) push += pushFrom(actors[a], it, 1.6, 3, 9);
      if (viewer) push += pushFrom(viewer, it, 3.2, 4, 30);
      const wind = Math.sin(time * 1.3 + it.phase) * 0.06 + Math.sin(time * 2.9 + it.phase * 0.5) * 0.03;
      it.vel += (push - (it.ang - wind) * 26 - it.vel * 4.5) * h;
      it.ang = Math.max(-1.35, Math.min(1.35, it.ang + it.vel * h));
    }
    st.forEach((it, n) => {
      e.set(it.ang, 0, Math.sin(time * 0.8 + it.phase) * 0.03);
      q.setFromEuler(e);
      pos.set(it.x, H - 0.1, it.z);
      sc.set(1, it.len, 1);
      strips.setMatrixAt(n, m4.compose(pos, q, sc));
    });
    strips.instanceMatrix.needsUpdate = true;
  }
  update(0, 0, null);
  return { update };
}
