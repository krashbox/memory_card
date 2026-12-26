import type { FaceParams } from './face';
import type { GarmentId } from '../sim/garments';
import type { OutfitId } from '../sim/outfits';
import type { Channel } from '../sim/catalog';
import type { Shape } from '../sim/simulation';
import { BREWS } from '../sim/brews';

export type PoseName = 'rest' | 'think' | 'inspectHands' | 'cheeks' | 'balance' | 'clasp' | 'holdSkirt' | 'fist' | 'guard' | 'hairLock' | 'hold' | 'sip' | 'brace';
export type Mood = 'neutral' | 'curious' | 'nervous' | 'apprehensive' | 'suspicious' | 'pleased' | 'surprised' | 'confused' | 'embarrassed' | 'mortified' | 'concerned' | 'panicked' | 'determined' | 'relieved' | 'drinking';
export type LookAt = 'player' | 'bottle' | 'door' | 'floor' | 'hands' | 'self' | 'up' | 'side' | 'shelf' | 'cauldron' | 'bug';

/** `uneasy` is not drawn: it sets how often her eyes slip away, how she blinks, and how much her brow and mouth fidget. */
export type MoodSpec = Partial<FaceParams> & { uneasy?: number };
/** She is a shy, careful person doing something she is not sure about. Even at her calmest there is a little worry in her brow, and even at her most curious. */
export const MOODS: Record<Mood, MoodSpec> = {
  neutral: { smile: .05, browSad: .34, blush: .22, press: .25, uneasy: .45 },
  curious: { smile: .10, browUp: .45, browCock: .45, browSad: .30, wide: .22, open: .10, pucker: .2, blush: .25, uneasy: .35 },
  nervous: { smile: -.22, browSad: .78, browUp: .22, wobble: .75, wide: .16, blush: .45, sweat: .5, uneasy: 1 },
  apprehensive: { smile: -.38, browSad: .68, browUp: .05, press: .85, wide: .10, skew: .35, blush: .28, sweat: .35, uneasy: .8 },
  suspicious: { smile: -.32, browSad: .45, browCock: .55, squint: .28, press: .75, skew: .5, blush: .18, uneasy: .6 },
  pleased: { smile: .80, browSad: .42, browUp: .24, blush: .60, squint: .12, uneasy: .3 },
  surprised: { wide: 1, browUp: 1, browSad: .45, open: .62, pucker: .70, smile: -.05, blush: .32, gloss: .2, uneasy: .2 },
  confused: { browCock: .85, browSad: .50, smile: -.30, open: .14, pucker: .25, skew: .7, blush: .22, uneasy: .6 },
  embarrassed: { blush: 1, browSad: 1, browUp: .12, wobble: 1, smile: -.10, squint: .10, gloss: .55, sweat: .35, uneasy: .95 },
  mortified: { blush: 1.15, browSad: 1.2, wobble: 1.2, squint: .30, smile: -.40, gloss: .9, sweat: .9, uneasy: 1 },
  concerned: { browSad: 1, browUp: .22, smile: -.50, open: .16, wide: .15, blush: .30, sweat: .5, gloss: .25, uneasy: .7 },
  panicked: { wide: 1.1, browSad: 1.1, browUp: .65, open: .85, smile: -.35, wobble: .5, blush: .6, sweat: 1, gloss: .8, uneasy: .7 },
  determined: { browAngry: .52, browSad: .10, browUp: -.18, squint: .22, press: .9, smile: -.05, blush: .38, uneasy: .3 },
  relieved: { smile: .62, browSad: .90, browUp: .16, squint: .10, open: .12, blush: .55, gloss: .5, uneasy: .35 },
  drinking: { blinkL: 1, blinkR: 1, browUp: .1, browSad: .75, pucker: 1, open: .16, smile: 0, blush: .3 },
};

export interface Beat { after: number; hold: number; mood: Mood; pose?: PoseName; look?: LookAt; line?: string }
const b = (after: number, hold: number, mood: Mood, pose?: PoseName, look?: LookAt, line?: string): Beat => ({ after, hold, mood, pose, look, line });

export interface Context { first: boolean; shape: Shape; height: number; dose: number; pick: <T>(a: T[]) => T; /** The roof is off, so there is nothing above her to hit. */ open?: boolean; /** Is this piece still on her? */ on?: (g: GarmentId) => boolean; outfit?: OutfitId }

