"""Bakes the paddler from MakeHuman (CC0): src/body-data.ts (mesh) and public/body/*.webp (textures).

pip install numpy scipy pyfqmr pillow trimesh embreex; then: python3 tools/bake-body.py <dir>
<dir> holds, from https://github.com/makehumancommunity/makehuman (makehuman/data/{3dobjs,rigs,targets}):
  base.obj, default.mhskel, default_weights.mhw and targets/*.target;
from the asset pack "MakeHuman system assets" (CC0) of makehumancommunity.org:
  skin.png (young_caucasian_male), hair/{short01,short02}, brows/{eyebrow009,eyebrow012};
The folds of the suit are tools/suit-folds.png: a height map, white = 8 mm, in the texture layout of base.obj (docs/body.md).

Three builds share one mesh and one set of textures. Only the left half (x >= 0) is stored; src/body.ts mirrors it.
"""
import base64, glob, json, os, re, sys
import numpy as np
import pyfqmr, trimesh
from PIL import Image
from scipy import ndimage
from scipy.optimize import minimize
from scipy.spatial import cKDTree

SRC = sys.argv[1]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
HEIGHT = 1.78
rng = np.random.default_rng(3)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

# ---------------------------------------------------------------- the three builds
# Muscle, weight and tape-measure controls (negative: less), fitted to men of 1.75-1.81 m in ANSUR II. docs/body.md
MEASURES = ['shoulder-dist', 'upperarm-length', 'lowerarm-length', 'bust-circ', 'waist-circ', 'hips-circ', 'neck-circ', 'upperarm-circ', 'wrist-circ', 'thigh-circ', 'calf-circ', 'ankle-circ', 'knee-circ']
BUILDS = {
    'athletic': (0.68, 0.45, [-0.61, 0.54, 0.04, 0.33, 0.21, 0.23, -0.22, 0.36, 0.46, 0.03, 0.12, 0.13, 0.30], {'l-lowerarm-muscle-incr': 0.8, 'buttocks-volume-incr': 0.4}),
    'slim': (0.45, 0.32, [-0.86, 0.54, 0.04, -0.17, 0.06, 0.04, -0.60, 0.06, 0.31, -0.47, -0.23, -0.19, 0.12], {'l-lowerarm-muscle-incr': 0.5, 'buttocks-volume-incr': 0.3}),
    'stocky': (0.50, 0.78, [-0.51, 0.54, 0.04, 0.45, 1.00, 0.35, 0.05, 0.34, 0.25, 0.42, 0.09, 0.15, 0.45], {'l-lowerarm-fat-incr': 0.5, 'l-lowerarm-muscle-incr': 0.4, 'stomach-pregnant-incr': 0.16}),
}

V0, VT, groups, g = [], [], {}, None
for line in open(f'{SRC}/base.obj'):
    if line.startswith('v '):
        V0.append([float(a) for a in line.split()[1:4]])
    elif line.startswith('vt '):
        VT.append([float(a) for a in line.split()[1:3]])
    elif line.startswith('g '):
        g = line.split()[1]
    elif line.startswith('f '):
        groups.setdefault(g, []).append([tuple(int(b) - 1 for b in a.split('/')[:2]) for a in line.split()[1:]])
V0, VT = np.array(V0), np.array(VT)


def triangles(quads):
    return np.array([[q[0], q[i], q[i + 1]] for q in quads for i in range(1, len(q) - 1) if len({q[0][0], q[i][0], q[i + 1][0]}) == 3])


body, eye = triangles(groups['body']), triangles(groups['helper-l-eye'])


def morph(V, name, k):
    if k:
        for line in open(f'{SRC}/targets/{name}.target'):
            if line[0] != '#' and line.strip():
                i, x, y, z = line.split()
                V[int(i)] += k * np.array([float(x), float(y), float(z)])


def build(muscle, weight, measures, extra):
    V = V0.copy()
    morph(V, 'caucasian-male-young', 1)
    share = lambda v, n: {f'min{n}': max(0, 1 - 2 * v), f'average{n}': 1 - abs(2 * v - 1), f'max{n}': max(0, 2 * v - 1)}
    for m, a in share(muscle, 'muscle').items():
        for w, b in share(weight, 'weight').items():
            morph(V, f'universal-male-young-{m}-{w}', a * b)
    for n, k in zip(MEASURES, measures):
        morph(V, f'measure-{n}-' + ('incr' if k > 0 else 'decr'), abs(k))
    for n, k in extra.items():
        morph(V, n, k)
    y = V[np.unique(body[:, :, 0])][:, 1]
    return (V - [0, y.min(), 0]) * HEIGHT / (y.max() - y.min())


skel = json.load(open(f'{SRC}/default.mhskel'))
bones, J = skel['bones'], skel['joints']
raw = {n: dict((int(i), w) for i, w in ws) for n, ws in json.load(open(f'{SRC}/default_weights.mhw'))['weights'].items()}


def rot(axis, a):
    x, y, z = axis / np.linalg.norm(axis)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


# ---------------------------------------------------------------- the hands
# The left hand closes on the paddle in two ways: around the shaft, and over the handle with the thumb under it.
# Every finger bends until each of its three parts touches. What it holds, as in src/paddle.ts (metres):
SHAFT_R = 0.0148
HANDLE = np.array([[-0.0150, 0.0005, 0.0005], [-0.0145, 0.028, 0.0045], [-0.0115, 0.042, 0.0095], [-0.006, 0.0495, 0.0132], [0, 0.052, 0.0145], [0.005, 0.0505, 0.0145], [0.010, 0.045, 0.014], [0.016, 0.036, 0.0135], [0.023, 0.027, 0.0135], [0.032, 0.0195, 0.014], [0.044, 0.0155, 0.0148], [0.2, 0.0148, 0.0148]])


def handle_distance():
    """Distance to the handle in its own frame: x along the bar, y down the shaft, z ahead."""
    a = np.linspace(0, 2 * np.pi, 161)[:-1]
    q = lambda c: np.sign(c) * np.abs(c) ** 0.8
    fine = np.concatenate([np.linspace(u, v, 13)[:-1] for u, v in zip(HANDLE[:-1], HANDLE[1:])] + [HANDLE[-1:]])
    pts = np.array([[hx * q(np.cos(b)), y, hz * q(np.sin(b))] for y, hx, hz in fine for b in a])
    r = len(fine)
    lo, h, size = np.array([-0.08, -0.05, -0.06]), 0.003, (54, 50, 41)
    g = np.stack(np.meshgrid(*[np.arange(k) for k in size], indexing='ij'), -1).reshape(-1, 3) * h + lo
    near = cKDTree(pts).query(g)[0]
    t = np.interp(g[:, 1], fine[:, 0], np.arange(r))
    hx, hz = [np.interp(g[:, 1], fine[:, 0], fine[:, k]) for k in (1, 2)]
    inside = (np.abs(g[:, 0]) / hx) ** 2.5 + (np.abs(g[:, 2]) / hz) ** 2.5 < 1
    inside &= g[:, 1] > HANDLE[0, 0]
    grid = np.where(inside, -near, near).reshape(size)
    return lambda p: ndimage.map_coordinates(grid, ((p - lo) / h).T, order=1, mode='nearest')


