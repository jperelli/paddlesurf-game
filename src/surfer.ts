import * as THREE from 'three';
import { BONE_COUNT, boneIndex, buildBody, buildHair, hairMaterial, skinMaterial, suitMaterial, type BodyBone, type BodyModel } from './body';
import { BodyPaint } from './body-paint';
import { fitOf, shapeHead } from './face';
import { BOARDS, BODIES, DEFAULT_LOOK, FACES, PADDLES, type BoardSpec, type Look } from './looks';
import { Hull } from './hull';
import { Paddle } from './paddle';
import type { SurferPalette } from './palette';
import { DETAIL, type Detail } from './quality';

const UP = new THREE.Vector3(0, 1, 0);

/** Two-bone IK: joint position for a limb from a to c with segment lengths l1, l2 bending toward hint. */
export function joint(a: THREE.Vector3, c: THREE.Vector3, l1: number, l2: number, hint: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const dir = _v2.subVectors(c, a);
  let d = dir.length();
  const max = l1 + l2 - 0.01;
  if (d > max) {
    dir.multiplyScalar(max / d);
    c.copy(a).add(dir);
    d = max;
  }
  dir.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const perp = _v3.copy(hint).addScaledVector(dir, -hint.dot(dir));
  if (perp.lengthSq() < 1e-6) perp.set(0, 0, 1);
  perp.normalize();
  return out.copy(a).addScaledVector(dir, along).addScaledVector(perp, h);
}

const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

function approach(cur: number, target: number, k: number): number {
  return cur + (target - cur) * k;
}

function wrapAngle(a: number): number {
  return ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
}

/** Rotation that carries the rest pair (direction, side axis) onto the posed pair. */
export function orient(d0: THREE.Vector3, s0: THREE.Vector3, d1: THREE.Vector3, s1: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  frame(d0, s0, _m1);
  frame(d1, s1, _m2);
  return out.setFromRotationMatrix(_m2.multiply(_m1.transpose()));
}

function frame(d: THREE.Vector3, s: THREE.Vector3, m: THREE.Matrix4): void {
  _f1.copy(d).normalize();
  _f2.copy(s).addScaledVector(_f1, -s.dot(_f1)).normalize();
  _f3.crossVectors(_f1, _f2);
  m.makeBasis(_f1, _f2, _f3);
}

const _m1 = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _f1 = new THREE.Vector3();
const _f2 = new THREE.Vector3();
const _f3 = new THREE.Vector3();

/** The paddler from the photo: black full wetsuit, red SUP with orange nose and yellow tail, dark paddle. */
export class SurferRig {
  readonly group = new THREE.Group();
  private body = new THREE.Group();
  private board = new THREE.Group();
  readonly hull: Hull;
  private deckCanvas = document.createElement('canvas');
  private deckTex: THREE.CanvasTexture;
  private glossCanvas = document.createElement('canvas');
  private glossTex: THREE.CanvasTexture;
  private readonly paint: BodyPaint;
  readonly boardSpec: BoardSpec;
  private readonly model: BodyModel;
  private readonly bones: THREE.Bone[] = [];
  private readonly skeleton: THREE.Skeleton;
  private mats: {
    suit: THREE.MeshStandardMaterial;
    skin: THREE.MeshStandardMaterial;
    hair: THREE.MeshStandardMaterial;
    board: THREE.MeshPhysicalMaterial;
    fin: THREE.MeshStandardMaterial;
    paddle: THREE.MeshStandardMaterial;
  };
  private readonly paddleKind: Paddle;
  private paddle: THREE.Mesh;
  private paddleCanvas = document.createElement('canvas');
  private paddleTex: THREE.CanvasTexture;
  private paddleFinish = document.createElement('canvas');
  private paddleFinishTex: THREE.CanvasTexture;
  private painted = '';
  private paddleTimer = 0;
  /** The side of the hand on the shaft. */
  private held: 1 | -1 | 0 = 0;

  // Smoothed pose state.
  private yaw = 0;
  private hipY = 0.92;
  private hipZ = 0;
  private lean = 0.2;
  private twist = 0;
  private headYaw = 0;
  private headPitch = 0;
  private ragdoll = 0;
  private ragT = 0;
  private footL = new THREE.Vector3(-0.17, 0, 0.04);
  private footR = new THREE.Vector3(0.17, 0, -0.04);
  private toeL = 0;
  private toeR = 0;
  private grip = new THREE.Vector3(-0.2, 1.1, 0.2);
  private bladeTip = new THREE.Vector3(0.6, -0.2, 0.6);
  private kneeHint = new THREE.Vector3(0, 0, 1);

