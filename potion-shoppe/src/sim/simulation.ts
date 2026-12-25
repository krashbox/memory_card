import { byId, type Channel, type EffectSpec, type Timing } from './catalog';

/**
 * The whole game state, advanced only by `advance(dt)`. No rendering, timers or Date.
 *
 * Active effects are stored as records; the displayed shape is derived from them every time
 * it is asked for, so nothing compounds by accident and clearing the records IS the cure.
 */
export const BASE_HEIGHT = 1.6256;          // metres, 5 ft 4 in barefoot
/** Share of standing height between hip joint and ankle, and below the ankle (measured on the rig). */
export const LEG_SPAN = 0.759, ANKLE = 0.070;
export const FT = 0.3048;
export const LANDMARKS = { door: 7 * FT, rack: 8 * FT, beam: 11 * FT, ceiling: 13 * FT, peak: 20 * FT };

/** Bounded behavior at extremes. A dose past a limit is still recorded and still counts; only the result saturates. */
export const LIMITS: Record<Channel, [number, number]> = {
  scale: [1 / 20, 12], hands: [.2, 6], feet: [.2, 6], legs: [.4, 4], hair: [1, 6], buoyancy: [0, 3], glow: [0, 1.5], cat: [0, 1],
};

export interface Shape extends Record<Channel, number> {
  hairColor: [number, number, number] | null;   // hue 0..1, saturation, lightness
  eyeColor: [number, number, number] | null;
  colorMix: number;
  capped: Channel[];
}
export interface ActiveEffect {
  uid: number; potion: string; dose: number; startedAt: number; seed: number; observed: boolean;
  /** Burst schedule, fixed when the effect begins. */
  bursts?: { at: number; share: number }[];
}
export interface PendingDose { uid: number; potion: string; dose: number; dueAt: number; swallowedAt: number; delaySource: boolean }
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
  | { type: 'neutralized'; hadEffects: boolean };

/** Seconds from starting to drink until the bottle touches her lips and she swallows, and until she is free again. */
export const SWALLOW_AT = 1.75, DRINK_LENGTH = 2.7;

export function rng(seed: number) {       // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function doseMultiplier(full: number, dose: number): number {
  return full >= 1 ? 1 + dose * (full - 1) : 1 / (1 + dose * (1 / full - 1));
}
const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

function timingOf(e: EffectSpec): Timing { return 'timing' in e ? e.timing : { type: 'continuous' }; }

export class Simulation {
  time = 0;
  effects: ActiveEffect[] = [];
  pending: PendingDose[] = [];
  /** Seconds of delay waiting to be applied to the next eligible potion. */
  armedDelay = 0;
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

  constructor(seed = 1) { this.random = rng(seed); }

  // ------------------------------------------------------------ player actions
  canDrink() { return !this.drinking; }

  drink(potion: string, dose: number): boolean {
    if (this.drinking || !byId[potion]?.effect || !(dose > 0)) return false;
    this.drinking = { potion, dose, startedAt: this.time }; this.swallowed = false;
    this.events.push({ type: 'drinkStart', potion, dose });
    return true;
  }

  /** Potion 000. Immediate and idempotent: every record that could change Tessa is discarded. */
  neutralize() {
    const hadEffects = this.effects.length > 0 || this.pending.length > 0 || this.armedDelay > 0 || !!this.drinking;
    this.effects = []; this.pending = []; this.armedDelay = 0; this.drinking = null; this.swallowed = false;
    this.capped.clear(); this.settled.clear(); this.burstsDone.clear();
    this.events.push({ type: 'neutralized', hadEffects });
  }

  /** Rebuilds the room. Refused while Tessa would still intersect it. */
  restoreRoom(): boolean {
    if (this.crownHeight() > LANDMARKS.beam) return false;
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
    if (due.length) { this.pending = this.pending.filter((p) => p.dueAt > this.time); for (const p of due) this.begin(p.potion, p.dose); }

    for (const e of this.effects) {
      if (e.bursts) {
        const n = e.bursts.filter((b) => this.time - e.startedAt >= b.at).length, was = this.burstsDone.get(e.uid) ?? 0;
        if (n > was) { this.burstsDone.set(e.uid, n); this.events.push({ type: 'burst', potion: e.potion, index: n }); }
      }
      const p = this.progress(e);
      if (!e.observed && p >= .22) { e.observed = true; this.events.push({ type: 'observed', potion: e.potion, dose: e.dose, uid: e.uid }); }
      if (!this.settled.has(e.uid) && this.isSettled(e)) { this.settled.add(e.uid); this.events.push({ type: 'settled', potion: e.potion, dose: e.dose, uid: e.uid }); }
    }
    for (const c of this.shape().capped) if (!this.capped.has(c)) { this.capped.add(c); this.events.push({ type: 'capped', channel: c }); }
    this.contact();
  }

  private swallow(potion: string, dose: number) {
    const spec = byId[potion].effect!;
    if (spec.kind === 'delayNext') { this.armedDelay += spec.seconds * dose; this.events.push({ type: 'swallow', potion, dose, delayed: 0 }); return; }
    const delay = this.armedDelay; this.armedDelay = 0;
    this.events.push({ type: 'swallow', potion, dose, delayed: delay });
    if (delay > 0) this.pending.push({ uid: this.uid++, potion, dose, swallowedAt: this.time, dueAt: this.time + delay, delaySource: true });
    else this.begin(potion, dose);
  }

