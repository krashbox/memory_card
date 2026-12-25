import * as THREE from 'three';

/**
 * Body shapes that bones cannot make: one round ball for inflation, separate muscles for strength, padding for
 * weight, and the two bulbs of an hourglass.
 *
 * Both are functions of the rest pose, evaluated the same way on skin and on everything worn over it. The ball
 * keeps layers in order because it only ever moves points outward along the same lines, so cloth stays outside skin.
 *
 * aBody.x  how much a point belongs to the torso (1), limbs and head (0), or hangs over the body like hair (2)
 * aBody.z  the same as x, except that the crop top and shorts ride the ball in one piece
 * aBody.y  how far out the layer sits: 1 for skin, a little more for each layer above it
 */
interface Muscle { at: [number, number, number]; size: [number, number, number]; out: number }
/** Centres are on her left side in rest-pose metres; the right side mirrors them. */
const MUSCLES: Muscle[] = [
  { at: [.168, 1.262, .022], size: [.058, .054, .058], out: .022 },   // shoulder
  { at: [.204, 1.206, .058], size: [.050, .056, .042], out: .020 },   // biceps
  { at: [.248, 1.164, .046], size: [.046, .046, .044], out: .012 },   // down to the elbow
  { at: [.220, 1.182, -.016], size: [.058, .064, .040], out: .021 },  // triceps
  { at: [.320, 1.084, .050], size: [.052, .052, .056], out: .017 },   // forearm
  { at: [.360, 1.040, .100], size: [.046, .046, .050], out: .008 },   // down to the wrist
  { at: [.070, 1.334, -.012], size: [.056, .040, .046], out: .020 },  // neck to shoulder
  { at: [.130, 1.170, -.020], size: [.044, .090, .070], out: .026 },  // back, seen from the front as a taper
  { at: [.066, 1.250, .070], size: [.064, .034, .050], out: .007 },   // collarbone
  { at: [.098, .700, .086], size: [.050, .115, .050], out: .022 },    // front of the thigh
  { at: [.152, .650, .034], size: [.044, .105, .062], out: .019 },    // outside of the thigh
  { at: [.092, .560, .070], size: [.034, .045, .040], out: .010 },    // above the knee
  { at: [.100, .650, -.062], size: [.054, .115, .044], out: .015 },   // back of the thigh
  { at: [.134, .372, -.022], size: [.050, .074, .048], out: .024 },   // calf
];
/** Points on the ball follow her hips alone, so swinging arms and legs cannot pull it out of shape. */
export const BODY_SKIN = '\n#ifdef USE_SKINNING\n{ float bw = uBallA.x * min(aBody.z, 1.) * step(aBody.x, 1.5); if (bw > 0.) { mat4 hipsM = getBoneMatrix(0.); boneMatX += (hipsM - boneMatX) * bw; boneMatY += (hipsM - boneMatY) * bw; boneMatZ += (hipsM - boneMatZ) * bw; boneMatW += (hipsM - boneMatW) * bw; } }\n#endif';
const v3 = (a: number[]) => `vec3(${a.map((n) => n.toFixed(4)).join()})`;

