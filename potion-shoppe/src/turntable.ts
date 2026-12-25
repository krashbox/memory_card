/** Dev-only character inspection sheet: turntable.html?yaw=0,90,180&head=1&bare=1 */
import * as THREE from 'three';
import { Tessa } from './character/tessa';
import { NEUTRAL_FACE } from './character/face';
import { toonGlobals } from './character/toon';

const q = new URLSearchParams(location.search);
const yaws = (q.get('yaw') ?? '0,90,180').split(',').map(Number);
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight); r.setPixelRatio(1); r.autoClear = false; r.setClearColor('#fdf6f1');
document.body.append(r.domElement);
const t = await Tessa.load();
const scene = new THREE.Scene(); scene.add(t.group);
scene.add(new THREE.AmbientLight('#f3e6ee', Math.PI * .74));
const sun = new THREE.DirectionalLight('#fff3dc', Math.PI * .36); sun.position.set(2.8, 3.4, 2.2); scene.add(sun);
if (q.has('bare')) { for (const k in t.worn) t.worn[k as 'hat'] = false; t.applyGarments(); }
for (const h of (q.get('hide') ?? '').split(',')) if (h in t.worn) { t.worn[h as 'hat'] = false; t.applyGarments(); }
const tear = +(q.get('tear') ?? 0), taut = +(q.get('taut') ?? 0);
if (tear || taut || q.has('outfit')) t.dress(Object.fromEntries(Object.keys(t.worn).map((k) => [k, { tear, taut, broken: !t.worn[k as 'hat'] }])) as Parameters<typeof t.dress>[0], q.get('outfit') as 'summer' | null, 1);
for (const k of ['stone', 'gel', 'crystal'] as const) t.form[k].value = +(q.get(k) ?? 0);
t.wear((q.get('wear') ?? 'witch') as 'witch'); t.toes.value.setScalar(+(q.get('toes') ?? 0)); t.applyGarments();
t.face.draw({ ...NEUTRAL_FACE, ...Object.fromEntries([...q].filter(([k]) => k in NEUTRAL_FACE).map(([k, v]) => [k, +v])) });
const head = q.has('head');
if (!q.has('rest')) {
  t.rig.solve();
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R', b = t.rig.by, a = b['upperArm' + S];
    t.rig.ik(a, b['forearm' + S], b['hand' + S], a.P.clone().add(new THREE.Vector3(s * .075, -.485, .05)), new THREE.Vector3(s * .4, 0, -1));
  }
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R', b = t.rig.by;
    t.rig.ik(b['thigh' + S], b['shin' + S], b['foot' + S], new THREE.Vector3(s * .088, b['foot' + S].rest.y, b['foot' + S].rest.z), new THREE.Vector3(s * .12, 0, 1));
    t.rig.orient(b['foot' + S], new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s * .10));
  }
  t.rig.solve();
}
r.clear(); toonGlobals.uResolution.value.set(innerWidth / yaws.length, innerHeight); toonGlobals.uOutlinePx.value = head ? 1.6 : 1.1;
yaws.forEach((y, i) => {
  t.rig.root.makeRotationY(-y * Math.PI / 180); t.rig.write(); t.wings.update(.1, t.rig.by.upperChest.bone.matrixWorld, +(q.get('wings') ?? 0), 1);
  const w = innerWidth / yaws.length, cam = new THREE.PerspectiveCamera(head ? 12 : 20, w / innerHeight, .1, 50);
  const cy = head ? +(q.get('cy') ?? 1.52) : +(q.get('cy') ?? .88), d = head ? +(q.get('d') ?? 2.6) : +(q.get('d') ?? 5.8);
  cam.position.set(0, cy, d); cam.lookAt(0, cy, 0);
  r.setViewport(i * w, 0, w, innerHeight); r.setScissor(i * w, 0, w, innerHeight); r.setScissorTest(true); r.render(scene, cam);
});
document.title = 'ready';
