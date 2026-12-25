import { describe, expect, it } from 'vitest';
import { CATALOG, OPENING_ROSTER, byId } from '../src/sim/catalog';
import { BASE_HEIGHT, DRINK_LENGTH, LIMITS, SWALLOW_AT, Simulation, doseMultiplier, formatHeight, type SimEvent } from '../src/sim/simulation';
import { GREEN_SLOT, SAVE_KEY, SaveFile, newSave, parseSave } from '../src/sim/save';

const take = (s: Simulation, id: string, dose: number, wait = 20) => { expect(s.drink(id, dose)).toBe(true); s.advance(DRINK_LENGTH + .1); s.advance(wait); };
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const baseline = (s: Simulation) => {
  const { capped, ...x } = s.shape(); expect(capped).toEqual([]);
  expect(x).toEqual({ scale: 1, hands: 1, feet: 1, legs: 1, hair: 1, buoyancy: 0, glow: 0, cat: 0, hairColor: null, eyeColor: null, colorMix: 0 });
};
const types = (e: SimEvent[]) => e.map((x) => x.type);

describe('catalog', () => {
  it('keeps all 50 stable IDs and only shelves working potions', () => {
    expect(CATALOG.map((p) => p.id)).toEqual(Array.from({ length: 50 }, (_, i) => String(i + 1).padStart(2, '0')));
    expect(OPENING_ROSTER).toHaveLength(12);
    for (const id of OPENING_ROSTER) { expect(byId[id].effect).not.toBeNull(); for (const k of ['taste', 'duration', 'recommended', 'notes'] as const) expect(byId[id][k]).toBeTruthy(); }
  });
  it('refuses potions that are not built', () => { expect(new Simulation().drink('03', 1)).toBe(false); });
});

describe('dosage and stacking', () => {
  it('matches the specified heights', () => {
    const s = new Simulation(); take(s, '01', .25); expect(formatHeight(s.height())).toBe('6′ 8″');
    s.neutralize(); take(s, '01', 1); expect(formatHeight(s.height())).toBe('10′ 8″');
    take(s, '01', 1); expect(formatHeight(s.height())).toBe('21′ 4″');
  });
  it('a full Pixie’s Tonic reverses a full Giant’s Draught, as do equal partial doses', () => {
    for (const d of [.1, .25, .5, 1]) { const s = new Simulation(); take(s, '01', d); take(s, '02', d); expect(s.height()).toBeCloseTo(BASE_HEIGHT, 6); }
  });
  it('shrinking curves stay positive at any dose', () => { for (const d of [.1, 1, 2, 50]) expect(doseMultiplier(.5, d)).toBeGreaterThan(0); });
  it('hands stack with overall scale without touching each other', () => {
    const s = new Simulation(); take(s, '09', 1); expect(s.shape().hands).toBeCloseTo(2.5); expect(s.height()).toBeCloseTo(BASE_HEIGHT);
    take(s, '01', 1); expect(s.shape().hands).toBeCloseTo(2.5); expect(s.shape().scale).toBeCloseTo(2); expect(s.shape().feet).toBe(1);
  });
  it('is independent of frame rate', () => {
    const run = (dt: number) => { const s = new Simulation(7); s.drink('07', 1); for (let t = 0; t < 6 - 1e-9; t += dt) s.advance(dt); return s.shape().scale; };
    expect(run(1 / 60)).toBeCloseTo(run(.5), 2);
  });
  it('saturates at limits, stays finite and reports it', () => {
    const s = new Simulation(); for (let i = 0; i < 12; i++) take(s, '01', 1, 4);
    expect(s.shape().scale).toBe(LIMITS.scale[1]); expect(s.effects).toHaveLength(12); expect(types(s.drainEvents())).toContain('capped');
    s.neutralize(); for (let i = 0; i < 12; i++) take(s, '02', 1, 4);
    expect(s.shape().scale).toBe(LIMITS.scale[0]); expect(s.height()).toBeGreaterThan(0);
  });
  it('growth spurt arrives in five uneven bursts with real pauses', () => {
    const s = new Simulation(3); s.drink('07', 1); s.advance(SWALLOW_AT + .05); const seen: number[] = []; let still = 0, last = 1;
    for (let i = 0; i < 1000; i++) { s.advance(1 / 60); const v = s.shape().scale; if (Math.abs(v - last) < 1e-9) still++; last = v; seen.push(v); }
    expect(last).toBeCloseTo(2.2); expect(still).toBeGreaterThan(150); expect(types(s.drainEvents()).filter((t) => t === 'burst')).toHaveLength(5);
  });
});

