import * as THREE from 'three';

/**
 * Stage camera. Left alone it faces Tessa squarely; verticals stay vertical because the horizon is moved
 * with lens shift, not pitch. The player can swing it all the way around her and raise it, never lower it.
 * It holds its distance until Tessa would leave the frame, then eases straight back; it never cuts.
 */
const FOV = 36, BASE_VIEW = 2.28, BASE_DIST = 3.67, EYE = .252;
export const MAX_RISE = .56;
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class StageCamera {
  readonly camera = new THREE.PerspectiveCamera(FOV, 16 / 9, .05, 420);
  /** Radians around Tessa (0 = front, positive = toward her left) and radians above the horizontal. */
  yaw = 0; rise = 0;
  /** Unit vector on the floor plane from Tessa toward the camera. */
  readonly toward = new THREE.Vector3(0, 0, 1);
  private view = BASE_VIEW; private feet = .89; private started = false;
  private spin = 0; private climb = 0; private homing = false; private held = false;

  grab() { this.held = true; this.homing = false; this.spin = this.climb = 0; }
  /** Moves with the finger. `dt` is the time since the last move, used to judge the fling. */
  drag(yaw: number, rise: number, dt: number) {
    this.yaw = wrap(this.yaw + yaw); this.rise = clamp(this.rise + rise, 0, MAX_RISE);
    const k = clamp(dt / .06, .15, 1); this.spin = lerp(this.spin, yaw / Math.max(dt, .004), k); this.climb = lerp(this.climb, rise / Math.max(dt, .004), k);
  }
  release(fling: boolean) { this.held = false; if (!fling) this.spin = this.climb = 0; this.spin = clamp(this.spin, -7, 7); this.climb = clamp(this.climb, -3, 3); }
  recenter() { this.homing = true; this.spin = this.climb = 0; }
  get turned() { return Math.abs(this.yaw) > .06 || this.rise > .04; }

  /**
   * top: height of the hat tip above the floor in metres. halfWidth: widest reach from center.
   * feetAt / headAt: screen fractions (from the top) kept clear of the interface.
   */
  update(dt: number, aspect: number, top: number, halfWidth: number, feetAt: number, headAt: number) {
    const fit = Math.max(top / (feetAt - headAt), halfWidth * 2.15 / aspect);
    const base = Math.max(BASE_VIEW, 1.84 / (feetAt - headAt));
    // Tiny Tessa: move in, but only once she would be hard to read.
    const want = fit >= base ? fit : Math.min(base, Math.max(top * 2.7 / (feetAt - headAt), .16));
    const k = this.started ? 1 - Math.exp(-2.6 * dt) : 1; this.started = true;
    this.view *= Math.pow(want / this.view, k); this.feet += (feetAt - this.feet) * k;

    if (this.homing) { this.yaw = damp(this.yaw, 0, 6, dt); this.rise = damp(this.rise, 0, 6, dt); if (Math.abs(this.yaw) < .002 && this.rise < .002) { this.yaw = this.rise = 0; this.homing = false; } }
    else if (!this.held) { this.yaw = wrap(this.yaw + this.spin * dt); this.rise = clamp(this.rise + this.climb * dt, 0, MAX_RISE); const f = Math.exp(-4.2 * dt); this.spin *= f; this.climb *= f; }

    // Raised views aim at the middle of her figure and use less lens shift, so she stays inside the same clear band.
    const z = this.view / BASE_VIEW, c = this.camera, e = smoothstep(this.rise, 0, .4), aim = lerp(this.view * EYE, top * .5, e), dist = BASE_DIST * z * (1 + .10 * Math.sin(this.rise));
    this.toward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    c.aspect = aspect; c.near = Math.max(.01, .05 * z); c.updateProjectionMatrix();
    c.position.copy(this.toward).multiplyScalar(dist * Math.cos(this.rise)); c.position.y = aim + dist * Math.sin(this.rise); c.rotation.set(-this.rise, this.yaw, 0, 'YXZ');
    const horizon = lerp(this.feet - EYE, (this.feet + headAt) / 2, e); c.projectionMatrix.elements[9] = 2 * horizon - 1;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.updateMatrixWorld();
  }
  /** Metres visible top to bottom at Tessa's depth. */
  get visibleHeight() { return this.view; }
}
