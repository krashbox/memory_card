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
TAIL = np.array([[0, .985, -.105], [.052, .920, -.172], [.136, .876, -.230], [.236, .874, -.276], [.328, .922, -.304], [.384, 1.004, -.310], [.450, 1.082, -.296]])      # one S behind her and to her left, so it is a round curve from the side as well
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

# legs with some shape to them: fuller thighs and calves, smooth through the knee
for S, sg in (('L', 1), ('R', -1)):
    a_, b_, c_ = jp('upperleg01.' + S), jp('lowerleg01.' + S), jp('foot.' + S)
    for p0, p1, bn, ks in ((a_, b_, 'thigh', [1.0, 1.06, 1.08, 1.04]), (b_, c_, 'shin', [1.04, 1.15, 1.10, 1.0])):
        d_ = p1 - p0; t_ = np.clip(((B - p0) @ d_) / (d_ @ d_), 0, 1); foot_ = p0 + t_[:, None] * d_; k_ = 1 + (PchipInterpolator([0, .35, .65, 1], ks)(t_) - 1) * W[:, BI[bn + S]]; low_ = B[:, 1] < .80
        B[:] = np.where(low_[:, None], foot_ + (B - foot_) * k_[:, None], B)

# a round heel: the square corner between its back and the floor is drawn in to a quarter circle
for S, sg in (('L', 1), ('R', -1)):
    ank = jp('foot.' + S); f_ = np.where((np.sign(B[:, 0]) == sg) & (B[:, 1] < .09))[0]; way = (jp('toe2-1.' + S) - ank) * [1, 0, 1]; way /= np.linalg.norm(way)
    out = B[f_] @ way; y0, b0, r = B[f_, 1].min(), out.min(), .048; a_ = np.maximum(r - (out - b0), 0) / r; h_ = np.maximum(r - (B[f_, 1] - y0), 0) / r
    k_ = np.where((a_ > 0) & (h_ > 0), 1 - np.maximum(a_, h_) / np.maximum(np.hypot(a_, h_), 1e-9), 0)
    B[f_] += (way * (a_ * k_ * r)[:, None]) + np.array([0, 1, 0]) * (h_ * k_ * r)[:, None]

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
    def soft_normals(s, it=12, mask=None):
        e = s.adj(); cnt = np.maximum(np.bincount(e[:, 0], minlength=len(s.v)), 1)[:, None]; k = 1. if mask is None else mask[:, None]
        for _ in range(it): a = np.zeros_like(s.n); np.add.at(a, e[:, 0], s.n[e[:, 1]]); s.n = s.n + ((a / cnt + s.n) * .5 - s.n) * k
        s.n /= np.maximum(np.linalg.norm(s.n, axis=1, keepdims=True), 1e-9); return s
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

def refine(m, near):
    """Splits every edge whose two ends are both flagged, leaving no cracks at the border of the refined patch."""
    near = np.asarray(near, bool); at = [a for a in 'v w'.split() if getattr(m, a) is not None]; ex = {a: [] for a in at}; key = {}; T = []; n0 = len(m.v)
    def mid(i, j):
        k = (min(i, j), max(i, j))
        if k not in key:
            key[k] = n0 + len(key)
            for a in at: A = getattr(m, a); ex[a].append((A[i] + A[j]) / 2)
        return key[k]
    hot = near[m.t]; T += m.t[hot.sum(1) < 2].tolist()
    for t in m.t[hot.sum(1) >= 2]:
        if near[t].all(): a, b, c = t; ab, bc, ca = mid(a, b), mid(b, c), mid(c, a); T += [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]
        else: i = int(np.argmin(near[t])); a, b, c = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; q = mid(b, c); T += [[a, b, q], [a, q, c]]
    r = Mesh(np.concatenate([m.v, np.array(ex['v'])]), np.array(T, int), None if m.w is None else np.concatenate([m.w, np.array(ex['w'])])); return r

def merge(ms):
    o = 0; T = []
    for m in ms: T.append(m.t + o); o += len(m.v)
    g = lambda a: None if getattr(ms[0], a) is None else np.concatenate([getattr(m, a) for m in ms])
    return Mesh(np.concatenate([m.v for m in ms]), np.concatenate(T), g('w'), g('n'), g('uv'), g('c'))

peak = lambda u: 1 - np.sqrt(np.clip(1 - u, 0, 1))      # turns a rounded fold signal into one whose shading starts in a point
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
body = Mesh(B.copy(), np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]]), W.copy()); body.relax(10, .5, smooth(.13, .22, B[:, 1]) * (1 - smooth(.66, .76, B[:, 1])) * (arm_[:NB] < .05))
# The chest is one plain, smooth form, as under a sports top: the base mesh's anatomical detail is replaced by the surface around it.
body.normals()
for sg in (1, -1):
    c_ = np.array([sg * .0935, 1.1805, .0]); near_ = np.where((np.hypot(body.v[:, 0] - c_[0], body.v[:, 1] - c_[1]) < .05) & (body.v[:, 2] > .07) & (arm_[:NB] < .05))[0]
    n_ = body.n[near_].mean(0); n_ /= np.linalg.norm(n_); a_ = np.cross([0, 1, 0], n_); a_ /= np.linalg.norm(a_); b_ = np.cross(n_, a_); o_ = body.v[near_[np.argmin(np.hypot(body.v[near_, 0] - c_[0], body.v[near_, 1] - c_[1]))]]
    q_ = body.v[near_] - o_; u_, v_, h_ = q_ @ a_, q_ @ b_, q_ @ n_; r_ = np.hypot(u_, v_); Q_ = np.c_[np.ones(len(u_)), u_, v_, u_ ** 2, v_ ** 2, u_ * v_]; ring_ = (r_ > .019) & (r_ < .044)
    k_ = np.linalg.lstsq(Q_[ring_], h_[ring_], rcond=None)[0]; print('chest', sg, len(near_), ring_.sum(), 'height removed mm', ((h_ - Q_ @ k_)[r_ < .02].max() * 1000).round(1))
    body.v[near_] += n_ * ((Q_ @ k_ - h_) * (1 - smooth(.017, .030, r_)))[:, None]
B[:] = body.v; body.normals()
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
bra.relax(22, .5, front); bra.normals(); bra = offset(bra, .0045); low_ = bra.v[:, 1] < 1.123; bra.v[low_, 1] = 1.117; bra.normals(); bra.soft_normals(16)      # cut edges have noisy normals, which would show as a ragged hem once she swells
out['bra'] = (bra, 'indigo')

sh_ = body.copy(); sh_ = sh_.clip(np.minimum(np.minimum(1.03 - sh_.v[:, 1], sh_.v[:, 1] - .635), .4 - arm_w(sh_.w))); sh_ = halve(sh_); sh_ = sh_.clip(f_shorts(sh_.v, sh_.w)); sh_.normals()
# Close-fitting, with a slightly raised band at the waist and each hem.
sh_ = offset(sh_, .0040 + .0016 * np.maximum(smooth(.972, .976, sh_.v[:, 1]), 1 - smooth(.687, .691, sh_.v[:, 1]))).normals()
# The top edge is level and turns in to her waist, so the band never stands open.
top_ = sh_.v[:, 1] > .9965; sh_.v[top_, 1] = 1.000; in_ = smooth(.988, 1.000, sh_.v[:, 1]); sh_.v[:, [0, 2]] -= sh_.n[:, [0, 2]] * (.0045 * in_)[:, None]
sh_.normals(); sh_.soft_normals(16)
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
hands = part(wr); hands.n = None; m_ = smooth(-.020, -.004, past_wrist(hands.v, hands.w)); hands = refine(hands, m_ > .02); m_ = smooth(-.020, .002, past_wrist(hands.v, hands.w))
for _ in range(5): hands.relax(1, .55, m_); hands.relax(1, -.57, m_)      # rounds off the coarse facets without thinning the fingers
hands.normals(); out['skin_hands'] = (hands.soft_normals(4), 'skin')
neck_f = lambda v, w: v[:, 1] - 1.366

# The middle of her body stretches over a whole ball, so it needs far more points than its size suggests.
def middle(m):
    for lo, hi in ((.93, 1.30), (.955, 1.165)): m = refine(m, (m.v[:, 1] > lo) & (m.v[:, 1] < hi) & (np.abs(m.v[:, 0]) < .20)).normals()
    return m
out['skin_torso'] = (part(lambda v, w: np.minimum(np.minimum(-wr(v, w), -leg(v, w)), -neck_f(v, w))), 'skin'); out['skin_torso'] = (middle(out['skin_torso'][0]), 'skin')
out['skin_legs'] = (part(leg), 'skin')

