import * as THREE from 'three';
import type { Tessa } from './tessa';
import { toonMaterial } from './toon';

/** Her coat is a dustier, softer blue than the hair on her head, so the two stay apart. */
const TONE = 'vec3 furTone(vec3 h) { float g = dot(h, vec3(.3, .5, .2)); return mix(h, vec3(g), .20) * vec3(1.34, 1.22, 1.) + vec3(.030, .032, .040); }';
/** The coat turns to jelly, glass or stone with the rest of her. Only its shades carry over, so the drawn strands stay readable. */
const FURFORMS = `if (uGel + uCrystal + uStone > .001) { vec3 fk = vec3(.3, .6, .1); float fl = clamp(dot(outgoingLight, fk) / max(dot(furTone(uHair), fk), 1e-3), 0., 1.25);
  outgoingLight = mix(outgoingLight, mix(vec3(.03, .26, .24), vec3(.42, .93, .72), fl), uGel * .92);
  vec3 fc = floor(vec3(vRest.x + vRest.y * .62, vRest.y * .8 - vRest.x * .7, vRest.z + vRest.y * .2) * 26.); float fh = fract(sin(dot(fc, vec3(12.9, 78.2, 37.7))) * 43758.5);
  outgoingLight = mix(outgoingLight, mix(vec3(.13, .27, .56), vec3(.62, .82, .98), fl * (.62 + .5 * fh)) + vec3(.10, .02, .12) * (fract(fh * 7.3) - .4) + .30 * step(.90, fh) * step(.75, fl), uCrystal * .94);
  float fe = uStone * 1.95 - .03 + sin(vRest.x * 37. + vRest.z * 23.) * .018 + sin(vRest.x * 91.) * .006; outgoingLight = mix(outgoingLight, mix(vec3(.30, .30, .35), vec3(.86, .85, .82), fl * .9), smoothstep(.004, -.004, vRest.y - fe) * step(.001, uStone)); }`;
const SHELLS = 7, SKINS = ['skin_legs', 'skin_torso', 'skin_hands', 'skin_neck', 'bra', 'shorts'], STEPS = 7;
/** When fur reaches a place, as a share of the full dose: shins and forearms first, the middle of her body last. */
const reach = (name: string, x: number, y: number) => {
  const s = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, up = y > .9 ? 1 : 0;
  if (name === 'skin_hands') return .55; if (name === 'skin_neck') return .70; if (name === 'bra' || name === 'shorts') return .52;
  const limb = Math.max(s(.17, .25, x) * up, 1 - s(.60, .80, y)), far = Math.max(s(.27, .33, x) * up, 1 - s(.42, .60, y)), a = .50 + (.24 - .50) * limb; return a + (.02 - a) * far;
};
/**
 * Body hair. A sip grows a short fuzz, drawn as a few thin shells over the skin. As it thickens, real tufts grow out
 * of it: tapered, overlapping blades rooted in the skin, lying down along each limb the way a coat is drawn. They
 * follow every change of body shape, because each one is anchored to a point of the skin mesh. Her face never grows any.
 */
