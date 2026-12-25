import * as THREE from 'three';
import type { Tessa } from './tessa';
import { toonMaterial } from './toon';

const SHELLS = 14, SKINS = ['skin_legs', 'skin_torso', 'skin_hands', 'skin_neck', 'bra', 'shorts'];
/**
 * Body hair, drawn as a stack of thin shells over the skin. Each strand is a small cell of rest-pose space, so the
 * same strand lines up through every shell. `uFur` spreads it: shins and forearms first, then the rest of the arms
 * and legs, then the body, hands and neck. After that it only gets longer. Her face never grows any.
 */
export class Fur {
  readonly group = new THREE.Group();
  private wear = { value: new THREE.Vector3(0, 9, 0) };
  private amount = { value: 0 }; private long = { value: 0 }; private boots = { value: new THREE.Vector2() }; private shells: THREE.SkinnedMesh[] = [];
  constructor(private tessa: Tessa, skeleton: THREE.Skeleton) {
    for (const name of SKINS) for (let k = 1; k <= SHELLS; k++) {
      const h = k / SHELLS, u = { uFur: this.amount, uLong: this.long, uH: { value: h }, uBoots: this.boots, uWear: this.wear, uHair: tessa.hairColor, uGlow: tessa.glow };
      const mat = toonMaterial({
        color: '#ffffff', shade: [.62, .62, .76], body: tessa.body.uniforms, uniforms: u,
        after: `{ vec3 lie = objectNormal + vec3(0., -1.15, 0.) * uH * (.35 + .65 * uH); float thin = ${name === 'skin_hands' ? '.30' : name === 'skin_neck' ? '.55' : '1. - .55 * smoothstep(.16, .04, position.y)'}; shapedP += lie * uLong * uH * thin; }`,
        fragment: `if (uWear.x > .5 && vRest.y > 1.02 && (abs(vRest.x) < .165 || uWear.z > .5)) discard; if (vRest.y > uWear.y && vRest.y < 1.05 && abs(vRest.x) < .22) discard;      // nothing grows through a sweater or a skirt
          float thick = smoothstep(.3, .9, uFur); vec3 q = vRest * mix(200., 105., thick), id = floor(q); float r1 = fract(sin(dot(id, vec3(12.99, 78.23, 37.72))) * 43758.5), r2 = fract(r1 * 57.31), r3 = fract(r1 * 131.7);
          float ax = abs(vRest.x), arm = smoothstep(.17, .25, ax) * step(.9, vRest.y), leg = 1. - smoothstep(.60, .80, vRest.y), low = 1. - smoothstep(.42, .60, vRest.y), fore = smoothstep(.27, .33, ax) * step(.9, vRest.y);
          float when = ${name === 'skin_hands' ? '.42' : name === 'skin_neck' ? '.70' : name === 'bra' || name === 'shorts' ? '.52' : 'mix(mix(.50, .24, max(arm, leg)), .02, max(fore, low))'};
          float dense = smoothstep(when, when + .42, uFur); if (uFur > when) dense = max(dense, .16); if (r1 > dense) discard;
          vec2 b = vRest.x > 0. ? uBoots : uBoots.yx; if (b.x > .5 && vRest.y < .17) discard;
          float tall = .55 + .45 * r2; vec3 f = fract(q) - .5 - (vec3(r2, r3, fract(r1 * 311.)) - .5) * .35; bool coat = dense > .985 && uH < .30;      // a solid undercoat once it is thick
          if (!coat && (uH > tall || length(f) > mix(mix(.34, .86, thick), mix(.10, .22, thick), uH / tall))) discard;
          float band = floor((coat ? .1 : uH / tall) * 3.) / 3.; diffuseColor.rgb = mix(uHair, vec3(.40, .47, .66), .55) * mix(.50, 1.30, band) * (.90 + .16 * step(.5, r3));`,
        post: 'outgoingLight += uGlow * vec3(.10, .12, .16);',
      });
      const m = new THREE.SkinnedMesh(tessa.meshes[name].geometry, mat); m.bind(skeleton, new THREE.Matrix4()); m.bindMode = 'detached'; m.frustumCulled = false; m.receiveShadow = true; this.group.add(m); this.shells.push(m);
    }
    this.group.visible = false;
  }
  update(fur: number) {
    this.group.visible = fur > .01; if (!this.group.visible) return; const w = this.tessa.visibleGarments;
    this.amount.value = fur; this.long.value = .010 + .016 * Math.min(fur, .5) + (fur > .5 ? .046 * Math.pow((fur - .5) * 2, .8) : 0); this.boots.value.set(+w.bootL, +w.bootR); this.wear.value.set(+w.turtleneck, w.skirt ? (this.tessa.meshes.skirt_long.visible ? .32 : this.tessa.meshes.trousers.visible ? .09 : .60) : 9, +w.capelet);
  }
}