# ------------------------------------------------------------------ tights
ti = body.copy(); ti = ti.clip(np.minimum(np.minimum(.99 - ti.v[:, 1], .2 - arm_w(ti.w)), 1))
ti = ti.clip(.74 - ti.v[:, 1]); ti.normals(); out['tights'] = (offset(ti, .0022).normals().soft_normals(14, smooth(.10, .16, ti.v[:, 1])), 'tights')

# ------------------------------------------------------------------ turtleneck
tn = body.copy(); tn = tn.clip(np.minimum(np.maximum(tn.v[:, 1] - .965, arm_w(tn.w) - .4), -past_wrist(tn.v, tn.w) - .044))
tn = tn.clip(1.384 - tn.v[:, 1])
front = smooth(.0, .05, tn.v[:, 2]) * (1 - smooth(.07, .12, np.abs(tn.v[:, 0]))) * smooth(1.10, 1.14, tn.v[:, 1]) * (1 - smooth(1.33, 1.36, tn.v[:, 1]))
tn.relax(40, .5, front); tn.relax(3, .4); tn.normals()
ax__ = np.abs(tn.v[:, 0]); tn.relax(30, .5, smooth(1.335, 1.352, tn.v[:, 1]) * smooth(1.384, 1.380, tn.v[:, 1])); tn.relax(14, .5, smooth(.085, .105, ax__) * smooth(.175, .155, ax__) * smooth(1.13, 1.17, tn.v[:, 1]) * smooth(1.30, 1.27, tn.v[:, 1]))
tn.normals(); cuff = smooth(-.05, -.035, past_wrist(tn.v, tn.w))
tn = offset(tn, .0075 + .0005 * cuff); tn.normals()
by_ = tn.v[:, 1]; bl_ = smooth(1.050, 1.064, by_) * (1 - smooth(1.066, 1.105, by_)) * (arm_w(tn.w) < .3); tn.v += np.stack([np.sin(np.arctan2(tn.v[:, 0], tn.v[:, 2] - .04)), 0 * by_, np.cos(np.arctan2(tn.v[:, 0], tn.v[:, 2] - .04))], 1) * (.0070 * bl_)[:, None]; tn.normals()      # a tucked-in top puffs out a little over the belt
# keep the knit outside the undergarment everywhere, without letting it cling
un_ = merge([bra.copy(), sh_.copy()]); bt = cKDTree(un_.v); tt_ = np.where((np.abs(tn.v[:, 0]) < .17) & (arm_w(tn.w) < .5))[0]
for _ in range(3):
    d_, i_ = bt.query(tn.v[tt_], k=5); gap = ((tn.v[tt_][:, None] - un_.v[i_]) * un_.n[i_]).sum(2); near = d_[:, 0] < .035
    push = np.where(near, np.clip(.0065 - gap.min(1), 0, .004), 0); f_ = np.zeros((len(tn.v), 1)); f_[tt_, 0] = push
    tn.v += f_ * tn.n; tn.relax(2, .4, front); tn.relax(12, .5, smooth(1.0, 1.03, tn.v[:, 1]) * smooth(1.19, 1.14, tn.v[:, 1]) * (arm_w(tn.w) < .3)); tn.normals()
d_, i_ = bt.query(tn.v[tt_], k=5); gap = ((tn.v[tt_][:, None] - un_.v[i_]) * un_.n[i_]).sum(2)
f_ = np.zeros((len(tn.v), 1)); f_[tt_, 0] = np.where(d_[:, 0] < .035, np.clip(.0068 - gap.min(1), 0, .013), 0); tn.v += f_ * tn.n
# round the waist the skin itself was refilled after the undergarment was cut, so the knit has to clear that as well
sk_ = out['skin_torso'][0]; st_ = cKDTree(sk_.v); tw_ = np.where((tn.v[:, 1] < 1.13) & (arm_w(tn.w) < .3))[0]
for _ in range(4):
    d_, i_ = st_.query(tn.v[tw_], k=8); gap = ((tn.v[tw_][:, None] - sk_.v[i_]) * sk_.n[i_]).sum(2); f_ = np.zeros((len(tn.v), 1)); f_[tw_, 0] = np.where(d_[:, 0] < .035, np.clip(.0060 - gap.min(1), 0, .013), 0)
    tn.v += f_ * tn.n; tn.relax(3, .4, smooth(.99, 1.01, tn.v[:, 1]) * smooth(1.13, 1.10, tn.v[:, 1]) * (arm_w(tn.w) < .3)); tn.normals()
# a level hem
e_ = np.sort(np.concatenate([tn.t[:, [0, 1]], tn.t[:, [1, 2]], tn.t[:, [2, 0]]]), 1); u_, k_ = np.unique(e_, axis=0, return_counts=True); rim_ = np.unique(u_[k_ == 1]); rim_ = rim_[(tn.v[rim_, 1] < 1.0) & (arm_w(tn.w[rim_]) < .5)]; tn.v[rim_, 1] = .966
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
# ribbed cuffs: snug bands with a turned-in edge, so a wrist never sits in a dark hollow
cuffs = []
for S, sg in (('L', 1), ('R', -1)):
    b, c = jp('lowerarm01.' + S), jp('wrist.' + S); d = (c - b) / np.linalg.norm(c - b); e = np.cross(d, [0, 0, 1.]); e /= np.linalg.norm(e); g_ = np.cross(d, e); sel = (np.sign(body.v[:, 0]) == sg) & (arm_w(body.w) > .6); q = body.v[sel] - c; pw = q @ d; qe, qg = q @ e, q @ g_; ca_ = np.linspace(-np.pi, np.pi, 41)[:-1]; P = []; U = []
    for t_, o in ((-.060, .0060), (-.050, .0088), (-.044, .0100), (-.030, .0098), (-.014, .0092), (-.0085, .0086), (-.0070, .0066), (-.0090, .0035), (-.020, .0005)):
        near_ = np.argsort(np.abs(pw - t_))[:26]; pe, pg = qe[near_], qg[near_]; me, mg = (pe.min() + pe.max()) / 2, (pg.min() + pg.max()) / 2; re_, rg_ = (pe.max() - pe.min()) / 2, (pg.max() - pg.min()) / 2
        P.append(c + d * t_ + np.outer(me + np.sin(ca_) * (re_ + o), e) + np.outer(mg + np.cos(ca_) * (rg_ + o), g_)); U.append(np.stack([ca_ * .042, np.full_like(ca_, 1.)], 1))
    P = np.array(P); k_ = gaussian_filter1d(P, 1.0, axis=0, mode='nearest'); P[:6] = k_[:6]; cf = grid(P, closed=True); cf.uv = np.concatenate(U); cf.normals()
    if ((cf.v - (c - d * .03)) * cf.n).sum() < 0: cf.t = cf.t[:, ::-1]; cf.normals()
    body_weights(cf); cuffs.append(cf)
# rolled collar tube around the neck
nk = body.v[(body.v[:, 1] > 1.35) & (body.v[:, 1] < 1.41) & (np.abs(body.v[:, 0]) < .075)]
ta = np.linspace(-np.pi, np.pi, 73)[:-1]; P = []; U = []
for y, o in ((1.342, .0185), (1.354, .0195), (1.366, .0135), (1.378, .0125), (1.390, .0125), (1.398, .0115), (1.401, .0085), (1.398, .0050), (1.380, .0035)):
    cz = .010 + (y - 1.35) * .25; lift = -.004 * np.cos(ta)
    q = nk[np.abs(nk[:, 1] - min(y, 1.395)) < .009]; ex = min(np.abs(q[:, 0]).max(), .050); zf_, zb_ = q[:, 2].max() - cz, cz - q[:, 2].min()
    rr_ = 1 / np.sqrt((np.sin(ta) / (ex + o)) ** 2 + (np.cos(ta) / (np.where(np.cos(ta) > 0, zf_, zb_) + o)) ** 2)
    k_ = np.sin(ta) ** 4 * smooth(1.366, 1.342, y); rr_ = rr_ + .040 * k_; lift = lift + .019 * k_      # spreads out under the knit at the shoulders, where the neckline opens widest
    P.append(np.stack([np.sin(ta) * rr_, y + lift, cz + np.cos(ta) * rr_], 1)); U.append(np.stack([ta * .115, np.full_like(ta, y)], 1))
ct = grid(np.array(P)[::-1], closed=True); ct.uv = np.concatenate(U[::-1]); ct.normals()
if ((ct.v - [0, 1.38, .015]) * ct.n * [1, 0, 1])[-144:].sum() < 0: ct.t = ct.t[:, ::-1]; ct.normals()
body_weights(ct)
tn.soft_normals(16); tn = merge([tn, ct] + cuffs)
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
HY = np.linspace(1.11, .55, 57)      # begins above the belt, so that smoothing does not widen the waistband with her hips
snug = lambda y: smooth(.995, 1.035, y)      # 1 at the waistband, where every layer lies close
cur = np.zeros(len(TH)); HR = []
for y in HY:
    if y > .74: cur = np.maximum(cur * (1.0 if y < .98 else .0), hull_radius(y, band=.014 if y < 1.0 else .011))
    HR.append(cur + .010 * smooth(.92, .56, y))
