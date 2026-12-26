import * as THREE from 'three';
import type { Joint, Rig } from './rig';
import type { Tessa } from './tessa';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), { lerp, clamp } = THREE.MathUtils;
/** A ball that loose things cannot enter. Positions are in the world unless a caller says otherwise. */
export interface Ball { c: THREE.Vector3; r: number; /** part of her lap */ lap?: boolean; /** Pushes hair out even where its pose would pass through. */ hard?: boolean; /** a leg the skirt is drawn over when she sits sideways */ leg?: boolean }
const STEP = 1 / 90, DOWN = V(0, -1, 0);

/**
 * Everything soft is worked out in her own frame, in her own size, so it behaves the same at a millimetre and a mile.
 * This carries last frame's points over into the new frame, which is where inertia comes from.
 */
export class Carry {
  /** Gravity as she feels it, less the ordinary pull the resting pose already allows for. */
  readonly pull = V(); /** 0 upright, 1 upside down */ over = 0;
  /** Big things swing slowly. */ pace = 1; /** The frame jumped, so points should start afresh. */ jumped = true;
  readonly q = new THREE.Quaternion(); readonly qi = new THREE.Quaternion(); readonly at = V(); size = 1; /** How the whole figure is squashed. Everything here is worked out on the round figure and squashed again when drawn. */ readonly squash = V(1, 1, 1);
  private pq = new THREE.Quaternion(); private pat = V(); private psize = 0;
  begin(root: THREE.Matrix4, size: number) {
    this.pq.copy(this.q); this.pat.copy(this.at); this.psize = this.size; root.decompose(this.at, this.q, this.squash); this.squash.divideScalar(size); this.size = size; this.qi.copy(this.q).invert();
    const g = DOWN.clone().applyQuaternion(this.qi); this.pull.copy(g).sub(DOWN).multiplyScalar(9.8); this.over = clamp((1 + g.y) / 2, 0, 1); this.pace = clamp(Math.pow(size, -.4), .30, 1.7);
    this.jumped = this.first || this.at.distanceTo(this.pat) > .8 * size || Math.abs(Math.log(size / this.psize)) > .5; this.first = false;
  }
  private first = true;
  /** Moves a point kept from the last frame. Growth is only partly followed, so hems and hair trail behind it. */
  over_(p: THREE.Vector3) { return p.multiplyScalar(this.size * Math.pow(this.psize / this.size, .35)).applyQuaternion(this.pq).add(this.pat).sub(this.at).applyQuaternion(this.qi).divideScalar(this.size); }
}

/** A hanging chain of joints: a lock of hair or a tail. It leans toward its animated pose and otherwise obeys physics. */
class Strand {
  private p: THREE.Vector3[] = []; private o: THREE.Vector3[] = [];
  constructor(private joints: Joint[], private pins: number, private stiff: [number, number], private limp: number) {}
  update(rig: Rig, dt: number, c: Carry, balls: Ball[], floor: number, calm: boolean) {
    const J = this.joints, n = J.length, T = J.map((j) => j.P.clone()); T.push(rig.point(J[n - 1], J[n - 1].dir.clone().multiplyScalar(J[n - 1].restLength)));
    const R = J.map((j) => j.R.clone()), len = T.slice(1).map((t, i) => t.distanceTo(T[i])), clear = balls.map((b) => T.map((t) => (b.hard ? b.r : Math.min(b.r, t.distanceTo(b.c) * .98))));
    if (c.jumped || !this.p.length) { this.p = T.map((t) => t.clone()); this.o = T.map((t) => t.clone()); } else for (let i = 0; i <= n; i++) { c.over_(this.p[i]); c.over_(this.o[i]); }
    const steps = Math.min(8, Math.ceil(dt / STEP)), h = steps ? Math.min(dt / steps, STEP) * c.pace : 0, v = V(), a = V();
    for (let s = 0; s < steps; s++) for (let i = 0; i <= n; i++) {
      const p = this.p[i], o = this.o[i]; if (i < this.pins) { p.copy(T[i]); o.copy(p); continue; }
      const f = (i - this.pins + 1) / (n + 1 - this.pins), w = lerp(this.stiff[0], this.stiff[1], f) * (calm ? 1.6 : 1), k = w * w * lerp(1, this.limp, c.over);
      v.copy(p).sub(o).multiplyScalar(Math.exp(-(calm ? 2 : .75) * w * h)).clampLength(0, .12); o.copy(p); p.add(v).addScaledVector(T[i], k * h * h).addScaledVector(o, -k * h * h).addScaledVector(c.pull, h * h);
      balls.forEach((b, q) => { const d = p.distanceTo(b.c), r = clear[q][i]; if (d < r && d > 1e-6) p.sub(b.c).multiplyScalar(r / d).add(b.c); });
      if (p.y < floor + .004) p.y = floor + .004;
      p.sub(this.p[i - 1]);
      // A lock swings out by so much and no more, a little further at each joint. Without this it folds back on itself when she drops.
      const most = lerp(.18 + .62 * f, Math.PI, c.over), L = Math.max(p.length(), 1e-6); a.subVectors(T[i], T[i - 1]).normalize(); const along = p.dot(a) / L;
      if (along < Math.cos(most)) { p.addScaledVector(a, -along * L); if (p.lengthSq() < 1e-10) p.set(0, 0, 1e-3); p.setLength(Math.sin(most)).addScaledVector(a, Math.cos(most)); }
      p.multiplyScalar(len[i - 1] / Math.max(p.length(), 1e-6)).add(this.p[i - 1]);
    }
    for (let i = this.pins - 1; i < n; i++) { const a = T[i + 1].clone().sub(T[i]).normalize(), b = this.p[i + 1].clone().sub(this.p[i]).normalize(); if (i >= 0 && a.lengthSq() > .5 && b.lengthSq() > .5) rig.orient(J[i], new THREE.Quaternion().setFromUnitVectors(a, b).multiply(R[i])); }
  }
}

