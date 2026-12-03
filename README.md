# DeepLine Nonogram Solver

Entry for the make.fun bounty **["Build the best nonogram solver, 2 December 2026"](https://make.fun/bounty/nonogram-solver-01-run-20261202)**.

[![Bounty](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![Rank](https://make.fun/badge/nonogram-solver-01-run-20261202/Mulyana01/nonogram-solver-entry/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![Reward](https://make.fun/badge/nonogram-solver-01-run-20261202/Mulyana01/nonogram-solver-entry/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)

## How it works

A single TypeScript program (`main.ts` + `solver.ts`, Node 22, standard library
only, no dependencies, no network):

1. **Exact line solver** — forward/backward dynamic programming over each row
   and column's block clues. A cell is forced when every valid completion of
   its line agrees on it. Runs in O(n · blocks) per line, no placement
   enumeration.
2. **Propagation to a fixed point** — a worklist re-solves only the lines
   touched by a newly decided cell, until no line changes or a contradiction
   appears.
3. **Nested DFS when propagation stalls** — branches on the unknown cell of
   the line with the fewest valid completions (counted by the same DP),
   choosing the cell whose filled/empty completion counts are most lopsided,
   FILLED branch first, with full propagation at every node. The house
   baseline only guesses shallowly (depth 0); DeepLine searches nested, which
   is what the generator's non-line-solvable puzzles need.
4. **Deterministic safety valve** — search is cut off only by a deterministic
   node counter (never the wall clock), so two runs write byte-identical
   outputs.

## Run

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=<input-dir> MAKEFUN_OUTPUT_DIR=out node main.ts
```

Each `solution.txt` holds one line per row of `#` (filled) / `.` (empty).

## License

MIT — see [LICENSE](LICENSE).
