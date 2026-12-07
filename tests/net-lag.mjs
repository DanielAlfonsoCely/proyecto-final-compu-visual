// Diagnóstico de lag: carrera real por MQTT entre dos páginas, a tiempo real (sin acelerar).
// Mide en el invitado cada cuánto llegan mensajes y si el kart del anfitrión se mueve en cada frame, el
// desfase entre los tiempos de carrera y si las dos pantallas coinciden en la distancia entre Ana y Beto.
// Uso: node tests/net-lag.mjs   ·  SLOW=80 (anfitrión a ~12 fps)  ·  HIDE=1 (pestaña del anfitrión oculta)
import { createServer } from 'vite';
import { chromium } from 'playwright';
const server = await createServer({ server: { port: 5197, strictPort: false, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const base = `http://localhost:${server.config.server.port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 320, height: 180 } });
await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await ctx.addInitScript(() => {
  window.__ws = [];
  const WS = window.WebSocket;
  window.WebSocket = class extends WS {
    constructor(...a) { super(...a); this.addEventListener('message', (e) => { const n = e.data.byteLength ?? e.data.size ?? e.data.length; if (n > 150) window.__ws.push(performance.now()); }); }
  };
});
const open = async (q) => { const p = await ctx.newPage(); p.setDefaultTimeout(120000); await p.goto(`${base}/?autopilot=1${q}`); return p; };
const A = await open('');
await A.click('#btn-online'); await A.fill('#net-name', 'Ana'); await A.click('#btn-create');
await A.waitForSelector('#lobby-code');
const code = (await A.textContent('#lobby-code')).trim();
console.log('sala', code);
const B = await open(`&room=${code}`);
await B.fill('#net-name', 'Beto'); await B.click('#btn-join'); await B.waitForSelector('#lobby-code');
await A.waitForFunction(() => document.querySelectorAll('#lobby-players .cr-lobby-player').length === 2);
if ((await A.getAttribute('#net-bots', 'aria-checked')) !== 'true') await A.click('#net-bots');
await A.waitForTimeout(500); await A.click('#btn-start');
const raceOf = (p) => p.waitForFunction(() => window.__game.mode?.race?.phase && window.__game.mode.race.phase !== 'waiting', null, { timeout: 90000 });
await Promise.all([raceOf(A), raceOf(B)]);
if (!process.env.RENDER) for (const p of [A, B]) await p.evaluate(() => { window.__game.renderer.render = () => {}; });
if (process.env.HIDE) await A.evaluate(() => { window.__game.renderer.setAnimationLoop(null); Object.defineProperty(document, 'hidden', { get: () => true }); });
if (process.env.SLOW) await A.evaluate((ms) => { window.__game.renderer.render = () => { const e = performance.now() + ms; while (performance.now() < e); }; }, +process.env.SLOW);
await A.waitForFunction(() => window.__game.mode.race.player.t > 0.03, null, { timeout: 120000 });
const fpsOf = (p) => p.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); }; requestAnimationFrame(f); }));
console.log('fps anfitrión', await fpsOf(A), 'fps invitado', await fpsOf(B));
const res = await B.evaluate(() => new Promise((resolve) => {
  const r = window.__game.mode.race;
  const st = r.getStandings().find((s) => s.name === 'Ana');
  const k = r.karts.find((x) => x.id === st.kartId);
  const t0 = performance.now(); const ws0 = window.__ws.length;
  const frames = []; let last = k.position.clone(), lastT = t0;
  const f = () => {
    const now = performance.now();
    frames.push({ dt: now - lastT, d: k.position.distanceTo(last), v: k.speed });
    last.copy(k.position); lastT = now;
    if (now - t0 < 15000) requestAnimationFrame(f);
    else resolve({ arrivals: window.__ws.slice(ws0), frames });
  };
  requestAnimationFrame(f);
}));
const gaps = res.arrivals.slice(1).map((t, i) => t - res.arrivals[i]).sort((a, b) => a - b);
const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))]?.toFixed(0);
console.log(`mensajes recibidos en 15 s: ${res.arrivals.length}; hueco p50 ${q(gaps, .5)} p95 ${q(gaps, .95)} max ${q(gaps, 1)} ms`);
const moving = res.frames.filter((f) => f.v > 5);
const still = moving.filter((f) => f.d < 0.01).length;
const ratio = moving.map((f) => f.d / (f.v * f.dt / 1000)).sort((a, b) => a - b);
console.log(`frames con el anfitrión en marcha: ${moving.length}; sin moverse: ${still}; avance/esperado p5 ${ratio[Math.floor(ratio.length * .05)]?.toFixed(2)} p50 ${ratio[Math.floor(ratio.length * .5)]?.toFixed(2)} p95 ${ratio[Math.floor(ratio.length * .95)]?.toFixed(2)}`);

// ¿Coinciden las dos pantallas en la distancia entre Ana y Beto? (m, + = Ana delante)
// gapA lo mide el anfitrión (Ana local, Beto remoto) y gapB el invitado (al revés).
const gapOf = (p) => p.evaluate(() => {
  const r = window.__game.mode.race;
  const L = r.track.length;
  const by = Object.fromEntries(r.getStandings().map((s) => [s.name ?? (s.isPlayer ? 'me' : s.kartId), s]));
  const ana = by.Ana, beto = by.Beto;
  return { gap: (ana.progress - beto.progress) * L, posAna: ana.position, posBeto: beto.position };
});
const rts = await Promise.all([A, B].map((p) => p.evaluate(() => window.__game.mode.race.raceTime)));
console.log(`tiempo de carrera anfitrión ${rts[0].toFixed(2)} s, invitado ${rts[1].toFixed(2)} s (desfase ${(rts[0] - rts[1]).toFixed(2)} s)`);
const diffs = [];
let disagree = 0;
for (let i = 0; i < 20; i++) {
  const [a, b] = await Promise.all([gapOf(A), gapOf(B)]);
  diffs.push(Math.abs(a.gap - b.gap));
  if ((a.posAna < a.posBeto) !== (b.posAna < b.posBeto)) disagree++;
  await A.waitForTimeout(250);
}
diffs.sort((x, y) => x - y);
console.log(`diferencia entre pantallas en la distancia Ana-Beto: p50 ${diffs[10].toFixed(1)} m, max ${diffs[19].toFixed(1)} m; muestras en que no coinciden en quién va delante: ${disagree}/20`);
await browser.close(); await server.close();