const SMALL = 1.5, LARGE = 1.8;
/** Lines that name a piece of clothing, and what she says instead when she is not wearing it. */
const WITHOUT: Partial<Record<GarmentId, Record<string, string>>> = {
  turtleneck: {
    'My sleeves feel tight...': 'It’s strange... my legs feel a bit wobbly.', 'My arms feel so hard... and my sleeves are tight.': 'Everything feels so stiff...',
    'My sweater feels snug...': 'Something’s about to happen. I can feel it.', 'My sweater’s getting snug again...': 'My shape’s changing again...', 'My sweater’s tighter than it was...': 'My shape’s different... I feel a bit shy.', 'It’s snug again... I feel self-conscious.': 'It’s the same as before... please don’t stare.',
    'My arms are cold... where did my sleeves go?': 'It’s light... I feel a bit underdressed.', 'My clothes feel loose...': 'My middle feels... smaller. How odd.', 'I’m so soft... my clothes are all tight.': 'I feel so full... and warm.', 'My clothes are pinching...': 'I feel so heavy...', 'My clothes are sitting differently...': 'Something’s about to happen. I can feel it.',
  },
  belt: { 'My belt’s so tight...': 'I’m so full... I’m scared to move.' },
  skirt: { 'My skirt feels snug...': 'Something’s about to happen. I can feel it.', 'My skirt’s getting snug again...': 'My shape’s changing again...' },
  bootL: { 'My feet feel so tight in here...': 'My feet are tingling... are they getting bigger?', 'My toes are pushing against my boots again...': 'My feet are tingling... are they getting bigger?', 'Ow... my boots are too small!': 'My feet are tingling... are they getting bigger?' },
};
/** Lines about the ceiling, and what she says instead when the roof is off. */
const OUTDOORS: Record<string, string> = {
  'The ceiling... it’s moving away from me!': 'I’m shrinking... I’m really shrinking!', 'Don’t move... my head’s right by the beam.': 'I feel so exposed up here...', 'I keep ducking...': 'My neck’s getting stiff...',
};
/** Only things that are true: nothing about a boot she has lost, or a beam that is gone. */
export function truthful<T extends Beat | Beat[] | null>(x: T, c: Pick<Context, 'open' | 'on' | 'outfit'>): T {
  if (!x) return x; if (Array.isArray(x)) return x.map((q) => truthful(q, c)) as T; let line = x.line; if (!line) return x;
  if (c.open) line = OUTDOORS[line] ?? line;
  const gone = (g: string) => (g === 'bootL' ? !c.on!('bootL') && !c.on!('bootR') : !c.on!(g as GarmentId)) || (g === 'turtleneck' && c.outfit === 'field' && /sweater|snug/.test(line!));
  if (c.on) for (const g in WITHOUT) if (gone(g)) line = WITHOUT[g as GarmentId]![line] ?? line;
  return line === x.line ? x : { ...x, line };
}

const CEILING_CLOSE = 3.0;

