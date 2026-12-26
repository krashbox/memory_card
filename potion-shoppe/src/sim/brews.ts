import type { Channel, EffectSpec, Potion } from './catalog';
import { CATALOG, byId } from './catalog';
import { rng } from './simulation';

/**
 * The cauldron. Two bottles and a method make one of these brews, and which one is fixed for good, so a recipe can be
 * written down and repeated. The rule that keeps it surprising: a brew never touches anything either ingredient touches.
 */
export type Finish = 'simmer' | 'shake' | 'moon';
export const FINISHES: { id: Finish; name: string; how: string; /** What it involves, before two bottles are chosen. */ note: string }[] = [{ id: 'simmer', name: 'Simmer', how: 'simmered', note: 'Slowly, over the fire' }, { id: 'shake', name: 'Shake', how: 'shaken', note: 'Hard, lid held on' }, { id: 'moon', name: 'Moonlight', how: 'left in the moonlight', note: 'A night on the sill' }];

/** How strongly a part of a brew is felt from moment to moment, 0 to 1 unless noted. Times are seconds. */
export type Envelope =
  | { e: 'rise'; after?: number; seconds: number }
  /** Arrives, then leaves. */
  | { e: 'spell'; from: number; to: number; fade: number }
  /** Swells and rests, over and over. `phase` is a fraction of the period. */
  | { e: 'beat'; period: number; phase?: number }
  /** Swings from -1 to 1. */
  | { e: 'sway'; period: number; phase?: number }
  | { e: 'steps'; period: number; count: number }
  /** Off for half the period, on for the other half. */
  | { e: 'flip'; period: number }
  /** Turns the player has walked around her since she drank it, signed. */
  | { e: 'wound' }
  /** Builds up while the player is behind her. */
  | { e: 'unseen' }
  /** 1 while the player is in front of her, 0 while behind. */
  | { e: 'watched' }
  /** How many potions she has drunk since. */
  | { e: 'sips' };
export interface BrewPart { channel: Channel; full: number; env: Envelope }
export interface Brew extends Potion { effect: Extract<EffectSpec, { kind: 'brew' }>; clue: string; onset: string; done: string }

const rise = (seconds: number, after = 0): Envelope => ({ e: 'rise', after, seconds });
const spell = (from: number, to: number, fade = 1.2): Envelope => ({ e: 'spell', from, to, fade });
const beat = (period: number, phase = 0): Envelope => ({ e: 'beat', period, phase });
const sway = (period: number, phase = 0): Envelope => ({ e: 'sway', period, phase });
const steps = (period: number, count: number): Envelope => ({ e: 'steps', period, count });
const p = (channel: Channel, full: number, env: Envelope): BrewPart => ({ channel, full, env });
const brew = (id: string, name: string, seconds: number, parts: BrewPart[], summary: string, clue: string, taste: string, recommended: string, notes: string, onset: string, done: string): Brew =>
  ({ id, name, category: 'brew', summary, clue, effect: { kind: 'brew', seconds, parts }, taste, duration: 'Until reversed.', recommended, notes, onset, done });

