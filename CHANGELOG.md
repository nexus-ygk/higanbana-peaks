# Changelog

## v1.0.0 (2026-12-20)

First release. An open-world mountain sports game in the browser with the studio's PS2-era look.

**The mountain**
- One 4 km by 4 km map: Higanbana Peak (about 890 m), Kurogane and Shiro Dome, the Red Canyon and Kasa Gorge, pine forest on the middle slopes, Tsuki Knoll and Kaede Ridge, Akane Lake and the lily meadows, and Base Camp.
- Terrain streamed in 256 m chunks with four levels of detail and skirts between them; instanced pines near the rider; snow, rock, dirt, grass and water surfaces; cleared trails along the event lines; 21 kickers.

**Sports and physics**
- Mountain bike, ski, snowboard, wingsuit, paraglider and rocket wing, switched instantly with speed kept.
- Fixed 120 Hz physics. Ground sports slide on the terrain's tangent plane with gravity along the slope, grip-limited carving, rolling or snow friction and air drag. Bike steering geometry, lean and suspension; ski and board edge angle and sidecut, tuck and skids; charged jumps.
- Flying sports use lift and drag with a glide-path assist: dive and flare, bank to turn, thermals for the paraglider, thrust and fuel for the rocket wing, proximity flying, gentle touchdowns hand over to a ground sport.

**Tricks**
- Spins, front and back flips, corks and three grabs per sport, air time and proximity; combos with a multiplier and a 2.5 s window.
- Landing judge: clean, sloppy or crash, from body angle and impact. Skis and boards land switch.
- Input held from the ground only counts in the air once pressed again, and released rotations finish toward a landable angle.

**Crashes**
- Verlet ragdoll on the terrain. Hold R to rewind (three times real speed), or you are put back at the last safe spot.

**Events and career**
- Eight races, two trick events and a 20-bot mass start (ski, wingsuit, bike) with three stars each.
- Bots ride the same physics along course lines, switch sports, flare to land and rewind after crashes. Trail riders loop the event lines in free roam. Your best run in each race comes back as a ghost.
- Ranks by stars; 16 pieces of gear that change the physics and 15 outfit pieces, bought with in-game credits. No real money anywhere.

**Online**
- PeerJS rooms for up to 8: ride together with interpolated remote riders, and host-started races with shared standings.

**Settings, sound, look**
- Key remapping, gamepad (standard mapping, dead zone), mouse and gamepad sensitivity, invert Y, 480p PS2 pass, draw distance, tree density, field of view, units and volumes.
- Synthesized sound: wind, tyres, snow hiss, landings, crashes, chimes, rocket thrust and a generated music loop.

**Tests**
- `node tests/run.js`: 76 unit and simulation tests, including bots finishing every race.
- `tests/smoke.py`: headless Chromium smoke test across all features, including an online room over a local PeerJS server, with zero console errors.
