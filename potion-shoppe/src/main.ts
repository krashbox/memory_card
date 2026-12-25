import * as THREE from 'three';
import { Animator, type Direction } from './character/animator';
import { LINES, cappedNote, onOnset, onSettled, type Beat, type LookAt, type Mood, type PoseName } from './character/reactions';
import { SOLE, Tessa } from './character/tessa';
import { toonGlobals } from './character/toon';
import { byId, DOSES } from './sim/catalog';
import { SaveFile, type Store } from './sim/save';
import { BASE_HEIGHT, DRINK_LENGTH, LANDMARKS, SWALLOW_AT, Simulation, formatHeight, type Shape } from './sim/simulation';
import { Interface } from './ui/ui';
import { Bottle } from './world/bottles';
import { radial } from './world/paint';
import { SHELF_SCALE, Shop } from './world/shop';
import { StageCamera } from './world/stage-camera';

const { clamp, smoothstep, lerp } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const NATURAL_HAIR = new THREE.Color('#3444ac'), NATURAL_EYES = new THREE.Color('#e79a1c');
const canvas = document.getElementById('stage') as HTMLCanvasElement;

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const [tessa] = await Promise.all([Tessa.load(), document.fonts?.ready]);

  // ---------------------------------------------------------------- scene
  const scene = new THREE.Scene(), shop = new Shop(), stage = new StageCamera(), animator = new Animator(tessa);
  scene.add(shop.group, tessa.group, new THREE.AmbientLight('#f3e6ee', Math.PI * .74));
  const sun = new THREE.DirectionalLight('#fff3dc', Math.PI * .36); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .012; scene.add(sun, sun.target);
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial('rgba(214,226,255,.75)', 'rgba(170,196,255,0)'), transparent: true, depthWrite: false, opacity: 0 })); scene.add(aura);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial('rgba(255,255,255,1)', 'rgba(235,244,255,0)'), transparent: true, depthWrite: false, depthTest: false, opacity: 0 })); flash.renderOrder = 10; scene.add(flash);
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: radial('rgba(60,20,8,.62)', 'rgba(60,20,8,0)'), transparent: true, depthWrite: false })); contact.position.y = .006; contact.renderOrder = 1; scene.add(contact);

  // ---------------------------------------------------------------- state
  let store: Store | null = null; try { store = window.localStorage; } catch { /* storage blocked: play without saving */ }
  const save = new SaveFile(store), sim = new Simulation(save.data.seed ^ Date.now());
  const prefersCalm = matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => save.data.settings.calm || prefersCalm.matches;
  let queue: (Beat & { at: number })[] = [], beat: (Beat & { until: number }) | null = null, clock = 0, idleAt = 8, wobble = 0;
  let recover: { from: Shape; lift: number; at: number } | null = null;
  const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
  const play = (beats: Beat[], replace = true) => { if (replace) queue = []; for (const b of beats) queue.push({ ...b, at: clock + b.after }); idleAt = clock + 9; };
  const quip = (line: string, mood: Mood, pose?: PoseName, look: LookAt = 'player', hold = 2.6) => play([{ after: 0, hold, mood, pose, look, line }]);

  const ui = new Interface(save, {
    select(slot) {
      if (slot === ui.slot) return;
      ui.slot = slot; ui.refresh(); shop.select(slot); idleAt = clock + 9;
      if (!sim.drinking && !sim.isChanging()) quip(pick(save.isKnown(save.data.assignments[slot]) ? LINES.selectKnown : LINES.selectUnknown), 'curious', 'think', 'bottle', 3);
      if (Math.random() < .55) ui.hush();
    },
    drink() { if (sim.drink(save.data.assignments[ui.slot], DOSES[ui.dose].amount)) { fetched = ui.slot; recover = null; } },
    neutralize() {
      const from = sim.shape(), lift = sim.lift(from), before = sim.effects.length; sim.neutralize();
      if (before) recover = { from, lift, at: clock };
    },
    rebuild() { if (!sim.restoreRoom()) { quip(LINES.tooTall[0], 'embarrassed', 'clasp', 'up'); return 'Tessa is still too tall for the ceiling. Use the Neutralizer first.'; } shop.restore(); quip(LINES.rebuilt[0], 'relieved', 'clasp', 'up'); return 'The room is as good as new.'; },
    resetScene() { sim.neutralize(); sim.restoreRoom(); shop.restore(); recover = null; return 'Tessa and the room are restored. Your journal is untouched.'; },
    newJournal() { save.reset(); sim.neutralize(); sim.restoreRoom(); shop.restore(); recover = null; ui.slot = 2; shop.select(2); ui.refresh(); },
    settingsChanged() {},
    turn(yaw, rise) { if (yaw || rise) { stage.grab(); stage.drag(yaw, rise, 1); stage.release(false); } else if (calm()) { stage.yaw = stage.rise = 0; } else stage.recenter(); },
  });
  let fetched: number | null = null;
  shop.select(ui.slot);
  ui.setIcons(...renderIcons(renderer, shop));
  play([{ after: .9, hold: 4.2, mood: 'curious', pose: 'think', look: 'bottle', line: Object.keys(save.data.discoveries).length ? pick(LINES.returning) : LINES.opening[0] }]);

  // ---------------------------------------------------------------- picking
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), hits = shop.slots.map((s) => s.hit);
  const slotAt = (e: PointerEvent) => { if (!shop.shelvesShown) return undefined; ptr.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(ptr, stage.camera); return ray.intersectObjects(hits, false)[0]?.object.userData.slot as number | undefined; };
  // A drag turns the camera; a press that stays put picks a bottle. One finger drives, extra fingers are ignored.
  let hold: { id: number; x: number; y: number; px: number; py: number; t: number; moved: boolean } | null = null;
  canvas.addEventListener('pointerdown', (e) => { if (hold || e.button > 0) return; hold = { id: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, t: e.timeStamp, moved: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!hold) { if (e.pointerType === 'mouse') canvas.classList.toggle('pick', slotAt(e) !== undefined); return; }
    if (e.pointerId !== hold.id) return;
    if (!hold.moved) { if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) < 8) return; hold.moved = true; stage.grab(); canvas.classList.add('turning'); hold.px = e.clientX; hold.py = e.clientY; hold.t = e.timeStamp; return; }
    const span = Math.min(innerWidth, 900); stage.drag(-(e.clientX - hold.px) / span * Math.PI * 1.15, (e.clientY - hold.py) / Math.min(innerHeight, 700) * 1.1, (e.timeStamp - hold.t) / 1000); hold.px = e.clientX; hold.py = e.clientY; hold.t = e.timeStamp;
  });
  const letGo = (e: PointerEvent) => {
    if (e.pointerId !== hold?.id) return; const h = hold; hold = null; canvas.classList.remove('turning');
    if (h.moved) stage.release(!calm() && e.type === 'pointerup' && e.timeStamp - h.t < 90); else if (e.type === 'pointerup') { const s = slotAt(e); if (s !== undefined && s !== ui.slot) pickSlot(s); }
  };
  canvas.addEventListener('pointerup', letGo); canvas.addEventListener('pointercancel', letGo);
  const pickSlot = (s: number) => (document.querySelectorAll('#inventory button')[s] as HTMLButtonElement).click();

  function handleEvents() {
    for (const e of sim.drainEvents()) {
      const shape = sim.shape(), known = 'potion' in e && save.isKnown(e.potion), ctx = { first: !known, shape, height: sim.height(shape), dose: 'dose' in e ? e.dose : 0, pick };
      switch (e.type) {
        case 'drinkStart': queue = []; beat = null; ui.hush(); break;
        case 'swallow':
          save.recordSwallow(e.potion);
          if (byId[e.potion].effect!.kind === 'delayNext') play([{ after: 1, hold: 3, mood: 'suspicious', pose: 'think', look: 'self', line: known ? 'Lit the fuse. Next one waits.' : LINES.hush[0] }]);
          else if (e.delayed > 0) play([{ after: .9, hold: 2.2, mood: 'suspicious', pose: 'think', look: 'self', line: LINES.hush[0] }, { after: 4.6, hold: 3, mood: 'concerned', pose: 'guard', look: 'side', line: LINES.late[1] }, { after: 9, hold: 3, mood: 'suspicious', pose: 'guard', look: 'self', line: LINES.late[0] }]);
          break;
        case 'onset': wobble = ['01', '02', '07', '10', '11'].includes(e.potion) ? 1 : .4; play(onOnset(e.potion, { ...ctx, height: sim.height(shape) * (byId[e.potion].effect!.kind === 'multiply' ? 1 + e.dose : 1) })); break;
        case 'observed':
          if (save.discover(e.potion, e.dose)) { firstSeen.add(e.uid); ui.refresh(); ui.notice(`New journal entry: ${byId[e.potion].name}`); }
          break;
        case 'burst': wobble = 1; if (e.index > 1 && e.index < 5) play([{ after: .1, hold: 1.1, mood: pick(['surprised', 'concerned', 'embarrassed'] as Mood[]), pose: 'balance', look: 'self', line: ['', '', 'Again?', 'I had just gotten used to that!', 'Stop. Stop. Please.'][e.index] }]); break;
        case 'settled': wobble = Math.max(wobble, .3); play(onSettled(e.potion, { ...ctx, first: firstSeen.has(e.uid) }), true); break;
        case 'capped': ui.notice(cappedNote(e.channel), 5200); break;
        case 'damage':
          shop.burst(e.part === 'beam' ? LANDMARKS.beam : e.part === 'ceiling' ? LANDMARKS.ceiling : LANDMARKS.peak - 1, calm() ? 5 : 14);
          if (e.part !== 'roof') play([{ after: 0, hold: 1.6, mood: 'panicked', pose: 'guard', look: 'up', line: e.part === 'beam' ? LINES.beam[0] : LINES.ceiling[0] }]);
          break;
        case 'neutralized': firstSeen.clear(); fetched = null; wobble = .5; flashAt = clock;
          if (e.hadEffects) quip(recover ? pick(LINES.relief) : LINES.putDown[0], 'relieved', 'clasp', 'self', 2.8); else quip(LINES.notNeeded[0], 'curious', undefined, 'player', 2.2);
      }
    }
  }
  const firstSeen = new Set<number>(); let flashAt = -9;

  // ---------------------------------------------------------------- frame
  const dir: Direction = { pose: 'rest', mood: 'neutral', look: V(0, 1.4, 5), talking: false, tip: 0, wobble: 0, calm: false, duck: 0 };
  const holdPos = V(), holdQ = new THREE.Quaternion(), rootM = new THREE.Matrix4(); let talkUntil = 0, lastW = 0, lastH = 0;

  function frame(dt: number, draw = true) {
    clock += dt; sim.advance(dt); handleEvents();
    const exact = sim.shape(); let shape = exact, lift = sim.lift(exact);
    if (recover) { // purely visual: simulation is already at baseline
      const k = calm() ? 1 : smoothstep(clock - recover.at, 0, .55);
      if (k >= 1) recover = null; else { shape = { ...exact, hairColor: recover.from.hairColor, eyeColor: recover.from.eyeColor, colorMix: recover.from.colorMix * (1 - k) }; for (const c of ['scale', 'hands', 'feet', 'legs', 'hair'] as const) shape[c] = recover.from[c] * Math.pow(exact[c] / recover.from[c], k); for (const c of ['buoyancy', 'glow', 'cat'] as const) shape[c] = recover.from[c] * (1 - k); lift = recover.lift * (1 - k); }
    }
    const S = shape.scale, bob = lift > 0 ? Math.sin(clock * 1.5) * Math.min(.035 * S, lift * .4) * (calm() ? .3 : 1) : 0;

    // direction: drinking overrides reaction beats, which override idling
    for (const b of queue) if (b.at <= clock) { beat = { ...b, until: clock + b.hold }; if (b.line) { ui.say(b.line); talkUntil = clock + Math.min(2.4, .5 + b.line.length * .045); } }
    queue = queue.filter((b) => b.at > clock); if (beat && beat.until < clock) beat = null;
    wobble = Math.max(0, wobble - dt * .22); const changing = sim.isChanging(); let look: LookAt = 'player';
    dir.pose = 'rest'; dir.mood = 'neutral'; dir.tip = 0; dir.wobble = changing ? wobble : wobble * .5; dir.calm = calm(); dir.talking = clock < talkUntil;
    const d = sim.drinking, t = d ? sim.time - d.startedAt : 0;
    if (d) {
      const sip = t > .95 && t < 2.05; dir.pose = sip ? 'sip' : t < 2.35 ? 'hold' : 'rest'; dir.tip = smoothstep(t, 1.25, 1.6) * (1 - smoothstep(t, 1.95, 2.1)); dir.mood = t > 1.2 && t < 2.15 ? 'drinking' : t < .9 ? 'curious' : 'suspicious'; look = t < .5 ? 'bottle' : t < 1.2 ? 'hands' : 'self'; dir.talking = false;
    } else if (beat) { dir.pose = beat.pose ?? 'rest'; dir.mood = beat.mood; look = beat.look ?? 'player'; }
    else if (sim.pending.length) { dir.mood = 'suspicious'; dir.pose = 'guard'; look = Math.sin(clock * .9) > 0 ? 'self' : 'side'; }
    else {
      if (clock > idleAt) { const o = pick<[PoseName, LookAt, Mood]>([['rest', 'door', 'neutral'], ['think', 'bottle', 'curious'], ['clasp', 'player', 'neutral'], ['rest', 'shelf', 'curious'], ...(shape.hands > 1.3 ? [['inspectHands', 'hands', 'curious'] as [PoseName, LookAt, Mood]] : []), ...(shape.scale > 1.8 ? [['guard', 'up', 'concerned'] as [PoseName, LookAt, Mood]] : [])]); play([{ after: 0, hold: 3.4, mood: o[2], pose: o[0], look: o[1] }]); }
      if (lift > .02) dir.pose = 'balance';
    }
    // Crooked weight reads through posture: big hands and long legs keep her a little off balance.
    const eye = 1.5 * S + lift;
    switch (look) {
      case 'bottle': case 'shelf': shop.slots[look === 'shelf' ? (ui.slot + 6) % 12 : ui.slot].anchor.getWorldPosition(dir.look); dir.look.y += .1; dir.look.z += 3.0; break;
      case 'door': dir.look.set(-2.07, 1.9, -1.4); if (S > 2.2) dir.look.y = 2.1; dir.look.z += 1.6; break;
      case 'floor': dir.look.set(.12 * S, lift, .95 * S); break;
      case 'hands': dir.look.set(0, eye - .30 * S, .62 * S); break;
      case 'self': dir.look.set(-.10 * S, eye - .75 * S, .85 * S); break;
      case 'up': dir.look.set(.5, Math.max(eye + 1.0 * S, 3), 1.7 * S); break;
      case 'side': dir.look.set(-1.3 * S, eye - .35 * S, 1.5 * S); break;
      default: dir.look.copy(stage.toward).multiplyScalar(Math.max(3.67 * S, .5)); dir.look.y = stage.camera.position.y * .35 + eye * .65;
    }

    const roomAbove = (!sim.damage.beam ? LANDMARKS.beam : !sim.damage.ceiling ? LANDMARKS.ceiling : 1e3) - lift - bob;
    dir.duck = (sim.height(shape) / S + SOLE * shape.feet + .15) - roomAbove / S;            // room for her head and most of the hat
    rootM.makeTranslation(0, lift + bob, 0).scale(V(S, S, S)); tessa.rig.root.copy(rootM);
    animator.update(dt, shape, lift / S, dir);
    animator.fitHat(roomAbove / S);
    tessa.rig.write();

    // look-driven colors and glow
    const paint = (base: THREE.Color, hsl: Shape['hairColor']) => (hsl ? base.clone().lerp(new THREE.Color().setHSL(...hsl), shape.colorMix) : base);
    tessa.hairColor.value.copy(paint(NATURAL_HAIR, shape.hairColor)); tessa.face.irisColor = '#' + paint(NATURAL_EYES, shape.eyeColor).getHexString(); tessa.face.browColor = '#' + tessa.hairColor.value.clone().multiplyScalar(.36).getHexString();
    tessa.glow.value = Math.min(1.1, Math.sqrt(shape.glow) * .85) * (.92 + Math.sin(clock * 1.8) * .08);
    aura.material.opacity = Math.min(.85, Math.sqrt(shape.glow) * .8); aura.position.copy(stage.toward).multiplyScalar(-.45 * S).setY(.95 * S + lift); aura.scale.set(2.5 * S, 2.9 * S, 1);

    // bottle: leaves the shelf, meets her hand, and goes home
    for (const s of shop.slots) {
      const g = s.bottle.group, active = d && s.index === fetched; let k = 0;
      if (active) k = smoothstep(t, .05, .62) * (1 - smoothstep(t, 2.2, DRINK_LENGTH));
      g.position.set(0, 0, 0); g.quaternion.identity(); g.scale.setScalar(SHELF_SCALE);
      if (k > 0) {
        holdPos.copy(animator.bottle.position).applyMatrix4(rootM); holdQ.copy(animator.bottle.quaternion); const home = s.anchor.position, arc = Math.sin(k * Math.PI) * .35 * Math.max(1, S * .5);
        g.position.copy(holdPos).sub(home).multiplyScalar(k); g.position.y += arc; g.position.z += arc; g.quaternion.slerp(holdQ, k); g.scale.setScalar(lerp(SHELF_SCALE, animator.bottle.scale * S, k));
      }
      s.bottle.setOpen(!!active && t > .8 && t < 2.2); s.glow.visible = k < .02;
      g.updateWorldMatrix(true, false); s.bottle.settle(active && d ? 1 - d.dose * .8 * smoothstep(t, SWALLOW_AT - .4, SWALLOW_AT + .15) * (1 - smoothstep(t, 2.4, 2.7)) : 1);
    }

    const head = sim.height(shape) + lift, hatTop = head + (.20 * (tessa.rig.by.hat.length) + SOLE * shape.feet) * S;
    shop.update(dt, sim.damage, sim.breachHeight, calm());
    if (shop.ring.visible) { const p = calm() ? 1 : 1 + Math.sin(clock * 2.6) * .025; shop.ring.scale.setScalar(p); }
    const fade = clamp(1 - lift * 1.1 / S, .25, 1); contact.scale.set((.72 + (shape.feet - 1) * .16) * S, 1, (.52 + (shape.feet - 1) * .30) * S); contact.position.z = .06 * S; contact.material.opacity = fade;
    sun.target.position.set(0, .8 * S, 0); sun.position.set(2.3, 3.9, 3.5).multiplyScalar(S).add(sun.target.position); const sc = sun.shadow.camera, r = 1.9 * S; if (sc.right !== r) { sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = .1 * S; sc.far = 12 * S; sc.updateProjectionMatrix(); }

    const w = innerWidth, h = innerHeight; if (w !== lastW || h !== lastH) { lastW = w; lastH = h; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); renderer.getDrawingBufferSize(toonGlobals.uResolution.value); for (const k of shop.inks) k.resolution.copy(toonGlobals.uResolution.value); }
    const dockTop = document.getElementById('controls')!.getBoundingClientRect().top, inv = document.getElementById('inventory')!, portrait = h >= w;
    inv.classList.toggle('auto', w / h < 1.62);      // narrower than this, the outer bottles leave the frame
    const tray = inv.classList.contains('auto') || inv.classList.contains('open'), floorLine = tray ? inv.getBoundingClientRect().top : dockTop;
    stage.update(calm() ? dt * .6 : dt, w / h, hatTop + bob, Math.max(.33 * S, (.20 + .24 * shape.hands) * S * (shape.hands > 1.6 ? 1 : .8)), clamp((floorLine - h * .02) / h, .5, .89), portrait ? .25 : .072);
    const px = S / stage.visibleHeight * h * renderer.getPixelRatio(); toonGlobals.uOutlinePx.value = clamp(px / 330, .45, 1.9) * renderer.getPixelRatio() * .62; const line = clamp(h * renderer.getPixelRatio() / stage.visibleHeight / 330, .5, 1.6); for (const k of shop.inks) k.linewidth = line;
    shop.see(draw || dt > .001 ? dt : 0, stage.camera.position, stage.toward, stage.rise > .12, sim.damage.roof, calm(), d ? fetched : null); ui.turned(stage.turned);
    const f = clock - flashAt; flash.visible = f < .7; if (flash.visible) { flash.position.copy(stage.toward).multiplyScalar(.6 * S).setY(.9 * S); flash.scale.setScalar((1.2 + f * 5) * S); flash.material.opacity = (calm() ? .25 : .85) * (1 - f / .7); }

    ui.speechAt(.5 - V(0, 1.46 * S * (sim.height(shape) / (S * BASE_HEIGHT)) + lift, 0).project(stage.camera).y / 2 - .03);
    ui.setBusy(!!d, changing || !!recover); ui.measure(save.data.settings.measure ? formatHeight(sim.height(shape)) + (lift > .02 ? `, floating ${formatHeight(lift)} up` : '') : null);
    if (draw) renderer.render(scene, stage.camera);
  }

  // ---------------------------------------------------------------- loop
  let last = performance.now(), manual = new URLSearchParams(location.search).has('manual');
  const loop = (now: number) => { requestAnimationFrame(loop); const dt = Math.min((now - last) / 1000, .1); last = now; if (!manual) frame(dt); };
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) {
    (window as unknown as Record<string, unknown>).__shoppe = { sim, save, ui, tessa, stage, shop, animator, LANDMARKS, step(seconds: number, draw = true) { manual = true; for (let i = 0; i < Math.round(seconds * 30); i++) frame(1 / 30, draw && i === Math.round(seconds * 30) - 1); } };
  }
  frame(1 / 60); document.getElementById('loading')!.remove(); document.title = 'Potion Shoppe'; document.body.dataset.ready = '1'; requestAnimationFrame(loop);
}

