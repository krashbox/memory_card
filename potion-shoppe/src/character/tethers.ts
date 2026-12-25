import * as THREE from 'three';
import { toonMaterial } from './toon';

/** Handling ropes, for when she is a parade balloon: from her wrists, middle and ankles to sandbags on the floor. */
export class Tethers {
  readonly group = new THREE.Group();
  private ropes: { line: THREE.Mesh; bag: THREE.Mesh; knot: THREE.Mesh }[] = [];
  private static readonly SPOTS = [[1.05, .55], [-1.05, .55], [.95, -.55], [-.95, -.55], [.42, .95], [-.42, .95]];
  constructor() {
    const rope = toonMaterial({ color: '#e6cf9a', shade: [.80, .74, .74] }), sack = toonMaterial({ color: '#b98d55', shade: [.76, .68, .72] });
    const line = new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, .5, 0), bag = new THREE.LatheGeometry([[0, 0], [.050, .004], [.062, .035], [.050, .075], [.018, .098], [.026, .116], [0, .118]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
    const knot = new THREE.TorusGeometry(.022, .008, 8, 18), tie = toonMaterial({ color: '#d9962a', shade: [.80, .66, .60] });      // a brass ring where each rope is made fast
    for (let i = 0; i < 6; i++) { const r = { line: new THREE.Mesh(line, rope), bag: new THREE.Mesh(bag, sack), knot: new THREE.Mesh(knot, tie) }; r.line.frustumCulled = r.bag.frustumCulled = false; r.bag.castShadow = true; r.knot.frustumCulled = false; this.group.add(r.line, r.bag, r.knot); this.ropes.push(r); }
    this.group.visible = false;
  }
  /** `from`: where each rope is tied, in the world. */
  update(show: number, size: number, from: THREE.Vector3[]) {
    this.group.visible = show > .3; if (!this.group.visible) return; const k = Math.min(1, (show - .3) * 3);
    this.ropes.forEach(({ line, bag, knot }, i) => {
      const [x, z] = Tethers.SPOTS[i], end = new THREE.Vector3(x, .10, z).multiplyScalar(size), d = from[i].clone().sub(end), n = d.length(); knot.position.copy(from[i]); knot.scale.setScalar(size * k); knot.lookAt(from[i].clone().multiplyScalar(2).setY(from[i].y));
      bag.position.set(end.x, 0, end.z); bag.scale.setScalar(size * k); line.position.copy(end); line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); line.scale.set(.0045 * size, n * k, .0045 * size);
    });
  }
}
