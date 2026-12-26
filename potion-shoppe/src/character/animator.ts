import * as THREE from 'three';
import { NEUTRAL_FACE, type FaceParams } from './face';
import { MOODS, type Mood, type PoseName } from './reactions';
import type { Joint } from './rig';
import { SOLE, type Tessa } from './tessa';
import type { Shape } from '../sim/simulation';
import { LOW, hipsIn, upright, type Low, type Posture, type Stance } from '../sim/stance';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
import { ballOf, brawn, footSize, handSize, headOn } from '../sim/ball';
const { damp, clamp, lerp } = THREE.MathUtils;
const X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
const m3 = new THREE.Matrix3();

interface ArmGoal { p: THREE.Vector3; pole: THREE.Vector3; fingers: THREE.Vector3; palm: THREE.Vector3; curl: number; index: number }
export interface Direction {
  pose: PoseName; mood: Mood;
  /** World-space point she looks at. */
  look: THREE.Vector3;
  talking: boolean;
  /** How loud her recorded voice is just now, 0..1, or null when only the bubble speaks. */
  voice?: number | null;
  /** 0..1 while the bottle is at her lips. */
  tip: number;
  /** How unsteady she is (0..1). */
  wobble: number; /** 0..1: she shrinks back from what is in her hand. */ dread?: number; /** 0..1: the shudder after a swallow. */ wince?: number;
  calm: boolean;
  /** How far she must duck to fit under intact structure, in character units. */
  duck: number;
  /** 0..1 for each seated or kneeling position, and what her arms do when they have nothing else to do. */
  posture?: Posture; stance?: Stance;
}

export class Animator {
  readonly bottle = { position: V(), quaternion: new THREE.Quaternion(), scale: 1 };
  private poses = new Map<PoseName, number>([['rest', 1]]);
  /** Where each pose is heading; the pose itself follows a moment behind. */ private easing = new Map<PoseName, number>();
  /** Which way each elbow points, following its goal smoothly. */ private elbow = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  private face: FaceParams = { ...NEUTRAL_FACE };
  private lastHead = V(0, 1.5, 0);
  private capeLift = { L: 0, R: 0 }; private yaw = 0; private eyePitch = 0; private duck = 0; private pitch = 0; private t = 0;
  /** 1 while nothing covers her thighs but the shorts. */ private bare = 0; private blinkAt = 2; private blink = 0; private dir: Direction;
  private hands: Record<'L' | 'R', { f0: THREE.Vector3; n0: THREE.Vector3; inv: THREE.Quaternion; curl: THREE.Vector3; fingers: Joint[][] }>;
  private relaxed: Record<'L' | 'R', THREE.Vector3>;

  /** How far each long arm leaves its elbow, in her own units. */ readonly bend = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  constructor(private tessa: Tessa) {
    const by = tessa.rig.by, mk = (S: 'L' | 'R') => {
      const h = by['hand' + S].rest, f0 = by['middle1' + S].rest.clone().sub(h).normalize();
      const across = by['index1' + S].rest.clone().sub(by['pinky1' + S].rest);
      const n0 = V().crossVectors(f0, across).normalize(); if (S === 'R') n0.negate();       // points out of the palm
      const curl = V().crossVectors(f0, n0).normalize();
      return { f0, n0, inv: basis(f0, n0).invert(), curl, fingers: ['thumb', 'index', 'middle', 'ring', 'pinky'].map((f) => [1, 2, 3].map((k) => by[f + k + S])) };
    };
    this.hands = { L: mk('L'), R: mk('R') };
    this.relaxed = { L: V(.13, -.98, .02).normalize(), R: V(-.13, -.98, .02).normalize() };
    this.dir = { pose: 'rest', mood: 'neutral', look: V(0, 1.5, 4), talking: false, tip: 0, wobble: 0, calm: false, duck: 0 };
  }

