// Objetos, poderes y posiciones entre equipos (?net=local, dos páginas, sin IA de relleno).
// Comprueba que el Rayo del anfitrión hace girar al invitado en SU página, que la miel y la bola de
// nieve aparecen en las dos, que el Revuelto mueve al invitado y que, ya en la vuelta 2, las dos
// páginas coinciden en el orden y en el progreso de cada uno. Uso: node tests/net-actions.mjs
import { createServer } from 'vite';
import { chromium } from 'playwright';

const server = await createServer({ server: { port: 5195, strictPort: false, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const base = `http://localhost:${server.config.server.port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 320, height: 180 } });
await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
const errors = [];
let failed = false;
const check = (c, m, extra = '') => { console.log(`${c ? 'ok' : 'FALLA'}: ${m}${extra ? ` (${extra})` : ''}`); if (!c) failed = true; };
async function open(name, q) {
  const p = await ctx.newPage();
  p.setDefaultTimeout(120000);
  p.on('pageerror', (e) => errors.push(`[${name}] ${e.stack ?? e}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`[${name}] ${m.text()}`); });
  await p.goto(`${base}/?net=local&autopilot=1${q}`);
  return p;
}
const A = await open('host', '');
await A.click('#btn-online'); await A.fill('#net-name', 'Ana'); await A.click('#btn-create');
await A.waitForSelector('#lobby-code');
const code = (await A.textContent('#lobby-code')).trim();
const B = await open('guest', `&room=${code}`);
await B.fill('#net-name', 'Beto'); await B.click('#btn-join'); await B.waitForSelector('#lobby-code');
await A.waitForFunction(() => document.querySelectorAll('#lobby-players .cr-lobby-player').length === 2);
if ((await A.getAttribute('#net-bots', 'aria-checked')) === 'true') await A.click('#net-bots');
await A.waitForTimeout(400); await A.click('#btn-start');
const raceOf = (p) => p.waitForFunction(() => window.__game.mode?.race?.phase && window.__game.mode.race.phase !== 'waiting', null, { timeout: 90000 });
await Promise.all([raceOf(A), raceOf(B)]);
for (const p of [A, B]) {
  await p.evaluate(() => {
    const g = window.__game;
    g.renderer.render = () => {};
    window.__hits = [];
    g.events.on('race:hit', (e) => window.__hits.push(e));
    const R = () => g.mode.race.debug;
    window.__R = R;
    window.__me = () => R().racers[0];
    window.__other = () => R().racers.find((r) => r.remote && !r.netId.includes('-b'));
  });
}
await A.waitForFunction(() => window.__me().launched && window.__me().kart.progress > 0.05, null, { timeout: 90000 });
const rts = await Promise.all([A, B].map((p) => p.evaluate(() => window.__game.mode.race.raceTime)));
check(Math.abs(rts[0] - rts[1]) < 0.15, 'los dos relojes de carrera van juntos', `${rts[0].toFixed(2)} / ${rts[1].toFixed(2)} s`);
await B.waitForFunction(() => window.__me().launched && window.__me().kart.progress > 0.05, null, { timeout: 90000 });

// pone al invitado 25 m delante de donde lo ve el anfitrión (en su propia página) y espera su estado
async function betoAheadOfAna(m) {
  await B.evaluate((m) => {
    const race = window.__game.mode.race;
    const ana = window.__other().kart, me = window.__me().kart;
    const tr = race.track;
    const t = (ana.t + m / tr.length) % 1;
    const s = tr.sample(t);
    const pos = s.position.clone().addScaledVector(s.up, 0.5);
    const hd = Math.atan2(-s.tangent.x, -s.tangent.z);
    me.placeAt({ position: pos, velocity: s.tangent.clone().multiplyScalar(Math.max(5, ana.speed * 0.6)), groundNormal: s.up.clone(), heading: hd,
      groundHeight: s.position.y, grounded: true, airTime: 0, t, lateral: 0, progress: Math.floor(ana.progress) + t, safeT: t }, tr);
  }, m);
  // el anfitrión lo ve delante en cuanto llega su estado
  await A.waitForFunction((m) => { const L = window.__game.mode.race.track.length; const g = ((window.__other().kart.t - window.__me().kart.t + 1.5) % 1 - 0.5) * L; return g > 5 && g < m + 15; }, m, { timeout: 3000 }).catch(() => {});
}

