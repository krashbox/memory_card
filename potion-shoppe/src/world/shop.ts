import * as THREE from 'three';
import type { Ball } from '../character/soft';
import { Rubble, type Part } from './rubble';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LANDMARKS, rng } from '../sim/simulation';
import { BOTTLE_DESIGNS, Bottle, type BottleDesign } from './bottles';
import type { Body } from 'cannon-es';
import { Countryside } from './countryside';
import { Cauldron } from './cauldron';
import { floorboards, garden, moonChart, plaster, radial, shingles, windowLight, woodGrain } from './paint';

export const WALL_Z = -3.57;
const HALF_W = 5.45, FRONT_Z = 2.35, APRON_Z = 7, RACK_X = 3.23, DOOR_X = -2.07, OPEN_X = 2.6;   // the floor runs past the cut-away front so tall, narrow screens never see its edge
/** Shelf bottles are a little oversized so their silhouettes read from across the room. */
export const SHELF_SCALE = 1.12;
/** Where the cauldron stands: x and z. */
export const CAULDRON: [number, number] = [1.55, -2.45];
const TONE = { rack: '#8c4a2b', rackDark: '#5c2b18', door: '#95512f', beam: '#6f3a22', trim: '#85462a', frame: '#7d4027' };

/** Collects boards that share a material, plus their ink lines, into two draw calls. */
class Carpenter {
  private geos: THREE.BufferGeometry[] = []; private lines: number[] = []; private r = rng(5);
  add(g: THREE.BufferGeometry, tone: string, m = new THREE.Matrix4(), grain: 'x' | 'y' | 'z' = 'x', ink = true) {
    g = g.index ? g.toNonIndexed() : g; g.applyMatrix4(m); g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2), c = new THREE.Color(tone), ox = this.r(), oy = this.r();
    for (let i = 0; i < p.count; i++) {
      const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
      const k = ny > .5 ? 1.28 : ny < -.5 ? .5 : Math.abs(nx) > .6 ? .74 + .06 * nx : nz < -.5 ? .6 : 1 + .16 * ny + .05 * nx;   // painted light from upper right
      col.set([c.r * k, c.g * k, c.b * k], i * 3);
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), along = grain === 'x' ? x : grain === 'y' ? y : z, across = grain === 'x' ? y + z : grain === 'y' ? x + z : x + y;
      uv.set([along * .42 + ox, across * 1.5 + oy], i * 2);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); this.geos.push(g);
    if (ink) this.lines.push(...new THREE.EdgesGeometry(g, 32).attributes.position.array as unknown as number[]);
    return this;
  }
  board(x: number, y: number, z: number, w: number, h: number, d: number, tone: string, grain?: 'x' | 'y' | 'z') {
    return this.add(new THREE.BoxGeometry(w, h, d), tone, new THREE.Matrix4().makeTranslation(x, y, z), grain ?? (h >= w && h >= d ? 'y' : w >= d ? 'x' : 'z'));
  }
  build(mat: THREE.Material, ink: LineMaterial) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(mergeGeometries(this.geos), mat));
    if (this.lines.length) g.add(new LineSegments2(new LineSegmentsGeometry().setPositions(this.lines), ink));
    return g;
  }
}

/** A part of the building that melts away while the camera is on its far side. Owns private copies of its materials. */
class Section {
  readonly group = new THREE.Group(); private mats: { m: THREE.Material; opacity: number; clear: boolean }[] = []; private k = 1;
  constructor(readonly hidden: (c: View) => boolean) {}
  /** Call once everything has been added. */
  seal(inks: LineMaterial[]) {
    const own = new Map<THREE.Material, THREE.Material>();
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.material || Array.isArray(m.material)) return; let c = own.get(m.material); if (!c) { c = m.material.clone(); own.set(m.material, c); this.mats.push({ m: c, opacity: c.opacity, clear: c.transparent }); if ((c as LineMaterial).isLineMaterial) inks.push(c as LineMaterial); } m.material = c; });
  }
  get shown() { return this.k > .5; }
  update(dt: number, view: View, calm: boolean) {
    const want = this.hidden(view) ? 0 : 1, was = this.k; this.k = calm || dt === 0 ? want : THREE.MathUtils.clamp(this.k + Math.sign(want - this.k) * dt * 4.5, 0, 1); if (this.k === was) return;
    this.group.visible = this.k > 0;
    for (const s of this.mats) { s.m.opacity = s.opacity * this.k; const t = s.clear || this.k < 1; if (s.m.transparent !== t) { s.m.transparent = t; s.m.needsUpdate = true; } }
  }
}
/** Camera position in the room's own metres, plus whether it is looking down. */
export interface View { x: number; y: number; z: number; above: boolean; roofGone: boolean }

/** `index` is the place on the racks, 0 to 11. `filled` is false where the current page has no bottle. */
export interface Slot { index: number; bottle: Bottle; anchor: THREE.Group; /** Its place on an undisturbed rack. */ home: THREE.Vector3; hit: THREE.Mesh; glow: THREE.Sprite; filled: boolean; arrive: number }

/** A rack she can jostle and shove. `x` is how far it has been pushed towards the wall, `lean` how far it rocks. */
interface Rack { pivot: THREE.Group; cx: number; side: 1 | -1; first: number; x: number; lean: number; swing: number; shadow?: THREE.Object3D; solid: Body }
const RACK_HALF = .66, RACK_ROOM = HALF_W - RACK_X - RACK_HALF - .02;

