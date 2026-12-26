import { CATALOG, CONCENTRATED_AT, DOSES, OPENING_ROSTER, WAVES, type ComboId, type Dose } from './catalog';
import { outfitById, type OutfitId } from './outfits';
import { BREWS, FINISHES, brewOf, isBrew, type Finish } from './brews';
import { SANDBOX_AT, type Look } from './sandbox';
import { rng } from './simulation';
import { ACHIEVEMENTS, newlyMet, type Achievement, type Moment } from './achievements';

/** Bottles that fit on the two racks at once, in reading order: left rack then right rack, top to bottom. Slot 2 is the green flask. */
export const PER_SHELF = 12, GREEN_SLOT = 2;
/** Brews stand on shelves of their own, after the room left for every bottle. */
export const BREW_SLOT = 60;
export type Recipe = [string, string, Finish];

export interface JournalEntry { discoveredOrder: number; firstDose: number; interactions: string[] }
export interface SaveData {
  version: 2; seed: number;
  /** slot -> potion ID. Grows as new bottles are unlocked; bottles never change places. */
  assignments: string[];
  discoveries: Record<string, JournalEntry>;
  /** potion ID -> swallows, counted even if the effect was canceled before anyone could identify it */
  consumed: Record<string, number>;
  /** Brews she has made, in order, with every recipe found for each. `tasted` is the first dose, once she knows what it does. */
  brews: { id: string; recipes: Recipe[]; tasted?: number }[];
  /** Shapes kept from the sandbox. */
  looks: Look[];
  /** The player chose to open everything without earning it. */
  open?: boolean;
  /** Secret combinations, in the order they were found. */
  combos: ComboId[];
  /** Achievements, in the order they were earned. */
  feats?: string[];
  /** Outfits that have come apart completely at least once. */
  ruined?: OutfitId[];
  settings: { measure: boolean; calm: boolean; sound: boolean; /** Tessa's recorded voice. */ speak: boolean; outfit: OutfitId };
}
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }
export const SAVE_KEY = 'potion-shoppe/save', SCENE_KEY = 'potion-shoppe/scene';

function shuffle(a: string[], seed: number) { a = [...a]; const r = rng(seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function newSave(seed = Math.floor(Math.random() * 2 ** 31)): SaveData {
  const rest = shuffle(OPENING_ROSTER.filter((p) => p !== '01'), seed);
  rest.splice(GREEN_SLOT, 0, '01');
  return { version: 2, seed, assignments: rest, discoveries: {}, consumed: {}, brews: [], looks: [], combos: [], feats: [], ruined: [], settings: { measure: false, calm: false, sound: true, speak: true, outfit: 'witch' } };
}

export function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Omit<SaveData, 'version'> & { version: number };
    const known = new Set(CATALOG.map((p) => p.id));
    // Version 1 had the opening twelve only; everything in it is still valid.
    const ok = (s.version === 1 || s.version === 2) && Array.isArray(s.assignments) && new Set(s.assignments).size === s.assignments.length && s.assignments.every((p) => known.has(p))
      && OPENING_ROSTER.every((p) => s.assignments.includes(p)) && !!s.discoveries && !!s.consumed;
    if (ok && s.settings && !outfitById[s.settings.outfit]) s.settings.outfit = 'witch';
    return ok ? { ...s, version: 2, combos: Array.isArray(s.combos) ? s.combos : [], feats: Array.isArray(s.feats) ? [...new Set(s.feats)].filter((x) => ACHIEVEMENTS.some((a) => a.id === x)) : [], ruined: Array.isArray(s.ruined) ? [...new Set(s.ruined)].filter((o) => !!outfitById[o]) : [], looks: Array.isArray(s.looks) ? s.looks.filter((l) => l && typeof l.name === 'string' && l.values && Object.values(l.values).every((n) => Number.isFinite(n))) : [], brews: Array.isArray(s.brews) ? s.brews.filter((b) => BREWS.some((q) => q.id === b?.id) && Array.isArray(b.recipes)) : [], settings: { ...newSave(0).settings, ...s.settings } } : null;
  } catch { return null; }
}

