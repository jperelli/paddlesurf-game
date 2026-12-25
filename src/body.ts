import * as THREE from 'three';
import { BODY_BLOB, BODY_BONES, BODY_JOINTS, BODY_MAX, BODY_MIN, BODY_TRIS, BODY_VERTS, EYES_FROM, FACE_FROM, HAIR, HAND, SKIN_FROM } from './body-data';
import { parting } from './face';

// The paddler's body: a skinned human mesh in three builds, stored as its left half and mirrored here. Bones
// are flat (no hierarchy): SurferRig works out where every joint goes and sets them one by one. What it wears
// and its skin are textures, painted in body-paint.ts.

export type BodyBone = (typeof BODY_BONES)[number];
/** Bones of the trunk; the rest exist once per side. */
const CENTRE = 5;
const SIDE_BONES = BODY_BONES.length - CENTRE;
export const BONE_COUNT = CENTRE + 2 * SIDE_BONES;

/** Index in the skeleton; side is +1 for the paddler's left (x > 0) and -1 for the right. */
export function boneIndex(b: BodyBone, side: 1 | -1 = 1): number {
  const i = BODY_BONES.indexOf(b);
  return i < CENTRE || side === 1 ? i : i + SIDE_BONES;
}

export type Joints = { [K in keyof (typeof BODY_JOINTS)[number]]: THREE.Vector3 };

/** The joint each bone turns about, in the rest pose. */
const PIVOT: Record<BodyBone, keyof Joints> = {
  pelvis: 'pelvis',
  spine: 'spine',
  chest: 'chest',
  neck: 'neck',
  head: 'head',
  clav: 'clav',
  armUp: 'shoulder',
  arm: 'shoulder',
  elbow: 'elbow',
  fore: 'elbow',
  foreTwist: 'elbow',
  hand: 'wrist',
  legUp: 'hip',
  leg: 'hip',
  knee: 'knee',
  shin: 'knee',
  foot: 'ankle',
};

export interface BodyModel {
  /** Two groups: the suit, then the skin. */
  geometry: THREE.BufferGeometry;
  /** Left-side rest joints of this build. */
  joints: Joints;
  /** Rest pivot of every bone, both sides. */
  pivots: THREE.Vector3[];
  /** Closes the hand of that side around the shaft and the other one over the handle. */
  hold: (shaft: 1 | -1) => void;
}

let bytes: ArrayBuffer | null = null;

/** The blocks of the data one after another: see the end of tools/bake-body.py. */
function reader(): { u16: (n: number) => Uint16Array; u8: (n: number) => Uint8Array; skip: (bytes: number) => void } {
  if (!bytes) {
    const s = atob(BODY_BLOB);
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    bytes = b.buffer;
  }
  const buffer = bytes;
  let o = 0;
  return {
    u16: (n) => new Uint16Array(buffer, (o += 2 * n) - 2 * n, n),
    u8: (n) => new Uint8Array(buffer, (o += n) - n, n),
    skip: (n) => void (o += n),
  };
}

const place = (q: Uint16Array, i: number) => BODY_MIN[i % 3] + (q[i] / 65535) * (BODY_MAX[i % 3] - BODY_MIN[i % 3]);

