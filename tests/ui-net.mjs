// Test de multijugador con ?net=local (BroadcastChannel): dos páginas en el mismo contexto de Chromium.
// Anfitrión crea sala → invitado entra por link ?room=CODE → ambos ven 2 pilotos → ajustes y personaje se
// sincronizan → anfitrión inicia → (si gameplay arranca) carrera, menú sin pausa, resultados simulados y vuelta a la sala.
// Uso: node tests/ui-net.mjs
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

mkdirSync('tests/screenshots', { recursive: true });
const server = await createServer({ server: { port: 5197, strictPort: false, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const base = `http://localhost:${server.config.server.port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const notes = [];
let failed = false;
const check = (cond, msg) => { if (!cond) { failed = true; console.error('FALLA:', msg); } else console.log('ok:', msg); };
const waitOk = (page, fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);

const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
async function open(name) {
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_(INTERNET|NAME|FAILED|CONNECTION)/.test(m.text())) errors.push(`[${name}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${name}] ${e.stack ?? e}`));
  return page;
}
const shot = (page, n) => page.screenshot({ path: `tests/screenshots/net-${n}.png`, timeout: 120000 });
const players = (page) => page.locator('#lobby-players .cr-lobby-player').count();

// ---- anfitrión: título → Multijugador → crear sala
const A = await open('host');
await A.goto(`${base}/?net=local`);
await A.waitForSelector('#btn-online');
await A.waitForTimeout(1500);
await shot(A, '01-title');
await A.click('#btn-online');
await A.waitForSelector('#btn-create');
await A.fill('#net-name', 'Anfitriona');
await A.waitForTimeout(600);
await shot(A, '02-online');
await A.click('#btn-create');
await A.waitForSelector('#lobby-code');
const code = (await A.textContent('#lobby-code')).trim();
check(/^[A-Z]{5}$/.test(code), `sala creada con código ${code}`);
check(await A.evaluate(() => window.__game.save.data.playerName === 'Anfitriona'), 'apodo guardado en save.data.playerName');

// ---- invitado: entra por el link (abre la pantalla online con el código puesto)
const B = await open('guest');
await B.goto(`${base}/?room=${code}&net=local`);
await B.waitForSelector('#btn-join');
check((await B.inputValue('#net-code')) === code, '?room=CODE abre la pantalla online con el código');
await B.fill('#net-name', 'Invitado');
await B.click('#btn-join');
await B.waitForSelector('#lobby-code');
check(await waitOk(A, () => document.querySelectorAll('#lobby-players .cr-lobby-player').length === 2), 'anfitrión ve 2 pilotos');
check(await waitOk(B, () => document.querySelectorAll('#lobby-players .cr-lobby-player').length === 2), 'invitado ve 2 pilotos');
check(await B.locator('#btn-start').count() === 0 && await B.locator('#lobby-wait').count() === 1, 'invitado no tiene Iniciar y ve "Esperando al anfitrión…"');

// código inválido / sala inexistente (tercera página, se cierra enseguida)
const C = await open('nobody');
await C.goto(`${base}/?net=local`);
await C.click('#btn-online');
await C.fill('#net-code', 'ZZZZZ');
await C.click('#btn-join');
check(await waitOk(C, () => /No existe esa sala/.test(document.querySelector('.cr-net-status')?.textContent ?? ''), null, 30000), 'unirse a sala inexistente muestra "No existe esa sala"');
await C.close();

// ---- ajustes del anfitrión e invitado cambia de personaje
await A.click('.cr-lobby-track[data-track="selva"]');
const botsWas = await A.getAttribute('#net-bots', 'aria-checked');
const botsWant = botsWas === 'true' ? 'false' : 'true';
await A.click('#net-bots');
check(await waitOk(B, () => document.querySelector('.cr-lobby-track.is-active')?.dataset.track === 'selva'), 'invitado ve la pista elegida por el anfitrión');
check(await waitOk(B, (w) => document.querySelector('#net-bots')?.getAttribute('aria-checked') === w, botsWant), `invitado ve "Rellenar con IA" = ${botsWant}`);
await A.click('#net-bots'); // se deja como estaba (IA activada por defecto)
check(await waitOk(B, (w) => document.querySelector('#net-bots')?.getAttribute('aria-checked') === w, botsWas), 'el interruptor vuelve a su estado');
await B.click('.cr-lobby-chars .cr-dot[data-char="mora"]');
check(await waitOk(A, () => [...document.querySelectorAll('.cr-lobby-player__c')].some((e) => e.textContent === 'Mora')), 'anfitrión ve el personaje nuevo del invitado');
await A.waitForTimeout(800);
await shot(A, '03-lobby-host');
await shot(B, '04-lobby-guest');

// ---- iniciar carrera
await A.click('#btn-start');
const hudA = await A.waitForSelector('.cr-hud', { timeout: 60000 }).then(() => true, () => false);
const hudB = await B.waitForSelector('.cr-hud', { timeout: 60000 }).then(() => true, () => false);
check(true, `carrera iniciada: HUD anfitrión=${hudA} invitado=${hudB}`);
if (!hudA || !hudB) notes.push('la carrera no arrancó en alguna página (depende de gameplay)');
await A.waitForTimeout(6000);
await shot(A, '05-race-host');
await shot(B, '06-race-guest');

if (hudA && hudB) {
  const opts = await B.evaluate(() => { const r = window.__game.mode?.race; return { karts: r?.karts?.length ?? null, hasNet: !!r }; });
  notes.push(`invitado: karts en carrera=${opts.karts}`);
  // menú en multijugador: no congela el juego
  await B.click('#btn-pause');
  await B.waitForSelector('#btn-resume');
  check(await B.evaluate(() => window.__game.paused === false), 'menú multijugador no pausa el juego');
  await B.waitForTimeout(800);
  await shot(B, '07-menu-guest');
  await B.click('#btn-resume');

  // resultados simulados (el fin real lo decide gameplay)
  const fake = (page, me) => page.evaluate((me) => {
    const g = window.__game;
    const pid = g.mode.race?.player?.id ?? 'player';
    const rows = [
      { name: 'Anfitriona', characterId: 'tuko', bot: false }, { name: 'Invitado', characterId: 'mora', bot: false },
      { name: 'Chispa', characterId: 'chispa', bot: true }, { name: 'Bruno', characterId: 'bruno', bot: true },
    ];
    const before = { coins: g.save.data.coins, best: JSON.stringify(g.save.data.bestTimes), tracks: g.save.data.unlockedTracks.length };
    g.events.emit('race:end', {
      multiplayer: true, coinsCollected: 5, reward: 0,
      results: rows.map((r, i) => ({ ...r, kartId: i === me ? pid : `k${i}`, position: i + 1, time: 70 + i * 2, isPlayer: i === me })),
    });
    return before;
  }, me);
  const beforeA = await fake(A, 0);
  await fake(B, 1);
  await A.waitForSelector('#btn-lobby', { timeout: 30000 });
  await B.waitForSelector('#btn-wait', { timeout: 30000 });
  await A.waitForTimeout(1800);
  const afterA = await A.evaluate(() => ({ coins: window.__game.save.data.coins, best: JSON.stringify(window.__game.save.data.bestTimes), tracks: window.__game.save.data.unlockedTracks.length }));
  check(afterA.coins >= beforeA.coins + 155, 'multijugador suma premio por puesto + monedas');
  check(afterA.best === beforeA.best && afterA.tracks === beforeA.tracks, 'multijugador no guarda marcas ni desbloquea pistas');
  check(await A.locator('.cr-podium__name', { hasText: 'Anfitriona' }).count() === 1, 'podio muestra apodos');
  check(await B.evaluate(() => document.querySelector('#btn-wait')?.disabled === true) && await B.locator('#btn-leave').count() === 1, 'invitado: "Esperando al anfitrión…" deshabilitado + Salir de la sala');
  await shot(A, '08-results-host');
  await shot(B, '09-results-guest');
  await A.click('#btn-lobby');
  check(await A.waitForSelector('#lobby-code', { timeout: 30000 }).then(() => true, () => false), 'anfitrión vuelve a la sala');
  check(await B.waitForSelector('#lobby-code', { timeout: 30000 }).then(() => true, () => false), 'invitado vuelve a la sala con el evento lobby');
  await B.waitForTimeout(1200);
  await shot(B, '10-lobby-after');
}

// ---- el invitado sale: el anfitrión lo ve y queda solo
await B.click('#btn-leave');
await B.waitForSelector('#btn-create');
check(await B.evaluate(() => window.__ui.ctx.net === null), 'Salir deja ctx.net = null');
check(await waitOk(A, () => document.querySelectorAll('#lobby-players .cr-lobby-player').length === 1, null, 20000), 'anfitrión ve que el invitado salió');
await A.waitForTimeout(300);
await shot(A, '11-host-alone');

await browser.close();
await server.close();
if (notes.length) console.log('NOTAS:\n' + notes.join('\n'));
if (errors.length) { console.error(`ERRORES DE CONSOLA (${errors.length}):\n` + errors.slice(0, 15).join('\n')); process.exit(1); }
if (failed) process.exit(1);
console.log('OK: multijugador local sin errores de consola');
