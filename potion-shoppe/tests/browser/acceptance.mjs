/**
 * Browser acceptance checks against the production build (run `npm run build` first).
 * Uses headless Chromium with software WebGL and emulated viewports. It is not a device test.
 * Set PLAYWRIGHT_CHROMIUM to use a particular browser binary. Pass --captures to rewrite docs/captures.
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { preview } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');

const out = process.argv.includes('--captures') ? 'docs/captures' : 'test-output'; mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
const url = `http://127.0.0.1:${server.httpServer.address().port}/?debug=1&manual=1`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const NAMES = [...readFileSync('src/sim/catalog.ts', 'utf8').matchAll(/id: '(\d\d)', name: '([^']+)'/g)].map((m) => ({ id: m[1], name: m[2] }));
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail !== '' ? `  (${detail})` : ''}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

/** Measurements come from skinned vertices, i.e. what the GPU draws, not from the simulation. */
const probe = () => {
  const s = window.__shoppe, m = s.tessa.meshes, V = s.tessa.rig.hipShift.constructor;
  const box = (name, side = 0) => { const g = m[name], q = g.geometry.attributes.position, n = q.count, v = new V(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let finite = true;
    for (let i = 0; i < n; i++) { if (side && q.getX(i) * side <= 0) continue; g.getVertexPosition(i, v); const a = [v.x, v.y, v.z]; for (let k = 0; k < 3; k++) { if (!Number.isFinite(a[k])) finite = false; lo[k] = Math.min(lo[k], a[k]); hi[k] = Math.max(hi[k], a[k]); } } return { lo, hi, finite }; };
  const dist = (a, b) => { const j = s.tessa.rig.by, p = (n) => new V().setFromMatrixPosition(j[n].bone.matrixWorld); return p(a).distanceTo(p(b)); };
  // Distance between two fixed vertices, so nodding or curling fingers cannot change the reading.
  const nearest = (name, test) => { const q = m[name].geometry.attributes.position, v = new V(); let best = 1e9, at = 0; for (let i = 0; i < q.count; i++) { const d = test(v.fromBufferAttribute(q, i)); if (d < best) { best = d; at = i; } } return at; };
  const span = (name, a, b) => { const v = new V(), w = new V(); m[name].getVertexPosition(a, v); m[name].getVertexPosition(b, w); return v.distanceTo(w); };
  const R = s.tessa.rig.by, crown = nearest('face', (v) => -v.y), temple = nearest('face', (v) => -v.x), k1 = nearest('skin_hands', (v) => v.distanceTo(R.index1L.rest)), k2 = nearest('skin_hands', (v) => v.distanceTo(R.pinky1L.rest));
  window.measure = () => {
    const head = box('face'), worn = s.tessa.visibleGarments, l = worn.bootL ? box('bootL') : box('skin_legs', 1), r = worn.bootR ? box('bootR') : box('skin_legs', -1), names = Object.keys(m), all = names.map(box);
    return { head: span('face', crown, temple), stand: head.hi[1], solesL: l.lo[1], solesR: r.lo[1], hand: span('skin_hands', k1, k2), forearm: dist('forearmL', 'handL'), foot: l.hi[2] - l.lo[2], finite: all.every((b) => b.finite), calc: s.sim.height(), lift: s.sim.lift(),
      covered: ['bra', 'shorts'].every((n) => m[n].visible && !m[n].material.transparent && m[n].material.opacity === 1) };
  };
  /** Skin that must never be seen: everything well inside the edges of the crop top and shorts. Painted blue, with every outer garment gone, then photographed from all around. */
  const T = s.three, blue = {}; const mark = () => { for (const skin of ['skin_torso', 'skin_legs']) { const q = m[skin].geometry.attributes.position, col = new Float32Array(q.count * 3).fill(.5), v = new V(); let n = 0;
    for (const under of ['bra', 'shorts']) { const g = m[under].geometry, u = g.attributes.position, ix = g.index, edges = new Map(), key = (i) => [u.getX(i), u.getY(i), u.getZ(i)].map((x) => x.toFixed(4)).join();
      for (let t = 0; t < ix.count; t += 3) for (let k = 0; k < 3; k++) { const a = ix.getX(t + k), b = ix.getX(t + (k + 1) % 3), e = [key(a), key(b)].sort().join('|'); const h = edges.get(e); if (h) h.n++; else edges.set(e, { n: 1, a }); }
      const rim = [...edges.values()].filter((e) => e.n === 1).map((e) => new V().fromBufferAttribute(u, e.a)), pts = []; for (let i = 0; i < u.count; i += 2) pts.push(new V().fromBufferAttribute(u, i));
      for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i); let d = 9; for (const p of pts) { const e = p.distanceToSquared(v); if (e < d) d = e; } if (d > .015 ** 2) continue; let r = 9; for (const p of rim) { const e = p.distanceToSquared(v); if (e < r) r = e; } if (r > .032 ** 2) { col.set([0, 0, 1], i * 3); n++; } } }
    blue[skin] = n; m[skin].geometry.setAttribute('color', new T.BufferAttribute(col, 3)); } };
  window.coverage = () => {
    if (!blue.skin_torso) mark();
    const W = 360, H = 480, rt = new T.WebGLRenderTarget(W, H), cam = new T.PerspectiveCamera(30, W / H, .01, 400), S = s.sim.shape().scale, buf = new Uint8Array(W * H * 4), keep = [], hide = []; let seen = 0, under = 0;
    const tuck = (k) => ({ skin_torso: s.tessa.tuck.torso.value, skin_legs: s.tessa.tuck.legs.value })[k] ?? 0;
    for (const [n, g] of Object.entries(m)) { keep.push([g, g.material, g.visible]); const skin = n === 'skin_torso' || n === 'skin_legs', u = ['bra', 'shorts'].includes(n); g.visible = skin || (u && g.visible); if (!g.visible) continue;
      g.material = new T.MeshBasicMaterial({ color: skin ? '#ffffff' : '#00ff00', vertexColors: skin, side: skin ? 0 : 2 }); { const t = skin ? tuck(n) : 0, B = s.bodyGLSL; g.material.onBeforeCompile = (h) => { Object.assign(h.uniforms, s.tessa.body.uniforms); h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\n' + B.lib).replace('#include <skinbase_vertex>', '#include <skinbase_vertex>' + B.skin).replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed -= normal * ${t.toFixed(5)}; vec3 shapedN = normal; shapeBody(transformed, shapedN);`); }; g.material.customProgramCacheKey = () => 'tuck' + t; } }
    for (const o of [...s.scene.children, ...s.tessa.group.children]) if (o !== s.tessa.group && !Object.values(m).includes(o) && o.visible) { let owns = false; o.traverse((c) => { if (Object.values(m).includes(c)) owns = true; }); if (!owns) { o.visible = false; hide.push(o); } }
    const bg = s.scene.background; s.scene.background = null; const at = new V().setFromMatrixPosition(s.tessa.rig.by.waist.bone.matrixWorld);
    for (const rise of [-.25, .25, .7]) for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, d = 2.3 * S * Math.max(1, s.sim.shape().legs); cam.position.set(at.x + Math.sin(a) * Math.cos(rise) * d, at.y + Math.sin(rise) * d, at.z + Math.cos(a) * Math.cos(rise) * d); cam.near = d * .2; cam.far = d * 3; cam.updateProjectionMatrix(); cam.lookAt(at); cam.updateMatrixWorld(true);
      s.renderer.setRenderTarget(rt); s.renderer.setClearColor(0, 1); s.renderer.clear(); s.renderer.render(s.scene, cam); s.renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf); for (let i = 0; i < buf.length; i += 4) { if (buf[i + 2] > 200 && buf[i] < 90) seen++; else if (buf[i + 1] > 200 && buf[i] < 60) under++; } }
    s.renderer.setRenderTarget(null); s.scene.background = bg; for (const [g, mat, vis] of keep) { g.material.dispose(); g.material = mat; g.visible = vis; } for (const o of hide) o.visible = true; rt.dispose(); return { seen, under, marked: blue.skin_torso + blue.skin_legs };
  };
  window.door = () => { const o = []; s.shop.group.traverse((x) => { if (x.isMesh && x.geometry.type === 'CylinderGeometry' && Math.abs(x.position.y - .38) < .001 && x.position.x < -1) o.push(...x.getWorldPosition(new V()).toArray()); }); return o; };
};
async function open(ctx) {
  const p = await ctx.newPage(); p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') p.errors.push(m.text()); });
  await p.goto(url); await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 90000 }); await p.evaluate(probe); return p;
}
const step = (p, t, draw = false) => p.evaluate(([t, d]) => window.__shoppe.step(t, d), [t, draw]);
/** Measurements are taken standing, not in the middle of a step. */
const stand = (p) => p.evaluate(() => { window.__shoppe.animator.weight.next = Infinity; });
const measure = (p) => p.evaluate(() => window.measure());
const shot = async (p, name) => { await step(p, 1 / 30, true); await p.waitForTimeout(280); await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 86 }); };
const slotOf = (p, id) => p.evaluate((id) => window.__shoppe.save.data.assignments.indexOf(id), id);
/** Fills the shelves through the save, so later potions can be drunk without playing the whole game first. */
const unlockAll = async (p) => { await p.evaluate(() => { const { save, ui } = window.__shoppe; for (const n of [10, 20, 35]) { for (const id of save.data.assignments.slice(0, n)) save.discover(id, 1); save.unlock(); } save.data.discoveries = {}; save.discover('01', 1); save.isKnown('01'); ui.refresh(); }); await p.reload(); await p.waitForFunction(() => document.body.dataset.ready); await p.evaluate(probe); };
const pristine = (p) => p.evaluate(() => { document.getElementById('resetScene').click(); });
/** Uses the real interface: open the right shelf, choose the bottle, set the dose with the arrows, press Drink. */
async function drink(p, id, dose, wait) {
  const slot = await slotOf(p, id);
  await p.evaluate(([slot, dose]) => { const $ = (i) => document.getElementById(i), page = Math.floor(slot / 12); for (let i = 0; i < 5; i++) $('prevShelf').click(); for (let i = 0; i < page; i++) $('nextShelf').click(); document.querySelectorAll('#inventory button')[slot % 12].click(); for (let i = 0; i < 5; i++) $('less').click(); for (let i = 0; i < dose; i++) $('more').click(); $('drink').click(); }, [slot, dose]);
  if (wait) await step(p, wait);
}
const DROP = 0, SIP = 1, MOUTHFUL = 2, FULL = 3;

