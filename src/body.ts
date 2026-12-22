import * as THREE from 'three';
import { BODY_BLOB, BODY_BONES, BODY_EYE, BODY_JOINTS, BODY_MAX, BODY_MIN, BODY_TRIS, BODY_VERTS } from './body-data';
import type { BodySpec, FaceSpec } from './looks';

// The paddler's body: a skinned human mesh stored as its left half and mirrored here. Bones are flat
// (no hierarchy): SurferRig works out where every joint goes and sets them one by one.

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

const v3 = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);
type Joints = { [K in keyof typeof BODY_JOINTS]: THREE.Vector3 };

/** Where each bone turns, in the rest pose. */
function pivot(j: Joints, b: BodyBone): THREE.Vector3 {
  switch (b) {
    case 'pelvis':
    case 'spine':
    case 'chest':
    case 'neck':
    case 'head':
      return j[b];
    case 'armUp':
    case 'arm':
      return j.shoulder;
    case 'fore':
    case 'foreTwist':
      return j.elbow;
    case 'hand':
      return j.wrist;
    case 'legUp':
    case 'leg':
      return j.hip;
    case 'shin':
      return j.knee;
    case 'foot':
      return j.ankle;
  }
}

export interface BodyModel {
  geometry: THREE.BufferGeometry;
  /** Left-side rest joints after the body shape is applied. */
  joints: Joints;
  /** Rest pivot of every bone, both sides. */
  pivots: THREE.Vector3[];
}

function decode(): { pos: Float32Array; tri: Uint16Array; idx: Uint8Array; wgt: Uint8Array } {
  const s = atob(BODY_BLOB);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  const q = new Uint16Array(bytes.buffer, 0, BODY_VERTS * 3);
  const pos = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) pos[i] = BODY_MIN[i % 3] + (q[i] / 65535) * (BODY_MAX[i % 3] - BODY_MIN[i % 3]);
  let o = BODY_VERTS * 6;
  const tri = new Uint16Array(bytes.buffer, o, BODY_TRIS * 3);
  o += BODY_TRIS * 6;
  return { pos, tri, idx: bytes.subarray(o, o + BODY_VERTS * 4), wgt: bytes.subarray(o + BODY_VERTS * 4) };
}

/** Moves a point away from (or towards) the line a-b by a factor. */
function thicken(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, k: number, out: THREE.Vector3): THREE.Vector3 {
  const ab = _a.subVectors(b, a).normalize();
  const along = _b.subVectors(p, a).dot(ab);
  _b.copy(a).addScaledVector(ab, along);
  return out.subVectors(p, _b).multiplyScalar(k - 1);
}
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