/** Beats that play as the change begins. She says what she can feel, as she feels it. */
export function onOnset(id: string, c: Context): Beat[] {
  const strong = c.dose >= 1, again = !c.first, m = (first: Mood): Mood => (again ? 'apprehensive' : first);
  /** What she says on the first tasting, on later ones, and when the dose is large enough to be alarming either way. */
  const say = (first: string, later: string, much?: string) => (strong && much ? much : again ? later : first);
  switch (id) {
    case '01': return [b(.1, 1.6, strong ? 'panicked' : m('surprised'), 'balance', 'self', say('I think I’m... growing? Oh no!', 'Here it comes again... I can feel it.', 'Oh... oh, I’m growing. It’s so fast!')), b(1.9, 2.6, 'nervous', 'balance', c.height > 2.2 ? 'floor' : 'self', c.height > 2.2 ? 'The floor’s getting so far away...' : 'My sleeves feel tight...')];
    case '02': return [b(.1, 1.6, strong ? 'panicked' : m('surprised'), 'guard', 'up', say('Is everything... getting taller?', 'I’m getting smaller again...', 'I’m shrinking... I’m really shrinking!')), b(1.9, 2.4, 'nervous', 'clasp', 'door', 'Oh... it’s me. I’m the one changing.')];
    case '03': return [b(.1, 1.6, 'panicked', 'guard', 'self', say('Oh no. Oh no, it’s so fast...', 'Not this one again... oh!')), b(1.8, 2.6, 'panicked', 'balance', 'floor', 'I can’t see the floor anymore!')];
    case '04': return [b(.1, 1.6, 'panicked', 'guard', 'up', say('The ceiling... it’s moving away from me!', 'I’m going to be tiny again...')), b(1.8, 2.6, 'nervous', 'balance', 'up', 'It’s all so big... I feel dizzy.')];
    case '05': return [b(1.2, 3, 'suspicious', 'think', 'door', say('I feel... a little taller? Maybe?', 'It’s the slow one. It’s started already...')), b(6.5, 3, 'nervous', 'guard', 'up', 'It’s still going... I don’t think it stops.')];
    case '06': return [b(1.2, 3, 'suspicious', 'think', 'door', say('Was the door always that tall?', 'It’s the slow one... I’m shrinking, aren’t I?')), b(6.5, 3, 'nervous', 'guard', 'up', 'I’m still getting smaller...')];
    case '07': return [b(.1, 1.4, m('surprised'), 'guard', 'self', say('Ah! Something just... jumped.', 'It comes in jumps, I remember...'))];
    case '08': return [b(.1, 2.4, m('surprised'), 'balance', 'self', say('Oh! I’m going up...', 'Up first... and then down.')), b(4.6, 2.8, 'nervous', 'balance', 'floor', 'Now I’m sinking... I feel a bit sick.')];
    case '09': return [b(.1, 3.2, strong ? 'concerned' : m('surprised'), 'inspectHands', 'hands', say('My fingers are tingling... they’re swelling!', 'There go my hands again...', 'My hands... they won’t stop growing!'))];
    case '10': return [b(.1, 3, strong ? 'concerned' : m('surprised'), 'balance', 'floor', say('My feet feel so tight in here...', 'My toes are pushing against my boots again...', 'Ow... my boots are too small!'))];
    case '11': return [b(.1, 3.2, m('surprised'), 'balance', 'floor', say('My legs feel... stretched. Am I higher up?', 'My legs are stretching again... careful.'))];
    case '12': return [b(.1, 3.2, m('surprised'), 'inspectHands', 'hands', say('My arms feel heavy... are they longer?', 'My arms are stretching again... it’s such an odd feeling.'))];
    case '13': return [b(.1, 3.2, m('confused'), 'cheeks', 'up', say('My head feels... full. And so heavy.', 'My head’s getting heavy again...'))];
    case '14': return [b(.1, 3.2, m('surprised'), 'inspectHands', 'hands', say('My arms feel so hard... and my sleeves are tight.', 'My shoulders are pulling again...'))];
    case '15': return [b(.1, 3, m('confused'), 'balance', 'self', say('Something feels... uneven.', 'Which side will it be this time?'))];
    case '16': return [b(.1, 3.4, 'concerned', 'balance', 'self', say('Everything’s pulling in different directions...', 'Oh, I don’t like this part...'))];
    case '17': return [b(.1, 3, m('surprised'), 'inspectHands', 'hands', say('My arms feel... loose. Too loose.', 'They’ve gone all stretchy again...'))];
    case '19': return [b(.1, 2.2, 'embarrassed', 'holdSkirt', 'self', say('Ohhh, I feel so full...', 'I’m filling up again... oh dear.', 'Oh no... I’m getting so round!')), b(2.4, 2.6, 'nervous', 'balance', 'self', 'My belt’s so tight...')];
    case '20': return [b(.1, 3, m('surprised'), 'holdSkirt', 'floor', say('I feel so light... my heels are lifting.', 'I’m going light again... hold still.')), b(3.2, 2.2, 'nervous', 'balance', 'floor')];
    case '21': return [b(.1, 3, 'concerned', 'balance', 'floor', say('I feel so heavy all of a sudden...', 'My legs feel heavy again...'))];
    case '22': return [b(.3, 3.2, strong ? 'panicked' : 'concerned', 'guard', 'floor', say('My toes have gone cold... I can’t move them.', 'It’s starting in my feet again...', 'It’s climbing up... I can’t move my legs!'))];
    case '23': return [b(.1, 3, m('surprised'), 'inspectHands', 'hands', say('I feel all... wobbly. And cold.', 'I’m going soft again...'))];
    case '24': return [b(.1, 3, m('surprised'), 'inspectHands', 'hands', say('My skin feels so smooth... and hard.', 'It’s turning to glass again... careful, careful.'))];
    case '25': return [b(.1, 3, m('confused'), 'balance', 'self', say('I feel... thin? I can hardly feel my middle.', 'I’m going flat again...'))];
    case '26': return [b(.1, 2.6, m('surprised'), 'balance', 'floor', say('Whoa... I can’t stand still!', 'It’s the bouncy one... oh no.'))];
    case '27': return [b(.6, 3, m('confused'), 'hairLock', 'side', say('Something’s tickling my back... is that my hair?', 'My hair’s growing again, I can feel it.'))];
    case '28': return [b(.2, 2.8, m('surprised'), 'hairLock', 'side', say('My scalp’s tingling... wait, my hair!', 'It’s changing again... what color is it?'))];
    case '29': return [b(.2, 2.8, 'curious', 'inspectHands', 'hands', say('I feel warm... is it getting brighter?', 'There’s that warm feeling again...'))];
    case '30': return [b(.2, 3.4, 'concerned', 'inspectHands', 'hands', say('My hand... I can see through my hand!', 'I’m fading again...'))];
    case '31': return [b(.1, 2.8, m('surprised'), 'holdSkirt', 'self', say('My clothes feel different... heavier.', 'They’re changing again...'))];
    case '32': return [b(.1, 2.8, 'embarrassed', 'holdSkirt', 'floor', say('My arms are cold... where did my sleeves go?', 'It’s the summer one... it’s a bit chilly.'))];
    case '33': return [b(.1, 2.6, m('surprised'), 'cheeks', 'up', say('My ears itch... no, higher up. Oh!', 'They’re coming back, I can feel them...'))];
    case '34': return [b(.1, 2.8, m('surprised'), 'cheeks', 'side', say('Something’s moving on my back...', 'There’s that tug between my shoulders again...'))];
    case '35': return [b(.3, 2.8, 'apprehensive', 'guard', 'side', say('Is someone... standing next to me?', 'She’s back... um, hello.'))];
    case '36': return [b(.1, 2.8, 'panicked', 'holdSkirt', 'up', say('My stomach just dropped... which way is down?', 'I’m going to fall up again, aren’t I...'))];
    case '37': return [b(.1, 2.4, 'nervous', 'balance', 'self', say('My heart’s going so fast... everything is!', 'It’s the quick one... I can’t keep still!'))];
    case '38': return [b(.1, 4, 'confused', 'balance', 'self', say('I feel... so... slow...', 'It’s... the slow... one...'))];
    case '39': return [b(.1, 3, 'apprehensive', 'guard', 'up', say('The walls are getting closer... or is it me?', 'The room’s shrinking again...'))];
    case '40': return [b(.1, 3, m('confused'), 'guard', 'up', say('Everything’s moving away from me...', 'The room’s getting so big again...'))];
    case '51': return [b(.1, 2.3, 'surprised', 'guard', 'self', say('Something’s filling me up... everywhere...', 'Not the big one... it’s starting...')), b(2.6, 2.8, 'panicked', 'balance', 'floor', 'I can’t put my arms down... I’m so full!'), b(6, 3, 'panicked', 'balance', 'floor', 'I’m... I’m not touching the ground!')];
    case '52': return [b(.1, 3, 'embarrassed', 'inspectHands', 'self', say('I feel heavier... and softer. Is that me?', 'I’m filling out again...', 'I’m so full... it’s all happening so fast.'))];
    case '53': return [b(.1, 3, m('curious'), 'holdSkirt', 'self', say('My clothes feel loose...', 'I’m getting lighter again... thinner, I think.'))];
    case '54': return [b(.1, 3.2, 'embarrassed', 'clasp', 'self', say('My clothes are sitting differently...', 'My shape’s changing again...'))];
    case '55': return [b(.1, 3, 'embarrassed', 'guard', 'self', say('My sweater feels snug...', 'My sweater’s getting snug again...'))];
    case '56': return [b(.1, 3, 'embarrassed', 'balance', 'floor', say('My skirt feels snug...', 'My skirt’s getting snug again...'))];
    case '57': return [b(.1, 3.2, m('confused'), 'inspectHands', 'hands', say('My arms itch... is that... hair?', 'I’m getting itchy again...', 'It’s everywhere... I’m so itchy!'))];
    // Modifiers: she notices what happens to the changes already at work.
    case '18': return [b(.3, 2.6, 'surprised', 'inspectHands', 'self', 'Everything’s shifting... is it evening out?'), b(3, 2.8, 'relieved', 'clasp', 'player', 'That feels better... more like me.')];
    case '41': return [b(.2, 2.6, 'panicked', 'balance', 'self', 'Wait... it’s going the other way!'), b(3.2, 2.8, 'nervous', 'clasp', 'self', 'Did everything just... turn around?')];
    case '42': return [b(.2, 2.4, 'suspicious', 'think', 'self', 'This tastes like the last one...'), b(2.8, 2.6, 'concerned', 'guard', 'self', 'It’s happening again... the same thing!')];
    case '43': return [b(.1, 2.6, 'nervous', 'clasp', 'self', c.pick(['I don’t know what this will do...', 'My stomach’s fluttering... what’s coming?', 'Something’s about to happen. I can feel it.']))];
    case '45': return [b(.2, 2.8, 'concerned', 'guard', 'self', 'It’s all getting stronger... all of it at once.')];
    case '47': return [b(.1, 2.8, 'panicked', 'guard', 'self', 'There’s more than one coming... I can feel it.')];
    case '48': return [b(.4, 2.8, 'panicked', 'guard', 'self', 'It isn’t stopping... why isn’t it stopping?')];
    case '49': return [b(.2, 2.8, 'relieved', 'clasp', 'self', 'The last one’s wearing off... just that one, I think.')];
  }
  const w = BREWS.find((q) => q.id === id); if (w) return [b(.1, 3.4, m('nervous'), 'inspectHands', 'self', w.onset)];
  return [];
}

