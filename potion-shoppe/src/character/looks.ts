import * as THREE from 'three';
import type { GarmentId } from '../sim/garments';
import type { OutfitId } from '../sim/outfits';

/** Pattern kinds, drawn in rest-pose space by PATTERN_LIB. */
export const PLAID = 1, STARS = 2, STRIPES = 3, SNOW = 4;
export interface Look {
  /** Meshes used for a garment where they are not the usual ones. */
  meshes?: Partial<Record<GarmentId, string[]>>;
  /** mesh -> [outside, inside] */
  color: Record<string, [string, string?]>;
  /** mesh -> [kind, colour, how many per metre or turn] */
  pattern?: Record<string, [number, string, number]>;
  /** A band along the hem of the cape and skirt: colour and width as a share of the length. */
  trim?: [string, number];
  short?: boolean;
  /** Shown as dots in the wardrobe. */
  swatch: [string, string, string];
}
const LONG = { skirt: ['skirt_long', 'skirt_long_lining'] };
export const LOOKS: Record<OutfitId, Look> = {
  witch: { color: {}, swatch: ['#62556d', '#2f2b34', '#2743c8'] },
  stargazer: {
    meshes: LONG, swatch: ['#1f2b63', '#e8c25a', '#6d7fc4'],
    color: { hat_cloth: ['#1f2b63'], hat_band: ['#d9a93a'], capelet: ['#1f2b63', '#6d7fc4'], turtleneck: ['#4d5b9e'], belt: ['#2a2140'], skirt_long: ['#26346f', '#161d45'], tights: ['#39406e'], bootL: ['#2b2a4a'], bootR: ['#2b2a4a'] },
    pattern: { capelet: [STARS, '#f0cf6a', 26], skirt_long: [STARS, '#f0cf6a', 24], hat_cloth: [STARS, '#f0cf6a', 22] }, trim: ['#d9a93a', .022],
  },
  hedge: {
    swatch: ['#5c6b34', '#b4532a', '#d8a13a'],
    color: { hat_cloth: ['#6b4a2f'], hat_band: ['#d8a13a'], capelet: ['#c98f2c', '#7a3d1c'], turtleneck: ['#b4532a'], belt: ['#5b3720'], skirt: ['#5c6b34', '#39431f'], tights: ['#7d5a3c'], bootL: ['#80502c'], bootR: ['#80502c'] },
    pattern: { skirt: [PLAID, '#2f3d1d', 14], turtleneck: [STRIPES, '#e2a15a', 17], tights: [STRIPES, '#d9b98a', 15] },
  },
  field: {
    meshes: { tights: ['trousers'] }, short: true, swatch: ['#8a7650', '#dfe3cf', '#4f6b52'],
    color: { hat_cloth: ['#b79a63'], hat_band: ['#4f6b52'], turtleneck: ['#5d7f63'], belt: ['#6d4425'], trousers: ['#94805a', '#5f5236'], bootL: ['#6d4a2e'], bootR: ['#6d4a2e'] },
  },
  midwinter: {
    meshes: LONG, swatch: ['#a3202f', '#f4f1ea', '#2f5a48'],
    color: { hat_cloth: ['#a3202f'], hat_band: ['#f4f1ea'], capelet: ['#a3202f', '#f1e9dc'], turtleneck: ['#e9e4da'], belt: ['#3a2a24'], skirt_long: ['#a3202f', '#5e101b'], tights: ['#d9d2c8'], bootL: ['#4a2f27'], bootR: ['#4a2f27'] },
    pattern: { turtleneck: [SNOW, '#b5303d', 15] }, trim: ['#f7f4ee', .075],
  },
};

