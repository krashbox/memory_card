import * as THREE from 'three';
import { rng } from '../sim/simulation';

/** Procedural hand-painted textures. Everything is drawn at load time; no image assets are used. */
function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, seed: number, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!, rng(seed));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const rgba = (c: string, a: number) => { const k = new THREE.Color(c); return `rgba(${Math.round(k.r ** (1 / 2.2) * 255)},${Math.round(k.g ** (1 / 2.2) * 255)},${Math.round(k.b ** (1 / 2.2) * 255)},${a})`; };

/** Grain runs along U. Drawn near-white so vertex colors set the actual tone. */
export const woodGrain = () => canvas(1024, 256, (g, r) => {
  g.fillStyle = '#f4ece6'; g.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 150; i++) {
    const y = r() * 256, dark = r() < .6, a = .03 + r() * .085; g.strokeStyle = dark ? `rgba(96,44,22,${a})` : `rgba(255,244,226,${a})`; g.lineWidth = .8 + r() * 3.2;
    const amp = 2 + r() * 5, ph = r() * 6.28; g.beginPath();
    for (let x = 0; x <= 1024; x += 32) { const yy = y + Math.sin(x / 1024 * 6.283 * 2 + ph) * amp; if (x) g.lineTo(x, yy); else g.moveTo(x, yy); }
    g.stroke();
  }
}, 11);

export const plaster = () => canvas(1024, 512, (g, r) => {
  const l = g.createLinearGradient(0, 0, 0, 512); l.addColorStop(0, '#e2b583'); l.addColorStop(.35, '#edc598'); l.addColorStop(1, '#f3cfa3'); g.fillStyle = l; g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 260; i++) {
    const x = r() * 1024, y = r() * 512, s = 20 + r() * 90, q = g.createRadialGradient(x, y, 0, x, y, s), c = r() < .5 ? '214,160,108' : '255,226,186';
    q.addColorStop(0, `rgba(${c},${.05 + r() * .09})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  g.lineCap = 'round';
  for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(190,134,86,${.05 + r() * .08})`; g.lineWidth = 1 + r() * 2; const x = r() * 1024, y = r() * 512; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 14, y - 6 + r() * 12, x + 24 + r() * 30, y - 4 + r() * 10); g.stroke(); }
}, 21, false);

/** 5.4 m x 2.7 m of oak boards; boards run along X. */
export const floorboards = () => canvas(2048, 1024, (g, r) => {
  const rows = 14, h = 1024 / rows;
  for (let i = 0; i < rows; i++) {
    let x = -r() * 700;
    while (x < 2048) {
      const w = 620 + r() * 760, t = r(), y = i * h;
      const c = new THREE.Color('#b8662f').lerp(new THREE.Color(t < .5 ? '#a35526' : '#c97a3d'), Math.abs(t - .5) * 1.5); g.fillStyle = '#' + c.getHexString(); g.fillRect(x, y, w, h);
      for (let k = 0; k < 13; k++) { g.strokeStyle = r() < .6 ? `rgba(92,38,14,${.06 + r() * .13})` : `rgba(255,196,126,${.05 + r() * .1})`; g.lineWidth = 1 + r() * 2.4; const yy = y + r() * h; g.beginPath(); g.moveTo(x + r() * w * .5, yy); g.bezierCurveTo(x + w * .4, yy + r() * 5 - 2, x + w * .7, yy + r() * 5 - 2, x + w * (.6 + r() * .4), yy); g.stroke(); }
      g.strokeStyle = 'rgba(78,30,10,.8)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y + 1); g.lineTo(x, y + h - 1); g.stroke(); x += w;
    }
    g.strokeStyle = 'rgba(84,32,10,.75)'; g.lineWidth = 3.2; g.beginPath(); g.moveTo(0, i * h); g.lineTo(2048, i * h); g.stroke();
    g.strokeStyle = 'rgba(255,190,120,.28)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, i * h + 4); g.lineTo(2048, i * h + 4); g.stroke();
  }
}, 31);

