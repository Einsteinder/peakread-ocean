# PeakRead Ocean

**Play it:** https://einsteinder.github.io/peakread-ocean/

A surfing game that runs in the browser. Paddle out, wait your turn, pick a wave and ride it, at seven
spots inspired by real breaks around the world. It is a playable prototype and still growing.

![The seven surf spots](docs/surf-spots.jpg)

## Surf spots

Each spot has its own seabed, wave shape, water colour, coast and light. Pick one on the start screen, press
Esc in the game, or open a link straight to it.

| Spot | Where | Level | Wave | Link |
|---|---|---|---|---|
| Manasquan | New Jersey, USA | Intermediate | Right, off a jetty | [play](https://einsteinder.github.io/peakread-ocean/?spot=manasquan) |
| Pipeline | Hawaii, USA | Expert | Left, hollow, over a coral reef | [play](https://einsteinder.github.io/peakread-ocean/?spot=pipeline) |
| Jacó | Costa Rica | Easy | Left and right, sand bottom | [play](https://einsteinder.github.io/peakread-ocean/?spot=jaco) |
| Shidashita | Chiba, Japan | Intermediate | Left and right, quick peaks | [play](https://einsteinder.github.io/peakread-ocean/?spot=shidashita) |
| Houhai | Sanya, China | Beginner | Small and gentle, sheltered bay | [play](https://einsteinder.github.io/peakread-ocean/?spot=houhai) |
| Malibu | Los Angeles, USA | Easy | Long right, point break | [play](https://einsteinder.github.io/peakread-ocean/?spot=malibu) |
| Black's Beach | San Diego, USA | Expert | Big A-frame peaks | [play](https://einsteinder.github.io/peakread-ocean/?spot=blacks) |

The spots are interpretations made from videos and public descriptions, not survey data.

## What you can do

- **Catch waves.** Paddle in, pop up and run along the open face before the whitewater reaches you.
- **Duck dive** under whitewater on the way out, or get knocked off and tumbled by it.
- **Share the lineup.** Other surfers wait for waves too. Give way and they return the favour; drop in on
  them and they remember.
- **Switch views** between a follow camera and first person.

## Controls

| Key | Action |
|---|---|
| Mouse | Look around (wheel zooms) |
| W A S D | Paddle, relative to the camera |
| Shift or right mouse | Paddle faster |
| Left mouse or Space | Pop up when the wave reaches you |
| A / D while riding | Ride left or right along the wave |
| W / S while riding | W climbs the face, S drops down it for speed |
| C | Duck dive (hold to stay down) |
| V | First / third person |
| Q | Get off the wave |
| R | Back to the lineup |
| Esc or N | Change spot |

On a phone, a thumb stick and buttons replace the keys.

## Requirements

A browser with WebGPU, such as a recent Chrome, Edge or Safari, and a capable graphics chip. The first load
prepares the graphics and can take a minute or more; later visits are faster.

## URL options

Combine them with `&`, for example `?spot=pipeline&wave=0.8`:

| Option | Effect |
|---|---|
| `spot=<id>` | Start at a spot (ids as in the links above) |
| `wave=0.8` | Change the wave height |
| `time=17` | Change the time of day |
| `noAudio` | Turn the sound off |
| `island` | Open the original fishing game this project is built on |

## Running locally

```sh
npm install
npm run dev      # http://127.0.0.1:5189
npm run build    # static build in dist/
npm test
```

Every push to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`.

## Project layout

| Folder | Contents |
|---|---|
| `src/surf/` | The surfing game: riding, spots, other surfers and wave etiquette, camera, touch controls |
| `src/ocean/` | Ocean, breaking waves, whitewater, caustics |
| `src/world/` | Coast, seabed, coral reef, fish, plants, wildlife |
| `src/sky/`, `src/post/`, `src/materials/` | Sky and clouds, image effects, lighting |
| `src/engine/` | The WebGPU rendering engine |
| `src/fx/`, `src/audio/` | Spray and sound |
| `src/game/`, `src/player/` | The original fishing game, used by `?island` |
| `test/` | Automated tests |

## Credits and license

Built on [Tidewater](https://github.com/dgreenheck/tidewater) by Dan Greenheck, which provides the engine, the
ocean and the island. The surfer is a retextured Microsoft Rocketbox avatar.

The code is under the MIT license; see [LICENSE](LICENSE). Third-party sounds, models and fonts are listed in
[CREDITS.md](CREDITS.md).
