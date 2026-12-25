#!/usr/bin/env python3
"""Builds src/character/tessa.glb: Tessa's rigged, skinned 3D prototype.

Usage: python3 tools/build_tessa.py <makehuman data dir> [out.glb]

The body (torso, limbs, hands, feet), skeleton positions and body skin weights derive from the
CC0 MakeHuman base mesh. Head, hair, hat, and every garment are generated here.
Units are metres, +Y up, +Z toward the player, +X is Tessa's left. See docs/CHARACTER.md.
"""
import sys, json, struct
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline
from scipy.spatial import cKDTree, ConvexHull
from scipy.ndimage import gaussian_filter1d, gaussian_filter
from skimage import measure

D = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else 'src/character/tessa.glb'
HEIGHT = 1.6256
HEAD_H = 0.2156
CHIN = HEIGHT - HEAD_H
Z0 = 0.030            # head centre depth
rng = np.random.default_rng(26)

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

# ------------------------------------------------------------------ base mesh
base = np.load(D + '/3dobjs/base.npz')
V = base['coord'].astype(np.float64)
F = base['fvert'][base['group'] == 0].astype(int)
tg = np.load(D + '/targets.npz')
def target(name, w):
    k = 'targets/' + name
    V[tg[k + '.index']] += tg[k + '.vector'] * 1e-3 * w
target('macrodetails/caucasian-female-young', 1)
target('macrodetails/proportions/female-young-averagemuscle-averageweight-idealproportions', .9)
target('macrodetails/universal-female-young-averagemuscle-minweight', .30)

NB = 13380
ymin, ymax = V[:NB, 1].min(), V[:NB, 1].max()
K = HEIGHT / (ymax - ymin)
V = (V - [0, ymin, 0]) * K

# Slimmer frame, matched to the turnaround sheet. Joint helper vertices are warped too, so the skeleton follows.
wj = json.load(open(D + '/rigs/default_weights.mhw'))['weights']
arm_ = np.zeros(NB)
for mb, pairs in wj.items():
    if mb.startswith(('upperarm', 'lowerarm', 'wrist', 'metacarpal', 'finger')):
        for vi, w_ in pairs:
            if vi < NB: arm_[vi] += w_
arm_ = np.concatenate([np.clip(arm_, 0, 1), arm_[cKDTree(V[:NB]).query(V[NB:])[1]]])
yk = [0, .09, .30, .50, .70, .88, .98, 1.055, 1.13, 1.22, 1.30, 1.36, 1.70]
sx = PchipInterpolator(yk, [1, .95, .87, .91, .90, .875, .825, .765, .81, .855, .84, .90, 1])(V[:, 1])
sz = PchipInterpolator(yk, [1, .98, .90, .93, .94, .94, .90, .86, .90, .95, .94, 1, 1])(V[:, 1])
shift = .84 * .150 + (np.abs(V[:, 0]) - .150)                    # arms keep their length and move in with the shoulders
ax_ = np.abs(V[:, 0]); V[:, 0] = np.sign(V[:, 0]) * (ax_ * sx * (1 - arm_) + shift * arm_); V[:, 2] *= sz * (1 - arm_) + arm_
B = V[:NB]

# ------------------------------------------------------------------ skeleton
sk = json.load(open(D + '/rigs/default.mhskel'))
def jp(bone, end='head'):
    return V[sk['joints'][sk['bones'][bone][end]]].mean(0)

bones = []           # (name, parent, head, tail)
mhmap = {}
def bone(name, parent, head, tail, *mh):
    bones.append((name, parent, np.array(head, float), np.array(tail, float)))
    for m in mh: mhmap[m] = name

bone('hips', None, jp('spine05'), jp('spine04'), 'root', 'pelvis.L', 'pelvis.R')
bone('spine', 'hips', jp('spine04'), jp('spine03'), 'spine05', 'spine04')
bone('waist', 'spine', jp('spine03'), jp('spine02'), 'spine03')
bone('chest', 'waist', jp('spine02'), jp('spine01'), 'spine02')
bone('upperChest', 'chest', jp('spine01'), jp('neck01'), 'spine01')
bone('neck', 'upperChest', jp('neck01'), [0, CHIN + .055, Z0 - .012], 'neck01', 'neck02', 'neck03')
bone('head', 'neck', [0, CHIN + .055, Z0 - .012], [0, HEIGHT, Z0], 'head')
bone('hat', 'head', [0, CHIN + .150, Z0 - .01], [0, CHIN + .36, Z0 - .01])
for S in 'LR':
    s = '.' + S
    bone('clavicle' + S, 'upperChest', jp('clavicle' + s), jp('upperarm01' + s), 'clavicle' + s, 'shoulder01' + s)
    bone('cape' + S, 'upperChest', jp('upperarm01' + s) + [0, .02, 0], jp('lowerarm01' + s))
    bone('upperArm' + S, 'clavicle' + S, jp('upperarm01' + s), jp('lowerarm01' + s), 'upperarm01' + s, 'upperarm02' + s)
    bone('forearm' + S, 'upperArm' + S, jp('lowerarm01' + s), jp('wrist' + s), 'lowerarm01' + s, 'lowerarm02' + s)
    bone('hand' + S, 'forearm' + S, jp('wrist' + s), jp('finger3-1' + s), 'wrist' + s, *['metacarpal%d%s' % (i, s) for i in (1, 2, 3, 4)])
    for i, f in enumerate(['thumb', 'index', 'middle', 'ring', 'pinky'], 1):
        for k in (1, 2, 3):
            b = 'finger%d-%d%s' % (i, k, s)
            bone('%s%d%s' % (f, k, S), 'hand' + S if k == 1 else '%s%d%s' % (f, k - 1, S), jp(b), jp(b, 'tail'), b)
    bone('thigh' + S, 'hips', jp('upperleg01' + s), jp('lowerleg01' + s), 'upperleg01' + s, 'upperleg02' + s)
    bone('shin' + S, 'thigh' + S, jp('lowerleg01' + s), jp('foot' + s), 'lowerleg01' + s, 'lowerleg02' + s)
    bone('foot' + S, 'shin' + S, jp('foot' + s), jp('toe3-1' + s), 'foot' + s)
    for i in range(1, 6):
        b1, b2 = 'toe%d-1%s' % (i, s), 'toe%d-2%s' % (i, s)
        last = 'toe%d-%d%s' % (i, 2 if i == 1 else 3, s)
        bone('toe%d%s' % (i, S), 'foot' + S, jp(b1), jp(b2), b1)
        bone('toeTip%d%s' % (i, S), 'toe%d%s' % (i, S), jp(b2), jp(last, 'tail'), b2, last)
HAIR_Y = [CHIN + .03, CHIN - .06, CHIN - .15, CHIN - .24, CHIN - .33]
for nm, x, z in (('hairB', 0, Z0 - .10), ('hairL', .10, Z0 - .01), ('hairR', -.10, Z0 - .01)):
    for k in range(4):
        bone('%s%d' % (nm, k + 1), 'head' if k == 0 else '%s%d' % (nm, k), [x, HAIR_Y[k], z], [x, HAIR_Y[k + 1], z])
TAIL = np.array([[0, .985, -.105], [.03, .93, -.175], [.09, .87, -.225], [.165, .84, -.235], [.235, .87, -.215], [.275, .94, -.185], [.285, 1.02, -.160]])
for k in range(6): bone('tail%d' % (k + 1), 'hips' if k == 0 else 'tail%d' % k, TAIL[k], TAIL[k + 1])
bone('catEarL', 'hat', [.080, CHIN + .150, Z0], [.115, CHIN + .27, Z0]); bone('catEarR', 'hat', [-.080, CHIN + .150, Z0], [-.115, CHIN + .27, Z0])
BI = {b[0]: i for i, b in enumerate(bones)}
NBN = len(bones)

W = np.zeros((NB, NBN))
for mb, pairs in wj.items():
    b = mb
    while b not in mhmap: b = sk['bones'][b]['parent'] or 'root'
    for vi, w in pairs:
        if vi < NB: W[vi, BI[mhmap[b]]] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

# slender arms: thin them around the bone axis, leaving hands alone
for S, sg in (('L', 1), ('R', -1)):
    a_, b_, c_ = jp('upperarm01.' + S), jp('lowerarm01.' + S), jp('wrist.' + S)
    for p0, p1, bn, k0, k1 in ((a_, b_, 'upperArm', .90, .86), (b_, c_, 'forearm', .86, .97)):
        d_ = p1 - p0; t_ = np.clip(((B - p0) @ d_) / (d_ @ d_), 0, 1); foot_ = p0 + t_[:, None] * d_; k_ = 1 - (1 - (k0 + (k1 - k0) * t_)) * W[:, BI[bn + S]]
        B[:] = foot_ + (B - foot_) * k_[:, None] if False else np.where(W[:, [BI[bn + S]]] > 0, foot_ + (B - foot_) * k_[:, None], B)

