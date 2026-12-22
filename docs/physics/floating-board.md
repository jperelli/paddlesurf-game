# The board at low speed

How a SUP with a standing rider floats, tilts, is paddled and is moved by waves before it planes (0 to about 3.5 m/s), and a model for the game.

**Marks.** **[S]** sourced, page opened. **[S*]** seen only in a search snippet or cited by another page. **[D]** derived here. **[G]** guess for tuning. Water: ρ = 1025 kg/m³, g = 9.81 m/s².

**Axes.** x along the beach, z toward the beach, y up. Heading ψ = 0 faces +z. Forward f = (sin ψ, cos ψ), lateral e = (cos ψ, −sin ψ), so at ψ = 0 the "+x rail" points to +x. Pitch θ is positive nose up, roll φ positive with the +x rail down.

## 1. Hydrostatics

### Real boards

| Board | Size | Volume | Mass | Source |
|---|---|---|---|---|
| Naish Hokua (surf) | 9'0 × 30.5" × 4.5" | 125 L | 8.7 kg | [S] [1] |
| Naish Nalu (longboard) | 9'0 × 27" | 106 L | 7.8 kg | [S] [2] |
| Red Paddle 10'6 (inflatable) | 10'6 × 32" × 4.7" | 245 L | about 9 kg | [S*] |
| Starboard Touring | 12'6 × 31" | 284 L | 14–15 kg | [S*] |

Starboard advises a volume of at least 2 times body weight for beginners and 1.3–1.5 times for skilled riders [S] [3].

### Draft, stiffness and stability

Draft T₀ = m/(ρ·A_wp). Heave stiffness K_h = ρ·g·A_wp. Metacentric height GM = KB + I/V − KG [S] [4]. The rider's centre of mass is taken 1.0 m above the deck [G].

| All values [D] | All-round 10'6 | Touring 12'6 | Surf 9' |
|---|---|---|---|
| Waterplane A_wp, m² | 2.15 | 2.22 | 1.69 |
| Draft with 80 kg, cm | 5.1 | 4.7 | 6.8 |
| K_h, kN/m | 21.6 | 22.3 | 17.0 |
| Roll stiffness, N·m/rad | 927 | 776 | 646 |
| Pitch stiffness, N·m/rad | 14,540 | 20,050 | 8,060 |
| Transverse GM, m | +0.09 | −0.08 | −0.22 |
| Heave / pitch / roll period, s | 1.07 / 0.95 / 0.72 | 1.03 / 0.90 / 0.70 | 1.08 / 0.90 / 0.72 |

- All-round draft is 4.2 cm at 60 kg and 5.8 cm at 95 kg. GM is +0.41 m and −0.07 m.
- **In roll, a rigid standing person is barely stable or unstable.** The rider keeps the board up by moving their pressure point.
- Longitudinal GM is about 16 m. Moving the weight 0.15 m trims the board by only 0.5°; one step back of 0.7 m gives 2.2°.
- The periods are for a rider who does not react.

### Added mass and damping

A flat plate moving broadside carries ½·π·ρ·b² per metre on its wet side (b = half width), and half that with the edges cut by the surface effect [D, strip theory]. I use 0.75 × ½πρb²: **434 kg in heave, five times the mass of the rider and board.** This is why a board does not bob like a cork. Kerner notes added mass can reach a quarter to a third of a ship's mass and leaves it out [S] [5]; for a board that is not acceptable.

Damping ratios: heave 0.40, pitch 0.50, roll 0.30 [G]. I found no measurements for a SUP.

## 2. The person

