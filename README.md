# Sleigh Pups

Bear, Daisy and LuLu ride a fairy-lit toboggan 2.2 km down a snowy valley to the village.
Runs in the browser (WebGL 2).

**Play it: https://dkirkby.github.io/sleighpups/**

Every model and texture, and every sound but one, is generated in code. The exception is the great horned owls, which are real recordings (see [Credits](#credits)).

## Run it

```bash
npm install
npm run dev      # play at the address it prints
npm test         # physics, route, bell, snowman, cloth, owl-path and difficulty tests
npm run build    # type-check, then write a static site to dist/
npm run preview  # serve dist/ locally
```

Every push to `main` is tested, built and published to GitHub Pages by `.github/workflows/pages.yml`.

`dist/` can be put on any static host. It must be served over HTTP; opening `index.html` as a file will not work.

## Put it on your phone

The game is a progressive web app: it can be installed, opens full screen with its own icon, and plays with no connection once it has been opened online.

- **iPhone or iPad:** open the page in Safari, tap Share, then Add to Home Screen.
- **Android:** in Chrome's menu, Add to Home screen or Install app.
- **Computer:** Chrome and Edge show an install button in the address bar.

`public/` holds the manifest and icons. `vite.config.ts` writes the service worker, `sw.js`, at build time, so offline play works from `npm run preview` or a real host but not from `npm run dev`.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Lean | `A` `D` or `←` `→` | Drag left or right anywhere: the further you slide, the harder you lean. Or hold the left or right side of the screen |
| Boost (when charged) | `Space` | WOOF! button |
| Pause / resume | `P` or `Esc` | Pause button |
| Restart | `R` | Pause, then Restart; or Ride again, at the finish |
| Camera: low action (to start with) / high chase | `C` | |
| Mute / unmute | `M` | Mute button |

Restarting puts the sled back at the top, where it waits until you start the ride. The game also pauses itself if you switch to another tab.

Light arches charge the boost and light up the count (45 in all). Slalom gates add a little more. The arches are solid: run into a leg and the sled is jolted aside, the arch rocks, and you lose some speed and stability. You keep the light if you still make it through.
Whipping from side to side, hitting the fence or landing sideways costs stability. Run out and the sled wobbles and slows, but it always recovers.

About 40 snowmen crowd the racing line, in new places every ride, and some stand right on it. A square hit bursts one into lumps and costs about a fifth of your speed plus some stability. A glancing blow costs less, cracks it into a few big pieces that fly off sideways, and shoves the sled the other way. A near miss may take an arm off. You can also jump clean over them.

The pups yelp when the sled hits something, be it a snowman, tree, fence, light arch or gate post. A light clip gets a small squeak from one of them; a hard crash sets off all three.

The snow is uneven: ruts, ice, drifts and small bumps nudge the sled about, so it needs steering even on the straights.

The marked piste is not the only way down. Two hidden routes leave it and come back just before the village. There are no signs, but someone has been that way before: look for old sled tracks that curve off the racing line and out through a gap in the fence. Get your runners into the tracks and stay in them all the way to the gap; the ruts help to hold you. Cutting across at the last moment only finds the fence. The pups bark and look toward a turning as it comes up.

<details><summary>Spoilers: where they are</summary>

- **The whispering pines:** tracks lead off to the left from about 1,880 m to the village.
- **The frozen gullies:** tracks lead off to the right from about 1,515 m to the village.

Add `?s=300` or `?s=670` to the address to start just above one.

</details>

Six giant walkers patrol the valley sides, taller than the pines, planting one great foot at a time. They keep well away from the piste, but you may hear their feet come down.

Whoever rode the gullies long ago left pictures on the walls: twelve panels of rock art showing poodles and doodles at their daily business, from dinner and bath day to singing at the moon.

Pine cones lie about under the trees and on the piste. They fly if you hit them and never slow you down.

As the sled pulls in, a choir of twenty boys in red blazers strikes up under the tree: "Joy to the World", "Silent Night", "O Come, All Ye Faithful" and "Hark! The Herald Angels Sing", in four parts for sopranos and altos, one after another for as long as you stay.

Stay at the finish for the fireworks: the show runs about 50 seconds and writes each pup's name across the sky, front seat first, then all three together.

The pups swap seats every time you restart. Great horned owls drop by to fly alongside; they never touch the sled and cannot affect the run.

## Sound

Browsers only allow sound after a click or key press, so it begins when you press Start. The button at the top right mutes it. Muting is not remembered: every visit starts with sound on.

It is best on headphones or earbuds. Everything you hear comes from its own place around the camera: the bells and runners from the sled ahead, each dog from its seat, snowmen and light arches as you go by, owls from wherever they are flying. The gullies echo and the pines hush. If your AirPods have "Spatialize Stereo" or a similar effect turned on, switch it off for the game, which already does that job itself.

The 25 sleigh bells are simulated. Each has a loose pellet inside that rings it on impact, so they jingle with speed, bumps and bends, float silently over a jump and crash on landing.

## Credits

The carols are long out of copyright and are sung by a program, not by people. Who wrote them is in `src/assets/choir/CREDITS.md`.

The pups' yelps are cut from two recordings, "Dog talking or howling" (freesound_community) and "Dog crying and yelping" (thumblegray), both via Pixabay. Details are in `src/assets/dogs/CREDITS.md`.

Great horned owl recordings, edited (trimmed, mixed to mono, background noise reduced, level raised):

- [XC450919](https://xeno-canto.org/450919) by Michael & Katie LaTour, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- [XC156403](https://xeno-canto.org/156403) by Bushman, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)

The edited clips keep the same licences. Details are in `src/assets/owls/CREDITS.md`.

Walkers:

"Imperial AT-AT Walker - Star Wars" (https://skfb.ly/6S86y) by Quiznos323 is licensed under CC Attribution-NonCommercial-ShareAlike (http://creativecommons.org/licenses/by-nc-sa/4.0/).

The copy here is simplified and keeps the same licence, so neither it nor a game that includes it may be used commercially. Details are in `src/assets/walker/CREDITS.md`.

## Tuning

- **Difficulty:** `CHALLENGE` in `src/config.ts` (arch and gate widths, weaving, penalties, how many snowmen and how close), plus `stabilityRegen` and `boostPerArch` in `PHYS`. `tests/difficulty.test.ts` prints how a simulated casual player does.
- **Hidden routes:** `SIDE_ROUTES` in `src/config.ts` sets where they leave and rejoin, how far out they swing and where the gullies narrow. `src/track/SideRoute.ts` shapes the ground and lays the old tracks that lead in (`LEAD`, `lead` and `gap`), `src/track/Rocks.ts` the rock.
- **Rock art:** each scene is a few lines of drawing in `src/track/petroglyphs.ts`; `NOOK` in `src/track/SideRoute.ts` sets how big the panels are and how far they turn to face you, and `src/track/Carvings.ts` makes the stone.
- **Touch steering:** `THUMB` in `src/ui/Thumbs.ts`. `reach` is how far you slide for a full lean (smaller is twitchier), and `pause` is how long a still thumb waits before it counts as holding.
- **Following the tracks:** `rutPull` in `src/config.ts` is how firmly they hold the sled; `follow` in `src/physics/SledPhysics.ts` decides what counts as following them.
- **Village and tree:** `src/track/Village.ts` lays out the houses, church, stalls and lamps, `src/track/villageTextures.ts` paints the walls and windows, and `src/track/ChristmasTree.ts` dresses the tree.
- **Stalls:** everything is drawn once behind the loading screen by `src/warmup.ts`, so that nothing has to be made ready mid-ride. Any stop longer than 0.3 s is noted in that browser only; add `?debug` to the address to see the list on screen.
- **Choir:** `src/entities/Choir.ts` draws the boys; `ROWS` sets how many and how tall, `STAND` where they are, and `LIFE` how much larger than life they are, to match the dogs. The carols are written out in `src/fx/carols.ts`, tune, chords and words, and the lower parts are worked out from the chords. After changing them, `npm run sing` makes the recordings again (it needs Node 24 and ffmpeg); the voices are in `tools/sing.mjs`, a model of each boy's vocal folds, throat and mouth. How they stand apart from one another is in its `BOYS`. `PURE` sets how flute-like the vowels are and `CRISP` how strongly the consonants are struck.
- **Fireworks:** `src/fx/Fireworks.ts`. `script` is the running order, `kinds` the shells and `INK` the colour of each name.
- **Pine cones:** `src/entities/PineCones.ts`.
- **Walkers:** `BEATS` in `src/entities/walkerGait.ts` says where each one walks and `GRAND` how big they are; `src/entities/Walkers.ts` draws them. A test keeps them at least 25 m from the piste and the hidden routes, with their feet planted.
- **Falling snow:** `snow` in `src/quality.ts` is how many flakes; the wind and gusts are in `Snowfall` in `src/fx/Particles.ts`.
- **Yelps:** every knock carries a `jolt`, the sudden change of speed it caused. `worstJolt` in `src/config.ts` is the one that gets the loudest yelp; the recordings are played by `yelp` in `src/fx/AudioEngine.ts`, the softest whimpers for light knocks and the fullest cries for hard ones.
- **Snow surface:** `bumps` and `bumpKick` in `CHALLENGE` set the size of the small bumps and how hard they push; the look is `snowMaterial` in `src/track/TerrainBuilder.ts`.
- **Scarves and light strings:** `CLOTH` in `src/config.ts`; scarf colours are in the `DOGS` table.
- **Sleigh bells:** `BELLS` in `src/physics/Bells.ts` says where they hang, how big they are and which note each has; `buzz` and `wind` in the same file set how lively they are. Their loudness is in `ring` and their voice in `strike`, both in `src/fx/AudioEngine.ts`.
- **3D sound:** `src/fx/Space.ts` handles direction, distance and echoes. `OPEN` and `ROCK` set how much echo there is on open snow and in the gullies.
- **Sound mix:** `MIX` in `src/fx/Mixer.ts`. Wind and runners, bells and barks, knocks, and owls are each levelled separately, so a loud one never turns the others down; `gain` sets how loud each group is.
- **Loading screen:** drawn in `index.html` so it shows at once; `src/ui/Loading.ts` lists the stages, what each one says and about how long it takes.
- **Owls:** the bird itself, feather by feather, is in `src/entities/Owl.ts`; flight paths are in `src/entities/owlPaths.ts`. A test keeps them clear of the dogs, camera and arches.
- **Snowmen:** how they break apart is in `src/physics/SnowBreak.ts`: a few hundred lumps of snow held by weak bonds that the sled ploughs through, or a few big fragments when it is only clipped. How many there are and how close they stand is `snowmanGap`, `snowmanClear` and `snowmanBlock` in `src/config.ts`.
- **Northern lights and pines:** `src/track/Aurora.ts` and `src/track/Pines.ts`.

Speeds, jumps, bends, moguls and gates are all in `src/config.ts`. Dog bounciness is in `src/physics/DogPhysics.ts`; their looks are the `DOGS` table in `src/entities/DogFactory.ts`.

## Speed

What is far away is drawn more simply, and what is out of view is not drawn at all. `src/track/Scatter.ts` sorts the trees and rocks one by one; `src/track/Detail.ts` swaps stretches of snow, bulbs and lumps for plainer ones. The distances are where each is built, in `src/track/PropsBuilder.ts`, `LightsBuilder.ts` and `TerrainBuilder.ts`.

If frames run slow, the picture first gets slightly softer, then drops to medium and low quality (`src/quality.ts`). URL options, combined with `&`:

- `?q=high`, `?q=medium` or `?q=low` fixes the quality
- `?auto` lets the pups drive
- `?s=1000` starts partway down the run
- `?touch` shows the touch controls on a computer
