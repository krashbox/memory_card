import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FacePainter, SKIN } from './face';
import { Rig } from './rig';
import { outlineMaterial, toonMaterial } from './toon';
import glbUrl from './tessa.glb?url';

export type GarmentId = 'hat' | 'capelet' | 'turtleneck' | 'belt' | 'skirt' | 'tights' | 'bootL' | 'bootR';
/** Mesh names that make up each separately removable garment. */
export const GARMENT_MESHES: Record<GarmentId, string[]> = {
  hat: ['hat_cloth', 'hat_band'], capelet: ['capelet', 'clasp'], turtleneck: ['turtleneck'],
  belt: ['belt', 'belt_buckle'], skirt: ['skirt', 'skirt_lining'], tights: ['tights'], bootL: ['bootL'], bootR: ['bootR'],
};
export const SOLE = 0.024;

export class Tessa {
  readonly group = new THREE.Group();
  readonly face = new FacePainter();
  readonly meshes: Record<string, THREE.SkinnedMesh> = {};
  readonly outlines: Record<string, THREE.SkinnedMesh> = {};
  readonly hairColor = { value: new THREE.Color('#3a4ed2') };
  readonly glow = { value: 0 };
  readonly worn: Record<GarmentId, boolean> = { hat: true, capelet: true, turtleneck: true, belt: true, skirt: true, tights: true, bootL: true, bootR: true };
  rig!: Rig;

  static async load(): Promise<Tessa> {
    const t = new Tessa();
    const data = await fetchBytes(glbUrl);
    const gltf = await new GLTFLoader().parseAsync(data, '');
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
    const mats = this.materials();
    for (const src of skinned) {
      const name = src.name, matName = (src.material as THREE.Material).name;
      const { mat, ink, inkScale } = mats[matName];
      if (src.geometry.attributes.uv) (mat as THREE.MeshToonMaterial).defines = { ...(mat as THREE.MeshToonMaterial).defines, TOON_UV: '', USE_UV: '' };
      const mesh = new THREE.SkinnedMesh(src.geometry, mat);
      mesh.name = name; mesh.bind(skeleton, new THREE.Matrix4()); mesh.bindMode = 'detached';
      mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = !['face', 'ears', 'hair', 'earrings'].includes(name);
      this.group.add(mesh); this.meshes[name] = mesh;
      if (ink) {
        const o = new THREE.SkinnedMesh(src.geometry, outlineMaterial(ink, inkScale ?? 1));
        o.bind(skeleton, new THREE.Matrix4()); o.bindMode = 'detached'; o.frustumCulled = false;
        this.group.add(o); this.outlines[name] = o;
      }
    }
    for (const n of Object.values(GARMENT_MESHES).flat()) if (!this.meshes[n]) throw new Error(`Character model is missing "${n}"`);
    this.applyGarments(); this.setCat(false);
  }

