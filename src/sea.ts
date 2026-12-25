import * as THREE from 'three';
import { BEACH_Z, CHOP, COLS, DX, X0, newColumn, secondSwell, smoothstep, waveColumn, type Wave } from './wave';
import type { Bed } from './bed';
import type { WaterPalette } from './palette';
import { tileableFbm } from './noise';
import { FoamField } from './foam';
import { WAKE_SIZE } from './wake';
import type { Detail } from './quality';

// The water as it is drawn. The processor only hands over a small table with the state of every wave
// (WAVE_GLSL reads it) and says where the rows of the grid lie; the graphics card builds the surface
// from it, with the same cross-section the board rides on (waveSection in wave.ts). Lumps, foam and
// ripples are laid on top here and exist nowhere else. See docs/physics/water-detail.md.

const X_MIN = -90;
const X_MAX = 90;
const Z_MAX = BEACH_Z + 10;
/** The water goes on to the horizon past the simulated stretch. */
const FAR_X = 1100;
const FAR_Z = -1100;
const UV_SCALE = 1 / 6;
const FLOOR_STEP = 2;
/** The sand is only drawn where it is this shallow or less. */
const FLOOR_DEPTH = 5;
/** Side of the noise table that makes the whitewater lumpy, and of the square (m) it covers. */
const LUMPS = 128;
const LUMP_M = 16;
/** Rows of the grid beyond the simulated water, and rows along a lip: out on top, back underneath. */
const FAR_ROWS = 10;
const LIP_ROWS = 14;
const LIP_OUT = 8;
/** Most waves in the water at once (eleven have been seen), and lips in the air. */
const MAX_WAVES = 14;
const MAX_LIPS = 5;
/** Table of still-water depth, one metre apart. */
const BED_Z0 = -260;
const BED_N = 340;
/** A new wave comes up over this many metres. */
const RISE = 25;
/** Seconds between two steps of the drifting foam. */
const FOAM_STEP = 1 / 20;

/** Bumps and hollows on the sand, flatter in the shallows. */
function floorY(bed: Bed, x: number, z: number): number {
  const h = bed.depth(z);
  const bump =
    0.12 * Math.sin(0.23 * x + 0.41 * z) * Math.sin(0.17 * z - 0.31 * x + 1.3) +
    0.07 * Math.sin(0.61 * x - 0.53 * z + 0.4) +
    0.04 * Math.sin(1.3 * x + 0.9 * z);
  return -h + bump * Math.min(1, h / 1.2);
}

/**
 * Tileable foam patterns. R: soft fbm. G: the lace foam breaks up into, the walls between big bubbles
 * of a cellular noise (1 on the walls), torn open here and there. B: the same, finer.
 */
function foamNoiseMap(size = 512): THREE.DataTexture {
  const a = tileableFbm(53, 4, 5);
  const wx = tileableFbm(71, 5, 4);
  const wz = tileableFbm(19, 5, 4);
  const torn = tileableFbm(83, 7, 3);
  const cells = (n: number, seed: number) => {
    const pts = new Float32Array(n * n * 2);
    let s = seed;
    for (let i = 0; i < pts.length; i++) {
      s = (s * 16807) % 2147483647;
      pts[i] = s / 2147483647;
    }
    // Distance to the wall between the two nearest cell centres.
    return (u: number, v: number): number => {
      const x = u * n;
      const y = v * n;
      const cx = Math.floor(x);
      const cy = Math.floor(y);
      let d1 = 9;
      let d2 = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const k = ((((cy + j) % n) + n) % n) * n + ((((cx + i) % n) + n) % n);
          const dx = cx + i + pts[k * 2] - x;
          const dy = cy + j + pts[k * 2 + 1] - y;
          const d = dx * dx + dy * dy;
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) d2 = d;
        }
      }
      return Math.sqrt(d2) - Math.sqrt(d1);
    };
  };
  const big = cells(9, 311);
  const small = cells(24, 977);
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const v = j / size;
      const n = a(u, v);
      const du = u + 0.2 * (wx(u, v) - 0.5);
      const dv = v + 0.2 * (wz(u, v) - 0.5);
      const whole = smoothstep(0.36, 0.56, torn(u, v));
      const k = (j * size + i) * 4;
      data[k] = 255 * Math.min(1, Math.max(0, 1.6 * n - 0.3));
      data[k + 1] = 255 * Math.pow(Math.max(0, 1 - 1.25 * big(du, dv)), 2) * (0.25 + 0.75 * whole);
      data[k + 2] = 255 * Math.pow(Math.max(0, 1 - 1.15 * small(du, dv)), 1.6) * (1.1 - 0.5 * whole);
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tileable ripple normal map from a noise heightfield plus a little directional chop, so it does not read as a lattice.
 * Alpha holds twice the squared slope: against the mean slope of a mipmap it tells how much ripple the distance has blurred away.
 */
