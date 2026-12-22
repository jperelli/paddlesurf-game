# Surfing dynamics: catching, riding and losing a wave

What the surfer feels and controls, and the rules the mechanics are built from. The wave is in [wave-body.md](wave-body.md), the board below 3.5 m/s in [floating-board.md](floating-board.md), planing and turning in [planing-board.md](planing-board.md). This document joins them: **its numbers come from running the three together**, that is the code of planing-board.md, the strokes of floating-board.md and the front of wave-body.md with its Bernoulli water, for 91 kg.

**Marks.** **[S n]** opened and read, see Sources. **[S*]** snippet or second-hand, not opened. **[D]** derived or computed here. **[G]** guess for tuning.

**Symbols.** x along the beach, z toward it, y up, SI units. H crest height above still water, h still depth, c crest speed, η surface height, s = −∂η/∂z slope of the front, θ its angle. r = η/H is height on the face: 0 trough, 1 crest. Heading ψ = 0 faces the beach. w is speed through the water. V_x is the board's speed along the crest.

**In one paragraph.** There is no take-off test. The slope pushes the board all the time. An idle board surges a few metres and is left behind. A board already moving, paddled hard and pointed down the slope stays on it longer, gains more, and at some moment moves as fast as the wave. The same forces then make the ride: slope against drag, steered by heading and weight.

## 1. A SUP ride, step by step

| Step | What the surfer does | What happens physically |
|---|---|---|
| Position | Waits just outside where waves break, near the peak | H/h rises toward 0.78, the front steepens, c falls |
| Turn | Points at the beach; at an angle the edge digs in [S 1] | Push along the board falls as cos ψ, the rest rolls it |
| Paddle | Short strong strokes, rather too early than too late, weight forward [S 2] | Closes part of the gap c − v |
| Tail lifts | Adds three more strokes than seems needed [S 3] | Rear stations rise first, the board tilts down |
| Critical moment | Matches speed and direction as the wave jacks up [S 4] | v_z reaches c, 1–4 s after the push starts [D] |
| Drop | Steps back or the nose dives [S 3] | 2–3.5 m/s faster than the wave for about 2 s [D] |
| Bottom turn | Paddle in the water on the wave side, turns along the face [S 5] | Overspeed becomes V_x. Turn late and the whitewater arrives |
| Trim | Holds a height and a line | Slope power = drag power (§3) |
| Pump | Presses at the bottom, unweights at the top | Legs add about 0.5 m/s per cycle (planing-board.md) |
| Cutback | Returns from the flat shoulder; back foot swings the tail [S 6] | Goes back to a slope that feeds the board |
| Stall | Weight back, or paddle dragged | Drag rises, the board slows and climbs, the pocket catches up |
| Kick-out | Turns up and over the crest | Same as "off the back", on purpose |
| Fade | Rides until the slope is too small | The wave passes under |

Measured rides last 18 ± 13 s, averaging 16.6–20.2 km/h with peaks of about 33–40 km/h for strong surfers [S 7]. Take-off lasts 2–5 s [S 8, citing Walker].

## 2. Catching

### 2.1 Energy, seen from the wave

Moving with the crest, the wave stands still and the board slides backwards up its front at c − v. The wave catches it if that motion runs out before the crest. Without drag or paddling [D]:

    (c − v)² ≤ 2gH      so      v ≥ c − √(2gH),      √(2gH) = 4.43·√H
    at rest:  C0 = c²/(2gH) = (1 + h/H)/2           since c = √(g(h + H))

| h/H | 1.28 (breaking) | 1.6 | 2 | 2.5 | 3 |
|---|---|---|---|---|---|
| C0 | 1.14 | 1.30 | 1.50 | 1.75 | 2.0 |
| v needed at H = 1, m/s | 0.30 | 0.62 | 1.0 | 1.4 | 1.8 |

