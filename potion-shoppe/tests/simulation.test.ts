import { DIALS, capture, fromDial, restOf, surprise, toDial } from '../src/sim/sandbox';
import { Quality, STEPS } from '../src/world/quality';
import { BREWS, FINISHES, brewOf, touches } from '../src/sim/brews';
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, type Moment } from '../src/sim/achievements';
import { ADDED, CATALOG, MULTIPLIED, OPENING_ROSTER, WAVES } from '../src/sim/catalog';
import { GARMENTS, STRAIN } from '../src/sim/garments';
import { BASE_HEIGHT, DRINK_LENGTH, LIMITS, SWALLOW_AT, Simulation, doseMultiplier, formatHeight, type SimEvent } from '../src/sim/simulation';
import { GREEN_SLOT, SAVE_KEY, SaveFile, newSave, parseSave } from '../src/sim/save';

const take = (s: Simulation, id: string, dose: number, wait = 20) => { expect(s.drink(id, dose)).toBe(true); s.advance(DRINK_LENGTH + .1); s.advance(wait); };
const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const baseline = (s: Simulation) => {
  const { capped, ...x } = s.shape(); expect(capped).toEqual([]);
  expect(x).toEqual({ ...Object.fromEntries(MULTIPLIED.map((c) => [c, 1])), ...Object.fromEntries(ADDED.map((c) => [c, 0])), hairColor: null, eyeColor: null, colorMix: 0, outfit: null, outfitMix: 0 });
};
const types = (e: SimEvent[]) => e.map((x) => x.type);

describe('catalog', () => {
  it('keeps all 57 stable IDs, each complete and on exactly one shelf', () => {
    const ids = Array.from({ length: 57 }, (_, i) => String(i + 1).padStart(2, '0'));
    expect(CATALOG.map((p) => p.id)).toEqual(ids); expect(new Set(CATALOG.map((p) => p.name)).size).toBe(57);
    for (const p of CATALOG) for (const k of ['summary', 'effect', 'taste', 'duration', 'recommended', 'notes'] as const) expect(p[k], `${p.id} ${k}`).toBeTruthy();
    expect([...OPENING_ROSTER, ...WAVES.flatMap((w) => w.potions)].sort()).toEqual(ids); expect([OPENING_ROSTER.length, ...WAVES.map((w) => w.potions.length)]).toEqual([12, 13, 18, 14]);
  });
  it('every milestone is reachable from the shelves open before it', () => { let open = OPENING_ROSTER.length; for (const w of WAVES) { expect(open).toBeGreaterThanOrEqual(w.at); open += w.potions.length; } });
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
    const s = new Simulation(); for (let i = 0; i < 25; i++) take(s, '01', 1, 4);
    expect(s.shape().scale).toBe(LIMITS.scale[1]); expect(s.effects).toHaveLength(25); expect(types(s.drainEvents())).toContain('capped');
    s.neutralize(); for (let i = 0; i < 15; i++) take(s, '02', 1, 4);
    expect(s.shape().scale).toBe(LIMITS.scale[0]); expect(s.height()).toBeGreaterThan(0);
  });
  it('growth spurt arrives in five uneven bursts with real pauses', () => {
    const s = new Simulation(3); s.drink('07', 1); s.advance(SWALLOW_AT + .05); const seen: number[] = []; let still = 0, last = 1;
    for (let i = 0; i < 1000; i++) { s.advance(1 / 60); const v = s.shape().scale; if (Math.abs(v - last) < 1e-9) still++; last = v; seen.push(v); }
    expect(last).toBeCloseTo(2.2); expect(still).toBeGreaterThan(150); expect(types(s.drainEvents()).filter((t) => t === 'burst')).toHaveLength(5);
  });
});

