import * as THREE from 'three';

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
}

export function toonMaterial(o: ToonOptions): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({
    color: o.color, side: o.side ?? THREE.FrontSide, vertexColors: o.vertexColors ?? false,
  });
  const back = { value: new THREE.Color(o.back ?? o.color) };
  const bias = { value: o.bias ?? 0 };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, o.uniforms, { uBack: back, uBias: bias, uTime: toonGlobals.uTime });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vToonUv; varying vec3 vToonN; varying vec3 vToonV;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvToonN = normalize(normalMatrix * objectNormal); vToonV = -mvPosition.xyz;\n#ifdef TOON_UV\nvToonUv = uv;\n#else\nvToonUv = vec2(0.);\n#endif');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vToonUv; varying vec3 vToonN; varying vec3 vToonV;
        uniform vec3 uBack; uniform float uBias; uniform float uTime;
        ${Object.entries(o.uniforms ?? {}).map(([k, u]) => `uniform ${glslType(u.value)} ${k};`).join('\n')}`)
      .replace('#include <gradientmap_pars_fragment>', `
        vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
          float d = dot( normal, lightDirection ) + uBias;
          return vec3( smoothstep( -0.015, 0.035, d ) );
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${o.back !== undefined ? 'if (!gl_FrontFacing) diffuseColor.rgb = uBack;' : ''}
        ${o.fragment ?? ''}`)
      .replace('#include <opaque_fragment>', `${o.shade ? `float litK = clamp( reflectedLight.directDiffuse.g / max( diffuseColor.g * .30, 1e-3 ), 0., 1. ); outgoingLight *= mix( vec3(${o.shade.map((v) => v.toFixed(3)).join()}), vec3(1.), litK );` : ''}${o.post ?? ''}\n#include <opaque_fragment>`);
  };
  // Materials with different injected code must not share a program.
  const key = JSON.stringify([o.shade, o.fragment, o.post, o.back !== undefined]);
  m.customProgramCacheKey = () => key;
  m.userData.outline = o.outline;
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
export function outlineMaterial(color: THREE.ColorRepresentation, scale = 1): THREE.Material {
  const key = new THREE.Color(color).getHexString() + scale;
  const hit = outlineCache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uResolution: toonGlobals.uResolution, uOutlinePx: toonGlobals.uOutlinePx, uScale: { value: scale } });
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
  m.customProgramCacheKey = () => 'outline';
  outlineCache.set(key, m);
  return m;
}
