# Potion Shoppe (prototype)

A single-player 3D browser game. Tessa Belladonna, a 26-year-old alchemist, tests unlabeled potions on herself and writes down what happens. TypeScript, Three.js and Vite. Everything runs locally: no accounts, services or network calls after loading.

**This is a prototype.** Tessa and the shop are placeholder 3D models, not final art. See [docs/CHARACTER.md](docs/CHARACTER.md) for what they are made from and how to replace them.

## Run it

Needs Node 22 or newer.

```sh
cd potion-shoppe
npm install
npm run dev        # open the printed address; the "Network" address works from a phone on the same Wi-Fi
```

| Command | What it does |
|---|---|
| `npm run build` | Type-check and build a static site into `dist/` |
| `npm run preview` | Serve that build |
| `npx vite build --mode single` | One self-contained HTML file in `dist-single/` |
| `npm test` | Simulation and save tests |
| `npm run check:browser` | Acceptance checks in headless Chromium against `dist/`. Needs Playwright. Add `-- --only=wardrobe,orbit` to run some groups, `-- --captures` to refresh `docs/captures` |

## Play

Choose a bottle on the shelves (or from the tray on narrow screens), choose a dose, press **Drink**. A bottle gets its name once the result is visible. Effects stack until you use the **Neutralizer**, which is always at the bottom right. Once she is herself again, a button above it restores a broken room and then mends torn clothes.

**Brew** opens the cauldron. Two bottles and a method (simmer, shake or moonlight) make one of 24 brews, which goes on a shelf of its own. A recipe always gives the same brew, but never one that does what either bottle does. Tessa's hunches point toward brews not found yet, and the journal keeps every recipe.

**Swipe or drag** across the shop to walk the camera around her. **Pinch**, or scroll, to move closer or further away; two fingers together slide the view. The round button at the bottom left returns to the front.

Her clothes have limits. They pull tight, split and break as she outgrows them, starting with the capelet and the toes of her tights, and the pieces stay on the floor. Five outfits are in the menu, each with its own damage. The Neutralizer brings back her size, not her clothes: mend them one at a time in the menu. The crop top and shorts beneath are enchanted and stretch to any size.

Twelve potions are on the shelves at first. More arrive at 10, 20 and 35 discoveries, up to all 57; the shelf switcher at the bottom left changes the bottles on the racks. Some pairs do something extra together.

**Positions** (the figure at the lower left, or `P`): stand, sit, cross-legged, hug knees, kneel, crouch, hands on hips, wave, reach up. When she grows close to the beams she sits down by herself; if the potion takes her further she cracks them sitting, then stands up through the roof. Choosing *Stand* overrules her.

**Sandbox** opens at 50 discoveries. It has a dial for everything a potion can change, a random mix, and saved looks to turn back into. *Skip ahead* in the menu opens it at once, along with every shelf and dose, and leaves the potions unidentified. Clothes and the shop still break, and the Neutralizer clears the dials too.

Sound effects are made in code and start after the first tap or key press; `M` or the menu turns them off. Three little stings (a secret combination, a new shelf, a new brew) were designed with [jsfxr](https://github.com/chr15m/jsfxr).

**Cloth.** The faint weave and leather grain on her clothes come from three materials in `tools/materials`, made with [Material Maker](https://github.com/RodZill4/material-maker). `tools/cloth.py` explains how to export and repack them.

**Achievements.** The journal has a second page with 32 achievements, the five secret combinations among them. Each shows only a hint until it is earned. They are kept across visits, and an older journal gets credit for what it already shows (`src/sim/achievements.ts`).

**Her voice.** Every line Tessa can say was recorded in advance with [Kokoro](https://github.com/hexgrad/kokoro) (Apache 2.0; one of its voices, lifted and lightened so she sounds lively and young), so nothing is generated or sent anywhere while you play. Her mouth follows the recording, and her voice gets lower and slower as she grows, higher and quicker as she shrinks. The menu turns it off. After changing any of her lines, run `python tools/voice.py`; it records only what is new, and a unit test fails if a line has no recording.

Keyboard: arrows choose a bottle, `Page Up` and `Page Down` change shelves, `Q` `E` `W` `S` move the camera and `C` returns it, `[` `]` change the dose, `D` drinks, `N` neutralizes, `J` opens the journal, `B` opens the cauldron, `X` opens the sandbox, `+` and `-` zoom. The menu has a height readout, reduced motion, a bottle list, mending, room restoration and a scene reset.

The journal, bottle assignments and settings are kept in the browser's local storage. The scene is kept there too: after a reload Tessa has the same shape, position and torn clothes, potions still at work carry on, and a broken roof is still broken. A scene that cannot be read is ignored. The menu's scene reset clears it and keeps the journal.

## How it fits together

| Path | Role |
|---|---|
| `src/sim/catalog.ts` | All 57 potions by stable ID, doses, opening roster, unlock waves and combinations |
| `src/sim/simulation.ts` | Pure, deterministic game state in fixed 1/60 s steps. Tessa's shape is derived from effect records each time, so clearing the records is the cure |
| `src/sim/brews.ts` | The 24 brews, and the rule that decides what two bottles make |
| `src/sim/garments.ts` | How far each garment stretches before it strains, splits and breaks |
| `src/sim/save.ts` | Versioned local save, unlocks |
| `src/character/` | Rig solver, animation, painted face, toon materials, torn cloth (`fabric.ts`), fallen pieces (`debris.ts`), body shapes (`body.ts`), moving hair and cloth (`soft.ts`), fur, whole-body effects (`figure.ts`), reactions and dialogue |
| `src/world/` | Shop geometry, roof (`roofing.ts`), broken timber (`rubble.ts`, using cannon-es), cauldron, bottles, furniture along the front wall (`bench.ts`), sound (`sound.ts`), painted textures, camera, and `quality.ts`, which lowers the resolution while a device cannot keep up |
| `src/ui/` | Interface; talks to the game only through actions |
| `tools/build_tessa.py` | Generates `src/character/tessa.glb` |
| `tools/squeeze.py` | Packs that model into `tessa.pack`, the file the game downloads (11 MB becomes 1.6 MB; `src/character/unpack.ts` opens it) |

For debugging, add `?debug` to the address to get `window.__shoppe`; `&manual=1` stops the clock so `__shoppe.step(seconds)` can drive it.

`turntable.html` (dev server only) shows the character alone, for inspecting layers and expressions.