describe('neutralizer', () => {
  it('restores baseline from every opening potion, twice', () => {
    for (const id of OPENING_ROSTER) { const s = new Simulation(5); take(s, id, 1, 2); s.neutralize(); baseline(s); s.neutralize(); baseline(s); s.advance(60); baseline(s); }
  });
  it('cancels a drink before the swallow, so nothing is consumed', () => {
    const s = new Simulation(); s.drink('01', 1); s.advance(SWALLOW_AT - .2); s.neutralize(); s.advance(30); baseline(s);
    expect(types(s.drainEvents())).not.toContain('swallow');
  });
  it('cancels a delayed dose before onset and nothing fires past 15 seconds', () => {
    const s = new Simulation(); take(s, '46', 1, 0); s.drink('01', 1); s.advance(8); baseline(s); expect(s.pending).toHaveLength(1);
    s.neutralize(); s.drainEvents(); s.advance(40); baseline(s); expect(s.drainEvents()).toEqual([]);
  });
  it('disarms Slow Burn', () => { const s = new Simulation(); take(s, '46', 1, 0); s.neutralize(); s.drink('01', 1); s.advance(8); expect(s.shape().scale).toBeCloseTo(2); });
  it('stops continuous growth for good', () => { const s = new Simulation(); take(s, '27', 1, 5); expect(s.shape().hair).toBeGreaterThan(1.2); s.neutralize(); s.advance(60); baseline(s); });
});

describe('Slow Burn', () => {
  it('delays exactly one potion by 15 seconds at a full dose', () => {
    const s = new Simulation(); take(s, '46', 1, 0); s.drink('01', 1); s.advance(SWALLOW_AT + 14.8); expect(s.shape().scale).toBe(1);
    s.advance(4.5); expect(s.shape().scale).toBeCloseTo(2); take(s, '01', 1, 4); expect(s.shape().scale).toBeCloseTo(4);
  });
  it('is identified by the delay, not by drinking it', () => {
    const s = new Simulation(); take(s, '46', 1, 30); expect(s.drainEvents().some((e) => e.type === 'observed')).toBe(false);
    s.drink('01', 1); s.advance(6); expect(s.drainEvents().filter((e) => e.type === 'observed')).toMatchObject([{ potion: '46' }]);
  });
});

describe('room contact', () => {
  it('one full growth fits under the beams; two breach the roof; the room can only be rebuilt once she fits', () => {
    const s = new Simulation(); take(s, '01', 1); expect(s.damage).toEqual({ beam: false, ceiling: false, roof: false });
    take(s, '01', 1); expect(s.damage).toEqual({ beam: true, ceiling: true, roof: true }); expect(s.restoreRoom()).toBe(false);
    s.neutralize(); expect(s.damage.roof).toBe(true); expect(s.restoreRoom()).toBe(true); expect(s.damage.roof).toBe(false);
  });
  it('floating never pushes her through an intact ceiling', () => { const s = new Simulation(); for (let i = 0; i < 6; i++) take(s, '20', 1, 5); expect(s.damage.ceiling).toBe(false); expect(s.lift()).toBeGreaterThan(.3); });
});

describe('saves', () => {
  it('assigns the green flask to Giant’s Draught and shuffles the rest', () => {
    const a = newSave(1), b = newSave(2); expect(a.assignments[GREEN_SLOT]).toBe('01'); expect(b.assignments[GREEN_SLOT]).toBe('01');
    expect([...a.assignments].sort()).toEqual([...OPENING_ROSTER].sort()); expect(a.assignments).not.toEqual(b.assignments);
  });
  it('persists discoveries and assignments, and separates drinking from identifying', () => {
    const st = memory(), f = new SaveFile(st, 9); f.recordSwallow('01'); expect(f.isKnown('01')).toBe(false); expect(f.discover('01', .25)).toBe(true); expect(f.discover('01', 1)).toBe(false);
    const g = new SaveFile(st); expect(g.isKnown('01')).toBe(true); expect(g.data.assignments).toEqual(f.data.assignments); expect(g.data.consumed['01']).toBe(1); expect(g.data.discoveries['01'].firstDose).toBe(.25);
  });
  it('survives corrupt or unavailable storage', () => {
    expect(parseSave('{nope')).toBeNull(); expect(parseSave('{"version":99}')).toBeNull();
    const st = memory(); st.setItem(SAVE_KEY, 'garbage'); expect(new SaveFile(st).data.assignments).toHaveLength(12);
    const broken = new SaveFile({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } }); expect(broken.persistent).toBe(false);
  });
});
