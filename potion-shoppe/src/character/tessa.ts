import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FacePainter, SKIN } from './face';
import { Rig } from './rig';
import { FABRICS, FABRIC_OF, FOLD_LIB, FOLDS } from './fabric';
import { outlineMaterial, toonMaterial, type ToonOptions } from './toon';
import { GARMENTS, type GarmentId } from '../sim/garments';
import { outfitById, type OutfitId } from '../sim/outfits';
import { LOOKS, PATTERN_LIB, SLEEVE_PRINT, hatStars } from './looks';
import { BodyShape } from './body';
import { Fur } from './fur';
import { Soft } from './soft';
import { Wings } from './wings';
import { fetchBytes } from '../bytes';
import { gunzip, unpack } from './unpack';
import packUrl from './tessa.pack?url';
import { GRAIN, GRAIN_LIB, clothUniforms as grainUniforms } from './cloth';

export type { GarmentId };
/** Mesh names that make up each separately removable garment in her everyday outfit. Others are named in looks.ts. */
export const GARMENT_MESHES: Record<GarmentId, string[]> = {
  hat: ['hat_cloth', 'hat_band'], capelet: ['capelet', 'clasp'], turtleneck: ['turtleneck'],
  belt: ['belt', 'belt_buckle'], skirt: ['skirt', 'skirt_loops', 'skirt_lining'], tights: ['tights'], bootL: ['bootL'], bootR: ['bootR'],
};
export const SOLE = 0.024;

/** Colours each garment mesh takes on in the two magical outfits: [front, back]. */
const COSTUMES: Record<'gothic' | 'summer', Record<string, [string, string?]>> = {
  gothic: { hat_cloth: ['#191420'], hat_band: ['#9e1734'], capelet: ['#191420', '#8f1531'], clasp: ['#c3c8d4'], turtleneck: ['#4a1022'], belt: ['#151018'], belt_buckle: ['#c3c8d4'], skirt: ['#191420', '#3a0c1a'], skirt_loops: ['#191420'], skirt_lining: ['#2a0a14'], tights: ['#4a3644'], bootL: ['#1d1822'], bootR: ['#1d1822'], earrings: ['#c3c8d4'] },
  summer: { hat_cloth: ['#ecd092', '#d9b873'], hat_band: ['#ef6f5c'], turtleneck: ['#fbf3e2'], belt: ['#b9824d'], belt_buckle: ['#e0ac45'], skirt: ['#4fb0c4', '#3a8ea3'], skirt_loops: ['#4fb0c4'], skirt_lining: ['#2f7688'] },
};
/** A third, lighter tone where cloth faces the light squarely. */
const LIFT = 'outgoingLight *= 1. + .15 * smoothstep(.80, .84, dot(normalize(vToonN), normalize(vec3(.42, .58, .70)))) * litK;';
/** A worn hat presses the hair flat, so none of it stands through the crown. Same place and turn as in tools/build_tessa.py. */
/** Under a hat, the ears start exactly at the brim: whatever would come out below it is drawn up onto it. Each uBrim is the brim's plane, seen from that ear. */
const ROOT = `{ vec4 br = transformed.x > 0. ? uBrimL : uBrimR; float sd = sign(transformed.x), lack = br.w - dot(br.xyz, transformed - vec3(sd * .080, 1.56, .030)); vec3 ax = vec3(sd * .27, 1., 0.); if (br.y > 0. && lack > 0.) transformed += ax * lack / dot(br.xyz, ax); }`;
const PRESS = `if (uHat > 0.) { mat3 ht = mat3(.98877, -.146, -.03188, .14944, .96601, .21095, 0., -.21335, .97698); vec3 hp = (transformed - vec3(0., 1.563, .02)) * transpose(ht); float up = smoothstep(-.030, .004, hp.y), hk = length(hp.xz / vec2(.0985, .1095)), hm = .93 * mix(1., .52, clamp(hp.y / .170, 0., 1.)); if (hk > hm) hp.xz *= mix(1., (hm - .02 * smoothstep(1.35, 1., hk)) / hk, up * uHat); transformed = vec3(0., 1.563, .02) + hp * ht; }`;
const TUCK = 'transformed -= normal * uTuck * (uShort > .5 && abs(position.x) > .15 ? smoothstep(.350, .325, dot(vec2(abs(position.x), position.y) - vec2(.135, 1.284), vec2(1.660, -1.817))) * 1.7 : 1.) * (abs(position.x) > .15 ? smoothstep(.900, .800, dot(vec2(abs(position.x), position.y) - vec2(.135, 1.284), vec2(1.660, -1.817))) : 1.);', TUCK_LEGS = 'float tv = position.x > 0. ? uToes.x : uToes.y; transformed -= normal * uTuck * (tv > 0. ? smoothstep(-.012, .004, (tv < 1. ? mix(.196, .138, tv) : mix(.138, .030, tv - 1.)) - position.z) : 1.) * (uHose > .5 || (position.x > 0. ? uShod.x : uShod.y) > .5 ? 1. : smoothstep(.10, .17, position.y));';
const SEAMS = 'if (uGloss > 0.) { float sm = min(abs(vRest.x), abs(abs(vRest.x) - .105 - .02 * vRest.y)), sw = .0011 + fwidth(vRest.x) * .5, st = step(.35, fract(vRest.y * 70.)); diffuseColor.rgb *= 1. - .38 * uGloss * st * (1. - smoothstep(sw, sw * 2., sm)); }';
/** Lines between the stomach muscles. */
/** Stomach muscles as drawn shade: three pairs of rounded blocks, each dark along its lower edge, a tapering centre line and a soft flank. */
/** Drawn definition on strong arms: under the shoulder cap, between biceps and triceps, above the elbow crease, and down the forearm. */
const ARMS = `if (uAbs.x > 0. && abs(vRest.x) > .13) { vec3 q = vec3(abs(vRest.x), vRest.yz), e = vec3(.738, .674, 0.), a = q - vec3(.135, 1.284, .021), b = q - vec3(.296, 1.109, .025); float k = min(uAbs.x, 1.) * (1. - uRound.x), s = 0., u = dot(a, vec3(.677, -.736, .017)), v = dot(b, vec3(.514, -.568, .641)), w;
  if (v < .012) { float f = atan(a.z - .017 * u, dot(a, e)), ew = max(fwidth(u), 1e-5);
    float cap = clamp(1. - pow((f - .15) / 1.75, 2.), 0., 1.), d = u - .040 - .088 * pow(cap, 2.2); w = .0085 * cap; s = max(s, smoothstep(-ew, ew, d) * smoothstep(-ew, ew, w - d) * step(.001, cap));
    float t = clamp((u - .118) / .098, 0., 1.), g = (f - .02 - .22 * sin(t * 3.1)) * .045; w = .0044 * sin(t * 3.1416); s = max(s, smoothstep(-ew, ew, w - abs(g)) * step(.001, t) * step(t, .999));
    float c = clamp(1. - pow((f - 1.45) / .95, 2.), 0., 1.), h = u - .205 - .014 * c; w = .0060 * c; s = max(s, smoothstep(-ew, ew, h) * smoothstep(-ew, ew, w - h) * step(.001, c)); }
  else { float f = atan(dot(b, vec3(-.432, .473, .766)), dot(b, e)), ew = max(fwidth(v), 1e-5), t = clamp((v - .020) / .130, 0., 1.), g = (f - 1.15 + 1.0 * t) * .036; w = .0042 * sin(t * 3.1416) * (1.2 - .5 * t); s = max(s, smoothstep(-ew, ew, w - abs(g)) * step(.001, t) * step(t, .999)); }
  diffuseColor.rgb *= mix(vec3(1.), vec3(.885, .755, .70), s * k); }`;