describe('neutralizer', () => {
  it('restores baseline from every potion, twice', () => {
    for (const id of CATALOG.map((p) => p.id)) { const s = new Simulation(5); take(s, id, 1, 2); s.neutralize(); baseline(s); s.neutralize(); baseline(s); s.advance(60); baseline(s); }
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
  it('floating never pushes her through an intact ceiling', () => { const s = new Simulation(); for (let i = 0; i < 4; i++) take(s, '20', 1, 5); expect(s.damage.ceiling).toBe(false); expect(s.lift()).toBeGreaterThan(.3); });
  it('enough lift takes the roof with her', () => { const s = new Simulation(); take(s, '20', 10, 8); expect(s.damage.roof).toBe(true); expect(s.lift()).toBeGreaterThan(5); });
});

describe('the other potions', () => {
  const drinkOn = (seed: number, id: string, dose = 1) => { const s = new Simulation(seed); take(s, id, dose, 12); return s; };
  it('each one visibly changes her or explains itself', () => {
    const plain = JSON.stringify({ ...new Simulation().shape() });
    for (const p of CATALOG) {
      if (p.effect.kind === 'delayNext' || p.effect.kind === 'modifier') continue;
      for (const d of [.1, 1]) { const s = drinkOn(3, p.id, d); expect(JSON.stringify(s.shape()), p.id).not.toBe(plain); expect(s.drainEvents().some((e) => e.type === 'observed' && e.potion === p.id), p.id).toBe(true); }
    }
  });
  it('any pile of potions stays finite, positive and within limits', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = new Simulation(seed); for (let i = 0; i < 30; i++) take(s, CATALOG[(seed * 7 + i * 13) % 57].id, [.25, 1, 2][i % 3], 3);
      const x = s.shape(); for (const c of [...MULTIPLIED, ...ADDED]) { expect(Number.isFinite(x[c]), c).toBe(true); expect(x[c]).toBeGreaterThanOrEqual(LIMITS[c][0]); expect(x[c]).toBeLessThanOrEqual(LIMITS[c][1]); }
      expect(s.height()).toBeGreaterThan(0); s.neutralize(); baseline(s); s.advance(60); baseline(s);
    }
  });
  it('Titan’s Blood is tenfold and Dewdrop exactly undoes it', () => { const s = drinkOn(1, '03'); expect(s.shape().scale).toBeCloseTo(10); take(s, '04', 1); expect(s.height()).toBeCloseTo(BASE_HEIGHT, 6); });
  it('Grand Parade is a twenty-foot floating balloon that keeps its clothes, bar the fastenings', () => { const s = drinkOn(1, '51'); expect(s.height() / .3048).toBeCloseTo(20, 1); expect(s.lift()).toBeGreaterThan(1); expect(s.damaged()).toEqual(['capelet', 'belt']); s.neutralize(); s.advance(20); expect(s.height()).toBeCloseTo(BASE_HEIGHT, 6); expect(s.lift()).toBe(0); });
  it('Light Supper undoes Second Helping, and stops at slender', () => { const s = drinkOn(1, '52'); expect(s.shape().heft).toBeCloseTo(1); take(s, '53', 1, 6); expect(s.shape().heft).toBeCloseTo(0); for (let i = 0; i < 4; i++) take(s, '53', 1, 6); expect(s.shape().heft).toBe(-1); });
  it('Sands of Time is Upper Glass and Lower Glass together', () => { const a = drinkOn(1, '54').shape(), b = drinkOn(1, '55').shape(), c = drinkOn(1, '56').shape(); expect([a.glassTop, a.glassLow, b.glassTop, b.glassLow, c.glassTop, c.glassLow].map((v) => +v.toFixed(3))).toEqual([1, 1, 1, 0, 0, 1]); });
  it('Pendulum swings both ways and comes back', () => { const s = new Simulation(); take(s, '08', 1, 0); let lo = 9, hi = 0; for (let i = 0; i < 900; i++) { s.advance(1 / 60); const v = s.shape().scale; lo = Math.min(lo, v); hi = Math.max(hi, v); } expect(hi).toBeCloseTo(1.9, 1); expect(lo).toBeCloseTo(1 / 1.9, 1); });
  it('Lopsided Luck touches exactly one limb', () => { for (let i = 1; i < 9; i++) { const x = drinkOn(i, '15').shape(); expect((['armL', 'armR', 'legL', 'legR'] as const).filter((c) => x[c] !== 1)).toHaveLength(1); expect(x.scale).toBe(1); } });
  it('Restoring Balance evens her out at the same height', () => {
    const s = new Simulation(); take(s, '11', 1); take(s, '09', 1); take(s, '14', 1); const h = s.height(); take(s, '18', 1); const x = s.shape();
    expect(s.height()).toBeCloseTo(h, 6); expect([x.legs, x.hands, x.muscle]).toEqual([1, 1, 0]); expect(x.scale).toBeGreaterThan(1.2);
  });
  it('Looking Glass turns effects into their opposites', () => { const s = new Simulation(); take(s, '01', 1); take(s, '20', 1); take(s, '41', 1); expect(s.shape().scale).toBeCloseTo(.5); expect(s.shape().buoyancy).toBeCloseTo(-1); });
  it('Double Dose doubles exactly one potion', () => { const s = new Simulation(); take(s, '44', 1, 0); take(s, '01', .5); expect(s.shape().scale).toBeCloseTo(2); take(s, '01', .5); expect(s.shape().scale).toBeCloseTo(3); });
  it('Echo Essence repeats the last potion three times, then stops', () => { const s = new Simulation(); take(s, '09', .1, 4); const h = s.shape().hands; take(s, '42', 1, 30); expect(s.shape().hands).toBeCloseTo(h ** 4, 6); expect(s.pending).toHaveLength(0); });
  it('Selective Remedy removes only the latest effect', () => { const s = new Simulation(); take(s, '29', 1); take(s, '10', 1); take(s, '49', 1); expect(s.shape().feet).toBe(1); expect(s.shape().glow).toBeCloseTo(1); });
  it('modifiers explain themselves when there is nothing to act on, and stay unidentified', () => {
    for (const id of ['18', '41', '42', '45', '48', '49', '50']) { const s = drinkOn(1, id), e = s.drainEvents(); expect(e.find((x) => x.type === 'noTarget'), id).toMatchObject({ potion: id }); expect(types(e), id).not.toContain('observed'); baseline(s); }
  });
  it('random chains are bounded, reproducible and never pick modifiers', () => {
    const run = () => { const s = new Simulation(11); for (let i = 0; i < 20; i++) take(s, i % 2 ? '47' : '43', 1, 10); return s; };
    const a = run(), b = run(); expect(a.effects.filter((e) => e.via).length).toBeLessThanOrEqual(40); expect(a.effects.map((e) => e.potion)).toEqual(b.effects.map((e) => e.potion));
    expect(a.effects.every((e) => !['modifier', 'delayNext'].includes(CATALOG.find((p) => p.id === e.potion)!.effect.kind))).toBe(true); expect(a.pending).toHaveLength(0);
  });
  it('potions set off by chance do not reveal their own names', () => { const s = new Simulation(4); take(s, '43', 1, 20); expect(s.drainEvents().flatMap((e) => (e.type === 'observed' ? [e.potion] : []))).toEqual(['43']); });
  it('the Neutralizer stops a chain halfway', () => { const s = new Simulation(2); s.drink('47', 1); s.advance(3); s.neutralize(); s.advance(30); baseline(s); });
  it('each secret combination triggers', () => {
    const mix = (...d: [string, number][]) => { const s = new Simulation(3); for (const [id, wait] of d) take(s, id, 1, wait); return s.drainEvents().flatMap((e) => (e.type === 'combo' ? [e.id] : [])); };
    expect(mix(['01', 5], ['48', 3])).toEqual(['growth']); expect(mix(['19', 6], ['20', 6])).toEqual(['balloon']); expect(mix(['02', 6], ['34', 6])).toEqual(['fairy']); expect(mix(['39', 6], ['03', 6])).toEqual(['outgrown']); expect(mix(['46', 0], ['47', 3])).toEqual(['bomb']);
  });
});

