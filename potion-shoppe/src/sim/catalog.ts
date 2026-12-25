/**
 * All 57 potions, keyed by permanent ID. This is data only: the simulation interprets `effect`.
 */
/** Multiplicative channels rest at 1, additive ones at 0. */
export const MULTIPLIED = ['scale', 'hands', 'feet', 'legs', 'arms', 'head', 'hair', 'armL', 'armR', 'legL', 'legR', 'tempo', 'room'] as const;
export const ADDED = ['buoyancy', 'glow', 'cat', 'muscle', 'inflate', 'plump', 'heft', 'glassTop', 'glassLow', 'fur', 'rubber', 'spring', 'stone', 'gel', 'crystal', 'flat', 'fade', 'wings', 'gravity', 'double'] as const;
export type Multiplied = typeof MULTIPLIED[number]; export type Added = typeof ADDED[number]; export type Channel = Multiplied | Added;
/** Channels that describe her proportions, which Restoring Balance evens out. */
export const PROPORTIONS: Channel[] = ['hands', 'feet', 'legs', 'arms', 'head', 'armL', 'armR', 'legL', 'legR', 'muscle', 'inflate', 'plump', 'heft', 'glassTop', 'glassLow'];

export type Timing =
  | { type: 'smooth'; seconds: number }
  /** Starts gently and keeps speeding up until it is done. */
  | { type: 'rush'; seconds: number }
  | { type: 'bursts'; count: number; burst: number; pause: [number, number] }
  | { type: 'continuous' };

export type ModifierOp = 'balance' | 'invert' | 'echo' | 'wild' | 'double' | 'catalyze' | 'chain' | 'runaway' | 'remedy' | 'panacea';
export type EffectSpec =
  /** Multiplies a channel. full > 1 uses 1 + dose*(full-1); full < 1 uses the reciprocal curve so it can never reach zero. */
  | { kind: 'multiply'; channel: Multiplied; full: number; timing: Timing }
  /** Adds dose*full to a channel. */
  | { kind: 'add'; channel: Added; full: number; timing: Timing }
  /** Grows (or shrinks, with a negative rate) without stopping, in log2 units per second, until the channel's limit. */
  | { kind: 'grow'; channel: Multiplied; rate: number }
  /** Swings between larger and smaller for as long as it lasts. */
  | { kind: 'swing'; channel: Multiplied; full: number; period: number }
  /** Several channels on their own schedules, in seconds. */
  | { kind: 'several'; seconds: number; parts: { channel: Channel; full: number; after?: number; seconds?: number }[] }
  /** One limb, chosen by the effect's own seed. */
  | { kind: 'limb'; full: number; timing: Timing }
  /** Several regions at once, each with its own seeded amount. */
  | { kind: 'jumble'; timing: Timing }
  | { kind: 'recolor'; timing: Timing }
  | { kind: 'costume'; outfit: 'gothic' | 'summer'; timing: Timing }
  | { kind: 'delayNext'; seconds: number }
  /** Something out of the cauldron: each part follows its own rhythm. `seconds` is how long it takes to show itself fully. */
  | { kind: 'brew'; seconds: number; parts: import('./brews').BrewPart[] }
  /** Acts on other potions instead of on Tessa. */
  | { kind: 'modifier'; op: ModifierOp };

export interface Potion {
  id: string; name: string; category: 'size' | 'parts' | 'body' | 'form' | 'look' | 'magic' | 'modifier' | 'remedy' | 'brew';
  summary: string; effect: EffectSpec;
  taste: string; duration: string; recommended: string; notes: string;
}

const smooth = (seconds: number): Timing => ({ type: 'smooth', seconds });
const rush = (seconds: number): Timing => ({ type: 'rush', seconds });
const UNTIL = 'Until reversed.';