/** Smooth normals, also where the texture is cut: corners in the same place share one. */
export function smoothNormals(geo: THREE.BufferGeometry): void {
  geo.computeVertexNormals();
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const sums = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${Math.round(1e5 * p.getX(i))},${Math.round(1e5 * p.getY(i))},${Math.round(1e5 * p.getZ(i))}`;
  // Weighted by area again, or a cut with one sliver on a side would tilt it.
  const idx = geo.index!;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < idx.count; i += 3) {
    const t = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    a.fromBufferAttribute(p, t[0]);
    b.fromBufferAttribute(p, t[1]).sub(a);
    c.fromBufferAttribute(p, t[2]).sub(a);
    b.cross(c);
    for (const v of t) {
      const k = key(v);
      const s = sums.get(k);
      if (s) s.add(b);
      else sums.set(k, b.clone());
    }
  }
  for (let i = 0; i < p.count; i++) {
    a.copy(sums.get(key(i))!).normalize();
    n.setXYZ(i, a.x, a.y, a.z);
  }
}

/** `hair`: the haircut worn (body-data.ts), if any; `reshape` may move the corners of the rest pose first. */
export function buildBody(build: number, hair: number | null, reshape?: (corners: Float32Array) => void, parted = false): BodyModel {
  const V = BODY_VERTS;
  const r = reader();
  r.skip(6 * V * build);
  const pos = r.u16(3 * V);
  r.skip(6 * V * (2 - build));
  const uv = r.u16(2 * V);
  const tri = r.u16(3 * BODY_TRIS);
  for (const [n, t] of HAIR) r.skip(18 * n + 4 * n + 6 * t);
  r.skip(6 * HAND[1] * build);
  const over = r.u16(3 * HAND[1]);
  r.skip(6 * HAND[1] * (2 - build));
  const idx = r.u8(4 * V);
  const wgt = r.u8(4 * V);
  const under = r.u8(V - FACE_FROM);

  // Mirror. Vertices on the centre line are shared, except where the two sides have their own place in the
  // texture (eyes and face) and this is where it was cut.
  const mirror = new Uint16Array(V);
  const zero = Math.round((-BODY_MIN[0] / (BODY_MAX[0] - BODY_MIN[0])) * 65535);
  const own = (i: number) => i >= EYES_FROM && Math.abs(uv[2 * i + 1] / 65535 - 0.5) > 1e-3;
  let n = V;
  for (let i = 0; i < V; i++) mirror[i] = Math.abs(pos[3 * i] - zero) <= 1 && !own(i) ? i : n++;
  const P = new Float32Array(3 * n);
  const U = new Float32Array(2 * n);
  const I = new Uint8Array(4 * n);
  const W = new Uint8Array(4 * n);
  for (let i = 0; i < V; i++) {
    const x = Math.abs(pos[3 * i] - zero) <= 1 ? 0 : place(pos, 3 * i);
    const y = place(pos, 3 * i + 1);
    const z = place(pos, 3 * i + 2);
    const u = uv[2 * i] / 65535;
    const v = uv[2 * i + 1] / 65535;
    P.set([x, y, z], 3 * i);
    U.set([u, v], 2 * i);
    I.set(idx.subarray(4 * i, 4 * i + 4), 4 * i);
    W.set(wgt.subarray(4 * i, 4 * i + 4), 4 * i);
    const m = mirror[i];
    if (m === i) continue;
    P.set([-x, y, z], 3 * m);
    U.set([u, i >= EYES_FROM ? 1 - v : v], 2 * m);
    for (let k = 0; k < 4; k++) {
      const b = idx[4 * i + k];
      I[4 * m + k] = b < CENTRE ? b : b + SIDE_BONES;
      W[4 * m + k] = wgt[4 * i + k];
    }
  }
  const index = new Uint16Array(6 * BODY_TRIS);
  for (let i = 0; i < BODY_TRIS; i++) {
    const [a, b, c] = [tri[3 * i], tri[3 * i + 1], tri[3 * i + 2]];
    index.set([a, b, c, mirror[a], mirror[c], mirror[b]], 6 * i);
  }
  reshape?.(P);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  // Each hand in its two shapes, places then normals. They change over with the side of the paddle, now and then,
  // which costs less than bones for the fingers would in every frame.
  smoothNormals(geometry);
  const hands = [HAND[0], mirror[HAND[0]]];
  const onShaft = hands.map((h) => [P, geometry.attributes.normal.array as Float32Array].map((a) => a.slice(3 * h, 3 * (h + HAND[1]))));
  const left = new THREE.BufferGeometry();
  left.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: 3 * HAND[1] }, (_, i) => place(over, i)), 3));
  const fingers = [];
  for (let i = 0; i < tri.length; i += 3) {
    if (tri[i] >= HAND[0] && tri[i] < HAND[0] + HAND[1]) fingers.push(tri[i] - HAND[0], tri[i + 1] - HAND[0], tri[i + 2] - HAND[0]);
  }
  left.setIndex(fingers);
  smoothNormals(left);
  const shape = [left.attributes.position.array, left.attributes.normal.array] as Float32Array[];
  const onHandle = [shape, shape.map((a) => a.map((v, i) => (i % 3 === 0 ? -v : v)))];
  const attrs = [geometry.attributes.position, geometry.attributes.normal] as THREE.BufferAttribute[];
  const hold = (shaft: 1 | -1) => {
    for (const s of [0, 1]) {
      const shape = (shaft === 1) === (s === 0) ? onShaft[s] : onHandle[s];
      attrs.forEach((a, k) => {
        a.array.set(shape[k], 3 * hands[s]);
        a.needsUpdate = true;
      });
    }
  };
  // The scalp gives way where there is hair over it, and lies in its shade.
  const N = geometry.attributes.normal.array;
  const C = new Uint8Array(3 * n).fill(255);
  for (let i = FACE_FROM; hair !== null && i < V; i++) {
    if (!(under[i - FACE_FROM] & (1 << hair)) || (parted && P[3 * i + 2] > 0.09 && P[3 * i + 1] < parting(P[3 * i]) + 0.004)) continue;
    for (const v of new Set([i, mirror[i]])) {
      for (let k = 0; k < 3; k++) P[3 * v + k] -= 0.012 * N[3 * v + k];
      C.fill(90, 3 * v, 3 * v + 3);
    }
  }
  // Not on the skin next to the hair, which is in the open.
  const open = new Set<number>();
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]];
    if (t.some((v) => C[3 * v] === 255)) t.forEach((v) => open.add(v));
  }
  for (const v of open) C.fill(255, 3 * v, 3 * v + 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(C, 3, true));
  geometry.addGroup(0, 6 * SKIN_FROM[1], 0);
  geometry.addGroup(6 * SKIN_FROM[1], 6 * (BODY_TRIS - SKIN_FROM[1]), 1);

  const joints = Object.fromEntries(Object.entries(BODY_JOINTS[build]).map(([k, v]) => [k, new THREE.Vector3(...v)])) as unknown as Joints;
  const pivots: THREE.Vector3[] = [];
  for (const side of [1, -1] as const) {
    for (const b of BODY_BONES) {
      const v = joints[PIVOT[b]].clone();
      v.x *= side;
      pivots[boneIndex(b, side)] = v;
    }
  }
  return { geometry, joints, pivots, hold };
}

/** One of the haircuts, to hang on the head bone; `parted`: the fringe falls to both sides of the forehead. */
export function buildHair(body: BodyModel, build: number, style: number, parted = false): THREE.BufferGeometry {
  const r = reader();
  r.skip(18 * BODY_VERTS + 4 * BODY_VERTS + 6 * BODY_TRIS);
  for (const [n, t] of HAIR.slice(0, style)) r.skip(18 * n + 4 * n + 6 * t);
  const [n, t] = HAIR[style];
  r.skip(6 * n * build);
  const pos = r.u16(3 * n);
  r.skip(6 * n * (2 - build));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: 3 * n }, (_, i) => place(pos, i)), 3));
  if (parted) {
    const a = geo.attributes.position;
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [a.getX(i), a.getY(i), a.getZ(i)];
      const line = parting(x);
      const front = THREE.MathUtils.smoothstep(z, 0.085, 0.12);
      if (y > line || front === 0) continue;
      // Up along the forehead, close to it.
      a.setXYZ(i, x, y + front * (line - y) * 0.95, z - front * (0.012 + 0.25 * (line - y)));
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(r.u16(2 * n).slice(), 2, true));
  geo.setIndex(new THREE.BufferAttribute(r.u16(3 * t).slice(), 1));
  smoothNormals(geo);
  // Locks catch the light as one head of hair, not each on its own.
  const p = body.joints.head;
  const at = geo.attributes.position;
  const nor = geo.attributes.normal;
  const v = new THREE.Vector3();
  const out = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    out.fromBufferAttribute(at, i).sub(v.set(0, p.y + 0.05, p.z)).normalize();
    v.fromBufferAttribute(nor, i);
    out.multiplyScalar(1.6).addScaledVector(v, Math.sign(v.dot(out)) || 1).normalize();
    nor.setXYZ(i, out.x, out.y, out.z);
  }
  return geo.translate(-p.x, -p.y, -p.z);
}

/** The sun behind them runs a bright line around the edges of the wet suit, the hair and the skin. */
const RIM = /* glsl */ `
	#if NUM_DIR_LIGHTS > 0
	{
		vec3 sunward = directionalLights[ 0 ].direction;
		vec3 toEye = normalize( vViewPosition );
		float edge = pow( 1.0 - max( 0.0, dot( normal, toEye ) ), 3.0 );
		float against = max( 0.0, dot( - toEye, sunward ) );
		totalEmissiveRadiance += directionalLights[ 0 ].color * RIM_K * edge * against * smoothstep( - 0.25, 0.35, dot( normal, sunward ) );
	}
	#endif
	// Daylight thrown back up by the water and the foam all around: the shaded side is never black.
	totalEmissiveRadiance += diffuseColor.rgb * FILL_K * ( 1.0 - 0.45 * normal.y );`;

const rim = (strength: number, fill: number) => RIM.replace('RIM_K', strength.toFixed(3)).replace('FILL_K', fill.toFixed(2));

/** The wetsuit. `detail` holds the slope of its folds and seams (red, green) and how rough it is (blue). */
export function suitMaterial(map: THREE.Texture, detail: THREE.Texture, folds: boolean): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 1, roughnessMap: detail, ...(folds ? { normalMap: detail } : {}) });
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = texture2D( roughnessMap, vRoughnessMapUv ).b;')
      .replace(
        '#include <normal_fragment_maps>',
        folds
          ? THREE.ShaderChunk.normal_fragment_maps.replace(
              'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
              'vec3 mapN = vec3( texture2D( normalMap, vNormalMapUv ).xy * 2.0 - 1.0, 0.0 );\n\tmapN.z = sqrt( max( 0.05, 1.0 - dot( mapN.xy, mapN.xy ) ) );',
            )
          : '',
      )
      .replace('#include <emissivemap_fragment>', '')
      .replace('#include <lights_fragment_begin>', `${rim(0.1, 0.35)}\n#include <lights_fragment_begin>`);
  };
  mat.customProgramCacheKey = () => `suit${folds}`;
  return mat;
}