async function gameplay() {
  const ctx = await browser.newContext({ viewport: { width: 1672, height: 941 } }), p = await open(ctx);
  const names = await p.evaluate(() => document.body.innerText + [...document.querySelectorAll('[aria-label]')].map((e) => e.ariaLabel).join('|'));
  check('fresh save hides every potion name', NAMES.length === 57 && !NAMES.some((n) => names.includes(n.name)), `${NAMES.length} names`);
  check('all 12 bottles start as Unknown', await p.evaluate(() => [...document.querySelectorAll('#inventory button')].filter((b) => b.ariaLabel.startsWith('Unknown')).length) === 12);
  { // Now and then she shifts her weight with a small step. One foot leaves the floor, never both.
    await step(p, 3); await p.evaluate(() => { window.__shoppe.animator.weight.next = 0; }); let up = 0, both = 0;
    for (let i = 0; i < 24; i++) { await step(p, 1 / 15); const m = await measure(p); up = Math.max(up, m.solesL, m.solesR); both = Math.max(both, Math.min(m.solesL, m.solesR)); if (!i) await stand(p); }
    check('she shifts her weight with one small step at a time', up > .012 && up < .035 && both < .012, `${(up * 1000).toFixed(0)} mm, the other ${(both * 1000).toFixed(0)} mm`); }
  await step(p, 7); await shot(p, '1-baseline'); const base = await measure(p), door = await p.evaluate(() => window.door());
  check('baseline height is 5 ft 4 in barefoot', near(base.stand - .024, 1.6256, .012), `${(base.stand - .024).toFixed(3)} m measured on the mesh`);

  const doses = await p.evaluate(() => { const o = [], $ = (i) => document.getElementById(i); for (let i = 0; i < 5; i++) $('less').click(); for (let i = 0; i < 4; i++) { o.push($('dose').textContent); $('more').click(); } o.push($('more').disabled); return o; });
  check('dose selection covers four doses and stops at the end', doses.join() === 'A drop,A sip,A mouthful,Full bottle,true', doses.slice(0, 4).join(', '));
  await p.keyboard.press('['); check('keyboard changes the dose', await p.evaluate(() => document.getElementById('dose').textContent) === 'A mouthful');

  // contact between bottle and lips at the moment of swallowing
  await drink(p, '01', FULL, 1.75);
  const gap = await p.evaluate(() => { const s = window.__shoppe, slot = s.shop.slots[s.ui.slot], V = s.tessa.rig.hipShift.constructor; let best = 9;
    const g = s.tessa.meshes.face, q0 = g.geometry.attributes.position, want = s.tessa.rig.by.head.rest.clone().add(new V(0, -.0185, .09)), lips = new V(); let at = 0, near = 9; for (let i = 0; i < q0.count; i++) { const d = lips.fromBufferAttribute(q0, i).distanceTo(want); if (d < near) { near = d; at = i; } } g.getVertexPosition(at, lips);
    slot.bottle.group.updateWorldMatrix(true, true); slot.bottle.group.traverse((o) => { if (!o.isMesh || !o.visible) return; const q = o.geometry.attributes.position, v = new V(); for (let i = 0; i < q.count; i += 3) { v.fromBufferAttribute(q, i).applyMatrix4(o.matrixWorld); best = Math.min(best, v.distanceTo(lips)); } }); return best; });
  check('bottle meets her lips as she swallows', gap < .015, `${(gap * 1000).toFixed(0)} mm`); await shot(p, '2-drinking');
  check('drink cannot be pressed twice', await p.evaluate(() => document.getElementById('drink').disabled));
  await step(p, 1.7); await shot(p, '3-mid-change'); const mid = await measure(p); check('mid-change is between 1x and 2x', mid.head > base.head * 1.05 && mid.head < base.head * 1.95, `${(mid.head / base.head).toFixed(2)}x`);
  // By now she is sitting under the beams. These checks are about her full height, so she is told to stand; `positions` covers the sitting.
  await step(p, 7); check('she has sat down by herself', await p.evaluate(() => window.__shoppe.sim.ducking)); await p.evaluate(() => window.__shoppe.ui.act.pose('stand')); await step(p, 2.5); const g1 = await measure(p); await shot(p, '4-giant-once');
  check('one full Giant’s Draught doubles the visible figure', near(g1.head / base.head, 2, .005), `${(g1.head / base.head).toFixed(3)}x, calculated ${g1.calc.toFixed(3)} m`);
  check('potion is now named and journaled', await p.evaluate(() => /Giant’s Draught/.test(document.getElementById('potion').textContent)));
  await drink(p, '01', FULL, 12); const g2 = await measure(p); await shot(p, '5-giant-twice');
  check('a second full bottle compounds to 4x', near(g2.head / base.head, 4, .005) && near(g2.calc, 4 * 1.6256, .001), `${(g2.head / base.head).toFixed(3)}x`);
  check('roof is breached', await p.evaluate(() => { const d = window.__shoppe.sim.damage; return d.beam && d.ceiling && d.roof; }));
  const planted = (m, s) => Math.abs(m.solesL) < .012 * s && Math.abs(m.solesR) < .012 * s;
  check('feet stay planted at 1x, 2x and 4x', planted(base, 1) && planted(g1, 2) && planted(g2, 4), [base, g1, g2].map((m) => (m.solesL * 1000).toFixed(1) + ' mm').join(', '));
  check('door has not moved', JSON.stringify(await p.evaluate(() => window.door())) === JSON.stringify(door) && door.length > 0);
  check('room cannot be rebuilt through her', await p.evaluate(() => { document.getElementById('rebuild').click(); return window.__shoppe.sim.damage.roof && /too tall/.test(document.getElementById('menuNote').textContent); }));
  const nb = await p.locator('#neutralizer').boundingBox(); check('Neutralizer is on screen after a roof breach', nb && nb.x >= 0 && nb.y >= 0 && nb.x + nb.width <= 1672 && nb.y + nb.height <= 941);
  await p.click('#neutralizer'); await step(p, 5); let r = await measure(p); check('Neutralizer restores her', near(r.head, base.head, .003) && near(r.calc, 1.6256, 1e-9));
  await p.click('#neutralizer'); await step(p, 30); r = await measure(p); check('second Neutralizer and 30 s later: still baseline', near(r.head, base.head, .003) && await p.evaluate(() => !window.__shoppe.sim.effects.length && !window.__shoppe.sim.pending.length));
  check('room can be rebuilt afterwards', await p.evaluate(() => { document.getElementById('rebuild').click(); const d = window.__shoppe.sim.damage; return !d.beam && !d.ceiling && !d.roof; }));
  await step(p, 4); await shot(p, '6-restored');

  await drink(p, '02', FULL, 11); r = await measure(p); await shot(p, '7-pixie'); check('Pixie’s Tonic halves her', near(r.head / base.head, .5, .005) && planted(r, 1), `${(r.head / base.head).toFixed(3)}x`);
  await drink(p, '01', FULL, 11); r = await measure(p); check('Giant’s Draught exactly undoes it', near(r.head / base.head, 1, .003));
  check('no console or page errors', p.errors.length === 0, p.errors.slice(0, 2).join(' | ')); await ctx.close();
}