- **Pendulum.** With leg length h = 1.0 m, ω₀ = √(g/h) = 3.1 /s: an uncorrected lean grows 2.7 times in 0.32 s [D].
- **Recoverable or not.** Use the extrapolated centre of mass ξ = c + ċ/ω₀. Balance holds only while ξ stays inside the reach of the pressure point [S, Hof 2005] [6].
- **Reach.** Sideways, the pressure point cannot pass the board's maximum righting arm, about b/√3 = 0.23 m. I use 0.21 m, a lean of about 12° [D]. Fore and aft it is the feet: 0.17 m, or 0.27 m crouched [G].
- **Delay.** Ankle stiffness alone supplies 91 ± 23% of what is needed to stand. Reflexes start near 100 ms and peak near 200 ms [S] [7]. Modelled as a 0.13 s lag, which must satisfy ω₀·τ < 1.
- **Skill.** Elite paddlers sway more slowly than novices [S] [8].
- **Fatigue** lengthens the lag by 60% and cuts the reach by 25% [G]. **Speed** widens the sideways reach by 25% when planing [G]. **Crouching** lowers h by 30% [G].

**What disturbs the rider?** Two things that largely cancel on a long wave: the deck accelerates from under the feet, and the tilting deck pushes the ankles the same way. A person on a long swell therefore stays square to the surface almost without effort. Short chop and sudden changes do disturb them.

## 3. Drag from 0 to 3.5 m/s

**Friction.** C_F = 0.075/(log₁₀Re − 2)² [S] [9]. At 1.75 m/s on the 10'6, Re ≈ 5·10⁶ and C_F ≈ 0.0034: about 4 N. Form, fin and roughness bring it to 6.5·u² N [D/G].

**Waves.** Hull speed is √(gL/2π) = 2.24 m/s for 3.2 m. Wave drag rises from Froude number 0.35 and peaks near 0.50 [S] [10], which is 2.8 m/s here.

| Speed, m/s | 1 | 1.5 | 1.75 | 2 | 2.5 | 3 | 3.5 | 4 | 5 |
|---|---|---|---|---|---|---|---|---|---|
| All-round, N | 7 | 15 | 24 | 42 | 84 | 109 | 130 | 139 | 129 |
| Touring, N | 6 | 13 | 17 | 28 | 59 | 87 | 109 | 129 | 140 |
| Surf, N | 7 | 17 | 36 | 63 | 110 | 131 | 145 | 138 | 122 |

**I found no towing-tank data for a SUP.** The curves [D/G] are bracketed by:

- Below: a 17 ft kayak at 3, 4 and 5 knots needs 6.9, 12.7 and 27 N [S] [11].
- Above: a prone surfer on a short board, 42 ± 7 N at 1.1 m/s in a flume [S] [12].

**Real speeds.** Recreational paddlers on an ergometer reach 1.93 m/s at a steady effort and 1.99 m/s flat out; elites reach 2.18 and 2.35. Elites on the water reach 3.09 ± 0.32 m/s, and average 2.32 m/s over 30 minutes [S] [8]. Those are race boards.

**Sideways and yaw.** Hull: cross-flow drag, C_d = 1.2 on the immersed side [G]. Fin: lift slope 4 per radian, stall near 15° [G]. The fin sits behind the centre, so the board turns to follow its motion. This gives directional stability without a separate rule.

## 4. Paddling

| Quantity | Value | Mark |
|---|---|---|
| Stroke rate, elite / recreational / sedentary | 70 / 56 / 42 per min | [S] [8] |
| Stroke length | 2.2–2.4 m | [S] [8] |
| Dragon boat force, peak / mean | 157–323 / 74–159 N | [S] [13] |
| Dragon boat, share of cycle in the water | 51–55% | [S] [13] |
| Blade C_d | 1.5–1.9 | [S] [14] |

**I found no published force curve for SUP on the water**, and the stroke study I opened reports joint angles only [15]. The dragon boat, also a single-blade forward stroke, is the nearest measured case.

