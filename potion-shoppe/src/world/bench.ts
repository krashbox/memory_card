import * as THREE from 'three';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { outlineMaterial, toonMaterial } from '../character/toon';
import { rng } from '../sim/simulation';
import { radial } from './paint';
import { Carpenter, type Block } from './timber';

const WOOD = '#7b462b', DARK = '#6b3825', RAIL = '#87492c', PAGE = '#ecd9b0', CLOTH = ['#7d2f3a', '#2f4a78', '#3f6a4a', '#8a6a2c', '#5a3a6e', '#a4553a', '#37616b', '#6d3350'];

/** Round things: turned, thrown or grown. All of them share two draw calls. */
export class Potter {
  private geos: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, color: string, m = new THREE.Matrix4()) {
    g = (g.index ? g.toNonIndexed() : g).applyMatrix4(m); g.deleteAttribute('uv'); const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.geos.push(g); return this;
  }
  /** A profile of radius and height, turned about its middle. */
  turn(profile: number[][], color: string, x: number, y: number, z: number, smooth = true, k = 1) {
    const pts = profile.map(([r, h]) => new THREE.Vector2(r * k, h * k)); return this.add(new THREE.LatheGeometry(smooth ? new THREE.SplineCurve(pts).getPoints(18).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)) : pts, 28), color, new THREE.Matrix4().makeTranslation(x, y, z));
  }
  rod(a: number[], b: number[], r: number, color: string, sides = 10) { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p); return this.add(new THREE.CylinderGeometry(r, r, d.length(), sides), color, new THREE.Matrix4().compose(p.add(q).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))); }
  leaf(x: number, y: number, z: number, out: number, tilt: number, size: number, color: string) { return this.add(new THREE.SphereGeometry(1, 10, 7).translate(0, 1, 0), color, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, out, 0, 'YXZ')), new THREE.Vector3(size * .42, size, size * .12))); }
  pot(x: number, y: number, z: number, k: number, color = '#b5603c') { return this.turn([[0, 0], [.060, 0], [.078, .105], [.090, .107], [.090, .135], [.078, .136], [.072, .118], [0, .115]], color, x, y, z, false, k); }
  build() {
    const g = mergeGeometries(this.geos), out = new THREE.Group(), body = new THREE.Mesh(g, toonMaterial({ color: '#ffffff', vertexColors: true, shade: [.66, .56, .60] }));
    out.add(body, new THREE.Mesh(g, outlineMaterial('#2a130c', .8))); return out;
  }
}

