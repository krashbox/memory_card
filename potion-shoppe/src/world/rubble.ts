import * as THREE from 'three';
import { BODY_TYPES, Body, Box, Material, Plane, SAPBroadphase, Sphere, Vec3, World } from 'cannon-es';
import type { Ball } from '../character/soft';

export type Part = 'beam' | 'ceiling' | 'roof';
interface Chunk { part: Part; body: Body; mesh: THREE.Object3D; size: THREE.Vector3; seen: number }
export interface Toss { v: THREE.Vector3; w: THREE.Vector3 }
const STILL = 1, LOOSE = 2, HER = 4, FLOOR = 8, FASTEST = 13;

/** Broken timber as real rigid bodies: it tumbles, knocks into the walls and into Tessa, and comes to rest in a pile. */
export class Rubble {
  readonly group = new THREE.Group();
  private world = new World({ gravity: new Vec3(0, -9.82, 0), allowSleep: true });
  /** The boxes that never move by themselves, in the order they were given. */
  readonly fixed: Body[] = [];
  private chunks: Chunk[] = []; private her: Body[] = []; private calmFor = 0; private age = 0; /** The pile has settled; it wakes when she moves into it. */ private frozen = false; private wood = new Material({ friction: .55, restitution: .12 });
  /** `fixed`: boxes that never move, as centre, size and roll about z. All measured in the shop's own metres. */
  constructor(fixed: { at: [number, number, number]; size: [number, number, number]; roll?: number }[]) {
    const w = this.world; w.broadphase = new SAPBroadphase(w); (w.solver as unknown as { iterations: number }).iterations = 8; w.defaultContactMaterial.friction = .5; w.defaultContactMaterial.restitution = .12; w.defaultContactMaterial.contactEquationStiffness = 5e6;
    const floor = new Body({ type: BODY_TYPES.STATIC, shape: new Plane(), collisionFilterGroup: STILL | FLOOR, collisionFilterMask: LOOSE }); floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0); w.addBody(floor);
    for (const f of fixed) { const b = new Body({ type: BODY_TYPES.STATIC, shape: new Box(new Vec3(f.size[0] / 2, f.size[1] / 2, f.size[2] / 2)), position: new Vec3(...f.at), collisionFilterGroup: STILL, collisionFilterMask: LOOSE }); if (f.roll) b.quaternion.setFromEuler(0, 0, f.roll); w.addBody(b); this.fixed.push(b); }
  }
  get count() { return this.chunks.length; }
  get settled() { return this.frozen; }
  /** `mesh` is centred on its own middle and already placed in the shop. */
  add(part: Part, mesh: THREE.Object3D, size: THREE.Vector3, toss: Toss) {
    const p = mesh.position, q = mesh.quaternion, body = new Body({ mass: Math.max(.3, size.x * size.y * size.z * 420), shape: new Box(new Vec3(size.x / 2, Math.max(size.y / 2, .02), size.z / 2)), material: this.wood, position: new Vec3(p.x, p.y, p.z), velocity: new Vec3(toss.v.x, toss.v.y, toss.v.z), angularVelocity: new Vec3(toss.w.x, toss.w.y, toss.w.z), linearDamping: .06, angularDamping: .12, allowSleep: true, sleepSpeedLimit: .22, sleepTimeLimit: .6, collisionFilterGroup: LOOSE, collisionFilterMask: STILL | LOOSE | HER });
    body.quaternion.set(q.x, q.y, q.z, q.w); this.world.addBody(body); this.group.add(mesh); this.frozen = false; this.calmFor = this.age = 0; this.chunks.push({ part, body, mesh, size, seen: 1 });
  }
  /** Places her body in the room so timber bounces off it and gets kicked about. `room` is the size of the shop. */
  private meet(balls: Ball[], room: number, dt: number) {
    while (this.her.length < balls.length) { const b = new Body({ type: BODY_TYPES.KINEMATIC, allowSleep: false, shape: new Sphere(.1), position: new Vec3(0, -50, 0), collisionFilterGroup: HER, collisionFilterMask: LOOSE }); this.world.addBody(b); this.her.push(b); }
    this.her.forEach((b, i) => {
      const s = balls[i], r = s ? s.r / room : 0, ok = !!s && r > .004 && r < 40; const x = ok ? s.c.x / room : 0, y = ok ? s.c.y / room : -50 - i, z = ok ? s.c.z / room : 0, far = Math.hypot(x - b.position.x, y - b.position.y, z - b.position.z);
      const k = ok && dt > 0 && far < 2 ? Math.min(1, 6 * dt / Math.max(far, 1e-6)) / dt : 0; b.velocity.set((x - b.position.x) * k, (y - b.position.y) * k, (z - b.position.z) * k); if (!k) b.position.set(x, y, z);
      const ball = b.shapes[0] as Sphere; if (ok && Math.abs(ball.radius - r) > .002 * r) { ball.radius = r; ball.updateBoundingSphereRadius(); b.updateBoundingRadius(); b.aabbNeedsUpdate = true; }
    });
  }
  update(dt: number, balls: Ball[], room: number) {
    if (!this.chunks.length || dt <= 0) return;
    if (this.frozen) { if (!balls.some((b, i) => { const h = this.her[i]; if (!h) return false; const x = b.c.x / room, y = b.c.y / room, z = b.c.z / room, r = b.r / room; if (Math.hypot(x - h.position.x, y - h.position.y, z - h.position.z) < .22 + .35 * r) return false; return this.chunks.some(({ body: { position: q }, size }) => Math.hypot(q.x - x, q.y - y, q.z - z) < r + size.length() * .5); })) return; this.frozen = false; this.calmFor = 0; this.age = 7; for (const c of this.chunks) c.body.wakeUp(); }
    this.meet(balls, room, dt);
    const n = Math.min(6, Math.ceil(dt * 60 - 1e-6)); for (let i = 0; i < n; i++) {
      this.world.step(Math.min(dt / n, 1 / 60));
      // Whatever lands on her head, shoulders or balloon slides off instead of settling there.
      for (const { body: b, size } of this.chunks) if (b.position.y > .9) for (const h of this.her) { const dx = b.position.x - h.position.x, dy = b.position.y - h.position.y, dz = b.position.z - h.position.z, far = Math.hypot(dx, dy, dz); if (dy > -.1 && far < (h.shapes[0] as Sphere).radius + size.length() * .5) { const a = Math.hypot(dx, dz) || 1, push = 16 / 60; b.wakeUp(); b.velocity.x += (dx / a) * push; b.velocity.z += (dz / a - .35) * push; this.calmFor = 0; break; } }
      for (const { body: b } of this.chunks) { const v = b.velocity.length(), w = b.angularVelocity.length(); if (v > FASTEST) b.velocity.scale(FASTEST / v, b.velocity); if (w > 12) b.angularVelocity.scale(12 / w, b.angularVelocity); if (b.position.y < -.5) { b.position.y = .2; b.velocity.setZero(); } }
    }
    // Nothing is left hanging from the broken edge: a piece that has stopped up there lets go and drops to the floor.
    if (this.age > 2.5) for (const { body: b } of this.chunks) if (b.position.y > 2.3 && b.velocity.length() < .5 && b.collisionFilterMask !== FLOOR) { b.collisionFilterMask = FLOOR; b.wakeUp(); b.velocity.set(0, -.5, 0); this.calmFor = 0; this.age = Math.min(this.age, 6); }
    // Friction takes over as the dust settles, so nothing rattles against her legs for ever.
    const tipping = new Set<Body>(); let standing = false;
    // A slab left standing on its edge tips over until it lies flat.
    if (this.age > 1.2 && this.age < 9) for (const { body: b, size: z } of this.chunks) {
      const thin = Math.min(z.x, z.y, z.z), wide = z.x + z.y + z.z - thin - Math.max(z.x, z.y, z.z); if (wide < .22 || b.position.y > 2.3) continue;
      const u = b.quaternion.vmult(new Vec3(+(z.x === thin), +(z.x !== thin && z.y === thin), +(z.x !== thin && z.y !== thin))), lean = Math.abs(u.y), side = lean < .25 ? (u.x * b.position.x + u.z * b.position.z < 0 ? -1 : 1) : u.y < 0 ? -1 : 1; if (lean > .86) continue;
      const len = Math.hypot(u.x, u.z) || 1, push = (8 + 7.5 * (1 - lean)) * dt * side; b.wakeUp(); if (this.age > 3.5 && lean < .7) b.collisionFilterMask = FLOOR; /* whatever still props it up lets go */ b.angularVelocity.x -= (u.z / len) * push; b.angularVelocity.z += (u.x / len) * push; tipping.add(b); if (lean < .7 && this.age < 8) standing = true;
      const slide = 2.8 * dt * side; b.velocity.x += (u.x / len) * slide; b.velocity.z += (u.z / len) * slide; // its foot slides out from the wall, which may be cut away from where the player stands
    }
    this.age += dt; for (const { body: b } of this.chunks) b.linearDamping = b.angularDamping = this.age > (tipping.has(b) ? 7 : 4) && b.position.y < 5 ? Math.min(.95, .1 + (this.age - 4) * .2) : .1;
    let fast = 0; for (const { body: b, size } of this.chunks) if (size.length() > .45 && b.sleepState !== Body.SLEEPING) fast = Math.max(fast, b.velocity.length(), b.angularVelocity.length() * (this.age > 4 ? .08 : .3)); /* a board rocking against her leg does not keep the rest awake */ this.calmFor = fast < .38 ? this.calmFor + dt : Math.max(0, this.calmFor - dt); if ((this.calmFor > .7 && !standing) || this.age > 10) this.frozen = true;
    for (const c of this.chunks) { const { position: p, quaternion: q } = c.body; c.mesh.position.set(p.x, p.y, p.z); c.mesh.quaternion.set(q.x, q.y, q.z, q.w); }
  }
  /** Pieces between the camera and her shrink away, and come back once the view has moved on. All in the shop's metres. */
  clearView(eye: THREE.Vector3, her: THREE.Vector3, tall: number, dt: number, calm: boolean) {
    const line = new THREE.Vector3().subVectors(her, eye), far = line.length(); line.divideScalar(far || 1); const d = new THREE.Vector3(), axis = new THREE.Vector3();
    for (const c of this.chunks) {
      // A long plank is tried all along its length, or one with its middle out of the way would still lie across the picture.
      const { x, y, z } = c.size, long = Math.max(x, y, z), thin = Math.sqrt(Math.max(0, x * x + y * y + z * z - long * long)) * .5, n = Math.min(7, 1 + 2 * Math.ceil(long / Math.max(thin * 4, .3))); axis.set(+(x === long), +(x !== long && y === long), +(x !== long && y !== long)).applyQuaternion(c.mesh.quaternion);
      let block = false; for (let i = 0; i < n && !block; i++) {
        d.copy(c.mesh.position).addScaledVector(axis, (i / Math.max(1, n - 1) - .5) * long).sub(eye); const t = d.dot(line), off = Math.sqrt(Math.max(0, d.lengthSq() - t * t)), near = 1 - t / far;
        block = d.length() < thin + Math.max(.60, Math.min(1.6, far * .30)) || (t > 0 && near > .22 && off < thin + tall * .36 * near ** .5 * (t / far));
      }
      const want = block ? 0 : 1; c.seen = calm ? want : THREE.MathUtils.clamp(c.seen + Math.sign(want - c.seen) * dt * 5, 0, 1); c.mesh.visible = c.seen > .01; c.mesh.scale.setScalar(Math.max(.01, c.seen));
    }
  }
  clear(part?: Part) {
    this.chunks = this.chunks.filter((c) => { if (part && c.part !== part) return true; this.world.removeBody(c.body); this.group.remove(c.mesh); c.mesh.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g) g.dispose(); }); return false; });
  }
}