const COLS = 24, ROWS = 8, LAP = [7, 16], OUT = V(0, .7, .7), v0 = V();
/** GLSL that keeps loose things on top of her arms. */
export const ARM_LIB = `uniform vec4 uArmA[4], uArmB[4], uArmC; uniform vec3 uArmThin, uArmAt;
  // How far cloth at p must move outward to lie on top of her arms, falling away from them like a tent.
  float armLift(vec3 p) {
    if (uArmC.w <= 0.) return 0.; vec3 n = normalize(p - uArmC.xyz); float h = -uArmC.w;
    for (int i = 0; i < 4; i++) {
      if (uArmA[i].w < 0.) continue;
      vec3 a = uArmA[i].xyz, d = uArmB[i].xyz - a, w = p - a; float b = dot(n, d), dd = dot(d, d), f = dot(n, w), s = clamp((dot(d, w) - f * b) / max(dd - b * b, dd * .02), 0., 1.), t = s * b - f, rho = length(w + n * t - d * s), r = mix(uArmA[i].w, uArmB[i].w, s);
      h = max(h, (t + (rho < .7 * r ? sqrt(r * r - rho * rho) : .714 * r - (rho - .7 * r) * .95)) * (1. - smoothstep(.10, .19, t / uArmC.w)));
    }
    return h;
  }
  vec3 armRound(vec3 p) { return uArmAt + (p - uArmAt) * uArmThin; }      // however flat or squashed she is, distances to her arms are measured on the round figure
  // A raised forearm has a radius below 0: the cape passes behind that one instead of over it.
  float armTuck(vec3 p) {
    vec3 n = normalize(p - uArmC.xyz); float h = 0.;
    for (int i = 0; i < 4; i++) {
      if (uArmA[i].w >= 0.) continue;
      vec3 a = uArmA[i].xyz, d = uArmB[i].xyz - a, w = p - a; float b = dot(n, d), dd = dot(d, d), f = dot(n, w), s = clamp((dot(d, w) - f * b) / max(dd - b * b, dd * .02), 0., 1.), t = s * b - f, rho = length(w + n * t - d * s), r = -mix(uArmA[i].w, uArmB[i].w, s);
      h = min(h, min(0., t - r) * (1. - smoothstep(1.1, 2.6, rho / r)) * smoothstep(-.34, -.22, t / uArmC.w));
    }
    return .035 * uArmC.w * (exp(h / (.035 * uArmC.w)) - 1.) * (1. - smoothstep(.10, .16, p.y - uArmC.y));
  }
  vec3 armPush(vec3 p) { if (uArmC.w <= 0.) return vec3(0.); float up = armLift(p); return normalize(p - uArmC.xyz) * (max(up, 0.) + armTuck(p) * (1. - smoothstep(-.06, -.01, up / uArmC.w))); }
  vec3 armOver(vec3 q) { return armPush(armRound(q)) / uArmThin; }
`;
/** GLSL shared by the cloth, its outline and its shadow. */
export const DROP_LIB = `
  attribute vec3 aDrop; uniform sampler2D uDrop; uniform vec3 uDropK; uniform sampler2D uSheet; uniform vec4 uSheetAt; uniform float uSheetK;
${ARM_LIB}
  void armTurn(vec3 p, inout vec3 n) {
    if (uArmC.w <= 0.) return; float e = .006 * uArmC.w; vec3 a = normalize(cross(abs(n.y) > .9 ? vec3(1., 0., 0.) : vec3(0., 1., 0.), n)), b = cross(n, a);
    p = armRound(p); vec3 q = p + armPush(p), qa = p + a * e; qa += armPush(qa) - q; vec3 qb = p + b * e; qb += armPush(qb) - q; vec3 m = cross(qa, qb); if (dot(m, m) > 1e-20) n = normalize(mix(n, normalize(m), .8));
  }
  vec3 dropAt(vec2 q) { return texture2D(uDrop, vec2(q.x, (clamp(q.y, 0., 1.) * ${ROWS - 1}. + .5) / ${ROWS}.)).xyz; }
  // Across her lap one vertex follows the left thigh and the next the right, so nudging them would tear the front into a peak. There the net itself is the cloth, as a smooth sheet through its knots.
  float sheetK() { return uSheetK <= 0. ? 0. : uSheetK * aDrop.z * (1. - smoothstep(.17, .23, abs(aDrop.x - .5))) * smoothstep(1., 2., aDrop.y * ${ROWS - 1}.); }
  vec3 sheetAt(vec2 q, out vec3 du, out vec3 dv) {
    vec2 g = vec2(q.x * ${COLS}. - .5, clamp(q.y, 0., 1.) * ${ROWS - 1}.), i = floor(g), f = g - i;
    vec4 wx = vec4(((2. - f.x) * f.x - 1.) * f.x, (3. * f.x - 5.) * f.x * f.x + 2., ((4. - 3. * f.x) * f.x + 1.) * f.x, (f.x - 1.) * f.x * f.x) * .5, wy = vec4(((2. - f.y) * f.y - 1.) * f.y, (3. * f.y - 5.) * f.y * f.y + 2., ((4. - 3. * f.y) * f.y + 1.) * f.y, (f.y - 1.) * f.y * f.y) * .5;
    vec4 ex = vec4((4. - 3. * f.x) * f.x - 1., (9. * f.x - 10.) * f.x, (8. - 9. * f.x) * f.x + 1., (3. * f.x - 2.) * f.x) * .5, ey = vec4((4. - 3. * f.y) * f.y - 1., (9. * f.y - 10.) * f.y, (8. - 9. * f.y) * f.y + 1., (3. * f.y - 2.) * f.y) * .5;
    vec3 p = vec3(0.); du = vec3(0.); dv = vec3(0.);
    for (int r = 0; r < 4; r++) for (int c = 0; c < 4; c++) { vec3 t = texelFetch(uSheet, ivec2((int(i.x) + c - 1 + ${COLS}) % ${COLS}, clamp(int(i.y) + r - 1, 0, ${ROWS - 1})), 0).xyz; p += t * wx[c] * wy[r]; du += t * ex[c] * wy[r]; dv += t * wx[c] * ey[r]; }
    return p;
  }
  void dropTurn(inout vec3 n) { float sk = sheetK();
    vec3 up = abs(n.y) > .98 ? vec3(1., 0., 0.) : vec3(0., 1., 0.), a = normalize(cross(up, n)), b = cross(n, a);
    vec3 du = dropAt(aDrop.xy + vec2(${(1 / COLS).toFixed(5)}, 0.)) - dropAt(aDrop.xy - vec2(${(1 / COLS).toFixed(5)}, 0.)), dv = dropAt(aDrop.xy - vec2(0., .1)) - dropAt(aDrop.xy + vec2(0., .1));
    n = normalize(n - aDrop.z * sign(uDropK.x) * (a * clamp(dot(du, n) / uDropK.y, -.6, .6) + b * clamp(dot(dv, n) / uDropK.z, -.6, .6)));
    if (sk > 0.) { vec3 su, sv; sheetAt(aDrop.xy, su, sv); vec3 m = cross(sv, su); if (dot(m, m) > 1e-16) n = normalize(mix(n, normalize(m), sk)); }
  }`;
