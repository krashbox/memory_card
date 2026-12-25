import type { FaceParams } from './face';
import type { GarmentId } from '../sim/garments';
import type { OutfitId } from '../sim/outfits';
import type { Channel } from '../sim/catalog';
import type { Shape } from '../sim/simulation';
import { BREWS } from '../sim/brews';

export type PoseName = 'rest' | 'think' | 'inspectHands' | 'cheeks' | 'balance' | 'clasp' | 'holdSkirt' | 'fist' | 'guard' | 'hairLock' | 'hold' | 'sip';
export type Mood = 'neutral' | 'curious' | 'suspicious' | 'pleased' | 'surprised' | 'confused' | 'embarrassed' | 'mortified' | 'concerned' | 'panicked' | 'determined' | 'relieved' | 'drinking';
export type LookAt = 'player' | 'bottle' | 'door' | 'floor' | 'hands' | 'self' | 'up' | 'side' | 'shelf' | 'cauldron';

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
    case '03': return [b(.1, 1.6, 'panicked', 'guard', 'self', again ? 'I said never again. I am a liar.' : 'Oh no. Oh, this one is quick.'), b(1.7, 2.4, 'panicked', 'balance', 'floor')];
    case '04': return [b(.1, 1.6, 'surprised', 'guard', 'up', again ? 'Goodbye, furniture.' : 'The ceiling is running away from me!'), b(1.7, 2.6, 'panicked', 'balance', 'up')];
    case '05': return [b(1.2, 3, 'suspicious', 'think', 'door', again ? 'Slowly, slowly. That is how it gets you.' : 'Was the door always that height?')];
    case '06': return [b(1.2, 3, 'suspicious', 'think', 'door', again ? 'Going down. No rush, apparently.' : 'Have my sleeves always been... no. Wait.')];
    case '08': return [b(.1, 2.2, 'surprised', 'balance', 'self', again ? 'Up we go. And then not.' : 'Up! Oh, good, just up.'), b(4.6, 2.6, 'confused', 'balance', 'floor', again ? undefined : 'Down? You were just going up!')];
    case '12': return [b(.1, 3.2, 'surprised', 'inspectHands', 'hands', again ? 'Longer. Yes. Thank you.' : 'My hands are getting further away.')];
    case '13': return [b(.1, 3.2, again ? 'suspicious' : 'surprised', 'cheeks', 'up', again ? 'Steady. Chin up. Heavy chin.' : 'My hat is shrinking. Tell me my hat is shrinking.')];
    case '14': return [b(.1, 3.2, 'surprised', 'inspectHands', 'hands', again ? 'Oof. Hello, shoulders.' : 'Why are my sleeves complaining?')];
    case '15': return [b(.1, 3, 'suspicious', 'balance', 'self', again ? 'Which one? Which one is it this time?' : 'Only half of me noticed that.')];
    case '16': return [b(.1, 3.4, 'panicked', 'balance', 'self', again ? 'Everybody pick a size and stay there!' : 'Those are all moving at different speeds!')];
    case '17': return [b(.1, 2.8, 'surprised', 'inspectHands', 'hands', again ? 'Boing.' : 'My elbows just... stretched?')];
    case '52': return [b(.1, 3, 'surprised', 'inspectHands', 'self', again ? 'Seconds of Second Helping.' : 'Oh. Oh, that is cozy.')];
    case '53': return [b(.1, 3, 'curious', 'holdSkirt', 'self', again ? 'Hold the skirt. Hold the skirt.' : 'My belt just sighed.')];
    case '54': return [b(.1, 3.2, 'surprised', 'balance', 'self', again ? 'My skirt has opinions about this.' : 'I can hear sand. Why can I hear sand?')];
    case '55': return [b(.1, 3, 'surprised', 'guard', 'self', again ? 'Good thing it’s a stretchy knit.' : 'This sweater used to be roomier.')];
    case '56': return [b(.1, 3, 'surprised', 'balance', 'floor', again ? 'And down it goes.' : 'Something is settling. It’s me.')];
    case '57': return [b(.1, 3.2, 'confused', 'inspectHands', 'hands', again ? 'Fetch the big comb.' : 'My arms are tickling themselves.')];
    case '51': return [b(.1, 2.2, 'surprised', 'guard', 'self', again ? 'Ropes! Somebody hold the ropes!' : 'I squeaked. Why did I squeak?'), b(2.6, 2.8, 'panicked', 'balance', 'floor', again ? 'Mind the roof. Sorry, roof.' : 'My seams have seams!')];
    case '19': return [b(.1, 3.2, 'mortified', 'holdSkirt', 'self', again ? 'Belt off first. I always forget the belt.' : 'I only had toast this morning!')];
    case '21': return [b(.1, 3, 'concerned', 'balance', 'floor', again ? 'And down comes the anvil.' : 'Did the floor just creak at me?')];
    case '22': return [b(.3, 3.2, 'panicked', 'guard', 'floor', again ? 'Pick a flattering pose. Quickly.' : 'I can’t feel my toes. I can hear them, though. They clinked.')];
    case '23': return [b(.1, 3, 'surprised', 'inspectHands', 'hands', again ? 'Wobble responsibly.' : 'I can see the bubbles in my own thumb.')];
    case '24': return [b(.1, 3, 'surprised', 'inspectHands', 'hands', again ? 'Careful. Careful. No clapping.' : 'I’m... ringing? Very faintly?')];
    case '25': return [b(.1, 2.6, 'confused', 'balance', 'self', again ? 'Mind the draft.' : 'I feel like a bookmark.')];
    case '26': return [b(.1, 2.4, 'surprised', 'balance', 'floor', again ? 'Here we bounce.' : 'Whoa! Whoa! Who’s doing that?')];
    case '30': return [b(.2, 3.4, 'concerned', 'inspectHands', 'hands', again ? 'Bye, me.' : 'I can see the floor through my hand.')];
    case '31': return [b(.1, 2.4, 'surprised', 'holdSkirt', 'self', again ? 'Velvet o’clock.' : 'These are not the clothes I put on!')];
    case '32': return [b(.1, 2.4, 'mortified', 'holdSkirt', 'floor', again ? 'It’s only elbows. Everyone has elbows.' : 'My stockings! Where did my stockings go?')];
    case '34': return [b(.1, 2.6, 'surprised', 'cheeks', 'side', again ? 'Stretch. Flutter. Good.' : 'Something is unfolding. Behind me. Attached to me.')];
    case '35': return [b(.3, 2.6, 'surprised', 'guard', 'side', again ? 'Oh. Hello again. Me.' : 'Who’s... oh. Oh, no. Is that what I look like?')];
    case '36': return [b(.1, 2.4, 'panicked', 'holdSkirt', 'up', again ? 'Hold onto the hat.' : 'Down is that way. Down is that way!')];
    case '37': return [b(.1, 2.4, 'surprised', 'balance', 'self', 'Why\u200bdoes\u200beverything\u200bhave\u200bto\u200btake\u200bso\u200blong?')];
    case '38': return [b(.1, 4, 'confused', 'balance', 'self', 'Whyyyy... is my aaarm... doing thaaat...')];
    case '39': return [b(.1, 3, 'suspicious', 'guard', 'up', again ? 'It isn’t me. It’s the shop.' : 'I’m growing. Am I growing? The ruler says I’m not.')];
    case '40': return [b(.1, 3, 'confused', 'guard', 'up', again ? 'Room to swing a cat. Not that I would.' : 'I’m shrinking! ...No. My boots still fit.')];
    // Modifiers: she reacts to the brew itself, since what it does shows up elsewhere.
    case '18': return [b(.3, 2.6, 'surprised', 'inspectHands', 'self', 'Oh! Everything’s shuffling back into place.'), b(3, 2.6, 'relieved', 'clasp', 'player', 'Same height. Sensible arrangement.')];
    case '41': return [b(.2, 2.4, 'panicked', 'balance', 'self', 'Wrong way! It’s all going the wrong way!'), b(3.2, 2.6, 'curious', 'think', 'door', 'So it turns things around. Exactly around.')];
    case '42': return [b(.2, 2.2, 'suspicious', 'think', 'self', 'Tastes like the last one.'), b(2.8, 2.4, 'concerned', 'guard', 'self', 'Again? Again!')];
    case '43': return [b(.1, 2, 'determined', 'fist', 'player', c.pick(['Surprise me.', 'All right. Be reasonable.', 'Heads, tails, or wings?']))];
    case '45': return [b(.2, 2.6, 'surprised', 'guard', 'self', 'It’s all getting stronger. All of it at once!')];
    case '47': return [b(.1, 2.6, 'panicked', 'guard', 'self', 'One... there’s another one coming, isn’t there?')];
    case '48': return [b(.4, 2.6, 'panicked', 'guard', 'self', 'It isn’t stopping. Why isn’t it stopping?')];
    case '49': return [b(.2, 2.6, 'relieved', 'clasp', 'self', 'Off comes the last one. Just the last one.')];
  }
  const w = BREWS.find((q) => q.id === id); if (w) return [b(.1, 3.4, 'suspicious', 'inspectHands', 'self', w.onset)];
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
    case '03': return h > 8 ? [b(0, 2.8, 'mortified', 'cheeks', 'floor', 'I can see the sea. We are not near the sea.'), b(3, 3, 'determined', 'clasp', 'player', 'Fifty-three feet. Underlined twice.')] : [b(0, 2.8, 'mortified', 'guard', 'up', 'That was one swallow. One!')];
    case '04': return h < .4 ? [b(0, 2.8, 'panicked', 'guard', 'up', 'Hello? Is this the floor or the countryside?'), b(3, 2.6, 'determined', 'fist', 'player', 'If I meet a spider, we are negotiating.')] : [b(0, 2.6, 'concerned', 'clasp', 'up', 'Everything is a cathedral now.')];
    case '05': return [b(0, 3, 'mortified', 'cheeks', 'floor', 'It stopped. It stopped because there is no more of it to do.')];
    case '06': return [b(0, 3, 'panicked', 'guard', 'up', 'That’s as small as it goes. Please let that be as small as it goes.')];
    case '12': return [b(0, 2.8, c.first ? 'pleased' : 'curious', 'balance', 'hands', c.first ? 'I could reach the beam without the ladder. I am going to.' : 'I could hug the whole shop.')];
    case '13': return [b(0, 2.8, 'embarrassed', 'cheeks', 'floor', c.first ? 'Do I sound cleverer? I feel mostly wobblier.' : 'Big ideas. Bigger hat size.')];
    case '14': return [b(0, 2.8, 'pleased', 'fist', 'player', c.first ? 'Oh. Oh, look at that. Somebody hand me a barrel.' : 'I should carry something. Anything.')];
    case '15': { const who = (['armL', 'armR', 'legL', 'legR'] as const).reduce((a, x) => (Math.abs(s[x] - 1) > Math.abs(s[a] - 1) ? x : a), 'armL' as 'armL' | 'armR' | 'legL' | 'legR'); return [b(0, 2.8, 'confused', who.startsWith('arm') ? 'inspectHands' : 'balance', who.startsWith('arm') ? 'hands' : 'floor', `The ${who.endsWith('L') ? 'left' : 'right'} ${who.startsWith('arm') ? 'arm' : 'leg'}. Just the ${who.endsWith('L') ? 'left' : 'right'} ${who.startsWith('arm') ? 'arm' : 'leg'}. Why?`)]; }
    case '16': return [b(0, 3, 'mortified', 'cheeks', 'player', c.first ? 'Nobody draw me like this.' : 'A different committee, same portrait.')];
    case '17': return [b(0, 2.8, 'pleased', 'balance', 'hands', c.first ? 'I can’t stop flapping. It’s wonderful. It’s terrible.' : 'Wheee. I mean: noted.')];
    case '52': return [b(0, 3, 'pleased', 'clasp', 'player', c.first ? 'I feel like a very good sofa.' : 'Cozier still.')];
    case '53': return [b(0, 3, 'pleased', 'clasp', 'player', s.heft < -.05 ? 'Slender, and there it stops. How considerate.' : 'Back to my own measurements.')];
    case '54': return [b(0, 3, 'pleased', 'think', 'player', c.first ? 'An hourglass. Literally on time, for once.' : 'Still an hourglass.')];
    case '55': return [b(0, 3, 'pleased', 'think', 'player', c.first ? 'Half an hourglass. Noted, with better posture.' : 'Upper half, accounted for.')];
    case '56': return [b(0, 3, 'pleased', 'think', 'player', c.first ? 'The other half of the hourglass. Doorways, beware.' : 'Lower half, accounted for.')];
    case '57': return [b(0, 3.2, s.fur > .6 ? 'mortified' : 'confused', 'inspectHands', s.fur > .6 ? 'player' : 'hands', s.fur > .9 ? 'I am a rug. A warm, well-spoken rug.' : 'Hairy arms. Hairy legs. Noted, with a comb.')];
    case '51': return [b(0, 3.2, 'mortified', 'balance', 'player', c.first ? 'I am a parade. I am the whole parade.' : 'And a wave to the left. And a wave to the right.')];
    case '19': return s.buoyancy > .4 ? [b(0, 3, 'mortified', 'holdSkirt', 'floor', 'I am a balloon. An actual balloon!')] : [b(0, 2.8, 'mortified', 'holdSkirt', 'self', c.first ? 'I’m a dumpling. A professional dumpling.' : 'Round again. Nobody poke me.')];
    case '21': return [b(0, 2.8, 'concerned', 'balance', 'floor', c.first ? 'I don’t look any different. The floorboards disagree.' : 'Nobody ask me to jump.')];
    case '22': return [b(0, 3, s.stone > .9 ? 'panicked' : 'concerned', undefined, 'side', s.stone > .9 ? 'Fully marble. Someone will put me in a garden.' : 'It stopped at... there. Right. Nobody chip me.')];
    case '23': return [b(0, 2.8, 'embarrassed', 'balance', 'hands', c.first ? 'If anyone brings a spoon, I will scream.' : 'Lime. It’s always lime.')];
    case '24': return [b(0, 2.8, 'pleased', 'inspectHands', 'hands', c.first ? 'All right, that is beautiful. Terrifying, but beautiful.' : 'I’m throwing rainbows on the wall again.')];
    case '25': return [b(0, 3, 'confused', 'balance', 'side', c.first ? 'I turned sideways and lost myself.' : 'Thin as gossip.')];
    case '26': return [b(0, 2.8, 'embarrassed', 'balance', 'floor', c.first ? 'It keeps—going—does it—stop?' : 'Boing. Boing. Science.')];
    case '30': return s.fade > .7 ? [b(0, 3, 'suspicious', 'balance', 'player', 'I’m over here. No. Here. Follow the voice.')] : [b(0, 2.8, 'curious', 'inspectHands', 'hands', 'Half here. Which half, I couldn’t say.')];
    case '31': return [b(0, 2.8, 'pleased', 'clasp', 'player', c.first ? 'I hate how much I like it.' : 'Brooding. Successfully.')];
    case '32': return [b(0, 2.8, 'embarrassed', 'clasp', 'floor', c.first ? 'Bare feet. In a shop. With broken glass in it.' : 'It is quite nice to feel the floor.')];
    case '34': return [b(0, 2.8, 'pleased', 'balance', 'floor', c.first ? 'I’m flying! It’s only four inches, but I’m flying!' : 'And we’re up.')];
    case '35': return [b(0, 3, 'suspicious', 'think', 'side', 'One of us should be taking notes. ...Not it.')];
    case '36': return s.gravity > .4 ? [b(0, 3, 'mortified', 'holdSkirt', 'floor', c.first ? 'I’m on the ceiling. I’m standing on the ceiling!' : 'There’s dust up here. So much dust.')] : [b(0, 2.8, 'concerned', 'balance', 'up', 'The ceiling is sort of... calling me.')];
    case '37': return [b(0, 1.6, 'surprised', 'fist', 'player', 'Done\u200btesting\u200bnext\u200bbottle\u200bplease!')];
    case '38': return [b(0, 4, 'confused', 'think', 'side', 'I’ll have a reaction... any... minute...')];
    case '39': return [b(0, 2.8, 'embarrassed', 'guard', 'up', c.first ? 'I am the same height. The shop is a dollhouse.' : 'Cozy. Aggressively cozy.')];
    case '40': return [b(0, 2.8, 'surprised', 'clasp', 'up', c.first ? 'Hello! ...It echoes. It never echoed.' : 'I’ll need a map to the door.')];
  }
  const w = BREWS.find((q) => q.id === id); if (w) return [b(0, 3.4, c.first ? 'surprised' : 'curious', 'balance', 'player', w.done)];
  return [];
}