// --- Rayo del anfitrión: el invitado gira en su página ---
await betoAheadOfAna(25);
const gapA = await A.evaluate(() => { const L = window.__game.mode.race.track.length; return ((window.__other().kart.t - window.__me().kart.t + 1.5) % 1 - 0.5) * L; });
await B.evaluate(() => { const P = window.__R().powers, orig = P.powerOf, ana = window.__other(); P.powerOf = (r) => (r === ana ? 'rayo' : orig(r)); });
const rayo = await A.evaluate(() => {
  const P = window.__R().powers, me = window.__me();
  const orig = P.powerOf;
  P.powerOf = (r) => (r === me ? 'rayo' : orig(r));
  me.charge = 1;
  return P.use(me);
});
const spun = await B.waitForFunction(() => window.__hits.some((h) => h.kartId === 'player'), null, { timeout: 4000 }).then(() => true, () => false);
check(rayo && spun, 'el Rayo del anfitrión hace girar al invitado en la página del invitado', `invitado a ${gapA.toFixed(1)} m delante según el anfitrión`);

// --- Miel y bola de nieve: aparecen en las dos páginas ---
const before = await B.evaluate(() => window.__R().items.traps.length);
await A.evaluate(() => { const me = window.__me(); me.item = 'miel'; window.__R().items.use(me); });
const honey = await B.waitForFunction((n) => window.__R().items.traps.length > n && window.__R().items.traps.at(-1).owner.name === 'Ana', before, { timeout: 4000 }).then(() => true, () => false);
check(honey, 'la miel del anfitrión aparece en la página del invitado');

await betoAheadOfAna(25);
await B.evaluate(() => { window.__hits.length = 0; });
await A.evaluate(() => { const me = window.__me(); me.item = 'bolaNieve'; window.__R().items.use(me); });
const ball = await B.waitForFunction(() => window.__hits.some((h) => h.kartId === 'player'), null, { timeout: 5000 }).then(() => true, () => false);
check(ball, 'la bola de nieve del anfitrión golpea al invitado en su página');

// --- Revuelto: el invitado termina en otro lugar ---
await B.waitForTimeout(1500); // que pase el giro
// en la página del invitado, justo al llegar el intercambio: dónde estaba él, dónde veía a Ana y dónde quedó
await B.evaluate(() => {
  const g = window.__game;
  const me = window.__me().kart, ana = window.__other().kart;
  let last = null;
  const tick = setInterval(() => { last = { me: me.position.toArray(), ana: ana.position.toArray() }; }, 0);
  window.__swap = null;
  g.events.on('race:shuffle', (e) => { if (e.phase === 'swap' && !window.__swap) { clearInterval(tick); window.__swap = { ...last, after: me.position.toArray() }; } });
});
const used = await A.evaluate(() => { const me = window.__me(); me.item = 'revuelto'; me.itemTimer = 2; me.itemTick = 2; return window.__R().items.use(me); });
const sw = await B.waitForFunction(() => window.__swap, null, { timeout: 4000 }).then((h) => h.jsonValue(), () => null);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
check(used && sw && dist(sw.after, sw.ana) < 8 && dist(sw.me, sw.ana) > 10, 'el Revuelto del anfitrión pone al invitado en el lugar de Ana',
  sw ? `estaba a ${dist(sw.me, sw.ana).toFixed(1)} m de Ana; quedó a ${dist(sw.after, sw.ana).toFixed(1)} m de donde estaba ella` : 'no llegó el intercambio');

// --- posiciones en la vuelta 2 ---
await A.waitForFunction(() => window.__me().kart.progress > 1.15 || window.__other().kart.progress > 1.15, null, { timeout: 400000, polling: 500 });
let agree = 0, maxDiff = 0;
for (let i = 0; i < 10; i++) {
  const [a, b] = await Promise.all([A, B].map((p) => p.evaluate(() => {
    const st = window.__game.mode.race.getStandings();
    const by = Object.fromEntries(st.map((s) => [s.name, s]));
    return { ana: by.Ana.progress, beto: by.Beto.progress, anaPos: by.Ana.position, lapB: by.Beto.lap, lapA: by.Ana.lap };
  })));
  if ((a.anaPos < 2) === (b.anaPos < 2)) agree++;
  maxDiff = Math.max(maxDiff, Math.abs(a.ana - b.ana), Math.abs(a.beto - b.beto));
  if (i === 0) console.log(`  anfitrión: Ana ${a.ana.toFixed(3)} (v${a.lapA}) Beto ${a.beto.toFixed(3)} (v${a.lapB}) · invitado: Ana ${b.ana.toFixed(3)} Beto ${b.beto.toFixed(3)}`);
  await A.waitForTimeout(300);
}
check(agree === 10 && maxDiff < 0.01, 'en la vuelta 2 las dos páginas coinciden en el orden y el progreso', `${agree}/10, diferencia máx. ${maxDiff.toFixed(4)} vueltas`);

await browser.close();
await server.close();
if (errors.length) { console.error('ERRORES:\n' + errors.slice(0, 10).join('\n')); process.exit(1); }
if (failed) process.exit(1);
console.log('OK: acciones en línea');