/** GLSL. `shapeBody` moves a rest-pose point and turns its normal to match. */
export const BODY_LIB = `
  attribute vec3 aBody; uniform vec3 uBallA; uniform vec2 uBallB; uniform vec2 uBuild; uniform vec2 uGlass;
  /** Radius of an hourglass bulb at a height, and how steeply it leans. */
  vec2 bulb(float y, float c, float big) { float h = .190, q = clamp((y - c) / h, -.985, .985), s = sqrt(1. - q * q); return vec2(.064 + big * s, big * q / (h * s)); }
  void muscle(inout float o, inout vec3 g, vec3 p, vec3 c, vec3 s, float k) { vec3 d = (p - c) / s; float e = k * exp(-dot(d, d)); o += e; g -= 2. * e * d / s; }
  void shapeBody(inout vec3 p, inout vec3 n) {
    if (uBuild.x > 0. && aBody.x < 1.5) {
      vec3 q = vec3(abs(p.x), p.yz), m = vec3(p.x < 0. ? -1. : 1., 1., 1.), g = vec3(0.); float o = 0.;
      ${MUSCLES.map((m) => `muscle(o, g, q, ${v3(m.at)}, ${v3(m.size)}, ${m.out.toFixed(4)});`).join('\n      ')}
      o *= uBuild.x; g *= uBuild.x * m; p += n * (o * (1. + (aBody.y - 1.) * .8) + .10 * max(0., uBuild.x - 1.) * min(aBody.y - 1., .5)); n = normalize(n - (g - n * dot(g, n)));
    }
    float torso = min(aBody.x, 1.); bool strand = aBody.x > 1.5;
    if (uBuild.y != 0. && !(strand && p.y > 1.38)) {      // weight settles round the middle first
      float k = uBuild.y, low = exp(-pow((p.y - .985) / .125, 2.)), f = k > 0. ? 1. + k * (.26 + .26 * low) : 1. + k * (.10 + .05 * low); float side = smoothstep(-.04, .10, p.z);
      p.xz *= mix(1., f, torso); if (k > 0.) { p.z += torso * k * .062 * low * side; n = normalize(n + vec3(0., (p.y - .985) * 4.5 * min(k, 1.5) * low * side * torso, 0.)); }
    }
    if (uGlass.x + uGlass.y > 0. && !(strand && p.y > 1.38)) {
      float up = smoothstep(1.020, 1.075, p.y); vec2 big = min(uGlass / .4, 1.); big = big * big * (3. - 2. * big) * vec2(up, 1. - up) * step(.45, p.y); vec2 a = bulb(p.y, 1.225, .07 + .155 * uGlass.x), b = bulb(p.y, .850, .07 + .165 * uGlass.y), r = mix(b, a, up);
      vec2 u = p.xz / vec2(.160, .125); float l = max(length(u), 1e-4), g = (big.x + big.y) * torso; vec2 d = u / l, at = d * vec2(r.x, r.x);
      if (strand) { float far = length(p.xz / vec2(1., 1.)); if (far < r.x * 1.07) p.xz = mix(p.xz, at * (1.07 + .2 * far), g); }
      else { p.xz = mix(p.xz, at * pow(l, .16) * (1. + .30 * (aBody.y - 1.)), g); n = normalize(mix(n, normalize(vec3(d.x, r.y, d.y)), g)); }
    }
    float w = uBallA.x * min(aBody.z, 1.); if (w <= 0.) return;
    vec3 middle = vec3(0., uBallA.y, -.01), size = vec3(uBallB.x, uBallA.z, uBallB.x * .95);
    if (aBody.x > 1.5) {      // hair lies over the ball
      vec3 d = (p - middle) / size; float r = length(d), far = max(r, 1.045 + .05 * clamp(r, 0., 1.)); if (p.y < ${(1.40).toFixed(2)}) { p = mix(p, middle + d / max(r, 1e-4) * far * size, w); if (r < 1.1) n = normalize(mix(n, d / size, w * .5)); } return;
    }
    vec3 u = (p - vec3(0., 1.075, 0.)) / vec3(.160, .310, .125); float r = max(length(u), 1e-4); vec3 d = u / r;
    p = mix(p, middle + d * size * pow(r, .12) * (1. + .085 * (aBody.y - 1.)), w); n = normalize(mix(n, normalize(d / size), w));
  }`;

const TORSO = ['hips', 'spine', 'waist', 'chest', 'upperChest', 'clavicleL', 'clavicleR', 'capeL', 'capeR'];
const OVER_LAYER: Record<string, number> = { bra: 1.16, shorts: 1.16, tights: 1.16, turtleneck: 1.30, trousers: 1.30, skirt_lining: 1.34, skirt_long_lining: 1.34, skirt: 1.44, skirt_long: 1.44, belt: 1.60, belt_buckle: 1.75, capelet: 1.72, clasp: 1.9 };
/** Meshes that sit on the head or stand apart from the body, which never change shape this way. */
const APART = ['face', 'ears', 'earrings', 'hat_cloth', 'hat_band', 'cat_tail', 'cat_ears', 'cat_ears_inner'];

export class BodyShape {
  readonly uniforms = { uBallA: { value: new THREE.Vector3(0, .8, .55) }, uBallB: { value: new THREE.Vector2(.58, 0) }, uBuild: { value: new THREE.Vector2() }, uGlass: { value: new THREE.Vector2() } };
  /** Casts the shadow of the changed shape rather than of the figure underneath. */
  readonly depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  constructor() {
    this.depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BODY_LIB}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 shapedN = normal; shapeBody(transformed, shapedN);').replace('#include <skinbase_vertex>', '#include <skinbase_vertex>' + BODY_SKIN); };
    this.depth.customProgramCacheKey = () => 'body-depth';
  }
  affects(mesh: string) { return !APART.includes(mesh); }
  /** Works out which points belong to the torso from their bone weights. */
  prepare(mesh: string, g: THREE.BufferGeometry, bones: string[]) {
    const p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, out = new Float32Array(p.count * 3), whole = /^(skirt|belt|clasp|capelet)/.test(mesh), base = mesh === 'bra' || mesh === 'shorts', layer = OVER_LAYER[mesh] ?? 1;
    const torso = new Set(TORSO.map((n) => bones.indexOf(n)));
    for (let i = 0; i < p.count; i++) {
      let w = mesh === 'hair' ? 2 : whole ? 1 : 0; if (!w) for (let k = 0; k < 4; k++) if (torso.has(si.getComponent(i, k))) w += sw.getComponent(i, k);
      out.set([w, layer, base ? 1 : w], i * 3);
    }
    g.setAttribute('aBody', new THREE.BufferAttribute(out, 3));
  }
}