  constructor(palette: SurferPalette, look: Look = DEFAULT_LOOK, detail: Pick<Detail, 'riderSize' | 'folds'> = DETAIL.high) {
    const bs = BOARDS[look.board] ?? BOARDS[0];
    const fc = FACES[look.face] ?? FACES[0];
    this.boardSpec = bs;
    const build = BODIES[look.body] ? look.body : 0;
    const fit = look.facePhoto ? fitOf(look.facePhoto) : null;
    this.model = buildBody(build, fc.hair, fit ? (corners) => shapeHead(corners, fit) : undefined, fit?.parted);
    this.paint = new BodyPaint(look, this.model.geometry, detail.riderSize);
    const m = (c: string, rough = 0.6) => new THREE.MeshStandardMaterial({ color: c, roughness: rough });
    this.hull = new Hull(bs);
    this.deckCanvas.width = 512;
    this.deckCanvas.height = 1024;
    this.deckTex = new THREE.CanvasTexture(this.deckCanvas);
    this.deckTex.colorSpace = THREE.SRGBColorSpace;
    this.deckTex.anisotropy = 8;
    this.glossCanvas.width = 256;
    this.glossCanvas.height = 512;
    this.glossTex = new THREE.CanvasTexture(this.glossCanvas);
    this.paddleKind = new Paddle(PADDLES[look.paddle] ?? PADDLES[0]);
    this.paddleCanvas.width = 512 * detail.riderSize;
    this.paddleCanvas.height = 1024 * detail.riderSize;
    this.paddleTex = new THREE.CanvasTexture(this.paddleCanvas);
    this.paddleTex.colorSpace = THREE.SRGBColorSpace;
    this.paddleTex.anisotropy = 4;
    this.paddleFinish.width = 256 * detail.riderSize;
    this.paddleFinish.height = 512 * detail.riderSize;
    this.paddleFinishTex = new THREE.CanvasTexture(this.paddleFinish);
    this.mats = {
      suit: suitMaterial(this.paint.suit, this.paint.detail, detail.folds),
      skin: skinMaterial(this.paint.skin),
      hair: hairMaterial(this.paint.strands),
      board: new THREE.MeshPhysicalMaterial({ map: this.deckTex, roughnessMap: this.glossTex, clearcoat: 0.8, clearcoatMap: this.glossTex, clearcoatRoughness: 0.12 }),
      fin: m('#1d2328', 0.45),
      paddle: new THREE.MeshStandardMaterial({ map: this.paddleTex, roughness: 1, roughnessMap: this.paddleFinishTex, metalness: 1, metalnessMap: this.paddleFinishTex }),
    };

    this.board.add(new THREE.Mesh(this.hull.geometry(), this.mats.board));
    for (const fin of this.hull.finGeometries()) this.board.add(new THREE.Mesh(fin, this.mats.fin));

    const skin = new THREE.SkinnedMesh(this.model.geometry, [this.mats.suit, this.mats.skin]);
    skin.frustumCulled = false;
    const inverses: THREE.Matrix4[] = [];
    for (let i = 0; i < BONE_COUNT; i++) {
      const p = this.model.pivots[i];
      const bone = new THREE.Bone();
      bone.position.copy(p);
      this.bones.push(bone);
      inverses.push(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
      skin.add(bone);
    }
    this.skeleton = new THREE.Skeleton(this.bones, inverses);
    skin.bind(this.skeleton, new THREE.Matrix4());
    if (fc.hair !== null) this.bones[boneIndex('head')].add(new THREE.Mesh(buildHair(this.model, build, fc.hair, fit?.parted), this.mats.hair));

    this.paddle = new THREE.Mesh(this.paddleKind.geometry(), this.mats.paddle);
    this.body.add(skin, this.paddle);
    this.group.add(this.board, this.body);
    this.group.traverse((o) => {
      o.castShadow = true;
    });
    this.setPalette(palette);
    this.pose(0, 0, 0, 1);
  }

  /** Height of the deck under the feet. */
  private deckY(): number {
    return this.hull.deckY(0.15, this.body.position.z);
  }

  /** Where the tip of the paddle blade is in the world. */
  blade(out: THREE.Vector3): THREE.Vector3 {
    return this.body.localToWorld(out.copy(this.bladeTip));
  }

  setPalette(p: SurferPalette): void {
    this.paint.setPalette(p);
    this.mats.hair.color.set(p.hair);
    const colours = p.paddle + p.blade;
    if (this.painted !== colours) {
      const paint = () => {
        this.paddleKind.paint(this.paddleCanvas, this.paddleFinish, p);
        this.paddleTex.needsUpdate = this.paddleFinishTex.needsUpdate = true;
      };
      // While a colour is being dragged about, only where it stops counts.
      clearTimeout(this.paddleTimer);
      if (this.painted) this.paddleTimer = window.setTimeout(paint, 120);
      else paint();
      this.painted = colours;
    }
    this.hull.paint(this.deckCanvas, this.glossCanvas, p);
    this.deckTex.needsUpdate = this.glossTex.needsUpdate = true;
  }

  dispose(): void {
    clearTimeout(this.paddleTimer);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    for (const mat of Object.values(this.mats)) mat.dispose();
    this.skeleton.dispose();
    this.deckTex.dispose();
    this.glossTex.dispose();
    this.paddleTex.dispose();
    this.paddleFinishTex.dispose();
    this.paint.dispose();
  }

  private setBone(b: BodyBone, side: 1 | -1, p: THREE.Vector3, q: THREE.Quaternion): void {
    const bone = this.bones[boneIndex(b, side)];
    bone.position.copy(p);
    bone.quaternion.copy(q);
  }

  /** Where the tow rope leads (world), while its handle is held. */
  rope: THREE.Vector3 | null = null;
  /** The hand on that handle and the way its bar lies, in the world. */
  readonly towHand = { at: new THREE.Vector3(), bar: new THREE.Vector3(1, 0, 0) };

  /** Seconds since the last pose, so the body moves alike at every frame rate. */
  dt = 1 / 60;

  /** Rest offset from one joint to another, on the given side. */
  private offset(from: THREE.Vector3, to: THREE.Vector3, side: 1 | -1, out: THREE.Vector3): THREE.Vector3 {
    out.subVectors(to, from);
    out.x *= side;
    return out;
  }

  /**
   * @param stance fore/aft trim, -1 tail .. 1 nose
   * @param strokePhase paddling animation phase (radians), 0 to freeze
   * @param crouch 0..1 (riding)
   * @param side which rail the paddle (and, when riding, the surfer's chest) faces: +1 right, -1 left
   * @param lookYaw where the head looks, yaw relative to the board's nose (radians)
   * @param lookPitch head pitch, positive looks down
   * @param turn -1..1 turning input: shoulders wind into the turn, hips counter-rotate
   * @param idle seconds of standing around (0 = none): slow weight shifts and a paddle that swings a little
   */
  pose(stance: number, strokePhase: number, crouch: number, side: 1 | -1, lookYaw = 0, lookPitch = 0, turn = 0, idle = 0): void {
    const riding = strokePhase === 0 && crouch > 0;
    const k = 1 - Math.exp(-11.9 * this.dt);
    const kHead = 1 - Math.exp(-7.7 * this.dt);
    this.body.position.z = approach(this.body.position.z, stance * 0.45, k);
    const rag = this.ragdoll;
    if (rag === 0) this.body.position.y = this.deckY();
    const ra = this.ragT;

    let yaw: number;
    let hipY: number;
    let hipZ = -0.04;
    let lean: number;
    if (riding) {
      // Side-on surf stance: feet a good 60 cm apart over the stringer, the front one opened to the nose,
      // knees bent and tucked in, hips back over the heels, chest up, paddle skimming the face behind.
      yaw = side * (Math.PI / 2 - 0.3);
      hipY = 0.93 - 0.36 * crouch;
      hipZ = -0.06 - 0.12 * crouch;
      lean = 0.16 + 0.4 * crouch;
      const front = side === 1 ? this.footL : this.footR;
      const back = side === 1 ? this.footR : this.footL;
      front.set(-side * 0.31, 0, 0.1);
      back.set(side * 0.31, 0, -0.08);
      this.toeL = side === 1 ? -0.55 : -0.12;
      this.toeR = side === 1 ? 0.12 : 0.55;
      this.grip.set(-side * 0.32, hipY + 0.3, 0.46);
      this.bladeTip.set(side * 1.1, -0.1, 0.55);
      this.kneeHint.set(-side * 0.35, 0, 1);
    } else {
      yaw = 0;
      this.footL.set(-0.17, 0, 0.04);
      this.footR.set(0.17, 0, -0.04);
      this.toeL = -0.12;
      this.toeR = 0.12;
      this.kneeHint.set(0, 0, 1);
      if (strokePhase !== 0) {
        const c = Math.cos(strokePhase);
        const s = Math.sin(strokePhase);
        hipY = 0.88;
        hipZ = -0.07;
        lean = 0.32 + 0.14 * c;
        // The hands stay over each other outside the rail, and the blade comes out by the feet.
        this.grip.set(side * 0.1, 1.38 + 0.06 * c, 0.42 + 0.1 * c);
        this.bladeTip.set(side * 0.56, -0.4 + 0.22 * s, 0.4 + 0.65 * c);
      } else {
        const sway = idle > 0 ? Math.sin(0.9 * idle) : 0;
        const bob = idle > 0 ? Math.sin(1.7 * idle + 0.8) : 0;
        hipY = 0.925 - 0.015 * (1 - Math.cos(1.1 * idle)) * (idle > 0 ? 1 : 0);
        lean = 0.1 + 0.03 * sway;
        this.footL.set(-0.17 - 0.02 * sway, 0, 0.04);
        this.footR.set(0.17 - 0.02 * sway, 0, -0.04);
        this.grip.set(-side * 0.08 + 0.03 * sway, 1.27 + 0.02 * bob, 0.34 + 0.03 * sway);
        this.bladeTip.set(side * 0.62 + 0.05 * bob, -0.15 + 0.03 * sway, 0.62 + 0.08 * sway);
      }
    }
    const tow = rag > 0 ? null : this.rope;
    if (tow) {
      // Against the rope: weight back, and the paddle out of the way behind in the other hand.
      lean = 0.1;
      hipZ -= 0.1;
      this.grip.set(side * 0.02, hipY + 0.02, 0.4);
      this.bladeTip.set(side * 1.45, hipY - 0.12, 0.25);
    }
    // Weight shift: a step forward leans the chest over the nose, a step back sits into the tail.
    lean += 0.12 * stance;
    if (stance < 0) hipY += 0.06 * stance;
    if (rag > 0) {
      // Ragdoll: limbs flung out, paddle let go, everything loose and wobbling.
      yaw = this.yaw;
      hipY = 0.75 - 0.25 * rag;
      lean = 0.6 + 0.15 * Math.sin(2.1 * ra);
      this.footL.set(-0.45, 0.35 * rag, -0.35 + 0.1 * Math.sin(2 * ra));
      this.footR.set(0.4, 0.15 * rag, 0.4 + 0.1 * Math.cos(1.7 * ra));
      this.kneeHint.set(0, 1, 0.4);
      this.grip.set(-0.75, hipY + 0.55 + 0.1 * Math.sin(2.6 * ra), -0.25);
      this.bladeTip.set(0.8, hipY + 0.45, 0.45 + 0.1 * Math.sin(1.9 * ra));
    }
    this.yaw = approach(this.yaw, yaw, k);
    this.hipY = approach(this.hipY, hipY, k);
    this.hipZ = approach(this.hipZ, hipZ, k);
    this.lean = approach(this.lean, lean, k);
    this.twist = approach(this.twist, rag > 0 ? 0 : THREE.MathUtils.clamp(turn, -1, 1) * 0.45, k);
    this.body.rotation.y = this.yaw;

    // Trunk: most of the bend is in the hips, the back stays nearly straight, the shoulders wind against the hips.
    const J = this.model.joints;
    const reach = riding ? -0.18 * side : rag > 0 || strokePhase === 0 ? 0 : 0.22 * side * Math.cos(strokePhase);
    const hips = _p.hips.set(0, this.hipY, this.hipZ);
    const qPelvis = _q.pelvis.setFromEuler(_e.set(this.lean * 0.7, -0.4 * this.twist, 0, 'YXZ'));
    const qSpine = _q.spine.setFromEuler(_e.set(this.lean * 0.9, 0.1 * this.twist + 0.4 * reach, 0, 'YXZ'));
    const qChest = _q.chest.setFromEuler(_e.set(this.lean * 1.12, 0.9 * this.twist + reach, 0, 'YXZ'));
    const spine = _p.spine.subVectors(J.spine, J.pelvis).applyQuaternion(qPelvis).add(hips);
    const chest = _p.chest.subVectors(J.chest, J.spine).applyQuaternion(qSpine).add(spine);
    const neck = _p.neck.subVectors(J.neck, J.chest).applyQuaternion(qChest).add(chest);
    this.setBone('pelvis', 1, hips, qPelvis);
    this.setBone('spine', 1, spine, qSpine);
    this.setBone('chest', 1, chest, qChest);

    // Head: eyes on the wave, within what a neck can do; the neck takes up half of the turn.
    const wantYaw = rag > 0 ? 0.5 * Math.sin(1.7 * ra) : THREE.MathUtils.clamp(wrapAngle(lookYaw - this.yaw), -1.25, 1.25);
    const wantPitch = rag > 0 ? -0.5 * rag : -0.02 - 0.1 * crouch + lookPitch;
    this.headYaw = approach(this.headYaw, wantYaw, kHead);
    this.headPitch = approach(this.headPitch, wantPitch, kHead);
    const qHead = _q.head.setFromEuler(_e.set(this.headPitch, this.headYaw + 0.6 * this.twist, 0, 'YXZ'));
    const qNeck = _q.neck.copy(qChest).slerp(qHead, 0.5);
    this.setBone('neck', 1, neck, qNeck);
    this.setBone('head', 1, _p.tmp.subVectors(J.head, J.neck).applyQuaternion(qNeck).add(neck), qHead);

    // Legs.
    for (const s of [-1, 1] as const) {
      const foot = s === -1 ? this.footL : this.footR;
      const hip = this.offset(J.pelvis, J.hip, s, _p.hip).applyQuaternion(qPelvis).add(hips);
      const ankle = _p.ankle.set(foot.x, foot.y + J.ankle.y, foot.z);
      const hint = _p.hint.copy(this.kneeHint).addScaledVector(_p.tmp.set(s, 0, 0), riding ? 0.12 : 0.3);
      const knee = joint(hip, ankle, J.hip.distanceTo(J.knee), J.knee.distanceTo(J.ankle), hint, _p.knee);
      const thigh = _p.a.subVectors(knee, hip);
      const shin = _p.b.subVectors(ankle, knee);
      const axis = _p.axis.crossVectors(thigh, shin);
      const qLeg = orient(this.offset(J.hip, J.knee, s, _p.r), X, thigh, axis, _q.leg);
      const swing = _q.b.setFromUnitVectors(_p.r.normalize(), _p.tmp.copy(thigh).applyQuaternion(_q.inv.copy(qPelvis).invert()).normalize()).premultiply(qPelvis);
      this.setBone('leg', s, hip, qLeg);
      this.setBone('legUp', s, hip, swing.slerp(qLeg, 0.4));
      const qShin = orient(this.offset(J.knee, J.ankle, s, _p.r), X, shin, axis, _q.a);
      this.setBone('shin', s, knee, qShin);
      this.setBone('knee', s, knee, qLeg.slerp(qShin, 0.5));
      this.setBone('foot', s, ankle, _q.a.setFromEuler(_e.set(rag * 0.6, s === -1 ? this.toeL : this.toeR, 0)));
    }

    // Paddle: its local +y runs from the T-grip down the shaft to the blade, the grip bar lies across the body.
    const grip = this.grip;
    const dir = _p.dir.subVectors(this.bladeTip, grip).normalize();
    this.paddle.position.copy(grip);
    orient(UP, X, dir, X, this.paddle.quaternion);
    const bar = _p.bar.copy(X).applyQuaternion(this.paddle.quaternion);
    // The lower hand goes as far down the shaft as the arm allows.
    const lowShoulder = this.offset(J.chest, J.shoulder, side, _p.shoulder).applyQuaternion(qChest).add(chest);
    const reachable = J.shoulder.distanceTo(J.elbow) + J.elbow.distanceTo(J.wrist) + 0.04;
    const toShoulder = _p.tmp.subVectors(lowShoulder, grip);
    const near = toShoulder.dot(dir);
    const half = Math.sqrt(Math.max(0, reachable * reachable - toShoulder.lengthSq() + near * near));
    const lowHand = _p.lowHand.copy(grip).addScaledVector(dir, THREE.MathUtils.clamp(near + half, 0.3, 0.68));

    // Arms: the hand on the paddle side holds the shaft, the other one the handle.
    if (this.held !== side) {
      this.held = side;
      this.model.hold(side);
    }
    for (const s of [-1, 1] as const) {
      const low = s === side;
      const target = low ? lowHand : grip;
      const held = low ? J.grip : J.top;
      // The collar bone goes up and forward with the arm, or the shoulder would fold in on itself.
      const shoulder = this.offset(J.chest, J.shoulder, s, _p.shoulder).applyQuaternion(qChest).add(chest);
      const way = _p.tmp.subVectors(target, shoulder).normalize().applyQuaternion(_q.inv.copy(qChest).invert());
      const qClav = _q.clav.setFromEuler(_e.set(0, -s * 0.28 * Math.max(0, way.z), s * THREE.MathUtils.clamp(0.4 * (way.y + 0.4), -0.05, 0.42), 'YXZ')).premultiply(qChest);
      const clav = this.offset(J.chest, J.clav, s, _p.clav).applyQuaternion(qChest).add(chest);
      this.setBone('clav', s, clav, qClav);
      this.offset(J.clav, J.shoulder, s, shoulder).applyQuaternion(qClav).add(clav);
      // The arm on the rope reaches out along it, not quite straight.
      const pull = !low && tow ? this.body.worldToLocal(_p.pull.copy(tow)).sub(shoulder).normalize() : null;
      if (pull) {
        target.copy(shoulder).addScaledVector(pull, 0.56);
        target.y -= 0.1;
        _p.towBar.set(pull.z, 0, -pull.x).normalize();
      }
      // The elbow of the arm on the handle points out to the side, the other one down.
      const hint = low ? _p.hint.set(s * 0.8, -0.75, riding ? -0.35 : -0.3) : _p.hint.set(s, strokePhase !== 0 ? -0.4 : -0.45, -0.35);
      const upperLen = J.shoulder.distanceTo(J.elbow);
      const foreLen = J.elbow.distanceTo(J.wrist);
      const axis0 = _p.axis0.copy(low ? J.gripAxis : J.topAxis);
      axis0.x *= s;
      const along0 = this.offset(J.wrist, held, s, _p.along0);
      const axis1 = _p.axis.copy(low ? dir : pull ? _p.towBar : bar);
      if (!low && axis1.x * s < 0) axis1.negate();
      const qHand = _q.hand;
      const wrist = _p.hand.copy(target);
      const elbow = _p.elbow;
      const fore = _p.b.subVectors(target, shoulder);
      for (let it = 0; it < 3; it++) {
        // The fist closes on the shaft; around it, it turns to stay in line with the forearm.
        if (rag > 0) qHand.setFromUnitVectors(_p.tmp.copy(along0).normalize(), _p.tmp2.copy(fore).normalize());
        else if (low || pull) orient(axis0, along0, axis1, fore, qHand);
        else {
          // The palm pushes down on the handle; the wrist bends as far as wrists do, past that the hand tips over.
          const ahead = _p.r2.crossVectors(axis1, dir);
          const palm = _p.r3.copy(J.topPalm);
          palm.x *= s;
          if (_p.tmp.crossVectors(axis0, palm).dot(along0) < 0) ahead.negate();
          const bend = Math.atan2(_p.tmp.crossVectors(ahead, fore).dot(axis1), ahead.dot(fore));
          ahead.applyAxisAngle(axis1, Math.sign(bend) * Math.max(0, Math.abs(bend) - 0.75));
          orient(axis0, along0, axis1, ahead, qHand);
        }
        wrist.copy(target).sub(_p.tmp.copy(along0).applyQuaternion(qHand));
        if (low && rag === 0) {
          // Too far for this arm: the hand slides up the shaft, it never leaves it.
          const away = _p.tmp.subVectors(wrist, shoulder);
          const max = upperLen + foreLen - 0.015;
          if (away.lengthSq() > max * max) {
            const down = away.dot(dir);
            const slide = Math.sqrt(Math.max(0, max * max - away.lengthSq() + down * down)) - down;
            target.addScaledVector(dir, slide);
            wrist.addScaledVector(dir, slide);
          }
        }
        joint(shoulder, wrist, upperLen, foreLen, hint, elbow);
        fore.subVectors(wrist, elbow);
      }
      const upper = _p.a.subVectors(elbow, shoulder);
      const axis = _p.tmp2.crossVectors(upper, fore);
      const r1 = this.offset(J.shoulder, J.elbow, s, _p.r);
      const r2 = this.offset(J.elbow, J.wrist, s, _p.r2);
      const axisR = _p.r3.crossVectors(r1, r2);
      const qArm = orient(r1, axisR, upper, axis, _q.arm);
      this.setBone('arm', s, shoulder, qArm);
      const swing = _q.b.setFromUnitVectors(_p.tmp.copy(r1).normalize(), _p.tmp3.copy(upper).applyQuaternion(_q.inv.copy(qClav).invert()).normalize()).premultiply(qClav);
      this.setBone('armUp', s, shoulder, swing.slerp(qArm, 0.45));
      const qFore = orient(r2, axisR, fore, axis, _q.a);
      this.setBone('fore', s, elbow, qFore);
      this.setBone('elbow', s, elbow, qArm.slerp(qFore, 0.5));
      // The wrist's roll is spread along the forearm; its bend stays at the wrist.
      const roll = _q.b.copy(qHand).multiply(_q.inv.copy(qFore).invert());
      const f = _p.tmp.copy(fore).normalize();
      const tw = 2 * Math.atan2(roll.x * f.x + roll.y * f.y + roll.z * f.z, roll.w);
      this.setBone('foreTwist', s, elbow, _q.b.setFromAxisAngle(f, 0.6 * wrapAngle(tw)).multiply(qFore));
      this.setBone('hand', s, wrist, qHand);
      if (pull) {
        this.body.localToWorld(this.towHand.at.copy(wrist).add(_p.tmp.copy(along0).applyQuaternion(qHand)));
        this.towHand.bar.copy(axis1).transformDirection(this.body.matrixWorld);
      }
    }
    if (rag > 0) {
      // The paddle gets away and tumbles off to the side.
      this.paddle.position.add(_p.tmp2.set(1.4 * rag, -0.35 * rag + 0.05 * Math.sin(3 * ra), 0.6 * rag));
      this.paddle.rotateOnAxis(UP, 2.5 * ra);
      this.paddle.rotateX(0.9 * rag);
    }
  }

  /**
   * @param progress 0..1 how far into the fall
   * @param age seconds since the wipeout started (drives the tumbling and bobbing)
   */
  setWipeout(progress: number, age = progress): void {
    this.ragdoll = progress;
    this.ragT = age;
    const wob = progress * 0.15 * Math.sin(3.1 * age);
    this.body.rotation.set(-progress * 1.9 + wob, this.yaw + progress * 0.9, progress * 0.7 + 0.1 * progress * Math.sin(2.3 * age));
    this.body.position.y = this.deckY() - progress * 0.4 + 0.04 * progress * Math.sin(2 * age);
    this.body.position.x = progress * 1.3;
    this.board.rotation.z = progress * 0.9 + 0.08 * progress * Math.sin(2.7 * age);
    this.board.rotation.x = 0.15 * progress * Math.sin(1.9 * age);
  }

  resetWipeout(): void {
    this.ragdoll = 0;
    this.ragT = 0;
    this.body.rotation.set(0, this.yaw, 0);
    this.body.position.set(0, this.deckY(), this.body.position.z);
    this.board.rotation.set(0, 0, 0);
  }
}

const X = new THREE.Vector3(1, 0, 0);
const _e = new THREE.Euler();

const vecs = <K extends string>(...names: K[]) => Object.fromEntries(names.map((n) => [n, new THREE.Vector3()])) as Record<K, THREE.Vector3>;
const quats = <K extends string>(...names: K[]) => Object.fromEntries(names.map((n) => [n, new THREE.Quaternion()])) as Record<K, THREE.Quaternion>;

const _p = vecs('hips', 'spine', 'chest', 'neck', 'hip', 'ankle', 'knee', 'clav', 'hint', 'shoulder', 'elbow', 'hand', 'lowHand', 'dir', 'bar', 'axis', 'axis0', 'along0', 'a', 'b', 'r', 'r2', 'r3', 'tmp', 'tmp2', 'tmp3', 'pull', 'towBar');
const _q = quats('pelvis', 'spine', 'chest', 'neck', 'head', 'clav', 'arm', 'leg', 'hand', 'a', 'b', 'inv');
