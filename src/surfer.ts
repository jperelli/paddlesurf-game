import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { BONE_COUNT, bodyMaterial, boneIndex, buildBody, buildHair, hairMaterial, type BodyBone, type BodyModel, type BodyUniforms } from './body';
import { BOARDS, BODIES, DEFAULT_LOOK, FACES, PADDLES, paintFace, type BoardSpec, type Look, type PaddleSpec } from './looks';
import type { SurferPalette } from './palette';

// Board (metres). Local +z is the nose, +x is the right rail.
const RAIL = 0.05;
const BOARD_CORE = 0.03;
const BOARD_THICK = BOARD_CORE + 2 * RAIL;

const SHAFT = 1.95;

const UP = new THREE.Vector3(0, 1, 0);

/** Two-bone IK: joint position for a limb from a to c with segment lengths l1, l2 bending toward hint. */
function joint(a: THREE.Vector3, c: THREE.Vector3, l1: number, l2: number, hint: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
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
function orient(d0: THREE.Vector3, s0: THREE.Vector3, d1: THREE.Vector3, s1: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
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

function paintPad(ctx: CanvasRenderingContext2D, W: number, H: number, y0: number, y1: number): void {
  ctx.fillStyle = 'rgba(210,210,200,0.9)';
  ctx.beginPath();
  ctx.roundRect(W * 0.14, H * y0, W * 0.72, H * (y1 - y0), W * 0.1);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,120,112,0.5)';
  ctx.lineWidth = W * 0.012;
  for (let i = 1; i < 8; i++) {
    const y = H * (y0 + ((y1 - y0) * i) / 8);
    ctx.beginPath();
    ctx.moveTo(W * 0.16, y);
    ctx.lineTo(W * 0.84, y);
    ctx.stroke();
  }
}

/** Deck designs: 0 the photo's board (orange nose, white stripes, yellow tail), 1 centre stripe, 2 colour blocks. */
export function paintDeck(ctx: CanvasRenderingContext2D, p: SurferPalette, design: number): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = p.board;
  ctx.fillRect(0, 0, W, H);
  if (design === 1) {
    ctx.fillStyle = p.boardNose;
    ctx.fillRect(W * 0.42, 0, W * 0.16, H);
    ctx.fillStyle = p.boardTail;
    ctx.fillRect(0, H * 0.84, W, H * 0.16);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = W * 0.015;
    ctx.strokeRect(W * 0.08, H * 0.05, W * 0.84, H * 0.9);
    paintPad(ctx, W, H, 0.38, 0.8);
    return;
  }
  if (design === 2) {
    ctx.fillStyle = p.boardNose;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, H * 0.22);
    ctx.lineTo(0, H * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = p.boardTail;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.78);
    ctx.lineTo(W, H * 0.7);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = W * 0.02;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.32);
    ctx.lineTo(W, H * 0.24);
    ctx.moveTo(0, H * 0.76);
    ctx.lineTo(W, H * 0.68);
    ctx.stroke();
    paintPad(ctx, W, H, 0.4, 0.74);
    return;
  }

  const nose = ctx.createLinearGradient(0, 0, 0, H * 0.4);
  nose.addColorStop(0, p.boardNose);
  nose.addColorStop(0.55, p.boardNose);
  nose.addColorStop(1, p.board);
  ctx.fillStyle = nose;
  ctx.fillRect(0, 0, W, H * 0.4);

  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = W * 0.045;
  for (let i = 0; i < 3; i++) {
    const y = H * (0.2 + i * 0.065);
    ctx.beginPath();
    ctx.moveTo(W * 0.1, y + W * 0.25);
    ctx.lineTo(W * 0.9, y - W * 0.25);
    ctx.stroke();
  }

  paintPad(ctx, W, H, 0.36, 0.76);

  const tail = ctx.createLinearGradient(0, H * 0.7, 0, H);
  tail.addColorStop(0, 'rgba(0,0,0,0)');
  tail.addColorStop(0.35, p.boardTail);
  tail.addColorStop(1, p.boardTail);
  ctx.fillStyle = tail;
  ctx.fillRect(0, H * 0.7, W, H * 0.3);
  ctx.fillStyle = p.board;
  ctx.beginPath();
  ctx.moveTo(W * 0.5, H * 0.72);
  ctx.lineTo(W * 0.68, H * 0.86);
  ctx.lineTo(W * 0.32, H * 0.86);
  ctx.closePath();
  ctx.fill();
}

