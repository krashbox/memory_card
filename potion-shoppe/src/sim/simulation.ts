import type { Envelope } from './brews';
import { LOW, SETTLE, SLUMP, STANCES, canSit, hipsIn, isLow, upright, type Low, type Stance } from './stance';
import { isTimes, restOf, type Tuning } from './sandbox';
import { ADDED, CATALOG, MULTIPLIED, PROPORTIONS, byId, type Channel, type ComboId, type EffectSpec, type ModifierOp, type Added, type Multiplied, type Timing } from './catalog';
import { GARMENTS, STRAIN, TOES, freshOutfit, freshPiece, isHurt, strainOn, toeStrain, type GarmentId, type GarmentState } from './garments';
import { ballOf, footSize } from './ball';
import { OUTFITS, outfitById, type OutfitId } from './outfits';

/**
 * The whole game state, advanced only by `advance(dt)`. No rendering, timers or Date.
 *
 * Active effects are stored as records; the displayed shape is derived from them every time
 * it is asked for, so nothing compounds by accident and clearing the records IS the cure.
 */
export const BASE_HEIGHT = 1.6256;          // metres, 5 ft 4 in barefoot
/** Share of standing height between hip joint and ankle, and below the ankle, and from chin to crown (measured on the rig). Her head grows up from the chin. */
export const LEG_SPAN = 0.759, ANKLE = 0.070, HEAD_SPAN = 0.216;
export const FT = 0.3048;
/** Wings this many times their usual size push out the beam, the ceiling and the roof. */
const WINGS = { beam: 8.2, ceiling: 9.1, roof: 9.3 };
export const LANDMARKS = { door: 7 * FT, rack: 8 * FT, beam: 11 * FT, ceiling: 13 * FT, peak: 20 * FT };

/**
 * How far each change can go. These are set by what the numbers and the renderer survive, not by what looks sensible:
 * past a few times her own size, parts pass through each other. A dose past a limit is still recorded and still counts.
 */
export const LIMITS: Record<Channel, [number, number]> = {
  scale: [1e-4, 1e6], hands: [.02, 100], feet: [.02, 100], legs: [.02, 200], arms: [.02, 200], head: [.05, 100], hair: [1, 300],
  armL: [.02, 100], armR: [.02, 100], legL: [.05, 100], legR: [.05, 100], tempo: [.02, 40], room: [.02, 50],
  buoyancy: [-50, 200], glow: [0, 40], cat: [0, 40], muscle: [0, 30], inflate: [0, 30], plump: [0, 30], heft: [-1, 30], glassTop: [0, 1], glassLow: [0, 1], fur: [0, 30], rubber: [0, 40], spring: [0, 40],
  // These describe what she is made of or whether something is so: 1 already means entirely.
  stone: [0, 1], gel: [0, 1], crystal: [0, 1], fade: [0, 1], gravity: [0, 1], double: [0, 1], flat: [0, 20], wings: [0, 40],
};
/** Reaching the top of these is simply the full effect, not a limit worth announcing. */
const QUIET: Channel[] = ['double', 'gravity', 'stone', 'gel', 'crystal', 'fade'];

export interface Shape extends Record<Channel, number> {
  hairColor: [number, number, number] | null;   // hue 0..1, saturation, lightness
  eyeColor: [number, number, number] | null;
  colorMix: number;
  outfit: 'gothic' | 'summer' | null; outfitMix: number;
  capped: Channel[];
}
export interface ActiveEffect {
  uid: number; potion: string; dose: number; startedAt: number; seed: number; observed: boolean;
  /** Burst schedule, fixed when the effect begins. */
  bursts?: { at: number; share: number }[];
  /** Seeded choices: which channels, and how much each changes at a full dose. */
  picks?: { channel: Multiplied; full: number }[];
  /** Strength, 1 when drunk. Modifiers move it; below zero the effect runs backwards. */
  weight: { from: number; to: number; at: number; seconds: number };
  runaway?: { at: number; rate: number };
  /** The modifier that brought this effect about, if she never drank it herself. */
  via?: string;
  /** Counters as they stood when it was drunk, for brews that respond to the player. */
  mark?: { turned: number; unseen: number; sips: number };
  /** Leaves the list once its weight has faded out. */
  ending?: boolean;
}
export interface PendingDose { uid: number; potion: string; dose: number; dueAt: number; swallowedAt: number; delaySource: boolean; via?: string }
export interface Drinking { potion: string; dose: number; startedAt: number }
export type SimEvent =
  | { type: 'drinkStart'; potion: string; dose: number }
  | { type: 'swallow'; potion: string; dose: number; delayed: number }
  | { type: 'onset'; potion: string; dose: number; uid: number }
  | { type: 'observed'; potion: string; dose: number; uid: number }
  | { type: 'burst'; potion: string; index: number }
  | { type: 'settled'; potion: string; dose: number; uid: number }
  | { type: 'capped'; channel: Channel }
  | { type: 'damage'; part: 'beam' | 'ceiling' | 'roof' }
  | { type: 'neutralized'; hadEffects: boolean }
  /** She sat down to stay clear of the beams, found it was no use, or could stand again. */
  | { type: 'posture'; change: 'sat' | 'failed' | 'rose' }
  /** A modifier had nothing to act on. */
  | { type: 'noTarget'; potion: string; reason: string }
  | { type: 'combo'; id: ComboId }
  | { type: 'garment'; id: GarmentId; stage: 'toes' | 'split' | 'broken' }
  | { type: 'cured' };