- C0 stays above 1 on a real wave, so **a board at rest is not picked up by an unbroken wave**, only nearly, at the instant of breaking.
- **Steepness alone does not decide it.** At a given H and c, a steeper front pushes harder for a shorter time. Steep waves are easier because they stand in shallower water and are slow for their height.
- The gap grows as √H and paddling speed does not. Big waves can only be caught late and steep.

### 2.2 Forces along the board

    m·dv/dt = m·g·s/(1+s²)·cos ψ + F_paddle − D(v − u_water)

- **Slope**: 88 N at s = 0.1, 172 at 0.2, 246 at 0.3, 357 at 0.5 [D]. Average s over the board's length. Buoyancy *is* this force: never add it twice.
- **Water**: the front carries water forward, so drag acts on v − u. An idle board peaks at the water speed of the crest, c − √(c² − 2gH) [D].
- **Paddle**: sprint strokes average 80 N, fading to 57 N at 3 m/s through the water, 10 N at 4 and none at 4.6 [D from floating-board.md].

At s = 0.3 the wave pushes three times harder than the paddler. **The paddle does not catch the wave; it buys time on the slope.**

**Speeds.** SUP by choice 1.2 ± 0.2 m/s [S 9], recreational 1.3–1.6 [S 10], elite racers 3.09 [S, floating-board.md], a 200 m title on a race board 4.3 [D from S 11]. The game's all-round board cruises at 1.75 and sprints at 2.43 [D]. A prone shortboarder peaks at 1.6–2.0 [S*]. Length helps: in a sprint test 7 ft was 5% faster than 6 ft, and 8 ft another 2.5% [S 12]. So a SUP catches waves earlier and flatter, and a shortboard must wait for the steep part.

### 2.3 What each effort catches

[D] H and h constant, entry at 1.75 m/s, facing the beach. "3.4 @ 0.75" = speed matched 3.4 s after s passed 0.05, at r = 0.75. "–" = the wave passes. *Sprint* starts full strokes when the push is felt.

| H (m) | Effort | h/H 1.28, 31° | 1.6, 21° | 2, 13° | 2.5, 10° | 3, 7° |
|---|---|---|---|---|---|---|
| 0.6 | cruise | 1.4 @ 0.28 | 1.7 @ 0.47 | 2.5 @ 0.71 | – | – |
| | sprint | 1.1 @ 0.15 | 1.5 @ 0.30 | 2.1 @ 0.48 | 4.2 @ 0.72 | – |
| 1 | cruise | 1.4 @ 0.51 | 2.0 @ 0.69 | – | – | – |
| | sprint | 1.3 @ 0.37 | 1.8 @ 0.53 | 3.4 @ 0.75 | – | – |
| 1.5 | cruise | 1.6 @ 0.64 | 2.6 @ 0.84 | – | – | – |
| | sprint | 1.5 @ 0.52 | 2.3 @ 0.69 | – | – | – |
| 2 | cruise | 1.8 @ 0.72 | – | – | – | – |
| | sprint | 1.7 @ 0.61 | 2.8 @ 0.79 | – | – | – |
| 3 | cruise | 2.3 @ 0.81 | – | – | – | – |
| | sprint | 2.1 @ 0.72 | – | – | – | – |
| 5 | cruise / sprint | 3.3 @ 0.92 / 2.9 @ 0.83 | – | – | – | – |
| 7–8 | cruise / sprint | – / 3.8–4.4 @ 0.9 | – | – | – | – |
| 1 | **idle**: surge, peak | 4.2 m, 2.8 m/s | 4.1, 2.5 | 4.4, 2.2 | 4.7, 2.0 | 5.0, 1.8 |

- **Idle was never caught, at any size.**
- **A near miss is visible.** Cruising at H = 1, h/H = 2 reaches 5.0 of 5.4 m/s before slipping back. This is the grey area.
- **More effort means caught lower on the face**, which leaves more room before the crest.
- **Heading**, sprinting at H = 1. At h/H = 2, 15° is caught late (4.1 s) and 25° is not. On a breaking front even 45° is swept along, but sliding sideways (course 21°): the danger there is the broach, not missing the wave.
- **Where.** The peak breaks first, so it has the lowest h/H. Moving onto the shoulder is moving right in this table.
- **Big waves** are normally towed into at Nazaré [S*]; at Jaws, Healey describes a "shoaling 40-knot swell" needing speed you "may or may not have" [S 13].
- Boundaries are good to about ±0.3 m/s of paddling. An earlier model with other drag gave the same pattern, and the full simulation of floating-board.md agrees at 1.0/2.0 and 1.5/2.2 m.

