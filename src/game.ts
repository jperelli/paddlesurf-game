import * as THREE from 'three';
import { Input } from './input';
import { Sea } from './sea';
import { SkyDome } from './sky';
import { WAKE_SIZE, Wake } from './wake';
import { Spray } from './spray';
import { SurferRig } from './surfer';
import { SkiRig, type SkiPose } from './skirig';
import { Film, onFilm } from './film';
import { lookKey } from './looks';
import { STEP, crestAt, newColumn, peelLabel, peelSpeed, seaHeightAt, waveColumn } from './wave';
import { Sim, WIPEOUTS, wrap, type EndReason, type Ride, type SimEvent } from './sim';
import type { Board, Cause, Controls } from './board';
import type { SkiState } from './jetski';
import type { Spot, Surfer } from './roster';
import type { Hud } from './hud';
import { describeConditions, rollConditions, tideRising, type Conditions, type Preset } from './conditions';
import { newSessionCode, seedRng } from './rng';
import { DETAIL, rendererName, stepDown, type Quality } from './quality';
import { Adaptive } from './adaptive';
import { LensDrops } from './lens';
import { Remotes } from './remotes';
import { sunColor, sunElevation, sunLow } from './sky';
import { t as tr } from './i18n';

export type Phase = 'start' | 'waiting' | 'riding' | 'ended';

const HINTS_KEY = 'paddlesurf.hints.v2';
/** Set once the new steering has been explained. */
const STEER_KEY = 'paddlesurf.steer.v2';
/** Most fixed steps in one frame; slower machines than that run in slow motion. */
const MAX_STEPS = 6;
/** This far (m) inside the lineup with no wave about, R takes the paddler back out. */
const FAR_IN = 14;
/** Slope that is just enough to keep a board going. */
const RAMP_SLOPE = 0.16;
/** Online, this far (s) behind the session's clock the waves are run ahead with nobody on them. */
const CATCH_UP = 1.5;

interface EndInfo {
  reason: EndReason;
  points: number;
  t: number;
}

/** What the instruments on screen show; null leaves one out. */
export interface Gauges {
  /** Speed (m/s) over that of the wave, or over that of the breaking edge while riding, and the scale around it. */
  speed: { v: number; lo: number; hi: number; okLo: number; okHi: number; edge: boolean } | null;
  /** Height on the wave, 0 trough .. 1 crest, and the lowest height that is still steep enough. */
  ramp: { r: number; low: number } | null;
  /** 0 = safe, 1 = falling, and from what. */
  risk: { max: number; cause: Cause } | null;
  tip: string;
  /** Far inside with nothing coming: a key takes the paddler back out. */
  canReturn: boolean;
  /** The tow rope: in reach or on call, held, or held and time to let go. */
  rope: 'free' | 'held' | 'ready' | null;
}

/** The parts of the board's state that are drawn between two steps. */
type Pose = Pick<Board, 'x' | 'z' | 'y' | 'heading' | 'pitch' | 'roll' | 'lean'>;
const poseOf = (b: Pose): Pose => ({ x: b.x, z: b.z, y: b.y, heading: b.heading, pitch: b.pitch, roll: b.roll, lean: b.lean });

const skiPoseOf = (s: SkiPose): SkiPose => ({ x: s.x, y: s.y, z: s.z, heading: s.heading, pitch: s.pitch, roll: s.roll });

/** Extra height (m) of the board as drawn, against the chop. */
const FREEBOARD = 0.03;
const _v = new THREE.Vector3();

export class Game {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly input = new Input();
  readonly sim: Sim;
  readonly sea: Sea;
  private spray: Spray;
  rig: SurferRig;
  /** Built the first time a spot has a jet ski. */
  private ski: SkiRig | null = null;
  readonly film = new Film();
  private rigKey: string;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private skyDome: SkyDome;
  private wake = new Wake();
  /** The way the chest faces on the tow rope. */
  private stance: 1 | -1 = 1;
  /** Half strokes of the paddle so far. */
  private beat = -1;
  private hintGroup = new THREE.Group();
  private peakMarker: THREE.Group;
  private hintMat: THREE.MeshBasicMaterial;
  /** Lies on the water by the board and points where the wave pushes. */
  private pushArrow: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;

  phase: Phase = 'start';
  /** Start screen framing: a close-up of the surfer on the first step, the lineup on the spot step. */
  startView: 'surfer' | 'spot' = 'surfer';
  private idleT = 0;
  private camSnap = true;
  /** Time (s) of what is drawn: up to one step behind the simulation. */
  t = 0;
  conditions: Conditions = rollConditions();
  preset: Preset = 'random';
  seed = newSessionCode();
  spot: Spot;
  surfer: Surfer;
  /** Subtle peak/pocket markers, on unless turned off in Settings or with H. */
  hint = localStorage.getItem(HINTS_KEY) !== '0';

