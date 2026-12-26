import * as THREE from 'three';
import clothPng from './cloth.png?url';

/**
 * Fine detail for cloth and leather, designed in Material Maker (tools/materials, tools/cloth.py): red wool, green leather, blue cotton.
 * Each averages to mid grey, so from across the room it fades into the plain painted colour and only shows up close.
 */
const map = new THREE.TextureLoader().load(clothPng); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
// Until it has loaded (and if it never does) the clothes are simply plain.
export const clothUniforms: Record<string, THREE.IUniform> = { uCloth: { value: map }, uGrain: { value: 0 } };
map.onUpdate = () => { if (map.image) clothUniforms.uGrain.value = 1; };

/** The texture is laid on from three sides at her resting shape, so it has no seams and stretches when she does. */
export const GRAIN_LIB = `
  vec3 clothAt(vec3 p, float size) {
    vec3 w = abs(cross(dFdx(vRest), dFdy(vRest))); w = pow(w / max(max(w.x, max(w.y, w.z)), 1e-20), vec3(4.)); w /= w.x + w.y + w.z; p /= size;
    return texture2D(uCloth, p.zy).rgb * w.x + texture2D(uCloth, p.xz).rgb * w.y + texture2D(uCloth, p.xy).rgb * w.z - .5;
  }`;
const lay = (channel: string, size: number, amount: number, broad = 0) => `if (uGrain > 0.) { diffuseColor.rgb *= 1. + ${amount.toFixed(3)} * clothAt(vRest, ${size.toFixed(3)}).${channel}${broad ? ` + ${broad.toFixed(3)} * (texture2D(uCloth, vec2(vRest.x + vRest.z, vRest.y) / ${(size * 7.3).toFixed(3)}).r - .5)` : ''}; }`;
export const GRAIN: Record<string, string | undefined> = { cloth: lay('r', .085, .24, .09), capelet: lay('r', .085, .24, .09), ribbon: lay('b', .060, .16), knit: lay('r', .050, .18, .07), leather: lay('g', .055, .36), boot: lay('g', .060, .36), indigo: lay('b', .055, .20) };