/** What she says when a piece of clothing starts to go, and when it is gone. */
export const GARMENT_LINES: Record<GarmentId, { split: string; broken: string[]; toes?: string }> = {
  capelet: { split: 'The clasp! Hold, clasp. Hold.', broken: ['There goes the cape.', 'That was my good cape!'] },
  belt: { split: 'My belt is making a noise.', broken: ['Who just shot a buckle at the wall? Me. It was me.', 'That was the last notch. That was all of them.'] },
  bootL: { split: 'My boots are pinching. My boots are losing.', broken: ['I can feel the floorboards. I liked those boots.'] }, bootR: { split: 'My boots are pinching. My boots are losing.', broken: ['I can feel the floorboards. I liked those boots.'] },
  skirt: { split: 'Was that a seam? Please don’t be a seam.', broken: ['Don’t look! ...Fine. They’re shorts. Everyone has shorts.','That skirt had pockets!'] },
  hat: { split: 'Not the hat. Anything but the hat.', broken: ['My hat! That was my grandmother’s hat!'] },
  turtleneck: { split: 'My sleeves are giving up.', broken: ['I knitted that myself! Thank goodness for grandmother’s enchantments.'] },
  tights: { toes: 'My toes are through. Both stockings. Already?', split: 'That’s a ladder. That’s several ladders.', broken: ['And there go the stockings.'] },
};

