import * as THREE from 'three';
import { NEUTRAL_FACE, type FaceParams } from './face';
import { MOODS, type Mood, type PoseName } from './reactions';
import type { Joint } from './rig';
import { SOLE, type Tessa } from './tessa';
import type { Shape } from '../sim/simulation';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
import { ballOf } from '../sim/ball';
const { damp, clamp, lerp } = THREE.MathUtils;
const X = V(1), Y = V(0, 1), Z = V(0, 0, 1);

interface ArmGoal { p: THREE.Vector3; pole: THREE.Vector3; fingers: THREE.Vector3; palm: THREE.Vector3; curl: number; index: number }
export interface Direction {
  pose: PoseName; mood: Mood;
  /** World-space point she looks at. */
  look: THREE.Vector3;
  talking: boolean;
  /** 0..1 while the bottle is at her lips. */
  tip: number;
  /** How unsteady she is (0..1). */
  wobble: number;
  calm: boolean;
  /** How far she must duck to fit under intact structure, in character units. */
  duck: number;
}

export class Animator {
  readonly bottle = { position: V(), quaternion: new THREE.Quaternion(), scale: 1 };
  private poses = new Map<PoseName, number>([['rest', 1]]);
  private face: FaceParams = { ...NEUTRAL_FACE };
  private lastHead = V(0, 1.5, 0);
  private capeLift = { L: 0, R: 0 }; private yaw = 0; private eyePitch = 0; private duck = 0; private pitch = 0; private t = 0;
  private blinkAt = 2; private blink = 0; private dir: Direction;
  private hands: Record<'L' | 'R', { f0: THREE.Vector3; n0: THREE.Vector3; inv: THREE.Quaternion; curl: THREE.Vector3; fingers: Joint[][] }>;
  private relaxed: Record<'L' | 'R', THREE.Vector3>;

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
    const fast = d.pose === 'sip' || d.pose === 'hold' ? 9 : 5.5;
    if (!this.poses.has(d.pose)) this.poses.set(d.pose, 0);
    let sum = 0; for (const [k, w] of this.poses) { const n = damp(w, k === d.pose ? 1 : 0, fast, dt); if (n < .002 && k !== d.pose) this.poses.delete(k); else { this.poses.set(k, n); sum += n; } }
    const W = (p: PoseName) => (this.poses.get(p) ?? 0) / sum;

