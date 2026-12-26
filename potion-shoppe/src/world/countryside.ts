import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../sim/simulation';
import { softEdges } from '../character/toon';
import { CELL, SHEET_ROWS, cloudSheet, leafSheet, shadeSheet } from './foliage';

const GROUND = -.24, { damp } = THREE.MathUtils, V3 = THREE.Vector3;
type Mat = THREE.Matrix4;
const at = (x: number, y: number, z: number, turn = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), turn), new V3(sx, sy, sz));

/** The river comes down from the hills, opens into a pool beside the shop and runs on. All in garden metres. */
const riverX = (z: number) => 33 + 7 * Math.sin(z * .055 + .6) + 2.4 * Math.sin(z * .13), riverW = (z: number) => 2.3 + .5 * Math.sin(z * .19) + 5.2 * Math.exp(-(((z + 12) / 8) ** 2));
const wet = (x: number, z: number, room: number) => Math.abs(x - riverX(z)) < riverW(z) + room;
const RIVER = 'float river(vec2 p){ float z = p.y, cx = 33. + 7. * sin(z * .055 + .6) + 2.4 * sin(z * .13), w = 2.3 + .5 * sin(z * .19) + 5.2 * exp(-((z + 12.) / 8.) * ((z + 12.) / 8.)), k = .385 * cos(z * .055 + .6) + .312 * cos(z * .13); return (w - abs(p.x - cx)) / sqrt(1. + k * k); }';
const NOISE = 'float h(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1.,0.)), f.x), mix(h(i+vec2(0.,1.)), h(i+vec2(1.,1.)), f.x), f.y); }';
const HAZE = 'vec3 haze(vec3 c, float d){ return mix(c, vec3(.50, .69, .82), .62 * smoothstep(38., 180., d)); }';

