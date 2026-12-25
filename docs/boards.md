# The shapes of the boards

What `src/hull.ts` draws comes from real boards. Outlines were read off product photos taken from straight above, as half the width at some 25 points from nose to tail; thickness and rocker follow a side view.

| In the game | Traced from | Length × width × thickness |
| --- | --- | --- |
| All-round 10'6 | Salt Gypsy All-Rounder MX (rounded diamond tail; its nose, hard to tell from the wall in the photo, after a Starboard GO) | 3.20 × 0.81 × 0.121 m (10'6" × 32" × 4¾") |
| Touring 12'6 | Starboard Touring (piercing bow, sunken deck, square tail) | 3.81 × 0.71 × 0.14 m (12'6" × 28") |
| Surf SUP 9' | Starboard Pro (pointed nose, round pin tail, thruster) | 2.74 × 0.76 × 0.108 m (9'0" × 30") |

- **Outline**: widest just ahead of the middle, no straight stretch and no kink.
- **Rocker and foil**: from the side view of a Starboard Pro. The bottom curves up most in the first third, the deck stays nearly flat, so the board thins out towards the ends. All-round and touring boards keep more thickness there. The heights of nose and tail (13 and 4.5 cm, 5.5 and 3 cm, 15 and 5.5 cm) and the thickness of the touring and surf boards are estimates: their makers don't publish them.
- **Rails**: rounded amidships, lower and with a harder bottom edge towards the tail. The touring bow is wedge-shaped.
- **Fins**: the outline of a real 9 inch centre fin. One 9 inch fin, or a 6 inch one between two of 4.5 inches that are turned in and tilted out.

The volume is a check on all this: the all-round board comes to 189 litres, the real one is 182.

The boards differ in looks only. `src/board.ts` moves all of them as the 10'6.
