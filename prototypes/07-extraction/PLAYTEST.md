# Playtest notes: 07 Extraction

Short log of what felt good or bad, and ideas to try. Newest first.

## First build

No one has played it by hand yet. These notes come from scripted checks in a headless browser.

Checked
- 300 generated crypts: both exits always reachable without crossing The Devil's hall.
- Choosing cards, the lent card when nothing is owned, saving, reloading and resetting.
- The bag: 6 cards at most, 4 in use, swapping, leaving one behind. The game and its clock stop while it is open.
- Draws every 60 seconds, elites with cards, and winning a card from one.
- The exit: leaving the circle resets the timer, 8 seconds escapes, and everything carried is owned.
- Dying: everything carried is lost, and the next run starts with those cards in the dungeon, on elites or with The Devil.
- The Devil: wakes, goes back to sleep at full health, and gives up his two cards when he dies.
- Speed on one PC (1280 x 720): about 160 fps with 50 enemies and all eight dungeon cards.

What the script showed (a script is not a player, so this is only a starting point)

| Start | Escaped |
| --- | --- |
| The 3 starting cards, straight to an exit | 4 of 8 |
| The 3 starting cards, up to 2 chests first | 4 of 8 |
| 1 card, none lost | 1 of 8 |
| 1 card, 3 lost | 0 of 8 |
| 1 card, 6 lost | 0 of 8 |

- **Dying may snowball.** The more cards you lose, the harder it is to win any back. If playtests agree, try fewer lost cards active at once, or a stronger lent card.
- **Runs are short.** Going straight to an exit takes under a minute, before the dungeon's first draw.
- **The deck runs out.** With 3 cards brought and 2 guarded, only 3 are left for chests and the dungeon. Once you hold those, draws only add health, and chests only give hearts.

Not checked
- Balance and feel by hand, beating The Devil in a fair fight, sound (there is none), slower PCs.

Watch for
- Reloading the page during a run saves your cards from being lost. Fine for a prototype, not for the game.
- The jam needs at least 15 minutes of gameplay. One run is far shorter, so the collection has to carry it.