async function parts() {
  const ctx = await browser.newContext({ viewport: { width: 1672, height: 941 } }), p = await open(ctx); await stand(p); await step(p, 7); const base = await measure(p); let r;
  await p.evaluate(() => { const a = window.__shoppe.save.data.assignments; a.splice(0, a.length, '01', '02', '07', '09', '10', '11', '20', '27', '28', '29', '33', '46'); }); await drink(p, '01', DROP, 5); await drink(p, '02', DROP, 5);
  await p.click('#neutralizer'); await drink(p, '09', FULL, 10); r = await measure(p); await shot(p, '8-hands');
  check('Helping Hands enlarges only the hands', near(r.hand / base.hand, 2.5, .01) && near(r.forearm / base.forearm, 1, .01) && near(r.head / base.head, 1, .003), `hand ${(r.hand / base.hand).toFixed(2)}x, forearm ${(r.forearm / base.forearm).toFixed(2)}x`);
  await drink(p, '01', FULL, 11); r = await measure(p); await shot(p, '9-hands-and-giant'); check('hands stack with overall scale', near(r.hand / base.hand, 5, .01) && near(r.head / base.head, 2, .005), `hand ${(r.hand / base.hand).toFixed(2)}x, head ${(r.head / base.head).toFixed(2)}x`);
  await p.click('#neutralizer');

  for (const id of ['07', '10', '11', '20', '27', '28', '29', '33']) await drink(p, id, SIP, id === '07' ? 16 : 11);
  r = await measure(p); check('eight more effects at once keep geometry finite and her covered', r.finite && r.covered); await shot(p, '10-everything-at-once');
  await p.click('#neutralizer'); await drink(p, '27', FULL, 6); const h1 = await p.evaluate(() => window.__shoppe.sim.shape().hair); await p.click('#neutralizer'); await step(p, 20);
  check('continuous growth stops when interrupted', h1 > 1.3 && await p.evaluate(() => window.__shoppe.sim.shape().hair) === 1, `hair was ${h1.toFixed(2)}x`);
  await drink(p, '46', FULL, 4); await drink(p, '01', FULL, 6); const pend = await p.evaluate(() => window.__shoppe.sim.pending.length); await p.click('#neutralizer'); await step(p, 20); r = await measure(p);
  check('delayed dose never lands after the Neutralizer', pend === 1 && near(r.head, base.head, .003) && near(r.calc, 1.6256, 1e-9));

  const before = await p.evaluate(() => ({ d: Object.keys(window.__shoppe.save.data.discoveries).length, a: window.__shoppe.save.data.assignments.join(), name: document.getElementById('potion').textContent }));
  check('discoveries survived every recovery', before.d === 12, `${before.d} of 12`);
  await p.reload(); await p.waitForFunction(() => document.body.dataset.ready); await p.evaluate(probe);
  const after = await p.evaluate(() => { document.getElementById('openJournal').click(); return { d: Object.keys(window.__shoppe.save.data.discoveries).length, a: window.__shoppe.save.data.assignments.join(), n: document.querySelectorAll('#jlist .entry:not(.unknown)').length, name: document.getElementById('potion').textContent }; });
  check('reload keeps journal, names and bottle assignments', after.d === 12 && after.n === 12 && after.a === before.a && after.name.length > 0 && NAMES.some((n) => n.name === after.name));
  await p.keyboard.press('Escape'); check('Escape closes the journal', await p.evaluate(() => !document.querySelector('dialog[open]')));
  check('no console or page errors', p.errors.length === 0, p.errors.slice(0, 2).join(' | ')); await ctx.close();
}

/** Clothing: order of failure, coverage, independent damage and repair. */
async function wardrobe() {
  const ctx = await browser.newContext({ viewport: { width: 1672, height: 941 } }), p = await open(ctx); await unlockAll(p); await step(p, 2);
  const state = () => p.evaluate(() => Object.fromEntries(Object.entries(window.__shoppe.sim.garments).map(([k, v]) => [k, { ...v, shown: window.__shoppe.tessa.visibleGarments[k] }])));
  const order = await p.evaluate(() => { const s = window.__shoppe, o = []; s.sim.drink('01', 1); for (let i = 0; i < 90; i++) { s.step(.1, false); for (const [k, g] of Object.entries(s.sim.garments)) if (g.broken && !o.includes(k)) o.push(k); } return o; });
  check('the capelet is the first thing to fall away as she grows', order[0] === 'capelet', order.join(', ')); await shot(p, '11-outgrowing');
  check('fallen clothing is lying on the floor', await p.evaluate(() => window.__shoppe.debris.count > 0));
  await p.click('#neutralizer'); await step(p, 6); let g = await state(), r = await measure(p);
  check('Neutralizer restores her size but not her clothes', near(r.calc, 1.6256, 1e-9) && g.capelet.broken && !g.capelet.shown && g.bootL.broken); await shot(p, '12-after-the-giant');
  const mend = (label) => p.evaluate((l) => { document.getElementById('openMenu').click(); document.querySelector(`#wardrobe button[aria-label="Mend the ${l}"]`).click(); const t = document.getElementById('menuNote').textContent; document.querySelector('dialog[open] button').click(); return t; }, label);
  await mend('left boot'); await step(p, .3); g = await state(); check('mending the left boot leaves the right one broken', !g.bootL.broken && g.bootL.shown && g.bootR.broken && !g.bootR.shown && g.capelet.broken);
  r = await measure(p); check('she stands on both feet with one boot on', Math.abs(r.solesL) < .012 && Math.abs(r.solesR) < .03, `${(r.solesL * 1000).toFixed(0)} and ${(r.solesR * 1000).toFixed(0)} mm`);
  await drink(p, '01', FULL, 11); check('a piece cannot be mended while it would split again', /Too tight/.test(await mend('capelet')));
  await drink(p, '01', FULL, 12); await drink(p, '03', FULL, 14); g = await state();
  check('every outer garment can break', Object.values(g).every((x) => x.broken && !x.shown)); await shot(p, '13-every-garment-gone');
  const seen = []; let c = await p.evaluate(() => window.coverage()); seen.push(['giant', c]); check('the model has next to no skin beneath the crop top and shorts', c.marked < 40 && c.under > 20000, `${c.marked} points of skin exist well inside the garments, ${c.under} garment pixels seen`);
  await p.click('#neutralizer'); await step(p, 5); seen.push(['normal size', await p.evaluate(() => window.coverage())]);
  // Extreme shapes with nothing but the crop top and shorts.
  for (const [name, ids] of [['tiny', ['04']], ['long legs', ['11']], ['muscular', ['14']], ['round', ['19']], ['round and muscular giant', ['19', '14', '01']], ['one big limb', ['15']], ['out of proportion', ['16']], ['jelly', ['23']], ['springy', ['26']], ['flat', ['25']], ['upside down', ['36']], ['summer outfit', ['32']], ['hourglass', ['54']], ['heavy', ['52']], ['furry', ['57']], ['parade balloon', ['51']], ['huge ball', ['19', '19', '19']], ['huge muscles', ['14', '14', '14']]]) {
    for (const id of ids) await p.evaluate((id) => { window.__shoppe.sim.drink(id, 2); window.__shoppe.step(9, false); }, id); seen.push([name, await p.evaluate(() => window.coverage())]); await p.click('#neutralizer'); await step(p, 3); }
  // A few pixels in millions can land on a silhouette edge; anything more is a real gap.
  const gaps = seen.filter(([, x]) => x.seen > 12 || x.under < 1500); check('crop top and shorts cover her from 36 directions at every shape', !gaps.length, gaps.length ? gaps.map(([n, x]) => `${n}: ${x.seen}`).join('; ') : `${seen.length} shapes, worst ${Math.max(...seen.map(([, x]) => x.seen))} px`);
  await drink(p, '50', FULL, 6); g = await state(); check('Panacea mends the whole outfit', Object.values(g).every((x) => !x.broken && !x.tear && x.shown) && await p.evaluate(() => window.__shoppe.debris.count === 0));
  await drink(p, '01', FULL, 11); await pristine(p); await step(p, 3); g = await state(); r = await measure(p); check('Reset the scene restores size, clothes and room', Object.values(g).every((x) => !x.broken && x.shown) && near(r.calc, 1.6256, 1e-9) && !await p.evaluate(() => window.__shoppe.sim.damage.beam));
  check('wardrobe: no console or page errors', !p.errors.length, p.errors.slice(0, 2).join(' | ')); await ctx.close();
}

