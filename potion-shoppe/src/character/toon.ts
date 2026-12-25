import * as THREE from 'three';
import { BODY_LIB, BODY_SKIN } from './body';
import { CAGE_LIB } from './cage';
import { DROP_LIB, DROP_MOVE } from './soft';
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
  /** Draws below the collar as if this many metres nearer, so hair lying on the capelet is never cut by it. */
  nearer?: THREE.IUniform;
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
const NEARER = '\n{ float nk = uNearer * smoothstep(1.435, 1.385, position.y); vec4 nq = projectionMatrix * vec4(mvPosition.xyz * (1. - min(nk / max(length(mvPosition.xyz), 1e-4), .2)), 1.); gl_Position.z = nq.z / nq.w * gl_Position.w; }';
/** Moves the point and its normal together, before three.js skins the normal. */
const shaped = (move: string) => `\nvec3 shapedP; { vec3 transformed = position; ${move} shapedP = transformed; } shapeBody(shapedP, objectNormal);`;

/** Shadows cast by one part on another keep a clean, drawn edge, however softly they fall on the room. */
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(/getShadow\( directionalShadowMap([^;]*?)vDirectionalShadowCoord\[ i \] \)/, 'smoothstep(.36, .64, getShadow( directionalShadowMap$1vDirectionalShadowCoord[ i ] ))').replace('directionalLightShadow.shadowRadius', 'min(directionalLightShadow.shadowRadius, 1.6)');

/** Smooths cut-out edges by coverage, while the picture itself stays opaque. Otherwise the page shows through as a pale rim. */
export function softEdges<M extends THREE.Material>(m: M): M { m.alphaToCoverage = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; return m; }

export function toonMaterial(o: ToonOptions): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({
    color: o.color, side: o.side ?? THREE.FrontSide, vertexColors: o.vertexColors ?? false,
  });
  const back = { value: new THREE.Color(o.back ?? o.color) };
  const bias = { value: o.bias ?? 0 };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, o.uniforms, o.body, o.drop, o.cage, { uBack: back, uBias: bias, uTime: toonGlobals.uTime });
    const decl = Object.entries(o.uniforms ?? {}).map(([k, u]) => `uniform ${glslType(u.value)} ${k};`).join('\n'), move = (o.fabric?.displace ?? '') + (o.displace ?? '');
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vToonUv; varying vec3 vToonN; varying vec3 vToonV; varying vec3 vRest;\n${o.rest ? 'attribute vec3 aRest;' : ''}\n${move || o.after ? decl : ''}\n${o.fabric?.displace ? FABRIC_LIB : ''}\n${o.body ? BODY_LIB : ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>${o.body ? shaped(move) + (o.after ?? '') : ''}`)
      .replace('#include <skinbase_vertex>', `#include <skinbase_vertex>${o.body ? BODY_SKIN : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = ${o.rest ? 'aRest' : 'position'}; ${o.body ? 'transformed = shapedP;' : move}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvToonN = normalize(normalMatrix * objectNormal); vToonV = -mvPosition.xyz;\n#ifdef TOON_UV\nvToonUv = uv;\n#else\nvToonUv = vec2(0.);\n#endif');
    s.vertexShader = soften(s.vertexShader, o.drop, o.cage);
    if (o.nearer) { s.uniforms.uNearer = o.nearer; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uNearer;').replace('#include <project_vertex>', '#include <project_vertex>' + NEARER); }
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
          return vec3( ${o.flat ? '1.' : 'smoothstep( -0.015, 0.035, d )'} );
        }`)
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.back !== undefined ? 'if (!gl_FrontFacing) diffuseColor.rgb = uBack;' : ''}
        ${o.fragment ?? ''}
        ${o.fabric ? `if (uTear > 0. ${o.fabric.when ? '|| ' + o.fabric.when : ''}) { float th = tornAt(vRest, uTear), fy = dot(vRest, vec3(143., 231., 97.)), loose = ${(o.fabric.fray ?? 0).toFixed(4)} * min(1., uTear * 30.) * step(.80, fract(fy)) * (.35 + .65 * fract(sin(floor(fy) * 12.9) * 43.7)); float cover = clamp(.5 - (th - loose) / max(fwidth(th), 1e-5), 0., 1.); if (cover <= .02) discard; diffuseColor.a *= cover; if (th > 0.) diffuseColor.rgb *= 1.35; diffuseColor.rgb *= mix(1., .30, smoothstep(-.0042, -.0030, th)) * mix(1., 1.22, smoothstep(-.012, -.010, th)); }` : ''}
        ${o.fabric?.crease ? `if (uTaut > 0.) { vec2 cq = vec2(abs(vRest.x) - ${o.fabric.crease[0].toFixed(3)}, vRest.y - ${o.fabric.crease[1].toFixed(3)}); float cl = sin(cq.y * 210. + cq.x * 120. + sin(vRest.x * 60. + vRest.z * 50.) * 1.3); diffuseColor.rgb *= 1. - .42 * uTaut * smoothstep(.62, .80, cl) * exp(-dot(cq, cq) / ${(o.fabric.crease[2] ** 2 * 1.6).toFixed(5)}); }` : ''}`)
      .replace('#include <opaque_fragment>', `${o.shade ? `float litK = clamp( reflectedLight.directDiffuse.g / max( diffuseColor.g * .30, 1e-3 ), 0., 1. ); outgoingLight *= mix( vec3(${o.shade.map((v) => v.toFixed(3)).join()}), vec3(1.), litK );` : ''}${o.post ?? ''}\n#include <opaque_fragment>`);
  };
  // Materials with different injected code must not share a program.
  const key = JSON.stringify([o.shade, o.flat, o.fragment, o.post, o.back !== undefined, o.fabric?.hole, o.displace, o.after, o.rest, !!o.body, !!o.drop, !!o.cage, !!o.nearer, o.lib?.length, Object.keys(o.uniforms ?? {})]);
  m.customProgramCacheKey = () => key;
  if (o.fabric) softEdges(m);
  m.userData.outline = o.outline; m.userData.back = back;
  return m;
}

