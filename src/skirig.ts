import * as THREE from 'three';
import { BONE_COUNT, boneIndex, buildBody, smoothNormals, type BodyBone } from './body';
import { SKIN_FROM } from './body-data';
import { joint, orient } from './surfer';
import type { Detail } from './quality';
import type { JetSki } from './jetski';
import { wrap } from './sim';

// The jet ski as it is drawn: a three-seat runabout with tow pylon and rescue sled, its pilot and the rope. Ski and
// pilot never move against each other, so they are one mesh with its colours in the corners: a single draw call and
// no textures. Local +z points to the bow, y = 0 is the water line at rest.

type V3 = [number, number, number];
/** From the pylon to the handle as drawn (m). */
const LENGTH = 9.9;
const SEGMENTS = 14;
const THICK = 0.017;
/** How far (rad) from straight astern the loose rope may lie. */
const SWING = 1.1;
const PYLON: V3 = [0, 1.02, -1.18];
/** Where the pilot sits and the middle of the grips. */
const SEAT: V3 = [0, 0.75, -0.12];
const BAR: V3 = [0.31, 0.98, 0.42];

const PAINT = { hull: '#e9edee', side: '#c8102e', dark: '#15191c', mat: '#2b3135', seat: '#1b1e21', trim: '#f4f6f6', metal: '#9aa3a8', sled: '#f28a1a', suit: '#1c2226', vest: '#e8a010', helmet: '#c8102e', lens: '#0a0c0e', skin: '#b98062' };

/** Collects surfaces with a colour each into one mesh. */
class Shape {
  private pos: number[] = [];
  private col: number[] = [];
  private nor: number[] = [];

  add(geo: THREE.BufferGeometry, paint: string | ((i: number, corner: number) => THREE.Color)): void {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const c = typeof paint === 'string' ? new THREE.Color(paint) : null;
    // One by one: some browsers take no more than 65536 arguments in a call.
    for (const v of g.attributes.position.array) this.pos.push(v);
    for (const v of g.attributes.normal.array) this.nor.push(v);
    for (let i = 0; i < g.attributes.position.count; i++) {
      const k = c ?? (paint as (i: number, corner: number) => THREE.Color)(geo.index ? geo.index.getX(i) : i, i);
      this.col.push(k.r, k.g, k.b);
    }
  }

