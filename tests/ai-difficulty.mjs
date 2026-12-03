// Balance de la IA por dificultad: corre carreras con el jugador en autopiloto (piloto de referencia)
// y mide puesto del jugador, caídas de la IA en carrera, choques y tiempos de la IA.
// Uso: node tests/ai-difficulty.mjs [--tracks=pico,selva,canon] [--diffs=facil,normal,dificil,experto]
//   [--runs=1] [--scale=4] [--par=4] [--timeout=420] [--extra=&fisica=v1]
import { createServer } from 'vite';
import { chromium } from 'playwright';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, ...v] = a.replace(/^--/, '').split('=');
  return [k, v.length ? v.join('=') : 'true'];
}));
const tracks = (args.tracks ?? 'pico,selva,canon').split(',');
const diffs = (args.diffs ?? 'facil,normal,dificil,experto').split(',');
const runs = Number(args.runs ?? 1);
const scale = Number(args.scale ?? 4);
const par = Number(args.par ?? 4);
const timeout = Number(args.timeout ?? 420) * 1000;
const extra = args.extra ?? '';

const server = await createServer({ server: { port: 5199, strictPort: false, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const port = server.config.server.port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

function probe() {
  window.__res = null;
  const hook = () => {
    const g = window.__game;
    if (!g) return requestAnimationFrame(hook);
    g.timeScale = window.__scale;
    window.__where = { wall: {}, fall: {} };
    g.renderer.render = () => {
      const race = g.mode?.race ?? g.mode;
      if (!race?.karts) return;
      for (const k of race.karts) {
        if (k.__w || k.id === 'player') continue;
        k.__w = true;
        const prev = k.onEvent;
        k.onEvent = (type, ev) => {
          const b = (k.t * 100 | 0) / 100;
          const W = window.__where;
          if (type === 'wallHit') W.wall[b] = (W.wall[b] ?? 0) + 1;
          if ((type === 'rescue' || type === 'respawn') && !k.finished) W.fall[b] = (W.fall[b] ?? 0) + 1;
          prev?.(type, ev);
        };
      }
    };
    const emit = g.events.emit.bind(g.events);
    g.events.emit = (n, p) => {
      if (n === 'race:end') {
        const race = g.mode?.race ?? g.mode;
        window.__res = {
          results: p.results.map((r) => ({ id: r.kartId, pos: r.position, time: +r.time.toFixed(1), player: r.isPlayer })),
          where: window.__where,
          karts: race.karts.map((k) => ({ id: k.id, rescues: k.lastRescue?.n ?? 0, respawns: k.lastRespawn?.n ?? 0, walls: k.lastWallHit?.n ?? 0, kartHits: k.lastKartHit?.n ?? 0, drifts: k.lastDriftBoost?.n ?? 0, tricks: k.lastTrick?.n ?? 0 })),
        };
      }
      emit(n, p);
    };
  };
  hook();
}

async function one(track, diff, run) {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript((s) => { window.__scale = s; }, scale);
  await page.addInitScript(probe);
  await page.goto(`http://localhost:${port}/?track=${track}&char=tuko&autopilot=1&dificultad=${diff}${extra}`);
  const t0 = Date.now();
  let res = null;
  while (!res && Date.now() - t0 < timeout) {
    await page.waitForTimeout(1500);
    res = await page.evaluate(() => window.__res);
  }
  await page.close();
  return { track, diff, run, res, errors };
}

const jobs = [];
for (const t of tracks) for (const d of diffs) for (let i = 0; i < runs; i++) jobs.push([t, d, i]);
const out = [];
let next = 0;
await Promise.all(Array.from({ length: Math.min(par, jobs.length) }, async () => {
  while (next < jobs.length) {
    const j = jobs[next++];
    const r = await one(...j);
    out.push(r);
    const p = r.res?.results.find((x) => x.player);
    const ai = r.res?.karts.filter((k) => k.id !== 'player') ?? [];
    const sum = (f) => ai.reduce((a, k) => a + f(k), 0);
    console.log(`${r.track.padEnd(6)} ${r.diff.padEnd(8)} #${r.run} jugador ${p ? p.pos + '.º ' + p.time + 's' : 'SIN TERMINAR'}  IA: caídas ${Object.values(r.res?.where.fall ?? {}).reduce((a, b) => a + b, 0)}  paredes ${sum((k) => k.walls)}  choques ${sum((k) => k.kartHits)}  miniturbos ${sum((k) => k.drifts)}  tiempos ${r.res ? r.res.results.map((x) => x.time).join(' ') : '-'}${r.errors.length ? '  ERRORES: ' + r.errors.slice(0, 2).join(' | ') : ''}`);
    if (args.where && r.res) {
      const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, n]) => `${t}:${n}`).join(' ');
      console.log(`   paredes en t: ${top(r.res.where.wall)}\n   caídas en t: ${top(r.res.where.fall)}`);
    }
  }
}));
await browser.close();
await server.close();

console.log('\nResumen (puesto medio del jugador de referencia):');
for (const d of diffs) {
  const rs = out.filter((r) => r.diff === d && r.res);
  const pos = rs.map((r) => r.res.results.find((x) => x.player).pos);
  const falls = rs.map((r) => Object.values(r.res.where.fall).reduce((a, b) => a + b, 0));
  console.log(`${d.padEnd(8)} puesto ${(pos.reduce((a, b) => a + b, 0) / Math.max(1, pos.length)).toFixed(2)}  caídas IA/carrera ${(falls.reduce((a, b) => a + b, 0) / Math.max(1, falls.length)).toFixed(1)}  (n=${rs.length})`);
}
if (out.some((r) => r.errors.length)) process.exitCode = 1;