HR = gaussian_filter(np.array(HR), (2.0, 1.2), mode=('nearest', 'wrap'))
def hipR(th, y):
    th = (np.asarray(th) + np.pi) % (2 * np.pi) - np.pi
    th = th - 1e-4; fi = np.interp(-np.asarray(y), -HY, np.arange(len(HY))); fj = (th + np.pi) / (2 * np.pi) * len(TH) % len(TH)
    i0 = np.clip(fi.astype(int), 0, len(HY) - 2); a = fi - i0; j0 = fj.astype(int) % len(TH); j1 = (j0 + 1) % len(TH); b = fj - np.floor(fj)
    return (HR[i0, j0] * (1 - b) + HR[i0, j1] * b) * (1 - a) + (HR[i0 + 1, j0] * (1 - b) + HR[i0 + 1, j1] * b) * a
beltR = lambda th, y: hipR(th, np.full_like(th, y)) - .0065 - .0040 * smooth(1.036, 1.058, y)      # the belt narrows upwards with her waist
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
    P.append(polar(th, hipR(th, y) + .014 - .0035 * snug(y) + fold, y)); U.append(np.stack([peak(np.clip(-ph_, 0, 1)) * smooth(.25, .95, t) * .88, np.full_like(th, t)], 1))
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
    P.append(polar(a, hipR(a, y) + .0170 - .0040 * snug(y) + (lift + drape) * (1 - .55 * snug(y)), y)); U.append(np.stack([np.full_like(a, -1.), np.full_like(a, t)], 1))
flap = grid(np.array(P)); flap.uv = np.concatenate(U)      # uv.x of -1 marks the flap, whose folds the shader draws
rim = np.array(P)[:, -1]; inner = rim.copy(); inner[:, [0, 2]] *= (1 - .009 / np.hypot(rim[:, 0], rim[:, 2]))[:, None]
lip = grid(np.stack([rim, inner], 1)); lip.uv = np.zeros((len(lip.v), 2)); lip.uv[:, 1] = np.repeat(np.linspace(0, 1, len(rim)), 2); lip.uv[:, 0] = -1
loops = []
for la in (-.50, .62, -1.25, 1.30, -2.25, 2.25):                 # belt loops, sewn to the waistband
    P = []
    for y, o in ((1.018, .022), (1.0185, .0345), (1.030, .0365), (1.056, .0365), (1.0650, .0345), (1.0652, .0285)):
        w_ = np.array([-.0075, -.0075, -.0045, .0045, .0075, .0075]) / .13; P.append(polar(la + w_, beltR(la + w_, max(y, 1.034)) + o - np.array([.008, .001, 0, 0, .001, .008]), np.full(6, y)))
    l_ = grid(np.array(P)[::-1]); l_.uv = np.zeros((len(l_.v), 2)); l_.normals()
    if (l_.n * (l_.v - [0, 1.04, 0]) * [1, 0, 1]).sum() < 0: l_.t = l_.t[:, ::-1]
    loops.append(l_)
sk_ = skirt_weights(merge([main, flap, lip])); lp_ = rigid(merge(loops), ('hips', .4), ('spine', .6)); lp_.c = None; sk_.n = None; out['skirt'] = (sk_.normals(), 'cloth'); out['skirt_loops'] = (lp_.normals(), 'cloth')      # the loops only stand up round a belt
# Closed dark lining: nothing under the skirt is visible from low cameras.
ring = polar(th, hipR(th, np.full_like(th, .668)) + .010, np.full_like(th, .668))
ring = ring * [.955, 1, .955] + [0, .010, 0]; cap = grid(np.array([ring, ring * [.5, 1, .5] + [0, .012, 0], ring * [.02, 1, .02] + [0, .014, 0]]), closed=True)
out['skirt_lining'] = (skirt_weights(cap).normals(), 'lining')

# Long skirt: same waist and hips, then a flare to mid-calf.
P = []; U = []
for t in np.linspace(0, 1, 44):
    y = 1.046 + (.300 - 1.046) * t; hang = smooth(.80, .30, y); yy_ = np.full_like(th, max(y, .632))
    ph_ = np.sin(th * 9 + .6 + .8 * np.sin(th * 2)); fold = (.004 * smooth(1.0, .8, y) + .016 * hang) * ph_
    P.append(polar(th, hipR(th, yy_) + .015 - .0035 * snug(y) + max(.90 - y, 0) * .125 + max(.632 - y, 0) * .06 + .008 * hang + fold, np.full_like(th, y))); U.append(np.stack([peak(np.clip(-ph_, 0, 1)) * (.40 + .55 * hang) * smooth(.12, .4, t), np.full_like(th, t)], 1))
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
# gathered in under the belt, so that the waistband never shows through it
tt_ = np.arctan2(tr.v[:, 0], tr.v[:, 2]); rr_ = np.hypot(tr.v[:, 0], tr.v[:, 2]); ty_ = tr.v[:, 1]; most = beltR(tt_, np.maximum(ty_, 1.026)) + .0215; ks_ = smooth(.996, 1.020, ty_) * (rr_ > most); tr.v[:, [0, 2]] = np.stack([np.sin(tt_), np.cos(tt_)], 1) * (rr_ + (most - rr_) * ks_)[:, None]; tr.normals()
crease = np.exp(-((an_ + .1) / .10) ** 2) * smooth(.24, .3, y) * (1 - smooth(.72, .80, y)); tr.uv = np.stack([np.clip(rumple * -1, 0, 1) * .62 + .0 * crease, np.clip((1.046 - y) / .95, 0, .94)], 1)
out['trousers'] = (tr, 'cloth')

# belt + buckle
P = []
for y, o in ((1.026, .014), (1.026, .0285), (1.0285, .0300), (1.0575, .0300), (1.060, .0285), (1.060, .010)):
    P.append(polar(th, beltR(th, y) + o, np.full_like(th, y)))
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
zf = beltR(np.zeros(1), 1.036)[0] + .0345
bx, by = .026, .021
buckle = rounded_tube([[x, 1.043 + y, zf] for x, y in ((-bx, -by + .004), (-bx, by - .004), (-bx + .004, by), (bx - .004, by), (bx, by - .004), (bx, -by + .004), (bx - .004, -by), (-bx + .004, -by))], .0036)
prong = rounded_tube([[-bx, 1.043, zf + .002], [0, 1.043, zf + .004], [bx, 1.043, zf + .003]], .0022, closed=False)
out['belt_buckle'] = (rigid(merge([buckle, prong]), ('hips', .4), ('spine', .6)).normals(), 'gold')

# ------------------------------------------------------------------ capelet
CY = np.array([1.400, 1.372, 1.345, 1.31, 1.26, 1.18, 1.08, .930])
CX = PchipInterpolator(-CY, [.060, .106, .150, .176, .192, .206, .216, .226])
CZF = PchipInterpolator(-CY, [.064, .082, .104, .122, .142, .158, .166, .172])
CZB = PchipInterpolator(-CY, [.062, .080, .100, .112, .124, .136, .148, .162])
_cape_need = tn.v[arm_w(tn.w) < .3]
def capeR0(th, y):
    x = CX(-np.clip(y, CY[-1], CY[0])); c = np.cos(th); z = np.where(c > 0, CZF(-np.clip(y, CY[-1], CY[0])), CZB(-np.clip(y, CY[-1], CY[0])))
    n = 2.25; return 1 / ((np.abs(np.sin(th)) / x) ** n + (np.abs(c) / z) ** n) ** (1 / n)
_ty = np.linspace(.93, 1.42, 50); _tt = np.linspace(-np.pi, np.pi, 121)
_g = np.zeros((50, 121)); _r = np.hypot(_cape_need[:, 0], _cape_need[:, 2]); _a = np.arctan2(_cape_need[:, 0], _cape_need[:, 2])
for i_, y_ in enumerate(_ty):
    for j_, t_ in enumerate(_tt):
        d_ = np.abs((_a - t_ + np.pi) % (2 * np.pi) - np.pi); q_ = (np.abs(_cape_need[:, 1] - y_) < .02) & (d_ < .10)
        _g[i_, j_] = max(capeR0(np.array([t_]), np.array([y_]))[0], (_r[q_].max() + .013) if q_.any() and y_ < 1.375 else 0)