/** What stands along the shop front, seen when you look past her from behind. Built facing +z with the wall at z = 0. */
export function bench(wood: THREE.Material, ink: LineMaterial, windowX: number, halfWidth: number, shell: Block[]) {
  const r = rng(23), all: Block[] = [], done: THREE.Group[] = []; let c = new Carpenter(true), books = new Carpenter(), p = new Potter(), g = new THREE.Group();
  /** Finishes one group of furniture and starts the next. Each can be taken away by itself. */
  const finish = () => { all.push(...c.blocks); g.add(c.build(wood, ink, shell), p.build()); if (books.blocks.length) g.add(books.build(wood, ink, [...shell, ...c.blocks], true)); done.push(g); c = new Carpenter(true); books = new Carpenter(); p = new Potter(); g = new THREE.Group(); };
  const pick = () => CLOTH[Math.floor(r() * CLOTH.length)];
  const shade = radial('rgba(60,20,8,.62)', 'rgba(60,20,8,0)'), under = (x: number, z: number, w: number, d: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false })); m.position.set(x, .007, z); m.renderOrder = 1; g.add(m); };
  /** A row of books standing between two points, the last one leaning. */
  const row = (x0: number, x1: number, y: number, z: number, room: number) => {
    let x = x0; while (true) { const w = .026 + r() * .030, h = Math.min(room, .19 + r() * .10), d = .15 + r() * .03; if (x + w > x1) break; if (r() < .07) { x += .05; continue; }
      const col = pick(); books.board(x + w / 2, y + h / 2, z, w - .003, h, d, col, 'y'); if (r() < .6) for (const q of [.16, .80]) books.add(new THREE.BoxGeometry(w - .002, .010, .004), '#d9a94a', new THREE.Matrix4().makeTranslation(x + w / 2, y + h * q, z + d / 2 + .002), 'x', false, undefined, false); x += w; }
    c.blocks.push({ a: new THREE.Vector3(x0, y, z - .08), b: new THREE.Vector3(x, y + .22, z + .07) });
  };
  const pile = (x: number, y: number, z: number, n: number, turn = 0) => { for (let i = 0; i < n; i++) { const h = .034 + r() * .022, w = .25 - i * .012, m = new THREE.Matrix4().makeRotationY(turn + (r() - .5) * .5).setPosition(x, y + h / 2, z); c.add(new THREE.BoxGeometry(w, h, .18), pick(), m, 'x', true, undefined, i < 1); c.add(new THREE.BoxGeometry(w - .014, h - .014, .184), PAGE, m, 'x', false, undefined, false); y += h; } return y; };

  // The bench: a thick top on two chests of small drawers, with a low shelf between them.
  const W = 3.2, D = .56, top = .86, zc = .02 + D / 2;
  c.board(0, top - .03, zc + .01, W + .10, .06, D + .06, RAIL); c.board(0, .16, zc - .02, W - 1.5, .04, D - .10, WOOD);
  for (const s of [-1, 1]) { const x = s * (W / 2 - .39); c.board(x, (top - .06 + .09) / 2 + .0, zc - .012, .78, top - .15, D - .03, DARK); c.board(x, .045, zc, .82, .09, D, RAIL);
    for (let i = 0; i < 3; i++) for (const t of [-1, 1]) { const dx = x + t * .185, dy = .205 + i * .225; c.board(dx, dy, zc + D / 2 - .012, .345, .195, .03, WOOD, 'x'); p.add(new THREE.SphereGeometry(.018, 14, 10), '#dca03a', new THREE.Matrix4().makeTranslation(dx, dy, zc + D / 2 + .018)); } }
  under(0, zc + .06, W * 1.18, D * 2.1);
  // On the low shelf: a basket of roots, a pile of books, a stoneware jar.
  p.turn([[.0, 0], [.13, .0], [.165, .10], [.175, .19], [.160, .195], [.15, .15], [0, .14]], '#b98a4e', -.42, .18, zc); for (let i = 0; i < 7; i++) p.add(new THREE.SphereGeometry(.042, 10, 8).scale(1.3, .8, .8), i % 2 ? '#a8643a' : '#c98a52', new THREE.Matrix4().makeRotationY(i * 1.3).setPosition(-.42 + Math.cos(i * 2.2) * .075, .365 + (i % 3) * .012, zc + Math.sin(i * 2.2) * .075));
  pile(.02, .18, zc, 4, .2); p.turn([[0, 0], [.10, 0], [.135, .10], [.125, .22], [.075, .28], [.085, .31], [0, .31]], '#7f8ba0', .45, .18, zc);

  // On top, left to right: books and a candle, an open book, mortar and pestle, scales, jars.
  { const y = pile(-1.32, top, zc - .03, 3, .15); p.turn([[0, 0], [.055, .0], [.060, .012], [.02, .02], [.018, .05], [.034, .06], [0, .06]], '#dca03a', -1.32, y, zc - .03); p.turn([[0, .055], [.019, .055], [.019, .17], [.012, .178], [0, .175]], '#f4e6c4', -1.32, y, zc - .03, false); p.rod([-1.32, y + .17, zc - .03], [-1.318, y + .192, zc - .03], .0022, '#3a2a20', 5); }
  for (const s of [-1, 1]) { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(.10, 0, s * -.09)).setPosition(-.80 + s * .118, top + .030, zc + .05); c.add(new THREE.BoxGeometry(.236, .030, .30), PAGE, m, 'z', true, undefined, false); c.add(new THREE.BoxGeometry(.250, .010, .32), '#7d2f3a', m.clone().multiply(new THREE.Matrix4().makeTranslation(0, -.019, 0)), 'x', true, undefined, false); for (let i = 0; i < 7; i++) c.add(new THREE.BoxGeometry(.17 - (i % 3) * .03, .001, .006), '#8a6b48', m.clone().multiply(new THREE.Matrix4().makeTranslation(0, .0165, -.11 + i * .034)), 'x', false, undefined, false); }
  p.turn([[0, 0], [.062, 0], [.058, .018], [.074, .05], [.098, .115], [.088, .118], [.055, .06], [0, .05]], '#c9c2bd', .52, top, zc + .02); p.rod([.50, top + .075, zc + .02], [.60, top + .215, zc - .02], .012, '#d8d2cc'); p.add(new THREE.SphereGeometry(.020, 12, 9), '#d8d2cc', new THREE.Matrix4().makeTranslation(.602, top + .218, zc - .021));
  { const x = 1.0, z = zc, gold = '#dca03a', tip = .022; p.turn([[0, 0], [.085, 0], [.080, .016], [.022, .030], [.011, .06], [.010, .30], [.018, .315], [0, .335]], gold, x, top, z); p.rod([x - .17, top + .30 + tip, z], [x + .17, top + .30 - tip, z], .007, gold);
    for (const s of [-1, 1]) { const y = top + .30 - s * tip, px = x + s * .165; for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5; p.rod([px, y, z], [px + Math.cos(a) * .062, y - .155, z + Math.sin(a) * .062], .0022, '#a9782c', 5); } p.turn([[0, -.176], [.045, -.170], [.068, -.152], [.062, -.152], [0, -.166]], gold, px, y, z); } }
  const jar = (x: number, y: number, z: number, k: number, color: string, lid: string) => { p.turn([[0, 0], [.056, 0], [.068, .025], [.068, .125], [.050, .152], [.048, .165], [0, .165]], color, x, y, z, true, k); p.turn([[0, .16], [.056, .16], [.058, .185], [.05, .196], [0, .198]], lid, x, y, z, false, k); p.turn([[.0695, .055], [.0700, .056], [.0700, .100], [.0695, .101]], PAGE, x, y, z, false, k); };
  jar(1.36, top, zc - .08, 1.15, '#4f7f78', '#a4703c'); jar(1.51, top, zc + .05, .9, '#a4553a', '#a4703c');

  // The shelf over it, on three brackets, with bunches drying underneath.
  const sy = 1.66, sw = 2.9, sz = .145; c.board(0, sy, sz, sw, .045, .27, RAIL);
  for (const x of [-1.2, 0, 1.2]) { c.board(x, sy - .13, .03, .05, .22, .04, WOOD, 'y'); c.add(new THREE.BoxGeometry(.036, .036, .26), WOOD, new THREE.Matrix4().makeRotationX(-.78).setPosition(x, sy - .115, .125), 'z'); }
  const on = sy + .023; row(-1.40, -.72, on, sz, .30); jar(-.58, on, sz, 1.1, '#6a4a86', '#a4703c'); jar(-.40, on, sz, .92, '#c9a24a', '#8a5a30'); jar(-.23, on, sz, 1.2, '#4b6b9a', '#a4703c'); jar(.24, on, sz, 1.05, '#7f9a56', '#8a5a30'); jar(.42, on, sz, 1.22, '#a85a56', '#a4703c'); pile(.72, on, sz, 3, .1); row(.94, 1.12, on, sz, .28);
  const bush = (x: number, y: number, z: number, k: number, n: number) => { p.pot(x, y, z, k); for (let i = 0; i < n; i++) { const a = i * 2.4, t = .22 + (i % 5) * .19; p.leaf(x + Math.cos(a) * .015, y + .121 * k, z + Math.sin(a) * .01, a, t, (.074 + (i % 4) * .013) * k, i % 3 ? '#5f8f3e' : '#86b356'); } };
  bush(1.29, on, sz, .8, 13);
  for (const [i, x] of [-.92, -.62, .52, .86].entries()) { const y = sy - .035, z = .165, sage = i % 2 ? '#7f9a6a' : '#6f8f3f'; for (let k = 0; k < 7; k++) { const a = (k - 3) * .13; p.rod([x - a * .02, y, z], [x + Math.sin(a) * .262, y - .258, z + ((k * 3) % 5 - 2) * .010], .0032, '#7c7a3c', 5); for (let m = 0; m < 5; m++) p.leaf(x + Math.sin(a) * (.12 + m * .034), y - .115 - m * .034, z + ((k * 3) % 5 - 2) * .010, m * 1.7 + k, 2.6, .030 - m * .002, (m + k) % 3 ? sage : '#94ad62'); } p.turn([[.016, -.045], [.019, -.040], [.019, -.030], [.016, -.025]], '#c4935a', x, y, z, false); }

  // A pot on each window sill.
  bush(windowX + .42, 1.005, .07, .95, 15); bush(-windowX - .40, 1.005, .07, .85, 14);

  finish();

  // Corner on the right: a tall case of books.
  { const w = halfWidth - windowX - 1.12, x = halfWidth - .05 - w / 2, d = .34, H = 2.16, z = .01 + d / 2, ys = [.14, .56, .97, 1.37, 1.75]; for (const s of [-1, 1]) c.board(x + s * (w / 2 - .03), H / 2, z, .06, H, d, WOOD, 'y'); c.board(x, H / 2, .02, w - .1, H - .06, .02, DARK, 'y'); c.board(x, H + .01, z + .01, w + .06, .06, d + .05, RAIL); c.board(x, .05, z + .004, w, .10, d, RAIL);
    ys.forEach((y, i) => { c.board(x, y - .02, z, w - .12, .035, d - .02, RAIL); const a = x - w / 2 + .075, b = x + w / 2 - .075, up = (ys[i + 1] ?? H - .02) - y - .06; if (i === 1) { row(a, a + (b - a) * .55, y, z, up); jar(b - .25, y, z + .02, 1.1, '#5d7f8a', '#a4703c'); jar(b - .08, y, z + .02, 1.0, '#b08a3a', '#8a5a30'); } else if (i === 3) { pile(a + .14, y, z, 3, .1); row(a + .34, b, y, z, up); } else row(a, i === 4 ? b - .16 : b, y, z, up); });
    under(x, z + .05, w * 1.35, d * 2.4); }

  finish();

  // Corner on the left: a barrel, a crate and the broom.
  { const x = -halfWidth + .50, z = .42, body = [[.215, 0], [.262, .16], [.285, .36], [.262, .56], [.215, .72]], at = new THREE.SplineCurve(body.map(([a, b]) => new THREE.Vector2(a, b))).getPoints(12); p.turn(body, '#8f5a34', x, .01, z); p.turn([[0, .70], [.212, .70], [.216, .725]], '#7a4a2c', x, .01, z, false); for (const y of [.10, .24, .48, .62]) { const q = at.reduce((m, v) => (Math.abs(v.y - y) < Math.abs(m.y - y) ? v : m)); p.add(new THREE.CylinderGeometry(q.x + .006, q.x + .006, .036, 32, 1, true), '#4b4450', new THREE.Matrix4().makeTranslation(x, .01 + y, z)); }
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; c.stroke(at.map((q) => new THREE.Vector3(x + Math.cos(a) * (q.x + .001), .01 + q.y, z + Math.sin(a) * (q.x + .001)))); } under(x, z, .95, .85);
    const X = x + .72, s = .44; c.board(X, .035, .30, s, .03, s - .06, DARK); for (const q of [-1, 1]) for (let i = 0; i < 3; i++) { c.board(X, .09 + i * .125, .30 + q * (s / 2 - .02), s, .105, .022, WOOD, 'x'); c.board(X + q * (s / 2 - .012), .09 + i * .125, .30, .022, .105, s - .07, DARK, 'z'); } for (const q of [-1, 1]) for (const t of [-1, 1]) c.board(X + q * (s / 2 - .035), .21, .30 + t * (s / 2 - .042), .035, .40, .035, RAIL, 'y');
    for (let i = 0; i < 9; i++) p.add(new THREE.SphereGeometry(.062, 14, 10).scale(1, .92, 1), ['#b93a30', '#c9583a', '#c9a13a'][i % 3], new THREE.Matrix4().makeTranslation(X + ((i % 3) - 1) * .118, .345 + (i % 2) * .014, .30 + (Math.floor(i / 3) - 1) * .108)); under(X, .32, .75, .70);
    const bx = X + .46; p.rod([bx, .34, .16], [bx - .07, 1.36, .035], .014, '#a4703c'); p.add(new THREE.CylinderGeometry(.030, .105, .34, 18), '#c99a4e', new THREE.Matrix4().makeRotationZ(.06).setPosition(bx + .008, .185, .175)); for (const y of [.27, .30]) p.add(new THREE.TorusGeometry(.050 - (y - .27) * .4, .006, 6, 20).rotateX(Math.PI / 2), '#7d2f3a', new THREE.Matrix4().makeTranslation(bx + .004, y, .172)); }
  finish();
  return { group: done[0], corners: [done[1], done[2]], blocks: all };
}

