# The planing board: trim, rails, fins and turning

How a SUP with a standing rider slides on a wave, and a model for the game that runs from standstill to 20 m/s. Floating and paddling are in [floating-board.md](floating-board.md); the wave is in [wave-body.md](wave-body.md).

**Marks.** [S] sourced and opened. [P] read off a plot in the source, ±15%. [A] only an abstract or search extract seen. [D] derived here. [G] guess, for tuning.

**Axes.** x along the beach, z toward the beach, y up. Heading ψ = 0 faces the beach, direction (sin ψ, cos ψ). Positive ψ turns toward +x, which is the rider's *left* when facing the beach. Reference load: 110 kg (rider 95–98 plus board and paddle), planing width b = 0.80 m.

**Main points**

1. Only two things drive the board: the surface slope, and the board's velocity *relative to the water*. Everything else follows from the two.
2. Drag is about a quarter of the weight while planing, almost constant from 5 to 8 m/s. A slope steeper than about 14° therefore accelerates the board.
3. Water runs up the face at 0.6–1 times the wave speed. Riding across is the only way to stay on a moving slope for long, and the steady position is held by the wave's shape, not by a rule.
4. Steady trim is stable below the steepest part of the face and unstable above it. That is why pointing slightly too high sends the board over the back.

## 1. Forces

| Force | Direction | Size at 6 m/s, 110 kg |
|---|---|---|
| Weight | down | 1079 N |
| Planing lift, plus remaining buoyancy | normal to the water surface | balances weight × cos α, more in turns |
| Pressure drag (the backward lean of the lift) | against the motion | W·tan τ, 104 N with the model's trim floor [D] |
| Skin friction | against the motion | ½ρC_f·S·V², 53 N for 0.9 m² [D] |
| Spray, rocker, fins, chop | against the motion | 65 N, plus 13 N of air [G] |
| Rail and fin side force | sideways, in the surface | up to 550 N per 0.03 m² of fin at C_L = 1 [D] |

