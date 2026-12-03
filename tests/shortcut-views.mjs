// Capturas de los atajos ocultos: la entrada vista desde la pista, la cortina, el interior, el puente y una vista aérea.
// Uso: node tests/shortcut-views.mjs [--track=pico,selva,canon]   (PW_CHROMIUM=/ruta/a/chrome si Playwright no trae Chromium)
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? 'true']; }));
const tracks = (args.track ?? 'pico,selva,canon').split(',');
mkdirSync('tests/screenshots', { recursive: true });
const server = await createServer({ server: { port: 5199, strictPort: false, hmr: false }, logLevel: 'error' });
await server.listen();
const port = server.config.server.port;
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [];

for (const id of tracks) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(180000);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${id}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${id}] ${e.stack ?? e}`));
  await page.goto(`http://localhost:${port}/?track=${id}&char=tuko`, { timeout: 120000 });
  await page.waitForFunction(() => window.__game?.mode?.race?.track, null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  const names = await page.evaluate(() => {
    const g = window.__game, race = g.mode.race, track = race.track;
    race.update = (dt, time) => track.update(dt, time); // congela la carrera
    const ui = document.getElementById('ui'); if (ui) ui.style.display = 'none';
    for (const r of race.debug?.racers ?? []) r.kart.object3D.visible = false;
    const p = track.shortcuts[0];
    const f = track.frames;
    const views = [];
    const mainAt = (i, back, h, ahead, lat) => {
      const T = [f.tx[i], f.ty[i], f.tz[i]], R = [f.rx[i], 0, f.rz[i]];
      return { pos: [f.px[i] - T[0] * back + R[0] * lat, f.py[i] + h, f.pz[i] - T[2] * back + R[2] * lat], at: [f.px[i] + T[0] * ahead, f.py[i] + T[1] * ahead * 0.6, f.pz[i] + T[2] * ahead] };
    };
    const scAt = (k, back, h, ahead) => {
      const kk = Math.max(0, Math.min(p.N - 1, k));
      const k2 = Math.max(0, Math.min(p.N - 1, kk + ahead));
      const kb = Math.max(0, Math.min(p.N - 1, kk - back));
      return { pos: [p.px[kb], p.py[kb] + h, p.pz[kb]], at: [p.px[k2], p.py[k2] + 1, p.pz[k2]] };
    };
    // entrada vista desde la pista (antes de la bifurcación): ¿se nota la cortina?
    views.push(['entrada', mainAt(p.i0, 25, 3, 40, 0)]);
    // la cortina de frente (desde el borde de la pista)
    const ck = p.curtainK;
    const side = p.side;
    const ci = p.near[ck];
    views.push(['cortina', { pos: [p.px[ck] - p.tx[ck] * 12 - f.rx[ci] * side * 2, p.py[ck] + 2.2, p.pz[ck] - p.tz[ck] * 12 - f.rz[ci] * side * 2], at: [p.px[ck], p.py[ck] + 1.8, p.pz[ck]] }]);
    views.push(['dentro', scAt(ck + 40, 12, 3, 40)]);
    // puente (si hay) o la mitad
    let bk = -1; for (let k = 0; k < p.N; k++) if (p.bridge[k]) { bk = k; break; }
    views.push(['puente', scAt(bk >= 0 ? bk + 15 : Math.round(p.N / 2), 14, 4, 40)]);
    views.push(['salida', scAt(p.N - 40, 14, 3, 40)]);
    const mid = Math.round(p.N / 2);
    views.push(['aerea', { pos: [p.px[mid] + 30, p.py[mid] + 90, p.pz[mid] + 30], at: [p.px[mid], p.py[mid], p.pz[mid]] }]);
    window.__views = views;
    return views.map((v) => v[0]);
  });
  for (let n = 0; n < names.length; n++) {
    await page.evaluate((n) => {
      const [, v] = window.__views[n];
      const cam = window.__game.camera;
      cam.position.set(...v.pos);
      cam.lookAt(...v.at);
      cam.updateMatrixWorld();
    }, n);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `tests/screenshots/atajo-${id}-${names[n]}.png` });
  }
  await page.close();
}
await browser.close();
await server.close();
errors.splice(0, errors.length, ...errors.filter((e) => !e.includes('404')));
if (errors.length) { console.log('Errores de consola:\n' + errors.join('\n')); process.exit(1); }
console.log('ok');