export const CATALOG: Potion[] = [
  { id: '01', name: 'Giant’s Draught', category: 'size', summary: 'Doubles overall size at a full bottle.', effect: { kind: 'multiply', channel: 'scale', full: 2, timing: smooth(3.6) },
    taste: 'Fresh basil and something loamy.', duration: 'Until reversed.', recommended: 'A sip, somewhere with a high ceiling.', notes: 'The cape gives way first, then the boots. My heart was racing. I should take the cape off beforehand.' },
  { id: '02', name: 'Pixie’s Tonic', category: 'size', summary: 'Halves overall size at a full bottle. Exactly undoes an equal dose of Giant’s Draught.', effect: { kind: 'multiply', channel: 'scale', full: .5, timing: smooth(3.2) },
    taste: 'Sugared violets, then pepper.', duration: 'Until reversed.', recommended: 'A mouthful. Move the cat bowl first.', notes: 'Everything sounds louder when I am small. It undoes the same dose of Giant’s Draught exactly.' },
  { id: '03', name: 'Titan’s Blood', category: 'size', summary: 'Tenfold growth, very fast, all in one go.', effect: { kind: 'multiply', channel: 'scale', full: 10, timing: rush(3.2) },
    taste: 'Iron and thunder.', duration: UNTIL, recommended: 'A drop. Outdoors. Far outdoors.', notes: 'Fifty-three feet at a full bottle, in about three seconds. I was too frightened to move my feet.' },
  { id: '04', name: 'Dewdrop', category: 'size', summary: 'Shrinks her to a tenth of her size at a full bottle.', effect: { kind: 'multiply', channel: 'scale', full: .1, timing: smooth(3.4) },
    taste: 'Rain off a leaf.', duration: UNTIL, recommended: 'A drop. Close the windows first.', notes: 'Six and a half inches at a full bottle. I felt dizzy the whole way down, and cold on the floor.' },
  { id: '05', name: 'Everrise', category: 'size', summary: 'Slow growth that never stops on its own.', effect: { kind: 'grow', channel: 'scale', rate: .062 },
    taste: 'Yeast.', duration: 'Keeps going. Stronger doses grow faster.', recommended: 'None. If you must, a drop, with the Neutralizer in your other hand.', notes: 'So gradual that I did not notice until my hat touched the ceiling. It does not stop on its own.' },
  { id: '06', name: 'Diminishing Returns', category: 'size', summary: 'Slow shrinking that never stops on its own.', effect: { kind: 'grow', channel: 'scale', rate: -.062 },
    taste: 'Soup, but less each spoonful.', duration: 'Keeps going. Stronger doses shrink faster.', recommended: 'A drop, and set a timer.', notes: 'I thought the furniture had been moved. It was me. It does not stop on its own.' },
  { id: '07', name: 'Growth Spurt', category: 'size', summary: 'Growth in irregular bursts, with pauses that are never the same length.', effect: { kind: 'multiply', channel: 'scale', full: 2.2, timing: { type: 'bursts', count: 5, burst: .55, pause: [.7, 2.6] } },
    taste: 'Fizzy. Aggressively fizzy.', duration: 'Until reversed. The bursts end after about ten seconds.', recommended: 'A sip. Wait for all five.', notes: 'Five jumps with pauses between. Each time I thought it was over. It is better to sit down first.' },
  { id: '08', name: 'Pendulum', category: 'size', summary: 'Grows, then shrinks, then grows again, like a clock.', effect: { kind: 'swing', channel: 'scale', full: 1.9, period: 9 },
    taste: 'Salt, sweet, salt, sweet.', duration: 'Swings until reversed.', recommended: 'A sip, sitting down.', notes: 'Up, then down, over and over. I felt seasick after a minute. Do not hold anything hot.' },
  { id: '09', name: 'Helping Hands', category: 'parts', summary: 'Enlarges both hands. Everything else stays put.', effect: { kind: 'multiply', channel: 'hands', full: 2.5, timing: smooth(3) },
    taste: 'Warm bread crust.', duration: 'Until reversed.', recommended: 'A sip, for opening jars.', notes: 'Tingling first, then swelling. I could not do up my buttons, and I kept knocking things over.' },
  { id: '10', name: 'Bigfoot', category: 'parts', summary: 'Enlarges both feet.', effect: { kind: 'multiply', channel: 'feet', full: 2.4, timing: smooth(3) },
    taste: 'Moss and cold river water.', duration: 'Until reversed.', recommended: 'A sip. Clear the floor.', notes: 'My boots hurt before they split. I am very steady like this, but I trip on the rug.' },
  { id: '11', name: 'High Strider', category: 'parts', summary: 'Lengthens the legs, raising standing height.', effect: { kind: 'multiply', channel: 'legs', full: 1.7, timing: smooth(3.4) },
    taste: 'Celery. Just celery.', duration: 'Until reversed.', recommended: 'A sip, instead of the step-stool.', notes: 'I can reach the top shelf, but my balance is poor. I had to hold on to the door frame.' },
  { id: '12', name: 'Long Reach', category: 'parts', summary: 'Lengthens both arms.', effect: { kind: 'multiply', channel: 'arms', full: 1.9, timing: smooth(3) },
    taste: 'Liquorice laces.', duration: UNTIL, recommended: 'A sip, for the cobwebs.', notes: 'My hands hang near my knees. They swing when I walk, and I caught one in the door.' },
  { id: '13', name: 'Bright Mind', category: 'parts', summary: 'Enlarges the head.', effect: { kind: 'multiply', channel: 'head', full: 1.8, timing: smooth(3) },
    taste: 'Walnuts.', duration: UNTIL, recommended: 'A drop. Loosen your hat.', notes: 'I do not feel any cleverer. My neck ached, and I had to hold my head up with both hands.' },
  { id: '14', name: 'Heavy Lifter', category: 'parts', summary: 'Builds muscle from head to heel.', effect: { kind: 'add', channel: 'muscle', full: 1, timing: smooth(3.4) },
    taste: 'Beef broth, raw egg.', duration: UNTIL, recommended: 'A sip, on delivery days.', notes: 'My sleeves went tight straight away. I lifted the counter by accident and frightened myself.' },
  { id: '15', name: 'Lopsided Luck', category: 'parts', summary: 'Enlarges one limb. There is no telling which.', effect: { kind: 'limb', full: 1.9, timing: smooth(2.8) },
    taste: 'Half of it tastes of lemon.', duration: UNTIL, recommended: 'A sip. Stand near a wall.', notes: 'One arm or one leg, and never the one I expect. I walked in a circle for a while.' },
  { id: '16', name: 'Disproportia', category: 'parts', summary: 'Changes several parts at once, each by a different amount.', effect: { kind: 'jumble', timing: smooth(4) },
    taste: 'Everything in the pantry.', duration: UNTIL, recommended: 'A drop, with a mirror and a sense of humor.', notes: 'Every part a different size. I did not like looking in the mirror.' },
  { id: '17', name: 'Rubber Root', category: 'body', summary: 'Makes the arms and legs stretch and spring.', effect: { kind: 'add', channel: 'rubber', full: 1, timing: smooth(2.4) },
    taste: 'Chewing gum.', duration: UNTIL, recommended: 'A sip. Hold the banister.', notes: 'My arms stretch when I reach for things. They do not hurt, but they will not hold still.' },
  { id: '18', name: 'Restoring Balance', category: 'remedy', summary: 'Evens out her proportions but keeps the height she had.', effect: { kind: 'modifier', op: 'balance' },
    taste: 'Plain porridge.', duration: 'At once, and it stays.', recommended: 'A full bottle. Smaller doses only do part of the job.', notes: 'My height stayed the same and the rest went back into proportion. It was a relief.' },
  { id: '19', name: 'Balloon Bloom', category: 'body', summary: 'Swells her into one round ball, with a head, two hands and two feet left over.', effect: { kind: 'add', channel: 'inflate', full: 1, timing: smooth(4) },
    taste: 'Sherbet.', duration: UNTIL, recommended: 'A sip. Unbuckle first.', notes: 'I felt very full, then round, then I could not put my arms down. My belt was the first thing to hurt.' },
  { id: '20', name: 'Featherweight', category: 'body', summary: 'Increases buoyancy. At a full bottle, the floor becomes optional.', effect: { kind: 'add', channel: 'buoyancy', full: 1, timing: smooth(4) },
    taste: 'Almost nothing. Cold air.', duration: 'Until reversed.', recommended: 'A mouthful, near something to hold.', notes: 'I drift up at anything over half a bottle. I had nothing to hold on to. I should tie a rope first.' },
  { id: '21', name: 'Leadbelly', category: 'body', summary: 'Makes her far heavier without looking any different.', effect: { kind: 'add', channel: 'buoyancy', full: -1.2, timing: smooth(3) },
    taste: 'Wet clay.', duration: UNTIL, recommended: 'A mouthful, to undo a Featherweight.', notes: 'I look the same but the floorboards bent. I was afraid to take a step.' },
  { id: '22', name: 'Stoneheart', category: 'form', summary: 'Turns her slowly to marble from the feet up.', effect: { kind: 'add', channel: 'stone', full: 1, timing: { type: 'smooth', seconds: 9 } },
    taste: 'Chalk.', duration: UNTIL, recommended: 'A drop. It climbs higher with every dose.', notes: 'It starts cold in the toes and climbs. I could still talk. I could not turn my head.' },
  { id: '23', name: 'Liquid Luck', category: 'form', summary: 'A wobbling, see-through, jelly-like body.', effect: { kind: 'add', channel: 'gel', full: 1, timing: smooth(3) },
    taste: 'Lime jelly.', duration: UNTIL, recommended: 'A sip. Stay off the rug.', notes: 'Cold and wobbly. I shook when the clock struck. It is hard to hold a pen.' },
  { id: '24', name: 'Glass Slipper', category: 'form', summary: 'A living body of cut crystal.', effect: { kind: 'add', channel: 'crystal', full: 1, timing: smooth(3.4) },
    taste: 'Ice, with an edge.', duration: UNTIL, recommended: 'A sip, in good light.', notes: 'It threw colors on every wall and was rather pretty. I was afraid of falling the whole time.' },
  { id: '25', name: 'Paper Thin', category: 'form', summary: 'Flattens her until she is as thin as paper.', effect: { kind: 'add', channel: 'flat', full: 1, timing: smooth(2.4) },
    taste: 'Envelope glue.', duration: UNTIL, recommended: 'A sip. Shut the door against drafts.', notes: 'I look normal from the front and nearly vanish from the side. Every draft pushed me.' },
  { id: '26', name: 'Springwater', category: 'form', summary: 'Makes her whole body bounce like rubber.', effect: { kind: 'add', channel: 'spring', full: 1, timing: smooth(1.8) },
    taste: 'Pond water and mint.', duration: UNTIL, recommended: 'A sip. Clear the shelves.', notes: 'I could not stop bouncing, even sitting down. My teeth rattled.' },
  { id: '27', name: 'Rapunzel’s Regret', category: 'look', summary: 'Hair grows continuously until it reaches the floor or is neutralized.', effect: { kind: 'grow', channel: 'hair', rate: .085 },
    taste: 'Chamomile with a hint of shampoo.', duration: 'Keeps going. Stronger doses grow faster.', recommended: 'A drop, before a trim.', notes: 'It grows until it reaches the floor. My head felt heavy, and I trod on it twice.' },
  { id: '28', name: 'Chromatic Cordial', category: 'look', summary: 'Changes hair and eye color at random.', effect: { kind: 'recolor', timing: smooth(1.8) },
    taste: 'Different every sip.', duration: 'Until reversed or redrunk.', recommended: 'Any. The dose only changes how vivid it is.', notes: 'A different color each time so far. It tingles. I felt shy about being seen.' },
  { id: '29', name: 'Moonlight', category: 'look', summary: 'A silvery glow from head to toe.', effect: { kind: 'add', channel: 'glow', full: 1, timing: smooth(2.6) },
    taste: 'Cold milk and mint.', duration: 'Until reversed.', recommended: 'A sip, for reading in bed.', notes: 'Warm, and bright enough to read by. One of the few I did not mind.' },
  { id: '30', name: 'Vanishing Violet', category: 'look', summary: 'Fades her gradually out of sight, clothes and all.', effect: { kind: 'add', channel: 'fade', full: 1, timing: smooth(5) },
    taste: 'Nearly nothing, then nothing.', duration: UNTIL, recommended: 'A mouthful. Say something so people know.', notes: 'I could not see my own hands, which upset me. Keep talking, so that people know where you are.' },
  { id: '31', name: 'Midnight Makeover', category: 'look', summary: 'Changes her outfit to black velvet and crimson.', effect: { kind: 'costume', outfit: 'gothic', timing: smooth(1.6) },
    taste: 'Black cherry and candle smoke.', duration: UNTIL, recommended: 'Any. Fabric has no middle ground.', notes: 'Dark velvet. It fits well, but I kept wanting to cover up.' },
  { id: '32', name: 'Summer Solstice', category: 'look', summary: 'Changes her outfit for a hot day.', effect: { kind: 'costume', outfit: 'summer', timing: smooth(1.6) },
    taste: 'Peaches.', duration: UNTIL, recommended: 'Any. Check the weather.', notes: 'Short sleeves and bare feet. The floor was cold and I felt underdressed.' },
  { id: '33', name: 'Familiar Spirit', category: 'magic', summary: 'Cat ears, a tail, and a few feline habits.', effect: { kind: 'add', channel: 'cat', full: 1, timing: smooth(1.6) },
    taste: 'Cream. A little tuna.', duration: 'Until reversed.', recommended: 'A sip. Keep away from string.', notes: 'I can hear much more, and the tail moves without asking me. Loud noises made me jump.' },
  { id: '34', name: 'Fairy Dust', category: 'magic', summary: 'Grows working fairy wings.', effect: { kind: 'add', channel: 'wings', full: 1, timing: smooth(2.4) },
    taste: 'Icing sugar.', duration: UNTIL, recommended: 'A sip. Look up before you do.', notes: 'They lift me a few inches. There is a tugging between my shoulders. I kept close to the wall.' },
  { id: '35', name: 'Double Trouble', category: 'magic', summary: 'Makes a second Tessa with opinions of her own.', effect: { kind: 'add', channel: 'double', full: 1, timing: smooth(1.4) },
    taste: 'The same thing twice.', duration: UNTIL, recommended: 'Any. One is plenty.', notes: 'She looks exactly like me and moves by herself. I found it hard to look at her.' },
  { id: '36', name: 'Gravity’s End', category: 'magic', summary: 'Turns gravity upside down, but only for her.', effect: { kind: 'add', channel: 'gravity', full: 1, timing: smooth(2.6) },
    taste: 'Upside-down cake.', duration: UNTIL, recommended: 'A mouthful, under a clean ceiling.', notes: 'Over half a bottle and I fall to the ceiling. The blood went to my head. Clear the rafters first.' },
  { id: '37', name: 'Time Thief', category: 'magic', summary: 'Speeds up everything she does.', effect: { kind: 'multiply', channel: 'tempo', full: 3, timing: smooth(1.6) },
    taste: 'Six coffees.', duration: UNTIL, recommended: 'A drop, before stocktaking.', notes: 'Everything I do is hurried, and my heart pounds. A minute felt like an hour.' },
  { id: '38', name: 'Molasses', category: 'magic', summary: 'Slows down everything she does.', effect: { kind: 'multiply', channel: 'tempo', full: .3, timing: smooth(2.4) },
    taste: 'Treacle.', duration: UNTIL, recommended: 'A sip, when the day is too short.', notes: 'I knew what I wanted to do and had to wait for my arms to do it. Not frightening, only strange.' },
  { id: '39', name: 'Housewarming', category: 'magic', summary: 'Shrinks the shop around her. Tessa stays the same size.', effect: { kind: 'multiply', channel: 'room', full: .5, timing: smooth(4) },
    taste: 'Dust and floor polish.', duration: UNTIL, recommended: 'A drop. Stand in the middle.', notes: 'I thought I was growing, but the ruler said no. The walls came very close.' },
  { id: '40', name: 'Room to Spare', category: 'magic', summary: 'Makes the shop bigger around her. Tessa stays the same size.', effect: { kind: 'multiply', channel: 'room', full: 2, timing: smooth(4) },
    taste: 'Fresh plaster.', duration: UNTIL, recommended: 'A sip, when the walls close in.', notes: 'The shop became huge and my footsteps echoed. I felt lost in my own shop.' },
  { id: '41', name: 'Looking Glass', category: 'modifier', summary: 'Turns active effects into their opposites: big becomes small, light becomes heavy.', effect: { kind: 'modifier', op: 'invert' },
    taste: 'Mint first, then the smell of mint.', duration: 'At once. The reversed effects last until cured.', recommended: 'A full bottle, when something has gone too far one way.', notes: 'It turns a change into its opposite. I went from tall to short in one breath, and felt sick.' },
  { id: '42', name: 'Echo Essence', category: 'modifier', summary: 'Repeats the last potion three more times.', effect: { kind: 'modifier', op: 'echo' },
    taste: 'Whatever you had before. Again. Again. Again.', duration: 'Three repeats over about six seconds.', recommended: 'Only after something small.', notes: 'It repeats the last potion three times. I must not take it after Titan’s Blood.' },
  { id: '43', name: 'Wild Magic', category: 'modifier', summary: 'Becomes one other potion, chosen at random.', effect: { kind: 'modifier', op: 'wild' },
    taste: 'It has not decided.', duration: 'Depends what it turns into.', recommended: 'None I can defend.', notes: 'A different result every time. The waiting was the worst part.' },
  { id: '44', name: 'Double Dose', category: 'modifier', summary: 'Doubles the strength of the next potion.', effect: { kind: 'modifier', op: 'double' },
    taste: 'Very strong tea.', duration: 'Used up by the next potion.', recommended: 'A sip, and then something gentle.', notes: 'Nothing at first. Then the next potion was far stronger than I was ready for.' },
  { id: '45', name: 'Catalyst', category: 'modifier', summary: 'Makes every effect already at work half again as strong.', effect: { kind: 'modifier', op: 'catalyze' },
    taste: 'Hot pepper.', duration: 'At once, and it stays.', recommended: 'A drop.', notes: 'Everything already at work became stronger at once. Take it only after something mild.' },
  { id: '46', name: 'Slow Burn', category: 'modifier', summary: 'Delays the next potion: fifteen seconds for a full bottle, less for smaller doses.', effect: { kind: 'delayNext', seconds: 15 },
    taste: 'Ginger that arrives late.', duration: 'Used up by the next potion.', recommended: 'A full bottle, so there is time to sit down.', notes: 'I wrote “no effect” and I was wrong. The next potion was up to fifteen seconds late.' },
  { id: '47', name: 'Chain Reaction', category: 'modifier', summary: 'Sets off three random potions, one after another.', effect: { kind: 'modifier', op: 'chain' },
    taste: 'Popping candy.', duration: 'About eight seconds, plus consequences.', recommended: 'A drop. Clear your afternoon.', notes: 'Three more potions, one after another, and I could not tell what they would be. I sat on the floor.' },
  { id: '48', name: 'Runaway Reaction', category: 'modifier', summary: 'Makes the latest effect grow stronger and stronger by itself.', effect: { kind: 'modifier', op: 'runaway' },
    taste: 'It gets hotter as you swallow.', duration: 'Until it reaches a limit or is cured.', recommended: 'None. Truly none.', notes: 'It took hold of the last change and would not let go. Keep the Neutralizer within reach.' },
  { id: '49', name: 'Selective Remedy', category: 'remedy', summary: 'Removes only the most recent effect.', effect: { kind: 'modifier', op: 'remedy' },
    taste: 'Lemon and hot water.', duration: 'At once.', recommended: 'A sip will do.', notes: 'It takes away only the most recent change. Gentle. I wish more of them were like this.' },
  { id: '50', name: 'Panacea', category: 'remedy', summary: 'Cures everything and mends every stitch she is wearing.', effect: { kind: 'modifier', op: 'panacea' },
    taste: 'Clean linen.', duration: 'At once.', recommended: 'A full bottle, on a bad day.', notes: 'Everything went back, and my clothes were whole again. I nearly cried.' },
  { id: '51', name: 'Grand Parade', category: 'magic', summary: 'Blows her up into a twenty-foot parade balloon, stitched seams and all, then sets her adrift.',
    effect: { kind: 'several', seconds: 5, parts: [{ channel: 'plump', full: 1, seconds: 3.6 }, { channel: 'inflate', full: .5 }, { channel: 'scale', full: 3.751, after: 1.2, seconds: 5.4 }, { channel: 'buoyancy', full: 2.6, after: 6, seconds: 5 }] },
    taste: 'Rubber, brass band and burnt sugar.', duration: UNTIL, recommended: 'A sip, with someone reliable on every rope.', notes: 'I filled up all over, about twenty feet tall, and left the ground. The ropes held. I could see people looking.' },
  { id: '52', name: 'Second Helping', category: 'body', summary: 'Adds weight all over, and most of it around the middle.', effect: { kind: 'add', channel: 'heft', full: 1, timing: smooth(4.2) },
    taste: 'Butter. Then more butter.', duration: UNTIL, recommended: 'A mouthful, after loosening the belt.', notes: 'I felt full, then heavy and soft. My clothes pinched. It was not unpleasant, only a surprise.' },
  { id: '53', name: 'Light Supper', category: 'body', summary: 'Takes weight off, stopping at slender. Exactly undoes an equal dose of Second Helping.', effect: { kind: 'add', channel: 'heft', full: -1, timing: smooth(4.2) },
    taste: 'Cucumber water. Mostly the water.', duration: UNTIL, recommended: 'A mouthful. Hold on to your stockings.', notes: 'My clothes went loose. It stops by itself at slender. I felt a little cold.' },
  { id: '54', name: 'Sands of Time', category: 'body', summary: 'Gives her an hourglass figure: fuller above and below, narrower between.', effect: { kind: 'several', seconds: 4, parts: [{ channel: 'glassTop', full: 1 }, { channel: 'glassLow', full: 1, after: .8 }] },
    taste: 'Hot glass and dry sand.', duration: UNTIL, recommended: 'A sip. It stops by itself at a full figure.', notes: 'Fuller above and below, with a neater waist. It settles there. My clothes fit differently.' },
  { id: '55', name: 'Upper Glass', category: 'body', summary: 'The top half of the hourglass: a fuller bust and a neater waist.', effect: { kind: 'add', channel: 'glassTop', full: 1, timing: smooth(4) },
    taste: 'Hot glass, on the way up.', duration: UNTIL, recommended: 'A sip, in something with some give.', notes: 'Only the upper half changes. My sweater was snug, but nothing tore.' },
  { id: '56', name: 'Lower Glass', category: 'body', summary: 'The bottom half of the hourglass: fuller hips and a neater waist.', effect: { kind: 'add', channel: 'glassLow', full: 1, timing: smooth(4) },
    taste: 'Hot glass, settling.', duration: UNTIL, recommended: 'A sip. Measure your doorways first.', notes: 'Only the lower half changes. I bumped into the counter twice.' },
  { id: '57', name: 'Wolf’s Winter Coat', category: 'look', summary: 'Hairy arms and legs from a sip. More spreads it, then lengthens it, until only her face is not fur.', effect: { kind: 'add', channel: 'fur', full: 1, timing: smooth(5) },
    taste: 'Wet dog, cinnamon.', duration: UNTIL, recommended: 'A sip, in January.', notes: 'Arms and legs first, then it spreads and thickens. It itched, and I was much too hot.' },
];

