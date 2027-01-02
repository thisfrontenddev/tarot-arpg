# Prototypes are standalone

Decided 2027-01-01.

Each prototype lives in `prototypes/NN-name/` with its own `package.json`, dependencies, README, LOOP and PLAYTEST notes. Nothing at the repo root is needed to run one.

Why: prototypes try different engines and looks (flat 2D, 2.5D, HD-2D, full 3D). Shared code would couple experiments that should be thrown away freely.