  update(dt: number, shape: Shape, lift: number, d: Direction) {
    this.t += dt; this.dir = d;
    const { rig } = this.tessa, by = rig.by, t = this.t, still = d.calm ? .25 : 1;
    const fast = d.pose === 'sip' || d.pose === 'hold' ? 6.5 : 5;
    if (!this.poses.has(d.pose)) this.poses.set(d.pose, 0);
    // Each pose eases in as well as out. A nearly straight arm folds sharply for a small movement of the hand, so a sudden start would snap the elbow.
    let sum = 0; for (const [k, w] of this.poses) { const goal = damp(this.easing.get(k) ?? w, k === d.pose ? 1 : 0, fast * 1.6, dt), n = damp(w, goal, fast * 1.6, dt); if (n < .002 && k !== d.pose) { this.poses.delete(k); this.easing.delete(k); } else { this.poses.set(k, n); this.easing.set(k, goal); sum += n; } }
    const W = (p: PoseName) => (this.poses.get(p) ?? 0) / sum;

    // -------------------------------------------------- proportions
    rig.resetPose(); rig.resetShape();
    const ball = ballOf(shape.inflate), plump = shape.plump, swell = shape.inflate <= 1 ? shape.inflate : Math.pow(shape.inflate, .6), m = brawn(shape.muscle), rise = footSize(shape.feet), heft = shape.heft > 1 ? Math.pow(shape.heft, .75) : shape.heft, fat = Math.max(0, heft), glass = [shape.glassTop, shape.glassLow], f = Math.min(1, shape.inflate), rub = shape.rubber, legs = shape.legs * (1 + rub * .07 * (1 + Math.sin(t * 2.6)) * still), limb = { armL: shape.armL, armR: shape.armR, legL: shape.legL, legR: shape.legR }, shortLeg = Math.min(limb.legL, limb.legR);
    for (const S of ['L', 'R'] as const) {
      const arm = limb[`arm${S}`], leg = limb[`leg${S}`], ph = S === 'L' ? 0 : 1.9;
      by['hand' + S].grow = handSize(shape.hands); by['foot' + S].grow = rise; by['thigh' + S].grow = leg; by['upperArm' + S].grow = arm;
      by['thigh' + S].length = by['shin' + S].length = legs; by['upperArm' + S].length = by['forearm' + S].length = shape.arms * (1 + rub * (.22 + .20 * Math.sin(t * 3.3 + ph) * still));
      const thin = .12 * Math.min(1, rub) - .22 * THREE.MathUtils.smoothstep(shape.arms, 1.3, 3.2);
      by['upperArm' + S].girth = 1 + .25 * m + .95 * swell + 1.9 * plump - thin + (heft > 0 ? .36 : .14) * heft; by['forearm' + S].girth = 1 + .27 * m + .70 * swell + 1.6 * plump - thin + (heft > 0 ? .28 : .12) * heft; by['thigh' + S].girth = 1 + .17 * m + .80 * swell + .70 * plump + .13 * Math.min(0, heft); by['shin' + S].girth = 1 + .22 * m + .65 * swell + 1.15 * plump + .12 * Math.min(0, heft); by['clavicle' + S].girth = 1 + .20 * m;
      // Past the first bottle her arms grow with the ball, in the proportions they have on it then; only thicker, they would fold up into boxes. Her hands grow a little less.
      const whole = Math.pow(Math.max(1, shape.inflate), .6); if (whole > 1) { const over = .95 * (swell - 1), A = by['upperArm' + S], B = by['forearm' + S]; A.grow *= whole; A.girth -= over; B.girth -= over * .70 / .95; by['hand' + S].grow *= Math.pow(whole, -.35); }
      by['hand' + S].grow *= 1 + .12 * Math.min(m, 3) + .30 * plump; by['foot' + S].grow *= 1 + .16 * plump;
      // Arms sit on the shoulders of the ball, legs come out of the bottom of it.
      const o = S === 'L' ? 1 : -1, a = by['upperArm' + S], h = by['thigh' + S];
      a.shift.set(o * (.036 * m + .036 * fat), .004 * m, 0); a.shift.lerp(V(o * ball.wide * .80 - a.rest.x, ball.middle + ball.tall * .50 - a.rest.y, 0), ball.blend); h.shift.set(o * (ball.blend * ball.wide * .10 + .075 * plump + .008 * m + .026 * fat + .010 * glass[1]), -ball.raise - .05 * plump, 0);
    }
    by.hips.girth = 1 + .13 * m * (1 - ball.blend);      // the ball hangs from this bone and already has its full size
    by.spine.girth = 1 + .10 * m; by.waist.girth = 1 + .10 * m; by.chest.girth = 1 + .21 * m; by.upperChest.girth = 1 + .23 * m; by.neck.girth = 1 + .22 * m + .12 * f + .16 * heft; { const H = shape.head * headOn(shape.inflate); by.head.grow = H; by.neck.girth *= headOn(shape.inflate); by.head.shift.y = .055 * (H - 1); } by.tail1.shift.z = -ball.blend * Math.max(0, ball.wide - .13);
    this.tessa.body.uniforms.uBallA.value.set(ball.blend, ball.middle, ball.tall); this.tessa.body.uniforms.uBallB.value.set(ball.wide, 0); this.tessa.body.uniforms.uBuild.value.set(shape.muscle <= 1 ? 1.35 * m : 1.35 + .85 * (1 - Math.exp(1 - shape.muscle)), heft); this.tessa.body.uniforms.uFoot.value = Math.max(1, rise); this.tessa.body.uniforms.uGlass.value.set(glass[0], glass[1]); this.tessa.gloss.value = Math.min(1, plump * 1.5);
    const cat = Math.max(shape.cat, .001); by.tail1.grow = cat;
    this.tessa.setCat(shape.cat > .01);

    this.duck = damp(this.duck, clamp(d.duck, 0, .20), 6, dt); const duck = this.duck;

    // -------------------------------------------------- stance: hips follow leg length and foot size, feet stay planted
    const on = this.tessa.visibleGarments, ankle0 = by.footL.rest.y, ankleOf = (S: 'L' | 'R') => (ankle0 + (on[`boot${S}`] ? SOLE : 0)) * rise * limb[`leg${S}`], ankleY = shortLeg === limb.legL ? ankleOf('L') : ankleOf('R');
    const air = clamp(lift / .12, 0, 1), tip = clamp(shape.buoyancy / .3, 0, 1) * (1 - air), heel = tip * .32, toeBall = .105 * footSize(shape.feet), heavy = clamp(-shape.buoyancy - .15, 0, 1.2);
    const breathe = Math.sin(t * 1.7) * .0028, sway = Math.sin(t * .62) * .007 * still, wob = d.wobble * still;
    // Seated and kneeling positions: how much of each, and of standing.
    const ease = (v: number) => v * v * (3 - 2 * v), low = d.posture ?? upright(), lo = {} as Posture; let down_ = 0, pass = 0, on_ = 0;
    // Nobody sinks straight into sitting: she bends down over her feet first, then gets onto the floor, and comes up the same way.
    const onto = (v: number, from: number) => ease(clamp((v - from) / (1 - from), 0, 1));
    for (const p of LOW) if (p !== 'crouch') { lo[p] = onto(low[p], .36); on_ += lo[p]; pass = Math.max(pass, ease(Math.min(low[p] / .46, 1))); }
    lo.crouch = Math.max(ease(low.crouch), pass) * (1 - Math.min(1, on_)); this.passing = Math.max(0, lo.crouch - ease(low.crouch)); down_ = Math.min(1, on_ + lo.crouch); { const over = on.tights && (on.skirt || this.tessa.meshesOf('tights').includes('trousers')); this.bare = d.calm ? +!over : damp(this.bare, +!over, 5, dt); this.tessa.low = down_; this.tessa.lower.value = down_ * this.bare; } this.lo = lo; this.low = down_;
    const jointY = by.thighL.rest.y, legH = (by.thighL.rest.y - ankle0) * legs * shortLeg + ankleY;
    const legRise = (by.thighL.rest.y - ankle0) * (legs * shortLeg - 1), liftAnkle = ankleY * Math.cos(heel) + toeBall * Math.sin(heel);
    rig.hipShift.set(sway + Math.sin(t * 5.1) * .016 * wob, liftAnkle - ankle0 + legRise + ball.raise - .006 - duck * .42 - heavy * .045 - wob * .018 * (1 + Math.sin(t * 7.3)) * .5, Math.sin(t * 4.3) * .010 * wob - duck * .35 * (1 - down_));
    if (down_ > 0) { let y = 0; for (const p of LOW) y += lo[p] * (hipsIn(p, shape, legH) - jointY + breathe * .5); rig.hipShift.y = rig.hipShift.y * (1 - down_) + y; rig.hipShift.x -= .02 * lo.sit; rig.hipShift.z -= this.passing * (by.thighL.rest.z + .10 * legs - by.footL.rest.z); }
    { // Her weight arrives a moment after her hips do: the upper body gives, then recovers.
      const y = rig.hipShift.y, g = this.give; let left = Math.min(dt, .2); const v = dt > 1e-4 ? clamp((y - g.y) / dt, -3, 3) : 0, push = clamp((v - g.v) * (down_ > 0 && down_ < 1 || Math.abs(g.x) > .001 ? 1 : 0), -1.2, 1.2) * still; g.y = y; g.v = v; g.dx -= push * .55;
      while (left > 1e-5) { const h = Math.min(left, 1 / 60); g.dx += (-95 * g.x - 9 * g.dx) * h; g.x += g.dx * h; left -= h; } g.x = clamp(g.x, -.12, .12); if (d.calm) g.x = g.dx = 0; }

    // -------------------------------------------------- weight: nobody stands on both legs alike for long. One hip carries her, the other knee softens, the shoulders answer.
    const w = this.weight, easy = still * (1 - down_) * (1 - air) * (1 - clamp(duck * 12, 0, 1)) * (1 - ball.blend) * clamp(1 - plump * 2 - fat * .5 - m * .35 - glass[1] * .4 - wob * 2, 0, 1) * clamp(2.2 - rise, 0, 1) * clamp(1 - Math.abs(limb.legL / limb.legR - 1) * 8, 0, 1);
    if (t > w.next) { w.side = w.side > 0 ? -1 : 1; w.much = .55 + Math.random() * .45; w.next = t + 5 + Math.random() * 6; }
    { const to = w.side * w.much, was = w.at; w.v += ((to - w.at) * 9 - w.v * 5.4) * Math.min(dt, .05); w.at += w.v * Math.min(dt, .05); if (dt > .2) { w.at = to; w.v = 0; } w.moving = damp(w.moving, clamp(Math.abs(w.at - was) / Math.max(dt, 1e-4) * .9, 0, 1), 10, dt); }
    const lean = w.at * easy, tilt = lean * .098, dread = (d.dread ?? 0) * (1 - ball.blend), wince = (d.wince ?? 0) * (1 - ball.blend);
    rig.hipShift.x += lean * .037 * legs; rig.hipShift.y -= .0074 * easy * legs; rig.hipShift.z -= (dread * .016 + lean * lean * .004) * (1 - down_) * legs;

    // -------------------------------------------------- while it is happening: a swelling middle tips her from foot to foot, growing muscle comes in surges she braces against
    const c = this.change; if (dt > 1e-4) {
      const speed = (now: number, was: number, full: number) => (dt > .2 ? 0 : clamp(Math.abs(now - was) / dt / full, 0, 1)); if (c.swell < 0) { c.swell = shape.inflate; c.brawn = shape.muscle; c.foot = shape.feet; c.skull = shape.head; }
      c.tipping = damp(c.tipping, speed(shape.inflate, c.swell, .22) * (shape.inflate > .15 ? 1 : 0), speed(shape.inflate, c.swell, .22) > c.tipping ? 5 : 1.1, dt); c.surging = damp(c.surging, speed(shape.muscle, c.brawn, .25), 4, dt); c.stepping = damp(c.stepping, shape.scale > 0 ? speed(shape.feet, c.foot, .30) : 0, 5, dt); c.nodding = damp(c.nodding, speed(shape.head, c.skull, .25), speed(shape.head, c.skull, .25) > c.nodding ? 5 : 1.2, dt);
      c.swell = shape.inflate; c.brawn = shape.muscle; c.foot = shape.feet; c.skull = shape.head;
    }
    const ground = still * (1 - down_) * (1 - air), tipping = c.tipping * ground, stepping = c.stepping * ground * (1 - ball.blend), stamp = Math.sin(t * 4.4) * stepping, heavyHead = c.nodding * still, rock = Math.sin(t * 3.7) * tipping, surge = Math.max(0, Math.sin(t * 5.2)) ** 2 * c.surging * still;
    rig.hipShift.x += (rock * .058 - stamp * .034) * legs; rig.hipShift.y -= (tipping * .010 + Math.abs(rock) * .008 + surge * .030 * (1 - down_)) * legs;

    // -------------------------------------------------- gaze: eyes lead, then head, then a little torso
    const local = d.look.clone().applyMatrix4(rig.root.clone().invert()).sub(this.lastHead);
    const wantYaw = clamp(Math.atan2(local.x, Math.max(local.z, .15)), -.95, .95), wantPitch = clamp(Math.atan2(local.y, Math.hypot(local.x, local.z)), -.72, .6);
    this.yaw = damp(this.yaw, wantYaw, 5, dt); this.eyePitch = damp(this.eyePitch, wantPitch, 9, dt); this.pitch = damp(this.pitch, Math.max(wantPitch * .8, -.30), 5, dt);      // looking down is mostly done with the eyes, so the hat never covers her face
    const sip = W('sip') * d.tip, shy = W('cheeks');
    const E = (j: Joint, x: number, y: number, z: number) => j.q.setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
    const hipTilt = sway * 1.2; E(by.hips, 0, this.yaw * .06 + .62 * lo.sit - lean * .05, hipTilt + tilt - rock * .14 + stamp * .03);
    const curlUp = lo.knees * .20 + lo.crouch * .30 + lo.crossed * .07, side = lo.sit * .10;
    const give = this.give.x; E(by.spine, curlUp - give - tipping * .045 + surge * .120 - dread * .050 + wince * .085 + breathe + duck * 1.5 * (1 - down_ * .4) + .02 * W('inspectHands'), this.yaw * .05 - .20 * lo.sit, -hipTilt * .6 - tilt * .80 + rock * .10 - Math.sin(t * 2.6 - .9) * .05 * heavyHead + Math.sin(t * 4.7) * .02 * wob);
    E(by.waist, curlUp * .5, this.yaw * .05 - .20 * lo.sit, -hipTilt * .5 - tilt * .62 - side * .6); E(by.chest, curlUp * .6 + duck * 1.3 + breathe * 1.5 - sip * .05 + shy * .05, this.yaw * .06 - .16 * lo.sit, Math.sin(t * 3.9) * .02 * wob); E(by.upperChest, wince * .05 - dread * .03 - surge * .17, this.yaw * .03 + lean * .03, -tilt * .20);
    const down = this.pitch * .72, nod = d.talking ? Math.sin(t * 6.3) * .015 : 0;
    E(by.neck, -down * .40 - sip * .14 + shy * .06 - dread * .06 + wince * .05, this.yaw * .22, tilt * .30 + rock * .06 + Math.sin(t * 2.6) * .10 * heavyHead);
    E(by.head, -curlUp * 1.5 + give * .5 - down * .60 - duck * 2.3 - sip * .20 + nod + shy * .08 + this.face.blush * .02 + dread * .10 + wince * .16 + tipping * .09 + surge * .17, this.yaw * .36 + wince * Math.sin(t * 21) * .055, Math.sin(t * .8) * .012 + W('think') * .06 - W('hairLock') * .08 + shy * .07 + tilt * .5 + Math.sin(t * 2.6 - .5) * .13 * heavyHead);
    by.hat.q.setFromAxisAngle(X, -Math.abs(this.pitch) * .42 - duck * .5);      // tips back so the brim never hides her face
    const tense = clamp(this.face.browSad, 0, 1) * .05; by.clavicleL.q.setFromAxisAngle(Z, -.02 + tense + shy * .10 + W('guard') * .08 + breathe * 3 + (dread * .5 + wince + surge * .8) * .17); by.clavicleR.q.setFromAxisAngle(Z, .02 - tense - shy * .10 - W('guard') * .08 - breathe * 3 - (dread * .5 + wince + surge * .8) * .17);
    rig.solve();

    // -------------------------------------------------- legs
    const stance = Math.max(.086, .046 * rise + .012) + W('balance') * .02 + .055 * f + .02 * m + heavy * .02 + ball.blend * ball.wide * .10 + .085 * plump + .030 * fat + .008 * glass[1];
    for (const S of ['L', 'R'] as const) {
      const s = S === 'L' ? 1 : -1, dangle = air * (.02 + Math.sin(t * 1.9 + s) * .012);
      const p = V(s * lerp(stance * (.5 + .5 * limb[`leg${S}`]), .07, air), ankleOf(S) * Math.cos(heel) + toeBall * Math.sin(heel) - air * .015 + dangle, by.footL.rest.z - air * (.05 + .02 * s) + (1 - Math.cos(heel)) * toeBall);
      const pole = V(s * .14, 0, 1), flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(heel + air * .62, s * lerp(.13, .04, air), 0, 'YXZ'));
      { const free = Math.max(0, -lean * s); p.x += s * free * .024; p.z += free * .062; p.y += Math.max(0, stamp * s) * .085 * legs; p.z += Math.max(0, stamp * s) * .030 * legs; p.y += w.moving * easy * (w.side === -s ? .022 : .004); pole.x += s * free * (.24 + .10 * Math.sin(t * .83)); flat.multiply(new THREE.Quaternion().setFromAxisAngle(Y, s * free * (.26 + .07 * Math.sin(t * .47)))); }
      if (down_ > 0) {
        p.multiplyScalar(1 - down_); pole.multiplyScalar(1 - down_); const swing = on_ * (1 - on_) * 4 * (lo.crouch > 0 ? 1 : 0), late = (S === 'L' ? .10 : -.10) * swing;      // one leg swings out before the other
        for (const q of LOW) { const w = lo[q] <= 0 ? 0 : q === 'crouch' ? lo[q] + late : lo[q] - late * lo[q] / Math.max(on_, 1e-4); if (w > 0) { const g = this.leg(q, S, legs * limb[`leg${S}`], shape); p.addScaledVector(g.p, w); pole.addScaledVector(g.pole, w); } }
        p.y += swing * (S === 'R' ? .045 : .03) * legs * shortLeg;
      }
      rig.ik(by['thigh' + S], by['shin' + S], by['foot' + S], p, pole);
      // Folded under her, a foot follows the shin with its toes pointed; planted, it stays flat.
      const point = lo.sit * 1.05 + lo.crossed * .75 + lo.kneel * 1.45, trail = Math.min(1, lo.sit + lo.crossed + lo.kneel); if (trail > 0) flat.slerp(by['shin' + S].R.clone().multiply(new THREE.Quaternion().setFromAxisAngle(X, point / trail)), trail);
      rig.orient(by['foot' + S], flat);
      if (!on[`boot${S}`]) for (let i = 1; i <= 5; i++) by['toe' + i + S].q.setFromAxisAngle(X, -heel * .9 + air * .3);
    }