DISTANCE = {'shaft': lambda p: np.hypot(p[:, 1], p[:, 2]) - SHAFT_R, 'handle': handle_distance()}


def hold(V, what):
    """Closes the left hand of V on the shaft or the handle. Also returns the joints."""
    head = {n: V[J[b['head']]].mean(0) for n, b in bones.items()}
    tail = {n: V[J[b['tail']]].mean(0) for n, b in bones.items()}
    across = unit(head['finger5-1.L'] - head['finger2-1.L'])
    along = unit(head['finger3-1.L'] - head['wrist.L'])
    along = unit(along - (along @ across) * across)
    palm = unit(np.cross(across, along))
    if (tail['finger3-3.L'] - head['finger3-1.L']) @ palm < 0:
        palm = -palm
    parts = {f: [f'finger{f}-{s}.L' for s in (1, 2, 3)] for f in range(1, 6)}
    W3 = {n: np.zeros(len(V)) for f in parts.values() for n in f}
    for n in W3:
        for i, w in raw[n].items():
            W3[n][i] = w
    total = sum(W3.values())
    fingers = {f: np.flatnonzero(sum(W3[n] for n in parts[f]) > 0.02) for f in parts}
    of = {n: W3[n] > 0.6 for n in W3}
    flat = np.array(sorted(i for n, ws in raw.items() if n.startswith(('wrist', 'metacarpal')) and n.endswith('.L') for i, w in ws.items() if w > 0.4 and total[i] < 0.5))
    # The shaft lies across the roots of the fingers, a little towards the heel of the hand on the side of the little one.
    knuckle = sum(head[f'finger{f}-1.L'] for f in (2, 3, 4, 5)) / 4
    tilt = 0.16 if what == 'shaft' else 0.0
    bar = unit(across - np.tan(tilt) * along)
    ahead = unit(np.cross(palm, bar))
    ahead = ahead if ahead @ along > 0 else -ahead
    frame = np.array([bar, palm, ahead])
    dist = lambda P, o: DISTANCE[what]((P - o) @ frame.T)
    # The palm rests on it.
    near = V[flat][np.abs((V[flat] - knuckle) @ ahead) < 0.045]
    spot = lambda depth: knuckle + depth * palm + (-0.006 if what == 'shaft' else -0.002) * ahead
    a, b = 0.0, 0.08
    for _ in range(30):
        m = (a + b) / 2
        a, b = (a, m) if dist(near, spot(m)).min() > -0.0015 else (m, b)
    o = spot(b)

    def bend(f, x):
        """Where the vertices of a finger go: x[0] sideways, then the three joints."""
        idx, R, t, out = fingers[f], np.eye(3), np.zeros(3), 0
        for s, n in enumerate(parts[f]):
            d = unit(tail[n] - head[n])
            if f > 1:
                Rj = rot(np.cross(d, palm), x[s + 1])
                if s == 0:
                    Rj = Rj @ rot(palm, x[0])
            elif s == 0:
                Rj = rot(along, x[0]) @ rot(palm, x[1])
            else:
                # The thumb bends in its own plane, which turns with its root.
                Rj = rot(unit(np.cross(d, unit(0.8 * across + 0.6 * palm))), x[s + 1])
            t = R @ (head[n] - Rj @ head[n]) + t
            R = R @ Rj
            out = out + W3[n][idx, None] * (V[idx] @ R.T + t - V[idx])
            end = R @ tail[n] + t
        return out, end

    P = V.copy()

    def solve(f, cost, starts):
        best = min((minimize(cost, x, method='Nelder-Mead', options={'maxiter': 500, 'xatol': 1e-3, 'fatol': 1e-9}) for x in starts), key=lambda r: r.fun)
        P[fingers[f]] += bend(f, best.x)[0]
        return best

    said = []
    for f in (2, 3, 4, 5):
        seg = [of[n][fingers[f]] for n in parts[f]]
        d0 = unit(tail[parts[f][0]] - head[parts[f][0]])
        side = np.arcsin(np.clip(d0 @ bar, -1, 1))

        def cost(x, f=f, seg=seg, idx=fingers[f]):
            Q, end = bend(f, x)
            Q = Q + P[idx]
            d = dist(Q, o)
            c = sum((min(0.02, d[k].min()) + 0.0012) ** 2 for k in seg) * (1e4 if what == 'shaft' else 1500) + 2e5 * (np.minimum(0, d + 0.002) ** 2).sum() / len(d)
            wide = (end - head[parts[f][0]]) @ bar
            lim = np.array([[-0.4, 0.4], [0.0, 1.5], [0.1, 1.9], [0.05, 1.25]])
            out = np.maximum(0, lim[:, 0] - x) + np.maximum(0, x - lim[:, 1])
            return c + 40 * wide * wide * 5 + 10 * (out ** 2).sum() + (0.01 * (x[2] - 1.7 * x[3]) ** 2 + 0.02 * (x[1] - 1.1) ** 2 if what == 'shaft' else 0.6 * ((x[1] - 0.6) ** 2 + (x[2] - 0.8) ** 2 + (x[3] - 0.4) ** 2) + 0.6 * (x[0] - (-0.22, 0.03, 0.0, 0.12)[f - 2]) ** 2)

        r = solve(f, cost, [np.array([k * side, a, b, c]) for k in (-1, 1) for a, b, c in ((0.6, 0.9, 0.5), (1.1, 1.2, 0.7))])
        said.append(r.x.round(2))
    held = np.concatenate([fingers[f] for f in (2, 3, 4, 5)])
    held = held[of[parts[2][1]][held] | of[parts[2][2]][held] | of[parts[3][1]][held] | of[parts[3][2]][held] | of[parts[2][0]][held]]
    n_ = normals(P, body[:, :, 0], np.arange(len(V)))
    tree = cKDTree(P[held])
    seg = [of[n][fingers[1]] for n in parts[1]]
    index = (P[of[parts[2][1]]].mean(0) - o) @ bar
    goal = o + (palm * (SHAFT_R + 0.018) + bar * (index + 0.004) + ahead * 0.002 if what == 'shaft' else palm * 0.024 + bar * (index + 0.012) - ahead * 0.010)

    def cost(x):
        Q, end = bend(1, x)
        Q = Q + P[fingers[1]]
        k = tree.query(Q)[1]
        other = ((Q - P[held[k]]) * n_[held[k]]).sum(1)
        far = np.linalg.norm(Q - P[held[k]], axis=1)
        d = np.minimum(dist(Q, o), np.where(far < 0.02, other, 0.02))
        c = sum((min(0.02, d[s].min()) + 0.0008) ** 2 for s in seg[2:]) * 1e4 + 2e5 * (np.minimum(0, d + 0.0015) ** 2).sum() / len(d)
        lim = np.array([[-1.1, 1.1], [-0.9, 0.9], [-0.1, 1.0], [-0.1, 1.2]])
        out = np.maximum(0, lim[:, 0] - x) + np.maximum(0, x - lim[:, 1])
        return c + 1500 * ((end - goal) ** 2).sum() + 10 * (out ** 2).sum() + 0.01 * (x ** 2).sum()

    r = solve(1, cost, [np.array([a, b, 0.4, 0.5]) for a in (-0.7, 0, 0.7) for b in (-0.5, 0, 0.5)])
    said.append(r.x.round(2))
    touch = [round(1000 * float(dist(P[of[n]], o).min()), 1) for f in parts for n in parts[f]]
    print(what, 'bends', [list(map(float, x)) for x in said], 'gaps mm', touch)
    joints = {
        'pelvis': [0, *head['upperleg01.L'][1:]], 'spine': head['spine04'], 'chest': head['spine02'], 'neck': head['neck01'], 'head': head['head'],
        'clav': head['clavicle.L'], 'shoulder': head['upperarm01.L'], 'elbow': head['lowerarm01.L'], 'wrist': head['wrist.L'], 'grip': o,
        'hip': head['upperleg01.L'], 'knee': head['lowerleg01.L'], 'ankle': head['foot.L'], 'gripAxis': bar,
    }
    return P, joints, {'top': o, 'topAxis': bar, 'topPalm': palm}