## 3. Riding

### 3.1 Peel angle

α is the angle between the crest and the trail of the break point: 0° closes out at once, 90° is slowest. The ground speed needed is V = c/sin α [S 8, S 14]. The game compares the part along the crest:

    V_p = c / tan α        V = √(c² + V_p²)

It must be met **on average**; surfers run ahead and fall back in turn [S 8]. Beginners suit α of 70–90°, experts 30–50° [S*, Hutt 2001], and about 30° is the limit at 2.4 m [S 8].

### 3.2 Holding a height

Water runs up the face at q = √(c² − 2gη). To stay level while moving along the crest [D]:

    w = √(V_x² + q²)        nose below the crest line by β = atan(q / V_x), 38–49° in the cases below
    D(w)·w = W·q·sin θ      drag power = lifting power of the wave

This is Paine's balance [S 15] in another form. Best steady speed V_x at the breaking c, with the trim correction of §S2 [D]:

| Spot (values of wave-body.md) | c | Peel V_p, α | Weight back | Half back | Neutral | Forward |
|---|---|---|---|---|---|---|
| Castelldefels 0.76 m | 4.1 | 2.4, 60° | 1.9 | 2.4 | 3.5 | 5.0 |
| San Clemente 1.19 | 5.2 | 3.0, 60° | 1.9 | 2.8 | 5.0 | 6.0 |
| Praia do Rosa 1.70 | 6.2 | 3.8, 58° | 1.8 | 4.2 | 5.9 | 6.8 |
| Chicama 2.32 | 7.2 | 3.7, 63° | 1.4 | 5.1 | 6.6 | 7.4 |
| Nazaré 7.0 | 12.5 | 6.7, 62° | 4.9 | 7.0 | 8.1 | 8.7 |

(wave-body.md lists c = 3.6 for Castelldefels, but its own √(g(h + H)) with H 0.76 and h 0.97 gives 4.1, used here. To be checked there.) Neutral beats the peel everywhere, half back roughly matches it, fully back lets the foam arrive: that is the speed game. Neutral's best headings are 52–64°, at r 0.43–0.66. Speed through the water is 4.8–8.5 m/s from 0.76 to 2.3 m, against 5.2–8.2 measured by Paine on 3–6 ft waves and 10.3 on 8 ft [S 15].

- **The front must reach at least** 10° up to H = 1.7, 13° at 2.3, 15° at 4, 17° at 7 [D] at its steepest point to hold you. Flatter is where boards bog.
- **Tightest peel held without pumping**: α ≈ 46–50° neutral, 39–44° forward, 55–57° at Nazaré [D].

### 3.3 Why each wrong line fails

- **Straight to shore.** From high on the face the board runs 1.8, 2.9 and 3.6 m/s faster than the wave at H = 1, 2 and 4, gets 3.5, 6.5 and 10.7 m ahead of the crest, meets flat water and slows. The wave returns and it settles low, at r 0.1–0.2 [D]. Stable, but that is where the whitewater lands.
- **Too high.** Slope tends to 0 at the crest while water still drags the board up and back. Trim is stable below the steepest part, r ≈ 0.67, and unstable above (planing-board.md).
- **High line.** Near r 0.6 the face is steepest and there is height to trade for speed: fast, with little margin.
- **Self-correction.** Below 0.67, a fixed heading finds its own height. Holding a line is calm; only *changes* need input.

## 4. The surfer's controls

From trim, time to the crest and V_x after 2 s, at H = 1 / 2 / 4 [D, with §S2]:

