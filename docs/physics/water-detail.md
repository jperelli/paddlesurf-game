# Water detail: what is simulated, what is drawn, and how it scales

Scope: the line between **bulk water** (simulated, the same for everyone, moves the board) and **detail** (ripples, foam, spray, colour), and how detail scales with the device. The bulk wave itself is in [wave-body.md](wave-body.md).

Tags: **[S]** sourced, page opened. **[S*]** seen only as a search result. **[M]** measured here. **[C]** calculated. **[E]** estimate. **[G]** design choice.

**In short**
- The sea mesh costs 12–17 ms of CPU per frame on High on a desktop processor [M]. That alone is about a 60 fps frame. Everything else on the CPU is small.
- The state that defines the waves is tiny: 0.14–0.33 ms to compute [M]. Send that to the GPU and evaluate the surface there.
- Do this **together with the new wave body**, not before it. Porting the present cross-section would be thrown away.
- **GPU cost is not measured anywhere in this document. The machine has no GPU.** Every statement about GPU time is an estimate or comes from a source.

## 1. Where the time goes now

Method: `sea.ts`, `spray.ts` and `wake.ts` bundled for Node 22 and run on their own, timed with `process.threadCpuUsage()` (CPU time, not wall time, because the container is throttled to 2 CPUs and wall times were useless). Median of batches of 20 frames, Intel Core Ultra 5 225U, offshore wind, two runs for Chicama, one for Nazaré. Noise is about ±1 ms on High. No phone was measured.

| Per frame, CPU ms [M] | High, small waves | High, set breaking | Low, small | Low, breaking |
|---|---|---|---|---|
| `Sea.update`, Chicama | 12.0–13.2 | **15.9–16.7** | 4.6–5.6 | **5.9–6.0** |
| `Sea.update`, Nazaré | 13.9 | 16.3 | 4.4 | 6.6 |
| of which `computeNormals` | 1.3–1.5 | 1.2–1.3 | 0.4–0.6 | 0.4 |
| of which all `waveColumn` calls | 0.14–0.18 | 0.21–0.33 | 0.07–0.12 | 0.12–0.18 |
| of which foam field step + deposit | 0.12–0.13 | 0.17–0.18 | 0.11–0.14 | 0.17–0.18 |
| `Spray.update` (770–890 live particles on High at Chicama) | 0.02 | 0.08–0.09 | 0.01 | 0.03–0.04 |
| `Wake.update` (the ribbons it had then) | 0.05–0.07 | 0.08–0.10 | 0.04–0.07 | 0.08–0.09 |

Cost is linear in vertices, 0.3–0.4 µs each [C]. Trial grids: 110 × 96 costs 2.8 / 3.5 ms, 256 × 260 costs 16.2 / 20.7 ms [M]. A phone three times slower than this machine would spend about 18 ms on today's Low mesh [C, the factor is only an example].

**What the vertex loop spends it on.** Each part removed in turn, High, set breaking, baseline 16.3 ms [M]. Savings overlap, so they do not add up.

| Removed | Left (ms) | Saved |
|---|---|---|
| Wave loop | 8.9 | 7.4 |
| Chop and second swell (`chopAt`) | 10.7 | 5.6 |
| Normals | 13.8 | 2.5 |
| Foam field sample | 14.0 | 2.3 |
| Whitewater lumps | 14.9 | 1.3 |

**Counts** [M, headless Chromium, 1024 × 640]

| | High | Low |
|---|---|---|
| Sea vertices | 42,800 (214 × 200) | 15,360 (128 × 120) |
| Uploaded per frame | 2,493 KiB | 901 KiB |
| Triangles / draw calls | 124,838 / 17 | 70,290 / 17 |
| Rider and board triangles | 24,870 | 24,870 (not reduced) |
| Particle slots | 7,800 | 3,120 |

