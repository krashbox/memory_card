import * as THREE from 'three';

/**
 * Front-facing stage camera. Verticals stay vertical (the horizon is moved with lens shift, not pitch).
 * It holds still until Tessa would leave the frame, then eases straight back; it never cuts.
 */
const FOV = 36, BASE_VIEW = 2.28, BASE_DIST = 3.67, EYE = .252;
export class StageCamera {
  readonly camera = new THREE.PerspectiveCamera(FOV, 16 / 9, .05, 420);
  private view = BASE_VIEW; private feet = .89; private started = false;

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
    const z = this.view / BASE_VIEW, c = this.camera;
    c.aspect = aspect; c.near = Math.max(.01, .05 * z); c.updateProjectionMatrix();
    c.position.set(0, this.view * EYE, BASE_DIST * z); c.rotation.set(0, 0, 0);
    const horizon = this.feet - EYE; c.projectionMatrix.elements[9] = 2 * horizon - 1;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.updateMatrixWorld();
  }
  /** Metres visible top to bottom at Tessa's depth. */
  get visibleHeight() { return this.view; }
}
