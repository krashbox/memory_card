import * as THREE from 'three';

/** Every value is 0..1 unless noted. The animator blends these; nothing else draws the face. */
export interface FaceParams {
  lookX: number; lookY: number;      // -1..1
  blinkL: number; blinkR: number;    // 1 = closed
  wide: number;                      // surprise: eyes open further, irises shrink
  squint: number;
  browUp: number;                    // -1..1
  browSad: number;                   // inner ends up
  browAngry: number;                 // inner ends down
  browCock: number;                  // one brow raised
  smile: number;                     // -1..1
  open: number;                      // mouth open
  pucker: number;                    // rounds the mouth (drinking, "oh")
  wobble: number;                    // wavy embarrassed mouth
  blush: number;
  sweat: number;
}
export const NEUTRAL_FACE: FaceParams = {
  lookX: 0, lookY: 0, blinkL: 0, blinkR: 0, wide: 0, squint: 0, browUp: 0, browSad: 0, browAngry: 0,
  browCock: 0, smile: .35, open: 0, pucker: 0, wobble: 0, blush: 0, sweat: 0,
};

const SIZE = 1024;
export const SKIN = '#ffdcc0';
/** Canvas covers x -0.09..0.09 m and 0..0.18 m above the chin (see build_tessa.py head UVs). */
const PX = SIZE / 0.18;
const X = (m: number) => (m + .09) * PX;
const Y = (m: number) => SIZE - m * PX;

/** Paints Tessa's features onto the 3D head's texture. Redrawn only when a value changes visibly. */
export class FacePainter {
  readonly texture: THREE.CanvasTexture;
  irisColor = '#e79a1c';
  browColor = '#26317f';
  private ctx: CanvasRenderingContext2D;
  private last = '';

  constructor() {
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    this.ctx = c.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
  }

  draw(f: FaceParams) {
    const key = Object.values(f).map((v) => Math.round(v * 60)).join() + this.irisColor + this.browColor;
    if (key === this.last) return;
    this.last = key;
    const g = this.ctx;
    g.fillStyle = SKIN; g.fillRect(0, 0, SIZE, SIZE);   // opaque, so blended edges never darken
    this.blush(g, f);
    // x > 0 is Tessa's left, which appears on the player's right.
    this.eye(g, f, 1, f.blinkL);
    this.eye(g, f, -1, f.blinkR);
    this.nose(g);
    this.mouth(g, f);
    if (f.sweat > .05) this.sweat(g, f.sweat);
    this.texture.needsUpdate = true;
  }

