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

## Active

**Milestone 3: garments** (nothing here is playable yet; clothing currently grows with her)
- [ ] Condition per garment in the simulation, left and right boots separate
- [ ] Strain, split and break looks for each garment; leather fails before knit
- [ ] Coverage test in every pose before any garment is allowed to fail
- [ ] Mending in the shop menu, independent of the room and of the Neutralizer
- [ ] Racks and door react to contact

## Next

**Milestone 4: content.** The other 38 potions, combinations, recipes, unlocks at 10/20/35/50 discoveries, concentrated doses, sandbox.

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
| Slow Burn | 15 s times the dose, spent on the next potion |
| Overall size limits | 1/20 to 12x. Doses past a limit still count and a notice says so |
| Active effects after a reload | Not restored; Tessa starts at baseline |

## Known differences from the reference art

- Racks look smaller beside Tessa than in reference 01, because they are built at the brief's 8 ft and she is 5 ft 4 in.
- Character gaps are listed in [docs/CHARACTER.md](docs/CHARACTER.md).

## Resume here

`npm install && npm run build && npm test && npm run check:browser`, then start with garment condition in `src/sim/simulation.ts`. Garment meshes are already separate and listed in `GARMENT_MESHES` in `src/character/tessa.ts`.