- **Force**: a half sine during half the cycle. Cruise peaks at 76 N every 1.25 s, chosen so its mean of 24 N equals drag at 1.75 m/s [D]. Sprint peaks at 250 N every 0.86 s [G].
- **Blade limit**: F ≤ 54·(v_blade − u)², from ½ρ·C_d·A with A ≈ 0.07 m² [D].
- **Power** = F·(u + √(F/54)): 68 W cruising, 326 W sprinting [D].
- **Yaw**: a stroke on the +x side turns the board toward −x, with moment F × 0.455 m. A wide sweep uses 0.85 m and gives 45% less thrust [G].
- **Backwards**: 60 N peak, 1.3 s [G].
- **Braking**: a held blade gives 0.6·54·u², at most 150 N. That is 99 N at 1.75 m/s, and it turns the board [G].
- **Fatigue**: critical power 90 W and a reserve of 9,000 J [G].

## 5. On the slope of a wave

### Where the push comes from

"The board slides downhill with force m·g·slope" is right but incomplete, because **the water accelerates down the same slope**. In a small wave, a water particle at the surface has dV_w/dt = −g·∂η/∂x: exactly the board's acceleration. An idle board therefore moves *with* the water and gains nothing. In the check below, a board with no drag at all on a 0.6 × 40 m swell followed the water to within 0.06 m/s.

The floating-body equation in the literature is [S] [16]:

    m(1 + C_m)·dV/dt = −m·g·∂η/∂x + ρ·C_d·W·|V_w − V|·(V_w − V)

It holds for waves longer than about two body lengths.

**A board gains speed over the water by staying on the face longer than the water does.** Each particle feels the slope for a moment, then the wave leaves it behind. A board already moving near wave speed c keeps the slope under it and keeps collecting the push. Hence:

- **A wave is caught when m·g·slope + paddle force > D(c − V_w).** The all-round's drag peak is 139 N and its weight 893 N, so a slope of 0.16 (9°) carries it over with no paddling, *once it is up to speed*.
- Paddling shortens the speed gap and lengthens the time on the face.
- Water rising up the face moves forward too, so V_w lowers the drag. In whitewater V_w is nearly c, and drag alone carries the board.

### Do not count the slope twice

Buoyancy acts perpendicular to the water surface. For each column of displaced water:

    F_y = ρ·g·V,   F_x = −F_y·∂η/∂x,   F_z = −F_y·∂η/∂z

This *is* the slope force. It also becomes smaller by itself when the board is falling. **Add no separate m·g·slope.**

### A board is not a point

Averaged along the length L, with a = πL/λ, the push is multiplied by sin(a)/a and the tilt by 3(sin a − a·cos a)/a³ [D]:

| Wavelength, for L = 3.2 m | 10 m | 4 m | 3.2 m |
|---|---|---|---|
| Push | 0.84 | 0.23 | 0 |
| Tilt | 0.90 | 0.50 | 0.30 |

Five stations along the board produce this without extra code.

- **Tail lifts** when the rear stations leave the water. Buoyancy ahead of the rider then has nothing behind it to balance, and the nose rises until the surface fits again.
- **Nose submerges** when the deck at the nose station goes under. Its margin is thickness + rocker − draft = 7.9 cm at 1.28 m, or 3.5° relative to the local surface. Weight shift alone cannot do this (0.5°); the sharp bend at the foot of a steep wave can.

## 6. How games do it

| Method | Assessment |
|---|---|
| Kerner: clip the hull mesh, force per triangle | Under 1 ms per boat. Damping is essential, impact forces must be capped, stiff springs suffer at a fixed step [S] [5] |
| Crest: align to the wave normal, or use probes | Filters waves shorter than the object's width [S] [17] |
| Gerstner sample points | Horizontal displacement means searching for the height at a given x, z. The interface here already returns heights |
| **5 stations × 2 columns** (chosen) | A flat board has a trivial shape, so triangles add nothing |

**Stability.** Semi-implicit Euler is stable for ω·dt < 2. The stiffest mode here has ω = 9 /s, so ω·dt = 0.15 at 60 Hz. Damping is the real danger and is solved implicitly. Use a fixed step with an accumulator [S] [18].

## Implementation spec

### State

