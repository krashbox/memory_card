import * as THREE from 'three';

/**
 * Stage camera. Left alone it faces Tessa squarely; verticals stay vertical because the horizon is moved
 * with lens shift, not pitch. The player can swing it all the way around her and raise it, never lower it.
 * It holds its distance until Tessa presses against the edge of the frame, then moves straight back with her; it never cuts.
 */
const FOV = 24.4, BASE_VIEW = 2.20, BASE_DIST = 5.09, EYE = .330;
export const MAX_RISE = .56, ZOOM: [number, number] = [.08, 16];
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class StageCamera {
  readonly camera = new THREE.PerspectiveCamera(FOV, 16 / 9, .05, 420);
  /** Radians around Tessa (0 = front, positive = toward her left) and radians above the horizontal. */
  yaw = 0; rise = 0;
  /** Unit vector on the floor plane from Tessa toward the camera. */
  readonly toward = new THREE.Vector3(0, 0, 1);
  /** Closer (above 1) magnifies the picture around `pan`; further (below 1) walks the camera back. */
  zoom = 1; private pan = new THREE.Vector2();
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
  get turned() { return Math.abs(this.yaw) > .06 || this.rise > .04 || Math.abs(Math.log(this.zoom)) > .04; }
  /** Zooms by `factor`, keeping what is under the screen point (-1..1 each way) where it is, then slides by (dx, dy). */
  pinch(factor: number, x = 0, y = 0, dx = 0, dy = 0) {
    this.homing = false; const was = Math.max(1, this.zoom); this.zoom = clamp(this.zoom * factor, ...ZOOM); const now = Math.max(1, this.zoom), k = now / was;
    this.pan.set(clamp(x - k * (x - this.pan.x) + dx, 1 - now, now - 1), clamp(y - k * (y - this.pan.y) + dy, 1 - now, now - 1));
  }
  front() { this.yaw = this.rise = 0; this.zoom = 1; this.pan.set(0, 0); }

  /**
   * top: height of the hat tip above the floor in metres. halfWidth: widest reach from center.
   * base: height of the bottom of the shot, raised when she flies far off. feetAt / headAt: screen fractions (from the top) kept clear of the interface.
   * low: 0 standing to 1 down on the floor, where the shot comes closer so she is not lost at the bottom of it: as close as the outermost bottles allow.
   * fore: how far her feet reach toward the camera, beyond where they are when she stands.
   */
  update(dt: number, aspect: number, top: number, halfWidth: number, feetAt: number, headAt: number, ground = 0, fore = 0, low = 0) {
    // Feet stretched out toward the camera sit lower in the picture than where she stands, so the whole shot moves up by that much.
    if (fore > 0) { const far = BASE_DIST * this.visibleHeight / BASE_VIEW; feetAt = Math.max(headAt + Math.min(.28, (feetAt - headAt) * .72), feetAt - Math.min(.2, EYE * fore / Math.max(far - fore, .3 * far) + Math.sin(this.rise) * fore / this.view)); }
    const fit = Math.max(top / (feetAt - headAt), halfWidth * 2.15 / aspect);
    const base = Math.max(BASE_VIEW, 1.84 / (feetAt - headAt)) * (1 - clamp(1 - 1.09 / aspect, .30, .48) * low);
    // Tiny Tessa: move in, but only once she would be hard to read.
    const want = fit >= base ? fit : Math.min(base, Math.max(top * 2.7 / (feetAt - headAt), 2e-4));
    const k = this.started ? 1 - Math.exp(-2.6 * dt) : 1; this.started = true;
    this.view *= Math.pow(want / this.view, k); this.feet += (feetAt - this.feet) * k;
    // However fast she grows, she only ever presses against the edge of the shot and pushes it back; her face does not leave it.
    const over = want / this.view - 1, give = headAt * .7 / (feetAt - headAt); if (over > 0) this.view *= Math.min(Math.exp(5 * dt), (1 + over) / (1 + give * (1 - Math.exp(-over / give))));

    if (this.homing) { this.yaw = damp(this.yaw, 0, 6, dt); this.rise = damp(this.rise, 0, 6, dt); const was = Math.max(1, this.zoom); this.zoom = Math.exp(damp(Math.log(this.zoom), 0, 6, dt)); const now = Math.max(1, this.zoom); this.pan.multiplyScalar(was > 1 ? (now - 1) / (was - 1) : 0); if (Math.abs(this.yaw) < .002 && this.rise < .002 && Math.abs(this.zoom - 1) < .004) { this.front(); this.homing = false; } }
    else if (!this.held) { this.yaw = wrap(this.yaw + this.spin * dt); this.rise = clamp(this.rise + this.climb * dt, 0, MAX_RISE); const f = Math.exp(-4.2 * dt); this.spin *= f; this.climb *= f; }

    // Raised views aim at the middle of her figure and use less lens shift, so she stays inside the same clear band.
    const z = this.visibleHeight / BASE_VIEW, c = this.camera, e = smoothstep(this.rise, 0, .4), aim = ground + lerp(this.view * EYE * z * BASE_VIEW / this.view, top * .5, e), dist = BASE_DIST * z * (1 + .10 * Math.sin(this.rise));
    this.toward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    c.aspect = aspect; c.near = z < .05 ? .25 * z : Math.max(.0125, .05 * z); c.far = Math.max(420, 60 * z); c.updateProjectionMatrix();
    c.position.copy(this.toward).multiplyScalar(dist * Math.cos(this.rise)); c.position.y = aim + dist * Math.sin(this.rise); c.rotation.set(-this.rise, this.yaw, 0, 'YXZ');
    const horizon = lerp(this.feet - EYE, (this.feet + headAt) / 2, e); const m = c.projectionMatrix.elements, near = Math.max(1, this.zoom); m[9] = 2 * horizon - 1;
    m[0] *= near; m[5] *= near; m[8] = m[8] * near - this.pan.x; m[9] = m[9] * near - this.pan.y;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.updateMatrixWorld();
  }
  /** Metres visible top to bottom at Tessa's depth, before any magnification. */
  get visibleHeight() { return this.view / Math.min(1, this.zoom); }
}
