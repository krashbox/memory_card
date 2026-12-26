import * as THREE from 'three';
import { BODY_LIB, BODY_SKIN } from './body';
import { CAGE_LIB } from './cage';
import { ARM_LIB, DROP_LIB, DROP_MOVE } from './soft';
import { FABRIC_LIB, type Fabric } from './fabric';

/** Shared uniforms for every cel-shaded surface. */
export const toonGlobals = {
  uResolution: { value: new THREE.Vector2(1280, 720) },
  /** Outline half-width in physical pixels, set per frame from the character's projected size. */
  uOutlinePx: { value: 1.6 },
  uTime: { value: 0 },
};

export interface ToonOptions {
  color: THREE.ColorRepresentation;
  /** Colour of back faces (e.g. the capelet lining). */
  back?: THREE.ColorRepresentation;
  outline?: THREE.ColorRepresentation;
  side?: THREE.Side;
  vertexColors?: boolean;
  /** Extra GLSL that may modify `diffuseColor`. Has vToonUv, vToonN (view normal), vToonV (view dir). */
  fragment?: string;
  /** Extra GLSL run after lighting; may modify `outgoingLight`. */
  post?: string;
  uniforms?: Record<string, THREE.IUniform>;
  /** Multiplier applied to the shadowed tone, for warm skin or cool cloth shadows. */
  shade?: [number, number, number];
  /** Takes no computed light or shadow: `post` draws it. */
  flat?: boolean;
  /** Shifts the light/shadow boundary. */
  bias?: number;
  /** Damage recipe for clothing. `uTear` and `uTaut` must be among the uniforms. */
  fabric?: Fabric;
  /** GLSL that may modify `transformed`, in rest-pose metres. */
  displace?: string;
  /** GLSL run after the body shape: may move `shapedP` along `objectNormal`. */
  after?: string;
  /** Uniforms of the body shape this mesh follows; the geometry must carry `aBody`. */
  body?: Record<string, THREE.IUniform>;
  /** Uniforms of the hanging cloth this mesh belongs to; the geometry must carry `aDrop`. Filled in once the cloth exists. */
  drop?: Record<string, THREE.IUniform>;
  /** Uniforms of the cage around a loose scrap; the geometry must carry `aCage`. */
  cage?: Record<string, THREE.IUniform>;
  /** GLSL functions for `fragment` to call. */
  lib?: string;
  /** Draws below the collar as if this many metres nearer, so hair lying on the capelet is never cut by it. Below 0 it draws the hips and seat further off, so the cloth over them wins. */
  nearer?: THREE.IUniform & { /** rest height where it fades out; below 0 it is for the forearms instead, with an amount for each */ top?: number; arms?: THREE.IUniform<THREE.Vector2> };
  /** Uniforms of her arms, for hair that must stay on top of a sleeve or a lifted capelet. */
  arms?: Record<string, THREE.IUniform>;
  /** How many times thinner than herself she is, front to back. */
  thin?: THREE.IUniform<number>;
  /** The mesh carries its rest pose in `aRest`, because its own positions have been moved. */
  rest?: boolean;
}
const holeFn = (f: Fabric) => `${FABRIC_LIB}\nfloat tornAt(vec3 p, float k) { ${f.hole} return h; }`;

