import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** One distinct silhouette and color per shelf slot, in slot order (left rack then right rack). */
export interface BottleDesign { shape: string; color: string; label: string }
export const BOTTLE_DESIGNS: BottleDesign[] = [
  { shape: 'round', color: '#e0182f', label: 'round red bottle' },
  { shape: 'diamond', color: '#1d4fe8', label: 'diamond blue bottle' },
  { shape: 'flask', color: '#0f9a3c', label: 'long-necked green flask' },
  { shape: 'star', color: '#ffc61a', label: 'star-shaped yellow bottle' },
  { shape: 'square', color: '#7a2fe0', label: 'square purple bottle' },
  { shape: 'gourd', color: '#1fc4c8', label: 'gourd-shaped teal bottle' },
  { shape: 'cone', color: '#c81fd0', label: 'conical magenta bottle' },
  { shape: 'pumpkin', color: '#ff8a14', label: 'pumpkin orange bottle' },
  { shape: 'crescent', color: '#6a35ee', label: 'crescent violet bottle' },
  { shape: 'hexagon', color: '#9bd81e', label: 'hexagonal lime bottle' },
  { shape: 'heart', color: '#f0257e', label: 'heart-shaped pink bottle' },
  { shape: 'longneck', color: '#1ea6e0', label: 'long-necked sky blue bottle' },
];

interface Parts { body: THREE.BufferGeometry; neck: [number, number, number]; fill: number; center: number; half: number }
type P2 = [number, number];
const lathe = (pts: P2[], seg = 32) => new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48).map((p) => new THREE.Vector2(Math.max(p.x, 0), p.y)), seg);
const facet = (pts: P2[], seg: number) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg).toNonIndexed();
function extrude(s: THREE.Shape, depth: number, bevel: number) {
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 24 });
  return g.translate(0, 0, -depth / 2);
}
function poly(n: number, r: number | ((i: number) => number), rot: number, cy: number) {
  const s = new THREE.Shape(); for (let i = 0; i < n; i++) { const a = rot + i / n * Math.PI * 2, k = typeof r === 'number' ? r : r(i); const x = Math.cos(a) * k, y = cy + Math.sin(a) * k; if (i) s.lineTo(x, y); else s.moveTo(x, y); } s.closePath(); return s;
}

/** neck = [radius, y where it starts, y where it ends]. Bottles stand on y = 0 and are about 0.39 m tall on the shelf. */
function shapeOf(name: string): Parts {
  const flatN = (g: THREE.BufferGeometry) => { g.computeVertexNormals(); return g; };
  switch (name) {
    case 'round': return { body: lathe([[0, .0], [.07, .0], [.105, .03], [.135, .115], [.118, .19], [.07, .235], [.034, .262], [.032, .275]]), neck: [.033, .26, .335], fill: .145, center: .115, half: .115 };
    case 'diamond': return { body: flatN(facet([[0, 0], [.045, 0], [.105, .155], [.03, .285]], 6)), neck: [.028, .27, .335], fill: .185, center: .14, half: .14 };
    case 'flask': return { body: lathe([[0, 0], [.07, 0], [.118, .045], [.112, .10], [.06, .175], [.034, .235], [.029, .30]]), neck: [.029, .29, .375], fill: .13, center: .12, half: .12 };
    case 'star': return { body: extrude(poly(10, (i) => (i % 2 ? .066 : .118), Math.PI / 2, .128), .045, .02), neck: [.028, .22, .305], fill: .165, center: .12, half: .12 };
    case 'square': return { body: extrude((() => { const s = new THREE.Shape(); const w = .115, h = .185, r = .02; s.moveTo(-w + r, .015); s.lineTo(w - r, .015); s.quadraticCurveTo(w, .015, w, .015 + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, .015 + r); s.quadraticCurveTo(-w, .015, -w + r, .015); return s; })(), .12, .015), neck: [.044, .19, .27], fill: .15, center: .10, half: .10 };
    case 'gourd': return { body: lathe([[0, 0], [.07, 0], [.112, .05], [.108, .115], [.055, .175], [.045, .195], [.07, .24], [.064, .285], [.034, .318], [.032, .325]]), neck: [.032, .315, .36], fill: .135, center: .13, half: .13 };
    case 'cone': return { body: lathe([[0, 0], [.095, 0], [.1, .012], [.072, .11], [.045, .21], [.03, .28], [.029, .30]]), neck: [.029, .29, .37], fill: .17, center: .13, half: .13 };
    case 'pumpkin': {
      const g = lathe([[0, .0], [.065, .0], [.115, .04], [.135, .105], [.115, .17], [.06, .21], [.036, .225]], 64), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = 1 + .075 * Math.abs(Math.cos(Math.atan2(z, x) * 5)) - .03; p.setX(i, x * k); p.setZ(i, z * k); }
      return { body: flatN(g), neck: [.036, .215, .285], fill: .15, center: .11, half: .11 };
    }
    case 'crescent': {
      const s = new THREE.Shape(); s.absarc(0, .135, .118, Math.PI * .42, Math.PI * 1.98, false); s.absarc(.052, .172, .092, Math.PI * 1.86, Math.PI * .56, true); s.closePath();
      return { body: extrude(s, .045, .016), neck: [.028, .235, .325], fill: .20, center: .13, half: .13 };
    }
    case 'hexagon': return { body: extrude(poly(6, .118, 0, .115), .07, .018), neck: [.036, .215, .295], fill: .165, center: .11, half: .11 };
    case 'heart': { const s = new THREE.Shape(); s.moveTo(0, .015); s.bezierCurveTo(-.05, .06, -.128, .11, -.118, .175); s.bezierCurveTo(-.108, .232, -.03, .235, 0, .19); s.bezierCurveTo(.03, .235, .108, .232, .118, .175); s.bezierCurveTo(.128, .11, .05, .06, 0, .015); return { body: extrude(s, .055, .018), neck: [.034, .195, .29], fill: .175, center: .12, half: .12 }; }
    case 'neutralizer': return { body: lathe([[0, 0], [.075, 0], [.12, .045], [.122, .10], [.075, .17], [.036, .215], [.03, .27]]), neck: [.03, .26, .325], fill: .15, center: .11, half: .11 };
    default: return { body: lathe([[0, 0], [.065, 0], [.112, .05], [.11, .11], [.06, .162], [.028, .185], [.025, .22], [.025, .30]]), neck: [.025, .29, .375], fill: .125, center: .12, half: .12 };
  }
}