# ------------------------------------------------------------------ mesh helpers
class Mesh:
    def __init__(s, v, t, w=None, n=None, uv=None, c=None):
        s.v = np.asarray(v, float); s.t = np.asarray(t, int).reshape(-1, 3)
        s.w = w; s.n = n; s.uv = uv; s.c = c
    def copy(s): return Mesh(s.v.copy(), s.t.copy(), *[None if a is None else a.copy() for a in (s.w, s.n, s.uv, s.c)])
    def normals(s):
        a, b, c = (s.v[s.t[:, i]] for i in range(3))
        fn = np.cross(b - a, c - a); n = np.zeros_like(s.v)
        for i in range(3): np.add.at(n, s.t[:, i], fn)
        s.n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12); return s
    def compact(s):
        u, inv = np.unique(s.t, return_inverse=True); s.t = inv.reshape(-1, 3); s.v = s.v[u]
        for a in 'w n uv c'.split():
            if getattr(s, a) is not None: setattr(s, a, getattr(s, a)[u])
        return s
    def adj(s):
        e = np.concatenate([s.t[:, [0, 1]], s.t[:, [1, 2]], s.t[:, [2, 0]]]); return np.concatenate([e, e[:, ::-1]])
    def relax(s, it=5, k=.5, mask=None):
        e = s.adj(); cnt = np.bincount(e[:, 0], minlength=len(s.v))[:, None]
        for _ in range(it):
            a = np.zeros_like(s.v); np.add.at(a, e[:, 0], s.v[e[:, 1]])
            d = (a / np.maximum(cnt, 1) - s.v) * k
            s.v += d if mask is None else d * mask[:, None]
        return s
    def clip(s, f):
        """Keep the region where scalar f >= 0, cutting triangles exactly along f = 0."""
        f = np.asarray(f, float).copy(); f[np.abs(f) < 1e-7] = 1e-7
        attrs = [a for a in 'v w n uv c'.split() if getattr(s, a) is not None]
        extra = {a: [] for a in attrs}; cache = {}; tris = []; n0 = len(s.v)
        def cut(i, j):
            k = (min(i, j), max(i, j))
            if k not in cache:
                u = f[i] / (f[i] - f[j]); cache[k] = n0 + len(cache)
                for a in attrs:
                    A = getattr(s, a); extra[a].append(A[i] * (1 - u) + A[j] * u)
            return cache[k]
        pos = f > 0; cnt = pos[s.t].sum(1); tris.extend(s.t[cnt == 3].tolist())
        for t in s.t[(cnt == 1) | (cnt == 2)]:
            p = pos[t]
            if p.sum() == 1:
                i = int(np.argmax(p)); a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]
                tris.append([a, cut(a, b), cut(a, c)])
            else:
                i = int(np.argmin(p)); a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]
                ab, ac = cut(a, b), cut(a, c); tris += [[ab, b, c], [ab, c, ac]]
        for a in attrs:
            if extra[a]: setattr(s, a, np.concatenate([getattr(s, a), np.array(extra[a])]))
        s.t = np.array(tris, int).reshape(-1, 3); return s.compact()

def merge(ms):
    o = 0; T = []
    for m in ms: T.append(m.t + o); o += len(m.v)
    g = lambda a: None if getattr(ms[0], a) is None else np.concatenate([getattr(m, a) for m in ms])
    return Mesh(np.concatenate([m.v for m in ms]), np.concatenate(T), g('w'), g('n'), g('uv'), g('c'))

def grid(P, closed=False, flip=False):
    """Triangulate P[rows, cols, 3]; closed wraps the columns."""
    r, c = P.shape[:2]; idx = np.arange(r * c).reshape(r, c); T = []
    for i in range(r - 1):
        a = idx[i]; b = idx[i + 1]
        if closed: a1, b1 = np.roll(a, -1), np.roll(b, -1)
        else: a, a1, b, b1 = a[:-1], a[1:], b[:-1], b[1:]
        T += [np.stack([a, b, a1], 1), np.stack([a1, b, b1], 1)]
    T = np.concatenate(T)
    if flip: T = T[:, ::-1]
    return Mesh(P.reshape(-1, 3), T)

def rigid(m, *pairs):
    m.w = np.zeros((len(m.v), NBN))
    for b, w in pairs: m.w[:, BI[b]] = w
    return m
def tint(m, c):
    m.c = np.tile(np.array(c, float), (len(m.v), 1)); return m

# UV.x on cloth is a fold signal: the shader paints a crisp shadow where it passes one half.
body = Mesh(B.copy(), np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]), W.copy()).normals()
arm_w = lambda w: sum(w[:, i] for n, i in BI.items() if n[:-1] in ('upperArm', 'forearm', 'hand') or n[:3] in ('thu', 'ind', 'mid', 'rin', 'pin'))
hand_w = lambda w: sum(w[:, i] for n, i in BI.items() if n[:4] == 'hand' or n[:3] in ('thu', 'ind', 'mid', 'rin', 'pin'))
body_tree = None

# Neck only: drop the MakeHuman head entirely; the anime head below replaces it.
neck_axis_z = lambda y: np.interp(y, [1.33, 1.38, 1.46], [.005, .012, .022])
r_neck = np.hypot(body.v[:, 0], body.v[:, 2] - neck_axis_z(body.v[:, 1]))
body.clip(np.minimum(CHIN + .04 - body.v[:, 1], np.where(body.v[:, 1] > 1.375, .064 - r_neck, 1)))
body.relax(3, .5, (body.v[:, 1] > 1.37).astype(float)).normals()
body_tree = cKDTree(body.v)
def body_weights(m, k=6):
    d, i = body_tree.query(m.v, k=k); w = 1 / (d + .004) ** 2; w /= w.sum(1, keepdims=True)
    m.w = (body.w[i] * w[:, :, None]).sum(1); return m

def offset(m, d):
    m = m.copy(); m.v = m.v + m.n * (np.asarray(d).reshape(-1, 1) if np.ndim(d) else d); return m

out = {}   # name -> (mesh, material)

# ------------------------------------------------------------------ permanent undergarments
# These ARE the body surface: no skin geometry exists beneath them.
def f_bra(v, w):
    x, y, z = np.abs(v[:, 0]) / .845, v[:, 1], v[:, 2]
    low = y - 1.118
    scoop = np.where(z > .0, 1.300, 1.285)
    neck = np.maximum(scoop - y + .9 * np.clip(x - .03, 0, .05), (x - .070) * 1.2)
    arm = np.minimum(.42 - arm_w(w), np.interp(y, [1.12, 1.24, 1.30, 1.36], [.3, .16, .128, .122]) - x)
    return np.minimum(np.minimum(low, neck), arm * .5)
def f_shorts(v, w, top=.998, hem=.675):
    return np.minimum(np.minimum(top - v[:, 1], v[:, 1] - hem), .4 - arm_w(w))

def even(m, f, it=14):
    e = m.adj(); cnt = np.maximum(np.bincount(e[:, 0], minlength=len(f)), 1)
    for _ in range(it): f = f * .5 + .5 * np.bincount(e[:, 0], f[e[:, 1]], len(f)) / cnt
    return f
def halve(m):
    """Splits every triangle in four, so hems can be cut as clean curves."""
    e = np.sort(np.concatenate([m.t[:, [0, 1]], m.t[:, [1, 2]], m.t[:, [2, 0]]]), 1); u, inv = np.unique(e, axis=0, return_inverse=True); n, k = len(m.v), len(m.t); a, b, c = (inv.reshape(-1)[i * k:(i + 1) * k] + n for i in range(3))
    q = Mesh(np.concatenate([m.v, m.v[u].mean(1)]), np.concatenate([np.stack(x, 1) for x in ((m.t[:, 0], a, c), (a, m.t[:, 1], b), (c, b, m.t[:, 2]), (a, b, c))]), np.concatenate([m.w, m.w[u].mean(1)])); q.relax(2, .35); return q.normals()
fb_, fl_ = even(body, f_bra(body.v, body.w), 2), even(body, f_shorts(body.v, body.w), 2)
bra = body.copy(); bra = bra.clip(np.minimum(bra.v[:, 1] - 1.05, .5 - arm_w(bra.w))); bra = halve(halve(bra)); bra = bra.clip(even(bra, f_bra(bra.v, bra.w), 6))
# bridge the bust so the fabric reads as one modest, fitted panel
front = smooth(.0, .05, bra.v[:, 2]) * (1 - smooth(.06, .095, np.abs(bra.v[:, 0]))) * smooth(1.115, 1.15, bra.v[:, 1]) * (1 - smooth(1.25, 1.285, bra.v[:, 1]))
bra.relax(22, .5, front); bra.normals(); bra = offset(bra, .0045); low_ = bra.v[:, 1] < 1.123; bra.v[low_, 1] = 1.117; bra.normals()
out['bra'] = (bra, 'indigo')

sh_ = body.copy(); sh_ = sh_.clip(np.minimum(np.minimum(1.03 - sh_.v[:, 1], sh_.v[:, 1] - .635), .4 - arm_w(sh_.w))); sh_ = halve(sh_); sh_ = sh_.clip(f_shorts(sh_.v, sh_.w)); sh_.normals()
# Close-fitting, with a slightly raised band at the waist and each hem.
sh_ = offset(sh_, .0040 + .0016 * np.maximum(smooth(.972, .976, sh_.v[:, 1]), 1 - smooth(.687, .691, sh_.v[:, 1]))).normals()
out['shorts'] = (sh_, 'indigo')
# A fuller version that only sets how much room the skirt and belt leave around the hips.
bl = body.copy(); bl = bl.clip(f_shorts(bl.v, bl.w, 1.030, .660)); bl.normals()
yy = bl.v[:, 1]; ang = np.arctan2(bl.v[:, 0], bl.v[:, 2])
puff = smooth(1.030, .93, yy) * smooth(.660, .705, yy)
side = .35 + .65 * smooth(.02, .11, np.abs(bl.v[:, 0]))
bl.relax(6, .5, puff)
bl.normals(); bl = offset(bl, .006 + puff * side * (.014 + .003 * np.sin(ang * 22))).normals()

# ------------------------------------------------------------------ visible skin, split so clothing can hide parts
skin = body.copy(); fu_ = np.maximum(fb_, fl_); skin.v = skin.v - skin.n * (.006 * smooth(-.002, .010, fu_))[:, None]      # tucks under the hems
skin = skin.clip(.012 - fu_).normals()
def past_wrist(v, w):
    f = np.full(len(v), -1.0)
    for S, sg in (('L', 1), ('R', -1)):
        b, c = jp('lowerarm01.' + S), jp('wrist.' + S); d = (c - b) / np.linalg.norm(c - b)
        sel = (np.sign(v[:, 0]) == sg) & (arm_w(w) > .6); f[sel] = (v[sel] - c) @ d
    return f