/** Everything that stands outdoors. Solid shapes take three steps of light; leaves are cards that always face the camera and are lit as part of a round crown. */
const storybook = (atlas: THREE.Texture, time: THREE.IUniform) => softEdges(new THREE.ShaderMaterial({
  uniforms: { uFar: { value: 1 }, uAtlas: { value: atlas }, uTime: time, uTiny: { value: 1 } },
  vertexShader: `attribute vec3 color; attribute vec4 aCard; uniform float uTime, uTiny; varying vec3 vC, vN; varying vec2 vT; varying float vD, vB;
    void main(){ vC = color; vT = aCard.zw; vB = aCard.x; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); vD = length(w.xz); vec4 v = viewMatrix * w; float k = length(modelMatrix[0].xyz) * uTiny;
      if (aCard.z >= 0.) { float s = sin(uTime * 1.1 + position.x * 1.7 + position.z * 1.3 + position.y * .8) * .06; v.xy += mat2(cos(s), sin(s), -sin(s), cos(s)) * aCard.xy * k; v.z += .25 * length(aCard.xy) * k; } gl_Position = projectionMatrix * v; }`,
  fragmentShader: `uniform float uFar; uniform sampler2D uAtlas; varying vec3 vC, vN; varying vec2 vT; varying float vD, vB; ${NOISE} ${HAZE}
    void main(){ float l = dot(normalize(vN), normalize(vec3(.42, .78, .46))), a = 1.; vec3 c = vC;
      if (vT.x >= 0.) { vec4 t = texture2D(uAtlas, vT); a = clamp((t.a - .45) / max(fwidth(t.a), .02) + .5, 0., 1.); if (a < .04) discard;
        if (vC.r > 1.5) c = t.rgb * t.rgb * vec3(1.05, 1.02, .98); else { l += (t.r - .5) * .80; float e = max(fwidth(l), .02) * .7; c *= .88 + .24 * t.g; c = mix(c * vec3(.42, .56, .66), c, smoothstep(.10 - e, .10 + e, l)); c = mix(c, c * vec3(1.42, 1.28, 1.02) + vec3(.030, .026, 0.), smoothstep(.60 - e, .60 + e, l)); } }
      else { float e = max(fwidth(l), .008); if (vT.x < -1.5) { vec2 q = vec2(vT.y * 13., vB * 2.6 + sin(vT.y * 6.283) * .3); float m = n(q) * .65 + n(q * vec2(2.3, 1.7) + 5.) * .35, w = fwidth(q.x), f = 1. - smoothstep(.35, 1.3, w); l += (m - .5) * .5 * f; c *= 1. - .30 * smoothstep(.60 - .04, .60 + .04 + w * .2, m) * f; c *= mix(1., .66, smoothstep(1.5, 2.6, vB)); }      // ridged bark, in shade under the leaves
        c *= mix(vec3(.62, .64, .80), vec3(1.), smoothstep(-.02 - e, -.02 + e, l)); c = mix(c, c * 1.16 + vec3(.03, .025, 0.), smoothstep(.70 - e, .70 + e, l)); }
      gl_FragColor = vec4(haze(c, vD / uFar), a);
#include <colorspace_fragment>
 }`,
}));
/** Meadow, fields and water, painted from the position alone, so the flat ground and the hills are one surface. */
const land = (time: THREE.IUniform, far: THREE.IUniform, high: THREE.IUniform, zoom: THREE.IUniform) => new THREE.ShaderMaterial({ uniforms: { uTime: time, uFar: far, uHigh: high, uZoom: zoom },
  vertexShader: 'varying vec3 vP, vN, vW; void main(){ vP = position; vN = normal; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `varying vec3 vP, vN, vW; uniform float uTime, uFar, uHigh, uZoom; ${NOISE} ${RIVER} ${HAZE}
    vec2 cell(vec2 p, out float edge){ vec2 i = floor(p), f = fract(p), best = vec2(0.); float d1 = 9., d2 = 9.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(float(x), float(y)), o = g + .5 + (vec2(h(i + g), h(i + g + 9.)) - .5) * .62 - f; o = abs(o); float d = max(o.x, o.y) + .35 * min(o.x, o.y); if (d < d1) { d2 = d1; d1 = d; best = i + g; } else if (d < d2) d2 = d; } edge = d2 - d1; return best; }
    // The country seen from a great height: fields, woods, villages, lanes and rivers, all of it tiny. q is in fields, s tells one layer from the next.
    vec3 country(vec2 q, float s){ q += s * 37.3; float px = max(fwidth(q.x), fwidth(q.y)), fine = 1. - smoothstep(.12, .5, px), ed;
      // Fields lie in blocks that share a direction and a crop; each block is cut into long strips.
      vec2 bend = vec2(n(q * .31), n(q * .31 + 9.)) - .5, B = cell((q + bend * 1.6) * .42, ed); float ang = h(B + 1.) * 3.14, eb = ed / .42; vec2 r = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * (q + bend * .5); r *= vec2(1.9 + h(B + 4.), .62); r.y += h(vec2(floor(r.x), B.x + B.y)); vec2 id = floor(r) + B * 7.; vec2 e2 = abs(fract(r) - .5); float k = h(id + 3.) * .55 + h(B + 13.) * .45, es = min((.5 - e2.x) / 2.4, (.5 - e2.y) / .62);
      vec3 c = k < .26 ? vec3(.560, .505, .190) : k < .38 ? vec3(.455, .520, .175) : k < .54 ? vec3(.300, .465, .130) : k < .68 ? vec3(.235, .400, .110) : k < .78 ? vec3(.385, .415, .160) : vec3(.335, .500, .135);
      c *= .95 + .10 * h(id); c = mix(c, vec3(.170, .310, .095), smoothstep(.030 + px * .5, .012, es) * .55 * fine); c = mix(c, vec3(.120, .245, .080), smoothstep(.10 + px, .05, eb) * mix(.25, .85, fine));
      float w = n(q * .115 + 5.) * .62 + n(q * .39) * .26 + n(q * 1.4) * .12, we = fwidth(w) + .006, tr = n(q * 5.) * .6 + n(q * 11.) * .4, copse = step(.86, h(id + 17.)); vec3 wood = mix(vec3(.095, .220, .095), vec3(.180, .335, .120), smoothstep(.40, .60, tr) * fine); c = mix(c, wood, copse * .85); c = mix(c, wood, smoothstep(.545 - we, .545 + we, w + (tr - .5) * .06 * fine));
      float a = n(q * .052 + 2.) + .20 * n(q * .23) + .05 * n(q * .9), g = abs(a - .62) + .05 * (1. - smoothstep(.30, .48, uZoom)) * smoothstep(52., 60., length(vP.xz)), gw = fwidth(a) + .0012; c = mix(c, vec3(.52, .54, .33), smoothstep(.0125 + gw, .0125, g) * .8); c = mix(c, vec3(.270, .500, .620), smoothstep(.0085 + gw, .0085, g));
      vec2 v = q * .22, vi = floor(v), vf = fract(v) - .5 - (vec2(h(vi + 31.), h(vi + 33.)) - .5) * .4; float town = step(.66, h(vi + 21.)) * step(.02, g) * smoothstep(.30, .55, uZoom), rad = .15 + .12 * h(vi + 2.); vec2 b = mat2(.88, .47, -.47, .88) * vf * 26., bi = floor(b), bf = abs(fract(b) - .5); float inside = town * step(length(bi + .5) / 26. + (h(bi) - .5) * .12, rad) * step(.36, h(bi + vi * 3.)), t = h(bi + 5.);
      vec3 roof = t < .55 ? vec3(.560, .180, .095) : t < .8 ? vec3(.400, .130, .095) : vec3(.760, .640, .470); float be = fwidth(b.x) + .02; c = mix(c, vec3(.470, .430, .240), town * smoothstep(rad + .06, rad - .02, length(vf)) * .6); c = mix(c, roof, inside * smoothstep(.38 + be, .38 - be, max(bf.x, bf.y * 1.35)) * mix(.55, 1., 1. - smoothstep(.2, .8, be)));
      return c; }
    void main(){ vec2 p = vP.xz; float d = length(p), a = n(p * .10) * .62 + n(p * .31) * .26 + n(p * 1.1) * .12, e = fwidth(a) + .012;
      vec3 c = vec3(.185, .350, .080); c = mix(c, vec3(.245, .425, .098), smoothstep(.40 - e, .40 + e, a)); c = mix(c, vec3(.345, .520, .130), smoothstep(.56 - e, .56 + e, a)); c = mix(c, vec3(.455, .600, .175), smoothstep(.70 - e, .70 + e, a));
      // mown stripes of light where the ground rises, then fields with hedges between them
      float ed; vec2 q = mat2(.94, .34, -.34, .94) * p * .046, id = cell(q, ed); float far = smoothstep(46., 58., d) * (1. - smoothstep(118., 140., d)), kind = h(id + 3.); vec3 f = c; float row = fract(dot(q, kind > .5 ? vec2(9., 2.) : vec2(-2., 9.)) * 1.0), rw = fwidth(dot(q, vec2(9.)));
      if (kind < .22) f = vec3(.640, .550, .170); else if (kind < .40) f = vec3(.520, .580, .170); else if (kind < .55) f = vec3(.330, .500, .150); else if (kind < .66) f = vec3(.470, .455, .150); f *= mix(1., .86 + .14 * smoothstep(.45, .55, row), (1. - smoothstep(.2, .7, rw)) * step(kind, .66)); f = mix(f, vec3(.120, .250, .075), smoothstep(.060, .045, ed)); c = mix(c, f, far);
      float wv = n(p * .035 + 4.) + .20 * n(p * .3) + .10 * n(p * 1.3) + .5 * smoothstep(100., 136., d), we_ = fwidth(wv) + .004, wood = smoothstep(.60 - we_, .60 + we_, wv) * step(76., d), tp = n(p * .22) * .55 + n(p * .8) * .30 + n(p * 2.3) * .15, te = fwidth(tp) + .01; vec3 tree = mix(vec3(.125, .265, .110), vec3(.170, .335, .120), smoothstep(.42 - te, .42 + te, tp)); tree = mix(tree, vec3(.235, .420, .135), smoothstep(.62 - te, .62 + te, tp)); c = mix(c, tree, wood);
      vec3 N = normalize(vN); float l = dot(N, normalize(vec3(.42, .78, .46))), le = .05; c *= mix(vec3(.60, .70, .84), vec3(1.), smoothstep(.62 - le, .62 + le, l + (a - .5) * .25)); c *= mix(1., 1.12, smoothstep(.86 - le, .86 + le, l + (a - .5) * .25) * step(60., d));
      // small things underfoot
      vec2 t = p * 1.7, i = floor(t), g = fract(t) - .5 - (vec2(h(i), h(i + 7.)) - .5) * .5; float near = smoothstep(34., 16., d), tuft = step(.62, h(i + 3.)) * smoothstep(.05, .02, abs(g.x + g.y * .5 * sign(h(i) - .5))) * step(abs(g.y), .16) * near; c = mix(c, c * .72, tuft);
      float w = abs(p.y) < 75. && d < 82. ? river(p) : -9., we = fwidth(w) + .01, wob = (n(p * .42) - .5) * .9 + (n(p * 1.7) - .5) * .16; w += wob * (1. - smoothstep(1., 2., w)); c = mix(c, vec3(.60, .50, .30) * (.92 + .16 * n(p * 3.)), smoothstep(-.75, -.45, w)); c = mix(c, vec3(.34, .28, .19), smoothstep(-.16 - we, -.16 + we, w));
      if (w > -.05) { vec3 V = normalize(cameraPosition - vW); float fr = pow(1. - clamp(V.y, 0., 1.), 3.); vec2 r = vec2(p.x * .55, p.y * .16); float calm = n(p * .13 + vec2(0., -uTime * .03)), rip = n(vec2(p.x * .42, p.y * .95) + vec2(uTime * .10, -uTime * .16)) * .55 + n(vec2(p.x * 1.1, p.y * 3.1) + vec2(-uTime * .13, -uTime * .30)) * .45, re = fwidth(rip) + .012; float sheen = smoothstep(.34, .72, calm);
        vec3 deep = mix(vec3(.100, .285, .330), vec3(.060, .220, .330), smoothstep(.4, 3., w)), sky = mix(vec3(.22, .50, .76), vec3(.56, .76, .88), fr); vec3 wa = mix(deep, sky, .30 + .62 * fr); wa = mix(wa, wa * .84, smoothstep(.38 + re, .38 - re, rip)); wa = mix(wa, mix(wa, vec3(.80, .92, .96), .55), smoothstep(.50 - re, .50 + re, rip + (sheen - .5) * .34)); wa = mix(wa, vec3(.98, .97, .90), .85 * smoothstep(.80 - re, .80 + re, rip + (sheen - .5) * .22)); wa = mix(wa * vec3(.62, .78, .70), wa, smoothstep(.10, .85 + .3 * n(p * .8), w));      // broad sheets of light, a few glints, and the bank's dark reflection along the edge
        wa = mix(vec3(.80, .88, .86), wa, smoothstep(.05, .05 + max(.10, we), w + .06 * sin(uTime * .8 + p.y))); c = mix(c, wa, smoothstep(-.02 - we, -.02 + we, w)); }
      if (uHigh > .001) { float lv = max(0., log2(uZoom)), fr_ = fract(lv), base = floor(lv); vec2 q0 = p * .72; vec3 fineC = country(q0 * exp2(fr_) * min(1., uZoom), base); if (uZoom > 1.) { float pick_ = smoothstep(fr_ + .06, fr_ - .06, n(p * .21 + base) * .8 + .1); if (pick_ > .001) fineC = mix(fineC, country(q0 * exp2(fr_ - 1.), base + 1.), pick_); }
        fineC *= .90 + .20 * smoothstep(.35, .62, n(p * .035 + 1.7 + uTime * .004)); fineC *= mix(vec3(.66, .74, .86), vec3(1.), smoothstep(.50, .66, l)); c = mix(c, fineC, uHigh); }
      gl_FragColor = vec4(haze(c, length(vW.xz) / uFar), 1.);
#include <colorspace_fragment>
 }` });

/** Collects tinted shapes and leaf cards into one mesh. */
class Pile {
  private list: THREE.BufferGeometry[] = []; private card = { p: [] as number[], n: [] as number[], c: [] as number[], k: [] as number[] };
  add(g: THREE.BufferGeometry, color: string, m?: Mat, flat = false, bark = false) {
    const round = bark ? g.toNonIndexed().attributes.uv : null, long = (g.userData.long as number) ?? 1; let q = g.index ? g.toNonIndexed() : g.clone(); if (m) q.applyMatrix4(m); if (flat) q.computeVertexNormals(); for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
    const c = new THREE.Color(color), n = q.attributes.position.count, a = new Float32Array(n * 3), k = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a.set([c.r, c.g, c.b], i * 3); k[i * 4 + 2] = -1; if (round) k.set([round.getX(i) * long, 0, -2, round.getY(i)], i * 4); } q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.setAttribute('aCard', new THREE.BufferAttribute(k, 4)); this.list.push(q); return this;
  }
  /** One card of the leaf sheet, `w` by `h`, turned by `roll`, standing on `at` when `foot` is set and centred on it otherwise. */
  leaf(at: THREE.Vector3, w: number, h: number, roll: number, normal: THREE.Vector3, color: THREE.Color, cell: number, foot = false) {
    const { p, n, c, k } = this.card, C = Math.cos(roll), S = Math.sin(roll), u0 = (cell % 4) / 4, v0 = 1 - (Math.floor(cell / 4) + 1) / SHEET_ROWS, flip = Math.sin(at.x * 91 + at.z * 47) > 0;
    for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const X = (x - .5) * w, Y = (foot ? y - .03 : y - .5) * h; p.push(at.x, at.y, at.z); n.push(normal.x, normal.y, normal.z); c.push(color.r, color.g, color.b); k.push(X * C - Y * S, X * S + Y * C, u0 + (.012 + (flip ? 1 - x : x) * .976) / 4, v0 + (.012 + y * .976) / SHEET_ROWS); } return this;
  }
  build() { const b = this.card; if (b.p.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setAttribute('aCard', new THREE.Float32BufferAttribute(b.k, 4)); this.list.push(g); } return mergeGeometries(this.list); }
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const gable = (w: number, h: number, d: number) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2); };
/** A lumpy ball with smooth shading. */
function clump(r: number, seed: number) { const g = new THREE.IcosahedronGeometry(r, 2), p = g.attributes.position, v = new V3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + .10 * Math.sin(v.x / r * 5 + seed) * Math.sin(v.y / r * 6 + seed * 2) * Math.sin(v.z / r * 5 + seed * 3); v.multiplyScalar(k); p.setXYZ(i, v.x, v.y, v.z); } g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([...Array(p.count).keys()].flatMap((i) => { v.fromBufferAttribute(p, i).normalize(); return [v.x, v.y, v.z]; })), 3)); return g; }
/** A tapering, bending piece of wood. */
function limb(pts: number[][], r0: number, r1: number, flare = 0) { const curve = new THREE.CatmullRomCurve3(pts.map((p) => new V3(p[0], p[1], p[2]))), n = 9, g = new THREE.TubeGeometry(curve, n, 1, 9), p = g.attributes.position, c = new V3(), v = new V3(); for (let i = 0; i <= n; i++) { const t = i / n, r = r0 + (r1 - r0) * t + flare * Math.exp(-t * 9); curve.getPointAt(t, c); for (let j = 0; j <= 9; j++) { v.fromBufferAttribute(p, i * 10 + j).sub(c).multiplyScalar(r * (1 + (i === 0 ? .18 * Math.sin(j * 2.1) : 0))).add(c); p.setXYZ(i * 10 + j, v.x, v.y, v.z); } } g.userData.long = curve.getLength(); return g; }
/** Leaves over a round mass: cards on its surface, each lit as the part of the crown it belongs to. */
function crown(p: Pile, c: THREE.Vector3, r: THREE.Vector3, n: number, size: number, tone: THREE.Color, mid: THREE.Vector3, r01: () => number, cells: number[] = [CELL.leafA, CELL.leafB]) {
  for (let i = 0; i < n; i++) { const y = 1 - (i + .5) / n * 1.86, a = i * 2.39996 + r01() * .5, k = Math.sqrt(Math.max(0, 1 - y * y)), d = new V3(Math.cos(a) * k, y, Math.sin(a) * k), q = d.clone().multiply(r).multiplyScalar(.80 + r01() * .16).add(c), N = d.clone().multiplyScalar(.75).add(q.clone().sub(mid).normalize().multiplyScalar(.6)).normalize(), s = size * (.82 + r01() * .4); p.leaf(q, s, s, r01() * 6.28, N, tone.clone().multiplyScalar(.90 + r01() * .2), cells[i % cells.length]); }
}
const BARK = '#6f5140', BARK2 = '#7d6250';
function broadleaf(seed: number, tone: string, tall = 1) {
  const r = rng(seed), p = new Pile(), c = new THREE.Color(tone), lean = (r() - .5) * .5, top = 2.3 * tall, mid = new V3(lean * .6, 3.7 * tall, 0);
  p.add(limb([[0, -.1, 0], [lean * .15, .8 * tall, .03], [lean * .5, 1.6 * tall, -.04], [lean * .8, top + .7, 0]], .19, .09, .17), BARK, undefined, false, true);
  const arms = 4; for (let i = 0; i < arms; i++) { const a = i / arms * 6.28 + r() * .8, h = (1.35 + .28 * i) * tall, x = Math.cos(a), z = Math.sin(a), l = .95 + r() * .4; p.add(limb([[lean * .45, h, 0], [lean * .45 + x * l * .45, h + .42, z * l * .45], [lean * .5 + x * l, h + 1.05, z * l]], .095, .035), i % 2 ? BARK : BARK2, undefined, false, true); }
  const parts = 7; for (let i = 0; i < parts; i++) { const a = i / parts * 6.28 + r() * .5, q = .92 + r() * .28, h = (2.75 + (i % 2) * .62 + r() * .3) * tall; crown(p, new V3(lean * .6 + Math.cos(a) * q, h, Math.sin(a) * q), new V3(.86, .66, .86), 15, .86, c, mid, r); }
  crown(p, new V3(lean * .7, 4.05 * tall + .15, 0), new V3(1.12, .92, 1.12), 26, .95, c, mid, r); crown(p, new V3(lean * .9 + .25, 4.75 * tall + .15, .1), new V3(.66, .55, .66), 11, .78, c, mid, r); return p.build();
}
function fir(seed: number, tone: string) {
  const r = rng(seed), p = new Pile(), c = new THREE.Color(tone); p.add(limb([[0, -.1, 0], [0, 2.4, 0], [0, 5.3, 0]], .16, .03, .10), '#5e4538', undefined, false, true);
  // Whorls of boughs that crowd together toward the tip, each of its own length, over a dark heart that hides the trunk.
  const K = 19; for (let k = 0; k < K; k++) { const t = 1 - Math.pow(1 - k / (K - 1), 1.22), R = (1.40 * Math.pow(1 - t, .88) + .05) * (k % 3 === 1 ? .86 : 1), y = .85 + 4.75 * t, n = Math.round(5 + 9 * (1 - t));
    p.leaf(new V3(0, y + .05, 0), .34 + R * 1.05, .50 + R * .42, 0, new V3(0, .1, 0).normalize(), c.clone().multiplyScalar(.52), CELL.bough);
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + k * 2.4 + r() * .5, long = R * (.78 + r() * .40), d = new V3(Math.cos(a), 0, Math.sin(a)), q = d.clone().multiplyScalar(long * .62), w = .22 + long * .66; q.y = y - long * .10 + (r() - .5) * .22; p.leaf(q, w, w * .78 + .10, (r() - .5) * .5, d.clone().setY(.55 + (r() - .5) * .4).normalize(), c.clone().multiplyScalar(.78 + .26 * t + r() * .16), CELL.bough); } }
  p.leaf(new V3(0, 5.72, 0), .20, .52, 0, new V3(.3, 1, .3).normalize(), c, CELL.bough); return p.build();
}
function poplar(seed: number, tone: string) { const r = rng(seed), p = new Pile(), c = new THREE.Color(tone), mid = new V3(0, 3.6, 0); p.add(limb([[0, -.1, 0], [.03, 1.4, 0], [0, 4.6, 0]], .14, .04, .12), BARK2, undefined, false, true); for (let k = 0; k < 6; k++) crown(p, new V3((r() - .5) * .16, 1.35 + k * .92, (r() - .5) * .16), new V3(.60 - Math.abs(k - 2) * .07, .74, .60 - Math.abs(k - 2) * .07), 13, .70, c, mid, r); return p.build(); }

/** Height of the hills at a bearing and distance: three ranges, each taller and further than the last. */
function hill(a: number, r: number) {
  const wave = (s: number) => .5 + .22 * Math.sin(a * 3 + s) + .17 * Math.sin(a * 7 + s * 2.3) + .08 * Math.sin(a * 13 + s * 4.1) + .03 * Math.sin(a * 29 + s), one = (R: number, w: number, low: number, tall: number) => { const u = (r - R - 5 * Math.sin(a * 5 + R)) / w; return (low + tall * wave(R)) * Math.exp(-u * u); };
  const h = [one(84, 13, 1.2, 8), one(118, 17, 5, 18), one(156, 20, 12, 33)]; return h.reduce((s, v) => Math.log(Math.exp(s * .7) + Math.exp(v * .7)) / .7, 0) - .99;
}

/** The world beyond the shop: garden, trees, a river, a village, hills and clouds. It gives her something to be bigger than. */
export class Countryside {
  readonly group = new THREE.Group();
  /** Tall things that step aside when the camera is behind them. */
  private tall: { g: THREE.Mesh; k: number }[] = []; private hills: { g: THREE.Mesh; x: number; z: number }[] = []; private far = new THREE.Group(); private clouds = new THREE.Group(); private time = { value: 0 }; private atlas = leafSheet(); private mat = storybook(this.atlas, this.time); private farMat = storybook(this.atlas, this.time); private high = { value: 0 }; private zoom = { value: 1 }; private land = land(this.time, this.farMat.uniforms.uFar, this.high, this.zoom);
  /** Small clouds that drift past her once she is taller than the weather. */
  private puffs: { g: THREE.Group; card: THREE.Mesh; a: number; d: number; y: number; s: number }[] = [];

  constructor(apron: number) {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uTime: this.time }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform float uTime; ${NOISE} void main(){ vec3 q = normalize(d); float h_ = q.y; vec3 c = mix(vec3(1.,.90,.74), vec3(.76,.87,.93), smoothstep(-.02,.13,h_)); c = mix(c, vec3(.46,.71,.93), smoothstep(.10,.38,h_)); c = mix(c, vec3(.23,.50,.86), smoothstep(.34,.95,h_));
        float glow = pow(max(0., dot(q, normalize(vec3(.42,.50,.46)))), 7.); c = mix(c, vec3(1.,.95,.80), .38 * glow); vec2 p = q.xz / max(.12, h_ + .10) * vec2(1.1, 2.6); p.x += uTime * .004; float w = n(p) * .5 + n(p * 2.3 + 3.) * .3 + n(p * 5.1) * .2; c = mix(c, vec3(1.), .42 * smoothstep(.56, .80, w) * smoothstep(.10, .34, h_)); gl_FragColor = vec4(c, 1.); }` })); sky.renderOrder = -2;
    const ground = new THREE.CircleGeometry(190, 64).rotateX(-Math.PI / 2).translate(0, GROUND, 0), grass = new THREE.Mesh(ground, this.land); grass.renderOrder = -1;
    this.far.add(sky, grass, this.clouds); this.group.add(this.far); this.ridge(); this.sky(); this.village(); this.grove(); this.yard(apron); this.verge(apron);
  }
  private pool = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); private dusk = new THREE.MeshBasicMaterial({ map: shadeSheet(), color: '#1d3a1e', transparent: true, opacity: .46, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  private stand(g: THREE.BufferGeometry, x: number, z: number, turn = 0, size = 1, shade = [4.6, 3.4]) { const m = new THREE.Mesh(g, this.mat), s = new THREE.Mesh(this.pool, this.dusk); const back = new V3(-.42, 0, -.46).applyAxisAngle(new V3(0, 1, 0), -turn).multiplyScalar(shade[1] * .42); s.position.set(back.x, .03, back.z); s.scale.set(shade[0], 1, shade[1]); s.rotation.y = -turn + .83 + Math.PI / 2; s.renderOrder = -.5; m.add(s); m.position.set(x, GROUND, z); m.rotation.y = turn; m.scale.setScalar(size); m.userData.size = size; this.tall.push({ g: m, k: 1 }); this.group.add(m); }

  /** The hills, cut into sectors so the ones behind the camera can be left out, with woods along their backs. */
  private ridge() {
    const N = 12, A = 26, B = 34, R0 = 60, R1 = 188, r = rng(5), up = new V3(.25, 1, .3).normalize(), oak = ['#4f7a3a', '#5b8840', '#6d9444', '#456f3c'].map((c) => new THREE.Color(c)), pine = ['#38654a', '#2f5a45'].map((c) => new THREE.Color(c));
    for (let s = 0; s < N; s++) {
      const pos: number[] = [], nor: number[] = [], ix: number[] = [];
      for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const a = (s + i / A) / N * Math.PI * 2, d = R0 + (R1 - R0) * j / B, y = hill(a, d), e = .01, ga = (hill(a + e, d) - y) / (e * d), gr = (hill(a, d + .5) - y) / .5, c = Math.cos(a), q = Math.sin(a), v = new V3(-gr * c + ga * q, 1, -gr * q - ga * c).normalize(); pos.push(c * d, GROUND + y - .02, q * d); nor.push(v.x, v.y, v.z); }
      for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + 1, c = a + A + 1, d = c + 1; ix.push(a, b, d, a, d, c); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(ix); const m = new THREE.Mesh(g, this.land), mid = (s + .5) / N * Math.PI * 2;
      const p = new Pile(); for (let i = 0; i < 330; i++) { const a = (s + r()) / N * Math.PI * 2, d = 63 + Math.sqrt(r()) * 104, x = Math.cos(a) * d, z = Math.sin(a) * d, wood = Math.sin(x * .060 + 1) + Math.sin(z * .071) + Math.sin((x + z) * .11) * .6; if (wood < (d > 118 ? -.9 : .35) || wet(x, z, 2)) continue; const fir_ = Math.sin(x * .03) + Math.sin(z * .04 + 2) > .7 || d > 145 && r() > .5, h = (fir_ ? 4.9 : 3.9) * (.8 + r() * .5) * (1 + (d - 60) / 260); p.leaf(new V3(x, GROUND + hill(a, d) - .3, z), h * (fir_ ? .62 : 1.12), h, 0, up, fir_ ? pine[i % 2] : oak[i % 4], fir_ ? CELL.farFir : CELL.farOak, true); }
      const trees = new THREE.Mesh(p.build(), this.farMat); m.add(trees); m.material.side = THREE.DoubleSide; this.hills.push({ g: m, x: Math.cos(mid), z: Math.sin(mid) }); this.far.add(m);
    }
  }
  /** Heaped summer clouds, painted once and hung round the horizon. */
  private sky() {
    const r = rng(31), sheets = [0, 1, 2].map((k) => new THREE.MeshBasicMaterial({ map: cloudSheet(k), transparent: true, depthWrite: false, fog: false }));
    for (let i = 0; i < 15; i++) { const c = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), sheets[i % 3]), a = i / 15 * 6.283 + r() * .3, low = i % 3 !== 2, d = 170 + r() * 14, y = low ? 26 + r() * 16 : 62 + r() * 30, s = low ? 34 + r() * 16 : 20 + r() * 12; c.position.set(Math.cos(a) * d, y, Math.sin(a) * d); c.lookAt(0, y * .5, 0); c.scale.set(s * (r() > .5 ? 1 : -1), s, 1); c.material.side = THREE.DoubleSide; c.renderOrder = -1.5; this.clouds.add(c); }
    const shade = new THREE.MeshBasicMaterial({ map: shadeSheet(), color: '#16324a', transparent: true, opacity: .34, depthWrite: false });
    for (let i = 0; i < 22; i++) { const g = new THREE.Group(), card = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), sheets[i % 3]), under = new THREE.Mesh(this.pool, shade); under.renderOrder = -.4; card.renderOrder = -.3; g.add(card, under); g.visible = false; this.puffs.push({ g, card, a: i * 2.399 + r() * .4, d: 24 + 100 * Math.sqrt((i + .3) / 22), y: .7 + r() * .6, s: (5 + r() * 5) * (i % 3 === 2 ? .8 : 1) }); this.far.add(g); }
  }
  private grove() {
    const r = rng(77), kinds = [broadleaf(3, '#5f9038'), broadleaf(8, '#74a03c'), broadleaf(21, '#4d8040', 1.12), broadleaf(34, '#93a63c', .9), fir(5, '#3d7050'), poplar(9, '#6a9a3e')];
    for (let i = 0; i < 64; i++) { const a = i / 64 * 6.283 + r() * .10, d = 14.5 + r() * r() * 34, x = Math.cos(a) * d * 1.12, z = Math.sin(a) * d - 1; if (Math.abs(x) < 3 && z > 0) continue; if (Math.abs(x) < 9 && z < 0 && d < 17) continue; if (wet(x, z, 2)) continue; const kind = kinds[Math.floor(r() * 8) % 6]; if (this.built.some((h) => Math.hypot(h.x - x, h.z - z) < h.y)) continue; this.stand(kind, x, z, r() * 6.28, .85 + r() * .55); }
  }
  /** Where the houses stand (x, z) and how much room each needs (y). */
  private built: THREE.Vector3[] = [];
  private village() {
    const r = rng(12), walls = ['#f0dfc2', '#e8d0ae', '#efe6d6', '#dfc3a4'], roofs = ['#a8573e', '#8d4a3c', '#6c6488', '#b46a45'], kinds: THREE.BufferGeometry[] = [];
    for (let v = 0; v < 5; v++) {
      const p = new Pile(), w = 4.4 + v * .5, h = 2.7 + (v % 2) * 1.7, d = 6 + (v % 3), wall = walls[v % 4], roof = roofs[v % 4], shut = ['#4f7a72', '#8a4a3a', '#5a6f9a', '#6a8048'][v % 4]; p.add(box(w, h, d), wall, at(0, h / 2, 0), true).add(gable(w + .9, 2.7, d + .8), roof, at(0, h, 0), true).add(gable(w - .1, 2.36, d + .92), wall, at(0, h, 0), true).add(box(.75, 2.4, .75), '#9a6a55', at(w * .24, h + 1.9, d * .2), true);
      const slope = Math.atan2(2.7, (w + .9) / 2), run = Math.hypot(2.7, (w + .9) / 2), dark = '#' + new THREE.Color(roof).multiplyScalar(.62).getHexString();
      for (const f of [-1, 1]) for (let k = 0; k < 6; k++) { const u = (k + .5) / 6; p.add(box(.10, .05, d + .82).rotateZ(-f * slope), dark, at(f * (w + .9) / 2 * (1 - u) + f * Math.sin(slope) * .02, h + 2.7 * u + Math.cos(slope) * .02, 0), true); void run; }
      p.add(box(.26, .16, d + .9), dark, at(0, h + 2.68, 0), true).add(box(.95, .22, .95), '#7d5143', at(w * .24, h + 3.1, d * .2), true);
      for (const f of [-1, 1]) { for (const q of [-1, 1]) p.add(box(.14, h, .1), '#7a4b35', at(q * (w / 2 - .06), h / 2, f * (d / 2 + .02)), true); p.add(box(.13, 1.9, .1), '#7a4b35', at(0, h + .95, f * (d / 2 + .46)), true).add(box(w * .5, .13, .1), '#7a4b35', at(0, h + 1.1, f * (d / 2 + .46)), true); }
      for (const f of [-1, 1]) { p.add(box(.95, 1.95, .1), '#6b4030', at(f * .1, .98, f * (d / 2 + .02)), true); for (const s of [-1, 1]) for (let y = 0; y < (h > 3.5 ? 2 : 1); y++) p.add(box(.85, .95, .1), '#6f8ba3', at(s * w * .31, 1.55 + y * 1.75, f * (d / 2 + .02)), true).add(box(1.05, .12, .16), '#7a4b35', at(s * w * .31, 1.02 + y * 1.75, f * (d / 2 + .04)), true).add(box(.06, .95, .13), '#f3e9d8', at(s * w * .31, 1.55 + y * 1.75, f * (d / 2 + .03)), true).add(box(.85, .06, .13), '#f3e9d8', at(s * w * .31, 1.6 + y * 1.75, f * (d / 2 + .03)), true).add(box(.24, 1.02, .13), shut, at(s * w * .31 - .56, 1.55 + y * 1.75, f * (d / 2 + .03)), true).add(box(.24, 1.02, .13), shut, at(s * w * .31 + .56, 1.55 + y * 1.75, f * (d / 2 + .03)), true); p.add(box(w + .06, .18, .1), '#7a4b35', at(0, h - .1, f * (d / 2 + .02)), true); }
      for (const f of [-1, 1]) for (let i = -1; i < 2; i++) p.add(box(.1, .95, .85), '#6f8ba3', at(f * (w / 2 + .02), 1.55, i * d * .3), true); kinds.push(p.build());
    }
    const church = new Pile(); church.add(box(6.5, 5.5, 12), '#e9dfcd', at(0, 2.75, 0), true).add(gable(7.6, 4.2, 12.8), '#6c6488', at(0, 5.5, 0), true).add(box(4.2, 12, 4.2), '#efe6d6', at(0, 6, 7.6), true).add(new THREE.ConeGeometry(3.3, 8.5, 4).rotateY(Math.PI / 4), '#5e577c', at(0, 16.2, 7.6), true).add(new THREE.SphereGeometry(.3, 10, 8), '#e0a53a', at(0, 20.6, 7.6)).add(box(.09, 1.4, .09), '#e0a53a', at(0, 21.2, 7.6), true).add(box(1.9, .07, .07), '#e0a53a', at(.1, 21.55, 7.6), true).add(new THREE.ConeGeometry(.20, .42, 4).rotateZ(-Math.PI / 2), '#e0a53a', at(1.2, 21.55, 7.6), true).add(box(.34, .34, .05), '#e0a53a', at(-.86, 21.55, 7.6), true).add(new THREE.SphereGeometry(.34, 10, 8).scale(1.15, .8, .35), '#e0a53a', at(0, 21.98, 7.6)).add(new THREE.SphereGeometry(.17, 8, 6), '#e0a53a', at(.36, 22.30, 7.6)).add(new THREE.ConeGeometry(.26, .62, 4).rotateZ(.75), '#e0a53a', at(-.42, 22.22, 7.6, 0, 1, 1, .3), true);
    for (const f of [-1, 1]) { church.add(box(1, 1.9, 4.4), '#4c5f7a', at(f * 0, 8.6, 7.6), true).add(box(4.4, 1.9, 1), '#4c5f7a', at(0, 8.6, 7.6), true); for (let i = 0; i < 4; i++) church.add(box(.12, 2.3, .9), '#6f8ba3', at(f * 3.26, 3, -4 + i * 2.5), true); }
    this.stand(church.build(), -31, -50, .5, 1, [15, 20]); this.built.push(new V3(-31, 11, -50));
    // Houses gather along a lane that curves behind the shop, with a few farms further round.
    for (let i = 0; i < 17; i++) { const a = -2.75 + i * .145 + r() * .05, d = 44 + 9 * Math.sin(i * 2.1) + r() * 5, turn = (r() - .5) * .7, size = .95 + r() * .2; if (wet(Math.cos(a) * d, Math.sin(a) * d, 6)) continue; this.built.push(new V3(Math.cos(a) * d, 6.6, Math.sin(a) * d)); this.stand(kinds[i % 5], Math.cos(a) * d, Math.sin(a) * d, -a + Math.PI / 2 + turn, size, [10, 11]); }
    for (const [a, d] of [[.35, 52], [2.7, 55], [1.05, 62], [2.1, 58]]) this.stand(kinds[Math.floor(d) % 5], Math.cos(a) * d, Math.sin(a) * d, a, 1, [10, 11]);
  }
  /** Low things close to the shop. They never need to move out of the way, except the well, the haystacks and those between the shop front and a camera that stands far back. */
  readonly front = new THREE.Group();
  private yard(apron: number) {
    const p = new Pile(), r = rng(9), G = GROUND, post = box(.09, .85, .05), fence = (p: Pile, x: number, z: number, l: number, turn: number) => { for (const y of [.30, .62]) p.add(box(l, .07, .04), '#eadbc0', at(x, G + y, z, turn), true); const n = Math.round(l / .27); for (let i = 0; i <= n; i++) { const u = (i / n - .5) * l; p.add(post, '#f3e8d3', at(x + Math.cos(turn) * u, G + .43, z - Math.sin(turn) * u + .04 * Math.cos(turn), turn), true); } }, rail = (x: number, z: number, l: number, turn: number) => fence(p, x, z, l, turn);
    rail(-9.6, -10.5, 8.2, 0); rail(9.6, -10.5, 8.2, 0); rail(-13.7, -2.5, 16, Math.PI / 2); rail(13.7, -2.5, 16, Math.PI / 2); rail(0, -10.5, 7.6, 0);
    for (let i = 0; i < 26; i++) p.add(new THREE.CylinderGeometry(.42, .46, .07, 9), ['#cdb692', '#bfa684', '#d8c4a2'][i % 3], at((r() - .5) * .8 + Math.sin(i * .35) * .9, G + .03, apron + .9 + i * 1.05, r() * 3, 1 + r() * .3));
    const green = ['#5b8f3a', '#6fa23f', '#4f8445'].map((c) => new THREE.Color(c)), bush = (x: number, z: number, w: number, h: number, tone: THREE.Color, n: number, size: number) => { const c = new V3(x, G + h * .42, z); crown(p, c, new V3(w, h * .62, w), n, size, tone, c.clone().setY(G - .1), r); };
    for (const s of [-1, 1]) for (let i = 0; i < 11; i++) { const x = s * (6.9 + r() * .7), z = -6.5 + i * 1.15; bush(x, z, .52, .74, green[i % 3], 18, .46); for (let k = 0; k < 3; k++) p.leaf(new V3(x + (r() - .5) * .8, G + .42 + r() * .22, z + (r() - .5) * .8), .34, .34, r() * 6.28, new V3(0, 1, 0), new THREE.Color(2, 2, 2), CELL.bloom); }
    // A kitchen garden, a well, haystacks, a pond, and somebody's sheep.
    for (let k = 0; k < 4; k++) { p.add(box(5, .16, .62), '#7d5638', at(-10, G + .07, -8.8 + k * 1.15), true); for (let i = 0; i < 8; i++) bush(-12.1 + i * .6, -8.8 + k * 1.15, .16, .36 + .1 * r(), green[k % 3], 7, .30); }
    const well = new Pile(); well.add(new THREE.CylinderGeometry(.85, .92, .95, 14), '#a89c92', at(10.6, G + .47, -7.6)).add(new THREE.CylinderGeometry(.66, .66, .05, 14), '#2f4d63', at(10.6, G + .96, -7.6)).add(new THREE.CylinderGeometry(.045, .045, 1.7, 8).rotateZ(Math.PI / 2), '#8a6248', at(10.6, G + 1.95, -7.6)).add(new THREE.CylinderGeometry(.10, .10, .5, 10).rotateZ(Math.PI / 2), '#cbb083', at(10.6, G + 1.95, -7.6)).add(box(.02, .5, .02), '#cbb083', at(10.6, G + 1.68, -7.5), true).add(new THREE.CylinderGeometry(.15, .11, .24, 10), '#7d5638', at(10.6, G + 1.36, -7.5));
    for (const s of [-1, 1]) { well.add(box(.12, 1.5, .12), '#76503a', at(10.6 + s * .82, G + 1.55, -7.6), true); const run = 1.38, fall = .64; for (let k = 0; k < 5; k++) for (let i = 0; i < 7; i++) { const u = (k + .5) / 5, w = .27; well.add(box(run / 5 + .07, .04, w - .02).rotateZ(-s * (fall - .10)), ['#8d4a3c', '#9c5644', '#7f4236', '#a2604a'][Math.floor(r() * 4)], at(10.6 + s * u * run * Math.cos(fall), G + 3.10 - u * run * Math.sin(fall), -7.6 + (i - 3) * w + (k % 2 ? .06 : -.06)), true); } }
    well.add(box(.12, .10, 1.95), '#6d3a30', at(10.6, G + 3.14, -7.6), true).add(new THREE.CylinderGeometry(.96, .96, .10, 16), '#bcb0a4', at(10.6, G + .93, -7.6)).add(new THREE.CylinderGeometry(.68, .68, .06, 16), '#2f4d63', at(10.6, G + .97, -7.6)); for (let k = 0; k < 3; k++) for (let i = 0; i < 11; i++) { const a = (i + (k % 2) * .5) / 11 * 6.283; well.add(box(.46, .25, .10), ['#a89c92', '#b7aba0', '#988c84', '#a39a98'][Math.floor(r() * 4)], at(10.6 + Math.sin(a) * .87, G + .16 + k * .28, -7.6 + Math.cos(a) * .87, a), true); }
    this.stand(well.build().translate(-10.6, -G, 7.6), 10.6, -7.6, 0, 1, [2.6, 2.4]);      // on its own, so it can step aside like the trees
    for (const [x, z] of [[-24, -14], [-27, -11.5], [-21.5, -18]]) this.stand(new Pile().add(new THREE.SphereGeometry(1.3, 14, 9, 0, 6.29, 0, 1.75), '#dcb556', at(0, .1, 0, 0, 1, 1.5, 1)).build(), x, z, 0, 1, [3.2, 2.8]);
    for (let i = 0; i < 13; i++) { const x = (i % 2 ? 1 : -1) * (17 + r() * 11), z = -22 - r() * 9, t = r() * 6.28, c = Math.cos(t), s = Math.sin(t); if (wet(x, z, 1)) continue; p.add(clump(.46, i), '#f4eee2', at(x, G + .66, z, t, 1.35, .95, .95)).add(new THREE.SphereGeometry(.2, 9, 7), '#4a3d42', at(x + c * .66, G + .82, z - s * .66)); for (const [a, b] of [[.3, .18], [.3, -.18], [-.3, .18], [-.3, -.18]]) p.add(box(.09, .42, .09), '#4a3d42', at(x + a * c + b * s, G + .2, z - a * s + b * c), true); }
    this.group.add(new THREE.Mesh(p.build(), this.mat));
    // The fence along the front. Seen from the front it would only be a row of picket tops along the bottom of the picture.
    const q = new Pile(); fence(q, -8, apron + 1.2, 11.4, 0); fence(q, 8, apron + 1.2, 11.4, 0); this.front.add(new THREE.Mesh(q.build(), this.mat)); this.group.add(this.front);
  }

  /** Grass, wild flowers and reeds, thickest where someone could kneel and look at them. */
  private verge(apron: number) {
    const p = new Pile(), near = new Pile(), r = rng(404), up = new V3(-.3, .8, -.1).normalize(), tones = ['#5a8c2a', '#73a133', '#8db23f'].map((c) => new THREE.Color(c)), white = new THREE.Color(2, 2, 2), inside = (x: number, z: number) => Math.abs(x) < 6.3 && z > -5.6 && z < apron + 1.1 || Math.abs(x - Math.sin((z - apron) * .33) * .9) < 1.1 && z > 0;
    for (let i = 0; i < 2300; i++) { const a = r() * 6.283, d = 5 + r() * r() * 34, x = Math.cos(a) * d * 1.1, z = Math.sin(a) * d; if (inside(x, z) || wet(x, z, .5)) continue; const patch = Math.sin(x * .8 + 1) + Math.sin(z * .9) + Math.sin((x + z) * .37); if (patch < -.5 + r() * .8) continue; const bloom = r() > .86 && patch > .5, s = bloom ? .50 + r() * .25 : .28 + r() * .34 + .14 * patch; (Math.abs(x) < 6.2 && z > apron && z < apron + 10 ? near : p).leaf(new V3(x, GROUND, z), s * (bloom ? 1 : 1.3), s, 0, up, bloom ? white : tones[i % 3], bloom ? CELL.flowers : CELL.grass, true); }
    for (let i = 0; i < 260; i++) { const z = -44 + r() * 88, s = r() > .5 ? 1 : -1, x = riverX(z) + s * (riverW(z) + .15 + r() * .5); if (Math.sin(z * .7) + Math.sin(z * .23 + s) < .1) continue; const h = 1.0 + r() * .8; p.leaf(new V3(x, GROUND - .04, z), h * .9, h, 0, up, tones[i % 2], CELL.reeds, true); }
    this.group.add(new THREE.Mesh(p.build(), this.mat)); this.front.add(new THREE.Mesh(near.build(), this.mat));
  }

  /** `toward` points from Tessa to the camera. Whatever stands on that side gets out of the way. */
  see(dt: number, toward: THREE.Vector3, calm: boolean) {
    for (const t of this.tall) { const near = t.g.position.x * toward.x + t.g.position.z * toward.z > 3; t.k = calm || dt === 0 ? +!near : damp(t.k, near ? 0 : 1, 9, dt); t.g.visible = t.k > .02 && !this.speck; t.g.scale.setScalar(t.k * t.g.userData.size); }
    for (const h of this.hills) h.g.visible = h.x * toward.x + h.z * toward.z < .45; if (!calm) { this.clouds.rotation.y += dt * .0022; this.time.value += dt; }
    const k = this.far.scale.x, up = THREE.MathUtils.smoothstep(k, 3, 8); if (up > 0 || this.puffs[0].g.visible) { const z = Math.log2(Math.max(1, k / 6)), low = 15 / (1 + z * .30), full = up / (1 + z * .22), turn = Math.atan2(toward.x, toward.z); for (const p of this.puffs) { const a = p.a + this.time.value * .0035, x = Math.cos(a) * p.d, q = Math.sin(a) * p.d; const front = x * toward.x + q * toward.z, aside = Math.abs(x * toward.z - q * toward.x), show = Math.max(1 - THREE.MathUtils.smoothstep(front, -16, -8), (1 - THREE.MathUtils.smoothstep(front, 0, 8)) * THREE.MathUtils.smoothstep(aside, 34, 42)), size = full * show; p.g.visible = size > .01; p.g.position.set(x, 0, q); p.card.position.y = low * p.y; p.card.scale.setScalar(p.s * size); p.card.rotation.y = turn; const u = p.g.children[1]; u.position.set(-1.2, GROUND + .06, -1.4); u.scale.set(p.s * size * 1.7, 1, p.s * size * .8); u.rotation.y = turn; } }
  }
  /** Pushes the horizon back so that however tall she grows, there is ground and sky around her. */
  widen(size: number) { const k = Math.max(1, size / 14); if (this.far.scale.x !== k) { this.far.scale.setScalar(k); this.far.position.y = (k - 1) * -GROUND; this.haze();
      // From high up the hills lie lower, their trees are specks, and in the end the garden itself is too small to see.
      const up = THREE.MathUtils.smoothstep(k, 1.6, 6), flat = 1 - .62 * up; this.high.value = THREE.MathUtils.smoothstep(k, 1.5, 4); this.zoom.value = k / 14; this.farMat.uniforms.uTiny.value = Math.max(.12, Math.pow(k, -.85)); for (const h of this.hills) { h.g.scale.y = flat; h.g.position.y = GROUND * (1 - flat); h.g.children[0].visible = k < 14; }
      for (const c of this.group.children) if (c !== this.far && !this.tall.some((t) => t.g === c)) c.visible = k < 30; this.speck = k >= 30; } }
  /** So far below her that nothing of it can be made out. */
  speck = false;
  /** A bigger shop pushes the whole garden outwards; a smaller one only settles into the grass. */
  setRoom(k: number) { this.group.position.y = k < 1 ? -GROUND * (1 - k) : 0; this.group.scale.setScalar(Math.max(1, k)); this.haze(); }
  private haze() { const g = this.group.scale.x; this.mat.uniforms.uFar.value = g; this.farMat.uniforms.uFar.value = g * this.far.scale.x; }
}
