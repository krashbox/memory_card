import { OPENING_ROSTER } from './catalog';
import { rng } from './simulation';

/** Shelf slots in reading order: left rack then right rack, top to bottom. Slot 2 is the green flask. */
export const SLOT_COUNT = 12, GREEN_SLOT = 2;

export interface JournalEntry { discoveredOrder: number; firstDose: number; interactions: string[] }
export interface SaveData {
  version: 1; seed: number;
  /** slot -> potion ID */
  assignments: string[];
  discoveries: Record<string, JournalEntry>;
  /** potion ID -> swallows, counted even if the effect was canceled before anyone could identify it */
  consumed: Record<string, number>;
  settings: { measure: boolean; calm: boolean };
}
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }
export const SAVE_KEY = 'potion-shoppe/save';

export function newSave(seed = Math.floor(Math.random() * 2 ** 31)): SaveData {
  const rest = OPENING_ROSTER.filter((p) => p !== '01'), r = rng(seed);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  rest.splice(GREEN_SLOT, 0, '01');
  return { version: 1, seed, assignments: rest, discoveries: {}, consumed: {}, settings: { measure: false, calm: false } };
}

export function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as SaveData;
    const ok = s.version === 1 && Array.isArray(s.assignments) && s.assignments.length === SLOT_COUNT
      && OPENING_ROSTER.every((p) => s.assignments.includes(p)) && !!s.discoveries && !!s.consumed;
    return ok ? { ...s, settings: { ...newSave(0).settings, ...s.settings } } : null;
  } catch { return null; }
}

/** Local persistence. `persistent` is false when the browser refuses storage, so the UI can say so. */
export class SaveFile {
  data: SaveData; persistent = true;
  constructor(private store: Store | null, seed?: number) {
    let loaded: SaveData | null = null;
    try { loaded = parseSave(store?.getItem(SAVE_KEY) ?? null); } catch { this.persistent = false; }
    if (!store) this.persistent = false;
    this.data = loaded ?? newSave(seed); this.write();
  }
  write() { try { this.store?.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch { this.persistent = false; } }
  recordSwallow(potion: string) { this.data.consumed[potion] = (this.data.consumed[potion] ?? 0) + 1; this.write(); }
  /** Returns true the first time a potion is identified. */
  discover(potion: string, dose: number): boolean {
    if (this.data.discoveries[potion]) return false;
    this.data.discoveries[potion] = { discoveredOrder: Object.keys(this.data.discoveries).length + 1, firstDose: dose, interactions: [] };
    this.write(); return true;
  }
  isKnown(potion: string) { return !!this.data.discoveries[potion]; }
  reset() { const settings = this.data.settings; this.data = newSave(); this.data.settings = settings; this.write(); }
}
