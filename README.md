# Higanbana Peaks

A free open-world mountain sports game that runs in the browser, made with three.js. One 4 km by 4 km mountain, six sports you can switch between at any moment, tricks and combos, races, trick events, a 20-rider mass start, ghosts, a career with gear and outfits, and online rooms with friends. It has the studio's PS2-era look: low-poly riders, vertex-coloured ground with a small pixelated detail texture, fog, and a 480p dithered mode you can turn off.

**Play:** https://nexus-ygk.github.io/higanbana-peaks/ (once GitHub Pages is turned on for this repo), or serve the folder with any static file server and open `index.html`. There is no build step. three.js and PeerJS are in `vendor/`, so the game does not need a CDN.

All money in the game is in-game credits. Nothing can be bought with real money and nothing can be cashed out.

## The mountain

| Area | What's there |
| --- | --- |
| Higanbana Peak | The summit (about 890 m) and its snowfields; the south face drops about 400 m at 30 to 45 degrees |
| Kurogane, Shiro Dome | Two more snow peaks to the west and east |
| Red Canyon, Kasa Gorge | Two dry canyons cut from the snowline down to the lake |
| Cedar Forest, Pine Slopes | Pine forest on the middle slopes, with cleared trails |
| Tsuki Knoll, Kaede Ridge | Lower hills with forest and dirt lines |
| Akane Lake, Lily Meadows | The lake in the south valley and the red lily fields around it |
| Base Camp | Where you start, with a small bike park |

The ground is streamed in 256 m chunks with four levels of detail; nearby chunks are rebuilt in finer detail as you move, a few per frame. Pines are drawn as instanced meshes near you. Snow, rock, dirt, grass and water each ride differently.

## Sports

Switch any time with 1 to 6 or Q / E (LB / RB on a gamepad). Your speed carries over.

| Sport | How it rides |
| --- | --- |
| Mountain bike | Pedal up to about 40 km/h on the flat. Steering is geometric (wheelbase and steer angle), limited by tyre grip, and the bike leans with the turn. Suspension soaks up landings. |
| Ski | Edge angle sets the carve radius (ski sidecut); grip limits how hard you can turn before you skid. Tuck (W) cuts drag. Brake (S) skids. |
| Snowboard | Tighter sidecut than skis, easier to pivot slowly, lands switch. |
| Wingsuit | Glides about 2.3 m forward per metre down. W dives, S flares. Bank to turn. Fly close to the ground for proximity points. Flare low to touch down. |
| Paraglider | About 10 m/s and 1.3 m/s sink. Thermals lift you. Touch down gently and you are back on your bike or skis. |
| Rocket wing | A wingsuit with thrust (F or B). Fuel burns while boosting and refills while you glide. Unlocks at 18 stars. |

Switching to a wing on the ground gives you a hop so it can open.

## Tricks and landings

- In the air: A / D spin, W / S front and back flip, Shift grabs (a different grab if you hold a direction when you start it). Input you were already holding when you left the ground (a carve, a tuck) does not count until you press it again, so bumps never turn into accidental flips.
- Let go and the rider finishes the rotation toward the nearest orientation that lands, if it is within about 100 degrees.
- Landings are judged on body angle against the ground and the direction of travel, and on how hard you hit: **clean**, **sloppy** (off angle, hard, or still grabbing: costs speed and halves the trick), or **crash**. Skis and boards can land backwards (switch); a bike cannot.
- Tricks: spins to the nearest 180 (360 on a bike), front and back flips, corks (flip plus spin), three grabs per sport, air time and proximity flying.
- Combos: land a trick and get back in the air within 2.5 s to chain it. The combo is worth the sum times the number of jumps. A crash loses it. Banked combos in free roam give credits (1 per 100 points).

## Crashes and rewind

A crash throws a ragdoll down the hill. Hold R (D-pad down) to rewind; time runs back three times faster than real time and you ride on from where you let go. If you don't, you are put back at the last safe spot after a couple of seconds.

## Events

| Event | Type | Sport |
| --- | --- | --- |
| Lakeside Sprint | Race, 5 bots | Bike |
| Red Canyon Run | Race, 7 bots | Bike |
| Summit Couloir | Race, 6 bots | Ski |
| Kurogane Kicker Park | Trick event, 80 s | Snowboard |
| Kasa Gorge Descent | Race, 7 bots | Bike |
| Shiro Slalom | Race, 6 bots | Snowboard |
| Pine Jumps | Trick event, 75 s | Bike |
| Peak Drop | Race, 6 bots | Wingsuit, then land |
| Thermal Tour | Race, 5 bots | Paraglider |
| Summit Mass Start | 20 bots | Ski, wingsuit, then bike to the lake |
| Rocket Line | Race, 5 bots | Rocket wing |

