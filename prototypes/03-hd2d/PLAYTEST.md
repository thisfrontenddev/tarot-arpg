# Playtest notes: 03 HD-2D

Short log of what felt good or bad, and ideas to try. Newest first.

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