```ts
interface FloatState {
  x; z; vx; vz; psi; r;          // horizontal position, velocity, heading, yaw rate
  y; vy; th; q; ph; p;           // heave, pitch, roll and rates
  xiF; xiE; uF; uE;              // rider: extrapolated CoM and pressure point (fore-aft, sideways)
  aF; aE;                        // slow part of the disturbance
  phase; side; W; Pav; tBrace;   // stroke, side (+1 = +x), reserve 0..1, mean power, brace timer
  H; Sf; Se; Hr; Sfr; Ser;       // surface fit under the board and its rates
  inst; fallen;                  // outputs
}
```

All degrees of freedom are simulated: heave, pitch and roll cost almost nothing and give drops, slaps and nose dives. The rider's visible lean is derived from ξ.

### Board constants

Stations s = [−0.4, −0.2, 0, 0.2, 0.4]·L. At each one, **two columns** at ±w·b/√3 (Gauss points, exact roll stiffness), each of area w·b·L/5.

| | All-round | Touring | Surf |
|---|---|---|---|
| L, b, T (m) | 3.20, 0.405, 0.080 | 3.81, 0.37, 0.110 | 2.74, 0.387, 0.074 |
| Mass, kg | 11 | 14 | 8.7 |
| Width factors w | .62 .97 1 .96 .60 | .60 .97 1 .92 .45 | .60 .97 1 .92 .50 |
| Rocker, cm | 1 0 0 .5 5 | .5 0 0 .5 3 | 2 .2 0 1 8 |
| k_v, r_w, v_h | 6.5, .055, 2.55 | 5.6, .040, 2.80 | 7.2, .075, 2.36 |
| Fin area (m²), position (m) | .028, −1.15 | .030, −1.45 | .036, −.95 |

T is an effective mean thickness [G], less than the nominal one because the rails are round.

### Forces

- **Drag**, W = m·g, ss = smoothstep:
  `D = (1−λ)·[k_v·u² + W·r_w·(ss(0.60, 1.08, u/v_h) + 0.35·ss(1.08, 1.6, u/v_h))] + λ·D_plane`. Going astern, k_v × 1.5.
- **Hand-over**: `λ = ss(v_h, 2.1·v_h, u)`, that is 2.55 → 5.36 m/s for the all-round. λ depends on speed through the water only. Below v_h this document is complete; above 2.1·v_h the planing model is. In between, **add λ × planing lift, drag and side force; never switch off buoyancy**, which fades by itself as lift raises the board. `D_plane = 0.10·W + 1.4·u²` is a placeholder.
- **Nose under**: if the nose depth exceeds T + 0.02 m by d (at most 0.25), backward force `512·2·w₄·b·d·u²`, plus half of it downward at the nose.

### Step