/** Seconds from starting to drink until the bottle touches her lips and she swallows, and until she is free again. */
export const SWALLOW_AT = 1.75, DRINK_LENGTH = 2.7;

export function rng(seed: number) {       // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function doseMultiplier(full: number, dose: number): number {
  return full >= 1 ? 1 + dose * (full - 1) : 1 / (1 + dose * (1 / full - 1));
}
/** Potions that chance is allowed to pick: anything that changes Tessa directly. Modifiers are excluded, so random chains always end. */
const ELIGIBLE = CATALOG.filter((p) => p.effect.kind !== 'modifier' && p.effect.kind !== 'delayNext').map((p) => p.id);
const MAX_AUTO = 60;
const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

function timingOf(e: EffectSpec): Timing { return 'timing' in e ? e.timing : { type: 'continuous' }; }
/** Effects that have an opposite. */
const reversible = (e: EffectSpec) => e.kind === 'multiply' || e.kind === 'grow' || e.kind === 'limb' || e.kind === 'jumble' || e.kind === 'recolor' || (e.kind === 'add' && (e.channel === 'buoyancy' || e.channel === 'heft'));
const isAdded = (c: Channel): c is Added => (ADDED as readonly string[]).includes(c);
const shapesHer = (e: EffectSpec) => e.kind === 'several' || e.kind === 'limb' || e.kind === 'jumble' || (e.kind === 'brew' && e.parts.some((k) => PROPORTIONS.includes(k.channel))) || ('channel' in e && PROPORTIONS.includes(e.channel));

export class Simulation {
  time = 0;
  effects: ActiveEffect[] = [];
  pending: PendingDose[] = [];
  /** Seconds of delay waiting to be applied to the next eligible potion. */
  armedDelay = 0;
  /** Strength multiplier waiting for the next potion. */
  armedBoost = 1;
  /** What she has on. Every outfit in the wardrobe keeps its own damage. */
  outfit: OutfitId = 'witch';
  private closet = Object.fromEntries(OUTFITS.map((o) => [o.id, freshOutfit()])) as Record<OutfitId, Record<GarmentId, GarmentState>>;
  get garments() { return this.closet[this.outfit]; }
  /** Combinations currently at work. */
  readonly combos = new Set<ComboId>();
  drinking: Drinking | null = null;
  damage = { beam: false, ceiling: false, roof: false };
  /** Highest point her crown has reached through broken structure; drives how far debris is pushed. */
  breachHeight = 0;
  readonly events: SimEvent[] = [];
  private swallowed = false;
  private uid = 1;
  private random: () => number;
  private capped = new Set<Channel>();
  private settled = new Set<number>();
  private burstsDone = new Map<number, number>();
  /** The last potion that Echo Essence could repeat. */
  private last: { potion: string; dose: number } | null = null;
  private notes: { at: number; event: SimEvent }[] = [];

  constructor(seed = 1) { this.random = rng(seed); }

  /** What the player is doing: radians walked around her so far (signed), and whether they are behind her. Eased in `step`. */
  private player = { turned: 0, unseen: 0, sips: 0, watched: 1 }; private aim = { turned: 0, behind: false, sips: 0 };
  observe(turned: number, behind: boolean) { this.aim.turned = turned; this.aim.behind = behind; }

  // ------------------------------------------------------------ position
  /** What the player asked for. */ stance: Stance = 'stand';
  /** She sat down by herself, to keep her head below the beams. */ ducking = false;
  /** 0..1 for each low position, moving at a steady rate. */ readonly posture = upright();
  /** The player told her to stand, or sitting did not help. She will not try again until she fits. */ private stubborn = false; private wasTall = -1; private riseAt = Infinity;
  /** Asks for a position. Returns why she cannot take it, if she cannot. */
  pose(p: Stance): string | null { const why = isLow(p) ? canSit(this.shape()) : null; if (why) return why; this.stance = p; if (this.ducking || p === 'stand') this.stubborn = true; this.ducking = false; this.riseAt = Infinity; return null; }
  /** How far her head is below its standing height, in her own size. */
  sunk(s = this.shape()): number { const least = Math.min(s.legL, s.legR), legs = LEG_SPAN * s.legs * least + ANKLE * footSize(s.feet) * least; let d = 0; for (const p of LOW) if (this.posture[p] > 0) d += ease(this.posture[p]) * (legs - hipsIn(p, s, legs) + SLUMP[p]); return Math.max(0, d); }
  private settle(h: number, s: Shape) {
    const tall = this.height(s); if (this.wasTall < 0) this.wasTall = tall; const whole = this.damage, k = s.room, over = (!whole.beam ? LANDMARKS.beam : LANDMARKS.ceiling) * k, soon = tall + Math.max(0, (tall - this.wasTall) / h) * SETTLE * 1.1; this.wasTall = tall;
    const able = !canSit(s), least = Math.min(s.legL, s.legR), legs = LEG_SPAN * s.legs * least + ANKLE * footSize(s.feet) * least, seated = tall - s.scale * (legs - hipsIn('sit', s, legs));
    if (tall < over * .86) { this.stubborn = false; }
    if (!this.ducking && !this.stubborn && !isLow(this.stance) && able && !whole.beam && soon > over * .93 && seated < over * .97) { this.ducking = true; this.riseAt = Infinity; this.events.push({ type: 'posture', change: 'sat' }); }
    if (this.ducking) {
      // Once something has cracked over her head there is nothing left to be careful of.
      if (whole.beam || !able) { if (this.riseAt === Infinity) { this.riseAt = this.time + (able ? 1.5 : 0); if (able) this.events.push({ type: 'posture', change: 'failed' }); } if (this.time >= this.riseAt) { this.ducking = false; this.stubborn = true; } }
      else if (soon < over * .88) { this.ducking = false; this.events.push({ type: 'posture', change: 'rose' }); }
    }
    const want: Low | null = !able ? null : this.ducking ? 'sit' : isLow(this.stance) ? this.stance : null; for (const p of LOW) this.posture[p] = Math.min(1, Math.max(0, this.posture[p] + (p === want ? 1 : -1) * h / SETTLE));
  }

