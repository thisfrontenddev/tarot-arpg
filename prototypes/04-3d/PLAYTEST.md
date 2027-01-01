# Playtest notes: 04 Arcana Crypt (3D)

Short log of what felt good or bad, and ideas to try. Newest first.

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