const STILL_BIG = 'I’m smaller... but I’m still much too big.', STILL_SMALL = 'I’m taller... but everything still looks so big.';

/** Beats that play once the change has finished. How far it went, and whether she knew it was coming, decide the tone. */
export function onSettled(id: string, c: Context): Beat[] {
  const h = c.height, big = h > CEILING_CLOSE, s = c.shape, say = (first: string, later: string) => (c.first ? first : later);
  switch (id) {
    case '01':
      if (h < SMALL) return [b(0, 2.8, 'nervous', 'clasp', 'up', STILL_SMALL)];
      if (h > 6) return [b(0, 2.8, 'mortified', 'cheeks', 'floor', c.pick(['Everyone can see me... I wish I could hide.', 'I’m so high up... my knees are shaking.'])), b(3, 3, 'nervous', 'clasp', 'player', 'I should... I should write down how tall I am.')];
      if (big) return [b(0, 2.6, 'nervous', 'guard', 'up', 'Don’t move... my head’s right by the beam.'), b(2.8, 2.8, 'embarrassed', 'clasp', 'door', 'I feel enormous... I couldn’t fit through the door.')];
      return c.first ? [b(0, 2.6, 'nervous', 'think', 'door', 'I’m taller... that shelf used to be higher.'), b(2.8, 2.8, 'curious', 'clasp', 'self', 'It’s strange... my legs feel a bit wobbly.')]
        : [b(0, 2.8, 'nervous', 'clasp', 'door', c.pick(['It feels the same as last time.', 'I don’t think I’ll ever get used to that...']))];
    case '02':
      if (h < .5) return [b(0, 2.8, 'panicked', 'guard', 'up', 'I’m so small... everything’s enormous.'), b(3, 2.8, 'nervous', 'clasp', 'player', 'Can you... can you still hear me?')];
      if (Math.abs(s.scale - 1) < .02) return [b(0, 2.8, 'relieved', 'clasp', 'door', 'Oh... I’m back to normal. I think.')];
      if (h > LARGE) return [b(0, 2.8, 'nervous', 'clasp', 'floor', STILL_BIG)];
      return c.first ? [b(0, 2.6, 'embarrassed', 'clasp', 'up', 'I’m short... I can’t reach that shelf now.'), ...(h > .8 && h < 1.35 ? [b(2.8, 2.6, 'curious', 'think', 'door', 'The door handle’s right at my eyes...')] : [])] : [b(0, 2.6, 'nervous', 'clasp', 'up', 'I’m little again... I feel a bit exposed.')];
    case '03': return h < SMALL ? [b(0, 2.8, 'nervous', 'clasp', 'up', STILL_SMALL)] : h > 8 ? [b(0, 2.8, 'mortified', 'cheeks', 'floor', 'I’m so big... I’m scared to move my feet.'), b(3, 3, 'nervous', 'clasp', 'player', 'Is everyone all right down there?')] : [b(0, 2.8, 'mortified', 'guard', 'up', 'I’m huge... I can hardly turn around.')];
    case '04': return h < .4 ? [b(0, 2.8, 'panicked', 'guard', 'up', 'I’m tiny... please don’t step on me.'), b(3, 2.8, 'nervous', 'clasp', 'floor', 'It’s cold down here on the floor...')] : h > LARGE ? [b(0, 2.8, 'nervous', 'clasp', 'floor', STILL_BIG)] : [b(0, 2.8, 'concerned', 'clasp', 'up', 'I’ve gotten so small... I don’t like looking up.')];
    case '05': return [b(0, 3, 'mortified', 'cheeks', 'floor', 'It stopped... I think it finally stopped.')];
    case '06': return [b(0, 3, 'panicked', 'guard', 'up', h > .6 ? 'It stopped... I think it finally stopped.' : 'It stopped... I couldn’t be any smaller.')];
    case '07': return [b(0, 2.8, big ? 'mortified' : 'nervous', 'guard', 'self', big ? 'Is it over? There’s no room left...' : 'Was that the last one? I’m afraid to move.')];
    case '09': return s.hands > 3.5 ? [b(0, 3, 'mortified', 'inspectHands', 'hands', 'They’re so heavy... I can’t close my fingers.')]
      : [b(0, 2.6, 'embarrassed', 'inspectHands', 'hands', say('They’re huge... I can feel my pulse in them.', 'So big again... they feel clumsy.')), b(2.8, 2.4, 'nervous', 'clasp', 'player', c.first ? 'I don’t know where to put them...' : undefined)];
    case '10': return [b(0, 2.6, 'embarrassed', 'balance', 'floor', say('My feet are so big... I nearly tripped.', 'They’re enormous again...')), b(2.8, 2.4, 'nervous', 'clasp', 'floor', c.first ? 'The floor feels cold...' : undefined)];
    case '11': return [b(0, 2.8, 'nervous', 'balance', 'floor', say(h < SMALL ? 'My legs are too long... don’t fall.' : 'I’m so high up... my balance is all wrong.', 'My legs are too long... don’t fall.'))];
    case '12': return [b(0, 2.8, 'embarrassed', 'balance', 'hands', say('My hands are nearly at my knees...', 'They’re so long again... they keep swinging.'))];
    case '13': return [b(0, 2.8, 'embarrassed', 'cheeks', 'floor', say('It’s so heavy... I have to hold my neck still.', 'My neck’s going to ache again...'))];
    case '14': return [b(0, 2.8, 'embarrassed', 'inspectHands', 'self', say('I feel... strong. I’m scared I’ll break something.', 'I’m so solid again... I can hardly bend my arms.'))];
    case '15': { const who = (['armL', 'armR', 'legL', 'legR'] as const).reduce((a, x) => (Math.abs(s[x] - 1) > Math.abs(s[a] - 1) ? x : a), 'armL' as 'armL' | 'armR' | 'legL' | 'legR'), arm = who.startsWith('arm'); return [b(0, 3, 'confused', arm ? 'inspectHands' : 'balance', arm ? 'hands' : 'floor', ONE_LIMB[who])]; }
    case '16': return [b(0, 3, 'mortified', 'cheeks', 'floor', say('Nothing’s the right size... please don’t stare.', 'It’s all mixed up again... I feel lopsided.'))];
    case '17': return [b(0, 2.8, 'nervous', 'balance', 'hands', say('They keep swinging... I can’t hold them still.', 'My arms are all floppy again...'))];
    case '19': return s.buoyancy > .4 ? [b(0, 3, 'mortified', 'balance', 'floor', 'I’m so full of air... I’m floating!')] : [b(0, 3, 'mortified', 'balance', 'self', say('I’m so round... I can’t see my feet.', 'I feel so full... I can’t put my arms down.'))];
    case '20': return s.buoyancy > .3 ? [b(0, 3, 'nervous', 'holdSkirt', 'floor', say('I’m floating... I can’t get back down.', 'I’m up again... there’s nothing to hold on to.'))] : [b(0, 2.8, 'nervous', 'balance', 'floor', say('I’m on my tiptoes... I’m not even trying.', 'So light again... one push and I’d drift off.'))];
    case '21': return [b(0, 2.8, 'concerned', 'balance', 'floor', say('The floor’s creaking... can it hold me?', 'I’m scared the boards will give...'))];
    case '22': return [b(0, 3, s.stone > .9 ? 'panicked' : 'concerned', undefined, 'side', s.stone > .9 ? 'I can’t move... I can’t move at all.' : 'It stopped there... I’m stiff and so cold.')];
    case '23': return [b(0, 2.8, 'embarrassed', 'balance', 'hands', say('I wobble when I breathe...', 'I’m all soft again... I feel cold inside.'))];
    case '24': return [b(0, 2.8, 'nervous', 'inspectHands', 'hands', say('I’m glass... it’s pretty, but I’m afraid to move.', 'I can hear myself ringing... don’t bump anything.'))];
    case '25': return [b(0, 3, 'confused', 'balance', 'side', say('I’m so flat... I can feel the draft moving me.', 'I’m thin as paper again... I don’t like the draft.'))];
    case '26': return [b(0, 2.8, 'embarrassed', 'balance', 'floor', say('I can’t... make it... stop...', 'My knees won’t... stay... still...'))];
    case '27': return [b(0, 3, 'embarrassed', 'hairLock', 'floor', 'It’s on the floor now... my head feels so heavy.')];
    case '28': return [b(0, 2.8, 'embarrassed', 'hairLock', 'side', say('It’s a different color... does it look strange?', 'Another color... I’m not sure about this one.'))];
    case '29': return [b(0, 2.8, 'curious', 'inspectHands', 'hands', say('It’s me... I’m the one glowing.', 'I’m glowing again... it’s sort of nice, actually.'))];
    case '30': return s.fade > .7 ? [b(0, 3, 'panicked', 'guard', 'player', 'I’m still here... can you see me at all?')] : [b(0, 2.8, 'nervous', 'inspectHands', 'hands', 'I’m half gone... it doesn’t hurt, it’s just... odd.')];
    case '31': return [b(0, 2.8, 'embarrassed', 'clasp', 'side', say('Do I look all right? It isn’t really me...', 'I feel shy in this one...'))];
    case '32': return [b(0, 2.8, 'embarrassed', 'clasp', 'floor', say('My feet are bare... the floor’s cold.', 'It’s light... I feel a bit underdressed.'))];
    case '33': return [b(0, 2.8, 'embarrassed', 'cheeks', 'side', say('I have ears... and a tail. I can feel it moving.', 'I can hear everything... it’s so loud.'))];
    case '34': return [b(0, 2.8, 'nervous', 'balance', 'floor', say('They’re wings... they’re holding me up!', 'I’m off the ground again... slowly, slowly.'))];
    case '35': return [b(0, 3, 'apprehensive', 'clasp', 'side', say('She looks just like me... it’s making me nervous.', 'I still can’t look her in the eye...'))];
    case '36': return s.gravity > .4 ? [b(0, 3, 'mortified', 'holdSkirt', 'floor', say('I’m on the ceiling... the blood’s rushing to my head.', 'I’m upside down again... I feel sick.'))] : [b(0, 2.8, 'concerned', 'balance', 'up', 'I keep tipping upward... I don’t feel steady.')];
    case '37': return [b(0, 2, 'nervous', 'clasp', 'side', 'I’m out of breath... I can’t slow down!')];
    case '38': return [b(0, 4, 'confused', 'think', 'side', 'My thoughts... are so... far apart...')];
    case '39': return [b(0, 2.8, 'nervous', 'guard', 'up', say('It’s the room... it’s so tight in here.', 'It’s cramped again... I feel shut in.'))];
    case '40': return [b(0, 2.8, 'nervous', 'clasp', 'up', say('It’s so big... it echoes. I feel lost.', 'So much space... I feel tiny in it.'))];
    case '51': return [b(0, 3.2, 'mortified', 'balance', 'floor', say('I’m so big... and I’m floating. Everyone can see!', 'I’m so full... please hold on to the ropes.'))];
    case '52': return s.heft < .05 ? [b(0, 3, 'relieved', 'clasp', 'self', 'I think... I think I’m back to my usual size.')] : [b(0, 3, 'embarrassed', 'clasp', 'self', say('I’m so soft... my clothes are all tight.', 'I feel so full... and warm.'))];
    case '53': return [b(0, 3, 'curious', 'clasp', 'self', s.heft < -.05 ? 'I feel thin... and a little cold.' : 'I think... I think I’m back to my usual size.')];
    case '54': return [b(0, 3, 'embarrassed', 'clasp', 'side', say('My shape’s different... I feel a bit shy.', 'It’s the same as before... please don’t stare.'))];
    case '55': return [b(0, 3, 'embarrassed', 'guard', 'side', say('My sweater’s tighter than it was...', 'It’s snug again... I feel self-conscious.'))];
    case '56': return [b(0, 3, 'embarrassed', 'clasp', 'side', say('I’m wider than I was... I bumped the counter.', 'I keep bumping into things again...'))];
    case '57': return [b(0, 3.2, s.fur > .6 ? 'mortified' : 'embarrassed', 'inspectHands', s.fur > .6 ? 'self' : 'hands', s.fur > .9 ? 'It’s all over me... it’s so warm.' : 'My arms are so hairy... and it tickles.')];
  }
  const w = BREWS.find((q) => q.id === id); if (w) return [b(0, 3.4, c.first ? 'nervous' : 'embarrassed', 'balance', 'self', w.done)];
  return [];
}