function glslType(v: unknown): string {
  if (typeof v === 'number') return 'float';
  if (v instanceof THREE.Texture) return 'sampler2D';
  if (v instanceof THREE.Vector2) return 'vec2';
  return 'vec3';
}

const outlineCache = new Map<string, THREE.ShaderMaterial | THREE.MeshBasicMaterial>();

/** Inverted-hull ink outline with constant on-screen width. Works for skinned and static meshes. */
export function outlineMaterial(color: THREE.ColorRepresentation, scale = 1, cloth?: { fabric: Fabric; uniforms: Record<string, THREE.IUniform> }, body?: Record<string, THREE.IUniform>, soft: Pick<ToonOptions, 'drop' | 'cage' | 'nearer'> = {}): THREE.Material {
  const key = new THREE.Color(color).getHexString() + scale;
  const own = cloth || body || soft.drop || soft.cage, hit = own ? undefined : outlineCache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, ...(soft.cage ? { polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 40 } : cloth || body ? { polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 16 } : {}) });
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
        vec3 vn = normalize( mat3( modelViewMatrix ) * objectNormal );
        vec2 cn = ( projectionMatrix * vec4( vn, 0. ) ).xy;
        cn = cn / max( length( cn ), 1e-5 );
        gl_Position.xy += cn * uOutlinePx * uScale * 2. / uResolution * gl_Position.w;`);
  };
  const base = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { base(s, r); s.vertexShader = soften(s.vertexShader, soft.drop, soft.cage); if (soft.nearer) { s.uniforms.uNearer = soft.nearer; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uNearer;').replace(/(gl_Position\.xy \+= cn[^\n]*;)/, '$1' + NEARER); } };
  m.customProgramCacheKey = () => 'outline' + !!body + !!soft.drop + !!soft.cage + !!soft.nearer + (cloth ? cloth.fabric.hole + cloth.fabric.displace : '');
  if (!own) outlineCache.set(key, m);
  return m;
}
