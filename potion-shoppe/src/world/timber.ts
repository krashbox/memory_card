import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { rng } from '../sim/simulation';

/**
 * The painted look of the room: timber, floorboards and plaster, soft shadows worked out once when the shop is built,
 * and low sunlight that falls through a window and lies across wall, floor and furniture as one shape.
 */
export const roomGlobals = { /** Size of the room */ uRoom: { value: 1 }, /** Strength of the sunbeam */ uSun: { value: 1 }, /** 1 while the racks stand where they were built */ uStill: { value: new THREE.Vector2(1, 1) }, uGrain: { value: null as THREE.Texture | null } };

/** Fibres (R), broad bands (G), cloudy patches (B) and pores (A). It repeats without a seam; 1 m along U, half a metre along V. */
function grainTexture() {
  const W = 1024, H = 512, data = new Uint8Array(W * H * 4), r = rng(77);
  const noise = (nx: number, ny: number) => { // periodic value noise
    const g = Float32Array.from({ length: nx * ny }, () => r()); return (x: number, y: number) => { const fx = x * nx, fy = y * ny, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), a = ix % nx, b = (ix + 1) % nx, c = (iy % ny) * nx, d = ((iy + 1) % ny) * nx; return (g[a + c] * (1 - sx) + g[b + c] * sx) * (1 - sy) + (g[a + d] * (1 - sx) + g[b + d] * sx) * sy; };
  };
  const f1 = noise(5, 90), f2 = noise(9, 210), b1 = noise(3, 14), b2 = noise(5, 34), c1 = noise(8, 4), c2 = noise(20, 10), c3 = noise(52, 26), c4 = noise(140, 70), w = noise(4, 5), p1 = noise(34, 256);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H, vv = (v + (w(u, v) - .5) * .05 + 1) % 1, i = (y * W + x) * 4;
    data[i] = 255 * (f1(u, vv) * .55 + f2(u, vv) * .45); data[i + 1] = 255 * (b1(u, vv) * .6 + b2(u, vv) * .4); data[i + 2] = 255 * (c1(u, v) * .42 + c2(u, v) * .28 + c3(u, v) * .18 + c4(u, v) * .12); data[i + 3] = 255 * Math.pow(p1(u, vv), 3);
  }
  const t = new THREE.DataTexture(data, W, H); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

/** Toward the sun, and the opening its light comes through, on the plane x = 5.45 (z from, z to, y from, y to). */
const SUN = [1, .62, .55], GAP = [-1.62, 1.60, 1.86, 3.92];
export const LIGHT_LIB = `
  uniform float uRoom; uniform float uSun; uniform vec2 uStill; uniform sampler2D uGrain;
  float span(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }
  // How much sun reaches a point. Edges soften with distance from the window, as they do.
  float sunAt(vec3 p, float blur) {
    float t = 5.45 - p.x; vec2 q = vec2(p.z, p.y) + t * vec2(${SUN[2]}, ${SUN[1]}); float w = .020 + .011 * t + blur;
    q += (texture2D(uGrain, q * .11).b - .5) * .10;
    float k = span(q.x, ${GAP[0].toFixed(2)}, ${GAP[1].toFixed(2)}, w) * span(q.y, ${GAP[2].toFixed(2)}, ${GAP[3].toFixed(2)}, w);
    vec2 cell = vec2(${((GAP[1] - GAP[0]) / 3).toFixed(4)}, ${((GAP[3] - GAP[2]) / 3).toFixed(4)}), m = (q - vec2(${GAP[0].toFixed(2)}, ${GAP[2].toFixed(2)})) / cell, d = abs(fract(m + .5) - .5) * cell; vec2 bar = 1. - .74 * (1. - smoothstep(vec2(.045), vec2(.045 + w * 1.5), d)) * min(1., .13 / w);
    return k * bar.x * bar.y;
  }`;

