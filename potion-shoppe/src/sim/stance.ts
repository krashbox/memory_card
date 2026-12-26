import type { Shape } from './simulation';

/** Positions the player can put her in. The low ones bring her head down, which counts when something is overhead. */
export const LOW = ['sit', 'crossed', 'knees', 'kneel', 'crouch'] as const;
export type Low = (typeof LOW)[number];
export type Stance = 'stand' | Low | 'hips' | 'wave' | 'reach';
export const STANCES: { id: Stance; name: string }[] = [
  { id: 'stand', name: 'Stand' }, { id: 'sit', name: 'Sit' }, { id: 'crossed', name: 'Cross-legged' }, { id: 'knees', name: 'Hug knees' }, { id: 'kneel', name: 'Kneel' },
  { id: 'crouch', name: 'Crouch' }, { id: 'hips', name: 'Hands on hips' }, { id: 'wave', name: 'Wave' }, { id: 'reach', name: 'Reach up' },
];
export const isLow = (s: Stance): s is Low => (LOW as readonly string[]).includes(s);
export type Posture = Record<Low, number>;
export const upright = (): Posture => ({ sit: 0, crossed: 0, knees: 0, kneel: 0, crouch: 0 });
/** Seconds to get down or up. */
export const SETTLE = 1.2;

/** How much further her head comes down because she leans forward, in her own size. */
export const SLUMP: Posture = { sit: 0, crossed: 0, knees: .04, kneel: 0, crouch: .10 };

/** How high her hip joints sit in each low position, in her own size. `legs` is the height they have when she stands. */
export function hipsIn(p: Low, s: Shape, legs: number): number {
  // Measured on the model, so that her seat rests on the boards at any weight.
  const seat = .077 + .004 * Math.min(4, Math.max(0, s.heft)) + .012 * Math.min(4, s.muscle), pad = .035 * Math.min(4, Math.max(0, s.heft)) + .012 * Math.min(4, s.muscle), floor = p === 'knees' ? seat - .006 : seat;
  return Math.min(legs, p === 'kneel' ? .245 + pad : p === 'crouch' ? Math.max(floor, .40 * legs) : floor);
}
/** Too round, too stiff, afloat or on the ceiling: she stays as she is. */
export function canSit(s: Shape): string | null {
  return s.gravity > .2 ? 'She is standing on the ceiling.' : s.buoyancy > .42 || s.wings > .3 ? 'She is off the ground.' : s.inflate > .27 || s.plump > .3 ? 'She is too round to sit down.' : s.stone > .6 ? 'She is too stiff to sit down.' : s.flat > .5 ? 'She is too thin to fold that way.' : null;
}
