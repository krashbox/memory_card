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
  press: number;                     // lips held tightly together
  skew: number;                      // -1..1, mouth pulled to one side
  gloss: number;                     // wet, shining eyes
  blush: number;
  sweat: number;
}
export const NEUTRAL_FACE: FaceParams = {
  lookX: 0, lookY: 0, blinkL: 0, blinkR: 0, wide: 0, squint: 0, browUp: 0, browSad: 0, browAngry: 0,
  browCock: 0, smile: .5, open: 0, pucker: 0, wobble: 0, press: 0, skew: 0, gloss: 0, blush: 0, sweat: 0,
};

const SIZE = 1024;
export const SKIN = '#ffdcc0';
/** Canvas covers x -0.09..0.09 m and 0..0.18 m above the chin (see build_tessa.py head UVs). */
const PX = SIZE / 0.18;
const X = (m: number) => (m + .09) * PX;
const Y = (m: number) => SIZE - m * PX;

type Pt = [number, number];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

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
    const b = .08 + clamp01(f.blush) * .92;
    for (const s of [-1, 1]) {
      g.save();
      g.translate(X(s * .040), Y(.0645)); g.scale(1, .5);
      const r = g.createRadialGradient(0, 0, 0, 0, 0, 150 + 62 * clamp01(f.blush));
      r.addColorStop(0, `rgba(240,88,82,${b * .8})`); r.addColorStop(.5, `rgba(240,95,85,${b * .5})`); r.addColorStop(1, 'rgba(240,100,90,0)');
      g.fillStyle = r; g.fillRect(-260, -260, 520, 520);
      g.restore();
    }
    if (f.blush > .4) {
      const a = clamp01((f.blush - .4) / .5);
      const r = g.createRadialGradient(X(0), Y(.066), 0, X(0), Y(.066), 190);
      r.addColorStop(0, `rgba(238,95,85,${.38 * a})`); r.addColorStop(1, 'rgba(238,95,85,0)');
      g.fillStyle = r; g.fillRect(X(-.05), Y(.105), X(.05) - X(-.05), 440);
      g.strokeStyle = `rgba(214,62,62,${.6 * a})`; g.lineWidth = 7; g.lineCap = 'round';
      for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) {
        g.beginPath(); g.moveTo(X(s * .041 + i * .0068) + 9, Y(.0680)); g.lineTo(X(s * .041 + i * .0068) - 9, Y(.0595)); g.stroke();
      }
    }
  }

  private eye(g: CanvasRenderingContext2D, f: FaceParams, s: 1 | -1, blink: number) {
    // Local frame in millimetres: +u toward the outer corner, +v up, origin at the eye's centre.
    const mm = PX / 1000 * 1.09, cx = X(s * .0332), cy = Y(.0895);
    const P = (u: number, v: number): Pt => [cx + s * u * mm, cy - v * mm];
    const open = clamp01(1 - blink) * (1 - f.squint * .40) * (1 + f.wide * .30), k = Math.min(1, open), droop = f.browSad * 2.6;
    const mix = (a: number, b: number) => b + (a - b) * open;       // b = closed position
    const inner: Pt = [-17, -3.6], outer: Pt = [18.2, 3.4 - droop + (1 - k) * -3.4];
    const top: Pt[] = [inner, [-12.5, mix(10.2, -8.0)], [5.5, mix(16.2, -8.8) - droop * .4], outer];
    const low: Pt[] = [inner, [-9.5, mix(-10.6, -8.2)], [11, mix(-12.2, -8.8)], outer];
    const curve = (c: Pt[], t: number): Pt => { const m = 1 - t, a = m * m * m, b = 3 * m * m * t, d = 3 * m * t * t, e = t * t * t; return [a * c[0][0] + b * c[1][0] + d * c[2][0] + e * c[3][0], a * c[0][1] + b * c[1][1] + d * c[2][1] + e * c[3][1]]; };
    const line = (c: Pt[], off: (t: number) => number, t0 = 0, t1 = 1): Pt[] => Array.from({ length: 25 }, (_, i) => { const t = t0 + (t1 - t0) * i / 24, p = curve(c, t), q = curve(c, Math.min(1, t + .01)), r = curve(c, Math.max(0, t - .01)), dx = q[0] - r[0], dy = q[1] - r[1], l = Math.hypot(dx, dy) || 1; return [p[0] - dy / l * off(t), p[1] + dx / l * off(t)]; });
    const path = (pts: Pt[], close = true) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...P(...p)) : g.moveTo(...P(...p)))); if (close) g.closePath(); };
    const ink = '#1d1530', opening = [...line(top, () => 0), ...line(low, () => 0).reverse()];

    // soft socket tone above the eye
    path([...line(top, () => 0), ...line(top, (t) => 5.2 * Math.sin(Math.PI * Math.min(1, t * .8 + .15))).reverse()]); g.fillStyle = `rgba(226,120,104,${.20 * k})`; g.fill();
    if (open > .08) {
      g.save(); path(opening); g.fillStyle = '#fdf8f6'; g.fill(); g.clip();
      const small = 1 - f.wide * .28, ix = -.8 + f.lookX * s * 6.0, iy = 1.2 + f.lookY * 3.4, rx = 9.9 * small, ry = 11.6 * small, [px, py] = P(ix, iy), RX = rx * mm, RY = ry * mm;
      const iris = new THREE.Color(this.irisColor), css = (c: THREE.Color) => '#' + c.getHexString(), dark = iris.clone().multiplyScalar(.20), light = iris.clone().lerp(new THREE.Color('#ffe58a'), .60);
      const oval = (a: number, b: number, dx = 0, dy = 0, rot = 0) => { g.beginPath(); g.ellipse(px + dx * mm, py - dy * mm, a * mm, b * mm, rot, 0, 7); };
      const gr = g.createLinearGradient(0, py - RY, 0, py + RY); gr.addColorStop(0, css(dark)); gr.addColorStop(.30, css(iris.clone().multiplyScalar(.55))); gr.addColorStop(.58, css(iris)); gr.addColorStop(1, css(light));
      oval(rx, ry); g.fillStyle = gr; g.fill();
      g.save(); oval(rx, ry); g.clip();
      g.strokeStyle = 'rgba(255,232,150,.30)'; g.lineWidth = 3; for (let i = 0; i < 13; i++) { const a = .25 + i / 12 * 2.65; g.beginPath(); g.moveTo(px + Math.cos(a) * RX * .52, py + Math.sin(a) * RY * .52); g.lineTo(px + Math.cos(a) * RX * .90, py + Math.sin(a) * RY * .90); g.stroke(); }
      g.restore();
      oval(rx, ry); g.strokeStyle = '#3a1a14'; g.lineWidth = 1.15 * mm; g.stroke();
      oval(rx * .40, ry * .42, 0, .4); g.fillStyle = '#1f0d14'; g.fill();
      path([...line(top, () => 1), ...line(top, (t) => -4.6 * Math.sin(Math.PI * (.12 + t * .8))).reverse()]); g.fillStyle = 'rgba(60,36,84,.40)'; g.fill();   // shadow cast by the lid
      const wet = clamp01(f.gloss); g.fillStyle = '#fff'; oval(2.7 + wet * .9, 3.3 + wet * .8, -3.3, 4.0, -.35); g.fill(); oval(1.35 + wet * 1.1, 1.5 + wet * .9, 3.5, -4.4); g.fill();
      if (wet > .1) { g.fillStyle = `rgba(255,255,255,${.75 * wet})`; oval(.9, 1.0, -4.6, -4.0); g.fill(); path([...line(low, () => 0, .12, .95), ...line(low, () => 1.5 * wet, .12, .95).reverse()]); g.fillStyle = `rgba(214,236,255,${.9 * wet})`; g.fill(); }
      g.restore();
    }
    // upper lash line: hairline at the nose side, heavy and winged at the temple
    const thick = (t: number) => (.9 + 3.3 * Math.pow(t, .8)) * (.72 + .28 * k), wing: Pt[] = [[outer[0] + 5.6, outer[1] + 3.0 * k + .6], [outer[0] + 1.2, outer[1] - 1.5]];
    path([...line(top, () => -.35), wing[1], wing[0], ...line(top, thick).reverse()]); g.fillStyle = ink; g.fill();
    const spike = (t: number, du: number, dv: number, w: number) => { const p = curve(top, t), o = thick(t) * .6; path([[p[0] - w, p[1] + o], [p[0] + du, p[1] + o + dv * (k * 1.0 - (1 - k) * .9)], [p[0] + w, p[1] + o - w * .3]]); g.fill(); };
    spike(.74, 3.9, 4.6, 1.3); spike(.87, 5.0, 3.8, 1.3); if (open > .5) spike(.55, 1.8, 4.0, .9);
    if (open > .08) {
      g.strokeStyle = 'rgba(66,30,48,.9)'; g.lineWidth = .8 * mm; g.lineCap = 'round'; path(line(low, () => -.2, .45, 1), false); g.stroke();
      g.strokeStyle = 'rgba(96,40,54,.45)'; g.lineWidth = .5 * mm; path(line(low, () => -.2, .16, .46), false); g.stroke();
      g.fillStyle = 'rgba(40,22,44,.85)'; for (const t of [.74, .88]) { const p = curve(low, t); path([[p[0] - .8, p[1]], [p[0] + 1.6, p[1] - 2.7], [p[0] + .8, p[1]]]); g.fill(); }
      g.strokeStyle = 'rgba(126,56,58,.70)'; g.lineWidth = .75 * mm; path(line(top, (t) => 4.4 + 1.2 * Math.sin(Math.PI * t) - 1.4 * t, .14, .90), false); g.stroke();   // double eyelid
    }
    if (s === 1) { g.fillStyle = '#3b1a1c'; g.beginPath(); g.arc(...P(11.5, -15.2), 1.15 * mm, 0, 7); g.fill(); } // beauty mark

    // brow: slim, tapered, with an arch past the middle
    const raise = f.browUp * 4.8 + f.wide * 2.6 + (s === 1 ? f.browCock * 5.4 : -f.browCock * 1.8);
    const b0: Pt = [-15.5 + f.browAngry * 2.5, 18.2 + raise + f.browSad * 8.6 - f.browAngry * 6.5], b1: Pt = [-4, 21.8 + raise + f.browSad * 4.4 - f.browAngry * 4.0], b2: Pt = [9, 26.0 + raise - f.browSad * 2.8 + f.browAngry * 1.2], b3: Pt = [23, 19.5 + raise - f.browSad * 7.0 + f.browAngry * 2.4], bc = [b0, b1, b2, b3];
    path([...line(bc, (t) => 2.9 * Math.pow(1 - t, .45) * (t < .08 ? .55 + t * 5.6 : 1)), ...line(bc, (t) => -2.3 * Math.pow(1 - t, .6)).reverse()]); g.fillStyle = this.browColor; g.fill();
    // the skin pinches between raised inner ends
    if (f.browSad > .45) { g.strokeStyle = `rgba(176,92,78,${.55 * clamp01((f.browSad - .45) / .5)})`; g.lineWidth = .9 * mm; g.lineCap = 'round'; g.beginPath(); g.moveTo(...P(-22.5, 21 + raise)); g.lineTo(...P(-21.2, 26 + raise)); g.stroke(); }
  }

  private nose(g: CanvasRenderingContext2D) {
    const mm = PX / 1000, x = X(0), y = Y(.0530);
    g.fillStyle = 'rgba(222,132,110,.50)'; g.beginPath(); g.moveTo(x - 3.4 * mm, y - .2 * mm); g.quadraticCurveTo(x, y + 3.4 * mm, x + 4.2 * mm, y - .6 * mm); g.quadraticCurveTo(x + .4 * mm, y + 1.0 * mm, x - 3.4 * mm, y - .2 * mm); g.fill();
    g.strokeStyle = 'rgba(134,62,54,.85)'; g.lineWidth = .8 * mm; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - 1.8 * mm, y + .4 * mm); g.quadraticCurveTo(x + .2 * mm, y + 1.4 * mm, x + 2.2 * mm, y + .3 * mm); g.stroke();
    g.fillStyle = 'rgba(255,246,236,.75)'; g.beginPath(); g.ellipse(x - .8 * mm, y - 5.0 * mm, .9 * mm, 1.7 * mm, .1, 0, 7); g.fill();
  }

  private mouth(g: CanvasRenderingContext2D, f: FaceParams) {
    const mm = PX / 1000 * 1.14, x = X(f.skew * .0042), cy = Y(.0345), w = (11.6 + 2.6 * Math.max(0, f.smile) + 1.2 * f.press + 2.2 * Math.min(1, f.wobble)) * (1 - f.pucker * .56), up = f.smile * (f.smile < 0 ? 5.6 : 4.4), o = f.open * 12.5 * (1 + f.pucker * .25), thin = 1 - f.press * .72;
    const Q = (u: number, v: number): Pt => [x + u * mm, cy - v * mm], lip = (a: number) => `rgba(214,92,92,${a})`;
    // u runs corner to corner; the seam lifts at the corners when she smiles
    const n = 56, wob = (t: number) => f.wobble * (1 - clamp01(f.open * 4) * .75) * 1.7 * Math.sin(t * Math.PI * 5) * Math.pow(Math.sin(t * Math.PI), .35), seam = (t: number) => f.skew * 2.4 * (t * 2 - 1) + up * Math.pow(Math.abs(t * 2 - 1), 1.7) - up * .30 + wob(t), arc = (t: number) => Math.sqrt(Math.max(0, 1 - (t * 2 - 1) ** 2));
    const row = (fn: (t: number) => number) => Array.from({ length: n + 1 }, (_, i) => Q((i / n * 2 - 1) * w, fn(i / n)));
    const topIn = (t: number) => seam(t) + o * .22 * arc(t), lowIn = (t: number) => seam(t) - o * .92 * Math.pow(arc(t), .8);
    const bow = (t: number) => { const u = Math.abs(t * 2 - 1); return arc(t) * (2.3 - .9 * Math.exp(-((u / .16) ** 2))) * (1 - f.wobble * .4) * thin + f.pucker * .8 * arc(t); };
    const poly = (a: Pt[], b: Pt[]) => { g.beginPath(); a.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); b.slice().reverse().forEach((p) => g.lineTo(...p)); g.closePath(); };
    g.lineCap = g.lineJoin = 'round';
    poly(row((t) => topIn(t) + bow(t)), row(topIn)); g.fillStyle = lip(.46); g.fill();
    poly(row(lowIn), row((t) => lowIn(t) - (3.0 + f.pucker) * thin * Math.pow(arc(t), 1.5))); g.fillStyle = lip(.34); g.fill();
    if (o > .7) {
      const hole = () => poly(row(topIn), row(lowIn)); hole(); g.fillStyle = '#6d1d2a'; g.fill();
      g.save(); hole(); g.clip(); g.fillStyle = '#dd6a74'; g.beginPath(); g.ellipse(x, cy + (o * .95 + up * .3) * mm, w * .62 * mm, o * .42 * mm, 0, 0, 7); g.fill();
      if (f.pucker < .4 && f.open > .2) { poly(row((t) => topIn(t) + 2), row((t) => topIn(t) - Math.min(2.6, o * .30))); g.fillStyle = '#fffaf6'; g.fill(); } g.restore();
      hole(); g.strokeStyle = '#5a1e26'; g.lineWidth = .85 * mm; g.stroke();
    } else {
      g.strokeStyle = '#7a2a30'; g.lineWidth = (1.15 + .35 * Math.max(f.press, f.wobble)) * mm; g.beginPath(); row(seam).forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke();
      g.fillStyle = 'rgba(255,240,232,.55)'; g.beginPath(); g.ellipse(...Q(-1.2, seam(.5) - 2.0), 2.4 * mm, .55 * mm, 0, 0, 7); g.fill();
    }
    g.fillStyle = 'rgba(190,96,82,.32)'; g.beginPath(); g.ellipse(...Q(0, seam(.5) - 6.6 - o * .9), 3.6 * mm, .8 * mm, 0, 0, 7); g.fill();   // shadow under the lip
    for (const s of [-1, 1]) { g.strokeStyle = `rgba(150,70,62,${.35 + .45 * Math.max(0, f.smile, f.press)})`; g.lineWidth = (.7 + .5 * f.press) * mm; g.beginPath(); g.moveTo(...Q(s * (w + .3), up * .7 + .9)); g.lineTo(...Q(s * (w + 1.1), up * .7 - .8)); g.stroke(); }
  }

  private sweat(g: CanvasRenderingContext2D, k: number) {
    const drop = (x: number, y: number, r: number) => {
      g.fillStyle = 'rgba(196,230,252,.96)'; g.strokeStyle = 'rgba(74,116,170,.95)'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(x, y - r * 2.4); g.bezierCurveTo(x + r * .5, y - r, x + r, y - r * .4, x + r, y); g.arc(x, y, r, 0, Math.PI); g.bezierCurveTo(x - r, y - r * .4, x - r * .5, y - r, x, y - r * 2.4); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.ellipse(x - r * .32, y - r * .1, r * .22, r * .42, .3, 0, 7); g.fill();
    };
    drop(X(-.0585), Y(.108 - .012 * k), 17 * k + 5); if (k > .7) drop(X(.0600), Y(.0800), 15 * (k - .7) / .3 + 3);
  }
}