/** Every potion in turn: finite geometry, cover in place, clean recovery. */
async function catalogue(from, to) {
  const ctx = await browser.newContext({ viewport: { width: 836, height: 470 } }), p = await open(ctx); await unlockAll(p); await step(p, 3); const base = await measure(p), bad = [];
  for (const { id, name } of NAMES.slice(from, to)) {
    if (id === '35') await p.evaluate(async () => { const s = window.__shoppe; s.sim.drink('35', 1); for (let i = 0; i < 60 && !s.twin; i++) { s.step(.5, false); await new Promise((r) => setTimeout(r, 200)); } });
    else await drink(p, id, FULL, 9);
    await step(p, .1, true); const r = await measure(p); if (!r.finite) bad.push(`${name}: broken geometry`); if (!r.covered) bad.push(`${name}: not covered`);
    if (id === '35' && !await p.evaluate(() => !!window.__shoppe.twin)) bad.push('no duplicate appeared');
    await pristine(p); await step(p, 3.5); const e = await measure(p); if (!near(e.head, base.head, .004) || !near(e.calc, 1.6256, 1e-9) || await p.evaluate(() => !!window.__shoppe.twin || window.__shoppe.sim.effects.length + window.__shoppe.sim.pending.length > 0)) bad.push(`${name}: not fully undone`);
  }
  check(`potions ${from + 1} to ${to}: finite, covered and fully undone`, !bad.length && !p.errors.length, [...bad, ...p.errors.slice(0, 2)].join('; ')); await ctx.close();
}

/** Real mouse and touch input on the scene. */
async function orbit() {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 700 } }), p = await open(ctx); await step(p, 3); const yaw = () => p.evaluate(() => window.__shoppe.stage.yaw), slot = () => p.evaluate(() => window.__shoppe.ui.slot);
  await p.mouse.move(600, 250); await p.mouse.down(); await p.mouse.move(800, 250, { steps: 8 }); await p.mouse.up(); await step(p, 1, true); const a = await yaw(); check('dragging with a mouse turns the camera', Math.abs(a) > .4, `${(a * 57.3).toFixed(0)} degrees`);
  check('a drag does not pick a bottle', await slot() === 2); check('the way back to the front is offered', await p.isVisible('#front')); await p.click('#front'); await step(p, 4, true); check('it returns to the front', Math.abs(await yaw()) < .02 && !await p.isVisible('#front'));
  const at = await p.evaluate(() => { const s = window.__shoppe, q = s.shop.slots[7].anchor, V = s.tessa.rig.hipShift.constructor, v = q.getWorldPosition(new V()); v.y += .12; v.project(s.stage.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }); await p.mouse.click(...at); check('clicking a bottle picks it', await slot() === 7); await ctx.close();
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }), q = await open(m); await step(q, 3); const cdp = await m.newCDPSession(q), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const scroll = await q.evaluate(() => [scrollX, scrollY].join()); await touch('touchStart', 300, 300); for (let i = 1; i <= 10; i++) await touch('touchMove', 300 - i * 18, 300); await touch('touchEnd'); await step(q, 1, true); const t = await q.evaluate(() => window.__shoppe.stage.yaw);
  check('swiping on an emulated phone turns the camera, not the page', Math.abs(t) > .4 && scroll === await q.evaluate(() => [scrollX, scrollY].join()), `${(t * 57.3).toFixed(0)} degrees`); const wide = await q.evaluate(() => window.__shoppe.stage.zoom), two = (type, d) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 195, y: 330 - d, id: 0 }, { x: 195, y: 330 + d, id: 1 }] });
  const yaw0 = await q.evaluate(() => window.__shoppe.stage.yaw); await two('touchStart', 40); for (let i = 1; i <= 8; i++) await two('touchMove', 40 + i * 12); await two('touchEnd'); await step(q, 1, true); const close = await q.evaluate(() => window.__shoppe.stage.zoom); check('spreading two fingers zooms in', close > wide * 1.8, `${wide.toFixed(2)}x to ${close.toFixed(2)}x`); await shot(q, '15-pinched-in');
  await two('touchStart', 140); for (let i = 1; i <= 8; i++) await two('touchMove', 140 - i * 15); await two('touchEnd'); await step(q, 1, true); const far = await q.evaluate(() => window.__shoppe.stage.zoom); check('pinching zooms out without turning the camera', far < close * .4 && Math.abs(await q.evaluate(() => window.__shoppe.stage.yaw) - yaw0) < .05, `${far.toFixed(2)}x`);
  await q.click('#front'); await step(q, 4, true); check('the way back also resets the zoom', Math.abs(await q.evaluate(() => window.__shoppe.stage.zoom) - 1) < .03); for (const [width, height] of [[390, 780], [360, 640], [320, 568]]) { await q.setViewportSize({ width, height }); await q.evaluate(() => { const s = window.__shoppe; s.save.openAll(); s.ui.act.opened(); s.stage.yaw = .8; }); await step(q, .5, true); const r = await q.evaluate(() => { const o = ['openPoses', 'prevShelf', 'shelfNo', 'nextShelf', 'front', 'neutralizer'].map((i) => document.getElementById(i).getBoundingClientRect()); return { clear: o.every((b, i) => b.width >= 39.5 && (!i || b.left >= o[i - 1].right - 1)), right: o[5].right }; }); check(`the bottom row fits a phone ${width} wide, Neutralizer uncovered`, r.clear && r.right <= width, Math.round(r.right)); }
  check('orbit: no errors', !p.errors.length && !q.errors.length, [...p.errors, ...q.errors].slice(0, 2).join(' | ')); await m.close();
}

/** Loose timber, loose clothes, hair and hems all move by simulation. These read the moving parts themselves. */
async function physics() {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 700 } }), p = await open(ctx); await step(p, 2);
  const take = async (id, wait) => { await p.evaluate((id) => window.__shoppe.sim.drink(id, 1), id); await step(p, wait); };
  const tip = () => p.evaluate(() => { const r = window.__shoppe.tessa.rig, j = r.by.hairB4, h = r.by.head; return r.point(j, j.dir.clone().multiplyScalar(j.restLength)).applyMatrix4(r.root).y - h.P.clone().applyMatrix4(r.root).y; });
  const up = await tip(); await take('36', 10); const over = await tip(); check('hair hangs toward the floor both ways up', up < -.15 && over < -.10, `${up.toFixed(2)} m upright, ${over.toFixed(2)} m upside down`); await shot(p, '16-upside-down'); await p.click('#neutralizer'); await step(p, 5);
  const hem = () => p.evaluate(() => { const u = window.__shoppe.tessa.drop.capelet, d = u.uDrop.value.image.data; let m = 0; for (let i = 0; i < d.length; i++) if (i % 4 < 3) m = Math.max(m, (d[i] & 0x7fff) / 1024); return { moved: m, on: u.uDropK.value.x > 0, finite: ![...d].some((x) => (x & 0x7c00) === 0x7c00) }; });
  const still = await hem(); await p.evaluate(() => { window.__shoppe.sim.drink('36', 1); }); await step(p, 5); const lively = await hem(); check('the capelet hangs and swings by simulation', lively.finite && still.on && lively.on && lively.moved > 6, `cloth offset ${JSON.stringify(lively)}`); await p.click('#neutralizer'); await step(p, 5);
  const pile = () => p.evaluate(() => { const r = window.__shoppe.shop.rubble, m = r.group.children.map((c) => c.position); return { n: r.count, low: Math.min(...m.map((v) => v.y)), high: Math.max(...m.map((v) => v.y)), settled: r.settled, ok: m.every((v) => Number.isFinite(v.x + v.y + v.z)) }; });
  await take('01', 9); await p.evaluate(() => { const s = window.__shoppe; s.sim.drink('01', 1); for (let i = 0; i < 600 && !s.sim.damage.roof; i++) s.step(1 / 30, false); }); await step(p, .3); const first = await pile(); await shot(p, '17-roof-breaking'); await step(p, 14); const last = await pile(); await shot(p, '18-rubble');
  check('ceiling and roof break into loose pieces that fall', first.n > 60 && first.high > 4 && last.ok && last.low > -.05 && last.high < first.high, `${first.n} pieces, highest ${first.high.toFixed(1)} m then ${last.high.toFixed(1)} m`); check('the pile comes to rest', last.settled);
  const scraps = await p.evaluate(() => { const s = window.__shoppe, c = s.debris.pieces.filter((q) => q.cage); return { n: c.length, ok: c.every((q) => q.cage.p.every((v) => Number.isFinite(v.x) && v.y > -.01)), top: Math.max(...c.map((q) => q.cage.middle().y)) }; }); check('torn clothes come to rest on the floor or on the rubble', scraps.n > 5 && scraps.ok && scraps.top < 3, JSON.stringify(scraps));
  const cost = await p.evaluate(() => { const t = performance.now(); for (let i = 0; i < 60; i++) window.__shoppe.step(1 / 60, false); return (performance.now() - t) / 60; }); check('a settled pile costs almost nothing', cost < 8, `${cost.toFixed(1)} ms a frame without drawing`);
  await p.click('#neutralizer'); await step(p, 4); await p.evaluate(() => document.getElementById('rebuild').click()); await step(p, .5); check('rebuilding clears the rubble', (await pile()).n === 0);
  for (const id of ['01', '02', '19', '14', '52', '12', '13']) { const ok = await p.evaluate((id) => { const s = window.__shoppe; for (let i = 0; i < 2; i++) { s.sim.drink(id, 10); s.step(9, false); } s.step(.1); const m = window.measure(); return Number.isFinite(m.head) && Number.isFinite(m.calc); }, id); await p.click('#neutralizer'); await step(p, 5); const r = await measure(p); if (!ok || !near(r.calc, 1.6256, 1e-9)) check(`two cauldrons of ${id} stay finite and curable`, false); } check('two whole cauldrons of anything stay finite and curable', true);
  { const q = await open(ctx); await step(q, 1); const racks = () => q.evaluate(() => window.__shoppe.shop.racks.map((r) => ({ x: r.x, gap: r.pivot.position.x - r.solid.position.x, bottle: window.__shoppe.shop.slots[r.first].anchor.position.x - window.__shoppe.shop.slots[r.first].home.x }))); const swung = () => q.evaluate(() => window.__shoppe.shop.leaf.rotation.y);
    await q.evaluate(() => { window.__shoppe.ui.act.resetScene(); window.__shoppe.step(8, false); }); const shut = await swung(); await q.evaluate(() => { window.__shoppe.sim.become({ inflate: 5, scale: 3.6 }); window.__shoppe.step(5, false); }); const out = await racks(), ajar = await swung(); check('racks slide aside with their bottles when she grows into them, and the door swings open', out.every((r) => r.x > .4 && Math.abs(Math.abs(r.bottle) - r.x) < .1 && Math.abs(r.gap) < .1) && shut === 0 && ajar < -.8, `${out.map((r) => r.x.toFixed(2)).join(' and ')} m, door ${(-ajar * 57.3).toFixed(0)} degrees`);
    await q.evaluate(() => { const s = window.__shoppe; s.ui.act.neutralize(); s.step(7, false); s.sim.restoreRoom(); s.step(6, false); }); const home = await racks(); check('racks and door go back', home.every((r) => r.x < .02 && Math.abs(r.bottle) < .02) && Math.abs(await swung()) < .02); check('furniture: no errors', !q.errors.length, q.errors.slice(0, 2).join(' | ')); }
  check('physics: no errors', !p.errors.length, p.errors.slice(0, 2).join(' | ')); await ctx.close();
}