| Control | Effect | Size |
|---|---|---|
| Neutral | – | V_x 4.5 / 6.3 / 7.6 |
| Weight forward | Less drag, nose about 3 cm lower, wider turns | 5.1 / 6.8 / 7.9 |
| Half back | More drag, tail pivots | 3.3 / 5.5 / 7.0 |
| Fully back | Stall | 2.1 / 3.7 / 5.9; crest in 4.6 s at H = 2, 5.4 at 4, not at 1 |
| Paddle dragged, ≤ 220 N | Brake, turns to that side | 1.0 / 2.2 / 3.9; crest in 5.2 / 3.2 / 3.7 s |
| Brake + weight back | Hard stall | 0.8 / 1.1 / 1.8; crest in 4.6 / 2.6 / 2.9 s |
| Rail lean | Turns; costs speed | planing-board.md §4 |
| Strokes | 80 N below 2.5 m/s through the water, none above 4.6 | Catching, shoulder, after a stall; useless in trim |
| Paddle as pivot | Up to 0.6 rad/s of extra yaw [G, planing-board.md] | Tight turns, support for a lean |

Sources agree on direction: a step forward raises lift-to-drag and shoots the board down, a step back lets the wave sweep it over the crest [S 15]; front foot accelerates, back foot turns [S 4]; pumping is smooth and on the rail, not hopping [S 16, S 17]. The paddle as brake or outrigger appears only in snippets [S*]; no measured forces found.

## 5. Failures as continuous quantities

Each has a **load** L, where 1 is the limit, and a **risk** R that follows it:

    dR/dt = (min(L, 1.25) − R)/τ,   τ_up when rising, τ_down when falling;   the event happens at R ≥ 1

A load up to 1 can be held for ever. At 1.25 the event comes after 1.6·τ_up [D]. That delay is the grey zone; removing the cause drains it. All constants here are [G] unless marked (ss = smoothstep).

| Failure | What precedes it | Load L | τ_up / τ_down, s | Recovery | Result |
|---|---|---|---|---|---|
| **Pearl** | Weight forward, steep front, straight down, slow entry [S 18] | (n − 0.6)·min(1, w/3), n = nose depth / board thickness | 0.30 / 0.5 | Weight back, angle the board | Wipeout |
| **Broach, rail** | Side-on in the drop, leaning beyond grip | (slip / 0.31 rad)·ss(2, 4, w) | 0.35 / 0.5 | Point down, ease the lean | Swings, then wipeout |
| **Off the back** | v_z < c while high | 1 − (t_crest − 0.5)/2, t_crest = distance to crest / (c − v_z) | direct | Point down, weight forward, paddle | Ends standing |
| **Over the falls** | At the lip as the column breaks | 1.25·ss(0.75, 0.95, r)·ss(0.62, 0.78, H/h)·(0.4 + 0.6·hollowness) | 0.35 / 0.4 | Drop, or run to the shoulder | Wipeout |
| **Balance** | Foam hit, side slope, chop, landing | `inst` of floating-board.md, fed with foam and rail forces | 0.05 / 0.6 | Weight back, square up, blade in the water | Wipeout |
| **Closeout** | Columns ahead break sooner than you can pass | 1 − (t_break − 0.5)/2.5, for the column you will reach | direct | Straighten out or kick out | Warning only |

**Pearl load checked** on the 10'6, static fit to the front, w ≥ 3 [D]. Nose depth, load in brackets:

| Wave | Straight, back | Straight, neutral | Straight, forward | 50° off, neutral |
|---|---|---|---|---|
| H 1, breaking | 12 cm (0.9) | 15 (1.3) | 18 (1.7) | 9 (0.5) |
| H 1, h/H 2 | 2 (0) | 6 (0.2) | 8 (0.4) | 4 (0) |
| H 2, breaking | 8 (0.4) | 11 (0.8) | 14 (1.2) | 7 (0.3) |

This reproduces the coaching: step back on a steep take-off, or angle it. Planing lift raises the nose, so expect lower values in motion.

**Whitewater** pushes with F = foam·108·min(H, 1)·|Δ|·Δ, Δ = c_foam − v, at most 900 N [D/G].