for i_ in range(48, -1, -1): _g[i_] = np.maximum(_g[i_], _g[i_ + 1] * .985)      # cloth hangs from its widest point
_g = gaussian_filter(_g, (1.5, 2.5), mode=('nearest', 'wrap'))
from scipy.interpolate import RegularGridInterpolator
_gi = RegularGridInterpolator((_ty, _tt), _g, bounds_error=False, fill_value=None)
def capeR(th, y): return _gi(np.stack([np.clip(y, .93, 1.42), (np.asarray(th) + np.pi) % (2 * np.pi) - np.pi], -1))
# The cloth hangs in broad panels parted by deep tucks. Each tuck: where it sits (0 front edge, 1 back), its width in metres, how far it turns, where it starts.
TUCKS = ((.215, .032, 1.80, .42), (.405, .036, 1.62, .30), (.600, .036, 1.45, .28), (.800, .036, 1.30, .34), (1.0, .034, 1.05, .45))
def cape_top(b): return 1.358 - .026 * np.cos(b) - .012 * np.exp(-(b / .35) ** 2)
def cape_edge(t): return .035 + .40 * smooth(-.04, .40, t) ** .8 + .03 * smooth(.6, 1, t)
def cape_hem(b): return np.interp(b, [.4, .75, 1.05, 1.45, 1.9, 2.5, np.pi], [1.082, 1.070, 1.030, .985, .965, .962, .945])
rows = 46; half = 210; P = []; U = []
for t in np.linspace(0, 1, rows):
    p_ = np.linspace(0, 1, 1400); arc_ = .62; th_ = np.zeros_like(p_); off_ = np.zeros_like(p_)
    for (pk, wd_, Th, st) in TUCKS:
        g_ = smooth(st, 1.0, t) ** .75; u_ = (p_ - pk) * arc_ / wd_; th_ += np.where(np.abs(u_) < 1, np.sin(np.pi * np.clip(u_, -1, 1)), 0) * Th * g_
    ds = arc_ / 1400; lat = np.cumsum(np.cos(th_)); lat = (lat - lat[0]) / (lat[-1] - lat[0]); rad_ = np.cumsum(np.sin(th_)) * ds
    e0 = cape_edge(t); b = e0 + (np.pi - e0) * lat; stand = .024 * smooth(.25, 1, t)      # panels stand off so the tucks clear her
    # gathers fan out from the clasp and let go over the shoulder
    ga = sum(w_ * np.exp(-((b - c_ - k_ * t) / (.05 + .10 * t)) ** 2) for w_, c_, k_ in ((.010, .20, .62), (-.004, .34, .85), (.009, .50, 1.35))) * smooth(.0, .10, t) * (1 - smooth(.35, .75, t))
    y = cape_top(b) + (cape_hem(b) - cape_top(b)) * t + .016 * np.clip(-rad_ / .03, 0, 1) * 0
    r_ = capeR(b, y) + .004 + .004 * smooth(.02, .10, t) + stand + rad_ + ga + .016 * np.exp(-((b - e0) / .10) ** 2) * smooth(.55, 1, t)
    w_ = 1 + 5 * np.abs(th_) / 2; cs_ = np.cumsum(w_); k_ = np.interp(np.linspace(cs_[0], cs_[-1], half), cs_, np.arange(1400))
    f_ = lambda q: np.interp(k_, np.arange(1400), q); L_ = polar(f_(b), f_(r_), f_(y)); u_ = peak(np.clip(-f_(rad_) / max(.004, -rad_.min()), 0, 1))
    R_ = L_[::-1][1:] * [-1, 1, 1]; P.append(np.concatenate([L_, R_])); U.append(np.stack([np.r_[u_, u_[::-1][1:]] * .92 * smooth(.3, .9, t), np.full(half * 2 - 1, t)], 1))
P = np.array(P); cape = grid(P); cape.uv = np.concatenate(U)
def cape_weights(m):
    m.w = np.zeros((len(m.v), NBN)); x, y = m.v[:, 0], m.v[:, 1]
    d = smooth(1.36, 1.22, y)
    for S, sg in (('L', 1), ('R', -1)): m.w[:, BI['cape' + S]] = smooth(.055, .17, sg * x) * d
    r = 1 - m.w.sum(1); c = smooth(1.36, 1.25, y); m.w[:, BI['chest']] = r * c; m.w[:, BI['upperChest']] = r * (1 - c); return m
# soft rolled collar: a collapsed hood, thin at the clasp and full at the nape
roll = []
def collar_r(b): return .0065 + .0125 * smooth(.02, 1.2, b)
for k in np.linspace(0, 2 * np.pi, 13)[:-1]:
    a = np.linspace(.055, 2 * np.pi - .055, 150); b = np.minimum(a, 2 * np.pi - a); rr_ = collar_r(b) * (1 + .08 * np.sin(b * 7.5 + k)); y0_ = cape_top(b)
    roll.append(polar(a, capeR(a, y0_) + .003 + rr_ * .35 + rr_ * np.cos(k), y0_ + .002 + rr_ * .5 + rr_ * np.sin(k) * 1.1))
roll.append(roll[0]); collar_m = grid(np.array(roll)[::-1]); collar_m.uv = np.zeros((len(collar_m.v), 2))
cape = merge([cape, collar_m]); out['capelet'] = (cape_weights(cape).normals(), 'capelet')
def crescent(center, R, thick, start, sweep, normal_z=1, n=26):
    a = start + np.linspace(0, sweep, n); u = np.linspace(-1, 1, n)
    # inner circle offset gives the tapering moon shape
    path = np.stack([np.cos(a) * R, np.sin(a) * R, np.zeros(n)], 1) + center
    return rounded_tube(path, thick * np.maximum(1 - np.abs(u) ** 2.2, .04), 8, closed=False)
CLASP = 1.322
zc = capeR(np.zeros(1), np.array([CLASP]))[0] + .024
out['clasp'] = (rigid(crescent(np.array([0, CLASP, zc]), .0180, .0074, .75, 4.75), ('upperChest', 1)).normals(), 'gold')

