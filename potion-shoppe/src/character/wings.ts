import * as THREE from 'three';

/** Two pairs of translucent wings that grow from between her shoulder blades. */
export class Wings {
  readonly group = new THREE.Group();
  private pairs: { hinge: THREE.Group; side: 1 | -1; lower: boolean }[] = [];
  private rims: { upper: number[][]; lower: number[][] } = { upper: [], lower: [] };
  private spread = { upper: 0, lower: 0 }; private last = 0; private beat = 0;
  /** How far the top pair rises above her shoulder blades, in the units of her chest. */ top = 0; /** How far the lower pair hangs below them. */ low = 0;
  /** Half the width of both pairs as seen from the front, in the same units, and how far their tips come forward. */ wide = 0; fore = 0;
  private uniforms = { uTime: { value: 0 }, uFade: { value: 0 } };

  constructor() {
    const petal = (lower: boolean) => {
      const s = new THREE.Shape(); s.moveTo(0, 0);
      if (lower) { s.bezierCurveTo(.10, .03, .30, -.02, .33, -.17); s.bezierCurveTo(.34, -.30, .22, -.36, .15, -.27); s.bezierCurveTo(.09, -.19, .03, -.08, 0, 0); }
      else { s.bezierCurveTo(.06, .13, .20, .38, .43, .43); s.bezierCurveTo(.60, .45, .60, .27, .50, .16); s.bezierCurveTo(.38, .04, .14, .00, 0, 0); }
      this.rims[lower ? 'lower' : 'upper'] = s.getPoints(12).map((p) => [p.x, p.y]);
      return new THREE.ShapeGeometry(s, 28);
    };
    const mat = new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: this.uniforms,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vP; uniform float uTime; uniform float uFade;
        void main(){ float a = atan(vP.y, vP.x), r = length(vP); float vein = abs(fract(a * 3.4 + sin(r * 9.) * .12) - .5); float w = fwidth(a * 3.4) + .012;
          vec3 c = mix(vec3(.55,.86,1.), vec3(1.,.72,.93), smoothstep(.05,.6,r + sin(a*4. + uTime) * .06)); c = mix(c, vec3(1.), .28 + .2 * sin(r * 22. - uTime * 2.));
          float ln = 1. - smoothstep(.02, .02 + w, vein); gl_FragColor = vec4(mix(c, vec3(.36,.40,.78), ln * .75), (.52 + ln * .35) * uFade);
          #include <colorspace_fragment>
        }`,
    });
    const ink = new THREE.LineBasicMaterial({ color: '#39408c', transparent: true });
    for (const lower of [false, true]) for (const side of [1, -1] as const) {
      const g = petal(lower), hinge = new THREE.Group(), m = new THREE.Mesh(g, mat), p = g.attributes.position, edge = new THREE.EdgesGeometry(g); void p;
      m.renderOrder = 2; hinge.add(m, new THREE.LineSegments(edge, ink)); hinge.scale.x = side; this.group.add(hinge); this.pairs.push({ hinge, side, lower });
    }
    this.group.matrixAutoUpdate = false; this.group.visible = false;
  }
  /** Height the rim reaches (or depth, for the lower pair) with the pair swung `t` radians towards level. */
  private reach(pair: 'upper' | 'lower', t: number) { const s = Math.sin(t), c = Math.cos(t); let m = 0; for (const [x, y] of this.rims[pair]) m = Math.max(m, Math.abs(y) * c - x * s); return m; }
  private width(pair: 'upper' | 'lower', t: number) { const s = Math.sin(t), c = Math.cos(t); let m = 0; for (const [x, y] of this.rims[pair]) m = Math.max(m, x * c + Math.abs(y) * s); return m; }
  /** The smallest swing towards level that fits the pair into `room`. */
  private fit(pair: 'upper' | 'lower', room: number, most: number) {
    if (this.reach(pair, 0) <= room) return 0; if (this.reach(pair, most) >= room) return most;
    let a = 0, b = most; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (this.reach(pair, m) > room) a = m; else b = m; } return b;
  }
  /** `bone` is the solved upper-chest matrix; above, below, behind and beside are the clear space around her shoulder blades. Bigger wings beat slower. */
  update(time: number, bone: THREE.Matrix4, size: number, above = 1e3, below = 1e3, behind = 1e3, beside = 1e3) {
    this.group.visible = size > .01; if (!this.group.visible) return;
    this.uniforms.uTime.value = time; this.uniforms.uFade.value = Math.min(1, size * 2);
    const k = size * 1.05, dt = Math.max(0, time - this.last), ease = 1 - Math.exp(-5 * dt), lo = Math.acos(Math.min(1, beside / (.64 * k))), hi = Math.min(.82, Math.asin(Math.min(1, Math.max(.05, behind) / (.68 * k)))) / .82, round = Math.min(1, lo / .2), sweep = hi * .42 * (1 - round) - (Math.min(1.05, lo) + .12) * round, beat = hi * (1 - .6 * round);      // too wide for the shop: they curve forward around her, where it is open
    this.last = time; this.beat += dt * 20 / Math.max(1, size) ** .7;
    this.spread.upper += (this.fit('upper', Math.max(0, above - .06) / k, 1) - this.spread.upper) * ease; this.spread.lower += (this.fit('lower', Math.max(0, below - .06) / k, .45) - this.spread.lower) * ease; this.top = this.reach('upper', this.spread.upper) * k + .04; this.low = this.reach('lower', this.spread.lower) * k + .04;
    const span = Math.max(this.width('upper', this.spread.upper), this.width('lower', this.spread.lower)) * k; this.wide = span * Math.cos(sweep); this.fore = Math.max(0, -span * Math.sin(sweep));
    const flap = Math.sin(this.beat) * .30 + Math.sin(time * 1.7) * .10;
    for (const w of this.pairs) { w.hinge.rotation.set(0, w.side * (sweep + beat * flap * (w.lower ? .7 : 1)), w.side * (w.lower ? this.spread.lower : -this.spread.upper), 'YZX'); { const near = 1 / Math.max(1, size); w.hinge.position.set(w.side * .018 * near, (w.lower ? -.02 : .02) * near, 0); }; }
    this.group.matrix.copy(bone).multiply(new THREE.Matrix4().makeTranslation(0, .02, -.165)).multiply(new THREE.Matrix4().makeScale(k, k, k)); this.group.matrixWorldNeedsUpdate = true;
  }
}