- A board at rest hit by 0.4–0.6 m of foam moving at 3–4 m/s matches it in 0.6–1.0 s, after slipping back 0.8–1.6 m [D].
- The rider withstands a sudden 1.6 m/s² fore and aft (3.8 crouched) and 2.0 sideways [D from floating-board.md]. Foam of 0.5 m gives 5.3 m/s² at Δ = 3 but 0.6 at Δ = 1. **So paddle to match it, face the beach, weight back, and riding it straight in works.** Idle and side-on does not.
- Whitewater leaves the break at 4–8 m/s and slows to about 2 [S 19].

## 6. Existing games

| Game | How it works | Praised | Criticised |
|---|---|---|---|
| True Surf [S 20] | Simulation first; bottom turns slow, top turns speed up | Wave physics, looks | "You just sink out the back"; "no drive… no flow"; a new drop-in semicircle hides the wave, "the old bar was perfect" |
| Barton Lynch Pro Surfing [S 21] | Pop-up, pumping | Feel of the physics | Pumping "like a turbo"; foam always wipes you out; long paddle back |
| YouRiding [S 22] | Line and tricks | Feels real, wave editor | Awkward controls, less flow than the old version |
| Surf World Series [S 23] | Near-automatic take-off at a fixed point | Arcade fun | Surfers find it unreal |
| Kelly Slater's Pro Surfer [S 24, S 25] | Looks before accuracy; double Down stalls | Flow, easy controls | – |

On Virtual Surfing, Surf's Up and The Endless Summer I found only marketing or nothing useful.

**Lessons.** (1) I found no game that describes a gradual catch. (2) Players forgive simple physics, not lack of drive. (3) Sinking off the back without knowing why is the main complaint: show the cause. (4) Foam should be survivable. (5) Keep meters off the wave.

## 7. HUD

Four elements, at most three at a time, none over the face.

1. **Speed needle**, always, bottom centre, about 160 × 14 px. Before the catch: v_z − c, from −c to +2 m/s, green from −0.3 to +1.5. Riding: V_x − V_break over ±3 m/s; left "the foam is coming", right "too far ahead". It changes over in 0.5 s.
2. **Ramp strip**, when a wave is under the board, screen edge, 12 × 110 px. Side view of the front with a dot at r. The green band runs from the lowest height with enough slope to r = 0.67, amber to 0.85, computed from the actual wave, so it shrinks on the shoulder.
3. **Push arrow**, only from s > 0.05 until caught, on the water by the board. Length = slope force; green within 15° of the heading, amber to 30°, then red. It teaches alignment without text.
4. **Risk ring**, only when max R > 0.35, around the action button or the surfer's feet. It fills to 1 with *one* icon for the leading cause: nose, rail, lip, foam, balance. Light vibration on phones.

Keep the tiredness bar. Remove Lean and Carve: the board's roll and the ring say the same. Shape and icon must carry the meaning as well as colour.

---

## Implementation spec

### S1. State

`FloatState` of floating-board.md and `Board` of planing-board.md (one position, velocity and heading), plus:

```ts
blade: 'none' | 'stroke' | 'sweepL' | 'sweepR' | 'drag';
R: { pearl: number; broach: number; falls: number };   // 0..1; balance is `inst`
wave: Wave | null;  // under the board
r: number; s: number; c: number;                       // height on face, slope, crest speed at the board's column
riding: boolean;    // LABEL for camera, score, sound. No force may read it
```

`riding` turns true when v_z ≥ 0.97·c for 0.25 s with 0.05 < r < 0.98 on the front; false when v_z < 0.80·c for 0.6 s or the crest has passed [G].

### S2. Forces, each step