- Of the upload, 2,341 KiB is the mesh (56 bytes a vertex) and 152 KiB is particles, dead ones included [C].
- Fragment work, from reading the shader: 3 ripple samples on High and 1 on Low, but **6 foam texture samples on both**, plus full PBR with an environment map. Low is therefore not light on the GPU.
- `castShadow` flags are set but the shadow map is never enabled, so there are no shadows today.

## 2. Each visual element

"Now" is the present game. Costs are relative estimates [E] unless tagged.

| Element | How others do it | Now | Recommended | Cheap version |
|---|---|---|---|---|
| **Ripple normals** | Scrolling normal maps at two scales in [Crest](https://github.com/mistajuliax/crest-oceanrender/blob/master/TECHNOLOGY.md) [S] | 3 layers High, 1 Low | Keep. Fade by distance, stretch along the face by the water's own speed | 1 layer |
| **Fine displacement** | FFT: [Sea of Thieves](https://history.siggraph.org/wp-content/uploads/2022/09/2018-Talks-Ang_The-Technical-Art-of-Sea-of-Thieves.pdf) [S]. WebGL2: [water-world](https://github.com/cerginio/water-world), 4 cascades at 256² [S] | 3 sines + second swell on the CPU | Same sines in the vertex shader. FFT **not** needed: a surf break is seen from 2 m, and ripples below grid size belong in normals | The same sines (the board feels them) |
| **Foam cover** | Created where the surface pinches, fades over time (Crest) [S]. Peaks blurred progressively, blended with drawn textures (Sea of Thieves) [S]. Flow maps: two half-phase layers, +2 fetches and +21 instructions ([Portal 2](https://advances.realtimerendering.com/s2010/Vlachos-Waterflow%28SIGGRAPH%202010%20Advanced%20RealTime%20Rendering%20Course%29.pdf)) [S] | 2 m CPU grid moved by wind, sampled per vertex | Keep the grid (0.12 ms), upload as an R8 texture of 91 × 85 = 7.7 KB [C], sample per fragment. Take whiteness from the wave's `broken`/`foam`, not a Jacobian. Two-phase flow on the face for High and up | Per-vertex sample, 2 foam texture reads |
| **Whitewater volume** | A connected particle sheet over a height field ([Thürey 2007](https://matthias-research.github.io/pages/publications/breakingWaves.pdf)) [S, partly read]. Baked breaking section in a texture ([Horizon](https://advances.realtimerendering.com/s2022/SIGGRAPH2022-Advances-Water-Malan.pdf)) [S] | Lumps displace the mesh by up to 1.2 m | Bulk roller from the simulation. Lumps as small displacement (limit in §5) plus normals, then puffs on top | 1 octave, no normals from it |
| **Lip** | Same Horizon texture; one deformation serves all waves [S] | Parabolic sheet, torn by `discard` | Keep. `discard` can disable early depth rejection, so put the lip in its own small mesh [E] | Fewer rows, no tearing |
| **Spray and mist** | Spray, foam and bubbles as three classes, born from trapped air, crests and energy ([Ihmsen 2012](https://cg.informatik.uni-freiburg.de/publications/2012_CGI_sprayFoamBubbles.pdf), offline) [S] | CPU pools, 0.09 ms | CPU is fine for this count. For Ultra use stateless GPU particles (below) | 40% → 25% of the count |
| **Light through the wave** | Blend deep and lit colour by view angle, sun direction and a crest mask (Sea of Thieves) [S] | Already similar | Keep on all tiers: a few instructions, and it carries the look | Same |
| **Refraction, seabed** | Depth-checked refraction with absorption (water-world) [S] | Blended transparency, depth tint | Keep. A refraction pass draws the scene again. Ultra only, later | Opaque beyond 40 m |
| **Reflection** | Half-resolution blurred (water-world) [S] | Baked sky environment | Keep. A steep face mostly reflects sky | Same, smaller map |
| **Caustics** | Light splatted through wave slopes (water-world) [S] | None | Two scrolling textures on the seabed where depth < 1.5 m. High and Ultra | None |
| **Wake** | Simulated ripples (iWave) in [clean-room-fft-ocean](https://github.com/booherbg/clean-room-fft-ocean) [S] | Froth map of 128 × 128 cells (R8, 25.6 m around the board), faded at 30 Hz on the CPU; the sea shader turns it into foam near the board | Done | Same |
| **Lens drops** | – | 2D canvas, cleared each frame, up to 2× pixel ratio | Cap at 1×, clear only when drops exist | Off |
| **Shadows** | – | Board and rider as simple shapes in the way of the sun and of the mirrored ray, computed in the water shader: shadow and reflection | A real map only on Ultra, if at all | Same |

**Can a phone carry this?** water-world's author reports 95 fps uncapped in a breaking-wave scene on a OnePlus Nord 4, with 190,000 vertices, 0.6 resolution and 2× MSAA, and 4.95 ms a frame on an RTX 3060 [S, author's own figures]. That is more vertices than any tier here. For phones, resolution matters more than vertex count.

**Stateless particles.** Horizontal motion is drag toward the wind; vertical is constant gravity. Both have closed forms:

```
p.xz(t) = p0 + wind·t + (v0 − wind)·(1 − e^(−k·t))/k      p.y(t) = y0 + v0y·t − g·t²/2
```

The vertex shader gets start position, start velocity, birth time, life and size. Only newly born particles are uploaded. No transform feedback or float targets are needed. Lens hits must then be separate: a rate based on how close the camera is to the lip (cosmetic only).

## 3. Moving the surface to the vertex shader

### Design
[Horizon](https://advances.realtimerendering.com/s2022/SIGGRAPH2022-Advances-Water-Malan.pdf) uses the same split: one cross-section, with a parameter that varies along the wave [S]. Sea of Thieves solves its ropes on the CPU and passes only the curve parameters to the vertex shader [S].

- **Column texture:** RGBA32F, 91 columns (the simulation's own 2 m grid) × 2 texels × 8 waves. Texel 0: `zb, H, kf, kb`. Texel 1: `D, dip, foam, a`. Lip `JET` and `q` are per-wave uniforms. Size 23 KB a frame [C], against 2,341 KB today.
- **Static mesh:** column and row index only. Row placement (`layRows`) stays on the CPU as a small second texture, one or two texels per row.
- **Vertex shader:** read two neighbouring columns with `texelFetch`, `mix`, evaluate the profile for each wave near the row, then add chop and lip. Pass foam, face and depth on as varyings.

### What stays on the CPU
Board stations, camera, spray births and wake. A few dozen point queries, using `surfaceAt`. Do not read back from the GPU: Crest's asynchronous readback arrives 2–3 frames late [S], and MDN advises against blocking `readPixels` [S].

### Same surface on both sides
1. One TypeScript file holds the profile and, beside it, its GLSL text. Constants are inserted from the same object.
2. Both read the same Float32 column data and interpolate it linearly in x.
3. An automatic test runs the GLSL through transform feedback and compares it with TypeScript.

I ran that test, 200,000 random points in headless Chromium (software rendering) [M]:

| Profile | Largest difference |
|---|---|
| Present `waveSection` and `lipSection`, waves to 7.5 m | 0.002 mm |
| New sech² profile (wave-body §S5), RGBA32F texture | 0.002 mm in height, 0.03 mm in z |
| Same, RGBA16F texture | 2.2 mm in height, **17 mm in z** |

Half floats are therefore not good enough for positions. The new profile uses only arithmetic, so it avoids the differences in `exp`, `pow` and `sin` between mobile GPUs. This was not run on a real phone GPU; run the same test there once.

Two traps:
- The profile gives height at a *material* position; the drawn point is moved forward by the lean. The board must use the inverse (`surfaceAt` by world z). Today `seaPointAt` does not invert.
- Send sine phases already reduced to 0–2π. Never send raw time.

### WebGL2 limits

| Need | Support |
|---|---|
| Vertex texture reads | At least 16 units on [100% of reported devices](https://web3dsurvey.com/webgl2/parameters/MAX_VERTEX_TEXTURE_IMAGE_UNITS), Android and iOS included [S] |
| Reading RGBA32F with NEAREST | Core WebGL2, no extension. Linear filtering needs [`OES_texture_float_linear`, 91.6%](https://web3dsurvey.com/webgl2) [S], so interpolate by hand |
| Precision | Declare `highp float` and `highp sampler2D`; iOS needs this for float textures ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)) [S] |
| Foam field | R8, filterable everywhere |

### Normals
- **Bulk normal in the vertex shader** from exact derivatives of the profile, plus the difference between the two columns for the along-crest slope. This avoids evaluating the surface three times.
- **Lip normal** from the parabola's tangent.
- **Ripples, lumps and foam bump in the fragment shader**, as now. Do not take the bulk normal from screen derivatives: it gives flat facets.

### Verdict

| Option | High, set breaking | Risk | Code touched |
|---|---|---|---|
| A. Leaner CPU: chop to the shader | 16.3 → about 10.7 ms [M] | Low | `sea.ts` |
| A+. Also foam field to a texture and packed attributes | about 8–9 ms, 56 → about 28 bytes a vertex [E] | Low | `sea.ts`, `foam.ts` |
| **B. Column texture** | **under 1 ms**, about 25–35 KB a frame [E, from the column, foam and wake times above] | Medium: lip seam, normals, two languages | `sea.ts` mostly rewritten, new `surface.ts` |

**Do B, once, with the new profile.** A still leaves half a frame on a desktop. B makes finer grids nearly free for the CPU and shifts the load to vertex work, where MDN also says to prefer it over fragment work [S]. Option A's chop step is part of B, so nothing is wasted. Keep the CPU mesh behind `?mesh=cpu` until B passes its tests, then delete it.

### WebGPU
Not now. Three.js states that `WebGPURenderer` [does not support `onBeforeCompile` or `ShaderMaterial`](https://threejs.org/manual/pages/webgpurenderer), is still experimental, and that `WebGLRenderer` remains the recommended choice for WebGL 2 [S]. All water shaders would need rewriting. [Support is 88% including partial](https://caniuse.com/webgpu), with no stable Firefox [S]. Its gain is compute shaders, and nothing here needs them.

## 4. Quality settings

### Tiers

| Knob | Now Low | Now High | **Low** | **Medium** | **High** | **Ultra** |
|---|---|---|---|---|---|---|
| Finest column (m) | 0.8 | 0.42 | 1.1 | 0.65 | 0.42 | 0.25 |
| Grid | 128 × 120 | 214 × 200 | 110 × 96 | 156 × 150 | 214 × 200 | 306 × 300 |
| Vertices | 15,360 | 42,800 | 10,560 | 23,400 | 42,800 | 91,800 |
| Pixel ratio, max / min | 1.25 | 2 | 1.0 / 0.7 | 1.5 / 0.85 | 2 / 1 | 2 / 1.25 |
| Antialias | no | yes | no | yes | yes | yes |
| Ripple layers (plus one read for the glitter, and one for the ribs on a face from 3 up) | 1 | 3 | 1 | 2 | 3 | 4 |
| Foam reads per pixel | 6 | 6 | 2 | 4 | 6 | 8 |
| Foam texture | 256 | 512 | 256 | 512 | 512 | 1024 |
| Lump octaves | 2 | 2 | 1 | 2 | 2 | 3 |
| Drops / mist / puffs | 1200/1040/880 | 3000/2600/2200 | 900/600/750 | 2400/2000/1700 | 4800/3900/3300 | 12000/11000/9000 |
| Lens drops | 36 | 36 | 0 | 16 | 36 | 36 |
| Shadow | none | none | ellipse | ellipse | ellipse | 1024 map |
| Rider triangles | 24,870 | 24,870 | about 9,000 | 24,870 | 24,870 | 24,870 |
| Sky texture | 512 | 512 | 256 | 512 | 512 | 1024 |
| Caustics | no | no | no | no | yes | yes |

- **Low against today's Low:** 31% fewer vertices, 36% fewer pixels (at pixel ratio 1.0 against 1.25), 67% fewer foam reads, 52% fewer particle slots [C]. Even before the shader move the mesh costs 3.5 instead of 6.0 ms [M].
- **Ultra needs step 7 below.** On the CPU, 66,560 vertices already cost 20.7 ms [M].
- **Simulation rate is not a knob.** Same fixed step on every tier.
- Low rider triangles need a reduced body mesh. If that is not made, leave it: fragment cost matters more.

### Automatic choice at start
Order: `?q=`, saved choice, then:
1. Renderer name (`WEBGL_debug_renderer_info`, where available) contains SwiftShader or llvmpipe → Low.
2. Coarse pointer → Medium, or Low if short side × pixel ratio is under 720 or there are 4 cores or fewer. Fine pointer → High.
3. While the start screen shows the sea, measure for 2 s after a 1 s warm-up and correct by one tier. **Never choose Ultra automatically** [G].

`navigator.deviceMemory` is [not available in all major browsers](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/deviceMemory) [S]; use it only as a hint.

### Adjusting while playing
[drei's PerformanceMonitor](https://drei.docs.pmnd.rs/performances/performance-monitor) uses upper and lower bounds, requires most samples to agree, and stops after a set number of flip-flops [S]. Same idea, with these values [G]:

- **Measure** the gap between animation frames in windows of 90. Use the 75th percentile. Skip gaps over 250 ms and the first second after a tab returns.
- **Step down** after 2 windows in a row above 1.25 × target (target = 16.7 ms).
- **Step up** only after 8 good windows in a row (below 1.05 × target) and 20 s since the last change. If a step up is undone within 20 s, that level is locked for the session.
- **After 3 reversals, stop**, at the lower level.
- **Ladder within a tier:** pixel ratio down by 15% steps to the tier's minimum, then spray births × 0.5, then lens drops off. All take effect without recompiling shaders.
- **Tier changes** (grid, texture sizes, shader layers) only between rides, because they rebuild and recompile. Antialiasing is fixed when the WebGL context is created, so it needs a reload.
- A 60 Hz display hides spare capacity, so stepping up is always a trial. That is why the lock exists. On 30 fps battery-saver modes the target would never be met: if stepping down brings no gain, return and stop.

### Switches for the player
One menu: Auto, Low, Medium, High, Ultra. Under "Advanced", only what people have opinions on: **resolution, spray amount, lens drops, shadows**. The rest stays inside the tiers. A note: "Changes how the water looks, never how it behaves."

## 5. Architecture

```
seed, spot, conditions, inputs
        │
  sim/   fixed 1/60 s, no quality, no Three.js, no Math.random
        │   previous + current state
  view/  RenderState = interpolate(previous, current, alpha)
        │
        ├─ surface  (column texture, mesh)
        ├─ foam field, spray, wake map, lens      (own random generator, own clock)
        └─ camera, rider, HUD
```

**Rules**
1. Arrows go down only. Detail reads the simulation and never writes to it.
2. The simulation runs on an accumulator ([Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/): clamp frame time, interpolate the remainder) [S]. At most 6 steps per frame.
3. `sim/` does not import `quality.ts` or `three`. A test checks this.
4. Whatever the board feels is drawn, and any visible movement over **5 cm** is felt by the board [G]. Detail displacement is limited to 5 cm within 4 m of the board and may grow to 30 cm beyond that, in whitewater only.

### Where the present code breaks this

| Place | Problem | Evidence |
|---|---|---|
| `Game.update(dt)` | All logic uses frame time. Below 20 fps the game runs in slow motion (`dt` clamped to 0.05) | read |
| `Game.updateEnded` | `vx *= 0.9` per frame, so it depends on frame rate | read |
| `WaveScheduler.update` | Spawns on the first frame *after* the due time and counts on from there. Same seed at 30, 60 and 144 Hz: same waves and peaks in all 12 comparisons, but arrival differs by up to **0.27 s** after 3 minutes | [M] |
| `WaveScheduler` | One random stream shared by spawns and sections, so order matters. No reordering seen, but nothing prevents it | read |
| `nextId` | Not reset between runs, yet `w.id` shapes foam edge and lip. Same wave with id + 7: up to **16 cm** height difference | [M] |
| `Sea.update` | Lumps, landing splash, backwash and wake move the mesh but not the board | next table |
| `Sea.patches` | Foam field stepped by frame time inside the renderer. Harmless while only visual; move to its own 30 Hz step | read |
| `Spray`, `Lens` | `Math.random`, births depend on frame time and quality. Acceptable for detail, but use a separate seeded generator so recordings can be compared | read |
| `wave.ts` `swell2` | Global state; two simulations cannot coexist | read |

**Drawn against felt.** Mesh height minus `seaPointAt` at the same material point, within 15 m of the peak, lip excluded, 10 s after breaking starts, High [M]:

| | Unbroken water, max | Breaking water, 95th percentile | Breaking water, max |
|---|---|---|---|
| Chicama | 0.003 m | 0.33 m | 1.21 m |
| Nazaré | 0.009 m | 0.53 m | 3.48 m |

So unbroken faces agree today, and whitewater does not. The large part (roller and landing splash) should move into the simulation; the rest should shrink to the limit in rule 4.

## Implementation spec

Each step leaves the game playable. Steps 1–3 come first because every other document depends on them.

| # | Step | Files and functions | Test | Expected gain |
|---|---|---|---|---|
| 1 | Fixed step, accumulator, interpolated render state | `game.ts` (`update`, `updateEnded`, loop), `wave.ts` (`WaveScheduler.update`), new `sim/` | Same seed and inputs at 30, 60, 144 Hz: identical state after 3 minutes | Removes the 0.27 s drift |
| 2 | Random generator per wave from (seed, index); reset ids; second swell as a parameter | `rng.ts`, `wave.ts` (`spawn`, `reset`, `secondSwellAt`) | Restart gives an identical state hash | Removes the 16 cm difference |
| 3 | `QUALITY` object replaces every `low ? a : b` | `quality.ts`, `sea.ts`, `spray.ts`, `lens.ts`, `game.ts`, `sky.ts`, `settings.ts`, `i18n.ts` | All tiers start; grids match the table | Low mesh 6.0 → 3.5 ms [M] |
| 4 | Lighter Low shader: 2 foam reads, 1 ripple; lens capped at 1× | `sea.ts` (fragment patch), `lens.ts` | Side-by-side screenshots | Not measurable without a GPU |
| 5 | Chop to the vertex shader, with exact normals | `sea.ts` | Transform feedback test within 1 mm | about −5.6 ms on High [M] |
| 6 | New bulk profile, TypeScript and GLSL in one file | new `surface.ts`, `wave.ts` | Same test, 200,000 points within 1 mm; NaN check | – |
| 7 | Column texture, row texture, static mesh; lip as its own mesh; foam field as R8 | `sea.ts` (`update`, `layRows`, `computeNormals` go), `foam.ts` | Board stays on the drawn water in every spot; no gap at the lip; `?mesh=cpu` comparison | 16.3 → under 1 ms, 2,341 → about 35 KB a frame [E] |
| 8 | Roller and splash in the simulation, lumps limited, wake out of the mesh | `sim/`, `sea.ts`, `wake.ts` | Repeat the "drawn against felt" table: ≤ 5 cm within 4 m of the board | – |
| 9 | Automatic tier and adjustment while playing | new `adaptive.ts`, `game.ts` | Feed synthetic frame times: steady 25 ms steps down; 16/22 ms alternation makes at most 3 reversals | Keeps weak devices playable |
| 10 | Stateless GPU particles, caustics, shadow map | `spray.ts`, `sea.ts`, `game.ts` | Particle positions against the CPU version | 152 KB upload → new births only |

**Before step 7 is accepted, measure on one real phone and one integrated GPU.** Use `EXT_disjoint_timer_query_webgl2` where available ([65% of devices](https://web3dsurvey.com/webgl2)) [S]; otherwise lower the pixel ratio and see whether the frame time follows.

### Tier object

```ts
export type Tier = 'low' | 'medium' | 'high' | 'ultra';

export interface QualityTier {
  fine: number; growth: number; rows: number;   // m, widening per m beyond 11 m, count
  pixelRatio: number; minPixelRatio: number; antialias: boolean;
  rippleLayers: number; foamReads: number; foamSize: number; lumpOctaves: number;
  drops: number; mist: number; puffs: number; lensDrops: number;
  shadow: 'ellipse' | 'map'; shadowSize: number; caustics: boolean;
  riderDetail: 'reduced' | 'full'; skySize: number;
}

export const QUALITY: Record<Tier, QualityTier> = {
  low: {
    fine: 1.1, growth: 0.05, rows: 96, pixelRatio: 1, minPixelRatio: 0.7, antialias: false,
    rippleLayers: 1, foamReads: 2, foamSize: 256, lumpOctaves: 1,
    drops: 600, mist: 400, puffs: 500, lensDrops: 0,
    shadow: 'ellipse', shadowSize: 0, caustics: false, riderDetail: 'reduced', skySize: 256,
  },
  medium: {
    fine: 0.65, growth: 0.035, rows: 150, pixelRatio: 1.5, minPixelRatio: 0.85, antialias: true,
    rippleLayers: 2, foamReads: 4, foamSize: 512, lumpOctaves: 2,
    drops: 1500, mist: 1300, puffs: 1100, lensDrops: 16,
    shadow: 'ellipse', shadowSize: 0, caustics: false, riderDetail: 'full', skySize: 512,
  },
  high: {
    fine: 0.42, growth: 0.026, rows: 200, pixelRatio: 2, minPixelRatio: 1, antialias: true,
    rippleLayers: 3, foamReads: 6, foamSize: 512, lumpOctaves: 2,
    drops: 3000, mist: 2600, puffs: 2200, lensDrops: 36,
    shadow: 'ellipse', shadowSize: 0, caustics: true, riderDetail: 'full', skySize: 512,
  },
  ultra: {
    fine: 0.25, growth: 0.02, rows: 300, pixelRatio: 2, minPixelRatio: 1.25, antialias: true,
    rippleLayers: 4, foamReads: 8, foamSize: 1024, lumpOctaves: 3,
    drops: 9000, mist: 8000, puffs: 5000, lensDrops: 36,
    shadow: 'map', shadowSize: 1024, caustics: true, riderDetail: 'full', skySize: 1024,
  },
};
```

`rippleLayers`, `foamReads` and `lumpOctaves` are shader `#define`s, so each tier compiles its own program. The adaptive ladder must not touch them.

## Uncertain

- **GPU time on every tier.** The tier values are reasoned, not tuned. Pixel ratio and foam reads are the first to revisit.
- **Phones.** No CPU or GPU figure here comes from one.
- **The ±1 ms noise** makes the smaller savings (lumps, foam sample) approximate.
- **Step 7's "under 1 ms"** adds up parts measured for the present waves. The new wave state is stepped in time and has not been profiled.
- **RGBA32F in the vertex stage** is core WebGL2 and widely reported, but its speed on old Mali and Adreno chips is unknown to me.

**Not opened, so not used as evidence:** *Rendering Rapids in Uncharted 4* (SIGGRAPH 2016: site refused or timed out; search results mention wave particles [S*]); Evan Wallace's article on WebGL caustics (refused). For *Atlas* (GDC 2019) I read only the [session description](https://www.gdcvault.com/play/1025819/Advanced-Graphics-Techniques-Tutorial-Wakes), which gives no figures.
