import { ACHIEVEMENTS, type Achievement } from '../sim/achievements';
import '@fontsource/crimson-text/latin-600.css';
import '@fontsource/crimson-text/latin-700.css';
import '@fontsource/crimson-text/latin-400.css';
import '@fontsource/crimson-text/latin-400-italic.css';
import './style.css';
import { CATALOG, COMBOS, DOSES, byId } from '../sim/catalog';
import type { GarmentId } from '../sim/garments';
import { OUTFITS, type OutfitId } from '../sim/outfits';
import { LOOKS } from '../character/looks';
import { BREWS, FINISHES, isBrew, type Finish } from '../sim/brews';
import { DIALS, fromDial, toDial, type Dial } from '../sim/sandbox';
import { STANCES, isLow, type Stance } from '../sim/stance';
import { BREW_SLOT, PER_SHELF, type Recipe, type SaveFile } from '../sim/save';
import { BOTTLE_DESIGNS } from '../world/bottles';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export interface Actions {
  select(slot: number): void; drink(): void; brew(a: string, b: string, finish: Finish): void; neutralize(): void; rebuild(): string; mend(g: GarmentId | 'all'): string; wardrobe(): { id: GarmentId; name: string; state: string }[]; wear(id: OutfitId): string; resetScene(): string; newJournal(): void; settingsChanged(): void;
  /** Asks for a position; returns why not, if she cannot. */
  pose(p: Stance): string | null;
  /** Sandbox: current value of everything, set one thing, finish a change, and the buttons. */
  dials: { read(c: Dial['channel']): number; set(d: Dial, value: number): void; done(): void; surprise(): void; reset(): void; keep(): string; load(i: number): void; drop(i: number): void }; opened(): void;
  /** Called with every line she says. */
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
  private offered: 'room' | 'clothes' | null = null; private icons: string[] = []; private jpage: 'potions' | 'feats' = 'potions';
  private speechTimer = 0; private notices: { text: string; ms: number }[] = []; private noticing = false; private wipeArmed = false;

  constructor(private save: SaveFile, private act: Actions) {
    $('less').onclick = () => this.setDose(this.dose - 1);
    $('more').onclick = () => this.setDose(this.dose + 1);
    $('drink').onclick = () => act.drink();
    $('neutralizer').onclick = () => act.neutralize();
    $('tidy').onclick = () => { const said = this.offered === 'room' ? act.rebuild() : act.mend('all'); if (said) this.notice(said, 2800); };
    $('front').onclick = () => act.turn(0, 0);
    $('openJournal').onclick = () => { this.jpage = 'potions'; this.renderJournal(); $<HTMLDialogElement>('journal').showModal(); };
    for (const b of document.querySelectorAll<HTMLButtonElement>('#jtabs button')) b.onclick = () => { this.jpage = b.dataset.page as 'potions' | 'feats'; this.renderJournal(); $('journal').scrollTop = 0; };
    $('openBrew').onclick = () => this.openBrewing(); $('doBrew').onclick = () => { const [a, b] = this.mix; if (!a || !b) return; $<HTMLDialogElement>('brewing').close(); this.mix = []; act.brew(a, b, this.finish); };
    $('openMenu').onclick = () => { this.wipeArmed = false; $('wipe').textContent = 'Start a new journal'; $('menuNote').textContent = ''; this.renderWardrobe(); $<HTMLDialogElement>('menu').showModal(); };
    for (const d of document.querySelectorAll('dialog')) {
      d.querySelector<HTMLButtonElement>('.close')!.onclick = () => d.close();
      d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    }
    for (const [id, key] of [['optMeasure', 'measure'], ['optCalm', 'calm'], ['optSound', 'sound'], ['optVoice', 'speak']] as const) {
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
    $('skip').onclick = () => { if ($('skip').dataset.armed) { save.openAll(); act.opened(); $('menuNote').textContent = 'Every shelf, every dose and the sandbox are open. The potions still keep their names to themselves.'; $('skip').hidden = true; this.refresh(); } else { $('skip').dataset.armed = '1'; $('skip').textContent = 'Open everything now?'; $('menuNote').textContent = 'This puts every bottle on the shelves and unlocks the sandbox, without waiting for discoveries. Press again to confirm.'; } };
    $('poses').append(...STANCES.map((p) => { const b = document.createElement('button'); b.textContent = p.name; b.dataset.pose = p.id; b.onclick = () => { const why = act.pose(p.id); if (why) this.notice(why); else if (matchMedia('(max-width: 620px), (max-height: 480px)').matches) this.togglePoses(false); }; return b; }));
    $('openPoses').onclick = () => this.togglePoses(); document.addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest?.('#poses, #openPoses')) this.togglePoses(false); });
    $('openSandbox').onclick = () => this.toggleSandbox(); $('closeSandbox').onclick = () => { this.toggleSandbox(false); $('openSandbox').focus(); };
    $('surprise').onclick = () => { act.dials.surprise(); this.renderDials(); }; $('undial').onclick = () => { act.dials.reset(); this.renderDials(); }; $('keepLook').onclick = () => { this.notice(act.dials.keep(), 1800); this.tab = DIALS.length; this.renderDials(); };
    addEventListener('keydown', (e) => this.key(e));
  }

  setIcons(icons: string[], neutral: string) { this.icons = icons; $<HTMLImageElement>('nicon').src = neutral; this.refresh(); }
  get page() { return Math.floor(this.slot / PER_SHELF); }
  /** Shelves of the shop's own bottles, then every shelf there is, brews included. */
  get ownPages() { return Math.ceil(this.save.data.assignments.length / PER_SHELF); }
  private get shelfName() { const n = this.save.data.brews.length > PER_SHELF ? ` ${this.page - BREW_SLOT / PER_SHELF + 1}` : ''; return this.slot >= BREW_SLOT ? `Brews${n}` : this.ownPages < 2 ? 'Bottles' : `Shelf ${this.page + 1} of ${this.ownPages}`; }
  private trayFor = '';
  private stockTray() {
    const first = this.page * PER_SHELF, here = this.save.filled.filter((s) => s >= first && s < first + PER_SHELF), shelves = this.save.shelves, key = `${first}/${here.length}/${shelves.join()}/${this.icons.length}/${this.icons.filter(Boolean).length}`; if (key === this.trayFor) return; this.trayFor = key;
    $('inventory').replaceChildren(...here.map((at) => { const b = document.createElement('button'); b.innerHTML = `<img alt="" src="${this.icons[at] ?? ''}">`; b.onclick = () => this.act.select(at); return b; }));
    $('pager').hidden = shelves.length < 2; { const n = $('shelfNo'), w = document.createElement('span'); w.textContent = 'Shelf '; if (this.shelfName.startsWith('Shelf ')) n.replaceChildren(w, this.shelfName.slice(6)); else n.textContent = this.shelfName; } $<HTMLButtonElement>('prevShelf').disabled = this.page === shelves[0]; $<HTMLButtonElement>('nextShelf').disabled = this.page === shelves[shelves.length - 1];
  }
  turnShelf(by: number) { const all = this.save.shelves, p = all[all.indexOf(this.page) + by]; if (p === undefined) return; const here = this.save.filled.filter((s) => Math.floor(s / PER_SHELF) === p); this.act.select(Math.min(here[here.length - 1], p * PER_SHELF + this.slot % PER_SHELF)); }

  togglePoses(on = !!$('poses').hidden) { if ($('poses').contains(document.activeElement) && !on) $('openPoses').focus(); $('poses').hidden = !on; $('openPoses').setAttribute('aria-expanded', String(on)); }
  private posed = ''; /** Marks the position she is in. */
  pose(p: Stance, ducking: boolean) { const now = ducking ? 'sit' : p; if (now === this.posed) return; this.posed = now; for (const b of $('poses').children as unknown as HTMLElement[]) b.setAttribute('aria-pressed', String(b.dataset.pose === now)); document.getElementById('stage')!.setAttribute('aria-label', `Tessa Belladonna ${isLow(now as Stance) ? 'sitting low' : 'standing'} in her potion shop`); }

  // ------------------------------------------------------------ the sandbox
  private tab = 0;
  get tuning() { return !$('sandbox').hidden; }
  toggleSandbox(on = !!$('sandbox').hidden) { if (!!$('sandbox').hidden === !on) return; $('sandbox').hidden = !on; document.body.classList.toggle('tuning', on); $('openSandbox').setAttribute('aria-expanded', String(on)); if (on) this.renderDials(); }
  renderDials() {
    if (!this.tuning) return; const looks = this.save.data.looks;
    $('tabs').replaceChildren(...[...DIALS.map((g) => g.name), 'Looks'].map((name, i) => { const b = document.createElement('button'); b.textContent = name; b.setAttribute('aria-pressed', String(i === this.tab)); b.onclick = () => { this.tab = i; this.renderDials(); }; return b; })); { const t = $('tabs'), on = t.children[this.tab] as HTMLElement; t.scrollLeft = on.offsetLeft - t.offsetLeft - (t.clientWidth - on.offsetWidth) / 2; }
    if (this.tab >= DIALS.length) { $('dials').replaceChildren(...(looks.length ? looks.map((l, i) => { const row = document.createElement('div'), go = document.createElement('button'), no = document.createElement('button'); row.className = 'look'; go.textContent = l.name; go.onclick = () => this.act.dials.load(i); no.textContent = 'Remove'; no.setAttribute('aria-label', `Remove ${l.name}`); no.onclick = () => { this.act.dials.drop(i); this.renderDials(); }; row.append(go, no); return row; }) : [Object.assign(document.createElement('p'), { textContent: 'No saved looks yet. Change her with the dials, or with potions, then save the look to come back to it.' })])); return; }
    $('dials').replaceChildren(...DIALS[this.tab].dials.map((d) => {
      const row = document.createElement('label'), name = document.createElement('span'), box = document.createElement('input'), out = document.createElement('output'), show = (v: number) => { out.textContent = d.show === 'times' ? `${v >= 10 ? Math.round(v) : +v.toPrecision(2)}×` : `${Math.round(v * 100)}%`; box.setAttribute('aria-valuetext', out.textContent); };
      name.textContent = d.name; box.type = 'range'; box.min = '0'; box.max = '1'; box.step = '.005'; const read = () => { const v = this.act.dials.read(d.channel); box.value = String(toDial(d, v)); show(v); }; read();
      box.oninput = () => { const v = fromDial(d, +box.value); show(v); this.act.dials.set(d, v); }; box.onchange = () => this.act.dials.done(); row.append(name, box, out); return row; }));
  }

  // ------------------------------------------------------------ the cauldron
  private mix: string[] = []; private finish: Finish = 'simmer'; private cooking = false;
  brewing(on: boolean) { this.cooking = on; $<HTMLButtonElement>('openBrew').disabled = on; }
  openBrewing() { if (this.cooking || document.querySelector('dialog[open]')) return; this.mix = []; this.renderBrewing(); $<HTMLDialogElement>('brewing').showModal(); }
  /** How to refer to a bottle: by name once identified, otherwise by its looks. */
  private called(id: string) { return this.save.isKnown(id) ? byId[id].name : cap(BOTTLE_DESIGNS[this.save.slotOf(id)].label); }
  private renderBrewing() {
    const s = this.save, icon = (id: string) => `<img alt="" src="${this.icons[s.slotOf(id)] ?? ''}">`, [a, b] = this.mix;
    $('mix').innerHTML = [a, b].map((id, i) => `<span class="${id ? 'full' : ''}">${id ? icon(id) : ''}<b>${id ? esc(this.called(id)) : i ? 'Second bottle' : 'First bottle'}</b></span>`).join('<i>+</i>');
    if (!$('stock').childElementCount || this.stocked !== s.data.assignments.join()) { this.stocked = s.data.assignments.join(); $('stock').replaceChildren(...s.data.assignments.map((id) => { const q = document.createElement('button'); q.dataset.id = id; q.onclick = () => { const at = this.mix.indexOf(id); if (at >= 0) this.mix.splice(at, 1); else { if (this.mix.length > 1) this.mix.pop(); this.mix.push(id); } this.renderBrewing(); }; return q; })); }
    for (const q of $('stock').children as unknown as HTMLButtonElement[]) { const id = q.dataset.id!; q.setAttribute('aria-pressed', String(this.mix.includes(id))); q.innerHTML = `${icon(id)}<span>${esc(this.called(id))}</span>`; }
    $('finish').replaceChildren(...FINISHES.map((f) => { const q = document.createElement('button'), was = a && b ? s.tried(a, b, f.id) : null; q.setAttribute('aria-pressed', String(f.id === this.finish)); q.innerHTML = `<b>${f.name}</b><small>${a && b ? (was ? `Makes ${s.isKnown(was) ? esc(byId[was].name) : 'a brew you have not identified'}` : 'Never tried') : f.note}</small>`; q.onclick = () => { this.finish = f.id; this.renderBrewing(); }; return q; }));
    const ready = $<HTMLButtonElement>('doBrew'); ready.disabled = !(a && b);
    const leads = s.hunches(); $('hunches').innerHTML = leads.length ? leads.map((h) => `<li>${esc(h.clue)} <em>Start with ${esc(byId[h.with].name)}, ${FINISHES.find((f) => f.id === h.finish)!.how}.</em></li>`).join('') : `<li>${s.data.brews.length === BREWS.length ? 'Every brew has been made. Grandmother would be alarmed.' : 'Identify a potion or two first. It is hard to have a hunch about a bottle you know nothing about.'}</li>`;
  }
  private stocked = '';
  private recipe([a, b, f]: Recipe) { return `${esc(this.called(a))} and ${esc(this.called(b))}, ${FINISHES.find((q) => q.id === f)!.how}`; }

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
    if (e.target instanceof HTMLInputElement) return;
    const k = e.key.toLowerCase(), at = this.slot % PER_SHELF, first = this.slot - at, left = at < 6;
    const go = (to: number) => { if (this.save.potionAt(first + to)) this.act.select(first + to); };
    if (k === 'n') this.act.neutralize();
    else if (k === 'd') this.act.drink();
    else if (k === 'j') $('openJournal').click();
    else if (k === 'b') this.openBrewing();
    else if (k === 'p') this.togglePoses();
    else if (k === 'escape') this.togglePoses(false);
    else if (k === 'x' && this.save.sandbox) this.toggleSandbox();
    else if (k === 'm') { const box = $<HTMLInputElement>('optSound'); box.click(); this.notice(box.checked ? 'Sound on' : 'Sound off', 1400); }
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
  label(slot: number) { const p = this.save.potionAt(slot)!; return this.save.isKnown(p) ? byId[p].name : isBrew(p) ? 'New brew' : 'Unknown'; }

  refresh() {
    this.stockTray(); this.dose = Math.min(this.dose, this.save.doses.length - 1);
    $('openSandbox').hidden = !this.save.sandbox; document.body.classList.toggle('extra', this.save.sandbox); if (!this.save.sandbox) this.toggleSandbox(false);
    $('potion').textContent = this.label(this.slot); $<HTMLImageElement>('icon').src = this.icons[this.slot] ?? '';
    $('dose').textContent = DOSES[this.dose].label;
    $<HTMLButtonElement>('less').disabled = this.dose === 0; $<HTMLButtonElement>('more').disabled = this.dose === this.save.doses.length - 1;
    [...$('inventory').children].forEach((b, n) => { const i = this.page * PER_SHELF + n; b.setAttribute('aria-pressed', String(i === this.slot)); b.setAttribute('aria-label', `${this.label(i)}, ${BOTTLE_DESIGNS[i].label}`); });
  }
  setBusy(drinking: boolean, changing: boolean) { document.body.classList.toggle('busy', drinking || changing); const d = $<HTMLButtonElement>('drink'); if (d.disabled !== drinking) d.disabled = drinking; }
  turned(on: boolean) { const f = $('front'); if (f.hidden === on) f.hidden = !on; }
  measure(text: string | null) { const m = $('measure'); m.hidden = text === null; if (text !== null && m.textContent !== text) m.textContent = text; }
  say(line: string, seconds = 0) { const s = $('speech'); s.textContent = line; s.classList.add('on'); clearTimeout(this.speechTimer); this.speechTimer = window.setTimeout(() => s.classList.remove('on'), Math.max(1900 + line.length * 52, seconds * 1000 + 900)); }
  /** Keeps the bubble level with her head on wide screens. `y` is a fraction of the screen height. */
  speechAt(y: number) { $('speech').style.setProperty('--head', `${Math.round(Math.min(.62, Math.max(.16, y)) * 200) / 2}%`); }
  hush() { $('speech').classList.remove('on'); }
  /** Notices wait their turn, so an unlock never hides the discovery that earned it. */
  /** Once she is herself again, what there is to put right is one tap away. */
  offer(what: 'room' | 'clothes' | null) { if (what === this.offered) return; this.offered = what; $('tidy').hidden = !what; if (what) $('tidy').textContent = what === 'room' ? 'Restore the room' : 'Mend her clothes'; }
  notice(text: string, ms = 3400) { if (this.notices.some((n) => n.text === text)) return; this.notices.push({ text, ms }); if (!this.noticing) this.nextNotice(); }
  private nextNotice() {
    const n = this.notices[0], s = $('notice'); this.noticing = !!n; if (!n) return; s.textContent = n.text; s.classList.add('on');
    window.setTimeout(() => { s.classList.remove('on'); window.setTimeout(() => { this.notices.shift(); this.nextNotice(); }, 260); }, n.ms);
  }

  /** Earned ones first, newest at the top, then the rest with a hint each. */
  private renderFeats() {
    const d = this.save.data, got = d.feats ?? [], rows = [...got].reverse().map((id) => ACHIEVEMENTS.find((a) => a.id === id)!), left = ACHIEVEMENTS.filter((a) => !got.includes(a.id));
    $('jcount').textContent = `${got.length} of ${ACHIEVEMENTS.length} earned.`;
    const medal = (on: boolean) => `<svg class="medal" viewBox="0 0 48 48" role="img" aria-label="${on ? 'Earned' : 'Not yet earned'}"><circle cx="24" cy="24" r="21"/>${on ? '<path d="M24 11l3.9 8.3 9.1 1.1-6.700 6.200 1.800 9L24 31.100l-8.100 4.500 1.800-9L11 20.400l9.100-1.100z"/>' : ''}</svg>`;
    const card = (a: Achievement, on: boolean) => { const c = on ? null : a.count?.(d), bar = c && c[1] > 1 ? `<div class="bar"><i style="width:${(c[0] / c[1] * 100).toFixed(0)}%"></i></div><span class="tally">${c[0]} of ${c[1]}</span>` : ''; return `<article class="feat${on ? '' : ' locked'}">${medal(on)}<div>${on ? `<h3>${esc(a.name)}</h3><p>${esc(a.note)}</p>` : `<p>${esc(a.hint)}</p>`}${bar}</div></article>`; };
    $('jlist').innerHTML = rows.map((a) => card(a, true)).join('') + left.map((a) => card(a, false)).join('');
  }
  private renderJournal() {
    for (const b of document.querySelectorAll<HTMLButtonElement>('#jtabs button')) b.setAttribute('aria-pressed', String(b.dataset.page === this.jpage)); $('jlist').className = this.jpage; if (this.jpage === 'feats') { this.renderFeats(); return; }
    const d = this.save.data, known = d.assignments.filter((p) => d.discoveries[p]).sort((a, b) => d.discoveries[a].discoveredOrder - d.discoveries[b].discoveredOrder);
    $('jcount').textContent = `${known.length} of ${CATALOG.length} potions identified.` + (this.save.nextUnlock ? ` New bottles arrive at ${this.save.nextUnlock}.` : '') + (this.save.persistent ? '' : ' This browser is blocking storage, so entries will be lost when the page closes.');
    const times = (n: number) => (n === 1 ? 'Tasted once' : n ? `Tasted ${n} times` : 'Never tasted');
    const rows = known.map((id) => {
      const p = byId[id], slot = d.assignments.indexOf(id), e = d.discoveries[id];
      return `<article class="entry"><img alt="" src="${this.icons[slot]}"><div><h3>${esc(p.name)}</h3><p>${esc(p.summary)}</p><p class="note">“${esc(p.notes)}”</p>
        <dl><dt>Bottle</dt><dd>${cap(BOTTLE_DESIGNS[slot].label)}</dd><dt>Taste</dt><dd>${esc(p.taste)}</dd><dt>Lasts</dt><dd>${esc(p.duration)}</dd><dt>Advised</dt><dd>${esc(p.recommended)}</dd><dt>First dose</dt><dd>${DOSES.find((x) => x.amount === e.firstDose)?.label ?? e.firstDose}</dd><dt>Trials</dt><dd>${times(d.consumed[id] ?? 0)}</dd></dl></div></article>`;
    });
    const combos = d.combos.map((id) => COMBOS.find((c) => c.id === id)!).map((c) => `<article class="entry"><span class="pair">${c.parts.map((p) => `<img alt="" src="${this.icons[d.assignments.indexOf(p)] ?? ''}">`).join('')}</span><div><h3>${esc(c.name)}</h3><p>${c.parts.map((p) => (this.save.isKnown(p) ? esc(byId[p].name) : 'an unidentified bottle')).join(' with ')}. ${c.parts.every((p) => this.save.isKnown(p)) ? `${esc(c.summary)}</p><p class="note">“${esc(c.notes)}”` : 'Identify both to write this one up properly.'}</p></div></article>`);
    const brews = d.brews.map(({ id, recipes, tasted }) => { const p = byId[id], known = !!tasted; return `<article class="entry"><img alt="" src="${this.icons[this.save.slotOf(id)] ?? ''}"><div><h3>${known ? esc(p.name) : 'Unidentified brew'}</h3><p>${known ? esc(p.summary) : 'Made, but nobody has been brave enough to say what it does.'}</p>${known ? `<p class="note">“${esc(p.notes)}”</p>` : ''}
        <dl><dt>${recipes.length > 1 ? 'Recipes' : 'Recipe'}</dt><dd>${recipes.map((r) => this.recipe(r)).join('.<br>')}.</dd>${known ? `<dt>Taste</dt><dd>${esc(p.taste)}</dd><dt>Advised</dt><dd>${esc(p.recommended)}</dd>` : ''}<dt>Trials</dt><dd>${times(d.consumed[id] ?? 0)}</dd></dl></div></article>`; });
    if (combos.length || brews.length) rows.unshift('<h3 class="part">Potions</h3>'); if (brews.length) rows.unshift(`<h3 class="part">Brews, ${brews.length} of ${BREWS.length}</h3>`, ...brews);
    if (combos.length) rows.unshift('<h3 class="part">Combinations</h3>', ...combos);
    d.assignments.forEach((id, slot) => { if (!d.discoveries[id]) rows.push(`<article class="entry unknown"><img alt="" src="${this.icons[slot]}"><div><h3>Unknown</h3><p>${cap(BOTTLE_DESIGNS[slot].label)}. ${times(d.consumed[id] ?? 0)}${d.consumed[id] ? ', not yet identified' : ''}.</p></div></article>`); });
    $('jlist').innerHTML = rows.join('');
  }
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
