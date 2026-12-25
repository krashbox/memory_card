import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { toonGlobals } from '../character/toon';
import { orb } from './paint';

export interface BottleDesign { shape: string; color: string; label: string }
const COLORS: [string, string][] = [['red', '#e0182f'], ['blue', '#1d4fe8'], ['green', '#0f9a3c'], ['yellow', '#ffc61a'], ['purple', '#7a2fe0'], ['teal', '#1fc4c8'], ['magenta', '#c81fd0'], ['orange', '#ff8a14'], ['violet', '#6a35ee'], ['lime', '#9bd81e'], ['pink', '#f0257e'], ['sky blue', '#1ea6e0']];
const SHAPES: [string, string][][] = [
  [['round', 'round'], ['diamond', 'diamond'], ['flask', 'long-necked flask,'], ['star', 'star-shaped'], ['square', 'square'], ['gourd', 'gourd-shaped'], ['cone', 'conical'], ['pumpkin', 'pumpkin-shaped'], ['crescent', 'crescent'], ['hexagon', 'hexagonal'], ['heart', 'heart-shaped'], ['longneck', 'long-necked']],
  [['teardrop', 'teardrop'], ['barrel', 'barrel-shaped'], ['bell', 'bell-shaped'], ['clover', 'clover-shaped'], ['spindle', 'spindle-shaped'], ['tower', 'three-tiered'], ['triangle', 'triangular'], ['mushroom', 'mushroom-shaped'], ['hourglass', 'hourglass'], ['octagon', 'octagonal'], ['crystal', 'faceted'], ['onion', 'onion-shaped']],
];
/** One look per shelf slot, twelve to a page. Pages alternate between two sets of silhouettes and shift the colors, so no two bottles share both. Places 60 and up are for brews. */
export const BOTTLE_DESIGNS: BottleDesign[] = Array.from({ length: 84 }, (_, n) => {
  const page = Math.floor(n / 12), i = n % 12, [shape, look] = SHAPES[page % 2][i], [name, color] = COLORS[(i + [0, 4, 7, 9, 2, 1, 5][page]) % 12];
  return { shape, color, label: `${look} ${name} bottle`.replace('flask, green bottle', 'green flask').replace(/flask, (.*) bottle/, '$1 flask') };
});

interface Parts { body: THREE.BufferGeometry; neck: [number, number, number]; fill: number; center: number; half: number }
type P2 = [number, number];
const lathe = (pts: P2[], seg = 32) => new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48).map((p) => new THREE.Vector2(Math.max(p.x, 0), p.y)), seg);
const facet = (pts: P2[], seg: number) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg).toNonIndexed();
function extrude(s: THREE.Shape, depth: number, bevel: number, round = false) {
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: round ? 5 : 1, curveSegments: 24 });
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
      return { body: extrude(s, .045, .016, true), neck: [.028, .235, .325], fill: .20, center: .13, half: .13 };
    }
    case 'hexagon': return { body: extrude(poly(6, .118, 0, .115), .07, .018), neck: [.036, .215, .295], fill: .165, center: .11, half: .11 };
    case 'heart': { const s = new THREE.Shape(); s.moveTo(0, .015); s.bezierCurveTo(-.05, .06, -.128, .11, -.118, .175); s.bezierCurveTo(-.108, .232, -.03, .235, 0, .19); s.bezierCurveTo(.03, .235, .108, .232, .118, .175); s.bezierCurveTo(.128, .11, .05, .06, 0, .015); return { body: extrude(s, .055, .018, true), neck: [.034, .195, .29], fill: .175, center: .12, half: .12 }; }
    case 'teardrop': return { body: lathe([[0, 0], [.05, 0], [.118, .065], [.100, .125], [.050, .20], [.030, .27]]), neck: [.030, .255, .335], fill: .145, center: .115, half: .115 };
    case 'barrel': return { body: lathe([[0, 0], [.085, 0], [.096, .012], [.118, .10], [.096, .19], [.080, .205], [.036, .23]]), neck: [.036, .22, .295], fill: .155, center: .11, half: .11 };
    case 'bell': return { body: lathe([[0, 0], [.125, 0], [.130, .015], [.100, .07], [.082, .15], [.055, .205], [.030, .228]]), neck: [.030, .215, .315], fill: .15, center: .11, half: .11 };
    case 'onion': return { body: lathe([[0, 0], [.045, 0], [.130, .060], [.122, .105], [.050, .155], [.026, .195], [.024, .30]]), neck: [.024, .29, .375], fill: .115, center: .11, half: .11 };
    case 'spindle': return { body: lathe([[0, 0], [.065, 0], [.036, .022], [.055, .065], [.102, .15], [.050, .24], [.028, .285]]), neck: [.028, .27, .345], fill: .175, center: .14, half: .13 };
    case 'tower': return { body: lathe([[0, 0], [.112, 0], [.116, .012], [.114, .075], [.082, .086], [.084, .15], [.054, .162], [.055, .22], [.030, .236]]), neck: [.030, .225, .31], fill: .165, center: .11, half: .11 };
    case 'mushroom': return { body: lathe([[0, 0], [.055, 0], [.052, .080], [.125, .105], [.122, .160], [.070, .210], [.030, .228]]), neck: [.030, .218, .30], fill: .165, center: .12, half: .11 };
    case 'hourglass': return { body: lathe([[0, 0], [.100, 0], [.104, .035], [.040, .112], [.098, .185], [.092, .215], [.034, .238]]), neck: [.034, .226, .30], fill: .185, center: .12, half: .12 };
    case 'triangle': return { body: extrude(poly(3, .140, Math.PI / 2, .090), .055, .018), neck: [.028, .205, .305], fill: .125, center: .09, half: .10 };
    case 'clover': return { body: extrude(poly(72, (i) => .092 + .028 * Math.cos(i / 72 * Math.PI * 6), Math.PI / 2, .118), .05, .018, true), neck: [.030, .225, .305], fill: .16, center: .118, half: .11 };
    case 'octagon': return { body: extrude(poly(8, .118, Math.PI / 8, .125), .06, .016), neck: [.032, .22, .30], fill: .165, center: .12, half: .11 };
    case 'crystal': return { body: flatN(facet([[0, 0], [.080, 0], [.112, .065], [.092, .185], [.030, .245]], 5)), neck: [.028, .23, .31], fill: .165, center: .12, half: .12 };
    case 'neutralizer': return { body: lathe([[0, 0], [.075, 0], [.12, .045], [.122, .10], [.075, .17], [.036, .215], [.03, .27]]), neck: [.03, .26, .325], fill: .15, center: .11, half: .11 };
    default: return { body: lathe([[0, 0], [.065, 0], [.112, .05], [.11, .11], [.06, .162], [.028, .185], [.025, .22], [.025, .30]]), neck: [.025, .29, .375], fill: .125, center: .12, half: .12 };
  }
}

