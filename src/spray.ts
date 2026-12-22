import * as THREE from 'three';
import type { Quality } from './quality';
import { crestZ, lipSection, newColumn, waveColumn, waveSection, type SeaPoint, type SpotConfig, type Wave } from './wave';
import type { WaterPalette } from './palette';
import type { Conditions } from './conditions';

const SPRAY_N = 3000;
const MIST_N = 2600;
const PUFF_N = 2200;
/** Only the water this close (m) to the surfer throws spray. */
const NEAR = 34;

/** A droplet (solid core, short falloff) or, soft, a ragged puff of spray. */
function sprayTexture(soft: boolean): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const blob = (x: number, y: number, r: number, stops: [number, number][]) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, alpha] of stops) g.addColorStop(at, `rgba(255,255,255,${alpha})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  };
  if (!soft) blob(32, 32, 32, [[0, 1], [0.42, 0.95], [0.62, 0.25], [1, 0]]);
  else {
    for (let i = 0; i < 26; i++) {
      const a = 2.4 * i;
      const d = 3.6 * Math.sqrt(i);
      blob(32 + d * Math.cos(a), 32 + d * Math.sin(a), 4 + (i * 7) % 9, [[0, 0.5], [0.5, 0.28], [1, 0]]);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Fixed-size particle pool rendered as sprites. */
class SprayPool {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  /** Per particle: size and opacity, both changing over its life. */
  private look: Float32Array;
  private born: Float32Array;
  private scale: Float32Array;
  private next = 0;
  private n: number;
  private readonly soft: boolean;

  /** Hard droplets take a size in pixels; soft puffs one in metres. */
  constructor(n: number, size: number, opacity: number, soft = false) {
    this.soft = soft;
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.born = new Float32Array(n);
    this.scale = new Float32Array(n);
    this.look = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -50;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('look', new THREE.BufferAttribute(this.look, 2));
    // Droplets stay a few pixels on screen whatever their distance: close ones never balloon into blobs.
    const mat = new THREE.PointsMaterial({
      map: sprayTexture(soft),
      size,
      sizeAttenuation: soft,
      transparent: true,
      depthWrite: false,
      opacity,
      color: '#ffffff',
    });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 look;\nvarying float vAlpha;')
        .replace('gl_PointSize = size;', 'gl_PointSize = size * look.x;\nvAlpha = look.y;')
        // Clouds the camera is about to fly through thin out instead of filling the screen.
        .replace('#include <fog_vertex>', `#include <fog_vertex>${soft ? '\nvAlpha *= smoothstep( 1.5, 6.0, - mvPosition.z );' : ''}`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vAlpha;')
        .replace('#include <map_particle_fragment>', '#include <map_particle_fragment>\ndiffuseColor.a *= vAlpha;');
    };
    mat.customProgramCacheKey = () => (soft ? 'puffs' : 'drops');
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
      look[i * 2] = this.scale[i] * (this.soft ? 0.6 + 0.9 * age : 1 - 0.4 * age);
      look[i * 2 + 1] = this.soft ? Math.min(1, 8 * age) * (1 - age) : Math.min(1, 3 * (1 - age));
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.look.needsUpdate = true;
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
  private readonly rate: number;
  private readonly col = newColumn();
  private readonly pt: SeaPoint = { y: 0, z: 0 };

  constructor(palette: WaterPalette, quality: Quality = 'high') {
    this.rate = quality === 'low' ? 0.4 : 1;
    this.drops = new SprayPool(SPRAY_N * this.rate, 2.8, 0.9);
    this.mist = new SprayPool(MIST_N * this.rate, 1.8, 0.6);
    this.puffs = new SprayPool(PUFF_N * this.rate, 1, 0.75, true);
    this.group.add(this.puffs.points, this.drops.points, this.mist.points);
    this.setPalette(palette);
  }

  setPalette(p: WaterPalette): void {
    (this.puffs.points.material as THREE.PointsMaterial).color.set(p.foam).lerp(new THREE.Color(0xffffff), 0.4);
  }

  setConditions(c: Conditions): void {
    this.wind.x = c.windX;
    this.wind.z = c.windZ;
  }

  /** Droplets that hit the camera this frame (for the lens). */
  lensHits = 0;

  update(waves: Wave[], t: number, spot: SpotConfig, focusX: number, dt: number, cam: THREE.Vector3 | null = null): void {
    const { col: c, pt, wind } = this;
    const rnd = (k: number) => (Math.random() - 0.5) * k;
    const blow = Math.min(1, Math.hypot(wind.x, wind.z) / 5);
    // Throw darts along each crest; what the wave is doing there decides what comes off it.
    this.acc = Math.min(100, this.acc + 2600 * this.rate * dt);
    const darts = Math.floor(this.acc);
    this.acc -= darts;
    for (const w of waves) {
      if (!w.isSet || crestZ(w, t) < w.breakZ - 12) continue;
      for (let i = 0; i < darts; i++) {
        const x = focusX + rnd(2 * NEAR);
        waveColumn(w, x, t, spot, c);
        const { amp } = c;
        if (amp < 0.3) continue;
        const up = Math.sqrt(9 * amp);
        const crest = c.cz + amp * (0.55 * c.steep + 0.45 * c.wall);
        if (c.wall > 0.4) {
          // Older whitewater rolls on more quietly.
          const fresh = Math.exp(-c.age / 3.5);
          if (Math.random() > (0.15 + 0.85 * fresh) * Math.min(1, amp)) continue;
          // Off the surface of the foam, mostly from the top and the front of it.
          const d = (0.42 * c.length + 0.3 * amp) * (1.25 * Math.random() - 0.1);
          waveSection(c, d, pt);
          const z = c.cz + d + pt.z;
          const y = pt.y;
          if (Math.random() < 0.6) {
            this.puffs.emit(x, y, z, rnd(1.2), up * (0.25 + 0.65 * fresh * Math.random()), w.speed * (0.9 + 0.45 * Math.random()), 0.6 + 0.7 * Math.random(), (0.5 + 0.7 * Math.random()) * (0.3 + 0.7 * amp) * (0.6 + 0.5 * fresh));
          } else {
            this.drops.emit(x, y + 0.1, z, rnd(2), up * (0.3 + 0.9 * fresh * Math.random()), w.speed * (0.9 + 0.5 * Math.random()), 0.5 + 0.7 * Math.random(), 0.6 + 0.9 * Math.random());
          }
        } else if (c.thrown > 0.35 && c.reach > 0) {
          const landing = c.thrown > 0.95;
          lipSection(c, 1, false, pt);
          const y = Math.max(0.1, amp + pt.y);
          const z = crest + pt.z;
          if (landing && Math.random() < 0.5) this.puffs.emit(x, y, z, rnd(1.5), up * (0.3 + 0.9 * Math.random()), w.speed * (0.9 + 0.4 * Math.random()), 0.6 + 0.6 * Math.random(), (0.5 + 0.7 * Math.random()) * (0.3 + 0.6 * amp));
          else this.drops.emit(x, y, z + rnd(0.3), rnd(1), landing ? 1.3 * up * Math.random() : 0.5 * Math.random(), w.speed * (0.9 + 0.2 * Math.random()), 0.4 + 0.5 * Math.random(), 0.5 + 0.8 * Math.random());
        }
        // Spindrift: a plume torn off the crest of a wave that is standing up, carried by the wind.
        if (blow > 0.2 && c.steep > 0.35 && c.wall < 0.5 && Math.random() < 0.6 * blow * c.steep) {
          this.mist.emit(x, amp + 0.05 + 0.2 * Math.random(), crest, wind.x * 0.7 + rnd(1), (1 + 0.55 * up * Math.random()) * c.steep, w.speed * 0.6 + wind.z * 0.5 + rnd(1), 0.9 + 0.9 * Math.random(), 0.6 + 0.8 * Math.random());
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