The four drags add up to 235 N; the fitted factor 1.15 (below) makes it 270 N, a quarter of the weight. Hendricks lists the same kinds for surfboards (friction, form, waves, spray) and gives 66 Pa of turbulent friction at 6.3 m/s, so C_f ≈ 0.0033, and 63% more on a rough bottom [S] ([scans, 1969](http://www.rodndtube.com/surf/info/Hydrodynamics.shtml)).

### Motion on a moving surface

The board stays on y = η(x, z, t). Let g_e = g + κ, where κ is the vertical acceleration the surface imposes on the board along its own path. Then, exactly [D]:

```
a_xz = −g_e·∇η / (1 + |∇η|²) + (drag + side force) / m
N    = g_e / √(1 + |∇η|²)            // load, m/s²: 9.81 on flat water
```

κ > 0 in the trough (heavy bottom turn), κ < 0 over the crest (the board goes light, and flies when g_e ≤ 0). A water particle at the surface obeys the same first term. An idle board therefore moves with the water and gets no free ride.

**Drag and side force use w = v − u**, with u the water's surface velocity.

### Two frames, one answer

- *Earth frame*: the face lifts the board and pushes it forward, doing work on it. Drag takes that work away.
- *Wave frame* (moving at c): the wave stands still, and water streams up the face at c − u. The board slides downhill against the stream and can hover like a skier on a moving carpet.

w and ∇η are the same in both, so the accelerations are the same. In the script, 10 s of weaving gave equal positions to 1e-13 m.

### What sets the speed

Steady, straight to the beach: tan α = drag/weight. The board finds the height on the face where the slope equals its drag ratio.

Steady, across the face, α the slope and P the speed along the crest [D]:

```
|w| ≈ (c − u)·sin α / (D/N)          // along the course
P   = √(|w|² − (c − u)²)
S   = N·tan α·P/|w|                  // side force the rail and fin must supply
```

So a steeper face or less drag gives more speed, and a faster wave needs more slope. Paine's thesis derives the same balance and works an example: 16° slope, 45° course, L/D = 5, trim 6°, yaw 20°, roll 15° [S] ([Paine 1974](https://www.vdrsyd.com/filechute/paine_surf_thesis1974.pdf)).

## 2. Planing

### Savitsky

For a flat plate, λ = wetted length / width, τ in degrees, C_v = V/√(gb) [S] ([Savitsky 1964, restated in a KTH thesis](https://kth.diva-portal.org/smash/get/diva2:1033545/FULLTEXT01.pdf)):

```
C_L  = W / (½ρV²b²) = τ^1.1 · (0.0120·λ^½ + 0.0055·λ^2.5 / C_v²)
D    = W·tan τ + friction / cos τ
l_p  = λb · (0.75 − 1/(5.21·C_v²/λ² + 2.39))     // centre of pressure ahead of the tail edge
```

Valid for 0.6 ≤ C_v ≤ 13, 2° ≤ τ ≤ 15°, λ ≤ 4. For us that is V ≥ 1.7 m/s. It ignores rocker, the narrow tail and the curved water.

**Solved for 110 kg, b = 0.80 m, weight a fixed distance ahead of the tail edge** [D]. Each cell is trim / wetted length / drag-to-weight.

| V, m/s | 0.4 m (tail) | 0.8 m | 1.2 m (nose) |
|---|---|---|---|
| 3 | 20° / 0.6 / 0.37 | 6.6° / 1.6 / 0.14 | 2.1° / 3.1 / 0.07 |
| 5 | 9.8° / 0.6 / 0.19 | 5.5° / 1.3 / 0.14 | 2.7° / 2.3 / 0.12 |
| 6 | 7.2° / 0.6 / 0.15 | 4.4° / 1.2 / 0.13 | 2.6° / 2.1 / 0.14 |
| 8 | 4.4° / 0.5 / 0.13 | 2.9° / 1.1 / 0.14 | 2.0° / 1.8 / 0.18 |
| 12 | 2.1° / 0.5 / 0.14 | 1.5° / 1.1 / 0.22 | 1.2° / 1.7 / 0.30 |

- **Best trim** is about 4°, with a drag ratio near 0.12–0.13. Hendricks puts it at 3–5° [S].
- **80 to 100 kg, 0.75 to 0.85 m** moves the drag *ratio* by under 0.01. A heavier rider needs almost the same slope; mostly the wetted length changes.
- **The best place to stand moves back with speed**, because friction grows as V² while pressure drag falls. That is what riders do.

### Onset of planing

Hendricks: lift matters from 1.8–2.2 m/s and dominates above 3.1–3.6 [S]. Paine: truly planing above C_v = 1.5, which is 4.2 m/s here [S]. The hump lies between. We use the same hand-over as the floating model: 2.55 → 5.36 m/s.

### Measured and computed boards

| Source | Result |
|---|---|
| [D'Ambrosio 2020](https://pdfs.semanticscholar.org/f0e6/f889c6dfd8d1398ed2bacb323ed53c02d196.pdf), CFD, 1.9 m shortboard, 6 m/s | D/L 0.17–0.20 at 5–8° [P]. Rider's balance point 0.74–1.25 m from the nose [S] |
| [Oggiano and Pierella 2018](https://pdfs.semanticscholar.org/b955/9fac13cb973f20a63af6078ae34d3c751fe6.pdf), CFD, no fins | D/L 0.13–0.25 over 3–11°, 4 and 8 m/s [P]. Weight forward lowers the angle and the drag; pressing the tail brakes [S] |
| Paine 1974, from NACA plate data | L/D 3.4–7.7, that is D/L 0.13–0.30 [S] |
| [Nessler 2017](https://www.csusm.edu/surfresearch/documents/nessler-sports-eng-2017.pdf), flume | prone surfer, 42 ± 7 N at 1.1 m/s [S] |
| [Lpts 2021](https://reference-global.com/article/10.2478/lpts-2021-0035), SUP CFD | rudder only, no board curve [S] |

**The brief's 0.1–0.25 holds; the game uses 0.25.** A clean plate gives 0.13. The rest is fins, spray, chop and a big board. The value is set by measured speeds, below. I found no tow test of a SUP.

### Measured speeds, used for calibration

- **Dally**: highest sustained speed S = 1.93·√(gH), from 29 rides on 1.2–12 m waves; crest speed 1.25·√(gH) [S] (both via the [Rincon report, app. H](https://slcprdwordpressstorage.blob.core.windows.net/wordpressdata/2024/03/Rincon_AppH_Impacts-on-Surfbreak.pdf); the originals were not opened).
- **Paine**, pitot tube on the board: 5.2–7.3 m/s on 0.9–1.8 m waves, 10–11 m/s on 2.4–3 m ones [S].
- **GPS**: maxima of 7.2–9.5 m/s on 1.3–3.5 m waves [A] ([UWA](https://research-repository.uwa.edu.au/en/publications/measurements-of-surfer-velocities-and-their-relationship-to-break/)).

### Terminal speed on an endless slope, still water [D]

| Slope | 10° | 15° | 20° | 30° | 40° | 50° | 60° |
|---|---|---|---|---|---|---|---|
| Neutral stance, m/s | 3.5 | 7.8 | 12.0 | 17.4 | 21.5 | 24.7 | 27.2 |
| After 4 s from rest | 3.4 | 4.5 | 6.7 | 11.5 | 15.5 | 18.8 | 21.4 |

At 10° the board sticks at the drag hump, which is a real take-off problem. Real faces never last long enough for the upper row.

## 3. Weight fore and aft

Moving forward lengthens the wetted area and flattens the trim. The board gets faster below about 9 m/s, and stiffer to turn. Moving back does the reverse, and at 3–5 m/s the tail sinks into the hump and the board stalls. SUP coaches say the same: weight back sinks the tail and frees the nose; too far forward, the nose grips and the tail will not swing [S] ([Paddle Geek](https://paddlegeek.co.uk/sup-turning-techniques-pivot-sweep-step-back/)).

With stance p from −1 (tail) to +1 (nose), the game's function gives:

| p | D/N at 4 m/s | 6 | 8 | 12 | Smallest turn radius | Best speed along the crest, H = 1.2 | same, H = 2.2 |
|---|---|---|---|---|---|---|---|
| −1 | 0.35 | 0.38 | 0.34 | 0.34 | 0.9 m | 2.4 m/s | 5.1 |
| −0.5 | 0.26 | 0.29 | 0.28 | 0.33 | 1.35 m | 3.9 | 6.5 |
| 0 | 0.22 | 0.25 | 0.27 | 0.35 | 1.8 m | 4.8 | 6.6 |
| 0.5 | 0.20 | 0.23 | 0.26 | 0.36 | 2.25 m | 5.1 | 6.6 |
| 1 | 0.18 | 0.22 | 0.26 | 0.37 | 2.7 m | 5.3 | 6.7 |

Pure Savitsky makes the tail stance *fast* at 6–8 m/s. That contradicts both CFD and riders, because a real tail is narrow and curved. The model narrows the planing width by up to 25% and adds a rocker drag toward the tail [G].

**Pearling.** The nose goes under where the face curves into the trough faster than the trim lifts it. Curvature along the heading falls with cos²ψ, so an angled take-off helps. Rule in the spec [G].

## 4. Turning

**Lean.** On a banked board, tan φ = V²/(gR), as for a carving ski ([Komissarov 2018](https://arxiv.org/pdf/1812.02539) [S]). At low speed the limit is the board: length, rocker and outline. One formula covers both [D/G]:

```
R = R0(p) + V² / (N·tan φ)
```

| Radius at 55° lean, m | 3 m/s | 5 | 7 | 10 | 14 | 20 |
|---|---|---|---|---|---|---|
| Tail, p = −1 | 1.5 | 2.7 | 4.4 | 8.0 | 15 | 29 |
| Middle | 2.4 | 3.6 | 5.3 | 8.9 | 16 | 30 |

More tail rocker, a narrower tail or a rounder outline lowers R0. Flat boards are slightly faster and less agile [S] (Oggiano and Pierella).

**Fins.** Lift grows linearly with slip: 3 per radian [G], against 2π for an ideal long wing. Falk et al. tested real sets: greatest lift at 20°, the front outer fin stalling at 15°, and drag still rising to 45° [S] ([2020](https://www.mdpi.com/2076-3417/10/3/816)). We use a maximum of 1.0 and stall at 18°, then 65% of the lift [G].

**Slip.** Across a face the board always slides a little toward the trough, since slip is what loads the fin. The model settles at 11° at H = 1.2 and 3° at H = 6. Below 3 m/s the fin cannot hold: the nose points up the face and the board slides down sideways (38° slip at H = 0.7, heading 78°).

**Cost of turning.** Load rises by n = √(1 + (V²/RN)²), and drag with it. In the Oggiano bottom turn at 8 m/s and 45°, side force reached 600 N, vertical force 1700 N and drag 250 N, against 30 N running straight [P]. The ratio stays near 0.15: *the load makes the drag*. We use n × D plus 0.03·N·tan²φ.

**Manoeuvres**, from the script, full lean:

| | H = 1.2 | H = 2.2 | H = 6 |
|---|---|---|---|
| Bottom turn, 6° → 70°: duration | 1.0 s | 1.1 s | 1.4 s |
| Speed through the water, in → out | 6.5 → 4.5 | 8.7 → 6.5 | 13.2 → 10.0 |
| Peak load | 1.33 g | 1.34 g | 1.28 g |
| Cutback back to the beach, V after | 5.3 | 5.6 | 8.3 |

The bottom turn trades speed for direction and height. The cutback comes down the face, so it regains speed.

**Pumping.** On a steady wave, with a passive rider, swinging up and down *loses* speed: in the script 4.67 fell to 4.05 m/s. The energy comes from the legs. Standing up under high load at the bottom and folding under low load at the top adds m_r·h·ΔN: 95 kg × 0.35 m × 1 g ≈ 330 J per cycle, or 0.5 m/s at 6 m/s [D]. With that added, good rhythm returns 4.68 at H = 1.2 and turns 2.88 into 3.15 at H = 0.7. **Pumping helps on weak waves and only breaks even on good ones.** I found no measured value.

**Limits.** *Rail catch*: the board slides sideways toward the buried rail. *Spin-out*: slip passes the stall, fin lift falls, slip grows.

## 5. Paddle in the water while riding

- **Brake**: ½ρ·C_d·A·V² with a 0.061 m² blade and C_d 1.2 [G]. That is 340 N at 3 m/s, more than a rider holds, so it is capped at 220 N [G]. From 7 m/s on flat water: 2.9 m/s after 1 s, against 4.6 without.
- **Pivot**: the blade far back on one side adds 0.6 rad/s of yaw above 2 m/s, less below [G].
- **Brace**: raises the rider's sideways balance limit; owned by the floating model.

## 6. The board on the slope

- The slope pulls the board down toward the trough. Across the face, the inside rail and the fin carry N·tan α·P/|w|. The rest of the pull goes along the course and pays for the drag.
- **Climbing**: the water runs up at c − u. If the board's downhill speed through the water is less than that, it rises. Nothing pushes it up; it is slow to come down.
- **Constant height**: |w|·cos ψ = c − u, roughly.
- **Stability**: too low means a gentler slope, so the board slows and the water carries it back up. Too high means a steeper slope and more speed, so it drops. This works only where slope increases with height. A sech² wave is steepest at 2/3 of its height [D], and the highest steady rides in the checks sit at 0.61–0.73 H.
- **Stalling**: step back or brake, and the drag ratio exceeds the slope. The board is drawn up the face, toward the barrel or over the back.
- **Water speed** relative to the wave falls to zero at the crest of a breaking wave, Paine's 2c·√(1 − h/H) at the trough being an upper estimate [S]. Near the lip, everything slows.

## 7. Games and simulators

- **[GoneSurfingGame](https://github.com/me97esn/GoneSurfingGame)** [S] is the only open surf simulation I found with notes. It samples water at about 20 points and separates three things: forces that add energy, damping toward a target velocity, and *redirecting* velocity in turns without losing speed. An explicit drag force overshot and drove the board backwards. The spec below adopts all three lessons.
- **[KTH student model](https://www.diva-portal.org/smash/get/diva2:1570295/FULLTEXT01.pdf)** [S]: a point mass with quadratic drag on a shallow-water wave; the surfer follows the wave.
- **Ski carving** (Komissarov) [S]: edge angle sets the radius, balance must match it, too much edge slips. Speed saturates.
- **Arcade recipe** seen in developer forums [A]: low friction along the board, high across it. That alone gives carving.
- *Kelly Slater's Pro Surfer* and other commercial titles: I found no account of their internals.

What gives good feel [G]: lean eases in over 0.2 s; heading answers at once and velocity follows; hands off means a straight, stable ride; stance changes speed visibly; losing grip is progressive; speed is never set directly.

The current `updateRiding` sets speed from wave height, so none of the above can emerge. Its lean limit, stance easing and rail gauge can be kept as inputs.

## Implementation spec

### Use

- The code below is a complete point model, 0–20 m/s. It is the script's own code.
- **With the floating model running**, buoyancy already supplies step 1: skip it, and take N from the sum of buoyancy and lift. Apply steps 3–5 times λ, with λ = smoothstep(2.55, 5.36, V), and leave the low-speed drag to that document. The two drags agree: 130 N here with 110 kg against 109 N there with 91 kg, at 3 m/s.
- `yNext`, `yPrev` are surface heights at (x ± v_x·h, z ± v_z·h, t ± h), h = 0.05 s. Leave chop out of these two.
- `upRail` is the sign of lean that turns up the face: sin ψ > 0 → +1.

### Code

```ts
export interface Water { y: number; gx: number; gz: number; ux: number; uz: number; yNext: number; yPrev: number }
export interface Board { x: number; z: number; vx: number; vz: number; heading: number; lean: number; fore: number;
  lastRail: number; sinceRail: number; V: number; slip: number; load: number }
export interface Input { lean: number; fore: number; stroke: boolean; brake: boolean; rudder: number; upRail: number }
export const G = 9.81, RHO = 1025
export const K = { m: 110, b: 0.8, x0: 0.75, xFwd: 0.25, xBack: 0.35, tailNarrow: 0.25, vRef: 7,
  cf: 0.0032, rBase: 0.06, tauMin: 0.052, kAir: 0.0032, kDrag: 1.15, vHull: 2.55, kv: 6.5, rWave: 0.055,
  finArea: 0.03, finSlope: 3, finClMax: 1, slipStall: 0.31, sideArea: 0.15, sideLow: 0.8, railMax: 1.3,
  leanMax: 0.96, leanRate: 5, foreRate: 3, r0: 1.8, r0Fore: 0.5, turnDrag: 0.03, pumpJ: 330,
  strokeN: 75, strokeV: 4.2, bladeArea: 0.061, bladeCd: 1.2, brakeMaxN: 220, rudder: 0.6 }
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x)
const smooth = (a: number, b: number, x: number) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) }

/** Drag per kilogram (m/s^2) at water speed V, stance p (-1 tail .. 1 nose), load N (m/s^2, G on flat water). */
export function drag(V: number, p: number, N: number): number {
  const u = V / K.vHull, s = smooth(1, 2.1, u)                  // hand-over, same as floating-board.md
  const slow = (K.kv * V * V) / K.m + N * K.rWave * (smooth(0.6, 1.08, u) + 0.35 * smooth(1.08, 1.6, u))
  if (s === 0) return slow
  const x = (K.x0 + (p > 0 ? K.xFwd : K.xBack) * p) * Math.sqrt(Math.min(1, K.vRef / V)) // centre of pressure, m from the tail edge
  const L = Math.min(x * (1.33 + 6.3 / (V * V)), 2.7)          // wetted length
  const B = p < 0 ? K.b * (1 + K.tailNarrow * p) : K.b, lam = L / B, rl = Math.sqrt(lam)
  const CL = (K.m * N) / (0.5 * RHO * V * V * B * B)
  const deg = Math.min(20, Math.pow(CL / (0.012 * rl + (0.0055 * lam * lam * rl * G * B) / (V * V)), 0.909)) // Savitsky, solved for trim
  const tau = Math.hypot(deg * 0.01745, K.tauMin)
  const base = K.rBase * (1 - 0.5 * p + (p < 0 ? 0.4 * p * p : 0))
  const plane = K.kDrag * (N * (Math.tan(tau) + base) + ((0.5 * RHO * K.cf * L * B) / K.m + K.kAir) * V * V)
  return (1 - s) * slow + s * plane
}

export function step(b: Board, i: Input, w: Water, h: number, dt: number): void { // h = spacing used for yNext/yPrev
  b.lean += (clamp(i.lean, -1, 1) * K.leanMax - b.lean) * (1 - Math.exp(-K.leanRate * dt))
  b.fore += (clamp(i.fore, -1, 1) - b.fore) * (1 - Math.exp(-K.foreRate * dt))
  // 1. gravity plus the push of the moving surface
  const { gx, gz } = w, J = 1 + gx * gx + gz * gz
  const kap = clamp((w.yNext - 2 * w.y + w.yPrev) / (h * h), -0.8 * G, 2 * G)
  const ge = G + kap, N = ge / Math.sqrt(J)
  b.vx -= (ge * gx / J) * dt; b.vz -= (ge * gz / J) * dt
  // 2. velocity through the water, in board axes lying in the surface
  let sh = Math.sin(b.heading), ch = Math.cos(b.heading)
  const r = 1 / Math.sqrt(J), nx = -gx * r, ny = r, nz = -gz * r
  let d = sh * gx + ch * gz, l = 1 / Math.sqrt(1 + d * d), fx = sh * l, fy = d * l, fz = ch * l
  const wx = b.vx - w.ux, wz = b.vz - w.uz, wy = wx * gx + wz * gz
  let wf = wx * fx + wy * fy + wz * fz
  let ws = wx * (ny * fz - nz * fy) + wy * (nz * fx - nx * fz) + wz * (nx * fy - ny * fx)
  const V = Math.hypot(wf, ws), slip = Math.atan2(ws, Math.abs(wf)), q = (0.5 * RHO * V * V) / K.m
  // 3. turning: the lean sets the curve, the rail and fin have to hold it
  const t = Math.tan(b.lean), at = Math.abs(t), r0 = K.r0 * (1 + K.r0Fore * b.fore)
  const omega = ((V * N * t) / (N * at * r0 + V * V + 1e-3)) * (wf < 0 ? -0.5 : 1)
  const s2 = Math.sin(slip) ** 2, stalled = Math.abs(slip) > K.slipStall
  const hold = q * (K.finArea * K.finClMax * (stalled ? 0.65 : 1) + K.sideArea * s2)
    + N * (Math.min(at, K.railMax) * smooth(0.5, 2.5, V) + 0.05)
  const need = Math.abs(V * omega), grip = need > hold ? hold / need : 1
  const turn = omega * dt, swing = clamp(i.rudder, -1, 1) * K.rudder * clamp(V / 2, 0, 1) * dt
  b.heading += turn + swing
  { const a = turn * (grip - 1) - swing, c = Math.cos(a), s = Math.sin(a), f = wf; wf = f * c - ws * s; ws = f * s + ws * c }
  // 4. side-slip dies away, within what is left of the hold
  const rate = K.sideLow + (0.5 * RHO * V * (K.finArea * K.finSlope + K.sideArea * s2)) / K.m
  const cap = Math.max(hold - need * grip, 0.05 * N) * dt
  ws -= clamp(ws * (1 - Math.exp(-rate * dt)), -cap, cap)
  // 5. drag, divided in so that it can never reverse the board
  const lat = (V * omega) / N, n = Math.sqrt(1 + lat * lat)
  let a = drag(V, b.fore, N * n) + N * K.turnDrag * lat * lat
  if (i.brake) a += Math.min(q * K.bladeArea * K.bladeCd, K.brakeMaxN / K.m)
  wf /= 1 + (a * dt) / Math.max(V, 0.05)
  // 6. legs and arms
  b.sinceRail += dt
  const rail = Math.abs(b.lean) > 0.3 ? Math.sign(b.lean) : 0
  if (rail && rail !== b.lastRail) {
    if (rail === i.upRail && b.sinceRail > 0.35 && b.sinceRail < 1.3 && V > 3.5) wf += K.pumpJ / (K.m * V)
    b.lastRail = rail; b.sinceRail = 0
  }
  if (i.stroke) wf += (K.strokeN / K.m) * clamp(1 - wf / K.strokeV, 0, 1) * dt
  // 7. back to the earth frame, on the new heading
  sh = Math.sin(b.heading); ch = Math.cos(b.heading)
  d = sh * gx + ch * gz; l = 1 / Math.sqrt(1 + d * d); fx = sh * l; fy = d * l; fz = ch * l
  b.vx = w.ux + wf * fx + ws * (ny * fz - nz * fy)
  b.vz = w.uz + wf * fz + ws * (nx * fy - ny * fx)
  b.x += b.vx * dt; b.z += b.vz * dt
  b.V = V; b.slip = slip; b.load = N / G
}
```

### Constants

| Name | Value | Meaning | |
|---|---|---|---|
| m, b | 110, 0.80 | mass, planing width | [D] |
| x0, xFwd, xBack, vRef | 0.75, 0.25, 0.35, 7 | centre of pressure from the tail edge; moves back above 7 m/s | [G] |
| cf | 0.0032 | friction | [S] |
| rBase, tauMin | 0.06, 0.052 | extra drag ratio; least trim, 3° | [G] |
| kAir | 0.0032 | air drag per kg, C_d·A = 0.6 m² | [G] |
| kDrag | 1.15 | **main speed knob** | fitted |
| r0, r0Fore | 1.8 m, 0.5 | smallest radius, change with stance | [G] |
| leanMax, leanRate | 0.96 rad, 5 /s | | [G] |
| finArea, finSlope, finClMax, slipStall | 0.03, 3, 1, 0.31 | | [G], stall [S] |
| sideArea, sideLow | 0.15 m², 0.8 /s | board broadside | [G] |
| vHull, kv, rWave | 2.55, 6.5, 0.055 | low-speed drag, from floating-board.md | |
| all others in the code | | turn drag, rail hold, pump, stroke, brake, rudder | [G] |

### Extra rules, not covered by the checks [G]

- **Pearl**: C = surface curvature along the heading, averaged over the board's 2.9 m. d = 0.9·1.8·C − 1.8·tan τ − 0.13·(1 − 0.8·fore). Fill a gauge at d/0.25 per 0.5 s when d > 0.25. Straight down at H = 1.2 and 5 m/s: d = 0.16 in the middle, 0.31 on the nose; at 60° it is below zero. If the floating model runs, use its nose-under force instead.
- **Rail catch**: slip velocity over 1 m/s *toward* the leaned side for 0.3 s, or |lean| above 0.25 + 0.7·smoothstep(2, 6, V) for 0.5 s.
- **Spin-out**: |slip| > 0.31 → spray, a wobble, and hold falls to 65% (in the code).
- **Airborne**: load at its floor of 0.2 and the surface falling away → ballistic y until the surface returns.
- **Visuals**: roll = surface roll + lean; pitch = surface pitch along the heading + τ; height = y.

### Integration

Fixed step, 1/60 or 1/120 s. Slip decays exponentially, drag is divided in, and turning rotates the velocity, so none can reverse or add energy. No random numbers. One step takes 2.2 µs in Node on a desktop (measured alone), plus three surface queries; not measured on a phone.

## Checks

Throwaway script outside the repository. Solitary wave η = H·sech²(k·(z − ct)), k = √(3H/4h³), H/h = 0.89, u = cη/(h + η). Steepest slope 29°. Neutral stance, hands off, 120 Hz, 40 s per run.

**(i) Straight at the beach**, H = 1.2, c = 5, released 1 m ahead of the crest at 4.5 m/s. Reaches 7.1 m/s at 1.5 s, runs out to 4.1 m ahead on the flat, falls to 3.6 m/s at 4 s. The wave catches up and carries it again. **Pass.** In the end it settles low on the face, at 0.18 H.

**(ii) At rest**, 9 m ahead: lifted, carried along at up to 3.6 m/s, passed by the crest at 2.4 s, left still in the water 5.2 m nearer the beach. **Pass** at every height. Starting at 1.5 m/s with paddling, it is caught at every height.

**(iii) Steady band across the face** (settled, above 0.25 H):

| H, c | Headings | Best heading | Speed along the crest | Ground speed | Dally | Height |
|---|---|---|---|---|---|---|
| 0.7, 3.8 | 49–78° | 65° | 3.1 m/s | 4.9 | 5.1 | 0.45 H |
| 1.2, 5.0 | 41–67° | 65° | 4.8 | 7.0 | 6.6 | 0.54 H |
| 2.2, 6.8 | 37–63° | 62° | 6.6 | 9.5 | 9.0 | 0.59 H |
| 6.0, 11.2 | 21–53° | 52° | 8.3 | 13.9 | 14.8 | 0.62 H |

The speed along the crest is **the fastest peel the rider can keep up with**. Below the band the board sits near the trough or drifts. With a front 1.4 times steeper (38°) and the game's own waves:

| Spot | H, c | Headings | Reachable peel | Game's peel |
|---|---|---|---|---|
| Castelldefels | 0.65, 4.5 | 59–74° | 6.1 m/s | 2.4 |
| San Clemente | 1.1, 5.5 | 56–72° | 7.5 | 3.0 |
| Rosa | 1.6, 6 | 55–70° | 8.1 | 3.8 |
| Chicama | 2.2, 6 | 55–70° | 8.1 | 3.4 |
| Nazaré | 6 or 8, 9 | 45–64° | 10.0 | 5.5 |

Every peel can be made, with speed in hand for cutbacks. These ground speeds are 12–55% above Dally except at Nazaré, because the wave stays 38° steep for ever and the small spots' waves are fast for their height. If play feels too fast, raise `kDrag`; 1.3 takes 0.7–0.9 m/s off the speeds along the crest in this table [D].

**(iv) Too high**: from a steady 68°, turned to 82° at t = 1 s. Crosses the crest at 2.2 s and is 2 m behind it at 3 s. **Pass.** Every heading tried from the top of the band to 100° does the same.

**Numerics**

- 60 against 120 Hz: band edges equal, speeds within 0.05 m/s. After 8 s of weaving, x differs by 0.3 m of 44.
- 1,500 random runs each at 30, 60 and 120 Hz, H up to 8 m, starts up to 20 m/s, random inputs: no NaN, no speed above 19 m/s.
- With the Bernoulli water of wave-body.md the lower edges are unchanged and the best speeds fall by 3–10%. Near the crest that water moves with the wave, so a board pointed high hangs there longer; at H = 1.2 it no longer went over in 30 s up to 87°. **Recheck (iv) on the final wave.**
- Setting κ = 0 changes little for speed. It matters for load, spray and flying.

## Uncertain

1. No measured drag for a planing SUP. `kDrag` and `rBase` rest on speeds of surfers on surfboards.
2. Turn radius at low speed, tail drag, pump energy and the pearl and rail rules are guesses.
3. Dally's line is a mean of best sustained speeds, ours is the best possible trim. Some excess is expected.
4. The combined run with the floating model was not tested, only matched on paper.

**Not opened**: Dally 2001, Walker 1974 and Savitsky 1964 (used through the reports linked above); Lavery et al. 2009; Hornung and Killen 1976; Sugimoto 1998; Hendricks part 4 (speed); the GPS paper beyond its abstract. I could not find surfboard papers by "Stafford" or "Oggiano and Panhuis"; the KTH thesis has an author named Ekman but studies boats.