/** Light from the room itself: brightest from the front, above and a little to the right. */
const SKY = new THREE.Vector3(.36, .46, .81).normalize(), RAYS: THREE.Vector3[] = [], REACH = .85;
for (let i = 0; i < 40; i++) { const z = Math.sqrt((i + .5) / 40), a = i * 2.39996, s = Math.sqrt(1 - z * z); RAYS.push(new THREE.Vector3(Math.cos(a) * s, Math.sin(a) * s, z)); }
const glowFrom = (d: THREE.Vector3) => .34 + .66 * Math.max(0, d.dot(SKY));
const OPEN = RAYS.reduce((s, d) => s + glowFrom(d), 0);
/** Something that keeps light out of corners. */
export interface Block { a: THREE.Vector3; b: THREE.Vector3 }
const _q = new THREE.Quaternion(), _d = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);
/** The rays for a face turned a given way. Boards face few ways, so each set is worked out once: inverse direction and strength of light. */
const turned = new Map<string, Float64Array>();
function raysFor(n: THREE.Vector3) {
  const key = `${n.x.toFixed(4)},${n.y.toFixed(4)},${n.z.toFixed(4)}`; let r = turned.get(key); if (r) return r;
  r = new Float64Array(RAYS.length * 4); _q.setFromUnitVectors(_z, n); RAYS.forEach((ray, i) => { _d.copy(ray).applyQuaternion(_q); r!.set([1 / (_d.x || 1e-9), 1 / (_d.y || 1e-9), 1 / (_d.z || 1e-9), glowFrom(_d)], i * 4); });
  if (turned.size > 4000) turned.clear(); turned.set(key, r); return r;
}
const near = new Float64Array(6 * 512);
/** Share of the room's light that reaches a point, 1 for an open face turned to the front. */
export function lightAt(p: THREE.Vector3, n: THREE.Vector3, blocks: Block[]) {
  const rays = raysFor(n), ox = p.x + n.x * .006, oy = p.y + n.y * .006, oz = p.z + n.z * .006; let sum = 0, count = 0;
  for (const { a, b } of blocks) {
    if (ox <= a.x - REACH || ox >= b.x + REACH || oy <= a.y - REACH || oy >= b.y + REACH || oz <= a.z - REACH || oz >= b.z + REACH || (ox > a.x && ox < b.x && oy > a.y && oy < b.y && oz > a.z && oz < b.z)) continue;
    if (count >= near.length || Math.max((a.x - ox) * n.x, (b.x - ox) * n.x) + Math.max((a.y - oy) * n.y, (b.y - oy) * n.y) + Math.max((a.z - oz) * n.z, (b.z - oz) * n.z) <= 0) continue;      // wholly behind the face
    near[count] = a.x - ox; near[count + 1] = b.x - ox; near[count + 2] = a.y - oy; near[count + 3] = b.y - oy; near[count + 4] = a.z - oz; near[count + 5] = b.z - oz; count += 6;
  }
  for (let i = 0; i < rays.length; i += 4) {
    const ix = rays[i], iy = rays[i + 1], iz = rays[i + 2]; let t = REACH;
    for (let k = 0; k < count; k += 6) {
      const x0 = near[k] * ix, x1 = near[k + 1] * ix, y0 = near[k + 2] * iy, y1 = near[k + 3] * iy, z0 = near[k + 4] * iz, z1 = near[k + 5] * iz;
      let lo = x0 < x1 ? x0 : x1, hi = x0 < x1 ? x1 : x0; const yl = y0 < y1 ? y0 : y1, yh = y0 < y1 ? y1 : y0, zl = z0 < z1 ? z0 : z1, zh = z0 < z1 ? z1 : z0;
      if (yl > lo) lo = yl; if (zl > lo) lo = zl; if (yh < hi) hi = yh; if (zh < hi) hi = zh; if (lo < 0) lo = 0; if (hi > lo && lo < t) t = lo;
    }
    sum += rays[i + 3] * (.10 + .90 * Math.sqrt(t / REACH));
  }
  return sum / OPEN;
}
/** Adds `lit` to a plane: with the racks in place (x) and with them gone (y). */
export function shadePlane(g: THREE.BufferGeometry, all: Block[], bare: Block[], at = new THREE.Matrix4()) {
  const p = g.attributes.position, nn = g.attributes.normal, lit = new Float32Array(p.count * 2), v = new THREE.Vector3(), n = new THREE.Vector3(), open = lightAt(new THREE.Vector3(99, 99, 99), n.fromBufferAttribute(nn, 0).transformDirection(at), []);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(at); n.fromBufferAttribute(nn, i).transformDirection(at); const b = lightAt(v, n, bare) / open; lit[i * 2 + 1] = b; lit[i * 2] = all === bare ? b : lightAt(v, n, all) / open; }
  g.setAttribute('lit', new THREE.BufferAttribute(lit, 2)); return g;
}

