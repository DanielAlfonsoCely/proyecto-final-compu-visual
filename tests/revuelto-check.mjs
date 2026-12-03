// Prueba del Revuelto: mecha de 2 s (se pierde) e intercambio de lugares con capturas de la animación.
// Uso: node tests/revuelto-check.mjs [--track=pico]
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const track = (process.argv.find((a) => a.startsWith('--track=')) ?? '--track=pico').split('=')[1];
mkdirSync('tests/screenshots', { recursive: true });
const server = await createServer({ server: { port: 5198, strictPort: false, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e.stack ?? e)));
await page.goto(`http://localhost:${server.config.server.port}/?track=${track}&char=tuko&autopilot=1`);
await page.waitForFunction(() => window.__game?.mode?.race?.phase === 'racing', null, { timeout: 30000 });
await page.waitForFunction(() => window.__game.mode.race.raceTime > 6, null, { timeout: 60000 });
const fail = [];
/** Espera `dt` segundos de tiempo de carrera (el juego va lento en headless). */
async function waitGame(dt) {
  const t0 = await page.evaluate(() => window.__game.mode.race.raceTime);
  await page.waitForFunction((t) => window.__game.mode.race.raceTime >= t, t0 + dt, { timeout: 30000, polling: 16 });
}

// 1) mecha: el objeto se pierde a los 2 s
const lost = await page.evaluate(async () => {
  const race = window.__game.mode.race;
  const ai = race.debug.racers.find((r) => !r.isPlayer && !r.kart.finished);
  ai.item = 'revuelto'; ai.itemTimer = 2; ai.itemTick = 2; ai.ai.itemWait = 99; ai.ai.lastItem = 'revuelto';
  const t0 = race.raceTime;
  while (race.raceTime - t0 < 2.3) await new Promise((r) => setTimeout(r, 100));
  return { item: ai.item };
});
if (lost.item !== null) fail.push(`la mecha no quitó el objeto: ${JSON.stringify(lost)}`);

// 2) contador en el HUD
await page.evaluate(() => { const p = window.__game.mode.race.debug.racers[0]; p.item = 'revuelto'; p.itemTimer = 2; p.itemTick = 2; p.ai.itemWait = 99; p.ai.lastItem = 'revuelto'; });
await waitGame(0.6);
await page.screenshot({ path: 'tests/screenshots/revuelto-0.png' });

// 3) intercambio
const before = await page.evaluate(() => {
  const race = window.__game.mode.race;
  const rs = race.debug.racers;
  const snap = rs.map((r) => ({ id: r.id, pos: r.position, prog: r.kart.progress ?? r.kart.t, x: r.kart.position.x, z: r.kart.position.z }));
  const p = rs[0];
  p.item = 'revuelto'; p.itemTimer = 2; p.itemTick = 2;
  window.__shufEv = [];
  window.__game.events.on('race:shuffle', (e) => window.__shufEv.push(e));
  const ok = race.debug.items.use(p);
  return { snap, ok };
});
if (!before.ok) fail.push('items.use devolvió false');
for (const [i, dt] of [[1, 0.2], [2, 0.25], [3, 0.15], [4, 0.15], [5, 0.4]]) {
  await waitGame(dt);
  await page.screenshot({ path: `tests/screenshots/revuelto-${i}.png` });
}
const after = await page.evaluate(() => {
  const rs = window.__game.mode.race.debug.racers;
  return { ev: window.__shufEv, rs: rs.map((r) => ({ id: r.id, pos: r.position, prog: r.kart.progress ?? r.kart.t, x: r.kart.position.x, z: r.kart.position.z, scale: r.kart.model.group.scale.x })) };
});
const swapEv = after.ev.find((e) => e.phase === 'swap');
if (!swapEv) fail.push('no hubo evento swap');
else {
  for (const m of swapEv.moves) {
    const b = before.snap.find((s) => s.id === m.kartId), a = after.rs.find((s) => s.id === m.kartId);
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    console.log(`${m.kartId}: puesto ${m.from} → ${m.to}, progreso ${b.prog.toFixed(3)} → ${a.prog.toFixed(3)}, se movió ${d.toFixed(0)} m`);
  }
}
if (after.rs.some((r) => Math.abs(r.scale - 1) > 1e-3)) fail.push('algún kart quedó escalado');
console.log('eventos:', after.ev.map((e) => e.phase).join(', '));
if (errors.length) fail.push(...errors);
await browser.close();
await server.close();
if (fail.length) { console.error('FALLÓ:\n' + fail.join('\n')); process.exit(1); }
console.log('OK');
