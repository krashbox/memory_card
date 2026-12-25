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
    if (kind < 2.5) f += (vec2(fract(r * 17.), fract(r * 53.)) - .5) * .4; float size = mix(.10, .36, fract(r * 7.)), d;
    if (kind < 2.5) d = pow(abs(f.x), .55) + pow(abs(f.y), .55) - pow(size, .55) * 1.05; else { f = abs(f); d = min(min(max(f.x - .028, f.y - .30), max(f.y - .028, f.x - .30)), max(abs(f.x - f.y) - .035, f.x + f.y - .34)); r = 1.; }
    return mix(c, a, (1. - smoothstep(-.02, .02 + fwidth(d), d)) * step(.45, r));
  }`;