type Paint = (s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) => void;
/** A flat material whose colour is painted by `code`, which may change `diffuseColor`. It knows `vAt` (metres in the room), `vFace` and `vLit`. */
export function painted(name: string, code: string, o: THREE.MeshBasicMaterialParameters & { attrs?: string; vary?: string; set?: string } = {}) {
  roomGlobals.uGrain.value ??= grainTexture(); const { attrs = '', vary = '', set = '', ...rest } = o, m = new THREE.MeshBasicMaterial(rest);
  const paint: Paint = (s) => {
    Object.assign(s.uniforms, roomGlobals);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uRoom; attribute vec2 lit; ${attrs} varying vec3 vAt; varying vec3 vFace; varying vec2 vLit; ${vary}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvAt = (modelMatrix * vec4(position, 1.)).xyz / uRoom; vFace = normalize(mat3(modelMatrix) * normal); vLit = lit; ${set}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAt; varying vec3 vFace; varying vec2 vLit; ${vary}\n${LIGHT_LIB}`).replace('#include <color_fragment>', `#include <color_fragment>\n${code}`);
  };
  m.onBeforeCompile = paint; m.customProgramCacheKey = () => 'room-' + name; return m;
}

/** sRGB in, so that numbers can be read off a painting. */
export const tone = (hex: string) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
const SHADOW = 'vec3 dusk(vec3 c, float l) { return c * mix(vec3(l * l, l * l * .90, l * l * .86), vec3(l), .45); }';

export const timberMaterial = (loose = false) => painted('timber' + (loose ? '-loose' : ''), `{
  vec3 n = normalize(vFace); vec4 g = texture2D(uGrain, vGrain), g2 = texture2D(uGrain, vGrain * vec2(.37, .5) + .31);
  float fine = 1. - smoothstep(.0012, .006, fwidth(vGrain.y) * .5);
  vec3 c = diffuseColor.rgb * (1. + (g2.g - .5) * .34 + (g.r - .5) * .26 * mix(.5, 1., fine) - g.a * .10 * fine);
  // A worn, lighter line just inside each edge that catches the light, and a soft turn into shade at the others.
  vec4 e = vEdge; float px = max(fwidth(e.x) + fwidth(e.z), 1e-5), wear = .55 + .9 * g.b;
  vec4 line = smoothstep(vec4(.0022), vec4(.0044), e) * (1. - smoothstep(vec4(.0055), vec4(.0100), e)) * min(1., .0075 / px);
  c *= 1. + wear * (line.w * .52 + line.y * .30 + line.x * .22);
  c *= 1. - .16 * exp(-e.z / .016) - .07 * exp(-min(e.x, e.y) / .020);
  float l = ${loose ? 'mix(.68, 1.04, smoothstep(.16, .28, dot(n, vec3(.40, .72, .57))))' : 'mix(vLit.y, vLit.x, 1.)'}; c = dusk(c, clamp(l, .0, 1.3));
  float s = ${loose ? '0.' : 'sunAt(vAt, .02) * uSun * smoothstep(.0, .3, dot(n, vec3(.77, .48, .42)))'}; c = mix(c, c * vec3(1.75, 1.72, 1.35) + vec3(.045, .024, .005), s * .85);
  diffuseColor.rgb = c; }`, { vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, attrs: 'attribute vec4 edge; attribute vec2 grainAt;', vary: `varying vec4 vEdge; varying vec2 vGrain; ${''}`, set: 'vEdge = edge; vGrain = grainAt;' });

const lib = (m: THREE.MeshBasicMaterial, code: string) => { const was = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { was(s, r); s.fragmentShader = s.fragmentShader.replace('void main() {', `${code}\nvoid main() {`); }; return m; };
export const makeTimber = (loose = false) => lib(timberMaterial(loose), SHADOW);