    // -------------------------------------------------- proportions
    rig.resetPose(); rig.resetShape();
    const ball = ballOf(shape.inflate), plump = shape.plump, swell = shape.inflate <= 1 ? shape.inflate : Math.pow(shape.inflate, .6), m = shape.muscle, heft = shape.heft > 1 ? Math.pow(shape.heft, .75) : shape.heft, fat = Math.max(0, heft), glass = [shape.glassTop, shape.glassLow], f = Math.min(1, shape.inflate), rub = shape.rubber, legs = shape.legs * (1 + rub * .07 * (1 + Math.sin(t * 2.6)) * still), limb = { armL: shape.armL, armR: shape.armR, legL: shape.legL, legR: shape.legR }, shortLeg = Math.min(limb.legL, limb.legR);
    for (const S of ['L', 'R'] as const) {
      const arm = limb[`arm${S}`], leg = limb[`leg${S}`], ph = S === 'L' ? 0 : 1.9;
      by['hand' + S].grow = shape.hands; by['foot' + S].grow = shape.feet; by['thigh' + S].grow = leg; by['upperArm' + S].grow = arm;
      by['thigh' + S].length = by['shin' + S].length = legs; by['upperArm' + S].length = by['forearm' + S].length = shape.arms * (1 + rub * (.22 + .20 * Math.sin(t * 3.3 + ph) * still));
      const thin = .12 * Math.min(1, rub);
      by['upperArm' + S].girth = 1 + .26 * m + .95 * swell + 1.9 * plump - thin + (heft > 0 ? .36 : .14) * heft; by['forearm' + S].girth = 1 + .24 * m + .70 * swell + 1.6 * plump - thin + (heft > 0 ? .28 : .12) * heft; by['thigh' + S].girth = 1 + .16 * m + .80 * swell + .70 * plump + (heft > 0 ? .34 : .13) * heft; by['shin' + S].girth = 1 + .16 * m + .65 * swell + 1.15 * plump + (heft > 0 ? .26 : .12) * heft; by['clavicle' + S].girth = 1 + .20 * m;
      by['hand' + S].grow *= 1 + .12 * Math.min(m, 3) + .30 * plump; by['foot' + S].grow *= 1 + .16 * plump;
      // Arms sit on the shoulders of the ball, legs come out of the bottom of it.
      const o = S === 'L' ? 1 : -1, a = by['upperArm' + S], h = by['thigh' + S];
      a.shift.set(o * (.032 * m + .036 * fat), .004 * m, 0); a.shift.lerp(V(o * ball.wide * .80 - a.rest.x, ball.middle + ball.tall * .50 - a.rest.y, 0), ball.blend); h.shift.set(o * (ball.blend * ball.wide * .10 + .075 * plump + .008 * m + .026 * fat + .010 * glass[1]), -ball.raise - .05 * plump, 0);
    }
    by.hips.girth = 1 + .06 * m; by.spine.girth = 1 + .03 * m; by.waist.girth = 1 + .02 * m; by.chest.girth = 1 + .12 * m; by.upperChest.girth = 1 + .16 * m; by.neck.girth = 1 + .22 * m + .12 * f + .16 * heft; by.head.grow = shape.head; by.head.shift.y = .055 * (shape.head - 1); by.tail1.shift.z = -ball.blend * Math.max(0, ball.wide - .13);
    this.tessa.body.uniforms.uBallA.value.set(ball.blend, ball.middle, ball.tall); this.tessa.body.uniforms.uBallB.value.set(ball.wide, 0); this.tessa.body.uniforms.uBuild.value.set(m <= 1 ? 1.45 * m : 1.45 + (m - 1) * .7, heft); this.tessa.body.uniforms.uGlass.value.set(glass[0], glass[1]); this.tessa.gloss.value = Math.min(1, plump * 1.5);
    const cat = Math.max(shape.cat, .001); by.catEarL.grow = by.catEarR.grow = by.tail1.grow = cat; this.tessa.setCat(shape.cat > .01);

    this.duck = damp(this.duck, clamp(d.duck, 0, .20), 6, dt); const duck = this.duck;

    // -------------------------------------------------- stance: hips follow leg length and foot size, feet stay planted
    const on = this.tessa.visibleGarments, ankle0 = by.footL.rest.y, ankleOf = (S: 'L' | 'R') => (ankle0 + (on[`boot${S}`] ? SOLE : 0)) * shape.feet * limb[`leg${S}`], ankleY = shortLeg === limb.legL ? ankleOf('L') : ankleOf('R');
    const air = clamp(lift / .12, 0, 1), tip = clamp(shape.buoyancy / .3, 0, 1) * (1 - air), heel = tip * .32, toeBall = .105 * shape.feet, heavy = clamp(-shape.buoyancy - .15, 0, 1.2);
    const breathe = Math.sin(t * 1.7) * .0028, sway = Math.sin(t * .62) * .007 * still, wob = d.wobble * still;
    const legRise = (by.thighL.rest.y - ankle0) * (legs * shortLeg - 1), liftAnkle = ankleY * Math.cos(heel) + toeBall * Math.sin(heel);
    rig.hipShift.set(sway + Math.sin(t * 5.1) * .016 * wob, liftAnkle - ankle0 + legRise + ball.raise - .006 - duck * .42 - heavy * .045 - wob * .018 * (1 + Math.sin(t * 7.3)) * .5, Math.sin(t * 4.3) * .010 * wob - duck * .35);

