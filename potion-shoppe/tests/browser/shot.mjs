// Usage: node tests/browser/shot.mjs <url> <out.png> [width] [height]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [url, out, w = 1500, h = 850] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', (m) => { if (m.type() !== 'debug') console.log(m.type(), m.text().slice(0, 1500)); }); p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto(url); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 40000 }).catch((e) => console.log(e.message));
await p.screenshot({ path: out }); await b.close();
