# Tasks

Milestones come from the project brief. Each one stays playable before the next begins.

## Completed

**Milestone 1: first loop**
- Shop, rigged 3D Tessa prototype, bottle selection, doses, drinking, reactions, journal, local save
- Giant's Draught, Pixie's Tonic, Helping Hands and the Neutralizer

**Milestone 2: opening twelve**
- 01, 02, 07, 09, 10, 11, 20, 27, 28, 29, 33, 46, all stackable and interruptible
- Height readout, phone landscape and portrait, tablet tray, keyboard, reduced motion

**Brought forward from milestone 3**
- Contact with the beam, ceiling and roof, falling debris, outside view, room restoration (refused while she is too tall), scene reset

**Milestone 3: garments and camera**
- Rebuilt face, hair and a slimmer figure
- Swipe, drag or keys to orbit; the shop has four walls that fade when they are in the way
- Eight outer garments with separate condition, left and right boots included: strain, split seams, holes, then pieces on the floor. The capelet goes first, then belt and boots, skirt and hat; knits last
- Mending per piece or all at once, independent of the Neutralizer and of the room. Refused while a piece would only split again
- Coverage check from 36 directions at 14 shapes with every outer garment gone

**Milestone 4, first part: potions**
- All 50 potions playable, each with its own look, reactions and journal entry
- 50 bottles that differ by shape and color, twelve to a shelf page
- Unlocks at 10, 20 and 35 discoveries, concentrated doses at 35, five secret combinations

## Active

- [ ] Racks and door react to contact (they do not move or break yet)
- [ ] Clothing damage is not saved across a reload

## Next

**Rest of milestone 4.** Mixing two bottles (10 discoveries), custom brewing (20), rare ingredients (35), sandbox (50).

**Milestone 5: polish.** Final character art, lighting, photo mode, sound, performance on real phones.

## Blocked

- Testing on a real iPhone: needs a person with the device. All phone checks so far are emulated screen sizes.
- Final character art: needs an artist's model. Steps are in [docs/CHARACTER.md](docs/CHARACTER.md).

## Tuned defaults the brief left open

| Rule | Value |
|---|---|
| Shrinking dose curve | Reciprocal of growth, so equal doses of 01 and 02 cancel exactly |
| Growth Spurt | 2.2x at a full bottle, five uneven bursts |
| Helping Hands, Bigfoot, High Strider | 2.5x, 2.4x and 1.7x at a full bottle |
| Garment limits | Capelet splits at 1.15x and falls at 1.24x; belt 1.42x; boots 1.75x; skirt 2.6x; hat 3.2x; turtleneck 4.6x; tights 5.2x. Shrinking harms nothing: the outfit takes itself in |
| Slow Burn | 15 s times the dose, spent on the next potion |
| Overall size limits | 1/20 to 12x. Doses past a limit still count and a notice says so |
| Active effects after a reload | Not restored; Tessa starts at baseline |

## Known differences from the reference art

- Racks look smaller beside Tessa than in reference 01, because they are built at the brief's 8 ft and she is 5 ft 4 in.
- Character gaps are listed in [docs/CHARACTER.md](docs/CHARACTER.md).

## Resume here

`npm install && npm run build && npm test && npm run check:browser`, then start with mixing: the two-bottle rules can reuse `COMBOS` in `src/sim/catalog.ts` and `Simulation.drink`. The browser checks take two to four minutes on four cores; run groups with `-- --only=` while working.