def part(f): m = skin.copy(); return m.clip(f(m.v, m.w))
wr = lambda v, w: past_wrist(v, w) + .035
leg = lambda v, w: np.minimum(.80 - v[:, 1], .2 - arm_w(w))
out['skin_hands'] = (part(wr), 'skin')
neck_f = lambda v, w: v[:, 1] - 1.366

out['skin_torso'] = (part(lambda v, w: np.minimum(np.minimum(-wr(v, w), -leg(v, w)), -neck_f(v, w))), 'skin')
out['skin_legs'] = (part(leg), 'skin')

# ------------------------------------------------------------------ tights
ti = body.copy(); ti = ti.clip(np.minimum(np.minimum(.99 - ti.v[:, 1], .2 - arm_w(ti.w)), 1))
ti = ti.clip(.80 - ti.v[:, 1]); ti.normals(); out['tights'] = (offset(ti, .0022).normals(), 'tights')

# ------------------------------------------------------------------ turtleneck
tn = body.copy(); tn = tn.clip(np.minimum(np.maximum(tn.v[:, 1] - .965, arm_w(tn.w) - .4), -past_wrist(tn.v, tn.w) - .012))
tn = tn.clip(1.384 - tn.v[:, 1])
front = smooth(.0, .05, tn.v[:, 2]) * (1 - smooth(.07, .12, np.abs(tn.v[:, 0]))) * smooth(1.10, 1.14, tn.v[:, 1]) * (1 - smooth(1.33, 1.36, tn.v[:, 1]))
tn.relax(40, .5, front); tn.relax(3, .4); tn.normals()
cuff = smooth(-.05, -.035, past_wrist(tn.v, tn.w))
tn = offset(tn, .0075 + .003 * cuff); tn.normals()
# keep the knit outside the undergarment everywhere, without letting it cling
bt = cKDTree(bra.v); tt_ = np.where((np.abs(tn.v[:, 0]) < .17) & (arm_w(tn.w) < .5))[0]
for _ in range(3):
    d_, i_ = bt.query(tn.v[tt_], k=5); gap = ((tn.v[tt_][:, None] - bra.v[i_]) * bra.n[i_]).sum(2); near = d_[:, 0] < .035
    push = np.where(near, np.clip(.0065 - gap.min(1), 0, .004), 0); f_ = np.zeros((len(tn.v), 1)); f_[tt_, 0] = push
    tn.v += f_ * tn.n; tn.relax(2, .4, front)
d_, i_ = bt.query(tn.v[tt_], k=5); gap = ((tn.v[tt_][:, None] - bra.v[i_]) * bra.n[i_]).sum(2)
f_ = np.zeros((len(tn.v), 1)); f_[tt_, 0] = np.where(d_[:, 0] < .035, np.clip(.005 - gap.min(1), 0, .005), 0); tn.v += f_ * tn.n
tn.normals()
rel = tn.v[:, 1]
u = np.arctan2(tn.v[:, 0], tn.v[:, 2] - .01) * .115
arms = arm_w(tn.w) > .5
for S, sg in (('L', 1), ('R', -1)):    # rib coordinate wraps each sleeve around the arm axis
    a, b, c = jp('upperarm01.' + S), jp('lowerarm01.' + S), jp('wrist.' + S)
    sel = arms & (np.sign(tn.v[:, 0]) == sg); p = tn.v[sel]
    up = p[:, 1] > b[1]
    o = np.where(up[:, None], a, b); d = np.where(up[:, None], b - a, c - b); d = d / np.linalg.norm(d, axis=1, keepdims=True)
    q = p - o; q = q - d * (q * d).sum(1, keepdims=True)
    e = np.cross(d, [0, 0, 1.]); e /= np.linalg.norm(e, axis=1, keepdims=True); g = np.cross(d, e)
    u[sel] = np.arctan2((q * e).sum(1), (q * g).sum(1)) * .042
tn.uv = np.stack([u, rel], 1)
# rolled collar tube around the neck
nk = body.v[(body.v[:, 1] > 1.35) & (body.v[:, 1] < 1.41) & (np.abs(body.v[:, 0]) < .075)]
ta = np.linspace(-np.pi, np.pi, 73)[:-1]; P = []; U = []
for y, o in ((1.352, .020), (1.366, .0135), (1.378, .0125), (1.390, .0125), (1.398, .0115), (1.401, .0085), (1.398, .0050), (1.380, .0035)):
    cz = .010 + (y - 1.35) * .25; lift = -.004 * np.cos(ta)
    q = nk[np.abs(nk[:, 1] - min(y, 1.395)) < .009]; ex = min(np.abs(q[:, 0]).max(), .050); zf_, zb_ = q[:, 2].max() - cz, cz - q[:, 2].min()
    rr_ = 1 / np.sqrt((np.sin(ta) / (ex + o)) ** 2 + (np.cos(ta) / (np.where(np.cos(ta) > 0, zf_, zb_) + o)) ** 2)
    P.append(np.stack([np.sin(ta) * rr_, y + lift, cz + np.cos(ta) * rr_], 1)); U.append(np.stack([ta * .115, np.full_like(ta, y)], 1))
ct = grid(np.array(P)[::-1], closed=True); ct.uv = np.concatenate(U[::-1]); ct.normals()
if ((ct.v - [0, 1.38, .015]) * ct.n * [1, 0, 1])[-144:].sum() < 0: ct.t = ct.t[:, ::-1]; ct.normals()
body_weights(ct)
tn = merge([tn, ct])
out['turtleneck'] = (tn, 'knit')

# clean neck column between the chest and the custom head
P = []
for y in np.linspace(1.355, 1.455, 9):
    cz = .010 + (min(y, 1.40) - 1.35) * .25 + max(y - 1.40, 0) * .15; q = nk[np.abs(nk[:, 1] - min(y, 1.392)) < .009]; o = -.0015 - .02 * max(1.372 - y, 0)
    ex = min(np.abs(q[:, 0]).max(), .049); zf_, zb_ = min(q[:, 2].max(), .062) - cz, cz - q[:, 2].min()
    rr_ = 1 / np.sqrt((np.sin(ta) / (ex + o)) ** 2 + (np.cos(ta) / (np.where(np.cos(ta) > 0, zf_, zb_) + o)) ** 2)
    P.append(np.stack([np.sin(ta) * rr_, np.full_like(ta, y), cz + np.cos(ta) * rr_], 1))
neck = grid(np.array(P)[::-1], closed=True).normals()
if (neck.v * neck.n * [1, 0, 0]).sum() < 0: neck.t = neck.t[:, ::-1]; neck.normals()
neck.w = np.zeros((len(neck.v), NBN)); k_ = smooth(1.36, 1.40, neck.v[:, 1]); neck.w[:, BI['neck']] = k_; neck.w[:, BI['upperChest']] = 1 - k_
out['skin_neck'] = (neck, 'skin')

# ------------------------------------------------------------------ hip profile shared by skirt and belt
torso = np.concatenate([body.v[(arm_w(body.w) < .15)], bl.v])
TH = np.linspace(-np.pi, np.pi, 97)[:-1] + 1e-4          # 0 = front
def hull_radius(y, cz=.0, band=.014):
    p = torso[np.abs(torso[:, 1] - y) < band][:, [0, 2]] - [0, cz]
    h = p[ConvexHull(p).vertices]; h2 = np.roll(h, -1, 0); r = np.zeros(len(TH))
    for i, t in enumerate(TH):
        d = np.array([np.sin(t), np.cos(t)]); e = h2 - h
        den = d[0] * e[:, 1] - d[1] * e[:, 0]
        with np.errstate(all='ignore'):
            s = (h[:, 0] * e[:, 1] - h[:, 1] * e[:, 0]) / den; k = (h[:, 0] * d[1] - h[:, 1] * d[0]) / den
        ok = (s > 0) & (k >= -1e-6) & (k <= 1 + 1e-6); r[i] = s[ok].max()
    return r
HY = np.linspace(1.05, .55, 34); cur = np.zeros(len(TH)); HR = []
for y in HY:
    if y > .74: cur = np.maximum(cur * (1.0 if y < .98 else .0), hull_radius(y))
    HR.append(cur + .010 * smooth(.92, .56, y))
HR = gaussian_filter(np.array(HR), (1.6, 1.2), mode=('nearest', 'wrap'))
def hipR(th, y):
    th = (np.asarray(th) + np.pi) % (2 * np.pi) - np.pi
    th = th - 1e-4; fi = np.interp(-np.asarray(y), -HY, np.arange(len(HY))); fj = (th + np.pi) / (2 * np.pi) * len(TH) % len(TH)
    i0 = np.clip(fi.astype(int), 0, len(HY) - 2); a = fi - i0; j0 = fj.astype(int) % len(TH); j1 = (j0 + 1) % len(TH); b = fj - np.floor(fj)
    return (HR[i0, j0] * (1 - b) + HR[i0, j1] * b) * (1 - a) + (HR[i0 + 1, j0] * (1 - b) + HR[i0 + 1, j1] * b) * a
def polar(th, r, y): return np.stack([np.sin(th) * r, y, np.cos(th) * r], -1)

def skirt_weights(m):
    t = smooth(.93, .70, m.v[:, 1]); s = smooth(-.07, .07, m.v[:, 0]); m.w = np.zeros((len(m.v), NBN))
    leg = t * (.55 + .37 * smooth(-.02, .08, m.v[:, 2])); m.w[:, BI['thighL']] = leg * s; m.w[:, BI['thighR']] = leg * (1 - s); m.w[:, BI['hips']] = 1 - leg
    up = smooth(.99, 1.05, m.v[:, 1]) * .6; m.w[:, BI['hips']] -= up * (1 - leg); m.w[:, BI['spine']] += up * (1 - leg); return m