def normals(P, T, key):
    """Smooth normals, across the edges of the pieces too: vertices with the same key are one."""
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    out = np.zeros((key.max() + 1, 3))
    for k in range(3):
        np.add.at(out, key[T[:, k]], n)
    # The other half mirrors this one.
    out[np.unique(key[np.abs(P[:, 0]) < 1e-4])] *= [0, 1, 1]
    return unit(out)[key]


SHAPES, JOINTS = [], []
TOPS = []
for b in BUILDS.values():
    open_hand = build(*b)
    P, js, _ = hold(open_hand, 'shaft')
    top, _, more = hold(open_hand, 'handle')
    SHAPES.append(P)
    TOPS.append(top)
    JOINTS.append({**js, **more})
V = SHAPES[0]

# ---------------------------------------------------------------- weights
# Output bones and the MakeHuman bones that feed them; the rest follow their parent.
BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'clav', 'armUp', 'arm', 'elbow', 'fore', 'foreTwist', 'hand', 'legUp', 'leg', 'knee', 'shin', 'foot']
MAP = {
    'root': 'pelvis', 'spine05': 'pelvis', 'spine04': 'spine', 'spine03': 'spine', 'spine02': 'chest',
    'neck01': 'neck', 'head': 'head', 'clavicle.L': 'clav', 'upperarm01.L': 'armUp', 'upperarm02.L': 'arm',
    'lowerarm01.L': 'fore', 'lowerarm02.L': 'foreTwist', 'wrist.L': 'hand',
    'upperleg01.L': 'legUp', 'upperleg02.L': 'leg', 'lowerleg01.L': 'shin', 'foot.L': 'foot',
}


def target(n):
    while n not in MAP:
        n = bones[n]['parent']
        if n is None:
            return 'pelvis'
    return MAP[n]


W = np.zeros((len(V), len(BONES)))
for n, ws in raw.items():
    if n.endswith('.R') and target(n[:-2] + '.L') not in ('pelvis', 'spine', 'chest', 'neck', 'head'):
        continue
    for i, w in ws.items():
        W[i, BONES.index(target(n))] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
# Skin that hangs between two bones loses its girth when they bend; a bone at half the angle in between keeps it.
for mid, up, low in (('elbow', ('armUp', 'arm'), ('fore', 'foreTwist')), ('knee', ('legUp', 'leg'), ('shin',))):
    a, b = [np.array([BONES.index(n) for n in s]) for s in (up, low)]
    A, B = W[:, a].sum(1), W[:, b].sum(1)
    t = np.minimum(A, B)
    W[:, a] *= ((A - t) / np.maximum(A, 1e-9))[:, None]
    W[:, b] *= ((B - t) / np.maximum(B, 1e-9))[:, None]
    W[:, BONES.index(mid)] = 2 * t

# What lies on the centre line belongs to neither side.
centre = np.abs(V[:, 0]) < 1e-3
SIDE = BONES.index('clav')
W[centre, 0] += W[centre][:, [BONES.index(b) for b in BONES if b.startswith('leg')]].sum(1)
W[centre, 2] += W[centre, SIDE]
W[centre, SIDE:] = 0
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

# ---------------------------------------------------------------- pieces of the skin and the suit
left = body[(V[body[:, :, 0]][:, :, 0] > -1e-4).all(1)]
parent = np.arange(len(VT))


def find(a):
    while parent[a] != a:
        parent[a] = parent[parent[a]]
        a = parent[a]
    return a


for t in left[:, :, 1]:
    parent[find(t[0])] = find(t[1])
    parent[find(t[1])] = find(t[2])
isle = np.array([find(t[0]) for t in left[:, :, 1]])
which = lambda x, y, z: isle[np.argmin(np.linalg.norm(V[left[:, :, 0]].mean(1) - [x, y, z], axis=1))]
trunk, face, hand, foot = (left[isle == which(*p)] for p in ((0.1, 1.2, 0.1), (0.03, 1.72, 0.13), JOINTS[0]['grip'], (0.2, 0.02, 0.15)))
collar = lambda P: P[..., 1] - (1.526 - 0.34 * (P[..., 2] - 0.01))
over = collar(V[trunk[:, :, 0]])
suit = trunk[(over < 0).any(1)]
neck = trunk[(over > -0.03).any(1)]


class Piece:
    """A patch of the source mesh with one stretch of the texture, vertices numbered by texture corner."""

    def __init__(self, T, below=None):
        self.ids, self.T = np.unique(T[:, :, 1], return_inverse=True)
        self.T = self.T.reshape(-1, 3)
        self.v = np.zeros(len(self.ids), int)
        self.v[self.T.ravel()] = T[:, :, 0].ravel()
        self.cuts = []
        if below:
            # Cut along a line of the first build, not from vertex to vertex.
            d = below(V[self.v])
            made, T = {}, []
            for t in self.T:
                ring = []
                for a, b in zip(t, np.roll(t, -1)):
                    if d[a] <= 0:
                        ring.append(a)
                    if (d[a] <= 0) != (d[b] <= 0):
                        a, b = min(a, b), max(a, b)
                        if (a, b) not in made:
                            made[a, b] = len(self.v) + len(self.cuts)
                            self.cuts.append((a, b, d[a] / (d[a] - d[b])))
                        ring.append(made[a, b])
                T += [(ring[0], ring[k], ring[k + 1]) for k in range(1, len(ring) - 1)]
            self.T = np.array(T)
        self.uv = self.cut(VT[self.ids])
        self.P = [self.of(S) for S in SHAPES]
        self.tops = [self.of(S) for S in TOPS]
        self.W = self.of(W)

    def cut(self, a):
        return np.concatenate([a, [a[i] + t * (a[j] - a[i]) for i, j, t in self.cuts]]) if self.cuts else a.copy()

    def of(self, a):
        """What the body has at each vertex of this piece."""
        return self.cut(a[self.v])

    def __len__(self):
        return len(self.uv)


