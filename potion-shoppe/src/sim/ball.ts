/**
 * The round shape that inflation swells her into, shared by the shader, the skeleton and her measured height.
 * Lengths are in metres at her own size. The top of the ball always stays at the base of her neck.
 */
export const NECK_Y = 1.365;
export interface Ball { /** 0 her own figure .. 1 a ball */ blend: number; /** Half width and half height */ wide: number; tall: number; /** Height of its middle */ middle: number; /** How far her body has to rise so the ball clears the floor */ raise: number }
/** Feet spread much more than they rise, so she always stands on top of them. Returns how many times higher her ankles are. */
export const footRise = (feet: number) => (feet > 1 ? Math.pow(footSpread(feet), .8) : feet);
/** How far they spread. The first bottles do what they say; the shop floor is only so big, so later ones add less each. */
export const footSpread = (feet: number) => (feet > 4 ? 4 * Math.pow(feet / 4, .6) : feet);
/** Muscle that goes on growing, but more slowly after the first bottle. */
export const brawn = (muscle: number) => (muscle > 1 ? Math.pow(muscle, .62) : muscle);
export function ballOf(inflate: number): Ball {
  const f = Math.min(1, inflate), t = Math.min(1, f / .5), blend = t * t * (3 - 2 * t), more = Math.pow(Math.max(1, inflate), .6);
  const wide = (.17 + .43 * f) * more, tall = (.30 + .25 * f) * more, middle = NECK_Y - tall * .985;
  return { blend, wide, tall, middle, raise: blend * Math.max(0, .17 - (middle - tall)) };
}