th = np.linspace(-np.pi, np.pi, 129)[:-1]; ts = np.linspace(0, 1, 26)
P = []; U = []
for t in ts:
    y = 1.045 + (.632 - 1.045) * t + np.zeros_like(th)
    ph_ = np.sin(th * 7 + 1.5 + .7 * np.sin(th * 2)); fold = .0065 * t * ph_
    P.append(polar(th, hipR(th, y) + .014 + fold, y)); U.append(np.stack([np.clip(-ph_, 0, 1) * smooth(.25, .95, t) * .80, np.full_like(th, t)], 1))
main = grid(np.array(P), closed=True); main.uv = np.concatenate(U)
# wrap flap: overlaps from her right side, its free edge sweeping down to a low front corner
P = []; U = []; us = np.linspace(0, 1, 90)
for t in np.linspace(0, 1, 44):
    edge = .62 - .60 * smooth(-.1, 1.05, t); a = -1.75 + (edge + 1.75) * us
    hem = .632 - .070 * smooth(-1.2, .1, a)
    y = 1.045 + (hem - 1.045) * t
    kx, ky = (.56 - a) * .145, 1.052 - y; kr = np.hypot(kx, ky); kt = np.arctan2(kx, ky)      # drapery fans out from where the wrap is tied
    fan = np.sin(kt * 13.5 + .9) ; env = smooth(.012, .06, kr) * (1 - smooth(.20, .40, kr)) * smooth(-.35, .10, kt) * (1 - smooth(1.25, 1.55, kt))
    drape = fan * env * .0055 + np.exp(-((us - 1 + .25 * t) / .10) ** 2) * .004 * (1 - t)
    lift = .0075 * smooth(0, .12, us)
    P.append(polar(a, hipR(a, y) + .0145 + lift + drape, y)); U.append(np.stack([np.clip(-fan, 0, 1) * env, np.full_like(a, t)], 1))
flap = grid(np.array(P)); flap.uv = np.concatenate(U)
rim = np.array(P)[:, -1]; inner = rim.copy(); inner[:, [0, 2]] *= (1 - .009 / np.hypot(rim[:, 0], rim[:, 2]))[:, None]
lip = grid(np.stack([rim, inner], 1)); lip.uv = np.zeros((len(lip.v), 2)); lip.uv[:, 1] = np.repeat(np.linspace(0, 1, len(rim)), 2)
out['skirt'] = (skirt_weights(merge([main, flap, lip])).normals(), 'cloth')
# Closed dark lining: nothing under the skirt is visible from low cameras.
ring = polar(th, hipR(th, np.full_like(th, .668)) + .010, np.full_like(th, .668))
cap = grid(np.array([ring, ring * [.5, 1, .5] + [0, .012, 0], ring * [.02, 1, .02] + [0, .014, 0]]), closed=True)
out['skirt_lining'] = (skirt_weights(cap).normals(), 'lining')

# Long skirt: same waist and hips, then a flare to mid-calf.
P = []; U = []
for t in np.linspace(0, 1, 44):
    y = 1.046 + (.300 - 1.046) * t; hang = smooth(.80, .30, y); yy_ = np.full_like(th, max(y, .632))
    ph_ = np.sin(th * 9 + .6 + .8 * np.sin(th * 2)); fold = (.004 * smooth(1.0, .8, y) + .016 * hang) * ph_
    P.append(polar(th, hipR(th, yy_) + .015 + max(.90 - y, 0) * .125 + max(.632 - y, 0) * .06 + .008 * hang + fold, np.full_like(th, y))); U.append(np.stack([np.clip(-ph_, 0, 1) * (.35 + .55 * hang) * smooth(.12, .4, t), np.full_like(th, t)], 1))
def long_weights(m):
    y = m.v[:, 1]; k = skirt_weights(m).w; s = smooth(-.13, .13, m.v[:, 0]); low = smooth(.62, .34, y); m.w = k * (1 - low)[:, None]
    m.w[:, BI['shinL']] += low * .92 * s; m.w[:, BI['shinR']] += low * .92 * (1 - s); m.w[:, BI['hips']] += low * .08; return m
ls_ = grid(np.array(P), closed=True); ls_.uv = np.concatenate(U); out['skirt_long'] = (long_weights(ls_).normals(), 'cloth')
ring = np.array(P)[-3] * [.97, 1, .97]; cap = grid(np.array([ring, ring * [.5, 1, .5] + [0, .012, 0], ring * [.02, 1, .02] + [0, .014, 0]]), closed=True); out['skirt_long_lining'] = (long_weights(cap).normals(), 'lining')

# Trousers: straight-legged, tucked into the boots.
tr = body.copy(); tr = tr.clip(np.minimum(np.minimum(1.046 - tr.v[:, 1], tr.v[:, 1] - .088), .2 - arm_w(tr.w))); y = tr.v[:, 1]
tr.relax(10, .5, smooth(.20, .26, y) * (1 - smooth(1.00, 1.04, y))); tr.normals(); y = tr.v[:, 1]
an_ = np.arctan2(np.abs(tr.v[:, 0]) - np.interp(y, [.1, .75], [.150, .086]), tr.v[:, 2] - .02)
rumple = np.sin(y * 70 + an_ * 2) * smooth(.36, .24, y) * smooth(.18, .22, y) + .7 * np.sin(y * 95 - an_ * 3) * np.exp(-((y - .475) / .04) ** 2)
tr = offset(tr, .0022 + smooth(.175, .230, y) * (.0180 + .0035 * smooth(.95, 1.04, y) + .0030 * rumple)); tr.normals()
st_ = cKDTree(sh_.v); ti_ = np.where(y > .70)[0]
for _ in range(4):      # stays outside the shorts everywhere
    d_, i_ = st_.query(tr.v[ti_], k=4); gap = ((tr.v[ti_][:, None] - sh_.v[i_]) * sh_.n[i_]).sum(2); f_ = np.zeros((len(tr.v), 1)); f_[ti_, 0] = np.where(d_[:, 0] < .05, np.clip(.010 - gap.min(1), 0, .006), 0); tr.v += f_ * tr.n; tr.relax(1, .3, smooth(.70, .74, tr.v[:, 1]) * (1 - smooth(1.0, 1.03, tr.v[:, 1]))); tr.normals()
crease = np.exp(-((an_ + .1) / .10) ** 2) * smooth(.24, .3, y) * (1 - smooth(.72, .80, y)); tr.uv = np.stack([np.clip(rumple * -1, 0, 1) * .62 + .0 * crease, np.clip((1.046 - y) / .95, 0, .94)], 1)
out['trousers'] = (tr, 'cloth')

# belt + buckle
P = []
for y, o in ((1.026, .012), (1.026, .021), (1.030, .023), (1.056, .023), (1.060, .021), (1.060, .010)):
    P.append(polar(th, hipR(th, np.full_like(th, 1.043)) + o, np.full_like(th, y)))
out['belt'] = (rigid(grid(np.array(P)[::-1], closed=True), ('hips', .4), ('spine', .6)).normals(), 'leather')
def rounded_tube(path, r, nseg=8, closed=True):
    path = np.array(path, float); n = len(path); P = []
    for i in range(n):
        d = path[(i + 1) % n] - path[i - 1] if closed or 0 < i < n - 1 else (path[1] - path[0] if i == 0 else path[-1] - path[-2])
        d /= np.linalg.norm(d); s = np.cross(d, [0, 0, 1.]); s = s if np.linalg.norm(s) > 1e-3 else np.array([1., 0, 0]); s /= np.linalg.norm(s); u = np.cross(s, d)
        ri = r[i] if np.ndim(r) else r; a = np.linspace(0, 2 * np.pi, nseg, endpoint=False)
        P.append(path[i] + ri * (np.cos(a)[:, None] * s + np.sin(a)[:, None] * u))
    if closed: P.append(P[0])
    return grid(np.array(P), closed=True, flip=False)
zf = hipR(np.zeros(1), np.array([1.043]))[0] + .026
bx, by = .026, .021
buckle = rounded_tube([[x, 1.043 + y, zf] for x, y in ((-bx, -by + .004), (-bx, by - .004), (-bx + .004, by), (bx - .004, by), (bx, by - .004), (bx, -by + .004), (bx - .004, -by), (-bx + .004, -by))], .0036)
prong = rounded_tube([[-bx, 1.043, zf + .002], [0, 1.043, zf + .004], [bx, 1.043, zf + .003]], .0022, closed=False)
out['belt_buckle'] = (rigid(merge([buckle, prong]), ('hips', .4), ('spine', .6)).normals(), 'gold')

# ------------------------------------------------------------------ capelet
CY = np.array([1.392, 1.372, 1.345, 1.31, 1.26, 1.18, 1.08, .945])
CX = PchipInterpolator(-CY, [.062, .108, .152, .178, .194, .205, .214, .222])
CZF = PchipInterpolator(-CY, [.066, .082, .106, .126, .148, .164, .172, .178])
CZB = PchipInterpolator(-CY, [.058, .076, .098, .112, .124, .138, .150, .162])
_cape_need = tn.v[arm_w(tn.w) < .3]
def capeR0(th, y):
    x = CX(-np.clip(y, CY[-1], CY[0])); c = np.cos(th); z = np.where(c > 0, CZF(-np.clip(y, CY[-1], CY[0])), CZB(-np.clip(y, CY[-1], CY[0])))
    n = 2.25; return 1 / ((np.abs(np.sin(th)) / x) ** n + (np.abs(c) / z) ** n) ** (1 / n)