  private blush(g: CanvasRenderingContext2D, f: FaceParams) {
    const b = .10 + f.blush * .72;
    for (const s of [-1, 1]) {
      g.save();
      g.translate(X(s * .040), Y(.0645)); g.scale(1, .5);
      const r = g.createRadialGradient(0, 0, 0, 0, 0, 150 + 45 * f.blush);
      r.addColorStop(0, `rgba(240,88,82,${b * .8})`); r.addColorStop(.5, `rgba(240,95,85,${b * .5})`); r.addColorStop(1, 'rgba(240,100,90,0)');
      g.fillStyle = r; g.fillRect(-260, -260, 520, 520);
      g.restore();
    }
    if (f.blush > .55) {
      const a = (f.blush - .55) / .45;
      const r = g.createRadialGradient(X(0), Y(.066), 0, X(0), Y(.066), 190);
      r.addColorStop(0, `rgba(238,95,85,${.38 * a})`); r.addColorStop(1, 'rgba(238,95,85,0)');
      g.fillStyle = r; g.fillRect(X(-.05), Y(.105), X(.05) - X(-.05), 440);
      g.strokeStyle = `rgba(214,62,62,${.6 * a})`; g.lineWidth = 5; g.lineCap = 'round';
      for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) {
        g.beginPath(); g.moveTo(X(s * .040 + i * .0055) + 7, Y(.0675)); g.lineTo(X(s * .040 + i * .0055) - 7, Y(.0615)); g.stroke();
      }
    }
  }

  private eye(g: CanvasRenderingContext2D, f: FaceParams, s: 1 | -1, blink: number) {
    // Local frame: +u points toward the outer corner, +v up, in pixels.
    const cx = X(s * .0335), cy = Y(.0905);
    const E = 1.32; // overall eye scale
    const P = (u: number, v: number): [number, number] => [cx + s * u * (v > 78 ? 1.08 : E * .95), cy - (v > 78 ? v + 16 : v * E)];
    const open = Math.max(0, 1 - blink) * (1 - f.squint * .42) * (1 + f.wide * .20);
    const inner = P(-84, -14), outer = P(86, 12);
    const top = 66 * open - 16 * (1 - open), bot = -44 * open - 20 * (1 - open);
    const lid = (dy = 0) => { // upper lid from inner to outer corner
      g.bezierCurveTo(...P(-62, top * .92 + dy), ...P(20, top * 1.36 + dy), ...outer);
    };
    const low = () => g.bezierCurveTo(...P(62, bot * 1.10), ...P(-42, bot * 1.22), ...inner);

    if (open > .10) {
      g.save();
      g.beginPath(); g.moveTo(...inner); lid(); low(); g.closePath();
      g.fillStyle = '#fffaf5'; g.fill(); g.clip();
      const ix = cx + f.lookX * 34 - s * 3, iy = cy - 6 - f.lookY * 20, rx = 52 * (1 - f.wide * .20), ry = 68 * (1 - f.wide * .20);
      const iris = new THREE.Color(this.irisColor);
      const dark = iris.clone().multiplyScalar(.30), light = iris.clone().lerp(new THREE.Color('#ffe9a0'), .55);
      const gr = g.createLinearGradient(0, iy - ry, 0, iy + ry);
      gr.addColorStop(0, '#' + dark.getHexString()); gr.addColorStop(.42, '#' + iris.getHexString()); gr.addColorStop(1, '#' + light.getHexString());
      g.fillStyle = gr; g.beginPath(); g.ellipse(ix, iy, rx, ry, 0, 0, 7); g.fill();
      g.strokeStyle = '#4a2412'; g.lineWidth = 7; g.stroke();
      g.fillStyle = '#2c1410'; g.beginPath(); g.ellipse(ix, iy - 2, rx * .40, ry * .44, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,226,140,.75)'; g.lineWidth = 6; g.beginPath(); g.ellipse(ix, iy + 2, rx * .68, ry * .72, 0, .35, 2.8); g.stroke();
      g.fillStyle = 'rgba(70,40,70,.34)'; g.beginPath(); g.moveTo(...inner); lid(); g.bezierCurveTo(...P(20, top * 1.36 - 30), ...P(-62, top * .92 - 26), ...inner); g.fill();
      g.fillStyle = '#fff';
      g.beginPath(); g.ellipse(ix - 17, iy - 25, 15, 19, -.3, 0, 7); g.fill();
      g.beginPath(); g.ellipse(ix + 19, iy + 26, 8, 9, 0, 0, 7); g.fill();
      g.restore();
    }
    // upper lash: a thick tapered stroke with a flick at the outer corner
    const ink = '#22162b';
    g.fillStyle = ink; g.beginPath(); g.moveTo(...inner);
    lid(8);
    g.quadraticCurveTo(...P(98, 22), ...P(114, 34 + 8 * open));
    g.quadraticCurveTo(...P(104, 4), ...P(84, -4));
    g.bezierCurveTo(...P(26, top * 1.36 - 15), ...P(-52, top * .92 - 11), ...inner);
    g.fill();
    g.strokeStyle = ink; g.lineCap = 'round'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(...P(82, 22)); g.quadraticCurveTo(...P(96, 34), ...P(102, 48 + 8 * open)); g.stroke();
    if (open > .10) {
      g.lineWidth = 4; g.strokeStyle = 'rgba(70,36,48,.85)';
      g.beginPath(); g.moveTo(...P(80, -4)); g.bezierCurveTo(...P(64, bot * 1.02), ...P(28, bot * 1.16), ...P(-14, bot * 1.02)); g.stroke();
      g.strokeStyle = 'rgba(120,58,58,.55)'; g.lineWidth = 4;   // eyelid crease
      g.beginPath(); g.moveTo(...P(-58, top * .86 + 12)); g.bezierCurveTo(...P(-30, top * 1.12 + 22), ...P(34, top * 1.18 + 24), ...P(80, 34)); g.stroke();
    }
    if (s === 1) { g.fillStyle = '#4a2320'; g.beginPath(); g.arc(...P(52, -74), 6.5, 0, 7); g.fill(); } // beauty mark

    // brow
    const raise = f.browUp * 20 + f.wide * 12 + (s === 1 ? f.browCock * 24 : -f.browCock * 5);
    const inB = 90 + raise + f.browSad * 24 - f.browAngry * 30, midB = 116 + raise - f.browAngry * 2 + f.browSad * 4, outB = 88 + raise - f.browSad * 16 + f.browAngry * 10;
    g.fillStyle = this.browColor; g.beginPath();
    g.moveTo(...P(-66, inB)); g.quadraticCurveTo(...P(18, midB + 13), ...P(94, outB));
    g.quadraticCurveTo(...P(20, midB - 8), ...P(-64, inB - 18)); g.closePath(); g.fill();
  }

  private nose(g: CanvasRenderingContext2D) {
    g.strokeStyle = 'rgba(168,86,70,.75)'; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(X(-.0035), Y(.0535)); g.quadraticCurveTo(X(0), Y(.0515), X(.0040), Y(.0538)); g.stroke();
  }

  private mouth(g: CanvasRenderingContext2D, f: FaceParams) {
    const cy = Y(.0345), w = (76 + 14 * Math.max(0, f.smile)) * (1 - f.pucker * .62) * (1 - f.wobble * .12), curve = f.smile * 17;
    const L: [number, number] = [X(0) - w, cy - curve * .8], R: [number, number] = [X(0) + w, cy - curve * .8];
    const o = f.open * 66 + f.pucker * f.open * 14;
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (o > 5) {
      const m = () => { g.beginPath(); g.moveTo(...L); g.quadraticCurveTo(X(0), cy + curve * .9 - o * .28 * (1 + f.pucker), ...R); g.bezierCurveTo(R[0] - w * .10, cy + o * 1.15 + curve, L[0] + w * .10, cy + o * 1.15 + curve, ...L); g.closePath(); };
      m(); g.fillStyle = '#7d2530'; g.fill();
      g.save(); m(); g.clip();
      g.fillStyle = '#e4727a'; g.beginPath(); g.ellipse(X(0), cy + o * 1.02 + curve * .6, w * .62, o * .42, 0, 0, 7); g.fill();
      if (f.pucker < .4 && f.open > .25) { g.fillStyle = '#fffaf6'; g.fillRect(L[0], cy - o - 20, w * 2, o * .82 + 20 + curve * .4); }
      g.restore();
      m(); g.strokeStyle = '#6e2a2c'; g.lineWidth = 6; g.stroke();
    } else {
      g.strokeStyle = '#8f3b38'; g.lineWidth = 7; g.beginPath(); g.moveTo(...L);
      if (f.wobble > .25) {
        const a = 9 * f.wobble, n = 4;
        for (let i = 1; i <= n; i++) g.quadraticCurveTo(L[0] + (2 * w) * (i - .5) / n, cy - curve * .2 + (i % 2 ? -a : a) * 1.6, L[0] + (2 * w) * i / n, cy - curve * .5);
      } else g.quadraticCurveTo(X(0), cy + curve * .9, ...R);
      g.stroke();
      g.fillStyle = 'rgba(222,112,104,.42)'; g.beginPath(); g.moveTo(L[0] + w * .45, cy + curve * .55 + 7);
      g.quadraticCurveTo(X(0), cy + curve + 27, R[0] - w * .45, cy + curve * .55 + 7); g.quadraticCurveTo(X(0), cy + curve + 9, L[0] + w * .45, cy + curve * .55 + 7); g.fill();
    }
  }

  private sweat(g: CanvasRenderingContext2D, k: number) {
    const x = X(-.056), y = Y(.112 - .008 * k), r = 13 * k + 4;
    g.fillStyle = 'rgba(190,226,250,.95)'; g.strokeStyle = 'rgba(80,120,170,.9)'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(x, y - r * 2.4); g.bezierCurveTo(x + r * .5, y - r, x + r, y - r * .4, x + r, y); g.arc(x, y, r, 0, Math.PI); g.bezierCurveTo(x - r, y - r * .4, x - r * .5, y - r, x, y - r * 2.4); g.fill(); g.stroke();
  }
}