const VERT = `varying vec3 vN; varying vec3 vV; varying vec3 vL;
  void main(){ vL = position; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = -mv.xyz; gl_Position = projectionMatrix*mv; }`;

let CORK: THREE.Texture | undefined;
/** Shapes with no cut edges. */
const SMOOTH = new Set(['round', 'flask', 'gourd', 'cone', 'pumpkin', 'crescent', 'heart', 'teardrop', 'barrel', 'bell', 'onion', 'spindle', 'tower', 'mushroom', 'hourglass', 'clover', 'neutralizer', 'longneck']);
const CUT = new LineMaterial({ color: '#ffffff', linewidth: 1.3, transparent: true, opacity: .62, depthWrite: false });
/** An even white line around the silhouette, however near or far the bottle is. */
const RIM = new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { uResolution: toonGlobals.uResolution },
  vertexShader: `uniform vec2 uResolution; void main(){ vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); vec2 n = (projectionMatrix * vec4(normalMatrix * normal, 0.)).xy; n /= max(length(n), 1e-5); p.xy += n * min(max(1.2, uResolution.y / 640.), uResolution.y * projectionMatrix[1][1] / p.w * .0022) * 2. / uResolution * p.w; gl_Position = p; }`,
  fragmentShader: 'void main(){ gl_FragColor = vec4(1., .995, .97, .92); }' });

