import * as THREE from 'three';
import { BEACH_Z, FADE_Z, chopAt, crestZ, lipSection, newColumn, waveColumn, waveSection, type SeaPoint, type SpotConfig, type Wave, type WaveColumn } from './wave';
import type { WaterPalette } from './palette';
import { WAKE_LIFE, type WakePoint } from './wake';
import { tileableFbm } from './noise';
import { FoamField } from './foam';
import type { Quality } from './quality';

const X_MIN = -90;
const X_MAX = 90;
const Z_MIN = -100;
const Z_MAX = BEACH_Z + 10;
/** The water goes on to the horizon past the simulated stretch. */
const FAR_X = 1100;
const FAR_Z = -1100;
const UV_SCALE = 1 / 6;
const FLOOR_STEP = 2;
const DEEP = 2;
/** Side of the noise table that makes the whitewater lumpy. */
const LUMPS = 128;
/** Rows of the grid beyond the simulated water, and rows folded along a lip: out on top, back underneath. */
const FAR_ROWS = 10;
const LIP_ROWS = 14;
const LIP_OUT = 8;
const X_FAR_CREST = 130;

/**
 * Sea floor: about 2 m down out the back, then a ramp up to the beach with small bumps.
 * Height in metres (negative = under the still-water surface).
 */
export function floorY(x: number, z: number): number {
  const s = Math.min(1, Math.max(0, (z + 30) / (BEACH_Z + 30)));
  const ramp = 0.75 * s + 0.25 * s * s * (3 - 2 * s);
  const bump =
    0.12 * Math.sin(0.23 * x + 0.41 * z) * Math.sin(0.17 * z - 0.31 * x + 1.3) +
    0.07 * Math.sin(0.61 * x - 0.53 * z + 0.4) +
    0.04 * Math.sin(1.3 * x + 0.9 * z);
  return -DEEP + (DEEP - 0.15) * ramp + bump;
}

/**
 * Tileable foam patterns. R: soft fbm. G: the lace foam breaks up into, the walls between big bubbles
 * of a cellular noise (1 on the walls). B: the same, finer.
 */