/** The cauldron, used the way a player would: through the page. */
async function brewing() {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 700 } }), p = await open(ctx); await step(p, 1); await p.evaluate(() => { const s = window.__shoppe; s.save.discover('01', 1); s.ui.refresh(); });
  await p.click('#openBrew'); check('the brew button opens the cauldron, with nothing chosen', await p.evaluate(() => document.getElementById('brewing').open && document.getElementById('doBrew').disabled)); check('a hunch names a known bottle', /Giant’s Draught/.test(await p.textContent('#hunches')));
  await p.click('#stock button:nth-child(1)'); await p.click('#stock button:nth-child(3)'); await p.click('#finish button:nth-child(2)'); await shot(p, '19-brewing'); const two = await p.evaluate(() => window.__shoppe.save.data.assignments.slice(0, 3)); await p.click('#doBrew'); await step(p, 1.1); await shot(p, '20-cauldron'); await step(p, 4);
  const made = await p.evaluate(() => { const s = window.__shoppe; return { b: s.save.data.brews, slot: s.ui.slot, name: document.getElementById('potion').textContent, shelf: document.getElementById('shelfNo').textContent, on: s.shop.slots.filter((x) => x.filled).length }; });
  check('two bottles and a method make one brew on a shelf of its own', made.b.length === 1 && made.slot === 60 && made.name === 'New brew' && /Brews/.test(made.shelf) && made.on === 1 && JSON.stringify(made.b[0].recipes) === JSON.stringify([[...[two[0], two[2]].sort(), 'shake']]), JSON.stringify(made));
  await p.click('#drink'); await step(p, 14); for (let i = 0; i < 9; i++) await p.keyboard.press('e'); await step(p, 5); await p.keyboard.press('c'); await step(p, 12); check('drinking it identifies it', await p.evaluate(() => window.__shoppe.save.isKnown(window.__shoppe.save.data.brews[0].id)), await p.textContent('#potion'));
  await p.click('#openJournal'); check('the journal keeps the recipe', /Brews, 1 of 24/.test(await p.textContent('#jlist')) && /shaken/.test(await p.textContent('#jlist'))); await p.click('#journal .close'); await p.click('#openBrew'); await p.click('#stock button:nth-child(3)'); await p.click('#stock button:nth-child(1)'); check('a recipe tried before says what it makes', /Makes/.test(await p.textContent('#finish button:nth-child(2)')) && /Never tried/.test(await p.textContent('#finish button:nth-child(1)'))); await p.click('#brewing .close');
  await p.click('#neutralizer'); await step(p, 3); const spot = await p.evaluate(() => { const s = window.__shoppe, v = s.shop.cauldron.hit.getWorldPosition(s.tessa.rig.hipShift.clone()); v.y += .4; v.project(s.stage.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }); await p.mouse.click(...spot); check('tapping the cauldron opens it too', await p.evaluate(() => document.getElementById('brewing').open)); await p.keyboard.press('Escape'); await p.click('#prevShelf'); check('the shop’s own shelves are still there', await p.evaluate(() => window.__shoppe.ui.slot < 12));
  check('brewing: no errors', !p.errors.length, p.errors.slice(0, 2).join(' | ')); await ctx.close();
}
/** Every brew, drunk and undone. Split in four so the parts can run side by side. */
async function feats() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), p = await open(ctx); await step(p, 1);
  const state = () => p.evaluate(() => [...window.__shoppe.save.data.feats]); check('achievements: none for a new player', !(await state()).length);
  await p.click('#drink'); await step(p, 14); const one = await state(); check('the first discovery earns one', one.includes('first'), one.join());
  await p.click('#neutralizer'); await step(p, 3); check('the Neutralizer earns one and takes none away', (await state()).includes('clean') && (await state()).includes('first'));
  await p.click('#openJournal'); await p.click('#jtabs [data-page=feats]'); const page = await p.evaluate(() => { const j = document.getElementById('journal'); return { got: document.querySelectorAll('.feat:not(.locked)').length, all: document.querySelectorAll('.feat').length, over: j.scrollWidth - j.clientWidth, locked: !document.querySelector('.locked h3'), count: document.getElementById('jcount').textContent }; });
  check('the journal page lists every achievement and hides the names still to earn', page.got === (await state()).length && page.all === 32 && page.locked, page.count); check('the page fits a phone', page.over <= 0, page.over);
  await shot(p, '23-achievements'); await p.click('#jtabs [data-page=potions]'); check('and back to the potions', (await p.locator('#jlist .entry').count()) === 12); await p.click('#journal .close');
  const was = await state(); await p.reload(); await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 }); check('achievements survive a reload', (await state()).join() === was.join()); check('no page errors', !p.errors.length, p.errors.slice(0, 2).join('; ')); await ctx.close();
}
async function brews(from, to) {
  const ctx = await browser.newContext({ viewport: { width: 700, height: 500 } }), p = await open(ctx); await step(p, 1); const bad = [];
  for (let i = from; i < to; i++) { const id = `b${String(i + 1).padStart(2, '0')}`; const r = await p.evaluate((id) => { const s = window.__shoppe, out = []; s.sim.drink(id, 1); for (let k = 0; k < 8; k++) { s.step(1.5, false); if (k === 3) s.stage.yaw = 2.6; if (k === 5) s.stage.yaw = 0; const m = window.measure(); if (!m.finite) out.push('not finite'); if (!m.covered) out.push('not covered'); } s.step(.1); const c = window.coverage(); if (c.seen) out.push(`${c.seen} px of skin where the base layer belongs`); s.ui.act.neutralize(); s.step(1.5, false); if (Math.abs(s.sim.height() - 1.6256) > 1e-3) out.push('not undone'); s.ui.act.resetScene(); s.step(.3, false); return out; }, id); if (r.length) bad.push(`${id}: ${[...new Set(r)].join(', ')}`); }
  check(`brews ${from + 1} to ${to}: finite, covered and fully undone`, !bad.length && !p.errors.length, [...bad, ...p.errors.slice(0, 2)].join('; ')); await ctx.close();
}

