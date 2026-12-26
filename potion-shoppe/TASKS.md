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
- The brief's 50 potions playable, each with its own look, reactions and journal entry
- 50 bottles that differ by shape and color, twelve to a shelf page
- Unlocks at 10, 20 and 35 discoveries, concentrated doses at 35, five secret combinations

**Milestone 4, second part: more shapes and the cauldron**
- 57 potions: weight gain and loss, a natural hourglass and its two halves, a fur coat that spreads and thickens, and a parade balloon with ropes. Balloon Bloom is a proper sphere; the head grows upward from the chin
- Clothes give way much sooner, toes first; five outfits; a slim crop top and shorts beneath
- Limits raised as far as the numbers hold (see the table)
- Pinch, wheel and key zoom
- Simulated hair, tail, capelet, skirts, body wobble, torn clothes and broken timber
- Plain, nervous dialogue in place of quips, and a face that shows it: two new moods, wandering eyes, uneasy blinking
- The scene survives closing the page: shape, potions at work, clothes, position and room damage
- Nine positions to put her in, and sitting down by herself to stay under the beams
- The sandbox: a dial for every change, random mixes, saved looks, and a way to skip ahead
- Racks rock when the building is hit and slide aside when she grows into them; the door swings open when the roof goes
- A village, hills and garden outside
- Sound effects made in code, optional reading aloud, and a resolution that adjusts itself on slow devices
- Brewing: two bottles and a method, 24 brews that behave like no ordinary potion, recipes, hunches, a cauldron in the shop

**Second quality pass**
- Face drawn like a cel-shaded game character: shadow shapes painted in advance and turned with the light, fuller brows, a softer blush
- Hair with pointed tips that lies over the cape, over strong shoulders and over the balloon
- Balloon: her belly parts the crop top from the shorts, and a skirt hangs from the widest part of her
- Muscle: drawn shoulder caps, biceps, triceps and forearms to match the stomach
- Fur in tufts of fine strands; cat ears that stand on the hat brim, and a pale tail tip
- Feet with ankles, nails and cords; crisp drawn shadows under everything
- Roof made of rafters, boards and slates that break into splinters; rubble shrinks out of the camera's way
- Countryside redrawn: clouds, firs, bark, water, well, houses
- Arms blend between poses by the bend of the elbow, so a straight arm no longer snaps
- Bottle pictures outlined so the glass shows on pale cards

## Active


## Next

**Third pass.** Furniture along the shop front, seen from behind her (`src/world/bench.ts`): workbench, shelf, herbs, bookcase, barrel, crate, broom, plants. Fairy wings lie level under the ceiling, curve forward once wider than the room, beat slower as they grow, and stay whole on screen in the usual view. Clean crop top and shorts edges on the balloon and strong arms. The skirt covers one oversized leg. Shelf contents vanish with the shelf when the camera swings behind it. Fur spaces itself along the balloon instead of stretching. Weight gain is one smooth figure: each leg fills out about its own middle, the hips join them without bunching, and the belly rounds over the waistband. Waistbands stay on her when the belt goes. Drawn abdominal lines fade on the balloon. Long arms bend in one curve from shoulder to hand (`BODY_SKIN` in `src/character/body.ts`) and lengthen gradually below the shoulder, so the crop top and capelet are never drawn out along them. Very long arms hang in even loops that rest on the floor, hands in view beside her feet, and leave the balloon smoothly. Strong arms round out into the balloon instead of keeping two lumps. Strained cloth shows a few uneven pull lines instead of even folds that looked like ribs, and the belt and waistband follow her waist. The right wall has a potting table, a sack of soil and a lemon tree. The skirt's waistband closes on a fuller waist. A settle and a tall clock stand along the side wall. The floor continues further on tall phones once she has grown, and the camera moves up when her feet reach toward it (`fore` in `src/world/stage-camera.ts`), so the bottom bar never covers her toes. The cat ears are cupped, lined and tufted, end exactly at the hat brim (`ROOT` in `src/character/tessa.ts`), and push the hat off from about two bottles; the tail is one smooth sweep. Jelly, glass and half invisibility draw her whole outfit again: soft-edged cloth writes its own alpha in `Veil` (`src/character/figure.ts`), and the `fabric` check covers it. Fur turns to jelly, glass or stone with her (`FURFORMS` in `src/character/fur.ts`), outlines change color too (`inked` in `src/character/tessa.ts`), and stone is shaded in three flat tones with her features and the folds of her clothes cut into it. The chest is smoothed to a plain form in the base mesh, and the shorts' waistband turns in so it never stands open. Every tear is one connected shape whose middle lies on the cloth (`gap` and `slit` in `src/character/fabric.ts`), so there are no specks around the holes, and the sweater splits up its side seams. On a small balloon the shorts keep to her legs and roll onto the ball from the waistband down (`ballShare` in `src/character/body.ts`); skirts hang clear of her hips.

