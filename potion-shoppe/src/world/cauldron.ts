import * as THREE from 'three';
import { outlineMaterial, toonMaterial } from '../character/toon';
import { Bottle, type BottleDesign } from './bottles';
import { goldBall, radial } from './paint';

const { smoothstep, clamp } = THREE.MathUtils;
export const COOKING = 3.2;

/** Grandmother's cauldron. Two bottles tip themselves in, it boils, changes color twice, and is done. */
export class Cauldron {
  readonly group = new THREE.Group(); readonly hit: THREE.Mesh;
  private brewMat: THREE.ShaderMaterial; private bubbles: { m: THREE.Mesh; at: number; x: number; z: number; r: number }[] = []; private steam: { s: THREE.Sprite; at: number }[] = [];
  private pour: Bottle[] = []; private streams: THREE.Mesh[] = []; private t = -1; private boil = .15; private clock = 0; private froth = new THREE.MeshBasicMaterial({ color: '#7be0a0' }); private fire: THREE.Sprite; private glow: THREE.Sprite;

  constructor() {
    const iron = toonMaterial({ color: '#453c59', shade: [.60, .54, .72], post: `{ vec3 n = normalize(vToonN), v = normalize(vToonV); float up = n.y * .5 + .5, rim = pow(1. - max(dot(n, v), 0.), 3.);
      outgoingLight *= mix(.72, 1.14, smoothstep(.05, .85, up)); outgoingLight += vec3(.115, .085, .13) * smoothstep(.55, .95, dot(n, normalize(vec3(-.45, .62, .64)))) ; outgoingLight += vec3(.10, .07, .045) * rim * smoothstep(.0, .6, n.x);
      outgoingLight += vec3(.34, .12, .02) * smoothstep(.34, .10, vRest.y) * smoothstep(.1, -.75, n.y) * step(vRest.y, .4); outgoingLight *= 1. - .10 * sin(vRest.y * 90. + sin(vRest.x * 23.) * 2.) * smoothstep(.6, .2, abs(n.y)) * .35; }` }), brass = new THREE.MeshMatcapMaterial({ matcap: goldBall() }), ink = outlineMaterial('#1d1220');
    const put = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; const l = new THREE.Mesh(g, ink); l.position.copy(o.position); this.group.add(o, l); return [o, l]; };
    put(new THREE.LatheGeometry(new THREE.SplineCurve([[0, .13], [.16, .14], [.315, .25], [.345, .40], [.29, .55], [.262, .60]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(28).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 44), iron);
    put(new THREE.TorusGeometry(.285, .030, 24, 72).rotateX(Math.PI / 2), iron, 0, .615); put(new THREE.TorusGeometry(.338, .013, 14, 72).rotateX(Math.PI / 2), brass, 0, .455);
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + .5; for (const o of put(new THREE.CylinderGeometry(.034, .022, .22, 20), iron, Math.sin(a) * .23, .10, Math.cos(a) * .23)) o.rotation.set(Math.cos(a) * -.22, 0, Math.sin(a) * .22); }
    for (const s of [-1, 1]) for (const o of put(new THREE.TorusGeometry(.055, .013, 14, 40), brass, s * .375, .455)) o.rotation.y = .5 * s;
    const inside = new THREE.Mesh(new THREE.CylinderGeometry(.262, .285, .12, 40, 1, true).translate(0, .57, 0), new THREE.MeshBasicMaterial({ color: '#251b38', side: THREE.BackSide })); this.group.add(inside);
    this.brewMat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uA: { value: new THREE.Color('#2f9a68') }, uB: { value: new THREE.Color('#5fd08c') }, uBoil: { value: .15 } }, vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float uT, uBoil; uniform vec3 uA, uB; varying vec2 p; void main(){ float r = length(p) / .27, a = atan(p.y, p.x) + r * 3.2 - uT * (.5 + uBoil * 2.4); float w = sin(a * 3. + sin(r * 9. - uT * 2.) * .8);
        vec3 c = mix(uA, uB, step(.15, w) * .75 + step(.72, w) * .25); c = mix(c, uB * 1.25 + .08, smoothstep(.86, .93, r)); gl_FragColor = vec4(c, 1.);
#include <colorspace_fragment>
 }` });
    this.group.add(new THREE.Mesh(new THREE.CircleGeometry(.272, 40).rotateX(-Math.PI / 2), this.brewMat).translateY(.575));
    for (let i = 0; i < 11; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 9), this.froth), a = i * 2.4, r = .06 + .17 * ((i * .37) % 1); this.bubbles.push({ m, at: i / 11, x: Math.cos(a) * r, z: Math.sin(a) * r, r: .018 + .022 * ((i * .61) % 1) }); this.group.add(m); }
    const puff = radial('rgba(255,250,240,.55)'); for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: 0 })); this.steam.push({ s, at: i / 6 }); this.group.add(s); }
    const sprite = (color: string, y: number, w: number, h: number) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial('rgba(255,255,255,.8)'), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: .5 })); s.position.set(0, y, .02); s.scale.set(w, h, 1); this.group.add(s); return s; };
    this.fire = sprite('#ff8a2a', .05, .75, .34); this.glow = sprite('#8dffc0', .68, 1.2, .9);
    const logs = toonMaterial({ color: '#7a4a2c', shade: [.72, .60, .62], post: '{ float a = atan(vRest.z, vRest.y); outgoingLight *= 1. - .22 * step(.55, fract(a * 2.2 + sin(vRest.x * 31. + a * 3.) * .35)); outgoingLight += vec3(.30, .10, .01) * smoothstep(.0, .035, vRest.y) * .35; }' }); for (const a of [-.5, .55]) for (const o of put(new THREE.CylinderGeometry(.034, .038, .50, 9).rotateZ(Math.PI / 2), logs, 0, .036, a * .12)) o.rotation.y = a;
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(1.15, .95).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: radial('rgba(60,20,8,.6)', 'rgba(60,20,8,0)'), transparent: true, depthWrite: false })); shade.position.y = .007; shade.renderOrder = 1; this.group.add(shade);
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + .5, foot = new THREE.Mesh(new THREE.PlaneGeometry(.17, .11).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: radial('rgba(38,10,6,.95)', 'rgba(38,10,6,0)'), transparent: true, depthWrite: false })); foot.position.set(Math.sin(a) * .255 - .012, .008, Math.cos(a) * .255); foot.renderOrder = 1; this.group.add(foot); }
    this.hit = new THREE.Mesh(new THREE.BoxGeometry(.86, .82, .8).translate(0, .40, 0), new THREE.MeshBasicMaterial({ visible: false })); this.group.add(this.hit);
  }
  get busy() { return this.t >= 0; }
  brew(a: BottleDesign, b: BottleDesign, out: BottleDesign) {
    this.stop(); this.t = 0; this.colors = [a, b, out].map((d) => new THREE.Color(d.color));
    this.streams = [a, b].map((d) => { const s = new THREE.Mesh(new THREE.CylinderGeometry(.010, .017, 1, 10).translate(0, -.5, 0), new THREE.MeshBasicMaterial({ color: d.color })); s.visible = false; this.group.add(s); return s; });
    this.pour = [a, b].map((d) => { const q = new Bottle(d); this.group.add(q.group); q.group.visible = false; return q; });
  }
  private colors: THREE.Color[] = [];
  private stop() { for (const b of this.pour) b.dispose(); for (const s of this.streams) { s.removeFromParent(); s.geometry.dispose(); (s.material as THREE.Material).dispose(); } this.pour = []; this.streams = []; }
  update(dt: number, calm: boolean) {
    this.clock += dt * (calm ? .4 : 1); const u = this.brewMat.uniforms, on = this.t >= 0; if (on) this.t += dt; const t = this.t;
    this.boil += ((on && t > .8 ? 1 : .15) - this.boil) * Math.min(1, dt * 3); u.uT.value = this.clock; u.uBoil.value = calm ? .15 : this.boil;
    if (on) {
      const [a, b, o] = this.colors, k = smoothstep(t, .9, 1.7), done = smoothstep(t, 2.2, 2.9); (u.uA.value as THREE.Color).copy(a).lerp(b, k * .7).lerp(o, done).multiplyScalar(.75); (u.uB.value as THREE.Color).copy(b).lerp(a, k * .4).lerp(o, done);
      this.pour.forEach((q, i) => { const s = i ? 1 : -1, t0 = t - i * .28, g = q.group, up = smoothstep(t0, 0, .35) * (1 - smoothstep(t0, 1.35, 1.7)), tip = smoothstep(t0, .35, .75) * (1 - smoothstep(t0, 1.15, 1.5)); g.visible = up > .01; g.scale.setScalar(Math.max(.001, up * .85)); g.position.set(s * .47, .90 + .10 * up, .05); g.rotation.z = s * tip * 2.05; q.setOpen(tip > .1); g.updateWorldMatrix(true, false); q.settle(1 - smoothstep(t0, .6, 1.2) * .95);
        const st = this.streams[i], top = g.position.clone().add(new THREE.Vector3(0, .34 * g.scale.x, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), g.rotation.z)); st.visible = t0 > .62 && t0 < 1.28; const from = top.y - (top.y - .58) * smoothstep(t0, 1.12, 1.28), to = top.y - (top.y - .58) * smoothstep(t0, .62, .74); st.position.set(top.x, from, top.z); st.scale.set(1, Math.max(.001, from - to), 1); });
      if (t > COOKING) { this.t = -1; this.stop(); }
    }
    this.froth.color.copy(u.uB.value as THREE.Color).lerp(new THREE.Color('#ffffff'), .25); const rate = .35 + this.boil * 1.1;
    for (const b of this.bubbles) { const c = (b.at + this.clock * rate) % 1, live = b.at < .4 + this.boil; b.m.visible = live; b.m.position.set(b.x, .575 + c * .035 * (1 + this.boil), b.z); b.m.scale.setScalar(b.r * (1 + this.boil * .6) * Math.sin(Math.PI * Math.min(1, c * 1.15))); }
    for (const p of this.steam) { const c = (p.at + this.clock * (.13 + .1 * this.boil)) % 1; p.s.position.set(Math.sin(p.at * 20 + c * 4) * .10, .68 + c * (.5 + .5 * this.boil), .02); p.s.scale.setScalar(.22 + c * .38); p.s.material.opacity = Math.sin(Math.PI * c) * (.16 + .34 * this.boil); }
    const flick = calm ? 1 : .9 + .1 * Math.sin(this.clock * 13) * Math.sin(this.clock * 7.3); this.fire.material.opacity = (.42 + .4 * this.boil) * flick; this.glow.material.color.copy(u.uB.value as THREE.Color); this.glow.material.opacity = clamp(.10 + this.boil * .5, 0, .6);
  }
}
