// The other players of an online session: each a surfer on a board, drawn from the poses they send.
// They share the waves, not the water: nobody bumps into anybody.

import * as THREE from 'three';
import { SurferRig } from './surfer';
import { onFilm } from './film';
import { lookKey } from './looks';
import type { Surfer } from './roster';

/** A pose as it travels: numbers only, in this order. */
export const P = { T: 0, X: 1, Y: 2, Z: 3, Heading: 4, Pitch: 5, Roll: 6, Fore: 7, Stroke: 8, Crouch: 9, Side: 10, Carve: 11, Fall: 12, Points: 13, Caught: 14, Riding: 15 } as const;

/** Drawn this far (s) behind the session's clock, so there is a pose on either side to draw between. */
const DELAY = 0.2;
/** With no news for this long (s) a player is not drawn. */
const STALE = 4;
/** The others are small on screen: half-size textures, no folds. */
const DETAIL = { riderSize: 0.5, folds: false };

interface Remote {
  surfer: Surfer | null;
  name: string;
  rig: SurferRig | null;
  rigKey: string;
  label: THREE.Sprite;
  labelText: string;
  snaps: number[][];
  heard: number;
  fallen: boolean;
}

export interface RemoteScore {
  points: number;
  caught: number;
  riding: boolean;
  fallen: boolean;
}

const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export class Remotes {
  readonly group = new THREE.Group();
  private list = new Map<string, Remote>();

  private get(id: string): Remote {
    let r = this.list.get(id);
    if (!r) {
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false }));
      label.scale.set(2.4, 0.6, 1);
      label.renderOrder = 6;
      label.visible = false;
      this.group.add(label);
      r = { surfer: null, name: '', rig: null, rigKey: '', label, labelText: '', snaps: [], heard: -99, fallen: false };
      this.list.set(id, r);
    }
    return r;
  }

  setLook(id: string, surfer: Surfer): void {
    const r = this.get(id);
    r.surfer = surfer;
    if (r.rig && lookKey(surfer.look) === r.rigKey) r.rig.setPalette(surfer.palette);
  }

  setName(id: string, name: string): void {
    this.get(id).name = name;
  }

  push(id: string, d: number[]): void {
    const r = this.get(id);
    const last = r.snaps[r.snaps.length - 1];
    // A clock that went back is a new session.
    if (last && d[P.T] < last[P.T]) r.snaps.length = 0;
    r.snaps.push(d);
    if (r.snaps.length > 30) r.snaps.shift();
    r.heard = performance.now() / 1000;
  }

  /** Out of the water, still in the room. */
  hide(id: string): void {
    const r = this.list.get(id);
    if (r) r.snaps.length = 0;
  }

  remove(id: string): void {
    const r = this.list.get(id);
    if (!r) return;
    this.drop(r);
    this.group.remove(r.label);
    r.label.material.map?.dispose();
    r.label.material.dispose();
    this.list.delete(id);
  }

  clear(): void {
    for (const id of [...this.list.keys()]) this.remove(id);
  }

  private drop(r: Remote): void {
    if (!r.rig) return;
    this.group.remove(r.rig.group);
    r.rig.dispose();
    r.rig = null;
  }

  score(id: string): RemoteScore | null {
    const r = this.list.get(id);
    const d = r?.snaps[r.snaps.length - 1];
    if (!r || !d || performance.now() / 1000 - r.heard > STALE) return null;
    return { points: d[P.Points], caught: d[P.Caught], riding: d[P.Riding] > 0, fallen: d[P.Fall] >= 0 };
  }

  /** Places everyone for the session time `t` (s). */
  update(t: number, dt: number): void {
    const now = performance.now() / 1000;
    const at = t - DELAY;
    for (const r of this.list.values()) {
      const s = r.snaps;
      const shown = s.length > 0 && !!r.surfer && now - r.heard < STALE;
      if (!shown) {
        if (r.rig) r.rig.group.visible = false;
        r.label.visible = false;
        continue;
      }
      const surfer = r.surfer!;
      const key = lookKey(surfer.look);
      if (!r.rig || r.rigKey !== key) {
        this.drop(r);
        r.rig = new SurferRig(surfer.palette, surfer.look, DETAIL);
        r.rigKey = key;
        onFilm(r.rig.group);
        this.group.add(r.rig.group);
      }
      const rig = r.rig;
      let i = s.length - 1;
      while (i > 0 && s[i][P.T] > at) i--;
      const a = s[i];
      const b = s[Math.min(s.length - 1, i + 1)];
      const span = b[P.T] - a[P.T];
      // Put back in the lineup: there is no way between the two places.
      const jump = Math.abs(b[P.X] - a[P.X]) + Math.abs(b[P.Z] - a[P.Z]) > 12;
      const k = span > 1e-6 && !jump ? Math.min(1, Math.max(0, (at - a[P.T]) / span)) : 1;
      const mix = (f: number) => a[f] + (b[f] - a[f]) * k;
      const g = rig.group;
      g.visible = true;
      g.position.set(mix(P.X), mix(P.Y) + 0.03, mix(P.Z));
      g.rotation.set(0, 0, 0);
      g.rotateY(a[P.Heading] + wrap(b[P.Heading] - a[P.Heading]) * k);
      g.rotateX(-mix(P.Pitch));
      g.rotateZ(-mix(P.Roll));
      const near = k < 0.5 ? a : b;
      const fall = near[P.Fall];
      if (fall >= 0) {
        const age = fall + Math.max(0, at - near[P.T]);
        rig.setWipeout(Math.min(1, age / 0.6), age);
        r.fallen = true;
      } else if (r.fallen) {
        rig.resetWipeout();
        r.fallen = false;
      }
      rig.dt = dt;
      rig.pose(mix(P.Fore), near[P.Stroke], mix(P.Crouch), near[P.Side] < 0 ? -1 : 1, 0, 0, mix(P.Carve), 0);

      if (r.labelText !== r.name) this.paint(r);
      r.label.visible = true;
      r.label.position.set(g.position.x, g.position.y + 2.35, g.position.z);
    }
  }

  private paint(r: Remote): void {
    r.labelText = r.name;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.font = '600 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = Math.min(244, ctx.measureText(r.name).width + 28);
    ctx.fillStyle = 'rgba(12, 20, 28, 0.6)';
    ctx.beginPath();
    ctx.roundRect(128 - w / 2, 10, w, 44, 14);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(r.name, 128, 33, 220);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    r.label.material.map?.dispose();
    r.label.material.map = tex;
    r.label.material.needsUpdate = true;
  }
}