# ------------------------------------------------------------------ boots: chelsea boots, lofted ring by ring from sole to cuff
def boot(S, sg):
    ank = jp('foot.' + S); f = B[(np.sign(B[:, 0]) == sg) & (B[:, 1] < .10)]; fd = (jp('toe2-1.' + S) - ank) * [1, 0, 1]; fd /= np.linalg.norm(fd); sd = np.cross([0, 1, 0], fd) * sg      # forward, and out to her side
    al = (f - ank) @ fd; la = (f - ank) @ sd; z0, z1 = al.min() - .010, al.max() + .012; ball = (al > z0 + .55 * (z1 - z0)); mid = (la[ball].min() + la[ball].max()) / 2; hw = (la[ball].max() - la[ball].min()) / 2; mh = np.median(la[al < z0 + .3 * (z1 - z0)])
    lg = B[(np.sign(B[:, 0]) == sg) & (B[:, 1] > .05) & (B[:, 1] < .23)]; ly = np.linspace(.085, .175, 10); sl_ = [lg[np.argsort(np.abs(lg[:, 1] - y_))[:26]] for y_ in ly]; sx0, sx1 = (gaussian_filter1d(np.array([f_(((q - ank) @ sd)) for q in sl_]), 1.5, mode='nearest') for f_ in (np.min, np.max)); sz0, sz1 = (gaussian_filter1d(np.array([f_(((q - ank) @ fd)) for q in sl_]), 1.5, mode='nearest') for f_ in (np.min, np.max)); I_ = lambda y, q: float(np.interp(y, ly, q))
    N = 72; ph_ = np.linspace(0, 2 * np.pi, N, endpoint=False); u = (1 - np.cos(ph_)) / 2; side_ = np.sin(ph_)      # u: 0 heel, 1 toe; side_ > 0 is the outside
    def ring(y, back, front, k, grow=0.):
        """k: 0 = footprint, 1 = shaft."""
        o_ = side_ >= 0; foot = np.where(o_, np.interp(u, [0, .15, .40, .68, .86, 1], [.031, .0325, .0330, hw + .002, hw - .002, hw - .010]), np.interp(u, [0, .15, .40, .68, .86, 1], [.031, .0315, .0270, hw - .001, hw + .001, hw - .008]))
        yy_ = float(np.mean(y)); w_ = foot * (1 - k) + max((I_(yy_, sx1) - I_(yy_, sx0)) / 2 + .0125, .0385) * k; back = back * (1 - k) + (I_(yy_, sz0) - .012) * k; front = front * (1 - k) + (I_(yy_, sz1) + .0125) * k; q = np.abs(2 * u - 1); p_ = 2.6 - .5 * k; cap = np.maximum(1 - q ** p_, 0) ** (1 / 2.1)
        c_ = np.interp(u, [0, .35, .75, 1], [mh, mh * .7 + mid * .3, mid, mid - .006 * 0 - .010]) * (1 - k) + (I_(yy_, sx0) + I_(yy_, sx1)) / 2 * k
        x_ = c_ + (w_ + grow) * cap * np.sign(side_); z_ = back - grow + (front - back + 2 * grow) * u; return ank * [1, 0, 1] + np.outer(z_, fd) + np.outer(x_, sd) + [0, 1, 0] * np.reshape(y, (-1, 1)) * np.ones((N, 1))
    # profile of the instep: how far forward the leather reaches at each height
    Yp = [0, .010, .022, .034, .043, .050, .058, .068, .082, .100, .125, .150, .168]; F_ = [0, .000, -.005, -.018, -.034, -.052, -.074, -.096, -.116, -.130, -.1375, -.1385, -.1375]; Bk_ = [0, -.002, -.003, -.002, 0, .002, .004, .006, .008, .008, .005, .001, -.001]
    L_ = z1 - z0; sc = (L_ - .1115) / .1385; fr_ = PchipInterpolator(Yp, np.array(F_) * sc); bk_ = PchipInterpolator(Yp, Bk_); arc = np.linspace(0, 1, 400) * .168; ln = np.r_[0, np.cumsum(np.hypot(np.diff(arc), np.diff(fr_(arc))))]; ys = np.interp(np.linspace(0, ln[-1], 46), ln, arc)
    rows_ = [ring(-.0015, z0 + .008, z1 - .008, 0, -.004)] + [ring(y, z0 + bk_(y), z1 + fr_(y), smooth(.028, .100, y), -.0010 * (y < .004)) for y in ys]
    dip = lambda r, d: r - [0, 1, 0] * (d * np.exp(-((np.abs(side_) - 1) / .16) ** 2))[:, None]
    rows_[-1] = dip(rows_[-1], .010); rows_[-2] = dip(rows_[-2], .006); rows_[-3] = dip(rows_[-3], .003)
    top = rows_[-1]; c0 = top.mean(0); rows_ += [c0 + (top - c0) * [.955, 1, .955] + [0, .0012, 0], c0 + (top - c0) * [.90, 1, .90] - [0, .022, 0]]
    m = grid(np.array(rows_), closed=True); y_ = np.r_[0, ys, .169, .150]; m.uv = np.stack([np.tile(np.arange(N) / N, len(rows_)), np.repeat(y_, N)], 1)
    # sole: welt, midsole and a low stacked heel with its own breast
    sl = [ring(.0005, z0, z1, 0, -.006), ring(.0005, z0, z1, 0, .0030), ring(-.0030, z0, z1, 0, .0042), ring(-.0095, z0, z1, 0, .0036), ring(-.0100, z0, z1, 0, .0016)]
    heel = smooth(.375, .345, u)[:, None]; lift = np.array([0, 1, 0]) * (1 - heel)
    b1 = ring(-.024, z0 + .003, z1, 0, .0010) + lift * .0085; sl += [b1, (b1 - b1.mean(0)) * [.02, 1, .02] + b1.mean(0)]
    sole = grid(np.array(sl), closed=True); sole.uv = np.stack([np.tile(np.arange(N) / N, len(sl)), np.full(len(sole.v), 20.)], 1)
    # pull tab at the back
    tb = ank * [1, 0, 1] + fd * (I_(.160, sz0) - .0125) + sd * (I_(.160, sx0) + I_(.160, sx1)) / 2; P = []
    for k in np.linspace(0, np.pi, 9): P.append(np.array([tb + sd * w_ + fd * (-.0035 * np.sin(k) * 1.4 + .0015) + [0, .158 + .021 * np.sin(k / 2) ** 2 * 1.0 + (.004 if k > 2.9 else 0), 0] for w_ in (-.0075, -.0070, .0070, .0075)]))
    P2 = np.array([[tb + sd * w_ + fd * z_ + [0, y, 0] for w_ in (-.0075, .0075)] for y, z_ in ((.140, -.0025), (.158, -.0035), (.176, -.0040), (.181, -.0015), (.176, .0010), (.158, .0010))]); tab = grid(P2); tab.uv = np.full((len(tab.v), 2), 20.); tab2 = Mesh(tab.v.copy(), tab.t[:, ::-1].copy()); tab2.uv = tab.uv
    parts = []
    for q, col in ((m, [1, 1, 1]), (sole, [.66, .62, .66]), (tab, [.72, .70, .74])):
        q.normals()
        if q is not tab:
            cc = q.v.mean(0); d_ = q.v - cc; low = q.v[:, 1] < .05 if q is m else np.ones(len(q.v), bool)
            if ((d_ * q.n).sum(1) * low).sum() < 0: q.t = q.t[:, ::-1]; q.normals()
        else:
            if ((q.v - tb) * q.n * [1, 0, 1]).sum() < 0: q.t = q.t[:, ::-1]; q.normals()
        body_weights(q); q.w[:, BI['foot' + S]] += sum(q.w[:, i] for n, i in BI.items() if n.startswith('toe'))
        for n, i in BI.items():
            if n.startswith('toe'): q.w[:, i] = 0
        other = 'R' if S == 'L' else 'L'
        for n in ('thigh', 'shin', 'foot'): q.w[:, BI[n + S]] += q.w[:, BI[n + other]]; q.w[:, BI[n + other]] = 0
        lo_ = smooth(.060, .030, q.v[:, 1])[:, None]; tgt = np.zeros(NBN); tgt[BI['foot' + S]] = 1; q.w = q.w * (1 - lo_) + tgt * lo_
        tint(q, col); parts.append(q)
    return merge(parts)
for S, sg in (('L', 1), ('R', -1)): out['boot' + S] = (boot(S, sg), 'boot')

# ------------------------------------------------------------------ head
KY = [0, .004, .012, .026, .045, .066, .088, .108, .125]
fr = PchipInterpolator(KY, [.071, .0785, .0810, .0785, .0785, .0808, .0812, .0832, .0842])
bk = PchipInterpolator(KY, [.062, .046, .026, -.004, -.044, -.072, -.090, -.098, -.100])
wd = PchipInterpolator(KY, [.002, .0150, .0262, .0412, .0552, .0650, .0708, .0742, .0755])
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
    lips = lw * (G(.0395, .0034) * .0034 + G(.0290, .0038) * .0032 - G(.0345, .0016) * .0022 - G(.0212, .0042) * .0026) + np.exp(-(x / .012) ** 2) * G(.0085, .0075) * .0040
    eye = -np.exp(-((np.abs(x) - .032) / .016) ** 2 - ((Y - .090) / .011) ** 2) * .0030 - np.exp(-((np.abs(x) - .056) / .016) ** 2) * G(.0935, .013) * .0055 + np.exp(-(np.abs(x) / .045) ** 4) * G(.108, .007) * .0012
    cheek = np.exp(-((np.abs(x) - .046) / .021) ** 2) * G(.067, .015) * .0048 - np.exp(-((np.abs(x) - .034) / .016) ** 2) * G(.034, .014) * .0024
    return np.stack([x, Y, zz + np.where(front, nose + ala + lips + eye + cheek, 0)], -1)
O = np.array([0, CHIN, Z0])
Ys = np.concatenate([.012 * np.linspace(.03, 1, 8) ** 2, np.linspace(.012, .125, 84)[1:], .125 + (HEAD_H - .125) * np.sin(np.linspace(0, np.pi / 2, 22)[1:])])
aa = np.linspace(-np.pi, np.pi, 153)[:-1]; aa = aa - .62 * np.sin(aa)        # concentrate vertices on the face
rows_ = [head_pt(aa, np.full_like(aa, y)) for y in Ys]; hd = grid(np.array([np.tile(rows_[0].mean(0), (len(aa), 1))] + rows_), closed=True, flip=True)      # closed at the point of the chin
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
def push_out(p, extra):
    """Keep a falling lock outside the capelet, whichever way it lies."""
    p = p.copy(); y = p[:, 1]; a = np.arctan2(p[:, 0], p[:, 2]); r = np.hypot(p[:, 0], p[:, 2]); b = smooth(1.436, 1.405, y); t_ = np.clip((1.366 - y) / .42, 0, 1)
    ab_ = np.abs(a); ctop = cape_top(ab_); need = capeR(a, np.clip(y, .93, 1.40)) + .005 + .020 * smooth(.2, .9, t_) + (collar_r(ab_) * 1.35 + .002) * np.exp(-(np.maximum(np.abs(y - ctop - .006) - .016, 0) / .018) ** 2) + extra; k = 1 + b * np.maximum(need / np.maximum(r, 1e-4) - 1, 0); p[:, 0] *= k; p[:, 2] *= k; return p