1. Buoyancy at the five stations. This includes the slope; skip step 1 of planing-board.md.
2. Drag, side force and turning of planing-board.md, blended in by λ from 2.55 to 5.36 m/s.
3. **Trim correction.** Without it, weight back is *faster* than weight forward above H ≈ 2.3 m (at H = 4: 7.9 back, 7.2 forward), so weight would not control speed. Multiply planing drag by 1 + 0.5·|p| for p < 0 and 1 − 0.15·p for p > 0 [G].
4. Strokes, sweep or drag, from `blade`. Foam push of §5.
5. Pump as in planing-board.md: 330 J for a rail change 0.35–1.3 s after the last. Tapping faster gives nothing.
6. `balance()` with the total deck acceleration, then the risks.

Use the speed *along the surface*, with the vertical part of the water velocity; horizontal parts alone miss 15% at 30°. wave-body.md steps at 60 Hz and floating-board.md at 120: step the board twice per wave step.

### S3. Controls

One meaning everywhere, because no moment remains when paddling "becomes" riding.

| Input | Sitting or paddling | On the wave |
|---|---|---|
| ← / → | Turn that way, from the rider's view | Lean and carve that way |
| ↑ | Cruise strokes, weight slightly forward | Weight forward: faster, lower |
| ↓ | Weight back; back-paddle when slow | Weight back: slower, higher, tighter |
| Space | Power strokes | Power strokes, gone by 4.6 m/s |
| Space + ↓ | Back-paddle | **Drag the paddle: brake** |
| Space + ← / → | Sweep: fast pivot | Blade pivot: tighter turn, supports the lean |

- ↑ needs no switch: cruise strokes fade out at 3.4 m/s through the water. Blend the two meanings of ↓ between w = 2.5 and 3.5.
- Stick plus button gives every combination. Require 80 ms of direction before the blade changes mode, against accidental brakes on diagonals.
- Facing the beach, +x is the rider's *left*, so → turns toward −x.
- Today arrows move a waiting surfer in fixed directions. Steering is new, so the first session needs a hint.
- As built: while waiting, left and right are those of the screen and stay put while a turn goes on. On a wave the arrow of the direction of travel climbs the face and the other goes down, for the whole ride.

### S4. Ways a ride ends

| Today | New |
|---|---|
| `railed` | Broach or balance |
| `overback` | Crest passed, clean |
| `closeout`, `caught` | Only through balance or falls. Foam alone cuts the score rate to about 25% [G] |
| `faded` | `riding` false with H < 0.35 or too little slope |
| `outran` | Removed: you slow down and the wave returns |
| `peak` | Removed: a late take-off is a steep drop with pearl and falls risk |
| – | Add `pearled` |

### S5. Tuning targets [D]

| H (m) | c at breaking | Effort at breaking | Push to matched, s | Best V_x neutral | Drop overspeed |
|---|---|---|---|---|---|
| 0.6 | 3.7 | cruise | 1.1–1.4 | 3 [G] | 1.3 [G] |
| 1 | 4.7 | cruise | 1.3–1.4 | 4.5 | 1.8 |
| 2 | 6.7 | cruise | 1.7–1.8 | 6.3 | 2.9 |
| 4 | 9.5 | sprint for margin | 2.5–2.7 | 7.6 | 3.6 |
| 7–8 | 12.5–13.4 | sprint, at the last moment | 3.8–4.4 | 8.1 | 4 [G] |

### S6. Present values that are physically inconsistent

Water cannot reach the crest unless c ≥ 4.43·√H. Present speeds allow H up to 1.03 m at 4.5 m/s, 1.54 at 5.5, 1.83 at 6 and 4.1 at 9 [D].

- **Impossible**: the largest Rosa waves (2.0 m), most of Chicama (1.8–2.6) and all of Nazaré (5–8). In the model, waves of 2 and 2.6 m at 6 m/s and 5 and 8 m at 9 m/s pick up a board **at rest**.
- Too fast for their size: small Castelldefels and San Clemente waves (wave-body.md §S7).
- All spots peel at 58–62°, so "fast" spots are not faster. Set `tanPeel` to 1.8–2.5 for easy waves, 1.4 typical, 1.0–1.1 for fast sections; below 0.9 is a closeout for this board [D/G].
- Power paddling at 6 m/s is above any SUP sprint, and faster than breaking waves up to 1.5 m.

