import * as THREE from 'three';
import { DROP_LIB, DROP_MOVE } from './soft';

/**
 * Body shapes that bones cannot make: one round ball for inflation, separate muscles for strength, padding for
 * weight, and a fuller figure.
 *
 * Both are functions of the rest pose, evaluated the same way on skin and on everything worn over it. The ball
 * keeps layers in order because it only ever moves points outward along the same lines, so cloth stays outside skin.
 *
 * aBody.x  how much a point belongs to the torso (1), limbs and head (0), or hangs over the body like hair (2)
 * aBody.z  how far a point goes along with the ball: 1 from shoulders to hips, fading down each limb. Below 0 it is a
 *          foot instead, by as much as the foot bone moves it
 * aBody.y  how far out the layer sits: 1 for skin, a little more for each layer above it
 */
interface Muscle { at: [number, number, number]; size: [number, number, number]; out: number }
/** Centres are on her left side in rest-pose metres; the right side mirrors them. */
const MUSCLES: Muscle[] = [
  { at: [.168, 1.262, .022], size: [.058, .054, .058], out: .022 },   // shoulder
  { at: [.206, 1.206, .056], size: [.044, .048, .042], out: .023 },   // biceps
  { at: [.246, 1.164, .046], size: [.036, .036, .040], out: .006 },   // down to the elbow
  { at: [.212, 1.190, -.016], size: [.050, .056, .040], out: .022 },  // triceps
  { at: [.328, 1.076, .056], size: [.044, .044, .050], out: .018 },   // forearm
  { at: [.360, 1.040, .100], size: [.046, .046, .050], out: .008 },   // down to the wrist
  { at: [.070, 1.334, -.012], size: [.056, .040, .046], out: .020 },  // neck to shoulder
  { at: [.130, 1.170, -.020], size: [.044, .090, .070], out: .026 },  // back, seen from the front as a taper
  { at: [.066, 1.250, .070], size: [.064, .034, .050], out: .007 },   // collarbone
  { at: [.112, 1.050, .030], size: [.050, .080, .080], out: .013 },   // sides of the waist
  { at: [.140, .900, .000], size: [.060, .085, .085], out: .012 },    // hips
  { at: [.098, .700, .086], size: [.050, .115, .050], out: .022 },    // front of the thigh
  { at: [.150, .625, .034], size: [.042, .105, .062], out: .013 },    // outside of the thigh
  { at: [.092, .560, .070], size: [.034, .045, .040], out: .010 },    // above the knee
  { at: [.100, .650, -.062], size: [.054, .115, .044], out: .015 },   // back of the thigh
  { at: [.134, .372, -.022], size: [.050, .074, .048], out: .024 },   // calf
];
/** Points on the ball follow her hips alone, so swinging arms and legs cannot pull it out of shape. */
export const BODY_SKIN = '\n#ifdef USE_SKINNING\n{ float bw = ballShare(position) * step(aBody.x, 1.5); if (bw > 0.) { mat4 hipsM = getBoneMatrix(0.); float mixed = bw < 1. ? smoothstep(1.00, 1.08, position.y) : 0.; vec3 want; if (mixed > 0.) { vec4 q0 = vec4(ballFrom, 1.); want = mix((boneMatX * q0 * skinWeight.x + boneMatY * q0 * skinWeight.y + boneMatZ * q0 * skinWeight.z + boneMatW * q0 * skinWeight.w).xyz, (hipsM * vec4(ballTo, 1.)).xyz, bw); } boneMatX += (hipsM - boneMatX) * bw; boneMatY += (hipsM - boneMatY) * bw; boneMatZ += (hipsM - boneMatZ) * bw; boneMatW += (hipsM - boneMatW) * bw; if (mixed > 0.) { vec4 q1 = vec4(shapedP, 1.), fix = vec4((want - (boneMatX * q1 * skinWeight.x + boneMatY * q1 * skinWeight.y + boneMatZ * q1 * skinWeight.z + boneMatW * q1 * skinWeight.w).xyz) * mixed, 0.); boneMatX[3] += fix; boneMatY[3] += fix; boneMatZ[3] += fix; boneMatW[3] += fix; } }' + `
  // A long arm bends along its whole length: the straight line from shoulder to elbow to hand becomes the one curve that starts and ends with it.
  // Each bone is moved by its own share, which puts the point on the curve whichever bone carries it, so the elbow stays smooth.
  // The lengthening starts gradually below the shoulder, so the shoulder and what lies over it are not drawn out along the arm; the capelet is not drawn out at all.
  vec3 bow = position.x > 0. ? uBowL : uBowR; vec2 reach = position.x > 0. ? uReach.xz : uReach.yw;
  if ((max(reach.x, reach.y) > 1.001 || dot(bow, bow) > 1e-7) && aBody.x < 1.5) {
    float side = position.x > 0. ? 1. : -1.; vec3 aq = vec3(abs(position.x), position.yz), ad = vec3(.6797 * side, -.7331, .0181); vec2 pair = position.x > 0. ? uArmBones.xy : uArmBones.zw;
    // "now" is where the point is after the body has changed shape: on a balloon it has already moved, and must not be drawn out again by the arm.
    // Her elbow is bent at rest. Around it both halves are lengthened by one shared measure, or the inside of the joint would fold over itself.
    vec3 fd = vec3(.5137 * side, -.5705, .6406); float at = dot(position - vec3(.1349 * side, 1.2836, .0206), ad), b0 = dot(aq - vec3(.2964, 1.1094, .0249), vec3(.5137, -.5705, .6406)), b = b0 + dot(shapedP - position, fd) * smoothstep(0., .08, b0) * step(aBody.z, .5), mid = (at - .2376 + b) * .5, joint = 1. - smoothstep(.045, .115, abs(mid));
    // A sleeve that has slid up her arm bends where it lies now, not where it started.
    float ea = mix(at, .2376 + mid, joint), eb = mix(b, mid, joint), go = aBody.y > 1.7 ? 0. : ea * smoothstep(.045, .165, ea), now = dot(shapedP - vec3(.1349 * side, 1.2836, .0206), ad), back = (now - go) * (1. - 1. / reach.x), fore = (b - eb) * (1. - 1. / reach.y), ub = .5 - clamp(eb / .4396, -.3, .5), ua = clamp((ea - (ea - go) * (1. - 1. / reach.x)) / .4752, 0., .8);
    vec4 bu = vec4(bow * ua * ua, 0.), bf = vec4(bow * ub * ub, 0.);
    #define BOW(M, I) if (abs(I - pair.x) < .5) M[3] += bu - M * vec4(ad * back, 0.); else if (abs(I - pair.y) < .5) M[3] += bf - M * vec4(fd * fore, 0.);
    BOW(boneMatX, skinIndex.x) BOW(boneMatY, skinIndex.y) BOW(boneMatZ, skinIndex.z) BOW(boneMatW, skinIndex.w)
  }
  // A long leg is long in the thigh and in the shin. The knee itself keeps its length, or a bent one would fold flat and end like a cut pipe.
  float stride = position.x > 0. ? uStride.x : uStride.y;
  if (stride > 1.001 && aBody.x < 1.5 && !(aBody.y > 1.43 && aBody.y < 1.45) && position.y < .95 && position.y > .05) {
    vec3 m = vec3(position.x > 0. ? 1. : -1., 1., 1.), td = uThighDir * m, sd = uShinDir * m, k = position - uKneeAt * m; float up = -dot(k, td), down = dot(k, sd), keep = 1. - 1. / stride;
    vec4 tm = vec4(td * (up - up * smoothstep(.03, .19, up)) * keep, 0.), sm = vec4(-sd * (down - down * smoothstep(.03, .19, down)) * keep, 0.); vec2 legs = position.x > 0. ? uLegBones.xy : uLegBones.zw;
    #define KNEE(M, I) if (abs(I - legs.x) < .5) M[3] += M * tm; else if (abs(I - legs.y) < .5) M[3] += M * sm;
    KNEE(boneMatX, skinIndex.x) KNEE(boneMatY, skinIndex.y) KNEE(boneMatZ, skinIndex.z) KNEE(boneMatW, skinIndex.w)
  } }\n#endif`;