function foamNoiseMap(size = 512): THREE.DataTexture {
  const a = tileableFbm(53, 4, 5);
  const wx = tileableFbm(71, 5, 4);
  const wz = tileableFbm(19, 5, 4);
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
      const du = u + 0.16 * (wx(u, v) - 0.5);
      const dv = v + 0.16 * (wz(u, v) - 0.5);
      const k = (j * size + i) * 4;
      data[k] = 255 * Math.min(1, Math.max(0, 1.6 * n - 0.3));
      data[k + 1] = 255 * Math.pow(Math.max(0, 1 - 1.25 * big(du, dv)), 2);
      data[k + 2] = 255 * Math.pow(Math.max(0, 1 - 1.15 * small(du, dv)), 1.6);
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

/** Tileable ripple normal map from a noise heightfield plus a little directional chop, so it does not read as a lattice. */
function rippleNormalMap(size = 256): THREE.DataTexture {
  const fbm = tileableFbm(31, 3, 5);
  const fine = tileableFbm(97, 16, 3);
  const h = (u: number, v: number): number =>
    1.6 * fbm(u, v) + 0.5 * fine(u, v) + 0.08 * Math.sin(2 * Math.PI * (5 * u + 2 * v)) + 0.05 * Math.sin(2 * Math.PI * (-3 * u + 7 * v));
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
      data[k + 3] = 255;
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

// Three scrolling layers of the ripple map at different scales, faded with distance and under foam.
const RIPPLE_NORMALS = /* glsl */ `
	vec2 uvA = vNormalMapUv + vec2( 0.021, 0.034 ) * uTime;
	vec2 uvB = vNormalMapUv * 2.3 + vec2( -0.047, 0.013 ) * uTime;
	vec2 uvC = vNormalMapUv * 0.41 + vec2( 0.009, -0.016 ) * uTime;
	vec3 nA = texture2D( normalMap, uvA ).xyz * 2.0 - 1.0;
	vec3 nB = texture2D( normalMap, uvB ).xyz * 2.0 - 1.0;
	vec3 nC = texture2D( normalMap, uvC ).xyz * 2.0 - 1.0;
	vec3 mapN = normalize( vec3( 0.7 * nA.xy + 0.45 * nB.xy + 0.9 * nC.xy, nA.z * nB.z * nC.z ) );
	float rippleFade = clamp( 1.0 - length( vViewPosition ) / 110.0, 0.08, 1.0 ) * ( 1.0 - 0.6 * vFace );
	mapN.xy = mix( mapN.xy * rippleFade, 2.2 * nB.xy + 1.2 * nA.xy, foamMask );`;

const RIPPLE_NORMALS_LOW = /* glsl */ `
	vec2 uvA = vNormalMapUv + vec2( 0.021, 0.034 ) * uTime;
	vec3 nA = texture2D( normalMap, uvA ).xyz * 2.0 - 1.0;
	vec3 mapN = normalize( vec3( 1.1 * nA.xy, nA.z ) );
	float rippleFade = clamp( 1.0 - length( vViewPosition ) / 110.0, 0.08, 1.0 ) * ( 1.0 - 0.6 * vFace );
	mapN.xy = mix( mapN.xy * rippleFade, 2.0 * nA.xy, foamMask );`;

// The bottom as in floorY, for the depth under each vertex.
const DEPTH_GLSL = /* glsl */ `
attribute float foam;
attribute float face;
attribute float tear;
varying float vTear;
varying float vFoam;
varying float vFace;
varying float vDepth;
float floorAt( vec2 p ) {
	float s = clamp( ( p.y + 30.0 ) / ${(BEACH_Z + 30).toFixed(1)}, 0.0, 1.0 );
	float ramp = 0.75 * s + 0.25 * s * s * ( 3.0 - 2.0 * s );
	float bump = 0.12 * sin( 0.23 * p.x + 0.41 * p.y ) * sin( 0.17 * p.y - 0.31 * p.x + 1.3 ) + 0.07 * sin( 0.61 * p.x - 0.53 * p.y + 0.4 );
	// Past the edges of the sand there is nothing to see down there: call it deep.
	float out_ = max( 0.0, max( abs( p.x ) - 78.0, -88.0 - p.y ) );
	return ${(-DEEP).toFixed(2)} + ${(DEEP - 0.15).toFixed(2)} * ramp + bump - out_;
}`;

/** Rows of the grid that travel with a wave, as distances (m) ahead of its crest. */
interface RowBlock {
  wave: number;
  offsets: number[];
  /** Which of the offsets are the lip: rows from here on go out along it and back underneath. */
  lipAt: number;
}

/** Where one row of the grid lies: between two crests (or the ends of the sea), or fixed to one. */
interface Row {
  a: number;
  oa: number;
  b: number;
  ob: number;
  u: number;
  /** Wave whose lip this row draws, or -1. */
  lip: number;
  q: number;
  under: boolean;
  /** Wave whose lip folds out from this row's crest (-1 = none), and the row that crest is. */
  fold: number;
  crest: number;
}

export class Sea {
  readonly mesh: THREE.Mesh;
  readonly beach: THREE.Mesh;
  /** Sand bottom under the water: flat and deep outside, ramping up to the beach. */
  readonly floor: THREE.Mesh;
  private geometry: THREE.BufferGeometry;
  private positions: Float32Array;
  private normals: Float32Array;
  private uvs: Float32Array;
  private colors: Float32Array;
  private foamAttr: Float32Array;
  private faceAttr: Float32Array;
  private tearAttr: Float32Array;
  private timeUniform = { value: 0 };
  private shallowUniform = { value: new THREE.Color() };
  private foamUniform = { value: new THREE.Color() };
  private sunViewUniform = { value: new THREE.Vector3(0, 1, 0) };
  private glareColorUniform = { value: new THREE.Color(0xffffff) };
  private glareUniform = { value: 1 };
  private readonly sunDir = new THREE.Vector3(0, 1, 0);
  private sssUniform = { value: new THREE.Color() };
  /** Column positions relative to the middle: tight around the surfer, stretching out to the horizon. */
  private readonly colX: number[] = [];
  private readonly xs: Float32Array;
  private readonly calm: Float32Array;
  private readonly nx: number;
  private readonly nz: number;
  private readonly rows: Row[] = [];
  private columns: WaveColumn[][] = [];
  private readonly low: boolean;
  private deep = new THREE.Color();
  private face = new THREE.Color();
  private lit = new THREE.Color();
  private readonly lumps: Float32Array;
  /** Foam patches left by earlier waves, drifting with current and wind. */
  readonly patches = new FoamField(X_MIN, X_MAX, Z_MIN, Z_MAX);

  constructor(palette: WaterPalette, quality: Quality = 'high') {
    this.low = quality === 'low';
    const half: number[] = [];
    const fine = this.low ? 0.8 : 0.42;
    for (let x = fine / 2; x < FAR_X; ) {
      half.push(x);
      x += x < 11 ? fine : x < 75 ? fine + (this.low ? 0.05 : 0.026) * (x - 11) : 0.32 * (x - 65);
    }
    half.push(FAR_X);
    this.colX = [...half.map((x) => -x).reverse(), ...half];
    this.nx = this.colX.length;
    this.nz = this.low ? 120 : 200;
    this.xs = new Float32Array(this.nx);
    this.calm = new Float32Array(this.nx);
    for (let j = 0; j < this.nz; j++) this.rows.push({ a: -1, oa: 0, b: -1, ob: 0, u: 0, lip: -1, q: 0, under: false, fold: -1, crest: 0 });
    const n = this.nx * this.nz;
    this.positions = new Float32Array(n * 3);
    this.normals = new Float32Array(n * 3);
    this.colors = new Float32Array(n * 3);
    this.foamAttr = new Float32Array(n);
    this.faceAttr = new Float32Array(n);
    this.tearAttr = new Float32Array(n);
    this.uvs = new Float32Array(n * 2);
    const indices: number[] = [];
    for (let j = 0; j < this.nz - 1; j++) {
      for (let i = 0; i < this.nx - 1; i++) {
        const a = j * this.nx + i;
        const c = a + this.nx;
        indices.push(a, c, a + 1, a + 1, c, c + 1);
      }
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('normal', new THREE.BufferAttribute(this.normals, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2));
    this.geometry.setAttribute('foam', new THREE.BufferAttribute(this.foamAttr, 1));
    this.geometry.setAttribute('face', new THREE.BufferAttribute(this.faceAttr, 1));
    this.geometry.setAttribute('tear', new THREE.BufferAttribute(this.tearAttr, 1));
    this.geometry.setIndex(indices);
    const fbm = tileableFbm(43, 4, 4);
    this.lumps = new Float32Array(LUMPS * LUMPS);
    for (let j = 0; j < LUMPS; j++) for (let i = 0; i < LUMPS; i++) this.lumps[j * LUMPS + i] = 2 * fbm(i / LUMPS, j / LUMPS) - 0.94;
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      roughness: 0.24,
      metalness: 0,
      envMapIntensity: 1,
      normalMap: rippleNormalMap(),
      normalScale: new THREE.Vector2(0.3, 0.3),
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.timeUniform;
      shader.uniforms.foamMap = { value: foamNoiseMap(this.low ? 256 : 512) };
      shader.uniforms.shallowColor = this.shallowUniform;
      shader.uniforms.foamColor = this.foamUniform;
      shader.uniforms.sssColor = this.sssUniform;
      shader.uniforms.uSunView = this.sunViewUniform;
      shader.uniforms.uGlareColor = this.glareColorUniform;
      shader.uniforms.uGlare = this.glareUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>${DEPTH_GLSL}`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoam = foam;\nvFace = face;\nvTear = tear;\nvDepth = position.y - floorAt( position.xz );');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uTime;\nuniform sampler2D foamMap;\nuniform vec3 shallowColor;\nuniform vec3 foamColor;\nuniform vec3 sssColor;\nuniform vec3 uSunView;\nuniform vec3 uGlareColor;\nuniform float uGlare;\nvarying float vFoam;\nvarying float vFace;\nvarying float vTear;\nvarying float vDepth;',
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
	{
		// Sun glare streak: the mirror direction near the sun, stretched vertically on screen the way a
		// glitter path runs up the water towards the sun, and broken up by the ripple noise.
		vec3 rv = reflect( -normalize( vViewPosition ), normal );
		vec3 sd = normalize( uSunView );
		float dh = rv.x - sd.x;
		float dv = rv.y - sd.y;
		float st = exp( -( dh * dh * 110.0 + dv * dv * 5.0 ) ) * step( 0.0, dot( rv, sd ) );
		float sparkle = texture2D( foamMap, vNormalMapUv * 9.0 + uTime * vec2( 0.07, -0.04 ) ).r;
		totalEmissiveRadiance += uGlareColor * st * uGlare * ( 0.5 + 0.9 * sparkle ) * ( 1.0 - foamMask ) * ( 1.0 - 0.6 * vFace );
		// Foam scatters light all the way through: never black in the shade.
		totalEmissiveRadiance += foamColor * uGlareColor * 0.34 * foamMask * ( 0.4 + 0.9 * froth );
		// The sun behind the wave shines through the thin water near the crest.
		totalEmissiveRadiance += sssColor * uGlareColor * ( 0.10 * vFace + 0.42 * vFace * vFace ) * ( 0.75 + 0.5 * streak ) * ( 1.0 - foamMask );
	}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
	// Depth tint: light travels through the water along the view ray (Beer-Lambert), so shallow
	// water and glancing looks show the sand through, deep water looking straight down is dark.
	float ndv = max( 0.1, dot( normalize( vViewPosition ), normalize( vNormal ) ) );
	float absorb = 1.0 - exp( -0.8 * max( 0.0, vDepth ) / ndv );
	diffuseColor.rgb = mix( shallowColor, diffuseColor.rgb, max( absorb, min( 1.0, 2.0 * vFace ) ) );
	// Water drawn up the face leaves long vertical streaks.
	float streak = texture2D( foamMap, vec2( vNormalMapUv.x * 1.7, vNormalMapUv.y * 0.16 + 0.03 * uTime ) ).r;
	diffuseColor.rgb = mix( diffuseColor.rgb, sssColor, 0.55 * vFace ) * ( 1.0 + 0.5 * ( streak - 0.5 ) * min( 1.0, 2.0 * vFace ) );
	// Foam: solid where it is fresh; as it thins out it opens into lace, then into scattered threads.
	vec2 fuv = vNormalMapUv + 0.05 * vec2( streak, -streak );
	vec4 fA = texture2D( foamMap, fuv * 0.62 + uTime * vec2( 0.004, 0.006 ) );
	vec4 fB = texture2D( foamMap, fuv * 1.7 - uTime * vec2( 0.008, 0.005 ) );
	float web = 0.5 * fA.g + 0.3 * fB.b + 0.35 * fA.r;
	float cover = clamp( vFoam, 0.0, 1.0 );
	float foamMask = smoothstep( 1.0 - cover, 1.32 - cover, 0.12 + 0.86 * web + 0.5 * cover * cover * cover ) * min( 1.0, 4.0 * cover );
	// The edge of the lip comes apart into strings and drops.
	if ( vTear > 0.0 && 0.55 * fB.b + 0.35 * fA.g + 0.45 * fB.r < vTear ) discard;
	float mid_ = texture2D( foamMap, fuv * 4.3 ).r;
	float heads = 0.4 * fB.r + 0.25 * fA.r + 0.14 * mid_;
	float froth = 0.4 * fB.r + 0.25 * fA.r + 0.3 * mid_ + 0.3 * texture2D( foamMap, fuv * 11.0 + 0.02 * uTime ).r - 0.06;
	diffuseColor.rgb = mix( diffuseColor.rgb, foamColor * ( 0.36 + 0.95 * froth ), foamMask );
	// Clear water: the sand shows through, strongly where it is shallow; foam and standing faces are opaque.
	float clear = 1.0 - exp( -0.35 * max( 0.0, vDepth ) / ndv );
	diffuseColor.a = max( max( mix( 0.25, vDepth > 2.6 ? 1.0 : 0.92, clear ), foamMask ), min( 1.0, 4.0 * vFace ) );`,
        )
        .replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', this.low ? RIPPLE_NORMALS_LOW : RIPPLE_NORMALS)
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
	{
		// Froth is lumpy down to the hand: bump it with the broad part of its own brightness.
		vec3 px = dFdx( vViewPosition );
		vec3 py = dFdy( vViewPosition );
		vec3 r1 = cross( py, normal );
		vec3 r2 = cross( normal, px );
		float det = dot( px, r1 );
		float bump = 0.4 * foamMask * clamp( 1.0 - length( vViewPosition ) / 60.0, 0.0, 1.0 );
		normal = normalize( abs( det ) * normal - bump * sign( det ) * ( dFdx( heads ) * r1 + dFdy( heads ) * r2 ) );
	}`,
        )
        .replace('float roughnessFactor = roughness;', 'float roughnessFactor = mix( roughness, 0.95, foamMask );');
    };
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;

    const fnx = Math.round((X_MAX - X_MIN) / FLOOR_STEP) + 1;
    const fnz = Math.round((BEACH_Z - Z_MIN) / FLOOR_STEP) + 1;
    const floorPos = new Float32Array(fnx * fnz * 3);
    const floorCol = new Float32Array(fnx * fnz * 3);
    const floorIdx: number[] = [];
    for (let j = 0; j < fnz; j++) {
      for (let i = 0; i < fnx; i++) {
        const k = j * fnx + i;
        const x = X_MIN + i * FLOOR_STEP;
        const z = Z_MIN + j * FLOOR_STEP;
        const y = floorY(x, z);
        floorPos[k * 3] = x;
        floorPos[k * 3 + 1] = y;
        floorPos[k * 3 + 2] = z;
        // Wet sand goes darker with depth; ripples and patches of weed break it up.
        const grain = 0.9 + 0.1 * Math.sin(0.9 * x + 1.7 * z) * Math.sin(0.4 * x - 0.6 * z);
        const shade = (0.55 + 0.45 * Math.max(0, 1 + y / DEEP)) * grain;
        floorCol[k * 3] = shade;
        floorCol[k * 3 + 1] = shade;
        floorCol[k * 3 + 2] = shade * 0.96;
        if (i < fnx - 1 && j < fnz - 1) floorIdx.push(k, k + fnx, k + 1, k + 1, k + fnx, k + fnx + 1);
      }
    }
    const floorGeo = new THREE.BufferGeometry();
    floorGeo.setAttribute('position', new THREE.BufferAttribute(floorPos, 3));
    floorGeo.setAttribute('color', new THREE.BufferAttribute(floorCol, 3));
    floorGeo.setIndex(floorIdx);
    floorGeo.computeVertexNormals();
    this.floor = new THREE.Mesh(floorGeo, new THREE.MeshStandardMaterial({ color: palette.sand, vertexColors: true, roughness: 1 }));
    this.floor.receiveShadow = true;

    const beachGeo = new THREE.PlaneGeometry(2 * FAR_X, 80, 1, 1);
    beachGeo.rotateX(-Math.PI / 2);
    const beachMat = new THREE.MeshStandardMaterial({ color: palette.sand, roughness: 1 });
    this.beach = new THREE.Mesh(beachGeo, beachMat);
    this.beach.position.set(0, -0.15, BEACH_Z + 38);
    this.beach.rotation.x = 0.03;
    this.setPalette(palette);
  }

  /** World-space sun direction and colour; low sun gives a longer, stronger streak. */
  setSun(dir: THREE.Vector3, color: THREE.Color, low: number): void {
    this.sunDir.copy(dir);
    this.glareColorUniform.value.copy(color);
    this.glareUniform.value = 0.5 + 1.3 * low;
  }

  /** Per frame: the glare is computed in view space. */
  setCamera(camera: THREE.Camera): void {
    this.sunViewUniform.value.copy(this.sunDir).transformDirection(camera.matrixWorldInverse);
  }

  setPalette(p: WaterPalette): void {
    this.deep.set(p.deep);
    this.face.set(p.face);
    this.foamUniform.value.set(p.foam).lerp(new THREE.Color(0xffffff), 0.5);
    this.shallowUniform.value.set(p.sand).lerp(this.face, 0.4);
    this.sssUniform.value.copy(this.face).lerp(this.foamUniform.value, 0.3).offsetHSL(-0.02, 0.22, 0);
    this.lit.copy(this.face).lerp(this.sssUniform.value, 0.3);
    (this.beach.material as THREE.MeshStandardMaterial).color.set(p.sand);
    (this.floor.material as THREE.MeshStandardMaterial).color.set(p.sand);
  }

  /** Tileable noise, about -0.5 .. 0.5, repeating every 16 m. */
  private lump(x: number, y: number): number {
    const u = x * (LUMPS / 16);
    const v = y * (LUMPS / 16);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const m = LUMPS - 1;
    const a = this.lumps;
    const r0 = (j & m) * LUMPS;
    const r1 = ((j + 1) & m) * LUMPS;
    const i0 = i & m;
    const i1 = (i + 1) & m;
    return (a[r0 + i0] * (1 - fu) + a[r0 + i1] * fu) * (1 - fv) + (a[r1 + i0] * (1 - fu) + a[r1 + i1] * fu) * fv;
  }

  /**
   * Shares the rows out: every wave takes a bundle that travels with it, tight at the crest and down
   * the face, with a stretch folded out along the lip; what is left covers the flat water between.
   */
  private layRows(waves: Wave[], order: number[], t: number): void {
    const { rows, nz } = this;
    const m = this.low ? 0.6 : 1;
    const blocks: RowBlock[] = [];
    for (const wi of order) {
      const w = waves[wi];
      const cz = crestZ(w, t);
      const L = w.length;
      const offsets: number[] = [];
      const breaking = w.isSet && cz > w.breakZ - 10 && cz < FADE_Z + 20;
      const back = Math.round((w.isSet ? (breaking ? 10 : 7) : 5) * m);
      const front = Math.round((w.isSet ? (breaking ? 22 : 10) : 6) * m);
      const reach = (w.isSet ? 1.7 : 1.9) * L;
      for (let i = back; i >= 0; i--) offsets.push(-1.9 * L * Math.pow(i / back, 1.7));
      const lipAt = breaking ? offsets.length : -1;
      if (breaking) for (let i = 0; i < LIP_ROWS; i++) offsets.push(0);
      for (let i = 1; i <= front; i++) offsets.push(reach * Math.pow(i / front, breaking ? 1.5 : 1.25));
      blocks.push({ wave: wi, offsets, lipAt });
    }
    // Rows out to the horizon, the wave bundles, and an even share for the gaps.
    let used = FAR_ROWS;
    const ends: number[] = [];
    for (const b of blocks) used += b.offsets.length;
    let from = Z_MIN;
    let total = 0;
    for (const b of blocks) {
      const cz = crestZ(waves[b.wave], t);
      ends.push(Math.max(0, cz + b.offsets[0] - from));
      from = cz + b.offsets[b.offsets.length - 1];
    }
    ends.push(Math.max(0, Z_MAX - from));
    for (const e of ends) total += e;
    const spare = nz - used;
    let j = 0;
    const put = (a: number, oa: number, b: number, ob: number, u: number, lip = -1, q = 0, under = false): void => {
      if (j >= nz) return;
      const r = rows[j++];
      r.a = a;
      r.oa = oa;
      r.b = b;
      r.ob = ob;
      r.u = u;
      r.lip = lip;
      r.q = q;
      r.under = under;
      r.fold = -1;
    };
    for (let i = 0; i < FAR_ROWS; i++) put(-1, Z_MIN + (FAR_Z - Z_MIN) * Math.pow(1 - i / FAR_ROWS, 3), -1, 0, 0);
    let prev = -1;
    let prevO = Z_MIN;
    let done = 0;
    let acc = 0;
    for (let k = 0; k <= blocks.length; k++) {
      const b = blocks[k];
      acc += ends[k];
      const n = Math.max(0, Math.round((spare * acc) / Math.max(1, total)) - done);
      done += n;
      const nextO = b ? b.offsets[0] : Z_MAX;
      for (let i = 0; i < n; i++) put(prev, prevO, b ? b.wave : -1, nextO, b ? i / n : n > 1 ? i / (n - 1) : 1);
      if (!b) break;
      for (let i = 0; i < b.offsets.length; i++) {
        const l = b.lipAt < 0 ? -1 : i - b.lipAt;
        if (l < 0 || l >= LIP_ROWS) put(b.wave, b.offsets[i], b.wave, 0, 0);
        else if (l < LIP_OUT) put(b.wave, 0, b.wave, 0, 0, b.wave, (l + 1) / LIP_OUT, false);
        else put(b.wave, 0, b.wave, 0, 0, b.wave, 1 - (l - LIP_OUT + 0.5) / (LIP_ROWS - LIP_OUT), true);
      }
      if (b.lipAt >= 0 && j < nz) {
        const crest = j - b.offsets.length + b.lipAt - 1;
        for (let i = crest; i <= crest + LIP_ROWS; i++) {
          rows[i].fold = b.wave;
          rows[i].crest = crest;
        }
      }
      prev = b.wave;
      prevO = b.offsets[b.offsets.length - 1];
    }
    while (j < nz) put(-1, Z_MAX, -1, 0, 0);
  }

  update(
    waves: Wave[],
    t: number,
    spot: SpotConfig,
    focusX: number,
    wake: WakePoint[] = [],
    dt = 0,
    drift = { x: 0, z: 0 },
  ): void {
    this.timeUniform.value = t;
    const patches = this.patches;
    if (dt > 0) {
      patches.step(dt, drift.x, drift.z);
      this.leaveFoam(waves, t, spot, dt);
    }
    const { nx, nz, xs, rows, positions: pos, colors: col, uvs, foamAttr: foamA, faceAttr: faceA, tearAttr: tearA, deep, lit } = this;
    // The fine columns follow the surfer in steps, so the water does not swim under them.
    const mid = 0.84 * Math.round(focusX / 0.84);
    for (let i = 0; i < nx; i++) xs[i] = mid + this.colX[i];
    // Chop too far off to be drawn by these columns only makes the shoreline flicker.
    const calm = this.calm;
    for (let i = 0; i < nx; i++) calm[i] = Math.max(0, Math.min(1, 1.6 - Math.abs(this.colX[i]) / 100));
    let wx0 = Infinity;
    let wx1 = -Infinity;
    let wz0 = Infinity;
    let wz1 = -Infinity;
    for (const p of wake) {
      wx0 = Math.min(wx0, p.x - 3);
      wx1 = Math.max(wx1, p.x + 3);
      wz0 = Math.min(wz0, p.z - 3);
      wz1 = Math.max(wz1, p.z + 3);
    }
    while (this.columns.length < waves.length) this.columns.push(Array.from({ length: nx }, newColumn));
    const columns = this.columns;
    for (let wi = 0; wi < waves.length; wi++) {
      // Out towards the horizon the crests run straight, or two of them would end up crossing.
      for (let i = 0; i < nx; i++) waveColumn(waves[wi], Math.max(-X_FAR_CREST, Math.min(X_FAR_CREST, xs[i])), t, spot, columns[wi][i]);
    }
    const order = waves.map((_, i) => i).sort((a, b) => crestZ(waves[a], t) - crestZ(waves[b], t));
    this.layRows(waves, order, t);

    const sec: SeaPoint = { y: 0, z: 0 };
    const lip: SeaPoint = { y: 0, z: 0 };
    for (let j = 0; j < nz; j++) {
      const row = rows[j];
      const far = j < FAR_ROWS;
      for (let i = 0; i < nx; i++) {
        const x = xs[i];
        const k1 = j * nx + i;
        const k = k1 * 3;
        const za = (row.a < 0 ? 0 : columns[row.a][i].cz) + row.oa;
        const z = Math.min(row.a < 0 ? Z_MAX : Z_MAX + 12, row.u === 0 ? za : za + row.u * ((row.b < 0 ? 0 : columns[row.b][i].cz) + row.ob - za));
        let h = far ? 0 : calm[i] * chopAt(x, z, t);
        let zz = z;
        let v = z;
        let foamAmt = 0;
        let rise = 0;
        let face = 0;
        let tear = 0;
        if (z > 42) {
          const shoreFoam = Math.min(0.6, (z - 42) / 25);
          foamAmt = shoreFoam * (0.6 + 0.4 * calm[i] * Math.sin(x * 0.7 + t * 2 + z));
          // Backwash: thin sheets of foamy water sliding back down the beach, out to sea.
          const bw = Math.max(0, Math.sin(0.7 * z + 2.2 * t + 0.4 * Math.sin(0.3 * x + 0.5 * t)));
          const sheet = calm[i] * shoreFoam * bw * bw * bw;
          foamAmt = Math.max(foamAmt, 0.9 * sheet);
          h -= 0.05 * sheet;
        }
        if (!far) foamAmt = Math.max(foamAmt, 0.62 * patches.sample(x, z));
        for (let wi = 0; wi < waves.length; wi++) {
          const c = columns[wi][i];
          const L = c.length;
          const d = z - c.cz;
          if (c.amp < 0.01 || d > 3 * L || d < -4 * L) continue;
          const { amp, steep, wall } = c;
          waveSection(c, d, sec);
          h += sec.y;
          zz += sec.z;
          const g = sec.y / amp;
          // Lay the textures along the surface, not the plan, or they smear on standing water.
          const slack = Math.max(0, Math.min(1, d > 0 ? (3 * L - d) / (1.8 * L) : (4 * L + d) / (2.5 * L)));
          v += 0.8 * slack * (d > 0 ? amp - sec.y : sec.y - amp);
          rise = Math.max(rise, g * Math.min(1, amp / 1.2));
          if (steep > 0) face = Math.max(face, Math.min(1, 1.5 * steep) * Math.min(1, 2 * amp) * (d > 0 ? g : Math.max(0, 1 + (3 * d) / L)));

          // White along the crest as it gets ready to go.
          if (steep > 0.4 && d > -0.3 * L && d < 0.1 * L) {
            const u = d / (0.1 * L);
            foamAmt = Math.max(foamAmt, 0.95 * Math.min(1, (steep - 0.4) * 2.2) * Math.min(1, 2 * amp) * Math.exp(-u * u) * (0.6 + this.lump(1.7 * x, 1.3 * t + 5)));
          }
          if (row.lip === wi) {
            if (c.reach > 0) {
              const q = row.q * (1 + 0.22 * this.lump(1.3 * x, 0.7 * t));
              lipSection(c, q, row.under, lip);
              h = Math.max(0.03, h + lip.y);
              zz += lip.z;
              v += 1.3 * c.reach * c.thrown * q;
              // The sheet is clear water at the root and shreds into white towards its edge.
              foamAmt = Math.max(foamAmt, Math.min(1, c.thrown) * Math.min(1, Math.max(0, (q - (row.under ? 0.55 : 0.2)) / 0.5)) + 0.25 * this.lump(2.5 * x, 4 * q - 2 * t));
              face = Math.min(1, Math.max(face, 0.8 * steep));
              tear = Math.max(0, (row.q - 0.55) / 0.45) * Math.min(1, 1.6 * c.thrown);
            }
          } else if (c.reach > 0 && d > 0.35 * c.face) {
            // Where it lands, the trough goes white and jumps back up.
            const land = Math.max(0, (c.thrown - 0.8) / 0.35) * Math.exp(-(((d - 1.05 * c.face) / (0.45 * c.face)) ** 2));
            foamAmt = Math.max(foamAmt, 1.3 * land);
            h += land * amp * (0.35 + 0.3 * this.lump(1.4 * x, 1.4 * d - 3 * t));
          }
          if (c.foam > 0) {
            // Whitewater: a wall of tumbling lumps in front, thinning out into lace behind the crest.
            // Bigger waves make bigger lumps, but not in proportion.
            const size = 1 / Math.max(1, Math.sqrt(0.6 * amp));
            const n1 = this.lump(0.9 * size * x, 0.9 * size * d - 1.5 * t);
            // Billows: round heads with creases between them.
            const n2 = 1.7 * Math.abs(this.lump(1.7 * size * x + 7, 1.7 * size * d - 2.4 * t)) - 0.2;
            const rough = wall * Math.min(amp, 1 + 0.25 * amp) * g;
            h += rough * (0.75 * n1 + 0.5 * n2);
            zz += rough * (0.9 * this.lump(0.8 * x + 3, 0.8 * d + t) + 0.4 * n2);
            const toe = (0.42 * L + 0.3 * amp) * (1.25 + 0.7 * n1);
            const old = Math.exp(-c.age / 7);
            const front = d > 0 ? Math.max(0, Math.min(1, 1 + (toe - d) / (0.35 * L))) : Math.max(0, 1 + (d / L) * (0.35 + 0.35 * (1 - old)) + 0.4 * n1);
            foamAmt = Math.max(foamAmt, c.foam * front * (d > -0.6 * L ? 1 : 0.6 + 0.4 * old));
            face *= 1 - wall;
          }
        }
        // Small ripples and a foam smear along the board's wake.
        if (x >= wx0 && x <= wx1 && z >= wz0 && z <= wz1) {
          for (const p of wake) {
            const dx = x - p.x;
            const dz = z - p.z;
            const d2 = dx * dx + dz * dz;
            if (d2 > 9) continue;
            const age = t - p.t;
            const life = Math.max(0, 1 - age / WAKE_LIFE);
            const s = life * Math.min(1, p.speed / 2.5);
            const d = Math.sqrt(d2);
            h += 0.045 * s * Math.exp(-d2 / 2.2) * Math.cos(3.2 * d - 5 * age);
            foamAmt = Math.max(foamAmt, 0.8 * s * Math.exp(-d2 / 1.1));
          }
        }
        pos[k] = x;
        pos[k + 1] = h;
        pos[k + 2] = zz;
        uvs[k1 * 2] = x * UV_SCALE;
        uvs[k1 * 2 + 1] = v * UV_SCALE;
        foamA[k1] = Math.min(1, foamAmt);
        faceA[k1] = face;
        tearA[k1] = tear;
        const c = Math.min(1, rise);
        col[k] = deep.r + (lit.r - deep.r) * c;
        col[k + 1] = deep.g + (lit.g - deep.g) * c;
        col[k + 2] = deep.b + (lit.b - deep.b) * c;
      }
    }
    this.computeNormals();
    const at = this.geometry.attributes;
    for (const a of [at.position, at.normal, at.color, at.uv, at.foam, at.face, at.tear]) a.needsUpdate = true;
  }

  /** Whitewater leaves foam on the water it runs over. */
  private leaveFoam(waves: Wave[], t: number, spot: SpotConfig, dt: number): void {
    const c = this.scratch;
    for (const w of waves) {
      if (w.fronts.length === 0) continue;
      for (let x = X_MIN; x <= X_MAX; x += 2) {
        waveColumn(w, x, t, spot, c);
        if (c.wall < 0.5) continue;
        const rate = 1.1 * c.wall * (0.35 + 0.65 * Math.exp(-c.age / 6)) * Math.min(1, c.amp) * dt;
        for (let d = -0.4 * c.length; d < c.face; d += 2) this.patches.deposit(x, c.cz + d, rate);
      }
    }
  }
  private readonly scratch = newColumn();

  /** Grid normals from the neighbours; where the lip is folded away its rows all sit on the crest and share one. */
  private computeNormals(): void {
    const { nx, nz, positions: p, normals: n, rows, columns } = this;
    for (let j = 0; j < nz; j++) {
      const { crest, fold } = rows[j];
      for (let i = 0; i < nx; i++) {
        const flat = fold >= 0 && columns[fold][i].reach <= 0;
        const j0 = Math.max(0, (flat ? crest : j) - 1);
        const j1 = Math.min(nz - 1, (flat ? crest + LIP_ROWS : j) + 1);
        const a = (j0 * nx + i) * 3;
        const b = (j1 * nx + i) * 3;
        const l = (j * nx + (i > 0 ? i - 1 : i)) * 3;
        const r = (j * nx + (i < nx - 1 ? i + 1 : i)) * 3;
        const ax = p[b] - p[a];
        const ay = p[b + 1] - p[a + 1];
        const az = p[b + 2] - p[a + 2];
        const bx = p[r] - p[l];
        const by = p[r + 1] - p[l + 1];
        const bz = p[r + 2] - p[l + 2];
        const x = ay * bz - az * by;
        const y = az * bx - ax * bz;
        const z = ax * by - ay * bx;
        const len = Math.sqrt(x * x + y * y + z * z);
        const k = (j * nx + i) * 3;
        if (len < 1e-9) {
          n[k] = n[k + 2] = 0;
          n[k + 1] = 1;
          continue;
        }
        n[k] = x / len;
        n[k + 1] = y / len;
        n[k + 2] = z / len;
      }
    }
  }
}