Use the speeds of wave-body.md. **If one constant speed per wave must stay**, use c = 4.43·√H + 1.3 − 0.075·max(0, H − 2), which keeps the paddling needed similar at every size [D/G].

### S7. Where to bend physics, and how much

| Bend | Amount | Effect |
|---|---|---|
| Paddle force × k, blade speed × √k | k = 1.25: sprint 2.8 m/s. At most 1.5: 3.15 | H = 3 at h/H 1.6 becomes catchable |
| Catch assist: slope force × (1 + a), ramped in as v_z/c goes 0.3 → 0.6, only while stroking within 30° of the slope | a = 0.15; 0.30 for beginners | With k = 1.25, a = 0.15: H = 1.5 at h/H 2 as well; all catches 0.1–1.1 s sooner [D]. Idle gets nothing |
| Trim correction | §S2 | Weight controls speed at every size |
| Response | Speed settles in 7–12 s after a take-off [D]; up to 1.5 × faster | Answers "no drive" |
| Turning while paddling | × 2–3 | A real 180° takes about 12 s |
| Risk delays τ | × 1.5 beginners, × 0.7 experts | Difficulty without touching the wave |
| Face length | up to × 1.3 | Room for a 3 m board; lowers the slope, so re-run T3–T7 |
| Nazaré in slow motion | gravity × (9/12.5)² = 0.52 for wave and board | Longer ride, C0 unchanged, looks slower |

Do not bend: drag against *moving* water, c against depth, or an idle board being left behind.

### S8. Acceptance tests

Solitary front of wave-body.md on a flat bed, all-round board, k = 1, a = 0. Tolerance ±20% unless given.

| # | Setup | Expected |
|---|---|---|
| T1 | Idle, facing the beach, lull swell H 0.3, h 0.6 | Lifts and drops 0.3 m, drifts about 1.2 m, under 2.5; peak 0.9 m/s |
| T2 | Idle, H 1, h 2 (steepest 13°) | Drifts about 4.4 m, under 6; peak 2.2 m/s; never `riding`. Nor at any H from 0.6 to 5 |
| T3 | Cruise 1.75 m/s, no sprint, H 1, h 2 | Peak v_z about 5.0 of 5.4 m/s; the wave passes |
| T4 | As T3, sprint from s > 0.05 | Matched in 3.4 ± 0.8 s, r 0.6–0.88 |
| T5 | Cruise, H 1, h 1.6 | Matched in about 2.0 s, r ≈ 0.7 |
| T6 | T4 at 15°; at 25° | Caught, later; not caught |
| T7 | Sprint, H 2, h 3.2; h 4 | Caught in about 2.8 s; not caught |
| T8 | Sprint at 2.5 m/s, H 1, breaking | Caught in about 1.5 s, r ≈ 0.3 |
| T9 | Matched high on H 1, breaking, no input | Overspeed 1.8 ± 0.5 m/s near 1.6 s, then settles at r 0.1–0.2 |
| T10 | H 1, breaking, straight, weight forward; weight back | Pearl R reaches 1 within 1 s; stays below 1 |
| T11 | H 1, heading 64°, neutral | V_x 4.5, r ≈ 0.5, within 10% after 7 s |
| T12 | T11, then weight back | V_x 2.1 after 2 s, climbs to r ≈ 0.74, not over the back in 4 s |
| T13 | H 2 at 62°, then brake | Crest passes in 3.2 ± 0.8 s; clean end, no wipeout |
| T14 | Matched, straight, onto a front of h/H 2.5 (10°) | Bogs: v_z < 0.8·c in about 1.6 s |
| T15 | Foam 0.5 m at 3 m/s, entering at 2 m/s, straight, weight back | Carried in; `inst` < 0.8; standing after 10 s |
| T16 | Same foam, idle and side-on | Falls |
| T17 | Lean over the grip limit for 0.3 s, then released | R passes 0.35, then recovers |
| T18 | Any test at 30, 60, 144 frames/s | Same result |