  // ------------------------------------------------------------ sandbox
  /** What the dials add on top of the potions: doublings for sizes, plain amounts otherwise. `dial` follows `goal` smoothly. */
  private goal: Tuning = {}; private dial: Tuning = {};
  private measure(c: Channel, v: number) { return isTimes(c) ? Math.log2(v) : v; }
  /** Sets one thing about her to a value, whatever the potions at work are doing to it. */
  tune(c: Channel, value: number) { const d = this.dial[c] ?? 0, now = this.measure(c, this.shape()[c]) - d; this.dial[c] = d; this.goal[c] = this.measure(c, value) - now; }
  /** Turns her into a saved shape. Potions at work are set aside; clothes and damage are not touched. */
  become(values: Tuning) { const s = this.shape(); this.clear(); for (const c of [...MULTIPLIED, ...ADDED]) { const from = this.measure(c, s[c]), to = this.measure(c, values[c] ?? restOf(c)); if (Math.abs(from) > 1e-6 || Math.abs(to) > 1e-6) { this.dial[c] = from; this.goal[c] = to; } } }
  get tuned() { return Object.keys(this.goal).length > 0; }

  // ------------------------------------------------------------ leaving and coming back
  /** Everything about the scene as plain data, so it can be picked up again after the page has been closed. A bottle she has not yet drunk from is put back. */
  snapshot() {
    const { time, effects, pending, notes, armedDelay, armedBoost, outfit, closet, damage, breachHeight, stance, ducking, stubborn, posture, goal, dial, uid, last, player, aim } = this;
    return { v: 1, time, effects, pending, notes, armedDelay, armedBoost, outfit, closet, damage, breachHeight, stance, ducking, stubborn, posture, goal, dial, uid, last, player, aim, capped: [...this.capped], settled: [...this.settled], bursts: [...this.burstsDone], combos: [...this.combos] };
  }
  /** Goes back to a snapshot. Anything unfamiliar or broken in it is refused, and then nothing changes. */
  resume(raw: string | null): boolean {
    if (!raw) return false; const before = JSON.stringify(this.snapshot());
    const take = (text: string) => {
      const s = JSON.parse(text) as ReturnType<Simulation['snapshot']>, num = (...n: unknown[]) => { if (!n.every((x) => Number.isFinite(x))) throw new Error('number'); }, known = (id: string) => { if (!byId[id]) throw new Error('potion'); };
      if (s.v !== 1 || !outfitById[s.outfit] || !STANCES.some((q) => q.id === s.stance)) throw new Error('version');
      num(s.time, s.armedDelay, s.armedBoost, s.breachHeight, s.uid, ...LOW.map((p) => s.posture[p]), ...Object.values(s.goal), ...Object.values(s.dial), ...Object.values(s.aim).map(Number), ...Object.values(s.player));
      for (const e of s.effects) { known(e.potion); num(e.uid, e.dose, e.startedAt, e.seed, e.weight.from, e.weight.to, e.weight.at, e.weight.seconds, ...(e.bursts ?? []).flatMap((b) => [b.at, b.share]), ...(e.picks ?? []).map((p) => p.full), ...(e.runaway ? [e.runaway.at, e.runaway.rate] : [])); }
      for (const p of s.pending) { known(p.potion); num(p.uid, p.dose, p.dueAt, p.swallowedAt); } for (const n of s.notes) num(n.at); if (s.last) known(s.last.potion);
      const closet = Object.fromEntries(OUTFITS.map((o) => [o.id, Object.fromEntries(GARMENTS.map((g) => { const f = freshPiece(g), q = s.closet[o.id]?.[g]; if (!q) return [g, f]; num(q.tear); f.tear = q.tear; f.broken = !!q.broken; if (f.toes && q.toes) { num(q.toes.L, q.toes.R); f.toes = { L: q.toes.L, R: q.toes.R }; } return [g, f]; }))])) as Record<OutfitId, Record<GarmentId, GarmentState>>;
      this.clear(); this.drinking = null; this.swallowed = false; this.riseAt = Infinity; this.wasTall = -1; this.events.length = 0;
      Object.assign(this, { time: s.time, effects: s.effects, pending: s.pending, notes: s.notes, armedDelay: s.armedDelay, armedBoost: s.armedBoost, outfit: s.outfit, closet, breachHeight: s.breachHeight, stance: s.stance, ducking: !!s.ducking, stubborn: !!s.stubborn, goal: s.goal, dial: s.dial, uid: s.uid, last: s.last, player: s.player, aim: s.aim });
      this.damage = { beam: !!s.damage.beam, ceiling: !!s.damage.ceiling, roof: !!s.damage.roof }; for (const p of LOW) this.posture[p] = s.posture[p];
      s.capped.forEach((c) => this.capped.add(c)); s.settled.forEach((n) => this.settled.add(n)); s.bursts.forEach(([k, n]) => this.burstsDone.set(k, n)); s.combos.forEach((c) => this.combos.add(c));
      const now = this.shape(); num(...[...MULTIPLIED, ...ADDED].map((c) => now[c]));
    };
    try { take(raw); return true; } catch { take(before); return false; }
  }
  /** Whether anything about her, her clothes or the room differs from a fresh start. */
  get touched() { return this.underInfluence() || this.damage.beam || OUTFITS.some((o) => GARMENTS.some((g) => isHurt(this.closet[o.id][g]))); }
  /** Radians walked around her so far. */
  get turned() { return this.aim.turned; }