export const DROP_MOVE = '\ntransformed += dropAt(aDrop.xy) * aDrop.z * uDropK.x; { float sk = sheetK(); if (sk > 0.) { vec3 su, sv; transformed = mix(transformed, uSheetAt.xyz + sheetAt(aDrop.xy, su, sv) * uSheetAt.w, sk); } } transformed += armOver(transformed) * aDrop.z;';

/** How each hanging garment behaves: rows that stay put, stiffness from top to hem, and how far it may stray. */
const DRAPES: Record<string, { pinned: number; stiff: [number, number]; limp: number; stray: number; strayOver: number; open: boolean; lining?: string }> = {
  capelet: { pinned: 2, stiff: [15, 5.5], limp: .12, stray: .16, strayOver: .34, open: true },
  skirt: { pinned: 2, stiff: [17, 7], limp: .6, stray: .07, strayOver: .05, open: false, lining: 'skirt_lining' },
  skirt_long: { pinned: 2, stiff: [15, 5], limp: .5, stray: .15, strayOver: .09, open: false, lining: 'skirt_long_lining' },
};
/** A sheet of cloth: a coarse net that hangs from its top edge, swings, and lies on whatever is underneath. */
class Drape {
  readonly uniforms: Record<string, THREE.IUniform>;
  private nodes: number[] = []; private p: THREE.Vector3[] = []; private o: THREE.Vector3[] = []; private T: THREE.Vector3[] = [];
  /** Seated: the front of the skirt lies across her lap instead of sinking between her legs. */ lap = 0; private skin: THREE.Vector3[] = []; /** Cross-legged: it covers her shins and feet as well. */ crossed = 0; /** Sitting with both feet to her left: the open side is drawn down over her shins. */ aside = 0;
  private data = new Uint16Array(COLS * ROWS * 4); private map: THREE.DataTexture; private sheet = new Uint16Array(COLS * ROWS * 4); private net: THREE.DataTexture;
  constructor(readonly name: string, private mesh: THREE.SkinnedMesh, lining?: THREE.SkinnedMesh) {
    const g = mesh.geometry, pos = g.attributes.position, uv = g.attributes.uv, turn = (x: number, z: number) => Math.atan2(x, z) / (2 * Math.PI) + .5, out = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) out.set([turn(pos.getX(i), pos.getZ(i)), uv.getY(i), 1], i * 3); g.setAttribute('aDrop', new THREE.BufferAttribute(out, 3));
    let radius = 0, top = -9, low = 9; for (let i = 0; i < pos.count; i++) { radius = Math.max(radius, Math.hypot(pos.getX(i), pos.getZ(i))); top = Math.max(top, pos.getY(i)); low = Math.min(low, pos.getY(i)); }
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const u = (c + .5) / COLS, v = r / (ROWS - 1); let best = 1e9, at = 0;
      for (let i = 0; i < pos.count; i++) { let du = Math.abs(out[i * 3] - u); du = Math.min(du, 1 - du); const d = (du * 2) ** 2 + (out[i * 3 + 1] - v) ** 2; if (d < best) { best = d; at = i; } } this.nodes.push(at);
    }
    if (lining) { // the dark cap inside the hem travels with it
      const lp = lining.geometry.attributes.position, l = new Float32Array(lp.count * 3); let far = 0; for (let i = 0; i < lp.count; i++) far = Math.max(far, Math.hypot(lp.getX(i), lp.getZ(i)));
      for (let i = 0; i < lp.count; i++) l.set([turn(lp.getX(i), lp.getZ(i)), 1, Math.min(1, Math.hypot(lp.getX(i), lp.getZ(i)) / (far * .8))], i * 3); lining.geometry.setAttribute('aDrop', new THREE.BufferAttribute(l, 3));
    }
    this.map = new THREE.DataTexture(this.data, COLS, ROWS, THREE.RGBAFormat, THREE.HalfFloatType); this.map.wrapS = THREE.RepeatWrapping; this.map.magFilter = this.map.minFilter = THREE.LinearFilter; this.map.needsUpdate = true;
    this.net = new THREE.DataTexture(this.sheet, COLS, ROWS, THREE.RGBAFormat, THREE.HalfFloatType); this.net.needsUpdate = true;
    this.uniforms = { uSheet: { value: this.net }, uSheetAt: { value: new THREE.Vector4() }, uSheetK: { value: 0 }, uArmA: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uArmB: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uArmC: { value: new THREE.Vector4(0, 0, 0, 0) }, uArmThin: { value: V(1, 1, 1) }, uArmAt: { value: V() }, uDrop: { value: this.map }, uDropK: { value: V(0, 2 * Math.PI * radius * 2 / COLS, (top - low) * .2) } };
  }
  /** How high the cloth lies over a spot on her lap, or nothing if there is no cloth there. */
  top(x: number, z: number): number | null {
    let best = -1; const p = this.p; if (!p.length) return null;
    for (let r = 0; r < ROWS - 1; r++) for (let q = 0; q < COLS; q++) {
      const a = p[r * COLS + q], b = p[r * COLS + (q + 1) % COLS], c = p[(r + 1) * COLS + q], d = p[(r + 1) * COLS + (q + 1) % COLS];
      if (Math.min(a.x, b.x, c.x, d.x) > x + .06 || Math.max(a.x, b.x, c.x, d.x) < x - .06 || Math.min(a.z, b.z, c.z, d.z) > z + .06 || Math.max(a.z, b.z, c.z, d.z) < z - .06) continue;
      for (let u = 0; u <= 1; u += .125) for (let v = 0; v <= 1; v += .125) { const m = (k: 'x' | 'y' | 'z') => lerp(lerp(a[k], b[k], u), lerp(c[k], d[k], u), v); if ((m('x') - x) ** 2 + (m('z') - z) ** 2 < .0025) best = Math.max(best, m('y')); }
    }
    return best < 0 ? null : best;
  }
  /** `ease` fades the simulation out where a potion has given the cloth a shape of its own. */
  update(dt: number, c: Carry, balls: Ball[], floor: number, ease: number, calm: boolean) {
    const k = DRAPES[this.name], on = this.mesh.visible && ease > .01; this.uniforms.uDropK.value.x = on ? ease * c.size : 0; if (!on) { this.p.length = 0; return; }
    const T = this.nodes.map((i, n) => this.mesh.getVertexPosition(i, this.T[n] ??= V()).sub(c.at).applyQuaternion(c.qi).divideScalar(c.size).divide(c.squash)), fresh = c.jumped || !this.p.length;
    T.forEach((t, i) => (this.skin[i] ??= V()).copy(t));
    if (this.lap > .01 && !k.open) for (let r = k.pinned; r < ROWS; r++) { const a = this.skin[r * COLS + LAP[0]], b = this.skin[r * COLS + LAP[1]]; for (let q = LAP[0] + 1; q < LAP[1]; q++) { const f = (q - LAP[0]) / (LAP[1] - LAP[0]), t = T[r * COLS + q]; v0.lerpVectors(a, b, f).addScaledVector(OUT, lerp(.10, -.06, this.crossed) * a.distanceTo(b) * Math.sin(f * Math.PI));      // between crossed knees it sags
      if (this.name === 'skirt_long') { t.lerp(v0, this.lap); continue; } v0.sub(t); const sunk = v0.dot(OUT); if (sunk > 0) t.addScaledVector(OUT, sunk * this.lap); } }
    // Knees that have outgrown the skirt pull it out with them, so it still lies over them instead of being run through.
    if (this.crossed > .01 && this.name === 'skirt_long') for (const s of [1, -1]) { let knee = 0, hem = 1e-3; for (const b of balls) if (b.lap) knee = Math.max(knee, b.c.x * s + b.r); for (const t of T) hem = Math.max(hem, t.x * s); const far = Math.min(knee / hem, 2.6) - 1, more = (far + .05) * THREE.MathUtils.smoothstep(far, .04, .14) * this.crossed; if (more > 0) for (let i = k.pinned * COLS; i < T.length; i++) if (T[i].x * s > 0) T[i].x *= 1 + more * THREE.MathUtils.smoothstep(T[i].x * s, .04, hem * .55); }
    if (this.lap > .01 && this.name === 'skirt_long') for (let r = k.pinned; r < ROWS; r++) for (let q = this.crossed > .01 ? 0 : LAP[0] - 2; q <= (this.crossed > .01 ? COLS - 1 : LAP[1] + 2); q++) { const t = T[r * COLS + (q + COLS) % COLS]; for (const b of balls) { if (!b.lap) continue; const d = t.distanceTo(b.c); if (d < b.r && d > 1e-6) t.addScaledVector(v0.copy(t).sub(b.c), (b.r / d - 1) * this.lap); } }      // what still sinks into a thigh is lifted onto it
    if (this.aside > .01 && this.name === 'skirt_long') for (let q = 0; q < COLS; q++) { const turn = (q + .5) / COLS * 2 * Math.PI - Math.PI, w = THREE.MathUtils.smoothstep(Math.sin(turn), -.15, .55) * this.aside; if (w <= 0) continue;
      for (let r = k.pinned; r < ROWS; r++) { const f = (r - k.pinned + 1) / (ROWS - k.pinned), t = T[r * COLS + q], g = w * f * f; t.x += .17 * g; t.y = lerp(t.y, floor + .006, g); let up = 0; for (const b of balls) { if (!b.leg) continue; const d2 = (t.x - b.c.x) ** 2 + (t.z - b.c.z) ** 2, R = b.r + .012; if (d2 < R * R) up = Math.max(up, b.c.y + Math.sqrt(R * R - d2)); } if (up > t.y) t.y = lerp(t.y, up, Math.min(1, w * 1.5)); } }
    // Seated or kneeling, a hem longer than the room beneath it does not go through the boards: the rest of it lies out over them, away from her, in shallow folds.
    if (!k.open) for (let q = 0; q < COLS; q++) { let laid = 0; for (let r = k.pinned; r < ROWS; r++) { const i = r * COLS + q, t = T[i], u = T[i - COLS]; if (!laid && t.y >= floor + .006) continue;
      const seg = v0.copy(this.skin[i]).distanceTo(this.skin[i - COLS]), turn = (q + .5) / COLS * 2 * Math.PI - Math.PI, drop = Math.max(0, u.y - floor - .006), run = Math.sqrt(Math.max(0, seg * seg - drop * drop)) * .62; laid += run; t.set(u.x + Math.sin(turn) * run, floor + .006 + Math.min(.022, laid * .16) * (1 + Math.sin(q * 2.4 + r)) * .5, u.z + Math.cos(turn) * run); } }
    if (fresh) { this.p = T.map((t) => t.clone()); this.o = T.map((t) => t.clone()); } else this.p.forEach((p, i) => { c.over_(p); c.over_(this.o[i]); });
    const { p, o } = this, id = (r: number, q: number) => r * COLS + (q + COLS) % COLS, links: [number, number, number][] = [];
    for (let r = k.pinned; r < ROWS; r++) for (let q = 0; q < COLS; q++) { links.push([id(r - 1, q), id(r, q), 0]); if (!k.open || q < COLS - 1) links.push([id(r, q), id(r, q + 1), 0]); } for (const l of links) l[2] = T[l[0]].distanceTo(T[l[1]]);
    const near = balls.map((b) => T.map((t) => Math.min(b.r, t.distanceTo(b.c) * .985))), steps = fresh ? 0 : Math.min(8, Math.ceil(dt / STEP)), h = steps ? Math.min(dt / steps, STEP) * c.pace : 0, v = V();
    for (let s = 0; s < steps; s++) {
      for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) {
        const i = id(r, q); if (r < k.pinned) { p[i].copy(T[i]); o[i].copy(T[i]); continue; }
        const f = (r - k.pinned + 1) / (ROWS - k.pinned), w = lerp(k.stiff[0], k.stiff[1], f) * (calm ? 1.6 : 1), a = w * w * lerp(1, k.limp, c.over) * h * h;
        v.copy(p[i]).sub(o[i]).multiplyScalar(Math.exp(-(calm ? 2 : .62) * w * h)).clampLength(0, .10); o[i].copy(p[i]); p[i].add(v).addScaledVector(T[i], a).addScaledVector(o[i], -a).addScaledVector(c.pull, h * h);
      }
      for (let it = 0; it < 2; it++) for (const [a, b, L] of links) { v.copy(p[b]).sub(p[a]); const d = v.length(), e = d - L, g = e > 0 ? .9 : .12; if (d < 1e-7) continue; v.multiplyScalar(g * e / d); if (a < k.pinned * COLS) p[b].sub(v); else { p[a].addScaledVector(v, .5); p[b].addScaledVector(v, -.5); } }
      for (let i = k.pinned * COLS; i < p.length; i++) {
        balls.forEach((b, q) => { const d = p[i].distanceTo(b.c), r = near[q][i]; if (d < r && d > 1e-6) p[i].sub(b.c).multiplyScalar(r / d).add(b.c); });
        const f = (Math.floor(i / COLS) - k.pinned + 1) / (ROWS - k.pinned), most = f * lerp(k.stray, k.strayOver, c.over); v.copy(p[i]).sub(T[i]); if (v.length() > most) p[i].copy(T[i]).add(v.setLength(most)); if (p[i].y < floor) p[i].y = Math.min(floor, T[i].y);
      }
    }
    const H = THREE.DataUtils.toHalfFloat; for (let i = 0; i < p.length; i++) { v.copy(p[i]).sub(this.skin[i]).multiply(c.squash).applyQuaternion(c.q); this.data[i * 4] = H(v.x); this.data[i * 4 + 1] = H(v.y); this.data[i * 4 + 2] = H(v.z); } this.map.needsUpdate = true;
    const flat = k.open || this.name !== 'skirt_long' ? 0 : this.lap * ease; this.uniforms.uSheetK.value = flat; if (flat > 0) { this.uniforms.uSheetAt.value.set(c.at.x, c.at.y, c.at.z, c.size); for (let i = 0; i < p.length; i++) { v.copy(p[i]).multiply(c.squash).applyQuaternion(c.q); this.sheet[i * 4] = H(v.x); this.sheet[i * 4 + 1] = H(v.y); this.sheet[i * 4 + 2] = H(v.z); } this.net.needsUpdate = true; }
  }
}