/** `patterned` recolours cloth from its rest position, so a pattern follows the cloth however she changes. */
export const PATTERN_LIB = `
  float around(vec3 p) { return atan(p.x, p.z) / 6.28318; }
  float pband(float x, float w) { float a = abs(fract(x) - .5), f = max(fwidth(x), .001); return 1. - smoothstep(w - f, w + f, a); }
  vec3 patterned(vec3 c, float kind, vec3 a, float n, vec3 p, float turn) {
    if (kind < 1.5) { vec2 q = vec2(turn * n, p.y * n * 1.05); float broad = pband(q.x, .22) + pband(q.y, .22), thin = max(pband(q.x + .5, .035), pband(q.y + .5, .035)); return mix(mix(c, a, broad * .42), vec3(.80, .55, .16), thin * .65); }
    if (kind > 2.5 && kind < 3.5) return mix(c, a, pband(p.y * n, .22));
    vec2 q = vec2(turn * n, p.y * n * .95); q.x += .5 * mod(floor(q.y), 2.) ; vec2 id = floor(q), f = fract(q) - .5; float r = fract(sin(dot(vec2(mod(id.x, n), id.y), vec2(41.3, 289.1))) * 4375.5);
    float size = mix(.10, .36, fract(r * 7.)), d; if (kind < 2.5) f += (vec2(fract(r * 17.), fract(r * 53.)) - .5) * 2. * max(0., .47 - size * 1.1);
    if (kind < 2.5) d = pow(abs(f.x), .55) + pow(abs(f.y), .55) - pow(size, .55) * 1.05; else { f = abs(f); d = min(min(max(f.x - .028, f.y - .30), max(f.y - .028, f.x - .30)), max(abs(f.x - f.y) - .035, f.x + f.y - .34)); r = 1.; }
    return mix(c, a, (1. - smoothstep(-.02, .02 + min(fwidth(d), .07), d)) * step(.45, r));
  }`;

/** On a sleeve, a print runs around the arm and along it, so whole motifs sit on it instead of being pulled across. */
export const SLEEVE_PRINT = `{ vec2 ar = arm(vRest); float turn_ = atan(vRest.x, vRest.z - .01) / 6.28318, n_ = uPatN; vec3 p_ = vRest;
  if (ar.y < .064 && ar.x > .04) { float sg = vRest.x < 0. ? -1. : 1.; vec3 q_ = vec3(vRest.x * sg - .135, vRest.y - 1.284, vRest.z - armZ(ar.x)); n_ = floor(uPatN * .42 + .5); turn_ = atan(q_.z, dot(q_.xy, vec2(.738, .674))) / 6.28318; p_.y = ar.x * .4063 * uPatN / n_; }
  diffuseColor.rgb = patterned(diffuseColor.rgb, uPat, uPatA, n_, p_, turn_); }`;

/** Stars placed one by one on the hat, each lying flat on the felt. Returns GLSL. */
export function hatStars(g: THREE.BufferGeometry): string {
  const p = g.attributes.position, n = g.attributes.normal, at: [THREE.Vector3, THREE.Vector3, number][] = []; let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 6000 && at.length < 34; k++) {
    const i = Math.floor(rnd() * p.count), c = new THREE.Vector3().fromBufferAttribute(p, i), m = new THREE.Vector3().fromBufferAttribute(n, i), size = .009 + .017 * rnd() ** 1.6, r = Math.hypot(c.x, c.z - .02);
    if (m.y < .05 || (c.y < 1.62 && r > .29) || at.some(([q,, s]) => q.distanceTo(c) < .034 + (s + size) * .9)) continue; at.push([c, m, size]);
  }
  const f = (v: THREE.Vector3) => `vec3(${v.toArray().map((x) => x.toFixed(4)).join()})`;
  return `{ float hs = 9.; ${at.map(([c, m, s]) => { const u = new THREE.Vector3(0, 1, 0).cross(m); if (u.lengthSq() < .02) u.set(1, 0, 0); u.normalize(); const v = m.clone().cross(u).normalize(); return `{ vec3 d = vRest - ${f(c)}; if (dot(d, d) < ${(s * s * 1.6).toFixed(6)}) hs = min(hs, pow(abs(dot(d, ${f(u)})) / ${s.toFixed(4)}, .55) + pow(abs(dot(d, ${f(v)})) / ${s.toFixed(4)}, .55)); }`; }).join(' ')} diffuseColor.rgb = mix(diffuseColor.rgb, uPatA, 1. - smoothstep(.98, 1.02 + min(fwidth(hs), .3), hs)); }`;
}
