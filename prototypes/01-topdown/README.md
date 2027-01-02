# Prototype 01: Top-down

First prototype: a flat top-down action roguelite where every skill is a Major Arcana card. Built from the brief in [PROMPT.md](PROMPT.md).

The gameplay loop this prototype tests, and how it uses tarot: [LOOP.md](LOOP.md).

## Run it

```
npm install
npm run dev        # http://localhost:5173  (add ?seed=123 to replay a run)
```

Controls: WASD move, mouse aim, left click attack, Space dodge, Q / E / R cast your three cards, F1 debug overlay (seed, FPS, god mode, skip level, grant card).

Where things live:
- `src/data/cards.ts`: every Major Arcana card, one entry each (skill + level theme). Add a card here.
- `src/gen/levelgen.ts`: noise + cellular automata, marching squares, Poisson disk.
- `src/gen/paint.ts`: bakes each level's look from its theme.
- `src/game/boss.ts`: The World.
- `PLAYTEST.md`: what felt good or bad.