export function buildBody(spec: BodySpec): BodyModel {
  const { pos, tri, idx, wgt } = decode();
  const joints = Object.fromEntries(Object.entries(BODY_JOINTS).map(([k, v]) => [k, v3(v)])) as unknown as Joints;
  const wide = 0.5 + 0.5 * spec.torso;
  const shoulderDx = joints.shoulder.x * (spec.shoulder * wide - 1);
  const hipDx = joints.hip.x * (wide - 1);

  // Body shape: thicker or thinner limbs around their bones, a wider trunk, a belly.
  const p = new THREE.Vector3();
  const d = new THREE.Vector3();
  const e = new THREE.Vector3();
  const limbs: Partial<Record<BodyBone, [THREE.Vector3, THREE.Vector3, number, number]>> = {
    armUp: [joints.shoulder, joints.elbow, spec.width, shoulderDx],
    arm: [joints.shoulder, joints.elbow, spec.width, shoulderDx],
    fore: [joints.elbow, joints.wrist, 0.4 + 0.6 * spec.width, shoulderDx],
    foreTwist: [joints.elbow, joints.wrist, 0.6 + 0.4 * spec.width, shoulderDx],
    hand: [joints.wrist, joints.grip, 1, shoulderDx],
    legUp: [joints.hip, joints.knee, spec.width, hipDx],
    leg: [joints.hip, joints.knee, spec.width, hipDx],
    shin: [joints.knee, joints.ankle, 0.3 + 0.7 * spec.width, hipDx],
    foot: [joints.knee, joints.ankle, 1, hipDx],
  };
  for (let i = 0; i < BODY_EYE; i++) {
    p.fromArray(pos, i * 3);
    d.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = wgt[i * 4 + k] / 255;
      if (w === 0) continue;
      const b = BODY_BONES[idx[i * 4 + k]];
      const limb = limbs[b];
      if (limb) {
        thicken(p, limb[0], limb[1], limb[2], e);
        e.x += limb[3];
        d.addScaledVector(e, w);
      } else if (b === 'pelvis' || b === 'spine' || b === 'chest') {
        d.x += w * p.x * (wide * (b === 'chest' ? 0.5 + 0.5 * spec.shoulder : 1) - 1);
        d.z += w * (p.z + 0.01) * (wide - 1);
        if (spec.belly > 0 && p.z > 0) d.z += w * spec.belly * 2.2 * Math.exp(-(((p.y - 1.08) / 0.13) ** 2) - (p.x / 0.13) ** 2);
      }
    }
    // Keep the seam of the two halves closed.
    pos[i * 3] = p.x < 1e-4 ? 0 : p.x + d.x;
    pos[i * 3 + 1] = p.y + d.y;
    pos[i * 3 + 2] = p.z + d.z;
  }
  for (const k of ['shoulder', 'elbow', 'wrist', 'grip'] as const) joints[k].x += shoulderDx;
  for (const k of ['hip', 'knee', 'ankle'] as const) joints[k].x += hipDx;

  // Mirror: vertices on the centre line are shared so the normals stay smooth across it.
  const mirror = new Uint16Array(BODY_VERTS);
  let n = BODY_VERTS;
  for (let i = 0; i < BODY_VERTS; i++) mirror[i] = pos[i * 3] < 1e-4 ? i : n++;
  const P = new Float32Array(n * 3);
  const I = new Uint8Array(n * 4);
  const W = new Uint8Array(n * 4);
  P.set(pos);
  I.set(idx);
  W.set(wgt.subarray(0, BODY_VERTS * 4));
  for (let i = 0; i < BODY_VERTS; i++) {
    const m = mirror[i];
    if (m === i) continue;
    P[m * 3] = -pos[i * 3];
    P[m * 3 + 1] = pos[i * 3 + 1];
    P[m * 3 + 2] = pos[i * 3 + 2];
    for (let k = 0; k < 4; k++) {
      const b = idx[i * 4 + k];
      I[m * 4 + k] = b < CENTRE ? b : b + SIDE_BONES;
      W[m * 4 + k] = wgt[i * 4 + k];
    }
  }
  const index = new Uint16Array(BODY_TRIS * 6);
  for (let i = 0; i < BODY_TRIS; i++) {
    const [a, b, c] = [tri[i * 3], tri[i * 3 + 1], tri[i * 3 + 2]];
    index.set([a, b, c, mirror[a], mirror[c], mirror[b]], i * 6);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();

  const pivots: THREE.Vector3[] = [];
  for (const side of [1, -1] as const) {
    for (const b of BODY_BONES) {
      const v = pivot(joints, b).clone();
      v.x *= side;
      pivots[boneIndex(b, side)] = v;
    }
  }
  return { geometry, joints, pivots };
}

/** How high the hairline runs around the head (rest pose, metres), by angle from the face. */
function hairline(x: number, z: number, low: number): number {
  const a = Math.abs(Math.atan2(x, z - 0.035));
  const key: [number, number][] = [
    [0, 1.742],
    [0.55, 1.74],
    [0.95, 1.712],
    [1.25, 1.672],
    [1.5, 1.665],
    [1.75, 1.69],
    [2.05, 1.65],
    [2.4, 1.605],
    [Math.PI, 1.595],
  ];
  for (let i = 1; i < key.length; i++) {
    if (a <= key[i][0]) {
      const t = (a - key[i - 1][0]) / (key[i][0] - key[i - 1][0]);
      return key[i - 1][1] + t * (key[i][1] - key[i - 1][1]) - low * Math.min(1, a / 1.2);
    }
  }
  return 1.595 - low;
}