_ty = np.linspace(.95, 1.40, 46); _tt = np.linspace(-np.pi, np.pi, 121)
_g = np.zeros((46, 121)); _r = np.hypot(_cape_need[:, 0], _cape_need[:, 2]); _a = np.arctan2(_cape_need[:, 0], _cape_need[:, 2])
for i_, y_ in enumerate(_ty):
    for j_, t_ in enumerate(_tt):
        d_ = np.abs((_a - t_ + np.pi) % (2 * np.pi) - np.pi); q_ = (np.abs(_cape_need[:, 1] - y_) < .02) & (d_ < .10)
        _g[i_, j_] = max(capeR0(np.array([t_]), np.array([y_]))[0], (_r[q_].max() + .017) if q_.any() and y_ < 1.385 else 0)
for i_ in range(44, -1, -1): _g[i_] = np.maximum(_g[i_], _g[i_ + 1] * .985)      # cloth hangs from its widest point
_g = gaussian_filter(_g, (1.5, 2.5), mode=('nearest', 'wrap'))
from scipy.interpolate import RegularGridInterpolator
_gi = RegularGridInterpolator((_ty, _tt), _g, bounds_error=False, fill_value=None)
def capeR(th, y): return _gi(np.stack([np.clip(y, .95, 1.40), (np.asarray(th) + np.pi) % (2 * np.pi) - np.pi], -1))
rows = 44; cols = 260; P = []; U = []
for t in np.linspace(0, 1, rows):
    op = .045 + .70 * smooth(-.05, 1.15, t) ** 1.0
    a = np.linspace(op, 2 * np.pi - op, cols); side = np.abs(np.sin(a))
    corner = np.exp(-((np.minimum(a, 2 * np.pi - a) - op) / .30) ** 2)
    fp = a * 9 + 1.1 * np.sin(a * 2) + .6; f1 = np.sin(fp + .45 * np.sin(fp)); grow_ = smooth(.18, 1.0, t)
    hem = .985 - .018 * np.cos(a) + .070 * corner + .014 * f1
    y = 1.385 + (hem - 1.385) * t
    fold = .019 * (1 + f1) * grow_ ** 1.2 + .026 * corner * smooth(.45, 1, t) + .004 * corner * (1 - t)
    P.append(polar(a, capeR(a, y) + fold + .003, y))
    fan = np.sin(np.minimum(a, 2 * np.pi - a) * 13 - t * 5.5) * np.exp(-((np.minimum(a, 2 * np.pi - a) - op) / .55) ** 2) * smooth(.02, .10, t) * (1 - smooth(.25, .60, t))      # gathers at the clasp
    U.append(np.stack([np.maximum(np.clip(-f1 * 1.25 - 1.15 * np.clip(1 - t, 0, 1) + .10 + .25 * np.sin(a * 5 + 1), 0, 1), np.clip(fan, 0, 1)), np.full_like(a, t)], 1))
P = np.array(P); cape = grid(P); cape.uv = np.concatenate(U)
def cape_weights(m):
    m.w = np.zeros((len(m.v), NBN)); x, y = m.v[:, 0], m.v[:, 1]
    d = smooth(1.36, 1.22, y)
    for S, sg in (('L', 1), ('R', -1)): m.w[:, BI['cape' + S]] = smooth(.055, .17, sg * x) * d
    r = 1 - m.w.sum(1); c = smooth(1.36, 1.25, y); m.w[:, BI['chest']] = r * c; m.w[:, BI['upperChest']] = r * (1 - c); return m
# soft rolled collar
roll = []
for k in np.linspace(0, 2 * np.pi, 9)[:-1]:
    a = np.linspace(.10, 2 * np.pi - .10, 80); y = 1.384 + .013 * np.sin(k) - .012 * np.exp(-(np.minimum(a, 2 * np.pi - a) / .5) ** 2)
    roll.append(polar(a, capeR(a, np.full_like(a, 1.385)) + .010 + .010 * np.cos(k) * (1 + .15 * np.sin(a * 9)), y))
roll.append(roll[0]); collar_m = grid(np.array(roll)[::-1]); collar_m.uv = np.zeros((len(collar_m.v), 2))
cape = merge([cape, collar_m]); out['capelet'] = (cape_weights(cape).normals(), 'capelet')
def crescent(center, R, thick, start, sweep, normal_z=1, n=26):
    a = start + np.linspace(0, sweep, n); u = np.linspace(-1, 1, n)
    # inner circle offset gives the tapering moon shape
    path = np.stack([np.cos(a) * R, np.sin(a) * R, np.zeros(n)], 1) + center
    return rounded_tube(path, thick * np.maximum(1 - np.abs(u) ** 2.2, .04), 8, closed=False)
zc = capeR(np.zeros(1), np.array([1.352]))[0] + .016
out['clasp'] = (rigid(crescent(np.array([0, 1.350, zc]), .0165, .0072, .75, 4.75), ('upperChest', 1)).normals(), 'gold')

# ------------------------------------------------------------------ boots (smoothed offset field around each foot)
def boot(S, sg):
    f = B[(np.sign(B[:, 0]) == sg) & (B[:, 1] < .235)]; lo = f.min(0) - .035; hi = f.max(0) + .035; h = .0042
    ax = [np.arange(lo[i], hi[i], h) for i in range(3)]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    # densify the point cloud with face centres so the field has no holes
    ff = F[(np.sign(B[F][:, :, 0].mean(1)) == sg) & (B[F][:, :, 1].max(1) < .235)]
    pts = np.concatenate([f, B[ff].mean(1), (B[ff[:, 0]] + B[ff[:, 1]]) / 2, (B[ff[:, 1]] + B[ff[:, 2]]) / 2])
    d, _ = cKDTree(pts).query(G.reshape(-1, 3)); d = d.reshape(G.shape[:3])
    inside = np.zeros_like(d, bool)
    for j, y in enumerate(ax[1]):          # fill each slice's hull so the interior is solid
        p = f[np.abs(f[:, 1] - y) < .010][:, [0, 2]]
        if len(p) > 4:
            hl = ConvexHull(p); q = G[:, j][:, :, [0, 2]].reshape(-1, 2)
            inside[:, j] = ((hl.equations[:, :2] @ q.T + hl.equations[:, 2:]) < 0).all(0).reshape(inside[:, j].shape)
    d = np.where(inside, -.004, d); d = gaussian_filter(d, 1.8)
    off = .0080 + .0015 * smooth(.09, .16, G[..., 1]) + .0030 * np.exp(-((G[..., 1] - .012) / .012) ** 2); vv, tt, _, _ = measure.marching_cubes(off - d, 0, spacing=(h,) * 3)
    m = Mesh(vv + lo, tt); m = m.clip(np.minimum(.158 - m.v[:, 1] - .10 * (m.v[:, 2] - jp('foot.' + S)[2]) * 0 + .010 * np.abs(np.sin((m.v[:, 2] - jp('foot.' + S)[2]) * 40)), m.v[:, 1] + .002)); m.relax(8, .5); m.normals()
    c = m.v.mean(0)
    if ((m.v - c) * m.n).sum() < 0: m.t = m.t[:, ::-1]; m.normals()
    # welt and sole follow the footprint hull
    p = m.v[m.v[:, 1] < .035][:, [0, 2]]; hp = p[ConvexHull(p).vertices]; cc = hp.mean(0)
    a = np.linspace(-np.pi, np.pi, 72, endpoint=False); R = []
    for t in a:
        dd = np.array([np.sin(t), np.cos(t)]); R.append(((hp - cc) @ dd).max())
    R = gaussian_filter(np.array(R), 1.2, mode='wrap')
    pt = np.stack([np.sin(a), np.cos(a)], 1); dR = np.gradient(R, a[1] - a[0]); tn2 = np.stack([np.cos(a), -np.sin(a)], 1)
    O = cc + pt * R[:, None] + tn2 * dR[:, None]            # support function -> outline
    def layer(y, o): 
        q = O + pt * o; return np.stack([q[:, 0], np.full(len(q), y), q[:, 1]], 1)
    heel = O[:, 1] < np.quantile(O[:, 1], .33)
    def bottom(y): 
        l = layer(y, .002); l[~heel, 1] += .007; return l
    mid = np.array([cc[0], 0, cc[1]])
    rowsP = [layer(.012, -.004), layer(.012, .003), layer(-.006, .004), bottom(-.024), bottom(-.024) * [.03, 1, .03] + mid * .97]
    sole = grid(np.array(rowsP), closed=True).normals()
    if ((sole.v - sole.v.mean(0)) * sole.n).sum() < 0: sole.t = sole.t[:, ::-1]
    for q in (m, sole):
        body_weights(q)
        q.w[:, BI['foot' + S]] += sum(q.w[:, i] for n, i in BI.items() if n.startswith('toe')); 
        for n, i in BI.items():
            if n.startswith('toe'): q.w[:, i] = 0
        q.uv = None
    zmid = jp('foot.' + S)[2]
    panel = (smooth(.06, .085, m.v[:, 1]) * smooth(.024, .014, np.abs(m.v[:, 2] - zmid + .008 - .10 * (.16 - m.v[:, 1]) * .0)))[:, None]
    tint(m, [1, 1, 1]); m.c = m.c * (1 - .42 * panel); tint(sole, [.62, .60, .62])
    return merge([m.normals(), sole.normals()])
for S, sg in (('L', 1), ('R', -1)): out['boot' + S] = (boot(S, sg), 'boot')