  // ------------------------------------------------------------ player actions
  canDrink() { return !this.drinking; }

  drink(potion: string, dose: number): boolean {
    if (this.drinking || !byId[potion] || !(dose > 0)) return false;
    this.drinking = { potion, dose, startedAt: this.time }; this.swallowed = false;
    this.events.push({ type: 'drinkStart', potion, dose });
    return true;
  }

  /** Potion 000. Immediate and idempotent: every record that could change Tessa is discarded. */
  neutralize() {
    const hadEffects = this.underInfluence() || !!this.drinking;
    this.clear(); this.drinking = null; this.swallowed = false;
    this.events.push({ type: 'neutralized', hadEffects });
  }
  private underInfluence() { return this.effects.length > 0 || this.pending.length > 0 || this.armedDelay > 0 || this.armedBoost > 1 || Object.keys(this.goal).length > 0; }
  private clear() {
    this.goal = {}; this.dial = {}; this.effects = []; this.pending = []; this.notes = []; this.armedDelay = 0; this.armedBoost = 1; this.last = null;
    this.capped.clear(); this.settled.clear(); this.burstsDone.clear(); this.combos.clear();
  }

  /** Repairs one garment, or explains why it cannot be repaired yet. */
  mend(g: GarmentId): 'mended' | 'whole' | 'tooBig' {
    if (!isHurt(this.garments[g])) return 'whole';
    if (this.tooTight(g, this.shape())) return 'tooBig';
    this.garments[g] = freshPiece(g); return 'mended';
  }
  damaged(): GarmentId[] { return GARMENTS.filter((g) => this.has(g) && isHurt(this.garments[g])); }
  /** Makes every outfit whole again. */
  freshen() { for (const o of OUTFITS) this.closet[o.id] = freshOutfit(); }
  /** Whether the current outfit includes a piece. */
  has(g: GarmentId) { return !outfitById[this.outfit].lacks.includes(g); }
  private tooTight(g: GarmentId, s: Shape) { return strainOn(g, s) >= STRAIN[g].split || (g === 'tights' && this.toed() && Math.max(toeStrain('L', s), toeStrain('R', s)) >= TOES.split); }
  private toed() { return !outfitById[this.outfit].bareToes; }
  /** Changes clothes, if the new ones would fit. */
  wear(id: OutfitId): 'changed' | 'same' | 'tooBig' | 'busy' {
    if (id === this.outfit) return 'same'; if (this.drinking) return 'busy';
    const was = this.outfit, s = this.shape(); this.outfit = id; if (GARMENTS.some((g) => this.has(g) && this.tooTight(g, s))) { this.outfit = was; return 'tooBig'; }
    return 'changed';
  }

  /** Rebuilds the room. Refused while Tessa would still intersect it. */
  restoreRoom(): boolean {
    const s = this.shape(); if ((s.gravity > .4 ? this.height(s) : this.crownHeight(s)) > LANDMARKS.beam * s.room) return false;
    this.damage = { beam: false, ceiling: false, roof: false }; this.breachHeight = 0;
    return true;
  }

  // ------------------------------------------------------------ time
  advance(dt: number) {
    // Fixed steps keep results identical regardless of frame rate or a long background pause.
    let left = Math.min(Math.max(dt, 0), 600);
    while (left > 1e-9) { const h = Math.min(left, 1 / 60); left -= h; this.step(h); }
  }