const HAIR_LAYERS = 12;

/** Hair as stacked shells over the scalp; the shader thins each one out into strands. */
export function buildHair(body: BodyModel, spec: NonNullable<FaceSpec['hair']>): THREE.BufferGeometry {
  const src = body.geometry;
  const pos = src.attributes.position;
  const nor = src.attributes.normal;
  const idx = src.index!;
  // The drawn styles differ by how far down the sides they reach: longer hair is also thicker.
  const long = THREE.MathUtils.clamp((spec.theta - 0.55) / 0.25, 0, 1);
  const low = 0.012 * long;
  const over = (i: number) => pos.getY(i) - hairline(pos.getX(i), pos.getZ(i), low);
  const map = new Map<number, number>();
  const tris: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const t = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    if (t.some((k) => pos.getY(k) < 1.55 || (k >= BODY_EYE && k < BODY_VERTS)) || !t.some((k) => over(k) > -0.008)) continue;
    for (const k of t) {
      if (!map.has(k)) map.set(k, map.size);
      tris.push(map.get(k)!);
    }
  }
  const n = map.size;
  const P = new Float32Array(n * HAIR_LAYERS * 3);
  const R = new Float32Array(n * HAIR_LAYERS * 3);
  const L = new Float32Array(n * HAIR_LAYERS * 2);
  const index: number[] = [];
  const thick = 0.009 + 0.011 * long;
  for (let l = 0; l < HAIR_LAYERS; l++) {
    const h = (l + 0.3) / HAIR_LAYERS;
    for (const [k, i] of map) {
      const o = (l * n + i) * 3;
      const edge = over(k);
      const grow = THREE.MathUtils.smoothstep(edge, -0.004, 0.035);
      const x = pos.getX(k);
      const y = pos.getY(k);
      const z = pos.getZ(k);
      const lump = 1 + 0.25 * Math.sin(70 * x + 40 * z) * Math.sin(55 * z - 30 * y);
      const r = thick * h * (0.25 + 0.75 * grow) * lump;
      // Combed back and down, more at the tips.
      const comb = thick * h * h * 0.5;
      P[o] = x + nor.getX(k) * r;
      P[o + 1] = y + nor.getY(k) * r - comb * 0.35;
      P[o + 2] = z + nor.getZ(k) * r - comb;
      R[o] = x;
      R[o + 1] = y;
      R[o + 2] = z;
      L[(l * n + i) * 2] = h;
      L[(l * n + i) * 2 + 1] = edge;
    }
    for (const t of tris) index.push(l * n + t);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('scalp', new THREE.BufferAttribute(R, 3));
  geo.setAttribute('strand', new THREE.BufferAttribute(L, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.translate(-body.pivots[4].x, -body.pivots[4].y, -body.pivots[4].z);
  return geo;
}

const HASH = /* glsl */ `
float bHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float bNoise( vec3 x ) {
	vec3 i = floor( x ); vec3 f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( mix( bHash( i ), bHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( bHash( i + vec3( 0, 1, 0 ) ), bHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
		mix( mix( bHash( i + vec3( 0, 0, 1 ) ), bHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( bHash( i + vec3( 0, 1, 1 ) ), bHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}`;

export interface BodyUniforms {
  suit: { value: THREE.Color };
  skin: { value: THREE.Color };
  hair: { value: THREE.Color };
  face: { value: THREE.Texture };
  /** 0 bald and shaved .. 1 full head of hair. */
  scalp: { value: number };
}

/**
 * One material for the whole body: wetsuit, bare hands, feet and head are told apart by where the
 * fragment sits on the rest pose, so the cuffs and the collar stay sharp whatever the pose.
 */
export function bodyMaterial(u: BodyUniforms, joints: Joints): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.5, metalness: 0, sheen: 1, sheenRoughness: 0.55, sheenColor: '#2c333b' });
  const foreDir = new THREE.Vector3().subVectors(joints.wrist, joints.elbow).normalize();
  mat.onBeforeCompile = (s) => {
    s.uniforms.uSuit = u.suit;
    s.uniforms.uSkin = u.skin;
    s.uniforms.uHair = u.hair;
    s.uniforms.uFace = u.face;
    s.uniforms.uScalp = u.scalp;
    s.uniforms.uWrist = { value: joints.wrist };
    s.uniforms.uFore = { value: foreDir };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vRest;
uniform vec3 uSuit; uniform vec3 uSkin; uniform vec3 uHair;
uniform sampler2D uFace;
uniform float uScalp;
uniform vec3 uWrist; uniform vec3 uFore;
${HASH}
float faceV( float y ) {
	// Rows of the face texture (eyes, nose, mouth, chin) against the same features of the mesh.
	if ( y > 1.670 ) return 0.40 - ( y - 1.670 ) / 0.200;
	if ( y > 1.622 ) return 0.40 + ( 1.670 - y ) / 0.240;
	if ( y > 1.597 ) return 0.60 + ( 1.622 - y ) / 0.185;
	return 0.735 + ( 1.597 - y ) / 0.165;
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
	vec3 rp = vec3( abs( vRest.x ), vRest.yz );
	float aa = max( 0.0012, fwidth( rp.y ) + fwidth( rp.x ) );
	float cuff = dot( rp - uWrist, uFore ) + 0.022;
	float collar = rp.y - ( 1.512 - 0.32 * ( rp.z - 0.01 ) );
	float ankle = 0.098 - rp.y;
	float bare = max( rp.x > 0.36 ? smoothstep( -aa, aa, cuff ) : 0.0, max( smoothstep( -aa, aa, collar ), smoothstep( -aa, aa, ankle ) ) );
	float hem = max( rp.x > 0.36 ? 1.0 - smoothstep( 0.004, 0.007, abs( cuff + 0.012 ) ) : 0.0, max( 1.0 - smoothstep( 0.003, 0.006, abs( collar + 0.014 ) ), 1.0 - smoothstep( 0.003, 0.006, abs( ankle + 0.012 ) ) ) );
	// Neoprene: padded knees, glued seams down the sides and around the shoulders, a little wear.
	float knee = smoothstep( 0.0, 0.01, 0.085 - length( ( rp - vec3( 0.15, 0.53, 0.09 ) ) * vec3( 1.25, 0.72, 1.0 ) ) );
	float seam = 1.0 - smoothstep( 0.0012, 0.0032, abs( rp.z + 0.012 - 0.03 * sin( rp.y * 7.0 ) ) );
	seam = max( seam, 1.0 - smoothstep( 0.0012, 0.0032, abs( rp.x - 0.165 - 0.25 * ( rp.y - 1.42 ) ) + step( rp.y, 1.24 ) ) );
	seam = max( seam, ( 1.0 - smoothstep( 0.0012, 0.0030, abs( rp.y - 1.075 - 0.10 * rp.x ) ) ) * step( rp.x, 0.21 ) );
	vec3 suit = uSuit * ( 0.85 + 0.3 * bNoise( rp * 38.0 ) );
	// Charcoal panels down the flanks, the inside of the legs and along the forearms.
	float panel = max( smoothstep( 0.0, 0.004, rp.x - 0.118 - 0.22 * abs( rp.y - 1.16 ) ) * step( rp.y, 1.36 ) * step( 0.98, rp.y ), step( 0.395, rp.x ) );
	suit += 0.016 * panel;
	suit = mix( suit, suit * 1.9 + 0.012, 0.55 * knee );
	suit = mix( suit, suit * 0.35, 0.7 * seam );
	suit = mix( suit, uSuit * 2.2 + 0.02, 0.6 * hem );
	// Skin: blotchy, redder on knuckles, nose and ears.
	float blot = bNoise( rp * 45.0 );
	vec3 skin = uSkin * ( 0.9 + 0.2 * blot );
	float ear = smoothstep( 0.070, 0.082, rp.x ) * step( 1.55, rp.y );
	skin = mix( skin, skin * vec3( 1.12, 0.82, 0.78 ), 0.55 * ear + 0.25 * step( rp.y, 1.4 ) );
	if ( rp.y > 1.52 ) {
		vec2 fuv = vec2( 0.5 + vRest.x / 0.150, 1.0 - faceV( rp.y ) );
		vec2 fo = ( vec2( fuv.x, 1.0 - fuv.y ) - vec2( 0.5, 0.52 ) ) / vec2( 0.46, 0.50 );
		float onFace = ( 1.0 - smoothstep( 0.68, 1.0, length( fo ) ) ) * smoothstep( 0.035, 0.065, rp.z );
		skin = mix( skin, texture2D( uFace, clamp( fuv, 0.0, 1.0 ) ).rgb, onFace );
		// Scalp under the hair, down to a shadow of stubble on a shaved head.
		float ang = atan( rp.x, rp.z - 0.035 );
		float line = ang < 1.25 ? mix( 1.745, 1.668, smoothstep( 0.5, 1.25, ang ) ) : mix( 1.668, 1.60, smoothstep( 1.7, 2.4, ang ) );
		skin = mix( skin, uHair * 0.8, smoothstep( -0.002, 0.012, rp.y - line ) * mix( 0.35, 1.0, uScalp ) );
	}
	diffuseColor.rgb = mix( suit, skin, bare );`,
      )
      .replace(
        'float roughnessFactor = roughness;',
        'float roughnessFactor = mix( mix( 0.42, 0.62, max( knee, seam ) ), 0.52, bare ) + 0.12 * ( bNoise( rp * 24.0 ) - 0.5 );',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
	{
		// Neoprene creases where it bunches: behind the knees, at the waist, the elbows and the armpits.
		float fold = exp( -pow( ( rp.y - 0.53 ) / 0.09, 2.0 ) ) + 0.7 * exp( -pow( ( rp.y - 1.07 ) / 0.10, 2.0 ) ) + 0.8 * exp( -pow( length( rp - vec3( 0.36, 1.25, 0.02 ) ) / 0.09, 2.0 ) ) + 0.35;
		vec3 q = rp * vec3( 16.0, 62.0, 16.0 );
		float c0 = bNoise( q );
		vec3 g = vec3( bNoise( q + vec3( 0.4, 0, 0 ) ) - c0, bNoise( q + vec3( 0, 0.4, 0 ) ) - c0, bNoise( q + vec3( 0, 0, 0.4 ) ) - c0 );
		normal = normalize( normal - ( viewMatrix * vec4( g, 0.0 ) ).xyz * 0.55 * fold * ( 1.0 - bare ) );
	}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
	// Daylight thrown back up by the water and the foam all around: the shaded side is never black.
	totalEmissiveRadiance += diffuseColor.rgb * mix( 0.4, 0.3, bare ) * ( 1.0 - 0.45 * normal.y );`,
      );
  };
  return mat;
}

export function hairMaterial(u: BodyUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uHair = u.hair;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 scalp;\nattribute vec2 strand;\nvarying vec3 vScalp;\nvarying vec2 vStrand;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvScalp = scalp;\nvStrand = strand;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vScalp;\nvarying vec2 vStrand;\nuniform vec3 uHair;\n${HASH}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
	// Strands run front to back over the crown and down the sides.
	vec3 sp = vScalp * vec3( 520.0, 150.0, 110.0 );
	float st = 0.65 * bNoise( sp ) + 0.35 * bNoise( vScalp * vec3( 180.0, 90.0, 60.0 ) + 7.0 );
	float edge = smoothstep( -0.006, 0.012, vStrand.y + 0.022 * ( bNoise( vScalp * vec3( 420.0, 45.0, 160.0 ) ) - 0.5 ) );
	if ( st * ( 0.55 + 0.6 * edge ) < 0.22 + 0.5 * vStrand.x || edge < 0.35 ) discard;
	diffuseColor.rgb = uHair * ( 0.35 + 0.75 * vStrand.x ) * ( 0.7 + 0.6 * st );`,
      );
  };
  return mat;
}