T1–T9 and T11–T14 were computed with the combined *point* model. T10 is a static fit, T15–T17 are estimates. None has run in the game.

### S9. Uncertain

1. No measured drag for a surf SUP, and no paddle force while surfing. Drag from 2.5 to 5 m/s decides the marginal catches and is the first thing to tune.
2. The point model has no pitch, roll or rider. floating-board.md found an idle rider can *fall* on a 1.2–1.5 m wave, so T2 may end in the water there.
3. The catch table holds H and h constant. A real wave steepens as you paddle, which helps the player.
4. The solitary front has no trough ahead of it. Real swell draws water back there.
5. Foam force, all τ, the loads and the trim correction are guesses.
6. Settling takes 7–12 s, and 50 m of beach at 5 m/s is only 10 s. Ride length needs a decision (wave-body.md §S9).

## Sources

Opened:

1. https://supboardermag.com/2013/04/09/getting-out-and-getting-sup-in-the-surf/
2. https://www.surf-magazin.de/en/sup/how-to/tutorials/part-6-sup-riding-technique-wave-catching-a-wave/
3. https://standupsurfshop.com.au/advices/catching-your-first-wave-on-a-sup/
4. https://red-equipment.us/blogs/sup-life/how-to-surf-on-a-sup
5. https://www.surf-magazin.de/en/sup/how-to/tutorials/part-7-sup-riding-technique-wave-riding-the-wave/
6. https://locosurfing.com/blogs/news/stand-up-paddle-surfing-moves
7. Review of satellite-tracked surfing, https://pmc.ncbi.nlm.nih.gov/articles/PMC11174645/
8. Bancroft, thesis, http://joas.free.fr/studies/bei/g2s/bancroft_thesis.pdf
9. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12032954/
10. https://www.mklibrary.com/sup-speed-benchmarks/
11. https://www.totalsup.com/news/results-sprints-icf-sup-world-championships-2019/ (46.38 s)
12. https://www.scienceofsurfing.com/p/planing
13. https://www.outsideonline.com/outdoor-adventure/water-activities/big-wave-paddle-battle/
14. Dally 1990, https://icce-ojs-tamu.tdl.org/icce/index.php/icce/article/download/4469/4150/
15. Paine 1974, https://www.vdrsyd.com/filechute/paine_surf_thesis1974.pdf. His formula for water speed on the face contradicts Bernoulli and is not used
16. https://www.yahoo.com/lifestyle/surfing-101-pump-maintain-speed-192224597.html
17. https://www.thewaterpeak.com/notesfromthecoast/how-to-generate-speed-while-surfing
18. https://www.elitesurfcoaching.com/why-you-keep-pearling/
19. de Mestre 2017, https://austms.org.au/wp-content/uploads/Gazette/2017/Nov17/TechSurf.pdf
20. True Surf, App Store customer reviews (app 1177819604), and https://www.strikemission.app/blog/best-mobile-surf-games
21. https://steamcommunity.com/app/1776170/reviews/
22. https://steamcommunity.com/app/1725680/reviews/
23. https://steamcommunity.com/app/462640/reviews/
24. https://www.strikemission.app/blog/kelly-slaters-pro-surfer-retrospective and https://psx2central.com/reviews/psx2kelly.htm
25. Kelly Slater's Pro Surfer move list by ProtoDude, GameFAQs, archived copy

Also opened: Edge 2001, http://www.fisica.net/ondulatoria/surf_physics.pdf; Williams and Knight, https://konfluence.org/media/fun/AJP_Surf.pdf (pumping thrust, √(3.3gH) speed estimate); Scarfe 2003, https://escholarship.org/content/qt6h72j1fz/qt6h72j1fz.pdf.

Not opened: Nazaré tow-in speeds, Hutt 2001, Walker 1974, Sugimoto 1998 (https://doi.org/10.1137/S0036144596316212), prone paddling speed studies, and paddle-brake technique pages (snippets only). Refused or empty: Surfline, Surfertoday, The Inertia, GameSpot, Paddling Magazine.
