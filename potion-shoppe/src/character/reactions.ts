import type { FaceParams } from './face';
import type { Channel } from '../sim/catalog';
import type { Shape } from '../sim/simulation';

export type PoseName = 'rest' | 'think' | 'inspectHands' | 'cheeks' | 'balance' | 'clasp' | 'holdSkirt' | 'fist' | 'guard' | 'hairLock' | 'hold' | 'sip';
export type Mood = 'neutral' | 'curious' | 'suspicious' | 'pleased' | 'surprised' | 'confused' | 'embarrassed' | 'mortified' | 'concerned' | 'panicked' | 'determined' | 'relieved' | 'drinking';
export type LookAt = 'player' | 'bottle' | 'door' | 'floor' | 'hands' | 'self' | 'up' | 'side' | 'shelf';

export const MOODS: Record<Mood, Partial<FaceParams>> = {
  neutral: { smile: .45, blush: .06 },
  curious: { smile: .35, browUp: .35, browCock: .55, wide: .12 },
  suspicious: { smile: -.15, squint: .55, browAngry: .35, browCock: .7 },
  pleased: { smile: 1, browUp: .3, open: .28, blush: .25 },
  surprised: { wide: .9, browUp: .9, open: .55, pucker: .75, smile: 0, blush: .15 },
  confused: { browCock: .9, browSad: .25, smile: -.25, open: .12, pucker: .3 },
  embarrassed: { blush: .85, browSad: .75, wobble: .85, smile: -.05, wide: .08, sweat: .4 },
  mortified: { blush: 1, browSad: 1, wobble: 1, squint: .5, smile: -.35, sweat: .9 },
  concerned: { browSad: .8, smile: -.4, open: .1, sweat: .3, blush: .12 },
  panicked: { wide: 1, browSad: 1, browUp: .5, open: .8, smile: -.2, sweat: 1, blush: .4 },
  determined: { browAngry: .8, squint: .15, smile: .2, blush: .1 },
  relieved: { smile: .85, browSad: .35, squint: .35, blush: .25 },
  drinking: { blinkL: 1, blinkR: 1, browUp: .2, pucker: 1, open: .16, smile: 0 },
};

export interface Beat { after: number; hold: number; mood: Mood; pose?: PoseName; look?: LookAt; line?: string }
const b = (after: number, hold: number, mood: Mood, pose?: PoseName, look?: LookAt, line?: string): Beat => ({ after, hold, mood, pose, look, line });

export interface Context { first: boolean; shape: Shape; height: number; dose: number; pick: <T>(a: T[]) => T }

const CEILING_CLOSE = 3.0;

/** Beats that play as the change begins. */
export function onOnset(id: string, c: Context): Beat[] {
  const again = !c.first;
  switch (id) {
    case '01': return [b(.1, 1.3, again ? 'determined' : 'surprised', 'balance', 'self', again ? 'Here we go. Knees soft.' : 'Oh! Oh, the floor is leaving.'), b(1.4, 2.6, again ? 'curious' : 'concerned', 'balance', c.height > 2.2 ? 'floor' : 'door')];
    case '02': return [b(.1, 1.3, 'surprised', 'guard', 'up', again ? 'Down we go.' : 'Is the shelf getting taller?'), b(1.4, 2.4, 'concerned', 'balance', 'door')];
    case '07': return [b(.1, 1, 'suspicious', 'guard', 'self', again ? 'One.' : 'My knees just hiccupped.')];
    case '09': return [b(.1, 3.2, again ? 'curious' : 'surprised', 'inspectHands', 'hands', again ? 'Fingers first, same as before.' : 'My hands feel... roomy.')];
    case '10': return [b(.1, 3, again ? 'curious' : 'surprised', 'balance', 'floor', again ? 'Everyone stand clear of my toes.' : 'Why are my toes arriving before I do?')];
    case '11': return [b(.1, 3.2, 'surprised', 'balance', 'floor', again ? 'Stilts, take two.' : 'I’m going up, but only the bottom half.')];
    case '20': return [b(.1, 2, 'surprised', 'holdSkirt', 'floor', again ? 'Hold the skirt first this time.' : 'I feel like I forgot something heavy.'), b(2, 2.2, 'concerned', 'balance', 'floor')];
    case '27': return [b(.6, 2.8, 'confused', 'hairLock', 'side', again ? 'And there it goes.' : 'Something is tickling my elbows.')];
    case '28': return [b(.2, 2.4, 'surprised', 'hairLock', 'side', again ? 'Come on, something flattering.' : 'That is not my hair. That is not my hair!')];
    case '29': return [b(.2, 2.6, 'curious', 'inspectHands', 'hands', again ? 'Lights on.' : 'Is it brighter in here, or is it me?')];
    case '33': return [b(.1, 1.9, 'surprised', 'cheeks', 'up', again ? 'Ears. Tail. Yes, hello.' : 'Something just moved under my hat.')];
  }
  return [];
}