/** Closing the page and opening it again, as a phone does to a tab in the background. */
async function returning() {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } }), p = await open(ctx); await step(p, 1.2);
  const look = () => p.evaluate(() => { const s = window.__shoppe, w = s.sim.garments; return { height: +s.sim.height().toFixed(2), head: +s.tessa.rig.by.head.bone.matrixWorld.elements[13].toFixed(1), broken: Object.keys(w).filter((g) => w[g].broken).join(), damage: Object.values(s.sim.damage).join(), stance: s.sim.stance, outfit: s.sim.outfit, colour: JSON.stringify(s.sim.shape().hairColor), pieces: s.shop.rubble.count, settled: s.shop.rubble.settled, known: s.save.known }; });
  const again = async () => { await p.reload(); await p.waitForFunction(() => document.body.dataset.ready === '1'); return p.evaluate(() => performance.now()); };
  await p.evaluate(() => { const s = window.__shoppe; s.ui.act.wear('stargazer'); s.sim.drink('01', 1); s.step(8, false); s.sim.drink('01', 1); s.step(16, false); s.ui.act.pose('kneel'); s.step(3); }); const was = await look(), wait = await again(); await step(p, .1); const now = await look();
  check('after a reload she, her clothes and the room are as they were', JSON.stringify({ ...now, pieces: 0 }) === JSON.stringify({ ...was, pieces: 0 }) && now.damage === 'true,true,true', JSON.stringify([was, now])); check('the fallen roof is already lying there', now.settled && now.pieces > 40, `${now.pieces} pieces, open after ${(wait / 1000).toFixed(1)} s`); await shot(p, '22-back-again');
  await p.click('#neutralizer'); await step(p, 5); check('the Neutralizer still cures her afterwards', await p.evaluate(() => { const s = window.__shoppe.sim, h = s.height(); return Math.abs(h - 1.6256) < .02; }));
  const tidy = () => p.evaluate(() => { const b = document.getElementById('tidy'), s = window.__shoppe.sim; return [b.hidden ? '' : b.textContent, Object.values(s.damage).some(Boolean), s.damaged().length].join(); }); const t0 = await tidy(); await p.click('#tidy'); await step(p, 3); const t1 = await tidy(); await p.click('#tidy'); await step(p, 3); const t2 = await tidy();
  check('one button restores the room, then mends her clothes, then goes away', t0.startsWith('Restore the room,true') && t1.startsWith('Mend her clothes,false') && t2 === ',false,0', [t0, t1, t2].join(' | '));
  await p.evaluate(() => { const s = window.__shoppe; s.ui.act.resetScene(); s.step(5); }); await again(); check('a reset scene stays reset', await p.evaluate(() => !window.__shoppe.sim.touched));
  await step(p, 1.5); await p.evaluate(() => { window.__shoppe.step(0, false); }); await ctx.addInitScript(() => { if (!sessionStorage.spoiled) { sessionStorage.spoiled = 1; localStorage.setItem('potion-shoppe/scene', '{"v":1,"time":"soon"}'); } }); await again(); check('a spoiled scene is ignored and the journal is kept', await p.evaluate(() => !window.__shoppe.sim.touched && window.__shoppe.save.known > 0));
  check('coming back: no errors', !p.errors.length, p.errors.slice(0, 2).join(' | ')); await ctx.close();
}

/** Seated, kneeling and other positions, chosen by the player or taken by herself under a low ceiling. */
async function positions() {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } }), p = await open(ctx); await step(p, 1);
  const crown = () => p.evaluate(() => { const s = window.__shoppe, h = s.tessa.rig.by.head, y = h.bone.matrixWorld.elements[13]; return { gap: (s.sim.crownHeight() - y) / s.sim.shape().scale, head: y, ...window.measure() }; }), stand = await crown();
  const bad = [], seen = {}; for (const id of ['sit', 'crossed', 'knees', 'kneel', 'crouch', 'hips', 'wave', 'reach']) for (const outfit of ['witch', 'stargazer', 'field']) {
    await p.evaluate(([id, outfit]) => { const s = window.__shoppe; s.ui.act.pose('stand'); s.ui.act.wear(outfit); s.step(1.5, false); s.ui.act.pose(id); s.step(2.5); }, [id, outfit]); const r = await crown(); if (outfit === 'witch') seen[id] = r.head.toFixed(2);
    if (!r.finite || !r.covered) bad.push(`${id} in ${outfit}: finite ${r.finite}, covered ${r.covered}`); if (Math.abs(r.gap - stand.gap) > .11) bad.push(`${id}: head is ${(r.gap - stand.gap).toFixed(2)} m off what the game thinks`);
  }
  check('all positions in three outfits: finite, covered, and as low as the game thinks', !bad.length, bad.slice(0, 4).join('; ') || JSON.stringify(seen));
  const seat = await p.evaluate(() => { const s = window.__shoppe, V = s.tessa.rig.hipShift.constructor, v = new V(), m = s.tessa.meshes.shorts, o = {}; s.ui.act.wear('witch'); for (const [name, shape] of [['usual', {}], ['heavy', { heft: 3 }], ['strong', { muscle: 1 }]]) for (const id of ['sit', 'crossed', 'knees']) { s.sim.neutralize(); s.step(3, false); s.sim.become(shape); s.sim.pose(id); s.step(3); let low = 9; for (let i = 0; i < m.geometry.attributes.position.count; i++) { m.getVertexPosition(i, v); low = Math.min(low, v.applyMatrix4(m.matrixWorld).y); } o[`${name} ${id}`] = +(low * 100 / s.sim.shape().scale).toFixed(1); } s.ui.act.neutralize(); s.sim.freshen(); s.step(4, false); return o; });
  check('she sits on the floor, not above it', Object.values(seat).every((v) => Math.abs(v) < 2.6), 'cm: ' + JSON.stringify(seat));
  await p.evaluate(() => { const s = window.__shoppe; s.ui.act.wear('witch'); s.ui.act.pose('stand'); s.step(2); }); await p.click('#stage', { position: { x: 500, y: 40 } }); await p.keyboard.press('p'); const open_ = await p.evaluate(() => !document.getElementById('poses').hidden); await p.click('[data-pose=kneel]'); await step(p, 2);
  check('P opens the positions, and picking one moves her and marks it', open_ && await p.evaluate(() => window.__shoppe.sim.posture.kneel === 1 && document.querySelector('[data-pose=kneel]').getAttribute('aria-pressed') === 'true')); await p.click('[data-pose=stand]'); await p.keyboard.press('Escape'); await step(p, 2);
  const auto = await p.evaluate(() => { const s = window.__shoppe, beam = 11 * .3048, head = () => s.tessa.rig.by.head.bone.matrixWorld.elements[13] + .17 * s.sim.shape().scale, out = { under: true }; s.sim.drink('01', 1); for (let i = 0; i < 60; i++) { s.step(.2, false); if (head() > beam) out.under = false; } out.sat = s.sim.posture.sit; out.beam = s.sim.damage.beam; out.tall = s.sim.height(); return out; }); await shot(p, '21-minding-the-beams');
  check('she sits down rather than hit the beams', auto.sat === 1 && !auto.beam && auto.under && auto.tall > 3, `${auto.tall.toFixed(2)} m tall`);
  const after = await p.evaluate(() => { const s = window.__shoppe; s.sim.drink('01', 1); s.step(3.2, false); const mid = s.sim.posture.sit; s.step(11); return { mid, sit: s.sim.posture.sit, roof: s.sim.damage.roof }; }); check('she outgrows the room sitting, then stands up through the roof', after.mid === 1 && after.sit === 0 && after.roof, JSON.stringify(after));
  await p.evaluate(() => { const s = window.__shoppe; s.sim.neutralize(); s.sim.restoreRoom(); s.sim.freshen(); s.step(5); s.ui.act.pose('sit'); s.step(2); s.ui.act.drink?.(); s.sim.drink('08', 1); s.step(1.4); }); const sip = await p.evaluate(() => { const s = window.__shoppe, h = s.tessa.rig.by.head.bone.matrixWorld.elements, b = s.animator.bottle.position; return Math.hypot(b.x * 1 - h[12], b.y - h[13], b.z - h[14]); }); check('she can drink sitting down', sip < .42, `${sip.toFixed(2)} m from her lips`);
  check('positions: no errors', !p.errors.length, p.errors.slice(0, 2).join(' | ')); await ctx.close();
}