**Tried and dropped.** Skipping the countryside while it is out of sight: it is only 3 to 4% of the triangles.

**Largest doses.** On a balloon of several bottles her arms grow with the ball and run smoothly out of it, with muscle or without, and her head stays above it. Fairy wings beat again (a comment had swallowed that line), are framed by true perspective, and past about nine doses push out the beam, ceiling and roof, so she flies clear with both pairs upright. She floats up when a ceiling breaks instead of jumping. Paper Thin, Springwater and Paper Lantern: cape, hair and light are worked out on the round figure, so layers no longer cut through each other when she is flat or squashed. The shorts stay on her legs until the ball is wide enough to take them in. All 24 brews were looked at with the game's own camera.

**Pairs.** Sixteen more pairs were looked at with the game's own camera. The smooth bend of long arms follows her size and thinness; hanging hands stop above the floor at every arm length; the underlayer is a darker stone than her skin; wings stay under the roof until it breaks, which now follows the ceiling at once; past five bottles of balloon her head grows a little, so her face can be read.

**Outfits and positions.** The four other outfits were looked at under ten potions, and the low positions with changed bodies, with the game's own camera. Trousers wrap the balloon in one clean seat with no knit showing through; skin no longer shows at the waist of the knit (`build_tessa.py` now clears it); the knit has an inside, so tears never show black; a sleeve that slides up a long arm bends where it lies; long arms hang beside a long skirt instead of behind it; bare toes under trousers keep their shape. When she sits with nothing over her shorts, their legs come down toward the knee (`lowerHem` in `tessa.ts`). Her hands rest on top of strong thighs, and layers stay inside folded skirts and trousers.

**Sitting down in every outfit.** On phones the camera comes closer when she sits, kneels or crouches; on wide screens it stays back so that the shelves remain in view. A long skirt now rests on her thighs, and over crossed legs it covers knees and boots, with her hands on top of it. The dark lining is hidden while she is folded up, where it only tangled with the skirt. The Gothic and Summer costumes have their own lining and belt loops, which used to turn white. The light and dark rims of a tear fade when the cloth is seen edge-on, where they smeared into streaks. Across her lap a long skirt is drawn as one smooth sheet through the cloth net, which removed a pointed fold there. Hair swings out only so far at each joint, so it no longer crumples when she drops or shrinks. Fallen planks between the camera and her are found along their whole length. Cross-legged, the skirt sags between her knees, and big feet are drawn in so that they show in its opening. All 24 brews were looked at in the four other outfits. Still weak: with very long legs her knees reach past the skirt.

**A recorded voice.** All 401 lines are recorded with Kokoro and packed into one file. A speech recogniser wrote each one down again: 91% came back word for word, and the rest were mostly sound-alikes; nobody has listened to every line. She finishes what she is saying before going on, unless something sudden happens. Three stings come from jsfxr. UniRig and HY-Motion need a large NVIDIA graphics card, and HY-Motion’s licence rules out the EU, UK and South Korea, so neither is used.

**Cloth you can see up close.** Woven wool, leather grain and cotton were designed in Material Maker and laid faintly over her clothes; from across the room they fade into the painted colour. The trousers no longer show through the back of the belt, their strain creases gather at the knee, and she is cut off mid-sentence about half as often (4 of 51 lines in a test session, mostly when the ceiling goes).

**Getting up and down, a lighter voice, a smaller download.** She now bends down over her feet before she gets onto the floor, moves one leg after the other, and her upper body gives as her weight lands; she gets up the same way. After the first voices sounded too old and deep, she was recorded again with a blend of two Kokoro voices (`af_heart`, `jf_alpha`), about a fifth higher and with a shorter resonance. The user then chose a livelier take, which is the one in the game now: `af_heart` alone, raised by about a quarter (`tools/voice.py` defaults). The model file is 1.6 MB instead of 11 MB. The first picture waits for all its drawing programs together, where the browser allows it.

**Standing, sipping, sitting closer.** Standing, she rests on one leg and changes over every few seconds: the hip rises, the other knee softens and the shoulders tip back. She shrinks from the bottle before a sip and shudders after it. When she is down on the floor the camera comes as close as the outer bottles allow.