/** Adds the movement of hanging or loose cloth to a vertex shader, after everything else. */
export function soften(vs: string, drop?: unknown, cage?: unknown, normals = true) {
  if (drop) { vs = vs.replace('#include <common>', `#include <common>\n${DROP_LIB}`).replace('#include <skinning_vertex>', '#include <skinning_vertex>' + DROP_MOVE); if (normals) vs = vs.replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\ndropTurn(objectNormal);'); }
  if (cage) vs = vs.replace('#include <common>', `#include <common>\nuniform vec3 uCageSize;\n${CAGE_LIB}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${normals ? 'transformed = cageP;' : '{ vec3 cn = vec3(0., 1., 0.); cage(transformed, cn); }'}`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 cageP; cage(cageP, objectNormal);');
  return vs;
}
const overArms = (vs: string) => vs.replace('#include <common>', '#include <common>\n' + ARM_LIB + 'uniform float uArmHair;').replace('#include <skinning_vertex>', '#include <skinning_vertex>\nif (uArmHair * uArmC.w > 0.) { vec3 ap = armRound(transformed), am = normalize(ap - uArmC.xyz) * min(uArmHair, 1.) * clamp(.013 * uArmC.w + .72 * armLift(ap), 0., (.08 + .04 * max(0., uArmHair - 1.)) * uArmC.w) * smoothstep(1.435, 1.36, position.y); transformed += am / uArmThin; }');
/** `top` 0 is for legs: only the knees move. */
/** The forearms, by side: x her left, y her right. Hands move less, or one behind her head would show through it. */
const FOREARM = '(position.x > 0. ? uForearm.x : uForearm.y) * (smoothstep(.29, .345, abs(position.x)) - .45 * smoothstep(.17, .21, abs(position.x)) * smoothstep(.32, .29, abs(position.x))) * mix(.6, 1., smoothstep(.485, .45, abs(position.x)));';
const NEARER = (top = 1.435) => '\n{ float nk = ' + (top < 0 ? FOREARM : 'uNearer * ') + (top < 0 ? '' : top ? 'smoothstep(' + top.toFixed(3) + ', ' + (top - .05).toFixed(3) + ', position.y); if (uNearer < 0.) nk *= smoothstep(.69, .76, position.y);' : 'smoothstep(.30, .38, position.y) * smoothstep(.70, .60, position.y);') + ' vec4 nq = projectionMatrix * vec4(mvPosition.xyz * (1. - min(nk / max(length(mvPosition.xyz), 1e-4), .2)), 1.); gl_Position.z = nq.z / nq.w * gl_Position.w; }';
/** Moves the point and its normal together, before three.js skins the normal. */
const shaped = (move: string) => `\nvec3 shapedP; { vec3 transformed = position; ${move} shapedP = transformed; } shapeBody(shapedP, objectNormal);`;

/**
 * Shadows cast by one part on another are drawn with a brush: an even blur with no grain in it, cut to a clean line. The
 * blur rounds off every small bump in the shape. three.js would scatter its samples differently at each pixel, which frays.
 */
const DRAWN = `
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
  float drawnShadow(sampler2DShadow map, vec2 size, float strength, float bias, float radius, vec4 c) {
    c.xyz /= c.w; 
    #ifdef USE_REVERSED_DEPTH_BUFFER
      c.z -= bias;
    #else
      c.z += bias;
    #endif
    if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return 1.; vec2 e = 2.3 / size; float a = 0.;
    for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) a += texture(map, vec3(c.xy + (vec2(i, j) - 1.5) * e, c.z)) * (i == 0 || i == 3 ? 1. : 3.) * (j == 0 || j == 3 ? 1. : 3.);
    a /= 64.; float w = clamp(fwidth(a) * .75, .04, .30); return mix(1., smoothstep(.5 - w, .5 + w, a), strength);
  }
  #endif`;
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(/getShadow\( directionalShadowMap/, 'drawnShadow( directionalShadowMap');

/** The same clean shadow for a floor or wall. */
export function drawnReceiver<M extends THREE.Material>(m: M): M {
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>' + DRAWN).replace('#include <shadowmask_pars_fragment>', THREE.ShaderChunk.shadowmask_pars_fragment.replace('getShadow( directionalShadowMap', 'drawnShadow( directionalShadowMap')); };
  m.customProgramCacheKey = () => 'drawn-receiver'; return m;
}

/** Smooths cut-out edges by coverage, while the picture itself stays opaque. Otherwise the page shows through as a pale rim. */
export function softEdges<M extends THREE.Material>(m: M): M { m.alphaToCoverage = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; return m; }

export function toonMaterial(o: ToonOptions): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({
    color: o.color, side: o.side ?? THREE.FrontSide, vertexColors: o.vertexColors ?? false,
  });
  const back = { value: new THREE.Color(o.back ?? o.color) };
  const bias = { value: o.bias ?? 0 }, thin = o.thin ?? { value: 1 };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, o.uniforms, o.body, o.drop, o.cage, { uBack: back, uBias: bias, uTime: toonGlobals.uTime, uThin: thin });
    const decl = Object.entries(o.uniforms ?? {}).map(([k, u]) => `uniform ${glslType(u.value)} ${k};`).join('\n'), move = (o.fabric?.displace ?? '') + (o.displace ?? '');
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vToonUv; varying vec3 vToonN; varying vec3 vToonV; varying vec3 vRest;\n${o.rest ? 'attribute vec3 aRest;' : ''}\n${move || o.after ? decl : ''}\n${o.fabric?.displace ? FABRIC_LIB : ''}\n${o.body ? BODY_LIB : ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>${o.body ? shaped(move) + (o.after ?? '') : ''}`)
      .replace('#include <skinbase_vertex>', `#include <skinbase_vertex>${o.body ? BODY_SKIN : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = ${o.rest ? 'aRest' : 'position'}; ${o.body ? 'transformed = shapedP;' : move}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvToonN = normalize(normalMatrix * objectNormal); vToonV = -mvPosition.xyz;\n#ifdef TOON_UV\nvToonUv = uv;\n#else\nvToonUv = vec2(0.);\n#endif');
    s.vertexShader = soften(s.vertexShader, o.drop, o.cage);
    // Pressed flat as paper she is still drawn as if round: her light and shadow stay where they were.
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uThin;').replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\n#ifdef USE_SKINNING\nobjectNormal.z *= uThin;\n#endif');
    if (o.nearer) { s.uniforms.uNearer = o.nearer; if (o.nearer.arms) s.uniforms.uForearm = o.nearer.arms; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uNearer; uniform vec2 uForearm;').replace('#include <project_vertex>', '#include <project_vertex>' + NEARER(o.nearer.top)); }
    if (o.arms) { Object.assign(s.uniforms, o.arms); s.vertexShader = overArms(s.vertexShader); }
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vToonUv; varying vec3 vToonN; varying vec3 vToonV; varying vec3 vRest;
        uniform vec3 uBack; uniform float uBias; uniform float uTime;
        ${decl}
        ${o.fabric ? holeFn(o.fabric) : ''}
        ${o.lib ?? ''}`)
      .replace('#include <gradientmap_pars_fragment>', `
        vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
          float d = dot( normal, lightDirection ) + uBias;
          ${o.flat ? 'return vec3( 1. );' : 'float w = clamp( fwidth( d ) * .9, .003, .025 ); return vec3( smoothstep( .010 - w, .010 + w, d ) );'}
        }`)
      .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>' + DRAWN)
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.back !== undefined ? 'if (!gl_FrontFacing) diffuseColor.rgb = uBack;' : ''}
        ${o.fragment ?? ''}
        ${o.fabric ? `if (uTear > 0. ${o.fabric.when ? '|| ' + o.fabric.when : ''}) { float th = tornAt(vRest, uTear), fy = dot(vRest, vec3(49., 83., 38.)) + sin(dot(vRest, vec3(90., -60., 70.))) * .22, fr = fract(sin(floor(fy) * 12.9) * 43.7), reach_ = ${((o.fabric.fray ?? 0) * 1.25).toFixed(4)} * min(1., uTear * 30.) * step(.52, fr) * fr, strand_ = th > 0. && th < reach_ ? clamp(.5 + (.075 * (1.15 - th / max(reach_, 1e-5)) - abs(fract(fy) - .5)) / max(fwidth(fy), 1e-4), 0., 1.) * min(1., .15 / max(fwidth(fy), 1e-4)) : 0.; float ew_ = clamp(fwidth(th), 1e-5, 1.6 * length(fwidth(vRest))), cover = max(clamp(.5 - th / ew_, 0., 1.), strand_);      // too far away to draw one by one, threads fade instead of breaking up into dots
         if (cover <= .02) discard; diffuseColor.a *= cover; float side_on = smoothstep(.12, .42, abs(dot(normalize(vToonN), normalize(vToonV)))); if (th > 0.) diffuseColor.rgb *= .62; else { diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.20 + .035, side_on * smoothstep(-.0056 - ew_ * .7, -.0056 + ew_ * .7, th)); diffuseColor.rgb *= mix(1., .26, side_on * smoothstep(-.0026 - ew_ * 1.6, -.0026 - ew_ * .4, th)); } }` : ''}
        ${o.fabric?.crease ? `if (uTaut > 0.) {      // A few pull lines of different lengths fan out from where the cloth is held, unlike on her two sides: evenly spaced ones would look like ribs.
          vec2 cq = vec2(${o.fabric.crease[0].toFixed(3)} - abs(vRest.x), vRest.y - ${o.fabric.crease[1].toFixed(3)}) / ${o.fabric.crease[2].toFixed(3)}; float cr = length(cq), ca = atan(cq.y, cq.x), cs = vRest.x < 0. ? 0. : 1., cz = vRest.z < 0. ? .37 : 0., cl = 0.;
          for (int i = 0; i < 6; i++) { float f = float(i), h1 = fract(sin(f * 12.99 + cs * 4.1 + cz * 9.7) * 437.58), h2 = fract(sin(f * 78.23 + cs * 7.7 + cz * 3.3) * 143.76), at = -1.25 + f * .46 + (h1 - .5) * .36, len = 1.0 + 2.1 * h2 * h2 + .5 * h1, t = clamp((cr - .22 - .25 * h1) / len, 0., 1.), off = ca - at - (h2 - .5) * .22 * cr;
            float across = abs(cr * sin(off)) + step(1.4, abs(off)) * 9., wide = .070 * uTaut * (.55 + .6 * h2) * pow(max(sin(3.1416 * pow(t, .62)), 0.), .8), aw = max(fwidth(cr * sin(off)), 1e-4); cl = max(cl, step(.001, wide) * smoothstep(aw, -aw, across - wide)); }
          diffuseColor.rgb *= 1. - .36 * min(1., uTaut * 1.6) * cl; }` : ''}`)
      .replace('#include <opaque_fragment>', `${o.shade ? `float litK = clamp( reflectedLight.directDiffuse.g / max( diffuseColor.g * .30, 1e-3 ), 0., 1. ); outgoingLight *= mix( vec3(${o.shade.map((v) => v.toFixed(3)).join()}), vec3(1.), litK );` : ''}${o.post ?? ''}\n#include <opaque_fragment>`);
  };
  // Materials with different injected code must not share a program.
  const key = JSON.stringify([o.shade, o.flat, o.fragment, o.post, o.back !== undefined, o.fabric?.hole, o.displace, o.after, o.rest, !!o.body, !!o.drop, !!o.cage, o.nearer ? o.nearer.top ?? 1 : 0, !!o.arms, o.lib?.length, Object.keys(o.uniforms ?? {})]);
  m.customProgramCacheKey = () => key;
  if (o.fabric) softEdges(m);
  m.userData.outline = o.outline; m.userData.back = back;
  return m;
}