export function skinMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.55, vertexColors: true });
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <lights_fragment_begin>', `${rim(0.12, 0.28)}\n#include <lights_fragment_begin>`)
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
	#if NUM_DIR_LIGHTS > 0
	{
		// Light goes a little way through skin: red where the lit side turns into the shade.
		float turn = dot( normal, directionalLights[ 0 ].direction );
		reflectedLight.directDiffuse += directionalLights[ 0 ].color * diffuseColor.rgb * vec3( 0.07, 0.02, 0.01 ) * smoothstep( - 0.4, 0.05, turn ) * ( 1.0 - smoothstep( 0.05, 0.6, turn ) );
	}
	#endif`,
      );
  };
  mat.customProgramCacheKey = () => 'skin';
  return mat;
}

/** Hair in the surfer's colour. `strands`: how light each strand is (red) and where there is none (green). */
export function hairMaterial(strands: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map: strands, roughness: 0.55, side: THREE.DoubleSide, alphaTest: 0.45 });
  mat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <map_fragment>', 'vec4 strand = texture2D( map, vMapUv );\n\tdiffuseColor *= vec4( vec3( 0.25 + 1.8 * strand.r ), strand.g );')
      .replace('#include <lights_fragment_begin>', `${rim(0.16, 0.25)}\n#include <lights_fragment_begin>`);
  };
  mat.customProgramCacheKey = () => 'hair';
  return mat;
}