export const byId: Record<string, Potion> = Object.fromEntries(CATALOG.map((p) => [p.id, p]));

/** The twelve bottles on the shelves at the start, then what each milestone unlocks. Configurable. */
export const OPENING_ROSTER = ['01', '02', '07', '09', '10', '11', '20', '27', '28', '29', '33', '46'];
export const WAVES: { at: number; potions: string[] }[] = [
  { at: 10, potions: ['03', '04', '12', '13', '14', '19', '21', '22', '25', '30', '37', '38', '49'] },
  { at: 20, potions: ['05', '06', '08', '15', '16', '17', '18', '23', '24', '26', '31', '32', '34', '44', '45', '52', '53', '57'] },
  { at: 35, potions: ['35', '36', '39', '40', '41', '42', '43', '47', '48', '50', '51', '54', '55', '56'] },
];
/** Two potions that do something extra together. Found by causing them, then kept in the journal. */
export const COMBOS = [
  { id: 'growth', parts: ['01', '48'], name: 'Unstoppable Growth', summary: 'Runaway Reaction takes hold of Giant’s Draught twice as fiercely.', notes: 'It grew twice as fast as either one alone. I dropped the Neutralizer and panicked.' },
  { id: 'balloon', parts: ['19', '20'], name: 'Human Hot-Air Balloon', summary: 'Round and weightless together lifts her far higher than either alone.', notes: 'Full of air and weightless together. I went much higher than I expected. Tie on first.' },
  { id: 'fairy', parts: ['02', '34'], name: 'True Fairy', summary: 'Small enough for her wings, she glows and flies properly.', notes: 'When I was small enough, the wings really worked. I was nervous, but I did fly.' },
  { id: 'outgrown', parts: ['03', '39'], name: 'Outgrown Shoppe', summary: 'Growing giant inside a shrinking shop takes the whole roof off at once.', notes: 'I grew while the shop shrank, and the roof came off all at once. I felt terrible about it.' },
  { id: 'bomb', parts: ['46', '47'], name: 'Ticking Time Bomb', summary: 'A delayed Chain Reaction arrives faster and at double strength.', notes: 'Fifteen seconds of waiting, and then all of it together. My hands shook the whole time.' },
] as const;
export type ComboId = typeof COMBOS[number]['id'];

export interface Dose { id: string; label: string; amount: number }
export const DOSES: Dose[] = [
  { id: 'drop', label: 'A drop', amount: .10 },
  { id: 'sip', label: 'A sip', amount: .25 },
  { id: 'mouthful', label: 'A mouthful', amount: .50 },
  { id: 'full', label: 'Full bottle', amount: 1 },
  { id: 'concentrated', label: 'Concentrated', amount: 2 },
  { id: 'cauldron', label: 'Whole cauldron', amount: 10 },
];
/** Concentrated doses open with the last shelf. */
export const CONCENTRATED_AT = 35;
