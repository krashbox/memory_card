/**
 * All 50 potions, keyed by permanent ID. This is data only: the simulation interprets `effect`.
 * `effect: null` marks a potion that is designed but not built; those are never offered to the player.
 */
export type Channel = 'scale' | 'hands' | 'feet' | 'legs' | 'hair' | 'buoyancy' | 'glow' | 'cat';
export type Timing =
  | { type: 'smooth'; seconds: number }
  | { type: 'bursts'; count: number; burst: number; pause: [number, number] }
  | { type: 'continuous' };

export type EffectSpec =
  /** Multiplies a channel. full > 1 uses 1 + dose*(full-1); full < 1 uses the reciprocal curve so it can never reach zero. */
  | { kind: 'multiply'; channel: Channel; full: number; timing: Timing }
  /** Adds dose*full to a channel. */
  | { kind: 'add'; channel: Channel; full: number; timing: Timing }
  /** Grows without stopping at dose*rate per second (log2 units), until the channel's limit. */
  | { kind: 'grow'; channel: Channel; rate: number }
  | { kind: 'recolor'; timing: Timing }
  | { kind: 'delayNext'; seconds: number };

export interface Potion {
  id: string; name: string; category: 'size' | 'parts' | 'body' | 'form' | 'look' | 'magic' | 'modifier' | 'remedy';
  summary: string; effect: EffectSpec | null;
  taste?: string; duration?: string; recommended?: string; notes?: string;
}

const smooth = (seconds: number): Timing => ({ type: 'smooth', seconds });
const later = (id: string, name: string, category: Potion['category'], summary: string): Potion => ({ id, name, category, summary, effect: null });