def simplify(p, count, focus=None):
    """Fewer triangles; the edges of the patch stay as they are, so that neighbours keep fitting."""
    k = np.ones(len(p)) if focus is None else focus(p.P[0])
    c = p.P[0].mean(0)
    warp = c + (p.P[0] - c) * k[:, None]
    flat = np.abs(p.P[0][:, 0]) < 1e-3
    warp[flat, 0] = 0
    s = pyfqmr.Simplify()
    s.setMesh(warp, p.T)
    s.simplify_mesh(target_count=count, aggressiveness=3, preserve_border=True, verbose=False)
    Q, T, _ = s.getMesh()
    # Back to real space: the closest point on the source surface says what the vertex is made of.
    tri = warp[p.T]
    near = cKDTree(tri.mean(1)).query(Q, k=min(24, len(tri)))[1]
    B, F = np.zeros((len(Q), 3)), np.zeros(len(Q), int)
    options = []
    for i, q in enumerate(Q):
        best = 1e9
        fits = []
        for f in near[i]:
            a, b, d = tri[f]
            m = np.array([b - a, d - a]).T
            uv = np.clip(np.linalg.lstsq(m, q - a, rcond=None)[0], 0, 1)
            uv = uv / max(1, uv.sum())
            e = np.linalg.norm(a + m @ uv - q)
            fits.append((e, [1 - uv.sum(), *uv], f))
            best = min(best, e)
        options.append([(b, f) for e, b, f in fits if e < best + 1e-6])
        B[i], F[i] = options[-1][0]
    # Along a seam two patches of texture meet in one place: the side the neighbours are on is the right one.
    at = lambda i, o: (p.uv[p.T[o[1]]] * np.array(o[0])[:, None]).sum(0)
    spread = np.array([max(np.linalg.norm(at(i, o) - at(i, opt[0])) for o in opt) for i, opt in enumerate(options)])
    sure = spread < 1e-3
    UV = np.array([at(i, opt[0]) for i, opt in enumerate(options)])
    by = [set() for _ in Q]
    for t in T:
        for a in t:
            by[a].update(t)
    while not sure.all():
        ready = [i for i in np.flatnonzero(~sure) if any(sure[k] for k in by[i])]
        assert ready, 'a patch of nothing but seams'
        for i in ready:
            want = np.mean([UV[k] for k in by[i] if sure[k]], axis=0)
            B[i], F[i] = min(options[i], key=lambda o: np.linalg.norm(at(i, o) - want))
            UV[i] = at(i, (B[i], F[i]))
        sure[ready] = True
    out = Piece.__new__(Piece)
    mix = lambda a: (a[p.T[F]] * B[:, :, None]).sum(1)
    out.T, out.uv, out.W = T, mix(p.uv), mix(p.W)
    out.P = [mix(P) for P in p.P]
    out.tops = [mix(P) for P in getattr(p, 'tops', [])]
    out.N = [mix(N) for N in p.N]
    on = np.abs(Q[:, 0]) < 1e-5
    for P in out.P:
        P[on, 0] = 0
    return out


pieces = {'suit': Piece(suit, collar), 'neck': Piece(neck), 'hand': Piece(hand), 'foot': Piece(foot), 'face': Piece(face)}
for S in range(3):
    whole = normals(SHAPES[S], body[:, :, 0], np.arange(len(V)))
    for p in pieces.values():
        p.N = getattr(p, 'N', []) + [unit(p.of(whole))]

look = lambda P: 1 + 1.3 * step(P[:, 2], 0.02, 0.09)
low = {
    'suit': simplify(pieces['suit'], 1750, lambda P: 1 + 0 * P[:, 0]),
    'neck': simplify(pieces['neck'], 170),
    'hand': simplify(pieces['hand'], 760),
    'foot': simplify(pieces['foot'], 330),
    'face': simplify(pieces['face'], 1050, look),
}

# What the suit covers of the neck lies well under it.
for S, P in enumerate(low['neck'].P):
    P -= (0.006 * step(-collar(P), -0.002, 0.008))[:, None] * low['neck'].N[S]
    P[np.abs(low['neck'].P[0][:, 0]) < 2e-3, 0] = 0

# The mouth is closed off behind the lips.
f = low['face']
count = {}
for t in f.T:
    for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
        count.setdefault(frozenset((a, b)), []).append((a, b))
m = f.P[0]
lips = [e[0] for e in count.values() if len(e) == 1 and all(abs(m[v][1] - 1.597) < 0.02 and m[v][2] > 0.08 for v in e[0]) and not all(abs(m[v][0]) < 1e-4 for v in e[0])]
ring = np.unique(lips)
back = lambda a: np.vstack([a, a[ring].mean(0)])
f.uv, f.W, f.N = back(f.uv), back(f.W), [back(N) for N in f.N]
f.P = [np.vstack([P, [0, P[ring, 1].mean(), P[ring, 2].mean() - 0.012]]) for P in f.P]
f.T = np.vstack([f.T, [(b, a, len(m)) for a, b in lips]])
print('lips', len(lips))

# The suit is 3 mm of rubber: it stands off the skin and turns in at the neck, the wrists and the ankles.
s = low['suit']
key = np.unique(np.round(s.P[0], 5), axis=0, return_inverse=True)[1].ravel()
edges = {}
for t in s.T:
    for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
        edges.setdefault(frozenset((key[a], key[b])), []).append((a, b))
rim = [e[0] for e in edges.values() if len(e) == 1 and not (abs(s.P[0][e[0][0], 0]) < 1e-4 and abs(s.P[0][e[0][1], 0]) < 1e-4)]
inner = {v: len(s.uv) + i for i, v in enumerate(sorted({v for e in rim for v in e}))}
src = np.array(list(inner), int)
stands = (0.003 + 0.0015 * step(collar(s.P[0]), -0.02, 0))[:, None]
for S in range(3):
    skin = s.P[S][src] - 0.010 * s.N[S][src]
    s.P[S] = np.vstack([s.P[S] + stands * s.N[S], skin])
    s.N[S] = np.vstack([s.N[S], s.N[S][src]])
    s.P[S][np.concatenate([np.abs(s.P[S][:len(s.uv), 0]) < 2e-4, np.abs(skin[:, 0]) < 2e-4]), 0] = 0
s.uv, s.W = np.vstack([s.uv, s.uv[src]]), np.vstack([s.W, s.W[src]])
s.T = np.vstack([s.T, [t for a, b in rim for t in ((b, a, inner[a]), (b, inner[a], inner[b]))]])
print({k: (len(p.uv), len(p.T)) for k, p in low.items()}, 'rim', len(rim))

# The eyeball: front half only.
ec = [S[np.unique(eye[:, :, 0])].mean(0) for S in SHAPES]
front = eye[V[eye[:, :, 0]].mean(1)[:, 2] > ec[0][2] - 0.001]
e = Piece(front)
e.N = [unit(P - c) for P, c in zip(e.P, ec)]
radius = np.linalg.norm(e.P[0] - ec[0], axis=1).mean()
e.uv = (e.P[0] - ec[0])[:, :2] / radius
low['eye'] = e

