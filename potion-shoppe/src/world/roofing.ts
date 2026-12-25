import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { Carpenter, painted } from './timber';

type R = () => number;
/** Which edges of a panel have been torn: toward -x, +x, -z and +z. */
export type Torn = [boolean, boolean, boolean, boolean];
export const WHOLE: Torn = [false, false, false, false], ALL: Torn = [true, true, true, true];
const ROW = .235, WIDE = .285;

/** A plank whose ends have snapped into long splinters, centred on its middle. It runs along `grain`. */
export function plank(c: Carpenter, r: R, at: [number, number, number], len: number, wide: number, thick: number, tone: string, grain: 'x' | 'z', splitA: boolean, splitB: boolean) {
  const s = new THREE.Shape(), deep = Math.min(len * .34, .10 + wide * .9), n = wide < .12 ? 2 : 3 + Math.floor(r() * 1.6);
  // Points across the end, each splinter a long side and a short one.
  const end = (side: 1 | -1) => { const p: [number, number][] = [], cut = Array.from({ length: n - 1 }, () => .12 + .76 * r()).sort((u, v) => u - v), at = [0, ...cut, 1], up = r() < .5; // the break runs slantwise across the board, with a few splinters of very different length and width
    const slant = (v: number) => .30 + .62 * (up ? v : 1 - v) + (r() - .5) * .16; p.push([deep * slant(0), 0]); for (let i = 1; i < n; i++) { const v = at[i], w = Math.min(v - at[i - 1], at[i + 1] - v), here = slant(v), reach = here * (.25 + .55 * r()); if (up) p.push([deep * here, v - w * .12], [deep * (here - reach), v + w * .10], [deep * Math.min(1, here + .10), v + w * .34]); else p.push([deep * Math.min(1, here + .10), v - w * .34], [deep * (here - reach), v - w * .10], [deep * here, v + w * .12]); } p.push([deep * slant(1), 1]); return p.map(([d, v]) => [side * (len / 2 - d), (v - .5) * wide] as [number, number]); };
  const a: [number, number][] = splitA ? end(-1) : [[-len / 2, -wide / 2], [-len / 2, wide / 2]], b: [number, number][] = splitB ? end(1) : [[len / 2, -wide / 2], [len / 2, wide / 2]], pts = [...a.reverse(), ...b];
  s.moveTo(...pts[0]); for (const q of pts.slice(1)) s.lineTo(...q); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2).rotateX(-Math.PI / 2); if (grain === 'z') g.rotateY(Math.PI / 2);
  c.add(g, tone, new THREE.Matrix4().makeTranslation(...at), grain); return c;
}

/** Slate that turns light and dark with the way it faces, in two flat tones like everything else outdoors. */
export const makeSlate = () => painted('slate', `{ vec3 n = normalize(vFace); vec4 g = texture2D(uGrain, vAt.xz * .9 + vAt.y * .4); float d = dot(n, vec3(.40, .72, .57));
  diffuseColor.rgb *= mix(vec3(.60, .56, .70), vec3(1.06, 1.05, 1.02), smoothstep(.20, .30, d)) * (1. + (g.b - .5) * .22) ; diffuseColor.rgb += vec3(.05, .048, .035) * smoothstep(.86, .90, d); }`, { vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

/** One slate: a thin tile whose lower corners have been trimmed, thicker at the lip that shows. The slope runs down toward +x. */
function slate(r: R, x: number, y: number, z: number, wide: number, chip: number, tone: THREE.Color) {
  const L = ROW * 1.42, w = wide / 2 - .004, k = .035 + r() * .02, s = new THREE.Shape(), end = L - chip; s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(w, end - k);
  if (chip) { s.lineTo(w * .35, end + .02 - r() * .05); s.lineTo(-w * .2, end - .05 * r()); s.lineTo(-w, end - k - .05 * r()); } else { s.lineTo(w - k, end); s.lineTo(-w + k, end); s.lineTo(-w, end - k); }
  s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: .016, bevelEnabled: false }).rotateX(Math.PI / 2).rotateY(Math.PI / 2);
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((r() - .5) * .03, (r() - .5) * .05 * (chip ? 3 : 1), .072)).setPosition(x, y + .014, z)); const col = new Float32Array(g.attributes.position.count * 3), v = .88 + r() * .24;
  for (let i = 0; i < col.length; i += 3) col.set([tone.r * v, tone.g * v, tone.b * v], i); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('lit', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(1), 2)); return g;
}
const TONES = ['#5b5474', '#514a69', '#655d80', '#5a4f66', '#4f5272'].map((c) => new THREE.Color(c));