  private step(h: number) {
    this.time += h;
    const q = this.player, near = 1 - Math.exp(-h * 3.5); q.turned += (this.aim.turned - q.turned) * near; q.sips += (this.aim.sips - q.sips) * near; q.watched += (+!this.aim.behind - q.watched) * near; if (this.aim.behind) q.unseen += h;
    for (const c of Object.keys(this.goal) as Channel[]) { const to = this.goal[c]!, v = this.dial[c]! + (to - this.dial[c]!) * (1 - Math.exp(-h * 4.5)); this.dial[c] = Math.abs(to - v) < 1e-4 ? to : v; if (this.dial[c] === 0 && to === 0) { delete this.dial[c]; delete this.goal[c]; } }
    const d = this.drinking;
    if (d) {
      const t = this.time - d.startedAt;
      if (!this.swallowed && t >= SWALLOW_AT) { this.swallowed = true; this.swallow(d.potion, d.dose); }
      if (t >= DRINK_LENGTH) this.drinking = null;
    }
    for (const p of this.pending) {
      if (p.delaySource && this.time - p.swallowedAt >= Math.min(2.5, p.dueAt - p.swallowedAt)) {
        // She can now tell the potion is late, which is what identifies Slow Burn.
        p.delaySource = false; this.events.push({ type: 'observed', potion: '46', dose: p.dose, uid: p.uid });
      }
    }
    const due = this.pending.filter((p) => p.dueAt <= this.time);
    if (due.length) { this.pending = this.pending.filter((p) => p.dueAt > this.time); for (const p of due) this.begin(p.potion, p.dose, p.via); }
    if (this.notes.length) { for (const n of this.notes) if (n.at <= this.time) this.events.push(n.event); this.notes = this.notes.filter((n) => n.at > this.time); }
    this.effects = this.effects.filter((e) => !(e.ending && this.time >= e.weight.at + e.weight.seconds));

    for (const e of this.effects) {
      if (e.bursts) {
        const n = e.bursts.filter((b) => this.time - e.startedAt >= b.at).length, was = this.burstsDone.get(e.uid) ?? 0;
        if (n > was) { this.burstsDone.set(e.uid, n); this.events.push({ type: 'burst', potion: e.potion, index: n }); }
      }
      const p = this.progress(e);
      if (!e.observed && (byId[e.potion].effect.kind === 'brew' ? this.felt(e) : p >= .22)) { e.observed = true; if (!e.via) this.events.push({ type: 'observed', potion: e.potion, dose: e.dose, uid: e.uid }); }
      if (!this.settled.has(e.uid) && this.isSettled(e)) { this.settled.add(e.uid); this.events.push({ type: 'settled', potion: e.potion, dose: e.dose, uid: e.uid }); }
    }
    const s = this.shape();
    for (const c of s.capped) if (!this.capped.has(c)) { this.capped.add(c); this.events.push({ type: 'capped', channel: c }); }
    this.settle(h, s); this.strain(s); this.contact(s); this.combine(s);
  }

  private swallow(potion: string, dose: number) {
    const spec = byId[potion].effect; this.aim.sips++;
    if (spec.kind === 'delayNext') { this.armedDelay += spec.seconds * dose; this.events.push({ type: 'swallow', potion, dose, delayed: 0 }); return; }
    if (this.armedBoost > 1 && !(spec.kind === 'modifier' && spec.op === 'double')) { dose *= this.armedBoost; this.armedBoost = 1; this.note(1.2, '44', dose); }
    const delay = this.armedDelay; this.armedDelay = 0;
    if (delay > 0 && potion === '47') { this.meet('bomb'); }
    this.events.push({ type: 'swallow', potion, dose, delayed: delay });
    if (delay > 0) this.pending.push({ uid: this.uid++, potion, dose, swallowedAt: this.time, dueAt: this.time + delay, delaySource: true });
    else this.begin(potion, dose);
  }

  private note(after: number, potion: string, dose: number) { this.notes.push({ at: this.time + after, event: { type: 'observed', potion, dose, uid: 0 } }); }
  private queue(potion: string, dose: number, after: number, via: string) { this.pending.push({ uid: this.uid++, potion, dose, swallowedAt: this.time, dueAt: this.time + after, delaySource: false, via }); }
  private weigh(e: ActiveEffect, to: number, seconds: number) { e.weight = { from: this.weightOf(e), to, at: this.time, seconds }; delete e.runaway; this.settled.delete(e.uid); }
  private weightOf(e: ActiveEffect) { const w = e.weight, v = w.from + (w.to - w.from) * ease((this.time - w.at) / w.seconds); return e.runaway ? v * Math.pow(2, Math.min(30, e.runaway.rate * (this.time - e.runaway.at))) : v; }

  /** Modifiers act on other potions. Returns why it could not, or null once it has. */
  private modify(op: ModifierOp, potion: string, dose: number): string | null {
    const live = this.effects.filter((e) => !e.ending), part = Math.min(1, dose), latest = live[live.length - 1];
    switch (op) {
      case 'double': this.armedBoost *= 1 + dose; return null;                  // identified by what it does to the next potion
      case 'balance': {
        const s = this.shape(), odd = live.filter((e) => shapesHer(byId[e.potion].effect)); if (!odd.length) return 'Her proportions are already her own, so there was nothing to even out.';
        const before = this.height(s); for (const e of odd) { this.weigh(e, e.weight.to * (1 - part), 2.6); e.ending = part >= 1; }
        // Whatever height the proportions were lending her becomes overall size instead.
        const t = this.time; this.time += 2.6; const after = this.height(); this.time = t;
        this.push({ potion, dose: 1, picks: [{ channel: 'scale', full: before / after }] }); break;
      }
      case 'invert': {
        const odd = live.filter((e) => reversible(byId[e.potion].effect)); if (!odd.length) return 'There is no change at work that has an opposite.';
        for (const e of odd) this.weigh(e, this.weightOf(e) * (1 - 2 * part), 3); break;
      }
      case 'catalyze': if (!live.length) return 'There is nothing at work for it to strengthen.'; for (const e of live) this.weigh(e, this.weightOf(e) * (1 + .5 * dose), 2.2); break;
      case 'runaway': {
        const e = [...live].reverse().find((x) => { const k = byId[x.potion].effect.kind; return k !== 'costume' && k !== 'recolor'; }); if (!e) return 'There is no active change for it to run away with.';
        const giant = e.potion === '01'; this.weigh(e, this.weightOf(e), .01); e.runaway = { at: this.time, rate: (.05 + .11 * dose) * (giant ? 2 : 1) }; if (giant) this.meet('growth'); break;
      }
      case 'remedy': if (!latest) return 'There is no effect to remove.'; this.weigh(latest, 0, 1.4); latest.ending = true; break;
      case 'echo': if (!this.last) return 'There is no earlier potion for it to repeat.'; for (let i = 0; i < 3; i++) this.queue(this.last.potion, this.last.dose * part, .9 + i * 2.1, potion); break;
      case 'wild': this.queue(this.any(), dose, .3, potion); break;
      case 'chain': { const bomb = this.combos.has('bomb'); for (let i = 0; i < 3; i++) this.queue(this.any(), dose * (bomb ? 1 : .5), .4 + i * (bomb ? 1.1 : 2.6), potion); break; }
      case 'panacea': {
        if (!this.underInfluence() && !this.damaged().length) return 'There was nothing left to cure or mend.';
        this.clear(); this.freshen(); this.events.push({ type: 'cured' }); break;
      }
    }
    this.note(op === 'echo' ? 2.4 : op === 'chain' ? 3.2 : .9, potion, dose); return null;
  }
  private any() { return ELIGIBLE[Math.floor(this.random() * ELIGIBLE.length)]; }
  private push(e: Pick<ActiveEffect, 'potion' | 'dose'> & Partial<ActiveEffect>) { const x: ActiveEffect = { uid: this.uid++, startedAt: this.time, seed: 0, observed: false, weight: { from: 1, to: 1, at: this.time, seconds: 1 }, ...e }; this.effects.push(x); return x; }