const ABS = `if (uAbs.x > 0. && vRest.z > .03 && vRest.y > .95 && vRest.y < 1.19) { float ak = min(uAbs.x, 1.) * (1. - uRound.x), ax = abs(vRest.x), af = max(fwidth(vRest.y), 1e-5), l = 0.;
  for (int i = 0; i < 3; i++) { float f = float(i); vec2 ac = vec2(.0265 - .0010 * f, 1.137 - .0475 * f + ax * .16), ar = vec2(.0235, .0225 + .0015 * f), a1 = abs((vec2(ax, vRest.y) - ac) / ar), a2 = abs((vec2(ax, vRest.y) - ac - vec2(.0022, .0025 + .0045 * ak)) / ar);
    float e1 = pow(a1.x, 3.) + pow(a1.y, 3.), e2 = pow(a2.x, 3.) + pow(a2.y, 3.); l = max(l, clamp(.5 + (1. - e1) / max(fwidth(e1), 1e-4), 0., 1.) * clamp(.5 + (e2 - 1.) / max(fwidth(e2), 1e-4), 0., 1.)); }
  float cw = .0024 * ak * smoothstep(1.175, 1.13, vRest.y) * smoothstep(.985, 1.03, vRest.y); l = max(l, clamp(.5 + (cw - ax) / af, 0., 1.) * step(.0002, cw));
  float fw = .0050 * ak * smoothstep(1.165, 1.10, vRest.y) * smoothstep(.975, 1.04, vRest.y), fx = abs(ax - .0575 - (vRest.y - 1.05) * .16 + 2.2 * (vRest.y - 1.05) * (vRest.y - 1.05)); l = max(l, clamp(.5 + (fw - fx) / af, 0., 1.) * step(.0002, fw));
  diffuseColor.rgb *= mix(vec3(1.), vec3(.905, .800, .752), l * smoothstep(0., .25, ak)); }`;
const EXTRA = Object.values(LOOKS).flatMap((l) => Object.entries(l.meshes ?? {}) as [GarmentId, string[]][]);
const SUMMER_OFF: GarmentId[] = ['capelet', 'tights', 'bootL', 'bootR'];
/** With nothing over them, the legs of the shorts come down toward the knee as she sits, so a folded thigh never leaves them looking short. */
const LONGER = 'transformed += aLower * uLower;', HAS_LOWER = <M extends THREE.Material>(m: M): M => { const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.vertexShader = 'attribute vec3 aLower;\n' + s.vertexShader; }; return m; };
/** For each point on the legs of the shorts, the way down to where it lies once they are longer: at the same place round the leg, just clear of the skin. */
function lowerHem(shorts: THREE.BufferGeometry, legs: THREE.BufferGeometry) {
  const p = shorts.attributes.position, q = legs.attributes.position, out = new Float32Array(p.count * 3), axis = (y: number) => { const t = THREE.MathUtils.clamp((y - .484) / .42, 0, 1); return [.122 - .030 * t, .045 - .015 * t]; }, skin: number[][] = [];
  for (let i = 0; i < q.count; i++) { const y = q.getY(i); if (y < .53 || y > .70) continue; const [cx, cz] = axis(y), x = Math.abs(q.getX(i)) - cx, z = q.getZ(i) - cz; skin.push([y, Math.atan2(x, z), Math.hypot(x, z)]); }
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), u = (.765 - y) / .090; if (u <= 0) continue;
    const s = p.getX(i) < 0 ? -1 : 1, [cx, cz] = axis(y), x = Math.abs(p.getX(i)) - cx, z = p.getZ(i) - cz, a = Math.atan2(x, z), to = y - .095 * Math.min(u, 1.05) ** 1.4; let r = 0, w = 0;
    for (const [sy, sa, sr] of skin) { const dy = (sy - to) / .012; if (Math.abs(dy) > 2.5) continue; const da = Math.atan2(Math.sin(sa - a), Math.cos(sa - a)) / .16; if (Math.abs(da) > 2.5) continue; const k = Math.exp(-dy * dy - da * da); r += sr * k; w += k; }
    const [tx, tz] = axis(to), was = Math.hypot(x, z), far = w > 1e-3 ? THREE.MathUtils.lerp(was, r / w + .0055, Math.min(1, u * 1.6)) : was; out.set([s * (tx + Math.sin(a) * far) - p.getX(i), to - y, tz + Math.cos(a) * far - p.getZ(i)], i * 3);
  }
  shorts.setAttribute('aLower', new THREE.BufferAttribute(out, 3));
}
/** Whole-body changes of substance, applied to skin, hair and clothes alike so she always reads as one figure. */
const FORMS = `
  if (uGel > .001) { vec3 gn = normalize(vToonN); float gf = 1. - abs(dot(gn, normalize(vToonV))), lum = dot(outgoingLight, vec3(.3, .6, .1));
    vec3 gc = mix(vec3(.02, .25, .24), vec3(.46, .97, .74), clamp(sqrt(lum) * 1.05, 0., 1.)); gc = mix(gc, vec3(.70, 1., .88), smoothstep(.55, .95, gf));
    float bub = length(fract(vRest * vec3(17., 15., 17.) - vec3(0., uTime * .35, 0.)) - .5); gc += .16 * smoothstep(.20, .15, bub) - .10 * smoothstep(.13, .10, bub);
    gc += .55 * smoothstep(.93, .95, dot(gn, normalize(vec3(-.35, .6, .7)))); outgoingLight = mix(outgoingLight, gc, uGel * .92); }
  if (uCrystal > .001) { vec3 cs = vec3(vRest.x + vRest.y * .62, vRest.y * .8 - vRest.x * .7, vRest.z + vRest.y * .2 + .0385) * 13.; vec3 ci = floor(cs), cf = fract(cs); ci += step(1., cf.x + cf.y) * .37; vec3 ch = fract(sin(vec3(dot(ci, vec3(12.9, 78.2, 37.7)), dot(ci, vec3(39.3, 11.1, 83.1)), dot(ci, vec3(73.1, 52.2, 9.2)))) * 43758.5) - .5;
    vec3 cn = normalize(normalize(vToonN) + ch * .8); float cd = max(0., dot(cn, normalize(vec3(.35, .6, .72)))), lum = dot(outgoingLight, vec3(.3, .6, .1));
    vec3 cc = mix(vec3(.12, .27, .56), vec3(.72, .90, 1.), clamp(cd * .55 + lum * .55, 0., 1.)) + pow(cd, 16.) * .45; cc += .08 * vec3(sin(ch.x * 19. + vToonV.x * 9.), sin(ch.y * 19. + 2. + vToonV.y * 9.), sin(ch.z * 19. + 4.));
    cc += step(.965, fract(ch.x * 7. + uTime * .23)) * .55; outgoingLight = mix(outgoingLight, cc, uCrystal * SOLID); }
  if (uStone > .001) { float edge = uStone * 1.95 - .03 + sin(vRest.x * 37. + vRest.z * 23.) * .018 + sin(vRest.x * 91.) * .006, st = smoothstep(.004, -.004, vRest.y - edge), lum = dot(outgoingLight, vec3(.3, .6, .1));
    vec3 sq = vRest * 9. + vec3(sin(vRest.y * 21.), sin(vRest.z * 17. + vRest.x * 13.), sin(vRest.x * 19.)) * .55; float vein = abs(sin(sq.x * 1.7 + sq.y * 1.1 + sq.z * 1.9));
    // Carved, not airbrushed: a shadow, a body tone and a light, with the folds, strands and eyes she is drawn with cut into it.
    float sd = dot(normalize(vToonN), normalize(vec3(.35, .6, .72))), sw = max(fwidth(sd), .004), cut = clamp(dot(diffuseColor.rgb, vec3(.3, .6, .1)) / max(dot(BASE_TONE, vec3(.3, .6, .1)), 1e-3), .42, 1.12);
    vec3 mc = mix(vec3(.36, .36, .43), vec3(.76, .75, .73), smoothstep(.16 - sw, .16 + sw, sd)); mc = mix(mc, vec3(.93, .92, .88), smoothstep(.74 - sw, .74 + sw, sd)) * mix(1., cut, .75) * CLOTH_TONE;
    float vw = fwidth(vein) + .004, v2 = abs(sin(sq.y * 2.3 - sq.x * 1.4)); mc *= mix(.80, 1., smoothstep(.030 - vw, .030 + vw, vein * (1. + .7 * sin(sq.x * 3.)))) * mix(.93, 1., smoothstep(.012, .012 + fwidth(v2) + .004, v2)); mc = mix(mc, vec3(1., .96, .86), .5 * (1. - smoothstep(.0, .012, abs(vRest.y - edge))) * step(uStone, .97));
    outgoingLight = mix(outgoingLight, mc, st); }`;

