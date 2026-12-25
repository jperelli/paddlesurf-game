import * as THREE from 'three';

// The look of film: grain, darker corners and the veil of light a low sun throws into the lens. Done as the
// last step of every material instead of as a pass over the finished picture, which a weak graphics chip
// feels: what it does depends on the place on the screen only, so things drawn over each other still match.

const SIZE = 256;
/** Pictures a second of a film camera: the grain changes this often, whatever the frame rate. */
const FPS = 24;
const KEY = 'paddlesurf.grain';

const uniforms = {
  /** Screen pixels to 0..1, and width over height. */
  uFrame: { value: new THREE.Vector3(1, 1, 1) },
  uGrainMap: { value: null as THREE.DataTexture | null },
  /** Offset of the grain, its scale and strength. */
  uGrain: { value: new THREE.Vector4() },
  uCorners: { value: 0 },
  /** The sun on the screen (0..1), and how strongly it veils the lens. */
  uVeil: { value: new THREE.Vector3() },
  uVeilColor: { value: new THREE.Color() },
};

const HEAD = /* glsl */ `
uniform vec3 uFrame;
uniform sampler2D uGrainMap;
uniform vec4 uGrain;
uniform float uCorners;
uniform vec3 uVeil;
uniform vec3 uVeilColor;
`;

const FILM = /* glsl */ `
	{
		vec2 at = gl_FragCoord.xy * uFrame.xy;
		vec2 off = at - 0.5;
		vec2 sun = ( at - uVeil.xy ) * vec2( uFrame.z, 1.0 );
		float d2 = dot( sun, sun );
		vec3 veil = uVeilColor * uVeil.z * ( 0.62 / ( 1.0 + 34.0 * d2 ) + 0.38 / ( 1.0 + 2.6 * d2 ) );
		vec3 c = gl_FragColor.rgb * ( 1.0 - veil ) + veil;
		c *= 1.0 - uCorners * smoothstep( 0.12, 0.62, dot( off, off ) );
		// Grain sits in the middle tones: none in the black, little in the white.
		float l = clamp( dot( c, vec3( 0.3, 0.59, 0.11 ) ), 0.0, 1.0 );
		float g = texture2D( uGrainMap, gl_FragCoord.xy * uGrain.z + uGrain.xy ).r - 0.5;
		gl_FragColor.rgb = c + uGrain.w * g * ( 0.15 + 3.2 * l * ( 1.0 - l ) );
	}
`;

/** Soft, even noise: neighbouring grains run into each other a little, as clumps of silver do. */
function grainTexture(): THREE.DataTexture {
  const n = SIZE * SIZE;
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = Math.random() + Math.random() + Math.random() - 1.5;
  const at = (x: number, y: number) => raw[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  const data = new Uint8Array(n);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const v = at(x, y) + 0.45 * (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1));
      data[y * SIZE + x] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + 0.26 * v)));
    }
  }
  const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RedFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Puts everything in here on film. Once per material, before it is first drawn. */
export function onFilm(root: THREE.Object3D): void {
  root.traverse((o) => {
    for (const m of [(o as THREE.Mesh).material ?? []].flat()) develop(m);
  });
}

function develop(m: THREE.Material): void {
  if (m.userData.film) return;
  m.userData.film = true;
  const own = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    own.call(m, s, r);
    Object.assign(s.uniforms, uniforms);
    // After the fog where there is any.
    const last = ['#include <premultiplied_alpha_fragment>', '#include <colorspace_fragment>'].find((k) => s.fragmentShader.includes(k))!;
    s.fragmentShader = HEAD + s.fragmentShader.replace(last, last + FILM);
  };
  m.customProgramCacheKey = () => key;
}

export function loadGrain(): boolean {
  return localStorage.getItem(KEY) !== 'off';
}

export class Film {
  private readonly at = new THREE.Vector3();
  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private age = 1;
  private grain = loadGrain();
  private strength = 0;

  constructor() {
    uniforms.uGrainMap.value ??= grainTexture();
  }

  get on(): boolean {
    return this.grain;
  }

  setGrain(on: boolean): void {
    this.grain = on;
    localStorage.setItem(KEY, on ? 'on' : 'off');
  }

  /** `low` is 1 with the sun near the horizon: that is when it gets into the lens. */
  setSun(color: THREE.Color, low: number): void {
    uniforms.uVeilColor.value.copy(color);
    this.strength = 0.34 * low;
  }

  /** Without any of it, for drawing the sky the water mirrors. */
  static off(): void {
    uniforms.uVeil.value.z = uniforms.uGrain.value.w = uniforms.uCorners.value = 0;
  }

  update(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, sun: THREE.Vector3, dt: number): void {
    const c = renderer.domElement;
    const u = uniforms;
    u.uFrame.value.set(1 / c.width, 1 / c.height, c.width / c.height);
    u.uCorners.value = 0.42;
    const g = u.uGrain.value;
    // As fine on every screen: about one CSS pixel.
    g.z = 1 / (SIZE * Math.max(1, 0.9 * renderer.getPixelRatio()));
    g.w = this.grain ? 0.085 : 0;
    this.age += dt;
    if (this.age >= 1 / FPS && !(this.still && g.x > 0)) {
      this.age %= 1 / FPS;
      g.x = Math.random();
      g.y = Math.random();
    }
    const p = this.at.copy(sun).multiplyScalar(300).add(camera.position).applyMatrix4(camera.matrixWorldInverse);
    // Fades as the sun leaves the frame.
    const ahead = THREE.MathUtils.smoothstep(-p.z / 300, 0.45, 0.85);
    p.applyMatrix4(camera.projectionMatrix);
    u.uVeil.value.set(0.5 + 0.5 * p.x, 0.5 + 0.5 * p.y, this.strength * ahead);
  }
}
