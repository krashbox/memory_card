import type { GarmentId } from './garments';

export type OutfitId = 'witch' | 'stargazer' | 'hedge' | 'field' | 'midwinter';
export interface OutfitSpec { id: OutfitId; name: string; note: string; /** Pieces this outfit does not have. */ lacks: GarmentId[]; /** What its pieces are called, where they differ. */ names?: Partial<Record<GarmentId, string>>; /** Nothing covers the toes under the boots. */ bareToes?: boolean }

/** The outfits hanging in her wardrobe. Every one goes over the same close-fitting crop top and shorts. */
export const OUTFITS: OutfitSpec[] = [
  { id: 'witch', name: 'Everyday Witch', note: 'Wrap skirt, black knit and the good cape.', lacks: [] },
  { id: 'stargazer', name: 'Stargazer', note: 'Midnight blue, a long skirt and a great many stars.', lacks: [], names: { skirt: 'Long skirt' } },
  { id: 'hedge', name: 'Hedge Witch', note: 'Moss plaid, a rust sweater and striped stockings.', lacks: [], names: { turtleneck: 'Striped sweater', tights: 'Striped stockings' } },
  { id: 'field', name: 'Field Kit', note: 'Short sleeves and proper trousers, for gathering mushrooms.', lacks: ['capelet', 'skirt'], names: { tights: 'Trousers', turtleneck: 'Short-sleeved top' }, bareToes: true },
  { id: 'midwinter', name: 'Midwinter', note: 'Crimson with a snowy trim. Very warm. Too warm.', lacks: [], names: { skirt: 'Long skirt', turtleneck: 'Snowflake sweater', capelet: 'Winter cape' } },
];
export const outfitById = Object.fromEntries(OUTFITS.map((o) => [o.id, o])) as Record<OutfitId, OutfitSpec>;
