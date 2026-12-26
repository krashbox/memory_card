import * as THREE from 'three';
import type { Ball } from './soft';

const N = 27, at = (i: number, j: number, k: number) => i + j * 3 + k * 9;
const LINKS: [number, number, boolean][] = [];
for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) { const d = Math.abs(a % 3 - b % 3) ** 2 + Math.abs((Math.floor(a / 3) % 3) - (Math.floor(b / 3) % 3)) ** 2 + Math.abs(Math.floor(a / 9) - Math.floor(b / 9)) ** 2; if (d <= 2) LINKS.push([a, b, d === 1]); }

/** GLSL: carries a scrap of cloth along with the cage around it in smooth curves, lays it in folds once it has come down, and turns its normals to match. */
export const CAGE_LIB = `
  attribute vec3 aCage; uniform vec3 uCage[${N}]; uniform vec3 uFold; uniform float uSink;      // how far it has crumpled, its size, and a number of its own
  vec3 cageW(float t) { return mix(vec3((1. - t) * (1. - t), 2. * t * (1. - t), t * t), vec3(2. * (t - .5) * (t - 1.), 4. * t * (1. - t), 2. * t * (t - .5)), .45); }
  vec3 cageD(float t) { return mix(vec3(2. * t - 2., 2. - 4. * t, 2. * t), vec3(4. * t - 3., 4. - 8. * t, 4. * t - 1.), .45); }
  // Long soft ridges that run into each other, as cloth makes when it is dropped. The same for every layer of the piece, so layers stay apart.
  float ridge(float x) { float s = .5 + .5 * sin(x); return s * s * (1.6 - .6 * s); }
  float folds(vec2 q) { q += .16 * vec2(sin(q.y * 5.1 + uFold.z), sin(q.x * 4.3 + uFold.z * 2.)); float a = uFold.z * 2.4; vec2 u = vec2(cos(a), sin(a)), v = vec2(cos(a + 1.1), sin(a + 1.1)), w = vec2(cos(a + 2.3), sin(a + 2.3));
    float k = .5 + .5 * sin(dot(q, v) * 4.2 + uFold.z * 3.); return ridge(dot(q, u) * 13. + 1.4 * sin(dot(q, w) * 5.)) * (.35 + .65 * k) + ridge(dot(q, v) * 19. + 1.7 * sin(dot(q, u) * 6.)) * .55 * (1. - k) + ridge(dot(q, w) * 6.) * .50; }
  void cage(out vec3 p, inout vec3 n) {
    vec3 X = cageW(aCage.x), Y = cageW(aCage.y), Z = cageW(aCage.z), Dx = cageD(aCage.x), Dy = cageD(aCage.y), Dz = cageD(aCage.z), dx = vec3(0.), dy = dx, dz = dx; p = dx;
    for (int k = 0; k < 3; k++) for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) { vec3 a = uCage[i + j * 3 + k * 9]; p += a * X[i] * Y[j] * Z[k]; dx += a * Dx[i] * Y[j] * Z[k]; dy += a * X[i] * Dy[j] * Z[k]; dz += a * X[i] * Y[j] * Dz[k]; }
    dx /= uCageSize.x; dy /= uCageSize.y; dz /= uCageSize.z; vec3 m = n.x * cross(dy, dz) + n.y * cross(dz, dx) + n.z * cross(dx, dy); n = dot(m, m) > 1e-14 ? normalize(m) : n;
    p.y -= uSink; { float sag = 1. - .42 * uFold.x; p.y *= sag; n = normalize(vec3(n.x * sag, n.y, n.z * sag)); }      // the piece itself comes to rest on the floor, not the cage around it
    if (uFold.x > 0.) { float L = uFold.y, A = .078 * uFold.x, e = .012; vec2 q = (p.xz - uCage[13].xz) / L; float f = folds(q), fx = (folds(q + vec2(e, 0.)) - f) / e * A, fz = (folds(q + vec2(0., e)) - f) / e * A;
      p.y += f * A * L; n = normalize(vec3(n.x - fx * n.y, n.y + 1e-4, n.z - fz * n.y)); p.xz += L * .022 * uFold.x * vec2(sin(q.y * 17. + uFold.z), sin(q.x * 15. + uFold.z * 3.)); }
    p.y = max(p.y, .002 * uFold.y);
  }`;

/**
 * Loose cloth: 27 weights in a grid around the piece, joined by threads that will not stretch but hardly mind being
 * squashed. It tumbles, drapes over what it lands on, and ends up in a heap.
 */