    // -------------------------------------------------- gaze: eyes lead, then head, then a little torso
    const local = d.look.clone().applyMatrix4(rig.root.clone().invert()).sub(this.lastHead);
    const wantYaw = clamp(Math.atan2(local.x, Math.max(local.z, .15)), -.95, .95), wantPitch = clamp(Math.atan2(local.y, Math.hypot(local.x, local.z)), -.72, .6);
    this.yaw = damp(this.yaw, wantYaw, 5, dt); this.eyePitch = damp(this.eyePitch, wantPitch, 9, dt); this.pitch = damp(this.pitch, Math.max(wantPitch * .8, -.30), 5, dt);      // looking down is mostly done with the eyes, so the hat never covers her face
    const sip = W('sip') * d.tip, shy = W('cheeks');
    const E = (j: Joint, x: number, y: number, z: number) => j.q.setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
    const hipTilt = sway * 1.2; E(by.hips, 0, this.yaw * .06, hipTilt);
    E(by.spine, breathe + duck * 1.5 + .02 * W('inspectHands'), this.yaw * .05, -hipTilt * .6 + Math.sin(t * 4.7) * .02 * wob);
    E(by.waist, 0, this.yaw * .05, -hipTilt * .5); E(by.chest, duck * 1.3 + breathe * 1.5 - sip * .05 + shy * .05, this.yaw * .06, Math.sin(t * 3.9) * .02 * wob); E(by.upperChest, 0, this.yaw * .03, 0);
    const down = this.pitch * .72, nod = d.talking ? Math.sin(t * 6.3) * .015 : 0;
    E(by.neck, -down * .40 - sip * .14 + shy * .06, this.yaw * .22, 0);
    E(by.head, -down * .60 - duck * 2.3 - sip * .20 + nod + shy * .08 + this.face.blush * .02, this.yaw * .36, Math.sin(t * .8) * .012 + W('think') * .06 - W('hairLock') * .08 + shy * .07);
    by.hat.q.setFromAxisAngle(X, -Math.abs(this.pitch) * .42 - duck * .5);      // tips back so the brim never hides her face
    const tense = clamp(this.face.browSad, 0, 1) * .05; by.clavicleL.q.setFromAxisAngle(Z, -.02 + tense + shy * .10 + W('guard') * .08 + breathe * 3); by.clavicleR.q.setFromAxisAngle(Z, .02 - tense - shy * .10 - W('guard') * .08 - breathe * 3);
    rig.solve();

    // -------------------------------------------------- legs
    const stance = Math.max(.086, .046 * shape.feet + .012) + W('balance') * .02 + .055 * f + .02 * m + heavy * .02 + ball.blend * ball.wide * .10 + .085 * plump + .030 * fat + .008 * glass[1];
    for (const S of ['L', 'R'] as const) {
      const s = S === 'L' ? 1 : -1, dangle = air * (.02 + Math.sin(t * 1.9 + s) * .012);
      const p = V(s * lerp(stance * (.5 + .5 * limb[`leg${S}`]), .07, air), ankleOf(S) * Math.cos(heel) + toeBall * Math.sin(heel) - air * .015 + dangle, by.footL.rest.z - air * (.05 + .02 * s) + (1 - Math.cos(heel)) * toeBall);
      rig.ik(by['thigh' + S], by['shin' + S], by['foot' + S], p, V(s * .14, 0, 1));
      rig.orient(by['foot' + S], new THREE.Quaternion().setFromEuler(new THREE.Euler(heel + air * .62, s * lerp(.13, .04, air), 0, 'YXZ')));
      if (!on[`boot${S}`]) for (let i = 1; i <= 5; i++) by['toe' + i + S].q.setFromAxisAngle(X, -heel * .9 + air * .3);
    }