# ------------------------------------------------------------------ head
KY = [0, .004, .012, .026, .045, .066, .088, .108, .125]
fr = PchipInterpolator(KY, [.072, .0805, .0835, .0800, .0790, .0808, .0812, .0832, .0842])
bk = PchipInterpolator(KY, [.062, .046, .026, -.004, -.044, -.072, -.090, -.098, -.100])
wd = PchipInterpolator(KY, [.002, .0145, .0240, .0372, .0510, .0628, .0702, .0742, .0755])
zm = PchipInterpolator(KY, [.066, .064, .056, .040, .022, .008, .000, -.003, -.004])
def head_pt(a, Y, off=0.):
    """a: 0 = front. Returns points relative to the head origin (0, chin, Z0)."""
    Yl = np.minimum(Y, .125); q = np.clip((Y - .125) / (HEAD_H - .125), 0, 1); s = np.sqrt(np.maximum(1 - q * q, 0))
    f, b, w, z = fr(Yl) * s, bk(Yl) * s, wd(Yl) * s, zm(Yl) * s
    sn, cs = np.sin(a), np.cos(a); n = 2.25
    k = (np.abs(sn) ** n + np.abs(cs) ** n) ** (-1 / n)
    x = w * sn * k; zz = z + np.where(cs > 0, f - z, z - b) * cs * k
    if np.ndim(off) or off:
        x = x + off * sn; zz = zz + off * cs; Y = Y + off * np.maximum(q, 0)
    front = cs > 0; G = lambda c, r: np.exp(-((Y - c) / r) ** 2)
    # nose: a straight bridge from the brow to a small, slightly upturned tip, tucked in sharply below
    br = np.clip((.098 - Y) / (.098 - .0560), 0, 1); ridge = np.where(Y >= .0560, br ** 1.35, np.exp(-((Y - .0560) / .0042) ** 2))
    g = np.exp(-(np.abs(x) / (.0036 + .0034 * ridge)) ** 1.8); nose = g * ridge * .0142
    ala = np.exp(-((np.abs(x) - .0062) / .0034) ** 2) * G(.0535, .0040) * .0034
    lw = np.exp(-(x / .0135) ** 2)
    lips = lw * (G(.0395, .0034) * .0050 + G(.0290, .0038) * .0050 - G(.0345, .0016) * .0022 - G(.0212, .0042) * .0026) + np.exp(-(x / .012) ** 2) * G(.0085, .0075) * .0040
    eye = -np.exp(-((np.abs(x) - .032) / .016) ** 2 - ((Y - .090) / .011) ** 2) * .0034 + np.exp(-(np.abs(x) / .045) ** 4) * G(.108, .007) * .0012
    cheek = np.exp(-((np.abs(x) - .042) / .020) ** 2) * G(.064, .016) * .0022
    return np.stack([x, Y, zz + np.where(front, nose + ala + lips + eye + cheek, 0)], -1)
O = np.array([0, CHIN, Z0])
Ys = np.concatenate([.012 * np.linspace(.03, 1, 8) ** 2, np.linspace(.012, .125, 84)[1:], .125 + (HEAD_H - .125) * np.sin(np.linspace(0, np.pi / 2, 22)[1:])])
aa = np.linspace(-np.pi, np.pi, 153)[:-1]; aa = aa - .62 * np.sin(aa)        # concentrate vertices on the face
hd = grid(np.array([head_pt(aa, np.full_like(aa, y)) for y in Ys]), closed=True, flip=True)
fz = hd.v[:, 2].copy(); hd.uv = np.stack([(hd.v[:, 0] + .09) / .18, np.where(fz > .0, hd.v[:, 1] / .18, -.5)], 1)
hd.normals(); hd.uv[(hd.n[:, 1] < -.30) & (hd.v[:, 1] < .020) & (hd.v[:, 2] < .074), 1] = .01      # plain skin under the jaw
hd.v = hd.v + O
# Cel shading reads best with softened normals: blend toward an ellipsoid, but keep some of the nose and lips.
el = (hd.v - O - [0, .10, -.01]) / np.array([.078, .115, .092]) ** 2 * .01; el /= np.linalg.norm(el, axis=1, keepdims=True)
face = smooth(.0, .05, fz)[:, None] * .82; hd.n = hd.n * (1 - face) + el * face; hd.n /= np.linalg.norm(hd.n, axis=1, keepdims=True)
out['face'] = (rigid(hd, ('head', 1)), 'face')
ears = []
for sg in (1, -1):
    a = np.linspace(0, 2 * np.pi, 26, endpoint=False); R = []
    for r, dx in ((0.02, .000), (.40, -.001), (.62, .0015), (.76, .0062), (.92, .0072), (1.0, .003), (.92, -.004), (.7, -.012)):
        yy = np.sin(a) * .0275 * r; zz = np.cos(a) * .0155 * r * (1 + .30 * np.sin(a))
        R.append(np.stack([np.full_like(a, dx) + .30 * np.maximum(-zz, 0), yy, zz - .16 * yy], 1))
    e = grid(np.array(R), closed=True); e.v = e.v * [sg, 1, 1] + O + [sg * .0735, .076, -.010]
    if sg < 0: e.t = e.t[:, ::-1]
    ears.append(e.normals())
e = merge(ears)
if ((e.v - O) * e.n * [1, 0, 0]).sum() < 0: e.t = e.t[:, ::-1]; e.normals()
out['ears'] = (rigid(e, ('head', 1)), 'skin')
rings = [crescent(O + [sg * .0790, .026, -.002], .0130, .0044, np.pi / 2 + .55, 5.0) for sg in (1, -1)]
studs = [rounded_tube([O + [sg * .0785, .049, -.002], O + [sg * .0790, .0385, -.002]], .0017, closed=False) for sg in (1, -1)]
out['earrings'] = (rigid(merge(rings + studs), ('head', 1)).normals(), 'gold')

# ------------------------------------------------------------------ hair
# Hair is built from tapered locks. UV.x stores the position across the lock (-1..1) plus 4 x lock number,
# which the hair shader uses to draw strand lines and broken highlights; UV.y runs root to tip.
def clear(p, extra=.012, front=False):
    """Push a hair point (world) clear of the capelet, straight back or straight forward."""
    p = p.copy(); y = np.clip(p[:, 1], .95, 1.40); best = np.zeros(len(p))
    for t in np.linspace(0, np.pi / 2, 40):                     # cape silhouette depth at this |x|
        a = np.full(len(p), t if front else np.pi - t); R = capeR(a * np.where(p[:, 0] < 0, -1, 1), y)
        hit = np.sin(t) * R >= np.abs(p[:, 0]) - .012; best = np.where(hit, np.maximum(best, np.cos(t) * R + extra), best)
    b = smooth(1.45, 1.31, p[:, 1]); z = p[:, 2]
    p[:, 2] = z + b * (np.maximum(best - z, 0) if front else -np.maximum(best + z, 0)); return p
