import '@fontsource/crimson-text/latin-600.css';
import '@fontsource/crimson-text/latin-700.css';
import '@fontsource/crimson-text/latin-400.css';
import '@fontsource/crimson-text/latin-400-italic.css';
import './style.css';
import { byId, DOSES, OPENING_ROSTER } from '../sim/catalog';
import type { SaveFile } from '../sim/save';
import { BOTTLE_DESIGNS } from '../world/bottles';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export interface Actions {
  select(slot: number): void; drink(): void; neutralize(): void; rebuild(): string; resetScene(): string; newJournal(): void; settingsChanged(): void;
  /** Swings the camera by radians; both zero returns it to the front. */
  turn(yaw: number, rise: number): void;
}

/** DOM interface. Reads the save, calls actions, and never touches the simulation directly. */
export class Interface {
  dose = 1;
  slot = 2;
  private icons: string[] = [];
  private speechTimer = 0; private noticeTimer = 0; private wipeArmed = false;

  constructor(private save: SaveFile, private act: Actions) {
    $('less').onclick = () => this.setDose(this.dose - 1);
    $('more').onclick = () => this.setDose(this.dose + 1);
    $('drink').onclick = () => act.drink();
    $('neutralizer').onclick = () => act.neutralize();
    $('front').onclick = () => act.turn(0, 0);
    $('openJournal').onclick = () => { this.renderJournal(); $<HTMLDialogElement>('journal').showModal(); };
    $('openMenu').onclick = () => { this.wipeArmed = false; $('wipe').textContent = 'Start a new journal'; $('menuNote').textContent = ''; $<HTMLDialogElement>('menu').showModal(); };
    for (const d of document.querySelectorAll('dialog')) {
      d.querySelector<HTMLButtonElement>('.close')!.onclick = () => d.close();
      d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    }
    for (const [id, key] of [['optMeasure', 'measure'], ['optCalm', 'calm']] as const) {
      const box = $<HTMLInputElement>(id); box.checked = save.data.settings[key];
      box.onchange = () => { save.data.settings[key] = box.checked; save.write(); act.settingsChanged(); };
    }
    $('shelfList').onclick = () => { $('inventory').classList.toggle('open'); $<HTMLDialogElement>('menu').close(); };
    $('rebuild').onclick = () => { $('menuNote').textContent = act.rebuild(); };
    $('resetScene').onclick = () => { $('menuNote').textContent = act.resetScene(); };
    $('wipe').onclick = () => {
      if (!this.wipeArmed) { this.wipeArmed = true; $('wipe').textContent = 'Erase every entry?'; $('menuNote').textContent = 'This permanently clears all discoveries and reshuffles the shelves. Press again to confirm.'; return; }
      act.newJournal(); this.wipeArmed = false; $<HTMLDialogElement>('menu').close();
    };
    addEventListener('keydown', (e) => this.key(e));
  }

  setIcons(icons: string[], neutral: string) {
    this.icons = icons; $<HTMLImageElement>('nicon').src = neutral;
    $('inventory').replaceChildren(...BOTTLE_DESIGNS.map((_, i) => { const b = document.createElement('button'); b.innerHTML = `<img alt="" src="${icons[i]}">`; b.onclick = () => this.act.select(i); return b; }));
    this.refresh();
  }

  private key(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase(), left = this.slot < 6;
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
    else if (k === 'arrowright') this.act.select(this.slot % 2 ? (left ? this.slot + 5 : this.slot - 7) : this.slot + 1);
    else if (k === 'arrowleft') this.act.select(this.slot % 2 ? this.slot - 1 : left ? this.slot + 7 : this.slot - 5);
    else if (k === 'arrowdown') this.act.select(this.slot % 6 > 3 ? this.slot - 4 : this.slot + 2);
    else if (k === 'arrowup') this.act.select(this.slot % 6 < 2 ? this.slot + 4 : this.slot - 2);
    else return;
    e.preventDefault();
  }