describe('garments', () => {
  it('nothing tears at normal size, and the capelet is the first to go', () => {
    const s = new Simulation(); s.advance(5); expect(s.damaged()).toEqual([]); take(s, '05', 1, 60);
    const broke = s.drainEvents().flatMap((e) => (e.type === 'garment' && e.stage === 'broken' ? [e.id] : [])); expect(broke[0]).toBe('capelet'); expect(broke.indexOf('belt')).toBeLessThan(broke.indexOf('turtleneck')); expect(broke.indexOf('bootL')).toBeLessThan(broke.indexOf('tights'));
  });
  it('every piece strains before it splits and splits before it breaks', () => { for (const g of GARMENTS) { expect(STRAIN[g].taut).toBeLessThan(STRAIN[g].split); expect(STRAIN[g].split).toBeLessThan(STRAIN[g].broken); } });
  it('stocking toes go before the boots do, and the feet are out by half again her size', () => {
    const s = new Simulation(); s.drink('01', 1); let toesAt = 0, bootAt = 0; for (let i = 0; i < 1200; i++) { s.advance(1 / 60); if (!toesAt && s.garments.tights.toes!.L > 0) toesAt = s.shape().scale; if (!bootAt && s.garments.bootL.broken) { bootAt = s.shape().scale; expect(s.garments.tights.toes!.L).toBeGreaterThanOrEqual(1); } }
    expect(toesAt).toBeGreaterThan(1); expect(toesAt).toBeLessThan(1.1); expect(bootAt).toBeLessThan(1.4);
  });
  it('each outfit keeps its own damage and only strains the pieces it has', () => {
    const s = new Simulation(); expect(s.wear('field')).toBe('changed'); take(s, '01', 1); expect(s.garments.capelet.broken).toBe(false); expect(s.garments.skirt.tear).toBe(0); expect(s.garments.tights.toes!.L).toBe(0); expect(s.damaged()).toContain('bootL');
    expect(s.wear('hedge')).toBe('tooBig'); expect(s.outfit).toBe('field'); s.neutralize(); expect(s.wear('hedge')).toBe('changed'); expect(s.damaged()).toEqual([]); expect(s.wear('field')).toBe('changed'); expect(s.damaged()).toContain('bootL');
    s.freshen(); expect(s.damaged()).toEqual([]);
  });
  it('only the pieces under strain are hurt, each foot on its own', () => {
    const s = new Simulation(); take(s, '10', 1); expect(s.garments.bootL.broken && s.garments.bootR.broken).toBe(true); expect(s.damaged()).toEqual(['bootL', 'bootR', 'tights']); expect(s.garments.tights.toes!.L).toBeGreaterThanOrEqual(1); expect(s.garments.tights.tear).toBeLessThan(.3);
    expect(s.mend('bootL')).toBe('tooBig'); s.neutralize(); expect(s.mend('bootL')).toBe('mended'); expect(s.damaged()).toEqual(['bootR', 'tights']); expect(s.mend('bootL')).toBe('whole');
  });
  it('the Neutralizer leaves clothing torn; Panacea mends it', () => { const s = new Simulation(); take(s, '01', 1); const d = s.damaged(); expect(d).toContain('capelet'); s.neutralize(); s.advance(60); expect(s.damaged()).toEqual(d); take(s, '50', 1); expect(s.damaged()).toEqual([]); });
  it('shrinking never damages clothes', () => { const s = new Simulation(); take(s, '04', 2); expect(s.damaged()).toEqual([]); });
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
  it('opens new shelves at 10, 20 and 35 discoveries without moving a bottle', () => {
    const f = new SaveFile(memory(), 4), first = [...f.data.assignments], sizes: number[] = [];
    for (let i = 0; i < 50; i++) { f.discover(f.data.assignments[i], 1); f.unlock(); sizes.push(f.data.assignments.length); }
    expect([sizes[8], sizes[9], sizes[18], sizes[19], sizes[33], sizes[34], sizes[49]]).toEqual([12, 25, 25, 43, 43, 57, 57]); expect(f.data.assignments.slice(0, 12)).toEqual(first); expect(new Set(f.data.assignments).size).toBe(57);
    expect(f.doses.at(-1)!.amount).toBe(10); expect(f.nextUnlock).toBeNull();
  });
  it('upgrades a version 1 save, keeping its journal and opening the shelf it has earned', () => {
    const st = memory(), old = newSave(8), order = [...old.assignments]; const discoveries = Object.fromEntries(order.slice(0, 11).map((id, i) => [id, { discoveredOrder: i + 1, firstDose: 1, interactions: [] }]));
    st.setItem(SAVE_KEY, JSON.stringify({ version: 1, seed: 8, assignments: order, discoveries, consumed: { '01': 3 }, settings: { measure: true, calm: false } }));
    const f = new SaveFile(st); expect(f.known).toBe(11); expect(f.data.assignments).toHaveLength(25); expect(f.data.assignments.slice(0, 12)).toEqual(order); expect(f.data.consumed['01']).toBe(3); expect(f.data.settings.measure).toBe(true); expect(f.data.combos).toEqual([]);
  });
  it('survives corrupt or unavailable storage', () => {
    expect(parseSave('{nope')).toBeNull(); expect(parseSave('{"version":99}')).toBeNull();
    const st = memory(); st.setItem(SAVE_KEY, 'garbage'); expect(new SaveFile(st).data.assignments).toHaveLength(12);
    const broken = new SaveFile({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } }); expect(broken.persistent).toBe(false);
  });
});

