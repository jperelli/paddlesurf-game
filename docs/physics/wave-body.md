# Wave body: from swell to shore

Scope: the bulk water. How the wave moves, grows, steepens, breaks, decays, and what velocity it gives a board.

Axes as in the code: x along the beach, z toward the beach (the crest moves +z), y up, y = 0 at still water. SI units.

**Tags.** [S] sourced, opened and read. [S*] seen only as an abstract or search snippet. [M] textbook knowledge, no source opened. [D] derived or computed here (throwaway script). [G] guess, to be tuned.

Symbols: `H` crest height above still water, `h` still-water depth, `r = H/h`, `c` crest speed, `T` swell period, `s` bed slope, `L0 = gT²/2π`.

## 1. Real behaviour

### 1.1 Travel and shoaling
- Dispersion: ω² = gk·tanh(kh) [M]. For our depths (2–5 m) and T ≥ 6 s, the linear speed is within about 4% of √(gh) [D]. The depth sets the speed; the period hardly matters.
- Finite height matters more. Solitary wave: **c = √(g(h+H))** [M]. At r = 0.78 that is 1.33·√(gh).
- Green's law: H ∝ h^(-1/4) while the wave is low. Near breaking a solitary-like crest grows faster, up to H ∝ 1/h [M].
- Shape: crests become narrow and peaked (skewness), then the front steepens and the back flattens (asymmetry). Ruessink's fit gives both from the Ursell number; the form is in the [XBeach manual](https://ftp.soest.hawaii.edu/coastal/Tiffany/Runup/manuals/XBeach_manual_11032015.pdf) [S]. It describes averaged waves, so it is good for background swell, not for a breaking face.

### 1.2 Refraction
The crest advances along its normal at c. For a crest line z_c(x, t): ∂z_c/∂t = c·√(1 + (∂z_c/∂x)²) [D]. Crests over shallow water lag, so they bend toward the depth contours. Energy converges on bars (peaks) and spreads over channels (shoulders).