function rippleNormalMap(size = 256): THREE.DataTexture {
  const fbm = tileableFbm(31, 3, 5);
  const fine = tileableFbm(97, 16, 3);
  const h = (u: number, v: number): number =>
    1.6 * fbm(u, v) + 0.5 * fine(u, v) + 0.04 * Math.sin(2 * Math.PI * (5 * u + 2 * v)) + 0.025 * Math.sin(2 * Math.PI * (-3 * u + 7 * v));
  const data = new Uint8Array(size * size * 4);
  const e = 1 / size;
  const strength = 0.07;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size;
      const v = j / size;
      const dx = (h(u + e, v) - h(u - e, v)) / (2 * e);
      const dy = (h(u, v + e) - h(u, v - e)) / (2 * e);
      const n = new THREE.Vector3(-dx * strength, -dy * strength, 1).normalize();
      const k = (j * size + i) * 4;
      data[k] = (n.x * 0.5 + 0.5) * 255;
      data[k + 1] = (n.y * 0.5 + 0.5) * 255;
      data[k + 2] = (n.z * 0.5 + 0.5) * 255;
      data[k + 3] = Math.min(1, 2 * (n.x * n.x + n.y * n.y)) * 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Noise with its two slopes, for lumps that bend the light as well as the outline. */
function lumpMap(): THREE.DataTexture {
  const fbm = tileableFbm(43, 4, 4);
  const v = new Float32Array(LUMPS * LUMPS);
  for (let j = 0; j < LUMPS; j++) for (let i = 0; i < LUMPS; i++) v[j * LUMPS + i] = 2 * fbm(i / LUMPS, j / LUMPS) - 0.94;
  const data = new Uint8Array(LUMPS * LUMPS * 4);
  const at = (i: number, j: number) => v[(j & (LUMPS - 1)) * LUMPS + (i & (LUMPS - 1))];
  const e = (2 * LUMP_M) / LUMPS;
  const byte = (x: number) => Math.round(255 * Math.min(1, Math.max(0, 0.5 + 0.5 * x)));
  for (let j = 0; j < LUMPS; j++) {
    for (let i = 0; i < LUMPS; i++) {
      const k = (j * LUMPS + i) * 4;
      data[k] = byte(at(i, j));
      data[k + 1] = byte((at(i + 1, j) - at(i - 1, j)) / e / 4);
      data[k + 2] = byte((at(i, j + 1) - at(i, j - 1)) / e / 4);
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, LUMPS, LUMPS);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const f = (n: number) => n.toFixed(4);

/**
 * The surface, line for line the same as waveColumn and waveSection in wave.ts. `plan` is where the
 * water lay before the wave leaned it forward.
 */
export const WAVE_GLSL = /* glsl */ `
uniform highp sampler2D waveMap;
uniform int uWaves;
uniform vec4 uChop[ 3 ];
uniform vec4 uSwell;
uniform vec2 uSwellZ;

struct Column {
	float cz, zx, m, amp, ax, kf, kb, D, dip, foam, age, steep, thrown, reach;
};

float sech2( float x ) {
	float a = x * x;
	if ( a > 100.0 ) return 0.0;
	float ch = 1.0 + a * ( 1.0 / 2.0 + a * ( 1.0 / 24.0 + a * ( 1.0 / 720.0 + a * ( 1.0 / 40320.0 + a / 3628800.0 ) ) ) );
	return 1.0 / ( ch * ch );
}

float columnAt( float x, out int i ) {
	float u = clamp( ( x - ${f(X0)} ) / ${f(DX)}, 0.0, ${f(COLS - 1.0001)} );
	i = int( u );
	return u - float( i );
}

vec4 crestLine( int w, int i, float t ) {
	return mix( texelFetch( waveMap, ivec2( i, 3 * w ), 0 ), texelFetch( waveMap, ivec2( i + 1, 3 * w ), 0 ), t );
}

void readColumn( int w, int i, float t, out Column c ) {
	vec4 a0 = texelFetch( waveMap, ivec2( i, 3 * w ), 0 );
	vec4 b0 = texelFetch( waveMap, ivec2( i + 1, 3 * w ), 0 );
	vec4 r0 = mix( a0, b0, t );
	vec4 r1 = mix( texelFetch( waveMap, ivec2( i, 3 * w + 1 ), 0 ), texelFetch( waveMap, ivec2( i + 1, 3 * w + 1 ), 0 ), t );
	vec4 a2 = texelFetch( waveMap, ivec2( i, 3 * w + 2 ), 0 );
	vec4 b2 = texelFetch( waveMap, ivec2( i + 1, 3 * w + 2 ), 0 );
	vec4 r2 = mix( a2, b2, t );
	c.cz = r0.x;
	c.amp = r0.y;
	c.kf = r0.z;
	c.kb = r0.w;
	c.ax = ( b0.y - a0.y ) / ${f(DX)};
	float seg = ( b0.x - a0.x ) / ${f(DX)};
	c.zx = t < 0.5 ? mix( a2.x, seg, 2.0 * t ) : mix( seg, b2.x, 2.0 * t - 1.0 );
	c.m = sqrt( 1.0 + c.zx * c.zx );
	c.D = r1.x;
	c.dip = r1.y;
	c.foam = r1.z;
	c.age = r1.w;
	c.steep = r2.y;
	c.thrown = r2.z;
	c.reach = r2.w;
}

// Height, lean forward, and how both change along x and z.
struct Surface {
	float h, hx, hz, l, lx, lz;
};

// One wave at e (m ahead of its crest line, square to it); S is its height as a share of the crest's.
float addWave( Column c, float e, inout Surface s ) {
	float k = e > 0.0 ? c.kf : c.kb;
	float S = sech2( k * e );
	float T = sech2( 1.2 * ( c.kf * e - 2.2 ) );
	float dS = -2.0 * k * S * sqrt( max( 0.0, 1.0 - S ) ) * sign( e );
	float dT = -2.4 * c.kf * T * sqrt( max( 0.0, 1.0 - T ) ) * sign( c.kf * e - 2.2 );
	float dy = c.amp * ( dS - c.dip * dT ) / c.m;
	float y = S - c.dip * T;
	float dl = 3.0 * c.D * S * S * dS;
	s.h += c.amp * y;
	s.hz += dy;
	s.hx += c.ax * y - c.zx * dy;
	s.l += c.D * S * S * S * c.m;
	s.lz += dl;
	s.lx -= c.zx * dl;
	return S;
}

void addChop( vec2 plan, float calm, inout Surface s ) {
	for ( int n = 0; n < 3; n ++ ) {
		float ph = uChop[ n ].y * plan.x + uChop[ n ].z * plan.y + uChop[ n ].w;
		s.h += calm * uChop[ n ].x * cos( ph );
		s.hx -= calm * uChop[ n ].x * uChop[ n ].y * sin( ph );
		s.hz -= calm * uChop[ n ].x * uChop[ n ].z * sin( ph );
	}
	float a = calm * uSwell.x * ( 1.0 - smoothstep( uSwellZ.x, uSwellZ.y, plan.y ) );
	float ph = uSwell.y * plan.x + uSwell.z * plan.y + uSwell.w;
	s.h += a * cos( ph );
	s.hx -= a * uSwell.y * sin( ph );
	s.hz -= a * uSwell.z * sin( ph );
}
`;

const VARYINGS = /* glsl */ `
varying float vFoam;
varying float vFace;
varying float vTear;
varying float vDepth;
varying vec3 vPos;
varying vec3 vTint;
// Standing wave: how steep, height on its face as a share of the crest's, metres of water to the light behind it.
varying vec3 vWall;
// Whitewater: height of the lump (-1 hollow .. 1 head), and how fresh.
varying vec2 vLump;`;

/** Points along the outline of the board. */
const HULL_N = 25;

// The board as the water sees it: heading, where its middle is, half its size, and how far a point lies outside it.
const HULL_GLSL = /* glsl */ `
uniform vec3 uBoard;
uniform vec4 uHull;
// Half length, nothing, middle; and 1, or 0 once the board tumbles in a fall.
uniform vec4 uHullSize;
// Half its width from nose to tail, at points that crowd together towards the ends.
uniform float uOutline[ ${HULL_N} ];

// Along the board from its middle, and across it (towards its local +x).
vec2 onBoard( vec2 p ) {
	vec2 q = p - uBoard.xy;
	return vec2( dot( q, uHull.xy ) - uHullSize.z, dot( q, vec2( uHull.y, - uHull.x ) ) );
}

float offBoard( vec2 b ) {
	float at = acos( clamp( b.x / uHullSize.x, -1.0, 1.0 ) ) * ${f((HULL_N - 1) / Math.PI)};
	int i = min( int( at ), ${HULL_N - 2} );
	vec2 q = abs( b ) - vec2( uHullSize.x, mix( uOutline[ i ], uOutline[ i + 1 ], at - float( i ) ) );
	return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 );
}
`;

const vertexHead = (d: Detail, lip: boolean): string => /* glsl */ `
${WAVE_GLSL}
${VARYINGS}
${HULL_GLSL}
uniform highp sampler2D rowMap;
uniform highp sampler2D bedMap;
uniform sampler2D lumpMap;
uniform float uTime;
uniform float uMid;
uniform vec2 uTrim;
uniform vec3 uDeep;
uniform vec3 uLit;
uniform int uLips[ ${MAX_LIPS} ];

vec3 lump( vec2 p ) {
	return ( textureLod( lumpMap, p / ${f(LUMP_M)}, 0.0 ).xyz * 2.0 - 1.0 ) * vec3( 1.0, 4.0, 4.0 );
}

// Water over the sand: the bed of the spot with the bumps of floorY.
float floorAt( vec2 p ) {
	float u = clamp( p.y - ${f(BED_Z0)}, 0.0, ${f(BED_N - 1.001)} );
	int i = int( u );
	float h = mix( texelFetch( bedMap, ivec2( i, 0 ), 0 ).r, texelFetch( bedMap, ivec2( i + 1, 0 ), 0 ).r, u - float( i ) );
	float bump = 0.12 * sin( 0.23 * p.x + 0.41 * p.y ) * sin( 0.17 * p.y - 0.31 * p.x + 1.3 ) + 0.07 * sin( 0.61 * p.x - 0.53 * p.y + 0.4 );
	// Past the edges of the sand there is nothing to see down there: call it deep.
	return - h + bump * min( 1.0, h / 1.2 ) - max( 0.0, abs( p.x ) - 78.0 );
}

vec3 seaPos;
vec3 seaNormal;
vec2 seaUv;

void buildSea() {
	float x = uMid + position.x;
	int ci;
	float ct = columnAt( x, ci );
	int row = int( position.y );
	vec2 plan = vec2( x, 0.0 );
	float far_ = 0.0;
	int lipWave = -1;
${
  lip
    ? /* glsl */ `
	lipWave = uLips[ gl_InstanceID ];
	plan.y = crestLine( lipWave, ci, ct ).x;`
    : /* glsl */ `
	vec2 r = mix( texelFetch( rowMap, ivec2( ci, row ), 0 ).rg, texelFetch( rowMap, ivec2( ci + 1, row ), 0 ).rg, ct );
	plan.y = r.x;
	far_ = r.y;`
}

	Surface s = Surface( 0.0, 0.0, 0.0, 0.0, 0.0, 0.0 );
	// Chop too far off to be drawn by these columns only makes the shoreline flicker.
	float calm = ( 1.0 - far_ ) * clamp( 1.6 - length( vec2( position.x, plan.y - uBoard.y ) ) / 100.0, 0.0, 1.0 );
	addChop( plan, calm, s );
	float v = plan.y;
	float foamAmt = 0.0;
	float rise = 0.0;
	float face = 0.0;
	float most = 0.0;
	float tear = 0.0;
	vec3 wall = vec3( 0.0, 0.0, 9.0 );
	vec2 clump = vec2( 0.0 );
	if ( plan.y > 42.0 ) {
		float shoreFoam = min( 0.6, ( plan.y - 42.0 ) / 25.0 );
		foamAmt = shoreFoam * ( 0.6 + 0.4 * calm * sin( x * 0.7 + uTime * 2.0 + plan.y ) );
		// Backwash: thin sheets of foamy water sliding back down the beach, out to sea.
		float bw = max( 0.0, sin( 0.7 * plan.y + 2.2 * uTime + 0.4 * sin( 0.3 * x + 0.5 * uTime ) ) );
		float sheet = calm * shoreFoam * bw * bw * bw;
		foamAmt = max( foamAmt, 0.9 * sheet );
		s.h -= 0.05 * sheet;
	}
	// Under the board the water stays as the board feels it: lumps keep their distance.
	float near = 1.0;
	float billow = 0.0;
	Column lc;
	for ( int w = 0; w < uWaves; w ++ ) {
		vec4 q0 = crestLine( w, ci, ct );
		float reachF = plan.y - q0.x;
		if ( reachF * q0.z > 7.0 || reachF * q0.w < -7.0 || q0.y < 0.01 ) continue;
		Column c;
		readColumn( w, ci, ct, c );
		if ( w == lipWave ) lc = c;
		float d = plan.y - c.cz;
		float g = addWave( c, d / c.m, s );
		near = mix( 0.12, 1.0, smoothstep( 1.6, 5.0, distance( vec2( x, plan.y + s.l ), uBoard.xy ) ) );
		float L = 2.2 / c.kf;
		float y = c.amp * g;
		// Lay the textures along the surface, not the plan, or they smear on standing water.
		float slack = clamp( d > 0.0 ? ( 3.0 * L - d ) / ( 1.8 * L ) : ( 4.0 * L + d ) / ( 2.5 * L ), 0.0, 1.0 );
		v += 0.8 * slack * ( d > 0.0 ? c.amp - y : y - c.amp );
		rise = max( rise, g * min( 1.0, c.amp / 1.2 ) );
		float stand = min( 1.0, 1.5 * c.steep ) * min( 1.0, 2.0 * c.amp );
		float f_ = stand * ( d > 0.0 ? g : max( 0.0, 1.0 + 3.0 * d / L ) );
		float wall_ = d > 0.0 ? stand * smoothstep( 0.03, 0.25, g ) : f_;
		if ( wall_ > wall.x ) wall = vec3( wall_, g, 0.15 + 1.7 * min( c.amp, 1.4 ) * ( 1.0 - g ) );
		face = max( face, f_ );
		// White along the crest as it gets ready to go.
		if ( c.steep > 0.4 && d > -0.3 * L && d < 0.1 * L ) {
			float u = d / ( 0.1 * L );
			foamAmt = max( foamAmt, 0.95 * min( 1.0, ( c.steep - 0.4 ) * 2.2 ) * min( 1.0, 2.0 * c.amp ) * exp( - u * u ) * ( 0.6 + lump( vec2( 1.7 * x, 1.3 * uTime + 5.0 ) ).x ) );
		}
		if ( lipWave < 0 && c.reach > 0.0 && d > 0.0 ) {
			// Where it lands, the trough goes white and jumps back up.
			float at = c.D * c.m + c.reach;
			float w_ = max( 0.5, 0.35 * c.reach + 0.12 * c.amp );
			float off = ( d - at ) / w_;
			float land = max( 0.0, ( c.thrown - 0.8 ) / 0.35 ) * exp( - off * off );
			foamAmt = max( foamAmt, 1.3 * land );
			s.h += near * land * c.amp * ( 0.3 + 0.3 * lump( vec2( 1.4 * x, 1.4 * d - 3.0 * uTime ) ).x );
		}
		if ( c.foam > 0.0 ) {
			// Whitewater: a wall of tumbling lumps in front, thinning out into lace behind the crest.
			// Bigger waves make bigger lumps, but not in proportion.
			float size = 1.0 / max( 1.0, sqrt( 0.6 * c.amp ) );
			vec3 n1 = lump( vec2( 0.9 * size * x, 0.9 * size * d - 1.5 * uTime ) );
			float rough = near * c.foam * g * ( 0.14 + 0.44 * min( c.amp, 2.5 ) ) * min( 1.0, 2.0 * c.amp );
			vec3 sum = 0.75 * vec3( n1.x, 0.9 * size * n1.yz );
${
  d.lumpOctaves > 1
    ? /* glsl */ `			// Billows: round heads with creases between them.
			vec3 n2 = lump( vec2( 1.7 * size * x + 7.0, 1.7 * size * d - 2.4 * uTime ) );
			sum += 0.5 * vec3( 1.7 * abs( n2.x ) - 0.2, 1.7 * 1.7 * size * sign( n2.x ) * n2.yz );
			billow += rough * 0.5 * ( 1.7 * abs( n2.x ) - 0.2 );`
    : ''
}
${
  d.lumpOctaves > 2
    ? /* glsl */ `			vec3 n3 = lump( vec2( 3.6 * size * x + 2.0, 3.6 * size * d - 3.4 * uTime ) );
			sum += 0.22 * vec3( 1.7 * abs( n3.x ) - 0.2, 1.7 * 3.6 * size * sign( n3.x ) * n3.yz );`
    : ''
}
			if ( c.foam * g > most ) {
				most = c.foam * g;
				clump = vec2( sum.x, exp( - max( 0.0, c.age ) / 5.0 ) ) * c.foam;
			}
			s.h += rough * sum.x;
			s.hx += rough * sum.y;
			s.hz += rough * sum.z;
			float toe = ( 0.42 * L + 0.3 * c.amp ) * ( 1.25 + 0.7 * n1.x );
			float old = exp( - max( 0.0, c.age ) / 7.0 );
			float front = d > 0.0 ? clamp( 1.0 + ( toe - d ) / ( 0.16 * L ), 0.0, 1.0 ) : max( 0.0, 1.0 + ( d / L ) * ( 0.35 + 0.35 * ( 1.0 - old ) ) + 0.4 * n1.x );
			foamAmt = max( foamAmt, c.foam * front * ( d > -0.6 * L ? 1.0 : 0.6 + 0.4 * old ) );
			face *= 1.0 - c.foam;
			wall.x *= 1.0 - c.foam;
		}
	}
	float fwd = max( 0.02, 1.0 + s.lz );
	seaNormal = normalize( vec3( s.hz * s.lx - fwd * s.hx, fwd, - s.hz ) );
	seaPos = vec3( x, s.h, plan.y + s.l + billow );
	// Water lies against the hull: it follows the bottom of the board, except under a nose that planes clear.
	vec2 bd = onBoard( seaPos.xz );
	float hug = uHullSize.w * ( 1.0 - smoothstep( 0.05, 0.8, offBoard( bd ) ) );
	if ( hug > 0.0 ) {
		float bottom = uBoard.z + uTrim.x * ( bd.x + uHullSize.z ) - uTrim.y * bd.y;
		float want = bottom + 0.075 - 0.09 * max( 0.0, bd.x / uHullSize.x );
		seaPos.y += hug * clamp( want - seaPos.y, -0.35, 0.3 );
	}
${
  lip
    ? /* glsl */ `
	if ( lc.reach > 0.0 ) {
		// The lip, as lipSection in wave.ts: a sheet thrown from the crest, and back along its underside.
		bool under = row >= ${LIP_OUT + 1};
		float rq = under ? 1.0 - ( float( row - ${LIP_OUT + 1} ) + 0.5 ) / ${f(LIP_ROWS - LIP_OUT - 1.5)} : float( row ) / ${f(LIP_OUT)};
		rq = clamp( rq, 0.0, 1.0 );
		float q = rq * ( 1.0 + 0.22 * lump( vec2( 1.3 * x, 0.7 * uTime ) ).x );
		float a = lc.thrown * q;
		vec2 to = vec2( lc.reach * a, - lc.amp * a * a );
		vec2 vel = vec2( lc.reach, - 2.0 * lc.amp * a );
		if ( under ) {
			float k = lc.amp * 0.13 * min( 1.0, 4.0 * lc.thrown ) * sqrt( max( 0.0, 1.0 - q ) ) / max( 1e-4, length( vel ) );
			to += vec2( vel.y, - vel.x ) * k;
		}
		seaPos.y = max( -0.05, seaPos.y + to.y );
		seaPos.z += to.x;
		v += 1.3 * lc.reach * a;
		vec3 ln = normalize( vec3( vel.y * lc.zx - vel.x * lc.ax, vel.x, - vel.y ) );
		seaNormal = under ? - ln : normalize( mix( seaNormal, ln, min( 1.0, 3.0 * q ) ) );
		// The sheet is clear water at the root and shreds into white towards its edge.
		foamAmt = max( foamAmt, min( 1.0, lc.thrown ) * clamp( ( q - ( under ? 0.55 : 0.2 ) ) / 0.5, 0.0, 1.0 ) + 0.25 * lump( vec2( 2.5 * x, 4.0 * q - 2.0 * uTime ) ).x );
		face = min( 1.0, max( face, 0.8 * lc.steep ) );
		wall = vec3( face, 1.0, 0.12 );
		tear = max( 0.0, ( rq - 0.55 ) / 0.45 ) * min( 1.0, 1.6 * lc.thrown );
	}`
    : ''
}
	seaUv = vec2( x, v ) * ${f(UV_SCALE)};
	vFoam = min( 1.0, foamAmt );
	vFace = face;
	vTear = tear;
	vPos = seaPos;
	vWall = wall;
	vLump = clump;
	vTint = mix( uDeep, uLit, min( 1.0, rise ) );
	vDepth = seaPos.y - floorAt( seaPos.xz );
}
`;

/**
 * Scrolling layers of the ripple map at different scales, each turned its own way so that the tile never shows.
 * `slack` gathers the ripple too fine for these pixels, as the variance of its slope: it comes back as roughness.
 */
const ripples = (layers: number): string => /* glsl */ `
	float eye = length( vViewPosition );
	float slack = 0.0;
	float calmFace = 1.0 - 0.45 * face;
	vec2 nA = ripple( vNormalMapUv + vec2( 0.021, 0.034 ) * uTime, 0.21, slack );
${
  layers < 2
    ? `	vec2 slope = 0.36 * nA;
	vec2 rag = 0.6 * nA;
	slack *= 3.0;`
    : `	vec2 nB = TURN_B * ripple( vNormalMapUv * TURN_B * 2.3 + vec2( -0.047, 0.013 ) * uTime, 0.135, slack );
	vec2 slope = 0.21 * nA + 0.135 * nB;
	vec2 rag = 0.66 * nB + 0.36 * nA;
${layers > 2 ? '	slope += 0.25 * ( TURN_C * ripple( vNormalMapUv * TURN_C * 0.37 + vec2( 0.009, -0.016 ) * uTime, 0.25, slack ) );' : '	slope *= 1.35;\n	slack *= 1.8;'}
${
  layers > 2
    ? `	// Up a standing face the ripples are drawn out into ribs.
	vec2 rib = texture2D( normalMap, vNormalMapUv * vec2( 2.3, 0.55 ) + vec2( 0.0, 0.05 * uTime ) ).xy * 2.0 - 1.0;
	slope = mix( slope, 0.6 * slope + vec2( 0.3, 0.09 ) * rib, 0.8 * wall.x );`
    : ''
}
${layers > 3 ? '	slope += 0.12 * clamp( 1.0 - eye / 22.0, 0.0, 1.0 ) * ripple( vNormalMapUv * 6.1 + vec2( 0.11, 0.07 ) * uTime, 0.0, slack );' : ''}`
}
	slope *= calmFace * ( 1.0 - 0.5 * smoothstep( 40.0, 200.0, eye ) );
	vec3 mapN = normalize( vec3( mix( slope, rag, foamMask ), 1.0 ) );`;

const FRAGMENT_HEAD = /* glsl */ `
${VARYINGS}
${HULL_GLSL}
uniform float uTime;
uniform sampler2D foamMap;
uniform sampler2D patchMap;
uniform sampler2D wakeMap;
uniform vec4 uPatch;
uniform vec3 shallowColor;
uniform vec3 foamColor;
uniform vec3 clearColor;
uniform vec3 uHullColor;
uniform vec3 uRiderColor;
uniform vec3 uSunView;
uniform vec3 uSunDir;
uniform vec3 uGlareColor;
uniform float uGlare;
uniform vec3 uHazeSun;
uniform vec3 uHazeFar;
uniform float uHazeLow;

const mat2 TURN_B = mat2( 0.788, 0.616, -0.616, 0.788 );
const mat2 TURN_C = mat2( 0.454, -0.891, 0.891, 0.454 );

// Rider (x) and board (y) in the way of a ray from the water: for their shadow and their reflection.
vec2 inTheWay( vec3 from, vec3 dir ) {
	vec2 to = uBoard.xy - from.xz;
	float t = max( 0.0, dot( to, dir.xz ) / max( 1e-4, dot( dir.xz, dir.xz ) ) );
	float h = from.y + t * dir.y - uBoard.z;
	float miss = length( to - t * dir.xz );
	float body = ( 1.0 - smoothstep( 0.08, 0.34 + 0.1 * t, miss ) ) * smoothstep( 0.05, 0.3, h ) * ( 1.0 - smoothstep( 1.45, 1.75, h ) );
	float up = max( 0.0, uBoard.z + 0.12 - from.y ) / max( 0.05, dir.y );
	float hull = ( 1.0 - smoothstep( -0.12 - 0.1 * up, 0.08 + 0.25 * up, offBoard( onBoard( from.xz + up * dir.xz ) ) ) ) * step( 0.0, dir.y );
	return vec2( body, hull );
}`;

/** The textures run along x and down the surface: known, not worked out from neighbouring pixels, which goes wrong where they bunch up. */
const FRAME = /* glsl */ `
	tbn[ 0 ] = normalize( viewMatrix[ 0 ].xyz - normal * dot( normal, viewMatrix[ 0 ].xyz ) );
	tbn[ 1 ] = cross( tbn[ 0 ], normal );`;

/** One ripple layer: its slope here, and what is lost of it at this distance (times its weight squared). */
const RIPPLE_HEAD = /* glsl */ `
vec2 ripple( vec2 uv, float weight, inout float slack ) {
	vec4 n = texture2D( normalMap, uv );
	n.xy = n.xy * 2.0 - 1.0;
	slack += weight * weight * max( 0.0, 0.5 * n.a - dot( n.xy, n.xy ) );
	return n.xy;
}`;

const colorFragment = (reads: number, lip: boolean): string => /* glsl */ `
	// Along the edge of a triangle these can come out beyond their ends.
	float face = clamp( vFace, 0.0, 1.0 );
	vec3 wall = vec3( clamp( vWall.xy, 0.0, 1.0 ), max( 0.0, vWall.z ) );
	diffuseColor.rgb = vTint;
	// Depth tint: light travels through the water along the view ray (Beer-Lambert), so shallow
	// water and glancing looks show the sand through, deep water looking straight down is dark.
	float ndv = max( 0.1, dot( normalize( vViewPosition ), normalize( vNormal ) ) );
	float absorb = 1.0 - exp( -0.8 * max( 0.0, vDepth ) / ndv );
	diffuseColor.rgb = mix( shallowColor, diffuseColor.rgb, max( absorb, min( 1.0, 2.0 * face ) ) );
	// Water drawn up the face leaves long vertical streaks.
	float streak = ${reads > 2 ? 'texture2D( foamMap, vec2( vNormalMapUv.x * 1.7, vNormalMapUv.y * 0.16 + 0.03 * uTime ) ).r' : '0.5'};
	// A standing wave is dark low down, where metres of water lie behind it.
	diffuseColor.rgb *= mix( 1.0, ( 0.42 + 0.5 * wall.y ) * ( 0.8 + 0.4 * streak ), wall.x );
	${reads > 2 ? '// Wind patches and slicks, for the far water.\n	diffuseColor.rgb *= 0.82 + 0.36 * texture2D( foamMap, vNormalMapUv * vec2( 0.021, 0.047 ) ).r;' : ''}
	// Foam: solid where it is fresh; as it thins out it opens into lace, then into scattered threads.
	vec2 fuv = vNormalMapUv + 0.05 * vec2( streak, -streak );
	vec4 fA = texture2D( foamMap, fuv * 0.62 + uTime * vec2( 0.004, 0.006 ) );
	vec4 fB = texture2D( foamMap, fuv * TURN_B * 1.7 - uTime * vec2( 0.008, 0.005 ) );
	float web = 0.5 * fA.g + 0.3 * fB.b + 0.35 * fA.r;
	// Tumbling water has no lace: it ends in clumps.
	web = mix( web, 0.75 * fB.r + 0.45 * fA.r, vLump.y );
	float cover = clamp( max( vFoam, 0.62 * texture2D( patchMap, ( vPos.xz - uPatch.xy ) * uPatch.zw ).r ), 0.0, 1.0 );
	// By the board: shade under it, a line of froth along the rail, and the wake.
	vec2 bd = onBoard( vPos.xz );
	float aside = ${lip ? '99.0' : 'offBoard( bd )'};
	float shade = 0.0;
	if ( aside < 9.0 ) {
		float going = uHull.w * uHullSize.w;
		vec2 dark = inTheWay( vPos, uSunDir );
		shade = max( 0.34 * max( 0.8 * dark.x, dark.y ), 0.6 * exp( - max( 0.0, aside ) / 0.09 ) ) * uHullSize.w;
		float back = clamp( 0.75 - 0.6 * bd.x / uHullSize.x, 0.0, 1.0 );
		float rail = going * back * exp( - max( 0.0, aside ) / ( 0.05 + 0.12 * back * going ) );
		float wake = texture2D( wakeMap, vPos.xz / ${f(WAKE_SIZE)} ).r * ( 1.0 - smoothstep( 0.27, 0.38, length( vPos.xz - uBoard.xy ) / ${f(WAKE_SIZE)} ) );
		cover = max( cover, max( 0.85 * rail, wake ) );
		web = mix( web, 0.3 * fB.g + 0.45 * fB.b + 0.4 * fB.r, smoothstep( 0.0, 0.3, wake - vFoam ) );
	}
	float foamMask = smoothstep( 1.0 - cover, 1.32 - 0.17 * vLump.y - cover, 0.12 + 0.86 * web + 0.5 * cover * cover * cover ) * min( 1.0, 4.0 * cover );
${lip ? '	// The edge of the lip comes apart into strings and drops.\n	if ( vTear > 0.0 && 0.55 * fB.b + 0.35 * fA.g + 0.45 * fB.r < vTear ) discard;' : ''}
	float mid_ = ${reads > 4 ? 'texture2D( foamMap, fuv * 4.3 ).r' : 'fB.g'};
	float fine_ = ${reads > 4 ? 'texture2D( foamMap, fuv * 11.0 + 0.02 * uTime ).r' : 'fB.b'};
	float heads = 0.4 * fB.r + 0.25 * fA.r + 0.14 * mid_;
	float froth = 0.4 * fB.r + 0.25 * fA.r + 0.3 * mid_ + 0.3 * fine_ - 0.06;
${
  reads > 6
    ? `	// Close up, bubbles down to a finger's width.
	float closeUp = clamp( 1.0 - length( vViewPosition ) / 30.0, 0.0, 1.0 );
	float bubbles = texture2D( foamMap, fuv * 7.3 - 0.03 * uTime ).b + texture2D( foamMap, fuv * 19.0 ).g - 0.5;
	froth += 0.22 * closeUp * bubbles;
	heads += 0.05 * closeUp * bubbles;`
    : ''
}
	// Between the heads of the whitewater little light gets in, and it comes from the sky: grey-blue hollows.
	float open_ = mix( 0.8, smoothstep( -0.6, 0.8, 0.7 * vLump.x + 2.6 * ( fB.r - 0.42 ) + 1.1 * ( fA.r - 0.42 ) ), min( 1.0, 2.0 * abs( vLump.x ) + vLump.y ) );
	vec3 hollow = mix( vec3( 0.5, 0.59, 0.67 ), vec3( 1.0 ), open_ );
	diffuseColor.rgb = mix( diffuseColor.rgb, foamColor * hollow * ( 0.4 + 0.8 * froth ), foamMask ) * ( 1.0 - shade );
	// Clear water: the sand shows through, strongly where it is shallow; foam, standing faces and glancing looks are opaque.
	float clear = 1.0 - exp( -0.35 * max( 0.0, vDepth ) / ndv );
	float glance = pow( 1.0 - min( 1.0, ndv ), 5.0 );
	diffuseColor.a = max( max( mix( 0.25, mix( 0.92, 1.0, smoothstep( 1.8, 3.4, vDepth ) ), clear ), max( foamMask, glance ) ), max( shade, min( 1.0, 4.0 * face ) ) );`;

const glareFragment = (): string => /* glsl */ `
	vec3 viewDir = normalize( vViewPosition );
	vec2 mirrored = vec2( 0.0 );
	if ( aside < 9.0 ) mirrored = inTheWay( vPos, inverseTransformDirection( reflect( -viewDir, normalize( mix( nonPerturbedNormal, normal, 0.5 ) ) ), viewMatrix ) ) * exp( - 0.35 * max( 0.0, aside ) ) * uHullSize.w;
	{
		// Glitter: a ripple flashes where it is tilted just so that it mirrors the sun. The slope it needs is
		// that of the half vector; the ripples give the slope it has, and whatever is too fine for these
		// pixels widens the spot instead.
		vec3 up = nonPerturbedNormal;
		vec3 hv = normalize( viewDir + uSunView );
		float lost = slack;
		vec2 grain = ripple( ( vNormalMapUv + 0.03 * mapN.yx ) * vec2( 9.0, 17.0 ) + vec2( 0.13, -0.09 ) * uTime, 0.4, lost );
		vec3 need = hv / max( 0.15, dot( hv, up ) ) - normal / max( 0.15, dot( normal, up ) );
		need -= 0.4 * ( tbn[ 0 ] * grain.x + tbn[ 1 ] * grain.y );
		float s2 = 0.001 + 1.6 * lost;
		float fr = 0.02 + 0.98 * pow( 1.0 - max( 0.0, dot( viewDir, hv ) ), 5.0 );
		// Most flashes are faint, a few blinding.
		float flash = 0.12 + 5.5 * pow( clamp( fine_, 0.0, 1.0 ), 3.0 );
		float spot = min( 20.0, 0.24 * fr * mix( flash, 1.0, min( 1.0, 12.0 * lost ) ) * exp( - dot( need, need ) / s2 ) / s2 );
		totalEmissiveRadiance += uGlareColor * uGlare * spot * step( 0.0, dot( uSunView, up ) + 0.2 ) * ( 1.0 - foamMask ) * ( 1.0 - max( mirrored.x, mirrored.y ) );
		// Foam scatters light all the way through: never black in the shade.
		totalEmissiveRadiance += foamColor * hollow * uGlareColor * 0.2 * foamMask * ( 0.4 + 0.9 * froth ) * ( 1.0 - shade );
		// The sun behind the wave shines through where the water is thin; red goes first on the way.
		float behind = max( 0.0, dot( - viewDir, uSunView ) );
		vec3 through = pow( clearColor, vec3( 0.35 + 1.1 * wall.z ) );
		totalEmissiveRadiance += through * uGlareColor * wall.x * ( 0.16 + 0.75 * behind * behind ) * ( 0.7 + 0.6 * streak ) * ( 1.0 - foamMask ) * ( 1.0 - shade );
	}`;

/** The water mirrors the sky at full strength, the rider and the board where they are in the way. */
const MIRROR = /* glsl */ `
	iblIrradiance *= 0.5;
	radiance = mix( radiance, uRiderColor, 0.85 * mirrored.x );
	radiance = mix( radiance, uHullColor, 0.85 * mirrored.y );
	radiance *= 1.0 - 0.7 * foamMask;`;

/** Haze takes the colour of the sky behind it, which is not the same all around when the sun is low. */
const HAZE = /* glsl */ `
	float sunSide = 0.5 + 0.5 * dot( normalize( inverseTransformDirection( - viewDir, viewMatrix ).xz ), normalize( uSunDir.xz + 1e-5 ) );
	gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( uHazeFar, uHazeSun, mix( 1.0, sunSide * sunSide, uHazeLow ) ), fogFactor );`;

const frothBump = (reads: number): string => /* glsl */ `
	{
		// Froth is lumpy down to the hand: bump it with the broad part of its own brightness.
		vec3 px = dFdx( vViewPosition );
		vec3 py = dFdy( vViewPosition );
		vec3 r1 = cross( py, normal );
		vec3 r2 = cross( normal, px );
		float det = dot( px, r1 );
		float bump = ${reads > 2 ? '1.1' : '0.45'} * foamMask * clamp( 1.0 - length( vViewPosition ) / 60.0, 0.0, 1.0 );
		normal = normalize( max( 1e-9, abs( det ) ) * normal - bump * sign( det ) * ( dFdx( heads ) * r1 + dFdy( heads ) * r2 ) );
	}`;

function dataTexture(w: number, h: number, channels: 1 | 2 | 4): THREE.DataTexture {
  const format = { 1: THREE.RedFormat, 2: THREE.RGFormat, 4: THREE.RGBAFormat }[channels];
  const tex = new THREE.DataTexture(new Float32Array(w * h * channels), w, h, format, THREE.FloatType);
  tex.needsUpdate = true;
  return tex;
}

/** Rows of the grid that travel with a wave, as distances ahead of its crest in lengths of the wave. */
interface RowBlock {
  wave: number;
  offsets: number[];
}

/** Where one row of the grid lies: a share u of the way from one line to another. A line is fixed (-1) or goes with a wave. */
interface Row {
  a: number;
  oa: number;
  b: number;
  ob: number;
  u: number;
  far: number;
}

export class Sea {
  readonly mesh: THREE.Mesh;
  /** Lips in the air, one instance per wave that throws one. */
  readonly lips: THREE.Mesh;
  readonly beach: THREE.Mesh;
  /** Sand bottom under the water, down to where it can no longer be seen. */
  readonly floor: THREE.Mesh;
  private readonly lipGeometry: THREE.InstancedBufferGeometry;
  private readonly detail: Detail;
  private readonly waveMap = dataTexture(COLS, 3 * MAX_WAVES, 4);
  private readonly rowMap: THREE.DataTexture;
  private readonly rows: Row[] = [];
  private readonly bedMap = dataTexture(BED_N, 1, 1);
  /** Foam patches left by earlier waves, drifting with current and wind. */
  readonly patches = new FoamField(X_MIN, X_MAX, -150, Z_MAX);
  private readonly uniforms = {
    waveMap: { value: this.waveMap },
    rowMap: { value: null as THREE.DataTexture | null },
    bedMap: { value: this.bedMap },
    lumpMap: { value: lumpMap() },
    foamMap: { value: null as THREE.DataTexture | null },
    patchMap: { value: this.patches.texture },
    uPatch: { value: new THREE.Vector4() },
    uWaves: { value: 0 },
    uLips: { value: new Array<number>(MAX_LIPS).fill(0) },
    uChop: { value: CHOP.map((o) => new THREE.Vector4(o.a, o.kx, o.kz, 0)) },
    uSwell: { value: new THREE.Vector4() },
    uSwellZ: { value: new THREE.Vector2(0, 1) },
    uTime: { value: 0 },
    uMid: { value: 0 },
    /** Board: x, z and height of its bottom; heading as a vector, lean, and 0..1 how fast it goes; half length and width, middle. */
    uBoard: { value: new THREE.Vector3() },
    uHull: { value: new THREE.Vector4(0, 1, 0, 0) },
    uHullSize: { value: new THREE.Vector4(1.4, 0.4, 0.1, 0) },
    uTrim: { value: new THREE.Vector2() },
    uOutline: { value: new Float32Array(HULL_N) },
    uHullColor: { value: new THREE.Color() },
    uRiderColor: { value: new THREE.Color() },
    wakeMap: { value: null as THREE.Texture | null },
    uDeep: { value: new THREE.Color() },
    uLit: { value: new THREE.Color() },
    shallowColor: { value: new THREE.Color() },
    foamColor: { value: new THREE.Color() },
    clearColor: { value: new THREE.Color() },
    uSunView: { value: new THREE.Vector3(0, 1, 0) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uGlareColor: { value: new THREE.Color(0xffffff) },
    uGlare: { value: 1 },
    uHazeSun: { value: new THREE.Color() },
    uHazeFar: { value: new THREE.Color() },
    uHazeLow: { value: 0 },
  };
  private readonly col = newColumn();
  private spawnZ = -120;
  private breakZ = -30;
  private foamAcc = 0;

  constructor(palette: WaterPalette, detail: Detail, wake: THREE.Texture) {
    this.detail = detail;
    this.uniforms.wakeMap.value = wake;
    this.rowMap = dataTexture(COLS, detail.rows, 2);
    for (let j = 0; j < detail.rows; j++) this.rows.push({ a: -1, oa: 0, b: -1, ob: 0, u: 0, far: 0 });
    const u = this.uniforms;
    u.rowMap.value = this.rowMap;
    u.foamMap.value = foamNoiseMap(detail.foamSize);
    const p = this.patches;
    const cell = (X_MAX - X_MIN) / (p.nx - 1);
    u.uPatch.value.set(p.x0 - cell / 2, p.z0 - cell / 2, 1 / (cell * p.nx), 1 / (cell * p.nz));

    // Column positions relative to the middle: tight around the surfer, stretching out to the horizon.
    const half: number[] = [];
    for (let x = detail.fine / 2; x < FAR_X; ) {
      half.push(x);
      x += x < 11 ? detail.fine : x < 75 ? detail.fine + detail.growth * (x - 11) : 0.32 * (x - 65);
    }
    half.push(FAR_X);
    const colX = [...half.map((x) => -x).reverse(), ...half];

    const ripple = rippleNormalMap();
    this.mesh = new THREE.Mesh(gridGeometry(new THREE.BufferGeometry(), colX, detail.rows), this.material(ripple, false));
    this.lipGeometry = gridGeometry(new THREE.InstancedBufferGeometry(), colX.filter((x) => Math.abs(x) < 110), LIP_ROWS + 1);
    this.lips = new THREE.Mesh(this.lipGeometry, this.material(ripple, true));
    for (const m of [this.mesh, this.lips]) m.frustumCulled = false;
    this.mesh.renderOrder = -1;
    this.lips.renderOrder = -0.5;

    this.floor = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: palette.sand, vertexColors: true, roughness: 1 }));
    const beachGeo = new THREE.PlaneGeometry(2 * FAR_X, 80, 1, 1);
    beachGeo.rotateX(-Math.PI / 2);
    const beachMat = new THREE.MeshStandardMaterial({ color: palette.sand, roughness: 1 });
    this.beach = new THREE.Mesh(beachGeo, beachMat);
    this.beach.position.set(0, -0.15, BEACH_Z + 38);
    this.beach.rotation.x = 0.03;
    this.setPalette(palette);
  }

  private material(ripple: THREE.Texture, lip: boolean): THREE.MeshStandardMaterial {
    const d = this.detail;
    const material = new THREE.MeshStandardMaterial({
      transparent: true,
      roughness: 0.1,
      metalness: 0,
      envMapIntensity: 1,
      // The root of a lip lies in the crest: drawn just in front of it.
      polygonOffset: lip,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -8,
      normalMap: ripple,
    });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>${vertexHead(d, lip)}`)
        .replace('#include <beginnormal_vertex>', 'buildSea();\nvec3 objectNormal = seaNormal;\nvNormalMapUv = seaUv;')
        .replace('#include <begin_vertex>', 'vec3 transformed = seaPos;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>${FRAGMENT_HEAD}`)
        .replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>${RIPPLE_HEAD}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>${glareFragment()}`)
        .replace('#include <color_fragment>', colorFragment(d.foamReads, lip))
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>${FRAME}`)
        .replace('#include <normal_fragment_maps>', `${THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', ripples(d.rippleLayers))}${frothBump(d.foamReads)}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness;')
        // Water reflects 2% head-on, half of what other stuff does.
        .replace('#include <lights_physical_fragment>', 'roughnessFactor = mix( min( 0.55, sqrt( roughness * roughness + sqrt( 2.0 * slack ) ) ), 0.95, foamMask );\n#include <lights_physical_fragment>\nmaterial.specularColor = vec3( 0.02 );')
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>${MIRROR}`)
        .replace('#include <fog_fragment>', THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', HAZE))
        // The glitter is the sun's reflection already.
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3( 0.0 );');
    };
    material.customProgramCacheKey = () => (lip ? 'lip' : 'sea');
    return material;
  }

  /** Another stretch of coast: how deep it is, where its waves come up and where they break. */
  setSpot(bed: Bed, spawnZ: number, breakZ: number): void {
    this.spawnZ = spawnZ;
    this.breakZ = breakZ;
    const depth = this.bedMap.image.data as unknown as Float32Array;
    for (let i = 0; i < BED_N; i++) depth[i] = bed.depth(BED_Z0 + i);
    this.bedMap.needsUpdate = true;

    const z0 = Math.min(BEACH_Z - 20, bed.findDepth(FLOOR_DEPTH));
    const nx = Math.round((X_MAX - X_MIN) / FLOOR_STEP) + 1;
    const nz = Math.round((BEACH_Z - z0) / FLOOR_STEP) + 1;
    const pos = new Float32Array(nx * nz * 3);
    const col = new Float32Array(nx * nz * 3);
    const idx: number[] = [];
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const x = X_MIN + i * FLOOR_STEP;
        const z = BEACH_Z - (nz - 1 - j) * FLOOR_STEP;
        const y = floorY(bed, x, z);
        pos[k * 3] = x;
        pos[k * 3 + 1] = y;
        pos[k * 3 + 2] = z;
        // Wet sand goes darker with depth; ripples and patches of weed break it up.
        const grain = 0.9 + 0.1 * Math.sin(0.9 * x + 1.7 * z) * Math.sin(0.4 * x - 0.6 * z);
        const shade = (0.55 + 0.45 * Math.max(0, 1 + y / 2)) * grain;
        col[k * 3] = shade;
        col[k * 3 + 1] = shade;
        col[k * 3 + 2] = shade * 0.96;
        if (i < nx - 1 && j < nz - 1) idx.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.floor.geometry.dispose();
    this.floor.geometry = geo;
  }

  /** World-space sun direction and colour; low sun gives a longer, stronger streak. */
  setSun(dir: THREE.Vector3, color: THREE.Color, low: number): void {
    this.uniforms.uSunDir.value.copy(dir);
    this.uniforms.uGlareColor.value.copy(color);
    this.uniforms.uGlare.value = 0.55 + 0.7 * low;
  }

  /** The haze over the far water: the colour of the horizon towards a low sun and away from it. */
  setHaze(sun: THREE.Color, far: THREE.Color, low: number): void {
    this.uniforms.uHazeSun.value.copyLinearToSRGB(sun);
    this.uniforms.uHazeFar.value.copyLinearToSRGB(far);
    this.uniforms.uHazeLow.value = low;
  }

  /** Per frame: the glitter is computed in view space. Returns the sun's direction there. */
  setCamera(camera: THREE.Camera): THREE.Vector3 {
    return this.uniforms.uSunView.value.copy(this.uniforms.uSunDir.value).transformDirection(camera.matrixWorldInverse);
  }

  /** The sky the water mirrors. */
  setSky(env: THREE.Texture): void {
    for (const m of [this.mesh, this.lips]) (m.material as THREE.MeshStandardMaterial).envMap = env;
  }

  /** Size and colours of the board and its rider, for their reflection. */
  setRider(b: { nose: number; tail: number }, halfWidth: (z: number) => number, board: string, suit: string): void {
    const u = this.uniforms;
    u.uHullSize.value.set((b.nose - b.tail) / 2 + 0.02, 0, (b.nose + b.tail) / 2, 1);
    for (let i = 0; i < HULL_N; i++) u.uOutline.value[i] = halfWidth((b.nose + b.tail) / 2 + ((b.nose - b.tail) / 2) * Math.cos((Math.PI * i) / (HULL_N - 1))) + 0.02;
    u.uHullColor.value.set(board).multiplyScalar(0.7);
    u.uRiderColor.value.set(suit).multiplyScalar(0.7);
  }

  /** How the board lies as it is drawn; v is its speed through the water (m/s), `up` goes from 1 to 0 as it tumbles in a fall. */
  setBoard(p: { x: number; y: number; z: number; heading: number; pitch: number; roll: number }, v: number, up: number): void {
    const u = this.uniforms;
    u.uBoard.value.set(p.x, p.z, p.y);
    u.uHull.value.set(Math.sin(p.heading), Math.cos(p.heading), p.roll, smoothstep(0.4, 4, v));
    u.uHullSize.value.w = up;
    u.uTrim.value.set(Math.tan(p.pitch), Math.tan(p.roll));
  }

  setPalette(p: WaterPalette): void {
    const u = this.uniforms;
    const face = new THREE.Color(p.face);
    u.uDeep.value.set(p.deep);
    u.foamColor.value.set(p.foam).lerp(new THREE.Color(0xffffff), 0.5);
    u.shallowColor.value.set(p.sand).lerp(face, 0.4);
    u.uLit.value.copy(u.uDeep.value).lerp(face, 0.75);
    // What a metre of this water lets through: its own colour, and a lot of it.
    const c = face.clone().offsetHSL(-0.02, 0.17, 0);
    u.clearColor.value.copy(c.multiplyScalar(0.92 / Math.max(1e-3, c.r, c.g, c.b)));
    (this.beach.material as THREE.MeshStandardMaterial).color.set(p.sand);
    (this.floor.material as THREE.MeshStandardMaterial).color.set(p.sand);
  }

  /** The state of every wave, column by column, for the shader. */
  private writeWaves(waves: Wave[]): void {
    const a = this.waveMap.image.data as unknown as Float32Array;
    const c = this.col;
    for (let w = 0; w < waves.length; w++) {
      for (let i = 0; i < COLS; i++) {
        waveColumn(waves[w], X0 + i * DX, c);
        // A new wave comes up out of nothing over its first metres, far outside the lineup.
        const up = smoothstep(0, RISE, c.cz - this.spawnZ);
        const k0 = (3 * w * COLS + i) * 4;
        const k1 = k0 + COLS * 4;
        const k2 = k1 + COLS * 4;
        a[k0] = c.cz;
        a[k0 + 1] = c.amp * up;
        a[k0 + 2] = c.kf;
        a[k0 + 3] = c.kb;
        a[k1] = c.D;
        a[k1 + 1] = c.dip;
        a[k1 + 2] = c.foam;
        a[k1 + 3] = c.age;
        a[k2] = c.zx;
        a[k2 + 1] = c.steep;
        a[k2 + 2] = c.thrown;
        a[k2 + 3] = c.reach;
      }
    }
    this.waveMap.needsUpdate = true;
  }

  /**
   * Shares the rows out: every wave takes a bundle that travels with it, tight at the crest and down
   * the face; what is left covers the flat water between, closer together near the surfer.
   */
  private layRows(waves: Wave[], x: number, z: number): void {
    const nz = this.detail.rows;
    const c = this.col;
    const crest = waves.map((w) => {
      waveColumn(w, x, c);
      return { cz: c.cz, L: c.length, H: c.amp };
    });
    const order = waves.map((_, i) => i).sort((a, b) => crest[a].cz - crest[b].cz);
    const blocks: RowBlock[] = [];
    let used = 0;
    // As many rows per wave as the grid can spare: fewer when many waves are about.
    for (let m = nz / 200; m > 0.1; m *= 0.85) {
      blocks.length = used = 0;
      for (const wi of order) {
        const w = waves[wi];
        const { cz, H } = crest[wi];
        const breaking = w.isSet && cz > this.breakZ - 14;
        const size = (Math.abs(cz - z) > 70 ? 0.6 : 1) * (H < 0.3 ? 0.7 : 1) * m;
        const back = Math.max(3, Math.round((w.isSet ? (breaking ? 11 : 8) : 5) * size));
        const front = Math.max(4, Math.round((w.isSet ? (breaking ? 24 : 12) : 6) * size));
        const offsets: number[] = [];
        for (let i = back; i >= 0; i--) offsets.push(-2 * Math.pow(i / back, 1.7));
        for (let i = 1; i <= front; i++) offsets.push(1.8 * Math.pow(i / front, breaking ? 1.5 : 1.25));
        blocks.push({ wave: wi, offsets });
        used += offsets.length;
      }
      if (used < 0.78 * (nz - FAR_ROWS)) break;
    }
    // Too many waves for a small grid: the lowest ones make do with the rows of the gaps.
    while (used > nz - FAR_ROWS - 2) {
      let k = 0;
      for (let i = 1; i < blocks.length; i++) if (crest[blocks[i].wave].H < crest[blocks[k].wave].H) k = i;
      used -= blocks[k].offsets.length;
      blocks.splice(k, 1);
    }
    let j = 0;
    const put = (a: number, oa: number, b: number, ob: number, u: number, far = 0): void => {
      if (j >= nz) return;
      Object.assign(this.rows[j], { a, oa, b, ob, u, far });
      j++;
    };
    const z0 = this.spawnZ - 5;
    for (let i = 0; i < FAR_ROWS; i++) put(-1, z0 + (FAR_Z - z0) * Math.pow(1 - i / FAR_ROWS, 3), -1, 0, 0, 1);

    // Rows in the gaps lie as thick as 1 / (12 + distance): even steps of this sum.
    const sum = (p: number) => Math.sign(p - z) * Math.log(1 + Math.abs(p - z) / 12);
    const back = (s: number) => z + Math.sign(s) * 12 * (Math.exp(Math.abs(s)) - 1);
    const gaps: [number, number][] = [];
    let from = z0;
    for (const b of blocks) {
      const { cz, L } = crest[b.wave];
      gaps.push([from, Math.max(from, cz + b.offsets[0] * L)]);
      from = Math.max(from, cz + b.offsets[b.offsets.length - 1] * L);
    }
    gaps.push([from, Math.max(from, Z_MAX)]);
    let total = 0;
    for (const [a, b] of gaps) total += sum(b) - sum(a);
    const spare = nz - FAR_ROWS - used - 1;
    let prev = -1;
    let prevO = z0;
    let done = 0;
    let acc = 0;
    for (let k = 0; k < gaps.length; k++) {
      const [a, b] = gaps[k];
      const block = blocks[k];
      const next = block ? block.wave : -1;
      const nextO = block ? block.offsets[0] : Z_MAX;
      acc += sum(b) - sum(a);
      const n = Math.max(0, Math.round((spare * acc) / Math.max(1e-3, total)) - done);
      done += n;
      for (let i = 1; i <= n; i++) {
        const p = back(sum(a) + ((sum(b) - sum(a)) * i) / (n + 1));
        put(prev, prevO, next, nextO, b > a ? (p - a) / (b - a) : 0);
      }
      if (!block) break;
      for (const o of block.offsets) put(block.wave, o, -1, 0, 0);
      prev = block.wave;
      prevO = block.offsets[block.offsets.length - 1];
    }
    while (j < nz) put(-1, Z_MAX, -1, 0, 0);
    this.placeRows(order);
  }

  /** Works out where the rows run at every column. Waves that crowd each other share the water between them, and no row passes another. */
  private placeRows(order: number[]): void {
    const { rows } = this;
    const nz = rows.length;
    const out = this.rowMap.image.data as unknown as Float32Array;
    const state = this.waveMap.image.data as unknown as Float32Array;
    const from: number[] = [];
    const to: number[] = [];
    const cz: number[] = [];
    const len: number[] = [];
    for (let i = 0; i < COLS; i++) {
      order.forEach((w, k) => {
        const at = (3 * w * COLS + i) * 4;
        cz[w] = state[at];
        len[w] = 2.2 / state[at + 2];
        from[w] = -Infinity;
        to[w] = Z_MAX;
        if (k > 0) {
          const p = order[k - 1];
          // The border lies nearer to the shorter of the two.
          from[w] = to[p] = cz[p] + ((cz[w] - cz[p]) * len[p]) / (len[p] + len[w]);
        }
      });
      const line = (w: number, o: number) => (w < 0 ? o : Math.min(to[w], Math.max(from[w], cz[w] + o * len[w])));
      let last = -Infinity;
      for (let j = 0; j < nz; j++) {
        const r = rows[j];
        let z = line(r.a, r.oa);
        if (r.u > 0) z += r.u * (line(r.b, r.ob) - z);
        last = Math.max(last, Math.min(Z_MAX, z));
        const k = (j * COLS + i) * 2;
        out[k] = last;
        out[k + 1] = r.far;
      }
    }
    this.rowMap.needsUpdate = true;
  }

  /** Waves as they stand now, at drawn time t, seen from the board at (x, z). */
  update(all: Wave[], t: number, x: number, z: number, dt = 0, drift = { x: 0, z: 0 }): void {
    const u = this.uniforms;
    const waves = all.length > MAX_WAVES ? all.slice(0, MAX_WAVES) : all;
    // The fine columns follow the surfer in steps, so the water does not swim under them.
    const mid = 2 * this.detail.fine * Math.round(x / (2 * this.detail.fine));
    u.uTime.value = t;
    u.uMid.value = mid;
    u.uWaves.value = waves.length;
    CHOP.forEach((o, i) => (u.uChop.value[i].w = (o.ph - o.w * t) % (2 * Math.PI)));
    const s = secondSwell(t);
    u.uSwell.value.set(s.a, s.kx, s.kz, s.phase);
    u.uSwellZ.value.set(s.z0, s.z1);
    this.writeWaves(waves);
    this.layRows(waves, x, z);
    let lips = 0;
    waves.forEach((w, i) => {
      if (w.isSet && w.q > 0.08 && lips < MAX_LIPS && w.broken.includes(1)) u.uLips.value[lips++] = i;
    });
    this.lipGeometry.instanceCount = lips;
    this.lips.visible = lips > 0;

    this.foamAcc = Math.min(0.25, this.foamAcc + dt);
    if (this.foamAcc >= FOAM_STEP) {
      this.patches.step(this.foamAcc, drift.x, drift.z);
      this.leaveFoam(waves, this.foamAcc);
      this.patches.upload();
      this.foamAcc = 0;
    }
  }

  /** Whitewater leaves foam on the water it runs over. */
  private leaveFoam(waves: Wave[], dt: number): void {
    const c = this.col;
    for (const w of waves) {
      if (!w.foam.some((k) => k > 0.5)) continue;
      for (let x = X_MIN; x <= X_MAX; x += 2) {
        waveColumn(w, x, c);
        if (c.foam < 0.5) continue;
        const rate = 1.1 * c.foam * (0.35 + 0.65 * Math.exp(-c.age / 6)) * Math.min(1, c.amp) * dt;
        for (let d = -0.4 * c.length; d < 0.6 * c.length; d += 2) this.patches.deposit(x, c.cz + d, rate);
      }
    }
  }
}

/** A grid that only says which column (as metres from the middle) and row a corner belongs to. */
function gridGeometry<T extends THREE.BufferGeometry>(geo: T, colX: number[], rows: number): T {
  const nx = colX.length;
  const pos = new Float32Array(nx * rows * 3);
  const idx: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * nx + i;
      pos[a * 3] = colX[i];
      pos[a * 3 + 1] = j;
      if (i < nx - 1 && j < rows - 1) idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return geo;
}