/** Plan-shape outline (nose pointiness and tail shape from the spec); the bevel adds the rail back to full width. */
function boardOutline(b: BoardSpec): THREE.Shape {
  const w = b.halfW - RAIL;
  const N = b.nose;
  const T = b.tail;
  const p = b.pointy;
  const s = new THREE.Shape();
  const side = (sx: number) => {
    // from the widest tail point up to the nose tip
    s.bezierCurveTo(sx * w * (1.03 - 0.03 * p), N - (1.3 + 0.25 * p), sx * w * (0.62 - 0.34 * p), N - (0.02 + 0.5 * p), 0, N);
  };
  if (b.tailShape === 'squash') {
    s.moveTo(0, T);
    s.lineTo(w * 0.55, T);
    s.bezierCurveTo(w * 0.9, T + 0.04, w * 1.02, T + 0.45, w, T + 1.0);
    side(1);
    s.bezierCurveTo(-w * (0.62 - 0.34 * p), N - (0.02 + 0.5 * p), -w * (1.03 - 0.03 * p), N - (1.3 + 0.25 * p), -w, T + 1.0);
    s.bezierCurveTo(-w * 1.02, T + 0.45, -w * 0.9, T + 0.04, -w * 0.55, T);
    s.lineTo(0, T);
  } else if (b.tailShape === 'pin') {
    s.moveTo(0, T);
    s.bezierCurveTo(w * 0.25, T + 0.08, w * 0.98, T + 0.6, w, T + 1.1);
    side(1);
    s.bezierCurveTo(-w * (0.62 - 0.34 * p), N - (0.02 + 0.5 * p), -w * (1.03 - 0.03 * p), N - (1.3 + 0.25 * p), -w, T + 1.1);
    s.bezierCurveTo(-w * 0.98, T + 0.6, -w * 0.25, T + 0.08, 0, T);
  } else {
    s.moveTo(0, T);
    s.bezierCurveTo(w * 0.6, T, w * 1.02, T + 0.45, w, T + 1.0);
    side(1);
    s.bezierCurveTo(-w * (0.62 - 0.34 * p), N - (0.02 + 0.5 * p), -w * (1.03 - 0.03 * p), N - (1.3 + 0.25 * p), -w, T + 1.0);
    s.bezierCurveTo(-w * 1.02, T + 0.45, -w * 0.6, T, 0, T);
  }
  return s;
}

function boardGeometry(b: BoardSpec): THREE.BufferGeometry {
  let geo: THREE.BufferGeometry = new THREE.ExtrudeGeometry(boardOutline(b), {
    depth: BOARD_CORE,
    bevelEnabled: true,
    bevelSize: RAIL,
    bevelThickness: RAIL,
    bevelSegments: 6,
    curveSegments: 28,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, BOARD_CORE + RAIL, 0);
  geo = mergeVertices(geo, 1e-4);
  // Rocker: the nose and tail kick up a little.
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const nose = Math.max(0, (z - 0.4) / (b.nose - 0.4));
    const tail = Math.max(0, (-z - 0.7) / (-b.tail - 0.7));
    pos.setY(i, pos.getY(i) + b.rocker * (0.1 * nose * nose + 0.035 * tail * tail));
  }
  geo.computeVertexNormals();
  return geo;
}