/** Soft window light. Small canvas on purpose: linear upscaling gives the blurred edge. */
export const windowLight = (shear: number, cols: number, rows: number, tint: string) => canvas(160, 160, (g) => {
  const N = 12;
  for (let k = 0; k < N; k++) for (let m = 0; m < 3; m++) {
    const ox = (k / (N - 1) - .5) * 7, oy = (m - 1) * 2.4;
    g.fillStyle = rgba(tint, .045);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const w = 96 / cols, h = 124 / rows, gap = 5, x0 = 18 + i * w, y0 = 18 + j * h;
      const sx = (y: number) => (80 - y) * shear; g.beginPath();
      g.moveTo(x0 + gap / 2 + sx(y0) + ox, y0 + gap / 2 + oy); g.lineTo(x0 + w - gap / 2 + sx(y0) + ox, y0 + gap / 2 + oy);
      g.lineTo(x0 + w - gap / 2 + sx(y0 + h) + ox, y0 + h - gap / 2 + oy); g.lineTo(x0 + gap / 2 + sx(y0 + h) + ox, y0 + h - gap / 2 + oy); g.fill();
    }
  }
}, 1, false);

export const radial = (inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') => canvas(128, 128, (g) => {
  const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, inner); q.addColorStop(1, outer); g.fillStyle = q; g.fillRect(0, 0, 128, 128);
}, 1, false);

export const shingles = () => canvas(512, 512, (g, r) => {
  g.fillStyle = '#4c4660'; g.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 8; j++) for (let i = -1; i < 9; i++) { const x = i * 64 + (j % 2) * 32, y = j * 64, v = r(); g.fillStyle = v < .33 ? '#57506e' : v < .66 ? '#4b4561' : '#625a7a'; g.beginPath(); g.moveTo(x + 2, y); g.lineTo(x + 62, y); g.lineTo(x + 62, y + 48); g.quadraticCurveTo(x + 32, y + 74, x + 2, y + 48); g.fill(); g.strokeStyle = '#2b2538'; g.lineWidth = 3; g.stroke(); }
}, 41);

/** The garden as seen through shop windows: soft shapes only. */
export const garden = () => canvas(256, 256, (g, r) => {
  const l = g.createLinearGradient(0, 0, 0, 256); l.addColorStop(0, '#a9d3ee'); l.addColorStop(.55, '#f4ecd0'); l.addColorStop(1, '#cfe0a0'); g.fillStyle = l; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i++) { const x = r() * 256, q = 18 + r() * 30; g.fillStyle = ['#8fb765aa', '#7ca75aaa', '#a4c678aa'][i % 3]; g.beginPath(); g.arc(x, 214 - r() * 60, q, 0, 7); g.fill(); }
  g.fillStyle = '#9dbb66'; g.fillRect(0, 214, 256, 42); g.fillStyle = 'rgba(255,250,225,.28)'; g.beginPath(); g.moveTo(30, 0); g.lineTo(120, 0); g.lineTo(20, 256); g.lineTo(-70, 256); g.fill();
}, 61, false);

/** Framed print: phases of the moon. */
export const moonChart = () => canvas(420, 276, (g) => {
  g.fillStyle = '#f1dfb6'; g.fillRect(0, 0, 420, 276); g.strokeStyle = '#7d5a34'; g.lineWidth = 3; g.strokeRect(16, 16, 388, 244);
  for (let i = 0; i < 7; i++) { const x = 60 + i * 50, y = 138 - Math.sin(i / 6 * Math.PI) * 54, q = 19, p = i / 6; g.fillStyle = '#3a3358'; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); g.fillStyle = '#f0c763'; g.beginPath(); g.arc(x, y, q - 3, -Math.PI / 2, Math.PI / 2, p > .5); g.ellipse(x, y, Math.abs(Math.cos(p * Math.PI * 2 * .5 + (p > .5 ? 0 : 0))) * (q - 3), q - 3, 0, Math.PI / 2, -Math.PI / 2, p < .25 || p > .75 ? p < .5 : p > .5); g.fill(); }
  g.strokeStyle = '#7d5a34'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(90, 186 + i * 16); g.lineTo(330 - i * 26, 186 + i * 16); g.stroke(); }
}, 1, false);

/** Splintered boards under something very heavy. */
export const cracks = () => canvas(256, 256, (g, r) => {
  g.lineCap = 'round'; for (let i = 0; i < 15; i++) { let a = i / 15 * 6.28 + r() * .3, x = 128 + Math.cos(a) * 16, y = 128 + Math.sin(a) * 12, w = 5; g.strokeStyle = 'rgba(48,16,5,.85)'; for (let k = 0; k < 6; k++) { g.lineWidth = w; g.beginPath(); g.moveTo(x, y); a += (r() - .5) * .9; x += Math.cos(a) * (9 + r() * 11); y += Math.sin(a) * (7 + r() * 8); g.lineTo(x, y); g.stroke(); w *= .72; } }
}, 91, false);
