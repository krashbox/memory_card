import * as THREE from 'three';
import { rng } from '../sim/simulation';
import { Potter } from './bench';
import { radial } from './paint';

/** What has rolled off the bench and never been swept up, at true size: specks to her until a potion makes her small. */
const LEFT: { at: [number, number]; reach: number; make: (p: Potter) => void; turn: number; flat?: number }[] = [
  { at: [.225, -.13], reach: .015, turn: .5, make: (p) => { p.add(new THREE.CylinderGeometry(.0092, .0112, .025, 44, 1).rotateZ(Math.PI / 2).translate(0, .0108, 0), '#d2a067'); p.add(new THREE.CircleGeometry(.0084, 40).rotateY(Math.PI / 2).translate(.0127, .0108, 0), '#e6bd86'); for (const [x, a, r] of [[-.006, .5, .0016], [.003, 1.1, .0013], [.007, .1, .0011], [-.001, -.5, .0012], [-.008, 1.4, .0010]]) p.add(new THREE.SphereGeometry(r, 7, 5).scale(1.4, .4, 1).translate(0, .0104, 0).rotateX(a).translate(x, .0108, 0), '#8d5f38'); } },
  { at: [-.205, -.215], reach: .013, turn: 0, make: (p) => { p.add(coin(), '#e0a83c'); p.add(new THREE.ExtrudeGeometry(moon(), { depth: .0005, bevelEnabled: false, curveSegments: 20 }).rotateX(-Math.PI / 2).translate(0, .0014, 0), '#f6d47a'); } },
  { at: [-.275, .055], reach: .010, turn: .4, make: (p) => { p.turn([[0, .0012], [.0060, .0012], [.0070, .0030], [.0086, .0030], [.0092, .0018], [.0088, 0], [0, 0]], '#7d5bb5', 0, 0, 0, true); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) p.add(new THREE.CircleGeometry(.0011, 10).rotateX(-Math.PI / 2).translate(x * .0021, .00125, z * .0021), '#2d1a48'); } },
  { at: [.115, -.345], reach: .024, turn: 2.2, make: (p) => dry(p, '#8d9a45', '#c3c67c') },
  { at: [.42, .10], reach: .024, turn: -.7, make: (p) => dry(p, '#b98a3a', '#e2c078') },
];
const coin = () => new THREE.LatheGeometry([[0, 0], [.0118, 0], [.0122, .0004], [.0122, .0016], [.0118, .0020], [.0106, .0020], [.0102, .0014], [0, .0014]].map(([r, y]) => new THREE.Vector2(r, y)), 56);
function moon() { const m = new THREE.Shape(); m.absarc(0, 0, .0070, .75, Math.PI * 2 - .75, false); m.absarc(.0032, 0, .00518, -1.17, 1.17 - Math.PI * 2, true); return m; }
/** A dried leaf: the blade rises on both sides of the rib, its edge is wavy and its tip and stalk curl up. */
const lift = (u: number) => .0008 + .0058 * Math.max(0, 2 * u - 1) ** 2.2 + .0022 * Math.max(0, 1 - 2 * u) ** 2;
function dry(p: Potter, color: string, vein: string) {
  p.add(leaf(), color); const rib: THREE.Vector3[] = []; for (let i = -3; i <= 12; i++) { const u = i / 12; rib.push(new THREE.Vector3((u - .5) * .046, lift(Math.max(0, u)) + (u < 0 ? -u * .012 : 0) + .0003, u < 0 ? u * u * .03 : 0)); }
  p.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rib), 26, .00036, 6), vein);
  for (const s of [-1, 1]) for (let k = 1; k < 6; k++) { const u = k / 6.6 - .02, w = half(u + .12) * .74; p.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3((u - .5) * .046, lift(u) + .0002, 0), new THREE.Vector3((u + .05 - .5) * .046, blade(u + .05, s * .4) + .0003, s * w * .55), new THREE.Vector3((u + .12 - .5) * .046, blade(u + .12, s * .74) + .0002, s * w)), 6, .00018, 4), vein); }
}
const half = (u: number) => .0128 * Math.sin(Math.PI * Math.min(1, Math.max(0, u)) ** .8) ** .85 + .0002;
const blade = (u: number, v: number) => lift(u) + v * v * half(u) * .34 + Math.abs(v) ** 3 * .0011 * Math.sin(u * 19 + (v > 0 ? 0 : 2));
function leaf() {
  const g = new THREE.PlaneGeometry(1, 1, 26, 10).rotateX(-Math.PI / 2), a = g.attributes.position;
  for (let i = 0; i < a.count; i++) { const u = a.getX(i) + .5, v = a.getZ(i) * 2; a.setXYZ(i, (u - .5) * .046, Math.max(.0002, blade(u, v)), v * half(u)); }
  const back = g.clone(), ix = back.index!; for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, t); }
  g.computeVertexNormals(); back.computeVertexNormals(); return fuse(g, back);
}
function fuse(a: THREE.BufferGeometry, b: THREE.BufferGeometry) {
  const p = a.toNonIndexed(), q = b.toNonIndexed(), g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array([...p.attributes[k].array, ...q.attributes[k].array]), p.attributes[k].itemSize)); return g;
}
function ladybird() {
  const p = new Potter(), dome = (r: number, x: number, y: number, z: number, sx: number, sy: number, c: string) => p.add(new THREE.SphereGeometry(r, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(sx, sy, 1).translate(x, y, z), c);
  dome(.0031, 0, .0007, 0, 1.18, .92, '#d8352b'); dome(.0019, .0030, .0007, 0, .85, .8, '#241a20'); p.add(new THREE.CylinderGeometry(.0028, .0024, .0006, 16).scale(1.18, 1, 1).translate(0, .0006, 0), '#241a20');
  for (const s of [-1, 1]) {
    p.add(new THREE.SphereGeometry(.00042, 8, 6).translate(.0040, .0014, s * .0009), '#fff4e2'); p.rod([.0043, .0016, s * .0004], [.0056, .0024, s * .0012], .00009, '#241a20', 5);
    for (const [x, d] of [[.0016, .0008], [0, 0], [-.0016, -.0008]]) p.rod([x, .0008, s * .0022], [x + d, .0001, s * .0042], .00016, '#241a20', 5);
    // Spots, laid on the curve of each wing case.
    for (const [u, w, r] of [[.45, .55, .00062], [-.1, .75, .0007], [-.6, .45, .00058]]) { const n = new THREE.Vector3(u, Math.sqrt(Math.max(0, 1 - u * u - w * w * .72)), s * w * .85).normalize(); p.add(new THREE.SphereGeometry(r, 9, 7).scale(1, .28, 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n)).translate(n.x * .0031 * 1.18, .0007 + n.y * .0031 * .92, n.z * .0031), '#241a20'); }
  }
  p.rod([-.0036, .0028, 0], [.0016, .00362, 0], .00007, '#5d1512', 4); return p.build();
}