let bytes: Promise<ArrayBuffer> | null = null;
/** Meshes that hang and swing. */
const HANGING = ['capelet', 'skirt', 'skirt_lining', 'skirt_long', 'skirt_long_lining'];

const scratch = new THREE.Vector3();
export class Tessa {
  readonly group = new THREE.Group();
  readonly face = new FacePainter();
  /** The head's own directions, so drawn face shadows follow the light. */ readonly headX = { value: new THREE.Vector3(1, 0, 0) }; readonly headZ = { value: new THREE.Vector3(0, 0, 1) };
  readonly meshes: Record<string, THREE.SkinnedMesh> = {};
  readonly outlines: Record<string, THREE.SkinnedMesh> = {};
  readonly hairColor = { value: new THREE.Color('#3444ac') };
  readonly glow = { value: 0 };
  /** Substance: 0..1 each. Stone climbs from the feet. */
  /** What her outlines turn to along with the rest of her. */ private ink = { value: new THREE.Vector4() };
  inked(stone: number, gel: number, crystal: number) { const k = Math.max(stone, gel, crystal), c = k === stone ? [.10, .10, .13] : k === gel ? [.01, .16, .15] : [.07, .13, .34]; this.ink.value.set(c[0], c[1], c[2], k * .9); }
  readonly form = { stone: { value: 0 }, gel: { value: 0 }, crystal: { value: 0 } };
  readonly wings = new Wings();
  /** Per-garment damage and tension, read by the cloth shaders. */
  readonly cloth = Object.fromEntries(GARMENTS.map((g) => [g, { tear: { value: 0 }, taut: { value: 0 } }])) as Record<GarmentId, { tear: { value: number }; taut: { value: number } }>;
  private outfit: 'gothic' | 'summer' | null = null; private outfitMix = { value: 0 }; private gothic = { value: 0 }; private short = { value: 0 };
  /** Holes at the toes of the stockings: her left, her right. */
  readonly toes = { value: new THREE.Vector2() };
  /** The chosen outfit's colours and pattern, per mesh. */
  private pattern: Record<string, { kind: { value: number }; color: { value: THREE.Color }; count: { value: number } }> = {};
  private trim = { width: { value: 0 }, color: { value: new THREE.Color() } };
  private plain: Record<string, { front: THREE.Color; back: THREE.Color }> = {};
  private look: OutfitId = 'witch';
  private tint: Record<string, { alt: { value: THREE.Color }; altBack: { value: THREE.Color } }> = {};
  /** How many times thinner than herself she is, front to back. */ readonly thin = { value: 1 };
  /** How far hair is drawn in front of the cape it lies on, in world metres. */ readonly nearer = { value: .024 };
  /** The same for a raised forearm, which comes out in front of the cape: x her left, y her right. */ readonly raised = { value: new THREE.Vector2() };
  /** The same for the crop top and shorts once nothing covers them, so that skin swelling beneath never shows through along an edge. */ readonly under: Record<string, { value: number; top?: number; arms?: { value: THREE.Vector2 } }> = { turtleneck: { value: 0, top: -1, arms: this.raised }, skin_hands: { value: 0, top: -1, arms: this.raised }, skin_torso: { value: 0, top: -1, arms: this.raised }, bra: { value: 0 }, shorts: { value: 0 }, /** over one leg much bigger than the other */ skirt: { value: 0, top: .97 }, /** knees under a long skirt */ tights: { value: 0, top: 0 }, skin_legs: { value: 0, top: 0 } };
  /** Where her arms are, filled in by the cloth. */ readonly arms: Record<string, THREE.IUniform> = {};
  readonly brim = { uBrimL: { value: new THREE.Vector4() }, uBrimR: { value: new THREE.Vector4() } };
  private pressed = { value: 1 }; /** Feet inside boots, so a stocking never pokes out of one. */ private shod = { value: new THREE.Vector2(1, 1) };
  /** 1 while real tights cover her feet; trousers stop at the ankle and leave them alone. */
  private hose = { value: 0 };
  /** How far the legs of the shorts have come down, 0 to 1. */ readonly lower = { value: 0 }; /** how far she is down on the floor */ low = 0;
  private tuck = { torso: { value: 0 }, legs: { value: 0 } };
  /** Lets the skirt out over a round middle, so nothing beneath pushes through it. */
  readonly puff = { value: 0 };
  readonly worn: Record<GarmentId, boolean> = { hat: true, capelet: true, turtleneck: true, belt: true, skirt: true, tights: true, bootL: true, bootR: true };
  /** Roundness and muscle, which reshape the body and everything over it. */
  readonly body = new BodyShape();
  /** How much of a parade balloon she is: glossy skin and stitched seams. */
  readonly gloss = { value: 0 };
  readonly fur!: Fur;
  /** Movement of the hanging garments, shared by cloth, outline and shadow. */
  readonly drop: Record<string, Record<string, THREE.IUniform>> = Object.fromEntries(HANGING.map((n) => [n, {}]));
  soft!: Soft;
  rig!: Rig;

