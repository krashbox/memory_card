import * as THREE from 'three';

/**
 * Pose + proportion solver.
 *
 * Every bone's rest rotation is the identity, so a pose quaternion is simply a rotation about
 * world-aligned axes in the parent's frame. Sizes never go through scene-graph scale inheritance,
 * which would shear rotated children. Instead each joint has:
 *   grow   uniform local scale, inherited by its children (hands carry fingers)
 *   girth  thickness across the bone, not inherited
 *   length stretch along the bone, moves its children, not inherited
 * Everything is recomputed from scratch each frame; nothing accumulates.
 */
export interface Joint {
  name: string; index: number; parent: Joint | null; bone: THREE.Bone;
  rest: THREE.Vector3; offset: THREE.Vector3; dir: THREE.Vector3; restLength: number;
  q: THREE.Quaternion;
  grow: number; girth: number; length: number;
  /** Moves the joint within its parent, in metres. */
  shift: THREE.Vector3;
  // solved, in unscaled character space
  R: THREE.Quaternion; P: THREE.Vector3; U: number;
}

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const mA = new THREE.Matrix4(), mB = new THREE.Matrix4();

export class Rig {
  readonly joints: Joint[] = [];
  readonly by: Record<string, Joint> = {};
  /** Hip translation in unscaled character space. */
  readonly hipShift = new THREE.Vector3();
  /** Character placement in the world (feet origin), whole-body scale and yaw. */
  readonly root = new THREE.Matrix4();

  constructor(skeleton: THREE.Skeleton) {
    for (const bone of skeleton.bones) {
      const parent = bone.parent instanceof THREE.Bone ? this.by[bone.parent.name] : null;
      const offset = bone.position.clone();
      const rest = parent ? parent.rest.clone().add(offset) : offset.clone();
      const tail = new THREE.Vector3().fromArray((bone.userData.tail as number[]) ?? [0, .1, 0]);
      const j: Joint = {
        name: bone.name, index: this.joints.length, parent, bone, rest, offset,
        restLength: tail.length(), dir: tail.normalize(), q: new THREE.Quaternion(),
        grow: 1, girth: 1, length: 1, shift: new THREE.Vector3(), R: new THREE.Quaternion(), P: new THREE.Vector3(), U: 1,
      };
      bone.matrixAutoUpdate = false;
      bone.matrixWorldAutoUpdate = false;
      this.joints.push(j); this.by[bone.name] = j;
    }
  }

  resetPose() { for (const j of this.joints) j.q.identity(); this.hipShift.set(0, 0, 0); }
  resetShape() { for (const j of this.joints) { j.grow = j.girth = j.length = 1; j.shift.set(0, 0, 0); } }

  /** Applies a joint's own stretch to a vector expressed in its rest frame. */
  private stretch(j: Joint, v: THREE.Vector3) {
    const along = v.dot(j.dir);
    return v.addScaledVector(j.dir, -along).multiplyScalar(j.girth).addScaledVector(j.dir, along * j.length).multiplyScalar(j.U);
  }

  solveJoint(j: Joint) {
    const p = j.parent;
    if (!p) { j.U = j.grow; j.R.copy(j.q); j.P.copy(j.rest).add(this.hipShift); return; }
    j.U = p.U * j.grow;
    j.R.copy(p.R).multiply(j.q);
    // Side attachments (hips to thigh, chest to clavicle, foot to toe) follow girth; chains follow length.
    j.P.copy(this.stretch(p, v1.copy(j.offset))).addScaledVector(j.shift, p.U).applyQuaternion(p.R).add(p.P);
  }

  solve() { for (const j of this.joints) this.solveJoint(j); }

  /** Rotates a joint so its bone direction matches `dir` (character space), then adds local twist. */
  aim(j: Joint, dir: THREE.Vector3, twist = 0) {
    const pR = j.parent ? q1.copy(j.parent.R).invert() : q1.identity();
    const local = v1.copy(dir).applyQuaternion(pR).normalize();
    j.q.setFromUnitVectors(j.dir, local);
    if (twist) j.q.premultiply(q2.setFromAxisAngle(local, twist));
    this.solveJoint(j);
  }

  /** Two-bone IK. `pole` is the direction the middle joint should bulge toward. Parents must be solved. */
  ik(a: Joint, b: Joint, end: Joint, target: THREE.Vector3, pole: THREE.Vector3, twistA = 0, twistB = 0) {
    this.solveJoint(a);
    const A = this.stretch({ ...a, U: a.U } as Joint, v1.copy(b.offset)).length();
    const Ub = a.U * b.grow;
    const B = this.stretch({ ...b, U: Ub } as Joint, v1.copy(end.offset)).length();
    const to = v2.copy(target).sub(a.P);
    const D = THREE.MathUtils.clamp(to.length(), Math.abs(A - B) + 1e-4, A + B - 1e-4);
    to.normalize();
    const cos = THREE.MathUtils.clamp((A * A + D * D - B * B) / (2 * A * D), -1, 1);
    const side = v3.copy(pole).addScaledVector(to, -pole.dot(to));
    if (side.lengthSq() < 1e-8) side.set(0, 0, 1).addScaledVector(to, -to.z);
    side.normalize();
    const elbow = v4.copy(to).multiplyScalar(cos).addScaledVector(side, Math.sqrt(1 - cos * cos)).clone();
    const hit = to.clone().multiplyScalar(D);
    this.aim(a, elbow, twistA);
    this.solveJoint(b);
    const dirB = hit.sub(elbow.multiplyScalar(A));
    this.aim(b, dirB, twistB);
    this.solveJoint(end);
  }

  /** Sets a joint's orientation directly in character space. */
  orient(j: Joint, R: THREE.Quaternion) {
    j.q.copy(q1.copy(j.parent!.R).invert()).multiply(R);
    this.solveJoint(j);
  }

  write() {
    for (const j of this.joints) {
      const d = j.dir, g = j.girth * j.U, k = (j.length - j.girth) * j.U;
      mA.makeRotationFromQuaternion(j.R).setPosition(j.P);
      // U * (girth * I + (length - girth) * d dT)
      mB.set(
        g + k * d.x * d.x, k * d.x * d.y, k * d.x * d.z, 0,
        k * d.y * d.x, g + k * d.y * d.y, k * d.y * d.z, 0,
        k * d.z * d.x, k * d.z * d.y, g + k * d.z * d.z, 0,
        0, 0, 0, 1);
      j.bone.matrixWorld.multiplyMatrices(this.root, mA).multiply(mB);
    }
  }

  /** Position in unscaled character space of a point given in a joint's rest frame (relative to its head). */
  point(j: Joint, local: THREE.Vector3, out = new THREE.Vector3()) {
    out.copy(local); this.stretch(j, out); return out.applyQuaternion(j.R).add(j.P);
  }
}