describe('the cauldron', () => {
  const ids = CATALOG.map((p) => p.id), effect = (id: string) => CATALOG.find((p) => p.id === id)!.effect;
  it('never makes anything that touches what an ingredient touches, whatever the order, and each method differs', () => {
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const made = FINISHES.map((f) => brewOf(ids[i], ids[j], f.id)), used = new Set([...touches(effect(ids[i])), ...touches(effect(ids[j]))]);
      expect(new Set(made.map((b) => b?.id)).size, `${ids[i]}+${ids[j]}`).toBe(3); expect(made.some((b) => !b || touches(b.effect).some((c) => used.has(c)))).toBe(false);
      expect(FINISHES.map((f) => brewOf(ids[j], ids[i], f.id).id)).toEqual(made.map((b) => b.id));
    }
  });
  it('can reach every brew with the opening bottles alone', () => {
    const found = new Set<string>(); for (const a of OPENING_ROSTER) for (const b of OPENING_ROSTER) if (a < b) for (const f of FINISHES) found.add(brewOf(a, b, f.id).id); expect(BREWS.map((b) => b.id).filter((id) => !found.has(id))).toEqual([]);
  });
  it('does something noticeable, stays finite when overdosed, and is undone by the Neutralizer', () => {
    for (const b of BREWS) for (const dose of [.25, 1, 4]) {
      const s = new Simulation(3), rest = JSON.stringify(s.shape()); s.drink(b.id, dose); let turned = 0, changed = false, seen = false;
      for (let i = 0; i < 260; i++) { turned += .05; s.observe(turned, i % 40 > 20); if (i === 90) s.drink('29', .25); s.advance(.1); const q = s.shape(); for (const c of [...MULTIPLIED, ...ADDED]) expect(Number.isFinite(q[c]), `${b.id} ${c}`).toBe(true); changed ||= JSON.stringify(q) !== rest; seen ||= s.drainEvents().some((e) => e.type === 'observed' && e.potion === b.id); }
      expect(changed && seen, `${b.id} at ${dose}`).toBe(true); s.neutralize(); expect(JSON.stringify(s.shape())).toBe(rest);
    }
  });
  it('responds to being walked around, looked away from, and given more to drink', () => {
    const w = new Simulation(1); w.drink('b01', 1); w.advance(3); w.observe(Math.PI * 2, false); w.advance(4); expect(w.shape().scale).toBeCloseTo(1.9, 1); w.observe(-Math.PI * 2, false); w.advance(5); expect(w.shape().scale).toBeCloseTo(1 / 1.9, 1);
    const v = new Simulation(1); v.drink('b02', 1); v.advance(20); expect(v.shape().scale).toBe(1); v.observe(3, true); v.advance(5); expect(v.shape().scale).toBeGreaterThan(2);
    const t = new Simulation(1); t.drink('b20', 1); t.advance(6); expect(t.shape().scale).toBeCloseTo(1, 2); t.drink('29', 1); t.advance(6); expect(t.shape().scale).toBeCloseTo(1.45, 1);
  });
  it('keeps recipes and finds them again after a reload', () => {
    const m = new Map<string, string>(), store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; const f = new SaveFile(store, 7); expect(f.hunches()).toEqual([]);
    const first = f.brew('29', '01', 'shake'); expect(first.fresh).toBe(true); expect(f.brew('01', '29', 'shake').fresh).toBe(false); expect(f.known).toBe(0); expect(f.discover(first.id, 1)).toBe(true); expect(f.discover(first.id, 1)).toBe(false); expect(f.known).toBe(0);
    const g = new SaveFile(store); expect(g.tried('01', '29', 'shake')).toBe(first.id); expect(g.isKnown(first.id)).toBe(true); expect(g.potionAt(60)).toBe(first.id); g.discover('01', 1); expect(g.hunches().length).toBeGreaterThan(0);
  });
});