/** Along the long side wall: a settle with cushions under the moon chart, and a tall clock. Built facing +z with the wall at z = 0. */
export function nook(wood: THREE.Material, ink: LineMaterial, seatX: number, clockX: number, shell: Block[]) {
  const c = new Carpenter(true), p = new Potter(), g = new THREE.Group();
  const shade = radial('rgba(60,20,8,.62)', 'rgba(60,20,8,0)'), under = (x: number, z: number, w: number, d: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false })); m.position.set(x, .004, z); g.add(m); };
  const soft = (w: number, h: number, d: number, color: string, at: number[], turn: number[] = [0, 0, 0], puff = .42, draw = .055) => {
    // Two puffed sheets sewn together: full in the middle, thin at the seam, the sides drawn in between the corners.
    const sheet = (k: number) => { const q = new THREE.PlaneGeometry(2, 2, 16, 16).rotateX(-k * Math.PI / 2), a = q.attributes.position; for (let i = 0; i < a.count; i++) { const u = a.getX(i), v = a.getZ(i), U = 1 - u * u, V = 1 - v * v; a.setXYZ(i, u * w / 2 * (1 - draw * V), k * h / 2 * (.10 + .90 * (U * V) ** puff), v * d / 2 * (1 - draw * U)); } q.computeVertexNormals(); return q; };
    const b = mergeGeometries([sheet(1), sheet(-1)]); p.add(b, color, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(turn[0], turn[1], turn[2], 'YXZ')).setPosition(at[0], at[1], at[2])); };

  { // The settle: a chest seat with two lids, a panelled back and turned-up arms.
    const x = seatX, W = 1.62, D = .50, z = .03 + D / 2; c.board(x, .045, z, W, .09, D, RAIL).board(x, .235, z - .012, W - .06, .30, D - .05, DARK).board(x, .405, z + .012, W + .02, .045, D + .03, RAIL);
    for (let i = 0; i < 3; i++) c.board(x + (i - 1) * .505, .240, z + D / 2 - .034, .45, .215, .03, WOOD, 'x');
    c.board(x, .70, .045, W - .08, .56, .03, DARK, 'y'); for (let i = 0; i < 5; i++) c.board(x + (i - 2) * .305, .70, .066, .255, .47, .024, WOOD, 'y'); c.board(x, 1.00, .062, W + .03, .075, .085, RAIL);
    for (const s of [-1, 1]) { const ax = x + s * (W / 2 - .02); c.board(ax, .55, .052, .065, .95, .07, RAIL, 'y').board(ax, .54, z + D / 2 - .035, .065, .29, .065, RAIL, 'y').board(ax, .705, z + .004, .085, .045, D - .01, RAIL, 'z').board(ax, .52, z - .02, .025, .19, D - .16, DARK, 'z'); }
    soft(W - .14, .095, D - .085, '#8c3440', [x, .468, z + .012], [0, 0, 0], .16, .008); soft(.42, .17, .38, '#2f4a78', [x - .50, .665, .185], [1.24, .10, .05]); soft(.38, .16, .35, '#c08a35', [x + .50, .650, .195], [1.18, -.16, -.07]);
    under(x, z + .06, W * 1.2, D * 2.2); }

  { // The clock: a long case with a door, a square hood and a round face.
    const x = clockX, z = .19; c.board(x, .06, z, .50, .12, .34, RAIL).board(x, .27, z - .005, .44, .32, .30, DARK, 'y').board(x, .445, z, .47, .04, .325, RAIL).board(x, .95, z - .015, .335, .98, .245, WOOD, 'y').board(x, .95, z + .112, .235, .84, .022, DARK, 'y').board(x, .95, z + .126, .165, .75, .014, WOOD, 'y');
    c.board(x, 1.455, z, .46, .045, .32, RAIL).board(x, 1.71, z - .01, .41, .47, .275, DARK, 'y').board(x, 1.965, z, .50, .055, .345, RAIL).board(x, 2.025, z - .005, .36, .07, .27, WOOD);
    const gold = '#dca03a', front = z + .1285, disc = (r: number, d: number, color: string, at: number, y = 1.71, dx = 0) => p.add(new THREE.CylinderGeometry(r, r, d, 40).rotateX(Math.PI / 2), color, new THREE.Matrix4().makeTranslation(x + dx, y, front + at));
    disc(.172, .020, gold, .008); disc(.152, .012, '#f3e6c6', .016); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, l = i % 3 ? .020 : .034; p.add(new THREE.BoxGeometry(i % 3 ? .007 : .011, l, .004), '#4a2a1c', new THREE.Matrix4().makeRotationZ(-a).setPosition(x + Math.sin(a) * (.138 - l / 2), 1.71 + Math.cos(a) * (.138 - l / 2), front + .023)); }
    for (const [a, l, w, d] of [[-.95, .078, .013, .027], [1.10, .112, .009, .031]]) p.add(new THREE.BoxGeometry(w, l, .004).translate(0, l * .40, 0), '#2a2440', new THREE.Matrix4().makeRotationZ(-a).setPosition(x, 1.71, front + d)); disc(.013, .010, gold, .034); disc(.014, .02, gold, .012, .97, .098);
    for (const s of [-1, 0, 1]) p.turn([[0, 0], [.018, 0], [.012, .014], [.026, .040], [.016, .066], [.005, .080], [0, .092]], gold, x + s * .19, s ? 1.992 : 2.06, z + (s ? .10 : 0));
    under(x, z + .05, .80, .75); }

  g.add(c.build(wood, ink, shell), p.build()); return { group: g, blocks: c.blocks };
}