# ---------------------------------------------------------------- texture layout
# Skin: 1024 square. The face lies as in MakeHuman, whole, its halves above and below v = 0.5; the hand, foot and
# neck do for both sides. The eyes are two small discs, also either side of v = 0.5.
SKIN = 1024
nose = pieces['face'].P[0]
mid = np.median(VT[pieces['face'].ids[(np.abs(nose[:, 0]) < 1e-4) & (nose[:, 2] > 0.1)]][:, 1])
fu = pieces['face'].uv
FK = 0.485 / np.abs(fu[:, 1] - mid).max()
place = {'face': (FK, np.array([0.012 - FK * fu[:, 0].min(), 0.5 - FK * mid]))}
column = place['face'][1][0] + FK * fu[:, 0].max() + 0.015
for n, k, y in (('hand', 1.80, 0.012), ('foot', 1.75, 0.70), ('neck', 0.72, 0.57)):
    u = pieces[n].uv
    place[n] = (k, np.array([column, y]) - k * u.min(0))
    print(n, 'to', (u.max(0) * k + place[n][1]).round(3))
EYE_R = 0.026
EYE_AT = np.array([column + 0.035, 0.5 + 0.03])
su = pieces['suit'].uv
SUIT = (512, 1024)
smin, smax = su.min(0), su.max(0)
suit_uv = lambda u: 0.008 + (u - smin) / (smax - smin) * 0.984
for n, (k, o) in place.items():
    low[n].uv = low[n].uv * k + o
low['eye'].uv = EYE_AT + EYE_R * low['eye'].uv
low['suit'].uv = suit_uv(low['suit'].uv)
assert all(p.uv.min() >= 0 and p.uv.max() <= 1 for p in low.values()), {k: (p.uv.min(0), p.uv.max(0)) for k, p in low.items()}


def raster(uv, T, w, h, *attrs):
    """Every attribute at the middle of every pixel, by uv; and which pixels were hit."""
    out = [np.zeros((h, w, a.shape[1])) for a in attrs]
    hit = np.zeros((h, w), bool)
    X, Y = uv[:, 0] * w - 0.5, (1 - uv[:, 1]) * h - 0.5
    for t in T:
        x, y = X[t], Y[t]
        x0, x1 = max(0, int(np.floor(x.min()))), min(w - 1, int(np.ceil(x.max())))
        y0, y1 = max(0, int(np.floor(y.min()))), min(h - 1, int(np.ceil(y.max())))
        d = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
        if x1 < x0 or y1 < y0 or abs(d) < 1e-12:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        a = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / d
        b = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / d
        c = 1 - a - b
        ok = (a >= -1e-3) & (b >= -1e-3) & (c >= -1e-3)
        hit[y0:y1 + 1, x0:x1 + 1][ok] = True
        for o, at in zip(out, attrs):
            o[y0:y1 + 1, x0:x1 + 1][ok] = a[ok][:, None] * at[t[0]] + b[ok][:, None] * at[t[1]] + c[ok][:, None] * at[t[2]]
    return hit, *out


def bleed(img, hit):
    """Carries the edges of the patches outwards, so that smaller copies of the texture do not mix in the background."""
    i = ndimage.distance_transform_edt(~hit, return_distances=False, return_indices=True)
    return img[i[0], i[1]]


def fbm(P, scale, octaves=3, seed=0):
    """Smooth noise in space, about -1..1."""
    lattice = np.random.default_rng(seed).random((64, 64, 64)) * 2 - 1
    out, amp = np.zeros(P.shape[:-1]), 0.6
    q = np.asarray(P) * scale
    for _ in range(octaves):
        i = np.floor(q).astype(int)
        f = q - i
        f = f * f * (3 - 2 * f)
        for c in np.ndindex(2, 2, 2):
            w = np.prod(np.where(c, f, 1 - f), axis=-1)
            out += amp * w * lattice[tuple((i[..., k] + c[k]) % 64 for k in range(3))]
        q, amp = q * 2.03 + 17.3, amp * 0.5
    return out


# How much open sky every vertex sees.
scene = trimesh.Trimesh(V, body[:, :, 0], process=False)
Nv = normals(V, body[:, :, 0], np.arange(len(V)))
seen = np.unique(left[:, :, 0])
RAYS = 160
d = unit(rng.normal(size=(len(seen), RAYS, 3))) + Nv[seen][:, None] * 1.0001
o = np.repeat(V[seen] + 0.0015 * Nv[seen], RAYS, 0)
tid = scene.ray.intersects_first(o, unit(d).reshape(-1, 3))
reach = np.full(len(o), 9.0)
ok = tid >= 0
reach[ok] = np.linalg.norm(scene.triangles_center[tid[ok]] - o[ok], axis=1)
AO = np.ones(len(V))
AO[seen] = (1 - np.exp(-reach / 0.10)).reshape(-1, RAYS).mean(1)

# ---------------------------------------------------------------- the suit
# A 4/3 winter suit: charcoal jersey over the shoulders and the arms, smooth glossy rubber on the chest and the
# back, matt jersey on the legs, ribbed pads on the knees, sealed seams.
w, h = SUIT
p = pieces['suit']
hit, P, N, ao, muv = raster(suit_uv(p.uv), p.T, w, h, p.P[0], p.N[0], p.of(AO)[:, None], p.uv)
P, N, ao, muv = (bleed(a, hit) for a in (P, N, ao, muv))
ao = ao[..., 0]
j = JOINTS[0]
x, y, z = P[..., 0], P[..., 1], P[..., 2]
armline = P - j['shoulder']
ud = unit(j['elbow'] - j['shoulder'])
fd = unit(j['wrist'] - j['elbow'])
arm = np.maximum((armline @ ud), 0)
fore = (P - j['elbow']) @ fd
isarm = bleed(raster(suit_uv(p.uv), p.T, w, h, p.W[:, [BONES.index(b) for b in ('armUp', 'arm', 'elbow', 'fore', 'foreTwist', 'hand')]].sum(1, keepdims=True))[1], hit)[..., 0]
# Side of the body: 0 on the line down the flank, positive in front.
flank = z - (-0.012 + 0.02 * np.sin((y - 0.9) * 5))
front = flank > 0
shoulder = np.linalg.norm((P - j['shoulder']) * [1, 0.8, 1], axis=-1)
# Signed distances (metres), positive inside.
yoke = np.where(front, y - (1.345 + 0.35 * np.maximum(x - 0.05, 0)), y - (1.375 - 0.25 * x))
sleeved = np.maximum(0.13 * (isarm - 0.45), 0.098 - np.linalg.norm((P - j['shoulder']) * [1.0, 0.75, 0.9], axis=-1))
# The two run into each other in a curve.
m = np.clip(0.5 + 0.5 * (yoke - sleeved) / 0.05, 0, 1)
yoke = sleeved + (yoke - sleeved) * m + 0.05 * m * (1 - m)
chest = np.minimum(0.148 - x - 0.25 * np.abs(y - 1.24), y - (1.03 + 1.6 * x * x)) * 0.9
chest = np.where(front, np.minimum(chest, -yoke), -1)
back = np.where(front, -1, np.minimum(np.minimum(0.150 - x - 0.2 * np.maximum(0, 1.2 - y), y - (1.005 + 0.22 * x)), -yoke))
smooth = np.maximum(chest, back)
knee = j['knee'] + [0.0, 0.0, 0.05]
pad = 1 - ((np.abs(x - knee[0]) / 0.058) ** 2.6 + (np.abs(y - (knee[1] - 0.005)) / 0.098) ** 2.6) ** (1 / 2.6)
pad = np.where(z > j['knee'][2] + 0.0, pad * 0.055, -1)
legs = y < 0.93
sideline = np.where(~legs & (isarm < 0.4) & (y < 1.33), np.abs(flank), 1)
axis = [np.interp(y, [j[k][1] for k in ('ankle', 'knee', 'hip')], [j[k][c] for k in ('ankle', 'knee', 'hip')]) for c in (0, 2)]
ahead = z - axis[1] + 0.012
inseam = np.where((y < 0.86) & (x < axis[0]), np.abs(ahead), 1)
outer = np.where(legs & (x > axis[0]), np.abs(ahead - 0.012 * np.sin((y - 0.1) * 7)), 1)
above = np.where(legs, np.abs(y - (j['knee'][1] + 0.125 + 0.03 * np.sign(z - 0.02) * step(np.abs(z - 0.02), 0, 0.06))), 1)
sleeve = np.where(isarm > 0.9, np.abs((P - j['shoulder']) @ unit(np.cross(ud, [0, 0, 1])) - 0.012 * np.sin(arm * 9)) + np.where(np.where(arm > 0.27, False, z > j['shoulder'][2]), 1, 0), 1)
cuff = np.where(isarm > 0.9, np.abs(np.linalg.norm(j['wrist'] - j['elbow']) - fore - 0.045), 1)
seams = np.minimum.reduce([np.abs(yoke), np.abs(np.where(smooth > -0.5, smooth, 1)), sideline, inseam, outer, above, sleeve, np.abs(np.where(pad > -0.5, pad, 1))])
bead = 1 - step(seams, 0.0016, 0.0034)
groove = np.exp(-(((seams - 0.0045) / 0.0018) ** 2))
glossy = step(smooth, 0, 0.002)
padded = step(pad, 0, 0.002)
upper = step(yoke, 0, 0.002)
ribs = np.sin((y - knee[1]) * 2 * np.pi / 0.0145)

