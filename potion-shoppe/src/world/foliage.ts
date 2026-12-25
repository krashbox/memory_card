/** Leaves, grass and clouds painted once onto canvases at start-up. Red is how light a leaf is, green how warm; only flowers use real colour. */
import * as THREE from 'three';
import { rng } from '../sim/simulation';

export const CELL = { leafA: 0, leafB: 1, bough: 2, grass: 3, farOak: 4, farFir: 5, flowers: 6, reeds: 7, bloom: 8 } as const;
const S = 256;
export const SHEET_ROWS = 3;

export function leafSheet(): THREE.DataTexture {
  const cv = document.createElement('canvas'); cv.width = S * 4; cv.height = S * SHEET_ROWS; const g = cv.getContext('2d')!, r = rng(2024);
  const cell = (k: number, draw: () => void) => { g.save(); g.beginPath(); g.rect((k % 4) * S + 3, Math.floor(k / 4) * S + 3, S - 6, S - 6); g.clip(); g.translate((k % 4) * S + S / 2, Math.floor(k / 4) * S + S / 2); draw(); g.restore(); };
  const grey = (v: number, w = r()) => `rgb(${Math.round(v * 255)},${Math.round(w * 255)},128)`;
  const leaf = (x: number, y: number, a: number, l: number, w: number, fill: string) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = fill; g.beginPath(); g.moveTo(-l / 2, 0); g.quadraticCurveTo(-l * .1, -w, l / 2, 0); g.quadraticCurveTo(-l * .1, w, -l / 2, 0); g.fill(); g.restore(); };
  for (const k of [CELL.leafA, CELL.leafB]) cell(k, () => { const n = 92; for (let i = 0; i < n; i++) { const t = 1 - i / n, a = i * 2.4 + r(), d = Math.sqrt(t) * 98 * (.72 + r() * .30), x = Math.cos(a) * d, y = Math.sin(a) * d * (k ? .86 : 1), out = a + (r() - .5) * 1.5; leaf(x, y, out, 36 + r() * 16, 10 + r() * 5, grey(.16 + .72 * r() * (.55 + .45 * (1 - t)))); } });
  cell(CELL.bough, () => { for (let i = 0; i < 150; i++) { const t = i / 150, x = (r() - .5) * 226, y = -56 + Math.abs(x) * .46 + r() * 74 * (1 - Math.abs(x) / 150); leaf(x, y, Math.PI / 2 + x * .0065 + (r() - .5) * .5, 40 + r() * 20, 5 + r() * 3, grey(.86 - .62 * ((y + 60) / 130) + (r() - .5) * .2 + t * 0)); } });
  const blade = (x: number, h: number, lean: number, w: number, fill: string) => { const y = S / 2 - 6; g.fillStyle = fill; g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w * .6 + lean * .25, y - h * .55, x + lean, y - h); g.quadraticCurveTo(x + w * .9 + lean * .25, y - h * .5, x + w, y); g.fill(); };
  cell(CELL.grass, () => { for (let i = 0; i < 46; i++) { const x = (r() - .5) * 150; blade(x, 70 + r() * 130 * (1 - Math.abs(x) / 130), x * .45 + (r() - .5) * 50, 4 + r() * 3.5, grey(.18 + r() * .66)); } });
  cell(CELL.reeds, () => { for (let i = 0; i < 30; i++) { const x = (r() - .5) * 170; blade(x, 120 + r() * 110, x * .25 + (r() - .5) * 60, 4 + r() * 3, grey(.2 + r() * .6)); } for (let i = 0; i < 6; i++) { const x = -70 + i * 28 + r() * 10, h = 150 + r() * 70; blade(x, h, 4, 2, grey(.3)); g.fillStyle = grey(.02, 0); g.beginPath(); g.ellipse(x + 3, S / 2 - h + 4, 6, 22, 0, 0, 7); g.fill(); } });
  // A whole tree seen from far away, already lit from the upper right.
  cell(CELL.farOak, () => { g.fillStyle = grey(.05, .1); g.fillRect(-9, 40, 18, 80); const puffs = [...Array(26)].map((_, i) => { const a = i * 2.4, d = Math.sqrt(i / 26) * 74; return [Math.cos(a) * d, Math.sin(a) * d * .78 - 26, 40 + r() * 14]; }).sort((a, b) => a[1] - b[1]); for (const [x, y, q] of puffs) for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * q, X = x + Math.cos(a) * d, Y = y + Math.sin(a) * d, l = .46 + (Math.cos(a) * .30 - Math.sin(a) * .48) * d / q * .8 - (y + 26) / 260; leaf(X, Y, r() * 6.28, 17, 7, grey(Math.min(1, Math.max(0, l + (r() - .5) * .16)))); } });
  cell(CELL.farFir, () => { g.fillStyle = grey(.05, .1); g.fillRect(-6, 90, 12, 34); for (let k = 0; k < 13; k++) { const t = k / 12, y = -108 + t * 200, w = 10 + 78 * t; for (let i = 0; i < 34; i++) { const u = (r() - .5) * 2; leaf(u * w, y + Math.abs(u) * 16 + r() * 16, Math.PI / 2 + u * .7, 30, 6, grey(Math.min(1, Math.max(0, .42 + u * .26 + (r() - .5) * .3 - (i % 3) * .06)))); } } });
  const petals = (x: number, y: number, q: number, c: string, heart: string) => { g.fillStyle = c; for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28 + x; g.beginPath(); g.ellipse(x + Math.cos(a) * q * .62, y + Math.sin(a) * q * .5, q * .52, q * .36, a, 0, 7); g.fill(); } g.fillStyle = heart; g.beginPath(); g.arc(x, y, q * .32, 0, 7); g.fill(); };
  cell(CELL.flowers, () => { const y0 = S / 2 - 6; for (let i = 0; i < 26; i++) { const x = (r() - .5) * 150; blade(x, 60 + r() * 80, x * .4 + (r() - .5) * 40, 4, `rgb(${120 + r() * 50},${165 + r() * 40},${70 + r() * 30})`); } const kinds = [['#fbf6ea', '#e9b23c'], ['#f0a8c4', '#fbe9a0'], ['#b79be6', '#f7e3a0'], ['#f6cf5a', '#c98a2c']]; for (let i = 0; i < 9; i++) { const x = -84 + i * 21, h = 110 + r() * 95; g.strokeStyle = '#7fa850'; g.lineWidth = 3; g.beginPath(); g.moveTo(x * .7, y0); g.quadraticCurveTo(x * .8, y0 - h * .5, x, y0 - h); g.stroke(); const [c, q] = kinds[(i * 3 + 1) % 4]; petals(x, y0 - h, 15 + r() * 6, c, q); } });
  cell(CELL.bloom, () => { const kinds = [['#fbf6ea', '#e9b23c'], ['#ee86ad', '#fbe9a0'], ['#a98be0', '#f7e3a0'], ['#f6cf5a', '#c98a2c']]; for (let i = 0; i < 9; i++) { const a = i * 2.4, d = Math.sqrt(i / 9) * 92, [c, q] = kinds[(i * 3) % 4]; petals(Math.cos(a) * d, Math.sin(a) * d, 22 + r() * 8, c, q); } });
  // Clear pixels get the colour of an average leaf, so shrunken copies do not grow dark rims. A canvas cannot hold that; plain data can.
  const W = cv.width, H = cv.height, im = g.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) out.set(im.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); for (let i = 0; i < out.length; i += 4) if (out[i + 3] < 6) { out[i] = 110; out[i + 1] = 128; out[i + 2] = 110; }
  const t = new THREE.DataTexture(out, W, H); t.anisotropy = 4; t.generateMipmaps = true; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
}
/** One heaped cloud: a shaded mass, then lit puffs shifted towards the sun. */
export function cloudSheet(k: number): THREE.CanvasTexture {
  const W = 1024, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!, r = rng(900 + k * 17), flat = k === 2 ? .45 : 1, base = H * .80;
  const peaks = [...Array(k === 2 ? 3 : 4)].map((_, i, a) => ({ x: W * (.24 + .52 * (i + .2 + r() * .6) / a.length), h: (150 + r() * 170) * flat, w: 95 + r() * 90 })), top = (x: number) => Math.max(...peaks.map((p) => p.h * Math.exp(-(((x - p.x) / p.w) ** 2)))) + 34 * Math.sqrt(Math.max(0, 1 - ((x - W / 2) / (W * .42)) ** 2));
  const puffs = [...Array(230)].map(() => { const x = W * (.10 + .80 * r()), t = top(x), u = Math.pow(r(), .72); return { x, y: base - t * u, q: (16 + 46 * r()) * (1 - .35 * u) * (.55 + .45 * Math.min(1, t / 110)), u, t }; }).filter((p) => p.t > 18).sort((a, b) => a.y - b.y);
  for (const p of puffs) { g.fillStyle = '#c3cfe8'; g.beginPath(); g.arc(p.x, p.y, p.q, 0, 7); g.fill(); }
  for (const p of puffs) { const x = p.x + p.q * .10, y = p.y - p.q * .14, s = g.createRadialGradient(x + p.q * .30, y - p.q * .42, p.q * .15, x, y, p.q); const lit = Math.min(1, .25 + p.u * .95); s.addColorStop(0, `rgba(255,252,244,${lit})`); s.addColorStop(.45, `rgba(255,251,246,${lit * .85})`); s.addColorStop(1, 'rgba(240,240,248,0)'); g.fillStyle = s; g.beginPath(); g.arc(x, y, p.q, 0, 7); g.fill(); }
  // the foot of the cloud melts into the haze
  g.globalCompositeOperation = 'destination-in'; const f = g.createLinearGradient(0, base - 60, 0, base + 46); f.addColorStop(0, '#000'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** The dappled shade under a tree or beside a house. */
export function shadeSheet(): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d')!, r = rng(61); g.fillStyle = '#fff'; for (let i = 0; i < 150; i++) { const a = i * 2.4, d = Math.sqrt(i / 150) * 48 * (.85 + r() * .2); g.beginPath(); g.ellipse(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 9, 5.5, r() * 6.3, 0, 7); g.fill(); }
  return new THREE.CanvasTexture(cv);
}