  private begin(potion: string, dose: number, via?: string) {
    const spec = byId[potion].effect, seed = Math.floor(this.random() * 2 ** 31);
    if (spec.kind === 'modifier') {
      const why = this.modify(spec.op, potion, dose);
      this.events.push(why ? { type: 'noTarget', potion, reason: why } : { type: 'onset', potion, dose, uid: 0 }); return;
    }
    // Automatic doses are bounded: past the limit the oldest automatic effect of the same potion absorbs the new one.
    if (via) { const own = this.effects.filter((x) => x.via); const same = own.find((x) => x.potion === potion); if (own.length >= MAX_AUTO && same) { this.weigh(same, this.weightOf(same) + dose / same.dose, 2); return; } }
    else this.last = { potion, dose };
    const e = this.push({ potion, dose, seed, via, mark: { turned: this.player.turned, unseen: this.player.unseen, sips: this.aim.sips } });
    if (spec.kind === 'limb') { const r = rng(seed); e.picks = [{ channel: (['armL', 'armR', 'legL', 'legR'] as const)[Math.floor(r() * 4)], full: spec.full }]; }
    if (spec.kind === 'jumble') {
      const r = rng(seed), all: Multiplied[] = ['hands', 'feet', 'legs', 'arms', 'head', 'armL', 'armR', 'legL', 'legR']; e.picks = [];
      while (e.picks.length < 5) e.picks.push({ channel: all.splice(Math.floor(r() * all.length), 1)[0], full: r() < .7 ? 1.25 + r() * .75 : .55 + r() * .2 });
    }
    const timing = timingOf(spec);
    if (timing.type === 'bursts') {
      const r = rng(seed); let at = .25; const raw: { at: number; share: number }[] = [];
      for (let i = 0; i < timing.count; i++) { raw.push({ at, share: .5 + r() }); at += timing.burst + timing.pause[0] + r() * (timing.pause[1] - timing.pause[0]); }
      const sum = raw.reduce((a, b) => a + b.share, 0); e.bursts = raw.map((b) => ({ at: b.at, share: b.share / sum }));
    }
    this.events.push({ type: 'onset', potion, dose, uid: e.uid });
  }

  /** 0..1 for finite effects. Continuous effects report how recognizable they are. */
  progress(e: ActiveEffect): number {
    const spec = byId[e.potion].effect, t = this.time - e.startedAt, timing = timingOf(spec);
    if (spec.kind === 'modifier') return ease(t / 2.6);
    if (spec.kind === 'brew') return Math.min(1, t / spec.seconds);
    if (spec.kind === 'several') return Math.min(1, t / Math.max(...spec.parts.map((k) => (k.after ?? 0) + (k.seconds ?? spec.seconds))));
    if (timing.type === 'smooth') return ease(t / timing.seconds);
    if (timing.type === 'rush') return Math.pow(Math.min(1, t / timing.seconds), 2.4);
    if (timing.type === 'bursts') return e.bursts!.reduce((a, b) => a + b.share * ease((t - b.at) / timing.burst), 0);
    return Math.min(1, t / 8);
  }
  /** A brew has been identified once she can feel any part of it. */
  private felt(e: ActiveEffect) { const s = byId[e.potion].effect; return s.kind === 'brew' && this.time - e.startedAt > 1 && s.parts.some((k) => Math.abs(this.envelope(k.env, e)) > .25); }
  private envelope(k: Envelope, e: ActiveEffect): number {
    const t = this.time - e.startedAt, q = this.player, m = e.mark!, soon = ease(t / 1.5), turnsAt = (v: { period: number; phase?: number }) => t / v.period - (v.phase ?? 0);
    switch (k.e) {
      case 'rise': return ease((t - (k.after ?? 0)) / k.seconds);
      case 'spell': return ease((t - k.from) / k.fade) * (1 - ease((t - k.to) / k.fade));
      case 'beat': { const c = turnsAt(k); return c < 0 ? 0 : Math.pow(Math.max(0, Math.sin(c * Math.PI * 2)), 1.4); }
      case 'sway': return Math.sin(turnsAt(k) * Math.PI * 2) * soon;
      case 'steps': { let v = 0; for (let i = 0; i < k.count; i++) v += ease((t - .8 - i * k.period) / .6); return v / k.count; }
      case 'flip': { const x = ((t / k.period) % 1) * k.period - k.period / 2; return ease(x / .7) * (1 - ease((x - k.period / 2 + .7) / .7)); }
      case 'wound': return Math.max(-4, Math.min(4, (q.turned - m.turned) / (Math.PI * 2)));
      case 'unseen': return Math.min(3, (q.unseen - m.unseen) / 5);
      case 'watched': return q.watched * ease(t / 3);
      case 'sips': return Math.min(8, Math.max(0, q.sips - m.sips));
    }
  }
  private isSettled(e: ActiveEffect) {
    const spec = byId[e.potion].effect;
    return spec.kind === 'grow' ? this.shape().capped.includes(spec.channel) : this.progress(e) >= 1 - 1e-6;
  }
  isChanging() { return this.pending.some((p) => p.via) || this.effects.some((e) => { const k = byId[e.potion].effect.kind; return (!this.settled.has(e.uid) && k !== 'grow' && k !== 'swing') || this.time < e.weight.at + e.weight.seconds && e.weight.from !== e.weight.to; }); }

