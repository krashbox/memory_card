import { CATALOG, CONCENTRATED_AT, DOSES, OPENING_ROSTER, WAVES, type ComboId, type Dose } from './catalog';
import { outfitById, type OutfitId } from './outfits';
import { rng } from './simulation';

/** Bottles that fit on the two racks at once, in reading order: left rack then right rack, top to bottom. Slot 2 is the green flask. */
export const PER_SHELF = 12, GREEN_SLOT = 2;

export interface JournalEntry { discoveredOrder: number; firstDose: number; interactions: string[] }
export interface SaveData {
  version: 2; seed: number;
  /** slot -> potion ID. Grows as new bottles are unlocked; bottles never change places. */
  assignments: string[];
  discoveries: Record<string, JournalEntry>;
  /** potion ID -> swallows, counted even if the effect was canceled before anyone could identify it */
  consumed: Record<string, number>;
  /** Secret combinations, in the order they were found. */
  combos: ComboId[];
  settings: { measure: boolean; calm: boolean; outfit: OutfitId };
}
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }
export const SAVE_KEY = 'potion-shoppe/save';

function shuffle(a: string[], seed: number) { a = [...a]; const r = rng(seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function newSave(seed = Math.floor(Math.random() * 2 ** 31)): SaveData {
  const rest = shuffle(OPENING_ROSTER.filter((p) => p !== '01'), seed);
  rest.splice(GREEN_SLOT, 0, '01');
  return { version: 2, seed, assignments: rest, discoveries: {}, consumed: {}, combos: [], settings: { measure: false, calm: false, outfit: 'witch' } };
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
    return ok ? { ...s, version: 2, combos: Array.isArray(s.combos) ? s.combos : [], settings: { ...newSave(0).settings, ...s.settings } } : null;
  } catch { return null; }
}

/** Local persistence. `persistent` is false when the browser refuses storage, so the UI can say so. */
export class SaveFile {
  data: SaveData; persistent = true;
  constructor(private store: Store | null, seed?: number) {
    let loaded: SaveData | null = null;
    try { loaded = parseSave(store?.getItem(SAVE_KEY) ?? null); } catch { this.persistent = false; }
    if (!store) this.persistent = false;
    this.data = loaded ?? newSave(seed); this.unlock(); this.write();
  }
  write() { try { this.store?.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch { this.persistent = false; } }
  recordSwallow(potion: string) { this.data.consumed[potion] = (this.data.consumed[potion] ?? 0) + 1; this.write(); }
  /** Returns true the first time a potion is identified. */
  discover(potion: string, dose: number): boolean {
    if (this.data.discoveries[potion]) return false;
    this.data.discoveries[potion] = { discoveredOrder: Object.keys(this.data.discoveries).length + 1, firstDose: dose, interactions: [] };
    this.write(); return true;
  }
  get known() { return Object.keys(this.data.discoveries).length; }
  /** Puts newly earned bottles on the shelves. Returns how many were added. */
  unlock(): number {
    const a = this.data.assignments, before = a.length;
    WAVES.forEach((w, i) => { if (this.known >= w.at) a.push(...shuffle(w.potions.filter((p) => !a.includes(p)), this.data.seed + i + 1)); });
    if (a.length > before) this.write(); return a.length - before;
  }
  /** Discoveries needed for the next bottles, or null when every shelf is open. */
  get nextUnlock(): number | null { return WAVES.find((w) => this.known < w.at)?.at ?? null; }
  get doses(): Dose[] { return this.known >= CONCENTRATED_AT ? DOSES : DOSES.filter((d) => d.amount <= 1); }
  /** Returns true the first time a combination is found. */
  combine(id: ComboId): boolean { if (this.data.combos.includes(id)) return false; this.data.combos.push(id); this.write(); return true; }
  isKnown(potion: string) { return !!this.data.discoveries[potion]; }
  reset() { const settings = this.data.settings; this.data = newSave(); this.data.settings = settings; this.write(); }
}