/** The sandbox: stays shut until it is earned, then every dial at both ends and thirty random mixtures. */
async function sandbox() {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 640 } }), p = await open(ctx); await step(p, 1); const shown = () => p.evaluate(() => !document.getElementById('openSandbox').hidden);
  await p.keyboard.press('x'); check('the sandbox is out of sight on a new save', !(await shown()) && await p.evaluate(() => document.getElementById('sandbox').hidden));
  { const alone = await browser.newContext({ viewport: { width: 1000, height: 640 } }), p = await open(alone); await step(p, 1); const said = () => p.evaluate(() => document.getElementById('notice').textContent), sip = async () => { await p.evaluate(() => { window.__shoppe.sim.drink('27', .3); }); await step(p, 9); await p.waitForTimeout(50); }; await p.evaluate(() => { window.__said = []; new MutationObserver(() => window.__said.push(document.getElementById('notice').textContent)).observe(document.getElementById('notice'), { childList: true, subtree: true, characterData: true }); }); await sip(); await sip(); await sip(); await p.waitForFunction(() => window.__said.some((t) => t.startsWith('The other bottles')), null, { timeout: 20000 }).catch(() => {}); const n = await p.evaluate(() => window.__said.filter((t) => t.startsWith('The other bottles')).length); check('drinking the same first bottle again points to the others, once', n === 1, `${n} times, now “${await said()}”`); await alone.close(); }
  await p.click('#openMenu'); await p.click('#skip'); const early = await shown(); await p.click('#skip'); await p.keyboard.press('Escape');
  check('skipping ahead asks first, opens everything and names nothing', !early && await shown() && await p.evaluate(() => window.__shoppe.save.known === 0 && window.__shoppe.save.data.assignments.length === 57));
  await p.click('#openSandbox'); await p.click('#tabs button:nth-child(2)'); await p.locator('#dials input').nth(1).focus(); await p.keyboard.press('End'); await step(p, 3);
  const h = await p.evaluate(() => ({ hands: window.__shoppe.sim.shape().hands, say: document.querySelectorAll('#dials output')[1].textContent, ...window.measure() })); check('a dial works from the keyboard and changes her', near(h.hands, 10, .02) && h.finite && h.covered, `hands ${h.hands.toFixed(2)}, shown as ${h.say}`);
  await p.click('#keepLook'); await p.click('#undial'); await step(p, 4); const plain = await p.evaluate(() => window.__shoppe.sim.shape().hands); await p.click('.look button'); await step(p, 4); const again = await p.evaluate(() => window.__shoppe.sim.shape().hands); check('a look can be saved, left and returned to', near(plain, 1, .01) && near(again, 10, .02), `${plain.toFixed(2)} then ${again.toFixed(2)}`);
  await p.click('#tabs button:nth-child(2)'); const was = await p.locator('#dials output').nth(1).textContent(); await p.click('#undial'); const dials = await p.locator('#dials output').allTextContents(); await step(p, 4); check('resetting her puts every slider back at once', was === '10×' && dials.length > 3 && dials.every((v) => v === '1×'), `${was}, then ${dials.join(' ')}`);
  await p.click('#neutralizer'); await step(p, 6); check('the Neutralizer clears the dials', await p.evaluate(() => !window.__shoppe.sim.tuned && Math.abs(window.__shoppe.sim.shape().hands - 1) < 1e-3));
  const bad = await p.evaluate(() => { const s = window.__shoppe, bad = []; const look = (name) => { s.step(3, false); s.step(.05); const m = window.measure(); if (!m.finite) bad.push(`${name} not finite`); if (!m.covered) bad.push(`${name} not covered`); };
    for (const g of s.dials) for (const d of g.dials) for (const v of [d.min, d.max]) { s.sim.become({ [d.channel]: v }); look(`${d.name} at ${v}`); }
    for (let i = 0; i < 30; i++) { s.ui.act.dials.surprise(); look(`mixture ${i + 1} ${JSON.stringify(s.sim.shape())}`); } return bad; });
  check('every dial at both ends and thirty random mixtures: finite and covered', !bad.length, bad.slice(0, 3).join('; ')); check('sandbox: no errors', !p.errors.length, p.errors.slice(0, 2).join(' | ')); await ctx.close();
}

/** Listens to every sound by rendering it to a buffer, then checks that the game asks for them at the right moments. */
async function sound() {
  const ctx = await browser.newContext({ viewport: { width: 700, height: 500 } }), p = await open(ctx); await step(p, 1);
  const heard = await p.evaluate(async () => { const { EFFECTS } = window.__shoppe.audio, out = []; for (const [name, make] of Object.entries(EFFECTS)) for (const pitch of [.28, 1, 2.2]) { const a = new OfflineAudioContext(1, 44100 * 3, 44100); make(a, a.destination, .01, pitch); const d = (await a.startRendering()).getChannelData(0); let peak = 0, sum = 0, tail = 0, bad = false; for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (!Number.isFinite(v)) bad = true; if (v > peak) peak = v; sum += v * v; if (i > 44100 * 2.8 && v > tail) tail = v; } out.push({ name, pitch, peak, rms: Math.sqrt(sum / d.length), tail, bad }); } return out; });
  const odd = heard.filter((h) => h.bad || h.peak < .015 || h.peak > .98 || h.tail > .002); check('every sound is audible, never clips, and ends', heard.length === 78 && !odd.length, odd.map((h) => `${h.name} at ${h.pitch}: peak ${h.peak.toFixed(3)}, tail ${h.tail.toFixed(4)}`).join('; ') || `${heard.length / 3} sounds at three sizes`);
  const asked = await p.evaluate(() => { const s = window.__shoppe, log = []; s.sound.play = (n) => log.push(n); s.sim.drink('01', 1); s.step(9, false); s.sim.drink('01', 1); s.step(9, false); s.sim.drink('26', 1); s.step(5, false); s.ui.act.neutralize(); s.step(1, false); return [...new Set(log)]; });
  check('drinking, tearing, breaking and curing all make themselves heard', ['cork', 'gulp', 'chime', 'rip', 'snap', 'buckle', 'crack', 'thud', 'boing', 'sparkle'].every((n) => asked.includes(n)), asked.join(', '));
  await p.click('#stage', { position: { x: 350, y: 60 } });
  const said = await p.evaluate(async () => {
    const s = window.__shoppe, until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 50)); return !!f(); }, line = 'Oh... it’s me. I’m the one changing.';
    if (!await until(() => s.sound.port())) return { why: 'no audio' }; s.voice.load(); await until(() => s.voice.say(line, 1, 1) > 0);
    const { a, out } = s.sound.port(), ear = a.createAnalyser(), d = new Float32Array(ear.fftSize), usual = s.voice.say(line, 1, 1), giant = s.voice.say(line, 8, 1), tiny = s.voice.say(line, .1, 1); out.connect(ear); const long = s.voice.say(line, 1, 1); let peak = 0, mouth = 0, t = performance.now(), last = t;
    while (performance.now() - t < 1500) { await new Promise((r) => setTimeout(r, 30)); const n = performance.now(); mouth = Math.max(mouth, s.voice.update((n - last) / 1000, 1, 1) ?? 0); last = n; ear.getFloatTimeDomainData(d); for (const v of d) peak = Math.max(peak, Math.abs(v)); }
    for (let i = 0; i < 40; i++) s.voice.update(.2, 1, 1); const quiet = s.voice.left === 0; s.voice.on = false; const off = s.voice.say(line, 1, 1); s.voice.on = true; return { usual, giant, tiny, long, peak, mouth, quiet, off };
  });
  check('her recorded voice is heard, moves her mouth, and is lower and slower when she is big', said.usual > 1 && said.giant > said.usual * 1.2 && said.tiny < said.usual * .8 && said.peak > .02 && said.mouth > .3 && said.quiet && said.off === 0, JSON.stringify(said));
  await p.keyboard.press('m'); const off = await p.evaluate(() => [window.__shoppe.sound.on, window.__shoppe.save.data.settings.sound]); await p.keyboard.press('m'); check('M turns sound off and on, and the choice is saved', !off[0] && !off[1] && await p.evaluate(() => window.__shoppe.sound.on && window.__shoppe.save.data.settings.sound)); check('sound: no errors', !p.errors.length, p.errors.slice(0, 2).join(' | ')); await ctx.close();
}

