import * as THREE from 'three';
import { ballOf } from '../sim/ball';
import type { GarmentId } from '../sim/garments';
import type { Shape } from '../sim/simulation';
import { Animator, type Direction } from './animator';
import { Tessa } from './tessa';
import { softEdges } from './toon';

const { lerp, smoothstep } = THREE.MathUtils;
const NATURAL_HAIR = new THREE.Color('#3444ac'), NATURAL_EYES = new THREE.Color('#e79a1c');
export type Wardrobe = Record<GarmentId, { tear: number; broken: boolean; taut: number; toes?: { L: number; R: number } }>;

/** One visible Tessa: model, animator and everything that turns a Shape into looks and placement. */
export class Figure {
  readonly animator: Animator;
  readonly root = new THREE.Matrix4();
  /** World position of the middle of her head. */
  readonly head = new THREE.Vector3();
  private time = 0;
  constructor(readonly tessa: Tessa) { this.animator = new Animator(tessa); }

  /** Whole-body squash from Springwater and jelly, flattening from Paper Thin. */
  private stretch(s: Shape, calm: boolean) {
    const amp = calm ? .25 : 1, b = amp * ((s.spring < 1 ? s.spring * .17 : .17 + .55 * (1 - 1 / s.spring)) * Math.sin(this.time * 6.4) + s.gel * (.012 * Math.sin(this.time * 12.5) + .55 * this.tessa.soft.jelly.at.w)), wide = 1 - b * .55;
    return new THREE.Vector3(wide, 1 + b, wide / (1 + 24 * s.flat));
  }
  /**
   * lift: soles above the floor. turn: 0 upright .. 1 upside down on a ceiling `footing` metres up. x: sideways offset.
   * headroom: metres of clear space above the soles; wingroom: the same for her wings, which stay under the roof until it is gone. behind, beside: the same from her to the back and side walls.
   */
  update(dt: number, shape: Shape, wardrobe: Wardrobe, dir: Direction, place: { x: number; lift: number; turn: number; footing: number; headroom: number; wingroom?: number; behind?: number; beside?: number }) {
    const { tessa, animator } = this, S = shape.scale, pace = shape.tempo * (1 - .88 * smoothstep(shape.stone, .35, 1)), step = dt * pace; this.time += step;
    const k = this.stretch(shape, dir.calm), mid = .8 * S, up = lerp(place.lift + mid, place.footing - mid, place.turn);
    this.root.makeTranslation(place.x, up, 0).multiply(new THREE.Matrix4().makeRotationZ(place.turn * Math.PI)).multiply(new THREE.Matrix4().makeTranslation(0, -mid, 0)).scale(k.multiplyScalar(S));
    tessa.thin.value = 1 + 24 * shape.flat; tessa.rig.root.copy(this.root); tessa.dress(wardrobe, shape.outfit, shape.outfitMix);
    animator.update(step, shape, place.turn > .02 ? 0 : place.lift / S, dir); animator.fitHat(place.headroom / S);
    const ball = ballOf(shape.inflate), jig = tessa.soft.jelly.at;
    tessa.soft.crossed = animator.tented; tessa.soft.aside = animator.sideways; tessa.soft.strands(step, this.root, S, place.lift / S, ball, Math.max(ball.blend * (1 + shape.inflate * .3), shape.plump, shape.heft, shape.gel), dir.calm);
    tessa.body.uniforms.uJig.value.copy(jig); tessa.body.uniforms.uBallA.value.z *= 1 + jig.w; tessa.body.uniforms.uBallB.value.x *= 1 - jig.w * .5;
    tessa.rig.write(); tessa.soft.cloth(step, 1 - ball.blend, dir.calm, animator.low); const chest = (tessa.rig.by.upperChest.bone.matrixWorld.elements[13] - place.lift) / S, free = place.turn > .02; tessa.wings.update(this.time, tessa.rig.by.upperChest.bone.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -ball.blend * Math.max(0, ball.wide * .8 - .13))), shape.wings, free ? 1e3 : (place.wingroom ?? place.headroom) / S - chest, free ? 1e3 : chest + place.lift / S, (place.behind ?? 1e3) / S, (place.beside ?? 1e3) / S);
    this.head.setFromMatrixPosition(tessa.rig.by.head.bone.matrixWorld);

    const paint = (base: THREE.Color, hsl: Shape['hairColor']) => (hsl ? base.clone().lerp(new THREE.Color().setHSL(...hsl), shape.colorMix) : base);
    tessa.hairColor.value.copy(paint(NATURAL_HAIR, shape.hairColor)); tessa.face.irisColor = '#' + paint(NATURAL_EYES, shape.eyeColor).getHexString(); tessa.face.browColor = '#' + tessa.hairColor.value.clone().multiplyScalar(.36).getHexString();
    tessa.fur.update(shape.fur);
    tessa.glow.value = Math.min(2.4, Math.sqrt(shape.glow) * .85) * (.92 + Math.sin(this.time * 1.8) * .08);
    tessa.puff.value = Math.min(1.4, Math.max(0, Math.max(shape.legL, shape.legR) - 1) * 2); tessa.inked(shape.stone, Math.sqrt(shape.gel), Math.sqrt(shape.crystal)); tessa.form.stone.value = shape.stone; tessa.form.gel.value = Math.sqrt(shape.gel); tessa.form.crystal.value = Math.sqrt(shape.crystal);
  }
}
/** How solid the whole covered figure looks. She always fades as one, so nothing underneath can show through. */
export const solidity = (s: Shape) => (1 - .95 * s.fade) * (1 - .22 * Math.sqrt(s.gel)) * (1 - .10 * Math.sqrt(s.crystal));

/** Draws a group into its own image and lays it over the room at reduced strength. */
export class Veil {
  private target = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType });
  private quad: THREE.Mesh; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uImage: { value: null }, uStrength: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D uImage; uniform float uStrength;
      void main(){ vec4 t = texture2D(uImage, vUv); if (t.a < .002) discard; gl_FragColor = vec4(t.rgb / t.a, 1.);
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * t.a * uStrength, t.a * uStrength); }`,
  });
  constructor() { this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false; this.scene.add(this.quad); }

  render(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, figures: THREE.Object3D[], strength: number) {
    const size = r.getDrawingBufferSize(new THREE.Vector2()); if (this.target.width !== size.x || this.target.height !== size.y) this.target.setSize(size.x, size.y);
    const others = scene.children.filter((o) => o.visible && !(o as THREE.Light).isLight && !figures.includes(o)), seen = figures.filter((f) => f.visible);
    // Cloth with soft edges leaves the picture's alpha alone, which here would mean it is not there at all. For this pass it writes its own.
    const soft = new Set<THREE.Material>(); for (const f of seen) f.traverseVisible((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !Array.isArray(m) && m.alphaToCoverage && m.blending === THREE.CustomBlending) soft.add(m); });
    for (const m of soft) { m.blendSrc = THREE.SrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.ZeroFactor; }
    for (const o of others) o.visible = false; r.setRenderTarget(this.target); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, camera); r.setRenderTarget(null); for (const o of others) o.visible = true; for (const m of soft) softEdges(m);
    // The room keeps the shadow cast in the first pass while she is still mostly solid.
    r.shadowMap.autoUpdate = strength < .45; for (const f of seen) f.visible = false; r.render(scene, camera); r.shadowMap.autoUpdate = true;
    this.mat.uniforms.uImage.value = this.target.texture; this.mat.uniforms.uStrength.value = strength; const keep = r.autoClear; r.autoClear = false; r.render(this.scene, this.cam); r.autoClear = keep; for (const f of seen) f.visible = true;
  }
}
