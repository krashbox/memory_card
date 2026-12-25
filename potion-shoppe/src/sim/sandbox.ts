import { MULTIPLIED, type Channel, type Multiplied } from './catalog';

/** The sandbox: a dial for everything a potion can change. Opens at fifty discoveries, or from the menu. */
export const SANDBOX_AT = 50;
export interface Dial { channel: Channel; name: string; min: number; max: number; /** How to show the value. */ show?: 'times' | 'percent' }
export interface DialGroup { name: string; dials: Dial[] }
const x = (channel: Channel, name: string, min: number, max: number): Dial => ({ channel, name, min, max, show: 'times' }), q = (channel: Channel, name: string, max = 1, min = 0): Dial => ({ channel, name, min, max, show: 'percent' });
export const DIALS: DialGroup[] = [
  { name: 'Size', dials: [x('scale', 'Overall size', .02, 60), x('room', 'Size of the shop', .3, 6), x('tempo', 'Speed', .3, 4)] },
  { name: 'Parts', dials: [x('head', 'Head', .5, 6), x('hands', 'Hands', .4, 10), x('feet', 'Feet', .4, 10), x('arms', 'Arm length', .4, 6), x('legs', 'Leg length', .4, 6)] },
  { name: 'Sides', dials: [x('armL', 'Her left arm', .4, 5), x('armR', 'Her right arm', .4, 5), x('legL', 'Her left leg', .4, 4), x('legR', 'Her right leg', .4, 4)] },
  { name: 'Body', dials: [q('heft', 'Weight', 5, -1), q('muscle', 'Muscle', 5), q('inflate', 'Balloon', 5), q('plump', 'Parade balloon', 4), q('glassTop', 'Hourglass, upper'), q('glassLow', 'Hourglass, lower')] },
  { name: 'Hair', dials: [x('hair', 'Hair length', 1, 25), q('fur', 'Fur', 4)] },
  { name: 'Material', dials: [q('stone', 'Stone'), q('crystal', 'Glass'), q('gel', 'Jelly'), q('rubber', 'Rubber', 3), q('spring', 'Spring', 3), q('flat', 'Paper', 2), q('fade', 'Invisible')] },
  { name: 'Magic', dials: [q('buoyancy', 'Floating', 5, -2), q('gravity', 'Upside down'), q('glow', 'Glow', 4), q('wings', 'Wings', 5), q('cat', 'Cat', 4), q('double', 'Second Tessa')] },
];
export const isTimes = (c: Channel): c is Multiplied => (MULTIPLIED as readonly string[]).includes(c);
export const restOf = (c: Channel) => (isTimes(c) ? 1 : 0);
/** Dial position 0..1 for a value and back. Her ordinary self sits at the start, or in the middle where a dial goes both ways. */
export function toDial(d: Dial, v: number): number {
  const rest = restOf(d.channel), f = isTimes(d.channel) ? Math.log : (n: number) => n; v = Math.min(d.max, Math.max(d.min, v)); if (d.min >= rest) return (f(v) - f(rest)) / (f(d.max) - f(rest));
  return v >= rest ? .5 + .5 * (f(v) - f(rest)) / (f(d.max) - f(rest)) : .5 - .5 * (f(rest) - f(v)) / (f(rest) - f(d.min));
}
export function fromDial(d: Dial, u: number): number {
  const rest = restOf(d.channel), times = isTimes(d.channel), mix = (a: number, b: number, k: number) => (times ? a * Math.pow(b / a, k) : a + (b - a) * k); u = Math.min(1, Math.max(0, u)); if (d.min >= rest) return mix(rest, d.max, u);
  if (Math.abs(u - .5) < .012) return rest; return u > .5 ? mix(rest, d.max, (u - .5) * 2) : mix(rest, d.min, (.5 - u) * 2);
}
export type Tuning = Partial<Record<Channel, number>>;
export interface Look { name: string; values: Tuning }
/** A random mixture: a few dials, mostly gentle, now and then not. */
export function surprise(random: () => number = Math.random): Tuning {
  const all = DIALS.flatMap((g) => g.dials).filter((d) => !['tempo', 'double', 'gravity', 'fade'].includes(d.channel)), out: Tuning = {}, n = 3 + Math.floor(random() * 4);
  for (let i = 0; i < n; i++) { const d = all[Math.floor(random() * all.length)], two = d.min < restOf(d.channel), far = .15 + .6 * Math.pow(random(), 1.6); out[d.channel] = fromDial(d, two ? .5 + (random() < .72 ? 1 : -1) * far * .5 : far); }
  return out;
}
/** Everything about a shape that differs from her ordinary self. */
export function capture(shape: Record<Channel, number>): Tuning { const out: Tuning = {}; for (const d of DIALS.flatMap((g) => g.dials)) { const v = shape[d.channel]; if (Math.abs(v - restOf(d.channel)) > 1e-3) out[d.channel] = +v.toPrecision(5); } return out; }