    // -------------------------------------------------- bottle, then arms
    this.placeBottle(W('sip') / Math.max(W('sip') + W('hold'), 1e-3), d.tip);
    for (const S of ['L', 'R'] as const) {
      const g: ArmGoal = { p: V(), pole: V(), fingers: V(), palm: V(), curl: 0, index: 0 };
      for (const [name] of this.poses) { const w = W(name), a = this.goal(name, S, shape); g.p.addScaledVector(a.p, w); g.pole.addScaledVector(a.pole, w); g.fingers.addScaledVector(a.fingers, w); g.palm.addScaledVector(a.palm, w); g.curl += a.curl * w; g.index += a.index * w; }
      // Wrists slide around the hips and skirt instead of cutting through them while poses blend.
      const e = (g.p.x / (.205 * by.hips.girth)) ** 2 + (g.p.z / (.185 * by.hips.girth)) ** 2, hy = g.p.y - rig.hipShift.y; if (e < 1 && e > 1e-4 && hy > .55 && hy < 1.10) { const o = 1 / Math.sqrt(e); g.p.x *= o; g.p.z *= o; }
      // A bigger middle keeps her hands outside it.
      { const y = g.p.y - rig.hipShift.y, b = Math.exp(-(((y - .985) / .16) ** 2)), bust = glass[0] * Math.exp(-(((y - 1.21) / .07) ** 2)), hip = glass[1] * Math.exp(-(((y - .875) / .10) ** 2)), rx = .165 * (1 + fat * (.26 + .30 * b) + .26 * hip) + .035, rz = rx * .85 + .062 * fat * b + .042 * bust;
        const q = Math.hypot(g.p.x / rx, g.p.z / rz); if ((fat > .05 || glass[0] + glass[1] > .05) && q < 1 && q > 1e-3 && y > .55 && y < 1.36) { g.p.x /= q; g.p.z /= q; } }
      // Too round to fold her arms: they stick out and paddle.
      const stuck = Math.max(THREE.MathUtils.smoothstep(shape.inflate, .22, .60), Math.min(1, plump * 1.2)) * (S === 'R' ? 1 - W('sip') - W('hold') : 1);
      if (stuck > 0) { const o = S === 'L' ? 1 : -1, A = by['upperArm' + S], paddle = Math.sin(t * 2.3 + (S === 'L' ? 0 : 1.3)) * .07, r = A.restLength * 2 * A.length * A.grow; g.p.lerp(A.P.clone().add(V(o * .86 * r, (-.20 + paddle) * r, .24 * r)), stuck); g.pole.lerp(V(0, -.5, -1), stuck); g.fingers.lerp(V(o, -.10 + paddle, .22), stuck); g.palm.lerp(V(0, -1, .2), stuck); g.curl = lerp(g.curl, .16, stuck); g.index = lerp(g.index, .10, stuck); }
      rig.ik(by['upperArm' + S], by['forearm' + S], by['hand' + S], g.p, g.pole);
      const H = this.hands[S]; if (g.fingers.lengthSq() < 1e-4) g.fingers.set(0, -1, 0);
      rig.orient(by['hand' + S], basis(g.fingers, g.palm).multiply(H.inv));
      H.fingers.forEach((chain, fi) => chain.forEach((j, k) => {
        const c = fi === 0 ? g.curl * .35 : (fi === 1 ? g.index : g.curl) * (1 + fi * .04) + Math.sin(t * 1.3 + fi) * .02;
        j.q.setFromAxisAngle(H.curl, c * [.75, 1.05, .8][k]);
      }));
      // The capelet lifts with the upper arm but lags behind it.
      const dir = V().copy(by['forearm' + S].P).sub(by['upperArm' + S].P).applyQuaternion(by.upperChest.R.clone().invert()); dir.z *= .5; const out = S === 'L' ? 1 : -1; dir.x = out * Math.max(out * dir.x, .13 + .25 * f); dir.normalize();   // cloth never folds across the chest
      this.capeLift[S] = damp(this.capeLift[S], this.relaxed[S].angleTo(dir), 8, dt);
      by['cape' + S].q.slerpQuaternions(new THREE.Quaternion(), new THREE.Quaternion().setFromUnitVectors(this.relaxed[S], dir), .80);
    }

