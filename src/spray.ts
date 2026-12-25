import * as THREE from 'three';
import type { Detail } from './quality';
import type { Hull } from './hull';
import { lipSection, newColumn, waveColumn, waveSection, type SeaPoint, type Wave } from './wave';
import type { WaterPalette } from './palette';
import type { Conditions } from './conditions';

/** Darts thrown along each crest per second, for a pool of FULL drops: about as many as it can hold. */
const DARTS = 10000;
const FULL = 4800;
/** Only the water this close (m) to the surfer throws spray, and half of the darts fall within this. */
const NEAR = 34;
const CLOSE = 13;
/** How long (s) the picture is exposed: fast drops leave a streak. */
const SHUTTER = 1 / 45;
/** Different splashes on the puff texture, side by side. */
const KINDS = 4;

/** A droplet, or, soft, a row of ragged splashes: a dense heart that comes apart into drops flung outwards. */
function sprayTexture(soft: boolean): THREE.Texture {
  const S = soft ? 128 : 64;
  const c = document.createElement('canvas');
  c.width = soft ? KINDS * S : S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  const blob = (x: number, y: number, r: number, stops: [number, number][]) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, alpha] of stops) g.addColorStop(at, `rgba(255,255,255,${alpha})`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  if (!soft) blob(32, 32, 32, [[0, 1], [0.42, 0.95], [0.62, 0.25], [1, 0]]);
  else {
    let seed = 4711;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < KINDS; k++) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(k * S, 0, S, S);
      ctx.clip();
      const mid = (k + 0.5) * S;
      for (let i = 0; i < 34; i++) {
        const a = 2 * Math.PI * rnd();
        const d = 0.24 * S * Math.sqrt(rnd());
        blob(mid + d * Math.cos(a), S / 2 + d * Math.sin(a), S * (0.05 + 0.1 * rnd()), [[0, 0.5], [0.5, 0.28], [1, 0]]);
      }
      // Fingers of drops, smaller and further apart the farther out.
      for (let f = 0; f < 15; f++) {
        const a = 2 * Math.PI * rnd();
        const far = 0.3 + 0.17 * rnd();
        for (let i = 0; i < 16; i++) {
          const t = i / 16 + 0.05 * rnd();
          const b = a + (rnd() - 0.5) * 0.35;
          const d = S * (0.12 + (far - 0.12) * t);
          blob(mid + d * Math.cos(b), S / 2 + d * Math.sin(b), S * (0.012 + 0.03 * (1 - t) * rnd()), [[0, 0.9], [0.5, 0.6], [1, 0]]);
        }
      }
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Sun direction and the light on the two sides of a cloud of spray, shared by all pools. */
const light = {
  uSunView: { value: new THREE.Vector3(0, 1, 0) },
  uSun: { value: new THREE.Color(0xffffff) },
  uShade: { value: new THREE.Color(0x9fb2c0) },
};

/** Fixed-size particle pool rendered as sprites. */
class SprayPool {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  /** Per particle: size and opacity, both changing over its life, and a number of its own. */
  private look: Float32Array;
  private born: Float32Array;
  private scale: Float32Array;
  private next = 0;
  private n: number;
  private readonly soft: boolean;

  /** Size in metres across; drops never get smaller than `least` pixels. */
  constructor(n: number, size: number, opacity: number, least: number, soft = false) {
    this.soft = soft;
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.born = new Float32Array(n);
    this.scale = new Float32Array(n);
    this.look = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -50;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('look', new THREE.BufferAttribute(this.look, 3));
    if (!soft) geo.setAttribute('vel', new THREE.BufferAttribute(this.vel, 3));
    const mat = new THREE.PointsMaterial({
      map: sprayTexture(soft),
      size,
      sizeAttenuation: true,
      transparent: true,
      depthWrite: false,
      opacity,
      color: '#ffffff',
    });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, light);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec3 look;\nvarying float vAlpha;\nvarying vec4 vTurn;${soft ? '' : '\nattribute vec3 vel;'}`)
        .replace(
          '#include <logdepthbuf_vertex>',
          soft
            ? /* glsl */ `#include <logdepthbuf_vertex>
	gl_PointSize *= look.x;
	float turn = 6.2832 * look.z;
	vTurn = vec4( cos( turn ), sin( turn ), floor( ${KINDS}.0 * fract( 7.0 * look.z ) ), 0.0 );
	// Clouds the camera is about to fly through thin out instead of filling the screen.
	vAlpha = look.y * smoothstep( 1.5, 6.0, - mvPosition.z );`
            : /* glsl */ `#include <logdepthbuf_vertex>
	// A drop is as wide as it is and as long as it flies while the shutter is open; close ones never balloon into blobs.
	float dots = size / ${size.toFixed(4)};
	float wide = clamp( gl_PointSize * look.x, ${least.toFixed(1)} * dots, 7.0 * dots );
	vec2 fly = ( modelViewMatrix * vec4( vel, 0.0 ) ).xy;
	float path = length( fly ) * ${SHUTTER.toFixed(4)} * gl_PointSize / ${size.toFixed(4)};
	float long_ = clamp( path, wide, 26.0 * dots );
	gl_PointSize = long_;
	fly = length( fly ) > 1e-3 ? normalize( fly ) : vec2( 0.0, 1.0 );
	vTurn = vec4( fly, long_ / wide, 0.0 );
	vAlpha = look.y / sqrt( long_ / wide );`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vAlpha;\nvarying vec4 vTurn;\nuniform vec3 uSunView;\nuniform vec3 uSun;\nuniform vec3 uShade;')
        .replace(
          '#include <map_particle_fragment>',
          soft
            ? /* glsl */ `
	vec2 at = gl_PointCoord - 0.5;
	vec2 uv = mat2( vTurn.x, vTurn.y, - vTurn.y, vTurn.x ) * at;
	uv = clamp( uv, -0.49, 0.49 ) + 0.5;
	diffuseColor.a *= texture2D( map, vec2( ( uv.x + vTurn.z ) / ${KINDS}.0, uv.y ) ).a * vAlpha;
	// As a ball of drops: bright where it faces the sun, and all through when the sun is behind it.
	vec3 n = vec3( 2.2 * at.x, - 2.2 * at.y, 0.6 );
	float lit = clamp( 0.55 + 0.6 * dot( normalize( n ), uSunView ) + 0.35 * max( 0.0, - uSunView.z ), 0.0, 1.0 );
	diffuseColor.rgb *= mix( uShade, uSun, lit );`
            : /* glsl */ `
	vec2 at = gl_PointCoord - 0.5;
	at.y = - at.y;
	vec2 uv = vec2( dot( at, vTurn.xy ), dot( at, vec2( - vTurn.y, vTurn.x ) ) * vTurn.z );
	if ( abs( uv.y ) > 0.5 ) discard;
	diffuseColor.a *= texture2D( map, uv + 0.5 ).a * vAlpha;
	diffuseColor.rgb *= uSun;`,
        );
    };
    mat.customProgramCacheKey = () => (soft ? 'puffs' : `drops${least}`);
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, scale = 1): void {
    const i = this.next;
    this.next = (i + 1) % this.n;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.life[i] = this.born[i] = life;
    this.scale[i] = scale;
    this.look[i * 3 + 2] = Math.random();
  }

  /** Droplets that flew into the camera during the last step. */
  hits = 0;

  /** Integrate: gravity plus air drag pulling the horizontal velocity toward the wind. */
  step(dt: number, gravity: number, wind: { x: number; z: number }, drag: number, cam: THREE.Vector3 | null = null): void {
    const { pos, vel, life, look } = this;
    const wk = Math.min(1, drag * dt);
    this.hits = 0;
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) continue;
      if (cam) {
        const dx = pos[i * 3] - cam.x;
        const dy = pos[i * 3 + 1] - cam.y;
        const dz = pos[i * 3 + 2] - cam.z;
        if (dx * dx + dy * dy + dz * dz < 2.2) {
          this.hits++;
          life[i] = 0;
          pos[i * 3 + 1] = -50;
          continue;
        }
      }
      life[i] -= dt;
      vel[i * 3 + 1] -= gravity * dt;
      vel[i * 3] += (wind.x - vel[i * 3]) * wk;
      vel[i * 3 + 2] += (wind.z - vel[i * 3 + 2]) * wk;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (life[i] <= 0) pos[i * 3 + 1] = -50;
      const age = 1 - Math.max(0, life[i]) / this.born[i];
      look[i * 3] = this.scale[i] * (this.soft ? 0.55 + 0.9 * age : 1 - 0.4 * age);
      look[i * 3 + 1] = this.soft ? Math.min(1, 8 * age) * (1 - age) : Math.min(1, 3 * (1 - age));
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.look.needsUpdate = true;
    if (!this.soft) this.points.geometry.attributes.vel.needsUpdate = true;
  }
}

/** White water in the air: where the lip lands, over the tumbling foam, and torn off the crest by the wind. */
export class Spray {
  readonly group = new THREE.Group();
  /** Coarse drops. */
  private drops: SprayPool;
  /** Fine spindrift torn off the crest by the wind. */
  private mist: SprayPool;
  /** Clouds of spray over the whitewater. */
  private puffs: SprayPool;
  private wind = { x: 0, z: 0 };
  private acc = 0;
  private boardAcc = 0;
  private skiAcc = 0;
  private readonly rate: number;
  /** Share of the spray that is born at all; the frame rate keeper turns it down. */
  density = 1;
  private readonly col = newColumn();
  private readonly pt: SeaPoint = { y: 0, z: 0 };

  constructor(palette: WaterPalette, detail: Detail) {
    this.rate = detail.drops / FULL;
    this.drops = new SprayPool(detail.drops, 0.05, 0.95, 1.8);
    this.mist = new SprayPool(detail.mist, 0.016, 0.6, 1.2);
    this.puffs = new SprayPool(detail.puffs, 1.25, 0.8, 0, true);
    this.group.add(this.puffs.points, this.drops.points, this.mist.points);
    this.setPalette(palette);
  }

  setPalette(p: WaterPalette): void {
    (this.puffs.points.material as THREE.PointsMaterial).color.set(p.foam).lerp(new THREE.Color(0xffffff), 0.4);
  }

  /** Sun as seen from the camera, and its colour. */
  setSun(view: THREE.Vector3, color: THREE.Color): void {
    light.uSunView.value.copy(view);
    light.uSun.value.copy(color).lerp(new THREE.Color(0xffffff), 0.5);
  }

  setConditions(c: Conditions): void {
    this.wind.x = c.windX;
    this.wind.z = c.windZ;
  }

  /** Droplets that hit the camera this frame (for the lens). */
  lensHits = 0;

  /**
   * Water thrown by the board: a sheet off the rail that is dug in and the tail, for a board at p doing v m/s through
   * the water. `rail` is the side leaned on, -1..1 towards the board's local +x.
   */
  board(p: { x: number; y: number; z: number; heading: number }, hull: Hull, v: number, rail: number, dt: number): void {
    const go = Math.min(1.5, Math.max(0, (v - 1.2) / 3));
    if (go <= 0) return;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const rnd = (k: number) => (Math.random() - 0.5) * k;
    const dig = Math.min(1, Math.abs(rail));
    this.boardAcc = Math.min(90, this.boardAcc + 900 * this.rate * this.density * go * (0.4 + dig) * dt);
    for (; this.boardAcc >= 1; this.boardAcc--) {
      // From the tail forward along the wet part of the rail, most of it off the side leaned on.
      const along = hull.spec.tail + (0.1 + 0.9 * dig) * Math.random() ** 2 * 1.3;
      const side = Math.random() < 0.5 + 0.5 * dig ? Math.sign(rail) || 1 : -Math.sign(rail) || -1;
      const l = side * hull.halfWidth(along);
      const x = p.x + fx * along + fz * l;
      const z = p.z + fz * along - fx * l;
      const out = side * (0.5 + 1.6 * dig * Math.random()) * go;
      const drag = v * (0.15 + 0.35 * Math.random());
      const up = go * (0.8 + 3.2 * (0.35 + dig) * Math.random());
      const vx = fx * drag + fz * out + rnd(0.5);
      const vz = fz * drag - fx * out + rnd(0.5);
      if (Math.random() < 0.22) this.puffs.emit(x, p.y + 0.05, z, vx, 0.7 * up, vz, 0.35 + 0.3 * Math.random(), (0.15 + 0.2 * Math.random()) * Math.min(1, go + 0.2));
      else this.drops.emit(x, p.y + 0.06, z, vx, up, vz, 0.35 + 0.45 * Math.random(), 0.5 + 0.8 * Math.random());
    }
  }

  /** A jet ski at p doing v m/s: the plume behind it, and sheets off both sides of the hull. */
  ski(p: { x: number; y: number; z: number; heading: number }, v: number, gas: number, dt: number): void {
    const go = Math.min(1.4, Math.max(0, (v - 1.5) / 9)) + 0.25 * gas;
    if (go < 0.05) return;
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const rnd = (k: number) => (Math.random() - 0.5) * k;
    this.skiAcc = Math.min(60, this.skiAcc + 620 * this.rate * this.density * go * dt);
    for (; this.skiAcc >= 1; this.skiAcc--) {
      if (Math.random() < 0.5) {
        const back = -1.9;
        const vx = fx * 0.25 * v + rnd(1.4);
        const vz = fz * 0.25 * v + rnd(1.4);
        const up = 0.8 + go * (0.6 + 2.6 * Math.random());
        if (Math.random() < 0.3) this.puffs.emit(p.x + fx * back, p.y + 0.05, p.z + fz * back, vx, 0.6 * up, vz, 0.35 + 0.4 * Math.random(), (0.2 + 0.35 * Math.random()) * Math.min(1, go + 0.2));
        else this.drops.emit(p.x + fx * back + rnd(0.3), p.y + 0.05, p.z + fz * back + rnd(0.3), vx, up, vz, 0.4 + 0.5 * Math.random(), 0.5 + 0.9 * Math.random());
      } else {
        const side = Math.random() < 0.5 ? 1 : -1;
        const along = 0.9 - 2.2 * Math.random();
        const out = side * (1.2 + 2.6 * Math.random()) * go;
        this.drops.emit(p.x + fx * along + fz * side * 0.55, p.y + 0.08, p.z + fz * along - fx * side * 0.55, fx * 0.45 * v + fz * out, go * (0.6 + 1.5 * Math.random()), fz * 0.45 * v - fx * out, 0.3 + 0.4 * Math.random(), 0.5 + 0.8 * Math.random());
      }
    }
  }

  /** The blade going in or out. */
  splash(x: number, y: number, z: number, strength: number): void {
    const rnd = (k: number) => (Math.random() - 0.5) * k;
    for (let i = 0; i < 14 * Math.min(1.5, this.rate + 0.3) * strength; i++) this.drops.emit(x + rnd(0.2), y, z + rnd(0.2), rnd(1.6), (0.5 + 1.5 * Math.random()) * strength, rnd(1.6), 0.25 + 0.3 * Math.random(), 0.4 + 0.5 * Math.random());
  }

  update(waves: Wave[], focusX: number, dt: number, cam: THREE.Vector3 | null = null): void {
    const { col: c, pt, wind } = this;
    const rnd = (k: number) => (Math.random() - 0.5) * k;
    const blow = Math.min(1, Math.hypot(wind.x, wind.z) / 5);
    // Throw darts along each crest; what the wave is doing there decides what comes off it.
    this.acc = Math.min(0.1 * DARTS * this.rate, this.acc + DARTS * this.rate * this.density * dt);
    const darts = Math.floor(this.acc);
    this.acc -= darts;
    for (const w of waves) {
      if (!w.isSet || !w.sigma.some((k) => k > 0.5)) continue;
      for (let i = 0; i < darts; i++) {
        const x = focusX + rnd(2 * (i & 1 ? CLOSE : NEAR));
        waveColumn(w, x, c);
        const { amp } = c;
        if (amp < 0.3) continue;
        const up = Math.sqrt(9 * amp);
        const crest = c.cz + c.D * c.m;
        if (c.foam > 0.4) {
          // Older whitewater rolls on more quietly.
          const fresh = Math.exp(-c.age / 4.5);
          if (Math.random() > (0.15 + 0.85 * fresh) * Math.min(1, amp)) continue;
          // Off the surface of the foam: along its front, where it tumbles over, and off the top; a little from all over.
          const toe = 0.42 * c.length + 0.3 * amp;
          const from = Math.random();
          const d = from < 0.42 ? toe * (1.12 + rnd(0.3)) : from < 0.8 ? toe * (0.05 + rnd(0.35)) : toe * Math.random();
          const top = from >= 0.42 && from < 0.8 ? 1.25 : 0.8;
          waveSection(c, d, pt);
          const z = c.cz + d + pt.z;
          const y = pt.y;
          if (Math.random() < 0.4) {
            this.puffs.emit(x, y, z, rnd(1.2), top * up * (0.25 + 0.75 * fresh * Math.random()), c.c * (0.9 + 0.35 * Math.random()), 0.5 + 0.7 * Math.random(), (0.4 + 0.8 * Math.random()) * (0.35 + 0.65 * amp) * (0.6 + 0.5 * fresh));
          } else {
            this.drops.emit(x, y + 0.1, z, rnd(2), top * up * (0.3 + 1.2 * fresh * Math.random()), c.c * (0.8 + 0.6 * Math.random()), 0.5 + 0.7 * Math.random(), 0.4 + 1.4 * Math.random() ** 3);
          }
        } else if (c.thrown > 0.35 && c.reach > 0) {
          const landing = c.thrown > 0.95;
          lipSection(c, 1, false, pt);
          const y = Math.max(0.1, amp + pt.y);
          const z = crest + pt.z;
          if (landing && Math.random() < 0.5) this.puffs.emit(x, y, z, rnd(1.5), up * (0.3 + 0.9 * Math.random()), c.c * (0.9 + 0.4 * Math.random()), 0.6 + 0.6 * Math.random(), (0.5 + 0.7 * Math.random()) * (0.3 + 0.6 * amp));
          else this.drops.emit(x, y, z + rnd(0.3), rnd(1), landing ? 1.3 * up * Math.random() : 0.5 * Math.random(), c.c * (0.9 + 0.2 * Math.random()), 0.4 + 0.5 * Math.random(), 0.5 + 0.8 * Math.random());
        }
        // Spindrift: a plume torn off the crest of a wave that is standing up, carried by the wind.
        if (blow > 0.2 && c.steep > 0.35 && c.foam < 0.5 && Math.random() < 0.6 * blow * c.steep) {
          this.mist.emit(x, amp + 0.05 + 0.2 * Math.random(), crest, wind.x * 0.7 + rnd(1), (1 + 0.55 * up * Math.random()) * c.steep, c.c * 0.6 + wind.z * 0.5 + rnd(1), 0.9 + 0.9 * Math.random(), 0.6 + 0.8 * Math.random());
        }
      }
    }
    // Heavy drops fall fast and barely feel the wind; the fine mist is carried by it.
    this.drops.step(dt, 8, wind, 0.5, cam);
    this.mist.step(dt, 2.5, wind, 1.8, cam);
    this.puffs.step(dt, 5, wind, 0.7);
    this.lensHits = this.drops.hits + this.mist.hits;
  }
}