/** Local persistence. `persistent` is false when the browser refuses storage, so the UI can say so. */
export class SaveFile {
  data: SaveData; persistent = true;
  constructor(private store: Store | null, seed?: number) {
    let loaded: SaveData | null = null;
    try { loaded = parseSave(store?.getItem(SAVE_KEY) ?? null); } catch { this.persistent = false; }
    if (!store) this.persistent = false;
    this.data = loaded ?? newSave(seed); this.unlock(); this.earn(null); this.write();      // an older journal gets credit for what it already shows
  }
  write() { try { this.store?.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch { this.persistent = false; } }
  recordSwallow(potion: string) { this.data.consumed[potion] = (this.data.consumed[potion] ?? 0) + 1; this.write(); }
  /** Returns true the first time a potion is identified. */
  discover(potion: string, dose: number): boolean {
    if (isBrew(potion)) { const b = this.data.brews.find((q) => q.id === potion); if (!b || b.tasted) return false; b.tasted = dose; this.write(); return true; }
    if (this.data.discoveries[potion]) return false;
    this.data.discoveries[potion] = { discoveredOrder: Object.keys(this.data.discoveries).length + 1, firstDose: dose, interactions: [] };
    this.write(); return true;
  }
  get known() { return Object.keys(this.data.discoveries).length; }
  /** Puts newly earned bottles on the shelves. Returns how many were added. */
  unlock(): number {
    const a = this.data.assignments, before = a.length;
    WAVES.forEach((w, i) => { if (this.known >= w.at || this.data.open) a.push(...shuffle(w.potions.filter((p) => !a.includes(p)), this.data.seed + i + 1)); });
    if (a.length > before) this.write(); return a.length - before;
  }
  /** Discoveries needed for the next bottles, or null when every shelf is open. */
  get nextUnlock(): number | null { return this.data.open ? null : WAVES.find((w) => this.known < w.at)?.at ?? null; }
  get doses(): Dose[] { return this.known >= CONCENTRATED_AT || this.data.open ? DOSES : DOSES.filter((d) => d.amount <= 1); }
  get sandbox() { return this.known >= SANDBOX_AT || !!this.data.open; }
  /** Opens every shelf, dose and the sandbox at once. Nothing is identified by it. */
  openAll() { this.data.open = true; this.unlock(); this.write(); }
  /** Returns true the first time a combination is found. */
  combine(id: ComboId): boolean { if (this.data.combos.includes(id)) return false; this.data.combos.push(id); this.write(); return true; }
  /** Keeps whatever has just been earned, and returns it. */
  earn(m: Moment | null): Achievement[] { const got = newlyMet(this.data, m); if (got.length) { (this.data.feats ??= []).push(...got.map((a) => a.id)); this.write(); } return got; }
  /** An outfit has come apart completely. */
  ruin(o: OutfitId) { const r = this.data.ruined ??= []; if (!r.includes(o)) { r.push(o); this.write(); } }
  isKnown(potion: string) { return isBrew(potion) ? !!this.data.brews.find((q) => q.id === potion)?.tasted : !!this.data.discoveries[potion]; }
  // Shelves: the shop's own bottles first, then her brews.
  potionAt(slot: number): string | undefined { return slot < BREW_SLOT ? this.data.assignments[slot] : this.data.brews[slot - BREW_SLOT]?.id; }
  slotOf(potion: string) { return isBrew(potion) ? BREW_SLOT + this.data.brews.findIndex((q) => q.id === potion) : this.data.assignments.indexOf(potion); }
  /** Page numbers that hold at least one bottle. */
  get shelves() { const pages = (first: number, n: number) => Array.from({ length: Math.ceil(n / PER_SHELF) }, (_, i) => first / PER_SHELF + i); return [...pages(0, this.data.assignments.length), ...pages(BREW_SLOT, this.data.brews.length)]; }
  get filled() { return [...this.data.assignments.keys(), ...this.data.brews.map((_, i) => BREW_SLOT + i)]; }
  /** Makes a brew and writes the recipe down. */
  brew(a: string, b: string, finish: Finish): { id: string; fresh: boolean } {
    const { id } = brewOf(a, b, finish), r = [a, b].sort(); let e = this.data.brews.find((q) => q.id === id); const fresh = !e;
    if (!e) this.data.brews.push(e = { id, recipes: [] }); if (!e.recipes.some((q) => q[0] === r[0] && q[1] === r[1] && q[2] === finish)) e.recipes.push([r[0], r[1], finish]); this.write(); return { id, fresh };
  }
  /** The brew a recipe is known to make, or null if she has never tried it. */
  tried(a: string, b: string, finish: Finish): string | null { const [x, y] = [a, b].sort(); return this.data.brews.find((q) => q.recipes.some((r) => r[0] === x && r[1] === y && r[2] === finish))?.id ?? null; }
  /** Leads on brews not made yet. Each names one identified bottle and the method, and leaves the other bottle to find. */
  hunches(n = 3): { clue: string; with: string; finish: Finish }[] {
    const shelf = this.data.assignments, known = shelf.filter((q) => this.isKnown(q)), out: { clue: string; with: string; finish: Finish }[] = [];
    for (const b of shuffle(BREWS.map((q) => q.id), this.data.seed)) {
      if (out.length >= n) break; if (this.data.brews.some((q) => q.id === b)) continue; const brew = BREWS.find((q) => q.id === b)!;
      search: for (const a of known) for (const c of shelf) if (a !== c) for (const f of FINISHES) if (!out.some((o) => o.with === a) && brewOf(a, c, f.id).id === b) { out.push({ clue: brew.clue, with: a, finish: f.id }); break search; }
    }
    return out;
  }
  reset() { const settings = this.data.settings; this.data = newSave(); this.data.settings = settings; this.write(); }
}
