# The body of the paddler

One mesh and one set of textures, baked by `tools/bake-body.py` from [MakeHuman](https://github.com/makehumancommunity/makehuman) (CC0). `src/body.ts` mirrors the stored half and `src/body-paint.ts` colours it.

## Proportions

The three builds (athletic, slim, stocky) are fitted to men 1.75 to 1.81 m tall in [ANSUR II](https://www.openlab.psu.edu/ansur2/), a tape-measure survey of 4,082 US Army men. Averages, in metres:

| | Slim | Athletic | Stocky |
| --- | --- | --- | --- |
| Shoulders, bone to bone | 0.409 | 0.418 | 0.420 |
| Shoulders, widest | 0.469 | 0.501 | 0.523 |
| Chest, around | 0.932 | 1.031 | 1.095 |
| Waist, around | 0.784 | 0.831 | 0.980 |
| Hips, around | 0.915 | 0.974 | 1.053 |
| Thigh, around | 0.537 | 0.595 | 0.649 |
| Neck, around | 0.367 | 0.387 | 0.405 |

Bones hardly change with build: slim and stocky men of one height have the same arms and legs, and shoulders 1 cm apart. The builds therefore differ in flesh, not in skeleton. The mesh is within 1 to 2 cm of these. Soldiers are fitter than most: "stocky" is partly muscle.

The paddle is 2 m: a hand's span above the head.

## Mesh

- 17 bones on the left and the centre line, mirrored. Elbows and knees have an extra bone at half the angle, and the collar bone moves with the arm; without them joints lose their girth when bent.
- About 8,600 triangles with both halves, plus 1,300 to 1,700 of hair. Edges between suit, skin and head keep all their vertices, so nothing opens up.
- The suit stands 3 mm off the skin and turns in at the collar, wrists and ankles.

## Textures

| `public/body` | Size | Holds |
| --- | --- | --- |
| `suit.webp` | 512 x 1024 | Panels, seams, dirt in the folds; two numbers, coloured at load |
| `suit-n.webp` | 512 x 1024 | Slope of folds and seams (red, green), roughness (blue) |
| `skin.webp`, `hairs.webp` | 1024 | Skin; masks for two kinds of brows and the beard |
| `hair0.webp`, `hair1.webp` | 512 | The two haircuts: strands and where they end |

Everything that costs time is done beforehand: shade in the hollows, folds, fabric. While playing, the suit takes two or three texture reads and has no noise functions in its shader. The Low level halves the textures and leaves out the folds' own light.

`tools/suit-folds.png` is the height of the folds (white = 8 mm). It was simulated once: a suit 2% or more too long, held to the body by springs, buckles where a tight suit really does (elbows, armpits, waist, crotch, knees, ankles) in waves about 3 cm long.

## Licences

The body, its targets, weights and skin, the haircuts `short01` and `short02` and the brows `eyebrow009` and `eyebrow012` are CC0; each file says so. Not everything in the community packs is, whatever the pack says: check the header of the `.mhclo` file before adding one.
