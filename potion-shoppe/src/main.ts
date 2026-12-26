import * as THREE from 'three';
import type { Direction } from './character/animator';
import { Debris } from './character/debris';
import { Figure, Veil, solidity, type Wardrobe } from './character/figure';
import { GARMENT_LINES, LINES, OUTFIT_LINES, TOP_LINES, TROUSER_LINES, cappedNote, onLinger, onOnset, onSettled, truthful, type Beat, type LookAt, type Mood, type PoseName } from './character/reactions';
import { SOLE, Tessa } from './character/tessa';
import { toonGlobals } from './character/toon';
import { ADDED, COMBOS, MULTIPLIED, byId } from './sim/catalog';
import { GARMENTS, GARMENT_NAMES, type GarmentId } from './sim/garments';
import { ballOf, footSize, handSize, headOn } from './sim/ball';
import { touches } from './sim/brews';
import { DIALS, capture, restOf, surprise, type Tuning } from './sim/sandbox';
import { BODY_LIB, BODY_SKIN } from './character/body';
import { Tethers } from './character/tethers';
import { outfitById, type OutfitId } from './sim/outfits';
import { PER_SHELF, SCENE_KEY, SaveFile, type Store } from './sim/save';
import { DRINK_LENGTH, HEAD_SPAN, LANDMARKS, SWALLOW_AT, Simulation, formatHeight, type Shape } from './sim/simulation';
import { Interface } from './ui/ui';
import { BOTTLE_DESIGNS, Bottle } from './world/bottles';
import { cracks, radial } from './world/paint';
import { COOKING } from './world/cauldron';
import { CAULDRON, HALF_W, SHELF_SCALE, Shop, WALL_Z } from './world/shop';
import { EFFECTS, Sound, type Effect } from './world/sound';
import { Voice } from './world/voice';
import { Quality } from './world/quality';
import { StageCamera } from './world/stage-camera';

const { clamp, smoothstep, lerp, damp } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const canvas = document.getElementById('stage') as HTMLCanvasElement;