  private materials(): Record<string, { mat: THREE.Material; ink?: string; inkScale?: number }> {
    const shineUniforms = { uGlow: this.glow };
    const rim = 'outgoingLight += uGlow * vec3(.62,.72,.95) * (.09 + pow(1. - abs(dot(normalize(vToonN), normalize(vToonV))), 2.) * .9);';
    const T = (o: Parameters<typeof toonMaterial>[0]) => toonMaterial({ ...o, uniforms: { ...o.uniforms, ...shineUniforms }, post: (o.post ?? '') + rim });
    const fresnel = 'float fres = 1. - abs(dot(normalize(vToonN), normalize(vToonV)));';
    return {
      skin: { mat: T({ color: SKIN, shade: [1.16, 1.0, .92] }), ink: '#7a3d33', inkScale: .85 },
      face: {
        mat: T({ color: SKIN, shade: [1.16, 1.0, .92], bias: .55, uniforms: { uFace: { value: this.face.texture } }, fragment: 'vec4 fp = texture2D(uFace, vToonUv); if (vToonUv.y > 0.) diffuseColor.rgb = fp.rgb;' }),
        ink: '#7a3d33', inkScale: .85,
      },
      hair: {
        mat: T({
          color: '#ffffff', shade: [.78, .80, .92], vertexColors: true, uniforms: { uHair: this.hairColor },
          fragment: 'diffuseColor.rgb *= uHair;',
          post: `${fresnel}
            float band = smoothstep(.42,.5, sin(vToonUv.y*9. + 1.1)) ;
            vec3 vn = normalize(vToonN);
            float sheen = smoothstep(.80,.86, vn.y*.45 + vn.z*.86) * band;
            outgoingLight += sheen * mix(uHair, vec3(.55,.68,1.), .55) * .34;`,
        }), ink: '#141a52',
      },
      cloth: { mat: T({ color: '#62556d', side: THREE.DoubleSide, back: '#463b50', shade: [.86, .84, .92] }), ink: '#1d1624' },
      capelet: { mat: T({ color: '#62556d', side: THREE.DoubleSide, back: '#2a3fc6', shade: [.86, .84, .92] }), ink: '#1d1624' },
      lining: { mat: T({ color: '#241d2b', side: THREE.DoubleSide }) },
      ribbon: { mat: T({ color: '#2743c8' }), ink: '#121a52' },
      knit: {
        mat: T({ color: '#2f2b34', fragment: 'float rib = abs(fract(vToonUv.x*165.) - .5)*2.; float aa = clamp(fwidth(vToonUv.x*165.)*1.2,0.,1.); diffuseColor.rgb *= mix(mix(.62,1.12, smoothstep(.12,.5,rib)), .95, aa);' }),
        ink: '#0d0b11',
      },
      tights: { mat: T({ color: '#8d6860', post: `${fresnel} outgoingLight *= mix(1.06, .56, smoothstep(.25,.95,fres));` }), ink: '#2f1d20', inkScale: .85 },
      leather: { mat: T({ color: '#38313d' }), ink: '#100d14' },
      boot: {
        mat: T({ color: '#3b363f', vertexColors: true, post: 'vec3 bn = normalize(vToonN); float hl = smoothstep(.90,.93, dot(bn, normalize(vec3(.35,.55,.75)))); outgoingLight += hl*vec3(.20,.19,.23);' }),
        ink: '#0d0b10',
      },
      indigo: { mat: T({ color: '#3f3568' }), ink: '#17122c' },
      fur: { mat: T({ color: '#ffffff', shade: [.78, .80, .92], uniforms: { uHair: this.hairColor }, fragment: 'diffuseColor.rgb *= uHair;' }), ink: '#141a52' },
      earinner: { mat: T({ color: '#f3a9a0' }) },
      gold: { mat: T({ color: '#d9962a', post: 'vec3 gn = normalize(vToonN); outgoingLight += smoothstep(.80,.88, dot(gn, normalize(vec3(-.3,.6,.7))))*vec3(.35,.32,.18);' }), ink: '#5a3208', inkScale: .8 },
    };
  }

  setCat(on: boolean) { for (const n of ['cat_tail', 'cat_ears', 'cat_ears_inner']) this.show(n, on); }

  /** Shows garments and hides only the skin they fully cover, so nothing pokes through. */
  applyGarments() {
    const w = this.worn;
    for (const id of Object.keys(w) as GarmentId[]) for (const n of GARMENT_MESHES[id]) this.show(n, w[id]);
    this.show('skin_torso', !w.turtleneck);
    this.show('skin_legs', !w.tights);
    this.show('skin_neck', true); this.show('bra', true); this.show('bloomers', true);
  }
  private show(n: string, v: boolean) {
    if (this.meshes[n]) this.meshes[n].visible = v;
    if (this.outlines[n]) this.outlines[n].visible = v;
  }
}

async function fetchBytes(url: string): Promise<ArrayBuffer> {
  // Single-file builds inline the model as a data URL; decode it locally because some hosts block fetch(data:).
  if (url.startsWith('data:')) {
    const bin = atob(url.slice(url.indexOf(',') + 1)), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load the character model (${r.status})`);
  return r.arrayBuffer();
}