/**
 * A stretch of roof as it is really built: rafters down the slope, boards nailed across them and slates on top.
 * Centred on its middle; `down` is the way the slope falls along x. Where an edge is torn, slates are missing, boards
 * end in splinters at different lengths and the rafters stick out.
 */
export function roofPanel(r: R, len: number, deep: number, down: 1 | -1, torn: Torn, slates: THREE.Material, wood: THREE.Material, ink: LineMaterial) {
  const g = new THREE.Group(), c = new Carpenter(), [ax, bx, az, bz] = down > 0 ? torn : [torn[1], torn[0], torn[2], torn[3]], gap = (t: boolean, k = 1) => (t ? k * (.02 + r() * .20) : 0);
  const rafters = Math.max(1, Math.round(deep / .78)); for (let i = 0; i < rafters; i++) { const z = ((i + .5) / rafters - .5) * deep, a = gap(ax, .5), b = gap(bx, .5); plank(c, r, [(a - b) / 2, -.105, z], len - a - b, .085, .10, '#6a3a24', 'x', ax, bx); }
  const rows = Math.max(1, Math.round(len / .19)), bw = len / rows; for (let i = 0; i < rows; i++) { const lone = (i === 0 && ax) || (i === rows - 1 && bx); if (lone && r() < .3) continue; const a = gap(az, 1.2) + (lone && az ? r() * deep * .25 : 0), b = gap(bz, 1.2) + (lone && bz ? r() * deep * .25 : 0); plank(c, r, [(i + .5) * bw - len / 2, -.038, (a - b) / 2], deep - a - b, bw - .008, .028, r() < .5 ? '#a5683f' : '#9a5f38', 'z', az || (lone && r() < .5), bz || (lone && r() < .5)); }
  g.add(c.build(wood, ink));
  const tiles: THREE.BufferGeometry[] = [], n = Math.round(len / ROW), across = Math.round(deep / WIDE), step = len / n, w = deep / across, lines: number[] = [];
  // A frayed line for each torn edge, so that slates go missing in bites rather than evenly.
  const bite = (z: number, k: number) => Math.max(0, .55 + .5 * Math.sin(z * 2.3 + k) + .45 * Math.sin(z * 5.9 + k * 2.1)); const k0 = r() * 9, k1 = r() * 9, k2 = r() * 9, k3 = r() * 9, S = Math.min(1, len / 1.6), Z = Math.min(1, deep / 1.6);
  for (let i = 0; i < n; i++) for (let j = 0; j <= across; j++) {
    const half = i % 2 === 1, z0 = (half ? j - 1 : j - .5) * w - deep / 2 + (half ? w / 2 : w / 2), x = i * step - len / 2; let ww = w, z = z0 + w / 2 - (half ? 0 : w / 2); if (!half && j === across) continue; if (half) { z = j * w - deep / 2; if (j === 0) { z += w / 4; ww = w / 2; } else if (j === across) { z -= w / 4; ww = w / 2; } } else z = (j + .5) * w - deep / 2;
    const from = [ax ? x + step + len / 2 - bite(z, k0) * ROW * 1.5 * S : 9, bx ? len / 2 - x - bite(z, k1) * ROW * 1.5 * S : 9, az ? z + deep / 2 - bite(x, k2) * WIDE * Z : 9, bz ? deep / 2 - z - bite(x, k3) * WIDE * Z : 9], edge = Math.min(...from); if (edge < 0) continue;
    const t = slate(r, x, 0, z, ww, edge < ROW * .8 ? r() * .11 : 0, TONES[Math.floor(r() * TONES.length)]); tiles.push(t); const inner = i > 0 && i < n - 2 && j > 0 && j < across - 1 && edge > ROW; if (!inner || r() < .0) lines.push(...new THREE.EdgesGeometry(t, 40).attributes.position.array as unknown as number[]);
  }
  const all = mergeGeometries(tiles); const bed = new THREE.Group(); bed.add(new THREE.Mesh(all, slates)); if (lines.length) bed.add(new LineSegments2(new LineSegmentsGeometry().setPositions(lines), ink)); if (down < 0) bed.rotation.y = Math.PI; g.add(bed);
  if (down < 0) g.children[0].rotation.y = Math.PI;
  return g;
}
