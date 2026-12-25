import * as THREE from 'three';

/** Two pairs of translucent wings that grow from between her shoulder blades. */
export class Wings {
  readonly group = new THREE.Group();
  private pairs: { hinge: THREE.Group; side: 1 | -1; lower: boolean }[] = [];
  private uniforms = { uTime: { value: 0 }, uFade: { value: 0 } };

  constructor() {
    const petal = (lower: boolean) => {
      const s = new THREE.Shape(); s.moveTo(0, 0);
      if (lower) { s.bezierCurveTo(.10, .03, .30, -.02, .33, -.17); s.bezierCurveTo(.34, -.30, .22, -.36, .15, -.27); s.bezierCurveTo(.09, -.19, .03, -.08, 0, 0); }
      else { s.bezierCurveTo(.06, .13, .20, .38, .43, .43); s.bezierCurveTo(.60, .45, .60, .27, .50, .16); s.bezierCurveTo(.38, .04, .14, .00, 0, 0); }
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
  /** `bone` is the solved upper-chest matrix; size 0..1; speed scales the flutter. */
  update(time: number, bone: THREE.Matrix4, size: number, speed: number) {
    this.group.visible = size > .01; if (!this.group.visible) return;
    this.uniforms.uTime.value = time; this.uniforms.uFade.value = Math.min(1, size * 2);
    const flap = Math.sin(time * 11 * speed) * .30 + Math.sin(time * 1.7) * .10;
    for (const w of this.pairs) { w.hinge.rotation.set(0, w.side * (.42 + flap * (w.lower ? .7 : 1)), 0); w.hinge.position.set(w.side * .018, w.lower ? -.02 : .02, 0); }
    const k = size * 1.05; this.group.matrix.copy(bone).multiply(new THREE.Matrix4().makeTranslation(0, .02, -.165)).multiply(new THREE.Matrix4().makeScale(k, k, k)); this.group.matrixWorldNeedsUpdate = true;
  }
}