export const TROUSER_LINES = { split: 'Those were my mushroom trousers!', broken: ['Trousers: gone. Shorts: heroic.'] };
/** Said on changing clothes. */
export const OUTFIT_LINES: Record<OutfitId, string> = {
  witch: 'Back to basics. Basics have pockets.', stargazer: 'I counted the stars once. Two hundred and six.', hedge: 'I smell faintly of moss now. On purpose.',
  field: 'Trousers! Ready for mushrooms and minor explosions.', midwinter: 'Snug. Extremely snug. Is it hot in here?',
};

export const LINES = {
  noFit: ['Nothing in the wardrobe is going to go over this.', 'I need to be my own size to change.'],
  opening: ['One sip. Then I’ll write it down.', 'Grandmother labeled nothing. Not one bottle.', 'Shop’s closed, notebook’s open. Which one first?'],
  returning: ['Where were we? Ah. Poor decisions.', 'Notebook’s open. Let’s fill another page.'],
  selectUnknown: ['No label. Naturally.', 'Smells like... no, no idea.', 'What do you do, I wonder?', 'This one looks harmless. They all look harmless.'],
  selectKnown: ['I know this one.', 'This again? For science.'],
  noTarget: ['Nothing. Maybe it needs something to work on?', 'Flat as dishwater. It must want company.'],
  combo: ['Those two know each other!', 'Together they do THAT?'],
  brewing: ['Stand back. Further. That’s not back.', 'Grandmother’s first rule: never lean over it.', 'It’s supposed to do that. I think it’s supposed to do that.', 'In they go. No refunds.'],
  brewed: ['Well, that’s not either of the things I put in.', 'It changed color. Twice. While I was looking at it.', 'I have made... something.'],
  rebrewed: ['That again! So there’s more than one way to make it.'],
  cured: ['Oh! Everything. Even the stitching!'],
  tornRelief: ['Back to me. My wardrobe, less so.', 'Five foot four, and in need of a needle.'],
  mended: ['Good as new. Better than my stitching.', 'There. Decent again.'],
  tooBigToMend: ['It would only split again. I need to be smaller first.'],
  shelf: ['There was another cupboard back there? Grandmother!'],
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
export const cappedNote = (ch: Channel) => `Tessa has reached the limit for ${({ scale: 'overall size', hands: 'hand size', feet: 'foot size', legs: 'leg length', arms: 'arm length', head: 'head size', hair: 'hair length', armL: 'her left arm', armR: 'her right arm', legL: 'her left leg', legR: 'her right leg', tempo: 'pace', room: 'the size of the shop', buoyancy: 'lightness', glow: 'glow', muscle: 'muscle', inflate: 'roundness', plump: 'puffiness', heft: 'weight gain and loss', glassTop: 'the upper glass', glassLow: 'the lower glass', fur: 'fur', rubber: 'stretchiness', spring: 'bounciness', cat: 'ears and tail', wings: 'wing size', flat: 'flatness' } as Partial<Record<Channel, string>>)[ch] ?? ch}. Stronger doses are still counted, but nothing more will change.`;