export const CATALOG: Potion[] = [
  { id: '01', name: 'Giant’s Draught', category: 'size', summary: 'Doubles overall size at a full bottle.', effect: { kind: 'multiply', channel: 'scale', full: 2, timing: smooth(3.6) },
    taste: 'Fresh basil and something loamy.', duration: 'Until reversed.', recommended: 'A sip, somewhere with a high ceiling.', notes: 'My stockings kept up, my boots kept up. The ceiling is the one I’m worried about.' },
  { id: '02', name: 'Pixie’s Tonic', category: 'size', summary: 'Halves overall size at a full bottle. Exactly undoes an equal dose of Giant’s Draught.', effect: { kind: 'multiply', channel: 'scale', full: .5, timing: smooth(3.2) },
    taste: 'Sugared violets, then pepper.', duration: 'Until reversed.', recommended: 'A mouthful. Move the cat bowl first.', notes: 'The room gets louder as I get smaller. I should measure that.' },
  later('03', 'Titan’s Blood', 'size', 'Rapid tenfold growth.'),
  later('04', 'Dewdrop', 'size', 'Shrink to one tenth.'),
  later('05', 'Everrise', 'size', 'Continuous growth.'),
  later('06', 'Diminishing Returns', 'size', 'Continuous shrinking.'),
  { id: '07', name: 'Growth Spurt', category: 'size', summary: 'Growth in irregular bursts, with pauses that are never the same length.', effect: { kind: 'multiply', channel: 'scale', full: 2.2, timing: { type: 'bursts', count: 5, burst: .55, pause: [.7, 2.6] } },
    taste: 'Fizzy. Aggressively fizzy.', duration: 'Until reversed. The bursts end after about ten seconds.', recommended: 'A sip. Wait for all five.', notes: 'Every time I think it’s finished, it isn’t. Count to five before sitting down.' },
  later('08', 'Pendulum', 'size', 'Alternate growth and shrinking.'),
  { id: '09', name: 'Helping Hands', category: 'parts', summary: 'Enlarges both hands. Everything else stays put.', effect: { kind: 'multiply', channel: 'hands', full: 2.5, timing: smooth(3) },
    taste: 'Warm bread crust.', duration: 'Until reversed.', recommended: 'A sip, for opening jars.', notes: 'Superb grip. Terrible for buttons. I have to turn sideways to reach the shelf.' },
  { id: '10', name: 'Bigfoot', category: 'parts', summary: 'Enlarges both feet.', effect: { kind: 'multiply', channel: 'feet', full: 2.4, timing: smooth(3) },
    taste: 'Moss and cold river water.', duration: 'Until reversed.', recommended: 'A sip. Clear the floor.', notes: 'Remarkably stable. I could not be knocked over if I tried, and I did try.' },
  { id: '11', name: 'High Strider', category: 'parts', summary: 'Lengthens the legs, raising standing height.', effect: { kind: 'multiply', channel: 'legs', full: 1.7, timing: smooth(3.4) },
    taste: 'Celery. Just celery.', duration: 'Until reversed.', recommended: 'A sip, instead of the step-stool.', notes: 'The top shelf is suddenly easy. The bottom shelf is suddenly a project.' },
  later('12', 'Long Reach', 'parts', 'Lengthen arms.'),
  later('13', 'Bright Mind', 'parts', 'Enlarge head.'),
  later('14', 'Heavy Lifter', 'parts', 'Increase muscularity.'),
  later('15', 'Lopsided Luck', 'parts', 'Enlarge one random limb.'),
  later('16', 'Disproportia', 'parts', 'Change multiple regions independently.'),
  later('17', 'Rubber Root', 'body', 'Make limbs elastic.'),
  later('18', 'Restoring Balance', 'remedy', 'Normalize proportions while preserving standing height.'),
  later('19', 'Balloon Bloom', 'body', 'Round whole-body inflation.'),
  { id: '20', name: 'Featherweight', category: 'body', summary: 'Increases buoyancy. At a full bottle, the floor becomes optional.', effect: { kind: 'add', channel: 'buoyancy', full: 1, timing: smooth(4) },
    taste: 'Almost nothing. Cold air.', duration: 'Until reversed.', recommended: 'A mouthful, near something to hold.', notes: 'Not flying. Bobbing. There is a difference, and it is dignity.' },
  later('21', 'Leadbelly', 'body', 'Increase weight without changing appearance.'),
  later('22', 'Stoneheart', 'form', 'Gradually turn to marble.'),
  later('23', 'Liquid Luck', 'form', 'Gelatinous translucent form.'),
  later('24', 'Glass Slipper', 'form', 'Living crystal.'),
  later('25', 'Paper Thin', 'form', 'Flatten into a paper-like form.'),
  later('26', 'Springwater', 'form', 'Whole-body rubber elasticity.'),
  { id: '27', name: 'Rapunzel’s Regret', category: 'look', summary: 'Hair grows continuously until it reaches the floor or is neutralized.', effect: { kind: 'grow', channel: 'hair', rate: .085 },
    taste: 'Chamomile with a hint of shampoo.', duration: 'Keeps going. Stronger doses grow faster.', recommended: 'A drop, before a trim.', notes: 'I used to beg for hair like this. I would like to apologise to my past self.' },
  { id: '28', name: 'Chromatic Cordial', category: 'look', summary: 'Changes hair and eye color at random.', effect: { kind: 'recolor', timing: smooth(1.8) },
    taste: 'Different every sip.', duration: 'Until reversed or redrunk.', recommended: 'Any. The dose only changes how vivid it is.', notes: 'No two results alike so far. I am keeping a swatch card.' },
  { id: '29', name: 'Moonlight', category: 'look', summary: 'A silvery glow from head to toe.', effect: { kind: 'add', channel: 'glow', full: 1, timing: smooth(2.6) },
    taste: 'Cold milk and mint.', duration: 'Until reversed.', recommended: 'A sip, for reading in bed.', notes: 'Cheaper than candles. Harder to blow out.' },
  later('30', 'Vanishing Violet', 'look', 'Gradual invisibility.'),
  later('31', 'Midnight Makeover', 'look', 'Gothic outfit.'),
  later('32', 'Summer Solstice', 'look', 'Casual summer outfit.'),
  { id: '33', name: 'Familiar Spirit', category: 'magic', summary: 'Cat ears, a tail, and a few feline habits.', effect: { kind: 'add', channel: 'cat', full: 1, timing: smooth(1.6) },
    taste: 'Cream. A little tuna.', duration: 'Until reversed.', recommended: 'A sip. Keep away from string.', notes: 'The tail has opinions. The ears heard me say that.' },
  later('34', 'Fairy Dust', 'magic', 'Functional fairy wings.'),
  later('35', 'Double Trouble', 'magic', 'Independently reacting duplicate.'),
  later('36', 'Gravity’s End', 'magic', 'Reverse gravity for Tessa.'),
  later('37', 'Time Thief', 'magic', 'Accelerate her movements.'),
  later('38', 'Molasses', 'magic', 'Slow her movements.'),
  later('39', 'Housewarming', 'magic', 'Shrink the room around her.'),
  later('40', 'Room to Spare', 'magic', 'Expand the room around her.'),
  later('41', 'Looking Glass', 'modifier', 'Invert active transformations using defined inverse rules.'),
  later('42', 'Echo Essence', 'modifier', 'Repeat the previous eligible potion three times.'),
  later('43', 'Wild Magic', 'modifier', 'One random eligible effect.'),
  later('44', 'Double Dose', 'modifier', 'Double the next potion’s strength.'),
  later('45', 'Catalyst', 'modifier', 'Intensify existing effects.'),
  { id: '46', name: 'Slow Burn', category: 'modifier', summary: 'Delays the next potion: fifteen seconds for a full bottle, less for smaller doses.', effect: { kind: 'delayNext', seconds: 15 },
    taste: 'Ginger that arrives late.', duration: 'Used up by the next potion.', recommended: 'A full bottle, so there is time to sit down.', notes: 'I wrote “no effect” in pen. Never again in pen.' },
  later('47', 'Chain Reaction', 'modifier', 'Trigger three eligible potions in succession.'),
  later('48', 'Runaway Reaction', 'modifier', 'Continuously intensify an active transformation.'),
  later('49', 'Selective Remedy', 'remedy', 'Remove the latest active effect.'),
  later('50', 'Panacea', 'remedy', 'Restore Tessa completely, including outfit.'),
];

export const byId: Record<string, Potion> = Object.fromEntries(CATALOG.map((p) => [p.id, p]));

/** The twelve bottles on the shelves at the start. Configurable; every ID here must have an effect. */
export const OPENING_ROSTER = ['01', '02', '07', '09', '10', '11', '20', '27', '28', '29', '33', '46'];

export interface Dose { id: string; label: string; amount: number }
export const DOSES: Dose[] = [
  { id: 'drop', label: 'A drop', amount: .10 },
  { id: 'sip', label: 'A sip', amount: .25 },
  { id: 'mouthful', label: 'A mouthful', amount: .50 },
  { id: 'full', label: 'Full bottle', amount: 1 },
  // Concentrated (2.00) unlocks at 35 discoveries.
];