  // ------------------------------------------------------------ derived state
  shape(): Shape {
    const s = { hairColor: null, eyeColor: null, colorMix: 0, outfit: null, outfitMix: 0, capped: [] } as unknown as Shape;
    // Multiplied channels add up as logarithms, so opposite doses cancel exactly and nothing can overflow.
    const log = {} as Record<Multiplied, number>; for (const c of MULTIPLIED) log[c] = 0; for (const c of ADDED) s[c] = 0;
    const times = (c: Multiplied, amount: number) => { log[c] += Math.max(-900, Math.min(900, amount)); };
    for (const e of this.effects) {
      const spec = byId[e.potion].effect, w = this.weightOf(e), p = this.progress(e) * w;
      switch (spec.kind) {
        case 'multiply': times(spec.channel, Math.log2(doseMultiplier(spec.full, e.dose)) * p); break;
        case 'add': s[spec.channel] += spec.full * e.dose * p; break;
        case 'grow': times(spec.channel, spec.rate * (.35 + e.dose) * (this.time - e.startedAt) * w); break;
        case 'swing': times(spec.channel, Math.log2(doseMultiplier(spec.full, e.dose)) * w * Math.sin((this.time - e.startedAt) / spec.period * Math.PI * 2)); break;
        case 'several': for (const k of spec.parts) { const q = ease((this.time - e.startedAt - (k.after ?? 0)) / (k.seconds ?? spec.seconds)) * w; if (isAdded(k.channel)) s[k.channel] += k.full * e.dose * q; else times(k.channel, Math.log2(doseMultiplier(k.full, e.dose)) * q); } break;
        case 'brew': for (const k of spec.parts) { const q = this.envelope(k.env, e) * w; if (isAdded(k.channel)) s[k.channel] += k.full * e.dose * q; else times(k.channel, Math.log2(doseMultiplier(k.full, e.dose)) * q); } break;
        case 'limb': case 'jumble': for (const k of e.picks!) times(k.channel, Math.log2(doseMultiplier(k.full, e.dose)) * p); break;
        case 'modifier': for (const k of e.picks ?? []) times(k.channel, Math.log2(k.full) * p); break;
        case 'costume': s.outfit = spec.outfit; s.outfitMix = Math.min(1, Math.max(0, p)); break;
        case 'recolor': {
          const r = rng(e.seed), hue = (r() * .84 + .74 + (w < 0 ? .5 : 0)) % 1;     // never lands on her natural blue
          const eye = (hue + .3 + r() * .4) % 1, vivid = Math.min(1, .45 + e.dose * .5);
          s.hairColor = [hue, vivid, .52 + r() * .1]; s.eyeColor = [eye, vivid, .5]; s.colorMix = Math.min(1, Math.abs(p)); break;
        }
      }
    }
    for (const c of Object.keys(this.dial) as Channel[]) if (isAdded(c)) s[c] += this.dial[c]!; else times(c, this.dial[c]!);
    for (const c of MULTIPLIED) s[c] = log[c] ? Math.pow(2, log[c]) : 1;
    for (const c of ['cat', 'double'] as const) if (s[c] > 0) s[c] = Math.max(s[c], Math.min(1, s[c] * 4));    // all-or-nothing past a sip, then larger still
    if (s.wings > 0) s.wings = Math.max(s.wings, Math.min(1, .15 + s.wings * 1.2));
    if (this.combos.has('balloon')) s.buoyancy += .9 * Math.min(1, s.inflate * 1.5);
    if (this.combos.has('fairy')) s.glow += .45;
    for (const c of Object.keys(LIMITS) as Channel[]) {
      const [lo, hi] = LIMITS[c];
      if (!QUIET.includes(c) && (s[c] > hi || s[c] < lo) && !(lo === 0 && s[c] < 0)) s.capped.push(c);
      s[c] = Math.min(hi, Math.max(lo, s[c]));
    }
    return s;
  }