```ts
const DT = 1/120;                       // 1/60 also passes; accumulator, max 6 steps per frame
function step(b: FloatState, B: Board, inp: Input, sea: Sea, t: number) {
  // 1. Buoyancy, 5 surface queries
  for (i of 0..4) {
    sea(b.x + s[i]*f.x, b.z + s[i]*f.z, t, o);           // o: h, hx, hz, vx, vy, vz (reused)
    const ge = o.hx*e.x + o.hz*e.z, E = w[i]*B.b/SQRT3;
    const bot = b.y + s[i]*sin(b.th) + rocker[i];
    const d1 = o.h + E*ge - (bot - E*sin(b.ph));         // +x side
    const d2 = o.h - E*ge - (bot + E*sin(b.ph));
    const F1 = RHO*G*A[i]*clamp(d1,0,B.T), F2 = RHO*G*A[i]*clamp(d2,0,B.T), F = F1+F2;
    Fy += F;  Fx -= F*o.hx;  Fz -= F*o.hz;
    Mp += F*s[i];  Mr -= (F1-F2)*E;  depth[i] = (d1+d2)/2;
    vwE[i] = o.vx*e.x + o.vz*e.z;
    // area-weighted sums: H, Sf = sum(A s h)/sum(A s^2), Se = mean ge, wf = mean forward water speed
  }
  // 2. Surface rates by difference, clamped: |Hr|<6, |Sfr|,|Ser|<4; change per step dHr, dSf, dSe <0.5
  // 3. Heave, pitch, roll. Added mass and damping act RELATIVE to the surface. wet = clamp(Fy/W,0,1)
  vy = (vy + (DT*(Fy - W - Fnose/2 + wet*ch*Hr) + wet*mh*dHr)/(m+mh)) / (1 + DT*wet*ch/(m+mh));
  q  = (q  + (DT*(Mp - mr*G*(stance+uF) - Fnose/2*s[4] + wet*cp*Sfr) + wet*Ip*dSf)/Ip) / (1 + DT*wet*cp/Ip);
  p  = (p  + (DT*(Mr + mr*G*uE - wet*cr*Ser) - wet*Ir*dSe)/Ir) / (1 + DT*wet*cr/Ir);
  y += DT*vy;  th += DT*q;  ph += DT*p;
  // 4. Paddle: thrust Fp, yaw moment -side*arm*Fp, power P
  // 5. Surge, relative to the water, drag implicit. ms = 1.05*m
  const u = vf - wf, Dt = D(u)*sign(u) + Fnose*sign(u);
  vf = wf + (u + DT*(dot(Fxz,f) + Fp)/ms) / (1 + DT*(abs(u) > 1e-4 ? Dt/u : 0)/ms);
  // 6. Sway and yaw: every force is written -k*v, so k also goes in the denominator
  Y = 0; N = -10*r; kY = 0; kN = 10;
  for (i of 0..4) { const n = clamp(depth[i],0,T), v = ve + r*s[i] - vwE[i];
    const k = 512*1.2*n*L/5*abs(v) + 0.25*PI*RHO*n*n*L/5*abs(u);
    Y -= k*v; N -= k*v*s[i]; kY += k; kN += k*s[i]*s[i]; }
  // fin the same way: k = 512*finArea*V*V*CL/|v|, CL = min(4|v|/V, 1.05), faded out as the tail leaves the water
  ve += DT*(Y + dot(Fxz,e))/(m + 10 + DT*kY);
  r  += DT*(N + Mpaddle)/(Iy + DT*kN);
  // 7. v = vf*f + ve*e;  x, z, psi += DT*(vx, vz, r);  balance(...)
}

function balance(aF, aE) {              // deck acceleration, less 70% of the rider's own thrust
  const w0 = sqrt(G/h), fat = 1 - W, tau = 0.13*(1 + 0.6*fat);
  const dF = -aF - KA*G*Sf, dE = -aE - KA*G*Se;          // KA = 0.5. Surface slope, NOT board tilt
  slowF += (dF - slowF)*DT/0.35;  const n = dF - slowF;  // the rider adapts to steady push
  xiF += DT*(w0*(xiF - uF) + n/w0);
  uF  += DT/tau*(clamp(1.6*xiF, -limF, limF) - uF);
  // the same sideways, with limE
  raw  = max(abs(xiF)/limF, abs(xiE)/limE);
  inst += (min(1, raw) - inst)*DT/(raw > inst ? 0.05 : 0.6);
  // raw > 1 starts a brace: limE + 0.11 m for 0.4 s, then 2 s before another
  // fall if raw > 1.6, or if raw > 1 when the brace has run out
}
```

- limE = 0.9·b/√3·(1 − 0.25·fat)·(1 + 0.25λ). limF = (0.17 + 0.10·crouch)·(1 − 0.25·fat).
- mh = Σ 0.75·½πρ(w·b)²·L/5, the nose strip at half. Ip is the same sum with s² (plus m_b·L²/12), Ir = Σ (πρ/16)(w·b)⁴·L/5 (plus m_b·b²/3). Iy = 0.04·m_r + m_b·L²/12 + 8. Each damper = 2ζ√(K·inertia).
- Fatigue: Pav follows P over 3 s. Above 90 W, W falls by (Pav − 90)/9000 per second; below, it recovers by (90 − Pav)(1 − W)/9000. Sprint force is 250·(1 − 0.68·fat), period 0.86·(1 + 0.35·fat), blade speed 4.6 − fat. Cruise blade speed is 3.4 m/s.
- After a fall, stop calling `balance`.
- three.js: `rotateY(psi)`, `rotateX(-th)`, `rotateZ(-ph)`, y at the bottom of the board. Interpolate between the last two steps for drawing.

