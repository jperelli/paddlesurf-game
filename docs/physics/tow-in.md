# Tow-in at Nazaré

Paddling catches only about one in four of the waves at Nazaré: they run at 10 to 15 m/s, a paddled SUP does 3 to 4.
Spots with `tow: true` in `roster.ts` have a jet ski. One tap (T, a click, the button on touch screens) takes the
handle of its rope, the next lets it go. The rest is up to the pilot (`src/jetski.ts`), and the wave is caught by the
same rules as under a paddle: nothing puts the rider on it.

## What it is based on

| | Real | Here |
| --- | --- | --- |
| Rope | 7.6 to 12 m ([K38 tow surfing recommendations](https://www.slideshare.net/slideshow/k38-tow-surfing-recommendations-rwc-etiquette-2004/28480949)) | `ROPE` = 10 m |
| Speed of the tow | 30 to 40 km/h ([Windsurf](https://www.windsurf.co.uk/featured/winters-tale-nazare/5/)), up to about 80 on the biggest days ([A. Skolnick](https://www.adamskolnick.com/article/the-biggest-wave-surfed-this-year)) | that of the wave, 35 to 60 km/h |
| Speed of the waves | 50, 40 and 30 km/h over 20, 15 and 8 m of water ([Geoscopy](https://geoscopy.com/nazares-monster-waves-the-canyon-causing-the-water-wall/)) | from the depth, see [wave-body.md](wave-body.md) |
| The pilot | matches the speed of the wave with an even pull, lets the surfer go before it breaks (K38), leaves over the shoulder at once ([Yardbarker](https://www.yardbarker.com/surfing/articles/jetski_goes_over_the_falls_tow_surfing_nazar_clip/s1_17305_40188357)) | the states below |
| The craft | 3.58 × 1.27 m, 405 kg ([Yamaha FX HO](https://global.yamaha-motor.com/business/waverunner/products/fxho/spec.html)), with pylon and rescue sled ([JetDrift](https://www.jetdrift.com/best-jet-skis-for-tow-in-surfing/)) | drawn to size in `src/skirig.ts` |

A SUP has been towed in there, a giant one with a crew ([Yardbarker](https://www.yardbarker.com/surfing/articles/biggest_party_wave_ever_supsquatch_surfs_40ft_nazar_video/s1_17305_42787473)).
What a lone SUP rider does with the paddle is not documented anywhere we looked: holding it behind in the other hand
is our invention.

## The rope

It pulls once it is tight, with `ROPE_K` per metre of stretch and `ROPE_C` per m/s, up to `PULL_MAX` (m/s²), which is what
arms hold on to. Slack, it does nothing, but the rider drags the tail to keep from running up on the ski (`HOLD_BACK`).
The feet keep the nose to the pull, the body leans against it (0.85 of the pull does not count against the balance),
and a handle to hold widens the stance. Everything else (planing, drag, rails, the push of the wave) stays as it is.

## The pilot

| State | What the ski does |
| --- | --- |
| `near`, `coming` | lies alongside, or comes for the rider; stays behind the wave while they ride one |
| `out` | tows out past where the biggest waves break |
| `wait` | turns to face the beach, holds its place and picks a wave |
| `whip` | gets up to the speed of the wave `AHEAD` metres in front of it, then lets the wave come up until the rider is on its steep part `NEAR` seconds before it breaks, on the shoulder |
| `bail` | too late: off along the shoulder; if the rider hangs on across the pull, the handle is torn out of their hands |
| `leave` | without the rider, out of the way of the breaking part and round to the back |

`ready` lights the cue to let go: the rider is on the front of that wave, its slope pushes with more than 0.16 g, and they
do more than 0.86 of its speed. Before that the wave rolls on under them; a few seconds later the lip comes down.

With a bot that lets go 0.4 s after the cue, about 7 in 10 tows end in a ride, median 15 s; after 1 s about as many. One tow takes
about 35 s from the handle to the cue. A bot that never lets go is torn off or falls.