LOCKS = []
def lock(ctrl, width, thick=.35, n=26, wave=0., wl=.13, ph=0., shade=1., belly=.45, collide=True, extra=.012, front=False, root=.55, curl=0., nr=12, flat=1.):
    c = np.array(ctrl, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
    s = np.linspace(0, 1, n); p = CubicSpline(L / L[-1], c)(s) + O
    if collide:
        for k_ in (1., .75):
            q = gaussian_filter1d(clear(p, extra * k_, front), n / 16, axis=0, mode='nearest'); e_ = np.minimum(np.arange(n), 3)[:, None] / 3; p = q * e_ + p * (1 - e_)
        p = clear(p, extra * .4, front)
    rad = p - (O + [0, 0, -.012]); rad[:, 1] *= .15 + .6 * smooth(.13, .20, p[:, 1] - CHIN); rad /= np.linalg.norm(rad, axis=1, keepdims=True)
    def frame(p, up):
        tan = np.gradient(p, axis=0); tan /= np.linalg.norm(tan, axis=1, keepdims=True)
        side = np.cross(tan, up); side /= np.linalg.norm(side, axis=1, keepdims=True); return side, np.cross(side, tan)
    side, nrm = frame(p, rad)
    if wave:
        env = smooth(.18, .70, s) * wave; phs = s * L[-1] / wl * 2 * np.pi + ph
        p = p + side * (np.sin(phs) * env)[:, None] + nrm * ((np.cos(phs) * .6 + .6) * env)[:, None]
    if curl:                                                      # flicked tip
        k = np.clip((s - .74) / .26, 0, 1); p = p + side * (curl * k ** 2)[:, None] + [0, 1, 0] * (np.abs(curl) * .9 * k ** 3)[:, None] + nrm * (np.abs(curl) * .3 * k ** 2)[:, None]
    side, nrm = frame(p, nrm)
    w = width * np.where(s < belly, root + (1 - root) * np.sin(s / belly * np.pi / 2), 1 - np.clip((s - belly) / (1 - belly), 0, 1) ** 1.9) + .0006
    a = np.linspace(-np.pi / 2, 1.5 * np.pi, nr, endpoint=False); ca, sa = np.cos(a), np.sin(a)
    prof = np.stack([ca, np.where(sa > 0, sa * thick * (1 + .30 * np.cos(ca * 7)), sa * thick * .55)], 1)     # faint ridges on the outside
    lay = flat + (1 - flat) * smooth(.12, .55, s)      # roots lie flat so the crown stays round
    P = p[:, None] + side[:, None] * (prof[:, 0][None] * w[:, None])[..., None] + nrm[:, None] * (prof[:, 1][None] * (w * lay)[:, None])[..., None]
    m = grid(P, closed=True).normals()
    if ((m.v - np.repeat(p, nr, 0)) * m.n).sum() < 0: m.t = m.t[:, ::-1]; m.normals()
    tint(m, [shade] * 3); m.uv = np.stack([np.tile(ca, n) + 4 * len(LOCKS), np.repeat(s, nr)], 1); LOCKS.append(m)

def mir(c, sg): return [[x * sg, y, z] for x, y, z in c]
PX_ = .006                                                       # the parting sits slightly to her left
for sg in (1, -1):
    r = lambda k: float(rng.normal(0, k)); p0 = PX_
    def part_(y, z, dx=.004): return [sg * p0 + dx, y, z]       # mirrored later, so undo the sign here
    # sweeping bangs: lift off the hairline, arc outward and tuck back beside the temple
    lock(mir([part_(.196, .062), [.020, .204, .078], [.043, .180, .098], [.067, .138, .094], [.083, .098, .074], [.093, .062, .052], [.107, .030, .042]], sg), .0170, .40, 34, .004, .10, 1 + sg, 1.05, .42, False, curl=.022)
    lock(mir([part_(.190, .070, .002), [.016, .196, .088], [.034, .172, .1035], [.053, .134, .101], [.069, .098, .088], [.084, .068, .072]], sg), .0122, .42, 30, .003, .09, 2 + sg, .97, .40, False, curl=.018)
    lock(mir([part_(.186, .074, .001), [.010, .186, .092], [.022, .160, .1055], [.034, .128, .1035], [.046, .104, .0975]], sg), .0062, .45, 22, .001, .09, 0, 1.08, .42, False, curl=.006)
    lock(mir([part_(.200, .050), [.026, .208, .062], [.054, .184, .082], [.075, .142, .072], [.086, .096, .044], [.099, .050, .020], [.118, .004, .014]], sg), .0190, .40, 36, .006, .11, 3 + sg, .94, .45, False, curl=.026)
    # crown: from the parting over the top, sweeping behind the ear
    for i, (z0, zm_, w) in enumerate(((.036, .046, .024), (.012, .012, .026), (-.014, -.024, .027), (-.040, -.058, .027))):
        c = [part_(.207 - .10 * max(-z0 - .02, 0), z0), [.034, .2175 - .12 * abs(z0 - .01), z0 + .004], [.066, .194 - .10 * abs(z0), zm_], [.088, .146, zm_ - .004], [.093, .092, -.046 - .010 * i], [.092, .036, -.050 - .011 * i], [.095, -.03, -.052 - .012 * i]]
        lock(mir(c, sg), w, .44, 30, .003, .12, i * 1.3, [1.0, .92, 1.05, .96][i], .5, False, root=.62, flat=.18)
    # long falls: from behind the ear, over the shoulder and down the front of the capelet
    F_ = [(.070, .083, -.046, .100, .105, -.29, .019, 1), (.074, .089, -.050, .126, .110, -.36, .022, 1), (.076, .095, -.056, .150, .085, -.33, .021, 1), (.078, .096, -.064, .172, .040, -.37, .022, 1),
          (.076, .094, -.072, .170, -.080, -.40, .025, 0), (.070, .088, -.084, .140, -.120, -.43, .026, 0)]
    for i, (x0, x1, z1, xe, ze, le, w, fr_) in enumerate(F_):
        jx = r(.004); c = [[x0, .150, z1 * .7], [x1, .095, z1 - .004], [x1 + .004, .030, z1 - .004], [x1 + .014, -.035, z1 * .5 + .012 * fr_], [(x1 + xe) / 2 + .020, -.105, (z1 + ze) / 2 + .010 * fr_], [xe + .012 + jx, -.190, ze], [xe + jx, le * .82, ze + .006], [xe + .008 + jx, le, ze + .008]]
        lock(mir(c, sg), w, .46, 42, .014 + .0018 * i, .150 + .008 * i, i * 1.9 + (0 if sg > 0 else 2.2), [1.03, .90, 1.06, .92, 1.0, .9][i], .5, True, .014 + .006 * (i % 2), bool(fr_), root=.6, curl=.030 * (1 if i % 2 else -1))
        if fr_:   # thinner strand riding beside each fall
            c2 = [[a_ + .005 * (1 if i % 2 else -1), b_ * (1 if b_ > 0 else .90), c_ + .010] for a_, b_, c_ in c]
            lock(mir(c2, sg), w * .42, .55, 40, .017, .135 + .01 * i, i * 1.9 + 1.2 + sg, 1.08, .5, True, .026, True, root=.4, curl=.034 * (1 if i % 2 == 0 else -1))
    # shorter layers flick out over the point of the shoulder
    for i, (z_, x_, le) in enumerate(((-.030, .205, -.160), (-.052, .208, -.215), (-.008, .200, -.120))):
        lock(mir([[.074, .150, -.040], [.092, .092, -.046], [.099, .030, z_ - .010], [.116, -.030, z_], [.165, -.066, z_ + .004], [x_, -.112, z_ + .004], [x_ + .012, le, z_ + .010]], sg), [.021, .023, .013][i], .46, 38, .010, .13, i * 2.2 + sg, [1.04, .92, 1.08][i], .48, False, root=.5, curl=[.022, -.022, .020][i])
    # flyaways: hair-thin strands that break the silhouette
    for i in range(5):
        t_ = i / 4; x_ = .085 + .035 * rng.random(); z_ = .075 - .19 * t_ + r(.008); le = -.22 - .16 * rng.random()
        lock(mir([[.050 + r(.006), .186, .030 - .07 * t_], [.093, .120 + r(.01), .036 - .10 * t_], [.103 + r(.004), .040, .024 - .10 * t_], [.122, -.040, z_ * .7], [x_ + .034, -.120, z_ + .040 * (1 if z_ > 0 else -1)], [x_ + .040, le, z_ + .070 * (1 if z_ > 0 else -1)]], sg), .0017 + .0010 * rng.random(), .7, 60, .012, .17 + .04 * rng.random(), i * 1.7 + sg, 1.12, .4, True, .034, z_ > 0, root=.4, curl=.030 * (1 if i % 2 else -1), nr=6)
    # one loose wisp in front of the ear
    lock(mir([[.071, .118, .048], [.0765, .094, .044], [.0745, .062, .042], [.0705, .030, .046], [.0735, -.004, .046], [.079, -.034, .052]], sg), .0050, .55, 26, .004, .075, sg, 1.06, .35, False, curl=.012)
# back: two staggered layers of long waves
for layer, (cnt, r0, w, of) in enumerate([(10, .096, .034, .010), (9, .108, .029, .028)]):
    for i in range(cnt):
        a = np.interp(i, [0, cnt - 1], [np.pi * .60, np.pi * 1.40]); sx, cz = np.sin(a), np.cos(a); jl = float(rng.normal(0, .018))
        ln = -.40 - .040 * np.cos((a - np.pi) * 1.1) + jl + .055 * layer
        c = [[sx * .030 + PX_, .208 - .01 * layer, cz * .040 - .008], [sx * .076, .172, cz * .088 - .010], [sx * r0 * .95, .10, cz * r0 - .008], [sx * r0 * 1.0, .02, cz * r0 * .98 - .004], [sx * r0 * 1.16, -.07, cz * r0 * 1.06], [sx * r0 * 1.36, -.18, cz * r0 * 1.36], [sx * r0 * 1.52, -.29, cz * r0 * 1.5], [sx * r0 * 1.50, ln, cz * r0 * 1.6]]
        lock(c, w + float(rng.normal(0, .002)), .50, 42, .015 + rng.random() * .006, .150 + rng.random() * .03, i * 1.25 + layer * 2.3, [.86, 1.0][layer] + float(rng.normal(0, .06)), .5, True, of, root=.5, curl=float(rng.choice([-1, 1])) * .028)
for i in range(7):                                               # slim accents break up the back
    a = np.interp(i, [0, 6], [np.pi * .66, np.pi * 1.34]) + float(rng.normal(0, .04)); sx, cz = np.sin(a), np.cos(a); r0 = .116
    lock([[sx * .080, .150, cz * .092 - .012], [sx * r0 * .93, .08, cz * r0 * .97], [sx * r0, .0, cz * r0], [sx * r0 * 1.2, -.12, cz * r0 * 1.2], [sx * r0 * 1.42, -.24, cz * r0 * 1.45], [sx * r0 * 1.45, -.37 + float(rng.normal(0, .03)), cz * r0 * 1.55]], .0105, .6, 40, .019, .14, i * 2.1, 1.10, .5, True, .046, root=.3, curl=.034 * (1 if i % 2 else -1))
# scalp shell keeps every angle covered
sh = grid(np.array([head_pt(aa, np.full_like(aa, y), .007) for y in np.r_[np.linspace(.03, .125, 24), .125 + (HEAD_H - .125) * np.sin(np.linspace(0, np.pi / 2, 18)[1:])]]), closed=True, flip=True)
lx, lY, lz = np.abs(sh.v[:, 0]), sh.v[:, 1], sh.v[:, 2]
line = np.interp(lx, [0, .03, .050, .064, .072, .09], [.172, .168, .152, .128, .112, .10])      # hairline across the forehead and temples
ear_ = np.where(lz < .03, np.interp(lz, [-.05, -.034, -.014, .012, .03], [.02, .050, .108, .110, .112]), line)
sh = sh.clip(lY - np.minimum(line, ear_) * (lz > -.05) - np.where(lz > -.05, 0, .03))
sh.v = sh.v + O; sh.normals(); tint(sh, [.86] * 3); sh.uv = np.stack([np.sin(np.arctan2(sh.v[:, 0], sh.v[:, 2]) * 9) * .5 - 4, np.full(len(sh.v), .1)], 1)
def hair_weights(m):
    v = m.v; m.w = np.zeros((len(v), NBN)); y = v[:, 1]
    a = np.arctan2(v[:, 0], -(v[:, 2] - Z0 + .02))              # 0 = straight back
    sL, sR = smooth(.55, 1.35, a), smooth(.55, 1.35, -a); chain = {'hairL': sL, 'hairR': sR, 'hairB': 1 - sL - sR}
    k = np.clip((HAIR_Y[0] - y) / .09 + .5, 0, 4 - 1e-6)        # 0 = head, 1..4 chain bones
    i = np.minimum(k.astype(int), 3); f = smooth(0, 1, k - i)
    for nm, s in chain.items():
        for b in range(5):
            w = np.where(i == b, 1 - f, 0) + np.where(i + 1 == b, f, 0); tgt = 'head' if b == 0 else '%s%d' % (nm, b); m.w[:, BI[tgt]] += w * s
    return m
out['hair'] = (hair_weights(merge(LOCKS + [sh])), 'hair')

# ------------------------------------------------------------------ hat (local: origin at brim centre, slightly tipped back)
def tilt(m, ax=-.10, az=.035):
    m.v = m.v * [1.10, 1.08, 1.10]
    c = np.array([0, CHIN + .150, Z0 - .01]); Rx = np.array([[1, 0, 0], [0, np.cos(ax), -np.sin(ax)], [0, np.sin(ax), np.cos(ax)]]); Rz = np.array([[np.cos(az), -np.sin(az), 0], [np.sin(az), np.cos(az), 0], [0, 0, 1]])
    m.v = m.v @ (Rz @ Rx).T + c; return rigid(m, ('hat', 1)).normals()
a = np.linspace(-np.pi, np.pi, 97)[:-1]
def brim(sign):
    R = []
    for t in np.linspace(0, 1, 14):
        rx, rz = .104 + (.272 - .104) * t, .114 + (.262 - .114) * t
        y = -.030 * t ** 1.6 + .016 * t ** 2 * np.cos(2 * a + .5) + .010 * t ** 2 * np.sin(3 * a + 1.1) + sign * .0028 * (1 - t ** 6)
        R.append(np.stack([np.sin(a) * rx, y, np.cos(a) * rz], 1))
    return np.array(R)
top, bot = brim(1), brim(-1); br = grid(np.concatenate([top, bot[::-1]]), closed=True)
hy = np.array([0, .035, .08, .125, .165, .195, .212, .212, .196, .180]); hx = np.array([0, 0, .002, .004, .000, -.016, -.044, -.075, -.099, -.108]); hr = np.array([.107, .101, .087, .069, .051, .037, .026, .017, .009, .002])
u = np.linspace(0, 1, len(hy)); uu = np.linspace(0, 1, 40); cen = np.stack([PchipInterpolator(u, hx)(uu), PchipInterpolator(u, hy)(uu), -.02 * smooth(.2, .8, uu)], 1); rr = PchipInterpolator(u, hr)(uu)
tn3 = np.gradient(cen, axis=0); tn3 /= np.linalg.norm(tn3, axis=1, keepdims=True)
def cone(off=0, lo=0, hi=40):
    R = []
    for i in range(lo, hi):
        s = np.cross([0, 0, 1.], tn3[i]); s = -s / np.linalg.norm(s); g = np.cross(tn3[i], s); fold = 1 + .05 * np.sin(a * 3 + i * .5) * smooth(12, 24, i) + .035 * np.sin(i * 1.05) * smooth(13, 20, i)
        R.append(cen[i] + (rr[i] * fold + off)[:, None] * (np.sin(a)[:, None] * s + 1.05 * np.cos(a)[:, None] * -g))
    return np.array(R)
co = grid(cone(), closed=True)
def outward(m, c):
    m.normals()
    if ((m.v - c) * m.n).sum() < 0: m.t = m.t[:, ::-1]
    return m
out['hat_cloth'] = (tilt(merge([outward(br, [0, 0, 0]), outward(co, [0, .08, 0])])), 'cloth')
band = np.concatenate([cone(.0005, 0, 1), cone(.006, 0, 7), cone(.0005, 6, 7)]); out['hat_band'] = (tilt(outward(grid(band, closed=True), [0, .02, 0])), 'ribbon')

# ------------------------------------------------------------------ Familiar Spirit features (hidden until active)
cs = CubicSpline(np.arange(7), TAIL); tp = cs(np.linspace(0, 6, 40)); tr = .021 * smooth(-.25, .12, np.linspace(0, 1, 40)) * (1 + .15 * np.sin(np.linspace(0, 1, 40) * 3)); tr[-5:] *= [.95, .85, .68, .42, .05]
tail = rounded_tube(tp, tr, 12, closed=False).normals()
if ((tail.v - np.repeat(tp, 12, 0)) * tail.n).sum() < 0: tail.t = tail.t[:, ::-1]; tail.normals()
tail.w = np.zeros((len(tail.v), NBN)); k_ = np.repeat(np.linspace(0, 6, 40), 12) - .5
for i_ in range(6): tail.w[:, BI['tail%d' % (i_ + 1)]] = np.maximum(0, 1 - np.abs(np.clip(k_, 0, 5) - i_))
tint(tail, [1, 1, 1]); out['cat_tail'] = (tail, 'fur')
ce = []; ci = []
for S, sg in (('L', 1), ('R', -1)):
    def ear(sc, dz):
        R = []; h = np.array([sg * .030, .118, 0]) * sc; ea = np.linspace(0, 2 * np.pi, 20, endpoint=False)
        for t_ in np.linspace(0, 1, 9):
            w_ = .046 * sc * (1 - t_) ** .8 * (1 + .35 * t_) + .0006; R.append(np.array([sg * .080, CHIN + .150, Z0 + dz]) + h * t_ + np.stack([np.cos(ea) * w_, 0 * ea, np.sin(ea) * w_ * .38 - .010 * np.sin(np.pi * t_)], 1))
        m_ = grid(np.array(R), closed=True).normals()
        if ((m_.v - m_.v.mean(0)) * m_.n).sum() < 0: m_.t = m_.t[:, ::-1]; m_.normals()
        return rigid(m_, ('catEar' + S, 1))
    ce.append(tint(ear(1, 0), [1, 1, 1])); ci.append(ear(.72, .0105))
out['cat_ears'] = (merge(ce), 'fur'); out['cat_ears_inner'] = (merge(ci), 'earinner')

# grids built with explicit axes can come out inside-out: orient closed shells outward
def orient(name, centre):
    m = out[name][0]; d = m.v - np.asarray(centre(m.v))
    if (d * m.n).sum() < 0: m.t = m.t[:, ::-1]; m.normals()
axis = lambda v: np.stack([v[:, 0] * 0, v[:, 1], v[:, 2] * 0], 1)
for n in ('skirt', 'belt', 'capelet'): orient(n, axis)
for n in ('clasp', 'belt_buckle', 'earrings'):
    pass

# ------------------------------------------------------------------ GLB writer
bufs, views, accs = [], [], []; off = 0
def add(a, target=None, typ='VEC3', comp=5126, mm=False, norm=False):
    global off
    b = a.tobytes(); b += b'\0' * (-len(b) % 4); views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(b), **({'target': target} if target else {})}); bufs.append(b); off += len(b)
    x = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(a), 'type': typ}
    if norm: x['normalized'] = True
    if mm: x['min'] = a.min(0).tolist(); x['max'] = a.max(0).tolist()
    accs.append(x); return len(accs) - 1