describe('picture quality', () => {
  const run = (q: Quality, ms: number, seconds: number) => { let n = 0; for (let t = 0; t < seconds * 1000; t += ms) if (q.frame(ms)) n++; return n; };
  it('stays sharp at a normal pace, through single hiccups and after a pause', () => { const q = new Quality(); run(q, 16.7, 60); q.frame(300); q.frame(9000); q.frame(-3); run(q, 16.7, 20); expect(q.scale).toBe(1); });
  it('steps down while that helps, as far as it goes and no further', () => { const q = new Quality(); for (let t = 0; t < 40_000;) { const ms = 30 + 60 * q.scale * q.scale; t += ms; q.frame(ms); } expect(q.scale).toBe(STEPS[STEPS.length - 1]); });
  it('puts the sharpness back when fewer pixels make no difference', () => { const q = new Quality(); let blurred = 0; for (let t = 0; t < 300_000; t += 33.3) { q.frame(33.3); if (q.scale < 1) blurred += 33.3; } expect(q.scale).toBe(1); expect(blurred / 300_000).toBeLessThan(.07); });
  it('recovers, but tries less and less often on a device that cannot keep it up', () => { const q = new Quality(); let changes = 0; for (let t = 0; t < 600_000;) { const ms = q.scale > .7 ? 40 : 16.7; t += ms; if (q.frame(ms)) changes++; } expect(changes).toBeLessThan(18); expect(changes).toBeGreaterThan(2); });
});

