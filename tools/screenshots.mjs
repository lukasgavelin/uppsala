import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const args = process.argv.slice(2);
const passName = args.find((a) => !a.startsWith('--')) || 'pass1';
const presetArg = args.find((a) => a.startsWith('--preset='));
const onlyArg = args.find((a) => a.startsWith('--only='));
const presetQuery = presetArg ? `&preset=${presetArg.split('=')[1]}` : '';
const onlyShot = onlyArg ? Number.parseInt(onlyArg.split('=')[1], 10) : null;

const outDir = path.resolve('screenshots', passName);
fs.mkdirSync(outDir, { recursive: true });

const SHOTS = [
  { id: 1, name: '01_overview.png' },
  { id: 2, name: '02_water_closeup.png' },
  { id: 3, name: '03_street_player.png' },
  { id: 4, name: '04_bridge_river.png' },
];

const targetShots = onlyShot ? SHOTS.filter((s) => s.id === onlyShot) : SHOTS;

const server = await createServer({
  server: { host: '127.0.0.1', port: 0, strictPort: false },
  logLevel: 'silent',
});
await server.listen();
const addr = server.httpServer.address();
const baseUrl = `http://127.0.0.1:${addr.port}`;

let browser = null;
const errors = [];
const allStats = {};

try {
  browser = await puppeteer.launch({
    executablePath: '/usr/bin/chromium',
    headless: 'new',
    protocolTimeout: 480000,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--window-size=1280,720',
    ],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });

  let currentShotId = targetShots[0].id;
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`[shot ${currentShotId} console.error] ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    errors.push(`[shot ${currentShotId} pageerror] ${err.message}`);
  });

  for (let i = 0; i < targetShots.length; i++) {
    const shot = targetShots[i];
    currentShotId = shot.id;

    if (i === 0) {
      const url = `${baseUrl}/?shot=${shot.id}${presetQuery}`;
      console.log(`Capturing ${shot.name} (${url})...`);
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForFunction(() => window.__ready === true, { timeout: 420000 });
    } else {
      console.log(`Capturing ${shot.name} (shot ${shot.id})...`);
      await page.evaluate((id) => window.__setShot(id), shot.id);
    }

    // Small settle delay for compositor
    await new Promise((r) => setTimeout(r, 150));

    const stats = await page.evaluate(() => window.__stats);
    allStats[shot.name] = stats;

    await page.screenshot({ path: path.join(outDir, shot.name) });
  }

  await page.close();

  fs.writeFileSync(path.join(outDir, 'stats.json'), JSON.stringify({ allStats, errors }, null, 2));
  console.log('Captured stats:', JSON.stringify(allStats, null, 2));

  if (errors.length > 0) {
    console.error('Console/WebGL errors detected:\n' + errors.join('\n'));
    process.exitCode = 1;
  }
} finally {
  if (browser) await browser.close();
  await server.close();
}