/** Under the side window: a potting table with seedlings and a watering can, a sack of soil, and a little lemon tree beside it. Built facing +z with the wall at z = 0. */
export function garden(wood: THREE.Material, ink: LineMaterial, tableX: number, treeX: number, shell: Block[]) {
  const c = new Carpenter(true), p = new Potter(), g = new THREE.Group(), SOIL = '#4a2f24', TIN = '#7f8ba0';
  const shade = radial('rgba(60,20,8,.62)', 'rgba(60,20,8,0)'), under = (x: number, z: number, w: number, d: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false })); m.position.set(x, .004, z); g.add(m); };

  { // The table: four legs, a slatted low shelf, a raised edge at the back.
    const x = tableX, W = 1.72, D = .46, top = .76, z = .04 + D / 2; for (const s of [-1, 1]) for (const t of [-1, 1]) c.board(x + s * (W / 2 - .06), (top - .04) / 2, z + t * (D / 2 - .05), .07, top - .04, .07, WOOD, 'y');
    c.board(x, top - .10, z + D / 2 - .035, W - .18, .10, .03, DARK).board(x, top - .02, z, W + .04, .045, D + .03, RAIL).board(x, top + .045, .052, W + .04, .085, .025, WOOD); for (const s of [-1, 1]) c.board(x + s * (W / 2 - .06), .20, z, .04, .05, D - .16, DARK, 'z'); for (let i = 0; i < 4; i++) c.board(x, .236, z + (i - 1.5) * .098, W - .06, .024, .082, i % 2 ? WOOD : RAIL);
    under(x, z + .05, W * 1.18, D * 2.2);
    // A tray of seedlings, a pot being filled, a trowel, and herbs along the back.
    const tx = x - .46, tz = z + .06, tw = .46, td = .26; c.board(tx, top + .012, tz, tw, .02, td, DARK); for (const s of [-1, 1]) { c.board(tx, top + .042, tz + s * (td / 2 - .008), tw, .075, .016, WOOD); c.board(tx + s * (tw / 2 - .008), top + .042, tz, .016, .075, td - .03, WOOD, 'z'); }
    p.add(new THREE.BoxGeometry(tw - .03, .05, td - .03), SOIL, new THREE.Matrix4().makeTranslation(tx, top + .040, tz)); for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { const sx = tx + (i - 2) * .082 + (j % 2) * .012, sz = tz + (j - 1) * .070, h = .024 + ((i * 3 + j * 5) % 4) * .007; p.rod([sx, top + .062, sz], [sx, top + .066 + h, sz], .0028, '#86b356', 5); for (const a of [0, Math.PI]) p.leaf(sx, top + .064 + h, sz, a + i + j, 1.05, .019, (i + j) % 2 ? '#86b356' : '#6f9f45'); }
    const herb = (hx: number, k: number, kind: number) => { const hy = top + .002, hz = z - .10; p.pot(hx, hy, hz, k, kind === 1 ? '#c2714a' : '#b5603c'); const y = hy + .118 * k;
      if (kind === 0) for (let i = 0; i < 16; i++) p.leaf(hx, y, hz, i * 2.4, .20 + (i % 5) * .20, (.080 + (i % 4) * .014) * k, i % 3 ? '#5f8f3e' : '#86b356');
      if (kind === 1) for (let i = 0; i < 12; i++) { const a = i * 2.4, t = .06 + (i % 4) * .07, l = (.17 + (i % 3) * .03) * k, ex = hx + Math.cos(a) * Math.sin(t) * l, ez = hz + Math.sin(a) * Math.sin(t) * l, ey = y + Math.cos(t) * l; p.rod([hx, y, hz], [ex, ey, ez], .0026, '#7f9a6a', 5); for (let m = 0; m < 4; m++) p.add(new THREE.SphereGeometry(.0085 - m * .001, 7, 5), m % 2 ? '#6f58c4' : '#8a74dc', new THREE.Matrix4().makeTranslation(ex, ey - .008 + m * .012, ez)); }
      if (kind === 2) for (let i = 0; i < 9; i++) p.add(new THREE.ConeGeometry(.016 * k, .15 * k, 7).translate(0, .075 * k, 0), i % 2 ? '#5f9a7c' : '#7cb592', new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(i ? .55 : 0, i * .785, 0, 'YXZ')).setPosition(hx, y - .01, hz)); };
    herb(x - .06, 1.0, 1); herb(x + .16, .92, 0); herb(x + .37, 1.02, 2);
    p.pot(x + .22, top + .002, z + .12, .86); p.turn([[0, .098], [.06, .100], [.062, .104], [.03, .118], [0, .124]], SOIL, x + .22, top + .002, z + .12); p.add(new THREE.SphereGeometry(.06, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.5, .34, 1), SOIL, new THREE.Matrix4().makeTranslation(x + .03, top + .002, z + .13));
    p.rod([x - .02, top + .012, z + .17], [x - .13, top + .014, z + .19], .012, '#a4703c'); p.add(new THREE.SphereGeometry(1, 12, 7).scale(.062, .008, .030), TIN, new THREE.Matrix4().makeRotationY(-.18).setPosition(x + .045, top + .018, z + .158));
    // The watering can.
    const wx = x + .62, wz = z + .02, y = top + .002; p.turn([[0, 0], [.092, 0], [.094, .01], [.078, .165], [.080, .172], [.066, .172], [.064, .13], [0, .13]], '#5d7f8a', wx, y, wz, false); p.turn([[.0935, .030], [.0965, .034], [.0925, .044], [.090, .044]], '#dca03a', wx, y, wz, false);
    p.rod([wx + .075, y + .045, wz], [wx + .215, y + .185, wz], .013, '#5d7f8a'); p.add(new THREE.CylinderGeometry(.036, .014, .034, 18), '#dca03a', new THREE.Matrix4().makeRotationZ(-.785).setPosition(wx + .226, y + .196, wz)); p.add(new THREE.TorusGeometry(.062, .0075, 8, 22, Math.PI * 1.15).rotateZ(1.35), '#5d7f8a', new THREE.Matrix4().makeTranslation(wx - .072, y + .105, wz)); p.add(new THREE.TorusGeometry(.062, .0075, 8, 22, Math.PI), '#5d7f8a', new THREE.Matrix4().makeTranslation(wx, y + .165, wz));
    // On the low shelf: spare pots nested on their sides, and a basket.
    const sy = .25; for (let i = 0; i < 4; i++) p.add(new THREE.LatheGeometry([[.055, 0], [.078, .105], [.090, .107], [.090, .135], [.080, .136], [.072, .115], [.05, .01], [0, .008]].map(([a, b]) => new THREE.Vector2(a, b)), 26), i % 2 ? '#c2714a' : '#b5603c', new THREE.Matrix4().makeRotationZ(-Math.PI / 2).setPosition(x - .52 + i * .045, sy + .090, z + .02)); for (let i = 0; i < 3; i++) p.pot(x - .08, sy + i * .046, z - .02, 1.05 - i * .01, i % 2 ? '#b5603c' : '#c2714a');
    p.turn([[0, 0], [.13, 0], [.165, .09], [.172, .17], [.158, .175], [.148, .14], [0, .13]], '#b98a4e', x + .42, sy, z); for (let i = 0; i < 9; i++) p.add(new THREE.SphereGeometry(.036, 10, 8).scale(1, 1.15, 1), ['#d9b26a', '#c99a55', '#e2c284'][i % 3], new THREE.Matrix4().makeTranslation(x + .42 + Math.cos(i * 2.2) * (.03 + i * .009), sy + .175 - i * .003, z + Math.sin(i * 2.2) * (.03 + i * .009))); }

  { // A sack of soil slumped against the table.
    const x = tableX - 1.10, z = .27, q = new THREE.SphereGeometry(1, 30, 20), a = q.attributes.position; for (let i = 0; i < a.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(a, i), f = Math.atan2(v.z, v.x), up = v.y; v.x *= .205 + .012 * Math.sin(f * 7 + up * 2) * (1 - up * up); v.z *= .165 + .010 * Math.sin(f * 5 + 1) * (1 - up * up); const pinch = up > .55 ? 1 - (up - .55) * .55 : 1; a.setXYZ(i, v.x * pinch / Math.max(.45, Math.sqrt(1 - up * up)) * Math.min(1, (1 - Math.abs(up)) * 7), Math.max(0, .23 + up * .235 + (up > .6 ? .012 * Math.sin(f * 6) : 0)), v.z * pinch / Math.max(.45, Math.sqrt(1 - up * up)) * Math.min(1, (1 - Math.abs(up)) * 7)); } q.computeVertexNormals();
    p.add(q, '#c9a878', new THREE.Matrix4().makeRotationZ(-.05).setPosition(x, 0, z)); p.add(new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(.125, .045, .10), SOIL, new THREE.Matrix4().makeTranslation(x + .022, .455, z)); under(x, z, .70, .60); c.blocks.push({ a: new THREE.Vector3(x - .18, 0, z - .14), b: new THREE.Vector3(x + .18, .42, z + .14) }); }

  { // The lemon tree: a glazed pot, a crooked stem, a round head of leaves with fruit among them.
    const x = treeX, z = .36, y0 = .36; p.turn([[0, 0], [.135, 0], [.150, .02], [.205, .20], [.208, .29], [.190, .335], [.212, .345], [.212, .372], [.180, .372], [.172, .335], [0, .33]], '#35608f', x, 0, z); p.turn([[0, .330], [.176, .332]], SOIL, x, 0, z, false); p.turn([[.2085, .200], [.2110, .206], [.2125, .232], [.2100, .238]], '#e8d9b4', x, 0, z, false);
    const stem = [[x, y0 - .03, z], [x + .022, .62, z + .006], [x - .012, .86, z + .012], [x + .006, 1.08, z]]; for (let i = 1; i < 4; i++) p.rod(stem[i - 1], stem[i], .0165 - i * .0016, '#8a5a34', 9);
    // The crown is a few round clumps. Leaves lie over one another like shingles and hang a little; those buried in another clump are left out.
    const clumps = [[0, 1.34, 0, .205], [-.135, 1.24, .05, .150], [.140, 1.265, .03, .155], [.02, 1.22, .125, .140], [.05, 1.49, -.02, .135], [-.075, 1.44, .06, .135], [.02, 1.27, -.12, .150]], r = rng(41), at = new THREE.Vector3(), mid = (k: number[]) => new THREE.Vector3(x + k[0], k[1], z + k[2]);
    for (const k of clumps) { const o = mid(k); p.add(new THREE.SphereGeometry(k[3] * .90, 16, 12), '#33613a', new THREE.Matrix4().makeTranslation(o.x, o.y, o.z)); const n = Math.round(k[3] * k[3] * 3000);
      for (let i = 0; i < n; i++) { const h = 1 - 2 * (i + .5) / n, a = i * 2.39996 + k[0] * 9, w = Math.sqrt(1 - h * h); at.set(Math.cos(a) * w, h, Math.sin(a) * w).multiplyScalar(k[3] * .93).add(o); if (clumps.some((q) => q !== k && at.distanceTo(mid(q)) < q[3] * .92)) continue;
        const lit = h + (at.y - 1.33) * 2.2 + (r() - .5) * .5; p.leaf(at.x, at.y + .018, at.z, Math.PI / 2 - a + (r() - .5) * .7, Math.min(2.75, Math.acos(h) + .85 + r() * .35), .040 + r() * .012, lit > .55 ? '#92bc52' : lit > -.05 ? '#6da246' : '#4b863e'); } }
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + .5; p.rod(stem[3], [x + Math.cos(a) * .12, 1.24, z + Math.sin(a) * .12], .009, '#8a5a34', 7); }
    for (const [k, a, h] of [[1, 1.9, -.25], [2, 1.1, -.10], [3, 1.5, -.30], [5, 1.8, .05], [4, .7, -.05], [2, .1, -.45], [6, -1.4, -.2], [1, 3.0, -.1]]) { const q = clumps[k], w = Math.sqrt(1 - h * h), o = mid(q), R = q[3] + .022, fx = o.x + Math.cos(a) * w * R, fy = o.y + h * R, fz = o.z + Math.sin(a) * w * R; p.add(new THREE.SphereGeometry(.033, 16, 12), '#f2c62f', new THREE.Matrix4().makeScale(1, 1.24, 1).setPosition(fx, fy, fz)); p.add(new THREE.SphereGeometry(.010, 8, 6), '#dba91f', new THREE.Matrix4().makeTranslation(fx, fy - .042, fz)); }
    under(x, z, .95, .85); c.blocks.push({ a: new THREE.Vector3(x - .18, 0, z - .18), b: new THREE.Vector3(x + .18, .36, z + .18) }); }

  g.add(c.build(wood, ink, shell), p.build()); return { group: g, blocks: c.blocks };
}
