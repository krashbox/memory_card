import * as THREE from 'three';
import type { Ball } from './soft';

const N = 27, at = (i: number, j: number, k: number) => i + j * 3 + k * 9;
const LINKS: [number, number, boolean][] = [];
for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) { const d = Math.abs(a % 3 - b % 3) ** 2 + Math.abs((Math.floor(a / 3) % 3) - (Math.floor(b / 3) % 3)) ** 2 + Math.abs(Math.floor(a / 9) - Math.floor(b / 9)) ** 2; if (d <= 2) LINKS.push([a, b, d === 1]); }

/** GLSL: carries a scrap of cloth along with the cage around it, and turns its normals to match. */
export const CAGE_LIB = `
  attribute vec3 aCage; uniform vec3 uCage[${N}];
  void cage(out vec3 p, inout vec3 n) {
    vec3 c = aCage * 2., b = min(floor(c), 1.), f = c - b; int i = int(b.x) + int(b.y) * 3 + int(b.z) * 9;
    vec3 a000 = uCage[i], a100 = uCage[i + 1], a010 = uCage[i + 3], a110 = uCage[i + 4], a001 = uCage[i + 9], a101 = uCage[i + 10], a011 = uCage[i + 12], a111 = uCage[i + 13];
    vec3 x00 = mix(a000, a100, f.x), x10 = mix(a010, a110, f.x), x01 = mix(a001, a101, f.x), x11 = mix(a011, a111, f.x), y0 = mix(x00, x10, f.y), y1 = mix(x01, x11, f.y); p = mix(y0, y1, f.z);
    vec3 dx = mix(mix(a100 - a000, a110 - a010, f.y), mix(a101 - a001, a111 - a011, f.y), f.z) / uCageSize.x, dy = mix(x10 - x00, x11 - x01, f.z) / uCageSize.y, dz = (y1 - y0) / uCageSize.z;
    vec3 m = n.x * cross(dy, dz) + n.y * cross(dz, dx) + n.z * cross(dx, dy); n = dot(m, m) > 1e-14 ? normalize(m) : n;
  }`;

/**
 * Loose cloth: 27 weights in a grid around the piece, joined by threads that will not stretch but hardly mind being
 * squashed. It tumbles, drapes over what it lands on, and ends up in a heap.
 */
export class Cage {
  readonly p: THREE.Vector3[] = []; private o: THREE.Vector3[] = []; private rest: number[]; private still = 0; asleep = false;
  readonly uniforms: { uCage: { value: THREE.Vector3[] }; uCageSize: { value: THREE.Vector3 } }; private span: number;
  constructor(box: THREE.Box3, v: THREE.Vector3, w: THREE.Vector3, private floaty: number, private seed: number) {
    const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()); this.span = Math.max(size.x, size.y, size.z); const min = this.span * .02; size.set(Math.max(size.x, min), Math.max(size.y, min), Math.max(size.z, min));
    for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const q = new THREE.Vector3((i / 2 - .5) * size.x, (j / 2 - .5) * size.y, (k / 2 - .5) * size.z).add(mid); this.p[at(i, j, k)] = q; }
    this.o = this.p.map((q) => q.clone().addScaledVector(v.clone().add(w.clone().cross(q.clone().sub(mid))), -1 / 90)); this.rest = LINKS.map(([a, b]) => this.p[a].distanceTo(this.p[b])); this.uniforms = { uCage: { value: this.p }, uCageSize: { value: size.divideScalar(1) } };
  }
  /** Shrinks or grows the piece about its middle, and moves that middle toward or away from her in proportion. */
  scale(k: number, clear: number) {
    const c = this.middle(), to = c.clone().multiplyScalar(k), r = Math.hypot(to.x, to.z); if (r < clear) { const f = r > 1e-4 ? clear / r : 0; if (f) { to.x *= f; to.z *= f; } else to.z = -clear; }
    for (const q of [...this.p, ...this.o]) q.sub(c).multiplyScalar(k).add(to); this.span *= k; this.rest = this.rest.map((l) => l * k); this.asleep = false; this.still = 0;
  }
  middle() { const c = new THREE.Vector3(); for (const q of this.p) c.add(q); return c.divideScalar(N); }
  update(dt: number, balls: Ball[]) {
    if (this.asleep) return; const n = Math.min(8, Math.ceil(dt * 90)), h = n ? Math.min(dt / n, 1 / 90) : 0, L = this.span, v = new THREE.Vector3(); let moved = 0;
    for (let s = 0; s < n; s++) {
      this.seed += h; const drag = Math.exp(-this.floaty * h * .8), sway = Math.sin(this.seed * 5) * this.floaty * .55 * Math.min(1, L);
      this.p.forEach((p, i) => { const o = this.o[i], down = p.y < this.floor(i) + L * .01; v.copy(p).sub(o).multiplyScalar(down ? .80 : drag).clampLength(0, L * .3); moved = Math.max(moved, v.length() / L); o.copy(p); p.add(v); p.y -= 9.8 * h * h; if (!down) { p.x += sway * h * h * (i % 2 ? 1 : -.4); p.z += Math.cos(this.seed * 3.7 + i) * sway * .5 * h * h; } });
      for (let it = 0; it < 3; it++) LINKS.forEach(([a, b, edge], i) => { v.copy(this.p[b]).sub(this.p[a]); const d = v.length(), e = d - this.rest[i]; if (d < 1e-9 * L) return; v.multiplyScalar(.5 * (e > 0 ? .85 : edge ? .012 : .004) * e / d); this.p[a].add(v); this.p[b].sub(v); });
      this.p.forEach((p, i) => {
        for (const b of balls) { const d = p.distanceTo(b.c); if (d < b.r && d > 1e-9) { v.copy(p).sub(b.c).multiplyScalar(Math.min((b.r - d), L * .02) / d); p.add(v); this.o[i].addScaledVector(v, .9); } }
        const f = this.floor(i); if (p.y < f) { p.y = f; this.o[i].y = Math.max(this.o[i].y, f - L * .002); }
      });
    }
    this.still = moved < .0012 ? this.still + dt : 0; if (this.still > .8) this.asleep = true;
  }
  /** Each weight settles at its own height, so the heap has some body and folds. */
  private floor(i: number) { return this.span * (.008 + .040 * (Math.floor(i / 3) % 3) + .060 * ((i * 7) % 5) / 5); }
}