const VERT = `varying vec3 vN; varying vec3 vV; varying vec3 vL;
  void main(){ vL = position; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = -mv.xyz; gl_Position = projectionMatrix*mv; }`;

export class Bottle {
  readonly group = new THREE.Group();
  readonly height: number;
  private liquid: THREE.ShaderMaterial;
  private cork: THREE.Object3D;
  private fullLevel: number;
  private emptyLevel: number;

  constructor(design: { shape: string; color: string }) {
    const s = shapeOf(design.shape), color = new THREE.Color(design.color);
    this.fullLevel = s.fill - s.center; this.emptyLevel = -s.center;
    const liquidGeo = s.body.clone(); { liquidGeo.translate(0, -s.center, 0); liquidGeo.scale(.90, .94, .90); liquidGeo.translate(0, s.center, 0); }
    this.liquid = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, vertexShader: VERT,
      uniforms: { uColor: { value: color }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uLevel: { value: this.fullLevel }, uC: { value: s.center }, uH: { value: s.half } },
      fragmentShader: `uniform vec3 uColor; uniform vec3 uUp; uniform float uLevel; uniform float uC; uniform float uH; varying vec3 vN; varying vec3 vV; varying vec3 vL;
        float h(vec3 p){ return fract(sin(dot(floor(p), vec3(12.9,78.2,37.7)))*43758.5); }
        void main(){
          float d = dot(vL - vec3(0.,uC,0.), uUp); if (d > uLevel) discard;
          float t = clamp((d + uH)/(2.*uH), 0., 1.); vec3 n = normalize(vN); float nv = abs(dot(n, normalize(vV)));
          vec3 c = mix(uColor*.42, uColor*1.08, smoothstep(.0,.9,t*.6+nv*.5));
          c = mix(c, uColor*.55, smoothstep(.45,.12,nv)*.6);
          c += uColor*smoothstep(uLevel-.012, uLevel, d)*.55 + .08*smoothstep(uLevel-.012, uLevel, d);
          float sp = step(.986, h(vL*150.)); c += sp*.35;
          if (!gl_FrontFacing) c = mix(uColor, vec3(1.), .38);
          gl_FragColor = vec4(c,1.);
#include <colorspace_fragment>

        }`,
    });
    const glass = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexShader: VERT, uniforms: { uColor: { value: color } },
      fragmentShader: `uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying vec3 vL;
        void main(){ vec3 n = normalize(vN); float e = 1.-abs(dot(n, normalize(vV))); float rim = smoothstep(.55,.92,e);
          float hl = smoothstep(.93,.97,dot(n, normalize(vec3(-.5,.45,.75)))) + .7*smoothstep(.955,.98,dot(n, normalize(vec3(.62,.2,.75))));
          vec3 c = mix(mix(uColor,vec3(1.),.72), vec3(1.), rim); gl_FragColor = vec4(c, clamp(.13+rim*.72+hl*.85,0.,.95));
#include <colorspace_fragment>
 }`,
    });
    const [nr, n0, n1] = s.neck, tube = new THREE.CylinderGeometry(nr, nr, n1 - n0, 20, 1, true).translate(0, (n0 + n1) / 2, 0);
    const lip = new THREE.TorusGeometry(nr * 1.15, nr * .23, 8, 24).rotateX(Math.PI / 2).translate(0, n1, 0);
    const plain = (g: THREE.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; };
    const shell = new THREE.Mesh(mergeGeometries([plain(s.body.clone()), plain(tube), plain(lip)]), glass); shell.renderOrder = 3;
    const silver = design.shape === 'neutralizer';
    this.cork = new THREE.Mesh(new THREE.CylinderGeometry(nr * 1.02, nr * .84, .052, 16).translate(0, n1 + .012, 0), new THREE.MeshBasicMaterial({ color: silver ? '#c9ced8' : '#c98a52' }));
    const top = new THREE.Mesh(new THREE.CylinderGeometry(nr * 1.02, nr * 1.02, .002, 16).translate(0, n1 + .039, 0), new THREE.MeshBasicMaterial({ color: silver ? '#f3f5fa' : '#e2ac74' })); this.cork.add(top);
    this.group.add(new THREE.Mesh(liquidGeo, this.liquid), shell, this.cork);
    this.height = n1 + .038;
  }
  setOpen(open: boolean) { this.cork.visible = !open; }
  /** Keeps the liquid surface level however the bottle is tipped. fill: 1 = full. */
  settle(fill: number) {
    const up = this.liquid.uniforms.uUp.value as THREE.Vector3; up.set(0, 1, 0).applyQuaternion(this.group.getWorldQuaternion(new THREE.Quaternion()).invert());
    this.liquid.uniforms.uLevel.value = this.emptyLevel + (this.fullLevel - this.emptyLevel) * fill;
  }
}
