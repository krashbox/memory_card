import * as THREE from 'three';
import type { Ball } from '../character/soft';
import { Rubble, type Part } from './rubble';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { bench, garden, nook } from './bench';
import { LANDMARKS, rng } from '../sim/simulation';
import { BOTTLE_DESIGNS, Bottle, type BottleDesign } from './bottles';
import type { Body } from 'cannon-es';
import { Countryside } from './countryside';
import { ALL, WHOLE, makeSlate, plank, roofPanel, type Torn } from './roofing';
import { drawnReceiver } from '../character/toon';
import { Cauldron } from './cauldron';
import { goldBall, moonChart, orb, radial } from './paint';
import { Oddments } from './oddments';
import { Carpenter, makeFloor, makePlaster, makeTimber, roomGlobals, shadePlane, type Block } from './timber';

export const WALL_Z = -3.57;
export const HALF_W = 5.45;
const FRONT_Z = 2.35, APRON_Z = 7, PORCH_Z = 16.5, RACK_X = 2.64, DOOR_X = -1.50, OPEN_X = 2.6;   // the floor runs past the cut-away front so tall, narrow screens never see its edge
/** Shelf bottles are a little oversized so their silhouettes read from across the room. */
export const SHELF_SCALE = 1.03;
/** Where the cauldron stands: x and z. */
export const CAULDRON: [number, number] = [1.46, -2.40];
const TONE = { rack: '#7b462b', rackDark: '#6b3825', door: '#79432a', rail: '#87492c', beam: '#74402a', trim: '#75422b', frame: '#7a452b' };

