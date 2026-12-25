import * as THREE from 'three';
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
  /** Shifts the light/shadow boundary. */
  bias?: number;
  /** Damage recipe for clothing. `uTear` and `uTaut` must be among the uniforms. */
  fabric?: Fabric;
  /** GLSL that may modify `transformed`, in rest-pose metres. */
  displace?: string;
  /** GLSL functions for `fragment` to call. */
  lib?: string;
  /** The mesh carries its rest pose in `aRest`, because its own positions have been moved. */
  rest?: boolean;
}
const holeFn = (f: Fabric) => `${FABRIC_LIB}\nfloat tornAt(vec3 p, float k) { ${f.hole} return h; }`;

export function toonMaterial(o: ToonOptions): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({
    color: o.color, side: o.side ?? THREE.FrontSide, vertexColors: o.vertexColors ?? false,
  });
  const back = { value: new THREE.Color(o.back ?? o.color) };
  const bias = { value: o.bias ?? 0 };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, o.uniforms, { uBack: back, uBias: bias, uTime: toonGlobals.uTime });
    const decl = Object.entries(o.uniforms ?? {}).map(([k, u]) => `uniform ${glslType(u.value)} ${k};`).join('\n'), move = (o.fabric?.displace ?? '') + (o.displace ?? '');
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vToonUv; varying vec3 vToonN; varying vec3 vToonV; varying vec3 vRest;\n${o.rest ? 'attribute vec3 aRest;' : ''}\n${move ? decl : ''}\n${o.fabric?.displace ? FABRIC_LIB : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = ${o.rest ? 'aRest' : 'position'}; ${move}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvToonN = normalize(normalMatrix * objectNormal); vToonV = -mvPosition.xyz;\n#ifdef TOON_UV\nvToonUv = uv;\n#else\nvToonUv = vec2(0.);\n#endif');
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
          return vec3( smoothstep( -0.015, 0.035, d ) );
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.back !== undefined ? 'if (!gl_FrontFacing) diffuseColor.rgb = uBack;' : ''}
        ${o.fragment ?? ''}
        ${o.fabric ? `if (uTear > 0. ${o.fabric.when ? '|| ' + o.fabric.when : ''}) { float th = tornAt(vRest, uTear), fy = dot(vRest, vec3(143., 231., 97.)), loose = ${(o.fabric.fray ?? 0).toFixed(4)} * step(.80, fract(fy)) * (.35 + .65 * fract(sin(floor(fy) * 12.9) * 43.7)); if (th > loose) discard; if (th > 0.) diffuseColor.rgb *= 1.35; diffuseColor.rgb *= mix(1., .30, smoothstep(-.0042, -.0030, th)) * mix(1., 1.22, smoothstep(-.012, -.010, th)); }` : ''}
        ${o.fabric?.crease ? `if (uTaut > 0.) { vec2 cq = vec2(abs(vRest.x) - ${o.fabric.crease[0].toFixed(3)}, vRest.y - ${o.fabric.crease[1].toFixed(3)}); float cl = sin(cq.y * 210. + cq.x * 120. + sin(vRest.x * 60. + vRest.z * 50.) * 1.3); diffuseColor.rgb *= 1. - .42 * uTaut * smoothstep(.62, .80, cl) * exp(-dot(cq, cq) / ${(o.fabric.crease[2] ** 2 * 1.6).toFixed(5)}); }` : ''}`)
      .replace('#include <opaque_fragment>', `${o.shade ? `float litK = clamp( reflectedLight.directDiffuse.g / max( diffuseColor.g * .30, 1e-3 ), 0., 1. ); outgoingLight *= mix( vec3(${o.shade.map((v) => v.toFixed(3)).join()}), vec3(1.), litK );` : ''}${o.post ?? ''}\n#include <opaque_fragment>`);
  };
  // Materials with different injected code must not share a program.
  const key = JSON.stringify([o.shade, o.fragment, o.post, o.back !== undefined, o.fabric?.hole, o.displace, o.rest, o.lib?.length, Object.keys(o.uniforms ?? {})]);
  m.customProgramCacheKey = () => key;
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
export function outlineMaterial(color: THREE.ColorRepresentation, scale = 1, cloth?: { fabric: Fabric; uniforms: Record<string, THREE.IUniform> }): THREE.Material {
  const key = new THREE.Color(color).getHexString() + scale;
  const hit = cloth ? undefined : outlineCache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uResolution: toonGlobals.uResolution, uOutlinePx: toonGlobals.uOutlinePx, uScale: { value: scale } }, cloth?.uniforms);
    if (cloth) {
      const decl = Object.entries(cloth.uniforms).map(([k, u]) => `uniform ${glslType(u.value)} ${k};`).join('\n');
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest;\n${decl}\n${cloth.fabric.displace ? FABRIC_LIB : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvRest = position; ${cloth.fabric.displace ?? ''}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest;\n${decl}\n${holeFn(cloth.fabric)}`).replace('#include <color_fragment>', `#include <color_fragment>\nif (uTear > 0. ${cloth.fabric.when ? '|| ' + cloth.fabric.when : ''}) { if (tornAt(vRest, uTear) > -.001) discard; }`);
    }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uResolution; uniform float uOutlinePx; uniform float uScale;')
      // MeshBasicMaterial skips normals unless an env map is used; compute them ourselves.
      .replace('#include <skinbase_vertex>', '')
      .replace(/#if defined \( USE_ENVMAP \) \|\| defined \( USE_SKINNING \)[\s\S]*?#endif/, `
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec3 vn = normalize( mat3( modelViewMatrix ) * objectNormal );
        vec2 cn = ( projectionMatrix * vec4( vn, 0. ) ).xy;
        cn = cn / max( length( cn ), 1e-5 );
        gl_Position.xy += cn * uOutlinePx * uScale * 2. / uResolution * gl_Position.w;`);
  };
  m.customProgramCacheKey = () => 'outline' + (cloth?.fabric.hole ?? '');
  if (!cloth) outlineCache.set(key, m);
  return m;
}
