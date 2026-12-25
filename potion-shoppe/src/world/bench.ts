import * as THREE from 'three';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { outlineMaterial, toonMaterial } from '../character/toon';
import { rng } from '../sim/simulation';
import { radial } from './paint';
import { Carpenter, type Block } from './timber';

const WOOD = '#7b462b', DARK = '#6b3825', RAIL = '#87492c', PAGE = '#ecd9b0', CLOTH = ['#7d2f3a', '#2f4a78', '#3f6a4a', '#8a6a2c', '#5a3a6e', '#a4553a', '#37616b', '#6d3350'];

/** Round things: turned, thrown or grown. All of them share two draw calls. */
class Potter {
  private geos: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, color: string, m = new THREE.Matrix4()) {
    g = g.toNonIndexed().applyMatrix4(m); g.deleteAttribute('uv'); const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.geos.push(g); return this;
  }
  /** A profile of radius and height, turned about its middle. */
  turn(profile: number[][], color: string, x: number, y: number, z: number, smooth = true, k = 1) {
    const pts = profile.map(([r, h]) => new THREE.Vector2(r * k, h * k)); return this.add(new THREE.LatheGeometry(smooth ? new THREE.SplineCurve(pts).getPoints(18).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)) : pts, 28), color, new THREE.Matrix4().makeTranslation(x, y, z));
  }
  rod(a: number[], b: number[], r: number, color: string, sides = 10) { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p); return this.add(new THREE.CylinderGeometry(r, r, d.length(), sides), color, new THREE.Matrix4().compose(p.add(q).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))); }
  leaf(x: number, y: number, z: number, out: number, tilt: number, size: number, color: string) { return this.add(new THREE.SphereGeometry(1, 10, 7).translate(0, 1, 0), color, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, out, 0, 'YXZ')), new THREE.Vector3(size * .42, size, size * .12))); }
  build() {
    const g = mergeGeometries(this.geos), out = new THREE.Group(), body = new THREE.Mesh(g, toonMaterial({ color: '#ffffff', vertexColors: true, shade: [.66, .56, .60] }));
    out.add(body, new THREE.Mesh(g, outlineMaterial('#2a130c', .8))); return out;
  }
}