/** Swept-back fin, built in (along-board, height) and turned to sit under the tail. */
function finGeometry(scale: number, x: number, z: number, toe: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.24, 0);
  s.lineTo(0.0, 0);
  s.bezierCurveTo(0.04, -0.1, 0.1, -0.18, 0.11, -0.25);
  s.bezierCurveTo(0.02, -0.21, -0.14, -0.12, -0.24, 0);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 12 });
  geo.scale(scale, scale, 1);
  geo.rotateY(Math.PI / 2 + toe);
  geo.translate(x - 0.01, 0.01, z);
  return geo;
}

function finGeometries(b: BoardSpec): THREE.BufferGeometry[] {
  const fins = [finGeometry(b.fins === 3 ? 0.85 : 1, 0, b.tail + 0.32, 0)];
  if (b.fins === 3) {
    fins.push(finGeometry(0.7, -b.halfW * 0.55, b.tail + 0.55, 0.08), finGeometry(0.7, b.halfW * 0.55, b.tail + 0.55, -0.08));
  }
  return fins;
}

/** Teardrop paddle blade in the paddle's local xy plane, +y running down the shaft. */
function bladeGeometry(pd: PaddleSpec): THREE.BufferGeometry {
  const L = pd.bladeLen;
  const k = pd.bladeW;
  const s = new THREE.Shape();
  s.moveTo(-0.025, 0);
  s.bezierCurveTo(-0.115 * k, 0.1, -0.12 * k, L * 0.65, -0.035 * k, L - 0.02);
  s.quadraticCurveTo(0, L + 0.01, 0.035 * k, L - 0.02);
  s.bezierCurveTo(0.12 * k, L * 0.65, 0.115 * k, 0.1, 0.025, 0);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 2, curveSegments: 14 });
  geo.translate(0, 0, -0.009);
  return geo;
}

/** The paddler from the photo: black full wetsuit, red SUP with orange nose and yellow tail, dark paddle. */
export class SurferRig {
  readonly group = new THREE.Group();
  private body = new THREE.Group();
  private board = new THREE.Group();
  private deckCanvas = document.createElement('canvas');
  private deckTex: THREE.CanvasTexture;
  private faceCanvas = document.createElement('canvas');
  private faceTex: THREE.CanvasTexture;
  private photo: HTMLImageElement | null = null;
  private readonly look: Look;
  private readonly boardSpec: BoardSpec;
  private readonly model: BodyModel;
  private readonly bones: THREE.Bone[] = [];
  private readonly skeleton: THREE.Skeleton;
  private readonly uniforms: BodyUniforms;
  private mats: {
    body: THREE.Material;
    hair: THREE.Material;
    board: THREE.MeshPhysicalMaterial;
    fin: THREE.MeshStandardMaterial;
    paddle: THREE.MeshStandardMaterial;
    blade: THREE.MeshStandardMaterial;
  };
  private paddle = new THREE.Group();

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