    // -------------------------------------------------- bottle, then arms
    this.placeBottle(W('sip') / Math.max(W('sip') + W('hold'), 1e-3), d.tip);
    for (const S of ['L', 'R'] as const) {
      const g: ArmGoal = { p: V(), pole: V(), fingers: V(), palm: V(), curl: 0, index: 0 };
      const arm = by['upperArm' + S], fore = by['forearm' + S], l1 = arm.restLength * arm.length * arm.grow, l2 = fore.restLength * fore.length * fore.grow; let bend = 0;
      for (const [name] of this.poses) { const w = W(name), a = this.goal(name, S, shape); if (name !== 'sip' && name !== 'hold') { const big = handSize(shape.hands) * limb[`arm${S}`], q = clamp((big - 1.7) / 1.1, 0, 1); if (q > 0) { const r = this.rested(S, big); a.p.lerp(r.p, q); a.pole.lerp(r.pole, q); a.fingers.lerp(r.fingers, q); a.palm.lerp(r.palm, q); a.curl = lerp(a.curl, r.curl, q); a.index = lerp(a.index, r.index, q); } }
        if (ball.blend > 0 && name !== 'sip' && name !== 'hold' && name !== 'rest') { const r = this.goal('rest', S, shape), q = ball.blend * .9; a.p.lerp(r.p, q); a.pole.lerp(r.pole, q); a.fingers.lerp(r.fingers, q); a.palm.lerp(r.palm, q); a.curl = lerp(a.curl, r.curl, q); } bend += w * Math.acos(clamp((a.p.distanceToSquared(arm.P) - l1 * l1 - l2 * l2) / (2 * l1 * l2), -1, 1)); g.p.addScaledVector(a.p, w); g.pole.addScaledVector(a.pole, w); g.fingers.addScaledVector(a.fingers, w); g.palm.addScaledVector(a.palm, w); g.curl += a.curl * w; g.index += a.index * w; }
      // Between poses it is the bend of the elbow that blends, not the distance to the hand, so a straight arm never snaps.
      if (this.poses.size > 1) { const to = g.p.clone().sub(arm.P), reach = Math.sqrt(Math.max(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(bend), 1e-6)); if (to.lengthSq() > 1e-6) g.p.copy(arm.P).add(to.setLength(reach)); }
      // Wrists slide around the hips and skirt instead of cutting through them while poses blend.
      const e = (g.p.x / (.205 * by.hips.girth)) ** 2 + (g.p.z / (.185 * by.hips.girth)) ** 2, hy = g.p.y - rig.hipShift.y; if (e < 1 && e > 1e-4 && hy > .55 && hy < 1.10) { const o = 1 / Math.sqrt(e); g.p.x *= o; g.p.z *= o; }
      // A bigger middle keeps her hands outside it.
      { const y = g.p.y - rig.hipShift.y, b = Math.exp(-(((y - .985) / .16) ** 2)), bust = glass[0] * Math.exp(-(((y - 1.21) / .07) ** 2)), hip = glass[1] * Math.exp(-(((y - .875) / .10) ** 2)), rx = .165 * (1 + fat * (.26 + .30 * b) + .26 * hip) + .035, rz = rx * .85 + .062 * fat * b + .042 * bust;
        const q = Math.hypot(g.p.x / rx, g.p.z / rz); if ((fat > .05 || glass[0] + glass[1] > .05) && q < 1 && q > 1e-3 && y > .55 && y < 1.36) { g.p.x /= q; g.p.z /= q; } }
      // Longer arms hang down beside a long skirt, which is widest at the hem, and never vanish behind it.
      if (on.skirt && this.tessa.meshesOf('skirt').includes('skirt_long')) {
        const y = by.hips.rest.y - (by.hips.P.y - g.p.y) / legs - .12, k = THREE.MathUtils.smoothstep(by['upperArm' + S].length, 1.03, 1.25) * THREE.MathUtils.smoothstep(.92 - y, 0, .12) * (1 - down_), rx = (.165 + .25 * clamp(.95 - y, 0, .62)) * by.hips.girth + .055, q = Math.hypot(g.p.x / rx, (g.p.z - .02) / (rx * .9));
        if (k > 0 && q < 1) { const o = S === 'L' ? 1 : -1, z = g.p.z - .02, side = Math.sqrt(Math.max(0, 1 - (z / (rx * .9)) ** 2)) * rx; g.p.x = lerp(g.p.x, o * Math.max(side, o * g.p.x), k); g.pole.lerp(V(o, 0, -.5), k * .7); }
      }
      // Too round to fold her arms: they stick out and paddle.
      const stuck = Math.max(THREE.MathUtils.smoothstep(shape.inflate, .22, .60), Math.min(1, plump * 1.2)) * (S === 'R' ? 1 - W('sip') - W('hold') : 1);
      // Arms out for balance, one up as the other goes down; and fists that close with each surge.
      if (tipping > .01) { const up = (S === 'L' ? 1 : -1) * Math.sin(t * 3.7 + .5); g.p.y += (up * .24 + .03) * tipping * (l1 + l2) * 1.6; g.p.z += Math.cos(t * 3.7) * .03 * tipping * (S === 'L' ? 1 : -1); g.curl = lerp(g.curl, .06, tipping); }
      if (surge > .01) { g.p.y -= .13 * surge; g.p.x += (S === 'L' ? 1 : -1) * .085 * surge; g.curl = lerp(g.curl, 1, surge); g.index = lerp(g.index, 1, surge); }
      if (stuck > 0) { const o = S === 'L' ? 1 : -1, A = by['upperArm' + S], paddle = Math.sin(t * 2.3 + (S === 'L' ? 0 : 1.3)) * .07, r = A.restLength * 2 * A.length * A.grow; g.p.lerp(A.P.clone().add(V(o * .86 * r, (-.20 + paddle) * r, .24 * r)), stuck); g.pole.lerp(V(0, -.5, -1), stuck); g.fingers.lerp(V(o, -.10 + paddle, .22), stuck); g.palm.lerp(V(0, -1, .2), stuck); g.curl = lerp(g.curl, .16, stuck); g.index = lerp(g.index, .10, stuck); }
      // Arms longer than she is tall loop out to the sides, and her hands rest on the floor just outside her feet, where they can be seen.
      { const o = S === 'L' ? 1 : -1, A = by['upperArm' + S], B = by['forearm' + S], U = A.P.distanceTo(B.P), F = B.P.distanceTo(by['hand' + S].P), h = A.P.y, r = .035 + .03 * handSize(shape.hands) * limb[`arm${S}`] - lift, long = (U + F) / Math.max(h, .1), w = THREE.MathUtils.smoothstep(long, .95, 1.5) * (1 - stuck) * (1 - ball.blend) * (S === 'R' ? 1 - W('sip') - W('hold') : 1);
        if (w > 0) { const P = V(o * (.34 + .10 * Math.min(1, long - 1)), r, .24), to = V(-o * .30, 0, .95).normalize();
          g.p.lerp(P, w); const t = P.clone().sub(A.P), D = t.length(), out = V(o, -.32 / Math.max(1, l1), -.14 / Math.max(1, l1)); t.divideScalar(D); g.pole.lerp(out, w);
          // How far down the loop hangs is settled by the length of the forearm: it sags, but never through the floor.
          const side = out.addScaledVector(t, -out.dot(t)).normalize(), low = Math.max(r + .10, (h + r) / 2 - .32 * l1), c = clamp((low - h - side.y * l1) / t.y, -.6 * l1, .6 * l1); B.length *= lerp(1, clamp(Math.sqrt(Math.max(l1 * l1 + D * D - 2 * D * c, .01)) / l2, .8, 1.3), w * THREE.MathUtils.smoothstep(shape.arms, 2, 4));
         
          g.fingers.lerp(to.clone().add(V(0, -.12, 0)), w); g.palm.lerp(V(0, -1, .1), w); g.curl = lerp(g.curl, .16, w); g.index = lerp(g.index, .10, w); } }
      // Hanging hands stop at the floor: the wrist stays a hand's length above it and the elbow goes out instead.
      { const f = g.fingers.clone().normalize(), need = .03 + .185 * handSize(shape.hands) * limb[`arm${S}`] * Math.max(0, -f.y) - lift, d = need - g.p.y; if (d > 0) { g.p.y = need; g.pole.lerp(V(S === 'L' ? 1 : -1, 0, -.4), THREE.MathUtils.smoothstep(d, 0, .15)); } }
      { const e = this.elbow[S], want = g.pole.clone().normalize(); if (e.lengthSq() < .5 || d.calm) e.copy(want); else e.lerp(want, 1 - Math.exp(-11 * dt)).normalize(); }
      rig.ik(by['upperArm' + S], by['forearm' + S], by['hand' + S], g.p, this.elbow[S]);
      const bow = this.tessa.body.uniforms[S === 'L' ? 'uBowL' : 'uBowR'].value;
      { const A = by['upperArm' + S], B = by['forearm' + S], long = Math.max(THREE.MathUtils.smoothstep(A.length, 1.25, 2.4), ball.blend); { const u = this.tessa.body.uniforms.uReach.value, k = S === 'L' ? 0 : 1; u.setComponent(k, Math.max(1, A.length / A.girth)); u.setComponent(k + 2, Math.max(1, B.length / B.girth)); const v = this.tessa.body.uniforms, L = by['thigh' + S]; v.uStride.value.setComponent(k, Math.max(1, L.length / L.girth)); if (!k) { v.uKneeAt.value.copy(by.shinL.rest); v.uThighDir.value.copy(by.thighL.dir); v.uShinDir.value.copy(by.shinL.dir); } } bow.copy(A.P).addScaledVector(B.P, -2).add(by['hand' + S].P).multiplyScalar(long); (this.bend[S]).copy(bow); bow.applyMatrix3(m3.setFromMatrix4(rig.root)); }      // the bones carry her size and any squashing, so the bend has to as well
      const H = this.hands[S]; if (g.fingers.lengthSq() < 1e-4) g.fingers.set(0, -1, 0);
      this.wrist(S, basis(g.fingers, g.palm).multiply(H.inv));
      H.fingers.forEach((chain, fi) => chain.forEach((j, k) => {
        const c = fi === 0 ? g.curl * .35 : (fi === 1 ? g.index : g.curl) * (1 + fi * .04) + Math.sin(t * 1.3 + fi) * .02;
        j.q.setFromAxisAngle(H.curl, c * [.80, 1.0, .55][k]);
      }));
      // The capelet lifts with the upper arm but lags behind it.
      const dir = V().copy(by['forearm' + S].P).addScaledVector(bow, .25).sub(by['upperArm' + S].P).applyQuaternion(by.upperChest.R.clone().invert()); dir.z *= .5; const out = S === 'L' ? 1 : -1; dir.x = out * Math.max(out * dir.x, .13 + .25 * f); dir.normalize();   // cloth never folds across the chest
      this.capeLift[S] = damp(this.capeLift[S], this.relaxed[S].angleTo(dir), 8, dt);
      by['cape' + S].q.slerpQuaternions(new THREE.Quaternion(), new THREE.Quaternion().setFromUnitVectors(this.relaxed[S], dir), .46);
    }

