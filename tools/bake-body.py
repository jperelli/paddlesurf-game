"""Bakes src/body-data.ts, the paddler's skinned mesh, from the MakeHuman base mesh (CC0).

pip install numpy scipy pyfqmr; then: python3 tools/bake-body.py <dir>
<dir> holds base.obj, default.mhskel, default_weights.mhw and the .target files named below, from
https://github.com/makehumancommunity/makehuman (makehuman/data/{3dobjs,rigs,targets/macrodetails}).

Only the left half (x >= 0) is stored; src/body.ts mirrors it.
"""
import base64, json, os, sys
import numpy as np
import pyfqmr
from scipy.spatial import cKDTree

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'body-data.ts')
HEIGHT = 1.78
TRIS = 5600
MORPHS = [
    ('caucasian-male-young', 1.0),
    ('universal-male-young-maxmuscle-averageweight', 0.42),
    ('male-young-averagemuscle-averageweight-idealproportions', 0.7),
]
# Output bones and the MakeHuman bones that feed them; the rest follow their parent.
BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'armUp', 'arm', 'fore', 'foreTwist', 'hand', 'legUp', 'leg', 'shin', 'foot']
MAP = {
    'root': 'pelvis', 'spine05': 'pelvis', 'spine04': 'spine', 'spine03': 'spine', 'spine02': 'chest',
    'neck01': 'neck', 'head': 'head', 'upperarm01.L': 'armUp', 'upperarm02.L': 'arm',
    'lowerarm01.L': 'fore', 'lowerarm02.L': 'foreTwist', 'wrist.L': 'hand',
    'upperleg01.L': 'legUp', 'upperleg02.L': 'leg', 'lowerleg01.L': 'shin', 'foot.L': 'foot',
}

V, groups, g = [], {}, None
for line in open(f'{SRC}/base.obj'):
    if line.startswith('v '):
        V.append([float(a) for a in line.split()[1:4]])
    elif line.startswith('g '):
        g = line.split()[1]
    elif line.startswith('f '):
        groups.setdefault(g, []).append([int(a.split('/')[0]) - 1 for a in line.split()[1:]])
V = np.array(V)
for name, k in MORPHS:
    for line in open(f'{SRC}/{name}.target'):
        if line[0] != '#' and line.strip():
            i, x, y, z = line.split()
            V[int(i)] += k * np.array([float(x), float(y), float(z)])


def triangles(quads):
    return np.array([[q[0], q[i], q[i + 1]] for q in quads for i in range(1, len(q) - 1) if len({q[0], q[i], q[i + 1]}) == 3])


body = triangles(groups['body'])
eye = triangles(groups['helper-l-eye'])
top, bottom = V[np.unique(body)][:, 1].max(), V[np.unique(body)][:, 1].min()
S = HEIGHT / (top - bottom)
V = (V - [0, bottom, 0]) * S

skel = json.load(open(f'{SRC}/default.mhskel'))
bones, J = skel['bones'], skel['joints']
head = {n: V[J[b['head']]].mean(0) for n, b in bones.items()}
tail = {n: V[J[b['tail']]].mean(0) for n, b in bones.items()}
raw = {n: dict((int(i), w) for i, w in ws) for n, ws in json.load(open(f'{SRC}/default_weights.mhw'))['weights'].items()}


def rot(axis, a):
    x, y, z = axis / np.linalg.norm(axis)
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


# Curl the left hand around a paddle shaft: each finger segment turns about the knuckle axis.
norm = lambda v: v / np.linalg.norm(v)
across = norm(head['finger5-1.L'] - head['finger2-1.L'])
along = norm(head['finger3-1.L'] - head['wrist.L'])
palm = norm(np.cross(across, along))
if (tail['finger3-3.L'] - head['finger3-1.L']) @ palm < 0:
    palm = -palm
posed = V.copy()
moved = np.zeros_like(V)
total = np.zeros(len(V))
for f in range(1, 6):
    R, t = np.eye(3), np.zeros(3)
    for s, a in zip((1, 2, 3), (0.25, 0.55, 0.5) if f == 1 else (0.95, 1.35, 0.8)):
        n = f'finger{f}-{s}.L'
        d = norm(tail[n] - head[n])
        axis = norm(np.cross(d, palm)) if f > 1 else norm(0.55 * np.cross(d, palm) + 0.6 * along)
        Rj = rot(axis, a)
        # Rotate about this joint in the rest pose, then apply what the parents already did.
        t = R @ (head[n] - Rj @ head[n]) + t
        R = R @ Rj
        for i, w in raw[n].items():
            moved[i] += w * (R @ V[i] + t)
            total[i] += w
posed += moved - total[:, None] * V
V = posed
knuckle = (head['finger2-1.L'] + head['finger3-1.L'] + head['finger4-1.L'] + head['finger5-1.L']) / 4
grip = knuckle + 0.033 * palm + 0.004 * along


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
    b = BONES.index(target(n))
    for i, w in ws.items():
        W[i, b] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

