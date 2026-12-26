import { describe, expect, it } from 'vitest';
import { onOnset, onSettled, truthful, type Context } from '../src/character/reactions';
import { Simulation } from '../src/sim/simulation';

/** What she says has to be true of what the player can see. */
describe('What Tessa says', () => {
  const ctx = (height: number, more: Partial<Context> = {}): Context => ({ first: true, shape: new Simulation().shape(), height, dose: .25, pick: (a) => a[0], ...more });
  const said = (b: { line?: string }[]) => b.map((x) => x.line ?? '').join(' ');
  const bare = { on: () => false, open: false }, dressed = { on: () => true, open: false };
  it('never calls herself short while she is still a giant, or tall while she is still tiny', () => {
    expect(said(onSettled('02', { ...ctx(3), shape: { ...ctx(3).shape, scale: 1.85 } }))).toMatch(/still much too big/);
    expect(said(onSettled('01', ctx(.8)))).toMatch(/still looks so big/); expect(said(onSettled('01', ctx(2)))).toMatch(/shelf used to be higher/);
  });
  it('does not mention clothes she has lost', () => {
    for (const id of ['01', '10', '14', '19', '52', '53', '54', '55', '56']) for (const first of [true, false]) for (const dose of [.25, 1]) {
      const c = ctx(1.7, { first, dose }), all = said(truthful([...onOnset(id, c), ...onSettled(id, c)], bare)); expect(all, id).not.toMatch(/sleeve|sweater|skirt|boots|belt|clothes/i);
    }
    expect(said(truthful(onOnset('10', ctx(1.7)), dressed))).toMatch(/tight in here/);
  });
  it('talks about a top, not a sweater, in the field kit, and not about beams once the roof is off', () => {
    expect(said(truthful(onSettled('55', ctx(1.7)), { ...dressed, outfit: 'field' }))).not.toMatch(/sweater/);
    expect(said(truthful(onSettled('01', ctx(4)), { ...dressed, open: true }))).not.toMatch(/beam/);
  });
});