async function start() {
  const renderer = new THREE.WebGLRenderer({ stencil: true, canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const [tessa] = await Promise.all([Tessa.load(), document.fonts?.ready]);

  // ---------------------------------------------------------------- scene
  const scene = new THREE.Scene(), shop = new Shop(), stage = new StageCamera(), her = new Figure(tessa), { animator } = her, debris = new Debris(radial('rgba(60,20,8,.62)', 'rgba(60,20,8,0)')), veil = new Veil();
  scene.add(shop.group, tessa.group, debris.group, new THREE.AmbientLight('#f3e6ee', Math.PI * .74));
  const sun = new THREE.DirectionalLight('#fff3dc', Math.PI * .36); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .020; scene.add(sun, sun.target);
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial('rgba(214,226,255,.75)', 'rgba(170,196,255,0)'), transparent: true, depthWrite: false, opacity: 0 })); scene.add(aura);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial('rgba(255,255,255,1)', 'rgba(235,244,255,0)'), transparent: true, depthWrite: false, depthTest: false, opacity: 0 })); flash.renderOrder = 10; scene.add(flash);
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: radial('rgba(60,20,8,.62)', 'rgba(60,20,8,0)'), transparent: true, depthWrite: false })); contact.position.y = .006; contact.renderOrder = 1; scene.add(contact);
  /** Where each foot meets the floor. */
  const soles = (['L', 'R'] as const).map((S) => { const m = new THREE.Mesh(contact.geometry, new THREE.MeshBasicMaterial({ map: radial('rgba(36,10,6,.95)', 'rgba(36,10,6,0)'), transparent: true, depthWrite: false })); m.position.y = .007; m.renderOrder = 1; m.name = S; scene.add(m); return m; });
  const crack = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: cracks(), transparent: true, depthWrite: false, opacity: 0 })); crack.position.y = .008; crack.renderOrder = 1; scene.add(crack);
  /** Double Trouble: a second Tessa who keeps the shape she had when she appeared and makes up her own mind. */
  let twin: { figure: Figure; shape: Shape; wardrobe: Wardrobe; dir: Direction; next: number; born: number } | null = null, spare: Figure | null = null, calling = false;

  // ---------------------------------------------------------------- state
  let store: Store | null = null; try { store = window.localStorage; } catch { /* storage blocked: play without saving */ }
  const save = new SaveFile(store), sim = new Simulation(save.data.seed ^ Date.now());
  // The scene is taken out of storage while it loads and put back once it has run for a moment, so a scene that cannot be shown can never keep the game from opening.
  let kept: string | null = null, resumed = false; try { kept = store?.getItem(SCENE_KEY) ?? null; store?.setItem(SCENE_KEY, ''); } catch { /* play without it */ } resumed = sim.resume(kept) && sim.touched;
  let keptAt = 0; const keepScene = () => { if (clock < 1) return; keptAt = clock; try { if (sim.touched || sim.stance !== 'stand') store?.setItem(SCENE_KEY, JSON.stringify(sim.snapshot())); else store?.setItem(SCENE_KEY, ''); } catch { /* full or refused */ } };
  addEventListener('pagehide', keepScene);
  const prefersCalm = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => save.data.settings.calm || prefersCalm.matches;
  let queue: (Beat & { at: number; /** The pose has been struck; only the words are still to come. */ only?: boolean })[] = [], beat: (Beat & { until: number }) | null = null, clock = 0, idleAt = 8, wobble = 0;
  let recover: { from: Shape; lift: number; at: number } | null = null;
  const pieceName = (g: GarmentId) => outfitById[sim.outfit].names?.[g] ?? GARMENT_NAMES[g];
  const putOn = (id: OutfitId) => { sim.outfit = id; tessa.wear(id); debris.clear(); shedding.length = 0; };
  const tethers = new Tethers(); scene.add(tethers.group);
  const shedding: GarmentId[] = []; let turn = 0, garmentTalk = -9, saidAt = -9;
  const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
  const play = (beats: Beat[], replace = true) => { if (replace) queue = []; for (const b of beats) queue.push({ ...b, at: clock + b.after }); idleAt = clock + 9; };
  const quip = (line: string, mood: Mood, pose?: PoseName, look: LookAt = 'player', hold = 2.6) => play([{ after: 0, hold, mood, pose, look, line }]);

  const sound = new Sound(), voice = new Voice(sound); sound.on = save.data.settings.sound; voice.on = save.data.settings.speak; let heard: { size: number; fill: number } | null = null;
  for (const t of ['pointerup', 'keydown', 'touchend'] as const) addEventListener(t, () => { sound.wake(); if (voice.on && sound.on) voice.load(); }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { voice.stop(); keepScene(); } });
  /** What each kind of change sounds like as it begins. */
  const ONSET: Partial<Record<string, Effect>> = { buoyancy: 'whoosh', gravity: 'whoosh', spring: 'boing', rubber: 'boing', stone: 'stone', crystal: 'crystal', glow: 'crystal', wings: 'flutter', fur: 'rustle', hair: 'rustle', cat: 'pop', double: 'pop', gel: 'splash', flat: 'page', fade: 'warp', tempo: 'warp', room: 'warp' };

  /** Where the sandbox dials were put, until something else changes her. */
  let wish: Tuning = {}, remarked = -9, nudged = false;
  const real = () => ({ open: sim.damage.roof, on: (g: GarmentId) => sim.has(g) && !sim.garments[g].broken, outfit: sim.outfit });
  const remark = () => { if (clock < remarked + 3.5 || sim.drinking) return; remarked = clock; const s = { ...sim.shape(), ...wish } as Shape, m = truthful(onLinger(s, sim.height(s), pick), real()); if (m) play([{ ...m, after: .35 }]); };
  const ui = new Interface(save, {
    pose(p) { const why = sim.pose(p); if (!why) { recover = null; idleAt = clock + 5; play([{ after: 0, hold: .1, mood: 'curious', pose: 'rest', look: 'player', line: '' }]); } return why; },
    opened() { photograph(); stockPage(); ui.refresh(); },
    dials: {
      read: (c) => wish[c] ?? sim.shape()[c],
      set(d, v) { wish[d.channel] = v; sim.tune(d.channel, v); if (d.channel === 'double' && v > .05) fetchTwin(); recover = null; idleAt = clock + 6; },
      done() { wobble = Math.max(wobble, .4); remark(); },
      surprise() { const v = surprise(); wish = { ...v }; sim.become(v); recover = null; sound.play('pop'); wobble = 1; remark(); },
      reset() { wish = Object.fromEntries(DIALS.flatMap((g) => g.dials.map((d) => [d.channel, restOf(d.channel)]))); sim.become({}); recover = null; sound.play('sparkle'); },
      keep() { const v = capture(sim.shape()), n = save.data.looks.length + 1; if (!Object.keys(v).length) return 'She is her ordinary self, so there is nothing to save.'; if (n > 24) return 'There is room for 24 looks. Remove one first.'; const used = new Set(save.data.looks.map((l) => l.name)); let k = n; while (used.has(`Look ${k}`)) k++; save.data.looks.push({ name: `Look ${k}`, values: v }); save.write(); return `Saved as Look ${k}`; },
      load(i) { const v = save.data.looks[i]?.values; if (!v) return; wish = { ...v }; if ((v.double ?? 0) > .05) fetchTwin(); sim.become(v); recover = null; sound.play('pop'); wobble = 1; remark(); },
      drop(i) { save.data.looks.splice(i, 1); save.write(); },
    },
    select(slot) {
      if (slot === ui.slot) return;
      const page = ui.page; ui.slot = slot; if (ui.page !== page) { if (sim.drinking) { ui.slot = fetched ?? slot; return; } stockPage(); } ui.refresh(); shop.select(slot % PER_SHELF); sound.play('clink'); idleAt = clock + 9;
      if (!sim.drinking && !sim.isChanging()) quip(pick(save.isKnown(save.potionAt(slot)!) ? LINES.selectKnown : LINES.selectUnknown), pick<Mood>(['nervous', 'apprehensive', 'curious']), 'think', 'bottle', 3);
      if (Math.random() < .55) ui.hush();
    },
    drink() { if (sim.drink(save.potionAt(ui.slot)!, save.doses[ui.dose].amount)) { fetched = ui.slot; recover = null; } },
    brew(a, b, finish) {
      if (cooking) return; const made = save.brew(a, b, finish), slot = save.slotOf(made.id); cooking = { ...made, at: clock + COOKING };
      shop.cauldron.brew(BOTTLE_DESIGNS[save.slotOf(a)], BOTTLE_DESIGNS[save.slotOf(b)], BOTTLE_DESIGNS[slot]); ui.brewing(true); sound.play('pour', { delay: .55 }); sound.play('splash', { delay: 1.1 }); if (stage.turned) { if (calm()) stage.front(); else stage.recenter(); }
      if (!sim.drinking) quip(pick(LINES.brewing), 'nervous', 'guard', 'cauldron', COOKING);
    },
    neutralize() {
      const from = sim.shape(), lift = sim.lift(from), before = sim.effects.length; sim.neutralize(); debris.release();
      if (before) recover = { from, lift, at: clock };
    },
    rebuild() { if (!sim.restoreRoom()) { quip(LINES.tooTall[0], 'embarrassed', 'clasp', 'up'); return 'Tessa is still too tall for the ceiling. Use the Neutralizer first.'; } shop.restore(); quip(LINES.rebuilt[0], 'embarrassed', 'clasp', 'up'); return 'The room is as good as new.'; },
    mend(g) {
      const list = g === 'all' ? sim.damaged() : [g], done: GarmentId[] = [], stuck: GarmentId[] = []; for (const x of list) (sim.mend(x) === 'mended' ? done : stuck).push(x); for (const x of done) debris.clear(x); if (done.length && !sim.damaged().length) mendedAll = true;
      if (done.length) quip(pick(LINES.mended), 'relieved', 'clasp', 'self'); else if (stuck.length) quip(LINES.tooBigToMend[0], 'embarrassed', 'clasp', 'self');
      const names = (a: GarmentId[]) => a.map((x) => pieceName(x).toLowerCase()).join(', ');
      return [done.length > 3 && !stuck.length ? 'All her clothes are mended.' : done.length ? `Mended: ${names(done)}.` : '', stuck.length ? `Too tight to mend at her current size: ${names(stuck)}.` : ''].join(' ').trim() || 'Nothing needs mending.';
    },
    wardrobe: () => sim.damaged().map((id) => { const s = sim.garments[id]; return { id, name: pieceName(id), state: s.broken ? 'broken' : s.tear > .55 ? 'badly torn' : s.tear > 0 ? 'split seam' : 'holes at the toes' }; }),
    wear(id) {
      const r = sim.wear(id); if (r === 'busy') return 'Let her finish drinking first.';
      if (r === 'tooBig') { quip(pick(LINES.noFit), 'embarrassed', 'clasp', 'self'); return `${outfitById[id].name} would not fit at her current size or shape. Take the Neutralizer first.`; }
      if (r === 'changed') { putOn(id); save.data.settings.outfit = id; save.write(); flashAt = clock; wobble = .25; quip(OUTFIT_LINES[id], id === 'witch' ? 'relieved' : 'embarrassed', 'clasp', 'self'); }
      return '';
    },
    resetScene() { sim.neutralize(); sim.restoreRoom(); shop.restore(); sim.pose('stand'); sim.freshen(); debris.clear(); recover = null; return 'Tessa, her clothes and the room are restored. Your journal is untouched.'; },
    newJournal() { cooking = null; ui.brewing(false); save.reset(); sim.neutralize(); sim.restoreRoom(); shop.restore(); sim.pose('stand'); sim.freshen(); debris.clear(); recover = null; ui.slot = 2; stockPage(); shop.select(2); ui.refresh(); },
    settingsChanged() {
      const spoke = voice.on; voice.on = save.data.settings.speak; if (!save.data.settings.sound || !voice.on) voice.stop(); sound.set(save.data.settings.sound); if (voice.on && sound.on) voice.load();
      if (voice.on && !spoke) quip(pick(save.isKnown(save.potionAt(ui.slot)!) ? LINES.selectKnown : LINES.selectUnknown), 'nervous', 'clasp', 'player');
    },
    // Keys zoom toward her face; pinches and wheels zoom wherever the pointer is.
    zoom(k) { const h = her.head.clone().project(stage.camera), t = k > 1 ? .5 : 0; stage.pinch(k, h.x, h.y, -h.x * t, (.02 - h.y) * t); },
    turn(yaw, rise) { if (yaw || rise) { stage.grab(); stage.drag(yaw, rise, 1); stage.release(false); } else if (calm()) stage.front(); else stage.recenter(); },
  });
  let fetched: number | null = null, cooking: { id: string; fresh: boolean; at: number } | null = null, lastYaw = 0, walked = sim.turned;
  const stockPage = () => shop.stock(Array.from({ length: PER_SHELF }, (_, i) => { const n = ui.page * PER_SHELF + i; return save.potionAt(n) && !(cooking?.fresh && save.potionAt(n) === cooking.id) ? BOTTLE_DESIGNS[n] : undefined; }));
  { let last = { rack: -9, shove: -9, door: -9 }; shop.onKnock = (what, force) => { if (clock < last[what] + (what === 'shove' ? .32 : .16)) return; last[what] = clock; if (what === 'rack') for (let i = 0; i < 5; i++) sound.play('clink', { delay: i * .07 + Math.random() * .05, gain: .35 + .5 * force, size: .6 + Math.random() }); else if (what === 'shove') { sound.play('thud', { gain: .25 + .3 * force, size: 1.6 }); sound.play('clink', { gain: .3, delay: .05, size: .8 }); } else sound.play('thud', { gain: .3 + .4 * force, size: 1.1 }); }; }
  putOn(resumed ? sim.outfit : save.data.settings.outfit); shop.select(ui.slot); const photograph = () => ui.setIcons(...renderIcons(renderer, save.filled)); photograph();
  play([{ after: .9, hold: 4.2, mood: 'nervous', pose: 'think', look: 'bottle', line: resumed && sim.tuned || sim.effects.length ? pick(LINES.stillChanged) : sim.damage.beam ? pick(LINES.stillBroken) : Object.keys(save.data.discoveries).length ? pick(LINES.returning) : LINES.opening[0] }]);

  // ---------------------------------------------------------------- picking
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  const atCauldron = (e: PointerEvent) => { if (!shop.shelvesShown) return false; ptr.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(ptr, stage.camera); return ray.intersectObject(shop.cauldron.hit, false).length > 0; };
  const slotAt = (e: PointerEvent) => { if (!shop.shelvesShown) return undefined; ptr.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(ptr, stage.camera); const i = ray.intersectObjects(shop.slots.filter((s) => s.filled).map((s) => s.hit), false)[0]?.object.userData.slot as number | undefined; return i === undefined ? undefined : ui.page * PER_SHELF + i; };
  // One finger turns the camera, two pinch to zoom and slide the view, and a press that stays put picks a bottle.
  let lookedAround = false; const fingers = new Map<number, { x: number; y: number }>(); let hold: { id: number; x: number; y: number; px: number; py: number; t: number; moved: boolean } | null = null, pinching = false;
  const grip = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / innerWidth - 1, y: 1 - (a.y + b.y) / innerHeight, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }; };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || fingers.size > 1) return; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.setPointerCapture(e.pointerId);
    if (fingers.size === 2) { pinching = true; hold = null; stage.grab(); return; }
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, t: e.timeStamp, moved: false };
  });
  canvas.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId); if (!f) { if (e.pointerType === 'mouse' && !fingers.size) canvas.classList.toggle('pick', slotAt(e) !== undefined || atCauldron(e)); return; }
    if (pinching) { lookedAround = true; if (fingers.size < 2) return; const a = grip(); f.x = e.clientX; f.y = e.clientY; const b = grip(); const c = near(a.x, a.y, b.d / a.d); stage.pinch(b.d / a.d, c.x, c.y, b.x - a.x, b.y - a.y); return; }
    f.x = e.clientX; f.y = e.clientY; if (e.pointerId !== hold?.id) return;
    if (!hold.moved) { if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) < 8) return; hold.moved = true; stage.grab(); canvas.classList.add('turning'); hold.px = e.clientX; hold.py = e.clientY; hold.t = e.timeStamp; return; }
    lookedAround = true; const span = Math.min(innerWidth, 900) * Math.sqrt(Math.max(1, stage.zoom)); stage.drag(-(e.clientX - hold.px) / span * Math.PI * 1.15, (e.clientY - hold.py) / Math.min(innerHeight, 700) * 1.1, (e.timeStamp - hold.t) / 1000); hold.px = e.clientX; hold.py = e.clientY; hold.t = e.timeStamp;
  });
  const letGo = (e: PointerEvent) => {
    if (!fingers.delete(e.pointerId)) return;
    if (pinching) { if (!fingers.size) { pinching = false; stage.release(false); } return; }      // the finger left behind does nothing until it lifts
    if (e.pointerId !== hold?.id) return; const h = hold; hold = null; canvas.classList.remove('turning');
    if (h.moved) stage.release(!calm() && e.type === 'pointerup' && e.timeStamp - h.t < 90); else if (e.type === 'pointerup') { const s = slotAt(e); if (s !== undefined) { if (s !== ui.slot) pickSlot(s); } else if (atCauldron(e)) ui.openBrewing(); }
  };
  canvas.addEventListener('pointerup', letGo); canvas.addEventListener('pointercancel', letGo);
  // Trackpad pinches arrive as a wheel with Ctrl held, in much smaller steps.
  /** Coming closer with the pointer beside her, or under or over her, holds on to her rather than to the bare floor. */
  function near(x: number, y: number, k: number) {
    if (k <= 1) return { x, y }; const h = her.head.clone().project(stage.camera), f = V(her.head.x, sim.lift(), her.head.z).project(stage.camera), w = innerWidth / innerHeight, on = clamp(y, Math.min(h.y, f.y), Math.max(h.y, f.y)), off = Math.hypot((x - h.x) * w, y - on);
    return h.z < 1 && Math.abs(h.x) < 1 && Math.abs(on) < 1 && off < .5 ? { x: h.x, y: on } : { x, y };
  }
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); lookedAround = true; const step = clamp(e.deltaY * (e.deltaMode ? 30 : 1) * (e.ctrlKey ? .010 : .0016), -.5, .5); const c = near(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2, Math.exp(-step)); stage.pinch(Math.exp(-step), c.x, c.y); }, { passive: false });
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault());      // Safari's own page zoom
  const pickSlot = (s: number) => (document.querySelectorAll('#inventory button')[s % PER_SHELF] as HTMLButtonElement).click();

  /** Everything mended at once, noted here because it is asked for from the menu and leaves no event. */
  let mendedAll = false;
  function handleEvents() {
    const seen = { dose: 0, roof: false, sat: false, calmed: false };
    for (const e of sim.drainEvents()) {
      if (e.type === 'swallow') seen.dose = Math.max(seen.dose, e.dose); else if (e.type === 'damage') seen.roof ||= e.part === 'roof'; else if (e.type === 'posture') seen.sat ||= e.change === 'sat'; else if (e.type === 'neutralized') seen.calmed ||= e.hadEffects;
      else if (e.type === 'garment' && e.stage === 'broken' && GARMENTS.every((g) => !sim.has(g) || sim.garments[g].broken)) save.ruin(sim.outfit);
      const shape = sim.shape(), known = 'potion' in e && save.isKnown(e.potion), ctx = { first: !known, shape, height: sim.height(shape), dose: 'dose' in e ? e.dose : 0, pick };
      switch (e.type) {
        case 'drinkStart': sound.play('cork', { delay: .72 }); sound.play('gulp', { delay: SWALLOW_AT - .35, size: shape.scale }); queue = []; beat = null; ui.hush(); if (touches(byId[e.potion].effect).includes('double')) fetchTwin(); break;
        case 'swallow': wish = {};
          save.recordSwallow(e.potion);
          if (known && save.known === 1 && !nudged) { nudged = true; ui.notice('The other bottles are still a mystery. Choose any of them to try it.', 5600); }
          if (byId[e.potion].effect.kind === 'delayNext') play([{ after: 1, hold: 3, mood: 'suspicious', pose: 'think', look: 'self', line: known ? LINES.slowKnown[0] : LINES.hush[0] }]);
          else if (e.potion === '44') play([{ after: 1, hold: 3, mood: 'suspicious', pose: 'think', look: 'self', line: known ? LINES.doubleKnown[0] : LINES.hush[0] }]);
          else if (e.delayed > 0) play([{ after: .9, hold: 2.2, mood: 'suspicious', pose: 'think', look: 'self', line: LINES.hush[0] }, { after: 4.6, hold: 3, mood: 'nervous', pose: 'guard', look: 'side', line: LINES.late[1] }, { after: 9, hold: 3, mood: 'nervous', pose: 'guard', look: 'self', line: LINES.late[0] }]);
          break;
        case 'onset': { const c = touches(byId[e.potion].effect).find((x) => ONSET[x]); if (c) sound.play(ONSET[c]!, { size: shape.scale }); }
          wobble = ['01', '02', '03', '04', '05', '07', '08', '10', '11', '13', '15', '16', '21', '26', '36'].includes(e.potion) ? 1 : .4; play(truthful(onOnset(e.potion, { ...ctx, height: sim.height(shape) * (e.potion === '01' ? 1 + e.dose : 1) }), real())); break;
        case 'observed':
          if (save.discover(e.potion, e.dose)) {
            sound.play('chime'); firstSeen.add(e.uid); ui.notice(`New journal entry: ${byId[e.potion].name}`); if (save.known === 1 && !lookedAround) ui.notice(matchMedia('(pointer: coarse)').matches ? 'Swipe to walk around Tessa. Pinch to come closer.' : 'Drag to walk around Tessa. Scroll to come closer.', 5600); const more = save.unlock();
            if (more) { sound.play('shelf', { delay: .45 }); photograph(); stockPage(); ui.notice(`${more} new bottles have turned up. Shelf ${ui.ownPages} is open.${save.known === 35 ? ' You can now drink concentrated doses.' : ''}`, 5200); quip(LINES.shelf[0], 'curious', 'clasp', 'shelf'); }
            ui.refresh();
          }
          break;
        case 'burst': wobble = 1; shop.knock(.12 * Math.min(4, e.index)); sound.play('pop', { size: shape.scale }); if (e.index > 1 && e.index < 5) play([{ after: .1, hold: 1.6, mood: (['surprised', 'concerned', 'panicked'] as Mood[])[e.index - 2], pose: 'balance', look: 'self', line: LINES.bursts[e.index - 2] }]); break;
        case 'settled': wobble = Math.max(wobble, .3); play(truthful(onSettled(e.potion, { ...ctx, first: firstSeen.has(e.uid) }), real()), true); break;
        case 'capped': ui.notice(cappedNote(e.channel), 5200); break;
        case 'combo': { const c = COMBOS.find((x) => x.id === e.id)!; if (save.combine(e.id)) { sound.play('secret'); ui.notice(`Secret combination: ${c.name}`, 4600); } play([{ after: .3, hold: 2.6, mood: 'surprised', pose: 'guard', look: 'self', line: pick(LINES.combo) }], false); break; }
        case 'noTarget': sound.play('nothing'); ui.notice(e.reason, 5200); play([{ after: .4, hold: 2.8, mood: 'confused', pose: 'think', look: 'self', line: pick(LINES.noTarget) }]); break;
        case 'cured': sound.play('sparkle'); firstSeen.clear(); fetched = ui.slot; debris.clear(); shedding.length = 0; wobble = .3; flashAt = clock; play([{ after: .1, hold: 3, mood: 'relieved', pose: 'clasp', look: 'self', line: LINES.cured[0] }]); break;
        case 'garment': {
          if (e.stage === 'broken') shedding.push(e.id); sound.play(e.stage !== 'broken' || !['belt', 'bootL', 'bootR', 'capelet'].includes(e.id) ? 'rip' : 'snap', { size: shape.scale, gain: e.stage === 'broken' ? 1 : .55 }); if (e.stage === 'broken' && e.id === 'belt') sound.play('buckle', { delay: .12 });
          // She finishes what she is saying first. A seam that was only starting to go is old news by then.
          const wait = Math.max(.05, saidAt + 1.9 - clock); if (clock > garmentTalk + (e.stage === 'broken' ? 2.2 : 3.2) && (e.stage !== 'split' || wait < .3)) { garmentTalk = clock + wait; const l = e.id === 'tights' && outfitById[sim.outfit].bareToes ? { toes: undefined, ...TROUSER_LINES } : e.id === 'turtleneck' && sim.outfit === 'field' ? { toes: undefined, ...TOP_LINES } : GARMENT_LINES[e.id]; play([{ after: wait, hold: 2.3, mood: e.stage === 'broken' ? 'mortified' : e.stage === 'toes' ? 'embarrassed' : 'nervous', pose: e.id === 'skirt' || e.id === 'tights' ? 'holdSkirt' : e.id.startsWith('boot') ? 'balance' : 'guard', look: e.id.startsWith('boot') || e.stage === 'toes' ? 'floor' : e.id === 'hat' ? 'up' : 'self', line: e.stage === 'broken' ? pick(l.broken) : e.stage === 'toes' ? l.toes : l.split }], false); }
          break;
        }
        case 'damage': sound.play('crack', { gain: e.part === 'beam' ? .8 : 1.1, size: 2 }); for (let i = 0; i < (e.part === 'beam' ? 3 : 8); i++) sound.play('thud', { delay: .55 + i * .19 + Math.random() * .12, size: 1.2 + Math.random() * 3, gain: .9 - i * .07 });
          if (e.part !== 'roof') play([{ after: 0, hold: 1.6, mood: 'panicked', pose: 'guard', look: 'up', line: e.part === 'beam' ? LINES.beam[0] : LINES.ceiling[0] }]);
          break;
        case 'posture': if (e.change === 'sat') play([{ after: .1, hold: 2.6, mood: 'apprehensive', pose: 'balance', look: 'up', line: pick(LINES.duckDown) }, { after: .1, hold: 3.4, mood: 'nervous', pose: 'brace', look: 'up', line: '' }]);
          else if (e.change === 'failed') play([{ after: .05, hold: 2.4, mood: 'panicked', pose: 'brace', look: 'up', line: pick(LINES.noUse) }]); else play([{ after: .3, hold: 2.4, mood: 'relieved', pose: 'balance', look: 'up', line: pick(LINES.standAgain) }]); break;
        case 'neutralized': wish = {}; ui.renderDials(); sound.play('sparkle'); firstSeen.clear(); fetched = null; wobble = .5; flashAt = clock;
          if (e.hadEffects) quip(recover ? pick(sim.damaged().length ? (Math.abs(Math.log(sim.height(recover.from) / sim.height(sim.shape()))) > .08 ? LINES.tornRelief : [LINES.tornRelief[0]]) : LINES.relief) : LINES.putDown[0], 'relieved', 'clasp', 'self', 2.8); else quip(LINES.notNeeded[0], 'confused', undefined, 'player', 2.4);
      }
    }
    const shape = sim.shape(), got = save.earn({ shape, height: sim.height(shape), working: sim.effects.filter((e) => !e.ending).length, ...seen, mended: mendedAll }); mendedAll = false;
    for (const a of got) if (!a.id.startsWith('combo-')) ui.notice(`Achievement: ${a.name}`, 2800);      // a combination has had its own notice
  }
  const firstSeen = new Set<number>(); let flashAt = -9;

  // ---------------------------------------------------------------- frame
  const quality = new Quality();
  const dir: Direction = { pose: 'rest', mood: 'neutral', look: V(0, 1.4, 5), talking: false, tip: 0, wobble: 0, calm: false, duck: 0 };
  const holdPos = V(), holdQ = new THREE.Quaternion(), rootM = new THREE.Matrix4(); let talkUntil = 0, lastW = 0, lastH = 0;

  let firm = 0, risen = 0;
  function frame(dt: number, draw = true) {
    clock += dt; { const d = stage.yaw - lastYaw; lastYaw = stage.yaw; walked += Math.atan2(Math.sin(d), Math.cos(d)); sim.observe(walked, Math.cos(stage.yaw) < -.2); } sim.advance(dt); handleEvents(); if (clock > keptAt + 4) keepScene();
    if (cooking && clock >= cooking.at && !sim.drinking) {
      const { id, fresh } = cooking, slot = save.slotOf(id); cooking = null; sound.play('puff'); if (fresh) sound.play('brewed', { delay: .3 }); if (fresh) photograph(); ui.slot = slot; stockPage(); shop.select(slot % PER_SHELF); ui.brewing(false); ui.refresh();
      ui.notice(save.isKnown(id) ? `${byId[id].name} again. Recipe added to the journal.` : fresh ? 'A new brew. It is on your own shelf, ready to try.' : 'The same mystery brew. It turns out there is more than one way to make it.', 4600); quip(pick(fresh ? LINES.brewed : LINES.rebrewed), fresh ? 'nervous' : 'curious', 'think', 'cauldron');
    }
    const exact = sim.shape(); let shape = exact, lift = sim.lift(exact);
    if (recover) { // purely visual: simulation is already at baseline
      const k = calm() ? 1 : smoothstep(clock - recover.at, 0, .55);
      if (k >= 1) recover = null; else { shape = { ...exact, hairColor: recover.from.hairColor, eyeColor: recover.from.eyeColor, colorMix: recover.from.colorMix * (1 - k) }; for (const c of MULTIPLIED) shape[c] = recover.from[c] * Math.pow(exact[c] / recover.from[c], k); for (const c of ADDED) shape[c] = recover.from[c] * (1 - k); shape.outfit = recover.from.outfit; shape.outfitMix = recover.from.outfitMix * (1 - k); lift = recover.lift * (1 - k); }
    }
    risen = recover || lift <= risen ? lift : risen + (lift - risen) * (1 - Math.exp(-4 * dt)); lift = risen;      // when what held her down breaks, she floats up rather than jumping there
    { const size = shape.scale, fill = shape.inflate + shape.plump + shape.heft * .6 + shape.muscle * .5; if (dt > .001) { sound.update(dt, size, heard ? Math.log2(size / heard.size) / dt : 0, heard ? (fill - heard.fill) / dt : 0, shop.cauldron.busy ? 1 : 0); heard = { size, fill }; } }
    const S = shape.scale, bob = lift > 0 ? Math.sin(clock * 1.5) * Math.min(.035 * S, lift * .4) * (calm() ? .3 : 1) : 0;

    // direction: drinking overrides reaction beats, which override idling
    const due = queue.filter((b) => b.at <= clock); queue = queue.filter((b) => b.at > clock);
    for (const b of due) {
      const left = b.line ? voice.left : 0; if (!b.only) beat = { ...b, until: clock + b.hold }; if (!b.line) continue;
      if (left > .05 && left < (b.mood === 'panicked' ? .35 : 2.6) && !b.only) { queue.push({ ...b, at: clock + left + .12, only: true }); continue; }   // she finishes what she was saying before she goes on, unless she is startled
      saidAt = clock; const long = voice.say(b.line, shape.scale, shape.tempo); ui.say(b.line, long); talkUntil = clock + (long || Math.min(2.4, .5 + b.line.length * .045));
    }
    dir.voice = voice.update(dt, shape.scale, shape.tempo); if (beat && beat.until < clock) beat = null;
    wobble = Math.max(0, wobble - dt * .22); const changing = sim.isChanging(); let look: LookAt = 'player';
    dir.pose = 'rest'; dir.mood = 'neutral'; dir.tip = dir.dread = dir.wince = 0; dir.wobble = changing ? wobble : wobble * .5; dir.calm = calm(); dir.talking = dir.voice !== null || clock < talkUntil;
    const d = sim.drinking, t = d ? sim.time - d.startedAt : 0;
    if (d) {
      const sip = t > .95 && t < 2.05; dir.pose = sip ? 'sip' : t < 2.35 ? 'hold' : 'rest'; dir.tip = smoothstep(t, 1.25, 1.6) * (1 - smoothstep(t, 1.95, 2.1)); dir.mood = t > 1.2 && t < 2.15 ? 'drinking' : t < .55 ? 'apprehensive' : 'nervous'; look = t < .5 ? 'bottle' : t < 1.2 ? 'hands' : 'self'; dir.talking = false;
      dir.dread = smoothstep(t, .35, .75) * (1 - smoothstep(t, .95, 1.2)); dir.wince = smoothstep(t, 2.0, 2.2) * (1 - smoothstep(t, 2.35, 2.7));
    } else if (beat) { dir.pose = beat.pose ?? 'rest'; dir.mood = beat.mood; look = beat.look ?? 'player'; }
    else if (sim.pending.length) { dir.mood = 'nervous'; dir.pose = 'guard'; look = Math.sin(clock * .9) > 0 ? 'self' : 'side'; }
    else {
      if (clock > idleAt) { const mind = sim.ducking && Math.random() < .5 ? { after: 0, hold: 3, mood: 'apprehensive' as Mood, pose: 'brace' as PoseName, look: 'up' as LookAt, line: pick(LINES.sitting) } : Math.random() < .55 ? truthful(onLinger(shape, sim.height(shape), pick), real()) : null, o = pick<[PoseName, LookAt, Mood]>([['clasp', 'side', 'nervous'], ['think', 'bottle', 'curious'], ['clasp', 'player', 'neutral'], ['guard', 'shelf', 'apprehensive'], ['hairLock', 'floor', 'embarrassed'], ['hairLock', 'side', 'nervous'], ['rest', 'door', 'apprehensive'], ...(shape.hands > 1.3 ? [['inspectHands', 'hands', 'embarrassed'] as [PoseName, LookAt, Mood]] : []), ...(shape.scale > 1.8 ? [['guard', 'up', 'nervous'] as [PoseName, LookAt, Mood]] : [])]); play([mind ?? { after: 0, hold: 3.4, mood: o[2], pose: o[0], look: o[1] }]); }
      if (lift > .02) dir.pose = 'balance';
      else { const w = tessa.visibleGarments; if (dir.pose === 'rest' && !(shape.outfit === 'summer') && (!w.turtleneck || !(w.skirt || (w.tights && !sim.has('skirt'))))) { dir.pose = !w.turtleneck ? 'guard' : 'clasp'; dir.mood = 'embarrassed'; } }
    }
    // Crooked weight reads through posture: big hands and long legs keep her a little off balance.
    turn = calm() ? Math.round(smoothstep(shape.gravity, .30, .48)) : damp(turn, smoothstep(shape.gravity, .30, .48), 3.4, dt); if (turn < .0005) turn = 0; else if (turn > .9995) turn = 1;
    const footing = sim.footing(shape), room = shape.room, sunk = turn > .02 ? 0 : sim.sunk(shape), eye = turn > .5 ? footing - 1.5 * S : (1.5 - sunk) * S + lift;
    if (shape.room !== shop.room) shop.setRoom(shape.room); shop.widen(S);
    switch (look) {
      case 'bottle': case 'shelf': shop.slots[look === 'shelf' ? (ui.slot + 6) % PER_SHELF : ui.slot % PER_SHELF].anchor.getWorldPosition(dir.look); dir.look.y += .1; dir.look.z += 3.0; break;
      case 'cauldron': dir.look.set(CAULDRON[0] * room, .9 * room, CAULDRON[1] * room + 3.6); break;
      case 'door': dir.look.set(-2.07, 1.9, -1.4); if (S > 2.2) dir.look.y = 2.1; dir.look.z += 1.6; break;
      case 'bug': shop.oddments.bug.getWorldPosition(dir.look); break;
      case 'floor': dir.look.set(.12 * S, lift, .95 * S); break;
      case 'hands': dir.look.set(0, eye - .30 * S, .62 * S); break;
      case 'self': dir.look.set(-.10 * S, eye - .75 * S, .85 * S); break;
      case 'up': dir.look.set(.5, Math.max(eye + 1.0 * S, 3), 1.7 * S); break;
      case 'side': dir.look.set(-1.3 * S, eye - .35 * S, 1.5 * S); break;
      default: dir.look.copy(stage.toward).multiplyScalar(Math.max(3.67 * S, .5)); dir.look.y = stage.camera.position.y * .35 + eye * .65;
    }

    const roomAbove = turn > 0 ? 1e3 : (!sim.damage.beam ? LANDMARKS.beam * room : !sim.damage.ceiling ? LANDMARKS.ceiling * room : 1e3) - lift - bob;
    dir.posture = turn > .02 ? undefined : sim.posture; dir.stance = turn > .02 || shape.inflate > .3 || shape.plump > .3 ? 'stand' : sim.stance;
    dir.duck = (sim.height(shape) / S - sunk + SOLE * footSize(shape.feet) + .19) - roomAbove / S;            // room for her head and most of the hat
    // One broken piece is cut loose per frame, so several giving way at once never stalls the picture.
    const loose = shedding.shift(); if (loose && sim.garments[loose].broken && tessa.visibleGarments[loose]) debris.shed(tessa, loose, S, V(0, .9 * S + lift, 0));
    const wardrobe = Object.fromEntries(GARMENTS.map((g) => [g, { tear: sim.garments[g].tear, broken: sim.garments[g].broken && !shedding.includes(g), taut: sim.tautness(g, shape), toes: sim.garments[g].toes }])) as Wardrobe;
    her.update(dt, shape, wardrobe, dir, { x: 0, lift: lift + bob, turn, footing, headroom: roomAbove, wingroom: sim.damage.roof ? 1e3 : Math.min(roomAbove, (LANDMARKS.ceiling + .5) * room - lift - bob), behind: sim.damage.roof ? 1e3 : -WALL_Z * room - .1, beside: sim.damage.roof ? 1e3 : HALF_W * room - .1 }); rootM.copy(her.root); const solid3 = tessa.soft.world(); debris.update(dt, solid3, 1.9 * S);
    updateTwin(dt, shape, wardrobe);
    aura.material.opacity = Math.min(.85, Math.sqrt(shape.glow) * .8); aura.position.copy(stage.toward).multiplyScalar(-.45 * S).setY(eye - .55 * S * (turn > .5 ? -1 : 1)); aura.scale.set(2.5 * S * Math.max(1, Math.sqrt(shape.glow)), 2.9 * S * Math.max(1, Math.sqrt(shape.glow)), 1);

    // bottle: leaves the shelf, meets her hand, and goes home
    for (const s of shop.slots) {
      if (!s.filled) continue;
      const g = s.bottle.group, active = d && fetched !== null && s.index === fetched % PER_SHELF && ui.page === Math.floor(fetched / PER_SHELF), pop = SHELF_SCALE * smoothstep(s.arrive, 0, 1) * (1 + .18 * Math.sin(Math.PI * s.arrive)); let k = 0;
      if (active) k = smoothstep(t, .05, .62) * (1 - smoothstep(t, 2.2, DRINK_LENGTH));
      g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.setScalar(Math.max(pop, .001));
      if (k > 0) {
        holdPos.copy(animator.bottle.position).applyMatrix4(rootM); holdQ.copy(animator.bottle.quaternion); const home = s.anchor.position, arc = Math.sin(k * Math.PI) * .35 * Math.max(1, S * .5);
        g.position.copy(holdPos).divideScalar(room).sub(home).multiplyScalar(k); g.position.y += arc; g.position.z += arc; g.quaternion.slerp(holdQ, k); g.scale.setScalar(lerp(SHELF_SCALE, animator.bottle.scale * S / room, k));
      }
      s.bottle.setOpen(!!active && t > .8 && t < 2.2); s.glow.visible = k < .02 && s.arrive > .5;
      g.updateWorldMatrix(true, false); s.bottle.settle(active && d ? 1 - d.dose * .8 * smoothstep(t, SWALLOW_AT - .4, SWALLOW_AT + .15) * (1 - smoothstep(t, 2.4, 2.7)) : 1);
    }

    { const b = ballOf(shape.inflate), by = tessa.rig.by, at = (j: string, x = 0, y = 0, z = 0) => tessa.rig.point(by[j], V(x, y, z)).applyMatrix4(tessa.rig.root), w = b.wide * .8, h = b.middle - by.hips.rest.y - b.tall * .35;
      tethers.update(turn > .5 || shape.gel > .2 ? 0 : shape.plump, S * Math.max(1, b.wide / .5), [at('handL'), at('handR'), at('hips', w * .8, h, -w * .5), at('hips', -w * .8, h, -w * .5), at('hips', w * .45, h, w * .8), at('hips', -w * .45, h, w * .8)]); }
      const head = sim.height(shape) - sunk * S + lift, hatTop = Math.max(turn > .02 ? footing + .1 * S : 0, head + (.265 * tessa.rig.by.hat.length * shape.head * headOn(shape.inflate) + HEAD_SPAN * shape.head * (headOn(shape.inflate) - 1) + SOLE * footSize(shape.feet)) * S * (1 + .16 * Math.min(1, shape.spring)) + sim.height(shape) * (shape.spring < 1 ? shape.spring * .17 : .17 + .55 * (1 - 1 / shape.spring)) * (calm() ? .25 : 1));
    const J = tessa.rig.by, spread = Math.max(animator.low > .5 ? Math.max(...[J.footL, J.footR].map((j) => Math.abs(j.P.x) + .28 + .23 * Math.max(0, j.U - 1) * (.3 + .7 * Math.abs(V(0, 0, 1).applyQuaternion(j.R).x)))) : 0, shape.arms * Math.max(shape.armL, shape.armR) > 1.5 ? Math.max(Math.abs(J.handL.P.x), Math.abs(J.handR.P.x), Math.abs(J.forearmL.P.x + animator.bend.L.x * .25), Math.abs(J.forearmR.P.x + animator.bend.R.x * .25)) + .16 : 0) * S, wingTop = shape.wings > .1 ? Math.min(J.upperChest.bone.matrixWorld.elements[13] + (tessa.wings.top + .05) * S, roomAbove + lift + .1) : 0;
    shop.update(dt, sim.damage, solid3, calm());
    if (shop.ring.visible) { const p = calm() ? 1 : 1 + Math.sin(clock * 2.6) * .025; shop.ring.scale.setScalar(p); }
    const fade = clamp(1 - lift * 1.1 / S, .25, 1); contact.scale.set((.72 + (footSize(shape.feet) - 1) * .16) * S, 1, (.52 + (footSize(shape.feet) - 1) * .30) * S); contact.position.z = .06 * S; contact.material.opacity = fade * solidity(shape) * (1 - turn); contact.scale.z /= 1 + 5 * shape.flat;
    let fore = 0;
    for (const m of soles) { const j = tessa.rig.by['foot' + m.name], q = footSize(shape.feet) * (m.name === 'L' ? shape.legL : shape.legR), at = tessa.group.localToWorld(new THREE.Vector3().copy(j.P)), way = new THREE.Vector3(0, 0, 1).applyQuaternion(j.R), up = Math.max(0, at.y - .075 * q * S) / S; m.position.x = at.x + way.x * .055 * q * S; m.position.z = at.z + way.z * .055 * q * S; m.rotation.y = Math.atan2(way.x, way.z); fore = Math.max(fore, (at.x * stage.toward.x + at.z * stage.toward.z + .17 * q * S * Math.max(0, way.x * stage.toward.x + way.z * stage.toward.z) - .22 * S) * clamp(1.5 - up * 3, 0, 1)); m.scale.set(.155 * q * S, 1, .36 * q * S); m.material.opacity = clamp(1 - up * 9, 0, 1) * solidity(shape) * (1 - turn) * (1 - animator.low); m.visible = m.material.opacity > .01; }
    const heavy = clamp((-shape.buoyancy - .2) * 1.3, 0, 1); crack.visible = heavy > .01 && turn < .5; crack.material.opacity = heavy; crack.scale.setScalar((.9 + heavy * .8 + Math.max(0, -shape.buoyancy - 1) * .25) * S);
    sun.target.position.set(0, .8 * S, 0); sun.position.set(2.3, 3.9, 3.5).multiplyScalar(S).add(sun.target.position); const sc = sun.shadow.camera, r = 1.9 * S; if (sc.right !== r) { sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = .1 * S; sc.far = 12 * S; sun.shadow.normalBias = .020 * S; sc.updateProjectionMatrix(); }

    const w = innerWidth, h = innerHeight; if (w !== lastW || h !== lastH) { lastW = w; lastH = h; renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * quality.scale); renderer.setSize(w, h, false); renderer.getDrawingBufferSize(toonGlobals.uResolution.value); for (const k of shop.inks) k.resolution.copy(toonGlobals.uResolution.value); }
    const dockTop = document.getElementById('controls')!.getBoundingClientRect().top, inv = document.getElementById('inventory')!, portrait = h >= w;
    inv.classList.toggle('auto', w / h < 1.62);      // narrower than this, the outer bottles leave the frame
    const tray = inv.classList.contains('auto') || inv.classList.contains('open'), floorLine = ui.tuning && portrait ? document.getElementById('sandbox')!.getBoundingClientRect().top : tray ? inv.getBoundingClientRect().top : dockTop;
    const above = turn > .02 ? 0 : Math.max(0, Math.min(lift - 2.2 * (head - lift), shape.wings > .1 ? J.upperChest.bone.matrixWorld.elements[13] - (tessa.wings.low + .2) * S : Infinity));      // follow her up once the floor is far below
    stage.update(calm() ? dt * .6 : dt, w / h, Math.max(hatTop, wingTop, twin ? sim.height(twin.shape) + .34 * twin.shape.scale * twin.shape.head : 0) + bob - above, Math.max(spread, (.10 + .11 * footSize(shape.feet) * Math.max(shape.legL, shape.legR)) * S, shape.cat > 1 ? .30 * shape.cat * S : 0, .33 * S * Math.max(1, shape.head * .95), (.20 + .24 * handSize(shape.hands) * Math.max(shape.armL, shape.armR)) * S * (shape.hands > 1.6 ? 1 : .8), (.26 + .22 * shape.arms) * S, (.30 + .30 * Math.max(0, shape.heft)) * S, Math.max(ballOf(shape.inflate).wide * 1.05 + (shape.inflate > .2 ? .42 * Math.pow(Math.max(1, shape.inflate), .6) : 0), shape.plump > .3 ? 1.1 : 0) * S, shape.wings > .1 ? Math.max(.52, tessa.wings.wide * 1.06 + tessa.wings.fore * w / h / 4.6) * S : 0, twin ? twin.figure.root.elements[12] * -1 + .36 * twin.shape.scale : 0), clamp((floorLine - h * .02) / h, .5, .89), portrait ? .25 : turn > .02 && h < 480 ? .072 + .11 * Math.min(1, turn) : .072, above, fore, tray ? animator.low : 0);
    const px = S / stage.visibleHeight * Math.max(1, stage.zoom) * h * renderer.getPixelRatio(); toonGlobals.uOutlinePx.value = clamp(px / 330, .45, 1.9) * renderer.getPixelRatio() * .62; const line = clamp(h * Math.max(1, stage.zoom) * renderer.getPixelRatio() / stage.visibleHeight / 330, .5, 2.4); for (const k of shop.inks) k.linewidth = line;
    firm += ((sim.damage.roof ? 1 : 0) - firm) * (1 - Math.exp(-2 * dt)); shop.shadow(firm); sun.shadow.radius = 9 - 7 * firm;
    shop.see(draw || dt > .001 ? dt : 0, stage.camera.position, stage.toward, stage.rise > .12, sim.damage.roof, calm(), d ? fetched! % PER_SHELF : null, sim.height(shape), animator.low); ui.turned(stage.turned); ui.pose(sim.stance, sim.ducking); ui.offer(d || recover || ui.tuning || sim.effects.length || sim.isChanging() ? null : sim.damage.beam || sim.damage.ceiling || sim.damage.roof ? 'room' : sim.damaged().length ? 'clothes' : null);
    const f = clock - flashAt; flash.visible = f < .7; if (flash.visible) { flash.position.copy(stage.toward).multiplyScalar(.6 * S).setY(.9 * S); flash.scale.setScalar((1.2 + f * 5) * S); flash.material.opacity = (calm() ? .25 : .85) * (1 - f / .7); }

    ui.speechAt(.5 - her.head.clone().project(stage.camera).y / 2 - .03);
    ui.setBusy(!!d, changing || !!recover); ui.measure(save.data.settings.measure ? formatHeight(sim.height(shape)) + (lift > .02 ? `, floating ${formatHeight(lift)} up` : '') : null);
    const solid = solidity(shape); wingsAndAll.length = 0; wingsAndAll.push(tessa.group); if (twin && solidity(twin.shape) < .995) wingsAndAll.push(twin.figure.tessa.group);
    if (draw) { if (solid < .995) veil.render(renderer, scene, stage.camera, wingsAndAll, solid); else renderer.render(scene, stage.camera); }
  }
  const wingsAndAll: THREE.Object3D[] = [];

  const fetchTwin = () => { if (twin || spare || calling) return; calling = true; Tessa.load().then((t) => { spare = new Figure(t); }).finally(() => { calling = false; }); };
  function updateTwin(dt: number, shape: Shape, wardrobe: Wardrobe) {
    const want = shape.double > .05;
    if (!want) { if (twin) { scene.remove(twin.figure.tessa.group); spare = twin.figure; twin = null; } return; }
    if (!twin) {
      if (!spare) { fetchTwin(); return; }
      twin = { figure: spare, shape: { ...shape, double: 0, fade: 0 }, wardrobe: structuredClone(wardrobe), dir: { ...dir, look: V() }, next: 0, born: clock }; spare.tessa.wear(sim.outfit); scene.add(spare.tessa.group); spare = null;
    }
    const t = twin, S = t.shape.scale;
    if (clock > t.next) { t.next = clock + 2 + Math.random() * 2.6; const o = pick<[PoseName, Mood, LookAt]>([['think', 'suspicious', 'side'], ['clasp', 'nervous', 'player'], ['rest', 'curious', 'side'], ['cheeks', 'embarrassed', 'floor'], ['hairLock', 'apprehensive', 'side'], ['inspectHands', 'curious', 'hands'], ['guard', 'surprised', 'side']]); t.dir.pose = o[0]; t.dir.mood = o[1]; twinLook = o[2]; }
    const x = -(.44 * S + .44 * Math.max(shape.scale, .3) + .10), eye = 1.5 * S; t.dir.calm = calm(); t.dir.wobble = 0; t.dir.tip = t.dir.dread = t.dir.wince = 0; t.dir.talking = false; t.dir.duck = 0;
    switch (twinLook) { case 'side': t.dir.look.copy(her.head).add(V(0, 0, .3)); break; case 'hands': t.dir.look.set(x, eye - .3 * S, .62 * S); break; case 'floor': t.dir.look.set(x, 0, S); break; default: t.dir.look.copy(stage.camera.position); }
    const grow = calm() ? 1 : smoothstep(clock - t.born, 0, .7); t.figure.update(dt, { ...t.shape, scale: S * Math.max(grow, .02) }, t.wardrobe, t.dir, { x: x * grow, lift: 0, turn: 0, footing: 0, headroom: 1e3 });
  }
  let twinLook: LookAt = 'player';

  // ---------------------------------------------------------------- loop
  let last = performance.now(), before = last, manual = new URLSearchParams(location.search).has('manual');
  const loop = (now: number) => { requestAnimationFrame(loop); const dt = Math.min(Math.max(0, now - last) / 1000, .1);      // a frame may be stamped before the page finished loading
    last = now; if (manual) return; if (quality.frame(now - before)) lastW = 0; before = now; frame(dt); };
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) {
    (window as unknown as Record<string, unknown>).__shoppe = { sound, voice, dials: DIALS, quality, audio: { EFFECTS }, bodyGLSL: { lib: BODY_LIB, skin: '\nvec3 shapedP = position; { vec3 q = normal; shapeBody(shapedP, q); }' + BODY_SKIN }, sim, save, ui, tessa, stage, shop, animator, debris, get twin() { return twin; }, renderer, scene, three: { MeshBasicMaterial: THREE.MeshBasicMaterial, WebGLRenderTarget: THREE.WebGLRenderTarget, PerspectiveCamera: THREE.PerspectiveCamera, BufferAttribute: THREE.BufferAttribute }, LANDMARKS, step(seconds: number, draw = true) { manual = true; for (let i = 0; i < Math.round(seconds * 30); i++) frame(1 / 30, draw && i === Math.round(seconds * 30) - 1); } };
  }
  if (sim.shape().double > .05) fetchTwin();
  // Coming back to a scene: she takes up her pose, the camera finds her and what fell before lands, all before the first picture.
  if (resumed) { for (let i = 0; i < 45; i++) frame(1 / 30, false); if (sim.damage.beam) { const still = tessa.soft.world(); for (let i = 0; i < 330 && !shop.rubble.settled; i++) shop.update(1 / 30, sim.damage, still, calm()); } }
  // The browser prepares the drawing programs side by side while the page stays awake; asked for one by one in the first picture, each would hold up the next.
  frame(1 / 60, false); const shown = { traverse: (f: (o: THREE.Object3D) => void) => scene.traverseVisible(f), traverseVisible() {} } as unknown as THREE.Object3D;
  await renderer.compileAsync(shown, stage.camera, scene).catch(() => { /* they will be made as they are needed */ });
  last = before = performance.now(); frame(0);
  document.getElementById('loading')!.remove(); document.title = 'Potion Shoppe'; document.body.dataset.ready = '1'; requestAnimationFrame(loop);
  // Then everything not on show yet (fur, tears, rubble), so the first potion that needs it does not make the picture stop.
  setTimeout(() => { renderer.compileAsync(scene, stage.camera).catch(() => { /* as above */ }); }, 1200);
}