# Heights (metres): folds, the bead of the seams, the ribs of the pads, the weave.
folds = np.asarray(Image.open(f'{ROOT}/tools/suit-folds.png'), float) / 65535 * 0.008
fh, fw = folds.shape
fold = ndimage.map_coordinates(folds, [(1 - muv[..., 1]) * fh - 0.5, muv[..., 0] * fw - 0.5], order=1, mode='nearest')
fold *= 0.75 * (1 - 0.65 * padded)
H = fold + 0.0009 * bead - 0.0004 * groove + padded * (0.0012 + 0.0007 * ribs) - 0.0005 * glossy
# Slope along the surface, from the way the position changes across the texture.
Pu, Pv = np.gradient(P, axis=1), -np.gradient(P, axis=0)
g11, g12, g22 = (Pu * Pu).sum(-1), (Pu * Pv).sum(-1), (Pv * Pv).sum(-1)
det = np.maximum(g11 * g22 - g12 * g12, 1e-16)
Hu, Hv = np.gradient(H, axis=1), -np.gradient(H, axis=0)
grad = ((g22 * Hu - g12 * Hv) / det)[..., None] * Pu + ((g11 * Hv - g12 * Hu) / det)[..., None] * Pv
grad *= np.minimum(1, 0.9 / np.maximum(np.linalg.norm(grad, axis=-1, keepdims=True), 1e-9))
fine = unit(unit(N) - grad)
# Against the coarse mesh the game shows, in the frame three.js works out from the texture's own directions.
s = low['suit']
allP = np.vstack([q.P[0] for q in low.values()])
lk = np.unique(np.round(s.P[0], 5), axis=0, return_inverse=True)[1].ravel()
lN = normals(s.P[0], s.T, lk)
f = s.T
e1, e2 = s.P[0][f[:, 1]] - s.P[0][f[:, 0]], s.P[0][f[:, 2]] - s.P[0][f[:, 0]]
body_tris = len(f) - 2 * len(rim)
lh, ln = raster(s.uv, f[:body_tris], w, h, lN)
ln = unit(bleed(ln, lh))
Tn = unit(((g22[..., None] * Pu - g12[..., None] * Pv) / det[..., None]))
Bn = unit(((g11[..., None] * Pv - g12[..., None] * Pu) / det[..., None]))
Tn, Bn = unit(Tn - ln * (Tn * ln).sum(-1, keepdims=True)), unit(Bn - ln * (Bn * ln).sum(-1, keepdims=True))
nx, ny, nz = [(fine * a).sum(-1) for a in (Tn, Bn, ln)]
nz = np.maximum(nz, 0.25)
nx, ny = [ndimage.gaussian_filter(np.where(hit & lh, a, bleed(np.where(hit, a, 0), hit & lh)), 0.5) for a in (nx, ny)]
ln3 = np.sqrt(nx * nx + ny * ny + nz * nz)
nx, ny = nx / ln3, ny / ln3
# The other half is this one mirrored: nothing may lean sideways where they meet.
nx *= step(np.abs(x), 0, 0.02)
# Nor at the collar, where the surface ends and there is no slope to measure.
nx, ny = [a * step(-collar(P), 0.002, 0.02) for a in (nx, ny)]

# Colour, as two numbers: how much of the suit's own colour, and how much charcoal on top.
grain = fbm(P, 420, 2, 5)
cloud = fbm(P, 16, 3, 6)
hollow = ndimage.gaussian_filter(H, 6) - H
cavity = np.clip(1 - 110 * np.clip(hollow, -0.0015, 0.0025), 0.6, 1.15)
shade = (0.30 + 0.70 * step(ao, 0.15, 0.85)) * cavity
own = (0.95 + 0.14 * grain * (1 - glossy) + 0.14 * cloud) * (1 - 0.25 * glossy) * (1 - 0.35 * groove)
grey = 0.010 + 0.026 * upper * (1 + 0.20 * grain + 0.12 * cloud) + 0.012 * padded * (1 + 0.5 * ribs) + 0.075 * bead * (1 - 0.6 * padded) + 0.004 * (1 - glossy)
rough = 0.62 - 0.32 * glossy - 0.08 * upper + 0.05 * grain * (1 - glossy) + 0.07 * cloud - 0.10 * bead
enc = lambda a: np.clip(np.round(255 * a), 0, 255).astype(np.uint8)
Image.fromarray(np.stack([enc(own * shade / 1.6), enc(np.sqrt(np.clip(grey * shade, 0, 1) / 0.16)), enc(rough)], -1)).save(f'{SRC}/suit.png')
Image.fromarray(np.stack([enc(0.5 + 0.5 * nx), enc(0.5 + 0.5 * ny), enc(rough)], -1)).save(f'{SRC}/suit-n.png')

