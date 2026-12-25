/**
 * Browser acceptance checks against the production build (run `npm run build` first).
 * Uses headless Chromium with software WebGL and emulated viewports. It is not a device test.
 * Set PLAYWRIGHT_CHROMIUM to use a particular browser binary. Pass --captures to rewrite docs/captures.
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { preview } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');

const out = process.argv.includes('--captures') ? 'docs/captures' : 'test-output'; mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
const url = `http://127.0.0.1:${server.httpServer.address().port}/?debug=1&manual=1`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${detail !== '' ? `  (${detail})` : ''}`); };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

/** Measurements come from skinned vertices, i.e. what the GPU draws, not from the simulation. */
const probe = () => {
  const s = window.__shoppe, m = s.tessa.meshes, V = s.tessa.rig.hipShift.constructor;
  const box = (name) => { const g = m[name], n = g.geometry.attributes.position.count, v = new V(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let finite = true;
    for (let i = 0; i < n; i++) { g.getVertexPosition(i, v); const a = [v.x, v.y, v.z]; for (let k = 0; k < 3; k++) { if (!Number.isFinite(a[k])) finite = false; lo[k] = Math.min(lo[k], a[k]); hi[k] = Math.max(hi[k], a[k]); } } return { lo, hi, finite }; };
  const dist = (a, b) => { const j = s.tessa.rig.by, p = (n) => new V().setFromMatrixPosition(j[n].bone.matrixWorld); return p(a).distanceTo(p(b)); };
  // Distance between two fixed vertices, so nodding or curling fingers cannot change the reading.
  const nearest = (name, test) => { const q = m[name].geometry.attributes.position, v = new V(); let best = 1e9, at = 0; for (let i = 0; i < q.count; i++) { const d = test(v.fromBufferAttribute(q, i)); if (d < best) { best = d; at = i; } } return at; };
  const span = (name, a, b) => { const v = new V(), w = new V(); m[name].getVertexPosition(a, v); m[name].getVertexPosition(b, w); return v.distanceTo(w); };
  const R = s.tessa.rig.by, crown = nearest('face', (v) => -v.y), temple = nearest('face', (v) => -v.x), k1 = nearest('skin_hands', (v) => v.distanceTo(R.index1L.rest)), k2 = nearest('skin_hands', (v) => v.distanceTo(R.pinky1L.rest));
  window.measure = () => {
    const head = box('face'), l = box('bootL'), r = box('bootR'), names = Object.keys(m), all = names.map(box);
    return { head: span('face', crown, temple), stand: head.hi[1], solesL: l.lo[1], solesR: r.lo[1], hand: span('skin_hands', k1, k2), forearm: dist('forearmL', 'handL'), foot: l.hi[2] - l.lo[2], finite: all.every((b) => b.finite), calc: s.sim.height(), lift: s.sim.lift(),
      covered: ['bra', 'bloomers'].every((n) => m[n].visible && !m[n].material.transparent && m[n].material.opacity === 1) };
  };
  window.door = () => { const o = []; s.shop.group.traverse((x) => { if (x.isMesh && x.geometry.type === 'SphereGeometry' && Math.abs(x.position.y - 1.18) < .001 && x.position.x < -1) o.push(...x.getWorldPosition(new V()).toArray()); }); return o; };
};
async function open(ctx) {
  const p = await ctx.newPage(); p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') p.errors.push(m.text()); });
  await p.goto(url); await p.waitForFunction(() => document.body.dataset.ready); await p.evaluate(probe); return p;
}
const step = (p, t, draw = false) => p.evaluate(([t, d]) => window.__shoppe.step(t, d), [t, draw]);
const measure = (p) => p.evaluate(() => window.measure());
const shot = async (p, name) => { await step(p, 1 / 30, true); await p.waitForTimeout(280); await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 86 }); };
const slotOf = (p, id) => p.evaluate((id) => window.__shoppe.save.data.assignments.indexOf(id), id);
/** Uses the real interface: choose the bottle, set the dose with the arrows, press Drink. */
async function drink(p, id, dose, wait) {
  const slot = await slotOf(p, id);
  await p.evaluate(([slot, dose]) => { const $ = (i) => document.getElementById(i); document.querySelectorAll('#inventory button')[slot].click(); for (let i = 0; i < 4; i++) $('less').click(); for (let i = 0; i < dose; i++) $('more').click(); $('drink').click(); }, [slot, dose]);
  if (wait) await step(p, wait);
}
const DROP = 0, SIP = 1, MOUTHFUL = 2, FULL = 3;