Each event has three stars (time, points or finishing place). Stars unlock events, gear and outfits; credits buy them. Your best run in each race is saved and rides with you as a ghost next time. Start events from the Events menu or the map (M).

Bots ride the same physics you do. They follow a line through the course, slow down for bends, switch sports where the course does, flare to land from a wingsuit and rewind when they crash. In free roam, trail riders loop the event lines.

## Career

- Ranks from Rookie to Legend by total stars (33 in all).
- Gear changes the physics: drag, grip, landing absorption, spin speed, pedalling, ski sidecut, wing lift and glide, rocket thrust.
- Outfits are looks only: jackets, pants and helmets.

## Online

Online → Host gives you a room code; friends join with the code or a `?join=CODE` link. Up to 8 riders. Everyone runs their own physics and sends their state about 10 times a second; the host relays it, and other riders are drawn 120 ms in the past and interpolated. The host can start a race for everyone: same course and countdown, shared checkpoint progress and standings. Online races give no stars or credits.

It uses PeerJS: the free public PeerJS server only introduces the browsers to each other; game traffic goes directly between them. To use your own PeerJS server add `?peerhost=HOST&peerport=PORT` (and `&peersecure=1` for https). Some networks block direct browser connections.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Pedal / tuck / dive | W | RT |
| Brake / flare | S | LT |
| Steer, spin | A / D, mouse looks | Left stick (up/down flips in the air), right stick looks |
| Jump (hold to charge) | Space | A |
| Grab | Shift | X |
| Rocket boost | F | B |
| Rewind (hold) | R | D-pad down |
| Switch sport | 1-6, Q / E | LB / RB |
| Camera | C | Y |
| Map | M | D-pad up |
| Restart event | Backspace | |
| Pause | Esc | Start |

Every key can be remapped in Settings → Controls (a key that is already taken swaps). Settings also has mouse and gamepad sensitivity, gamepad dead zone, invert Y, the 480p PS2 look, draw distance, tree density, field of view, camera shake, units and volumes.

## Sound

All sound is synthesized with WebAudio: wind that rises with speed, tyre roll, snow hiss that follows the carve and skid, a freewheel tick, landings, crashes, checkpoint and trick chimes, the countdown, rocket thrust and a slow generated music loop. No audio files.

## Files

| File | What it does |
| --- | --- |
| `terrain.js` | The mountain as pure functions: height, normals, surfaces, canyons, lake, trails, kickers, trees, named areas |
| `physics.js` | Rider physics for all six sports, air control, landing judge, crashes, rewind buffer |
| `tricks.js` | Trick names, points and combos |
| `bots.js` | Bot riders, race lines and ghosts |
| `events.js` | Event sessions: checkpoints, clock, standings, trick scoring |
| `ragdoll.js` | Verlet ragdoll |
| `data.js` | Events, gear, outfits, career, credits, settings and save checks |
| `render.js` | three.js: terrain streaming and LOD, trees, sky, kickers, gates, rider models, ragdoll bodies, spray |
| `game.js` | Main loop, input, camera, HUD, minimap, events, PS2 pass |
| `ui.js` | Menus |
| `online.js`, `net.js` | Online rooms over PeerJS |
| `audio.js` | Synthesized sound |

## Tests

```
node tests/run.js                 # 76 unit and simulation tests (physics, tricks, landings, bots finishing every race, saves)
python3 tests/smoke.py --shots DIR # headless Chromium smoke test (needs Python Playwright)
```

The smoke test serves the folder, runs the game in SwiftShader with game time at 3x, and checks the title, riding, sport switching, a kicker jump, a crash and rewind, all six sports, a race to the results screen with a saved ghost, the 20-bot mass start, key remapping, the 480p toggle, buying gear and a two-page online room over a local PeerJS server on port 9000 (it starts one with `npx peer` if nothing answers there). It fails on any console error.

## Limits

- Physics is a point-mass model with a tangent-plane ground follow, not a full rigid-body simulation; the wings use a glide-path assist on top of lift and drag.
- Bots are good, not great: they do not take shortcuts and only the odd bot does spins.
- Online is peer to peer with the host relaying; there is no server-side check on what a client sends (it is cleaned, not verified).
- Saves and ghosts are kept in the browser's localStorage.

Made by w8eyzzz. three.js (MIT) and PeerJS (MIT) are included in `vendor/`.
