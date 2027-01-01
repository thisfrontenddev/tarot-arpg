# Playtest notes: 03 HD-2D

Short log of what felt good or bad, and ideas to try. Newest first.

## The World and the ending

Good
- The boss reads as the big card from the title: an upside-down World card floating in a spinning ring, lighting the arena green. Phase 2 turns the ring and bar red.
- Orbit fills the screen with glowing orbs that bloom; Axis shows a red lane before the dash; Continents put green rings under your feet.
- The camera frames both the Fool and the boss during the fight.
- The ending screen reads your three cards with the same texts as 02.

Bad
- A player who never dodges dies in under 25 seconds. Same as 02; it needs a real playtest for balance.
- The top of the boss card can sit under the boss bar.

Ideas
- Let the cards you carry change between floors, so the reading is really yours.
- A short Reader scene before the boss, like 02.

## First build

Good
- Reads as 3D at a glance: tall back walls, pillars with real shadows, tiles that fall away into a pit.
- Torches and braziers bloom and light the floor warm against the cold moonlight. Lightning lights the whole room for a frame.
- The tilt-shift blur makes the level look like a diorama and keeps the eye on the Fool.
- The collapse trial is readable: glowing, shaking tiles, then slabs dropping with brick cliff faces left behind.
- Renders in about 2 ms per frame on a desktop GPU.

Bad
- Tall walls on the camera side hid the Fool completely. Fixed with the cutaway: those walls are built one tile high.
- Wall tops used floor tiles, so the level read as one flat field. Fixed: tops are dark brick now.
- The first light setup was close to black. Raised the ambient and moonlight, added more braziers.

Ideas
- Give the cutaway walls a lit stone edge so the room outline reads better.
- More props per domain (barrels, banners, broken statues) to fill big rooms.
- Port the Reader table and the other five domains from 02.