export class Fur {
  readonly group = new THREE.Group();
  private wear = { value: new THREE.Vector3(0, 9, 0) };
  private amount = { value: 0 }; private long = { value: 0 }; private boots = { value: new THREE.Vector2() }; private tufts: THREE.SkinnedMesh[] = [];
  constructor(private tessa: Tessa, skeleton: THREE.Skeleton) {
    const digits = new Set(skeleton.bones.flatMap((b, i) => (/finger|thumb|index|middle|ring|pinky|little|toe/i.test(b.name) ? [i] : []))), base = { uFur: this.amount, uLong: this.long, uBoots: this.boots, uWear: this.wear, uHair: tessa.hairColor, uGlow: tessa.glow, uGel: tessa.form.gel, uCrystal: tessa.form.crystal, uStone: tessa.form.stone };
    const place = (g: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.SkinnedMesh(g, mat); m.bind(skeleton, new THREE.Matrix4()); m.bindMode = 'detached'; m.frustumCulled = false; m.receiveShadow = true; this.group.add(m); return m; };
    for (const name of SKINS) {
      for (let k = 1; k <= SHELLS; k++) place(tessa.meshes[name].geometry, this.fuzz(name, k / SHELLS, base));
      { const t = place(this.grow(name, tessa.meshes[name].geometry, digits), this.coat(name, base)); t.receiveShadow = false; this.tufts.push(t); }      // a shadow falling across blades would cut them into shards
    }
    this.group.visible = false;
  }
  private fuzz(name: string, h: number, base: Record<string, THREE.IUniform>) {
    const m = toonMaterial({
      color: '#ffffff', lib: TONE, shade: [.62, .62, .76], body: this.tessa.body.uniforms, nearer: this.tessa.under[name], thin: this.tessa.thin, uniforms: { ...base, uH: { value: h } },
      after: `{ // On the balloon the skin is stretched many times over, so there the hairs are spaced along the ball, not along her resting skin.
        vec3 on = (shapedP - vec3(0., uBallA.y, -.01)) / vec3(uBallB.x, uBallA.z, uBallB.x * .95); float bw = uBallA.x * clamp(aBody.z, 0., 1.) * step(aBody.x, 1.5); vFuzz = vec4(mix(position, normalize(on + 1e-4) * .56 * exp2(floor(log2(max(uBallB.x, .3) / .56) + .5)), smoothstep(.0, .6, bw)), bw);
        vec3 lie = objectNormal + vec3(0., -1.15, 0.) * uH * (.35 + .65 * uH); float thin = ${name === 'skin_hands' ? '.30' : name === 'skin_neck' ? '.55' : '1. - .55 * smoothstep(.16, .04, position.y)'}; shapedP += lie * (.010 + .012 * min(uFur, .5)) * uH * thin; }`,
      fragment: `if (uWear.x > .5 && vRest.y > 1.02 && (abs(vRest.x) < .165 || uWear.z > .5)) discard; if (vRest.y > uWear.y - .035 + .06 * fract(sin(dot(floor(vRest * 130.), vec3(12.99, 78.23, 37.72))) * 43758.5) && vRest.y < 1.05 && abs(vRest.x) < .22) discard;      // nothing grows through a sweater or a skirt
        float thick = smoothstep(.3, .8, uFur); vec3 q = vFuzz.xyz * mix(200., 130., thick); q += vFuzz.w * (1.6 * sin(q.yzx * .31) + 1.1 * sin(q.zxy * .73 + 2.)); vec3 id = floor(q); float r1 = fract(sin(dot(id, vec3(12.99, 78.23, 37.72))) * 43758.5), r2 = fract(r1 * 57.31), r3 = fract(r1 * 131.7);
        float ax = abs(vRest.x), arm = smoothstep(.17, .25, ax) * step(.9, vRest.y), leg = 1. - smoothstep(.60, .80, vRest.y), low = 1. - smoothstep(.42, .60, vRest.y), fore = smoothstep(.27, .33, ax) * step(.9, vRest.y);
        float when = ${name === 'skin_hands' ? '.55' : name === 'skin_neck' ? '.70' : name === 'bra' || name === 'shorts' ? '.52' : 'mix(mix(.50, .24, max(arm, leg)), .02, max(fore, low))'};
        float dense = smoothstep(when, when + .30, uFur); if (uFur > when) dense = max(dense, .16 * (1. - vFuzz.w)); if (r1 > dense || dense < .03) discard;
        vec2 b = vRest.x > 0. ? uBoots : uBoots.yx; if (b.x > .5 && vRest.y < .17) discard;
        float tall = .55 + .45 * r2; vec3 f = fract(q) - .5 - (vec3(r2, r3, fract(r1 * 311.)) - .5) * .35; bool under = dense > .985 && uH < .30;      // a solid undercoat once it is thick
        if (!under && (uH > tall || length(f) > mix(mix(.34, .86, thick), mix(.10, .22, thick), uH / tall))) discard;
        float band = floor((under ? 0. : uH / tall) * 3.) / 3.; diffuseColor.rgb = furTone(uHair) * mix(.58, 1., step(.3, band)) * (.95 + .08 * step(.5, r3));`,
      post: FURFORMS + 'outgoingLight += uGlow * vec3(.10, .12, .16);',
    });
    const build = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { build(s, r); s.vertexShader = 'varying vec4 vFuzz;\n' + s.vertexShader; s.fragmentShader = 'varying vec4 vFuzz;\n' + s.fragmentShader; }; return m;
  }
  /** Tufts on evenly spaced skin vertices. Every point of a tuft sits on its root; the shader spreads it out. */
  private grow(name: string, src: THREE.BufferGeometry, digits: Set<number>): THREE.BufferGeometry {
    const p = src.attributes.position, si = src.attributes.skinIndex, sw = src.attributes.skinWeight, GAP = name === 'skin_hands' ? .013 : name === 'skin_torso' ? .0125 : .0165, cells = new Map<string, number[]>(), roots: number[] = [];
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // Skin that always lies under the crop top or shorts grows none of its own, or it would poke through once she swells.
    const cover = new Set<string>(), C = .012; if (name === 'skin_torso' || name === 'skin_legs') for (const q of [this.tessa.meshes.bra, this.tessa.meshes.shorts].map((m) => m.geometry.attributes.position)) for (let i = 0; i < q.count; i++) { const [a, b, d] = [q.getX(i), q.getY(i), q.getZ(i)].map((v) => Math.round(v / C)); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (let w = -1; w <= 1; w++) cover.add(`${a + u},${b + v},${d + w}`); }
    const order = Array.from({ length: p.count }, (_, i) => i); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (const i of order) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (name === 'skin_neck' && y > 1.395 || cover.has(`${Math.round(x / C)},${Math.round(y / C)},${Math.round(z / C)}`)) continue;
      let far = false; for (let k = 0; k < 4; k++) if (digits.has(si.getComponent(i, k)) && sw.getComponent(i, k) > .35) far = true; if (far) continue;
      const c = [x, y, z].map((v) => Math.floor(v / GAP)); let near = false;
      for (let a = -1; a <= 1 && !near; a++) for (let b = -1; b <= 1 && !near; b++) for (let d = -1; d <= 1 && !near; d++) for (const j of cells.get(`${c[0] + a},${c[1] + b},${c[2] + d}`) ?? []) if ((p.getX(j) - x) ** 2 + (p.getY(j) - y) ** 2 + (p.getZ(j) - z) ** 2 < GAP * GAP) { near = true; break; }
      if (near) continue; const key = c.join(); (cells.get(key) ?? cells.set(key, []).get(key)!).push(i); roots.push(i);
    }
    const per = STEPS * 2 + 1, n = roots.length * per, g = new THREE.BufferGeometry(), index: number[] = [], blade = new Float32Array(n * 4), seeds = new Float32Array(n * 2);
    for (const key of Object.keys(src.attributes)) { if (key === 'uv' || key === 'color') continue; const a = src.attributes[key], S = a.itemSize, out = new (a.array.constructor as Float32ArrayConstructor)(n * S), raw = (a as THREE.BufferAttribute).array; roots.forEach((r, t) => { for (let v = 0; v < per; v++) for (let k = 0; k < S; k++) out[(t * per + v) * S + k] = raw[r * S + k]; }); g.setAttribute(key, new THREE.BufferAttribute(out, S, a.normalized)); }
    roots.forEach((r, t) => {
      const x = Math.abs(p.getX(r)), y = p.getY(r), when = reach(name, x, y) + .10 + .16 * rnd(), a = rnd(), b = rnd(), size = (name === 'skin_hands' ? .30 : name === 'skin_neck' ? .50 : 1) * (y < .16 ? .35 + .65 * (y / .16) : 1) * (name !== 'skin_legs' && x < .17 && p.getZ(r) > .02 ? .66 : 1) * (x > .30 && y > .9 ? .72 : 1);
      for (let v = 0; v < per; v++) { const o = t * per + v, row = Math.floor(v / 2), side = v === per - 1 ? 0 : v % 2 ? 1 : -1; blade.set([side, row / STEPS, when, size * (.72 + .56 * a)], o * 4); seeds.set([a, b], o * 2); }
      for (let s = 0; s < STEPS; s++) { const o = t * per + s * 2; if (s < STEPS - 1) index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); else index.push(o, o + 1, o + 2); }
    });
    g.setAttribute('aBlade', new THREE.BufferAttribute(blade, 4)); g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 2)); g.setIndex(index); return g;
  }
  private coat(name: string, base: Record<string, THREE.IUniform>) {
    const m = toonMaterial({
      color: '#ffffff', lib: TONE, side: THREE.DoubleSide, shade: [.60, .60, .74], body: this.tessa.body.uniforms, nearer: this.tessa.under[name], thin: this.tessa.thin, uniforms: base,
      // Lies down the limb, lifting off the skin in the middle; wind it a little so no two neighbours match.
      after: `{ float t = aBlade.y, ripe = smoothstep(aBlade.z, aBlade.z + .22, uFur); bool arm = abs(position.x) > .17 && position.y > .9;
        if (uWear.x > .5 && position.y > 1.02 && (abs(position.x) < .165 || uWear.z > .5) || position.y > uWear.y + (aSeed.x - .8) * .10 && position.y < 1.05 && abs(position.x) < .22) ripe = 0.;
        if ((position.x > 0. ? uBoots.x : uBoots.y) > .5 && position.y < .20) ripe = 0.;
        vec3 down = arm ? normalize(vec3(sign(position.x) * .674, -.738, .10)) : vec3(0., -1., 0.); down = normalize(down - objectNormal * dot(down, objectNormal) * .8 + vec3(1e-4)); vec3 across = normalize(cross(objectNormal, down) + vec3(1e-5));
        down = normalize(down + across * (aSeed.x - .5) * .75); across = normalize(cross(objectNormal, down) + vec3(1e-5));
        float swell = uBallA.x * clamp(aBody.z, 0., 1.) * step(aBody.x, 1.5) * clamp(uBallB.x / .16 - 1., 0., 12.), len = uLong * aBlade.w * ripe * (1. + .34 * swell), bend = (aSeed.y - .5) * (.95 * t * t - .30 * t);
        shapedP += len * (objectNormal * (.62 * t - .60 * t * t + .02) + down * (.36 * t + .60 * t * t) + across * bend) + across * aBlade.x * len * .165 * (1. + .10 * min(swell, 6.)) * pow(1. - t * t, .55) * (.60 + .9 * t * (1. - t) + .22 * aSeed.y);
        vBlade = vec4(aBlade.xy, aSeed); }`,
      fragment: `float bt = vBlade.y, bx = abs(vBlade.x), ew = max(fwidth(vBlade.x), 1e-4);
        // Each tuft is a handful of strands of different lengths, so it ends in fine points.
        float sx = (vBlade.x * .5 + .5) * 5. + (vBlade.z - .5) * .8 * bt, sk = floor(sx), sf = abs(fract(sx) - .5) * 2., sr = fract(sin(sk * 12.7 + vBlade.z * 71.3 + vBlade.w * 37.1) * 4375.5), sl = .62 + .38 * sr, sw = min(fwidth(sx) * 2., 1.), open = 1. - smoothstep(.45, 1., sw), full = pow(clamp(1. - bt / sl, 0., 1.), .55) * 1.6;
        if (sf > full && open > .25 || bt > mix(1., sl, open)) discard;
        float bw = fwidth(bt) + .01, cut = .16 + .26 * sr + .16 * sf; diffuseColor.rgb = furTone(uHair) * mix(.56, 1., smoothstep(cut - bw, cut + bw, bt)) * (.96 + .07 * step(.55, vBlade.z)); { float lk = sin(vRest.y * 34. + sin(vRest.x * 21. + vRest.z * 17.) * 1.6 + vRest.x * 9.); diffuseColor.rgb *= mix(.80, 1., smoothstep(-.35, -.20, lk)); }      // the coat gathers into locks; two flat tones, dark at the root
        diffuseColor.rgb = mix(diffuseColor.rgb, furTone(uHair) * 1.22 + .02, step(.88, vBlade.w) * smoothstep(.30, .36, bt) * (1. - smoothstep(.70, .76, bt)) * step(.5, sr));      // a glint on some tufts
        diffuseColor.rgb *= 1. - .24 * open * smoothstep(1. - sw * 1.4, 1. - sw * .4, sf) * smoothstep(.10, .30, bt);      // a fine line between strands
        diffuseColor.rgb *= mix(1., .55, smoothstep(1. - ew * 1.5, 1. - ew * .6, bx) * smoothstep(.30, .55, bt));`,
      post: FURFORMS + 'outgoingLight += uGlow * vec3(.10, .12, .16);',
    });
    const build = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { build(s, r); s.vertexShader = 'attribute vec4 aBlade; attribute vec2 aSeed; varying vec4 vBlade;\n' + s.vertexShader; s.fragmentShader = 'varying vec4 vBlade;\n' + s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); };
    return m;
  }
  update(fur: number) {
    this.group.visible = fur > .01; if (!this.group.visible) return; const w = this.tessa.visibleGarments; for (const t of this.tufts) t.visible = fur > .11;
    this.amount.value = fur; this.long.value = .022 + .030 * Math.min(fur * 2, 1) + (fur > .5 ? .034 * Math.pow((fur - .5) * 2, .8) : 0); this.boots.value.set(+w.bootL, +w.bootR); this.wear.value.set(+w.turtleneck, w.skirt ? (this.tessa.meshes.skirt_long.visible ? .32 : this.tessa.meshes.trousers.visible ? .09 : .60) : 9, +w.capelet);
  }
}