  /** A skin over rows of points; both sides are drawn, so the rows may run either way. */
  skin(rows: V3[][], paint: string, closed = false): void {
    const n = rows[0].length;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
    const idx: number[] = [];
    for (let j = 0; j + 1 < rows.length; j++) {
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const [a, b, c, d] = [j * n + i, j * n + ((i + 1) % n), (j + 1) * n + i, (j + 1) * n + ((i + 1) % n)];
        idx.push(a, c, b, b, c, d);
      }
    }
    geo.setIndex(idx);
    smoothNormals(geo);
    this.add(geo, paint);
  }

  tube(from: V3, to: V3, r: number, paint: string, sides = 6): void {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const geo = new THREE.CylinderGeometry(r, r, a.distanceTo(b), sides);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    geo.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    this.add(geo, paint);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

/** Across the hull at some places along it: z, keel height, chine half width and height, gunwale half width and height. */
const HULL = [
  [-1.62, -0.2, 0.5, -0.06, 0.6, 0.24],
  [-0.9, -0.26, 0.53, -0.05, 0.635, 0.27],
  [0, -0.27, 0.51, -0.01, 0.62, 0.32],
  [0.7, -0.23, 0.43, 0.06, 0.55, 0.4],
  [1.2, -0.12, 0.31, 0.16, 0.43, 0.48],
  [1.55, 0.04, 0.19, 0.27, 0.29, 0.54],
  [1.8, 0.27, 0.07, 0.4, 0.13, 0.57],
  [1.9, 0.47, 0.012, 0.5, 0.03, 0.57],
];

function craft(s: Shape): void {
  const both = (f: (side: 1 | -1) => void) => [1, -1].forEach((v) => f(v as 1 | -1));
  both((m) => {
    // Bottom in a deep V with a strake, the coloured topsides, and the rubber along the edge of the deck.
    s.skin(HULL.map(([z, k, cw, cy]) => [[0, k, z], [0.5 * m * cw, k + 0.42 * (cy - k), z], [0.55 * m * cw, k + 0.42 * (cy - k), z], [m * cw, cy, z]] as V3[]), PAINT.hull);
    s.skin(HULL.map(([z, , cw, cy, gw, gy]) => [[m * cw, cy, z], [m * (0.45 * cw + 0.6 * gw), cy + 0.4 * (gy - cy), z]] as V3[]), PAINT.dark);
    s.skin(HULL.map(([z, , cw, cy, gw, gy]) => [[m * (0.45 * cw + 0.6 * gw), cy + 0.4 * (gy - cy), z], [m * gw, gy, z]] as V3[]), PAINT.side);
    s.skin(HULL.map(([z, , , , gw, gy]) => [[m * gw, gy - 0.03, z], [m * (gw + 0.03), gy, z], [m * gw, gy + 0.035, z]] as V3[]), PAINT.dark);
    // Deck: gunwale, down into the footwell with its mats, and up again into the hood in front.
    const deck = HULL.map(([z, , , , gw, gy]) => {
      const up = THREE.MathUtils.smoothstep(z, 0.25, 0.75);
      const well = THREE.MathUtils.lerp(0.13, gy + 0.03, up);
      return { z, gw, gy, up, well };
    });
    s.skin(deck.map((d) => [[m * d.gw, d.gy + 0.03, d.z], [m * 0.86 * d.gw, d.gy + 0.07, d.z], [m * 0.76 * d.gw, d.well, d.z]] as V3[]), PAINT.trim);
    s.skin(deck.map((d) => [[m * 0.76 * d.gw, d.well, d.z], [0, d.well + 0.06 * d.up, d.z]] as V3[]), PAINT.mat);
    s.tube([m * 0.13, 0.95, 0.42], [m * 0.42, 1.0, 0.36], 0.019, PAINT.dark);
    // Mirrors.
    s.skin([[[m * 0.2, 0.74, 0.95], [m * 0.27, 0.7, 0.95]], [[m * 0.42, 0.97, 0.8], [m * 0.56, 0.93, 0.76]], [[m * 0.42, 0.88, 0.74], [m * 0.56, 0.86, 0.72]]] as V3[][], PAINT.dark);
    // Pylon legs, and the grips along the sled.
    s.tube([m * 0.14, 0.7, -0.98], PYLON, 0.022, PAINT.metal);
    s.tube([m * 0.17, 0.3, -1.6], PYLON, 0.018, PAINT.metal);
    for (const z of [-1.75, -2.1]) s.tube([m * 0.46, 0.275, z], [m * 0.46, 0.275, z - 0.26], 0.02, PAINT.dark, 5);
  });
  // Transom and jet nozzle.
  const [z, k, cw, cy, gw, gy] = HULL[0];
  s.skin([[[-gw, gy + 0.03, z], [0, gy + 0.03, z], [gw, gy + 0.03, z]], [[-cw, cy, z], [0, cy, z], [cw, cy, z]], [[-0.1, k, z], [0, k, z], [0.1, k, z]]], PAINT.dark);
  s.tube([0, -0.06, -1.58], [0, -0.08, -1.82], 0.09, PAINT.dark, 8);
  // Hood and saddle, both arches over the deck.
  const arch = (z: number, w: number, y0: number, y1: number, round = 0.72): V3[] =>
    [[-1, 0], [-0.94, 0.55], [-round, 0.92], [0, 1], [round, 0.92], [0.94, 0.55], [1, 0]].map(([x, y]) => [x * w, y0 + y * (y1 - y0), z] as V3);
  s.skin([arch(0.36, 0.2, 0.2, 0.72), arch(0.5, 0.3, 0.2, 0.86), arch(0.8, 0.34, 0.3, 0.84), arch(1.15, 0.28, 0.42, 0.73), arch(1.5, 0.17, 0.5, 0.63), arch(1.76, 0.05, 0.55, 0.585)], PAINT.side);
  s.skin([arch(0.505, 0.24, 0.8, 0.87), arch(0.66, 0.26, 0.8, 1.0), arch(0.74, 0.27, 0.78, 0.97), arch(1.0, 0.2, 0.76, 0.79)], PAINT.dark);
  s.skin([arch(-1.36, 0.02, 0.2, 0.4), arch(-1.35, 0.25, 0.13, 0.5), arch(-0.5, 0.25, 0.13, 0.49), arch(0.1, 0.21, 0.13, 0.5), arch(0.45, 0.22, 0.13, 0.56)], PAINT.trim);
  s.skin([arch(-1.34, 0.01, 0.4, 0.5), arch(-1.3, 0.2, 0.15, 0.74), arch(-0.95, 0.225, 0.13, 0.77), arch(-0.62, 0.22, 0.13, 0.76), arch(-0.5, 0.2, 0.13, 0.71), arch(0.1, 0.17, 0.13, 0.68), arch(0.42, 0.16, 0.13, 0.76)], PAINT.seat);
  s.tube([0, 0.7, 0.62], [0, 0.96, 0.43], 0.05, PAINT.dark, 8);
  s.tube([-0.14, 0.95, 0.42], [0.14, 0.95, 0.42], 0.028, PAINT.metal);
  s.tube([-0.05, 1.02, -1.18], [0.05, 1.02, -1.18], 0.04, PAINT.dark, 8);
  // The sled: a thick mat on the stern that turns up at its end.
  const mat = (z: number, w: number, y: number, h: number): V3[] => [[-w, y, z], [-w, y + 0.7 * h, z], [-0.9 * w, y + h, z], [0, y + 0.92 * h, z], [0.9 * w, y + h, z], [w, y + 0.7 * h, z], [w, y, z], [0, y - 0.03, z]];
  s.skin([mat(-1.5, 0.02, 0.2, 0.04), mat(-1.51, 0.44, 0.14, 0.13), mat(-1.9, 0.5, 0.1, 0.15), mat(-2.4, 0.47, 0.1, 0.15), mat(-2.62, 0.38, 0.15, 0.13), mat(-2.63, 0.02, 0.2, 0.04)], PAINT.sled, true);
}

/** The pilot, seated with both hands on the bars: the body of the paddlers, posed once and for all. */
function pilot(s: Shape): void {
  const model = buildBody(0, null);
  const J = model.joints;
  const pos = Array.from({ length: BONE_COUNT }, () => new THREE.Vector3());
  const rot = Array.from({ length: BONE_COUNT }, () => new THREE.Quaternion());
  const set = (b: BodyBone, side: 1 | -1, p: THREE.Vector3, q: THREE.Quaternion) => {
    pos[boneIndex(b, side)].copy(p);
    rot[boneIndex(b, side)].copy(q);
  };
  const X = new THREE.Vector3(1, 0, 0);
  const v = () => new THREE.Vector3();
  const off = (from: THREE.Vector3, to: THREE.Vector3, side: number) => {
    const o = to.clone().sub(from);
    o.x *= side;
    return o;
  };
  const tilt = (a: number) => new THREE.Quaternion().setFromAxisAngle(X, a);
  const hips = new THREE.Vector3(...SEAT).add(new THREE.Vector3(0, 0.1, 0));
  const [qPelvis, qSpine, qChest, qNeck, qHead] = [0.12, 0.3, 0.42, 0.25, 0.04].map(tilt);
  const spine = off(J.pelvis, J.spine, 1).applyQuaternion(qPelvis).add(hips);
  const chest = off(J.spine, J.chest, 1).applyQuaternion(qSpine).add(spine);
  const neck = off(J.chest, J.neck, 1).applyQuaternion(qChest).add(chest);
  const head = off(J.neck, J.head, 1).applyQuaternion(qNeck).add(neck);
  set('pelvis', 1, hips, qPelvis);
  set('spine', 1, spine, qSpine);
  set('chest', 1, chest, qChest);
  set('neck', 1, neck, qNeck);
  set('head', 1, head, qHead);
  for (const m of [1, -1] as const) {
    const hip = off(J.pelvis, J.hip, m).applyQuaternion(qPelvis).add(hips);
    const ankle = new THREE.Vector3(m * 0.35, 0.22, 0.1);
    const knee = joint(hip, ankle, J.hip.distanceTo(J.knee), J.knee.distanceTo(J.ankle), new THREE.Vector3(m * 0.45, 0.4, 1), v());
    const thigh = knee.clone().sub(hip);
    const shin = ankle.clone().sub(knee);
    const axis = thigh.clone().cross(shin);
    const qLeg = orient(off(J.hip, J.knee, m), X, thigh, axis, new THREE.Quaternion());
    const qShin = orient(off(J.knee, J.ankle, m), X, shin, axis, new THREE.Quaternion());
    set('leg', m, hip, qLeg);
    set('legUp', m, hip, qPelvis.clone().slerp(qLeg, 0.5));
    set('knee', m, knee, qLeg.clone().slerp(qShin, 0.5));
    set('shin', m, knee, qShin);
    set('foot', m, ankle, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.2 * m));
    const clav = off(J.chest, J.clav, m).applyQuaternion(qChest).add(chest);
    const qClav = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.2 * m, 0)).premultiply(qChest);
    const shoulder = off(J.clav, J.shoulder, m).applyQuaternion(qClav).add(clav);
    const grip = new THREE.Vector3(m * BAR[0], BAR[1], BAR[2] - 0.03);
    const along = off(J.wrist, J.grip, m);
    const gripAxis = J.gripAxis.clone();
    gripAxis.x *= m;
    // The thumbs meet in the middle.
    const bar = new THREE.Vector3(-m, 0, 0.12);
    const fore = grip.clone().sub(shoulder);
    const wrist = v();
    const elbow = v();
    const qHand = new THREE.Quaternion();
    for (let i = 0; i < 3; i++) {
      orient(gripAxis, along, bar, fore, qHand);
      wrist.copy(grip).sub(along.clone().applyQuaternion(qHand));
      joint(shoulder, wrist, J.shoulder.distanceTo(J.elbow), J.elbow.distanceTo(J.wrist), new THREE.Vector3(m, -0.55, -0.3), elbow);
      fore.subVectors(wrist, elbow);
    }
    const upper = elbow.clone().sub(shoulder);
    const [r1, r2] = [off(J.shoulder, J.elbow, m), off(J.elbow, J.wrist, m)];
    const bendRest = r1.clone().cross(r2);
    const bend = upper.clone().cross(fore);
    const qArm = orient(r1, bendRest, upper, bend, new THREE.Quaternion());
    const qFore = orient(r2, bendRest, fore, bend, new THREE.Quaternion());
    set('clav', m, clav, qClav);
    set('arm', m, shoulder, qArm);
    set('armUp', m, shoulder, qClav.clone().slerp(qArm, 0.5));
    set('elbow', m, elbow, qArm.clone().slerp(qFore, 0.5));
    set('fore', m, elbow, qFore);
    set('foreTwist', m, elbow, qFore.clone().slerp(qHand, 0.5));
    set('hand', m, wrist, qHand);
  }

  // Vest, helmet and glasses are the body itself, a little thicker and in other colours.
  const g = model.geometry;
  const P = g.attributes.position as THREE.BufferAttribute;
  const N = g.attributes.normal as THREE.BufferAttribute;
  const I = g.attributes.skinIndex;
  const W = g.attributes.skinWeight;
  const count = P.count;
  const trunk = new Set(['spine', 'chest', 'clav', 'pelvis'].flatMap((b) => [1, -1].map((m) => boneIndex(b as BodyBone, m as 1 | -1))));
  const headBone = boneIndex('head');
  const paint = Object.fromEntries(['suit', 'vest', 'helmet', 'lens', 'skin'].map((k) => [k, new THREE.Color(PAINT[k as keyof typeof PAINT])]));
  const colors: (THREE.Color | null)[] = [];
  const out = new Float32Array(3 * count);
  const nor = new Float32Array(3 * count);
  const [p, n, a, d] = [v(), v(), v(), v()];
  const m4 = v();
  // Each hand as it closes on a shaft: the left one now, the right one after the change.
  model.hold(1);
  const left = [P.array.slice(), N.array.slice()];
  model.hold(-1);
  for (let i = 0; i < count; i++) {
    if (P.getX(i) > 0) {
      p.fromArray(left[0], 3 * i);
      n.fromArray(left[1], 3 * i);
    } else {
      p.fromBufferAttribute(P, i);
      n.fromBufferAttribute(N, i);
    }
    const main = I.getX(i);
    const up = p.y - J.head.y;
    let c: THREE.Color | null = null;
    let thick = 0;
    if (trunk.has(main) && p.y > 0.98 && p.y < 1.47 && Math.abs(p.x) < 0.2) {
      c = paint.vest;
      thick = 0.022;
    } else if (main === headBone && (up > 0.085 || (up > -0.02 && p.z < J.head.z - 0.005))) {
      c = paint.helmet;
      thick = 0.024;
    } else if (main === headBone && up > 0.03 && p.z > J.head.z + 0.045) {
      c = paint.lens;
      thick = 0.012;
    }
    colors.push(c);
    p.addScaledVector(n, thick);
    a.set(0, 0, 0);
    m4.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = W.getComponent(i, k);
      if (!w) continue;
      const b = I.getComponent(i, k);
      a.addScaledVector(d.copy(p).sub(model.pivots[b]).applyQuaternion(rot[b]).add(pos[b]), w);
      m4.addScaledVector(d.copy(n).applyQuaternion(rot[b]), w);
    }
    a.toArray(out, 3 * i);
    m4.normalize().toArray(nor, 3 * i);
  }
  const posed = new THREE.BufferGeometry();
  posed.setAttribute('position', new THREE.BufferAttribute(out, 3));
  posed.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  posed.setIndex(g.index);
  s.add(posed, (i, corner) => colors[i] ?? (corner < 6 * SKIN_FROM[1] ? paint.suit : paint.skin));
  g.dispose();
}

