# Sleigh Pups

Bear, Daisy and LuLu ride a fairy-lit toboggan 2.2 km down a snowy valley to the village.
Runs in the browser (WebGL 2).

**Play it: https://dkirkby.github.io/sleighpups/**

Every model and texture, and every sound but one, is generated in code. The exception is the great horned owls, which are real recordings (see [Credits](#credits)).

## Run it

```bash
npm install
npm run dev      # play at the address it prints
npm test         # physics, snowman, cloth, owl-path and difficulty tests
npm run build    # type-check, then write a static site to dist/
npm run preview  # serve dist/ locally
```

Every push to `main` is tested, built and published to GitHub Pages by `.github/workflows/pages.yml`.

`dist/` can be put on any static host. It must be served over HTTP; opening `index.html` as a file will not work.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Lean | `A` `D` or `←` `→` | Hold the left or right side of the screen |
| Boost (when charged) | `Space` | WOOF! button |
| Restart | `R` | Ride again, at the finish |
| Camera: high chase / low action | `C` | |
| Mute / unmute | `M` | Mute button |

Light arches charge the boost and light up the count (45 in all). Slalom gates add a little more.
Whipping from side to side, hitting the fence or landing sideways costs stability. Run out and the sled wobbles and slows, but it always recovers.

About 40 snowmen crowd the racing line, in new places every ride, and some stand right on it. A square hit bursts one into lumps and costs about a fifth of your speed plus some stability. A glancing blow costs less, cracks it into a few big pieces that fly off sideways, and shoves the sled the other way. A near miss may take an arm off. You can also jump clean over them.

The pups swap seats every time you restart. Great horned owls drop by to fly alongside; they never touch the sled and cannot affect the run.

## Sound

Browsers only allow sound after a click or key press, so it begins when you press Start. The button at the top right mutes it. Muting is not remembered: every visit starts with sound on.

## Credits

Great horned owl recordings, edited (trimmed, mixed to mono, background noise reduced, level raised):

- [XC450919](https://xeno-canto.org/450919) by Michael & Katie LaTour, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- [XC156403](https://xeno-canto.org/156403) by Bushman, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)

The edited clips keep the same licences. Details are in `src/assets/owls/CREDITS.md`.

## Tuning

- **Difficulty:** `CHALLENGE` in `src/config.ts` (arch and gate widths, weaving, penalties, how many snowmen and how close), plus `stabilityRegen` and `boostPerArch` in `PHYS`. `tests/difficulty.test.ts` prints how a simulated casual player does.
- **Scarves and light strings:** `CLOTH` in `src/config.ts`; scarf colours are in the `DOGS` table.
- **Owls:** the bird itself, feather by feather, is in `src/entities/Owl.ts`; flight paths are in `src/entities/owlPaths.ts`. A test keeps them clear of the dogs, camera and arches.
- **Snowmen:** how they break apart is in `src/physics/SnowBreak.ts`: a few hundred lumps of snow held by weak bonds that the sled ploughs through, or a few big fragments when it is only clipped. How many there are and how close they stand is `snowmanGap`, `snowmanClear` and `snowmanBlock` in `src/config.ts`.
- **Northern lights and pines:** `src/track/Aurora.ts` and `src/track/Pines.ts`.

Speeds, jumps, bends, moguls and gates are all in `src/config.ts`. Dog bounciness is in `src/physics/DogPhysics.ts`; their looks are the `DOGS` table in `src/entities/DogFactory.ts`.

Graphics quality drops automatically if frames run slow. URL options, combined with `&`:

- `?q=high`, `?q=medium` or `?q=low` fixes the quality
- `?auto` lets the pups drive
- `?s=1000` starts partway down the run
- `?touch` shows the touch controls on a computer