/** Oak boards along X, drawn from their position so that they are sharp at any distance. */
export const makeFloor = () => lib(painted('floor', `{
  float W = .285, row = floor(vAt.z / W), v = vAt.z / W - row, h1 = hash(row), L = 2.3 + 1.7 * hash(row + 7.), x = vAt.x / L + h1 * 9., col = floor(x), u = x - col, id = hash(row * 13.7 + col * 5.3);
  vec2 at = vec2(vAt.x * .55 + id * 7., (v * W + id * 3.7) * 1.1); vec4 g = texture2D(uGrain, at), g2 = texture2D(uGrain, at * vec2(.45, .55) + .5);
  float py = fwidth(vAt.z), pxx = fwidth(vAt.x), fine = 1. - smoothstep(.003, .014, py), dz = min(v, 1. - v) * W, dx = min(u, 1. - u) * L;
  vec3 c = mix(${tone('#99592f')}, ${tone('#b06a3c')}, clamp(.5 + (id - .5) * .55 + (g2.g - .5) * .8, 0., 1.)); c = mix(c, ${tone('#9a5a3e')}, step(.9, hash(id * 91.)) * .35);
  c *= 1. + (g.r - .5) * .24 * mix(.45, 1., fine) - g.a * .16 * fine;
  // Joints: a dark gap with a lighter worn lip on the near side.
  float gap = (1. - smoothstep(.0014, .0014 + max(py, .0016), dz)) * min(1., .0060 / max(py, 1e-5) + .55), butt = (1. - smoothstep(.0012, .0012 + max(pxx, .0014), dx)) * min(1., .0026 / max(pxx, 1e-5) + .10);
  c *= 1. - .58 * gap; c *= 1. - .50 * butt * step(.004, dz); float lip = smoothstep(.003, .005, v * W) * (1. - smoothstep(.006, .012, v * W)) * fine; c *= 1. + .20 * lip; c *= 1. - .10 * exp(-dz / .012) * fine;
  float l = mix(vLit.y, vLit.x, uStill.x); vec3 lit = dusk(c, clamp(l, 0., 1.1)); float away = clamp((-vAt.z + 1.) / 4.5, 0., 1.); lit *= mix(.98, .97, away) * (1. - .10 * smoothstep(1.2, 5., -vAt.x));
  float s = sunAt(vAt, .0) * uSun; lit = mix(lit, lit * vec3(2.15, 2.75, 2.5) + vec3(.17, .080, .010), pow(s, .85));
  // The varnish mirrors the wall softly, more so at a low angle.
  vec3 eye = normalize(vAt - cameraPosition / uRoom), r = reflect(eye, normalize(vec3((g.r - .5) * .03, 1., (g.g - .5) * .05))); float f = .04 + .55 * pow(1. - abs(eye.y), 3.6);
  if (r.z < -.02 && vAt.z > -3.57) { float t = (-3.57 - vAt.z) / r.z; vec3 w = vAt + r * t; float up = smoothstep(2.9, .2, w.y); lit = mix(lit, lit * 1.02 + ${tone('#eac297')} * .10 + ${tone('#ffe0a0')} * .55 * sunAt(w, .10 + t * .05) * uSun, f * up * .75); }
  diffuseColor.rgb = lit; }`), `${SHADOW} float hash(float n) { return fract(sin(n * 12.9898 + 4.1) * 43758.5453); }`);

/** Warm plaster: soft clouds and the faintest trowel marks. `tint` lets a wall in shade be darker. */
export const makePlaster = (tint = '#ffffff') => lib(painted('plaster', `{
  vec3 n = normalize(vFace); vec2 q = abs(n.z) > .5 ? vAt.xy : vec2(vAt.z + 9., vAt.y); float a = texture2D(uGrain, q * vec2(.16, .32)).b, b = texture2D(uGrain, q * vec2(.61, 1.22) + .37).b, d = texture2D(uGrain, q * vec2(2.3, 4.6)).b;
  float hgt = clamp(vAt.y / 3.35, 0., 1.); vec3 c = mix(${tone('#f1c79a')}, ${tone('#dcae84')}, smoothstep(.45, 1.05, hgt)); c = mix(c, ${tone('#f6d2a6')}, smoothstep(.50, .80, a) * .30); c = mix(c, ${tone('#dba97b')}, smoothstep(.50, .22, a) * .26);
  c *= 1. + (b - .5) * .055 + (d - .5) * .035; c *= diffuseColor.rgb;
  float l = clamp(mix(vLit.y, min(vLit.x, vLit.y), uStill.x), 0., 1.05); c *= mix(vec3(l * l, l * l * .92, l * l * .84), vec3(l), .35); c *= 1. - .10 * smoothstep(1.5, 5.4, -vAt.x);
  float s = sunAt(vAt, .015) * uSun * smoothstep(.0, .2, dot(n, vec3(.77, .48, .42))); c = mix(c, c * vec3(1.16, 1.22, 1.10) + vec3(.13, .115, .055), s);
  diffuseColor.rgb = c; }`, { color: tint }), SHADOW);