export class Shop {
  readonly group = new THREE.Group();
  /** Everything that belongs to the building. Room-scale potions resize this and nothing else. */
  private inside = new THREE.Group(); private outside = new Countryside(APRON_Z); private garden = this.outside.group; room = 1;
  readonly slots: Slot[] = [];
  readonly cauldron = new Cauldron();
  private ink = new LineMaterial({ color: '#35170c', linewidth: 1.4 });
  readonly inks: LineMaterial[] = [this.ink];
  private back = new Section((c) => c.z < WALL_Z + .62);
  private front = new Section((c) => c.z > FRONT_Z - .2);
  private apron = new Section((c) => c.z <= FRONT_Z - .2);
  private sides = ([-1, 1] as const).map((s) => new Section((c) => c.x * s > HALF_W - .3));
  private tops = ([-1, 1] as const).map((s) => new Section((c) => c.x * s > HALF_W - .3 || (c.above && !c.roofGone && c.y > LANDMARKS.beam - .45)));
  private sections = [this.back, this.front, this.apron, ...this.sides, ...this.tops];
  private bottles = new THREE.Group(); private rackShadows: THREE.Object3D[] = [];
  readonly ring: THREE.Mesh;
  private wood = new THREE.MeshBasicMaterial({ map: woodGrain(), vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  private gold = new THREE.MeshBasicMaterial({ color: '#dca03a' });
  private flaps: { pivot: THREE.Group; side: 1 | -1; kind: Part }[] = [];
  /** Snapped ends that stay in place around a hole. */
  private stubs: Record<Part, THREE.Object3D[]> = { beam: [], ceiling: [], roof: [] };
  readonly rubble = new Rubble([
    { at: [0, LANDMARKS.ceiling / 2, WALL_Z - .2], size: [HALF_W * 2, LANDMARKS.ceiling, .4] },
    ...([-1, 1] as const).flatMap((s) => [
      { at: [s * (HALF_W + .2), LANDMARKS.ceiling / 2, (FRONT_Z + WALL_Z) / 2] as [number, number, number], size: [.4, LANDMARKS.ceiling, FRONT_Z - WALL_Z] as [number, number, number] },
      { at: [s * (HALF_W + OPEN_X) / 2, LANDMARKS.ceiling + .04, (FRONT_Z + WALL_Z) / 2] as [number, number, number], size: [HALF_W - OPEN_X, .08, FRONT_Z - WALL_Z] as [number, number, number] },
      ...(s > 0 ? [{ at: [CAULDRON[0], .32, CAULDRON[1]] as [number, number, number], size: [.7, .64, .7] as [number, number, number] }] : []),
      { at: [s * RACK_X, 1.2, WALL_Z + .3] as [number, number, number], size: [1.6, 2.4, .6] as [number, number, number] },
      { at: [s * (HALF_W + .65 + OPEN_X) / 2, LANDMARKS.peak + .20 - (HALF_W + .65 + OPEN_X) / 2 * (LANDMARKS.peak - LANDMARKS.ceiling) / HALF_W, (FRONT_Z + WALL_Z) / 2] as [number, number, number], size: [(HALF_W + .65 - OPEN_X) * 1.12, .16, FRONT_Z - WALL_Z + .7] as [number, number, number], roll: -s * Math.atan((LANDMARKS.peak - LANDMARKS.ceiling) / HALF_W) },
    ]),
  ]);
  private spawned = 0; private racks: Rack[] = []; private leaf = new THREE.Group(); private beyond!: THREE.Mesh; private ajar = { now: 0, speed: 0 };
  /** Something in the room was knocked: 0 to 1. The game turns it into sound. */
  onKnock: (what: 'rack' | 'shove' | 'door', force: number) => void = () => {};

  constructor() {
    this.surfaces(); this.walls(); this.beams(); this.door(); this.rack(-RACK_X, 0); this.rack(RACK_X, 6); this.lavender(); this.roof();
    this.cauldron.group.position.set(CAULDRON[0], 0, CAULDRON[1]); this.inside.add(this.cauldron.group);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(.225, .0075, 10, 64), new THREE.MeshBasicMaterial({ color: '#ffd76a', depthTest: true, transparent: true })); this.ring.renderOrder = 6; this.ring.visible = false;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(.225, .024, 10, 64), new THREE.MeshBasicMaterial({ color: '#ffb52e', transparent: true, opacity: .30, depthWrite: false, depthTest: true })); halo.renderOrder = 5; this.ring.add(halo); this.bottles.add(this.ring);
    for (const s of this.sections) { s.seal(this.inks); this.inside.add(s.group); } this.inside.add(this.bottles, this.rubble.group); this.snapped(); this.group.add(this.inside, this.garden);
  }