/** What is on her mind when nothing new is happening: whichever change she feels most. */
export function onLinger(s: Shape, height: number, pick: Context['pick']): Beat | null {
  const all: [boolean, Mood, PoseName, LookAt, string[]][] = [
    [s.plump > .4, 'mortified', 'balance', 'floor', ['I can’t bend at all...', 'I’m so full... I’m scared to move.']],
    [s.inflate > .35, 'embarrassed', 'balance', 'self', ['I still feel so full...', 'I can’t reach my own middle...']],
    [s.stone > .8, 'panicked', 'rest', 'side', ['My nose itches... I can’t move.', 'It’s so cold in here...']],
    [s.gravity > .4, 'nervous', 'holdSkirt', 'floor', ['My head’s throbbing...', 'I can’t tell which way is up anymore...']],
    [height > 5, 'mortified', 'guard', 'floor', ['Don’t step on anything... don’t step on anything.', 'I feel so exposed up here...']],
    [height > 2.4, 'nervous', 'guard', 'up', ['I keep ducking...', 'My neck’s getting stiff...']],
    [height < .16 && s.gravity < .2 && s.buoyancy < .2 && s.wings < .1, 'apprehensive', 'guard', 'bug', ['Is that a ladybird? It’s enormous...', 'Hello... please don’t come any closer.']],
    [height < .9, 'nervous', 'clasp', 'up', ['Everything looks so far away...', 'I feel so small down here...']],
    [s.fur > .5, 'embarrassed', 'inspectHands', 'self', ['I’m so warm under all this...', 'It itches everywhere...']],
    [s.heft > .4, 'embarrassed', 'clasp', 'self', ['I feel so heavy...', 'My clothes are pinching...']],
    [s.muscle > .5, 'embarrassed', 'inspectHands', 'self', ['My arms won’t relax...', 'Everything feels so stiff...']],
    [s.fade > .5, 'nervous', 'inspectHands', 'hands', ['I can’t see my own feet...', 'Am I still all here?']],
    [s.crystal > .6, 'nervous', 'inspectHands', 'hands', ['I’m afraid I’ll crack...']],
    [s.flat > .5, 'nervous', 'balance', 'side', ['That draft keeps pushing me...']],
    [s.buoyancy > .3, 'nervous', 'balance', 'floor', ['I wish I could reach the floor...', 'I keep drifting...']],
    [s.hands > 1.6, 'embarrassed', 'inspectHands', 'hands', ['My hands feel so heavy...']],
    [s.head > 1.4, 'nervous', 'cheeks', 'floor', ['My neck’s getting tired...']],
    [s.feet > 1.6, 'embarrassed', 'balance', 'floor', ['My feet ache a little...']],
    [s.hair > 2.5, 'nervous', 'hairLock', 'side', ['It keeps pulling at my scalp...']],
    [s.cat > .3, 'embarrassed', 'cheeks', 'side', ['The tail won’t keep still...', 'What was that noise?']],
    [s.double > .3, 'apprehensive', 'clasp', 'side', ['She keeps looking at me...']],
  ], hit = all.filter((a) => a[0]); if (!hit.length) return null; const [, mood, pose, look, lines] = pick(hit.slice(0, 3)); return b(0, 3.6, mood, pose, look, pick(lines));
}

