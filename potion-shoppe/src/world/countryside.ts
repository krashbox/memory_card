import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../sim/simulation';

const GROUND = -.24, { damp } = THREE.MathUtils;
type Mat = THREE.Matrix4;
const at = (x: number, y: number, z: number, turn = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(sx, sy, sz));

/** One flat-toned material for everything outdoors: three steps of light, and a little haze with distance. */
const storybook = () => new THREE.ShaderMaterial({
  uniforms: { uFar: { value: 1 } },
  vertexShader: 'attribute vec3 color; varying vec3 vC, vN; varying float vD; void main(){ vC = color; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); vD = length(w.xz); gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `uniform float uFar; varying vec3 vC, vN; varying float vD; void main(){ float l = dot(normalize(vN), normalize(vec3(.42, .78, .46))), e = max(fwidth(l), .008);
    vec3 c = vC * mix(vec3(.66, .66, .80), vec3(1.), smoothstep(-.02 - e, -.02 + e, l)); c = mix(c, c * 1.16 + vec3(.03, .025, 0.), smoothstep(.70 - e, .70 + e, l)); c = mix(c, vec3(.44, .66, .74), .60 * smoothstep(45., 190., vD / uFar)); gl_FragColor = vec4(c, 1.);
#include <colorspace_fragment>
 }`,
});
/** Collects tinted shapes into one mesh. */
class Pile {
  private list: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, color: string, m?: Mat, flat = false) {
    let q = g.index ? g.toNonIndexed() : g.clone(); if (m) q.applyMatrix4(m); if (flat) q.computeVertexNormals(); for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
    const c = new THREE.Color(color), n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.list.push(q); return this;
  }
  build() { return mergeGeometries(this.list); }
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const gable = (w: number, h: number, d: number) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2); };
/** A lumpy ball of leaves with smooth shading. */
function clump(r: number, seed: number) { const g = new THREE.IcosahedronGeometry(r, 2), p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + .10 * Math.sin(v.x / r * 5 + seed) * Math.sin(v.y / r * 6 + seed * 2) * Math.sin(v.z / r * 5 + seed * 3); v.multiplyScalar(k); p.setXYZ(i, v.x, v.y, v.z); } g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([...Array(p.count).keys()].flatMap((i) => { v.fromBufferAttribute(p, i).normalize(); return [v.x, v.y, v.z]; })), 3)); return g; }

/** The world beyond the shop: garden, trees, a village, hills and clouds. It gives her something to be bigger than. */
export class Countryside {
  readonly group = new THREE.Group();
  /** Tall things that step aside when the camera is behind them. */
  private tall: { g: THREE.Mesh; k: number }[] = []; private hills: { g: THREE.Mesh; x: number; z: number }[] = []; private far = new THREE.Group(); private clouds = new THREE.Group(); private mat = storybook(); private farMat = storybook();

  constructor(apron: number) {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(190, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float h; void main(){ vec3 c = mix(vec3(1.,.88,.70), vec3(.72,.84,.93), smoothstep(-.01,.16,h)); c = mix(c, vec3(.44,.67,.91), smoothstep(.12,.62,h)); gl_FragColor = vec4(c,1.); }' })); sky.renderOrder = -2;
    const grass = new THREE.Mesh(new THREE.CircleGeometry(185, 64).rotateX(-Math.PI / 2).translate(0, GROUND, 0), new THREE.ShaderMaterial({ vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 p; float h(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1.,0.)), f.x), mix(h(i+vec2(0.,1.)), h(i+vec2(1.,1.)), f.x), f.y); }
        void main(){ float d = length(p), a = n(p * .10) * .65 + n(p * .31) * .35, e = fwidth(a) + .004; vec3 c = vec3(.255, .420, .105); c = mix(c, vec3(.300, .478, .130), smoothstep(.44 - e, .44 + e, a)); c = mix(c, vec3(.372, .540, .165), smoothstep(.61 - e, .61 + e, a));
          vec2 t = p * 1.7, i = floor(t), f = fract(t) - .5 - (vec2(h(i), h(i + 7.)) - .5) * .5; float tuft = step(.80, h(i + 3.)) * step(abs(f.x + f.y * .5 * sign(h(i) - .5)), .030) * step(abs(f.y), .16) * smoothstep(34., 16., d); c = mix(c, vec3(.20, .36, .09), tuft);
          float flower = step(.965, h(i + 11.)) * step(length(f), .055) * smoothstep(30., 14., d); c = mix(c, h(i) > .5 ? vec3(.95, .90, .82) : vec3(.93, .62, .20), flower); c = mix(c, vec3(.40, .56, .42), .45 * smoothstep(40., 180., d)); gl_FragColor = vec4(c, 1.);
#include <colorspace_fragment>
 }` })); grass.renderOrder = -1;
    this.far.add(sky, grass, this.clouds); this.group.add(this.far); this.ridge(); this.sky(); this.grove(); this.village(); this.yard(apron);
  }
  private stand(g: THREE.BufferGeometry, x: number, z: number, turn = 0, size = 1) { const m = new THREE.Mesh(g, this.mat); m.position.set(x, GROUND, z); m.rotation.y = turn; m.scale.setScalar(size); m.userData.size = size; this.tall.push({ g: m, k: 1 }); this.group.add(m); }

  /** Three rings of hills, paler as they go, cut into sectors so the ones behind the camera can be left out. */
  private ridge() {
    const wave = (a: number, s: number) => .5 + .22 * Math.sin(a * 3 + s) + .17 * Math.sin(a * 7 + s * 2.3) + .11 * Math.sin(a * 13 + s * 4.1), N = 12;
    for (const [R, low, tall, tones] of [[82, 1.5, 9, ['#7fa24c', '#8fb257', '#a3b95d']], [116, 5, 19, ['#7b9a5c', '#86a566', '#74935c']], [152, 10, 34, ['#6f9a86', '#7aa58c', '#668f80']]] as const) for (let s = 0; s < N; s++) {
      const pos: number[] = [], col: number[] = [], steps = 14, prof = [[-22, 0], [-12, .42], [-5, .84], [0, 1], [7, .80], [16, 0]], P = (i: number, j: number) => { const a = (s + i / steps) / N * Math.PI * 2, h = low + tall * wave(a, R), r = R + prof[j][0] * (1 + .2 * Math.sin(a * 9)); return [Math.cos(a) * r, GROUND - .3 + h * prof[j][1], Math.sin(a) * r]; };
      for (let i = 0; i < steps; i++) for (let j = 0; j < prof.length - 1; j++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1), q = new THREE.Color(tones[Math.floor(Math.abs(Math.sin((s * steps + i >> 2) * 7.7 + j * 3.1 + R)) * 2.99)]); for (const v of [a, b, c, a, c, d]) { pos.push(...v); col.push(q.r, q.g, q.b); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); { const n = g.attributes.normal, p = g.attributes.position; for (let i = 0; i < n.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), y = .55 + .40 * p.getY(i) / (low + tall), k = Math.sqrt(1 - Math.min(.98, y) ** 2); n.setXYZ(i, -Math.cos(a) * k, y, -Math.sin(a) * k); } }
      const m = new THREE.Mesh(g, this.farMat); m.material.side = THREE.DoubleSide; const mid = (s + .5) / N * Math.PI * 2; this.hills.push({ g: m, x: Math.cos(mid), z: Math.sin(mid) }); this.far.add(m);
    }
  }
  private sky() {
    const r = rng(31), m = new THREE.ShaderMaterial({ vertexShader: 'varying vec3 n; void main(){ n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec3 n; void main(){ float l = normalize(n).y + n.x * .25, e = fwidth(l); gl_FragColor = vec4(mix(vec3(.84,.86,.95), vec3(1.,.985,.96), smoothstep(-.18 - e, -.18 + e, l)), 1.); }' });
    for (let i = 0; i < 13; i++) { const p = new Pile(), n = 4 + Math.floor(r() * 4); for (let k = 0; k < n; k++) { const u = (k - (n - 1) / 2) / n; p.add(clump(3.1 + r() * 2.6 - Math.abs(u) * 3.2, i * 3 + k), '#ffffff', at(u * 22, r() * 1.4 - Math.abs(u) * 1.2, r() * 3, 0, 1, .78, 1)); } const c = new THREE.Mesh(p.build(), m), a = i / 13 * 6.283 + r() * .3, d = 128 + r() * 34; c.position.set(Math.cos(a) * d, 34 + r() * 44, Math.sin(a) * d); c.rotation.y = -a + Math.PI / 2; c.scale.setScalar(.75 + r() * .7); this.clouds.add(c); }
  }
  private grove() {
    const r = rng(77), kinds: THREE.BufferGeometry[] = [];
    for (let v = 0; v < 4; v++) { const p = new Pile(), tone = [['#5a8742', '#699a48'], ['#6b9446', '#7fa850'], ['#4f7d46', '#5f8f4e'], ['#87a04a', '#9cb257']][v]; p.add(new THREE.CylinderGeometry(.13, .24, 2.4, 9).translate(0, 1.2, 0), '#76503a'); for (const s of [-1, 1]) p.add(new THREE.CylinderGeometry(.05, .09, 1.1, 6).translate(0, .55, 0).rotateZ(s * .7), '#76503a', at(0, 1.7, 0)); const n = 6; for (let k = 0; k < n; k++) { const a = k / n * 6.28 + v, q = k === n - 1 ? 0 : .95; p.add(clump(k === n - 1 ? 1.35 : 1.02 + .25 * r(), v * 7 + k), tone[k % 2], at(Math.cos(a) * q, (k === n - 1 ? 4.35 : 3.05 + .45 * r()), Math.sin(a) * q, 0, 1, .92, 1)); } kinds.push(p.build()); }
    { const p = new Pile(); p.add(new THREE.CylinderGeometry(.12, .2, 1.2, 8).translate(0, .6, 0), '#6d4a36'); for (let k = 0; k < 4; k++) p.add(new THREE.ConeGeometry(1.45 - k * .30, 1.9, 11).translate(0, 1.7 + k * 1.0, 0), k % 2 ? '#48745a' : '#3f6a52'); kinds.push(p.build()); }
    { const p = new Pile(); p.add(new THREE.CylinderGeometry(.10, .16, 1, 8).translate(0, .5, 0), '#76503a').add(clump(1, 5), '#5f8a48', at(0, 3.6, 0, 0, .78, 3.0, .78)); kinds.push(p.build()); }
    for (let i = 0; i < 64; i++) { const a = i / 64 * 6.283 + r() * .10, d = 14.5 + r() * r() * 34, x = Math.cos(a) * d * 1.12, z = Math.sin(a) * d - 1; if (Math.abs(x) < 3 && z > 0) continue; if (Math.abs(x) < 9 && z < 0 && d < 17) continue; this.stand(kinds[Math.floor(r() * 8) % 6], x, z, r() * 6.28, .85 + r() * .55); }
  }
  private village() {
    const r = rng(12), walls = ['#f0dfc2', '#e8d0ae', '#efe6d6', '#dfc3a4'], roofs = ['#a8573e', '#8d4a3c', '#6c6488', '#b46a45'], kinds: THREE.BufferGeometry[] = [];
    for (let v = 0; v < 5; v++) {
      const p = new Pile(), w = 4.4 + v * .5, h = 2.7 + (v % 2) * 1.7, d = 6 + (v % 3), wall = walls[v % 4], roof = roofs[v % 4]; p.add(box(w, h, d), wall, at(0, h / 2, 0), true).add(gable(w + .9, 2.7, d + .8), roof, at(0, h, 0), true).add(gable(w - .1, 2.36, d + .92), wall, at(0, h, 0), true).add(box(.75, 2.4, .75), '#9a6a55', at(w * .24, h + 1.9, d * .2), true);
      for (const f of [-1, 1]) { p.add(box(.95, 1.95, .1), '#6b4030', at(f * .1, .98, f * (d / 2 + .02)), true); for (const s of [-1, 1]) for (let y = 0; y < (h > 3.5 ? 2 : 1); y++) p.add(box(.85, .95, .1), '#6f8ba3', at(s * w * .31, 1.55 + y * 1.75, f * (d / 2 + .02)), true).add(box(1.05, .12, .16), '#7a4b35', at(s * w * .31, 1.02 + y * 1.75, f * (d / 2 + .04)), true); p.add(box(w + .06, .18, .1), '#7a4b35', at(0, h - .1, f * (d / 2 + .02)), true); }
      for (const f of [-1, 1]) for (let i = -1; i < 2; i++) p.add(box(.1, .95, .85), '#6f8ba3', at(f * (w / 2 + .02), 1.55, i * d * .3), true); kinds.push(p.build());
    }
    const church = new Pile(); church.add(box(6.5, 5.5, 12), '#e9dfcd', at(0, 2.75, 0), true).add(gable(7.6, 4.2, 12.8), '#6c6488', at(0, 5.5, 0), true).add(box(4.2, 12, 4.2), '#efe6d6', at(0, 6, 7.6), true).add(new THREE.ConeGeometry(3.3, 8.5, 4).rotateY(Math.PI / 4), '#5e577c', at(0, 16.2, 7.6), true).add(new THREE.SphereGeometry(.3, 10, 8), '#e0a53a', at(0, 20.6, 7.6)).add(box(.09, 1.4, .09), '#e0a53a', at(0, 21.2, 7.6), true).add(box(1.3, .36, .07), '#e0a53a', at(.1, 21.7, 7.6), true);
    for (const f of [-1, 1]) { church.add(box(1, 1.9, 4.4), '#4c5f7a', at(f * 0, 8.6, 7.6), true).add(box(4.4, 1.9, 1), '#4c5f7a', at(0, 8.6, 7.6), true); for (let i = 0; i < 4; i++) church.add(box(.12, 2.3, .9), '#6f8ba3', at(f * 3.26, 3, -4 + i * 2.5), true); }
    this.stand(church.build(), -31, -50, .5);
    // Houses gather along a lane that curves behind the shop, with a few farms further round.
    for (let i = 0; i < 17; i++) { const a = -2.75 + i * .145 + r() * .05, d = 44 + 9 * Math.sin(i * 2.1) + r() * 5; this.stand(kinds[i % 5], Math.cos(a) * d, Math.sin(a) * d, -a + Math.PI / 2 + (r() - .5) * .7, .95 + r() * .2); }
    for (const [a, d] of [[.35, 52], [2.7, 55], [1.05, 62], [2.1, 58]]) this.stand(kinds[Math.floor(d) % 5], Math.cos(a) * d, Math.sin(a) * d, a);
  }
  /** Low things close to the shop. They never need to move out of the way. */
  private yard(apron: number) {
    const p = new Pile(), r = rng(9), G = GROUND, post = box(.09, .85, .05), rail = (x: number, z: number, l: number, turn: number) => { for (const y of [.30, .62]) p.add(box(l, .07, .04), '#eadbc0', at(x, G + y, z, turn), true); const n = Math.round(l / .27); for (let i = 0; i <= n; i++) { const u = (i / n - .5) * l; p.add(post, '#f3e8d3', at(x + Math.cos(turn) * u, G + .43, z - Math.sin(turn) * u + .04 * Math.cos(turn), turn), true); } };
    rail(-9.6, -10.5, 8.2, 0); rail(9.6, -10.5, 8.2, 0); rail(-13.7, -2.5, 16, Math.PI / 2); rail(13.7, -2.5, 16, Math.PI / 2); rail(-8, apron + 1.2, 11.4, 0); rail(8, apron + 1.2, 11.4, 0); rail(0, -10.5, 7.6, 0);
    for (let i = 0; i < 26; i++) p.add(new THREE.CylinderGeometry(.42, .46, .07, 9), ['#cdb692', '#bfa684', '#d8c4a2'][i % 3], at((r() - .5) * .8 + Math.sin(i * .35) * .9, G + .03, apron + .9 + i * 1.05, r() * 3, 1 + r() * .3));
    for (const s of [-1, 1]) for (let i = 0; i < 11; i++) { const x = s * (6.9 + r() * .7), z = -6.5 + i * 1.15; p.add(clump(.42 + r() * .16, i + s), i % 3 ? '#6a9448' : '#7ba552', at(x, G + .30, z, 0, 1.1, .85, 1.1)); for (let k = 0; k < 4; k++) p.add(new THREE.SphereGeometry(.075, 7, 5), ['#d8579a', '#f2c14a', '#8f6ad2', '#f4efe6'][(i + k) % 4], at(x + (r() - .5) * .8, G + .52 + r() * .22, z + (r() - .5) * .8)); }
    // A kitchen garden, a well, haystacks, a pond, and somebody's sheep.
    for (let k = 0; k < 4; k++) { p.add(box(5, .16, .62), '#7d5638', at(-10, G + .07, -8.8 + k * 1.15), true); for (let i = 0; i < 8; i++) p.add(clump(.19 + .06 * r(), i), k % 2 ? '#79a94e' : '#5d8f55', at(-12.1 + i * .6, G + .28, -8.8 + k * 1.15)); }
    p.add(new THREE.CylinderGeometry(.85, .92, .95, 14), '#a89c92', at(10.6, G + .47, -7.6)).add(new THREE.CylinderGeometry(.66, .66, .05, 14), '#2f4d63', at(10.6, G + .96, -7.6)).add(gable(2.2, .8, 1.7), '#8d4a3c', at(10.6, G + 2.25, -7.6), true); for (const s of [-1, 1]) p.add(box(.12, 1.5, .12), '#76503a', at(10.6 + s * .82, G + 1.55, -7.6), true);
    p.add(new THREE.CylinderGeometry(6.6, 6.6, .03, 40), '#7fb4d0', at(24, G + .02, -13, .4, 1.3, 1, .8)).add(new THREE.CylinderGeometry(7.1, 7.1, .02, 40), '#cdb98a', at(24, G + .01, -13, .4, 1.3, 1, .8));
    for (const [x, z] of [[-24, -14], [-27, -11.5], [-21.5, -18]]) p.add(new THREE.SphereGeometry(1.3, 14, 9, 0, 6.29, 0, 1.75), '#dcb556', at(x, G + .1, z, 0, 1, 1.5, 1));
    for (let i = 0; i < 13; i++) { const x = (i % 2 ? 1 : -1) * (17 + r() * 11), z = -22 - r() * 9, t = r() * 6.28, c = Math.cos(t), s = Math.sin(t); p.add(clump(.46, i), '#f4eee2', at(x, G + .66, z, t, 1.35, .95, .95)).add(new THREE.SphereGeometry(.2, 9, 7), '#4a3d42', at(x + c * .66, G + .82, z - s * .66)); for (const [a, b] of [[.3, .18], [.3, -.18], [-.3, .18], [-.3, -.18]]) p.add(box(.09, .42, .09), '#4a3d42', at(x + a * c + b * s, G + .2, z - a * s + b * c), true); }
    this.group.add(new THREE.Mesh(p.build(), this.mat));
  }

  /** `toward` points from Tessa to the camera. Whatever stands on that side gets out of the way. */
  see(dt: number, toward: THREE.Vector3, calm: boolean) {
    for (const t of this.tall) { const near = t.g.position.x * toward.x + t.g.position.z * toward.z > 3; t.k = calm || dt === 0 ? +!near : damp(t.k, near ? 0 : 1, 9, dt); t.g.visible = t.k > .02; t.g.scale.setScalar(t.k * t.g.userData.size); }
    for (const h of this.hills) h.g.visible = h.x * toward.x + h.z * toward.z < .45; if (!calm) this.clouds.rotation.y += dt * .0022;
  }
  /** Pushes the horizon back so that however tall she grows, there is ground and sky around her. */
  widen(size: number) { const k = Math.max(1, size / 14); if (this.far.scale.x !== k) { this.far.scale.setScalar(k); this.far.position.y = (k - 1) * -GROUND; this.haze(); } }
  /** A bigger shop pushes the whole garden outwards; a smaller one only settles into the grass. */
  setRoom(k: number) { this.group.position.y = k < 1 ? -GROUND * (1 - k) : 0; this.group.scale.setScalar(Math.max(1, k)); this.haze(); }
  private haze() { const g = this.group.scale.x; this.mat.uniforms.uFar.value = g; this.farMat.uniforms.uFar.value = g * this.far.scale.x; }
}