/** Slow wobble of a round or padded middle, as a weight on a damped spring. */
class Jelly {
  /** Lean, then squash. */ readonly at = new THREE.Vector4(); private v = new THREE.Vector4(); private last = V(); private lastV = V(); private lastSize = 0;
  update(dt: number, c: Carry, hips: THREE.Vector3, soft: number, calm: boolean) {
    const world = hips.clone().applyQuaternion(c.q).addScaledVector(c.at, 1 / c.size); if (c.jumped || dt <= 0 || soft < .01) { if (soft < .01 || c.jumped) { this.at.set(0, 0, 0, 0); this.v.set(0, 0, 0, 0); } this.last.copy(world); this.lastV.set(0, 0, 0); this.lastSize = c.size; return; }
    const vel = world.clone().sub(this.last).divideScalar(dt).clampLength(0, 3), acc = vel.clone().sub(this.lastV).divideScalar(dt).clampLength(0, 30).applyQuaternion(c.qi), grow = clamp(Math.log(c.size / this.lastSize) / dt, -2, 2); this.last.copy(world); this.lastV.copy(vel); this.lastSize = c.size;
    const w = 11 / Math.sqrt(1 + soft * .5) * c.pace, amp = calm ? .25 : 1, n = Math.min(8, Math.ceil(dt / STEP)), h = Math.min(dt / n, STEP);
    for (let i = 0; i < n; i++) for (const k of ['x', 'y', 'z', 'w'] as const) { const push = k === 'w' ? -acc.y * .9 - grow * 14 : -acc[k] * .8; this.v[k] += (push * amp - w * w * this.at[k] - .30 * w * this.v[k]) * h; this.at[k] = clamp(this.at[k] + this.v[k] * h, k === 'w' ? -.16 : -.09, k === 'w' ? .16 : .09); }
  }
}

