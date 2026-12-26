import { BREWS } from './brews';
import { CATALOG, COMBOS, OPENING_ROSTER } from './catalog';
import type { SaveData } from './save';
import type { Shape } from './simulation';
import { OUTFITS } from './outfits';

/** What is happening in the shop right now. Absent when only the journal is being read, as on opening an older save. */
export interface Moment { shape: Shape; /** Metres, top of her head. */ height: number; /** Potions at work. */ working: number; /** The largest dose swallowed just now. */ dose: number; roof: boolean; sat: boolean; calmed: boolean; mended: boolean }
/** `hint` is all that shows until it is earned, so it never gives away a potion's name. */
export interface Achievement { id: string; name: string; hint: string; note: string; met(d: SaveData, m: Moment | null): boolean; /** How far along, for the ones that count. */ count?(d: SaveData): [number, number] }

const known = (d: SaveData) => Object.keys(d.discoveries).length, tasted = (d: SaveData) => d.brews.filter((b) => b.tasted).length;
const counted = (id: string, name: string, hint: string, note: string, of: (d: SaveData) => number, to: number): Achievement => ({ id, name, hint, note, met: (d) => of(d) >= to, count: (d) => [Math.min(to, of(d)), to] });
const now = (id: string, name: string, hint: string, note: string, met: (m: Moment) => boolean): Achievement => ({ id, name, hint, note, met: (_, m) => !!m && met(m) });

const COMBO_HINTS: Record<(typeof COMBOS)[number]['id'], string> = {
  growth: 'Make her a giant, then give her something that will not stop.', balloon: 'Make her round and lighter than air at the same time.', fairy: 'Make her small enough for a pair of wings to carry.',
  outgrown: 'Have her grow while the shop does the opposite.', bomb: 'Put off a potion that sets off more potions.',
};

export const ACHIEVEMENTS: Achievement[] = [
  counted('first', 'First Sip', 'Drink something and see what it does.', 'She identified her first potion.', known, 1),
  counted('ten', 'Taking Notes', 'Identify ten potions.', 'Ten potions identified.', known, 10),
  counted('twenty', 'Seasoned Taster', 'Identify twenty potions.', 'Twenty potions identified.', known, 20),
  counted('thirtyfive', 'Stronger Stuff', 'Identify thirty-five potions.', 'Thirty-five potions identified.', known, 35),
  counted('all', 'Nothing Left Unlabeled', 'Identify every bottle in the shop.', 'Every bottle in the shop has a name.', known, CATALOG.length),
  counted('shelf', 'Top to Bottom', 'Taste every bottle on the first shelf.', 'All twelve bottles on the first shelf tasted.', (d) => OPENING_ROSTER.filter((p) => d.consumed[p]).length, OPENING_ROSTER.length),
  now('clean', 'Back to Normal', 'Undo everything at once.', 'The Neutralizer put her right.', (m) => m.calmed),
  now('several', 'All at Once', 'Have five potions working on her together.', 'Five potions at work at the same time.', (m) => m.working >= 5),
  now('cauldron', 'The Whole Cauldron', 'Drink the largest dose there is.', 'She drank a whole cauldron of it.', (m) => m.dose >= 10),
  now('sat', 'Mind the Beams', 'Let her outgrow the room, and see what she tries first.', 'She sat down to keep her head clear of the beams.', (m) => m.sat),
  now('roof', 'Through the Roof', 'Let her grow until the shop gives way.', 'The roof came off.', (m) => m.roof),
  now('trees', 'Above the Treetops', 'Make her taller than anything in the garden.', 'She could see over every tree.', (m) => m.height >= 12),
  now('tiny', 'Shelf Size', 'Make her small enough to stand among the bottles.', 'She was no taller than a bottle.', (m) => m.height <= .25 && m.shape.flat < .5),
  now('ceiling', 'Other Way Up', 'Get her standing on the ceiling.', 'Down was up for a while.', (m) => m.shape.gravity > .6),
  now('afloat', 'Off the Ground', 'Get both her feet off the floor.', 'She left the floor.', (m) => m.shape.buoyancy > .6),
  now('round', 'Perfectly Round', 'Make her as round as a ball.', 'She was more ball than alchemist.', (m) => m.shape.inflate > .8),
  { id: 'parade', name: 'Hold the Strings', hint: 'Find the bottle that belongs in a parade.', note: 'She was the biggest balloon in town.', met: (d) => !!d.discoveries['51'] },
  now('fur', 'Winter Coat', 'Cover her in fur, up to the chin.', 'Thick fur everywhere but her face.', (m) => m.shape.fur > .85),
  now('statue', 'Perfectly Still', 'Turn her to stone.', 'She made a good statue.', (m) => m.shape.stone > .9),
  { id: 'ruined', name: 'Nothing Left to Mend', hint: 'Have her outgrow every piece of an outfit.', note: 'Every piece of an outfit came apart.', met: (d) => !!d.ruined?.length },
  counted('wardrobe', 'Hard on Clothes', 'Have her outgrow every outfit she owns, down to the last piece.', 'All of her outfits have come apart at least once.', (d) => d.ruined?.length ?? 0, OUTFITS.length),
  now('mended', 'Good as New', 'Mend everything that is torn.', 'Not a loose thread anywhere.', (m) => m.mended),
  counted('brew', 'Something New', 'Brew something of your own, and taste it.', 'Her first brew.', tasted, 1),
  counted('recipes', 'Another Way to Make It', 'Find three recipes for the same brew.', 'Three recipes, one brew.', (d) => Math.max(0, ...d.brews.map((b) => b.recipes.length)), 3),
  { id: 'soup', name: 'Lunch', hint: 'Brew something perfectly ordinary.', note: 'It really was soup.', met: (d) => d.brews.some((b) => b.id === 'b19' && b.tasted) },
  counted('brews', 'Every Last Brew', 'Taste every brew the cauldron can make.', 'All of the brews tasted.', tasted, BREWS.length),
  { id: 'look', name: 'One for the Album', hint: 'Save a look from the sandbox.', note: 'A look worth keeping.', met: (d) => d.looks.length > 0 },
  ...COMBOS.map((c): Achievement => ({ id: `combo-${c.id}`, name: c.name, hint: COMBO_HINTS[c.id], note: c.summary, met: (d) => d.combos.includes(c.id) })),
];
/** The ones earned just now. The caller keeps them. */
export const newlyMet = (d: SaveData, m: Moment | null) => ACHIEVEMENTS.filter((a) => !d.feats?.includes(a.id) && a.met(d, m));
