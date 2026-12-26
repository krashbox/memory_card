import type { Shape } from './simulation';

/** Each piece of her outer outfit, tracked on its own. The crop top and shorts beneath are enchanted and are not listed: nothing can harm them. */
export const GARMENTS = ['capelet', 'belt', 'bootL', 'bootR', 'skirt', 'hat', 'turtleneck', 'tights'] as const;
export type GarmentId = typeof GARMENTS[number];
export const GARMENT_NAMES: Record<GarmentId, string> = { capelet: 'Capelet', belt: 'Belt', bootL: 'Left boot', bootR: 'Right boot', skirt: 'Skirt', hat: 'Hat', turtleneck: 'Turtleneck', tights: 'Tights' };

/**
 * How far each piece can be stretched past its own size before it pulls tight, starts to split, and breaks.
 * The capelet hangs from one small clasp, so it goes first; leather gives out sooner than cloth, and knits last longest.
 */
export const STRAIN: Record<GarmentId, { taut: number; split: number; broken: number }> = {
  capelet: { taut: 1.02, split: 1.05, broken: 1.12 },
  belt: { taut: 1.04, split: 1.09, broken: 1.20 },
  bootL: { taut: 1.05, split: 1.10, broken: 1.32 }, bootR: { taut: 1.05, split: 1.10, broken: 1.32 },
  skirt: { taut: 1.07, split: 1.14, broken: 1.55 },
  hat: { taut: 1.12, split: 1.24, broken: 1.85 },
  turtleneck: { taut: 1.08, split: 1.18, broken: 1.95 },
  tights: { taut: 1.06, split: 1.14, broken: 2.10 },
};
/** Stockings give at the toes before anywhere else: a hole starts at `split`, the toes are through by `open`, and by `peeled` the whole foot is out. */
export const TOES = { split: 1.06, open: 1.24, peeled: 1.70 };

export interface GarmentState { /** 0 whole .. 1 about to go; damage never heals by itself */ tear: number; broken: boolean; /** Stockings only, one per foot: 0 whole, 1 toes out, 2 foot out */ toes?: { L: number; R: number } }
export const freshPiece = (g: GarmentId): GarmentState => (g === 'tights' ? { tear: 0, broken: false, toes: { L: 0, R: 0 } } : { tear: 0, broken: false });
export const freshOutfit = () => Object.fromEntries(GARMENTS.map((g) => [g, freshPiece(g)])) as Record<GarmentId, GarmentState>;
export const isHurt = (s: GarmentState) => s.broken || s.tear > 0 || (s.toes ? s.toes.L + s.toes.R > 0 : false);
export const toeStrain = (side: 'L' | 'R', s: Shape) => s.scale * s.feet * s[`leg${side}`];

/** Size of the body under a garment, relative to the size it was sewn for. The outfit takes itself in when she shrinks, but does not let itself out. */
export function strainOn(g: GarmentId, s: Shape): number {
  // Each number follows how much that part of her really gains: a full balloon is three times as wide, muscle goes to the arms and legs first.
  const fat = Math.max(0, s.heft), round = s.inflate + .8 * s.plump, m = s.muscle, back = Math.min(1, s.wings), wool = Math.max(0, s.fur - .5), torso = 1 + 1.9 * round + .42 * m + .36 * fat + 1.0 * wool + .24 * s.glassTop + .40 * back, half = (v: number) => 1 + (v - 1) * .5;
  switch (g) {
    case 'hat': return s.scale * s.head * (1 + .9 * Math.max(0, s.cat - 1));      // ears that outgrow the brim push it off
    case 'capelet': return s.scale * torso;
    case 'belt': return s.scale * (1 + 1.9 * round + .22 * m + .46 * fat + .60 * wool + .08 * s.glassLow);
    case 'skirt': return s.scale * (1 + 1.4 * round + .28 * m + .32 * fat + .60 * wool + .28 * s.glassLow) * (1 + Math.max(0, Math.max(s.legL, s.legR) - 1) * 1.85);
    case 'turtleneck': return s.scale * Math.max(torso, 1 + .62 * m, half(s.arms), half(s.armL), half(s.armR), 1 + (s.hands - 1) * .2);
    case 'tights': return s.scale * Math.max(1, half(s.legs)) * Math.max(1, s.legL, s.legR, 1 + (s.feet - 1) * .08) * (1 + 1.2 * round + .55 * m + .30 * fat + .55 * wool + .20 * s.glassLow);
    case 'bootL': return s.scale * s.feet * s.legL * (1 + .36 * round + .17 * m + .08 * fat + .10 * wool);
    case 'bootR': return s.scale * s.feet * s.legR * (1 + .36 * round + .17 * m + .08 * fat + .10 * wool);
  }
}