export const BREWS: Brew[] = [
  brew('b01', 'Clockwork Cordial', 6, [p('scale', 1.9, { e: 'wound' })], 'She winds up like a clock. Walk around her one way and she grows; walk back the other way and she shrinks.', 'Something in it ticks, and it minds which way you walk.',
    'Brass and peppermint.', 'A mouthful, with somebody patient to walk in circles.', 'Three turns one way and I touched the beam. Three turns back and I was tiny. It follows whoever is walking.', 'I feel... wound up. It moves when you do.', 'It changes when you walk... please go slowly.'),
  brew('b02', 'Shy Violet', 6, [p('scale', 2.4, { e: 'unseen' })], 'She only grows while nobody is looking at her face. Every moment spent behind her makes her bigger.', 'It does nothing at all, as long as you keep watching.',
    'Something floral that stops when you notice it.', 'A sip, and constant supervision.', 'Nothing happens while my face is being watched. I grow whenever somebody stands behind me.', 'I don’t feel any different... do I?', 'Did you look away? I got bigger...'),
  brew('b03', 'Chrysalis', 14, [p('stone', 1, spell(.2, 7)), p('wings', 1, rise(2.4, 7.2)), p('glow', .8, rise(2.4, 7.2))], 'Turns her to stone, keeps her waiting, and then lets her out with wings.', 'It seals her up first. Be patient.',
    'Chalk, then honey.', 'A full bottle, or she may come out half done.', 'About seven seconds as stone. I was frightened. Then it cracked, and I had wings.', 'My toes are stiff... I’m turning to stone!', 'I’m out... are those wings?'),
  brew('b04', 'Popcorn', 8, [p('inflate', .62, beat(3.2)), p('buoyancy', .75, beat(3.2, .10))], 'She puffs up, hops off the floor, and goes flat again, every few seconds.', 'It keeps going off.',
    'Butter. Unmistakably butter.', 'A mouthful, with the lid on.', 'It swells and lets go about every three seconds. I leave the floor each time. It made me queasy.', 'Oh! I puffed up... it’s gone. Oh!', 'I can feel the next one building up...'),
  brew('b05', 'Nesting Doll', 18, [p('double', 1, rise(.6)), p('scale', .30, steps(3.4, 5))], 'Steps out of herself, a size smaller each time, and leaves the first one standing there.', 'There is another one inside it, and another inside that.',
    'Varnish and birch.', 'A mouthful. Count them out and count them back in.', 'Five steps down, each about three seconds apart. The first one of me stayed where I was standing.', 'I feel like I’m coming loose...', 'I got smaller again... how many is that?'),
  brew('b06', 'Tidewater', 12, [p('heft', .9, sway(11)), p('buoyancy', .7, sway(11, .5))], 'She comes in and goes out like the sea: full and heavy, then slight and adrift.', 'It comes in. It goes out. It follows the moon.',
    'Salt, with a shell in it.', 'A sip. Consult a tide table.', 'Heavy, then so light that I drift, about eleven seconds from one to the other. I had to hold the counter.', 'I feel heavy... no, light. Now heavy...', 'It keeps coming and going... I feel seasick.'),
  brew('b07', 'Seesaw Syrup', 8, [p('armL', 2.6, sway(5)), p('armR', 2.6, sway(5, .5))], 'One arm grows as the other shrinks, and then they change their minds.', 'What one side gains, the other side gives.',
    'Two flavors that refuse to mix.', 'A mouthful. Hold nothing fragile in either hand.', 'One arm grows while the other shrinks, then they change over every few seconds. I dropped a cup.', 'My left arm’s... no, now it’s the right.', 'They keep trading... I can’t hold anything.'),
  brew('b08', 'Bellows Bitter', 8, [p('hands', 2.6, beat(4)), p('feet', 2.4, beat(4, .5))], 'Her hands swell as she breathes in and her feet swell as she breathes out.', 'In through the fingers. Out through the toes.',
    'Woodsmoke.', 'A sip. Breathe normally, whatever that means now.', 'Hands on the in-breath, feet on the out-breath. Breathing slowly made it a little easier.', 'My hands swell when I breathe in...', 'And out... my feet. It won’t settle.'),
  brew('b09', 'Rolling Thunder', 9, [p('feet', 2.2, beat(6)), p('legs', 1.5, beat(6, .2)), p('arms', 1.7, beat(6, .45)), p('head', 1.7, beat(6, .7))], 'A single swelling travels through her, from her feet to her hat, and starts again at the bottom.', 'It is looking for the way out, from the ground up.',
    'Storm air.', 'A mouthful, well away from the shelves.', 'A swelling that starts in the feet, passes up through me to my head, and starts again. Six seconds each time.', 'Something’s moving up my legs...', 'It’s going around again... I can feel it climbing.'),
  brew('b10', 'Weathervane', 22, [p('gravity', 1, { e: 'flip', period: 14 })], 'Down keeps changing its mind. She drops to the ceiling, stays a while, and drops back.', 'It cannot decide which way is down.',
    'Tin, and a change in the wind.', 'A mouthful, with cushions at both ends.', 'Down changes over about every seven seconds. I bruised my elbow. Move the furniture first.', 'I feel unsteady... which way is down?', 'It’s turning over again... hold on.'),
  brew('b11', 'Cat’s Cradle', 10, [p('room', 1.9, rise(4)), p('cat', 1, rise(1.4, .5)), p('fur', .55, rise(5, 2))], 'The shop swells to the size a cat sees it, and she becomes the cat.', 'Everything is a windowsill, from the right point of view.',
    'Cream.', 'A mouthful, and a sunny patch of floor.', 'The room grew and I grew ears and fur. I kept wanting to climb the shelves. That worried me a little.', 'Everything’s getting bigger... my ears itch.', 'I’m fuzzy... and the shelves look so high.'),
  brew('b12', 'Paper Lantern', 11, [p('flat', .85, rise(2.4)), p('glow', 1.3, rise(2.5, 3)), p('buoyancy', .9, rise(3, 5))], 'She folds flat, lights up from inside, and drifts off.', 'Fold it, light it, let it go.',
    'Rice paper and candle wax.', 'A mouthful. Close the windows.', 'Flat first, then the glow, then I float. I drifted toward the window. It must be kept shut.', 'I’m going flat... and warm. It’s so bright.', 'I’m drifting... I can’t weigh myself down.'),
  brew('b13', 'Geode', 14, [p('stone', 1, spell(.2, 6, 1.6)), p('crystal', 1, rise(2, 6)), p('hair', 1.8, rise(3, 7))], 'Plain gray stone on the outside. Then it cracks, and she is crystal all the way through.', 'Dull until it breaks.',
    'Gravel, with a surprise.', 'A full bottle, on a soft rug.', 'Stone for six seconds, then crystal. The cracking was loud, but it did not hurt.', 'I’m so stiff... I’ve gone all gray.', 'It cracked... I’m clear all the way through.'),
  brew('b14', 'Cuckoo Hour', 12, [p('head', 1.7, { e: 'flip', period: 7 }), p('spring', .8, { e: 'flip', period: 7 }), p('cat', .5, { e: 'flip', period: 7 })], 'Every few seconds something springs out, ears and all, and then goes back in as if nothing had happened.', 'It keeps very good time and very poor manners.',
    'Pine and clock oil.', 'A sip. Not near bedtime.', 'My head and ears spring out about every seven seconds, then go back. I could not predict it well enough to brace.', 'Something’s ticking... in my head?', 'It popped out again... I can’t stop it.'),
  brew('b15', 'Snow Globe', 10, [p('room', 2.4, rise(4)), p('crystal', .45, rise(3)), p('buoyancy', .55, beat(8, .3))], 'The room swells around her like a glass dome, and she bobs about in the middle of it.', 'Somebody has picked up the whole shop and shaken it.',
    'Cold glycerine.', 'A mouthful. Ask people not to shake the shop.', 'The shop grew around me and I bobbed in the middle. It was very quiet. I felt a bit lonely.', 'The room’s swelling... I’m bobbing.', 'It’s so quiet in here... I feel far away.'),
  brew('b16', 'The Understudy', 9, [p('double', 1, rise(.6)), p('fade', .85, rise(5, 2))], 'A second Tessa takes her place, and the first one politely fades away.', 'Somebody else knows her lines.',
    'Greasepaint.', 'A mouthful, and a firm agreement about who is who.', 'She arrived, and then I began to fade. I kept talking so that they would know which one was me.', 'Someone’s there... and I’m going faint.', 'I’m still here... can you tell which is me?'),
  brew('b17', 'Moth Hour', 10, [p('fur', .7, rise(4)), p('wings', 1, rise(2, 2.5)), p('glow', .9, beat(5, .2))], 'Soft, winged, and drawn to a light that turns out to be her own.', 'It keeps bumping into its own glow.',
    'Dust and old velvet.', 'A mouthful, with the lamps out.', 'Fur, then wings, then a light that comes and goes. I could not stop looking toward it.', 'I’m getting fuzzy... something’s on my back.', 'I keep turning toward the light... it’s me.'),
  brew('b18', 'Slinky Sling', 9, [p('rubber', .9, rise(1.5)), p('legs', 1.9, beat(5)), p('spring', .7, rise(2))], 'Her legs stretch up, up, up, and then come down after her.', 'It goes downstairs by itself.',
    'Tin and rubber bands.', 'A mouthful, at the top of a staircase if you must.', 'My legs stretch up and come down about every five seconds. Stairs are not safe.', 'My knees have gone all springy...', 'They’re stretching again... I can’t stay level.'),
  brew('b19', 'Perfectly Good Soup', 8, [p('glow', .28, rise(3)), p('tempo', .72, rise(4))], 'It is soup. It is honestly very good soup. She feels warm and unhurried.', 'It smells delicious. That is the suspicious part.',
    'Leek and potato.', 'A full bottle, with bread.', 'Warm, a faint glow, and I moved more slowly. No other change. It really does seem to be soup.', 'It’s warm... it tastes like soup.', 'I feel... calm. That’s all. Is that all?'),
  brew('b20', 'Thirsty Work', 6, [p('scale', 1.45, { e: 'sips' }), p('glow', .18, rise(2))], 'Quiet on its own. After that, everything she drinks makes her bigger, whatever else it does.', 'It waits for the next one, and the one after that.',
    'Dry. Somehow it is dry.', 'A sip, as the last bottle of the day.', 'I grew after every drink that followed, even a drop. The glass of water did it too. Stop drinking at once.', 'My mouth’s so dry... I’m still thirsty.', 'I got bigger... just from drinking that.'),
  brew('b21', 'Garden Statue', 7, [p('stone', 1, { e: 'watched' })], 'Stone whenever you can see her face. Walk behind her and she can move again.', 'It holds very still when it is being looked at.',
    'Moss and marble.', 'A full bottle, in a hedge maze.', 'I turn to stone while my face can be seen. When they walked behind me I could move again straight away.', 'You’re looking at me... I can’t move.', 'Could you... look away for a moment?'),
  brew('b22', 'Whistling Kettle', 13, [p('inflate', .85, spell(.2, 6, 2.4)), p('tempo', 1.9, rise(1.5, 6)), p('scale', .62, rise(2.5, 6))], 'Pressure builds until she is round, then it all goes at once and she whizzes about, small and very quick.', 'Do not leave it unattended. It is coming to the boil.',
    'Hot tin.', 'A mouthful, with a cloth over your ears.', 'I swelled for six seconds and then it all came out at once. I was small and very fast afterward, and dizzy.', 'I feel full... and hot. It’s building up.', 'It all rushed out... now I can’t slow down!'),
  brew('b23', 'Jelly Mold', 15, [p('gel', 1, rise(2.5)), p('plump', .5, beat(4)), p('scale', .72, rise(2, 7))], 'She sets like a pudding, wobbles, and turns out a little smaller than the mold.', 'Leave it to set, then turn it out onto a plate.',
    'Raspberry, or the color of raspberry.', 'A mouthful, chilled.', 'I turned soft, wobbled, and came out about a quarter smaller. I felt cold right through.', 'I feel cold... I’m going all wobbly.', 'I’ve set... and I think I’m a bit smaller.'),
  brew('b24', 'Late Bloomer', 18, [p('hair', 6, rise(1.4, 11)), p('scale', 1.5, rise(1.4, 11)), p('glow', .7, rise(1.4, 11))], 'Nothing happens. Nothing continues to happen. Then everything happens at once.', 'It is fine. It is fine. It is fine. Oh.',
    'Unripe pears.', 'A mouthful, and a chair to wait in.', 'Nothing at all for eleven seconds, then hair, height and glow together. I had already put my pen down.', 'I don’t feel anything... should I wait?', 'Oh! It all came at once...'),
];
for (const b of BREWS) byId[b.id] = b;
export const isBrew = (id: string) => id.startsWith('b');
export const brewById = byId as Record<string, Brew>;

/** Everything about her that a potion can change. */
export function touches(e: EffectSpec): Channel[] {
  switch (e.kind) {
    case 'multiply': case 'add': case 'grow': case 'swing': return [e.channel];
    case 'several': case 'brew': return e.parts.map((k) => k.channel);
    case 'limb': return ['armL', 'armR', 'legL', 'legR']; case 'jumble': return ['hands', 'feet', 'legs', 'arms', 'head', 'armL', 'armR', 'legL', 'legR'];
    default: return [];
  }
}
/** What two bottles make. The order they go in does not matter, and the three methods always give three different brews. */
export function brewOf(a: string, b: string, finish: Finish): Brew {
  const [x, y] = [a, b].sort(), used = new Set([...touches(byId[x].effect), ...touches(byId[y].effect)]), pool = BREWS.filter((q) => !q.effect.parts.some((k) => used.has(k.channel)));
  const r = rng(Number(x) * 7919 + Number(y) * 104729); for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool[FINISHES.findIndex((f) => f.id === finish)];
}
export const canBrew = (id: string) => CATALOG.some((q) => q.id === id);
