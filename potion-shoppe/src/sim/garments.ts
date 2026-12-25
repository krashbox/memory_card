import type { Shape } from './simulation';

/** Each piece of her outer outfit, tracked on its own. The bra and bloomers are enchanted and are not listed: nothing can harm them. */
export const GARMENTS = ['capelet', 'belt', 'bootL', 'bootR', 'skirt', 'hat', 'turtleneck', 'tights'] as const;
export type GarmentId = typeof GARMENTS[number];
export const GARMENT_NAMES: Record<GarmentId, string> = { capelet: 'Capelet', belt: 'Belt', bootL: 'Left boot', bootR: 'Right boot', skirt: 'Skirt', hat: 'Hat', turtleneck: 'Turtleneck', tights: 'Tights' };

/**
 * How far each piece can be stretched past its own size before it pulls tight, starts to split, and breaks.
 * The capelet hangs from one small clasp, so it goes first; leather gives out sooner than cloth, and knits last longest.
 */
export const STRAIN: Record<GarmentId, { taut: number; split: number; broken: number }> = {
  capelet: { taut: 1.06, split: 1.15, broken: 1.24 },
  belt: { taut: 1.10, split: 1.22, broken: 1.42 },
  bootL: { taut: 1.12, split: 1.30, broken: 1.75 }, bootR: { taut: 1.12, split: 1.30, broken: 1.75 },
  skirt: { taut: 1.20, split: 1.45, broken: 2.60 },
  hat: { taut: 1.40, split: 1.90, broken: 3.20 },
  turtleneck: { taut: 1.25, split: 1.75, broken: 4.60 },
  tights: { taut: 1.40, split: 1.90, broken: 5.20 },
};

export interface GarmentState { /** 0 whole .. 1 about to go; damage never heals by itself */ tear: number; broken: boolean }
export const freshOutfit = () => Object.fromEntries(GARMENTS.map((g) => [g, { tear: 0, broken: false }])) as Record<GarmentId, GarmentState>;

/** Size of the body under a garment, relative to the size it was sewn for. The outfit takes itself in when she shrinks, but does not let itself out. */
export function strainOn(g: GarmentId, s: Shape): number {
  const torso = 1 + .55 * s.inflate + .22 * s.muscle, half = (v: number) => 1 + (v - 1) * .5;
  switch (g) {
    case 'hat': return s.scale * s.head;
    case 'capelet': return s.scale * torso;
    case 'belt': return s.scale * (1 + .9 * s.inflate + .10 * s.muscle);
    case 'skirt': return s.scale * (1 + .7 * s.inflate + .15 * s.muscle) * (1 + Math.max(0, Math.max(s.legL, s.legR) - 1) * 1.85);
    case 'turtleneck': return s.scale * Math.max(torso, half(s.arms), half(s.armL), half(s.armR), 1 + (s.hands - 1) * .2);
    case 'tights': return s.scale * Math.max(1, half(s.legs)) * Math.max(1, s.legL, s.legR, 1 + (s.feet - 1) * .3) * (1 + .35 * s.inflate + .2 * s.muscle);
    case 'bootL': return s.scale * s.feet * s.legL * (1 + .15 * s.inflate);
    case 'bootR': return s.scale * s.feet * s.legR * (1 + .15 * s.inflate);
  }
}