export class Oddments {
  readonly group = new THREE.Group(); private things: { o: THREE.Object3D; r: number }[] = []; /** A ladybird out for a walk. */ readonly bug = ladybird(); private turn = 2.2; private pace = 0; private clock = 0; private away = .1;
  constructor() {
    const dark = new THREE.MeshBasicMaterial({ map: radial('rgba(60,20,8,.60)', 'rgba(60,20,8,0)'), transparent: true, depthWrite: false }), blot = (o: THREE.Object3D, w: number, d = w) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), dark); m.position.y = .0002; m.renderOrder = .4; o.add(m); };
    const put = (o: THREE.Object3D, x: number, z: number, turn: number, reach: number) => { o.position.set(x, 0, z); o.rotation.y = turn; this.group.add(o); this.things.push({ o, r: Math.hypot(x, z) - reach }); };
    for (const l of LEFT) { const p = new Potter(); l.make(p); const o = p.build(); blot(o, l.reach * 2.9, l.reach * 2.3); put(o, ...l.at, l.turn, l.reach); }
    // Buds off the lavender, and the crumbs of a hurried breakfast.
    const r = rng(41), few = (n: number, x: number, z: number, spread: number, make: (p: Potter, a: number, d: number) => void) => { const p = new Potter(); for (let i = 0; i < n; i++) make(p, r() * 6.28, spread * Math.sqrt(r())); const o = p.build(); put(o, x, z, 0, spread); };
    few(6, -.02, -.29, .045, (p, a, d) => { const at = (g: THREE.BufferGeometry) => g.rotateY(a * 3).translate(Math.cos(a) * d, .0031, Math.sin(a) * d); p.add(at(new THREE.SphereGeometry(1, 16, 11).scale(.0042, .0031, .0030)), r() < .4 ? '#a78be6' : '#7c5fc4'); p.add(at(new THREE.SphereGeometry(1, 12, 9).scale(.0022, .0024, .0023).translate(-.0031, .0001, 0)), '#6f8a52'); p.add(at(new THREE.SphereGeometry(1, 10, 7).scale(.0016, .0012, .0017).translate(.0037, .0008, 0)), '#c3aef2'); });
    few(8, .30, -.02, .035, (p, a, d) => { const k = .0012 + r() * .0022; p.add(new THREE.IcosahedronGeometry(k, 0).rotateX(a).translate(Math.cos(a) * d, k * .7, Math.sin(a) * d), r() < .5 ? '#e7bd7c' : '#c98f4e'); });
    blot(this.bug, .0125, .0105); this.group.add(this.bug); this.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material !== dark) o.castShadow = (o as THREE.Mesh).name !== 'line'; });
  }
  /** tall: her height, low: 0 standing to 1 sitting, both in the size of the room. At her own size they would only look like dirt, and whatever is under her cannot be seen. */
  update(dt: number, tall: number, low: number, calm: boolean) {
    const under = tall * (.125 + .45 * low); for (const t of this.things) t.o.visible = tall < 1 && t.r > under;
    this.clock += dt; const go = calm ? 0 : Math.max(0, Math.sin(this.clock * .43) + .55) * (.6 + .4 * Math.sin(this.clock * 1.7)); this.pace += (go - this.pace) * (1 - Math.exp(-5 * dt));
    // It keeps its distance, near enough to be seen beside her when she is small.
    const want = Math.min(.19, .045 + tall * (.27 + .4 * low)); this.away += (want - this.away) * (1 - Math.exp(-1.5 * dt)); const a = this.away + .012 * Math.sin(this.turn * 3), was = this.bug.position.clone();
    this.turn += dt * this.pace * .011 / Math.max(.05, a); this.bug.position.set(Math.cos(this.turn) * a, 0, -Math.sin(this.turn) * a); this.bug.visible = tall < 1;
    const dx = this.bug.position.x - was.x, dz = this.bug.position.z - was.z; if (dx * dx + dz * dz > 1e-12) { const r = this.bug.rotation, to = Math.atan2(-dz, dx) - r.y; r.y += Math.atan2(Math.sin(to), Math.cos(to)) * (1 - Math.exp(-4 * dt)); }
  }
}