/** What she wears must be drawn, at every stage of damage. Compares each garment's pixels with the same garment undamaged. */
async function fabric() {
  const ctx = await browser.newContext({ viewport: { width: 700, height: 500 } }), p = await open(ctx); await step(p, 2); const bad = [];
  for (const outfit of ['witch', 'stargazer', 'hedge', 'field', 'midwinter']) { const r = await p.evaluate((outfit) => { const s = window.__shoppe, T = s.three, m = s.tessa.meshes; s.ui.act.wear(outfit); s.step(.3, false); const cam = s.stage.camera, rt = new T.WebGLRenderTarget(350, 250), buf = new Uint8Array(350 * 250 * 4), out = [];
      const count = (names) => { const keep = [...s.scene.children, ...s.tessa.group.children].map((o) => [o, o.visible]); for (const [o] of keep) o.visible = o === s.tessa.group || o.isLight || names.some((n) => m[n] === o); s.renderer.setRenderTarget(rt); s.renderer.setClearColor(0, 0); s.renderer.clear(); const bg = s.scene.background; s.scene.background = null; s.renderer.render(s.scene, cam); s.renderer.readRenderTargetPixels(rt, 0, 0, 350, 250, buf); s.scene.background = bg; s.renderer.setRenderTarget(null); for (const [o, v] of keep) o.visible = v; let n = 0; for (let i = 3; i < buf.length; i += 4) if (buf[i] > 0 || buf[i - 1] + buf[i - 2] + buf[i - 3] > 0) n++; return n; };
      for (const g of ['turtleneck', 'skirt', 'tights', 'capelet']) { const names = s.tessa.meshesOf(g).filter((n) => m[n].visible && !/lining|clasp/.test(n)); if (!names.length) continue; const whole = count(names); for (const t of [.05, .17, .4, .8]) { s.tessa.cloth[g].tear.value = t; const n = count(names); if (whole > 50 && n < whole * .55) out.push(`${outfit} ${g} at ${t}: ${n} of ${whole}`); } s.tessa.cloth[g].tear.value = 0; }
      rt.dispose(); return out; }, outfit); bad.push(...r); }
  // Jelly, glass and half invisibility are drawn through a pass of their own. It has to show as much of her as a plain drawing of the same moment does.
  const thin = []; for (const [id, dose] of [['23', 1], ['24', 1], ['30', .5]]) { const [plain, veiled] = await p.evaluate(([id, dose]) => { const s = window.__shoppe, gl = s.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, g = s.tessa.group; s.ui.act.neutralize(); s.step(6, false); s.sim.drink(id, dose); s.step(8, false); s.step(1 / 60);
      const grab = () => { const b = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; }, veil = grab(), draw = (v) => { g.visible = v; s.renderer.render(s.scene, s.stage.camera); const b = grab(); g.visible = true; return b; }, plain = draw(true), empty = draw(false);
      const differ = (a) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - empty[i]) + Math.abs(a[i + 1] - empty[i + 1]) + Math.abs(a[i + 2] - empty[i + 2]) > 12) n++; return n; }; return [differ(plain), differ(veil)]; }, [id, dose]); if (plain < 2000 || veiled < plain * .8) thin.push(`${id}: ${veiled} of ${plain}`); }
  check('she stays fully dressed as jelly, as glass and half invisible', !thin.length, thin.join('; '));
  check('damaged clothes stay visible in all five outfits', !bad.length, bad.slice(0, 4).join('; ')); check('fabric: no errors', !p.errors.length, p.errors.slice(0, 2).join(' | ')); await ctx.close();
}

/** Shelves open at 10, 20 and 35 discoveries. */
async function shelves() {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 700 } }), p = await open(ctx), counts = []; await step(p, 2);
  for (const n of [10, 20, 35]) { const [ready, id] = await p.evaluate((n) => { const { save } = window.__shoppe, open = save.data.assignments.filter((x) => !save.isKnown(x));
      // Set one aside that shows its result on its own, then discover others until it will be the one that counts.
      const id = open.find((x) => ['01', '02', '10', '11', '20', '29', '14', '12', '13', '17', '21', '23', '24', '26', '34', '39', '40', '05', '19', '25'].includes(x)); for (const x of open) if (x !== id && save.known < n - 1) save.discover(x, 1); return [save.known, id]; }, n);
    const had = await p.evaluate(() => window.__shoppe.save.data.assignments.length); await drink(p, id, SIP, 9); await p.click('#neutralizer'); await step(p, 3); counts.push(`${ready + 1}: ${had} to ${await p.evaluate(() => window.__shoppe.save.data.assignments.length)}`); }
  check('new bottles arrive at 10, 20 and 35 discoveries', counts.join() === '10: 12 to 25,20: 25 to 43,35: 43 to 57', counts.join(', '));
  check('concentrated doses open at 35', await p.evaluate(() => { for (let i = 0; i < 7; i++) document.getElementById('more').click(); return document.getElementById('dose').textContent; }) === 'Whole cauldron');
  const looks = await p.evaluate(() => { const $ = (i) => document.getElementById(i), o = []; for (let i = 0; i < 5; i++) $('prevShelf').click(); for (let k = 0; k < 5; k++) { o.push(...[...document.querySelectorAll('#inventory button')].map((b) => b.ariaLabel.split(', ').slice(-1)[0])); $('nextShelf').click(); } return o; });
  check('all 57 bottles look different', looks.length === 57 && new Set(looks).size === 57); await step(p, 1); await shot(p, '14-last-shelf'); check('shelves: no console or page errors', !p.errors.length, p.errors.slice(0, 2).join(' | ')); await ctx.close();
}

async function layout(name, width, height, touch) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 }), p = await open(ctx); await step(p, 7);
  const audit = () => p.evaluate(() => { const bad = [], W = innerWidth, H = innerHeight, els = [...document.querySelectorAll('#ui button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 2 && getComputedStyle(b.parentElement).clipPath === 'none'; });
    for (const b of els) { const r = b.getBoundingClientRect(), n = b.id || b.ariaLabel; if (Math.min(r.width, r.height) < 39.5) bad.push(`${n} is ${r.width.toFixed(0)}x${r.height.toFixed(0)}`); if (r.left < 0 || r.top < 0 || r.right > W + .5 || r.bottom > H + .5) bad.push(`${n} off screen`); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (!b.contains(e)) bad.push(`${n} is covered`); }
    // project the full figure and make sure controls do not sit on it
    const s = window.__shoppe, V = s.tessa.rig.hipShift.constructor, cam = s.stage.camera, y = (n, k) => { const g = s.tessa.meshes[n]; let best = k < 0 ? 1e9 : -1e9; const v = new V(); for (let i = 0; i < g.geometry.attributes.position.count; i += 3) { g.getVertexPosition(i, v); v.project(cam); const py = (1 - v.y) / 2 * H; best = k < 0 ? Math.min(best, py) : Math.max(best, py); } return best; };
    const top = y(s.tessa.visibleGarments.hat ? 'hat_cloth' : 'face', -1), bottom = y(s.tessa.visibleGarments.bootL ? 'bootL' : 'skin_legs', 1), inv = document.getElementById('inventory').getBoundingClientRect(), dock = inv.height > 5 ? inv.top : document.getElementById('controls').getBoundingClientRect().top;
    if (top < 0) bad.push('hat off screen'); if (bottom > dock + 1) bad.push('controls cover her feet'); return bad; });
  let bad = await audit(); check(`${name} ${width}x${height}: controls usable, figure clear`, !bad.length, bad.join('; ')); await shot(p, `view-${name}`);
  await drink(p, '01', FULL, 12); await drink(p, '01', FULL, 12); bad = await audit(); check(`${name} ${width}x${height}: still true at 21 ft`, !bad.length, bad.join('; '));
  await unlockAll(p); await step(p, 4); await p.evaluate(() => { window.__shoppe.stage.yaw = .9; }); await step(p, .2, true); await p.waitForTimeout(300); bad = await p.evaluate(() => (document.getElementById('front').hidden || document.getElementById('pager').hidden ? ['shelf or front button missing'] : [])).then(async (x) => [...x, ...await audit()]); check(`${name} ${width}x${height}: fits with shelves and the front button showing`, !bad.length, bad.join('; '));
  if (p.errors.length) check(`${name} errors`, false, p.errors[0]); await ctx.close();
}

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(','), jobs = { feats, sound, sandbox, positions, returning, brewing, brewsA: () => brews(0, 6), brewsB: () => brews(6, 12), brewsC: () => brews(12, 18), brewsD: () => brews(18, 24), gameplay, parts, wardrobe, orbit, shelves, first: () => catalogue(0, 19), second: () => catalogue(19, 38), third: () => catalogue(38, 57), physics, fabric, landscape: () => layout('phone-landscape', 844, 390, true), portrait: () => layout('phone-portrait', 390, 844, true), small: () => layout('small-phone', 667, 375, true), tablet: () => layout('tablet', 1024, 768, true) };
const queue = Object.entries(jobs).filter(([n]) => !only || only.includes(n)).sort(([a], [b]) => ['wardrobe', 'first', 'second', 'gameplay'].indexOf(b) - ['wardrobe', 'first', 'second', 'gameplay'].indexOf(a));
await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = queue.shift());) { const t = Date.now(); try { await j[1](); } catch (e) { check(`${j[0]} ran to completion`, false, e.stack.slice(0, 600)); } console.log(`      ${j[0]} took ${((Date.now() - t) / 1000).toFixed(0)} s`); } }));
console.log(`\n${passed} passed, ${failed} failed`); await browser.close(); await server.close(); process.exit(failed ? 1 : 0);