# ---------------------------------------------------------------- the skin
photo = Image.open(f'{SRC}/skin.png').convert('RGB')
pw, ph = photo.size
skin = np.zeros((SKIN, SKIN, 3))
cover = np.zeros((SKIN, SKIN), bool)
spot = np.zeros((SKIN, SKIN, 3))
sky = np.ones((SKIN, SKIN))
Nskin = np.zeros((SKIN, SKIN, 3))
gx, gy = np.meshgrid((np.arange(SKIN) + 0.5) / SKIN, 1 - (np.arange(SKIN) + 0.5) / SKIN)
arr = ndimage.gaussian_filter(np.asarray(photo, float), (0.5, 0.5, 0))
for n in ('neck', 'hand', 'foot', 'face'):
    k, o = place[n]
    q = pieces[n]
    halves = [q.uv * k + o]
    if n == 'face':
        halves.append(halves[0] * [1, -1] + [0, 1])
    for side, uv in enumerate(halves):
        m, at, a, nn = raster(uv, q.T, SKIN, SKIN, q.P[0] * [1 - 2 * side, 1, 1], q.of(AO)[:, None], q.N[0] * [1 - 2 * side, 1, 1])
        grown = ndimage.binary_dilation(m, iterations=10) & (~cover | m)
        fill = ndimage.distance_transform_edt(~m, return_distances=False, return_indices=True)
        skin[grown] = np.stack([ndimage.map_coordinates(arr[..., c], [(1 - (gy[grown] - o[1]) / k) * ph - 0.5, (gx[grown] - o[0]) / k * pw - 0.5], order=1) for c in range(3)], -1)
        spot[grown], sky[grown], Nskin[grown] = at[fill[0], fill[1]][grown], a[..., 0][fill[0], fill[1]][grown], nn[fill[0], fill[1]][grown]
        cover |= m
x, y, z = spot[..., 0], spot[..., 1], spot[..., 2]
bare = skin.sum(-1) > 0
on_face = gx < column - 0.01
tone = np.median(skin[on_face & (np.abs(np.abs(x) - 0.045) < 0.012) & (np.abs(y - 1.632) < 0.012) & (z > 0.08)], axis=0)
print('skin tone', tone)
light = 0.52 + 0.48 * step(sky, 0.1, 0.8)
light = np.where(on_face, light, 0.72 + 0.28 * step(sky, 0.05, 0.7))
skin *= light[..., None]


def clothes(d, S):
    """A piece of clothing (hair, brows) fitted to a build; MakeHuman hangs each vertex on three of the body's."""
    rows, scale, on = [], {}, False
    for line in open(glob.glob(d + '/*.mhclo')[0]):
        a = line.split()
        if not a:
            continue
        if a[0] in ('x_scale', 'y_scale', 'z_scale'):
            scale['xyz'.index(a[0][0])] = (int(a[1]), int(a[2]), float(a[3]))
        elif a[0] == 'verts':
            on = True
        elif on and re.match(r'^\d+$', a[0]):
            rows.append([float(b) for b in a] if len(a) >= 9 else [float(a[0])] * 3 + [1, 0, 0, 0, 0, 0])
        elif on and rows:
            on = False
    vt, f, count = [], [], 0
    for line in open(glob.glob(d + '/*.obj')[0]):
        if line.startswith('vt '):
            vt.append([float(a) for a in line.split()[1:3]])
        elif line.startswith('v '):
            count += 1
        elif line.startswith('f '):
            f.append([tuple(int(b) - 1 for b in a.split('/')[:2]) for a in line.split()[1:]])
    r = np.array(rows[:count])
    size = np.array([abs(S[scale[k][0], k] - S[scale[k][1], k]) / scale[k][2] for k in range(3)])
    return (S[r[:, :3].astype(int)] * r[:, 3:6, None]).sum(1) + r[:, 6:9] * size, np.array(vt), triangles(f)


# Brows, drawn onto the skin from the front.
masks = np.zeros((SKIN, SKIN, 3))
for c, n in enumerate(('eyebrow012', 'eyebrow009')):
    d = f'{SRC}/brows/{n}'
    tex = [t for t in glob.glob(d + '/*.png')]
    if not tex:
        print('no texture for', n)
        continue
    alpha = np.asarray(Image.open(tex[0]).convert('RGBA'), float)[..., 3] / 255
    P_, vt, T_ = clothes(d, V)
    R = 1024
    flat = (P_[:, :2] - [-0.09, 1.62]) / [0.18, 0.18]
    m, uv = raster_ = raster(flat, np.array([t[:, 0] for t in T_]), R, R, np.stack([np.bincount(T_[:, :, 0].ravel(), vt[T_[:, :, 1].ravel(), k], len(P_)) / np.maximum(1, np.bincount(T_[:, :, 0].ravel(), minlength=len(P_))) for k in (0, 1)], -1))
    a = ndimage.map_coordinates(alpha, [(1 - uv[..., 1]) * alpha.shape[0], uv[..., 0] * alpha.shape[1]], order=1) * m
    b = ndimage.map_coordinates(a, [(1 - (y - 1.62) / 0.18) * R, (x + 0.09) / 0.18 * R], order=1)
    masks[..., c] = np.where(on_face & (z > 0.04), b, 0)
# Beard: jaw, chin, cheeks up to a line from the ear to the corner of the mouth, moustache; not the lips.
ax = np.abs(x)
line = 1.594 + 0.75 * np.maximum(0, ax - 0.026) + 0.000
cheek = step(line - y, -0.004, 0.006) * step(y - (1.532 - 0.0 * z), 0, 0.014) * step(z, 0.022, 0.05)
stache = step(1.6205 - 0.25 * ax - y, 0, 0.004) * step(0.034 - ax, 0, 0.006)
lips = np.exp(-(((y - 1.5985) / 0.0085) ** 4) - (ax / 0.027) ** 4)
masks[..., 2] = np.where(on_face, np.clip(np.maximum(cheek, stache * (z > 0.08)) - 1.3 * lips, 0, 1) * np.clip(0.8 + 0.55 * fbm(spot * [1, 0.35, 1], 900, 2, 9), 0, 1), 0)
Image.fromarray(skin.clip(0, 255).astype(np.uint8)).save(f'{SRC}/skin-atlas.png')
Image.fromarray(enc(masks)).save(f'{SRC}/skin-masks.png')
np.save(f'{SRC}/spot.npy', spot.astype(np.float32))

os.makedirs(f'{ROOT}/public/body', exist_ok=True)
out = lambda n, q, **k: Image.open(f'{SRC}/{n}.png').save(f'{ROOT}/public/body/{n}.webp', quality=q, method=6, **k)
Image.open(f'{SRC}/skin-atlas.png').save(f'{ROOT}/public/body/skin.webp', quality=82, method=6)
Image.open(f'{SRC}/skin-masks.png').save(f'{ROOT}/public/body/hairs.webp', quality=70, method=6)
Image.open(f'{SRC}/suit.png').save(f'{ROOT}/public/body/suit.webp', quality=86, method=6)
Image.open(f'{SRC}/suit-n.png').save(f'{ROOT}/public/body/suit-n.webp', quality=90, method=6)

