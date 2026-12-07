// Carrera multijugador real con ?net=local&autopilot=1: dos páginas (anfitrión + invitado) con IA de relleno.
// Comprueba la cuenta sincronizada, que cada uno ve al otro donde realmente está, la llegada y que ambos
// reciben los mismos resultados del anfitrión. Uso: node tests/net-race.mjs [--track=pico]
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const track = args.track ?? 'pico';
mkdirSync('tests/screenshots', { recursive: true });
const server = await createServer({ server: { port: 5196, strictPort: false, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const base = `http://localhost:${server.config.server.port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 400, height: 225 } });
await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
const errors = [];
let failed = false;
const check = (c, m) => { console.log(`${c ? 'ok' : 'FALLA'}: ${m}`); if (!c) failed = true; };

async function open(name, q) {
  const p = await ctx.newPage();
  p.setDefaultTimeout(120000);
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts\./.test(m.text())) errors.push(`[${name}] ${m.text()}`); });
  p.on('pageerror', (e) => errors.push(`[${name}] ${e.stack ?? e}`));
  await p.goto(`${base}/?net=local&autopilot=1${q}`);
  return p;
}

const A = await open('host', '');
await A.click('#btn-online');
await A.fill('#net-name', 'Ana');
await A.click('#btn-create');
await A.waitForSelector('#lobby-code');
const code = (await A.textContent('#lobby-code')).trim();
const B = await open('guest', `&room=${code}`);
await B.fill('#net-name', 'Beto');
await B.click('#btn-join');
await B.waitForSelector('#lobby-code');
await A.waitForFunction(() => document.querySelectorAll('#lobby-players .cr-lobby-player').length === 2);
await A.click(`.cr-lobby-track[data-track="${track}"]`);
if ((await A.getAttribute('#net-bots', 'aria-checked')) !== 'true') await A.click('#net-bots');
await A.waitForTimeout(500);
await A.click('#btn-start');

const raceOf = (p) => p.waitForFunction(() => window.__game.mode?.race?.phase && window.__game.mode.race.phase !== 'waiting', null, { timeout: 60000 });
await Promise.all([raceOf(A), raceOf(B)]);
// el render por software (swiftshader) es lento con dos páginas: se apaga el render (se reactiva para
// las capturas). La primera parte va a velocidad real: el reloj de carrera en línea sigue al reloj real
// y cambiar timeScale en una página antes que en la otra los descuadraría.
const noRender = (p) => p.evaluate(() => { const g = window.__game; window.__render ??= g.renderer.render.bind(g.renderer); g.renderer.render = () => {}; });
const withRender = (p) => p.evaluate(() => { window.__game.renderer.render = window.__render; });
for (const p of [A, B]) await p.evaluate(() => { window.__game.events.on('race:end', (e) => { window.__lastEnd = e; }); });
for (const p of [A, B]) await noRender(p);
check(true, 'las dos páginas recibieron el go');
const info = (p) => p.evaluate(() => {
  const r = window.__game.mode.race;
  return { n: r.karts.length, remotes: r.getStandings().filter((s) => s.remote).map((s) => s.name), phase: r.phase };
});
const ia = await info(A), ib = await info(B);
check(ia.n === 6 && ib.n === 6, `6 karts en cada página (${ia.n}/${ib.n})`);
check(ia.remotes.length === 1 && ia.remotes[0] === 'Beto', `anfitrión: 1 remoto (Beto) → ${JSON.stringify(ia.remotes)}`);
check(ib.remotes.length === 5, `invitado: 5 remotos (anfitrión + 4 bots) → ${ib.remotes.length}`);

// a media carrera: dónde ve el invitado al anfitrión vs dónde está el anfitrión
// progress (vueltas + t) y no t: en circuito t empieza en ~0.99, justo antes de la línea
await A.waitForFunction(() => window.__game.mode.race.player.progress > 0.25, null, { timeout: 600000 });
const [truth, seen] = await Promise.all([
  A.evaluate(() => { const k = window.__game.mode.race.player; return { p: k.position.toArray(), t: k.progress, v: k.speed }; }),
  B.evaluate(() => {
    const r = window.__game.mode.race;
    const k = r.karts.find((x) => r.getStandings().find((s) => s.kartId === x.id && s.name === 'Ana'));
    return { p: k.position.toArray(), t: k.progress };
  }),
]);
const d = Math.hypot(truth.p[0] - seen.p[0], truth.p[1] - seen.p[1], truth.p[2] - seen.p[2]);
console.log(`  anfitrión real t=${truth.t.toFixed(3)} v=${truth.v.toFixed(1)} m/s · visto por el invitado t=${seen.t.toFixed(3)} · distancia ${d.toFixed(1)} m`);
check(truth.t > 0.05 && d < Math.max(12, truth.v * 0.6), 'el invitado ve al anfitrión cerca de su posición real');
for (const p of [A, B]) await withRender(p);
await A.screenshot({ path: 'tests/screenshots/netrace-host.png' });
await B.screenshot({ path: 'tests/screenshots/netrace-guest.png' });
// el resto de la carrera, acelerado (los resultados los decide el anfitrión)
for (const p of [A, B]) await noRender(p);
for (const p of [A, B]) await p.evaluate(() => { window.__game.timeScale = 4; });

// fin: resultados del anfitrión en ambas páginas
const results = async (p) => {
  await p.waitForFunction(() => window.__lastEnd, null, { timeout: 900000, polling: 1000 });
  return p.evaluate(() => window.__lastEnd);
};
const [ra, rb] = await Promise.all([results(A), results(B)]);
const sig = (r) => r.results.map((x) => `${x.position}:${x.name}:${x.time?.toFixed(2)}`).join(' ');
console.log('  anfitrión:', sig(ra));
console.log('  invitado: ', sig(rb));
check(ra.multiplayer && rb.multiplayer, 'RACE_END marcado como multijugador');
check(sig(ra) === sig(rb), 'mismos resultados en las dos páginas');
check(ra.results.filter((x) => x.isPlayer).length === 1 && ra.results.find((x) => x.isPlayer).name === 'Ana', 'el anfitrión se reconoce en sus resultados');
check(rb.results.find((x) => x.isPlayer)?.name === 'Beto', 'el invitado se reconoce en sus resultados');
for (const p of [A, B]) await withRender(p);
await A.waitForSelector('#btn-lobby', { timeout: 30000 });
await B.waitForTimeout(2600);
await B.screenshot({ path: 'tests/screenshots/netrace-results-guest.png' });
await A.click('#btn-lobby');
check(await B.waitForSelector('#lobby-code', { timeout: 20000 }).then(() => true, () => false), 'los dos vuelven a la sala');

await browser.close();
await server.close();
if (errors.length) { console.error('ERRORES:\n' + errors.slice(0, 10).join('\n')); process.exit(1); }
if (failed) process.exit(1);
console.log('OK: carrera multijugador completa');