/** All the soft parts of one figure. */
export class Soft {
  readonly carry = new Carry(); readonly jelly = new Jelly(); readonly balls: Ball[] = [];
  private hair: Strand[]; private tail: Strand; private drapes: Drape[]; private floor = 0;
  constructor(private tessa: Tessa) {
    const by = tessa.rig.by, chain = (n: string, k: number) => Array.from({ length: k }, (_, i) => by[n + (i + 1)]);
    this.hair = ['hairB', 'hairL', 'hairR'].map((n) => new Strand(chain(n, 4), 2, [13, 5], .06)); this.tail = new Strand(chain('tail', 6), 2, [12, 6], .5);
    this.drapes = Object.entries(DRAPES).map(([n, d]) => new Drape(n, tessa.meshes[n], d.lining ? tessa.meshes[d.lining] : undefined));
    for (const d of this.drapes) for (const n of [d.name, DRAPES[d.name].lining]) if (n) Object.assign(tessa.drop[n], d.uniforms); { const { uArmA, uArmB, uArmC, uArmThin, uArmAt } = this.drapes[0].uniforms; Object.assign(tessa.arms, { uArmA, uArmB, uArmC, uArmThin, uArmAt, uArmHair: { value: 1 } }); }
  }
  /** Balls that stand in for her body, in her own frame: for hair and cloth to rest on, and for the room to bump into. */
  private body(scaleBall: number, middle: number) {
    const { rig, low } = this.tessa, by = rig.by, B = this.balls; B.length = 0;
    const add = (n: string, x: number, y: number, z: number, r: number) => { const j = by[n]; B.push({ c: rig.point(j, V(x, y, z)), r: r * j.U * j.girth }); };
    add('head', 0, .10, -.005, .098); add('upperChest', 0, .02, -.005, .120); add('chest', 0, .02, 0, .118); add('hips', 0, .01, -.005, .130);
    for (const S of ['L', 'R'] as const) {
      for (const [a, b, r0, r1] of [['thigh', 'shin', .078, .056], ['shin', 'foot', .054, .042], ['upperArm', 'forearm', .042, .036], ['forearm', 'hand', .034, .028]] as const) { const A = by[a + S], E = by[b + S]; for (const t of a === 'thigh' ? low > 0 ? (this.crossed > .01 && A.length > 1.3 ? [.08, .18, .28, .38, .48, .58, .68, .78, .88, .96] : [.12, .3, .5, .7, .88]) : [.12, .5, .88] : [.3, .75]) B.push({ c: A.P.clone().lerp(E.P, t), r: (lerp(r0, r1, t) + (a === 'thigh' ? (this.tessa.meshes.skirt_long.visible ? .034 : .020) * low : 0)) * A.U * A.girth, lap: a === 'thigh' }); }      // folded, her thighs carry the skirt
      if (this.crossed > .01) { const A = by['shin' + S], E = by['foot' + S]; for (const t of [0, .2, .4, .6, .8]) B.push({ c: A.P.clone().lerp(E.P, t), r: lerp(.090, .085, t) * this.crossed * A.U * A.girth, lap: true }); for (const z of [-.02, .04, .10, .16, .21]) { add('foot' + S, 0, -.035, z, .100 * this.crossed); const b = B[B.length - 1]; b.lap = true; b.r = Math.min(b.r, .15 * E.U);  } }
      if (this.aside > .01) for (const [a, b, r0, r1] of [['thigh', 'shin', .078, .058], ['shin', 'foot', .058, .046]] as const) for (let t = 0; t <= 1; t += .125) { const A = by[a + S]; B.push({ c: A.P.clone().lerp(by[b + S].P, t), r: lerp(r0, r1, t) * A.U * A.girth, leg: true }); }
      add('foot' + S, 0, -.03, .06, .045); const h = by['hand' + S]; B.push({ c: rig.point(h, h.dir.clone().multiplyScalar(.07)), r: .05 * h.U });
    }
    if (scaleBall > .1) B.push({ c: V(rig.hipShift.x, by.hips.P.y + middle - by.hips.rest.y, 0), r: scaleBall });
  }
  /** Before the bones are written: hair, tail and wobble. */
  strands(dt: number, root: THREE.Matrix4, size: number, lift: number, ball: { wide: number; middle: number; blend: number }, soft: number, calm: boolean) {
    this.carry.begin(root, size); { const e = root.elements, thin = Math.min(size, Math.hypot(e[8], e[9], e[10])), m = this.tessa.meshes, u = this.tessa.body.uniforms, press = thin * (.008 + .012 * u.uBuild.value.x + .03 * u.uBallA.value.x); this.tessa.under.bra.value = m.turtleneck.visible ? 0 : press; { const { by: J } = this.tessa.rig, odd = Math.abs(J.thighL.U / J.thighR.U - 1); this.tessa.under.skirt.value = thin * .05 * THREE.MathUtils.smoothstep(odd, .02, .3); } this.tessa.under.shorts.value = m.skirt.visible || m.skirt_long.visible || m.trousers.visible ? -.025 * thin * this.tessa.low : m.turtleneck.visible ? 0 : press;      // folded at the hips, a skirt or trousers lie tight on them
      this.tessa.under.tights.value = this.tessa.under.skin_legs.value = -.07 * thin * this.crossed * Math.max(1, this.tessa.rig.by.thighL.U, this.tessa.rig.by.thighR.U);
      for (const n of ['skirt_lining', 'skirt_long_lining']) (m[n].material as THREE.Material).visible = this.tessa.low < .4 && (n === 'skirt_lining' || this.tessa.cloth.skirt.tear.value < .03);      // folded, it would only tangle with the skirt; and a slit in a long one should show her legs, not this cap
      const { by } = this.tessa.rig, up = Math.max(by.forearmL.P.y - by.upperArmL.P.y, by.forearmR.P.y - by.upperArmR.P.y); this.tessa.nearer.value = (.024 + .06 * THREE.MathUtils.smoothstep(up, 0, .16)) * thin; } this.floor = -lift; const { rig } = this.tessa; this.body(ball.blend * ball.wide, ball.middle);
    const over = this.balls.slice(0, 4), wide = this.balls[this.balls.length - 1].r;
    if (wide > .3 && this.balls.length) for (const S of ['L', 'R'] as const) { const A = rig.by['upperArm' + S], F = rig.by['forearm' + S]; for (const t of [0, .2, .4, .6, .8]) over.push({ c: A.P.clone().lerp(F.P, t), r: lerp(.105, .062, t) * A.U * A.girth, hard: true }); }      // on the ball her arms stand straight out, and her locks lie over them
    for (const s of this.hair) s.update(rig, dt, this.carry, over, this.carry.over > .1 ? -99 : this.floor, calm); if (this.tessa.meshes.cat_tail.visible) this.tail.update(rig, dt, this.carry, [], this.carry.over > .1 ? -99 : this.floor, calm);
    this.jelly.update(dt, this.carry, rig.by.hips.P, soft, calm);
  }
  /** After the bones are written: capelet and skirts. */
  /** Where a hand would come to rest on the long skirt. */
  lapAt(x: number, z: number) { return this.drapes.find((d) => d.name === 'skirt_long')!.top(x, z); }
  cloth(dt: number, ease: number, calm: boolean, lap = 0) { this.sleeves(ease); for (const d of this.drapes) { d.lap = lap; d.crossed = this.crossed; d.aside = this.aside; } const legs = this.balls.filter((b) => b.r < .5); for (const d of this.drapes) d.update(dt, this.carry, legs, this.floor, d.name === 'capelet' ? ease : lerp(ease, Math.max(ease, THREE.MathUtils.smoothstep(ease, .08, .5)), lap), calm); }      // sitting, a skirt stays cloth until she is nearly a ball
  /** 0 with a forearm hanging or level, 1 with it raised in front of her. */
  private lifted(S: 'L' | 'R') { const { by } = this.tessa.rig, F = by['forearm' + S].P, H = by['hand' + S].P; return THREE.MathUtils.smoothstep((H.y - F.y) / Math.max(1e-4, H.distanceTo(F)), .15, .6); }
  /** Tells the capelet where her arms are, so it always lies over them and a raised forearm comes out from under its edge. */
  private sleeves(ease: number) {
    const big = this.tessa.body.uniforms.uBuild.value.x; this.tessa.arms.uArmHair.value = Math.max(this.tessa.meshes.capelet.visible ? 1 : 0, big);      // hair also has to clear strong shoulders
    const { by } = this.tessa.rig, c = this.carry, u = this.drapes[0].uniforms, out = (p: THREE.Vector3) => p.multiplyScalar(c.size).applyQuaternion(c.q).add(c.at);
    const mid = out(by.upperChest.P.clone().add(V(0, -.05, 0))); u.uArmC.value.set(mid.x, mid.y, mid.z, ease > .01 ? c.size : 0); u.uArmThin.value.set(1 / c.squash.x, 1 / c.squash.y, 1 / c.squash.z); u.uArmAt.value.copy(c.at);
    (['L', 'R'] as const).forEach((S, i) => { const A = by['upperArm' + S], F = by['forearm' + S], H = by['hand' + S], put = (k: number, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number) => { const p = out(a), q = out(b), s = c.size * A.U * Math.min(A.girth, 2) * Math.min(1, ease * 2) * (1 - THREE.MathUtils.smoothstep(F.P.y - A.P.y, 0, .16 * A.U)); (u.uArmA.value as THREE.Vector4[])[k].set(p.x, p.y, p.z, ra * s); (u.uArmB.value as THREE.Vector4[])[k].set(q.x, q.y, q.z, rb * s); };
      put(i * 2, A.P.clone().lerp(F.P, .06), F.P.clone().lerp(A.P, -.08 * this.lifted(S)), .058 + .030 * big, .056 + .012 * big); const up = this.lifted(S); const r = 1 - 2 * up, behind = Math.max(0, -r); put(i * 2 + 1, F.P.clone().lerp(H.P, .25 * behind), F.P.clone().lerp(H.P, lerp(.42, 1.12, behind)), (.056 + .014 * big) * r, (.046 + .010 * big) * r); this.tessa.raised.value.setComponent(i, (.17 + .10 * Math.min(2, by.forearmL.girth - 1)) * c.size * F.U * up * (1 - THREE.MathUtils.smoothstep(ease, 0, .3))); });
  }
  /** How far she is into sitting cross-legged. */ crossed = 0; /** The same for sitting with her feet to one side. */ aside = 0;
  /** The same balls in the world, for debris to bump into. */
  world(): Ball[] { const c = this.carry; return this.balls.map((b) => ({ c: b.c.clone().multiplyScalar(c.size).applyQuaternion(c.q).add(c.at), r: b.r * c.size })); }
}