  private surfaces() {
    const H = LANDMARKS.ceiling, wall = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, H).translate(0, H / 2, WALL_Z), new THREE.MeshBasicMaterial({ map: plaster() }));
    const ft = floorboards(); ft.repeat.set(HALF_W * 2 / 5.4, (APRON_Z - WALL_Z) / 2.7);
    const boards = (a: number, b: number) => { const g = new THREE.PlaneGeometry(HALF_W * 2, b - a).rotateX(-Math.PI / 2).translate(0, 0, (a + b) / 2), uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setY(i, (APRON_Z - p.getZ(i)) / (APRON_Z - WALL_Z)); return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: ft })); };
    this.inside.add(boards(WALL_Z, FRONT_Z)); this.apron.group.add(boards(FRONT_Z, APRON_Z)); this.back.group.add(wall);
    const decal = (g: THREE.BufferGeometry, map: THREE.Texture, opacity: number, order: number, color = '#ffffff', to: THREE.Group = this.inside) => { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -order, polygonOffsetUnits: -order })); m.renderOrder = order * .1; to.add(m); return m; };
    decal(new THREE.PlaneGeometry(4.3, 3.0).translate(1.55, 1.28, WALL_Z + .002), windowLight(.62, 3, 3, '#fff0b8'), .62, 1, '#ffffff', this.back.group);
    decal(new THREE.PlaneGeometry(6.2, 3.1).rotateX(-Math.PI / 2).translate(.3, .002, -1.15), windowLight(.85, 3, 3, '#ffd98a'), .62, 1);
    // Soft darkening where the floor meets the wall and beneath the racks.
    const edge = new THREE.CanvasTexture((() => { const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d')!, l = g.createLinearGradient(0, 0, 0, 64); l.addColorStop(0, 'rgba(70,24,8,.55)'); l.addColorStop(1, 'rgba(70,24,8,0)'); g.fillStyle = l; g.fillRect(0, 0, 4, 64); return c; })()); edge.colorSpace = THREE.SRGBColorSpace;
    decal(new THREE.PlaneGeometry(HALF_W * 2, .7).rotateX(-Math.PI / 2).translate(0, .003, WALL_Z + .35), edge, .75, 2, '#ffffff', this.back.group);
    decal(new THREE.PlaneGeometry(HALF_W * 2, .55).translate(0, LANDMARKS.beam - .275, WALL_Z + .004), edge, .55, 2, '#ffffff', this.back.group);
    for (const s of [-1, 1]) this.rackShadows.push(decal(new THREE.PlaneGeometry(1.7, .55).rotateX(-Math.PI / 2).translate(s * RACK_X, .004, WALL_Z + .74), edge, .8, 3, '#ffffff', this.back.group));
    const receiver = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, APRON_Z - WALL_Z).rotateX(-Math.PI / 2).translate(0, .005, (APRON_Z + WALL_Z) / 2), new THREE.ShadowMaterial({ color: '#4a1a08', opacity: .34 })); receiver.receiveShadow = true; receiver.renderOrder = .5; this.inside.add(receiver);
    const wallShade = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, H).translate(0, H / 2, WALL_Z + .006), new THREE.ShadowMaterial({ color: '#7a3c18', opacity: .22 })); wallShade.receiveShadow = true; wallShade.renderOrder = .5; this.back.group.add(wallShade);
    const c = new Carpenter();
    const L = DOOR_X - .665, R = DOOR_X + .665; // baseboard, interrupted by the door
    c.board((L - HALF_W) / 2, .075, WALL_Z + .02, HALF_W + L, .15, .04, TONE.trim).board((HALF_W + R) / 2, .075, WALL_Z + .02, HALF_W - R, .15, .04, TONE.trim);
    // thickness of the outer walls and the foundation, seen only when the camera eases far back
    const stone = new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    this.sides.forEach((sec, i) => { const p = new Carpenter(); p.board((i ? 1 : -1) * (HALF_W + .10), H / 2, (FRONT_Z + WALL_Z) / 2, .18, H, FRONT_Z - WALL_Z, '#dcae7f'); sec.group.add(p.build(stone, this.ink)); });
    const slab = (z0: number, z1: number, to: THREE.Group) => to.add(new Carpenter().board(0, -.12, (z0 + z1) / 2, HALF_W * 2 + .5, .22, z1 - z0, '#8a7c78').build(stone, this.ink));
    slab(WALL_Z - .15, FRONT_Z + .15, this.inside); slab(FRONT_Z + .15, APRON_Z + .15, this.apron.group);
    this.back.group.add(c.build(this.wood, this.ink));
  }

  /** The two side walls and the shop front. The front only exists while the camera is inside or behind the shop. */
  private walls() {
    const H = LANDMARKS.ceiling, depth = FRONT_Z - WALL_Z, map = plaster(), view = garden(), glass = new THREE.MeshBasicMaterial({ map: view });
    const wall = (w: number, tint: string, windows: { x: number; w: number }[], to: THREE.Group, at: THREE.Vector3, turn: number) => {
      const g = new THREE.Group(), c = new Carpenter(), geo = new THREE.PlaneGeometry(w, H).translate(0, H / 2, 0), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w / (HALF_W * 2));
      g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color: tint })));
      c.board(0, .075, .02, w, .15, .04, TONE.trim).board(0, LANDMARKS.beam + .16, .10, w, .32, .20, TONE.beam);
      for (const q of windows) {
        const y0 = 1.0, y1 = 2.55, h = y1 - y0, f = .10; const pane = new THREE.Mesh(new THREE.PlaneGeometry(q.w, h).translate(q.x, (y0 + y1) / 2, .012), glass); g.add(pane);
        for (const s of [-1, 1]) c.board(q.x + s * (q.w / 2 + f / 2), (y0 + y1) / 2, .04, f, h + f * 2, .08, TONE.frame, 'y');
        c.board(q.x, y1 + f / 2, .04, q.w, f, .08, TONE.frame).board(q.x, y0 - f / 2, .07, q.w + .34, f * .8, .16, '#96502f');
        for (let i = 1; i < 3; i++) c.board(q.x - q.w / 2 + q.w * i / 3, (y0 + y1) / 2, .028, .028, h, .03, TONE.frame, 'y'); for (let i = 1; i < 4; i++) c.board(q.x, y0 + h * i / 4, .026, q.w, .028, .026, TONE.frame, 'x');
      }
      g.add(c.build(this.wood, this.ink)); g.position.copy(at); g.rotation.y = turn; to.add(g); return g;
    };
    const zc = (FRONT_Z + WALL_Z) / 2;
    wall(depth, '#f7ead9', [], this.sides[0].group, new THREE.Vector3(-HALF_W, 0, zc), Math.PI / 2);
    wall(depth, '#e9d3bd', [{ x: -.1, w: 1.9 }], this.sides[1].group, new THREE.Vector3(HALF_W, 0, zc), -Math.PI / 2);
    wall(HALF_W * 2, '#efdac4', [{ x: -2.75, w: 1.7 }, { x: 2.75, w: 1.7 }], this.front.group, new THREE.Vector3(0, 0, FRONT_Z), Math.PI);
    // One framed print on the long blank wall.
    const art = new THREE.Group(), f = new Carpenter(); f.board(0, .48, 0, 1.5, .07, .05, '#96502f').board(0, -.48, 0, 1.5, .07, .05, '#96502f').board(-.72, 0, 0, .07, .9, .05, '#96502f').board(.72, 0, 0, .07, .9, .05, '#96502f'); art.add(f.build(this.wood, this.ink), new THREE.Mesh(new THREE.PlaneGeometry(1.4, .92), new THREE.MeshBasicMaterial({ map: moonChart() })));
    art.position.set(-HALF_W + .04, 1.85, zc + .5); art.rotation.y = Math.PI / 2; this.sides[0].group.add(art);
  }

  private beams() {
    const c = new Carpenter(), y = LANDMARKS.beam;
    c.board(0, y + .16, WALL_Z + .16, HALF_W * 2, .32, .30, TONE.beam); this.back.group.add(c.build(this.wood, this.ink));
    this.tops.forEach((t, i) => t.group.add(new Carpenter().board(i ? 3.13 : -3.13, y + .13, (FRONT_Z + WALL_Z) / 2 + .3, .34, .26, FRONT_Z - WALL_Z - .4, TONE.beam, 'z').build(this.wood, this.ink)));
    for (const s of [-1, 1] as const) {   // the tie beam above Tessa is jointed so it can give way
      const b = new Carpenter(); b.board(-s * 1.55, 0, 0, 3.1, .22, .22, TONE.beam); this.flap(b.build(this.wood, this.ink), new THREE.Vector3(s * 3.1, y + .11, 0), s, 'beam');
    }
  }
  private snapped() {
    const r = rng(41), y = { beam: LANDMARKS.beam + .11, ceiling: LANDMARKS.ceiling + .04, roof: 0 }, slope = (LANDMARKS.peak - LANDMARKS.ceiling) / HALF_W, add = (part: Part, s: number, o: THREE.Object3D, x: number, yy: number, z: number, roll: number) => { const g = new THREE.Group(); g.add(o); g.position.set(x, yy, z); g.rotation.z = roll; g.visible = false; this.tops[s > 0 ? 1 : 0].group.add(g); this.stubs[part].push(g); };
    for (const s of [-1, 1] as const) {
      add('beam', s, new Carpenter().board(-s * .16, 0, 0, .32, .20, .20, TONE.beam).build(this.wood, this.ink), s * 3.1, y.beam, 0, s * .10);
      for (let i = 0; i < 7; i++) { const z = WALL_Z + (i + .3 + r() * .4) * (FRONT_Z - WALL_Z) / 7, l = .12 + r() * .42; add('ceiling', s, new Carpenter().board(-s * l / 2, 0, 0, l, .06, .16 + r() * .2, '#a5683f').build(this.wood, this.ink), s * OPEN_X, y.ceiling, z, s * (.05 + r() * .35)); const m = .15 + r() * .45; add('roof', s, new Carpenter().board(-s * m / 2, 0, 0, m, .10, .12 + r() * .15, '#8a5030').build(this.wood, this.ink), s * OPEN_X, LANDMARKS.peak + .18 - OPEN_X * slope, z, -s * Math.atan(slope) + s * r() * .3); }
    }
  }
  /** A shingled panel, centred on its middle. */
  private slab(len: number, deep: number, slide = 0) { const g = new THREE.BoxGeometry(len, .16, deep), uv = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getZ(i) * .55 + slide, p.getX(i) * .55); const m = new THREE.Mesh(g, this.tiles); m.add(new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(g)), this.ink)); return m; }
  private tiles = new THREE.MeshBasicMaterial({ map: shingles() });
  private flap(o: THREE.Object3D, at: THREE.Vector3, side: 1 | -1, kind: Part) { const pivot = new THREE.Group(); pivot.position.copy(at); pivot.add(o); this.tops[side > 0 ? 1 : 0].group.add(pivot); this.flaps.push({ pivot, side, kind }); }

  private roof() {
    const y0 = LANDMARKS.ceiling, zc = (FRONT_Z + WALL_Z) / 2, d = FRONT_Z - WALL_Z, peak = LANDMARKS.peak, eave = HALF_W + .65, slope = (peak - y0) / HALF_W, ang = Math.atan(slope);
    for (const s of [-1, 1] as const) {
      const top = this.tops[s > 0 ? 1 : 0].group, fixed = new Carpenter();
      fixed.board(s * (HALF_W + OPEN_X) / 2, y0 + .04, zc, HALF_W - OPEN_X, .08, d, '#a5683f', 'z'); top.add(fixed.build(this.wood, this.ink));
      const loose = new Carpenter(); for (let i = 0; i < 5; i++) loose.board(-s * (OPEN_X * (i + .5) / 5), 0, 0, OPEN_X / 5 - .01, .08, d, i % 2 ? '#a5683f' : '#9a5f38', 'z');
      this.flap(loose.build(this.wood, this.ink), new THREE.Vector3(s * OPEN_X, y0 + .04, zc), s, 'ceiling');
      const slab = (len: number) => this.slab(len, d + .7);
      const yAt = (x: number) => peak + .20 - x * slope, outLen = (eave - OPEN_X) / Math.cos(ang), inLen = OPEN_X / Math.cos(ang);
      const outer = slab(outLen); outer.position.set(s * (eave + OPEN_X) / 2, yAt((eave + OPEN_X) / 2), zc); outer.rotation.z = -s * ang; top.add(outer);
      const inner = slab(inLen); inner.position.set(-s * OPEN_X / 2, slope * OPEN_X / 2, 0); inner.rotation.z = -s * ang;
      this.flap(inner, new THREE.Vector3(s * OPEN_X, yAt(OPEN_X), zc), s, 'roof');
    }
    const gable = new THREE.Shape(); gable.moveTo(-HALF_W, y0); gable.lineTo(HALF_W, y0); gable.lineTo(0, peak - .1); gable.closePath();
    const g = new THREE.Mesh(new THREE.ShapeGeometry(gable), new THREE.MeshBasicMaterial({ color: '#b98556', side: THREE.DoubleSide })); g.position.z = WALL_Z; this.back.group.add(g); const g2 = g.clone(); g2.position.z = FRONT_Z; this.front.group.add(g2);
  }

  private door() {
    const c = new Carpenter(), z = WALL_Z, w = .50, spring = LANDMARKS.door - w, fw = .165;
    const arch = (r: number, base: number) => { const s = new THREE.Shape(); s.moveTo(-r, base); s.lineTo(-r, spring); s.absarc(0, spring, r, Math.PI, 0, true); s.lineTo(r, base); return s; };
    const at = (dz: number) => new THREE.Matrix4().makeTranslation(DOOR_X, 0, z + dz);
    const frame = arch(w + fw, 0); const hole = new THREE.Path(); hole.moveTo(-w, 0); hole.lineTo(-w, spring); hole.absarc(0, spring, w, Math.PI, 0, true); hole.lineTo(w, 0); frame.holes.push(hole);
    const ex = (s: THREE.Shape, d: number, b = .012) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 1, curveSegments: 20 });
    this.back.group.add(new Carpenter().add(ex(frame, .10), TONE.frame, at(0), 'y').build(this.wood, this.ink));
    // What is outside, seen through the open doorway: sky, a hill, grass and the path.
    const view = new THREE.ShapeGeometry(arch(w, 0), 20), beyond = new THREE.Mesh(view, new THREE.ShaderMaterial({ vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 p; void main(){ float e = fwidth(p.y); vec3 c = mix(vec3(.98, .92, .78), vec3(.52, .74, .92), smoothstep(1., 2.1, p.y)); c = mix(vec3(.42, .60, .55), c, smoothstep(-e, e, p.y - 1.12 - .10 * sin(p.x * 5. + 1.))); c = mix(vec3(.45, .60, .27), c, smoothstep(-e, e, p.y - .86 - .04 * sin(p.x * 7.))); float half_ = mix(.34, .06, clamp(p.y / .84, 0., 1.)), x = abs(p.x - .10 * sin(p.y * 4.)); c = mix(c, vec3(.82, .72, .54), (1. - smoothstep(half_ - e, half_ + e, x)) * step(p.y, .84)); gl_FragColor = vec4(c, 1.); }` })); beyond.position.set(DOOR_X, 0, z + .008); this.back.group.add(beyond); this.beyond = beyond; beyond.visible = false;
    for (let i = 0; i < 5; i++) { // planks trimmed to the arch
      const x0 = -w + i * w * .4 + .004, x1 = x0 + w * .4 - .008, top = (x: number) => spring + Math.sqrt(Math.max(0, w * w - x * x)); const s = new THREE.Shape(); s.moveTo(x0, .012); s.lineTo(x1, .012);
      for (let k = 0; k <= 6; k++) { const x = x1 + (x0 - x1) * k / 6; s.lineTo(x, top(x)); } s.closePath(); c.add(ex(s, .03, 0), TONE.door, at(.012), 'y');
    }
    c.board(DOOR_X, 1.18, z + .062, .93, .20, .035, '#a05a35').board(DOOR_X, .15, z + .062, .95, .25, .035, '#a05a35');
    const leaf = this.leaf; leaf.add(c.build(this.wood, this.ink)); this.back.group.add(leaf);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(.052, 20, 16), this.gold); knob.position.set(DOOR_X + .37, 1.18, z + .14); leaf.add(knob);
    const shine = new THREE.Mesh(new THREE.SphereGeometry(.016, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff0b8' })); shine.position.set(DOOR_X + .355, 1.20, z + .185); leaf.add(shine);
    for (const y of [.38, 1.92]) { const h = new THREE.Mesh(new THREE.BoxGeometry(.03, .17, .03), this.gold); h.position.set(DOOR_X - w, Math.min(y, spring + .02), z + .12); this.back.group.add(h); }
    // It turns on its hinges, on the left.
    for (const o of leaf.children) { o.position.x -= DOOR_X - w; o.position.z -= z + .03; } leaf.position.set(DOOR_X - w, 0, z + .03);
  }

  private rack(cx: number, first: number) {
    const pivot = new THREE.Group(), c = new Carpenter(), W = 1.22, D = .48, zb = WALL_Z + .03, zc = zb + D / 2, zf = zb + D, H = LANDMARKS.rack, counter = .80, shelves = [1.755, 1.28, counter], T = TONE.rack;
    const b = (x: number, y: number, z: number, w: number, h: number, d: number, tone = T, grain?: 'x' | 'y' | 'z') => c.board(cx + x, y, z, w, h, d, tone, grain);
    for (let i = 0; i < 6; i++) b(-W / 2 + .1 + (i + .5) * (W - .2) / 6, 1.58, zb + .015, (W - .2) / 6 - .004, 1.62, .02, TONE.rackDark, 'y');
    for (const s of [-1, 1]) b(s * (W / 2 - .05), (counter + H - .16) / 2, zc, .10, H - .16 - counter, D - .02);
    for (const y of shelves.slice(0, 2)) b(0, y - .025, zc, W - .18, .05, D - .06, '#96502f');
    b(0, counter - .03, zc + .02, W + .06, .065, D + .06, '#96502f');
    b(0, .42, zc, W - .02, .70, D - .03); b(0, .05, zc + .01, W + .04, .10, D + .02);
    for (const s of [-1, 1]) { // panelled cupboard doors
      const x = s * .285; b(x, .43, zf - .005, .52, .60, .03, '#96502f'); b(x, .43, zf + .012, .40, .47, .012, '#83452a', 'y');
      const k = new THREE.Mesh(new THREE.SphereGeometry(.03, 16, 12), this.gold); k.position.set(cx + s * .055, .45, zf + .04); pivot.add(k);
      for (const y of [.24, .62]) { const h = new THREE.Mesh(new THREE.BoxGeometry(.018, .085, .02), this.gold); h.position.set(cx + s * .55, y, zf + .015); pivot.add(h); }
    }
    // arched crown: front board with a curved opening below and a swept top
    const front = new THREE.Shape(), hw = W / 2, y0 = H - .30; front.moveTo(-hw, y0 - .02); front.lineTo(-hw, H - .13); front.lineTo(-hw + .10, H - .13); front.bezierCurveTo(-hw + .24, H - .13, -.22, H - .005, 0, H - .005); front.bezierCurveTo(.22, H - .005, hw - .24, H - .13, hw - .10, H - .13); front.lineTo(hw, H - .13); front.lineTo(hw, y0 - .02); front.lineTo(hw - .10, y0 - .02);
    front.bezierCurveTo(.30, y0 - .01, .20, y0 + .12, 0, y0 + .12); front.bezierCurveTo(-.20, y0 + .12, -.30, y0 - .01, -hw + .10, y0 - .02); front.closePath();
    const bev = { bevelEnabled: false, curveSegments: 18 };
    c.add(new THREE.ExtrudeGeometry(front, { depth: .05, ...bev }), T, new THREE.Matrix4().makeTranslation(cx, 0, zf - .06));
    const cap = new THREE.Shape(), e = .05; cap.moveTo(-hw - e, H - .15); cap.lineTo(-hw - e, H - .085); cap.lineTo(-hw + .08, H - .085); cap.bezierCurveTo(-hw + .24, H - .085, -.22, H + .045, 0, H + .045); cap.bezierCurveTo(.22, H + .045, hw - .24, H - .085, hw - .08, H - .085); cap.lineTo(hw + e, H - .085); cap.lineTo(hw + e, H - .15); cap.lineTo(hw - .10, H - .15); cap.bezierCurveTo(hw - .24, H - .15, .22, H - .02, 0, H - .02); cap.bezierCurveTo(-.22, H - .02, -hw + .24, H - .15, -hw + .10, H - .15); cap.closePath();
    c.add(new THREE.ExtrudeGeometry(cap, { depth: D + .05, ...bev }), '#96502f', new THREE.Matrix4().makeTranslation(cx, 0, zb));
    pivot.add(c.build(this.wood, this.ink)); for (const o of pivot.children) o.position.x -= cx; pivot.position.x = cx; this.back.group.add(pivot);
    this.racks.push({ pivot, cx, side: cx < 0 ? -1 : 1, first, x: 0, lean: 0, swing: 0, shadow: this.rackShadows[first ? 1 : 0], solid: this.rubble.fixed.find((b) => Math.abs(b.position.x - cx) < .01 && Math.abs(b.position.y - 1.2) < .01)! });
    const glowTex = radial('rgba(255,255,255,.55)');
    shelves.forEach((y, row) => [-1, 1].forEach((s, col) => {
      const index = first + row * 2 + col, design = BOTTLE_DESIGNS[index], bottle = new Bottle(design), anchor = new THREE.Group();
      anchor.position.set(cx + s * .245, y + .004, zc + .09); bottle.group.scale.setScalar(SHELF_SCALE); anchor.add(bottle.group);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: design.color, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending })); glow.position.set(0, .14, -.10); glow.scale.setScalar(.46); anchor.add(glow);
      const hit = new THREE.Mesh(new THREE.BoxGeometry(.46, .46, .4).translate(0, .2, .05), new THREE.MeshBasicMaterial({ visible: false })); hit.userData.slot = index; anchor.add(hit);
      this.bottles.add(anchor); this.slots[index] = { index, bottle, anchor, home: anchor.position.clone(), hit, glow, filled: true, arrive: 1 };
    }));
  }

  private lavender() {
    const g = new THREE.Group(), r = rng(8), stem = new THREE.MeshBasicMaterial({ color: '#5c7a3a' }), buds = ['#7a58c8', '#6544b0', '#9070dc'].map((c) => new THREE.MeshBasicMaterial({ color: c }));
    for (let i = 0; i < 9; i++) {
      const a = (i - 4) * .085, s = new THREE.Group(); s.rotation.z = a; s.position.z = (i % 3) * .012;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, .42, 5).translate(0, -.10, 0), stem); s.add(st);
      for (let k = 0; k < 11; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(.014, 6, 5), buds[Math.floor(r() * 3)]); b.position.set((k % 2 ? 1 : -1) * .010 * (1 - k / 14), -.20 - k * .019 - Math.abs(i - 4) * -.006, .008); b.scale.y = 1.5; s.add(b); } g.add(s);
    }
    const tie = new THREE.Mesh(new THREE.TorusGeometry(.030, .010, 8, 20).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#c99a5a' })); tie.position.y = .02; g.add(tie);
    for (const s of [-1, 1]) { const loop = new THREE.Mesh(new THREE.TorusGeometry(.026, .006, 6, 16), tie.material); loop.position.set(s * .036, .024, .03); loop.scale.set(1.3, .8, 1); g.add(loop); }
    g.position.set(2.5, 2.12, WALL_Z + .06); g.scale.setScalar(1.15); this.back.group.add(g);
  }

  /** Clears whatever stands between the camera and Tessa. */
  see(dt: number, camera: THREE.Vector3, toward: THREE.Vector3, above: boolean, roofGone: boolean, calm: boolean, held: number | null) {
    const k = this.room, v: View = { x: camera.x / k, y: camera.y / k, z: camera.z / k, above, roofGone };
    for (const s of this.sections) s.update(dt, v, calm);
    const shelf = this.back.shown; for (const s of this.slots) s.anchor.visible = s.filled && (shelf || s.index === held); this.ring.visible = shelf && this.selected; this.cauldron.group.visible = shelf;
    this.outside.see(dt, toward, calm);
  }
  /** Pushes the horizon back so that however tall she grows, there is ground and sky around her. */
  widen(size: number) { this.outside.widen(size); }
  setRoom(k: number) { if (k === this.room) return; this.room = k; this.inside.scale.setScalar(k); this.outside.setRoom(k); }

  /** Swaps the twelve bottles on the racks. */
  stock(designs: (BottleDesign | undefined)[]) {
    const old: Bottle[] = [];
    this.slots.forEach((s, i) => { const d = designs[i]; s.filled = !!d; if (!d) return; s.bottle.group.removeFromParent(); old.push(s.bottle); s.bottle = new Bottle(d); s.bottle.group.scale.setScalar(SHELF_SCALE); s.anchor.add(s.bottle.group); s.glow.material.color.set(d.color); s.arrive = 0; });
    // The new bottles pick up the old ones' shaders before those are let go.
    requestAnimationFrame(() => requestAnimationFrame(() => { for (const b of old) b.dispose(); }));
  }
  get shelvesShown() { return this.back.shown; }

  /** Moves broken timber. The first frame after something gives way turns that part of the building into loose pieces. */
  update(dt: number, damage: Record<Part, boolean>, balls: Ball[], calm: boolean) {
    for (const part of ['beam', 'ceiling', 'roof'] as const) if (damage[part] !== this.broken[part]) {
      this.broken[part] = damage[part]; for (const f of this.flaps) if (f.kind === part) f.pivot.visible = !damage[part]; for (const m of this.stubs[part]) m.visible = damage[part];
      if (damage[part]) { this.shatter(part, calm); this.knock(part === 'beam' ? .5 : .9); } else this.rubble.clear(part);
    }
    this.jostle(dt, damage, balls, calm); this.rubble.update(dt, balls, this.room); this.cauldron.update(dt, calm);
    this.slots.forEach((s, i) => { if (s.arrive < 1) s.arrive = calm ? 1 : Math.min(1, s.arrive + dt * 3.2 / (1 + (i % 6) * .16)); });
  }
  /** A knock that goes through the whole room: the racks rock and the door jumps on its hinges. */
  knock(force: number) { this.racks.forEach((r, i) => { r.swing += force * (i ? 1 : -1) * (.75 + .25 * Math.random()); }); this.ajar.speed += force * 1.6; this.onKnock('rack', Math.min(1, force)); if (force > .35) this.onKnock('door', Math.min(1, force)); }
  private jostle(dt: number, damage: Record<Part, boolean>, balls: Ball[], calm: boolean) {
    if (dt <= 0) return; const k = this.room, h = Math.min(dt, .05);
    for (const r of this.racks) {
      // How far any part of her reaches past the rack's inner side, at the height and depth of the rack.
      let push = 0; for (const b of balls) { if (!(b.r > 0)) continue; const y = b.c.y / k, z = b.c.z / k, rad = b.r / k, dy = Math.max(0, y - 2.4, -y), dz = Math.max(0, z - (WALL_Z + .5), WALL_Z - z), left = rad * rad - dy * dy - dz * dz; if (left > 0) push = Math.max(push, b.c.x / k * r.side + Math.sqrt(left) - (RACK_X - RACK_HALF)); }
      const want = Math.min(RACK_ROOM, Math.max(0, push)), was = r.x;
      if (want > r.x) r.x = Math.min(want, r.x + h * 3.5); else r.x += (want - r.x) * (1 - Math.exp(-h * 1.6)); if (r.x < 1e-4) r.x = 0;
      const speed = (r.x - was) / h; if (speed > .25 && !calm) { r.swing += speed * h * 2.2 * r.side; this.onKnock('shove', Math.min(1, speed / 2)); }
      r.swing += (-r.lean * 190 - r.swing * 5.2) * h; r.lean += r.swing * h; if (calm) r.lean = r.swing = 0; r.lean = Math.max(-.085, Math.min(.085, r.lean)); if (Math.abs(r.lean) + Math.abs(r.swing) < 2e-4) r.lean = r.swing = 0;
      // It rocks on whichever foot is lower, so it never sinks into the floor.
      const foot = -Math.sign(r.lean) * RACK_HALF, c = Math.cos(r.lean), s = Math.sin(r.lean), x = r.cx + r.side * r.x; r.pivot.rotation.z = r.lean; r.pivot.position.set(x + foot - foot * c, -foot * s, 0); if (r.shadow) r.shadow.position.x = r.side * r.x;
      for (let i = r.first; i < r.first + 6; i++) { const o = this.slots[i], dx = o.home.x - r.cx - foot, y = o.home.y; o.anchor.position.set(x + foot + dx * c - y * s, dx * s + y * c, o.home.z); }
      if (r.solid && r.solid.position.x !== x) { r.solid.position.x = x; r.solid.aabbNeedsUpdate = true; }
    }
    if (this.selected) this.place();
    // The door swings open when the building gives way and shuts again once it is repaired.
    const a = this.ajar, open = damage.roof ? 1.25 : damage.ceiling ? .75 : 0; if (calm) { a.now = open; a.speed = 0; } else { a.speed += ((open - a.now) * 26 - a.speed * 3.4) * h; a.now += a.speed * h; if (a.now < 0) { a.now = 0; if (a.speed < -.4) this.onKnock('door', Math.min(1, -a.speed / 3)); a.speed *= -.28; } a.now = Math.min(a.now, 1.7); if (open === 0 && a.now < .002 && Math.abs(a.speed) < .02) a.now = a.speed = 0; } this.leaf.rotation.y = -a.now; this.beyond.visible = a.now > 0;
  }
  private broken: Record<Part, boolean> = { beam: false, ceiling: false, roof: false };
  private shatter(part: Part, calm: boolean) {
    const r = rng(100 + this.spawned++), force = calm ? .35 : 1, V3 = THREE.Vector3, zc = (FRONT_Z + WALL_Z) / 2, d = FRONT_Z - WALL_Z;
    // Pieces fly up and away from the hole, harder near the middle where she came through.
    const toss = (p: THREE.Vector3, up: number) => { const near = 1 / (1 + Math.hypot(p.x, p.z) * .7), a = Math.atan2(p.z, p.x) + (r() - .5) * .8; return { v: new V3(Math.cos(a) * (1.2 + r() * 1.8), up * (.5 + near + r() * .4), Math.sin(a) * (.9 + r() * 1.3)).multiplyScalar(force), w: new V3(r() - .5, (r() - .5) * .6, r() - .5).multiplyScalar(6 * force) }; };
    const piece = (o: THREE.Object3D, size: THREE.Vector3, at: THREE.Vector3, roll: number, up: number) => { const g = new THREE.Group(); g.add(o); g.position.copy(at); g.rotation.z = roll; this.rubble.add(part, g, size, toss(at, up)); };
    const board = (w: number, h: number, l: number, tone: string, grain?: 'z') => new Carpenter().board(0, 0, 0, w, h, l, tone, grain).build(this.wood, this.ink);
    if (part === 'beam') { let x = -3.1; for (const w of [1.35, 1.05, .75, .95, 1.1, 1.0]) { piece(board(w - .02, .22, .22, TONE.beam), new V3(w, .22, .22), new V3(x + w / 2, LANDMARKS.beam + .11, 0), 0, 2.2); x += w; } }
    if (part === 'ceiling') for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
      const w = OPEN_X / 5 - .01, cuts = [0, .28 + r() * .12, .60 + r() * .12, 1]; for (let k = 0; k < 3; k++) { const l = (cuts[k + 1] - cuts[k]) * d; piece(board(w, .08, l - .02, i % 2 ? '#a5683f' : '#9a5f38', 'z'), new V3(w, .08, l), new V3(s * OPEN_X * (1 - (i + .5) / 5), LANDMARKS.ceiling + .04, WALL_Z + (cuts[k] + cuts[k + 1]) / 2 * d), 0, 2.6); }
    }
    if (part === 'roof') for (const s of [-1, 1]) for (let i = 0; i < 2; i++) for (let k = 0; k < 4; k++) {
      const slope = (LANDMARKS.peak - LANDMARKS.ceiling) / HALF_W, ang = Math.atan(slope), w = OPEN_X / 2 / Math.cos(ang) - .02, l = (d + .7) / 4 - .02, x = s * OPEN_X * (i + .5) / 2; piece(this.slab(w, l, r() * 3), new V3(w, .16, l), new V3(x, LANDMARKS.peak + .20 - Math.abs(x) * slope, zc - (d + .7) / 2 + (k + .5) * (l + .02)), -s * ang, 3.4);
    }
    const y = part === 'beam' ? LANDMARKS.beam : part === 'ceiling' ? LANDMARKS.ceiling : LANDMARKS.peak - .6;
    for (let i = 0; i < (calm ? 4 : 12); i++) { const a = r() * 6.28, w = .10 + r() * .30, h = .03 + r() * .02, l = .04 + r() * .05; piece(new THREE.Mesh(new THREE.BoxGeometry(w, h, l), this.splinter), new V3(w, h, l), new V3(Math.cos(a) * (.5 + r()), y + r() * .2, Math.sin(a) * (.5 + r())), r() * 3, 3.6); }
  }
  private splinter = new THREE.MeshBasicMaterial({ color: '#b9783f' });
  restore() { this.rubble.clear(); }

  private selected = false;
  select(index: number | null) { this.selected = this.ring.visible = index !== null; this.at = index ?? this.at; if (index !== null) this.place(); }
  private at = 0;
  private place() { this.ring.position.copy(this.slots[this.at].anchor.position); this.ring.position.y += .175; }
}