/** Photographs each bottle once so the interface shows exactly what stands on the shelf. */
function renderIcons(renderer: THREE.WebGLRenderer, slots: number[]): [string[], string] {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(16, .8, .1, 10), size = 240, rt = new THREE.WebGLRenderTarget(size * .8, size, { samples: 4, stencilBuffer: true, colorSpace: THREE.SRGBColorSpace });
  cam.position.set(0, .24, 1.62); cam.lookAt(0, .195, 0);
  const buf = new Uint8Array(size * .8 * size * 4), c = document.createElement('canvas'); c.width = size * .8; c.height = size; const g = c.getContext('2d')!;
  // Bottles share compiled shaders, which would be thrown away and rebuilt each time if every one were disposed straight after its picture.
  const used: Bottle[] = [];
  const shoot = (b: Bottle) => {
    scene.add(b.group); b.group.updateWorldMatrix(true, true); b.settle(1); renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, size * .8, size, buf); renderer.setRenderTarget(null);
    const im = g.createImageData(c.width, c.height); for (let y = 0; y < c.height; y++) im.data.set(buf.subarray((c.height - 1 - y) * c.width * 4, (c.height - y) * c.width * 4), y * c.width * 4); for (let i = 0; i < im.data.length; i += 4) { const a = im.data[i + 3] / 255; if (a > 0 && a < 1) for (let k = 0; k < 3; k++) im.data[i + k] /= a; } g.putImageData(im, 0, 0); b.group.removeFromParent(); used.push(b); return c.toDataURL();
  };
  const screen = toonGlobals.uResolution.value.clone(); toonGlobals.uResolution.value.set(size * .8, size);
  const icons: string[] = []; for (const n of slots) icons[n] = shoot(new Bottle(BOTTLE_DESIGNS[n])); const neutral = shoot(new Bottle({ shape: 'neutralizer', color: '#f2efe9' })); rt.dispose(); for (const b of used) b.dispose(); toonGlobals.uResolution.value.copy(screen); return [icons, neutral];
}

start().catch((e) => { console.error(e); const l = document.getElementById('loading'); if (l) l.textContent = `The shop could not open: ${e instanceof Error ? e.message : e}. This game needs WebGL 2; try reloading or using a current browser.`; });
