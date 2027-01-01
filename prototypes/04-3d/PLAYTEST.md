# Playtest notes: 04 Arcana Crypt (3D)

Short log of what felt good or bad, and ideas to try. Newest first.

## Low-poly pass

Good
- Models read as shapes now, not boxes: lofted chests, hoods, skulls, claws and horns, all faceted and flat-shaded like SurrounDead.
- Walls are stacked stone blocks in running bond with capstones; floors are hand-cut flagstones over dark mortar. The torch catches every facet.
- Pillars are stacked drums, braziers have a stepped foot and a glowing coal heap, barrels bulge, the sarcophagus has an effigy.
- Still about 280 fps in a 5-enemy fight on floor 3.

Bad
- The hero's pauldrons catch the torch from right above and can blow out.
- Side walls seen at a grazing angle look a bit scaly from the block jitter.
- The Devil is hard to judge at game zoom; a close-up camera for the boss intro would show it off.

Ideas
- A short boss-intro camera that frames the Devil rising.
- Moss and cobweb props to break up long corridors.

## First build

Good
- Reads as a dark dungeon at a glance: a warm torch circle, candles and braziers that bloom, cold blue moonlight in the corners.
- Starting with no cards makes the first pick feel like a reward. The choice screen deals 3 cards with a glow.
- Walls and pillars dither away when they hide the hero, so the camera never loses you.
- The Devil fills the hall: braziers light one by one as he rises, and phase 2 doubles the fireball fans and adds a flame crown.
- The Reading closes the run with the 4 cards you actually picked.
- About 2 ms per frame on a desktop GPU.

Bad
- The hero was a black shape under a blown-out torch. Fixed: brighter armour, torch flame above the hand, a soft fill light, a closer camera.
- A light was added to the scene every frame, so the game froze after a few seconds. Fixed.
- In the boss fight the Devil was off screen. Fixed: the camera pulls back and leans toward him.
- The boss hall counted as darkness, so every hit did double damage. Fixed: his fire lights the whole hall once he wakes.
- Not yet checked by hand: balance, the death screen, stomp, lane and rain in a real fight, brutes on floors 3 and 4.

Ideas
- Let the card you pick change the next floor (its enemies or hazards), like the core loop says.
- Upgrade a card you already own instead of always taking a new one.
- Sound: torch crackle, bone hits, a low drone in the boss hall.