  constructor(palette: SurferPalette, look: Look = DEFAULT_LOOK) {
    this.look = look;
    const bs = BOARDS[look.board] ?? BOARDS[0];
    const pd = PADDLES[look.paddle] ?? PADDLES[0];
    const fc = FACES[look.face] ?? FACES[0];
    this.boardSpec = bs;
    this.model = buildBody(BODIES[look.body] ?? BODIES[0]);
    const m = (c: string, rough = 0.6) => new THREE.MeshStandardMaterial({ color: c, roughness: rough });
    this.deckCanvas.width = 128;
    this.deckCanvas.height = 512;
    this.deckTex = new THREE.CanvasTexture(this.deckCanvas);
    this.deckTex.colorSpace = THREE.SRGBColorSpace;
    this.deckTex.wrapS = THREE.ClampToEdgeWrapping;
    this.deckTex.wrapT = THREE.ClampToEdgeWrapping;
    this.deckTex.repeat.set(1 / (2 * bs.halfW + 0.06), 1 / (bs.nose - bs.tail));
    this.deckTex.offset.set((bs.halfW + 0.03) / (2 * bs.halfW + 0.06), -bs.tail / (bs.nose - bs.tail));
    this.faceCanvas.width = 256;
    this.faceCanvas.height = 256;
    this.faceTex = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTex.colorSpace = THREE.SRGBColorSpace;
    this.uniforms = {
      suit: { value: new THREE.Color() },
      skin: { value: new THREE.Color() },
      hair: { value: new THREE.Color() },
      face: { value: this.faceTex },
      scalp: { value: fc.hair ? 1 : 0 },
    };
    this.mats = {
      body: bodyMaterial(this.uniforms, this.model.joints),
      hair: hairMaterial(this.uniforms),
      board: new THREE.MeshPhysicalMaterial({ map: this.deckTex, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.18 }),
      fin: m('#1d2328', 0.45),
      paddle: m(palette.paddle, 0.45),
      blade: m(palette.blade, 0.35),
    };

    this.board.add(new THREE.Mesh(boardGeometry(bs), this.mats.board));
    for (const fin of finGeometries(bs)) this.board.add(new THREE.Mesh(fin, this.mats.fin));

    const skin = new THREE.SkinnedMesh(this.model.geometry, this.mats.body);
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
    if (fc.hair) this.bones[boneIndex('head')].add(new THREE.Mesh(buildHair(this.model, fc.hair), this.mats.hair));

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(pd.shaftR, pd.shaftR, SHAFT, 10), this.mats.paddle);
    shaft.position.y = SHAFT / 2;
    let grip: THREE.Mesh;
    if (pd.grip === 'palm') {
      grip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 14, 12), this.mats.paddle);
      grip.scale.set(1.5, 0.75, 1);
    } else {
      grip = new THREE.Mesh(new THREE.CylinderGeometry(pd.shaftR + 0.003, pd.shaftR + 0.003, 0.13, 10), this.mats.paddle);
      grip.rotation.z = Math.PI / 2;
    }
    const blade = new THREE.Mesh(bladeGeometry(pd), this.mats.blade);
    blade.position.y = SHAFT - 0.02;
    blade.rotation.x = 0.17;
    this.paddle.add(shaft, grip, blade);
    if (pd.collar) {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(pd.shaftR + 0.006, pd.shaftR + 0.006, 0.08, 10), this.mats.blade);
      collar.position.y = SHAFT * 0.42;
      this.paddle.add(collar);
    }
    if (look.facePhoto) {
      const img = new Image();
      img.onload = () => {
        this.photo = img;
        this.repaintFace();
      };
      img.src = look.facePhoto;
    }

    this.body.add(skin, this.paddle);
    this.body.position.y = BOARD_THICK;
    this.group.add(this.board, this.body);
    this.group.traverse((o) => {
      o.castShadow = true;
    });
    this.setPalette(palette);
    this.pose(0, 0, 0, 1);
  }

  setPalette(p: SurferPalette): void {
    this.uniforms.suit.value.set(p.wetsuit);
    this.uniforms.skin.value.set(p.skin);
    this.uniforms.hair.value.set(p.hair);
    this.mats.paddle.color.set(p.paddle);
    this.mats.blade.color.set(p.blade);
    paintDeck(this.deckCanvas.getContext('2d')!, p, this.boardSpec.deck);
    this.deckTex.needsUpdate = true;
    this.repaintFace();
  }

  private repaintFace(): void {
    paintFace(this.faceCanvas.getContext('2d', { willReadFrequently: true })!, this.look.face, this.uniforms.skin.value.getStyle(), this.uniforms.hair.value.getStyle(), this.photo);
    this.faceTex.needsUpdate = true;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    for (const mat of Object.values(this.mats)) mat.dispose();
    this.skeleton.dispose();
    this.deckTex.dispose();
    this.faceTex.dispose();
  }

  private setBone(b: BodyBone, side: 1 | -1, p: THREE.Vector3, q: THREE.Quaternion): void {
    const bone = this.bones[boneIndex(b, side)];
    bone.position.copy(p);
    bone.quaternion.copy(q);
  }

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
    const ra = this.ragT;

    let yaw: number;
    let hipY: number;
    let hipZ = -0.04;
    let lean: number;
    if (riding) {
      // Side-on surf stance: feet wide across the stringer, front foot opened to the nose, knees bent
      // and tucked in, hips back over the heels, chest forward, paddle skimming the face behind.
      yaw = side * (Math.PI / 2 - 0.3);
      hipY = 0.92 - 0.4 * crouch;
      hipZ = -0.06 - 0.12 * crouch;
      lean = 0.2 + 0.6 * crouch;
      const front = side === 1 ? this.footL : this.footR;
      const back = side === 1 ? this.footR : this.footL;
      front.set(-side * 0.38, 0, 0.12);
      back.set(side * 0.36, 0, -0.1);
      this.toeL = side === 1 ? -0.55 : 0.12;
      this.toeR = side === 1 ? -0.12 : 0.55;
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
        this.grip.set(-side * 0.06, 1.42 + 0.08 * c, 0.34 + 0.12 * c);
        this.bladeTip.set(side * 0.5, -0.4 + 0.22 * s, 0.3 + 0.75 * c);
      } else {
        const sway = idle > 0 ? Math.sin(0.9 * idle) : 0;
        const bob = idle > 0 ? Math.sin(1.7 * idle + 0.8) : 0;
        hipY = 0.925 - 0.015 * (1 - Math.cos(1.1 * idle)) * (idle > 0 ? 1 : 0);
        lean = 0.1 + 0.03 * sway;
        this.footL.set(-0.17 - 0.02 * sway, 0, 0.04);
        this.footR.set(0.17 - 0.02 * sway, 0, -0.04);
        this.grip.set(-side * 0.16 + 0.03 * sway, 1.12 + 0.02 * bob, 0.3 + 0.03 * sway);
        this.bladeTip.set(side * 0.62 + 0.05 * bob, -0.15 + 0.03 * sway, 0.62 + 0.08 * sway);
      }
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

    // Trunk: the bend is shared out from the hips to the chest, the shoulders wind against the hips.
    const J = this.model.joints;
    const reach = riding ? -0.18 * side : rag > 0 || strokePhase === 0 ? 0 : 0.22 * side * Math.cos(strokePhase);
    const hips = _p.hips.set(0, this.hipY, this.hipZ);
    const qPelvis = _q.pelvis.setFromEuler(_e.set(this.lean * 0.45, -0.4 * this.twist, 0, 'YXZ'));
    const qSpine = _q.spine.setFromEuler(_e.set(this.lean * 0.85, 0.1 * this.twist + 0.4 * reach, 0, 'YXZ'));
    const qChest = _q.chest.setFromEuler(_e.set(this.lean * 1.15, 0.9 * this.twist + reach, 0, 'YXZ'));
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
      const qLeg = orient(this.offset(J.hip, J.knee, s, _p.r), X, thigh, axis, _q.a);
      const swing = _q.b.setFromUnitVectors(_p.r.normalize(), _p.tmp.copy(thigh).applyQuaternion(_q.inv.copy(qPelvis).invert()).normalize()).premultiply(qPelvis);
      this.setBone('leg', s, hip, qLeg);
      this.setBone('legUp', s, hip, swing.slerp(qLeg, 0.4));
      this.setBone('shin', s, knee, orient(this.offset(J.knee, J.ankle, s, _p.r), X, shin, axis, _q.a));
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

    // Arms: the hand on the paddle side holds the shaft, the other one the grip.
    for (const s of [-1, 1] as const) {
      const shoulder = this.offset(J.chest, J.shoulder, s, _p.shoulder).applyQuaternion(qChest).add(chest);
      const low = s === side;
      const target = low ? lowHand : grip;
      const hint = _p.hint.set(s * 0.8, -0.75, riding ? -0.35 : -0.3);
      const upperLen = J.shoulder.distanceTo(J.elbow);
      const foreLen = J.elbow.distanceTo(J.wrist);
      const axis0 = _p.axis0.copy(J.gripAxis);
      axis0.x *= s;
      const along0 = this.offset(J.wrist, J.grip, s, _p.along0);
      const axis1 = _p.axis.copy(low ? dir : bar);
      if (!low && axis1.x * s < 0) axis1.negate();
      const qHand = _q.hand;
      const wrist = _p.hand.copy(target);
      const elbow = _p.elbow;
      const fore = _p.b.subVectors(target, shoulder);
      for (let it = 0; it < 3; it++) {
        // The fist closes on the shaft; around it, it turns to stay in line with the forearm.
        if (rag > 0) qHand.setFromUnitVectors(_p.tmp.copy(along0).normalize(), _p.tmp2.copy(fore).normalize());
        else orient(axis0, along0, axis1, fore, qHand);
        wrist.copy(target).sub(_p.tmp.copy(along0).applyQuaternion(qHand));
        joint(shoulder, wrist, upperLen, foreLen, hint, elbow);
        fore.subVectors(wrist, elbow);
      }
      const upper = _p.a.subVectors(elbow, shoulder);
      const axis = _p.tmp2.crossVectors(upper, fore);
      const r1 = this.offset(J.shoulder, J.elbow, s, _p.r);
      const r2 = this.offset(J.elbow, J.wrist, s, _p.r2);
      const axisR = _p.r3.crossVectors(r1, r2);
      const qArm = orient(r1, axisR, upper, axis, _q.a);
      this.setBone('arm', s, shoulder, qArm);
      const swing = _q.b.setFromUnitVectors(_p.tmp.copy(r1).normalize(), _p.tmp3.copy(upper).applyQuaternion(_q.inv.copy(qChest).invert()).normalize()).premultiply(qChest);
      this.setBone('armUp', s, shoulder, swing.slerp(qArm, 0.45));
      const qFore = orient(r2, axisR, fore, axis, _q.a);
      this.setBone('fore', s, elbow, qFore);
      // The wrist's roll is spread along the forearm; its bend stays at the wrist.
      const roll = _q.b.copy(qHand).multiply(_q.inv.copy(qFore).invert());
      const f = _p.tmp.copy(fore).normalize();
      const tw = 2 * Math.atan2(roll.x * f.x + roll.y * f.y + roll.z * f.z, roll.w);
      this.setBone('foreTwist', s, elbow, _q.b.setFromAxisAngle(f, 0.6 * wrapAngle(tw)).multiply(qFore));
      this.setBone('hand', s, wrist, qHand);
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
    this.body.position.y = BOARD_THICK - progress * 0.4 + 0.04 * progress * Math.sin(2 * age);
    this.body.position.x = progress * 1.3;
    this.board.rotation.z = progress * 0.9 + 0.08 * progress * Math.sin(2.7 * age);
    this.board.rotation.x = 0.15 * progress * Math.sin(1.9 * age);
  }

  resetWipeout(): void {
    this.ragdoll = 0;
    this.ragT = 0;
    this.body.rotation.set(0, this.yaw, 0);
    this.body.position.set(0, BOARD_THICK, this.body.position.z);
    this.board.rotation.set(0, 0, 0);
  }
}

const X = new THREE.Vector3(1, 0, 0);
const _e = new THREE.Euler();

const vecs = <K extends string>(...names: K[]) => Object.fromEntries(names.map((n) => [n, new THREE.Vector3()])) as Record<K, THREE.Vector3>;
const quats = <K extends string>(...names: K[]) => Object.fromEntries(names.map((n) => [n, new THREE.Quaternion()])) as Record<K, THREE.Quaternion>;

const _p = vecs('hips', 'spine', 'chest', 'neck', 'hip', 'ankle', 'knee', 'hint', 'shoulder', 'elbow', 'hand', 'lowHand', 'dir', 'bar', 'axis', 'axis0', 'along0', 'a', 'b', 'r', 'r2', 'r3', 'tmp', 'tmp2', 'tmp3');
const _q = quats('pelvis', 'spine', 'chest', 'neck', 'head', 'hand', 'a', 'b', 'inv');