  static async load(): Promise<Tessa> {
    const t = new Tessa();
    const data = await (bytes ??= fetchBytes(packUrl).then(gunzip).then(unpack));
    const gltf = await new GLTFLoader().parseAsync(data.slice(0), '');
    t.build(gltf.scene);
    return t;
  }

  private build(scene: THREE.Object3D) {
    const skinned: THREE.SkinnedMesh[] = [];
    scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh); });
    const skeleton = skinned[0].skeleton;
    const root = skeleton.bones[0];
    this.group.add(root);
    root.updateMatrixWorld = () => {};       // Rig.write owns every bone matrix.
    this.rig = new Rig(skeleton);
    const owner = (n: string) => GARMENTS.find((g) => GARMENT_MESHES[g].includes(n) || EXTRA.some(([k, l]) => k === g && l.includes(n)));
    for (const src of skinned) {
      const name = src.name, matName = (src.material as THREE.Material).name;
      const g = owner(name), { mat, ink, inkScale, cloth } = this.material(matName, name, src.geometry, g);
      if (src.geometry.attributes.uv) (mat as THREE.MeshToonMaterial).defines = { ...(mat as THREE.MeshToonMaterial).defines, TOON_UV: '', USE_UV: '' };
      const shaped = this.body.affects(name); if (shaped) this.body.prepare(name, src.geometry, skeleton.bones.map((b) => b.name));
      if (name === 'shorts') { HAS_LOWER(mat); lowerHem(src.geometry, skinned.find((m) => m.name === 'skin_legs')!.geometry); }
      const mesh = new THREE.SkinnedMesh(src.geometry, mat); if (shaped) mesh.customDepthMaterial = this.drop[name] ? this.body.hanging(this.drop[name]) : this.body.depth;
      mesh.name = name; mesh.bind(skeleton, new THREE.Matrix4()); mesh.bindMode = 'detached';
      mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = !['face', 'ears', 'hair', 'earrings'].includes(name);
      this.group.add(mesh); this.meshes[name] = mesh;
      if (name === 'face') { const head = skeleton.bones.find((b) => b.name === 'head')!; mesh.onBeforeRender = () => head.matrixWorld.extractBasis(this.headX.value, scratch, this.headZ.value); }
      if (ink) {
        const o = new THREE.SkinnedMesh(src.geometry, outlineMaterial(ink, inkScale ?? 1, cloth, shaped ? this.body.uniforms : undefined, { drop: this.drop[name], nearer: name === 'hair' ? this.nearer : this.under[name], arms: name === 'hair' ? this.arms : undefined, ink: this.ink }, name === 'skin_hands' ? .15 : 1));
        if (name === 'shorts') HAS_LOWER(o.material as THREE.Material);
        o.bind(skeleton, new THREE.Matrix4()); o.bindMode = 'detached'; o.frustumCulled = false;
        this.group.add(o); this.outlines[name] = o;
      }
    }
    (this as { fur: Fur }).fur = new Fur(this, skeleton); this.group.add(this.fur.group);
    this.group.add(this.wings.group);
    for (const n of [...Object.values(GARMENT_MESHES), ...EXTRA.map(([, l]) => l)].flat()) if (!this.meshes[n]) throw new Error(`Character model is missing "${n}"`);
    this.soft = new Soft(this); this.applyGarments(); this.setCat(false);
  }

  private material(matName: string, mesh: string, source: THREE.BufferGeometry, g?: GarmentId): { mat: THREE.Material; ink?: string; inkScale?: number; cloth?: Parameters<typeof outlineMaterial>[2] } {
    const tint = (this.tint[mesh] = { alt: { value: new THREE.Color() }, altBack: { value: new THREE.Color() } }), fabric = g && FABRICS[FABRIC_OF[mesh]];
    const shineUniforms: Record<string, THREE.IUniform> = { uGlow: this.glow, uGel: this.form.gel, uCrystal: this.form.crystal, uStone: this.form.stone, uAlt: tint.alt, uAltBack: tint.altBack, uAltMix: this.outfitMix, uGloss: this.gloss, uAbs: this.body.uniforms.uBuild, uGothic: this.gothic };
    const clothUniforms: Record<string, THREE.IUniform> = g ? { uTear: this.cloth[g].tear, uTaut: this.cloth[g].taut, uShort: this.short, uPuff: this.puff, uToes: this.toes, uShod: this.shod, uLower: this.lower } : {}, cloth0 = fabric ? { fabric, uniforms: clothUniforms } : undefined;
    const tucked = mesh === 'skin_torso' ? this.tuck.torso : mesh === 'skin_legs' ? this.tuck.legs : null, cloth = tucked ? { fabric: { hole: 'float h = -1.;', displace: mesh === 'skin_legs' ? TUCK_LEGS : TUCK }, uniforms: { uTuck: tucked, uToes: this.toes, uShod: this.shod, uHose: this.hose, uShort: this.short, uTear: { value: 0 } } } : mesh === 'hair' ? { fabric: { hole: 'float h = -1.;', displace: PRESS }, uniforms: { uHat: this.pressed, uTear: { value: 0 } } } : mesh === 'cat_ears' ? { fabric: { hole: 'float h = -1.;', displace: ROOT }, uniforms: { ...this.brim, uTear: { value: 0 } } } : mesh === 'shorts' ? { fabric: { hole: 'float h = -1.;', displace: LONGER }, uniforms: { uLower: this.lower, uTear: { value: 0 } } } : cloth0;
    const rim = 'outgoingLight += uGlow * vec3(.62,.72,.95) * (.09 + pow(1. - abs(dot(normalize(vToonN), normalize(vToonV))), 2.) * .9);';
    const gloss = 'if (uGloss > 0.) { vec3 bn = normalize(vToonN); float hi = smoothstep(.976, .984, dot(bn, normalize(vec3(-.42, .60, .68)))) + .7 * smoothstep(.992, .996, dot(bn, normalize(vec3(-.62, .34, .70)))); outgoingLight += uGloss * hi * (vec3(.09) + diffuseColor.rgb * .28); }';
    const dress = g || mesh === 'earrings' ? 'if (uAltMix > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, gl_FrontFacing ? uAlt : uAltBack, uAltMix);' : '';
    const pat = (this.pattern[mesh] = { kind: { value: 0 }, color: { value: new THREE.Color() }, count: { value: 1 } }), patUniforms: Record<string, THREE.IUniform> = fabric ? { uPat: pat.kind, uPatA: pat.color, uPatN: pat.count, uTrimW: this.trim.width, uTrimC: this.trim.color } : {};
    const patterned = fabric ? 'if (uPat > .5 && gl_FrontFacing) ' + (mesh === 'turtleneck' ? SLEEVE_PRINT : mesh === 'hat_cloth' ? hatStars(source) : 'diffuseColor.rgb = patterned(diffuseColor.rgb, uPat, uPatA, uPatN, vRest, around(vRest));') : '', edge = 'if (uTrimW > 0. && vToonUv.y > 1. - uTrimW) diffuseColor.rgb = mix(uTrimC, diffuseColor.rgb, uAltMix);';
    const grain = GRAIN[matName];
    const T = (o: ToonOptions) => toonMaterial({ nearer: this.under[mesh], thin: this.thin, ...o, drop: this.drop[mesh], body: this.body.affects(mesh) ? this.body.uniforms : undefined, lib: (fabric ? PATTERN_LIB + FOLD_LIB : '') + (grain ? GRAIN_LIB : '') || undefined, fragment: patterned + dress + (grain ?? '') + (o.fragment ?? '') + (FOLDS[mesh] ?? '') + (['face', 'hair', 'earrings'].includes(mesh) ? '' : SEAMS) + (mesh === 'skin_torso' ? ABS : ''), fabric, displace: tucked ? (mesh === 'skin_legs' ? TUCK_LEGS : TUCK) : mesh === 'bra' ? 'transformed -= normal * uTuck * 1.6 * smoothstep(1.25, 1.31, position.y);' : mesh === 'shorts' ? LONGER : o.displace, uniforms: { ...o.uniforms, ...(mesh === 'bra' ? { uTuck: this.tuck.torso } : {}), ...(mesh === 'shorts' ? { uLower: this.lower } : {}), ...shineUniforms, ...clothUniforms, ...patUniforms, ...(grain ? grainUniforms : {}), ...(mesh === 'skin_torso' ? { uRound: this.body.uniforms.uBallA } : {}), ...(tucked ? { uTuck: tucked, uToes: this.toes, uShod: this.shod, uHose: this.hose, uShort: this.short } : {}) }, post: (o.post ?? '') + gloss + rim + FORMS.replace('CLOTH_TONE', matName === 'indigo' ? 'vec3(.70, .70, .76)' : 'vec3(1.)').replace('SOLID', mesh === 'face' ? '.70' : '.94').replace('BASE_TONE', matName === 'fur' || mesh === 'hair' ? 'uHair' : 'diffuse') });
    const fresnel = 'float fres = 1. - abs(dot(normalize(vToonN), normalize(vToonV)));';
    const fold = 'diffuseColor.rgb *= mix(1., .78, smoothstep(.50, .50 + max(fwidth(vToonUv.x), .02), vToonUv.x)) * mix(1., .86, smoothstep(.86, .86 + max(fwidth(vToonUv.x), .02), vToonUv.x));';
    const trim = 'if (uGothic * uAltMix > 0. && vToonUv.y > .955) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34, .012, .045), uAltMix);';
    const all: Record<string, () => { mat: THREE.Material; ink?: string; inkScale?: number }> = {
      skin: () => ({ mat: T({ color: mesh === 'ears' ? '#f3bd9f' : SKIN, ...(mesh === 'skin_torso' ? { fragment: `${ARMS} if (vRest.z > .02) { vec2 nd = (vRest.xy - vec2(0., 1.046)) / vec2(.0042, .0062); float nr = length(nd), nu = length(nd - vec2(.10, -.42)), nw = max(fwidth(nr), 1e-4); diffuseColor.rgb *= mix(vec3(1.), vec3(.80, .62, .57), smoothstep(1. + nw, 1. - nw, nr) * smoothstep(.86 - nw, .86 + nw, nu) * (1. - smoothstep(.4, 1.4, nw))); }` } : {}), ...(mesh === 'skin_legs' ? { fragment: `if (vRest.y < .11) { vec2 fq = vec2(abs(vRest.x), vRest.z);      // toenails, and the round of the ankle bone
          ${[[.1395, .1800, .0066, .0078], [.1575, .1812, .0037, .0046], [.1722, .1738, .0035, .0043], [.1858, .1638, .0033, .0040], [.1985, .1500, .0030, .0036]].map(([x, z, a, b]) => `{ vec2 nd = (fq - vec2(${x}, ${z.toFixed(4)})) / vec2(${a}, ${b}); float nr = pow(pow(abs(nd.x), 2.6) + pow(abs(nd.y), 2.6), .3846), nw = max(fwidth(nr), 1e-4), on = step(.0118, vRest.y); diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * vec3(.84, .60, .56), diffuse * vec3(1.02, .93, .95) + vec3(.02, .02, .03), 1. - smoothstep(.86 - nw, .86 + nw, nr)), (1. - smoothstep(1. - nw, 1. + nw, nr)) * on * (1. - smoothstep(.25, .8, nw))); }`).join('\n          ')}
          float tn = 0., tw = fwidth(fq.x); ${[[.1435, .1545], [.1555, .1580], [.1680, .1615], [.1800, .1650]].map(([a, b]) => `tn = max(tn, 1. - smoothstep(.0011, .0011 + tw * 1.5 + .0004, abs(fq.x - mix(${b}, ${a}, clamp((fq.y - .060) / .070, 0., 1.)))));`).join(' ')} diffuseColor.rgb *= mix(vec3(1.), vec3(.940, .868, .838), tn * smoothstep(.078, .092, fq.y) * (1. - smoothstep(.116, .128, fq.y)) * step(.022, vRest.y) * (1. - smoothstep(.0012, .003, tw)));      // the cords along the top
          vec2 ad = (vRest.zy - vec2(.022, .073)) / .0125; float ar = length(ad), ab = length(ad - vec2(.10, .30)), aw = max(fwidth(ar), 1e-4); diffuseColor.rgb *= mix(vec3(1.), vec3(.905, .800, .752), smoothstep(1. + aw, 1. - aw, ar) * smoothstep(.96 - aw, .96 + aw, ab) * step(abs(vRest.z - .022), .03) * step(.02, abs(abs(vRest.x) - .154))); }` } : {}), shade: [1.16, 1.0, .92], bias: mesh === 'ears' ? .55 : 0,
        // the jaw always throws a drawn shadow down the neck, deeper on the side away from the window
        post: mesh === 'skin_neck' ? 'float nj = vRest.y - (1.391 + .16 * vRest.x + 2.6 * vRest.x * vRest.x), nl = clamp(reflectedLight.directDiffuse.g / max(diffuseColor.g * .30, 1e-3), 0., 1.); outgoingLight *= mix(vec3(1.), vec3(.905, .800, .752), clamp(.5 + nj / max(fwidth(nj), 1e-5), 0., 1.) * nl);' : undefined }), ink: '#7a3d33', inkScale: .85 }),
      face: () => ({
        // The face is never shaded by its own bumps: its shadows are drawn shapes that follow the light.
        mat: T({ color: SKIN, flat: true, vertexColors: true, uniforms: { uFace: { value: this.face.texture }, uHeadX: this.headX, uHeadZ: this.headZ, uHat: this.pressed },
          fragment: 'vec4 fp = texture2D(uFace, vToonUv); diffuseColor.rgb = vToonUv.y > 0. ? fp.rgb : diffuse;',
          post: `{ float fk = 0., ft = -1.;
            #if NUM_DIR_LIGHTS > 0
            vec3 fl = directionalLights[0].direction; float fx = dot(fl, normalize((viewMatrix * vec4(uHeadX, 0.)).xyz)), fz = dot(fl, normalize((viewMatrix * vec4(uHeadZ, 0.)).xyz)), fa = degrees(atan(fx, fz));
            ft = (fa - vColor.g * 180.) / 180.; fk = clamp(.5 + ft / max(fwidth(ft), 1e-4), 0., 1.);
            #endif
            float fh = vColor.r - .5; fk = max(fk, clamp(.5 + fh / max(fwidth(fh), 1e-4), 0., 1.));
            float fb = vRest.y - 1.4100 - .142 + 5.5 * vRest.x * vRest.x; fk = max(fk, uHat * clamp(.5 + fb / max(fwidth(fb), 1e-5), 0., 1.));
            // skin glows a little where light gives way to shade
            float fe = 0.;
            #if NUM_DIR_LIGHTS > 0
            fe = smoothstep(-.026, 0., ft) * (1. - fk);
            #endif
            outgoingLight *= mix(vec3(1.), vec3(.905, .800, .752), fk) * mix(vec3(1.), vec3(1.0, .905, .850), fe); }` }),
        ink: '#7a3d33', inkScale: .85,
      }),
      hair: () => ({
        mat: T({
          color: '#ffffff', shade: [.60, .60, .74], vertexColors: true, displace: PRESS, nearer: this.nearer, arms: this.arms, uniforms: { uHair: this.hairColor, uHat: this.pressed },
          // uv.x is the position across a lock (-1..1) plus 4 x lock number; uv.y runs root to tip.
          fragment: `float hid = floor((vToonUv.x + 2.) * .25), hx = vToonUv.x - 4. * hid, hr = fract(sin(hid * 12.99) * 437.5);
            diffuseColor.rgb *= uHair;
            float taper = smoothstep(0., .18, vToonUv.y) * (1. - smoothstep(.80, 1., vToonUv.y));
            float s1 = abs(hx - (hr - .5) * 1.0 - sin(vToonUv.y * 5. + hr * 6.) * .10), s2 = abs(hx + .42 - hr * .3), hw = max(fwidth(hx), .001);
            float line = (1. - smoothstep(.02 + .035 * taper, .02 + .035 * taper + hw, s1)) * taper + (1. - smoothstep(.015, .015 + hw, s2)) * smoothstep(.35, .6, vToonUv.y) * (1. - smoothstep(.7, .95, vToonUv.y));
            diffuseColor.rgb *= 1. - .42 * clamp(line, 0., 1.) * (1. - smoothstep(.10, .5, hw));`,
          post: `vec3 vn = normalize(vToonN);
            // One band of light around the head, cut by each lock into a spearhead with a sharp notch.
            float crown = smoothstep(1.500, 1.520, vRest.y), at_ = mix(vn.y * .62 + vn.z * .30 - .55 - hr * .035, (vRest.y - 1.578 - hr * .012 - .030 * normalize(vToonV).y) * 3.2, crown), wide = .062 * (1. - pow(abs(hx * .9 + .15 - hr * .3), 1.4)) - .030 * max(0., 1. - abs(hx - .30 + hr * .5) * 7.);
            float ring = smoothstep(0., .010 + fwidth(at_), wide - abs(at_));
            ring *= 1. - smoothstep(.30, .38, vToonUv.y) * (1. - smoothstep(.56, .66, vToonUv.y));
            outgoingLight += ring * mix(uHair, vec3(.45, .60, 1.), .5) * .26 * litK;`,
        }), ink: '#0f1440',
      }),
      cloth: () => ({ mat: T({ color: '#5f5169', fragment: mesh.startsWith('skirt') ? fold + trim + edge : fold, side: THREE.DoubleSide, back: '#463b50', shade: [.76, .73, .80], post: LIFT }), ink: '#1d1624' }),
      capelet: () => ({ mat: T({ color: '#5f5169', fragment: `if (gl_FrontFacing) { ${fold} ${trim} ${edge} }`, side: THREE.DoubleSide, back: '#2a3fc6', shade: [.76, .73, .80], post: LIFT }), ink: '#1d1624' }),
      lining: () => ({ mat: T({ color: '#241d2b', side: THREE.DoubleSide }) }),
      ribbon: () => ({ mat: T({ color: '#3148c6', shade: [.74, .74, .84], post: LIFT }), ink: '#121a52' }),
      knit: () => ({
        mat: Object.assign(T({ color: '#2f2b34', side: THREE.DoubleSide, fragment: 'vec2 rs = vec2(abs(vRest.x), vRest.y) - vec2(.135, 1.284); float rt = dot(rs, vec2(1.660, -1.817)), ru = (vToonUv.y < .5 || abs(vRest.x) < .150 + .55 * max(0., 1.23 - vRest.y) ? atan(vRest.x, vRest.z - .01) * .115 : arm(vRest).y < .085 ? atan(dot(rs, vec2(.738, .674)), vRest.z - .020 - .26 * max(0., rt - .52)) * .042 : atan(vRest.x, vRest.z - .01) * .115) * 165., rib = abs(fract(ru) - .5)*2.; float aa = clamp(min(fwidth(vToonUv.x), .02)*165.*1.2,0.,1.); diffuseColor.rgb *= mix(mix(.62,1.12, smoothstep(.12,.5,rib)), .95, aa); if (!gl_FrontFacing) diffuseColor.rgb *= .60;' }), { shadowSide: THREE.BackSide }),      // through a tear you see the inside of the knit
        ink: '#0d0b11',
      }),
      tights: () => ({ mat: T({ color: '#8d6860', fragment: 'if (uGothic * uAltMix > 0.) diffuseColor.rgb *= mix(1., mix(.32, 1.5, smoothstep(.48, .52, tri(vRest.y * 9.))), uAltMix);', post: `${fresnel} outgoingLight *= mix(1.06, .56, smoothstep(.25,.95,fres));` }), ink: '#2f1d20', inkScale: .85 }),
      leather: () => ({ mat: T({ color: '#38313d' }), ink: '#100d14' }),
      boot: () => ({
        mat: T({ color: '#3b363f', shade: [.62, .60, .68], vertexColors: true, post: 'if (vToonUv.y < 9.) { vec3 bn = normalize(vToonN); float hl = smoothstep(.952, .962, dot(bn, normalize(vec3(.36, .52, .74)))) * (1. - smoothstep(.950, .962, dot(bn, normalize(vec3(.50, .40, .77))))) * smoothstep(.030, .046, vRest.y), hs = smoothstep(.90, .93, dot(bn, normalize(vec3(.52, .02, .85)))) * smoothstep(.085, .10, vRest.y) * .45; outgoingLight += max(hl, hs) * vec3(.115, .108, .135); }' }),
        ink: '#0d0b10',
      }),
      indigo: () => ({ mat: T({ color: '#3f3568', uniforms: { uRound: this.body.uniforms.uBallA }, fragment: `{ float ly = ${mesh === 'bra' ? 'abs(vRest.y - 1.1285)' : 'min(abs(vRest.y - .9790), abs(vRest.y - .6860))'}, lw = max(fwidth(vRest.y), 1e-5); diffuseColor.rgb *= 1. - .34 * (1. - smoothstep(.7, 1.5, ly / lw));      // stitched hems
          ${mesh === 'bra' ? 'if (uRound.x > .02 && vRest.z > -.03) { vec2 cd = vec2(.134 - abs(vRest.x), 1.205 - vRest.y); float cr = length(cd), ca = atan(cd.y, cd.x) * 2.3 + (vRest.x < 0. ? .35 : .1), cs = abs(fract(ca) - .5), cn = fract(sin(floor(ca) * 7.3 + 2.) * 91.7); diffuseColor.rgb *= 1. - .22 * uRound.x * (1. - smoothstep(-.02, .02, cs - .17 * (1. - cr / (.05 + .05 * cn)))); }' : ''} }` }), ink: '#17122c' }),
      fur: () => ({ mat: T({ color: '#ffffff', vertexColors: true, shade: [.78, .80, .92], uniforms: { uHair: this.hairColor, ...(mesh === 'cat_ears' ? this.brim : {}) }, displace: mesh === 'cat_ears' ? ROOT : undefined, fragment: 'diffuseColor.rgb *= uHair;' }), ink: '#141a52', cloth }),
      earinner: () => ({ mat: T({ color: '#f3a9a0', displace: ROOT, uniforms: this.brim, fragment: `vec2 ce = vec2(abs(vRest.x) - .080, vRest.y - 1.56) / .126; ce.x -= ce.y * .27 + .05 * sin(3.14 * max(0., ce.y));      // deeper pink down inside, and a tuft of pale hair growing up from the base
          float cw = max(fwidth(ce.x), 1e-4), ch = ce.x * 11. + ce.y * 1.4, ct = 1. - abs(fract(ch) * 2. - 1.), cr = .10 + .34 * exp(-ce.x * ce.x * 26.) + .05 * sin(floor(ch) * 2.4);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .33, .36), smoothstep(-cw, cw, .17 - abs(ce.x + .02) - .20 * abs(ce.y - .34)) * .55);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1., .84, .78), smoothstep(-cw * 2., cw * 2., ct * cr + cr * .45 - ce.y));` }) }),
      gold: () => ({ mat: T({ color: '#d9962a', post: 'vec3 gn = normalize(vToonN); outgoingLight += smoothstep(.80,.88, dot(gn, normalize(vec3(-.3,.6,.7))))*vec3(.35,.32,.18);' }), ink: '#5a3208', inkScale: .8 }),
    };
    return { ...all[matName](), cloth };
  }

  setCat(on: boolean) { for (const n of ['cat_tail', 'cat_ears', 'cat_ears_inner']) this.show(n, on); }

  /** Shows garments and hides only the skin they fully cover, so nothing pokes through. */
  applyGarments() {
    const summer = this.outfit === 'summer' && this.outfitMix.value > .5, costume = !!this.outfit && this.outfitMix.value > .5, lacks = costume ? [] : outfitById[this.look].lacks, w = Object.fromEntries(GARMENTS.map((g) => [g, this.worn[g] && !lacks.includes(g) && !(summer && SUMMER_OFF.includes(g))])) as Record<GarmentId, boolean>;
    this.visibleGarments = w; const short = summer || (!costume && !!LOOKS[this.look].short); this.short.value = +short;
    for (const [, l] of EXTRA) for (const n of l) this.show(n, false);
    for (const id of GARMENTS) { for (const n of GARMENT_MESHES[id]) this.show(n, false); for (const n of this.meshesOf(id)) this.show(n, w[id]); }
    if (!w.belt) this.show('skirt_loops', false);
    // Skin shows through tears, tucked a few millimetres in so it never pokes out beside them.
    const open = (g: GarmentId) => this.cloth[g].tear.value > 0 || this.cloth[g].taut.value > .01;
    this.show('skin_torso', !w.turtleneck || short || open('turtleneck')); this.tuck.torso.value = w.turtleneck ? .0055 : 0;
    this.show('skin_legs', !w.tights || open('tights') || this.toes.value.x + this.toes.value.y > 0 || !!(LOOKS[this.look].meshes?.tights && !costume)); this.tuck.legs.value = w.tights ? .0050 : (w.bootL || w.bootR) ? .0030 : 0;
    this.hose.value = +(w.tights && this.meshesOf('tights').includes('tights')); this.pressed.value = +w.hat; this.shod.value.set(+w.bootL, +w.bootR); this.show('skin_neck', true); this.show('bra', true); this.show('shorts', true);
  }
  /** The meshes that make up a garment as she is wearing it now. */
  meshesOf(g: GarmentId): string[] { return (this.outfit && this.outfitMix.value > .5 ? undefined : LOOKS[this.look].meshes?.[g]) ?? GARMENT_MESHES[g]; }
  /** Puts on one of the outfits from the wardrobe. */
  wear(id: OutfitId) {
    if (id === this.look) return; this.look = id; const look = LOOKS[id];
    for (const [n, m] of Object.entries(this.meshes)) {
      const mat = m.material as THREE.MeshToonMaterial, back = mat.userData.back as { value: THREE.Color } | undefined; if (!back || !this.pattern[n]) continue;
      const own = (this.plain[n] ??= { front: mat.color.clone(), back: back.value.clone() }), as = n === 'skirt_loops' ? 'skirt' : n, c = look.color[as], p = look.pattern?.[as], u = this.pattern[n];
      if (c) { mat.color.set(c[0]); back.value.set(c[1] ?? c[0]); } else { mat.color.copy(own.front); back.value.copy(own.back); }
      u.kind.value = p?.[0] ?? 0; if (p) { u.color.value.set(p[1]); u.count.value = p[2]; }
    }
    this.trim.width.value = look.trim?.[1] ?? 0; if (look.trim) this.trim.color.value.set(look.trim[0]); this.applyGarments();
  }
  /** Material for a loose piece cut from a garment mesh; the geometry carries its rest pose in `aRest`. */
  scrap(n: string, cage?: Record<string, THREE.IUniform>): THREE.MeshToonMaterial {
    const p = this.pattern[n], color = this.colorOf(n), on = p?.kind.value && this.outfitMix.value < .5;
    // Folds are drawn in, and very dark cloth is lifted a little, so a heap on the floor still reads as clothing.
    const deep = color.getHSL({ h: 0, s: 0, l: 0 }).l; if (deep < .06) color.offsetHSL(0, 0, .035);
    const folds = 'float fq = sin(vRest.x * 30. + vRest.z * 26. + sin(vRest.y * 14.) * 1.2), fw = max(fwidth(fq), .02); diffuseColor.rgb *= 1. - .20 * smoothstep(.80 - fw, .80 + fw, fq); diffuseColor.rgb *= 1. - .30 * (1. - smoothstep(.02, .02 + fw, abs(fq - .80)));';
    return toonMaterial({ color, cage, rest: true, side: THREE.DoubleSide, back: color.clone().multiplyScalar(.7), shade: [.86, .84, .92], fragment: (on ? 'if (gl_FrontFacing) diffuseColor.rgb = patterned(diffuseColor.rgb, uPat, uPatA, uPatN, vRest, around(vRest));' : '') + folds, ...(on ? { lib: PATTERN_LIB, uniforms: { uPat: { value: p.kind.value }, uPatA: { value: p.color.value.clone() }, uPatN: { value: p.count.value } } } : {}) });
  }
  /** Colour a garment mesh is showing right now. */
  colorOf(n: string) { return (this.meshes[n].material as THREE.MeshToonMaterial).color.clone().lerp(this.tint[n].alt.value, this.outfitMix.value); }

  /** What is actually on screen, after damage and magical outfits. */
  visibleGarments: Record<GarmentId, boolean> = { ...this.worn };

  /** Takes the state of every garment for this frame. */
  dress(state: Record<GarmentId, { tear: number; broken: boolean; taut: number; toes?: { L: number; R: number } }>, outfit: 'gothic' | 'summer' | null, mix: number) {
    let changed = outfit !== this.outfit || (mix > .5) !== (this.outfitMix.value > .5);
    for (const g of GARMENTS) {
      const s = state[g], c = this.cloth[g], was = (c.tear.value > 0) !== (s.tear > 0) || (c.taut.value > .01) !== (s.taut > .01);
      if (was || this.worn[g] === s.broken) changed = true;
      c.tear.value = s.tear > 0 ? Math.pow(s.tear, .8) : 0; c.taut.value = s.taut; this.worn[g] = !s.broken;
    }
    const t = state.tights.toes ?? { L: 0, R: 0 }; if ((t.L + t.R > 0) !== (this.toes.value.x + this.toes.value.y > 0)) changed = true; this.toes.value.set(t.L, t.R);
    if (outfit && outfit !== this.outfit) for (const n of Object.values(GARMENT_MESHES).flat()) if (!COSTUMES[outfit][n]) { const own = (this.meshes[n].material as THREE.MeshToonMaterial).color; this.tint[n].alt.value.copy(own); this.tint[n].altBack.value.copy(own); }      // anything without a colour of its own keeps the one it has
    if (outfit && outfit !== this.outfit) for (const [n, [a, b]] of Object.entries(COSTUMES[outfit])) { this.tint[n].alt.value.set(a); this.tint[n].altBack.value.set(b ?? a); }
    this.outfit = outfit; this.outfitMix.value = outfit ? mix : 0; this.gothic.value = +(outfit === 'gothic');
    if (changed) this.applyGarments();
  }
  private show(n: string, v: boolean) {
    if (this.meshes[n]) this.meshes[n].visible = v;
    if (this.outlines[n]) this.outlines[n].visible = v;
  }
}