  setDose(i: number) { this.dose = Math.min(DOSES.length - 1, Math.max(0, i)); this.refresh(); }
  label(slot: number) { const p = this.save.data.assignments[slot]; return this.save.isKnown(p) ? byId[p].name : 'Unknown'; }

  refresh() {
    $('potion').textContent = this.label(this.slot); $<HTMLImageElement>('icon').src = this.icons[this.slot] ?? '';
    $('dose').textContent = DOSES[this.dose].label;
    $<HTMLButtonElement>('less').disabled = this.dose === 0; $<HTMLButtonElement>('more').disabled = this.dose === DOSES.length - 1;
    [...$('inventory').children].forEach((b, i) => { b.setAttribute('aria-pressed', String(i === this.slot)); b.setAttribute('aria-label', `${this.label(i)}, ${BOTTLE_DESIGNS[i].label}`); });
  }
  setBusy(drinking: boolean, changing: boolean) { document.body.classList.toggle('busy', drinking || changing); const d = $<HTMLButtonElement>('drink'); if (d.disabled !== drinking) d.disabled = drinking; }
  turned(on: boolean) { const f = $('front'); if (f.hidden === on) f.hidden = !on; }
  measure(text: string | null) { const m = $('measure'); m.hidden = text === null; if (text !== null && m.textContent !== text) m.textContent = text; }
  say(line: string) { const s = $('speech'); s.textContent = line; s.classList.add('on'); clearTimeout(this.speechTimer); this.speechTimer = window.setTimeout(() => s.classList.remove('on'), 1900 + line.length * 52); }
  /** Keeps the bubble level with her head on wide screens. `y` is a fraction of the screen height. */
  speechAt(y: number) { $('speech').style.setProperty('--head', `${Math.round(Math.min(.62, Math.max(.16, y)) * 200) / 2}%`); }
  hush() { $('speech').classList.remove('on'); }
  notice(text: string, ms = 3600) { const s = $('notice'); s.textContent = text; s.classList.add('on'); clearTimeout(this.noticeTimer); this.noticeTimer = window.setTimeout(() => s.classList.remove('on'), ms); }

  private renderJournal() {
    const d = this.save.data, known = OPENING_ROSTER.filter((p) => d.discoveries[p]).sort((a, b) => d.discoveries[a].discoveredOrder - d.discoveries[b].discoveredOrder);
    $('jcount').textContent = `${known.length} of ${OPENING_ROSTER.length} bottles identified.` + (this.save.persistent ? '' : ' This browser is blocking storage, so entries will be lost when the page closes.');
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;'), times = (n: number) => (n === 1 ? 'Tasted once' : n ? `Tasted ${n} times` : 'Never tasted');
    const rows = known.map((id) => {
      const p = byId[id], slot = d.assignments.indexOf(id), e = d.discoveries[id];
      return `<article class="entry"><img alt="" src="${this.icons[slot]}"><div><h3>${esc(p.name)}</h3><p>${esc(p.summary)}</p><p class="note">“${esc(p.notes!)}”</p>
        <dl><dt>Bottle</dt><dd>${cap(BOTTLE_DESIGNS[slot].label)}</dd><dt>Taste</dt><dd>${esc(p.taste!)}</dd><dt>Lasts</dt><dd>${esc(p.duration!)}</dd><dt>Advised</dt><dd>${esc(p.recommended!)}</dd><dt>First dose</dt><dd>${DOSES.find((x) => x.amount === e.firstDose)?.label ?? e.firstDose}</dd><dt>Trials</dt><dd>${times(d.consumed[id] ?? 0)}</dd></dl></div></article>`;
    });
    d.assignments.forEach((id, slot) => { if (!d.discoveries[id]) rows.push(`<article class="entry unknown"><img alt="" src="${this.icons[slot]}"><div><h3>Unknown</h3><p>${cap(BOTTLE_DESIGNS[slot].label)}. ${times(d.consumed[id] ?? 0)}${d.consumed[id] ? ', not yet identified' : ''}.</p></div></article>`); });
    $('jlist').innerHTML = rows.join('');
  }
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
