# The body of the paddler, and the paddle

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

## Mesh

- 17 bones on the left and the centre line, mirrored. Elbows and knees have an extra bone at half the angle, and the collar bone moves with the arm; without them joints lose their girth when bent.
- About 8,800 triangles with both halves, plus 1,300 to 1,700 of hair. Edges between suit, skin and head keep all their vertices, so nothing opens up.
- The suit stands 3 mm off the skin and turns in at the collar, wrists and ankles.

## Hands

The left hand was closed on the real shapes of the paddle: every finger bends at its three joints until each part touches, the thumb goes around the other way, and nothing sinks in by more than a millimetre or two. It is stored in two shapes, around the shaft and over the handle (palm on top, fingers down the front, thumb underneath). `BodyModel.hold` puts them on the right hands when the paddle changes side; there are no bones in the fingers to work out in every frame.

## Paddle

`src/paddle.ts` builds the three paddles, each as one mesh of 700 to 900 triangles with one painted texture, so each is a single draw.

| | Measure | After |
| --- | --- | --- |
| Length | 2.0 m | a "shaka" above the head, the usual advice |
| Shaft | 29 to 30 mm across | [Aqua Marina](https://www.altitude-sports.com/p/aquamarina-carbon-guide-adjustable-carbonfiberglass-isup-paddle-ama-b0303014) 28.7 mm, [Lahnakoski](https://fyneboatkits.co.uk/accessories/paddles/lahnakoski-wooden-sup-paddle) (wood) 31 x 29 mm |
| Blade | 19 to 23.5 cm wide, 50 cm from where it leaves the shaft, leaning 10 degrees | [Connelly](https://ww.evo.com/en-ca/stand-up-paddles/connelly-adjustable-ap-2-piece-paddle) 8.5 x 18.5 inches; outline and handle from product pictures of Thurso Surf and BOTE |

- **Carbon**: twill weave under varnish, rubber T-handle, bars in the blade's colour.
- **Wood**: strips of ash, cedar and walnut under varnish, palm grip, tip dipped in resin.
- **Alloy**: brushed aluminium tube in two parts with a clamp and length marks, moulded plastic blade with ribs.

A dull grey as the colour of the shaft leaves the material as it is; real colours, white and black dye the carbon, stain the wood or anodise the aluminium. The blade's colour is the plastic blade, the tip of the wooden one and the print on the carbon one.

## Faces from photos

`src/face.ts` lists for each photo in `public/faces` where the eyes, brows, nose, mouth and chin are (in 256ths of the picture) and how far the face goes on both sides. With that, once, when the surfer is made:

1. The head moves up to 12 mm towards the photo: brows, nose, mouth, chin, jaw, some room for a beard. The eyes stay in their sockets.
2. The photo is bent so that every feature lands on its own bit of the head (a thin-plate spline).
3. The light of the photo comes out: each side gets the mean brightness and tint of both, and the whole goes to the skin colour of the surfer. `tint` says how much of the colour is a lamp's; Ferchu's photo was taken under purple stage lights and keeps little more than light and dark.
4. Where the head turns away from the front, skin takes over, or the beard goes on around the jaw in its own colour.

To add a photo, cut it out like the others, put it in `public/faces` and its points in `FITS`. A photo uploaded in the settings has no points: it is taken to be framed like those in the game, eyes 40% from the top.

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
