// DeepLine Nonogram Solver — entry for make.fun bounty
// "Build the best nonogram solver, 2 December 2026" (nonogram-solver-01-run-20261202).
//
// Reads every puzzle under MAKEFUN_INPUT_DIR/<id>/puzzle.txt and writes
// MAKEFUN_OUTPUT_DIR/<id>/solution.txt ('#' filled, '.' empty).
// Node 22+, standard library only. Fully deterministic: no randomness, no
// wall clock, no environment-dependent behaviour.
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gridText, parsePuzzle, solvePuzzle } from './solver.ts';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

for (const id of readdirSync(I).sort()) {
  let st;
  try {
    st = statSync(join(I, id));
  } catch {
    continue;
  }
  if (!st.isDirectory()) continue;
  const puzzle = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const { grid } = solvePuzzle(puzzle);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(puzzle, grid));
}