    // -------------------------------------------------- hair, hat, tail: secondary motion
    rig.solve();
    this.lastHead.copy(by.head.P);
    const headRel = by.head.R.clone().invert(), growHair = this.hairStretch(shape, lift), piled = Math.max(0, shape.hair / growHair - 1) * .22;
    for (const nm of ['hairB', 'hairL', 'hairR']) for (let k = 1; k <= 4; k++) {
      const j = by[nm + k]; j.length = k < 3 ? 1 : growHair; j.girth = k < 3 ? 1 : 1 + (growHair - 1) * .07 + piled;   // only the free-hanging part lengthens, then it thickens
      const w = (k - 1) * still, ph = nm === 'hairB' ? 0 : nm === 'hairL' ? 1.4 : 2.7;
      const over = k === 2 && nm !== 'hairB' ? this.capeLift[nm === 'hairL' ? 'L' : 'R'] * .42 : 0;       // front locks ride over a lifted capelet
      E(j, -over + Math.sin(t * 1.1 + ph - k * .5) * .010 * w, 0, Math.sin(t * .9 + ph - k * .6) * .013 * w);
      if (k === 1) j.q.premultiply(new THREE.Quaternion().slerp(headRel, .75));        // long hair hangs rather than turning rigidly
    }
    for (let k = 1; k <= 6; k++) E(by['tail' + k], 0, Math.sin(t * 2.1 - k * .55) * .10 * still, Math.sin(t * 1.6 - k * .6) * .13 * still);
    const twitch = Math.max(0, Math.sin(t * 2.7) - .93) * 5; by.catEarL.q.setFromAxisAngle(Z, twitch * .5); by.catEarR.q.setFromAxisAngle(Z, -Math.max(0, Math.sin(t * 1.9 + 2) - .94) * 3);
    rig.solve();
    this.expression(dt, d);
  }

  /** Room overhead squashes the hat instead of letting it pass through a sound beam. `room` is in character units. */
  fitHat(room: number) { const h = this.tessa.rig.by.hat; h.length = clamp((room - h.P.y - .02) / .235, .55, 1); }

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
    const { rig } = this.tessa, by = rig.by, s = S === 'L' ? 1 : -1, sh = by['upperArm' + S].P, G = shape.hands * (S === 'L' ? shape.armL : shape.armR), k = G - 1, f = Math.min(1, shape.inflate), m = Math.min(4, shape.muscle), reachOf = by['upperArm' + S].length * by['upperArm' + S].grow;
    const chest = (x: number, y: number, z: number) => rig.point(by.upperChest, V(x, y, z)), head = (x: number, y: number, z: number) => rig.point(by.head, V(x, y, z));
    const A = (p: THREE.Vector3, pole: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, curl: number, index = curl): ArgT => ({ p, pole, fingers, palm, curl, index });
    // Enlarged hands need more clearance; every goal backs the wrist off along the fingers by the extra hand length.
    const reach = (g: ArgT, amount = .085) => { g.p.addScaledVector(g.fingers.clone().normalize(), -k * amount); return g; };
    const rest = () => A(sh.clone().add(V(s * (.062 + k * .055 + f * .20 + m * .05), -.478 * reachOf, .035 + k * .02)), V(s * .35, 0, -1), V(s * .05, -1, .10), V(-s, 0, -.28), .34, .22);
    switch (name) {
      case 'think': return S === 'R' ? reach(A(head(-.052 - k * .02, -.105, .100), V(-.55, -1, .12), V(.42, .86, -.10), V(.35, .12, -.93), 1.05, .16), .10) : A(sh.clone().add(V(-.04 + k * .06, -.33, .19 + k * .04)), V(1, -.45, -.35), V(-1, .12, .12), V(0, .2, -1), .45);
      case 'inspectHands': return reach(A(chest(s * (.125 + k * .075), -.085, .27 + k * .05), V(s * .8, -1, -.1), V(s * .10, 1, .22), V(-s * .18, .15, -1), .16 + .05 * Math.sin(this.t * 3)), .075);
      case 'cheeks': return reach(A(head(s * (.084 + k * .03), -.108, .112), V(s * .75, -1, -.1), V(-s * .10, 1, .02), V(-s, .05, -.35), .22), .085);
      case 'balance': return A(sh.clone().add(V(s * (.30 - k * .02), -.285 + Math.sin(this.t * 4.2 + s) * .035 * (.4 + this.dir.wobble), .10)), V(s * .2, -.6, -1), V(s, -.05, .30), V(0, -1, .15), .14);
      case 'clasp': return A(rig.point(by.spine, V(s * (.052 + k * .075), .060, .215 + k * .06)), V(s, -.1, -.35), V(-s * .75, -.62, .22), V(-s * .15, .1, -1), .40);
      case 'holdSkirt': return A(sh.clone().add(V(s * (.035 + k * .05), -.44, .13)), V(s, 0, -.5), V(-s * .15, -1, .05), V(-s * .5, 0, -1), .25);
      case 'fist': return S === 'R' ? A(chest(-.10 - k * .06, -.12, .24), V(-.8, -1, -.1), V(.25, 1, .15), V(.55, .1, -1), 1.55) : rest();
      case 'guard': return reach(A(chest(s * (.070 + k * .06), -.055, .215), V(s * .8, -1, 0), V(-s * .20, 1, .12), V(-s * .75, 0, -.6), 1.15), .06);
      case 'hairLock': return S === 'R' ? reach(A(chest(-.115, -.045, .235), V(-.8, -1, 0), V(.10, .75, .35), V(.25, .1, -1), .85, .7), .08) : rest();
      case 'hold': case 'sip': {
        if (S === 'L') return name === 'sip' ? A(chest(.045, -.20, .19), V(1, -.5, -.3), V(-.8, .2, .3), V(0, .1, -1), .45) : A(sh.clone().add(V(.03, -.36, .17)), V(1, -.4, -.4), V(-.7, .1, .6), V(0, 1, 0), .3);
        const q = this.bottle.quaternion, up = V(0, 1, 0).applyQuaternion(q), f = V(.42, 0, .90).applyQuaternion(q), n = V(.90, 0, -.42).applyQuaternion(q);
        return A(this.bottle.position.clone().addScaledVector(up, .062).addScaledVector(f, -.078 * G).addScaledVector(n, -.036 * G), V(-.8, -1, .05), f, n, .98 / Math.sqrt(G));
      }
      default: return rest();
    }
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
      const run = Math.sin(t * 2.3) > -.55 ? 1 : .15, m = Math.max(0, Math.sin(t * 13) * .6 + Math.sin(t * 8.1) * .4) * run; want.open = Math.max(want.open * .45, .08 + m * .46); want.wobble *= .35; want.press = 0; want.pucker = Math.max(want.pucker * .6, .35 * Math.max(0, Math.sin(t * 5.2)) * run); }
    const ease = (v: number) => 1 - Math.exp(-v * dt), rate = (k: keyof FaceParams) => (k === 'blush' || k === 'gloss' ? 2.6 : k === 'sweat' ? 3.4 : k === 'lookX' || k === 'lookY' ? 19 : k === 'open' && d.talking ? 24 : k.startsWith('brow') ? 7.5 : 10);
    for (const k of Object.keys(f) as (keyof FaceParams)[]) f[k] += (want[k] - f[k]) * ease(rate(k));
    // Uneasy blinks come close together, often in pairs.
    if (t > this.blinkAt) { this.blink = 1; this.blinkAt = t + (Math.random() < uneasy * .45 ? .26 : (2.4 + Math.random() * 3) / (1 + uneasy * 1.1)); }
    this.blink = Math.max(0, this.blink - dt * 6.5); const c = Math.sin(Math.min(1, this.blink) * Math.PI);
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
