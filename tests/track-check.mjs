// Verificación numérica de las pistas: largo, pendiente, saltos alcanzables, que la pista no se cruce
// y, en circuitos, que la vuelta cierre sin saltos y que las subidas no sean muy empinadas.
// Uso: node tests/track-check.mjs
import { TRACK_DEFS } from '../src/track/defs/index.js';
import { buildPath, SEGMENT_TYPES } from '../src/track/path.js';
import { JUMP_PHYS } from '../src/track/ballistics.js';
import { buildShortcutPaths } from '../src/track/shortcuts.js';

let fail = false;
for (const def of Object.values(TRACK_DEFS)) {
  const f = buildPath(def);
  const M = f.finishIndex;
  let yMin = Infinity, yMax = -Infinity;
  for (let i = 0; i < f.N; i++) { yMin = Math.min(yMin, f.py[i]); yMax = Math.max(yMax, f.py[i]); }
  const drop = f.loop ? yMax - yMin : f.py[0] - f.py[f.finishIndex];
  const types = new Set(def.segments.map((s) => s.type));
  console.log(`\n== ${def.id}: largo ${f.length.toFixed(0)} m, frames ${f.N}, desnivel ${drop.toFixed(0)} m ` +
    `(pendiente media ${(Math.atan(drop / f.length) * 180 / Math.PI).toFixed(1)}°), tipos: ${[...types].join(',')}`);
  if (f.loop) {
    console.log(`  circuito de ${def.laps ?? 3} vueltas; subidas a ${f.climbSlope.toFixed(1)}°, error de cierre corregido ` +
      `${Math.hypot(f.closure.ex, f.closure.ez).toFixed(0)} m, rumbo ${(f.closure.headingError * 180 / Math.PI).toFixed(1)}°`);
    if (f.length < 2400 || f.length > 3400) { console.log('  !! vuelta fuera de 2.4–3.4 km'); fail = true; }
    if (!(f.climbSlope > 0 && f.climbSlope <= 6)) { console.log('  !! subidas fuera de 0–6°'); fail = true; }
    const seam = Math.hypot(f.px[M] - f.px[0], f.py[M] - f.py[0], f.pz[M] - f.pz[0]);
    const tdot = f.tx[M] * f.tx[0] + f.ty[M] * f.ty[0] + f.tz[M] * f.tz[0];
    const hErr = Math.abs(Math.abs(f.closure.headingError) - 2 * Math.PI);
    if (seam > 0.05 || tdot < 0.9999 || hErr > 1e-3) { console.log(`  !! la vuelta no cierra (hueco ${seam.toFixed(2)} m, tangente ${tdot.toFixed(5)})`); fail = true; }
    if (Math.hypot(f.closure.ex, f.closure.ez) > 0.08 * f.length) { console.log('  !! error de cierre grande: ajustar largos de tramos'); fail = true; }
    const opens = def.segments.filter((sg) => sg.edge).length;
    console.log(`  tramos con borde abierto (caída): ${opens}`);
    if (opens < 3) { console.log('  !! pocas zonas de caída'); fail = true; }
  } else if (f.length < 1800 || f.length > 2500) { console.log('  !! largo fuera de 1.8–2.5 km'); fail = true; }
  for (const t of SEGMENT_TYPES) if (!types.has(t)) { console.log(`  !! falta tipo ${t}`); fail = true; }
  for (const j of f.jumps) {
    const d = j.design;
    console.log(`  salto hueco ${d.gap} m (rampa ${d.rampAngle}°): desnivel ${d.drop.toFixed(1)} m, aterrizaje ${d.landLength.toFixed(0)} m ` +
      `de ${d.landSlope.toFixed(0)}° a ${d.landEndSlope.toFixed(0)}°; margen de vMin=${d.vMin} sobre el borde ${d.clearAtEdge.toFixed(1)} m; ` +
      `sobran ${d.spareAfterVMax.toFixed(0)} m tras la caída de vMax=${d.vMax}`);
    if (!(d.clearAtEdge > 0) || !(d.spareAfterVMax > 10)) { console.log('  !! salto no alcanzable o aterrizaje corto'); fail = true; }
    const row = [];
    for (const v of [22, 25, 28, 32, 35, 40, 45].filter((x) => x <= d.vMax)) {
      const L = d.landing(v);
      row.push(`v${v}: vuelo ${L.x.toFixed(0)} m, impacto ${L.impact.toFixed(0)}°`);
      if (v >= 28 && v <= Math.min(35, d.vMax) && !(L.impact < 30)) { console.log(`  !! impacto ${L.impact.toFixed(0)}° a ${v} m/s (>30°)`); fail = true; }
      if (!Number.isFinite(L.x)) { console.log(`  !! a ${v} m/s se pasa del aterrizaje`); fail = true; }
    }
    console.log('    ' + row.join(' | '));
  }
  // Auto-cruce: distancia horizontal mínima entre frames separados > 450 m de recorrido
  // (en circuito también se cuenta la distancia dando la vuelta por la meta)
  let minD = Infinity, at = null;
  const sep = Math.round(450 / f.ds);
  for (let i = 0; i < f.N; i += 3) {
    for (let k = i + sep; k < f.N; k += 3) {
      if (f.loop && M - (k - i) < sep) continue;
      const d = Math.hypot(f.px[i] - f.px[k], f.pz[i] - f.pz[k]);
      if (d < minD) { minD = d; at = [i, k]; }
    }
  }
  console.log(`  distancia mínima entre partes lejanas de la pista: ${minD.toFixed(0)} m (frames ${at})`);
  if (minD < 170) { console.log('  !! la pista pasa demasiado cerca de sí misma'); fail = true; }
  let minR = Infinity;
  for (let i = 0; i < f.N; i++) if (f.ground[i]) minR = Math.min(minR, 1 / Math.max(1e-6, Math.abs(f.curv[i])));
  console.log(`  radio de curva mínimo: ${minR.toFixed(0)} m`);
  // Atajos ocultos: ahorran camino sin regalar la carrera, pendiente suave y lejos de otros tramos de la pista
  for (const p of buildShortcutPaths(f, def)) {
    let slope = 0, other = Infinity, clear = Infinity;
    for (let k = 1; k < p.N; k++) slope = Math.max(slope, Math.abs(Math.atan2(p.py[k] - p.py[k - 1], p.ds)) * 180 / Math.PI);
    for (let k = 0; k < p.N; k += 3) {
      for (let i = 0; i < f.finishIndex; i += 2) {
        const d = Math.hypot(f.px[i] - p.px[k], f.pz[i] - p.pz[k]);
        let rel = f.s[i] - p.from; if (rel < 0) rel += f.length;
        if (rel > p.mainSpan + 60 && rel < f.length - 60) other = Math.min(other, d);
        else if (k > p.N * 0.15 && k < p.N * 0.85) clear = Math.min(clear, d - f.hw[i] - p.hw[k]);
      }
    }
    const save = p.mainSpan - p.length;
    const bridge = p.bridge.reduce((a, b) => a + b, 0) * p.ds;
    console.log(`  atajo "${p.name}": ${p.length.toFixed(0)} m en vez de ${p.mainSpan.toFixed(0)} (ahorra ${save.toFixed(0)} m), ` +
      `pendiente máx ${slope.toFixed(1)}°, puente ${bridge.toFixed(0)} m, holgura con la pista ${clear.toFixed(0)} m, otros tramos a ${other.toFixed(0)} m`);
    if (save < 35 || save > 120) { console.log('  !! el atajo ahorra muy poco o demasiado'); fail = true; }
    if (slope > 8) { console.log('  !! atajo muy empinado'); fail = true; }
    if (clear < 8 || other < 40) { console.log('  !! el atajo pasa muy cerca de la pista'); fail = true; }
  }
}
process.exit(fail ? 1 : 0);
