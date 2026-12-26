/**
 * The round shape that inflation swells her into, shared by the shader, the skeleton and her measured height.
 * Lengths are in metres at her own size. The top of the ball always stays at the base of her neck.
 */
export const NECK_Y = 1.365;
export interface Ball { /** 0 her own figure .. 1 a ball */ blend: number; /** Half width and half height */ wide: number; tall: number; /** Height of its middle */ middle: number; /** How far her body has to rise so the ball clears the floor */ raise: number }
/** How big her feet look. The first bottles do what they say; past four times their size each bottle adds less, so her legs can always reach the ground. */
export const footSize = (feet: number) => (feet > 4 ? 4 * Math.pow(feet / 4, .28) : feet);
/** The same for hands, which have more room to grow. */
export const handSize = (hands: number) => (hands > 4 ? 4 * Math.pow(hands / 4, .6) : hands);
/** Muscle that goes on growing, but more slowly after the first bottle. */
export const brawn = (muscle: number) => (muscle > 1 ? Math.pow(muscle, .62) : muscle);
/** Past five bottles of balloon her head grows a little with the ball, so her face can still be read on top of it. */
export const headOn = (inflate: number) => Math.pow(Math.max(1, inflate / 5), .42);
export function ballOf(inflate: number): Ball {
  const f = Math.min(1, inflate), t = Math.min(1, f / .5), blend = t * t * (3 - 2 * t), more = Math.pow(Math.max(1, inflate), .6);
  const wide = (.17 + .43 * f) * more, tall = (.30 + .25 * f) * more, middle = NECK_Y - tall * .985;
  return { blend, wide, tall, middle, raise: blend * Math.max(0, .17 - (middle - tall)) };
}