### 1.3 When it breaks
| Criterion | Value | Tag |
|---|---|---|
| McCowan, flat bed | r = 0.78 | [S] [Ippen & Kulin](https://distantreader.org/stacks/journals-ojs/icce/icce-2002.pdf) |
| Goda 2010 revision | H/h = 0.17·(L0/h)·{1 − exp[−1.5π(h/L0)(1 + 11·s^(4/3))]} | [S] [Goda 2010](https://www.ancientportsantiques.com/wp-content/uploads/Documents/ENGINEERING/Maritime/BW/WaveBreaking-Goda2010.pdf) |
| Goda for natural waves | individual waves break at about 0.84–0.95 of the formula | [S] same |
| Crest velocity | u_crest/c passing 0.85 always precedes breaking, also in shallow water | [S] [Derakhti et al. 2020](https://arxiv.org/pdf/1911.06896) |
| Front slope at onset | about 22° spilling, 30° plunging | [S*] [Carini et al. 2021](https://agupubs.onlinelibrary.wiley.com/doi/full/10.1029/2020JC016935) (full text refused) |

Goda with our spots gives 0.85–0.93, or 0.76–0.84 after a 0.9 reduction [D]. A single γ = 0.78 is adequate.

### 1.4 Breaker type
Iribarren number at breaking: ξ = s/√(H/L0). Spilling below 0.4, plunging 0.4–2.0, surging above [S] [Battjes 1974](https://icce-ojs-tamu.tdl.org/icce/index.php/icce/article/download/2921/2586/). In game terms, long period plus steep bed gives a barrel, and short period plus flat bed gives a crumbly wave.

Wind: offshore wind delays breaking into shallower water and makes it more intense, onshore the reverse [S] [Scarfe et al. 2003](http://large.stanford.edu/courses/2018/ph240/sehgal2/docs/iod-2003.pdf). The size is disputed: laboratory breaking-index changes reach 40%, while a simulation gives about 1% [S] [Zdyrski & Feddersen](https://arxiv.org/pdf/2110.05519). Treat it as a tuning effect.

### 1.5 Peel, sections, peaks, closeouts
- Peel angle α lies between the crest line and the trail of the break point. 0° is a closeout; larger is slower [S] Scarfe.
- Break point speed **along the crest: V = c/tan α**; along the trail: c/sin α [D].
- *Section*: a stretch where α falls near 0. *A-frame*: the break line recedes on both sides of a peak. *Closeout*: α near 0 everywhere.

### 1.6 Whitewater
- Speed: measured about 1.3·√(gh), range 1.06–1.32 [S] [Catalán & Haller 2008](https://research.engr.oregonstate.edu/haller/inc/Publications/Catalan_Haller_CEng_2008.pdf). √(g(h+H)) gives 1.33 at r = 0.78 and 1.19 at r = 0.42 [D], so one formula serves before and after breaking. The bore formula √(gh(1+r)(1+r/2)) gives 1.57 at r = 0.78, too fast [D].
- Decay: energy flux relaxes toward a stable height 0.4h with K = 0.15 [S] ([ICCE paper](https://icce-ojs-tamu.tdl.org/icce/article/download/5224/4902/21787) using Dally et al. 1985; Dally not opened).
- *Reform*: on an even slope, r settles at √(0.16K/(K − 2.5s)), which is 0.49 for s = 0.02, and never reaches 0.4 [D]. **Reforms need a trough behind the bar.**
- Roller front: 25° just after breaking, 18° within 8 m, then 16–22° [S] [Martins et al. 2018](https://purehost.bath.ac.uk/ws/files/170060912/Martins_et_al_JGR2018.pdf).

### 1.7 Sets and tide
Sets come from interfering swell components; the scripted sets in `WaveScheduler` are a fair model. Spacing within a set should equal T. Tide should change *depth*, which moves the break line and, on a barred bed, changes the breaker type. Today it only shifts the line by ±7 m.

## 2. Shape

| Family | Closed form | Overturns | Use |
|---|---|---|---|
| Stokes | yes | no | deep water only |
| Cnoidal / solitary | sech² | no | **the base profile** |
| Abreu skewed wave ([S*], paywalled) | yes, in time | no | background swell |
| Longuet-Higgins cubic, New's √3 ellipse ([S] [Perlin et al. 2013](https://web.njit.edu/~wychoi/pub/PCT_ARFM_13.pdf)) | yes | inner face only | drawing the tube |
| Keyframed section (Horizon) | table | yes | drawing |

**Solitary profile**: η = H·sech²(κζ), κ = √(3H/(4h³)). Maximum slope 0.770·Hκ [D].

**Useful ratios**
- Slope with no tuning: 16° at r = 0.58, 24° at r = 0.77 [D]. This already lands on the 22° measured for spilling, so sech² is a sound base.
- Trough depression: a zero-mean wave train sits about 2H/(κcT) lower, 0.07H for H = 1, T = 10 s [D]. The present 0.06 is right.
- Jet tip speed: 1.68c for a plunger, and above 1.5c marks a plunger [S*] Chang & Liu 1998.
- **Lip throw**: with c = 1.51·√(gH) at breaking and fall time √(2H/g), reach = 2.14·(j − 1)·H, where j is jet speed/c [D]. So j = 1.1, 1.35, 1.6 gives 0.21H, 0.75H, 1.28H. The present code uses 0.47–0.85H.
- Tube length/width: Y = 0.065X + 0.821 for a bed gradient of 1:X [S] Scarfe, but later field data show almost no predictor (R² ≤ 0.28) [S] [Robertson et al. 2014](https://pdfs.semanticscholar.org/5b55/f488369a29862dd720e5b2079159ecb940cb.pdf). Use √3 to 2.5.

## 3. Velocity field

### 3.1 Checking u = c·η/(h+η)
For η(z − ct) over a flat bed, mass conservation integrates to **ū = cη/(h+η)**. It is exact for a steady wave of any shape, but it is a *depth average*. A board feels the surface.

### 3.2 Surface value
In the frame moving with the wave, the surface is a streamline at constant pressure. Bernoulli gives the exact speed along it:

**q = √(c² − 2gη)**

The water runs *seaward and up the face* at q relative to the wave. With surface slope η′ = ∂η/∂z and ℓ = √(1 + η′²), in the ground frame:

**u = c − q/ℓ,  w = −q·η′/ℓ**

It meets the kinematic condition w = (u − c)η′ identically. On the front η′ < 0, so w > 0: water rises up the face.

H = 1, h = 1.3, c = 4.75 m/s, plain solitary [D]:

| Height on face | ū (mean) | u surface | w surface | q |
|---|---|---|---|---|
| crest | 2.07 | 3.03 | 0 | 1.72 |
| 0.75H | 1.74 | 2.18 | 1.12 | 2.80 |
| 0.5H | 1.32 | 1.45 | 1.36 | 3.57 |
| 0.25H | 0.77 | 0.68 | 1.03 | 4.20 |
| 0.05H | 0.18 | 0.11 | 0.26 | 4.65 |

The mean is 32% too low at the crest. The Boussinesq correction u_s = ū − (d²/3)ū″, d = h + η, gives 3.47 there, 15% above Bernoulli. **Use Bernoulli**: simpler, and it depends only on local η and slope.

**Limits**
- It assumes a steady wave. While pitching, the crest accelerates past c. Blend u toward c at the crest: 0.85c at onset, c when the lip leaves.
- In a trough depression η < 0, so q > c and the water moves seaward, as it should.
- Behind a bore, energy is lost. Use ū there and c in the roller.
- Under the surface, at height Y above the bed: u(Y) = ū + (u_s − ū)(3(Y/d)² − 1)/2 and w(Y) = w_s·Y/d. The first averages to ū [D].

### 3.3 Lip
Free fall from the crest with horizontal speed j·c and zero vertical speed. Nothing else is needed.

## 4. Games and papers

| Work | What it computes | Cost | Overturns | For us |
|---|---|---|---|---|
| [Horizon Forbidden West](https://advances.realtimerendering.com/s2022/SIGGRAPH2022-Advances-Water-Malan.pdf) [S] | One animated cross-section in a texture; the animation phase varies along the crest | GPU, baked | yes, baked | **The key idea: one section, phase per column** |
| [Mihalef 2004](https://www.math.fsu.edu/~sussman/BreakingWavesElectronic.pdf) [S] | Library of 2D Navier–Stokes slices at different "slice-times", then 3D | 3–4 min per 2D slice, 3D offline | yes | Same idea |
| [Thürey 2007](https://matthias-research.github.io/pages/publications/breakingWaves.pdf) [S] | Shallow-water grid plus particle sheets for the lip | 40–75 fps at 150×80 to 200×100, 2007 PC | only the added sheet | Grid too coarse for a rideable face |
| [Celeris](https://arxiv.org/pdf/1611.05984) [S], [WebGPU version](https://github.com/plynett/plynett.github.io) [S, README] | Boussinesq / shallow water | needs a GPU | no | Good offline check; GPU results are not reproducible |
| [Water Wave Packets](https://pub.ista.ac.at/group_wojtan/projects/2017_Jeschke_WaterWavePackets/wavepackets_author.pdf) [S] | Packets carrying linear wave trains | linear in packet count, above 20 fps in their scenes | no | Ripples, visuals |
| [Wave Particles 2007](https://cemyuksel.com/research/waveparticles/waveparticles.pdf) [S] | Particles summed to a height field | 170 fps small scene, 41 fps boat and boxes | no | Wakes, visuals |
| [Sea of Thieves](https://history.siggraph.org/wp-content/uploads/2022/09/2018-Talks-Ang_The-Technical-Art-of-Sea-of-Thieves.pdf) [S] | FFT ocean (Tessendorf) | GPU | no | Open sea only |
| Crest Ocean [S*] | FFT plus optional shallow water | GPU | none documented | Same |
| Uncharted 4 [S*] | A river-rapids talk; nothing found on breakers | – | – | – |
| Surf Sandbox [S*] | Player edits bottom contours, height, period | unknown | unknown | Shows that depth-driven waves are fun |
| Barton Lynch Pro Surfing [S*] | Wave "moves along a plane and … morphs" | unknown | apparently a morph | Parametric, like (a) |
| True Surf, Virtual Surfing, YouRiding, Kelly Slater's Pro Surfer | **No technical description found** | – | – | – |

No height-field method makes a lip. The one production game whose barrel is documented (Horizon) uses a prepared cross-section.

## 5. Recommendation

| | (a) Columns + parametric profile | (b) 2D shallow water / Boussinesq | (c) Hybrid |
|---|---|---|---|
| Lip and barrel | yes | no | yes |
| CPU | 20 µs per wave per step, measured on this machine in Node, 91 columns | 180×160 m at 0.25 m is 460,000 cells at about 80 steps/s, or 37 M cell updates/s [D] | (b) plus (a) |
| Deterministic | easy | on CPU only | on CPU only |
| Same at all quality levels | yes, own grid | only if the grid never scales | same |
| Designer control of peel | direct | indirect, through the bed | conflicts between the two |
| Emergent shoaling, reform, refraction | yes, simplified | yes | yes |

**Choose (a).** The board needs an exact surface, slope and velocity at a few points, and (a) gives them in closed form for about 1 µs per query. (b) needs fine cells to resolve a 2–3 m face, still cannot overturn, and costs far too much on a weak phone. Wakes, ripples and foam can use grids, but as **visuals only, never read by the scored simulation**.

What (a) loses: backwash, wave–wave interaction beyond addition, and rip currents. Script those if wanted.

---

## Implementation spec

The equations below were run as a prototype; the numbers in §S6 come from it.

### S1. Determinism rules
1. Step the simulation at a **fixed 1/60 s** with an accumulator, and render by interpolation. Today `game.update(dt)` is variable and the scheduler draws random numbers per frame, so section rolls depend on frame rate.
2. Give each wave its own generator, seeded from `(sessionSeed, waveIndex)`. Draw *everything* at spawn: height, peak, sections, hollowness.
3. Inside the simulation use only `+ − * /` and `Math.sqrt`. `Math.sin/exp/pow/tanh` may differ between browsers. Precompute anything else as constants in the roster.
4. The column grid is fixed (2 m) and independent of `quality.ts`.

### S2. Constants

| Name | Value | Tag |
|---|---|---|
| g | 9.81 | – |
| DX, columns | 2 m, 91 (x from −90 to 90) | [G] |
| GAMMA | 0.78 (wind ±0.05 [G]) | [S] |
| K_DECAY, GAMMA_STABLE | 0.15, 0.4 | [S] |
| REFORM_R | 0.42 | [G], just above 0.4 |
| SMOOTH_Z, SMOOTH_H | 1.0, 0.5 m²/s | [G], stands in for diffraction |
| JET | 1.1 + 0.5·q | [G], capped by the 1.68 of [S*] |

### S3. Per-spot data (replaces `waveSpeed` and `peelSpeed`)

`profile`: depth points (z, h), linearly interpolated into a 0.25 m table. `tanPeel`: tan α.
Hollowness **q = clamp((ξ − 0.2)/0.9, 0, 1)** ± 0.2 for wind [G].

| Spot | H (m) | T (s) | profile (z: h) | tanPeel |
|---|---|---|---|---|
| Castelldefels | 0.55–0.8 | 6 | −80: 2.0, −30: 1.2, −8: 0.62, 8: 0.75, 52: 0.12 | 1.5 |
| San Clemente | 0.9–1.3 | 9 | −80: 3.2, −34: 1.95, −8: 1.05, 10: 1.05, 52: 0.15 | 1.5 |
| Praia do Rosa | 1.2–2.0 | 11 | −80: 4.2, −32: 2.9, −10: 1.5, 8: 1.6, 52: 0.15 | 1.4 |
| Chicama | 1.8–2.6 | 16 | −80: 5.5, −40: 3.7, −5: 2.2, 52: 0.3 | 1.7 |
| Nazaré | 5–8 | 16 | −80: 18, −35: 11, −8: 6, 52: 0.4 | 1.6 |

All profiles are [G], made to break near z = −16 to −24. Real references: Castelldefels has a mean slope of [0.012 out to 10 m depth](https://upcommons.upc.edu/server/api/core/bitstreams/06d332a2-a7ec-48bc-a6f1-f29f2c832561/content) [S], far gentler than the game's 120 m of water allows, and typical Tp 4.4 s [S*]. Chicama has 14–20 s [S*]. Nazaré's takeoff is in 15–20 m [S*].

`floorY` and its GLSL copy should read the same profile.

### S4. State and update

```ts
interface WaveState {             // one per wave, arrays of N columns
  zb: Float64Array;               // crest base line, m
  H: Float64Array;                // m
  broken: Uint8Array;
  usesPeel: Uint8Array;           // 1 until the first reform
  age: Float64Array;              // s since breaking
  Hb: Float64Array;               // H at breaking
  foam: Float64Array;             // 0..1
  off: Float64Array;              // peel offset, m, fixed at spawn
  q: number;                      // hollowness
}

// At spawn. The peel line: how much later each column breaks.
// off(x) = integral of tanAlpha from peakX. A-frame: both sides.
// Right/left only: tanAlpha about 0.15 on the closed side.
// Section: a 9-22 m stretch with tanAlpha = 0.15.  Closeout: 0.12 everywhere.

function step(w, dt) {
  for (i of columns) {
    const hs = depth(zb[i]) + tide;                    // sets the speed
    const zx = (zb[i+1] - zb[i-1]) / (2*DX);
    const c  = sqrt(g * (hs + H[i]));
    const dz = c * sqrt(1 + zx*zx) * dt;               // refraction

    const zq = broken[i] || !usesPeel[i] ? zb[i] : zb[i] - off[i];
    const h0 = depth(zq) + tide, h1 = depth(zq + dz) + tide;
    const r  = H[i] / h0;

    const p = broken[i] ? 0.25 : 0.25 + 0.75*smoothstep(0.35, 0.8, r);
    let dH = p * H[i] * (h0 - h1) / h0;                // shoaling
    if (broken[i])                                     // decay
      dH -= K_DECAY * (H[i]**2 - (GAMMA_STABLE*h0)**2) / (2*h0*H[i]) * dz;

    Hn[i] = max(0.02, H[i] + dH + SMOOTH_H*dt*lap(H, i));
    if (broken[i]) Hn[i] = min(Hn[i], GAMMA*h0);       // depth limit, steep beds
    zn[i] = zb[i] + dz + SMOOTH_Z*dt*lap(zb, i);       // lap includes 1/DX^2

    const tau = 1.414 * sqrt(Hb[i] / g);               // lip fall time
    if (broken[i]) {
      age[i] += dt;  foam[i] = min(1, foam[i] + dt/tau);
      if (age[i] > 1.5 && H[i] < REFORM_R*h0) { broken[i] = 0; usesPeel[i] = 0; }
    } else {
      foam[i] = max(0, foam[i] - dt/4);
      if (r >= GAMMA) { broken[i] = 1; age[i] = 0; Hb[i] = H[i]; }
    }
  }
  swap(H, Hn); swap(zb, zn);
}
```

At the ends, reuse the edge column for its missing neighbour. The offshore start height is about 0.8 × the wanted breaking height [D].

### S5. Profile, surface and velocity

```ts
// sech^2 without transcendental functions; max error 4e-5
function S2(x) { const a = x*x; if (a > 144) return 0;
  const ch = 1 + a*(1/2 + a*(1/24 + a*(1/720 + a/40320))); return 1/(ch*ch); }

function shape(H, h, sigma, q, broken, a, foam) {
  // sigma = broken ? 1 : smoothstep(0.6*GAMMA, GAMMA, r);  a = age/tau
  const k = sqrt(3*H / (4*h*h*h));
  let F = 1 + 0.15*q*sigma;         // front steepening
  let B = 1 - 0.3*sigma;            // back flattening
  let del = 0.25*q*sigma;           // forward shear, 1 = vertical face
  let J = 0.57*sigma**3;            // crest velocity blend: 0.85c at onset
  if (broken) {
    const up = smoothstep(0, 1, a), dn = smoothstep(1.2, 3.5, a);
    del = (del + (0.35 + 0.6*q - del)*up) * (1 - dn);
    F  += 0.15*up*(1 - dn);
    B  += (0.45 - B)*dn;
    J  += (1 - J)*smoothstep(0, 0.3, a)*(1 - dn);
  }
  const kf = k*F;
  return { H, h, c: sqrt(g*(h+H)), kf, kb: k*B, D: 0.7*del/kf, J, foam,
           dip: (0.05 + 0.07*q)*(1 - 0.7*foam) };
}

// Parametric curve, zeta > 0 is the front. S = S2((zeta>0 ? kf : kb)*zeta)
//   z = zb + zeta + D*S^3
//   y = H*(S - dip*S2(1.2*(kf*zeta - 2.2)))
// The mesh walks zeta directly. The crest is at zb + D.

function surfaceAt(s, z, out) {              // z measured from zb
  // Solve zeta + D*S^3 = z: 14 bisections on [z-D, z]. Single root while del < 1.
  const slope = dy_dzeta / max(0.05, 1 + 3*s.D*S*S*dS_dzeta);
  const v = sqrt(max(0.02*c*c, c*c - 2*g*y)), l = sqrt(1 + slope*slope);
  let u = c - v/l, w = -v*slope/l;           // Bernoulli
  const j = s.J * S**4;  u += (c - u)*j;  w *= 1 - j;
  if (s.foam > 0) {
    if (zeta > 0) u += (c - u)*s.foam*S;     // roller
    else { const um = c*y/(h + y); u += (um + (c - um)*S**4 - u)*s.foam; }
    w *= 1 - 0.7*s.foam;
  }
}
```

- **Why 0.7/kf**: the sheared face first turns vertical at S = 6/7, when D = 0.700/kf [D]. `del` stays ≤ 0.95, so the height under any board point is unique. The overhang exists only in the lip.
- **Lip** (0 < a < 1, q > 0.2): leaves the crest at horizontal speed JET·c. In the wave frame, x = (JET − 1)·c·t and y = H − g·t²/2. Draw it as now with `lipSection`; the simulation tests the board against this parabola.
- **Barrel duration**: τ is only 0.45 s for H = 1. If the barrel is too short to play, stretch τ by up to 2 and call it a gameplay liberty [G].
- **Between columns**: interpolate H, kf, kb, D, J and foam linearly in x.
- **Tilted crest**: divide z by m = √(1 + zx²) before the query, then turn the horizontal velocity to (−zx, 1)/m.
- **Several waves**: add y and velocity. Then add current, second swell and chop.

### S6. Numeric checks

**H = 1 m, h = 1.3 m: c = 4.75 m/s, κ = 0.584 /m.** Face measured from the crest down to 0.05H.

| State | Max slope | Mean slope | Horizontal | Face length | u crest | u, w at half height | u trough |
|---|---|---|---|---|---|---|---|
| Onset, q = 0 | 25° | 17° | 3.19 | 3.35 | 4.01 | 1.59, 1.35 | −0.04 |
| Onset, q = 0.5 | 29° | 20° | 2.65 | 2.84 | 4.01 | 1.67, 1.51 | −0.10 |
| Onset, q = 1 | 34° | 23° | 2.24 | 2.46 | 4.01 | 1.77, 1.69 | −0.16 |
| Pitching, q = 0 | 36° | 21° | 2.41 | 2.63 | 4.75 | 1.85, 1.64 | −0.04 |
| Pitching, q = 0.5 | 54° | 28° | 1.82 | 2.12 | 4.75 | 2.04, 1.94 | −0.10 |
| Pitching, q = 1 | 84° | 35° | 1.34 | 1.77 | 4.75 | 2.32, 2.26 | −0.16 |

Bore with H = 0.6, h = 1.05: c = 4.02, front 17°, inside the measured 16–22°.

Bore on a flat 1.3 m bed from H = 1: 0.92, 0.82, 0.71, 0.59 m after 2, 5, 10, 20 m.

**Whole-wave runs** (mid height of each spot, A-frame):

| Spot | ξ | q | Breaks at H / h | c | V along crest | present peelSpeed |
|---|---|---|---|---|---|---|
| Castelldefels | 0.24 | 0.04 | 0.76 / 0.97 | 3.6 | 2.4 | 2.4 |
| San Clemente | 0.37 | 0.19 | 1.19 / 1.53 | 5.2 | 3.0 | 3.0 |
| Praia do Rosa | 0.69 | 0.55 | 1.70 / 2.18 | 6.2 | 3.8 | 3.8 |
| Chicama | 0.58 | 0.42 | 2.32 / 2.97 | 7.2 | 3.7 | 3.4 |
| Nazaré | 1.45 | 1.00 | 7.0 / 9.0 | 12.5 | 6.7 | 5.5 |

- Castelldefels reforms in the trough and breaks again. The San Clemente peak column stays broken to the shore.
- 30, 60, 120 and 240 steps/s agree within 0.04 s in the breaking time and 0.05 m in position.
- The depth-limit line in `step` was added after these runs. A rerun with it changed the along-crest speeds by at most 3% (Nazaré 6.5, Chicama 3.6). It is needed where 2.5s exceeds K, as at Nazaré.

### S7. Present values against physics

Speed at breaking is c = 4.73·√H, in depth H/0.78 [D].

| Spot | waveSpeed now | Physics | Break depth |
|---|---|---|---|
| Castelldefels | 4.5 | 3.5–4.2 | 0.7–1.0 |
| San Clemente | 5.5 | 4.5–5.4 | 1.2–1.7 |
| Praia do Rosa | 6 | 5.2–6.7 | 1.5–2.6 |
| Chicama | 6 | 6.3–7.6 | 2.3–3.3 |
| Nazaré | 9 | 10.6–13.4 | 6.4–10.3 |

- The present 2 m floor suits only the three smaller spots, and not Rosa's largest waves. Chicama and Nazaré would break before reaching z = −80.
- Speed must fall as the wave comes in: San Clemente goes from 6.3 m/s at the spawn line to 5.2 at breaking and about 4 as whitewater.
- `faceLength` (1.6 + 2.2H = 3.8 m at H = 1) is 1.1 to 2 times the physical face. If a 3 m board feels cramped, divide kf by up to 1.3 [G]. This lowers the slope, so do it knowingly.

### S8. What changes in `src/wave.ts`

| Function | Action |
|---|---|
| `crestZ`, `crestZAt` | Replace: interpolate `zb + D` |
| `localHeight`, `peakBoost`, `reformAmount` | Replace: `H` from state |
| `steepness`, `brokenAmount`, `brokenAge`, `brokenHalfWidth`, `breakLead`, `pocketOffset`, break fronts | Replace: `sigma`, `broken`, `age`, `foam`; the pocket is where `age` is near 0 |
| `faceLength` | Replace: 2.2/kf − D |
| `waveColumn` | Keep the name, fill from `shape()` |
| `waveSection`, `waveHeightAt`, `waveDisplaceAt`, `seaPointAt`, `seaHeightAt` | Rewrite on the S5 curve; mesh and physics must share it |
| `lipSection` | Keep the drawing, take the reach from the ballistic lip |
| `chopAt`, `secondSwellAt`, `foamEdgeWobble` | Keep; if the board reads them, remove trigonometric calls or accept the risk in S1 |
| `WaveScheduler` | Keep the set logic; spacing = T, all random draws at spawn |
| New | `surfaceAt` with velocity; there is none today |

`game.ts`, `sea.ts`, `spray.ts` and `wake.ts` read `w.speed`, `crestZ` or `fronts` and need the new accessors.

### S9. Uncertain
1. **Ride length.** The beach is 68 m from break to shore. Faster waves shorten rides: at 12 m/s Nazaré has about 6 s. Chicama's long rides come from a crest running along a point, which this layout cannot show. Fix by moving its break line seaward or scrolling the world.
2. The growth exponent ramp, q mapping, front factors and foam timings are fitted by eye to a few measured angles.
3. Bernoulli is exact only for steady waves. During the 0.5 s of pitching the velocity is a blend, not a solution.
4. The focusing of energy by a curved crest is not in the height equation; only the crest bends. Add dH = ½·H·c·z_xx·dt if peaks need it, with a cap.
5. Phone cost is not measured. Desktop Node: 20 µs per wave-step, 1.1 µs per surface query.
6. **Chicama is a left for the surfer.** The code's `rightOnly` peels toward +x, which is the surfer's left when riding in, so the geometry is right but the name is the beach viewer's.