/** Rest position of the ankle, seen from above. */
const ANKLE_X = .154, ANKLE_Z = .024;
const v3 = (a: number[]) => `vec3(${a.map((n) => n.toFixed(4)).join()})`;

/** GLSL. `shapeBody` moves a rest-pose point and turns its normal to match. */
export const BODY_LIB = `
  attribute vec3 aBody; uniform vec3 uBallA; uniform vec2 uBallB; uniform vec2 uBuild; uniform vec2 uGlass; uniform vec4 uJig; uniform vec4 uArmBones; uniform vec4 uReach; uniform vec3 uBowL; uniform vec3 uBowR; uniform vec4 uLegBones; uniform vec2 uStride; uniform vec3 uKneeAt; uniform vec3 uThighDir; uniform vec3 uShinDir;
  uniform float uFoot; vec3 ballFrom, ballTo;      // where a point lies on her and where it lies on the ball; between the two, skin runs straight from one to the other
  void muscle(inout float o, inout vec3 g, vec3 p, vec3 c, vec3 s, float k) { vec3 d = (p - c) / s; float e = k * exp(-dot(d, d)); o += e; g -= 2. * e * d / s; }
  // How much of a point belongs to the ball. The shorts roll onto it from the waistband down, so each hem stays on its leg until the ball already surrounds it.
  float ballShare(vec3 q) {
    float w = uBallA.x * clamp(aBody.z, 0., 1.); if (w <= 0. || aBody.x > 1.5 || aBody.y > 1.33 || q.y > 1.02 || abs(q.x) > .30) return w;
    float ripe = smoothstep(.30, .42, uBallB.x) * step(.5, uBallA.x), last = smoothstep(.46, .56, ripe), edge = mix(.80 - .05 * min(1., ripe * 2.), .54, last); return w * smoothstep(edge, edge + mix(.21, .10, max(last, ripe)), q.y);      // the hems go last, and quickly
  }
  void shapeBody(inout vec3 p, inout vec3 n) {
    float restY = p.y; ballFrom = ballTo = p;
    if (aBody.z < 0. && uFoot > 1.001) {      // a big foot keeps its shape; above it the ankle and shin thicken to meet it, instead of a thin leg stuck in a huge ankle
      float more = uFoot - 1., have = mix(1., uFoot, -aBody.z), up = p.y - .066, side = p.x < 0. ? -1. : 1.;
      float wide = 1. + more * (.26 + .74 * (1. - smoothstep(.036, .165, p.y))) * (1. - smoothstep(.10, .40, p.y)); vec2 c = mix(vec2(side * ${ANKLE_X}, ${ANKLE_Z}), vec2(side * .122, .045), clamp(up / .418, 0., 1.));
      p.xz = c + (p.xz - c) * wide / have; if (up > 0.) p.y = .066 + (up + min(more, 6.) * .028 * (1. - exp(-up / .028)) * (1. - smoothstep(.12, .44, p.y))) / have;
    }
    if (uBuild.x > 0. && aBody.x < 1.5) {
      // Read where the skin under this layer is, so that cloth and skin swell by the same amount.
      float wide = 1. + .14 * max(0., uBuild.x - 1.); // The cut edges of the crop top and shorts have uneven directions, which would show as a ragged hem: there they swell straight outwards.
      float hem = aBody.y > 1.20 && aBody.y < 1.22 ? smoothstep(1.175, 1.135, p.y) * smoothstep(.20, .16, abs(p.x)) : aBody.y > 1.165 && aBody.y < 1.18 ? smoothstep(.955, .985, p.y) : 0.; vec3 ow = hem > 0. ? normalize(mix(n, normalize(vec3(p.x, 0., p.z - .035)), hem)) : n;
      vec3 sk = p - ow * (aBody.y - 1.) * .040, q = vec3(abs(sk.x), sk.yz), m = vec3(p.x < 0. ? -1. : 1., 1., 1.), g = vec3(0.); float o = 0.;
      ${MUSCLES.map((m) => `muscle(o, g, q, ${v3(m.at)}, ${v3(m.size)} * wide, ${m.out.toFixed(4)});`).join('\n      ')}
      float dim = 1. - max(ballShare(p), uBallA.x * .74);      // air rounds the muscles out, on her limbs as well
      o *= uBuild.x * dim; g *= uBuild.x * dim * m; p += ow * (o + min(aBody.y - 1., .5) * .42 * o); if (hem > 0. && p.y < 1.03) p.xz -= ow.xz * hem * uBuild.x * .0030; n = normalize(n - (g - n * dot(g, n)));
    }
    float torso = min(aBody.x, 1.); bool strand = aBody.x > 1.5;
    if (strand && p.y < 1.37) p.xz *= 1. + min(uBuild.x, 6.) * .075 * smoothstep(1.37, 1.27, p.y);      // hair lies over muscle
    if (strand) p.z -= .020 * smoothstep(1.36, 1.14, p.y) * smoothstep(.02, -.05, p.z);      // clear of the capelet
    if (uBuild.y != 0. && !(strand && p.y > 1.38)) {      // weight settles round the middle first
      float k = uBuild.y, low = exp(-pow((p.y - .985) / .125, 2.)), side = smoothstep(-.04, .10, p.z), bu = (p.y - .960) / (p.y > .960 ? .235 : .165), belly = pow(max(0., 1. - bu * bu), .85), on = torso;      // a rounded bulge, fullest just below the navel
      float f = k > 0. ? 1. + k * (.23 + .09 * exp(-pow((p.y - .940) / .150, 2.)) + .30 * exp(-pow((p.y - 1.055) / .075, 2.))) : 1. + k * (.10 + .05 * low);
      vec2 wide = vec2(f, k > 0. ? mix(f, 1. + k * (.17 + .21 * belly), side) : f);      // in front she rounds out in one long curve rather than at the waist
      if (k > 0. && !strand && aBody.y < 1.33 && abs(p.x) < .24 && p.y < 1.) {
        // Hips, thighs and calves are one surface. Each leg fills out about its own middle, and the two shapes blend by height alone, so nothing bunches where her legs join.
        float e = p.x < 0. ? -1. : 1., up = clamp((p.y - .066) / .418, 0., 1.), hi = clamp((p.y - .484) / .42, 0., 1.), g = smoothstep(.66, .95, p.y); vec2 c = mix(mix(vec2(${ANKLE_X}, ${ANKLE_Z}), vec2(.122, .045), up), vec2(.092, .030), hi); c.x *= e;
        float leg = 1. + k * mix(.10, .35, smoothstep(.14, .72, p.y)) * smoothstep(.07, .18, p.y); vec2 l = c + (p.xz - c) * leg; l.x = e * max(e * l.x, min(e * p.x, -.018 * k * smoothstep(.775, .70, p.y))); p.xz = mix(l, p.xz * wide, g); on = 1.;
      } else p.xz *= mix(vec2(1.), wide, torso);      // the waist fills in and the hips carry the width, down into the thighs
      if (k > 0. && aBody.y > 1.305 && aBody.y < 1.33) p.xz -= normalize(p.xz + 1e-5) * vec2(.0145, .0095) * min(k * 1.5, 1.) * smoothstep(1.000, 1.045, p.y);      // and in the trousers
      if (k > 0. && aBody.y > 1.165 && aBody.y < 1.18) p.xz -= normalize(p.xz + 1e-5) * k * .0052 * smoothstep(.955, 1.0, p.y);      // the band stays on her skin: the hair's breadth between them would widen with her
      if (k > 0. && aBody.y > 1.43 && aBody.y < 1.45) { vec2 az = normalize(p.xz + 1e-5); p.xz -= az * mix(.001, .0050, side) * min(k * 1.5, 1.) * smoothstep(.93, 1.02, p.y); }      // her waist fills the room the belt left in the skirt
      if (k > 0.) { p += uJig.xyz * torso * low * min(k, 1.); p.z += on * k * .050 * belly * side; n = normalize(n + vec3(0., (p.y - .960) * 5. * min(k, 2.) * belly * side * on, 0.)); }
    }
    if (uGlass.x + uGlass.y > 0. && !strand) {      // a full figure: chest, waist and hips
      float on = max(torso, 1. - smoothstep(.86, .93, p.y)), waist = exp(-pow((p.y - 1.055) / .050, 2.)), hip = exp(-pow((p.y - .875) / (p.y > .875 ? .095 : .170), 2.)), over = 1. + (aBody.y - 1.) * .5;
      p.xz *= 1. - on * .13 * max(uGlass.x, uGlass.y) * waist; p.x *= 1. + on * .20 * uGlass.y * hip; p.z *= 1. + on * .05 * uGlass.y * hip;
      vec3 d = vec3(abs(p.x) - .062, p.y - 1.212, p.z - .085) / vec3(.066, .062, .085); float e = torso * uGlass.x * exp(-dot(d, d)); p.z += .042 * e * over; p.x += sign(p.x) * .010 * e * smoothstep(0., .04, abs(p.x));
      n = normalize(n + torso * uGlass.x * exp(-dot(d, d)) * vec3(sign(p.x) * d.x * .55 * smoothstep(0., .04, abs(p.x)), d.y * .75, .15));
    }
    float ripe = smoothstep(.30, .42, uBallB.x) * step(.5, uBallA.x), w = ballShare(vec3(p.x, restY, p.z));
    if (uBallA.x > 0. && aBody.x < .5 && restY > .30 && restY < .95 && abs(p.x) < .26) {      // legs lead into the underside of the ball instead of running up its outside
      vec3 s2 = vec3(uBallB.x, uBallA.z, uBallB.x * .95), d2 = (p - vec3(0., uBallA.y, -.01)) / s2; float lid = -sqrt(max(0., 1. - min(d2.y * d2.y, 1.))), flat_ = length(d2.xz), room = max(.45, .80 * -lid), k2 = uBallA.x * smoothstep(-.10, .06, restY - (uBallA.y - uBallA.z)) * (1. - w);
      if (ripe > 0. && aBody.y < 1.17) { vec2 c = vec2(p.x < 0. ? -.092 : .092, .030); p.xz = c + (p.xz - c) * (1. - .16 * smoothstep(0., .25, ripe) * smoothstep(.64, .72, restY)); }      // the tops of her legs stay inside the shorts while those roll up
      if (d2.y > -1. && flat_ > room) p.xz = mix(p.xz, vec2(0., -.01) + d2.xz / flat_ * room * s2.xz, k2 * ripe);
    }
    if (w <= 0.) return;
    vec3 middle = vec3(0., uBallA.y, -.01), size = vec3(uBallB.x, uBallA.z, uBallB.x * .95);
    if (aBody.x > 1.5) {      // hair lies over the ball
      vec3 d = (p - middle) / size; float r = length(d), far = max(r, 1.016 + (.012 + .035 * clamp(r, 0., 1.)) / size.x), low = w * smoothstep(1.47, 1.35, p.y); if (low > 0.) { p = mix(p, middle + d / max(r, 1e-4) * far * size, low); if (r < 1.1) n = normalize(mix(n, d / size, w * .5)); } return;
    }
    // Her middle takes the largest share of the ball, so the belly swells out between the crop top and the shorts.
    // Her height becomes the angle up or down the ball, so she is spread evenly over it and closed underneath.
    float dy = p.y - 1.075, up = min(dy / .290, 1.1), dn = min(-dy / .300, 1.), el = dy > 0. ? 1.36 * pow(up, 1.6) + .30 * (up / .145) * exp(1. - up / .145) : -1.5707 * dn - .30 * (1. - dn) * (dn / .25) * exp(1. - dn / .25), fall = aBody.y > 1.33 && aBody.y < 1.66 ? max(0., .949 - restY) : 0.; if (fall > 0.) el = max(el, -.86); vec2 az = normalize(p.xz / vec2(.160, .125) + 1e-5); vec3 d = vec3(az.x * cos(el), sin(el), az.y * cos(el));
    // A skirt does not close underneath: it drops from where the ball starts to turn under.
    float lie = aBody.y > 1.165 && aBody.y < 1.18 ? mix(.25, 1., smoothstep(.995, .93, restY)) : aBody.y > 1.20 && aBody.y < 1.22 ? mix(1., .40, smoothstep(1.22, 1.30, restY)) + .50 * smoothstep(1.31, 1.345, restY) : aBody.y > 1.305 && aBody.y < 1.33 ? 1.8 : 1.;      // waistband and straps press in close
    vec3 on = middle + d * size * (1. + .07 * lie * min(aBody.y - 1., .5)); if (fall > 0.) { on.xz *= 1. - .35 * fall; on.y -= fall; d = normalize(vec3(az.x, -.10, az.y)); }
    if (aBody.y > 1.33 && aBody.y < 1.66 && restY < 1.) {      // never narrower than her hips and thighs, which keep their own shape until the ball surrounds them
      float hold = smoothstep(1., .93, restY), away = length(on.xz - middle.xz); on.xz = middle.xz + (on.xz - middle.xz) * mix(1., max(1., (length(p.xz - middle.xz) + .020 + .040 * (1. - ripe)) / max(away, 1e-4)), hold); }
    ballFrom = p; ballTo = on + uJig.xyz * (.55 + .45 * d.y); p = mix(p, on, w); n = normalize(mix(n, normalize(d / size), smoothstep(0., .62, w)));
    if (ripe < 1. && aBody.y > 1.33 && aBody.y < 1.66 && restY < 1.08) {      // the same where the skirt has slid down over her hips
      vec2 q = p.xz - vec2(0., .030); float len = max(length(q), 1e-4), more = (aBody.y - 1.34) * .10; vec2 e = abs(q) / len / (vec2(.212, .180) + more); e *= e; e *= e;
      float need = pow(e.x + e.y, -.25) + .014; p.xz += q / len * max(0., need - len) * .62 * smoothstep(1.00, .86, p.y) * smoothstep(.10, .50, uBallA.x) * (1. - ripe);      // part of the way, so overlapping flaps stay apart
    } p += uJig.xyz * w * (.55 + .45 * d.y);
  }`;