**Changes she takes part in.** Swelling up tips her from foot to foot with her arms out for balance; growing muscle comes in surges, and she hunches and closes her fists at each one. The garden well steps aside when it would stand between her and the camera.

**Played as a newcomer on a phone-sized screen.** After the first discovery a one-time note says how to turn the camera and come closer, unless the player already has. Long potion names fit their boxes on the brewing page. While her feet grow she lifts one after the other, and a growing head sways on her neck.

**The later game and the wreck.** Every sandbox tab shows on a wide screen. A roof slab left standing on its edge tips over and slides down: over repeated falls of 46 slabs, about one stays up where about three did. Buckles and brooches fall flat instead of balancing on edge.

**Achievements.** Asked for by the user: 27 of their own plus the five secret combinations, on a second page of the journal, earned from what really happens in the simulation. Unit tests check that no hint names a potion and that older saves load and get credit; a browser check earns two, reloads and finds them again.

**All 24 brews watched from start to finish.** The Understudy's double stays solid while the first Tessa fades (both used to). Jelly Mold no longer brings out the parade balloon's ropes. Nesting Doll keeps the full-size Tessa inside the picture. After the Neutralizer a button above it restores a broken room, then mends torn clothes. A very long leg keeps the natural length of its knee, so a bent one is round instead of ending like a cut pipe (`src/character/body.ts`).

**Mixes and a phone session.** Twelve two-potion mixes watched: the second Tessa stays visible when the first is invisible, a springing long-legged Tessa keeps her hat in the picture, and clasped hands rest on her stomach when her hips are wide. A long skirt is drawn out over knees that have outgrown it, and her hands lie on the cloth (`src/character/soft.ts`, `lapAt`). Played at phone size through the buttons: big feet stay in the picture when she sits, messages clear the Brew button on a phone held sideways, and mending everything says so in a few words.

**Other outfits, shadows and the sandbox on a phone.** All four other outfits put through growth, ball, muscle, Bigfoot and weight gain. A torn long skirt shows her leg and the inside of the skirt through its slit, not the room behind her. Loose threads fade with distance instead of breaking up into dots. The shadow offset grows with her size (`src/main.ts`), which ends zigzag shadows on a giant's skin and most of the notch at the trousers' inseam. Six position changes in a long skirt watched every tenth of a second: no jumps. The sandbox played at phone size through its buttons; messages keep clear of its button.

**Sliders, side and back views, fallen slabs.** Every sandbox slider dragged to both ends at phone size (47 shots). "Reset her" now puts the sliders back at once; before, they showed the old numbers. Very large feet stay above the panel on a phone. The row of tabs fades out where it runs on. Six changes seen from the side and from behind in two outfits: locks of hair no longer come through her arms on the ball. A slab still standing 3.5 s after a collapse lets go of whatever props it up and falls toward the middle of the room (0 of 46 left standing, in ten collapses; it was 2 or 3). Only a slab that is really standing keeps the pile awake, so it is still within 15 s.

**Heel, tail, fields, first minutes.** The heel is a quarter circle instead of a square corner (`tools/build_tessa.py`), so a very large foot looks right from the side; the front is as it was. The cat tail bends in one S that reads from the front, side and back. On the ball, her front locks rest on her outstretched arms (`hard` balls in `src/character/soft.ts`), also with long arms. The ploughed fields on the hill are nearer the greens around them. Ten pairs of potions looked at from the front and side. Journal, achievements, brewing and menu opened and closed at phone size, both ways up. Drinking the only known bottle again points a new player to the others, once.

**Brews, faces, Neutralizer, sound levels.** All 24 brews watched from first sip to settled: nothing to fix. Fifteen moods seen close up; the lids now snap shut and open, so hardly a frame shows them half way. The Neutralizer's button eases her back from six strange states, and ten end with nothing left over. She says she is "the right size again" only when her size had changed. In narrow windows, messages keep clear of the top buttons and the shelf switch sits above the open tray. Loudness measured through the game's own mixer: 401 voice lines within 4 dB of each other, peak 0.71, none cut off, always above the effects. Rips, thuds and cracks no longer get quieter as she grows, and the faintest effects are brought up (`loudness` in `src/world/sound.ts`).

**True words, a view from above the clouds, long skirts on the floor.** What she says is now checked against what can be seen (`truthful` in `src/character/reactions.ts`): nothing about a boot or belt she has lost, a beam that is gone, or being short while she is still a giant; five new lines recorded. Above about 35 metres the country changes with her instead of growing along: hills sink, their trees shrink to specks, and the ground becomes farmland, woods, towns and rivers that keep getting smaller however far she grows, with small clouds drifting past her legs (`country` in `src/world/countryside.ts`). Long skirts used to sink through the boards when she sat or knelt; the hem now lies out over the floor, and over her shins when she sits sideways.

