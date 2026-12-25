/**
 * Keeps the picture moving on slower devices by drawing fewer pixels. Watches how long frames really take, steps the
 * resolution down when they are slow for a while, and carefully tries going back up when there is time to spare. If fewer
 * pixels make no difference (a phone saving power runs at a fixed 30 frames a second), it puts the sharpness back.
 */
export const STEPS = [1, .82, .66, .52];
export class Quality {
  private at = 0; private ms = 16; private slow = 0; private fast = 0; private patience = 12; private rest = 3;
  get scale() { return STEPS[this.at]; }
  /** `ms` between two frames. Returns true when the resolution should change. */
  frame(ms: number): boolean {
    if (!(ms > 0) || ms > 400) { this.rest = Math.max(this.rest, 1); return false; }        // the tab was away, or something was loading
    const s = ms / 1000; if (this.rest > 0) { this.rest -= s; this.ms = ms; return false; }
    this.ms += (ms - this.ms) * Math.min(1, s * 4);
    if (this.trial && (this.trial.left -= s) <= 0) { const { was } = this.trial; this.trial = null; if (this.ms > was * .88) { if (this.at < 2) { this.go(1); this.trial = { was, left: 1.2 }; return true; } this.hold = 90; return this.go(-this.at); } }
    this.hold = Math.max(0, this.hold - s); if (this.hold || this.trial) return false;
    this.slow = this.ms > 27 ? this.slow + s : Math.max(0, this.slow - s * 2); this.fast = this.ms < 18.5 ? this.fast + s : 0;
    if (this.slow > 1.2 && this.at < STEPS.length - 1) { if (this.fell) this.patience = Math.min(240, this.patience * 2); this.fell = true; const was = this.ms; this.go(1); this.trial = { was, left: 1.2 }; return true; }
    if (this.fast > this.patience && this.at > 0) return this.go(-1);
    return false;
  }
  private fell = false; private trial: { was: number; left: number } | null = null; private hold = 0;
  private go(by: number) { this.at += by; this.slow = this.fast = 0; this.rest = 1; return true; }
}