/** Photographs each bottle once so the interface shows exactly what stands on the shelf. */
function renderIcons(renderer: THREE.WebGLRenderer, shop: Shop): [string[], string] {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(16, .8, .1, 10), size = 160, rt = new THREE.WebGLRenderTarget(size * .8, size, { samples: 4, colorSpace: THREE.SRGBColorSpace });
  cam.position.set(0, .24, 1.62); cam.lookAt(0, .195, 0);
  const buf = new Uint8Array(size * .8 * size * 4), c = document.createElement('canvas'); c.width = size * .8; c.height = size; const g = c.getContext('2d')!;
  const shoot = (b: Bottle) => {
    const home = b.group.parent; scene.add(b.group); b.group.updateWorldMatrix(true, true); b.settle(1); renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, size * .8, size, buf); renderer.setRenderTarget(null);
    const im = g.createImageData(c.width, c.height); for (let y = 0; y < c.height; y++) im.data.set(buf.subarray((c.height - 1 - y) * c.width * 4, (c.height - y) * c.width * 4), y * c.width * 4); g.putImageData(im, 0, 0); if (home) home.add(b.group); else scene.remove(b.group); return c.toDataURL();
  };
  const icons = shop.slots.map((s) => shoot(s.bottle)), neutral = shoot(new Bottle({ shape: 'neutralizer', color: '#f2efe9' })); rt.dispose(); return [icons, neutral];
}

start().catch((e) => { console.error(e); const l = document.getElementById('loading'); if (l) l.textContent = `The shop could not open: ${e instanceof Error ? e.message : e}. This game needs WebGL 2; try reloading or using a current browser.`; });