nodes = []; meshes = []; mats = []; matn = {}
for n, p, h, t in bones:
    ph = bones[BI[p]][2] if p else np.zeros(3); nodes.append({'name': n, 'translation': (h - ph).tolist(), 'extras': {'tail': (t - h).round(5).tolist()}})
for i, (n, p, _, _) in enumerate(bones):
    if p: nodes[BI[p]].setdefault('children', []).append(i)
ibm = np.tile(np.eye(4, dtype=np.float32), (NBN, 1, 1))
for i, b in enumerate(bones): ibm[i, 3, :3] = -b[2]
assert not set(out) & set(BI), 'mesh names must differ from bone names or loaders rename them'
skin_acc = add(ibm.reshape(-1, 16), typ='MAT4'); roots = [0]; total = 0
for name, (m, mat) in out.items():
    m.compact(); assert np.isfinite(m.v).all() and np.isfinite(m.n).all(), name
    order = np.argsort(-m.w, 1)[:, :4]; w4 = np.take_along_axis(m.w, order, 1); w4 /= w4.sum(1, keepdims=True)
    at = {'POSITION': add(m.v.astype(np.float32), 34962, mm=True), 'NORMAL': add(m.n.astype(np.float32), 34962), 'JOINTS_0': add(order.astype(np.uint8), 34962, 'VEC4', 5121),
          'WEIGHTS_0': add(w4.astype(np.float32), 34962, 'VEC4')}
    if m.uv is not None: at['TEXCOORD_0'] = add(m.uv.astype(np.float32), 34962, 'VEC2')
    if m.c is not None: at['COLOR_0'] = add(m.c.astype(np.float32), 34962, 'VEC3')
    if mat not in matn: matn[mat] = len(mats); mats.append({'name': mat})
    idx = add(m.t.reshape(-1).astype(np.uint16 if len(m.v) < 65535 else np.uint32), 34963, 'SCALAR', 5123 if len(m.v) < 65535 else 5125)
    meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': idx, 'material': matn[mat]}]}); nodes.append({'name': name, 'mesh': len(meshes) - 1, 'skin': 0}); roots.append(len(nodes) - 1)
    total += len(m.t); print('%-13s %6d verts %6d tris  y %.3f..%.3f' % (name, len(m.v), len(m.t), m.v[:, 1].min(), m.v[:, 1].max()))
g = {'asset': {'version': '2.0', 'generator': 'potion-shoppe tools/build_tessa.py', 'copyright': 'Body derives from the CC0 MakeHuman base mesh'}, 'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': nodes, 'meshes': meshes, 'materials': mats,
     'skins': [{'joints': list(range(NBN)), 'inverseBindMatrices': skin_acc, 'skeleton': 0}], 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': off}]}
j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); bb = b''.join(bufs)
open(OUT, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(bb)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(bb), b'BIN\0') + bb)
print('total', total, 'tris,', (28 + len(j) + len(bb)) // 1024, 'KiB,', NBN, 'bones')