def lock(p, W, thick=.34, shade=1., root=.5, belly=.42, taper=.60, n=44, nr=12, layer=1., up=None, sharp=1.12):
    """One lock of hair: `p` is its centre line in head space, dense or sparse. It widens from the root and ends in a flame-shaped tip."""
    p = np.array(p, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; s = np.linspace(0, 1, n) ** .94; p = (CubicSpline(L / L[-1], p)(s) if len(p) < 20 else np.stack([np.interp(s, L / L[-1], p[:, i]) for i in range(3)], 1)) + O
    rad = p - (O + [0, 0, -.012]); rad[:, 1] *= .15 + .75 * smooth(.12, .20, p[:, 1] - CHIN); rad /= np.linalg.norm(rad, axis=1, keepdims=True)
    tan = np.gradient(p, axis=0); tan /= np.linalg.norm(tan, axis=1, keepdims=True); side = np.cross(tan, rad); side /= np.linalg.norm(side, axis=1, keepdims=True); side = gaussian_filter1d(side, 1.6, axis=0, mode='nearest'); side /= np.linalg.norm(side, axis=1, keepdims=True); nrm = np.cross(side, tan)
    w = W * (root + (1 - root) * smooth(0, belly, s)) * np.maximum(1 - np.clip((s - taper) / (1 - taper), 0, 1) ** sharp, 0) + .00012
    a = np.linspace(-np.pi / 2, 1.5 * np.pi, nr, endpoint=False); ca, sa = np.cos(a), np.sin(a); prof = np.stack([ca, np.where(sa > 0, sa * thick, sa * thick * .45)], 1)
    P = p[:, None] + side[:, None] * (prof[:, 0][None] * w[:, None])[..., None] + nrm[:, None] * (prof[:, 1][None] * w[:, None])[..., None]
    m = grid(P, closed=True).normals()
    if ((m.v - np.repeat(p, nr, 0)) * m.n).sum() < 0: m.t = m.t[:, ::-1]; m.normals()
    vol = np.repeat(rad, nr, 0); face_ = np.maximum((m.n * vol).sum(1), 0)[:, None]; m.n = m.n * (1 - .50 * face_) + vol * .50 * face_; m.n /= np.linalg.norm(m.n, axis=1, keepdims=True)      # shade as one head of hair, not as separate cords
    c = np.full(len(m.v), shade) * np.where(np.tile(sa, n) < -.2, .80, 1); m.c = np.stack([c] * 3, 1)
    m.uv = np.stack([np.tile(ca, n) + 4 * len(LOCKS), np.repeat(s, nr)], 1); LOCKS.append(m); return m
def mir(c, sg): c = np.array(c, float); c[:, 0] *= sg; return c
PX_ = .006                                                       # the parting sits slightly to her left
WAVE = .128                                                      # metres from crest to crest, shared by the whole head so locks nest
def skull_r(a): q = head_pt(np.array([a]), np.array([.120]))[0]; return np.hypot(q[0], q[2])
def fall(a_top, a_ear, a_low, tip, off=.010, amp=.017, ph=0., z0=0., extra=0., curl=.0, split=0., flare=.0, start=.16, press=0.):
    """A long lock from the crown to its tip. Angles run round the head: 0 front, pi back; tip is its height above the chin."""
    sg = np.sign(np.sin(a_low)) if abs(np.sin(a_low)) > 1e-3 else 1.; r0 = skull_r(a_ear) + off; u = np.linspace(start, 1, 26) * np.pi / 2; up_ = []
    for u_ in u:
        f = u_ / (np.pi / 2); a_ = a_top + (a_ear - a_top) * smooth(.45, 1.15, f); r_ = (skull_r(a_) + off) * np.sin(u_); up_.append([np.sin(a_) * r_ + PX_ * (1 - f), .120 + (HEAD_H - .120 + off * 1.15 - press - .026 * (1 - smooth(0, .34, f - start))) * np.cos(u_), np.cos(a_) * r_ + z0 * (1 - f)])
    Y = np.linspace(.118, tip, 130); a_ = PchipInterpolator([-.60, -.20, -.02, .06, .13], [a_low, a_low, a_ear + (a_low - a_ear) * .35, a_ear, a_ear])(Y)
    r_ = r0 + flare * smooth(.02, -.22, Y) + .012 * smooth(.0, -.10, Y); p = np.concatenate([np.array(up_), np.stack([np.sin(a_) * r_, Y, np.cos(a_) * r_], 1)]) + O
    p = push_out(p, extra); p = gaussian_filter1d(p, 6, axis=0, mode='nearest'); d_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; p = np.stack([np.interp(np.linspace(0, d_[-1], 170), d_, p[:, i_]) for i_ in range(3)], 1); d_ = np.linspace(0, d_[-1], 170); y = p[:, 1] - CHIN
    env = smooth(.10, -.12, y); k_ = np.clip((d_ - d_[-1] * .80) / (d_[-1] * .20), 0, 1); an = np.arctan2(p[:, 0], p[:, 2]); tang = np.stack([np.cos(an), 0 * an, -np.sin(an)], 1); out_ = np.stack([np.sin(an), 0 * an, np.cos(an)], 1)
    phs = (.06 - y) / WAVE * 2 * np.pi + ph
    sway = np.sin(phs) * env * amp + split * smooth(.45, 1, d_ / d_[-1]) + curl * (1 - .75 * np.abs(np.sin(a_low))) * k_ ** 2; lift = (np.cos(phs) * .5 + .42) * env * amp * .9 + abs(curl) * (.4 + .35 * np.abs(np.sin(a_low))) * np.sin(k_ * 1.9) ** 2
    return gaussian_filter1d(p + tang * sway[:, None] + out_ * (lift * (1 + .35 * np.abs(np.sin(an))))[:, None] + [0, 1, 0] * (abs(curl) * .7 * k_ ** 2.6)[:, None], 2.0, axis=0, mode='nearest') - O
# under layer: a dark, full curtain that closes every gap
for i, a_ in enumerate(np.linspace(1.78, 2 * np.pi - 1.78, 11)):
    b_ = a_ if a_ <= np.pi else a_ - 2 * np.pi; q = (a_ - np.pi) / 1.36
    lock(fall(b_, b_, np.pi + q * 1.22 - (2 * np.pi if q > 0 else 0) if q else b_, -.300 - .025 * np.cos(q * 1.5) + .012 * (i % 3 - 1), .004, .014, .5 * q, extra=.0, curl=.012 * (1 if i % 2 else -1), start=.30), .036, .22, .66, taper=.55, nr=8, n=40)
# outer layer: nine broad locks, each parting into two or three tips
OUTER = [(1.36, 2.00, 1.66, -.262, .029, .92), (1.62, 2.10, 1.88, -.296, .031, 1.02), (1.92, 2.26, 2.10, -.315, .031, .95), (2.26, 2.48, 2.36, -.330, .033, 1.03), (2.66, 2.76, 2.70, -.345, .034, .96)]
for sg in (1, -1):
    for i, (a0, a1, a2, tip, w, sh_c) in enumerate(OUTER):
        j_ = lambda k: float(rng.normal(0, k)); ph = .9 * np.sin(a2 * 1.4) + (.5 if sg < 0 else 0) + i * .25; z0 = [.030, .012, -.004, -.018, -.030][i]; tp = tip + (.018 if sg < 0 else 0) + j_(.008); cu = [.030, .026, -.022, .024, -.020][i]
        base_ = dict(off=.013 + .003 * (i % 2), z0=z0, start=.10)
        lock(mir(fall(a0, a1, a2, tp, amp=.018, ph=ph, extra=.012 + .004 * (i % 2), curl=cu, **base_), sg), w, [.62, .54, .44, .38, .36][i], sh_c, root=.55, taper=.56, n=68)
        if i: lock(mir(fall(a0 + .03, a1 + .04, a2 + .05, tp + .050 + j_(.01), amp=.020, ph=ph + .35, extra=.020, curl=-cu * 1.2, split=.018 if i % 2 else -.018, **base_), sg), w * .56, [.70, .60, .46, .42, .42][i], sh_c * 1.06, root=.35, taper=.60, n=64)
        if i > 1: lock(mir(fall(a0 - .05, a1 - .03, a2 - .08, tp - .022 + j_(.01), amp=.021, ph=ph - .45, extra=.008, curl=cu * 1.3, split=-.022 if i % 2 else .020, **base_), sg), w * .40, [.75, .65, .5, .46, .46][i], sh_c * .92, root=.3, taper=.62, n=64)
lock(fall(np.pi, np.pi, np.pi - .02, -.352, .016, .018, .3, z0=-.036, extra=.018, curl=.024, start=.10), .031, .36, 1.0, root=.5, taper=.56, n=68)
lock(fall(np.pi - .06, np.pi - .06, np.pi - .10, -.300, .017, .020, .75, z0=-.036, extra=.026, curl=-.026, split=.016, start=.10), .016, .42, 1.07, root=.35, taper=.6, n=64)
for sg in (1, -1):
    # curtain bangs: rise off the parting, arch over the forehead and swing out past the cheekbones
    R_ = lambda x, y, z: [sg * PX_ + x, y, z]
    lock(mir([R_(.000, .211, .046), [.024, .2225, .076], [.050, .201, .0965], [.0715, .160, .0900], [.0850, .121, .0660], [.0950, .086, .0450], [.1060, .056, .0370], [.1210, .042, .0420]], sg), .0200, .34, 1.03, root=.42, belly=.45, taper=.52, n=40)
    lock(mir([R_(.000, .209, .052), [.020, .2170, .084], [.042, .190, .1040], [.0595, .150, .0990], [.0720, .113, .0800], [.0805, .084, .0610], [.0850, .062, .0530], [.0825, .046, .0550]], sg), .0125, .40, .95, root=.42, belly=.4, taper=.5, n=36)
    lock(mir([R_(.001, .206, .060), [.013, .2085, .0905], [.029, .183, .1070], [.0430, .149, .1075], [.0550, .121, .0990], [.0660, .102, .0850], [.0770, .090, .0730]], sg), .0088, .42, 1.06, root=.42, belly=.4, taper=.45, n=32)
    lock(mir([R_(.000, .213, .034), [.034, .2255, .058], [.068, .199, .0700], [.0890, .154, .0580], [.0975, .114, .0360], [.1060, .076, .0220], [.1200, .044, .0240], [.1370, .032, .0360]], sg), .0215, .34, .96, root=.42, belly=.45, taper=.52, n=40)
    lock(mir([R_(.000, .213, .030), [.038, .2280, .046], [.074, .200, .0520], [.0950, .156, .0360], [.1015, .118, .0060], [.1040, .078, -.0200], [.1130, .034, -.0260], [.1310, -.004, -.0140], [.1520, -.020, .0080]], sg), .0200, .36, 1.05, root=.42, belly=.45, taper=.56, n=42)
    # shorter pieces that break up the forehead
    lock(mir([R_(.001, .208, .062), [.010, .2060, .0910], [.021, .180, .1080], [.0320, .151, .1100], [.0440, .127, .1045], [.0560, .112, .0950]], sg), .0085, .42, 1.0, root=.42, belly=.42, taper=.45, n=32)
    # fine strands across the brow and in front of the ear
    lock(mir([R_(.002, .203, .066), [.008, .1990, .0930], [.017, .173, .1085], [.0250, .142, .1105], [.0330, .116, .1070], [.0430, .101, .1010]], sg), .0036, .6, 1.08, root=.6, belly=.3, taper=.4, n=28, nr=8)
    if sg < 0: lock(mir([R_(.002, .203, .066), [.004, .1960, .0950], [.007, .170, .1085], [.0120, .140, .1110], [.0190, .118, .1080]], sg), .0030, .6, 1.0, root=.6, belly=.3, taper=.4, n=26, nr=8)
    lock(mir([[.0700, .124, .0520], [.0790, .098, .0480], [.0800, .066, .0450], [.0750, .034, .0470], [.0755, .004, .0490], [.0840, -.018, .0540]], sg), .0046, .55, 1.04, root=.5, belly=.3, taper=.45, n=30, nr=8)
    # loose curls that break the outline
    for a0, a2, tip, ph, cu, w in ((1.55, 1.72, -.215, 0., .024, .0066), (2.75, 2.50, -.325, .4, -.022, .0060)):
        lock(mir(fall(a0, max(a0, 2.0), a2, tip + float(rng.normal(0, .008)), .020, .027, ph + .9 * (sg > 0) + .2, extra=.024 + .006 * (sg > 0), curl=cu * (1 if sg > 0 else .55), flare=.010, start=.10), sg), w, .6, 1.08, root=.35, belly=.4, taper=.45, n=84, nr=6)
# scalp shell keeps every angle covered
sh = grid(np.array([head_pt(aa, np.full_like(aa, y), .007) for y in np.r_[np.linspace(.03, .125, 24), .125 + (HEAD_H - .125) * np.sin(np.linspace(0, np.pi / 2, 18)[1:])]]), closed=True, flip=True)
lx, lY, lz = np.abs(sh.v[:, 0]), sh.v[:, 1], sh.v[:, 2]
line = np.interp(lx, [0, .03, .050, .064, .072, .09], [.174, .166, .150, .127, .112, .10])      # hairline across the forehead and temples
ear_ = np.where(lz < .03, np.interp(lz, [-.05, -.034, -.014, .012, .03], [.02, .050, .108, .110, .112]), line)
sh = sh.clip(lY - np.minimum(line, ear_) * (lz > -.05) - np.where(lz > -.05, 0, .03))
sh.v = sh.v + O; sh.normals(); tint(sh, [.50] * 3); sh.uv = np.stack([np.sin(np.arctan2(sh.v[:, 0], sh.v[:, 2]) * 9) * .5 - 4, np.full(len(sh.v), .1)], 1)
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
# Drawn face shadows, stored per vertex as signed distances so their edges stay crisp at any zoom.
# red: shadow of the bangs; green: how far round the light must swing (from the front, toward +x) before this point turns dark.
from skimage.draw import polygon as fill_
from scipy.ndimage import distance_transform_edt
RES = 1400; mk_ = np.zeros((RES, RES), bool); S_ = RES / .24
for m in LOCKS:
    v = m.v - O; keep = (v[m.t][:, :, 2].min(1) > .012) & (v[m.t][:, :, 1].max(1) > .02)
    for t in m.t[keep]:
        c_ = v[t]; rr, cc = fill_((c_[:, 1] + .02) * S_, (c_[:, 0] + .12) * S_, (RES, RES)); mk_[rr, cc] = True
cast = np.zeros_like(mk_)
for k in np.linspace(0, 1, 7): cast |= np.roll(mk_, (-int(.0085 * k * S_), int(.0030 * k * S_)), (0, 1))
sd = (distance_transform_edt(cast) - distance_transform_edt(~cast)) / S_; sd = gaussian_filter(sd, .0009 * S_)
fv = out['face'][0]; q = fv.v - O; iy, ix = np.clip((q[:, 1] + .02) * S_, 0, RES - 1).astype(int), np.clip((q[:, 0] + .12) * S_, 0, RES - 1).astype(int)
# One clean sweep from temple to chin, joined later by nose, inner eye socket and brow as a single shape, with a lit triangle left under the eye.
def apart(pts):
    """Signed distance (metres) from every face point to a polygon; negative inside."""
    pts = np.array(pts, float); xy = q[:, :2]; d = np.full(len(xy), 9.)
    for a_, b_ in zip(pts, np.roll(pts, -1, 0)): t = np.clip(((xy - a_) @ (b_ - a_)) / ((b_ - a_) @ (b_ - a_)), 0, 1); d = np.minimum(d, np.linalg.norm(xy - a_ - t[:, None] * (b_ - a_), axis=1))
    return np.where(measure.points_in_poly(xy, pts), -d, d)
u_ = np.clip(q[:, 0] / np.maximum(wd(np.clip(q[:, 1], .004, .125)), .010), -1, 1)
swing = PchipInterpolator([-1, -.86, -.70, -.40, 0, .45, .80, 1], [16, 34, 54, 74, 90, 116, 146, 172])(u_)
swing -= 5 * np.exp(-((q[:, 1] - .083) / .020) ** 2) * smooth(-.45, -.75, u_)                     # the socket hollows the edge a little at the eye
tri = apart([(-.0165, .0770), (-.0400, .0760), (-.0215, .0520)]); swing += 26 * smooth(.0030, -.0030, tri)
side = apart([(-.0035, .1010), (-.0290, .1060), (-.0125, .0940), (-.0125, .0790), (-.0125, .0600), (-.0140, .0545), (-.0040, .0490), (.0030, .0520), (-.0018, .0590), (-.0030, .0800)])
swing = np.minimum(swing, 67 + np.maximum(side, -.002) * 9000)
under = apart([(-.0085, .0545), (-.0060, .0490), (.0022, .0508), (-.0005, .0535)]); swing = np.minimum(swing, 40 + np.maximum(under, -.001) * 12000)
fv.c = np.stack([np.clip(.5 + sd[iy, ix] * 40, 0, 1), np.clip(swing / 180, 0, 1), np.zeros(len(q))], 1)

# ------------------------------------------------------------------ hat (local: origin at brim centre, slightly tipped back)
HAT_C = np.array([0, CHIN + .153, Z0 - .010]); HAT_AX, HAT_AZ = -.215, .150
def hat_turn():
    ax, az = HAT_AX, HAT_AZ; Rx = np.array([[1, 0, 0], [0, np.cos(ax), -np.sin(ax)], [0, np.sin(ax), np.cos(ax)]]); Rz = np.array([[np.cos(az), -np.sin(az), 0], [np.sin(az), np.cos(az), 0], [0, 0, 1]]); return Rz @ Rx
def tilt(m): m.v = m.v @ hat_turn().T + HAT_C; return rigid(m, ('hat', 1)).normals()
a = np.linspace(-np.pi, np.pi, 121)[:-1]
HRX, HRZ = .0985, .1095                                          # inside of the crown at the brim
def brim(sign):
    R = []
    for t in np.linspace(0, 1, 18):
        rx, rz = HRX + (.274 - HRX) * t, HRZ + (.268 - HRZ) * t
        # a soft wide brim: dips to the sides and back, lifts at the front, with one lazy wave
        y = .006 * (1 - t) ** 3 - .030 * t ** 1.7 + t ** 2 * (.018 * np.cos(2 * a) + .011 * np.sin(a * 2 + .7) + .007 * np.sin(3 * a + .6)) + sign * .0032 * (1 - t ** 8)
        R.append(np.stack([np.sin(a) * rx, y, np.cos(a) * rz], 1))
    return np.array(R)
top, bot = brim(1), brim(-1); br = grid(np.concatenate([top, bot[::-1]]), closed=True)
br.uv = np.stack([np.zeros(len(br.v)), np.repeat(np.r_[np.linspace(0, 1, 18), 2 + np.linspace(1, 0, 18)], 120)], 1)      # uv.y: 0..1 across the top, 2..3 underneath
# The crown leans, folds over at the top and ends in a crooked tail. `hd_` is how far it has gone toward the crook.
hu = np.linspace(0, 1, 12)
hd_ = PchipInterpolator(hu, [0, 0, .000, .002, .007, .022, .055, .092, .121, .137, .155, .178]); hy_ = PchipInterpolator(hu, [0, .046, .094, .140, .182, .214, .226, .213, .185, .154, .124, .092]); hr_ = PchipInterpolator(hu, [1, .900, .790, .665, .535, .415, .312, .225, .158, .118, .076, .010])
CROOK = np.array([-.93, -.37]); uu = np.linspace(0, 1, 64); cen = np.stack([hd_(uu) * CROOK[0], hy_(uu), hd_(uu) * CROOK[1] - .006 * smooth(.1, .5, uu)], 1); rr = hr_(uu)
tn3 = np.gradient(cen, axis=0); tn3 /= np.linalg.norm(tn3, axis=1, keepdims=True); HF = np.array([CROOK[0], 0, CROOK[1]])
def cone(off=0, lo=0, hi=64):
    R = []
    for i in range(lo, hi):
        g = np.cross(tn3[i], np.array([1., 0, 0])); g /= np.linalg.norm(g); s_ = np.cross(g, tn3[i]); blend_ = smooth(0, .3, uu[i]); e_x = HRX + (.103 - HRX) * blend_; e_z = HRZ + (.103 - HRZ) * blend_
        d3 = np.sin(a)[:, None] * s_ * e_x + np.cos(a)[:, None] * -g * -1 * e_z; d3 = np.sin(a)[:, None] * s_ * e_x - np.cos(a)[:, None] * np.cross(s_, tn3[i]) * -1 * e_z
        inw = (d3 @ HF) / .103                                   # 1 on the inside of the bend
        dent = 1 - .20 * np.exp(-((uu[i] - .47) / .035) ** 2) * smooth(.1, .9, inw) + .05 * np.exp(-((uu[i] - .40) / .03) ** 2) * smooth(.1, .9, inw) - .10 * np.exp(-((uu[i] - .70) / .03) ** 2) * smooth(.0, .9, -inw) + .035 * np.sin(a * 3 + 1.0) * smooth(.20, .45, uu[i])
        R.append(cen[i] + d3 * (rr[i] * dent)[:, None] + off * d3 / np.linalg.norm(d3, axis=1, keepdims=True))
    return np.array(R)
co = grid(cone(), closed=True); co.uv = np.zeros((len(co.v), 2)); co.uv[:, 1] = 4 + np.repeat(uu, 120)
def outward(m, c):
    m.normals()
    if ((m.v - c) * m.n).sum() < 0: m.t = m.t[:, ::-1]
    return m
out['hat_cloth'] = (tilt(merge([outward(br, [0, 0, 0]), outward(co, [0, .08, 0])])), 'cloth')
hb = [cone(o_, i_, i_ + 1) for o_, i_ in ((-.001, 1), (.0035, 1), (.0045, 2), (.0045, 4), (.0045, 6), (.0045, 8), (.0035, 9), (-.001, 9))]
out['hat_band'] = (tilt(outward(grid(np.concatenate(hb), closed=True), [0, .03, 0])), 'ribbon')
print('hat turn', hat_turn().round(5).tolist(), 'centre', HAT_C.round(4).tolist())

# ------------------------------------------------------------------ Familiar Spirit features (hidden until active)
TN = 72; tu = np.linspace(0, 1, TN); cs = CubicSpline(np.arange(7), TAIL); tp = cs(tu * 6); tr = .0215 * smooth(-.25, .12, tu) * (1 - .16 * tu + .13 * np.exp(-((tu - .80) / .13) ** 2)) * np.sqrt(np.clip(1 - np.clip((tu - .86) / .1405, 0, 1) ** 2.2, .0005, 1))      # a little fuller before the tip
tail = rounded_tube(tp, tr, 12, closed=False).normals()
if ((tail.v - np.repeat(tp, 12, 0)) * tail.n).sum() < 0: tail.t = tail.t[:, ::-1]; tail.normals()
tail.w = np.zeros((len(tail.v), NBN)); k_ = np.repeat(tu * 6, 12) - .5
for i_ in range(6): d_ = np.abs(np.clip(k_, 0, 5) - i_); tail.w[:, BI['tail%d' % (i_ + 1)]] = np.where(d_ < .5, .75 - d_ ** 2, np.where(d_ < 1.5, .5 * (1.5 - d_) ** 2, 0))      # each joint shares its bend with both neighbors
tint(tail, [1, 1, 1]); tail.w /= tail.w.sum(1, keepdims=True); tk_ = np.repeat(tu, 12); tail.c = tail.c * (1 + np.array([1.35, 1.05, .28]) * smooth(.845, .872, tk_ + .010 * np.tile([1, -1], len(tk_) // 2))[:, None]); out['cat_tail'] = (tail, 'fur')
ce = []; ci = []
for S, sg in (('L', 1), ('R', -1)):
    # A cupped leaf: narrow where it leaves her head, widest a third of the way up, the tip bent slightly in and back.
    def at(t_, u, deep, turn_=.34):
        w_ = .0505 * (.46 + .54 * smooth(-.12, .34, t_)) * max(0, 1 - max(0, (t_ - .26) / .74) ** 1.55) ** .92 + .0005
        x_ = u * w_ * (1 + .10 * (u > 0)); z_ = -np.sqrt(np.maximum(0, 1 - u * u)) * w_ * deep
        x_, z_ = x_ * np.cos(turn_) + z_ * np.sin(turn_), z_ * np.cos(turn_) - x_ * np.sin(turn_) * .8      # opens forward and a little to the side
        return np.stack([sg * (.080 + x_ + .034 * t_ + .008 * np.sin(np.pi * max(0, t_)) - .012 * max(0, t_) ** 2.4), CHIN + .150 + .126 * t_ + 0 * u, Z0 + .010 + z_ - .014 * max(0, t_) ** 2], 1)
    fa = np.linspace(0, np.pi, 19)[:-1]; rows_ = np.linspace(-.14, 1, 30)
    m_ = grid(np.array([np.concatenate([at(t_, np.cos(fa), .62), at(t_, -np.cos(fa), .40)]) for t_ in rows_]), closed=True).normals()
    mid_ = np.array([at(t_, np.zeros(1), .51)[0] for t_ in rows_]).repeat(36, 0)
    if ((m_.v - mid_) * m_.n).sum() < 0: m_.t = m_.t[:, ::-1]; m_.normals()
    ce.append(tint(rigid(m_, ('catEar' + S, 1)), [1, 1, 1]))
    f_ = lambda t_: .80 * max(0, 1 - max(0, (t_ - .45) / .42) ** 2.2)      # the lining stops short of the edge and the tip
    q_ = grid(np.array([at(t_, np.linspace(-1, 1, 15) * f_(t_), .40) + [0, 0, .0016] for t_ in np.linspace(-.10, .868, 26)])).normals()
    if q_.n[:, 2].sum() < 0: q_.t = q_.t[:, ::-1]; q_.normals()
    ci.append(rigid(q_, ('catEar' + S, 1)))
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
