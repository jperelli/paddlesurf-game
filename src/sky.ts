import * as THREE from 'three';
import type { WaterPalette } from './palette';
import { tileableFbm } from './noise';
import { Film } from './film';

// The sun tracks across the day from the right-front to the left-front of the lineup so its glitter
// path always lies somewhere across the water; low sun is warm and long, midday is high and white.
const SUN_AZIMUTH = 178;
const WARM_SUN = new THREE.Color(0xff9a4a);
const WHITE_SUN = new THREE.Color(0xfff1d6);

/** Sun elevation (degrees) for a local hour: rises at 6, peaks around 12:30, sets at 19. */
export function sunElevation(hour: number): number {
  const d = Math.min(1, Math.max(0, (hour - 6) / 13));
  return 5 + 60 * Math.sin(Math.PI * d);
}

/** 0 at a high sun, 1 when it is on the horizon: how warm and long the light is. */
export function sunLow(hour: number): number {
  const e = sunElevation(hour);
  const t = Math.min(1, Math.max(0, (e - 5) / 28));
  return 1 - t * t * (3 - 2 * t);
}

export function sunColor(hour: number, out = new THREE.Color()): THREE.Color {
  return out.copy(WHITE_SUN).lerp(WARM_SUN, sunLow(hour));
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vDir = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

// Gradient dome: hazy horizon, deeper zenith, a sun disc with a soft glow, slightly darker below the horizon.
// With a low sun the horizon burns on its side of the sky and cools towards rose and blue on the other.
const SKY_FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uFar;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uHaze;
uniform float uLow;
varying vec3 vDir;
void main() {
  vec3 d = normalize( vDir );
  float h = clamp( d.y, 0.0, 1.0 );
  float grad = pow( h, 0.38 + 0.25 * uHaze );
  float side = clamp( 0.5 + 0.5 * dot( normalize( d.xz + 1e-5 ), normalize( uSunDir.xz + 1e-5 ) ), 0.0, 1.0 );
  vec3 low = mix( uFar, uHorizon, mix( 1.0, side * side, uLow ) );
  vec3 col = mix( low, uZenith, grad );
  float s = max( dot( d, uSunDir ), 0.0 );
  col += uSunColor * ( pow( s, 1500.0 ) * 6.0 + pow( s, 24.0 ) * 0.22 + pow( s, 3.0 ) * 0.07 * ( 1.0 - grad ) );
  // The glow spreads along the horizon, where the light has come through the most air.
  float band = exp( - 9.0 * h ) * uLow;
  col += uSunColor * vec3( 1.0, 0.82, 0.55 ) * band * ( 0.42 * pow( side, 14.0 ) + 0.14 * pow( side, 3.0 ) );
  col = mix( col, low * 0.8, smoothstep( 0.0, -0.04, d.y ) );
  gl_FragColor = vec4( col, 1.0 );
  #include <colorspace_fragment>
}`;

const CLOUD_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vDir = wp.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

// Two drifting layers of the noise texture on a ceiling that curves down behind the horizon; clouds thin out
// and take the haze colour towards it.
const CLOUD_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform vec3 uShade;
uniform vec3 uHorizon;
uniform vec3 uFar;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uLow;
uniform float uOpacity;
uniform float uTime;
varying vec3 vDir;
void main() {
  vec3 d = normalize( vDir );
  float up = clamp( d.y, 0.0, 1.0 );
  vec2 at = 0.055 * d.xz / ( up + 0.07 );
  vec4 a = texture2D( uMap, at * 3.0 + vec2( uTime * 0.0030, uTime * 0.0012 ) );
  vec4 b = texture2D( uMap, at * 7.0 + vec2( 0.37, 0.61 ) + vec2( -uTime * 0.0045, uTime * 0.0021 ) );
  float dens = clamp( a.a * 1.4 + b.a * 0.5 - 0.2, 0.0, 1.0 );
  float lit = a.r;
  float side = clamp( 0.5 + 0.5 * dot( normalize( d.xz + 1e-5 ), normalize( uSunDir.xz + 1e-5 ) ), 0.0, 1.0 );
  vec3 col = mix( uShade, uColor, lit );
  // A low sun lights them from the side: gold towards it, with edges that shine, rose and grey away from it.
  float near = max( dot( d, uSunDir ), 0.0 );
  col = mix( col, col * mix( vec3( 0.80, 0.74, 0.86 ), vec3( 1.10, 0.98, 0.84 ), side ), uLow );
  col += uSunColor * uLow * ( 0.10 * pow( near, 4.0 ) + 0.75 * pow( near, 40.0 ) * lit * ( 1.0 - 0.6 * dens ) );
  float horizonMix = 1.0 - smoothstep( 0.0, 0.3, up );
  col = mix( col, mix( uFar, uHorizon, mix( 1.0, side * side, uLow ) ), horizonMix * 0.85 );
  float alpha = dens * uOpacity * smoothstep( 0.0, 0.16, up ) * ( 1.0 - 0.75 * uLow * smoothstep( 0.9985, 0.9996, near ) );
  gl_FragColor = vec4( col, alpha );
  #include <colorspace_fragment>
}`;

/** Cloud texture: alpha = density, red = lit amount (bright edges, grey bases). */
function cloudTexture(size = 512): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const fbm = tileableFbm(7, 2, 6);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dens = THREE.MathUtils.smoothstep(fbm(x / size, y / size), 0.5, 0.66);
      const k = (y * size + x) * 4;
      data[k] = Math.round(255 * (1 - 0.8 * dens * dens));
      data[k + 1] = data[k + 2] = 0;
      data[k + 3] = Math.round(255 * dens);
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/** Gradient sky dome with sun and drifting clouds, also baked into the scene environment for reflections. */
export class SkyDome {
  readonly dome: THREE.Mesh;
  readonly clouds: THREE.Mesh;
  readonly sunDir = new THREE.Vector3();
  readonly horizon = new THREE.Color();
  /** The horizon opposite a low sun. */
  readonly far = new THREE.Color();
  private readonly low = { value: 0 };
  private readonly sunLight = { value: new THREE.Color(0xfff1d6) };
  private skyMat: THREE.ShaderMaterial;
  private cloudMat: THREE.ShaderMaterial;
  private pmrem: THREE.PMREMGenerator;
  private envScene = new THREE.Scene();
  private envTarget: THREE.WebGLRenderTarget | null = null;

  constructor(renderer: THREE.WebGLRenderer, cloudSize = 512) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.setHour(12.5);

    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uFar: { value: this.far },
        uSunColor: this.sunLight,
        uSunDir: { value: this.sunDir },
        uLow: this.low,
        uHaze: { value: 0.5 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(320, 32, 16), this.skyMat);
    this.dome.renderOrder = -2;

    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: cloudTexture(cloudSize) },
        uColor: { value: new THREE.Color(0xffffff) },
        uShade: { value: new THREE.Color(0x9aa3ad) },
        uHorizon: { value: this.horizon },
        uFar: { value: this.far },
        uSunColor: this.sunLight,
        uSunDir: { value: this.sunDir },
        uLow: this.low,
        uOpacity: { value: 0.8 },
        uTime: { value: 0 },
      },
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    });
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 8, 0, 2 * Math.PI, 0, Math.PI / 2), this.cloudMat);
    this.clouds.renderOrder = -1;
  }

  update(t: number): void {
    this.cloudMat.uniforms.uTime.value = t;
  }

  private setHour(hour: number): void {
    const d = Math.min(1, Math.max(0, (hour - 6) / 13));
    const phi = THREE.MathUtils.degToRad(90 - sunElevation(hour));
    const theta = THREE.MathUtils.degToRad(SUN_AZIMUTH + 64 * (d - 0.5));
    this.sunDir.setFromSphericalCoords(1, phi, theta);
  }

  /** Returns the baked sky. */
  apply(p: WaterPalette, scene: THREE.Scene, sun: THREE.DirectionalLight, hour: number): THREE.Texture {
    this.setHour(hour);
    const low = sunLow(hour);
    const c = new THREE.Color(p.sky);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    // Greyer reference skies read as hazier air: paler horizon, flatter gradient, more cloud.
    const haze = 1 - hsl.s;
    this.horizon.copy(c).lerp(new THREE.Color(0xf4f6f7), 0.45 + 0.3 * haze);
    // Low sun: gold on its side of the horizon, dusty rose on the other, and a zenith still blue; the light is
    // strong and warm, what fills the shadows comes from the blue above.
    this.far.copy(this.horizon).lerp(new THREE.Color(0xd3a3a4), 0.62 * low);
    this.horizon.lerp(new THREE.Color(0xffac52), 0.85 * low);
    this.low.value = low;
    const u = this.skyMat.uniforms;
    (u.uZenith.value as THREE.Color)
      .copy(c)
      .lerp(new THREE.Color(0x2f62a8), 0.45 - 0.25 * haze)
      .lerp(new THREE.Color(0x4a6b9c), 0.6 * low);
    (u.uHorizon.value as THREE.Color).copy(this.horizon);
    sunColor(hour, this.sunLight.value);
    u.uHaze.value = haze;
    this.cloudMat.uniforms.uOpacity.value = 0.55 + 0.4 * haze;
    (this.cloudMat.uniforms.uShade.value as THREE.Color).set(0x9aa3ad).lerp(c, 0.3).lerp(new THREE.Color(0xb07a78), 0.6 * low);
    (this.cloudMat.uniforms.uColor.value as THREE.Color).set(0xffffff).lerp(new THREE.Color(0xffc588), 0.75 * low);

    sun.position.copy(this.sunDir).multiplyScalar(200);
    sun.color.set(0xffffff).lerp(new THREE.Color(0xffd9a8), 0.4).lerp(new THREE.Color(0xff9440), 0.75 * low);
    sun.intensity = 1.7 * (0.5 + 0.5 * Math.sin(THREE.MathUtils.degToRad(sunElevation(hour)))) + 2.2 * low;

    Film.off();
    this.envScene.add(this.dome, this.clouds);
    this.envTarget?.dispose();
    this.envTarget = this.pmrem.fromScene(this.envScene, 0, 0.1, 1000);
    scene.add(this.dome, this.clouds);
    scene.environment = this.envTarget.texture;
    // Half strength, for the rider; the water takes the whole of it (Sea.setSky).
    scene.environmentIntensity = 0.5;
    scene.background = null;
    scene.fog = new THREE.Fog(this.horizon, 90, 1300);
    return this.envTarget.texture;
  }
}