const ONE_LIMB = { armL: 'It’s just my left arm... the rest feels normal.', armR: 'It’s just my right arm... the rest feels normal.', legL: 'It’s just my left leg... the rest feels normal.', legR: 'It’s just my right leg... the rest feels normal.' };

/** What she says when a piece of clothing starts to go, and when it is gone. */
export const GARMENT_LINES: Record<GarmentId, { split: string; broken: string[]; toes?: string }> = {
  capelet: { split: 'My cape’s pulling at my neck...', broken: ['Oh... my cape came off.', 'The clasp broke... my cape!'] },
  belt: { split: 'My belt’s digging in...', broken: ['My belt just snapped!', 'Oh! It came off... I can breathe a little.'] },
  bootL: { split: 'My boots are pinching...', broken: ['My boot split... the floor’s cold.', 'Oh no, my boot...'] }, bootR: { split: 'My boots are pinching...', broken: ['My boot split... the floor’s cold.', 'Oh no, my boot...'] },
  skirt: { split: 'I heard a rip... was that my skirt?', broken: ['Oh no, my skirt... I liked that one.', 'Oh no, my skirt... at least I’ve got shorts on.'] },
  hat: { split: 'My hat’s squeezing my head...', broken: ['My hat... it was my grandmother’s.'] },
  turtleneck: { split: 'My sleeves are so tight...', broken: ['My sweater’s torn right through... this is so embarrassing.'] },
  tights: { toes: 'My toes poked through... I can feel the air.', split: 'My stockings are ripping...', broken: ['My stockings are ruined... my legs are cold.'] },
};