/** A part of the building that melts away while the camera is on its far side. Owns private copies of its materials. */
class Section {
  readonly group = new THREE.Group(); private mats: { m: THREE.Material; opacity: number; clear: boolean }[] = []; private k = 1;
  constructor(readonly hidden: (c: View) => boolean) {}
  /** Call once everything has been added. */
  seal(inks: LineMaterial[]) {
    const own = new Map<THREE.Material, THREE.Material>();
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.material || Array.isArray(m.material)) return; let c = own.get(m.material); if (!c) { c = m.material.clone(); c.onBeforeCompile = m.material.onBeforeCompile; c.customProgramCacheKey = m.material.customProgramCacheKey; own.set(m.material, c); this.mats.push({ m: c, opacity: c.opacity, clear: c.transparent }); if ((c as LineMaterial).isLineMaterial) inks.push(c as LineMaterial); } m.material = c; });
  }
  private wanted = 1;
  /** False from the moment it starts to melt, so that nothing standing on it is left hanging in the air. */
  get shown() { return this.wanted > 0 && this.k > .5; }
  update(dt: number, view: View, calm: boolean) {
    const want = this.wanted = this.hidden(view) ? 0 : 1, was = this.k; this.k = calm || dt === 0 ? want : THREE.MathUtils.clamp(this.k + Math.sign(want - this.k) * dt * 4.5, 0, 1); if (this.k === was) return;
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
const RACK_HALF = .57, RACK_ROOM = HALF_W - RACK_X - RACK_HALF - .02;

export class Shop {
  readonly group = new THREE.Group();
  /** Everything that belongs to the building. Room-scale potions resize this and nothing else. */
  private inside = new THREE.Group(); private outside = new Countryside(APRON_Z); private garden = this.outside.group; room = 1;
  readonly slots: Slot[] = [];
  readonly cauldron = new Cauldron();
  private ink = new LineMaterial({ color: '#2e140b', linewidth: 1.0 });
  readonly inks: LineMaterial[] = [this.ink];
  private back = new Section((c) => c.z < WALL_Z + .62);
  private front = new Section((c) => c.z > FRONT_Z - .2);
  /** The bookcase and the barrel stand where the camera passes in the front corners. */
  private corners = ([-1, 1] as const).map((s) => new Section((c) => c.z > FRONT_Z - .2 || (c.x * s > 3.9 && c.z > .9)));
  private apron = new Section((c) => c.z <= FRONT_Z - .2);
  /** More floor, for a camera so far back that it would see past the end of the first stretch: a tall phone, once she has grown. */
  private porch = new Section((c) => c.z < APRON_Z + .6);
  private sides = ([-1, 1] as const).map((s) => new Section((c) => c.x * s > HALF_W - .3));
  private tops = ([-1, 1] as const).map((s) => new Section((c) => c.x * s > HALF_W - .3 || (c.above && !c.roofGone && c.y > LANDMARKS.beam - .45)));
  private sections = [this.back, this.front, this.apron, this.porch, ...this.corners, ...this.sides, ...this.tops];
  private bottles = new THREE.Group(); private rackShadows: THREE.Object3D[] = [];
  readonly ring: THREE.Mesh;
  private wood = makeTimber();
  private gold = new THREE.MeshMatcapMaterial({ matcap: goldBall() });
  private flaps: { pivot: THREE.Group; side: 1 | -1; kind: Part }[] = [];
  /** Snapped ends that stay in place around a hole. */
  /** The parts of the roof that hold, before anything has broken off them. */ private sound: THREE.Object3D[] = [];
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
  /** Small things lying about on the floor. */ readonly oddments = new Oddments();
  private spawned = 0; private racks: Rack[] = []; private leaf = new THREE.Group(); private beyond!: THREE.Mesh; private ajar = { now: 0, speed: 0 };
  /** Something in the room was knocked: 0 to 1. The game turns it into sound. */
  onKnock: (what: 'rack' | 'shove' | 'door', force: number) => void = () => {};

  constructor() {
    this.surfaces(); this.walls(); this.beams(); this.door(); this.rack(-RACK_X, 0); this.rack(RACK_X, 6); this.lavender(); this.roof();
    this.cauldron.group.position.set(CAULDRON[0], 0, CAULDRON[1]); this.inside.add(this.cauldron.group);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(.182, .0045, 10, 72), new THREE.MeshBasicMaterial({ color: '#ffd76a', depthTest: true, transparent: true })); this.ring.renderOrder = 6; this.ring.visible = false;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(.182, .013, 10, 72), new THREE.MeshBasicMaterial({ color: '#ffb52e', transparent: true, opacity: .30, depthWrite: false, depthTest: true })); halo.renderOrder = 5; this.ring.add(halo); this.bottles.add(this.ring);
    for (const s of this.sections) { s.seal(this.inks); this.inside.add(s.group); } this.inside.add(this.bottles, this.rubble.group, this.oddments.group); this.snapped(); this.group.add(this.inside, this.garden);
  }

  /** What keeps light out of the corners of the back of the shop: floor, walls, beam, and the furniture that never leaves. */
  private shell: Block[] = [
    { a: new THREE.Vector3(-9, -1, -9), b: new THREE.Vector3(9, -.001, 9) }, { a: new THREE.Vector3(-9, 0, WALL_Z - 1), b: new THREE.Vector3(9, 9, WALL_Z - .001) },
    { a: new THREE.Vector3(-HALF_W - 1, 0, WALL_Z), b: new THREE.Vector3(-HALF_W, 9, FRONT_Z) }, { a: new THREE.Vector3(HALF_W, 0, WALL_Z), b: new THREE.Vector3(HALF_W + 1, 9, FRONT_Z) }];
  private railBlock: Block = { a: new THREE.Vector3(-HALF_W, 2.61, WALL_Z), b: new THREE.Vector3(HALF_W, 2.81, WALL_Z + .14) };
  private beamBlock: Block = { a: new THREE.Vector3(-HALF_W, LANDMARKS.beam, WALL_Z), b: new THREE.Vector3(HALF_W, LANDMARKS.beam + .32, WALL_Z + .31) };
  private rackBlocks: Block[] = [-1, 1].flatMap((s) => [
    { a: new THREE.Vector3(s * RACK_X - .52, .10, WALL_Z), b: new THREE.Vector3(s * RACK_X + .52, LANDMARKS.rack - .14, WALL_Z + .50) }, { a: new THREE.Vector3(s * RACK_X - .57, LANDMARKS.rack - .15, WALL_Z), b: new THREE.Vector3(s * RACK_X + .57, LANDMARKS.rack - .08, WALL_Z + .53) },
    { a: new THREE.Vector3(s * RACK_X - .544, 0, WALL_Z), b: new THREE.Vector3(s * RACK_X + .544, .11, WALL_Z + .52) }]);
  private surfaces() {
    const H = LANDMARKS.ceiling, stay: Block[] = [this.beamBlock, this.railBlock, { a: new THREE.Vector3(DOOR_X - .54, 0, WALL_Z), b: new THREE.Vector3(DOOR_X + .54, LANDMARKS.door - .3, WALL_Z + .11) }], still = [...stay, ...this.rackBlocks], ends = this.shell;
    const back = shadePlane(new THREE.PlaneGeometry(HALF_W * 2, H, 120, 46).translate(0, H / 2, WALL_Z), [...still, ends[0], ends[2], ends[3]], [...stay, ends[0], ends[2], ends[3]]); this.back.group.add(new THREE.Mesh(back, makePlaster()));
    const oak = makeFloor(), boards = (a: number, b: number, rows: number, blocks: boolean) => { const near = [ends[1], ends[2], ends[3]]; return new THREE.Mesh(shadePlane(new THREE.PlaneGeometry(HALF_W * 2, b - a, blocks ? 110 : 1, rows).rotateX(-Math.PI / 2).translate(0, 0, (a + b) / 2), blocks ? [...near, ...this.rackBlocks] : [], blocks ? near : []), oak); };
    this.inside.add(boards(WALL_Z, FRONT_Z, 60, true)); this.apron.group.add(boards(FRONT_Z, APRON_Z, 1, false)); this.porch.group.add(boards(APRON_Z, PORCH_Z, 1, false));
    const receiver = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, APRON_Z - WALL_Z).rotateX(-Math.PI / 2).translate(0, .005, (APRON_Z + WALL_Z) / 2), drawnReceiver(new THREE.ShadowMaterial({ color: '#4a1a08', opacity: .34 }))); receiver.receiveShadow = true; receiver.renderOrder = .5; this.inside.add(receiver); this.cast = receiver.material as THREE.ShadowMaterial;
    const wallShade = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, H).translate(0, H / 2, WALL_Z + .006), drawnReceiver(new THREE.ShadowMaterial({ color: '#7a3c18', opacity: .22 }))); wallShade.receiveShadow = true; wallShade.renderOrder = .5; this.back.group.add(wallShade);
    const c = new Carpenter(true);
    const L = DOOR_X - .535, R = DOOR_X + .535; // baseboard, interrupted by the door
    c.board((L - HALF_W) / 2, .075, WALL_Z + .02, HALF_W + L, .15, .04, TONE.trim).board((HALF_W + R) / 2, .075, WALL_Z + .02, HALF_W - R, .15, .04, TONE.trim);
    // thickness of the outer walls and the foundation, seen only when the camera eases far back
    const stone = this.wood;
    this.sides.forEach((sec, i) => { const p = new Carpenter(); p.board((i ? 1 : -1) * (HALF_W + .10), H / 2, (FRONT_Z + WALL_Z) / 2, .18, H, FRONT_Z - WALL_Z, '#dcae7f'); if (!i) sec.group.add(p.build(stone, this.ink)); });
    const slab = (z0: number, z1: number, to: THREE.Group) => to.add(new Carpenter().board(0, -.12, (z0 + z1) / 2, HALF_W * 2 + .5, .22, z1 - z0, '#8a7c78').build(stone, this.ink));
    slab(WALL_Z - .15, FRONT_Z + .15, this.inside); slab(FRONT_Z + .15, APRON_Z + .15, this.apron.group); slab(APRON_Z + .15, PORCH_Z + .15, this.porch.group);
    this.back.group.add(c.build(this.wood, this.ink, [...this.shell, ...this.rackBlocks]));
  }
  private cast!: THREE.ShadowMaterial;
  /** Indoors the light is soft, so her shadow is too; once the roof is off, the sky casts a firm one. */
  shadow(firm: number) { this.cast.opacity = .24 + .12 * firm; }

  /** The two side walls and the shop front. The front only exists while the camera is inside or behind the shop. */
  private walls() {
    const H = LANDMARKS.ceiling, depth = FRONT_Z - WALL_Z, glass = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', uniforms: { opacity: { value: 1 } },
      fragmentShader: 'varying vec2 vUv; uniform float opacity; void main(){ float d = vUv.x + vUv.y * .8, g = smoothstep(.52, .60, d) * (1. - smoothstep(.78, .84, d)) + smoothstep(.90, .93, d) * (1. - smoothstep(.98, 1.01, d)); gl_FragColor = vec4(1., .98, .90, (.05 + .13 * g + .10 * (1. - vUv.y)) * opacity); }' });
    const wall = (w: number, tint: string, windows: { x: number; w: number }[], to: THREE.Group, at: THREE.Vector3, turn: number, stuff: Block[] = []) => {
      const g = new THREE.Group(), c = new Carpenter(true), place = new THREE.Matrix4().makeRotationY(turn).setPosition(at);
      // The plaster is laid in strips around the window openings, so that what you see through them is really outside.
      const xs = [-w / 2, ...windows.flatMap((q) => [q.x - q.w / 2, q.x + q.w / 2]), w / 2], skin = makePlaster(tint), strip = (x0: number, x1: number, y0: number, y1: number) => { const p = new THREE.PlaneGeometry(x1 - x0, y1 - y0, Math.ceil((x1 - x0) / .14), Math.ceil((y1 - y0) / .14)).translate((x0 + x1) / 2, (y0 + y1) / 2, 0), near = [this.beamBlock, ...this.shell.slice(0, 2), ...stuff]; g.add(new THREE.Mesh(shadePlane(p, near, near, place), skin)); };
      xs.slice(1).forEach((x1, i) => { if (i % 2) { strip(xs[i], x1, 0, 1); strip(xs[i], x1, 2.55, H); } else strip(xs[i], x1, 0, H); });
      c.board(0, .075, .023, w, .15, .04, TONE.trim).board(0, LANDMARKS.beam + .16, .103, w, .32, .20, TONE.beam);
      for (const q of windows) {
        const y0 = 1.0, y1 = 2.55, h = y1 - y0, f = .10; const pane = new THREE.Mesh(new THREE.PlaneGeometry(q.w, h).translate(q.x, (y0 + y1) / 2, -.03), glass); g.add(pane);
        for (const s of [-1, 1]) c.board(q.x + s * (q.w / 2 + f / 2), (y0 + y1) / 2, .043, f, h + f * 2, .08, TONE.frame, 'y');
        c.board(q.x, y1 + f / 2, .043, q.w, f, .08, TONE.frame).board(q.x, y0 - f / 2 + .012, .083, q.w + .34, f * .94, .16, TONE.rail);
        for (const s of [-1, 1]) c.board(q.x + s * (q.w / 2 - .01), (y0 + y1) / 2, -.07, .02, h, .14, '#64361f', 'y'); c.board(q.x, y0 + .01, -.07, q.w, .02, .14, '#8a4d30'); for (let i = 1; i < 3; i++) c.board(q.x - q.w / 2 + q.w * i / 3, (y0 + y1) / 2, .028, .028, h, .03, TONE.frame, 'y'); for (let i = 1; i < 4; i++) c.board(q.x, y0 + h * i / 4, .026, q.w, .028, .026, TONE.frame, 'x');
      }
      g.add(c.build(this.wood, this.ink)); g.position.copy(at); g.rotation.y = turn; to.add(g); return g;
    };
    const zc = (FRONT_Z + WALL_Z) / 2;
    // The left wall is turned a quarter: along it runs from the shop front to the back of the room, and out from it is towards her.
    const seat = nook(this.wood, this.ink, -.5, 1.02, [this.shell[0], { a: new THREE.Vector3(-9, 0, -1), b: new THREE.Vector3(9, 9, -.001) }]);
    wall(depth, '#f7ead9', [], this.sides[0].group, new THREE.Vector3(-HALF_W, 0, zc), Math.PI / 2, seat.blocks.map(({ a, b }) => ({ a: new THREE.Vector3(a.z - HALF_W, a.y, zc - b.x), b: new THREE.Vector3(b.z - HALF_W, b.y, zc - a.x) }))).add(seat.group);
    // The right wall is turned the other way: along it runs from the back of the room to the shop front.
    const plants = garden(this.wood, this.ink, -.1, -1.42, [this.shell[0], { a: new THREE.Vector3(-9, 0, -1), b: new THREE.Vector3(9, 9, -.001) }]);
    wall(depth, '#e9d3bd', [{ x: -.1, w: 1.9 }], this.sides[1].group, new THREE.Vector3(HALF_W, 0, zc), -Math.PI / 2, plants.blocks.map(({ a, b }) => ({ a: new THREE.Vector3(HALF_W - b.z, a.y, zc + a.x), b: new THREE.Vector3(HALF_W - a.z, b.y, zc + b.x) }))).add(plants.group);
    const kit = bench(this.wood, this.ink, 2.75, HALF_W, [this.shell[0], { a: new THREE.Vector3(-9, 0, -1), b: new THREE.Vector3(9, 9, -.001) }]);
    wall(HALF_W * 2, '#efdac4', [{ x: -2.75, w: 1.7 }, { x: 2.75, w: 1.7 }], this.front.group, new THREE.Vector3(0, 0, FRONT_Z), Math.PI, kit.blocks.map(({ a, b }) => ({ a: new THREE.Vector3(-b.x, a.y, FRONT_Z - b.z), b: new THREE.Vector3(-a.x, b.y, FRONT_Z - a.z) }))).add(kit.group);
    kit.corners.forEach((g, i) => { g.position.z = FRONT_Z; g.rotation.y = Math.PI; this.corners[i].group.add(g); });
    // One framed print on the long blank wall.
    const art = new THREE.Group(), f = new Carpenter(); f.board(0, .48, 0, 1.5, .07, .05, TONE.rail).board(0, -.48, 0, 1.5, .07, .05, TONE.rail).board(-.72, 0, 0, .07, .9, .05, TONE.rail).board(.72, 0, 0, .07, .9, .05, TONE.rail); art.add(f.build(this.wood, this.ink), new THREE.Mesh(new THREE.PlaneGeometry(1.4, .92), new THREE.MeshBasicMaterial({ map: moonChart() })));
    art.position.set(-HALF_W + .04, 1.85, zc + .5); art.rotation.y = Math.PI / 2; this.sides[0].group.add(art);
  }

  private beams() {
    const c = new Carpenter(true), y = LANDMARKS.beam;
    c.board(0, y + .16, WALL_Z + .16, HALF_W * 2, .32, .30, TONE.beam); c.board(0, 2.71, WALL_Z + .07, HALF_W * 2, .20, .14, TONE.beam); this.back.group.add(c.build(this.wood, this.ink, this.shell));
    this.tops.forEach((t, i) => t.group.add(new Carpenter(true).board(i ? 3.13 : -3.13, y + .13, (FRONT_Z + WALL_Z) / 2 + .3, .34, .26, FRONT_Z - WALL_Z - .4, TONE.beam, 'z').build(this.wood, this.ink)));
    for (const s of [-1, 1] as const) {   // the tie beam above Tessa is jointed so it can give way
      const b = new Carpenter(true); b.board(-s * 1.55, 0, 0, 3.1, .22, .22, TONE.beam); this.flap(b.build(this.wood, this.ink), new THREE.Vector3(s * 3.1, y + .11, 0), s, 'beam');
    }
  }
  private snapped() {
    const r = rng(41), y = { beam: LANDMARKS.beam + .11, ceiling: LANDMARKS.ceiling + .04 }, add = (part: Part, s: number, o: THREE.Object3D, x: number, yy: number, z: number, roll: number) => { const g = new THREE.Group(); g.add(o); g.position.set(x, yy, z); g.rotation.z = roll; g.visible = false; this.tops[s > 0 ? 1 : 0].group.add(g); this.stubs[part].push(g); };
    for (const s of [-1, 1] as const) {
      add('beam', s, plank(new Carpenter(), r, [-s * .24, 0, 0], .60, .21, .21, TONE.beam, 'x', s > 0, s < 0).build(this.wood, this.ink), s * 3.1, y.beam, 0, s * .06);
      for (let i = 0; i < 7; i++) { const z = WALL_Z + (i + .3 + r() * .4) * (FRONT_Z - WALL_Z) / 7, l = .12 + r() * .42; add('ceiling', s, plank(new Carpenter(), r, [-s * l / 2, 0, 0], l + .1, .16 + r() * .2, .05, r() < .5 ? '#a5683f' : '#9a5f38', 'x', s > 0, s < 0).build(this.wood, this.ink), s * OPEN_X, y.ceiling, z, s * (.03 + r() * .22)); }
    }
  }
  private slates = makeSlate(); private loose = makeTimber(true);
  private panel(r: () => number, len: number, deep: number, down: 1 | -1, torn: Torn) { return roofPanel(r, len, deep, down, torn, this.slates, this.loose, this.ink); }
  private flap(o: THREE.Object3D, at: THREE.Vector3, side: 1 | -1, kind: Part) { const pivot = new THREE.Group(); pivot.position.copy(at); pivot.add(o); this.tops[side > 0 ? 1 : 0].group.add(pivot); this.flaps.push({ pivot, side, kind }); }

  private roof() {
    const y0 = LANDMARKS.ceiling, zc = (FRONT_Z + WALL_Z) / 2, d = FRONT_Z - WALL_Z, peak = LANDMARKS.peak, eave = HALF_W + .65, slope = (peak - y0) / HALF_W, ang = Math.atan(slope);
    for (const s of [-1, 1] as const) {
      const top = this.tops[s > 0 ? 1 : 0].group, fixed = new Carpenter();
      fixed.board(s * (HALF_W + OPEN_X) / 2, y0 + .04, zc, HALF_W - OPEN_X, .08, d, '#a5683f', 'z'); top.add(fixed.build(this.wood, this.ink));
      const loose = new Carpenter(); for (let i = 0; i < 5; i++) loose.board(-s * (OPEN_X * (i + .5) / 5), 0, 0, OPEN_X / 5 - .01, .08, d, i % 2 ? '#a5683f' : '#9a5f38', 'z');
      this.flap(loose.build(this.wood, this.ink), new THREE.Vector3(s * OPEN_X, y0 + .04, zc), s, 'ceiling');
      const yAt = (x: number) => peak + .20 - x * slope, outLen = (eave - OPEN_X) / Math.cos(ang), inLen = OPEN_X / Math.cos(ang);
      // The part that stays, whole and as it looks once the middle has gone.
      const stay = (len: number, torn: Torn) => { const o = this.panel(rng(7), len, d + .7, s, torn), m = (eave + OPEN_X) / 2 - (len - outLen) / 2 * Math.cos(ang); o.position.set(s * m, yAt(m), zc); o.rotation.z = -s * ang; for (const z of [-1, 1]) o.add(new Carpenter().board(s * (len - outLen) / 2, -.055, z * ((d + .7) / 2 + .018), outLen, .20, .036, TONE.trim, 'x').build(this.loose, this.ink)); top.add(o); return o; };
      this.sound.push(stay(outLen, WHOLE)); const left = stay(outLen + .24, s > 0 ? [true, false, false, false] : [false, true, false, false]); left.visible = false; this.stubs.roof.push(left);
      const inner = this.panel(rng(9), inLen, d + .7, s, WHOLE); inner.position.set(-s * OPEN_X / 2, slope * OPEN_X / 2, 0); inner.rotation.z = -s * ang;
      this.flap(inner, new THREE.Vector3(s * OPEN_X, yAt(OPEN_X), zc), s, 'roof');
    }
    const gable = new THREE.Shape(); gable.moveTo(-HALF_W, y0); gable.lineTo(HALF_W, y0); gable.lineTo(0, peak - .1); gable.closePath();
    const gableSkin = makePlaster('#f4e6d6'), face = new THREE.ShapeGeometry(gable); face.setAttribute('lit', new THREE.BufferAttribute(new Float32Array(face.attributes.position.count * 2).fill(1), 2)); gableSkin.side = THREE.DoubleSide;
    const g = new THREE.Mesh(face, gableSkin); g.position.z = WALL_Z; this.back.group.add(g);
    { const c = new Carpenter(true), H = peak - .1 - y0, bar = (x0: number, y1: number, x1: number, y2: number, w: number) => c.add(new THREE.BoxGeometry(Math.hypot(x1 - x0, y2 - y1), w, .12), TONE.beam, new THREE.Matrix4().makeRotationZ(Math.atan2(y2 - y1, x1 - x0)).setPosition((x0 + x1) / 2, (y1 + y2) / 2, WALL_Z)); for (const s of [-1, 1]) { bar(0, y0 + H - .10, s * HALF_W, y0 - .06, .20); bar(s * HALF_W * .5, y0, s * HALF_W * .18, y0 + H * .74, .16); } c.board(0, y0 + H / 2, WALL_Z, .20, H, .14, TONE.beam, 'y'); this.back.group.add(c.build(this.wood, this.ink)); }
    const g2 = g.clone(); g2.position.z = FRONT_Z; this.front.group.add(g2);
  }

  private door() {
    const c = new Carpenter(true), z = WALL_Z, w = .41, spring = LANDMARKS.door - w, fw = .125;
    const arch = (r: number, base: number) => { const s = new THREE.Shape(); s.moveTo(-r, base); s.lineTo(-r, spring); s.absarc(0, spring, r, Math.PI, 0, true); s.lineTo(r, base); return s; };
    const at = (dz: number) => new THREE.Matrix4().makeTranslation(DOOR_X, 0, z + dz);
    const frame = arch(w + fw, 0); frame.lineTo(w, 0); frame.lineTo(w, spring); frame.absarc(0, spring, w, 0, Math.PI, false); frame.lineTo(-w, 0); frame.closePath();
    const ex = (s: THREE.Shape, d: number, b = .012) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: b > 0, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 3, curveSegments: 28 });
    const bent = (r: number, dz: number, base = 0) => [new THREE.Vector3(DOOR_X - r, base, z + dz), ...Array.from({ length: 41 }, (_, i) => new THREE.Vector3(DOOR_X - r * Math.cos(i / 40 * Math.PI), spring + r * Math.sin(i / 40 * Math.PI), z + dz)), new THREE.Vector3(DOOR_X + r, base, z + dz)];
    const jamb: Block[] = [{ a: new THREE.Vector3(DOOR_X - w - fw, 0, z), b: new THREE.Vector3(DOOR_X - w, spring, z + .14) }, { a: new THREE.Vector3(DOOR_X + w, 0, z), b: new THREE.Vector3(DOOR_X + w + fw, spring, z + .14) }, ...Array.from({ length: 9 }, (_, i) => { const a = (i + .5) / 9 * Math.PI, x = DOOR_X + Math.cos(a) * (w + fw / 2), y = spring + Math.sin(a) * (w + fw / 2); return { a: new THREE.Vector3(x - .08, y - .08, z), b: new THREE.Vector3(x + .08, y + .08, z + .14) }; })];
    this.back.group.add(new Carpenter(true).add(ex(frame, .10, .016), TONE.frame, at(.016), 'y', false).stroke(bent(w + fw + .001, .055)).stroke(bent(w + fw + .001, .002)).stroke(bent(w + .002, .125)).stroke(bent(w + .040, .1335)).build(this.wood, this.ink, this.shell));
    // What is outside, seen through the open doorway: sky, a hill, grass and the path.
    const view = new THREE.ShapeGeometry(arch(w, 0), 20), beyond = new THREE.Mesh(view, new THREE.ShaderMaterial({ vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 p; void main(){ float e = fwidth(p.y); vec3 c = mix(vec3(.98, .92, .78), vec3(.52, .74, .92), smoothstep(1., 2.1, p.y)); c = mix(vec3(.42, .60, .55), c, smoothstep(-e, e, p.y - 1.12 - .10 * sin(p.x * 5. + 1.))); c = mix(vec3(.45, .60, .27), c, smoothstep(-e, e, p.y - .86 - .04 * sin(p.x * 7.))); float half_ = mix(.34, .06, clamp(p.y / .84, 0., 1.)), x = abs(p.x - .10 * sin(p.y * 4.)); c = mix(c, vec3(.82, .72, .54), (1. - smoothstep(half_ - e, half_ + e, x)) * step(p.y, .84)); gl_FragColor = vec4(c, 1.); }` })); beyond.position.set(DOOR_X, 0, z + .008); this.back.group.add(beyond); this.beyond = beyond; beyond.visible = false;
    for (let i = 0; i < 5; i++) { // planks trimmed to the arch
      const x0 = -w + i * w * .4 + .003, x1 = x0 + w * .4 - .006, top = (x: number) => spring + Math.sqrt(Math.max(0, (w + .02) ** 2 - x * x));      // tucked behind the frame, so no gap or stray line follows the arch
      const s = new THREE.Shape(); s.moveTo(x0, .012); s.lineTo(x1, .012);
      for (let k = 0; k <= 14; k++) { const x = x1 + (x0 - x1) * k / 14; s.lineTo(x, top(x)); } s.closePath(); c.add(ex(s, .03, .005), TONE.door, at(.012), 'y', new THREE.ExtrudeGeometry(s, { depth: .03, bevelEnabled: false }));
    }
    c.board(DOOR_X, 1.18, z + .062, .79, .20, .035, TONE.rail).board(DOOR_X, .15, z + .062, .79, .25, .035, TONE.rail);
    this.back.group.add(new Carpenter(true).board(DOOR_X, .012, z + .06, .80, .034, .13, TONE.frame).build(this.wood, this.ink, this.shell));      // a sill, so no daylight runs under the door
    const leaf = this.leaf; leaf.add(c.build(this.wood, this.ink, [...this.shell, ...jamb])); this.back.group.add(leaf);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(.050, 28, 20), this.gold); knob.position.set(DOOR_X + .335, 1.18, z + .118); leaf.add(knob); const plate = new THREE.Mesh(new THREE.CylinderGeometry(.060, .064, .010, 32).rotateX(Math.PI / 2), this.gold); plate.position.set(DOOR_X + .335, 1.18, z + .084); leaf.add(plate);
    for (const y of [.38, 1.92]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(.013, .013, .17, 12), this.gold); h.position.set(DOOR_X - w, Math.min(y, spring + .02), z + .12); this.back.group.add(h); }
    // It turns on its hinges, on the left.
    for (const o of leaf.children) { o.position.x -= DOOR_X - w; o.position.z -= z + .03; } leaf.position.set(DOOR_X - w, 0, z + .03);
  }

  private rack(cx: number, first: number) {
    const pivot = new THREE.Group(), c = new Carpenter(true), W = 1.04, D = .48, zb = WALL_Z + .03, zc = zb + D / 2, zf = zb + D, H = LANDMARKS.rack, counter = .80, shelves = [1.755, 1.28, counter], T = TONE.rack;
    const b = (x: number, y: number, z: number, w: number, h: number, d: number, tone = T, grain?: 'x' | 'y' | 'z') => c.board(cx + x, y, z, w, h, d, tone, grain);
    for (let i = 0; i < 6; i++) b(-W / 2 + .1 + (i + .5) * (W - .2) / 6, 1.58, zb + .015, (W - .2) / 6 - .004, 1.62, .02, TONE.rackDark, 'y');
    for (const s of [-1, 1]) b(s * (W / 2 - .05), (counter + H - .16) / 2, zc, .10, H - .16 - counter, D - .02);
    for (const y of shelves.slice(0, 2)) b(0, y - .025, zc + .004, W - .20, .05, D - .046, TONE.rail);
    b(0, counter - .03, zc + .02, W + .06, .065, D + .06, TONE.rail);
    b(0, .44, zc, W - .02, .66, D - .03); 
    for (const s of [-1, 1]) { // panelled cupboard doors
      const x = s * .243; for (const t of [-1, 1]) { b(x + t * .197, .43, zf, .066, .60, .034, TONE.rack, 'y'); b(x, .43 + t * .267, zf, .33, .066, .034, TONE.rack, 'x'); } for (let i = 0; i < 3; i++) b(x + (i - 1) * .1105, .43, zf - .010, .109, .47, .012, '#6e3d27', 'y');
      const k = new THREE.Mesh(new THREE.SphereGeometry(.028, 20, 14), this.gold); k.position.set(cx + s * .058, .45, zf + .042); pivot.add(k);
      for (const y of [.24, .62]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .085, 10), this.gold); h.position.set(cx + s * .474, y, zf + .012); pivot.add(h); }
    }
    // arched crown: front board with a curved opening below and a swept top
    const front = new THREE.Shape(), hw = W / 2, y0 = H - .30; front.moveTo(-hw, y0 - .02); front.lineTo(-hw, H - .13); front.lineTo(-hw + .10, H - .13); front.bezierCurveTo(-hw + .24, H - .13, -.22, H - .005, 0, H - .005); front.bezierCurveTo(.22, H - .005, hw - .24, H - .13, hw - .10, H - .13); front.lineTo(hw, H - .13); front.lineTo(hw, y0 - .02); front.lineTo(hw - .10, y0 - .02);
    front.bezierCurveTo(.30, y0 - .01, .20, y0 + .12, 0, y0 + .12); front.bezierCurveTo(-.20, y0 + .12, -.30, y0 - .01, -hw + .10, y0 - .02); front.closePath();
    const bev = { bevelEnabled: true, bevelSize: .009, bevelOffset: -.009, bevelThickness: .009, bevelSegments: 3, curveSegments: 22 }, flat = { bevelEnabled: false, curveSegments: 22 };
    c.add(new THREE.ExtrudeGeometry(front, { depth: .032, ...bev }), T, new THREE.Matrix4().makeTranslation(cx, 0, zf - .051), 'x', new THREE.ExtrudeGeometry(front, { depth: .05, ...flat }));
    // The crown is two mouldings, the upper one standing out further.
    const crown = (e: number, lo: number, hi: number, deep: number, tone: string) => {
      const cap = new THREE.Shape(), top = H + hi, bot = H + lo, rise = .130; cap.moveTo(-hw - e, bot); cap.lineTo(-hw - e, top); cap.lineTo(-hw + .08, top); cap.bezierCurveTo(-hw + .24, top, -.22, top + rise, 0, top + rise); cap.bezierCurveTo(.22, top + rise, hw - .24, top, hw - .08, top); cap.lineTo(hw + e, top); cap.lineTo(hw + e, bot); cap.lineTo(hw - .10, bot); cap.bezierCurveTo(hw - .24, bot, .22, bot + rise, 0, bot + rise); cap.bezierCurveTo(-.22, bot + rise, -hw + .24, bot, -hw + .10, bot); cap.closePath();
      c.add(new THREE.ExtrudeGeometry(cap, { depth: deep - .018, ...bev }), tone, new THREE.Matrix4().makeTranslation(cx, 0, zb + .009), 'x', new THREE.ExtrudeGeometry(cap, { depth: deep, ...flat }));
    };
    crown(.024, -.165, -.115, D + .024, T); crown(.050, -.115, -.070, D + .052, TONE.rail);
    // A plinth cut away between two feet.
    const foot = new THREE.Shape(), fw = hw + .024; foot.moveTo(-fw, 0); foot.lineTo(-fw, .115); foot.lineTo(fw, .115); foot.lineTo(fw, 0); foot.lineTo(fw - .13, 0); foot.bezierCurveTo(fw - .16, .004, fw - .15, .052, fw - .22, .056); foot.lineTo(-fw + .22, .056); foot.bezierCurveTo(-fw + .15, .052, -fw + .16, .004, -fw + .13, 0); foot.closePath();
    c.add(new THREE.ExtrudeGeometry(foot, { depth: .022, ...bev }), TONE.rail, new THREE.Matrix4().makeTranslation(cx, 0, zf - .012), 'x', new THREE.ExtrudeGeometry(foot, { depth: .04, ...flat }));
    for (const q of [-1, 1]) b(q * (fw - .02), .0575, zc, .04, .115, D - .02, TONE.rail, 'z'); b(0, .06, zb + .1, W - .06, .11, .02, '#3a1d12');
    pivot.add(c.build(this.wood, this.ink, this.shell)); for (const o of pivot.children) o.position.x -= cx; pivot.position.x = cx; this.back.group.add(pivot);
    this.racks.push({ pivot, cx, side: cx < 0 ? -1 : 1, first, x: 0, lean: 0, swing: 0, shadow: this.rackShadows[first ? 1 : 0], solid: this.rubble.fixed.find((b) => Math.abs(b.position.x - cx) < .01 && Math.abs(b.position.y - 1.2) < .01)! });
    const glowTex = radial('rgba(255,255,255,.55)');
    shelves.forEach((y, row) => [-1, 1].forEach((s, col) => {
      const index = first + row * 2 + col, design = BOTTLE_DESIGNS[index], bottle = new Bottle(design), anchor = new THREE.Group();
      anchor.position.set(cx + s * .232, y + .004, zc + .155); bottle.group.scale.setScalar(SHELF_SCALE); anchor.add(bottle.group);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: design.color, transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending })); glow.position.set(0, .14, -.10); glow.scale.setScalar(.52); anchor.add(glow);
      const hit = new THREE.Mesh(new THREE.BoxGeometry(.46, .46, .4).translate(0, .2, .05), new THREE.MeshBasicMaterial({ visible: false })); hit.userData.slot = index; anchor.add(hit);
      this.bottles.add(anchor); this.slots[index] = { index, bottle, anchor, home: anchor.position.clone(), hit, glow, filled: true, arrive: 1 };
    }));
  }

  private lavender() {
    const g = new THREE.Group(), r = rng(8), stem = new THREE.MeshMatcapMaterial({ matcap: orb('#a9b86a', '#6d8242', '#3e4f2a') }), bud = new THREE.MeshMatcapMaterial({ matcap: orb('#a78be6', '#6a4bb8', '#3a2670') }), at: THREE.Matrix4[] = [], tint: THREE.Color[] = [], q = new THREE.Quaternion(), e = new THREE.Euler();
    // Eleven stalks, tied near the top and hanging upside down; each ends in a spike of buds set in rings.
    for (let i = 0; i < 11; i++) {
      const a = (i - 5) * .052 + (r() - .5) * .03, deep = ((i * 7) % 5 - 2) * .011, len = .15 + r() * .11 - Math.abs(i - 5) * .008, curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-a * .32, .13 + r() * .03, deep * .4), new THREE.Vector3(0, .02, deep * .3), new THREE.Vector3(Math.sin(a) * len * 1.5, -len, deep));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, .0034, 6), stem)); const end = curve.getPoint(1), dir = curve.getTangent(1), rings = 9 + Math.floor(r() * 4);
      for (let k = 0; k < rings; k++) { const w = .0165 * Math.sin((k + 1.2) / (rings + 1.4) * Math.PI) ** .6, y = k * .0150 - .03; for (let m = 0; m < 5; m++) { const t = m / 5 * 6.283 + k * .7, p = end.clone().addScaledVector(dir, y).add(new THREE.Vector3(Math.cos(t) * w, 0, Math.sin(t) * w)); q.setFromEuler(e.set(Math.sin(t) * -.5, 0, Math.cos(t) * .55 + a)); at.push(new THREE.Matrix4().compose(p, q, new THREE.Vector3(.0068, .0112, .0068))); tint.push(new THREE.Color().setHSL(0, 0, .78 + r() * .22)); } }
    }
    const buds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), bud, at.length); at.forEach((m, i) => { buds.setMatrixAt(i, m); buds.setColorAt(i, tint[i]); }); g.add(buds);
    const twine = new THREE.MeshMatcapMaterial({ matcap: orb('#f0cf96', '#c4935a', '#7a4f2a') }), tie = (y: number) => { const t = new THREE.Mesh(new THREE.TorusGeometry(.019, .0042, 7, 22).rotateX(Math.PI / 2), twine); t.position.y = y; t.scale.z = .8; g.add(t); }; [.038, .046, .054].forEach(tie);
    for (const s of [-1, 1]) { g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, .046, .018], [s * .030, .068, .026], [s * .052, .052, .022], [s * .032, .036, .024], [0, .044, .020]].map(([x, y, z]) => new THREE.Vector3(x, y, z))), 22, .0034, 6), twine)); g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, .044, .020), new THREE.Vector3(s * .022, .020, .030), new THREE.Vector3(s * .028, -.026, .022)), 10, .0032, 6), twine)); }
    const nail = new THREE.Mesh(new THREE.SphereGeometry(.009, 12, 8), this.gold); nail.position.set(0, .075, .012); g.add(nail);
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(.30, .46), new THREE.MeshBasicMaterial({ map: radial('rgba(110,56,24,.55)', 'rgba(110,56,24,0)'), transparent: true, depthWrite: false })); shade.position.set(-.045, -.13, -.045); g.add(shade);
    g.position.set(1.90, 2.17, WALL_Z + .05); g.scale.setScalar(1.22); this.back.group.add(g);
  }

  /** Clears whatever stands between the camera and Tessa. */
  see(dt: number, camera: THREE.Vector3, toward: THREE.Vector3, above: boolean, roofGone: boolean, calm: boolean, held: number | null, tall: number, low: number) {
    const k = this.room, v: View = { x: camera.x / k, y: camera.y / k, z: camera.z / k, above, roofGone };
    for (const s of this.sections) s.update(dt, v, calm);
    const shelf = this.back.shown; for (const s of this.slots) s.anchor.visible = s.filled && (shelf || s.index === held); this.ring.visible = shelf && this.selected; this.cauldron.group.visible = shelf;
    this.outside.see(dt, toward, calm); this.oddments.update(dt, tall / k, low, calm);
    this.rubble.clearView(new THREE.Vector3(v.x, v.y, v.z), new THREE.Vector3(0, tall / k * .55, 0), tall / k, dt, calm);
    this.outside.front.visible = v.z < APRON_Z + .6 && !this.outside.speck;
  }
  /** Pushes the horizon back so that however tall she grows, there is ground and sky around her. */
  widen(size: number) { this.outside.widen(size); this.inside.visible = !this.outside.speck; }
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
      this.broken[part] = damage[part]; for (const f of this.flaps) if (f.kind === part) f.pivot.visible = !damage[part]; for (const m of this.stubs[part]) m.visible = damage[part]; if (part === 'roof') for (const m of this.sound) m.visible = !damage.roof;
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
    roomGlobals.uStill.value.x = Math.max(0, 1 - Math.max(...this.racks.map((r) => r.x)) / .06);
    if (this.selected) this.place();
    // The door swings open when the building gives way and shuts again once it is repaired.
    const a = this.ajar, open = damage.roof ? 1.25 : damage.ceiling ? .75 : 0; if (calm) { a.now = open; a.speed = 0; } else { a.speed += ((open - a.now) * 26 - a.speed * 3.4) * h; a.now += a.speed * h; if (a.now < 0) { a.now = 0; if (a.speed < -.4) this.onKnock('door', Math.min(1, -a.speed / 3)); a.speed *= -.28; } a.now = Math.min(a.now, 1.7); if (open === 0 && a.now < .002 && Math.abs(a.speed) < .02) a.now = a.speed = 0; } this.leaf.rotation.y = -a.now; this.beyond.visible = a.now > 0;
  }
  private broken: Record<Part, boolean> = { beam: false, ceiling: false, roof: false };
  private shatter(part: Part, calm: boolean) {
    const r = rng(100 + this.spawned++), force = calm ? .35 : 1, V3 = THREE.Vector3, zc = (FRONT_Z + WALL_Z) / 2, d = FRONT_Z - WALL_Z;
    // Pieces fly up and away from the hole, harder near the middle where she came through.
    const toss = (p: THREE.Vector3, up: number) => { const near = 1 / (1 + Math.hypot(p.x, p.z) * .7), a = Math.atan2(p.z, p.x) + (r() - .5) * .8; return { v: new V3(Math.cos(a) * (1.2 + r() * 1.8), up * (.5 + near + r() * .4), Math.sin(a) * (.9 + r() * 1.3)).multiplyScalar(force), w: new V3(r() - .5, (r() - .5) * .6, r() - .5).multiplyScalar(6 * force) }; };
    const piece = (o: THREE.Object3D, size: THREE.Vector3, at: THREE.Vector3, roll: number, up: number) => { const g = new THREE.Group(); g.add(o); o.traverse((m) => { if ((m as THREE.Mesh).isMesh && !(m as unknown as { isLineSegments2?: boolean }).isLineSegments2) m.castShadow = true; }); g.position.copy(at); g.rotation.z = roll; this.rubble.add(part, g, size, toss(at, up)); };
    const board = (w: number, h: number, l: number, tone: string, grain: 'x' | 'z', a = true, b = true) => (grain === 'x' ? plank(new Carpenter(), r, [0, 0, 0], w, l, h, tone, 'x', a, b) : plank(new Carpenter(), r, [0, 0, 0], l, w, h, tone, 'z', a, b)).build(this.loose, this.ink);
    if (part === 'beam') { let x = -3.1; for (const w of [1.35, 1.05, .75, .95, 1.1, 1.0]) { piece(board(w + .10, .22, .22, TONE.beam, 'x'), new V3(w, .22, .22), new V3(x + w / 2, LANDMARKS.beam + .11, 0), 0, 2.2); x += w; } }
    if (part === 'ceiling') for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
      const w = OPEN_X / 5 - .01, cuts = [0, .28 + r() * .12, .60 + r() * .12, 1]; for (let k = 0; k < 3; k++) { const l = (cuts[k + 1] - cuts[k]) * d; piece(board(w, .05, l + .10, i % 2 ? '#a5683f' : '#9a5f38', 'z', k < 2, k > 0), new V3(w, .08, l), new V3(s * OPEN_X * (1 - (i + .5) / 5), LANDMARKS.ceiling + .04, WALL_Z + (cuts[k] + cuts[k + 1]) / 2 * d), 0, 2.6); }
    }
    if (part === 'roof') for (const s of [-1, 1]) for (let i = 0; i < 2; i++) for (let k = 0; k < 4; k++) {
      const slope = (LANDMARKS.peak - LANDMARKS.ceiling) / HALF_W, ang = Math.atan(slope), w = OPEN_X / 2 / Math.cos(ang) - .02, l = (d + .7) / 4 - .02, x = s * OPEN_X * (i + .5) / 2; piece(this.panel(r, w, l, s as 1 | -1, ALL), new V3(w, .16, l), new V3(x, LANDMARKS.peak + .20 - Math.abs(x) * slope, zc - (d + .7) / 2 + (k + .5) * (l + .02)), -s * ang, 3.4);
    }
    const y = part === 'beam' ? LANDMARKS.beam : part === 'ceiling' ? LANDMARKS.ceiling : LANDMARKS.peak - .6;
    for (let i = 0; i < (calm ? 4 : 12); i++) { const a = r() * 6.28, w = .10 + r() * .30, h = .03 + r() * .02, l = .04 + r() * .05; piece(new THREE.Mesh(new THREE.BoxGeometry(w, h, l), this.splinter), new V3(w, h, l), new V3(Math.cos(a) * (.5 + r()), y + r() * .2, Math.sin(a) * (.5 + r())), r() * 3, 3.6); }
  }
  private splinter = new THREE.MeshBasicMaterial({ color: '#b9783f' });
  restore() { this.rubble.clear(); }

  private selected = false;
  select(index: number | null) { this.selected = this.ring.visible = index !== null; this.at = index ?? this.at; if (index !== null) this.place(); }
  private at = 0;
  private place() { this.ring.position.copy(this.slots[this.at].anchor.position); this.ring.position.y += .150; }
}