const TORSO = ['hips', 'spine', 'waist', 'chest', 'upperChest', 'clavicleL', 'clavicleR', 'capeL', 'capeR'];
const OVER_LAYER: Record<string, number> = { bra: 1.21, shorts: 1.172, tights: 1.16, turtleneck: 1.30, trousers: 1.31, skirt_lining: 1.34, skirt_long_lining: 1.34, skirt: 1.44, skirt_loops: 1.64, skirt_long: 1.44, belt: 1.60, belt_buckle: 1.75, capelet: 1.72, clasp: 1.9 };
/** Meshes that sit on the head or stand apart from the body, which never change shape this way. */
const APART = ['face', 'ears', 'earrings', 'hat_cloth', 'hat_band', 'cat_tail', 'cat_ears', 'cat_ears_inner'];

export class BodyShape {
  readonly uniforms = { uBallA: { value: new THREE.Vector3(0, .8, .55) }, uBallB: { value: new THREE.Vector2(.58, 0) }, uBuild: { value: new THREE.Vector2() }, uGlass: { value: new THREE.Vector2() }, /** Size of her feet */ uFoot: { value: 1 }, uJig: { value: new THREE.Vector4() }, /** How far each long arm leaves its elbow to run in one curve */ uBowL: { value: new THREE.Vector3() }, uBowR: { value: new THREE.Vector3() }, uArmBones: { value: new THREE.Vector4() }, uLegBones: { value: new THREE.Vector4() }, /** Length of each leg against its thickness */ uStride: { value: new THREE.Vector2(1, 1) }, uKneeAt: { value: new THREE.Vector3() }, uThighDir: { value: new THREE.Vector3() }, uShinDir: { value: new THREE.Vector3() }, /** Length against thickness: both upper arms, then both forearms */ uReach: { value: new THREE.Vector4(1, 1, 1, 1) } };
  /** Casts the shadow of the changed shape rather than of the figure underneath. */
  readonly depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  /** The same for the mesh of one hanging garment. */
  hanging(drop: Record<string, THREE.IUniform>) { const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); this.cast(d, drop); return d; }
  constructor() { this.cast(this.depth); }
  private cast(depth: THREE.MeshDepthMaterial, drop?: Record<string, THREE.IUniform>) {
    depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, this.uniforms, drop); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BODY_LIB}`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = shapedP;').replace('#include <skinbase_vertex>', '#include <skinbase_vertex>\nvec3 shapedP = position, shapedN = normal; shapeBody(shapedP, shapedN);' + BODY_SKIN); if (drop) s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${DROP_LIB}`).replace('#include <skinning_vertex>', '#include <skinning_vertex>' + DROP_MOVE); };
    depth.customProgramCacheKey = () => 'body-depth' + !!drop;
  }
  affects(mesh: string) { return !APART.includes(mesh); }
  /** Works out which points belong to the torso from their bone weights. */
  prepare(mesh: string, g: THREE.BufferGeometry, bones: string[]) {
    const p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, out = new Float32Array(p.count * 3), whole = /^(skirt|belt|clasp|capelet)/.test(mesh), base = mesh === 'shorts', layer = OVER_LAYER[mesh] ?? 1;
    this.uniforms.uLegBones.value.fromArray(['thighL', 'shinL', 'thighR', 'shinR'].map((n) => bones.indexOf(n)));
    this.uniforms.uArmBones.value.fromArray(['upperArmL', 'forearmL', 'upperArmR', 'forearmR'].map((n) => bones.indexOf(n)));
    const torso = new Set(TORSO.map((n) => bones.indexOf(n))), foot = new Set(bones.map((n, i) => (/^(foot|toe)/.test(n) ? i : -1)).filter((i) => i >= 0)), sm = THREE.MathUtils.smoothstep;
    for (let i = 0; i < p.count; i++) {
      let w = mesh === 'hair' ? 2 : whole ? 1 : 0; if (!w) for (let k = 0; k < 4; k++) if (torso.has(si.getComponent(i, k))) w += sw.getComponent(i, k);
      const x = Math.abs(p.getX(i)), y = p.getY(i); let ball = w;
      if (!whole && mesh !== 'hair') {
        const along = ((x - .135) * .274 - (y - 1.284) * .300) / .1651, arm = mesh !== 'bra' && x > .135 && y > 1.124 - (x - .135) * 1.09 ? 1 - sm(along, .02, .24) : 1; ball = arm * (base ? 1 : mesh === 'trousers' ? sm(y, .66, .79) : sm(y, .74, .95)) * (1 - sm(y, 1.335, 1.395));
        let f = 0; for (let k = 0; k < 4; k++) if (foot.has(si.getComponent(i, k))) f += sw.getComponent(i, k); if (y < .44) ball = -Math.max(f, 1e-3);
      }
      out.set([w, layer, ball], i * 3);
    }
    g.setAttribute('aBody', new THREE.BufferAttribute(out, 3));
  }
}