async function gameplay() {
  const ctx = await browser.newContext({ viewport: { width: 1672, height: 941 } }), p = await open(ctx);
  const names = await p.evaluate(() => document.body.innerText + [...document.querySelectorAll('[aria-label]')].map((e) => e.ariaLabel).join('|'));
  check('fresh save hides every potion name', !/Giant|Pixie|Helping|Bigfoot|Strider|Feather|Rapunzel|Chromatic|Moonlight|Familiar|Slow Burn|Spurt/.test(names));
  check('all 12 bottles start as Unknown', await p.evaluate(() => [...document.querySelectorAll('#inventory button')].filter((b) => b.ariaLabel.startsWith('Unknown')).length) === 12);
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
  await step(p, 9); const g1 = await measure(p); await shot(p, '4-giant-once');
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

  const before = await p.evaluate(() => ({ d: Object.keys(window.__shoppe.save.data.discoveries).length, a: window.__shoppe.save.data.assignments.join() }));
  check('discoveries survived every recovery', before.d === 12, `${before.d} of 12`);
  await p.reload(); await p.waitForFunction(() => document.body.dataset.ready); await p.evaluate(probe);
  const after = await p.evaluate(() => { document.getElementById('openJournal').click(); return { d: Object.keys(window.__shoppe.save.data.discoveries).length, a: window.__shoppe.save.data.assignments.join(), n: document.querySelectorAll('#jlist .entry:not(.unknown)').length, name: document.getElementById('potion').textContent }; });
  check('reload keeps journal, names and bottle assignments', after.d === 12 && after.n === 12 && after.a === before.a && after.name === 'Giant’s Draught');
  await p.keyboard.press('Escape'); check('Escape closes the journal', await p.evaluate(() => !document.querySelector('dialog[open]')));
  check('no console or page errors', p.errors.length === 0, p.errors.slice(0, 2).join(' | ')); await ctx.close();
}

async function layout(name, width, height, touch) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 }), p = await open(ctx); await step(p, 7);
  const audit = () => p.evaluate(() => { const bad = [], W = innerWidth, H = innerHeight, els = [...document.querySelectorAll('#ui button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 2 && getComputedStyle(b.parentElement).clipPath === 'none'; });
    for (const b of els) { const r = b.getBoundingClientRect(), n = b.id || b.ariaLabel; if (Math.min(r.width, r.height) < 39.5) bad.push(`${n} is ${r.width.toFixed(0)}x${r.height.toFixed(0)}`); if (r.left < 0 || r.top < 0 || r.right > W + .5 || r.bottom > H + .5) bad.push(`${n} off screen`); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (!b.contains(e)) bad.push(`${n} is covered`); }
    // project the full figure and make sure controls do not sit on it
    const s = window.__shoppe, V = s.tessa.rig.hipShift.constructor, cam = s.stage.camera, y = (n, k) => { const g = s.tessa.meshes[n]; let best = k < 0 ? 1e9 : -1e9; const v = new V(); for (let i = 0; i < g.geometry.attributes.position.count; i += 3) { g.getVertexPosition(i, v); v.project(cam); const py = (1 - v.y) / 2 * H; best = k < 0 ? Math.min(best, py) : Math.max(best, py); } return best; };
    const top = y('hat_cloth', -1), bottom = y('bootL', 1), inv = document.getElementById('inventory').getBoundingClientRect(), dock = inv.height > 5 ? inv.top : document.getElementById('controls').getBoundingClientRect().top;
    if (top < 0) bad.push('hat off screen'); if (bottom > dock + 1) bad.push('controls cover her feet'); return bad; });
  let bad = await audit(); check(`${name} ${width}x${height}: controls usable, figure clear`, !bad.length, bad.join('; ')); await shot(p, `view-${name}`);
  await drink(p, '01', FULL, 12); await drink(p, '01', FULL, 12); bad = await audit(); check(`${name} ${width}x${height}: still true at 21 ft`, !bad.length, bad.join('; ')); await shot(p, `view-${name}-giant`);
  if (p.errors.length) check(`${name} errors`, false, p.errors[0]); await ctx.close();
}

try {
  await Promise.all([gameplay(), layout('phone-landscape', 844, 390, true), layout('phone-portrait', 390, 844, true), (async () => { await layout('small-phone', 667, 375, true); await layout('tablet', 1024, 768, true); })()]);
} catch (e) { check('checks ran to completion', false, e.stack); }
console.log(`\n${passed} passed, ${failed} failed`); await browser.close(); await server.close(); process.exit(failed ? 1 : 0);