export const TROUSER_LINES = { split: 'My trousers are splitting...', broken: ['My trousers... oh no. I’m glad I wore shorts.'] };
export const TOP_LINES = { split: 'My sleeves are so tight...', broken: ['My top’s torn right through... this is so embarrassing.'] };
/** Said on changing clothes. */
export const OUTFIT_LINES: Record<OutfitId, string> = {
  witch: 'My usual clothes... I feel better in these.', stargazer: 'It’s so long... does it look all right?', hedge: 'It’s a bit scratchy... but it’s warm.',
  field: 'I’m not used to trousers... they’re comfortable, though.', midwinter: 'It’s so thick... I’m warm already.',
};

export const LINES = {
  /** The ceiling is getting close and she sits down to stay under it. */
  duckDown: ['I’d better sit down... the beams are so close.', 'I’m going to hit my head... I’ll sit down.', 'Maybe if I sit... I don’t want to break anything.'],
  noUse: ['I can’t get any lower... I’m still growing!', 'I tried... I really tried to stay small.', 'It isn’t enough... I’m too big even sitting down.'],
  standAgain: ['I think I can stand up again... slowly.', 'There’s room again... my legs are all stiff.'],
  sitting: ['I’ll just stay down here... it feels safer.', 'My head’s almost touching... don’t move.'],
  noFit: ['I don’t think anything would fit me now...', 'I can’t change like this... I’m the wrong size.'],
  opening: ['All right... just a sip. I’m a bit nervous.'],
  stillChanged: ['You’re back... it hasn’t worn off.', 'Oh! I’ve been like this the whole time...', 'It’s still not gone back to normal...'],
  stillBroken: ['The room’s still a mess... sorry.', 'I didn’t dare touch anything while you were away...'],
  returning: ['Um... shall we try another one?', 'I’m still a little shaky from last time...'],
  selectUnknown: ['I don’t know what this one does...', 'It smells a bit strange...', 'I’m not sure about this one...', 'Um... this one?'],
  selectKnown: ['I remember this one...', 'This one again? ...All right.'],
  noTarget: ['I don’t feel anything... should I?', 'Nothing’s different... I don’t think so, anyway.'],
  combo: ['Something’s different... they’re mixing!', 'That’s not what it did before...'],
  brewing: ['It’s bubbling a lot... is that normal?', 'I’m going to stand back a bit...', 'It smells hot... I hope I did that right.', 'My hands are shaking...'],
  brewed: ['It’s changed color... I don’t know what it is.', 'It isn’t like either of them... I’m a bit scared to try it.', 'I think it worked? I’m not sure what I made.'],
  rebrewed: ['It’s the same one again... I recognize the smell.'],
  cured: ['Oh... everything’s back. Even my clothes.'],
  tornRelief: ['I’m back... but my clothes are ruined.', 'I’m the right size again... oh, look at my clothes.'],
  mended: ['That’s better... I feel less exposed.', 'It’s mended... good. That was embarrassing.'],
  tooBigToMend: ['It won’t close... I’m still too big for it.'],
  shelf: ['There are more of them... I didn’t know they were there.'],
  hush: ['I don’t feel anything... that worries me.'],
  late: ['Is it going to happen? I keep waiting...', 'Still nothing... my heart’s pounding.'],
  slowKnown: ['Nothing yet... the next one will be late.'],
  doubleKnown: ['The next one’s going to be stronger... oh dear.'],
  relief: ['Oh, thank goodness... I’m me again.', 'It’s gone... I can breathe.', 'I’m back... I feel a little dizzy.'],
  notNeeded: ['It just tastes like water... I’m all right already.'],
  putDown: ['Oh... all right. I wasn’t quite ready anyway.'],
  beam: ['I hit the beam... I felt it crack!'],
  ceiling: ['The ceiling! I’m sorry, I’m so sorry!'],
  capped: ['I don’t think it goes any further than this...'],
  rebuilt: ['It’s all fixed... I feel awful about that.'],
  tooTall: ['I’m still too tall... I’d only break it again.'],
  bursts: ['It’s happening again...', 'Another one... I can’t brace for it!', 'Please... let that be the last one.'],
};

/** Small line for whichever channel hit its limit, so a saturated dose is never silent. */
export const cappedNote = (ch: Channel) => `Tessa has reached the limit for ${({ scale: 'overall size', hands: 'hand size', feet: 'foot size', legs: 'leg length', arms: 'arm length', head: 'head size', hair: 'hair length', armL: 'her left arm', armR: 'her right arm', legL: 'her left leg', legR: 'her right leg', tempo: 'pace', room: 'the size of the shop', buoyancy: 'lightness', glow: 'glow', muscle: 'muscle', inflate: 'roundness', plump: 'puffiness', heft: 'weight gain and loss', glassTop: 'the upper glass', glassLow: 'the lower glass', fur: 'fur', rubber: 'stretchiness', spring: 'bounciness', cat: 'ears and tail', wings: 'wing size', flat: 'flatness' } as Partial<Record<Channel, string>>)[ch] ?? ch}. Stronger doses are still counted, but nothing more will change.`;