function glslType(v: unknown): string {
  if (v instanceof THREE.Vector4) return 'vec4';
  if (typeof v === 'number') return 'float';
  if (v instanceof THREE.Texture) return 'sampler2D';
  if (v instanceof THREE.Vector2) return 'vec2';
  return 'vec3';
}

const outlineCache = new Map<string, THREE.ShaderMaterial | THREE.MeshBasicMaterial>();

/** Inverted-hull ink outline with constant on-screen width. Works for skinned and static meshes. */
export function outlineMaterial(color: THREE.ColorRepresentation, scale = 1, cloth?: { fabric: Fabric; uniforms: Record<string, THREE.IUniform> }, body?: Record<string, THREE.IUniform>, soft: Pick<ToonOptions, 'drop' | 'cage' | 'nearer' | 'arms'> & { /** a color the line turns to, and how far */ ink?: THREE.IUniform<THREE.Vector4> } = {}, back = 1): THREE.Material {      // the line thins out toward the tip of a lock
  const key = new THREE.Color(color).getHexString() + scale;
  const own = cloth || body || soft.drop || soft.cage || soft.ink, hit = own ? undefined : outlineCache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, ...(soft.cage ? { polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 40 } : cloth || body ? { polygonOffset: true, polygonOffsetFactor: 2 * back, polygonOffsetUnits: 16 * back } : {}) });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uResolution: toonGlobals.uResolution, uOutlinePx: toonGlobals.uOutlinePx, uScale: { value: scale } }, cloth?.uniforms, body, soft.drop, soft.cage);
    if (body) s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${BODY_LIB}`);
    if (cloth) {
      const decl = Object.entries(cloth.uniforms).map(([k, u]) => `uniform ${glslType(u.value)} ${k};`).join('\n');
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest;\n${decl}\n${cloth.fabric.displace ? FABRIC_LIB : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = position; ${body ? '' : cloth.fabric.displace ?? ''}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest;\n${decl}\n${holeFn(cloth.fabric)}`).replace('#include <color_fragment>', `#include <color_fragment>\nif (uTear > 0. ${cloth.fabric.when ? '|| ' + cloth.fabric.when : ''}) { if (tornAt(vRest, uTear) > -.001) discard; }`);
    }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uResolution; uniform float uOutlinePx; uniform float uScale;')
      // MeshBasicMaterial skips normals unless an env map is used; compute them ourselves.
      .replace('#include <skinbase_vertex>', '')
      .replace(/#if defined \( USE_ENVMAP \) \|\| defined \( USE_SKINNING \)[\s\S]*?#endif/, `
        #include <beginnormal_vertex>
        ${body ? shaped(cloth?.fabric.displace ?? '') : ''}
        #include <morphnormal_vertex>
        #include <skinbase_vertex>${body ? BODY_SKIN : ''}
        #include <skinnormal_vertex>`)
      .replace('#include <begin_vertex>', body ? '#include <begin_vertex>\ntransformed = shapedP;' : '#include <begin_vertex>')
      .replace('#include <project_vertex>', `#include <project_vertex>
        ${body ? '// Where a limb leaves the balloon the skin folds. Ink there is pushed back along the line of sight, so it cannot show through the fold.\n        { float bw = clamp(aBody.z, 0., 1.), fold = uBallA.x * step(aBody.x, 1.5) * (1. - abs(2. * bw - 1.)); if (fold > 0.) gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1. + .06 * min(1., fold * 3.)), 1.); }' : ''}
        vec3 vn = normalize( mat3( modelViewMatrix ) * objectNormal );
        vec2 cn = ( projectionMatrix * vec4( vn, 0. ) ).xy;
        cn = cn / max( length( cn ), 1e-5 );
        gl_Position.xy += cn * uOutlinePx * uScale${soft.nearer && soft.nearer.top !== 0 ? ' * (1. - smoothstep(.72, .985, uv.y))' : ''} * 2. / uResolution * gl_Position.w;`);
  };
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base(s, r); s.vertexShader = soften(s.vertexShader, soft.drop, soft.cage); if (soft.ink) { s.uniforms.uInk = soft.ink; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uInk;').replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, uInk.rgb, uInk.a);\n#include <opaque_fragment>'); } if (soft.arms) { Object.assign(s.uniforms, soft.arms); s.vertexShader = overArms(s.vertexShader); } if (soft.nearer) { s.uniforms.uNearer = soft.nearer; if (soft.nearer.arms) s.uniforms.uForearm = soft.nearer.arms; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uNearer; uniform vec2 uForearm;').replace(/(gl_Position\.xy \+= cn[^\n]*;)/, '$1' + NEARER(soft.nearer!.top)); } };
  m.customProgramCacheKey = () => 'outline' + !!body + !!soft.drop + !!soft.cage + (soft.nearer ? soft.nearer.top ?? 1 : 0) + !!soft.arms + !!soft.ink + (cloth ? cloth.fabric.hole + cloth.fabric.displace : '');
  if (!own) outlineCache.set(key, m);
  return m;
}
