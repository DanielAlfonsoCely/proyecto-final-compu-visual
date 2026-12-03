// Renderiza cada tema musical a WAV (tests/music/<prefijo>-<tema>.wav) con OfflineAudioContext,
// pasando por el bus de música y el compresor reales. Uso: node tests/music-render.mjs [prefijo] [compases]
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const prefix = process.argv[2] ?? 'tema';
const bars = Number(process.argv[3] ?? 16);
const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`http://localhost:${server.config.server.port}/tests/audio-test.html`);
await page.waitForFunction(() => window.__audioTest, null, { timeout: 15000 });
const ids = await page.evaluate(() => window.__audioTest.themeIds());
mkdirSync('tests/music', { recursive: true });

function wav(samples, sr) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return buf;
}

for (const id of ids) {
  const { data, sr, peak } = await page.evaluate(async ([id, bars]) => window.__audioTest.renderMusicBuffer(id, bars), [id, bars]);
  writeFileSync(`tests/music/${prefix}-${id}.wav`, wav(data, sr));
  console.log(`${id}: ${(data.length / sr).toFixed(1)} s, pico ${peak.toFixed(3)}`);
}
if (errors.length) console.log(errors.join('\n'));
await browser.close();
await server.close();
