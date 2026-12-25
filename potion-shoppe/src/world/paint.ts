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

export const radial = (inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') => canvas(128, 128, (g) => {
  const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, inner); q.addColorStop(1, outer); g.fillStyle = q; g.fillRect(0, 0, 128, 128);
}, 1, false);

export const shingles = () => canvas(512, 512, (g, r) => {
  g.fillStyle = '#4c4660'; g.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 8; j++) for (let i = -1; i < 9; i++) { const x = i * 64 + (j % 2) * 32, y = j * 64, v = r(); g.fillStyle = v < .33 ? '#57506e' : v < .66 ? '#4b4561' : '#625a7a'; g.beginPath(); g.moveTo(x + 2, y); g.lineTo(x + 62, y); g.lineTo(x + 62, y + 48); g.quadraticCurveTo(x + 32, y + 74, x + 2, y + 48); g.fill(); g.strokeStyle = '#2b2538'; g.lineWidth = 3; g.stroke(); }
}, 41);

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

/** How polished brass catches the room: warm light from the upper left, a deep band, and a glow from the floor. */
export const goldBall = () => canvas(256, 256, (g) => {
  const q = g.createRadialGradient(96, 84, 4, 128, 128, 128); q.addColorStop(0, '#fff3c0'); q.addColorStop(.16, '#f7d06a'); q.addColorStop(.42, '#dca03a'); q.addColorStop(.74, '#a76a1e'); q.addColorStop(.88, '#7c4814'); q.addColorStop(1, '#4f2a0c'); g.fillStyle = q; g.fillRect(0, 0, 256, 256);
  g.filter = 'blur(7px)'; g.strokeStyle = 'rgba(255,196,96,.75)'; g.lineWidth = 11; g.beginPath(); g.arc(128, 128, 104, .35, 1.55); g.stroke(); g.fillStyle = 'rgba(255,255,240,.95)'; g.beginPath(); g.ellipse(88, 76, 21, 13, -.6, 0, 7); g.fill(); g.filter = 'none';
}, 1, false);

/** A small round thing lit from the upper left. */
export const orb = (light: string, mid: string, dark: string) => canvas(64, 64, (g) => { const q = g.createRadialGradient(24, 20, 2, 32, 32, 33); q.addColorStop(0, light); q.addColorStop(.45, mid); q.addColorStop(1, dark); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }, 1, false);
