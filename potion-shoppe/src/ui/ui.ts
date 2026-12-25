import '@fontsource/crimson-text/latin-600.css';
import '@fontsource/crimson-text/latin-700.css';
import '@fontsource/crimson-text/latin-400.css';
import '@fontsource/crimson-text/latin-400-italic.css';
import './style.css';
import { CATALOG, COMBOS, DOSES, byId } from '../sim/catalog';
import type { GarmentId } from '../sim/garments';
import { OUTFITS, type OutfitId } from '../sim/outfits';
import { LOOKS } from '../character/looks';
import { PER_SHELF, type SaveFile } from '../sim/save';
import { BOTTLE_DESIGNS } from '../world/bottles';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export interface Actions {
  select(slot: number): void; drink(): void; neutralize(): void; rebuild(): string; mend(g: GarmentId | 'all'): string; wardrobe(): { id: GarmentId; name: string; state: string }[]; wear(id: OutfitId): string; resetScene(): string; newJournal(): void; settingsChanged(): void;
  /** Magnifies the view by a factor. */
  zoom(k: number): void;
  /** Swings the camera by radians; both zero returns it to the front. */
  turn(yaw: number, rise: number): void;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** DOM interface. Reads the save, calls actions, and never touches the simulation directly. */
export class Interface {
  dose = 1;
  slot = 2;
  private icons: string[] = [];
  private speechTimer = 0; private notices: { text: string; ms: number }[] = []; private noticing = false; private wipeArmed = false;

  constructor(private save: SaveFile, private act: Actions) {
    $('less').onclick = () => this.setDose(this.dose - 1);
    $('more').onclick = () => this.setDose(this.dose + 1);
    $('drink').onclick = () => act.drink();
    $('neutralizer').onclick = () => act.neutralize();
    $('front').onclick = () => act.turn(0, 0);
    $('openJournal').onclick = () => { this.renderJournal(); $<HTMLDialogElement>('journal').showModal(); };
    $('openMenu').onclick = () => { this.wipeArmed = false; $('wipe').textContent = 'Start a new journal'; $('menuNote').textContent = ''; this.renderWardrobe(); $<HTMLDialogElement>('menu').showModal(); };
    for (const d of document.querySelectorAll('dialog')) {
      d.querySelector<HTMLButtonElement>('.close')!.onclick = () => d.close();
      d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    }
    for (const [id, key] of [['optMeasure', 'measure'], ['optCalm', 'calm']] as const) {
      const box = $<HTMLInputElement>(id); box.checked = save.data.settings[key];
      box.onchange = () => { save.data.settings[key] = box.checked; save.write(); act.settingsChanged(); };
    }
    $('prevShelf').onclick = () => this.turnShelf(-1); $('nextShelf').onclick = () => this.turnShelf(1);
    $('shelfNo').onclick = () => $('inventory').classList.toggle('open');
    $('mendAll').onclick = () => { $('menuNote').textContent = act.mend('all'); this.renderWardrobe(); };
    $('shelfList').onclick = () => { $('inventory').classList.toggle('open'); $<HTMLDialogElement>('menu').close(); };
    $('rebuild').onclick = () => { $('menuNote').textContent = act.rebuild(); };
    $('resetScene').onclick = () => { $('menuNote').textContent = act.resetScene(); this.renderWardrobe(); };
    $('wipe').onclick = () => {
      if (!this.wipeArmed) { this.wipeArmed = true; $('wipe').textContent = 'Erase every entry?'; $('menuNote').textContent = 'This permanently clears all discoveries and reshuffles the shelves. Press again to confirm.'; return; }
      act.newJournal(); this.wipeArmed = false; $<HTMLDialogElement>('menu').close();
    };
    addEventListener('keydown', (e) => this.key(e));
  }

  setIcons(icons: string[], neutral: string) { this.icons = icons; $<HTMLImageElement>('nicon').src = neutral; this.refresh(); }
  get page() { return Math.floor(this.slot / PER_SHELF); }
  get pages() { return Math.ceil(this.save.data.assignments.length / PER_SHELF); }
  private trayFor = '';
  private stockTray() {
    const n = this.save.data.assignments.length, first = this.page * PER_SHELF, key = `${first}/${n}/${this.icons.length}`; if (key === this.trayFor) return; this.trayFor = key;
    $('inventory').replaceChildren(...Array.from({ length: Math.min(PER_SHELF, n - first) }, (_, i) => { const b = document.createElement('button'), at = first + i; b.innerHTML = `<img alt="" src="${this.icons[at] ?? ''}">`; b.onclick = () => this.act.select(at); return b; }));
    $('pager').hidden = this.pages < 2; $('shelfNo').textContent = `Shelf ${this.page + 1} of ${this.pages}`; $<HTMLButtonElement>('prevShelf').disabled = this.page === 0; $<HTMLButtonElement>('nextShelf').disabled = this.page === this.pages - 1;
  }
  turnShelf(by: number) { const p = this.page + by; if (p >= 0 && p < this.pages) this.act.select(Math.min(this.save.data.assignments.length - 1, p * PER_SHELF + this.slot % PER_SHELF)); }

  private renderWardrobe() {
    $('outfits').replaceChildren(...OUTFITS.map((o) => {
      const b = document.createElement('button'), on = this.save.data.settings.outfit === o.id; b.setAttribute('aria-pressed', String(on));
      b.innerHTML = `<span class="dots">${LOOKS[o.id].swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span><b>${esc(o.name)}</b><small>${esc(o.note)}</small></span>`;
      b.onclick = () => { const why = this.act.wear(o.id); if (why) $('menuNote').textContent = why; else $<HTMLDialogElement>('menu').close(); $('menuNote').scrollIntoView({ block: 'nearest' }); }; return b;
    }));
    const list = this.act.wardrobe(); $('mendAll').hidden = list.length < 2;
    $('wardrobe').replaceChildren(...(list.length ? list.map(({ id, name, state }) => { const li = document.createElement('li'), b = document.createElement('button'); li.innerHTML = `<span>${name} <em>${state}</em></span>`; b.textContent = 'Mend'; b.setAttribute('aria-label', `Mend the ${name.toLowerCase()}`); b.onclick = () => { $('menuNote').textContent = this.act.mend(id); this.renderWardrobe(); }; li.append(b); return li; }) : [Object.assign(document.createElement('li'), { textContent: 'Every piece is in good repair.' })]));
  }

  private key(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase(), at = this.slot % PER_SHELF, first = this.slot - at, left = at < 6, count = this.save.data.assignments.length;
    const go = (to: number) => { if (first + to < count) this.act.select(first + to); };
    if (k === 'n') this.act.neutralize();
    else if (k === 'd') this.act.drink();
    else if (k === 'j') $('openJournal').click();
    else if (k === '[') this.setDose(this.dose - 1);
    else if (k === ']') this.setDose(this.dose + 1);
    else if (k === 'q') this.act.turn(-.26, 0);
    else if (k === 'e') this.act.turn(.26, 0);
    else if (k === 'w') this.act.turn(0, .12);
    else if (k === 's') this.act.turn(0, -.12);
    else if (k === 'c') this.act.turn(0, 0);
    else if (k === '+' || k === '=') this.act.zoom(1.25);
    else if (k === '-' || k === '_') this.act.zoom(.8);
    else if (k === 'arrowright') go(at % 2 ? (left ? at + 5 : at - 7) : at + 1);
    else if (k === 'pagedown') this.turnShelf(1);
    else if (k === 'pageup') this.turnShelf(-1);
    else if (k === 'arrowleft') go(at % 2 ? at - 1 : left ? at + 7 : at - 5);
    else if (k === 'arrowdown') go(at % 6 > 3 ? at - 4 : at + 2);
    else if (k === 'arrowup') go(at % 6 < 2 ? at + 4 : at - 2);
    else return;
    e.preventDefault();
  }

  setDose(i: number) { this.dose = Math.min(this.save.doses.length - 1, Math.max(0, i)); this.refresh(); }
  label(slot: number) { const p = this.save.data.assignments[slot]; return this.save.isKnown(p) ? byId[p].name : 'Unknown'; }

  refresh() {
    this.stockTray(); this.dose = Math.min(this.dose, this.save.doses.length - 1);
    $('potion').textContent = this.label(this.slot); $<HTMLImageElement>('icon').src = this.icons[this.slot] ?? '';
    $('dose').textContent = DOSES[this.dose].label;
    $<HTMLButtonElement>('less').disabled = this.dose === 0; $<HTMLButtonElement>('more').disabled = this.dose === this.save.doses.length - 1;
    [...$('inventory').children].forEach((b, n) => { const i = this.page * PER_SHELF + n; b.setAttribute('aria-pressed', String(i === this.slot)); b.setAttribute('aria-label', `${this.label(i)}, ${BOTTLE_DESIGNS[i].label}`); });
  }
  setBusy(drinking: boolean, changing: boolean) { document.body.classList.toggle('busy', drinking || changing); const d = $<HTMLButtonElement>('drink'); if (d.disabled !== drinking) d.disabled = drinking; }
  turned(on: boolean) { const f = $('front'); if (f.hidden === on) f.hidden = !on; }
  measure(text: string | null) { const m = $('measure'); m.hidden = text === null; if (text !== null && m.textContent !== text) m.textContent = text; }
  say(line: string) { const s = $('speech'); s.textContent = line; s.classList.add('on'); clearTimeout(this.speechTimer); this.speechTimer = window.setTimeout(() => s.classList.remove('on'), 1900 + line.length * 52); }
  /** Keeps the bubble level with her head on wide screens. `y` is a fraction of the screen height. */
  speechAt(y: number) { $('speech').style.setProperty('--head', `${Math.round(Math.min(.62, Math.max(.16, y)) * 200) / 2}%`); }
  hush() { $('speech').classList.remove('on'); }
  /** Notices wait their turn, so an unlock never hides the discovery that earned it. */
  notice(text: string, ms = 3400) { if (this.notices.some((n) => n.text === text)) return; this.notices.push({ text, ms }); if (!this.noticing) this.nextNotice(); }
  private nextNotice() {
    const n = this.notices[0], s = $('notice'); this.noticing = !!n; if (!n) return; s.textContent = n.text; s.classList.add('on');
    window.setTimeout(() => { s.classList.remove('on'); window.setTimeout(() => { this.notices.shift(); this.nextNotice(); }, 260); }, n.ms);
  }

  private renderJournal() {
    const d = this.save.data, known = d.assignments.filter((p) => d.discoveries[p]).sort((a, b) => d.discoveries[a].discoveredOrder - d.discoveries[b].discoveredOrder);
    $('jcount').textContent = `${known.length} of ${CATALOG.length} potions identified.` + (this.save.nextUnlock ? ` New bottles arrive at ${this.save.nextUnlock}.` : '') + (this.save.persistent ? '' : ' This browser is blocking storage, so entries will be lost when the page closes.');
    const times = (n: number) => (n === 1 ? 'Tasted once' : n ? `Tasted ${n} times` : 'Never tasted');
    const rows = known.map((id) => {
      const p = byId[id], slot = d.assignments.indexOf(id), e = d.discoveries[id];
      return `<article class="entry"><img alt="" src="${this.icons[slot]}"><div><h3>${esc(p.name)}</h3><p>${esc(p.summary)}</p><p class="note">“${esc(p.notes)}”</p>
        <dl><dt>Bottle</dt><dd>${cap(BOTTLE_DESIGNS[slot].label)}</dd><dt>Taste</dt><dd>${esc(p.taste)}</dd><dt>Lasts</dt><dd>${esc(p.duration)}</dd><dt>Advised</dt><dd>${esc(p.recommended)}</dd><dt>First dose</dt><dd>${DOSES.find((x) => x.amount === e.firstDose)?.label ?? e.firstDose}</dd><dt>Trials</dt><dd>${times(d.consumed[id] ?? 0)}</dd></dl></div></article>`;
    });
    const combos = d.combos.map((id) => COMBOS.find((c) => c.id === id)!).map((c) => `<article class="entry"><span class="pair">${c.parts.map((p) => `<img alt="" src="${this.icons[d.assignments.indexOf(p)] ?? ''}">`).join('')}</span><div><h3>${esc(c.name)}</h3><p>${c.parts.map((p) => (this.save.isKnown(p) ? esc(byId[p].name) : 'an unidentified bottle')).join(' with ')}. ${c.parts.every((p) => this.save.isKnown(p)) ? `${esc(c.summary)}</p><p class="note">“${esc(c.notes)}”` : 'Identify both to write this one up properly.'}</p></div></article>`);
    if (combos.length) rows.unshift('<h3 class="part">Combinations</h3>', ...combos, '<h3 class="part">Potions</h3>');
    d.assignments.forEach((id, slot) => { if (!d.discoveries[id]) rows.push(`<article class="entry unknown"><img alt="" src="${this.icons[slot]}"><div><h3>Unknown</h3><p>${cap(BOTTLE_DESIGNS[slot].label)}. ${times(d.consumed[id] ?? 0)}${d.consumed[id] ? ', not yet identified' : ''}.</p></div></article>`); });
    $('jlist').innerHTML = rows.join('');
  }
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