/** What stands along the shop front, seen when you look past her from behind. Built facing +z with the wall at z = 0. */
export function bench(wood: THREE.Material, ink: LineMaterial, windowX: number, halfWidth: number, shell: Block[]) {
  const c = new Carpenter(true), books = new Carpenter(), p = new Potter(), r = rng(23), g = new THREE.Group(), pick = () => CLOTH[Math.floor(r() * CLOTH.length)];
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
  const pot = (x: number, y: number, z: number, k: number) => p.turn([[0, 0], [.060, 0], [.078, .105], [.090, .107], [.090, .135], [.078, .136], [.072, .118], [0, .115]], '#b5603c', x, y, z, false, k);
  const bush = (x: number, y: number, z: number, k: number, n: number) => { pot(x, y, z, k); for (let i = 0; i < n; i++) { const a = i * 2.4, t = .22 + (i % 5) * .19; p.leaf(x + Math.cos(a) * .015, y + .121 * k, z + Math.sin(a) * .01, a, t, (.074 + (i % 4) * .013) * k, i % 3 ? '#5f8f3e' : '#86b356'); } };
  bush(1.29, on, sz, .8, 13);
  for (const [i, x] of [-.92, -.62, .52, .86].entries()) { const y = sy - .035, z = .165, sage = i % 2 ? '#7f9a6a' : '#6f8f3f'; for (let k = 0; k < 7; k++) { const a = (k - 3) * .13; p.rod([x - a * .02, y, z], [x + Math.sin(a) * .262, y - .258, z + ((k * 3) % 5 - 2) * .010], .0032, '#7c7a3c', 5); for (let m = 0; m < 5; m++) p.leaf(x + Math.sin(a) * (.12 + m * .034), y - .115 - m * .034, z + ((k * 3) % 5 - 2) * .010, m * 1.7 + k, 2.6, .030 - m * .002, (m + k) % 3 ? sage : '#94ad62'); } p.turn([[.016, -.045], [.019, -.040], [.019, -.030], [.016, -.025]], '#c4935a', x, y, z, false); }

  // Corner on the right: a tall case of books.
  { const w = halfWidth - windowX - 1.12, x = halfWidth - .05 - w / 2, d = .34, H = 2.16, z = .01 + d / 2, ys = [.14, .56, .97, 1.37, 1.75]; for (const s of [-1, 1]) c.board(x + s * (w / 2 - .03), H / 2, z, .06, H, d, WOOD, 'y'); c.board(x, H / 2, .02, w - .1, H - .06, .02, DARK, 'y'); c.board(x, H + .01, z + .01, w + .06, .06, d + .05, RAIL); c.board(x, .05, z + .004, w, .10, d, RAIL);
    ys.forEach((y, i) => { c.board(x, y - .02, z, w - .12, .035, d - .02, RAIL); const a = x - w / 2 + .075, b = x + w / 2 - .075, up = (ys[i + 1] ?? H - .02) - y - .06; if (i === 1) { row(a, a + (b - a) * .55, y, z, up); jar(b - .25, y, z + .02, 1.1, '#5d7f8a', '#a4703c'); jar(b - .08, y, z + .02, 1.0, '#b08a3a', '#8a5a30'); } else if (i === 3) { pile(a + .14, y, z, 3, .1); row(a + .34, b, y, z, up); } else row(a, i === 4 ? b - .16 : b, y, z, up); });
    under(x, z + .05, w * 1.35, d * 2.4); }

  // Corner on the left: a barrel, a crate and the broom.
  { const x = -halfWidth + .50, z = .42, body = [[.215, 0], [.262, .16], [.285, .36], [.262, .56], [.215, .72]], at = new THREE.SplineCurve(body.map(([a, b]) => new THREE.Vector2(a, b))).getPoints(12); p.turn(body, '#8f5a34', x, .01, z); p.turn([[0, .70], [.212, .70], [.216, .725]], '#7a4a2c', x, .01, z, false); for (const y of [.10, .24, .48, .62]) { const q = at.reduce((m, v) => (Math.abs(v.y - y) < Math.abs(m.y - y) ? v : m)); p.add(new THREE.CylinderGeometry(q.x + .006, q.x + .006, .036, 32, 1, true), '#4b4450', new THREE.Matrix4().makeTranslation(x, .01 + y, z)); }
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; c.stroke(at.map((q) => new THREE.Vector3(x + Math.cos(a) * (q.x + .001), .01 + q.y, z + Math.sin(a) * (q.x + .001)))); } under(x, z, .95, .85);
    const X = x + .72, s = .44; c.board(X, .035, .30, s, .03, s - .06, DARK); for (const q of [-1, 1]) for (let i = 0; i < 3; i++) { c.board(X, .09 + i * .125, .30 + q * (s / 2 - .02), s, .105, .022, WOOD, 'x'); c.board(X + q * (s / 2 - .012), .09 + i * .125, .30, .022, .105, s - .07, DARK, 'z'); } for (const q of [-1, 1]) for (const t of [-1, 1]) c.board(X + q * (s / 2 - .035), .21, .30 + t * (s / 2 - .042), .035, .40, .035, RAIL, 'y');
    for (let i = 0; i < 9; i++) p.add(new THREE.SphereGeometry(.062, 14, 10).scale(1, .92, 1), ['#b93a30', '#c9583a', '#c9a13a'][i % 3], new THREE.Matrix4().makeTranslation(X + ((i % 3) - 1) * .118, .345 + (i % 2) * .014, .30 + (Math.floor(i / 3) - 1) * .108)); under(X, .32, .75, .70);
    const bx = X + .46; p.rod([bx, .34, .16], [bx - .07, 1.36, .035], .014, '#a4703c'); p.add(new THREE.CylinderGeometry(.030, .105, .34, 18), '#c99a4e', new THREE.Matrix4().makeRotationZ(.06).setPosition(bx + .008, .185, .175)); for (const y of [.27, .30]) p.add(new THREE.TorusGeometry(.050 - (y - .27) * .4, .006, 6, 20).rotateX(Math.PI / 2), '#7d2f3a', new THREE.Matrix4().makeTranslation(bx + .004, y, .172)); }

  // A pot on each window sill.
  bush(windowX + .42, 1.005, .07, .95, 15); bush(-windowX - .40, 1.005, .07, .85, 14);

  g.add(c.build(wood, ink, shell), books.build(wood, ink, [...shell, ...c.blocks], true), p.build()); return { group: g, blocks: c.blocks };
}
