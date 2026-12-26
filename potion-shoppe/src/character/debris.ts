import * as THREE from 'three';
import { outlineMaterial, soften } from './toon';
import type { GarmentId } from '../sim/garments';
import { Cage } from './cage';
import type { Ball } from './soft';
import type { Tessa } from './tessa';

interface Piece { shade?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; garment: GarmentId; at: THREE.Group; turn: THREE.Object3D; v: THREE.Vector3; w: THREE.Vector3; size: number; /** Tessa's size when it came off */ born: number; released: boolean; squash: number; metal: boolean; half: number; /** Half its thickness, and how far it has tipped over to lie flat */ thin: number; lie: number; rest: boolean; floaty: number; /** Cloth is simulated; metal is a rigid lump */ cage?: Cage }
/** How each garment comes apart. `split` sorts a rest-pose point into a piece number. */
const BREAK: Record<GarmentId, { parts: number; split: (x: number, y: number, z: number) => number; throw: [number, number, number]; floaty: number }> = {
  capelet: { parts: 1, split: () => 0, throw: [0, .3, -1.5], floaty: 2.6 },
  belt: { parts: 1, split: () => 0, throw: [.5, .4, 1.1], floaty: .3 },
  skirt: { parts: 2, split: (x) => (x > 0 ? 0 : 1), throw: [1.0, .5, .2], floaty: 1.8 },
  hat: { parts: 1, split: () => 0, throw: [.35, 1.9, -1.2], floaty: 1.6 },
  turtleneck: { parts: 4, split: (x, y, z) => (Math.abs(x) - .135 > (1.284 - y) * .25 - .02 && Math.abs(x) > .13 ? (x > 0 ? 0 : 1) : z > .04 ? 2 : 3), throw: [1.1, .7, .5], floaty: 1.6 },
  tights: { parts: 4, split: (x, _y, z) => (x > 0 ? 0 : 1) + (z > .04 ? 2 : 0), throw: [.9, .5, .6], floaty: 1.9 },
  bootL: { parts: 2, split: (_x, _y, z) => (z > .07 ? 0 : 1), throw: [.8, 1.0, .9], floaty: .2 }, bootR: { parts: 2, split: (_x, _y, z) => (z > .07 ? 0 : 1), throw: [-.8, 1.0, .9], floaty: .2 },
};

/** Pieces of broken clothing: cut from the garment exactly as it was worn, then left to fall and lie on the floor until mended. */
export class Debris {
  readonly group = new THREE.Group();
  private pieces: Piece[] = []; private readonly blot = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  /** `dark`: a soft round spot, laid under each piece while the sun's own shadow is drawn too close around her to reach it. */
  constructor(private dark: THREE.Texture) {}