  /** Barefoot standing height in metres, excluding hat. */
  height(s = this.shape()): number { return s.scale * (BASE_HEIGHT + ballOf(s.inflate).raise + LEG_SPAN * (s.legs * Math.min(s.legL, s.legR) - 1) + ANKLE * (footSize(s.feet) * Math.min(s.legL, s.legR) - 1) + HEAD_SPAN * (s.head - 1)); }
  /** Height of the soles above the floor caused by buoyancy, limited by whatever is overhead. */
  lift(s = this.shape()): number {
    const free = this.freeLift(s); if (this.damage.ceiling) return free;
    return Math.max(0, Math.min(free, LANDMARKS.ceiling * s.room - this.height(s) - .32 * s.scale));
  }
  private freeLift(s: Shape): number {
    const fly = s.wings > .1 && s.buoyancy > -.5 && s.stone < .8 ? s.wings * (this.combos.has('fairy') ? .62 : .24) + (this.damage.roof ? .45 * Math.max(0, s.wings - WINGS.roof) : 0) : 0;      // under the open sky they carry her clear of the walls
    return Math.max(0, s.buoyancy - .30) * .55 * Math.max(.4, Math.min(s.scale, 1.6)) + fly * Math.max(.5, Math.min(s.scale, 2));
  }
  crownHeight(s = this.shape()): number { return this.height(s) - (s.gravity > .4 ? 0 : this.sunk(s) * s.scale) + this.lift(s); }

  /** With gravity reversed: height of the ceiling she stands on, soles up. */
  footing(s = this.shape()): number { return Math.max(LANDMARKS.ceiling * s.room, this.height(s) + .34 * s.scale * s.head); }

  private strain(s: Shape) {
    // A magical costume stands in for whatever pieces this outfit does without.
    for (const g of GARMENTS) if (this.has(g) || s.outfitMix > .5) {
      const it = this.garments[g]; if (it.broken) continue;
      if (it.toes && this.toed() && s.plump <= .05) for (const side of ['L', 'R'] as const) {
        const r = toeStrain(side, s); if (r < TOES.split) continue;
        if (!it.toes.L && !it.toes.R) this.events.push({ type: 'garment', id: g, stage: 'toes' });
        it.toes[side] = Math.max(it.toes[side], r < TOES.open ? .3 + .7 * (r - TOES.split) / (TOES.open - TOES.split) : Math.min(2, 1 + (r - TOES.open) / (TOES.peeled - TOES.open)));
      }
      // Balloon cloth swells along with her, all but the pieces that fasten.
      if (s.plump > .05 && g !== 'capelet' && g !== 'belt') continue;
      const lim = STRAIN[g], r = strainOn(g, s); if (r < lim.split) continue;
      if (!it.tear) this.events.push({ type: 'garment', id: g, stage: 'split' });
      it.tear = Math.max(it.tear, Math.min(1, .15 + .85 * (r - lim.split) / (lim.broken - lim.split)));
      if (r >= lim.broken) { it.broken = true; it.tear = 1; this.events.push({ type: 'garment', id: g, stage: 'broken' }); }
    }
  }
  /** 0..1: how tight a piece is pulled right now. */
  tautness(g: GarmentId, s: Shape) { const l = STRAIN[g]; return ease((strainOn(g, s) - l.taut) / (l.split - l.taut)); }

  private meet(id: ComboId) { if (!this.combos.has(id)) { this.combos.add(id); this.events.push({ type: 'combo', id }); } }
  private combine(s: Shape) {
    const on = (id: string) => this.effects.some((e) => e.potion === id && !e.ending && this.weightOf(e) > 0 && this.progress(e) > .5);
    if (on('19') && on('20')) this.meet('balloon'); else this.combos.delete('balloon');
    if (on('34') && on('02') && s.scale <= .75) this.meet('fairy'); else this.combos.delete('fairy');
    if (on('03') && on('39')) { this.meet('outgrown'); for (const part of ['beam', 'ceiling', 'roof'] as const) if (!this.damage[part]) { this.damage[part] = true; this.events.push({ type: 'damage', part }); } }
  }

  private contact(s: Shape) {
    const top = s.gravity > .4 ? this.height(s) + .34 * s.scale : s.buoyancy > 4 ? this.height(s) + this.freeLift(s) : this.crownHeight(s), k = s.room;      // enough lift takes the roof with her
    const hit = (part: 'beam' | 'ceiling' | 'roof', at: number) => { if (top > at * k && !this.damage[part]) { this.damage[part] = true; this.events.push({ type: 'damage', part }); } };
    hit('beam', LANDMARKS.beam); hit('ceiling', LANDMARKS.ceiling); hit('roof', LANDMARKS.peak - .9);
    // Wings too wide for the shop push up through it.
    if (s.wings > 0) for (const part of ['beam', 'ceiling', 'roof'] as const) if (s.wings * s.scale > WINGS[part] * k && !this.damage[part]) { this.damage[part] = true; this.events.push({ type: 'damage', part }); }
    if (this.damage.ceiling) this.breachHeight = Math.max(this.breachHeight, top / k);
  }

  drainEvents(): SimEvent[] { return this.events.splice(0); }
}

export function formatHeight(m: number): string {
  const inches = m / .0254;
  if (inches < 12) return `${inches.toFixed(inches < .1 ? 3 : 1)}″`;
  if (m > 1609) return `${(m / 1609.344).toLocaleString('en-US', { maximumFractionDigits: m > 16090 ? 0 : 1 })} miles`;
  const t = Math.round(inches), ft = Math.floor(t / 12);
  return `${ft}′ ${t - ft * 12}″`;
}