export class Cage {
  readonly p: THREE.Vector3[] = []; private o: THREE.Vector3[] = []; private rest: number[]; private still = 0; asleep = false;
  readonly uniforms: { uCage: { value: THREE.Vector3[] }; uCageSize: { value: THREE.Vector3 }; uFold: { value: THREE.Vector3 }; uSink: { value: number } }; private span: number;
  constructor(box: THREE.Box3, v: THREE.Vector3, w: THREE.Vector3, private floaty: number, private seed: number) {
    const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()); this.span = Math.max(size.x, size.y, size.z); const min = this.span * .02; size.set(Math.max(size.x, min), Math.max(size.y, min), Math.max(size.z, min));
    for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const q = new THREE.Vector3((i / 2 - .5) * size.x, (j / 2 - .5) * size.y, (k / 2 - .5) * size.z).add(mid); this.p[at(i, j, k)] = q; }
    this.o = this.p.map((q) => q.clone().addScaledVector(v.clone().add(w.clone().cross(q.clone().sub(mid))), -1 / 90)); this.rest = LINKS.map(([a, b]) => this.p[a].distanceTo(this.p[b])); this.uniforms = { uCage: { value: this.p }, uCageSize: { value: size.divideScalar(1) }, uFold: { value: new THREE.Vector3(0, this.span, seed + .7) }, uSink: { value: 0 } };
  }
  /** Shrinks or grows the piece about its middle, and moves that middle toward or away from her in proportion. */
  scale(k: number, clear: number) {
    const c = this.middle(), to = c.clone().multiplyScalar(k), r = Math.hypot(to.x, to.z); if (r < clear) { const f = r > 1e-4 ? clear / r : 0; if (f) { to.x *= f; to.z *= f; } else to.z = -clear; }
    for (const q of [...this.p, ...this.o]) q.sub(c).multiplyScalar(k).add(to); this.span *= k; this.uniforms.uSink.value *= k; this.uniforms.uFold.value.y = this.span; this.rest = this.rest.map((l) => l * k); this.asleep = false; this.still = 0;
  }
  /** Points of the piece itself, as weights on the cage's knots, to find how far above the floor it hangs. */
  private probes: Float32Array[] = [];
  probe(at: ArrayLike<number>, count: number) {
    const w = (t: number) => [(1 - t) * (1 - t) * .55 + (2 * (t - .5) * (t - 1)) * .45, 2 * t * (1 - t) * .55 + 4 * t * (1 - t) * .45, t * t * .55 + 2 * t * (t - .5) * .45], n = Math.floor(at.length / 3);
    for (let q = 0; q < count; q++) { const o = Math.floor((q + .5) / count * n) * 3, X = w(at[o]), Y = w(at[o + 1]), Z = w(at[o + 2]), k = new Float32Array(N); for (let i = 0; i < N; i++) k[i] = X[i % 3] * Y[Math.floor(i / 3) % 3] * Z[Math.floor(i / 9)]; this.probes.push(k); }
  }
  private hang() { let low = Infinity; for (const k of this.probes) { let y = 0; for (let i = 0; i < N; i++) y += k[i] * this.p[i].y; if (y < low) low = y; } return low === Infinity ? 0 : low; }
  get width() { return this.span; }
  /** The patch of floor it covers: which way it lies, how long and how wide. */
  outline(c = this.middle()) {
    let xx = 0, zz = 0, xz = 0; for (const p of this.p) { const x = p.x - c.x, z = p.z - c.z; xx += x * x; zz += z * z; xz += x * z; }
    const turn = .5 * Math.atan2(2 * xz, xx - zz), k = Math.cos(turn), s = Math.sin(turn); let long = 0, wide = 0; for (const p of this.p) { const x = p.x - c.x, z = p.z - c.z; long = Math.max(long, Math.abs(x * k + z * s)); wide = Math.max(wide, Math.abs(z * k - x * s)); }
    return { turn, long: long * 2, wide: wide * 2 };
  }
  middle() { const c = new THREE.Vector3(); for (const q of this.p) c.add(q); return c.divideScalar(N); }
  update(dt: number, balls: Ball[]) {
    if (this.asleep) { if (!balls.some((b) => this.p.some((p) => p.distanceTo(b.c) < b.r * .8))) return; this.asleep = false; this.still = 0; }      // she has stepped on it
    const n = Math.min(8, Math.ceil(dt * 90)), h = n ? Math.min(dt / n, 1 / 90) : 0, L = this.span, v = new THREE.Vector3(); let moved = 0;
    for (let s = 0; s < n; s++) {
      this.seed += h; const drag = Math.exp(-this.floaty * h * .8), sway = Math.sin(this.seed * 5) * this.floaty * .55 * Math.min(1, L);
      this.p.forEach((p, i) => { const o = this.o[i], down = p.y < this.floor(i) + L * .01; v.copy(p).sub(o).multiplyScalar(down ? .80 : drag).clampLength(0, L * .3); moved = Math.max(moved, v.length() / L); o.copy(p); p.add(v); p.y -= 9.8 * h * h; if (!down) { p.x += sway * h * h * (i % 2 ? 1 : -.4); p.z += Math.cos(this.seed * 3.7 + i) * sway * .5 * h * h; } });
      for (let it = 0; it < 3; it++) LINKS.forEach(([a, b, edge], i) => { v.copy(this.p[b]).sub(this.p[a]); const d = v.length(), e = d - this.rest[i]; if (d < 1e-9 * L) return; v.multiplyScalar(.5 * (e > 0 ? .85 : edge ? .012 : .004) * e / d); this.p[a].add(v); this.p[b].sub(v); });
      this.p.forEach((p, i) => {
        for (const b of balls) { const d = p.distanceTo(b.c), r = b.r + L * .05; if (d < r && d > 1e-9) { v.copy(p).sub(b.c).multiplyScalar(Math.min((r - d), L * .02) / d); p.add(v); this.o[i].addScaledVector(v, .9); } }
        const f = this.floor(i); if (p.y < f) { p.y = f; this.o[i].y = Math.max(this.o[i].y, f - L * .002); }
      });
    }
    const low = this.middle().y < L * .30, fold = this.uniforms.uFold.value; fold.x = Math.min(1, Math.max(0, fold.x + (low ? 1.7 : -1.5) * dt));
    { const sink = this.uniforms.uSink, to = Math.max(0, this.hang() - L * .006) * fold.x; sink.value += (to - sink.value) * (1 - Math.exp(-9 * dt)); }
    this.still = moved < .0012 ? this.still + dt : 0; if (this.still > .8 && fold.x === 1) this.asleep = true;
  }
  /** Each weight settles at its own height, so the heap has some body and folds. */
  private floor(i: number) { return this.span * (.008 + .040 * (Math.floor(i / 3) % 3) + .060 * ((i * 7) % 5) / 5); }
}