  /** `scale` is Tessa's size, used for gravity-independent throw speeds. */
  shed(tessa: Tessa, garment: GarmentId, scale: number, center: THREE.Vector3) {
    this.clear(garment); const how = BREAK[garment], v = new THREE.Vector3();
    const groups: Record<string, string[]> = { cloth: tessa.meshesOf(garment).filter((n) => !/clasp|buckle|lining/.test(n)), metal: tessa.meshesOf(garment).filter((n) => /clasp|buckle/.test(n)) };
    for (const [kind, names] of Object.entries(groups)) if (names.length) {
      const parts = kind === 'metal' ? 1 : how.parts, bins = Array.from({ length: parts }, () => ({ pos: [] as number[], rest: [] as number[], tone: [] as { from: number; count: number; mesh: string }[] }));
      for (const n of names) {
        const mesh = tessa.meshes[n], g = mesh.geometry, p = g.attributes.position, idx = g.index!, world = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) { mesh.getVertexPosition(i, v); world.set([v.x, v.y, v.z], i * 3); }
        const starts = bins.map((b) => b.pos.length / 3);
        for (let t = 0; t < idx.count; t += 3) {
          const a = idx.getX(t); if (garment === 'tights' && p.getY(a) < .12 && (p.getX(a) > 0 ? tessa.toes.value.x : tessa.toes.value.y) > 1.5) continue;      // the feet had already torn through
          const b = bins[kind === 'metal' ? 0 : how.split(p.getX(a), p.getY(a), p.getZ(a))];
          for (let k = 0; k < 3; k++) { const j = idx.getX(t + k), i = j * 3; b.rest.push(p.getX(j), p.getY(j), p.getZ(j)); b.pos.push(world[i], world[i + 1], world[i + 2]); }
        }
        bins.forEach((b, i) => { const count = b.pos.length / 3 - starts[i]; if (count) b.tone.push({ from: starts[i], count, mesh: n }); });
      }
      bins.forEach((b, i) => {
        if (!b.pos.length) return; const soft = kind !== 'metal', at = new THREE.Group(), turn = new THREE.Object3D(), all = new THREE.BufferGeometry(); all.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); all.computeBoundingBox();
        const mid = all.boundingBox!.getCenter(new THREE.Vector3()), half = all.boundingBox!.getSize(new THREE.Vector3()).multiplyScalar(.5);
        const away = mid.clone().sub(center).setY(0); if (away.length() < .05 * scale) away.set(0, 0, kind === 'metal' ? 1 : 0); away.normalize();
        const sp = Math.sqrt(scale), v0 = (kind === 'metal' ? new THREE.Vector3(.5 + .3 * i, 1.6, 2.3) : new THREE.Vector3(away.x * Math.abs(how.throw[0]), how.throw[1], away.z * Math.abs(how.throw[0]) * .6 + how.throw[2])).multiplyScalar(sp), w0 = new THREE.Vector3((i % 2 ? 1 : -1) * (kind === 'metal' ? 9 : 1.6), kind === 'metal' ? 5 : .5, (i % 2 ? -1 : 1) * 1.3);
        const cage = soft ? new Cage(all.boundingBox!.clone(), v0, w0.clone(), how.floaty, i * 1.7) : undefined, box = all.boundingBox!, span = box.getSize(new THREE.Vector3()).max(new THREE.Vector3(1e-9, 1e-9, 1e-9)), uni = cage?.uniforms;
        const shade = uni && new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); if (shade && uni) { shade.onBeforeCompile = (s) => { Object.assign(s.uniforms, uni); s.vertexShader = soften(s.vertexShader, undefined, uni, false); }; shade.customProgramCacheKey = () => 'cage-depth'; }
        for (const q of b.tone) {
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos.slice(q.from * 3, (q.from + q.count) * 3), 3)); g.setAttribute('aRest', new THREE.Float32BufferAttribute(b.rest.slice(q.from * 3, (q.from + q.count) * 3), 3)); if (cage) { const c = new Float32Array(q.count * 3); for (let n = 0; n < q.count; n++) { const at3 = (q.from + n) * 3; c.set([(b.pos[at3] - box.min.x) / span.x, (b.pos[at3 + 1] - box.min.y) / span.y, (b.pos[at3 + 2] - box.min.z) / span.z], n * 3); } g.setAttribute('aCage', new THREE.BufferAttribute(c, 3)); cage.probe(c, 90); } g.translate(-mid.x, -mid.y, -mid.z); smoothNormals(g);
          const m = new THREE.Mesh(g, tessa.scrap(q.mesh, uni)); if (shade) m.customDepthMaterial = shade; m.castShadow = true; m.receiveShadow = true; const edge = new THREE.Mesh(g, outlineMaterial('#17111c', 1, undefined, undefined, { cage: uni })); m.frustumCulled = edge.frustumCulled = !cage; turn.add(m, edge);
        }
        if (!cage) at.position.copy(mid); at.add(turn); this.group.add(at);
        const under = cage && new THREE.Mesh(this.blot, new THREE.MeshBasicMaterial({ map: this.dark, transparent: true, depthWrite: false, opacity: 0 })); if (under) { under.position.y = .0056; under.renderOrder = 1; under.visible = false; this.group.add(under); }
        this.pieces.push({ shade: under, garment, at, turn, cage, v: v0, w: w0, size: 1, born: scale, released: false, squash: 1, metal: kind === 'metal', half: half.y, thin: half.z, lie: 0, rest: false, floaty: kind === 'metal' ? 0 : how.floaty });
      });
    }
  }
  /** Once the magic lets go, loose cloth returns to the size it was sewn. */
  release() { for (const p of this.pieces) p.released = true; }
  /** `reach`: how far from her the sun's shadow is drawn. */
  update(dt: number, balls: Ball[], reach = 9) {
    for (const p of this.pieces) if (p.shade && p.cage) {
      const c = p.cage.middle(), want = THREE.MathUtils.smoothstep(Math.hypot(c.x, c.z) + p.cage.width * .5, reach * .75, reach * 1.1) * (1 - THREE.MathUtils.smoothstep(c.y, .35 * p.cage.width, 1.2 * p.cage.width)), m = p.shade.material; m.opacity = want; p.shade.visible = want > .01;
      if (p.shade.visible) { const { turn, long, wide } = p.cage.outline(c); p.shade.position.x = c.x; p.shade.position.z = c.z; p.shade.rotation.y = -turn; p.shade.scale.set(long * 1.5, 1, wide * 1.6); }
    }
    for (const p of this.pieces) {
      if (p.cage) {
        const to = p.released ? 1 / p.born : 1; if (p.size !== to) { let s = THREE.MathUtils.damp(p.size, to, 5, dt); if (Math.abs(s / to - 1) < .004) s = to; p.cage.scale(s / p.size, .42); p.size = s; }
        p.cage.update(dt, balls); continue;
      }
      const shrink = p.released && p.born !== 1 ? 1 / p.born : null;
      if (shrink !== null && p.size !== shrink) { const s = THREE.MathUtils.damp(p.size, shrink, 5, dt), k = s / p.size; p.size = Math.abs(s - shrink) < .002 ? shrink : s; p.at.position.x *= k; p.at.position.z *= k; const r = Math.hypot(p.at.position.x, p.at.position.z); if (r < .42) { p.at.position.x *= .42 / Math.max(r, .05); p.at.position.z *= .42 / Math.max(r, .05); } p.rest = false; }
      if (p.rest) continue;
      const drag = Math.exp(-p.floaty * dt); p.v.y -= 9.8 * dt; p.v.multiplyScalar(drag); p.at.position.addScaledVector(p.v, dt); p.turn.rotation.x += p.w.x * dt; p.turn.rotation.y += p.w.y * dt; p.turn.rotation.z += p.w.z * dt;
      // Cloth crumples as it lands; metal bounces.
      const flat = p.metal ? 1 : .20, floor = THREE.MathUtils.lerp(p.half, p.thin, p.lie) * p.squash * p.size * .92 + .004;
      if (p.at.position.y < floor) {
        p.at.position.y = floor; const slow = Math.exp(-9 * dt); p.v.x *= slow; p.v.z *= slow; p.w.multiplyScalar(slow); p.v.y = p.metal && p.v.y < -.8 ? -p.v.y * .42 : 0;
        // A buckle or brooch that has done bouncing falls over onto its face or its back.
        if (p.metal && p.v.y === 0) { const q = p.turn.rotation, half = Math.PI / 2; p.lie = THREE.MathUtils.damp(p.lie, 1, 7, dt); q.x = THREE.MathUtils.damp(q.x, Math.round((q.x - half) / Math.PI) * Math.PI + half, 7, dt); q.y = THREE.MathUtils.damp(q.y, Math.round(q.y / Math.PI) * Math.PI, 7, dt); }
        p.squash = THREE.MathUtils.damp(p.squash, flat, 7, dt); if ((!p.metal || p.lie > .995) && p.squash - flat < .005 && p.v.length() < .02 && (shrink === null || p.size === shrink)) p.rest = true;
      }
      p.at.scale.set(p.size * (1 + (1 - p.squash) * .12), p.size * p.squash, p.size * (1 + (1 - p.squash) * .12));
    }
  }
  clear(garment?: GarmentId) {
    this.pieces = this.pieces.filter((p) => { if (garment && p.garment !== garment) return true; this.group.remove(p.at); if (p.shade) { this.group.remove(p.shade); p.shade.material.dispose(); } p.at.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); if ((m.material as THREE.Material).type === 'MeshToonMaterial') (m.material as THREE.Material).dispose(); } }); return false; });
  }
  get count() { return this.pieces.length; }
}

/** Unindexed triangles share normals by position so cloth shades smoothly. */
function smoothNormals(g: THREE.BufferGeometry) {
  const p = g.attributes.position, sum = new Map<string, THREE.Vector3>(), key = (i: number) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), keys: string[] = [];
  for (let i = 0; i < p.count; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a); b.cross(c); for (let k = 0; k < 3; k++) { const q = key(i + k); keys.push(q); const s = sum.get(q); if (s) s.add(b); else sum.set(q, b.clone()); } }
  const n = new Float32Array(p.count * 3); keys.forEach((q, i) => { a.copy(sum.get(q)!).normalize(); n.set([a.x, a.y, a.z], i * 3); }); g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
}