/** Beats that play once the change has finished. Severity and history decide the tone. */
export function onSettled(id: string, c: Context): Beat[] {
  const h = c.height, big = h > CEILING_CLOSE, s = c.shape;
  switch (id) {
    case '01':
      if (h > 6) return [b(0, 2.6, 'mortified', 'cheeks', 'floor', c.pick(['The whole village can see me. The whole village can see me!', 'I owe the roof an apology. And a roof.'])), b(2.8, 3, 'determined', 'clasp', 'player', 'Right. Twenty-one feet. Writing it down before I lose my nerve.')];
      if (big) return [b(0, 2.4, 'embarrassed', 'guard', 'up', 'Nobody sneeze. That beam is right there.'), b(2.6, 2.6, 'determined', 'clasp', 'door', 'I could not fit through my own front door.')];
      return c.first ? [b(0, 2.6, 'surprised', 'think', 'door', 'Wait. I used to have to reach for that shelf.'), b(2.8, 2.6, 'pleased', 'clasp', 'player', 'Taller. Definitely taller. I’ll write that down.')]
        : [b(0, 2.6, 'curious', 'think', 'door', c.pick(['Consistent with last time. Good science.', 'I know what happened last time. I just needed to check one thing.']))];
    case '02':
      if (h < .5) return [b(0, 2.8, 'panicked', 'guard', 'up', 'The doorknob is a moon. Why is the doorknob a moon?'), b(3, 2.6, 'determined', 'fist', 'player', 'Still a professional. A very portable professional.')];
      if (Math.abs(s.scale - 1) < .02) return [b(0, 2.6, 'relieved', 'clasp', 'door', 'Back to five foot four. They cancel out!')];
      return c.first ? [b(0, 2.6, 'embarrassed', 'clasp', 'up', 'I’ve become the shorter customer.'), b(2.8, 2.4, 'curious', 'think', 'door', 'The handle is at eye level. Noted.')] : [b(0, 2.4, 'curious', 'clasp', 'up', 'Smaller again. The dust is worse down here.')];
    case '07': return [b(0, 2.8, big ? 'mortified' : 'suspicious', 'guard', 'self', big ? 'Is it done? Please be done, I like this ceiling.' : 'Is it finished? I’m going to stand very still.')];
    case '09': return s.hands > 3.5 ? [b(0, 3, 'mortified', 'inspectHands', 'hands', 'I could shake hands with a cottage.')]
      : [b(0, 2.6, c.first ? 'confused' : 'curious', 'inspectHands', 'hands', c.first ? 'Just the hands? Who asked for just the hands?' : 'Big mitts. Tiny quill. Same problem.'), b(2.8, 2.4, 'embarrassed', 'clasp', 'player', c.first ? 'How am I supposed to write this down?' : undefined)];
    case '10': return [b(0, 2.6, 'embarrassed', 'balance', 'floor', c.first ? 'Well. Nobody is tipping me over.' : 'Enormous. Sturdy, but enormous.'), b(2.8, 2, 'determined', 'clasp', 'player')];
    case '11': return [b(0, 2.6, c.first ? 'pleased' : 'curious', 'balance', 'door', c.first ? 'I can see the top of the door frame. It’s filthy.' : 'Legs for days. Balance for seconds.')];
    case '20': return s.buoyancy > .3 ? [b(0, 3, 'embarrassed', 'holdSkirt', 'floor', c.first ? 'I’m floating. Thank goodness the shop is closed.' : 'Up again. Someone should put a rope on me.')] : [b(0, 2.6, 'pleased', 'balance', 'floor', 'Light on my feet. Suspiciously light.')];
    case '27': return [b(0, 3, 'mortified', 'hairLock', 'floor', 'It has reached the floor. It is sweeping the floor.')];
    case '28': return [b(0, 2.8, c.first ? 'embarrassed' : 'pleased', 'hairLock', 'side', c.first ? 'It’s... actually, is it nice? Don’t answer that.' : 'Ooh. That one goes on the swatch card.')];
    case '29': return [b(0, 2.8, 'pleased', 'inspectHands', 'hands', c.first ? 'I’m glowing. Literally. I can read by my own elbow.' : 'Still the best lamp in the shop.')];
    case '33': return [b(0, 2.6, 'mortified', 'cheeks', 'floor', c.first ? 'There is a tail. It is mine. I can feel it judging me.' : 'I am not going to say it. ...Meow. Fine.')];
  }
  return [];
}

export const LINES = {
  opening: ['One sip. Then I’ll write it down.', 'Grandmother labeled nothing. Not one bottle.', 'Shop’s closed, notebook’s open. Which one first?'],
  returning: ['Where were we? Ah. Poor decisions.', 'Notebook’s open. Let’s fill another page.'],
  selectUnknown: ['No label. Naturally.', 'Smells like... no, no idea.', 'What do you do, I wonder?', 'This one looks harmless. They all look harmless.'],
  selectKnown: ['I know this one.', 'This again? For science.'],
  hush: ['...Nothing. I don’t trust that.'],
  late: ['Any second now. Any second.', 'It’s late. Why is it late?'],
  relief: ['Oh, thank goodness. Five foot four.', 'Much better. Everything’s where I left it.', 'And breathe. Back to me.'],
  notNeeded: ['Tastes like tap water. I’m already me.'],
  putDown: ['Good. I wasn’t ready.'],
  beam: ['That was the beam. That was definitely the beam.'],
  ceiling: ['Sorry! Sorry, ceiling!'],
  capped: ['I don’t think it goes any further than this.'],
  rebuilt: ['Good as new. We never speak of it.'],
  tooTall: ['I can’t fix the roof while I’m wearing it.'],
};

/** Small line for whichever channel hit its limit, so a saturated dose is never silent. */
export const cappedNote = (ch: Channel) => `Tessa has reached the limit for ${({ scale: 'overall size', hands: 'hand size', feet: 'foot size', legs: 'leg length', hair: 'hair length', buoyancy: 'lightness', glow: 'glow', cat: 'cattiness' })[ch]}. Stronger doses are still counted, but nothing more will change.`;