**Cost and determinism.** The model alone takes 19–21 µs per step in unoptimised JavaScript on this desktop, plus five surface queries. At 120 Hz that is about 0.25% of one core. Not measured on a phone. No step size, station count or query may depend on the graphics level. Two runs gave bit-identical results; `Math.sin` may differ between browsers, so replays are only guaranteed on the same engine.

### Checks

Script outside the repository, 80 kg, 120 Hz. 60 Hz agrees within 0.03 s on periods, 0.1 m on distances and 0.05 m/s on wave runs, with one exception noted below.

| Check | All-round | Touring | Surf |
|---|---|---|---|
| Draft, cm | 5.1 | 4.7 | 6.8 |
| Heave period, s | 1.07 | 1.03 | 1.08 |
| Cruise, m/s | 1.75 | 1.93 | 1.61 |
| Distance per stroke, m | 2.18 | 2.41 | 2.01 |
| Fresh sprint, m/s (90% after) | 2.43 (2.9 s) | 2.68 (3.6 s) | 2.14 (2.8 s) |
| Tired sprint, 120 s, m/s | 1.85 | 2.14 | 1.75 |
| Backwards, m/s | 1.07 | 1.34 | 0.94 |
| Glide from cruise to 0.3 m/s | 25 m, 40 s | 32 m, 49 s | 21 m, 35 s |
| Brake to 0.3 m/s | 3.9 m, 37° yaw | 4.5 m, 27° | 3.4 m, 39° |
| One stroke from rest | 18° | 12° | 20° |
| One stroke at 1.75 m/s | 3.4° | 2.3° | 4.1° |
| One sweep from rest | 33° | 22° | 40° |
| 180° by sweeps, s | 11.8 | 27 | 8.2 |

**Balance.** A sideways push of 3°, 6° or 9° is recovered in 0.6, 0.7 and 1.1 s. The limit is about 10°; 12° is a fall. When exhausted, 6° takes 2.9 s and 9° is a fall. The brace earns its place: without it a fresh rider already falls at 9° and an exhausted one at 6°.

**Solitary waves, all-round** (steepest slope; speed c):

| Height / depth | Slope, c | Idle | Cruising | Sprinting |
|---|---|---|---|---|
| 0.5 / 1.2 m | 0.18, 4.1 m/s | passes, instability 0.34 | caught | caught |
| 1.0 / 2.0 m | 0.24, 5.4 m/s | passes, 0.5–0.7 | passes | caught |
| 1.2 / 1.8 m | 0.36, 5.4 m/s | borderline, falls facing out to sea | caught | caught |
| 1.5 / 2.2 m | 0.38, 6.0 m/s | falls (side-on: borderline) | caught | caught |

Idle values cover three headings: to the beach, out to sea and side-on. Side-on at 1.5 m the rider survives at 120 Hz and falls at 60 Hz, because the case sits on the threshold. **Take-off therefore emerges from the forces**, with no rule needed. Speeds after the catch reach 7–8.5 m/s and depend on the placeholder planing drag.

### Constants I had to change