# ---------------------------------------------------------------- hair
HAIR = []
for n, count in (('short01', 1300), ('short02', 1300)):
    d = f'{SRC}/hair/{n}'
    fits = [clothes(d, S) for S in SHAPES]
    _, vt, T_ = fits[0]
    # The head of hair itself, without the hundreds of loose tufts on it.
    of = trimesh.graph.connected_component_labels(np.vstack([T_[:, [0, 1], 1], T_[:, [1, 2], 1]]), node_count=len(vt))[T_[:, 0, 1]]
    size = np.bincount(of)
    print(n, 'patches', np.sort(size)[::-1][:8], 'of', (size > 0).sum())
    T_ = T_[size[of] >= 0.15 * size.max()]
    ids, T = np.unique(T_[:, :, 1], return_inverse=True)
    T = T.reshape(-1, 3)
    v = np.zeros(len(ids), int)
    v[T.ravel()] = T_[:, :, 0].ravel()
    q = Piece.__new__(Piece)
    q.T, q.v, q.uv, q.P = T, v, vt[ids], [P[v] for P, _, _ in fits]
    q.W, q.N = np.zeros((len(v), 1)), [np.zeros((len(v), 3))] * 3
    r = simplify(q, count)
    r.uv %= 1.0
    HAIR.append(r)
    tex = [t for t in glob.glob(d + '/*.png') if 'norm' not in t][0]
    rgba = np.asarray(Image.open(tex).convert('RGBA').resize((512, 512), Image.LANCZOS), float)
    a = rgba[..., 3] / 255
    # No gap where two patches meet (short02 is an outer and an inner layer: those meet at the tips).
    sides = {}
    for t in q.T:
        for i, k in ((0, 1), (1, 2), (2, 0)):
            sides.setdefault(frozenset((v[t[i]], v[t[k]])), set()).add(frozenset((t[i], t[k])))
    for both in sides.values():
        for i, k in (tuple(e) for e in both if len(both) > 1 and n == 'short01'):
            for f in np.linspace(0, 1, 40):
                x, y = ((q.uv[i] + f * (q.uv[k] - q.uv[i])) * [1, -1] % 1.0 * 512).astype(int)
                a[max(0, y - 4):y + 5, max(0, x - 4):x + 5] = 1
    lum = rgba[..., :3] @ [0.3, 0.59, 0.11]
    lum = bleed(lum, a > 0.6)
    lum = lum / np.median(lum[a > 0.6]) * 0.42
    Image.fromarray(np.stack([enc(lum), enc(a), enc(lum)], -1)).save(f'{ROOT}/public/body/hair{len(HAIR) - 1}.webp', quality=80, method=6)
    print('hair', n, len(r.uv), len(r.T))

# Skin under a haircut keeps clear of it: a bit for each, on the vertices with hair over them and all around.
UNDER = np.zeros(len(low['face'].uv), int)
for n, q in enumerate(HAIR):
    hm = trimesh.Trimesh(q.P[0], q.T, process=False)
    P, N = low['face'].P[0], low['face'].N[0]
    o = P - 0.01 * N
    t = hm.ray.intersects_first(o, N)
    gap = np.where(t >= 0, np.linalg.norm(hm.triangles_center[t] - o, axis=1), 9)
    covered = (gap < 0.05) & (P[:, 1] > 1.6)
    bare = np.zeros(len(P), bool)
    for t in low['face'].T:
        if not covered[t].all():
            bare[t] = True
    UNDER |= np.where(covered & ~bare, 1 << n, 0)
    print('under hair', n, (covered & ~bare).sum(), covered.sum())
low['face'].under = UNDER

# ---------------------------------------------------------------- out
ORDER = ['suit', 'neck', 'hand', 'foot', 'eye', 'face']
parts, at = [], 0
stack = lambda f: np.vstack([f(low[n]) for n in ORDER])
P3 = [stack(lambda p: p.P[S]) for S in range(3)]
UV, W3 = stack(lambda p: p.uv), stack(lambda p: p.W)
T3 = []
first = {}
for n in ORDER:
    first[n] = (at, sum(len(t) for t in T3))
    T3.append(low[n].T + at)
    at += len(low[n].uv)
T3 = np.vstack(T3)
order = np.argsort(-W3, axis=1)[:, :4]
ws = np.take_along_axis(W3, order, 1)
ws = np.round(255 * ws / ws.sum(1, keepdims=True)).astype(int)
ws[:, 0] += 255 - ws.sum(1)
hair = [np.vstack(r.P) for r in HAIR]
tops = low['hand'].tops
# As they are written below, or x = 0 would not come out as 0.
lo = np.floor(1e4 * np.minimum.reduce([a.min(0) for a in P3 + hair + tops])) / 1e4
hi = np.ceil(1e4 * np.maximum.reduce([a.max(0) for a in P3 + hair + tops])) / 1e4
pack = lambda a: np.round((a - lo) / (hi - lo) * 65535).astype('<u2').tobytes()
packuv = lambda a: np.round(np.clip(a, 0, 1) * 65535).astype('<u2').tobytes()
blob = b''.join(pack(a) for a in P3) + packuv(UV) + T3.astype('<u2').tobytes()
blob += b''.join(b''.join(pack(a) for a in r.P) + packuv(r.uv) + r.T.astype('<u2').tobytes() for r in HAIR)
blob += b''.join(pack(a) for a in tops)
blob += order.astype('u1').tobytes() + ws.astype('u1').tobytes() + UNDER.astype('u1').tobytes()
vec = lambda v: '[' + ', '.join(f'{x:.4f}' for x in v) + ']'
with open(f'{ROOT}/src/body-data.ts', 'w') as f:
    f.write('// Generated by tools/bake-body.py from MakeHuman (CC0). Do not edit.\n')
    f.write(f'export const BODY_BONES = {json.dumps(BONES)} as const;\n'.replace('"', "'"))
    f.write(f'export const BODY_VERTS = {len(UV)};\nexport const BODY_TRIS = {len(T3)};\n')
    f.write(f'/** Where the skin starts, vertices and triangles; before it comes the suit. */\nexport const SKIN_FROM = {list(first["neck"])};\n')
    f.write(f'/** Vertices from here on have a place in the texture for each side: the eyes, then the face. */\nexport const EYES_FROM = {first["eye"][0]};\nexport const FACE_FROM = {first["face"][0]};\n')
    f.write(f'export const FACE_TRI = {first["eye"][1]};\n')
    f.write(f'/** Vertices of the hand, first and how many; at the end of the data they come again, holding the handle. */\nexport const HAND = [{first["hand"][0]}, {len(low["hand"].uv)}];\n')
    f.write(f'export const HAIR = {json.dumps([[len(r.uv), len(r.T)] for r in HAIR])};\n')
    f.write(f'/** The skin tone the texture is painted in. */\nexport const SKIN_TONE = [{", ".join(str(int(t)) for t in tone)}];\n')
    f.write(f'/** The disc of an eye in the texture: middle and radius. */\nexport const EYE_DISC = [{EYE_AT[0]:.4f}, {EYE_AT[1]:.4f}, {EYE_R}];\n')
    f.write(f'export const BODY_MIN = {vec(lo)};\nexport const BODY_MAX = {vec(hi)};\n')
    f.write('/** Rest-pose joints of the left side for each build (metres, feet on y = 0, facing +z). */\nexport const BODY_JOINTS = [\n')
    for js in JOINTS:
        f.write('  {\n' + ''.join(f'    {k}: {vec(v)},\n' for k, v in js.items()) + '  },\n')
    f.write('];\n')
    f.write(f"export const BODY_BLOB =\n  '{base64.b64encode(blob).decode()}';\n")
print(len(UV), 'verts', len(T3), 'tris', os.path.getsize(f'{ROOT}/src/body-data.ts') // 1024, 'KB')
os.system(f'ls -la {ROOT}/public/body')