  /** The board as drawn, between the last two steps. */
  private pose: Pose;
  private before: Pose;
  private skiPose: SkiPose | null = null;
  private skiBefore: SkiPose | null = null;
  private lag = 0;
  /** Settings are open: everything stands still. */
  paused = false;
  /** An online session: the server's clock (ms) and when on it the waves began. Everyone's waves follow it. */
  online: { now: () => number; startAt: number } | null = null;
  /** The spot of the online room: no other can be put in its place. */
  lockedSpot: Spot | null = null;
  /** Where along the beach this player starts (m): online, everyone has a place. */
  lineupX = 0;
  /** The other players of an online session. */
  readonly others = new Remotes();
  /** Running the waves ahead to where the session is. */
  catchingUp = false;
  /** How the rider stands, as drawn last: what the others are sent. */
  private stand = { fore: 0, stroke: 0, crouch: 0, side: 1, carve: 0 };
  end: EndInfo | null = null;
  private total = 0;
  caught = 0;

  private camPos = new THREE.Vector3(0, 6.5, 15);
  private camLook = new THREE.Vector3(0, 0, -20);

  private hud: Hud;
  private lens: LensDrops;

  readonly quality: Quality;
  private readonly adaptive: Adaptive;
  private readonly col = newColumn();

  constructor(canvas: HTMLCanvasElement, spot: Spot, surfer: Surfer, hud: Hud, quality: Quality = 'high') {
    this.quality = quality;
    this.hud = hud;
    const lensCanvas = hud.root.querySelector<HTMLCanvasElement>('#hud-lens');
    if (!lensCanvas) throw new Error('lens canvas missing');
    const detail = DETAIL[quality];
    this.lens = new LensDrops(lensCanvas, detail.lensDrops);
    this.spot = spot;
    this.surfer = surfer;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: detail.antialias });
    const pixels = Math.min(window.devicePixelRatio, detail.pixelRatio);
    this.renderer.setPixelRatio(pixels);
    this.adaptive = new Adaptive(pixels, Math.min(pixels, detail.minPixelRatio), (l) => {
      this.renderer.setPixelRatio(l.pixelRatio);
      this.spray.density = l.spray;
      this.lens.on = l.lens;
      this.resize();
    }, () => {
      this.hud.flash(tr(stepDown(quality) ? 'This is a lot for this device: next time the water starts with less detail.' : 'This is a lot for this device: try a lower quality in Settings.'), 5000);
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.15, 1500);
    this.camera.position.copy(this.camPos);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x334455, 1.0);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff2dd, 1.7);
    this.scene.add(this.sun);
    this.skyDome = new SkyDome(this.renderer, detail.skySize);

    this.sea = new Sea(spot.water, detail, this.wake.texture);
    this.scene.add(this.sea.mesh, this.sea.lips, this.sea.floor, this.sea.beach);
    this.spray = new Spray(spot.water, detail);
    this.scene.add(this.spray.group);
    this.sim = new Sim(spot, this.conditions);
    this.pose = poseOf(this.sim.board);
    this.before = this.pose;
    this.spray.setConditions(this.conditions);

    this.rig = new SurferRig(surfer.palette, surfer.look, DETAIL[this.quality]);
    this.rigKey = lookKey(surfer.look);
    this.scene.add(this.rig.group, this.others.group);
    this.sea.setRider(this.rig.boardSpec, (z) => this.rig.hull.halfWidth(z), surfer.palette.board, surfer.palette.wetsuit);

    // Peak hint: two flat blue arrows above the peak, pointing along the crest to either pocket.
    const arrow = new THREE.Shape();
    arrow.moveTo(0, 0.28);
    arrow.lineTo(0.55, 0.28);
    arrow.lineTo(0.55, 0.55);
    arrow.lineTo(1.15, 0);
    arrow.lineTo(0.55, -0.55);
    arrow.lineTo(0.55, -0.28);
    arrow.lineTo(0, -0.28);
    arrow.closePath();
    const arrowGeo = new THREE.ShapeGeometry(arrow);
    this.hintMat = new THREE.MeshBasicMaterial({
      color: 0x3aa0ff,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const right = new THREE.Mesh(arrowGeo, this.hintMat);
    right.position.x = 0.35;
    const left = new THREE.Mesh(arrowGeo, this.hintMat);
    left.position.x = -0.35;
    left.rotation.y = Math.PI;
    this.peakMarker = new THREE.Group();
    this.peakMarker.add(left, right);
    this.peakMarker.scale.setScalar(1.6);
    this.hintGroup.add(this.peakMarker);
    this.scene.add(this.hintGroup);

    const flat = arrowGeo.clone().translate(1.9, 0, 0).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2);
    this.pushArrow = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    this.pushArrow.renderOrder = 5;
    this.scene.add(this.pushArrow);

    this.applySpot(spot);
    this.resize();
    onFilm(this.scene);
    // Builds every shader now, those of things still hidden too, not when the first wave breaks.
    this.renderer.compile(this.scene, this.camera);
    window.addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.lens.resize(w, h);
    this.camera.aspect = w / h;
    // Portrait phones: shift the frame up so the surfer sits above the on-screen controls.
    if (h > w) this.camera.setViewOffset(w, h, 0, h * 0.13, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  get score(): number {
    return this.total;
  }

  get ride(): Ride | null {
    return this.sim.ride;
  }

  applySpot(spot: Spot): void {
    if (this.lockedSpot && spot !== this.lockedSpot) return;
    const moved = spot !== this.spot;
    this.spot = spot;
    const { sim } = this;
    sim.waves.setSpot(spot);
    this.sea.setSpot(sim.waves.bed, sim.waves.spawnZ, sim.waves.breakZ);
    if (spot.tow && !this.ski) {
      this.ski = new SkiRig(DETAIL[this.quality]);
      onFilm(this.ski.group);
      this.scene.add(this.ski.group);
    }
    if (moved) {
      sim.waves.reset(this.conditions);
      this.sea.patches.clear();
      this.toLineup(0);
    }
    this.sea.setPalette(spot.water);
    this.spray.setPalette(spot.water);
    this.applyLight();
    if (moved && this.phase !== 'start') {
      // Another beach is another run.
      this.hud.hideEnd();
      this.start();
    }
  }

  /** Sky, sun and ambient for the current spot at the session's time of day. */
  private applyLight(): void {
    const hour = this.conditions.hour;
    this.sea.setSky(this.skyDome.apply(this.spot.water, this.scene, this.sun, hour));
    const low = sunLow(hour);
    const up = Math.sin(THREE.MathUtils.degToRad(sunElevation(hour)));
    const sky = new THREE.Color(this.spot.water.sky);
    this.hemi.color.set(sky).lerp(new THREE.Color(0xffffff), 0.5 - 0.3 * low);
    this.hemi.groundColor.set(this.spot.water.deep).multiplyScalar(0.7);
    this.hemi.intensity = 0.5 + 0.2 * up;
    this.renderer.toneMappingExposure = 1.05 * (0.9 + 0.15 * up);
    this.sea.setSun(this.skyDome.sunDir, sunColor(hour), low);
    this.sea.setHaze(this.skyDome.horizon, this.skyDome.far, low);
    this.film.setSun(sunColor(hour), low);
  }

  applySurfer(surfer: Surfer): void {
    this.surfer = surfer;
    const key = lookKey(surfer.look);
    if (key !== this.rigKey) {
      const old = this.rig;
      this.scene.remove(old.group);
      old.dispose();
      this.rig = new SurferRig(surfer.palette, surfer.look, DETAIL[this.quality]);
      this.rig.group.position.copy(old.group.position);
      this.rig.group.quaternion.copy(old.group.quaternion);
      onFilm(this.rig.group);
      this.scene.add(this.rig.group);
      this.rigKey = key;
    } else {
      this.rig.setPalette(surfer.palette);
    }
    this.sea.setRider(this.rig.boardSpec, (z) => this.rig.hull.halfWidth(z), surfer.palette.board, surfer.palette.wetsuit);
  }

  start(): void {
    this.phase = 'waiting';
    seedRng(`${this.seed}:${this.spot.name}:${this.preset}`);
    this.conditions = rollConditions(this.preset);
    this.sim.start(this.conditions);
    this.sim.events.length = 0;
    this.sea.patches.clear();
    this.lens.clear();
    this.applyLight();
    this.spray.setConditions(this.conditions);
    this.total = 0;
    this.caught = 0;
    this.end = null;
    this.toLineup(this.lineupX);
    if (localStorage.getItem(STEER_KEY)) {
      this.hud.flash(tr('Paddle into position and wait for the set. Today: {conds} · session {seed}.', { conds: describeConditions(this.conditions), seed: this.seed }), 6000);
    } else {
      localStorage.setItem(STEER_KEY, '1');
      this.hud.flash(tr(
          byTouch()
            ? 'Stick left or right turns the board to your own left or right, up paddles, POWER paddles hard. Face the beach when the wave comes and match its speed.'
            : '← → turn the board to your own left or right, ↑ paddles, Space paddles hard. Face the beach when the wave comes and match its speed.',
        ), 11000);
    }
  }

  /** Back to the start screen (from settings); the next paddle-out starts a fresh run. */
  toStart(): void {
    this.phase = 'start';
    this.startView = 'surfer';
    this.sim.live = false;
    this.end = null;
    this.hud.hideEnd();
    this.toLineup(0);
  }

  private toLineup(x: number): void {
    this.sim.toLineup(x);
    this.rig.resetWipeout();
    this.wake.clear();
    this.lag = 0;
    this.before = this.pose = poseOf(this.sim.board);
    this.skiBefore = this.skiPose = this.sim.ski && skiPoseOf(this.sim.ski);
    this.ski?.clear();
  }

  update(dt: number): void {
    if (this.phase === 'waiting' || this.phase === 'riding') this.adaptive.frame(1000 * dt);
    dt = this.paused && this.phase !== 'start' && !this.online ? 0 : Math.min(dt, MAX_STEPS * STEP);
    const input = this.input;
    if (input.wasPressed('KeyH')) this.setHint(!this.hint);
    if (input.wasPressed('KeyR') && this.canReturn()) {
      this.toLineup(this.backAt());
      this.hud.flash(tr('Back in the lineup.'), 2500);
    }

    if (this.phase === 'waiting' && !this.paused) {
      // A tap anywhere takes the rope and lets it go; so does the key that otherwise paddles hard, once the hands are full.
      const held = this.sim.ski?.held;
      if (input.wasPressed('KeyT') || input.wasPressed('Tap') || (held && input.wasPressed('Space'))) this.sim.tapRope();
    }

    this.simulate(dt);
    const { sim } = this;
    const waves = sim.waves.waves;
    const p = this.pose;
    if (this.phase === 'start') this.idleT += dt;
    else if (this.phase === 'ended') this.updateEnded();

    const speed = this.phase === 'start' ? 0 : sim.board.V;
    this.stirWater(speed, dt);
    this.sea.update(waves, this.t, p.x, p.z, dt, {
      x: this.conditions.current + 0.04 * this.conditions.windX,
      z: 0.04 * this.conditions.windZ,
    });
    this.skyDome.update(this.t);
    this.spray.update(waves, p.x, dt, this.camPos);
    if (this.spray.lensHits > 0) this.lens.splash(Math.min(4, this.spray.lensHits));
    this.placeRig(dt);
    this.others.update(this.t, dt);
    this.updateHints();
    this.updateCamera(dt);
    this.spray.setSun(this.sea.setCamera(this.camera), sunColor(this.conditions.hour));
    this.lens.update(dt);
    this.film.update(this.renderer, this.camera, this.skyDome.sunDir, dt);
    this.renderer.render(this.scene, this.camera);
    this.lens.draw();
    input.endFrame();
  }

  /** Runs the simulation in whole steps and works out where between the last two the picture lies. */
  private simulate(dt: number): void {
    const { sim } = this;
    const ctl = this.controls();
    // What is left over from last time, less this frame: how far the simulation has to go.
    let behind = dt - this.lag;
    const on = this.phase === 'start' ? null : this.online;
    if (on) {
      // The waves follow the session's clock, not this machine's frames.
      const target = (on.now() - on.startAt) / 1000;
      if (target - sim.t > CATCH_UP) {
        this.catchingUp = true;
        const until = performance.now() + 12;
        while (target - sim.t > STEP && performance.now() < until) sim.skip();
      }
      if (this.catchingUp) {
        this.lag = 0;
        this.t = sim.t;
        if (target - sim.t > CATCH_UP) return;
        this.catchingUp = false;
        if (this.phase !== 'ended') {
          this.phase = 'waiting';
          this.toLineup(this.lineupX);
        }
      }
      behind = target - sim.t;
    }
    while (behind > 1e-9) {
      this.before = poseOf(sim.board);
      this.skiBefore = sim.ski && skiPoseOf(sim.ski);
      if (this.phase === 'start') sim.idle();
      else sim.step(ctl);
      behind -= STEP;
      for (const e of sim.events.splice(0)) this.tell(e);
    }
    this.lag = Math.min(STEP, Math.max(0, -behind));
    this.t = sim.t - this.lag;
    sim.waves.setLag(this.lag);
    const a = this.before;
    const b = sim.board;
    const k = 1 - this.lag / STEP;
    const mix = (p: number, q: number) => p + (q - p) * k;
    this.pose = {
      x: mix(a.x, b.x),
      z: mix(a.z, b.z),
      y: mix(a.y, b.y),
      heading: a.heading + wrap(b.heading - a.heading) * k,
      pitch: mix(a.pitch, b.pitch),
      roll: mix(a.roll, b.roll),
      lean: mix(a.lean, b.lean),
    };
    const [c, d] = [this.skiBefore, sim.ski];
    this.skiPose = c && d && {
      x: mix(c.x, d.x),
      y: mix(c.y, d.y),
      z: mix(c.z, d.z),
      heading: c.heading + wrap(d.heading - c.heading) * k,
      pitch: mix(c.pitch, d.pitch),
      roll: mix(c.roll, d.roll),
    };
  }

  private controls(): Controls {
    const input = this.input;
    if (this.phase !== 'waiting' && this.phase !== 'riding') return { turn: 0, fore: 0, power: false };
    // Always the rider's own left and right. Turning with the screen instead would swap the keys whenever
    // the board comes round to face the camera.
    return {
      turn: (input.isDown('ArrowRight') ? 1 : 0) - (input.isDown('ArrowLeft') ? 1 : 0),
      fore: (input.isDown('ArrowUp') ? 1 : 0) - (input.isDown('ArrowDown') ? 1 : 0),
      power: input.isDown('Space'),
    };
  }

  /** The key that turns the board to a heading: 1 right, -1 left. */
  private keyTo(heading: number): 1 | -1 {
    return wrap(heading - this.sim.board.heading) > 0 ? -1 : 1;
  }

  /** What just happened, in words. */
  private tell(e: SimEvent): void {
    if (e.kind === 'ride') {
      this.phase = 'riding';
      this.caught++;
      this.hud.flash(tr(e.dir === 1 ? 'Got it! Riding →' : 'Got it! Riding ←'), 2000);
    } else if (e.kind === 'missed') {
      if (this.phase === 'riding') {
        this.phase = 'waiting';
        this.caught--;
      }
      if (e.set) this.hud.flash(missed(e.why, e.short), 4000);
    } else if (e.kind === 'tow') {
      this.hud.flash(tr(TOW_WORDS[e.what]), 2500);
    } else {
      this.finish(e.reason);
    }
  }

  private finish(reason: EndReason): void {
    const { ride, board } = this.sim;
    const wipeout = WIPEOUTS.includes(reason);
    if (wipeout) this.lens.splash(9, true);
    const points = Math.round((ride?.points ?? 0) * 10 * (wipeout ? 0.5 : 1));
    this.total += points;
    board.fatigue = Math.min(1, board.fatigue + (wipeout ? 0.3 : 0.1));
    this.end = { reason, points, t: this.sim.t };
    this.phase = 'ended';
    this.hud.flash(tr(END_WORDS[reason]));
    const run = wipeout ? { waves: this.caught, points: this.total, spot: this.spot.name, seed: this.seed } : null;
    this.hud.showEnd(reason, points, ride?.time ?? 0, run);
  }

  private updateEnded(): void {
    const e = this.end;
    if (!e) return;
    const age = Math.max(0, this.t - e.t);
    if (WIPEOUTS.includes(e.reason)) this.rig.setWipeout(Math.min(1, age / 0.6), age);
    if (age > 1.2 && !this.paused && !this.hud.awaitingName && (this.input.anyPressed() || (this.hud.quickRestart && age > 2.5))) this.resetToLineup();
  }

  private resetToLineup(): void {
    if (this.end && WIPEOUTS.includes(this.end.reason)) {
      this.total = 0;
      this.caught = 0;
    }
    this.phase = 'waiting';
    this.end = null;
    this.hud.hideEnd();
    this.toLineup(this.backAt());
    this.sim.live = true;
    this.hud.flash(tr('Back in the lineup.'), 2500);
  }

  /** Where along the beach to sit again: near the peak of the next wave, or of the last one. */
  private backAt(): number {
    const w = this.sim.waves;
    const next = w.nextSetWave(0, this.sim.lineupZ);
    return THREE.MathUtils.clamp(next?.peakX ?? w.lastSetPeakX, -45, 45) + this.lineupX;
  }

  private canReturn(): boolean {
    const { board, lineupZ } = this.sim;
    return this.phase === 'waiting' && board.z > lineupZ + FAR_IN && !(board.water.wave && board.water.H > 0.45);
  }

  // ---------------------------------------------------------------- presentation

  /** Froth, spray and paddle splashes around the board. */
  private stirWater(speed: number, dt: number): void {
    const p = this.pose;
    const { boardSpec: hull } = this.rig;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const fallen = this.phase === 'ended' && this.end && WIPEOUTS.includes(this.end.reason) ? Math.min(1, Math.max(0, this.t - this.end.t) / 0.6) : 0;
    this.sea.setBoard({ ...p, y: p.y + FREEBOARD }, speed, 1 - fallen);
    this.wake.update(dt, p.x + fx * hull.tail, p.z + fz * hull.tail, 1.3 * hull.halfW, speed);
    const { board: b } = this.sim;
    // The rail that is dug in, over against the slope of the water, throws the most.
    const across = Math.atan(b.water.gx * fz - b.water.gz * fx);
    this.spray.board(p, this.rig.hull, speed, THREE.MathUtils.clamp(1.6 * (p.roll + across) + 0.8 * p.lean, -1, 1), dt);
    const beat = Math.floor(b.phase / Math.PI);
    const pulling = b.blade !== 'none' && b.blade !== 'brake' && this.phase !== 'start';
    if (pulling && beat !== this.beat) {
      const tip = this.rig.blade(_v);
      const y = seaHeightAt(this.sim.waves.waves, tip.x, tip.z, this.t);
      this.spray.splash(tip.x, y, tip.z, 0.8);
      this.wake.stir(tip.x, tip.z, 0.38, 0.75);
    }
    this.beat = pulling ? beat : -1;
    const { ski } = this.sim;
    const s = this.skiPose;
    if (!ski || !s || this.phase === 'start') return;
    this.spray.ski(s, ski.v, ski.gas, dt);
    const [sx, sz] = [s.x - 1.8 * Math.sin(s.heading), s.z - 1.8 * Math.cos(s.heading)];
    // Only the water around the board remembers its froth.
    if (dt > 0 && ski.v > 1 && Math.max(Math.abs(sx - p.x), Math.abs(sz - p.z)) < WAKE_SIZE / 2 - 1) this.wake.stir(sx, sz, 0.75, Math.min(1, 0.3 + ski.v / 12));
  }

  private placeRig(dt: number): void {
    const { board: b, ride } = this.sim;
    const p = this.pose;
    const g = this.rig.group;
    // A finger's width of extra freeboard keeps the drawn chop off the deck.
    g.position.set(p.x, p.y + FREEBOARD, p.z);
    g.rotation.set(0, 0, 0);
    g.rotateY(p.heading);
    g.rotateX(-p.pitch);
    g.rotateZ(-p.roll);

    const { ski } = this.sim;
    const s = this.skiPose;
    if (this.ski) this.ski.group.visible = !!s;
    if (this.ski && s) this.ski.place(s);
    this.rig.rope = ski?.held && this.ski ? this.ski.pylon : null;

    const riding = this.phase === 'riding';
    const paddling = (this.phase === 'waiting' || riding) && b.blade !== 'none' && b.blade !== 'brake';
    const stroke = paddling ? Math.max(1e-3, b.blade === 'back' ? -b.phase : b.phase) : 0;
    const carve = p.lean / 0.96;
    const crouch = riding || (this.phase === 'ended' && ride) ? Math.min(1, 0.55 + 0.35 * Math.abs(carve) + 0.25 * Math.max(0, b.load - 1)) : ski?.held ? 0.4 + 0.25 * b.planing : 0.5 * b.planing;
    // Eyes on the wave: down the line at the breaking section while riding, at the next set wave while waiting.
    let lookYaw = 0;
    let lookPitch = 0;
    if (ski?.held && s) {
      lookYaw = wrap(Math.atan2(s.x - p.x, s.z - p.z) - p.heading);
    } else if (riding && ride) {
      lookYaw = wrap(Math.atan2(ride.dir * 6, -3) - p.heading);
      lookPitch = -0.15;
    } else if (this.phase === 'waiting') {
      const next = this.sim.waves.nextSetWave(p.x, p.z);
      if (next) {
        lookYaw = wrap(Math.atan2(next.peakX - p.x, crestAt(next, p.x) - p.z) - p.heading);
        lookPitch = 0.05;
      }
    }
    let idle = 0;
    if (this.phase === 'start') {
      idle = this.idleT;
      // Eyes roughly on the preview camera (off the nose at about 0.48 rad), wandering a little.
      lookYaw = this.startView === 'surfer' ? 0.48 + 0.18 * Math.sin(0.37 * idle) : 0.3 * Math.sin(0.23 * idle);
      lookPitch = 0.04 * Math.sin(0.53 * idle);
    }
    // On the rope the chest faces the way the wave will be ridden.
    if (ski?.held && ski.state === 'whip') this.stance = -ski.side as 1 | -1;
    this.rig.dt = dt;
    const side = ski?.held ? this.stance : crouch > 0 && !paddling && ride ? (-ride.dir as 1 | -1) : b.side;
    this.stand = { fore: b.fore, stroke, crouch, side, carve };
    this.rig.pose(b.fore, stroke, crouch, side, lookYaw, lookPitch, carve, idle);
    if (this.ski && s) this.ski.string(this.rig.rope && this.rig.towHand, (x, z) => seaHeightAt(this.sim.waves.waves, x, z, this.t));
  }

  /** This player for the others of an online session: where the board is and how the rider stands (see `P` in remotes.ts). */
  snapshot(): number[] {
    const b = this.sim.board;
    const e = this.end;
    const fall = this.phase === 'ended' && e && WIPEOUTS.includes(e.reason) ? Math.max(0, this.sim.t - e.t) : -1;
    const st = this.stand;
    const points = this.total + (this.phase === 'riding' ? Math.round((this.ride?.points ?? 0) * 10) : 0);
    const r = (v: number) => Math.round(v * 1000) / 1000;
    return [r(this.sim.t), r(b.x), r(b.y), r(b.z), r(b.heading), r(b.pitch), r(b.roll), r(st.fore), r(st.stroke), r(st.crouch), st.side, r(st.carve), r(fall), points, this.caught, this.phase === 'riding' ? 1 : 0];
  }

  private gpu: string | null = null;

  /** For the ?frames graph: what this device is drawing with. */
  frameInfo(): string {
    const l = this.adaptive.level;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    return `${this.quality} · ${size.x}×${size.y} · px ${l.pixelRatio.toFixed(2)} of ${window.devicePixelRatio.toFixed(2)} · spray ${l.spray}${l.lens ? '' : ' · no lens'}\n${(this.gpu ??= rendererName())}`;
  }

  setHint(on: boolean): void {
    this.hint = on;
    localStorage.setItem(HINTS_KEY, on ? '1' : '0');
  }

  private updateHints(): void {
    this.updatePush();
    const w = this.hint && this.phase === 'waiting' ? this.sim.waves.nextSetWave(this.pose.x, this.pose.z) : undefined;
    this.hintGroup.visible = !!w;
    if (!w) return;
    const c = waveColumn(w, w.peakX, this.col);
    this.peakMarker.position.set(w.peakX, c.amp + 1.1, c.cz + c.D);
    this.peakMarker.children[0].visible = w.peel !== 1;
    this.peakMarker.children[1].visible = w.peel !== -1;
    // Slow fade in and out so the hint reads as a hint, not as part of the wave.
    this.hintMat.opacity = 0.12 + 0.38 * (0.5 + 0.5 * Math.sin(this.t * 2.4));
  }

  /** The push of the wave as an arrow on the water: long where it is steep, green where the board points along it. */
  private updatePush(): void {
    const b = this.sim.board;
    const slope = b.push / 9.81;
    const a = this.pushArrow;
    a.visible = this.hint && this.phase === 'waiting' && !!b.water.wave && b.water.front && b.water.H > 0.45 && slope > 0.05;
    if (!a.visible) return;
    const off = Math.abs(wrap(b.pushDir - this.pose.heading));
    const p = this.pose;
    a.position.set(p.x, p.y + 0.25, p.z);
    a.rotation.set(0, b.pushDir, 0);
    a.scale.setScalar(0.9);
    a.scale.z = 0.7 + 2.5 * Math.min(0.6, slope);
    a.material.color.set(off < 0.27 ? 0x4fe08a : off < 0.53 ? 0xffc04a : 0xff6a4a);
  }

  /** Readings for the instruments on screen. */
  gauges(): Gauges {
    const { board: b, ride, waves } = this.sim;
    const out: Gauges = { speed: null, ramp: null, risk: null, tip: '', canReturn: this.canReturn(), rope: null };
    if (this.phase !== 'waiting' && this.phase !== 'riding') return out;
    const { ski } = this.sim;
    if (ski && !ride) out.rope = !ski.held ? 'free' : ski.ready ? 'ready' : 'held';
    const o = b.water;
    let cause: Cause = 'balance';
    for (const k of Object.keys(b.risk) as Cause[]) if (b.risk[k] > b.risk[cause]) cause = k;
    out.risk = { max: Math.min(1, b.risk[cause]), cause };

    const on = o.wave && o.front && o.H > 0.45 ? o.wave : null;
    const lead = this.sim.lead();
    const near = on ?? waves.nextSetWave(b.x, b.z);
    if (ride && lead) {
      out.speed = { v: b.vx * ride.dir - peelSpeed(ride.wave, b.x), lo: -3, hi: 3, okLo: -0.6, okHi: 1.2, edge: true };
    } else if (near) {
      const c = waveColumn(near, b.x, this.col);
      if (b.z - c.cz < 45) out.speed = { v: b.vz - c.c, lo: -c.c - 1, hi: 2.5, okLo: -0.3, okHi: 1.5, edge: false };
    }
    if (on) {
      const c = waveColumn(on, b.x, this.col);
      // Down the front to where it gets too flat; S falls as sech², its slope is 2 k S sqrt(1 - S).
      let low = 1;
      for (let S = 0.66; S > 0.03; S -= 0.03) if (2 * c.kf * c.amp * S * Math.sqrt(1 - S) > RAMP_SLOPE) low = S;
      out.ramp = { r: o.r, low };
    }
    if (ski?.held && ski.ready) out.tip = tr(byTouch() ? 'NOW: let go!' : 'NOW: let go! (tap, T or Space)');
    else if (this.hint) out.tip = this.tip();
    return out;
  }

  /** The one thing to do next. */
  private tip(): string {
    const { board: b, ride, waves } = this.sim;
    if (ride) {
      if (Math.abs(b.heading) < 0.5 && ride.time > 0.5 && b.water.r < 0.75) return press(this.keyTo(1.2 * ride.dir), 'carve along the wave');
      if (b.water.r > 0.85) return press(this.keyTo(0), 'too high, turn down the face');
      if (b.water.r < 0.15 && b.water.front) return press(this.keyTo(2.2 * ride.dir), 'running out of ramp, turn back up');
      return '';
    }
    const { ski } = this.sim;
    if (ski?.held) return tr(TOW_TIPS[ski.state] ?? '');
    const o = b.water;
    if (o.wave?.isSet && o.front && o.r > 0.08 && b.z < 20) {
      if (Math.abs(wrap(b.pushDir - b.heading)) > 0.6) return press(this.keyTo(b.pushDir), 'point the board where the wave pushes');
      if (b.vz < o.c) return tr('It is pushing you: keep paddling');
      return '';
    }
    if (ski?.inReach(b) && !(o.wave?.isSet && o.H > 0.45)) return tr(byTouch() ? 'Tap: grab the rope of the jet ski' : 'Click or T: grab the rope of the jet ski');
    if (this.canReturn()) return tr(byTouch() ? 'Back out: to the lineup' : 'R: back to the lineup');
    const w = waves.nextSetWave(b.x, b.z);
    if (!w) return '';
    const c = waveColumn(w, b.x, this.col);
    const eta = (b.z - c.cz) / c.c;
    const side = w.peel || (b.x >= w.peakX ? 1 : -1);
    const dx = w.peakX + 4 * side - b.x;
    if (eta > 6) {
      if (b.z > this.sim.waitFor(w.height) + 7) return tr('A bigger one is coming: paddle further out');
      if (Math.abs(dx) < 7) return '';
      return tr(dx > 0 ? 'It will peak {n} m to the right →' : '← It will peak {n} m to the left', { n: Math.round(Math.abs(dx)) });
    }
    if (Math.abs(b.heading) > 0.5) return press(this.keyTo(0), 'here it comes, turn to face the beach');
    return eta < 3.2 ? tr(byTouch() ? 'Paddle hard: hold POWER' : 'Paddle hard: hold Space') : '';
  }

  private updateCamera(dt: number): void {
    const tp = new THREE.Vector3();
    const tl = new THREE.Vector3();
    const { ride, ski, board: b } = this.sim;
    const p = this.pose;
    const waves = this.sim.waves.waves;
    if (this.phase === 'riding' && ride) {
      // Chase from behind the board in the wave's frame (travel along the line plus up/down the face),
      // kept on the flats in front of the whitewater, looking into the face the way surf films are shot.
      const fx = Math.sin(p.heading);
      const fz = Math.cos(p.heading);
      tp.set(p.x - fx * 6, 0, p.z - fz * 7 + 1.5);
      const c = waveColumn(ride.wave, tp.x, this.col);
      tp.z = Math.max(tp.z, c.cz + c.D + 2.6 + 0.6 * Math.min(14, c.length) + 0.75 * ride.wave.height);
      tp.y = Math.max(p.y + 1.7, seaHeightAt(waves, tp.x, tp.z, this.t) + 2.2);
      // A narrow screen has no room to look ahead of the board.
      const lead = 1.4 * Math.min(1, this.camera.aspect);
      tl.set(p.x + fx * lead, p.y + 0.9, p.z + fz * lead);
      // Travel with the wave: the smoothing below must not let it catch up from behind.
      this.camPos.z += c.c * dt;
      this.camLook.z += c.c * dt;
    } else if (this.phase === 'ended' && ride) {
      tp.set(p.x - ride.dir * 13, 6, p.z + 12);
      tl.set(p.x, 0.5, p.z);
    } else if (this.phase === 'waiting' && ski?.held && (ski.state === 'whip' || ski.state === 'bail' || (ski.state === 'wait' && Math.cos(ski.heading) > 0))) {
      // Abeam of the ski, looking back along the rope at the rider and the wave coming up behind.
      const wide = Math.min(1, this.camera.aspect / 1.3);
      tp.set(p.x + ski.side * 9.5 * wide, 5, p.z + 17 + 6 * (1 - wide));
      tl.set(p.x + 0.4 * (ski.x - p.x), p.y + 1.4, p.z + 0.4 * (ski.z - p.z));
      this.camPos.x += b.vx * dt;
      this.camPos.z += b.vz * dt;
      this.camLook.x += b.vx * dt;
      this.camLook.z += b.vz * dt;
    } else if (this.phase === 'start' && this.startView === 'surfer') {
      // Three-quarter view from the front, knees up, the face near the top third so the pickers fit around it.
      const portrait = Math.max(1, 0.95 / this.camera.aspect);
      const dist = 2.1 * Math.pow(portrait, 0.6);
      const y = this.rig.group.position.y;
      tp.set(p.x - 0.5 * dist, y + 1.65, p.z - 0.95 * dist);
      tl.set(p.x + 0.04 * dist, y + 1.38 + 0.3 * (portrait - 1), p.z + 0.1);
    } else {
      tp.set(p.x, 6.5, p.z + 15);
      tl.set(p.x, -0.3, p.z - 26);
    }
    const riding = this.phase === 'riding';
    const k = this.camSnap ? 1 : 1 - Math.exp(-(riding ? 2.2 : 3) * dt);
    this.camSnap = false;
    this.camPos.lerp(tp, k);
    this.camLook.lerp(tl, riding ? 1 - Math.exp(-4 * dt) : k);
    // A wave going under the camera lifts it rather than swallowing it.
    this.camPos.y = Math.max(this.camPos.y, seaHeightAt(waves, this.camPos.x, this.camPos.z, this.t) + 0.9);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  /** Label for the HUD: what is coming. */
  setLabel(): string {
    const { board: b, ride, waves } = this.sim;
    if (ride) {
      const w = ride.wave;
      return tr('Riding set wave {i}/{n} · {h} m here', { i: w.setIndex, n: w.setSize, h: waveColumn(w, b.x, this.col).amp.toFixed(1) });
    }
    const tide = `${tr('tide')} ${tideRising(this.conditions, this.t) ? '↑' : '↓'}`;
    const next = waves.nextSetWave(b.x, b.z);
    if (next) {
      const dist = Math.round(b.z - crestAt(next, b.x));
      const kind = next.q < 0.2 ? tr('spilling') : next.q > 0.55 ? tr('hollow') : '';
      const extra = [kind, tide].filter(Boolean).join(' · ');
      return tr('Set wave {i}/{n} · {h} m · {peel} · {dist} m out · {extra}', { i: next.setIndex, n: next.setSize, h: next.height.toFixed(1), peel: peelLabel(next), dist, extra });
    }
    return `${tr(waves.modeLabel === 'set' ? 'Set wave on the way' : 'Lull. Small waves, the set is coming.')} · ${tide}`;
  }
}

const byTouch = () => document.body.classList.contains('touch-device');
/** What to do and the key for it. */
const press = (key: 1 | -1, what: string) => tr(byTouch() ? 'Stick {k}: {what}' : 'Press {k}: {what}', { k: key > 0 ? '→' : '←', what: tr(what) });

const TOW_TIPS: Partial<Record<SkiState, string>> = {
  out: 'Hold on: out to where the big ones stand up',
  wait: 'The pilot waits for a good one. Hold on',
  whip: 'Hold on until the wave carries you',
  bail: 'Too late for this one: let go, or hang on',
};

const TOW_WORDS: Record<Extract<SimEvent, { kind: 'tow' }>['what'], string> = {
  coming: 'The jet ski is on its way.',
  grab: 'You have the rope: hold on!',
  go: 'Good moment! Now ride it.',
  early: 'Too early: the wave was not carrying you yet.',
  late: 'Late! Steer away from the lip.',
  off: 'You let go of the rope.',
  torn: 'The rope was torn out of your hands.',
};

const END_WORDS: Record<EndReason, string> = {
  pearl: 'The nose dug in. Weight back on a steep drop.',
  rail: 'The rail dug in. Too much lean for that speed.',
  lip: 'The lip came down on you.',
  balance: 'You lost your balance.',
  overback: 'You went over the back. Wave lost.',
  faded: 'The wave faded out. Nice ride!',
  shore: 'All the way to the shore. Nice ride!',
};

function missed(why: Extract<SimEvent, { kind: 'missed' }>['why'], short: number): string {
  switch (why) {
    case 'small':
      return tr('Too small there to push you.');
    case 'flat':
      return tr('Too flat there: wait closer to the peak.');
    case 'aim':
      return tr('It pushed you sideways. Point the board where the wave goes.');
    case 'idle':
      return tr('It rolled under you. Paddle to match its speed.');
    case 'foam':
      return tr('Only foam left of it. Wait further out.');
    case 'let go':
      return tr('It let you go. Stay on the steep part.');
    case 'slow':
      return tr('So close: {n} km/h short of its speed.', { n: Math.max(1, Math.round(3.6 * short)) });
  }
}