export class Bottle {
  private static made = 0;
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
          float t = clamp((d + uH)/max(uLevel + uH, 1e-3), 0., 1.); vec3 n = normalize(vN), e = normalize(vV); float nv = abs(dot(n, e));
          // Light gathers low and to the far side, the way it does in colored glass; the rim stays deep.
          vec3 deep = uColor * uColor * .42 + uColor * .10, glow = min(uColor * 1.18 + .02, vec3(1.));
          float pool = smoothstep(-.6, .9, dot(n, normalize(vec3(.45, -.55, .6)))) * .75 + .25 * (1. - t);
          vec3 c = mix(deep, uColor, smoothstep(.08, .62, nv)); c = mix(c, glow, pool * smoothstep(.25, .8, nv) * .55);
          c = mix(c, uColor * .62, smoothstep(.30, .95, t) * .55);
          c += (uColor * .5 + .16) * smoothstep(uLevel - .009, uLevel - .003, d);
          vec3 cell = vL * 95.; float sp = h(cell); vec3 f = fract(cell) - .5; c += step(.965, sp) * smoothstep(.30, .08, length(f)) * (.25 + .35 * fract(sp * 91.));
          if (!gl_FrontFacing) c = mix(uColor, vec3(1.), .30);
          gl_FragColor = vec4(c,1.);
#include <colorspace_fragment>

        }`,
    });
    const glass = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexShader: VERT, uniforms: { uColor: { value: color } },
      fragmentShader: `uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying vec3 vL;
        void main(){ vec3 n = normalize(vN), v = normalize(vV); float e = 1.-abs(dot(n, v)); float rim = smoothstep(.62,.90,e), inner = smoothstep(.30,.62,e) * (1. - rim);
          vec3 r = reflect(-v, n); vec2 w = r.xy / max(.25, 1. + r.z) * 2.;      // a window's reflection, with its glazing bar
          float pane = smoothstep(.0,.05,.26-abs(w.x+.92)) * smoothstep(.0,.05,.34-abs(w.y-.78)); float small = smoothstep(.0,.05,.10-abs(w.x-1.12)) * smoothstep(.0,.08,.42-abs(w.y+.25));
          float hl = pane * .82 + small * .38;
          vec3 c = mix(mix(uColor,vec3(1.),.62), vec3(1.), max(rim, hl)); gl_FragColor = vec4(c, clamp(.045 + inner*.13 + rim*.55 + hl,0.,.96));
#include <colorspace_fragment>
 }`,
    });
    const [nr, n0, n1] = s.neck, tube = new THREE.CylinderGeometry(nr, nr, n1 - n0, 20, 1, true).translate(0, (n0 + n1) / 2, 0);
    const lip = new THREE.TorusGeometry(nr * 1.15, nr * .23, 8, 24).rotateX(Math.PI / 2).translate(0, n1, 0);
    const plain = (g: THREE.BufferGeometry) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; };
    const shell = new THREE.Mesh(mergeGeometries([plain(s.body.clone()), plain(tube), plain(lip)]), glass); shell.renderOrder = 3;
    const silver = design.shape === 'neutralizer';
    // A white rim all the way round, and a line along every cut edge.
    const id = 1 + Bottle.made++ % 254, mask = { stencilWrite: true, stencilRef: id }, joined = plain(shell.geometry.clone()); joined.deleteAttribute('normal'); const smooth = mergeVertices(joined, 1e-4); smooth.computeVertexNormals();
    Object.assign(glass, { ...mask, stencilZPass: THREE.ReplaceStencilOp }); shell.renderOrder = 3; const rim = RIM.clone(); rim.uniforms.uResolution = toonGlobals.uResolution; Object.assign(rim, { ...mask, stencilFunc: THREE.NotEqualStencilFunc });
    const hull = new THREE.Mesh(smooth, rim); hull.renderOrder = 3.5; this.group.add(hull);
    if (!SMOOTH.has(design.shape)) { const e = new THREE.EdgesGeometry(s.body.index ? s.body.toNonIndexed() : s.body, 30), l = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(e), CUT); l.renderOrder = 4; this.group.add(l); }
    this.cork = new THREE.Mesh(new THREE.CylinderGeometry(nr * 1.02, nr * .84, .052, 16).translate(0, n1 + .012, 0), silver ? new THREE.MeshBasicMaterial({ color: '#c9ced8' }) : new THREE.MeshMatcapMaterial({ matcap: CORK ??= orb('#e9b57c', '#c4854c', '#7e4a24') }));
    const top = new THREE.Mesh(new THREE.CylinderGeometry(nr * 1.02, nr * 1.02, .002, 16).translate(0, n1 + .039, 0), new THREE.MeshBasicMaterial({ color: silver ? '#f3f5fa' : '#e2ac74' })); this.cork.add(top);
    this.group.add(new THREE.Mesh(liquidGeo, this.liquid), shell, this.cork);
    this.height = n1 + .038;
  }
  dispose() { this.group.removeFromParent(); this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh || (m as unknown as { isLineSegments2?: boolean }).isLineSegments2) { m.geometry.dispose(); if (m.material !== CUT) (m.material as THREE.Material).dispose(); } }); }
  setOpen(open: boolean) { this.cork.visible = !open; }
  /** Keeps the liquid surface level however the bottle is tipped. fill: 1 = full. */
  settle(fill: number) {
    const up = this.liquid.uniforms.uUp.value as THREE.Vector3; up.set(0, 1, 0).applyQuaternion(this.group.getWorldQuaternion(new THREE.Quaternion()).invert());
    this.liquid.uniforms.uLevel.value = this.emptyLevel + (this.fullLevel - this.emptyLevel) * fill;
  }
}