    // -------------------------------------------------- hair, hat, tail: secondary motion
    rig.solve();
    this.lastHead.copy(by.head.P);
    const headRel = by.head.R.clone().invert(), growHair = this.hairStretch(shape, lift), piled = Math.max(0, shape.hair / growHair - 1) * .22, short = clamp((by.hairB1.P.y + lift) * .92 / (.62 * shape.head * headOn(shape.inflate)), .12, 1);      // a giant head does not drag its hair along the floor
    for (const nm of ['hairB', 'hairL', 'hairR']) for (let k = 1; k <= 4; k++) {
      const j = by[nm + k]; j.length = (k < 3 ? 1 : growHair) * (k > 1 ? short : 1); j.girth = k < 3 ? 1 : 1 + (growHair - 1) * .07 + piled;   // only the free-hanging part lengthens, then it thickens
      const w = (k - 1) * still, ph = nm === 'hairB' ? 0 : nm === 'hairL' ? 1.4 : 2.7;
      const over = k === 2 && nm !== 'hairB' ? this.capeLift[nm === 'hairL' ? 'L' : 'R'] * .42 + .5 * THREE.MathUtils.smoothstep(shape.inflate, .5, 1) : 0;       // front locks ride over a lifted capelet
      E(j, -over + Math.sin(t * 1.1 + ph - k * .5) * .010 * w, 0, Math.sin(t * .9 + ph - k * .6) * .013 * w);
      if (k === 1) j.q.premultiply(new THREE.Quaternion().slerp(headRel, .75));        // long hair hangs rather than turning rigidly
    }
    for (let k = 1; k <= 6; k++) E(by['tail' + k], 0, Math.sin(t * 2.1 - k * .55) * .10 * still, Math.sin(t * 1.6 - k * .6) * .13 * still);
    this.ears(t, cat);
    rig.solve();
    this.expression(dt, d);
  }

  /** Room overhead squashes the hat instead of letting it pass through a sound beam. `room` is in character units. */
  fitHat(room: number) { const h = this.tessa.rig.by.hat; h.length = clamp((room - h.P.y - .02) / .30, .50, 1); }

  /** With the hat on, the ears stand on the brim outside the band and end where they meet it. Without it they sit on her head, and big ones lean apart. */
  private ears(t: number, cat: number) {
    const by = this.tessa.rig.by, hat = this.tessa.meshes.hat_cloth.visible, more = clamp(cat - 1, 0, 3), out = hat ? 0 : .16 * more ** .7;
    for (const [S, s, y, a, b, lean, twitch] of [['L', 1, 1.5838, -.12, .19, .06, Math.max(0, Math.sin(t * 2.7) - .93) * 2.5], ['R', -1, 1.539, .416, .18, .27, -Math.max(0, Math.sin(t * 1.9 + 2) - .94) * 3]] as const) {
      const j = by[`catEar${S}`], wide = .030 + .040 * Math.max(0, cat - .8), cut = this.tessa.brim[`uBrim${S}`].value; j.grow = cat; j.q.setFromAxisAngle(Z, (hat ? lean : -s * out) + twitch);
      if (!hat) { j.shift.set(s * .010 * more, -.010 * more, 0); cut.set(0, 0, 0, 0); continue; }
      const at = y + a * (s * (.080 + wide) - s * .150) - b * .010;      // the brim's height there: y at 15 cm out, a and b its slopes
      j.shift.set(s * wide, at - 1.56 - .004 * cat, 0); const n = V(-a, 1, -b).applyQuaternion(j.q.clone().invert()); cut.set(n.x, n.y, n.z, .004 + .003 / cat);
    }
  }

  /** Turns the hand to `want` the way an arm does it: the forearm takes most of the twist, and the wrist bends no further than a wrist can. */
  private wrist(S: 'L' | 'R', want: THREE.Quaternion) {
    const { rig } = this.tessa, F = rig.by['forearm' + S], H = rig.by['hand' + S], rel = F.R.clone().invert().multiply(want), along = rel.x * F.dir.x + rel.y * F.dir.y + rel.z * F.dir.z;
    let turn = 2 * Math.atan2(along, rel.w); if (turn > Math.PI) turn -= 2 * Math.PI; if (turn < -Math.PI) turn += 2 * Math.PI;
    const roll = new THREE.Quaternion().setFromAxisAngle(F.dir, clamp(turn * .6, -1.25, 1.25)); F.q.multiply(roll); rig.solveJoint(F);
    const twist = new THREE.Quaternion().setFromAxisAngle(F.dir, turn), swing = rel.multiply(twist.clone().invert()); if (swing.w < 0) swing.set(-swing.x, -swing.y, -swing.z, -swing.w);
    const bend = 2 * Math.acos(Math.min(1, swing.w)), most = 1.22, k = bend > .9 ? (.9 + (most - .9) * (1 - Math.exp(-(bend - .9) / (most - .9)))) / bend : 1; if (k < 1) swing.slerpQuaternions(new THREE.Quaternion(), swing.clone(), k);
    rig.orient(H, F.R.clone().multiply(roll.invert()).multiply(swing).multiply(twist));
  }

  private hairStretch(shape: Shape, lift: number) {
    const top = 1.26 + this.tessa.rig.hipShift.y, floorAt = (top - .03 + lift) / .28;     // hair stops at the floor
    return Math.min(shape.hair, Math.max(1, floorAt));
  }

  private placeBottle(sip: number, tip: number) {
    const { rig } = this.tessa, head = rig.by.head, chest = rig.by.upperChest, h = .165; this.bottle.scale = .44;
    const hold = rig.point(chest, V(-.045, -.10, .265)), lips = rig.point(head, V(0, -.0185, .090));
    const qHold = new THREE.Quaternion().setFromAxisAngle(X, -.08), qSip = head.R.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y, -.80)).multiply(new THREE.Quaternion().setFromAxisAngle(X, -lerp(1.15, 1.72, tip)));
    this.bottle.quaternion.slerpQuaternions(qHold, qSip, sip);
    const mouth = hold.clone().add(V(0, h, 0)).lerp(lips, sip);
    this.bottle.position.copy(mouth).sub(V(0, h, 0).applyQuaternion(this.bottle.quaternion));
  }

  private goal(name: PoseName, S: 'L' | 'R', shape: Shape): ArmGoal {
    const { rig } = this.tessa, by = rig.by, s = S === 'L' ? 1 : -1, sh = by['upperArm' + S].P, G = handSize(shape.hands) * (S === 'L' ? shape.armL : shape.armR), k = G - 1, f = Math.min(1, shape.inflate), m = Math.min(4, shape.muscle), broad = .09 * Math.min(1, Math.max(0, shape.glassLow) + .6 * Math.max(0, shape.heft)), reachOf = by['upperArm' + S].length * by['upperArm' + S].grow;
    const chest = (x: number, y: number, z: number) => rig.point(by.upperChest, V(x, y, z)), head = (x: number, y: number, z: number) => rig.point(by.head, V(x, y, z));
    const A = (p: THREE.Vector3, pole: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, curl: number, index = curl): ArgT => ({ p, pole, fingers, palm, curl, index });
    // Enlarged hands need more clearance; every goal backs the wrist off along the fingers by the extra hand length.
    const reach = (g: ArgT, amount = .085) => { g.p.addScaledVector(g.fingers.clone().normalize(), -k * amount); return g; };
    // On the ball her arms stick out to the sides.
    const out = ballOf(shape.inflate).blend, rest = () => { const g = loose(); if (out <= 0) return g; const h = A(sh.clone().add(V(s * .47 * reachOf, -.20 * reachOf + Math.sin(this.t * 1.7 + s) * .012, .07)), V(s * .1, -.3, -1), V(s, -.30, .12), V(0, -1, .1), .12); g.p.lerp(h.p, out); g.pole.lerp(h.pole, out); g.fingers.lerp(h.fingers, out); g.palm.lerp(h.palm, out); g.curl += (h.curl - g.curl) * out; g.index += (h.index - g.index) * out; return g; };
    const loose = () => A(sh.clone().add(V(s * (.062 + k * .055 + f * .20 + m * .05), -.478 * reachOf, .035 + k * .02)), V(s * .35, 0, -1), V(s * .05, -1, .10), V(-s, 0, -.28), .24, .16);
    const easy = (): ArgT => {
      // Nothing in particular to do: her hands go where they would in this position.
      const g = this.idle(this.dir.stance ?? 'stand', s, k, rest, A); if (this.low <= 0) return g; const w = 1 - this.low; g.p.multiplyScalar(w); g.pole.multiplyScalar(w); g.fingers.multiplyScalar(w); g.palm.multiplyScalar(w); g.curl *= w; g.index *= w;
      for (const q of LOW) { const v = this.lo[q]; if (v <= 0) continue; const h = this.lap(q, s, k, A); g.p.addScaledVector(h.p, v); g.pole.addScaledVector(h.pole, v); g.fingers.addScaledVector(h.fingers, v); g.palm.addScaledVector(h.palm, v); g.curl += h.curl * v; g.index += h.index * v; } return g;
    };
    switch (name) {
      case 'think': return S === 'R' ? reach(A(head(-.030 - k * .02 - .03 * Math.min(1, m), -.150, .146 + .03 * Math.min(1, m)), V(-.75 - 1.1 * Math.min(2, m), -1, .10 + .5 * Math.min(2, m)), V(.24, .97, -.02), V(.80, -.18, -.58), 1.45, .30), .10) : easy();
      case 'inspectHands': return reach(A(chest(s * (.125 + k * .075), -.085, .27 + k * .05), V(s * .8, -1, -.1), V(s * .10, 1, .22), V(-s * .18, .15, -1), .16 + .05 * Math.sin(this.t * 3)), .075);
      case 'cheeks': return reach(A(head(s * (.092 + k * .03 + .05 * Math.min(1, m)), -.122, .094 + .03 * Math.min(1, m)), V(s * (.75 + 1.1 * Math.min(2, m)), -1, -.1 + .5 * Math.min(2, m)), V(s * .04, 1, -.10), V(-s, .05, -.45), .20), .085);
      case 'balance': return A(sh.clone().add(V(s * (.30 - k * .02), -.285 + Math.sin(this.t * 4.2 + s) * .035 * (.4 + this.dir.wobble), .10)), V(s * .2, -.6, -1), V(s, -.05, .30), V(0, -1, .15), .14);
      case 'clasp': return S === 'L' ? A(rig.point(by.spine, V(.082 + k * .075, .040 + broad, .176 + k * .04 + broad * .3)), V(1, -.1, -.35), V(-.92, -.40, .0), V(-.02, .1, -1), .24) : A(rig.point(by.spine, V(-.074 - k * .075, .056 + broad, .246 + k * .09 + broad * .3)), V(-1, -.1, -.35), V(.93, -.36, -.02), V(.02, .1, -1), .12);      // one hand lies over the other
      case 'holdSkirt': return A(sh.clone().add(V(s * (.035 + k * .05), -.44, .13)), V(s, 0, -.5), V(-s * .15, -1, .05), V(-s * .5, 0, -1), .25);
      case 'fist': return S === 'R' ? A(chest(-.10 - k * .06, -.12, .24), V(-.8, -1, -.1), V(.25, 1, .15), V(.55, .1, -1), 1.55) : easy();
      case 'guard': return reach(A(chest(s * (.070 + k * .06), -.055, .215), V(s * .8, -1, 0), V(-s * .20, 1, .12), V(-s * .75, 0, -.6), 1.15), .06);
      case 'hairLock': return S === 'R' ? reach(A(chest(-.115, -.045, .235), V(-.8, -1, 0), V(.10, .75, .35), V(.25, .1, -1), .85, .7), .08) : easy();
      case 'hold': case 'sip': {
        if (S === 'L') return name === 'sip' ? A(chest(.045, -.20, .19), V(1, -.5, -.3), V(-.8, .2, .3), V(0, .1, -1), .45) : A(sh.clone().add(V(.03, -.36, .17)), V(1, -.4, -.4), V(-.7, .1, .6), V(0, 1, 0), .3);
        const q = this.bottle.quaternion, up = V(0, 1, 0).applyQuaternion(q), f = V(.42, 0, .90).applyQuaternion(q), n = V(.90, 0, -.42).applyQuaternion(q);
        return A(this.bottle.position.clone().addScaledVector(up, .062).addScaledVector(f, -.078 * G).addScaledVector(n, -.036 * G), V(-.8, -1, .05), f, n, .98 / Math.sqrt(G));
      }
      case 'brace': return reach(A(head(s * (.150 + k * .04), .215, .055), V(s, -.5, .1), V(s * .62, .42, -.66), V(0, 1, .25), .16), .05);
      default: return easy();
    }
  }
  private lo: Posture = upright(); low = 0;
  /** 0..1 while she bends down on her way to or from the floor. */ private passing = 0;
  /** How fast she is swelling, gaining muscle, and growing in the feet and head right now, smoothed. */ private change = { swell: -1, brawn: 0, tipping: 0, surging: 0, foot: 1, skull: 1, stepping: 0, nodding: 0 };
  /** Which leg carries her: +1 her left, -1 her right. */ private weight = { side: 1, much: .8, at: .5, v: 0, next: 6, moving: 0 };
  /** How far her upper body gives under her own weight, on a spring. */ private give = { x: 0, dx: 0, y: 0, v: 0 };
  /** The same for sitting with both feet to one side. */ get sideways() { return this.tessa.meshes.skirt_long.visible ? this.lo.sit : 0; }
  /** How far a long skirt has to cover crossed legs, 0 without one. */ get tented() { const t = this.tessa; return t.meshes.skirt_long.visible ? this.lo.crossed : 0; }
  /** Where a foot goes and which way the knee points in a low position. Lengths follow her legs. */
  private leg(p: Low, S: 'L' | 'R', L: number, shape: Shape): { p: THREE.Vector3; pole: THREE.Vector3 } {
    const by = this.tessa.rig.by, s = S === 'L' ? 1 : -1, hip = by['thigh' + S].P, y = .052 * by['shin' + S].girth, F = footSize(shape.feet), sole = by.footL.rest.y * F;
    switch (p) {
      case 'sit': return S === 'L' ? { p: V(hip.x + .50 * L, y, hip.z - .06 * L), pole: V(.62, .22, .9) } : { p: V(hip.x + .56 * L, y, hip.z + .14 * L), pole: V(.42, .30, 1) };
      case 'crossed': return { p: V(-s * (.13 - .05 * this.tented - .17 * this.tented * clamp(footSize(shape.feet) - 1, 0, 1.4)) * L, y + (S === 'L' ? .055 : 0), hip.z + ((S === 'L' ? .24 : .32) - .05 * this.tented) * L), pole: V(s, .30, .55) };
      case 'knees': return { p: V(s * .065 * Math.max(1, F * .8), sole, hip.z + .33 * L), pole: V(s * .04, 1, .35) };
      case 'kneel': { const at = .058 * by['shin' + S].girth, A = by['shin' + S].rest.distanceTo(by['thigh' + S].rest) * L, B = by['foot' + S].rest.distanceTo(by['shin' + S].rest) * L; return { p: V(s * .066, at, hip.z + Math.sqrt(Math.max(.01, A * A - (hip.y - at) ** 2)) - B), pole: V(-s * .03, -.35, 1) }; }
      case 'crouch': return { p: V(s * .072 * Math.max(1, F * .8), sole, hip.z + .10 * L), pole: V(s * .02 - .22, .3, 1) };
    }
  }
  /** Hands too big to hold up: they hang beside her, and once they reach the floor they rest on it, spread away from her. */
  private rested(S: 'L' | 'R', big: number): ArgT {
    const by = this.tessa.rig.by, s = S === 'L' ? 1 : -1, sh = by['upperArm' + S].P, up = by['upperArm' + S], y = Math.max(.05 * big, sh.y - .40 * up.length * up.grow), long = .172 * big, down = clamp((y - .02 * big) / long, 0, 1), flat = Math.sqrt(1 - down * down);
    return { p: V(sh.x + s * (.16 + .035 * Math.min(big, 6)), y, sh.z + .03 + .02 * big), pole: V(s * .4, 0, -1), fingers: V(s * flat * .90, -down, flat * .44 + .04), palm: V(-s * down, -flat, -.12), curl: .16 + .10 * Math.sin(this.t * .9 + s) * .3, index: .12 };
  }
  /** Her hands in a low position. */
  private lap(p: Low, s: number, k: number, A: (p: THREE.Vector3, pole: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, curl: number, index?: number) => ArgT): ArgT {
    const by = this.tessa.rig.by, S = s > 0 ? 'L' : 'R', hip = by['thigh' + S].P, knee = by['shin' + S].P, foot = by['foot' + S].P, r = .085 * by['thigh' + S].girth, build = this.tessa.body.uniforms.uBuild.value.x * by['thigh' + S].girth,
      on = (t: number, up: number) => hip.clone().lerp(knee, t).add(V(0, up + k * .02 + build * (.022 * Math.exp(-(((t - .487) / .273) ** 2)) + .010 * Math.exp(-(((t - .82) / .107) ** 2))), 0));      // on top of the muscle, not in it
    switch (p) {
      case 'sit': return s > 0 ? A(on(.62, r + .02), V(s, -.2, -.6), V(-.45, -.18, .9), V(0, -1, -.1), .22) : A(hip.clone().add(V(-.20 - k * .04, .045, .06)), V(-.6, 0, -1), V(-.75, -.05, .65), V(0, -1, 0), .10);
      case 'crossed': {
        const long = THREE.MathUtils.smoothstep(by['thigh' + S].length, 1.1, 1.6), at = on(.80 / Math.max(1, by['thigh' + S].length / 1.5), r + .01 + .024 * this.tented), fingers = V(s * .35, -.25, .9);
        if (long > 0 && this.tented > .01) { const y = this.tessa.soft.lapAt(at.x, at.z), tip = this.tessa.soft.lapAt(at.x + s * .06, at.z + .13), w = long * this.tented; if (y !== null) { const ahead = tip ?? y; at.y = lerp(at.y, Math.max(y, ahead) + .040 + k * .02, w); fingers.y = lerp(-.25, clamp((ahead - y) / .14, -.4, .4) - .10, w); } }      // long legs hold the skirt up like a tent; her hands lie on it, not under it
        return A(at, V(s, -.3, -.7), fingers, V(0, -1, 0), .30);
      }
      case 'knees': return A(knee.clone().lerp(foot, .34).add(V(-s * (.030 + k * .02), .0, .105 + k * .02)), V(s, -.15, -.1), V(-s, -.10, .10), V(0, 0, -1), .35);
      case 'kneel': return A(on(.55, r + .012).add(V(-s * .012, 0, 0)), V(s, -.2, -.6), V(-s * .35, -.12, .95), V(0, -1, 0), .16);
      case 'crouch': return A(knee.clone().add(V(-s * .035, .055, .045)), V(s, -.5, -.2), V(-s * .8, -.35, .45), V(0, -1, -.2), .40);
    }
  }
  /** Her arms in the standing positions the player can choose. */
  private idle(p: Stance, s: number, k: number, rest: () => ArgT, A: (p: THREE.Vector3, pole: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, curl: number, index?: number) => ArgT): ArgT {
    const { rig } = this.tessa, by = rig.by, t = this.t;
    if (p === 'hips') return A(rig.point(by.hips, V(s * (.172 + k * .06) * 1, .085, .030)), V(s, -.05, -.35), V(-s * .30, -.35, .85), V(-s, 0, -.25), .55);
    if (p === 'wave' && s < 0) { const w = Math.sin(t * 5.4) * (this.dir.calm ? .06 : .20); return A(rig.point(by.upperChest, V(-.255 - k * .04 + w * .10, .190, .150)), V(-.8, -1, -.1), V(w - .12, 1, .05), V(.05, 0, 1), .10); }
    if (p === 'reach') return A(rig.point(by.upperChest, V(s * (.115 + k * .04), .560 * (by['upperArm' + (s > 0 ? 'L' : 'R')].length), .040)), V(s, 0, -.4), V(s * .10, 1, .05), V(0, .1, 1), .10);
    return rest();
  }

  /** Where her eyes have slipped off to, and until when. */
  private glance = { x: 0, y: 0, until: 0, next: 1.2 };
  private expression(dt: number, d: Direction) {
    const mood = MOODS[d.mood], want: FaceParams = { ...NEUTRAL_FACE }, f = this.face, t = this.t, uneasy = (mood.uneasy ?? 0) * (d.calm ? .35 : 1); for (const k of Object.keys(f) as (keyof FaceParams)[]) want[k] = mood[k] ?? want[k];
    want.lookX = clamp((Math.atan2(d.look.x, 3) + this.yaw * .4) * .9, -1, 1) * .55 + clamp(this.yaw * .6, -.45, .45); want.lookY = clamp(this.pitch * .6 + (this.eyePitch - this.pitch) * 1.8, -.85, .7);
    // The more uneasy she is, the less she can keep looking at one thing: her eyes slip aside or down, then come back.
    const g = this.glance; if (t > g.next) { const s = Math.random() < .5 ? -1 : 1; g.x = s * (.45 + Math.random() * .5); g.y = Math.random() < .65 ? -.25 - Math.random() * .45 : .1; g.until = t + .35 + Math.random() * (.5 + uneasy * .8); g.next = g.until + (.7 + Math.random() * 2.2) / (.35 + uneasy); }
    const away = t < g.until && uneasy > .05 ? Math.min(1, .35 + uneasy) : 0; want.lookX = clamp(lerp(want.lookX, g.x, away), -1, 1); want.lookY = clamp(lerp(want.lookY, g.y, away), -.9, .8); if (away) want.squint = Math.max(want.squint, .12);
    // Small shifts of brow and mouth, in steps so that a still face costs nothing to draw.
    if (!d.calm && uneasy > .05) { const n = Math.floor(t * 5), q = Math.sin(n * 2.4) * Math.sin(n * .73); want.browSad += q * .14 * uneasy; want.wobble *= 1 + q * .45; want.skew += Math.sin(Math.floor(t * .9) * 1.9) * .35 * uneasy; if (Math.sin(Math.floor(t * .7) * 4.1) > .35 && want.open < .2) want.press = Math.max(want.press, .75 * uneasy); }
    if (d.talking && d.mood !== 'drinking') {      // hesitant: words come in little runs with gaps between them
      const v = d.voice ?? null, run = v !== null ? Math.min(1, v * 3) : Math.sin(t * 2.3) > -.55 ? 1 : .15, m = v !== null ? Math.pow(v, .8) * (.86 + .14 * Math.sin(t * 17)) : Math.max(0, Math.sin(t * 13) * .6 + Math.sin(t * 8.1) * .4) * run; want.open = Math.max(want.open * .45, (v !== null ? .02 : .08) + m * .5); want.wobble *= .35; want.press = 0; want.pucker = Math.max(want.pucker * .6, .35 * Math.max(0, Math.sin(t * 5.2)) * run); }
    const ease = (v: number) => 1 - Math.exp(-v * dt), rate = (k: keyof FaceParams) => (k === 'blush' || k === 'gloss' ? 2.6 : k === 'sweat' ? 3.4 : k === 'lookX' || k === 'lookY' ? 19 : k === 'open' && d.talking ? 24 : k.startsWith('brow') ? 7.5 : 10);
    for (const k of Object.keys(f) as (keyof FaceParams)[]) f[k] += (want[k] - f[k]) * ease(rate(k));
    // Uneasy blinks come close together, often in pairs.
    if (t > this.blinkAt) { this.blink = 1; this.blinkAt = t + (Math.random() < uneasy * .45 ? .26 : (2.4 + Math.random() * 3) / (1 + uneasy * 1.1)); }
    this.blink = Math.max(0, this.blink - dt * 6.5); const c = THREE.MathUtils.smoothstep(Math.sin(Math.min(1, this.blink) * Math.PI), .2, .72);      // the lids snap shut and open: hardly a frame shows them half way
    this.tessa.face.draw({ ...f, blinkL: Math.max(f.blinkL, c), blinkR: Math.max(f.blinkR, c) });
  }
}
type ArgT = ArmGoal;

/** Orientation whose +Y runs along the fingers and +Z leaves the palm. */
function basis(f: THREE.Vector3, n: THREE.Vector3) {
  const y = f.clone().normalize(), z = n.clone().addScaledVector(y, -n.dot(y)); if (z.lengthSq() < 1e-6) z.copy(Math.abs(y.y) < .9 ? Y : X).addScaledVector(y, 0); z.normalize();
  const x = V().crossVectors(y, z).normalize(); z.crossVectors(x, y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