**A camera that keeps up, small phones, seated skirts.** However fast she grows, she presses against the edge of the shot and pushes it back, and her face stays in it. Upside down on a phone held sideways, her feet stay clear of the top buttons. On upright phones the bottom row no longer overlaps at any width down to 320 pixels: the shelf switch says "1 of 5" there. The small clouds never drift in front of her. Seated in a long skirt while partly inflated, the cloth keeps its folds and stays above the floor.

**Small things on the floor, and a kinder first minute.** Shrunk below a metre, she finds what was never swept up, at true size: a cork, a coin, a button, two dry leaves, lavender buds, crumbs, and a ladybird that walks about and keeps its distance (`src/world/oddments.ts`). Very small, she notices it and says so (two new lines). Coming closer with the pointer near her holds on to her instead of the bare floor. She gets up a little sooner when she is too round to sit, before her legs would come through her skirt. Brewing methods say what they involve before two bottles are chosen, bottle names no longer break in the middle of a word, and with one shelf of bottles the switch reads "Bottles" and "Brews".

**Round AB: sleeves, wrists, standing about, fallen clothes.** When she lifts a hand to her face, her sleeve now comes out from under the cape instead of the cape lying across it (`armTuck` in `soft.ts`, `FOREARM` in `toon.ts`). Wrists no longer bend past about 70 degrees; the forearm shares the twist. With a lot of muscle her elbows go outward, so her forearms no longer sink into her chest. Between changes she shifts her weight from hip to hip with a small step, which could hardly be seen before. Torn clothing lies on the floor instead of hovering a few centimetres above it, sags as it settles, and has a soft shade under it when she is tiny. The brewing panel fits a phone held sideways and keeps "Brew it" in view. Known: in the hands-on-cheeks pose, seen from one side, a small patch of sleeve shows through the cape.

**Known rough spots.** Never tried on a real phone. Sound levels are measured, not listened to.

**Rest of milestone 4.** Rare ingredients (35 discoveries), sandbox (50). Brewing with a brew as an ingredient would fit the same rule.

**Milestone 5: polish.** Final character art, lighting, photo mode, performance on real phones.

## Blocked

- Testing on a real iPhone: needs a person with the device. All phone checks so far are emulated screen sizes.
- Final character art: needs an artist's model. Steps are in [docs/CHARACTER.md](docs/CHARACTER.md).

## Tuned defaults the brief left open

| Rule | Value |
|---|---|
| Shrinking dose curve | Reciprocal of growth, so equal doses of 01 and 02 cancel exactly |
| Growth Spurt | 2.2x at a full bottle, five uneven bursts |
| Helping Hands, Bigfoot, High Strider | 2.5x, 2.4x and 1.7x at a full bottle |
| Garment limits | Tights open at the toes from 1.06x. Capelet splits at 1.05x and falls at 1.12x; belt 1.20x; boots 1.32x; skirt 1.55x; hat 1.85x (cat ears count too); turtleneck 1.95x; tights 2.10x. Every change of shape counts by how much that part of her gains: one full balloon bursts everything but the hat, two bottles of muscle burst the knit, skirt, tights and boots. Shrinking harms nothing: the outfit takes itself in |
| Slow Burn | 15 s times the dose, spent on the next potion |
| Size limits | Overall 1/10,000 to 1,000,000x; hands, feet and head to 100x; arms and legs to 200x; muscle and balloon to 30 full bottles' worth. The hourglass stops at a natural full figure. Doses past a limit still count and a notice says so. Feet grow by the full amount to 4x, then by less for each bottle, so that she always stands on them; hands do the same with more room, and rest on the floor once they reach it |
| Brewing | Open from the start. The order of the bottles does not matter, each method gives a different brew, and a brew never changes anything that either bottle changes |
| Active effects after a reload | Restored exactly, with clothes, room damage and position. The brief asks only for discoveries and bottle assignments |

## Known differences from the reference art

- Racks look smaller beside Tessa than in reference 01, because they are built at the brief's 8 ft and she is 5 ft 4 in.
- Character gaps are listed in [docs/CHARACTER.md](docs/CHARACTER.md).

## Resume here

`npm install && npm run build && npm test && npm run check:browser`, then start with rare ingredients: `brewOf` in `src/sim/brews.ts` decides what a recipe makes. The browser checks take several minutes on four cores; run groups with `-- --only=` while working.