/** What is drawn of the state of the ski between two steps. */
export type SkiPose = Pick<JetSki, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'roll'>;

export class SkiRig {
  readonly group = new THREE.Group();
  private readonly craft: THREE.Mesh;
  private readonly rope: THREE.Mesh;
  private readonly handle: THREE.Mesh;
  private readonly line: THREE.BufferAttribute;
  /** The free end of the rope, dragged along behind the ski. */
  private readonly end = new THREE.Vector3(Number.NaN, 0, 0);
  private astern = 0;
  /** Where the rope is made fast, in the world. */
  readonly pylon = new THREE.Vector3();

  constructor(detail: Pick<Detail, 'folds'>) {
    const s = new Shape();
    craft(s);
    pilot(s);
    const mat = detail.folds
      ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.2, side: THREE.DoubleSide })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide });
    this.craft = new THREE.Mesh(s.build(), mat);
    const rope = new THREE.BufferGeometry();
    this.line = new THREE.BufferAttribute(new Float32Array(9 * (SEGMENTS + 1)), 3).setUsage(THREE.DynamicDrawUsage);
    rope.setAttribute('position', this.line);
    const idx: number[] = [];
    for (let i = 0; i < SEGMENTS; i++) {
      for (let k = 0; k < 3; k++) {
        const [a, b] = [3 * i + k, 3 * i + ((k + 1) % 3)];
        idx.push(a, b, a + 3, b, b + 3, a + 3);
      }
    }
    rope.setIndex(idx);
    // Too thin for light and shade.
    this.rope = new THREE.Mesh(rope, new THREE.MeshBasicMaterial({ color: '#d9c33a' }));
    this.rope.frustumCulled = false;
    const bar = new THREE.CylinderGeometry(0.016, 0.016, 0.34, 7).rotateZ(Math.PI / 2);
    this.handle = new THREE.Mesh(bar, new THREE.MeshStandardMaterial({ color: '#20262a', roughness: 0.7 }));
    this.group.add(this.craft, this.rope, this.handle);
  }

  clear(): void {
    this.end.x = Number.NaN;
  }

  /** The ski where it is now, a little out of the chop. */
  place(p: SkiPose): void {
    const g = this.craft;
    g.position.set(p.x, p.y + 0.06, p.z);
    g.rotation.set(0, 0, 0);
    g.rotateY(p.heading);
    g.rotateX(-p.pitch);
    g.rotateZ(-p.roll);
    this.astern = p.heading + Math.PI;
    this.pylon.set(...PYLON).applyQuaternion(g.quaternion).add(g.position);
  }

  /** The rope to the hand that holds it, or dragged through the water. `sea` is the height of the water at a point. */
  string(hand: { at: THREE.Vector3; bar: THREE.Vector3 } | null, sea: (x: number, z: number) => number): void {
    const { end, pylon, line } = this;
    if (hand) end.copy(hand.at);
    else {
      if (!Number.isFinite(end.x)) end.copy(pylon).add(_a.set(Math.sin(this.astern), 0, Math.cos(this.astern)).multiplyScalar(0.6 * LENGTH));
      const d = Math.hypot(end.x - pylon.x, end.z - pylon.z);
      const k = d > LENGTH - 0.4 ? (LENGTH - 0.4) / d : 1;
      end.set(pylon.x + (end.x - pylon.x) * k, 0, pylon.z + (end.z - pylon.z) * k);
      // Never over the ski itself.
      const off = wrap(Math.atan2(end.x - pylon.x, end.z - pylon.z) - this.astern);
      if (Math.abs(off) > SWING) {
        const way = this.astern + Math.sign(off) * SWING;
        const r = Math.min(d, LENGTH - 0.4);
        end.set(pylon.x + r * Math.sin(way), 0, pylon.z + r * Math.cos(way));
      }
      end.y = sea(end.x, end.z) + 0.04;
    }
    const d = pylon.distanceTo(end);
    // What a flat arc of this length hangs through.
    const sag = Math.min(2.4, Math.sqrt(0.375 * LENGTH * Math.max(0, LENGTH - d)));
    const along = _a.subVectors(end, pylon).normalize();
    const side = _b.set(along.z, 0, -along.x).normalize();
    const up = _c.crossVectors(along, side);
    for (let i = 0; i <= SEGMENTS; i++) {
      const s = i / SEGMENTS;
      const p = _d.lerpVectors(pylon, end, s);
      if (sag > 0.12 && i > 0 && i < SEGMENTS) p.y = Math.max(p.y - 4 * sag * s * (1 - s), sea(p.x, p.z) + 0.02);
      for (let k = 0; k < 3; k++) {
        const a = (2 * Math.PI * k) / 3;
        const [u, v] = [THICK * Math.cos(a), THICK * Math.sin(a)];
        line.setXYZ(3 * i + k, p.x + side.x * u + up.x * v, p.y + side.y * u + up.y * v, p.z + side.z * u + up.z * v);
      }
    }
    line.needsUpdate = true;
    this.handle.position.copy(end);
    this.handle.quaternion.setFromUnitVectors(_a.set(1, 0, 0), hand ? hand.bar : side);
  }
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