/** Collects boards that share a material, plus their ink lines, into two draw calls. */
export class Carpenter {
  private geos: THREE.BufferGeometry[] = []; private lines: number[] = []; private r = rng(5); readonly blocks: Block[] = [];
  /** `fine` cuts long boards into short lengths so that soft shadows can fall across them. Loose pieces do not need it. */
  constructor(private fine = false) {}
  add(g: THREE.BufferGeometry, colour: string, m = new THREE.Matrix4(), grain: 'x' | 'y' | 'z' = 'x', ink: boolean | THREE.BufferGeometry = true, edge?: Float32Array, solid = true) {
    g = g.index ? g.toNonIndexed() : g; if (this.fine && !edge) g = new TessellateModifier(.22, 12).modify(g); g.applyMatrix4(m); g.computeVertexNormals();
    const p = g.attributes.position, nn = g.attributes.normal, count = p.count, col = new Float32Array(count * 3), at = new Float32Array(count * 2), c = new THREE.Color(colour), ox = this.r(), oy = this.r(), k = .94 + this.r() * .12;
    for (let i = 0; i < count; i++) {
      col.set([c.r * k, c.g * k, c.b * k], i * 3); const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(nn.getX(i)), ay = Math.abs(nn.getY(i)), az = Math.abs(nn.getZ(i)), end = (grain === 'x' ? ax : grain === 'y' ? ay : az) > .7;      // on the end of a board the grain follows its longer side
      const along = end ? (grain === 'y' ? x : y) : grain === 'x' ? x : grain === 'y' ? y : z, across = end ? (grain === 'x' ? z : grain === 'y' ? z : x) : grain === 'x' ? y + z : grain === 'y' ? x + z : x + y;
      at.set([along * .8 + ox, across * 1.7 + oy], i * 2);
    }
    g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('grainAt', new THREE.BufferAttribute(at, 2)); g.setAttribute('edge', new THREE.BufferAttribute(edge ?? new Float32Array(count * 4).fill(1), 4)); this.geos.push(g);
    if (ink) { const src = ink === true ? g : ink.applyMatrix4(m); this.lines.push(...new THREE.EdgesGeometry(src, 34).attributes.position.array as unknown as number[]); }
    if (solid) { g.computeBoundingBox(); this.blocks.push({ a: g.boundingBox!.min, b: g.boundingBox!.max }); }
    return this;
  }
  /** Straight ink strokes through these points. */
  stroke(pts: THREE.Vector3[]) { for (let i = 1; i < pts.length; i++) this.lines.push(...pts[i - 1].toArray(), ...pts[i].toArray()); return this; }
  board(x: number, y: number, z: number, w: number, h: number, d: number, colour: string, grain?: 'x' | 'y' | 'z') {
    const cut = (l: number) => (this.fine ? Math.max(1, Math.min(48, Math.ceil(l / .11))) : 1), g = new THREE.BoxGeometry(w, h, d, cut(w), cut(h), cut(d)).toNonIndexed(), uv = g.attributes.uv, n = g.attributes.normal, e = new Float32Array(uv.count * 4);
    for (let i = 0; i < uv.count; i++) { const U = Math.abs(n.getX(i)) > .5 ? d : w, V = Math.abs(n.getY(i)) > .5 ? d : h, u = uv.getX(i), v = uv.getY(i); e.set([u * U, (1 - u) * U, v * V, (1 - v) * V], i * 4); }
    return this.add(g, colour, new THREE.Matrix4().makeTranslation(x, y, z), grain ?? (h >= w && h >= d ? 'y' : w >= d ? 'x' : 'z'), new THREE.BoxGeometry(w, h, d), e);
  }
  /** `shaded` works out the light at every corner even though the boards were left whole; the boards then do not shade each other. */
  build(mat: THREE.Material, ink: LineMaterial, around: Block[] = [], shaded = this.fine) {
    const g = new THREE.Group(), merged = mergeGeometries(this.geos), p = merged.attributes.position, nn = merged.attributes.normal, lit = new Float32Array(p.count * 2), v = new THREE.Vector3(), n = new THREE.Vector3(), all = this.fine ? [...this.blocks, ...around] : around, seen = new Map<string, number>();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); n.fromBufferAttribute(nn, i); const key = shaded ? `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)},${n.x.toFixed(1)},${n.y.toFixed(1)},${n.z.toFixed(1)}` : `${n.x.toFixed(1)},${n.y.toFixed(1)},${n.z.toFixed(1)}`; let l = seen.get(key); if (l === undefined) seen.set(key, l = lightAt(v, n, shaded ? all : [])); lit[i * 2] = lit[i * 2 + 1] = l; }
    merged.setAttribute('lit', new THREE.BufferAttribute(lit, 2)); g.add(new THREE.Mesh(merged, mat));
    if (this.lines.length) g.add(new LineSegments2(new LineSegmentsGeometry().setPositions(this.lines), ink));
    return g;
  }
}