  private begin(potion: string, dose: number) {
    const spec = byId[potion].effect!, seed = Math.floor(this.random() * 2 ** 31);
    const e: ActiveEffect = { uid: this.uid++, potion, dose, startedAt: this.time, seed, observed: false };
    const timing = timingOf(spec);
    if (timing.type === 'bursts') {
      const r = rng(seed); let at = .25; const raw: { at: number; share: number }[] = [];
      for (let i = 0; i < timing.count; i++) { raw.push({ at, share: .5 + r() }); at += timing.burst + timing.pause[0] + r() * (timing.pause[1] - timing.pause[0]); }
      const sum = raw.reduce((a, b) => a + b.share, 0); e.bursts = raw.map((b) => ({ at: b.at, share: b.share / sum }));
    }
    this.effects.push(e);
    this.events.push({ type: 'onset', potion, dose, uid: e.uid });
  }

  /** 0..1 for finite effects. Continuous effects report how recognizable they are. */
  progress(e: ActiveEffect): number {
    const spec = byId[e.potion].effect!, t = this.time - e.startedAt, timing = timingOf(spec);
    if (timing.type === 'smooth') return ease(t / timing.seconds);
    if (timing.type === 'bursts') return e.bursts!.reduce((a, b) => a + b.share * ease((t - b.at) / timing.burst), 0);
    return Math.min(1, t / 8);
  }
  private isSettled(e: ActiveEffect) {
    const spec = byId[e.potion].effect!;
    return spec.kind === 'grow' ? this.shape().capped.includes(spec.channel) : this.progress(e) >= 1 - 1e-6;
  }
  isChanging() { return this.effects.some((e) => !this.settled.has(e.uid) && byId[e.potion].effect!.kind !== 'grow'); }

  // ------------------------------------------------------------ derived state
  shape(): Shape {
    const s: Shape = { scale: 1, hands: 1, feet: 1, legs: 1, hair: 1, buoyancy: 0, glow: 0, cat: 0, hairColor: null, eyeColor: null, colorMix: 0, capped: [] };
    for (const e of this.effects) {
      const spec = byId[e.potion].effect!, p = this.progress(e);
      switch (spec.kind) {
        case 'multiply': s[spec.channel] *= Math.pow(doseMultiplier(spec.full, e.dose), p); break;
        case 'add': s[spec.channel] += spec.full * e.dose * p; break;
        case 'grow': s[spec.channel] *= Math.pow(2, Math.min(spec.rate * (.35 + e.dose) * (this.time - e.startedAt), 40)); break;
        case 'recolor': {
          const r = rng(e.seed), hue = (r() * .84 + .74) % 1;     // never lands on her natural blue
          const eye = (hue + .3 + r() * .4) % 1, vivid = Math.min(1, .45 + e.dose * .5);
          s.hairColor = [hue, vivid, .52 + r() * .1]; s.eyeColor = [eye, vivid, .5]; s.colorMix = p; break;
        }
      }
    }
    if (s.cat > 0) s.cat = Math.min(1, s.cat * 4);                 // ears and tail are all-or-nothing past a sip
    for (const c of Object.keys(LIMITS) as Channel[]) {
      const [lo, hi] = LIMITS[c];
      if (c !== 'cat' && (s[c] > hi || s[c] < lo)) s.capped.push(c);
      s[c] = Math.min(hi, Math.max(lo, s[c]));
    }
    return s;
  }

  /** Barefoot standing height in metres, excluding hat. */
  height(s = this.shape()): number { return s.scale * (BASE_HEIGHT + LEG_SPAN * (s.legs - 1) + ANKLE * (s.feet - 1)); }
  /** Height of the soles above the floor caused by buoyancy, limited by whatever is overhead. */
  lift(s = this.shape()): number {
    const free = Math.max(0, s.buoyancy - .30) * .55 * Math.max(.4, Math.min(s.scale, 1.6));
    if (this.damage.ceiling) return free;
    return Math.max(0, Math.min(free, LANDMARKS.ceiling - this.height(s) - .32 * s.scale));
  }
  crownHeight(s = this.shape()): number { return this.height(s) + this.lift(s); }

  private contact() {
    const top = this.crownHeight();
    const hit = (part: 'beam' | 'ceiling' | 'roof', at: number) => { if (top > at && !this.damage[part]) { this.damage[part] = true; this.events.push({ type: 'damage', part }); } };
    hit('beam', LANDMARKS.beam); hit('ceiling', LANDMARKS.ceiling); hit('roof', LANDMARKS.peak - .9);
    if (this.damage.ceiling) this.breachHeight = Math.max(this.breachHeight, top);
  }

  drainEvents(): SimEvent[] { return this.events.splice(0); }
}

export function formatHeight(m: number): string {
  const inches = m / .0254;
  if (inches < 12) return `${inches.toFixed(1)}″`;
  const t = Math.round(inches), ft = Math.floor(t / 12);
  return `${ft}′ ${t - ft * 12}″`;
}