describe('the sandbox', () => {
  const dials = DIALS.flatMap((g) => g.dials);
  it('has one dial for everything a potion can change, and each reads back what was set', () => {
    expect([...dials.map((d) => d.channel)].sort()).toEqual([...MULTIPLIED, ...ADDED].sort());
    for (const d of dials) { expect(fromDial(d, toDial(d, restOf(d.channel)))).toBeCloseTo(restOf(d.channel), 6); for (const u of [0, .2, .8, 1]) expect(toDial(d, fromDial(d, u))).toBeCloseTo(u, 5); expect(fromDial(d, 1)).toBeCloseTo(d.max, 5); }
  });
  it('sets values smoothly, over whatever the potions are doing, and the Neutralizer clears them', () => {
    const s = new Simulation(2); take(s, '01', 1, 6); s.tune('scale', 3); s.tune('hands', .5); s.tune('inflate', 2); s.advance(.05); expect(s.shape().scale).toBeLessThan(2.5); s.advance(4); expect(s.shape().scale).toBeCloseTo(3, 2); expect(s.shape().hands).toBeCloseTo(.5, 2); expect(s.shape().inflate).toBeCloseTo(2, 2); expect(s.garments.capelet.broken).toBe(true); s.neutralize(); baseline(s); s.advance(5); baseline(s);
  });
  it('saves a look made with potions and turns back into it', () => {
    const f = new SaveFile(memory(), 3), a = new Simulation(4); take(a, '14', 1, 20); take(a, '02', 1, 20); const v = capture(a.shape()); f.data.looks.push({ name: 'x', values: v }); const b = new Simulation(9); take(b, '19', 1, 10); b.become(v); b.advance(6); const p = a.shape(), q = b.shape(); for (const d of dials) expect(q[d.channel]).toBeCloseTo(p[d.channel], 2); b.become({}); b.advance(8); baseline(b);
  });
  it('never surprises her with anything impossible', () => { let n = 1; const r = () => (n = (n * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 400; i++) { const s = new Simulation(1); s.become(surprise(r)); s.advance(3); for (const v of Object.values(capture(s.shape()))) expect(Number.isFinite(v)).toBe(true); } });
  it('opens at fifty discoveries, or by skipping ahead without identifying anything', () => {
    const f = new SaveFile(memory(), 3); expect(f.sandbox).toBe(false); f.openAll(); expect(f.sandbox).toBe(true); expect(f.known).toBe(0); expect(f.data.assignments).toHaveLength(57); expect(f.doses).toHaveLength(6);
    const g = new SaveFile(memory(), 3); for (const p of CATALOG.slice(0, 50)) { g.discover(p.id, 1); g.unlock(); } expect(g.sandbox).toBe(true);
  });
});

describe('clothes answer every change of shape', () => {
  const after = (id: string, bottles: number) => { const s = new Simulation(4); for (let i = 0; i < bottles; i++) { s.drink(id, 1); s.advance(9); } return s; }, hurt = (s: Simulation) => s.damaged();
  it('two bottles of anything that reshapes her body damage something', () => { for (const id of ['01', '03', '05', '07', '09', '10', '11', '12', '13', '14', '15', '16', '19', '34', '51', '52', '54', '55', '56', '57']) expect(hurt(after(id, 2)).length, id).toBeGreaterThan(0); });
  it('a full balloon bursts everything but the hat, and two bottles of muscle burst knit, skirt and boots', () => {
    const round = after('19', 1).garments; for (const g of ['capelet', 'belt', 'turtleneck', 'skirt', 'tights', 'bootL', 'bootR'] as const) expect(round[g].broken, g).toBe(true); expect(round.hat.tear).toBe(0);
    const once = after('14', 1).garments; expect(once.turtleneck.tear).toBeGreaterThan(.4); expect(once.turtleneck.broken).toBe(false); expect(once.bootL.tear).toBeGreaterThan(0); const twice = after('14', 2).garments; for (const g of ['turtleneck', 'skirt', 'tights', 'bootL'] as const) expect(twice[g].broken, g).toBe(true);
  });
  it('wings wider than the shop push the roof off, smaller ones do not', () => { expect(after('34', 6).damage.roof).toBe(false); const s = after('34', 12); expect(s.damage).toEqual({ beam: true, ceiling: true, roof: true }); expect(s.lift()).toBeGreaterThan(3.5); });
  it('wings tear the back of her knit', () => { const g = after('34', 1).garments; expect(g.turtleneck.tear).toBeGreaterThan(.2); expect(g.turtleneck.broken).toBe(false); });
  it('her feet never rise past her legs, however many bottles', () => { let last = 0; for (let n = 1; n <= 6; n++) { const s = after('10', n), up = s.height() - 1.6256; expect(up).toBeGreaterThan(last); last = up; } expect(last).toBeLessThan(1.6256); });
});

describe('leaving and coming back', () => {
  it('goes on exactly where it stopped, for every potion and brew', () => {
    for (const id of [...CATALOG.map((p) => p.id), 'nothing']) {
      const a = new Simulation(5); a.drink('01', 1); a.advance(6); if (id !== 'nothing') a.drink(id, 1); a.advance(4.3);
      const b = new Simulation(99); expect(b.resume(JSON.stringify(a.snapshot())), id).toBe(true);
      expect(b.shape(), id).toEqual(a.shape()); expect(b.damage).toEqual(a.damage); expect(b.garments).toEqual(a.garments); expect(b.sunk()).toBeCloseTo(a.sunk(), 9); expect(b.touched).toBe(a.touched); if (id === 'nothing' || id === '02') expect(b.touched).toBe(true);
    }
  });
  it('refuses anything broken or unfamiliar and changes nothing', () => {
    const good = new Simulation(5); good.drink('01', 1); good.advance(8); const text = JSON.stringify(good.snapshot()), s = new Simulation(1); s.drink('02', 1); s.advance(6); const was = JSON.stringify(s.snapshot());
    for (const bad of [null, '', '{', '{}', 'null', '[]', text.replace('"v":1', '"v":7'), text.replace('"potion":"01"', '"potion":"zz"'), text.replace(/"time":[\d.]+/, '"time":null'), text.replace('"outfit":"witch"', '"outfit":"none"'), text.replace(/"closet":/, '"cupboard":')]) { expect(s.resume(bad), String(bad).slice(0, 30)).toBe(false); expect(JSON.stringify(s.snapshot())).toBe(was); }
  });
});

describe('positions', () => {
  const run = (s: Simulation, seconds: number, each?: () => void) => { for (let t = 0; t < seconds; t += 1 / 30) { s.advance(1 / 30); each?.(); } };
  it('sits down by herself to stay under the beams, and stands again once she fits', () => {
    const s = new Simulation(2), seen: string[] = []; const look = () => { for (const e of s.drainEvents()) if (e.type === 'posture') seen.push(e.change); };
    s.drink('01', 1); run(s, 14, look); expect(s.ducking).toBe(true); expect(s.posture.sit).toBe(1); expect(s.damage.beam).toBe(false); expect(s.crownHeight()).toBeLessThan(s.height() * .7); expect(seen).toEqual(['sat']);
    s.neutralize(); run(s, 4, look); expect(seen).toEqual(['sat', 'rose']); expect(s.crownHeight()).toBeCloseTo(s.height(), 5); baseline(s);
  });
  it('outgrows the room sitting down if the potion takes her that far, then stands up through the roof', () => {
    const s = new Simulation(2), seen: string[] = []; let seatedWhenItBroke = 0; const look = () => { for (const e of s.drainEvents()) { if (e.type === 'posture') seen.push(e.change); if (e.type === 'damage') { if (e.part === 'beam') seatedWhenItBroke = s.posture.sit; seen.push(e.part); } } };
    s.drink('01', 1); run(s, 14, look); s.drink('01', 1); run(s, 16, look); expect(seatedWhenItBroke).toBe(1); expect(seen).toEqual(['sat', 'beam', 'failed', 'ceiling', 'roof']); expect(s.ducking).toBe(false); expect(s.crownHeight()).toBeCloseTo(s.height(), 5);
  });
  it('does what the player asks, and says why when she cannot', () => {
    const s = new Simulation(2); for (const p of ['sit', 'crossed', 'knees', 'kneel', 'crouch'] as const) { expect(s.pose(p)).toBeNull(); s.advance(2); expect(s.posture[p]).toBe(1); expect(Object.values(s.posture).reduce((a, b) => a + b)).toBe(1); expect(s.height()).toBeCloseTo(1.6256, 4); expect(s.crownHeight()).toBeLessThan(1.35); } s.pose('stand'); s.advance(2); expect(s.crownHeight()).toBeCloseTo(1.6256, 4);
    s.drink('01', 1); run(s, 14); expect(s.ducking).toBe(true); s.pose('stand'); run(s, 3); expect(s.ducking).toBe(false); expect(s.crownHeight()).toBeCloseTo(s.height(), 5); s.neutralize(); s.advance(3); s.become({ inflate: 2 }); s.advance(4); expect(s.pose('sit')).toMatch(/round/);
  });
});

describe('achievements', () => {
  const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  const at = (s: Simulation, more: Partial<Moment> = {}): Moment => { const shape = s.shape(); return { shape, height: s.height(shape), working: s.effects.length, dose: 0, roof: false, sat: false, calmed: false, mended: false, ...more }; };
  it('has a name, a hint and a note for each, and no hint names a potion', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length); expect(new Set(ACHIEVEMENTS.map((a) => a.name)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) { expect(a.hint.length).toBeGreaterThan(9); expect(a.note.length).toBeGreaterThan(9); for (const p of [...CATALOG, ...BREWS]) expect(a.hint.toLowerCase()).not.toContain(p.name.toLowerCase()); }
  });
  it('gives nothing away to a new player, and gives each one once', () => {
    const f = new SaveFile(store(), 5), s = new Simulation(1); expect(f.earn(at(s))).toEqual([]); f.discover('01', .25); expect(f.earn(at(s)).map((a) => a.id)).toEqual(['first']); expect(f.earn(at(s))).toEqual([]);
  });
  it('credits what an older journal already shows, and keeps what was earned', () => {
    const st = store(), f = new SaveFile(st, 5); for (const p of CATALOG.slice(0, 21)) f.discover(p.id, 1); f.combine('balloon'); const old = JSON.parse(st.getItem(SAVE_KEY)!); delete old.feats; delete old.ruined; st.setItem(SAVE_KEY, JSON.stringify(old));
    const g = new SaveFile(st); expect(g.data.feats).toEqual(expect.arrayContaining(['first', 'ten', 'twenty', 'combo-balloon'])); expect(g.data.feats).not.toContain('thirtyfive'); expect(new SaveFile(st).data.feats).toEqual(g.data.feats);
    old.feats = ['first', 'first', 'nonsense']; old.ruined = ['witch', 'pyjamas']; st.setItem(SAVE_KEY, JSON.stringify(old)); const h = new SaveFile(st); expect(h.data.feats!.filter((x) => x === 'first')).toHaveLength(1); expect(h.data.feats).not.toContain('nonsense'); expect(h.data.ruined).toEqual(['witch']);
  });
  it('can be earned by drinking: size, stone, weightlessness, roundness', () => {
    const run = (id: string, dose: number, times = 1) => { const s = new Simulation(3), f = new SaveFile(store(), 5), got = new Set<string>(); for (let k = 0; k < times; k++) { take(s, id, dose, 0); for (let i = 0; i < 40; i++) { s.advance(.5); for (const a of f.earn(at(s))) got.add(a.id); } } return got; };
    expect(run('01', 2, 3)).toContain('trees'); expect(run('02', 1, 4)).toContain('tiny'); expect(run('22', 1)).toContain('statue'); expect(run('20', 1)).toContain('afloat'); expect(run('19', 1, 2)).toContain('round'); expect(run('36', 1)).toContain('ceiling'); expect(run('57', 1, 4)).toContain('fur');
  });
});