| Constant | First | Final | Reason |
|---|---|---|---|
| Rider tilt disturbance | board roll | **surface slope** | The rider's own correction fed back and every push ended in a fall |
| Ankle term KA | 0.9 | **0.5** | At 0.9 chop was invisible (0.02–0.07); at 0.2 an idle rider fell on a 1 m wave |
| Pitch / heave damping | 0.35 / 0.35 | 0.50 / 0.40 | By judgement: a calmer board |
| Wave drag onset | 0.55–1.05 | 0.60–1.08 | By judgement: less drag near cruise speed |
| Yaw damping; cross-flow C_d | 0; 1.0 | 10 N·m·s; 1.2 | One stroke from rest gave 25°, a sweep 52° |
| Tired sprint force loss | 0.50 | 0.68 | Tired sprint stayed too fast |
| Own thrust felt by the rider | 100% | 30% | By judgement: paddlers lean in before they pull |
| Fall rule | raw > 1.25 | brace, then fall | Gives a last chance to recover |
| Fatigue input | power at each instant | 3 s average | Reserve drained during each pull even at a sustainable cruise |

### Consequences for the current game

1. **The chop formula in `src/wave.ts` cannot feed this model as it is.** Its waves travel at 1.0–1.4 m/s, while real waves of those lengths do 2.2–3.4, and it has no water velocity. The board *surfs the chop*: an idle board drifted at 0.4–0.5 m/s, and up to 2 m/s with the chop doubled. Use ω = √(g·k) for each component and add its orbital velocity a·ω. With that, idle drift fell to 0.15–0.2 m/s, and to 0.3–0.6 with doubled chop. Instability averaged 0.14 idle (peak 0.28) and 0.3 sprinting (peak 0.6).
2. **Real speeds are lower than today's 3 and 6 m/s.** Holding 3 m/s needs a mean thrust of 109 N, 4.5 times cruise. If the game needs it, multiply paddle force and blade speed by a named gameplay factor and leave drag alone, so that gliding and wave catching stay right.
3. **The meshes in `src/looks.ts` are 9–17% shorter than their names** (2.8 m for a 10'6). Lengthen them, or the nose will appear to dig in at the wrong place.
4. For quicker tiring, reduce the reserve from 9,000 to about 3,000 J [G].

### Uncertain

Drag above 2 m/s, all damping ratios, KA, and the fall thresholds. The first two could be settled by towing a real board with a luggage scale and by timing its bobbing.

## Sources

Opened:

1. https://www.poseidonstandup.com/products/naish-hokua-sup
2. https://www.naish.com/products/2024-nalu
3. https://sup.star-board.com/paddle-board/hard-paddle-board/longboard-sup/
4. https://en.wikipedia.org/wiki/Metacentric_height
5. Kerner, https://www.gamedeveloper.com/programming/water-interaction-model-for-boats-in-video-games and https://www.gamedeveloper.com/programming/water-interaction-model-for-boats-in-video-games-part-2
6. https://braceworks.ca/wp-content/uploads/2016/05/hof-condition-for-dynamic-stability.pdf
7. https://pmc.ncbi.nlm.nih.gov/articles/PMC2290720/
8. SUP systematic review, https://opensportssciencesjournal.com/VOLUME/16/ELOCATOR/e1875399X269171/FULLTEXT/
9. ITTC, https://www.ittc.info/media/8001/75-02-02-01.pdf
10. https://en.wikipedia.org/wiki/Hull_speed
11. https://www.paddlinglight.com/articles/tutorial/how-much-faster-is-the-longer-kayak/
12. https://www.csusm.edu/surfresearch/documents/nessler-sports-eng-2017.pdf
13. https://ojs.ub.uni-konstanz.de/cpa/article/download/5296/4868
14. https://arxiv.org/pdf/2312.08035
15. https://pmc.ncbi.nlm.nih.gov/articles/PMC6827442/
16. https://arxiv.org/pdf/1403.1933
17. https://docs.crest.waveharmonic.com/Components/Physics/FloatingObject.html
18. https://gafferongames.com/post/fix_your_timestep/

Also opened: a surf take-off model, https://www.surfhydrodynamics.com/en/analyse_take_off.html, which gives a prone paddler 100 N sustained and 140 N peak.

Not opened: Grotmaack and Meylan 2006 (cited in [16]), Caplan and Gardner on blade coefficients, the full Kledzik thesis on SUP paddling (abstract only), and a surfboard CFD paper behind a 403. The Red Paddle and Starboard Touring figures come from search snippets.