half = body[(V[body][:, :, 0] > -1e-4).all(1)]
ids = np.unique(half)
idx = np.full(len(V), -1)
idx[ids] = np.arange(len(ids))
P, T = V[ids], idx[half]

# Decimate in a warped space that spends triangles on the face and hands.
detail = 1 + 1.9 * np.clip((P[:, 1] - 1.52) / 0.06, 0, 1) * (0.55 + 0.45 * np.clip((P[:, 2] - 0.03) / 0.06, 0, 1)) + 0.75 * W[ids][:, BONES.index('hand')]
centre = np.array([0, 1.6, 0.05])
hand = W[ids][:, BONES.index('hand')] > 0.5
hc = P[hand].mean(0)
warp = np.where(P[:, [1]] > 1.4, centre + (P - centre) * detail[:, None], hc + (P - hc) * detail[:, None])
flat = np.abs(P[:, 0]) < 1e-3
warp[flat, 0] = 0
s = pyfqmr.Simplify()
s.setMesh(warp, T)
s.simplify_mesh(target_count=TRIS, aggressiveness=3, preserve_border=True, verbose=False)
Q, T2, _ = s.getMesh()

# Back to real space: closest point on the warped source surface (checked over nearby triangles).
tri = warp[T]
near = cKDTree(tri.mean(1)).query(Q, k=24)[1]
P2, W2 = np.zeros((len(Q), 3)), np.zeros((len(Q), len(BONES)))
for i, q in enumerate(Q):
    best = 1e9
    for f in near[i]:
        a, b, c = tri[f]
        m = np.array([b - a, c - a]).T
        uv = np.clip(np.linalg.lstsq(m, q - a, rcond=None)[0], 0, 1)
        uv = uv / max(1, uv.sum())
        e = np.linalg.norm(a + m @ uv - q)
        if e < best:
            best, bc, bf = e, np.array([1 - uv.sum(), *uv]), f
    P2[i] = bc @ P[T[bf]]
    W2[i] = bc @ W[ids][T[bf]]
P2[np.abs(Q[:, 0]) < 1e-4, 0] = 0

# The eyeball: front hemisphere only, on the head bone.
ec = V[np.unique(eye)].mean(0)
eye = eye[(V[eye].mean(1)[:, 2] > ec[2] - 0.001)]
eids = np.unique(eye)
em = np.full(len(V), -1)
em[eids] = np.arange(len(eids)) + len(P2)
eyeW = np.zeros((len(eids), len(BONES)))
eyeW[:, BONES.index('head')] = 1
P3, W3, T3 = np.vstack([P2, V[eids]]), np.vstack([W2, eyeW]), np.vstack([T2, em[eye]])

order = np.argsort(-W3, axis=1)[:, :4]
ws = np.take_along_axis(W3, order, 1)
ws = np.round(255 * ws / ws.sum(1, keepdims=True)).astype(int)
ws[:, 0] += 255 - ws.sum(1)
lo, hi = P3.min(0), P3.max(0)
q = np.round((P3 - lo) / (hi - lo) * 65535).astype('<u2')
blob = q.tobytes() + T3.astype('<u2').tobytes() + order.astype('u1').tobytes() + ws.astype('u1').tobytes()

mid = lambda *n: sum(head[k] for k in n) / len(n)
joints = {
    'pelvis': [0, *head['upperleg01.L'][1:]], 'spine': head['spine04'], 'chest': head['spine02'], 'neck': head['neck01'], 'head': head['head'],
    'shoulder': head['upperarm01.L'], 'elbow': head['lowerarm01.L'], 'wrist': head['wrist.L'], 'grip': grip,
    'hip': head['upperleg01.L'], 'knee': head['lowerleg01.L'], 'ankle': head['foot.L'], 'eye': ec,
}
vec = lambda v: '[' + ', '.join(f'{x:.4f}' for x in v) + ']'
with open(OUT, 'w') as f:
    f.write('// Generated by tools/bake-body.py from the MakeHuman base mesh (CC0). Do not edit.\n')
    f.write(f'export const BODY_BONES = {json.dumps(BONES)} as const;\n'.replace('"', "'"))
    f.write(f'export const BODY_VERTS = {len(P3)};\nexport const BODY_TRIS = {len(T3)};\n/** Vertices from here on are the eyeball. */\nexport const BODY_EYE = {len(P2)};\n')
    f.write(f'export const BODY_MIN = {vec(lo)};\nexport const BODY_MAX = {vec(hi)};\n')
    f.write('/** Rest-pose joints of the left side (metres, feet on y = 0, facing +z). */\nexport const BODY_JOINTS = {\n')
    for k, v in joints.items():
        f.write(f'  {k}: {vec(v)},\n')
    f.write(f'  gripAxis: {vec(across)},\n  palm: {vec(palm)},\n}};\n')
    f.write(f"export const BODY_BLOB =\n  '{base64.b64encode(blob).decode()}';\n")
print(len(P3), 'verts', len(T3), 'tris', os.path.getsize(OUT) // 1024, 'KB')
