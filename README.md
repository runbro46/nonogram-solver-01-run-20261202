# Nonogram solver

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/runbro46/nonogram-solver-01-run-20261202/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/runbro46/nonogram-solver-01-run-20261202/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

Entry for make.fun `nonogram-solver-01-run-20261202`: one program answers a
whole set of nonogram puzzles in one run.

## How it works

- **Exact line solving** — each row and column is solved against its clues
  with a forward/backward dynamic program, weighing every consistent
  arrangement and keeping only the cells they all agree on. Repeated to a
  fixed point over rows and columns.
- **Probing** — on medium and large grids, every unknown cell is tried both
  ways; a value that contradicts is ruled out, and the cells both trials
  agree on are set. This collapses the puzzles whose solution is nearly
  pinned down, where plain search would wander.
- **Search** — when line solving stalls, the solver branches on whole line
  placements when a line is nearly pinned down (few consistent placements),
  and on a single cell otherwise, propagating after every guess
  (depth-first).
- **Deterministic** — fixed orders and a fixed work budget counted in line
  solves. No clock, no randomness: two runs on the same set write
  byte-identical answers.
- **Budgeted** — the work budget is sized by grid: small grids get a small
  cap (they solve in a few hundred line solves), medium grids get room for
  probing, and the biggest grids get a small cap so the whole set stays
  well inside the 60 s wall even on a slower machine. A puzzle that runs
  out of budget is answered with its partial grid, so every instance is
  still answered in the stated format.

## Layout

- `main.ts` — the whole solver. Run as `node main.ts`; it reads
  `$MAKEFUN_INPUT_DIR` (default `/input`) and writes `$MAKEFUN_OUTPUT_DIR`
  (default `/output`), one `solution.txt` per instance (`#` filled,
  `.` empty).
- `LICENSE` — MIT.

## Limits

One wall budget of 60 s covers the whole set of 10 instances, so the work
budget per puzzle is sized by its grid and capped; an unsolved puzzle is
answered with its partial grid (unknown cells empty) so every instance is
still answered in the stated format.
