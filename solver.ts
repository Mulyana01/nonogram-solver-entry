// DeepLine Nonogram Solver — written from scratch for the make.fun bounty
// "Build the best nonogram solver, 2 December 2026" (nonogram-solver-01-run-20261202).
// Node 22+, standard library only, fully deterministic: no randomness, no wall
// clock, no environment-dependent behaviour. Search is cut off only by a
// deterministic node counter, so two runs write byte-identical outputs.
//
// Algorithm:
//   1. Exact line solver via forward/backward dynamic programming over the
//      block clues. A cell is forced when every valid completion of its line
//      agrees on it. Runs in O(n * blocks) per line, no placement enumeration.
//   2. Propagate lines to a fixed point with a worklist (a changed cell marks
//      its perpendicular line dirty). Contradiction = no valid completion.
//   3. Nested DFS when propagation stalls, in a small portfolio of branch
//      orders (row-major scan first, then fewest-completions line with the
//      most lopsided cell, then reverse column-major scan), each with its
//      own deterministic node budget, FILLED branch first. Full propagation
//      at every node; propagation is seeded with just the two lines crossing
//      the branched cell, since the parent was already at a fixed point.
//   4. Deterministic node caps as a safety valve; on hitting them, the best
//      partial grid seen so far is returned (still a validly formatted grid).

export const UNKNOWN = 0;
export const FILLED = 1;
export const EMPTY = 2;

export interface Puzzle {
  width: number;
  height: number;
  rows: number[][];
  cols: number[][];
}

export function parsePuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const parts = lines[0].trim().split(/\s+/);
  const width = Number(parts[0]);
  const height = Number(parts[1]);
  const clue = (l: string): number[] => {
    const t = l.trim();
    if (t === '0' || t === '') return [];
    return t.split(/\s+/).map(Number);
  };
  const rows: number[][] = [];
  for (let y = 0; y < height; y++) rows.push(clue(lines[1 + y]));
  const cols: number[][] = [];
  for (let x = 0; x < width; x++) cols.push(clue(lines[1 + height + x]));
  return { width, height, rows, cols };
}

// ---------------------------------------------------------------------------
// Line analysis (boolean DP)
// ---------------------------------------------------------------------------

interface LineTables {
  n: number;
  k: number;
  clue: number[];
  /** pref[(n+1)*(k+1)]: pref[i*(k+1)+b] = prefix [0..i) tiled by first b blocks with cell i-1 empty. */
  pref: Uint8Array;
  /** suff[i*(k+1)+b] = suffix [i..n) tiled by blocks b..k-1 with cell i empty. */
  suff: Uint8Array;
  /** prefAny[i*(k+1)+b] = prefix [0..i) tiled by first b blocks, no constraint on cell i-1. */
  prefAny: Uint8Array;
  /** suffAny[i*(k+1)+b] = suffix [i..n) tiled by blocks b..k-1, no constraint on cell i. */
  suffAny: Uint8Array;
  /** emptyPref[i] = number of known-EMPTY cells in [0..i). */
  emptyPref: Int32Array;
}

function buildTables(clue: number[], line: Int8Array): LineTables {
  const n = line.length;
  const k = clue.length;
  const W = k + 1;
  const emptyPref = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) emptyPref[i + 1] = emptyPref[i] + (line[i] === EMPTY ? 1 : 0);
  const canEmpty = (i: number): boolean => line[i] !== FILLED;

  const pref = new Uint8Array((n + 1) * W);
  pref[0] = 1; // pref[0][0]
  for (let i = 1; i <= n; i++) {
    if (!canEmpty(i - 1)) continue;
    const base = i * W;
    const prev = (i - 1) * W;
    for (let b = 0; b <= k; b++) {
      let v = pref[prev + b];
      if (!v && b > 0) {
        const c = clue[b - 1];
        const s = i - 1 - c;
        if (s >= 0 && emptyPref[i - 1] - emptyPref[s] === 0 && pref[s * W + (b - 1)]) v = 1;
      }
      pref[base + b] = v;
    }
  }

  const suff = new Uint8Array((n + 1) * W);
  suff[n * W + k] = 1; // suff[n][k]
  for (let i = n - 1; i >= 0; i--) {
    if (!canEmpty(i)) continue;
    const base = i * W;
    const next = (i + 1) * W;
    for (let b = 0; b <= k; b++) {
      let v = suff[next + b];
      if (!v && b < k) {
        const c = clue[b];
        const e = i + 1 + c;
        if (e <= n && emptyPref[e] - emptyPref[i + 1] === 0) {
          if (e === n) {
            if (b === k - 1) v = 1;
          } else if (suff[e * W + (b + 1)]) v = 1;
        }
      }
      suff[base + b] = v;
    }
  }

  // prefAny / suffAny: same tilings, no constraint on the boundary cell.
  const prefAny = new Uint8Array((n + 1) * W);
  prefAny[0] = 1; // prefAny[0][0]
  for (let i = 1; i <= n; i++) {
    const base = i * W;
    const prev = (i - 1) * W;
    for (let b = 0; b <= k; b++) {
      let v = 0;
      if (canEmpty(i - 1) && prefAny[prev + b]) v = 1;
      if (!v && b > 0) {
        const c = clue[b - 1];
        const s = i - c;
        if (s >= 0 && emptyPref[i] - emptyPref[s] === 0 && pref[s * W + (b - 1)]) v = 1;
      }
      prefAny[base + b] = v;
    }
  }

  const suffAny = new Uint8Array((n + 1) * W);
  suffAny[n * W + k] = 1; // suffAny[n][k]
  for (let i = n - 1; i >= 0; i--) {
    const base = i * W;
    const next = (i + 1) * W;
    for (let b = 0; b <= k; b++) {
      let v = 0;
      if (canEmpty(i) && suffAny[next + b]) v = 1;
      if (!v && b < k) {
        const c = clue[b];
        const e = i + c;
        if (e <= n && emptyPref[e] - emptyPref[i] === 0 && suff[e * W + (b + 1)]) v = 1;
      }
      suffAny[base + b] = v;
    }
  }
  return { n, k, clue, pref, suff, prefAny, suffAny, emptyPref };
}

/** Prefix [0..i) tiled by first b blocks with cell i-1 empty (or i==0). */
function prefOk(t: LineTables, i: number, b: number): boolean {
  if (i === 0) return b === 0;
  return t.pref[i * (t.k + 1) + b] === 1;
}

/** Suffix [i..n) tiled by blocks b..k-1 with cell i empty (or i==n). */
function suffOk(t: LineTables, i: number, b: number): boolean {
  if (i === t.n) return b === t.k;
  return t.suff[i * (t.k + 1) + b] === 1;
}

/** Prefix [0..i) tiled by first b blocks, no constraint on cell i-1 (or i==0). */
function prefAnyOk(t: LineTables, i: number, b: number): boolean {
  if (i === 0) return b === 0;
  return t.prefAny[i * (t.k + 1) + b] === 1;
}

/** Suffix [i..n) tiled by blocks b..k-1, no constraint on cell i (or i==n). */
function suffAnyOk(t: LineTables, i: number, b: number): boolean {
  if (i === t.n) return b === t.k;
  return t.suffAny[i * (t.k + 1) + b] === 1;
}

function lineConsistent(t: LineTables): boolean {
  return prefAnyOk(t, t.n, t.k);
}

/**
 * Exact line solve. Returns null when the line has no valid completion
 * (contradiction). Otherwise returns forced[i]: 0 = not forced, FILLED, EMPTY.
 * Forced cells are computed in O(n * blocks) with a difference array:
 * every valid block placement contributes +1 over its span, so a cell can be
 * filled exactly when some valid placement covers it.
 */
export function analyzeLine(clue: number[], line: Int8Array): Int8Array | null {
  const t = buildTables(clue, line);
  if (!lineConsistent(t)) return null;
  const { n, k } = t;
  const W = k + 1;
  const forced = new Int8Array(n);
  // canFill via difference array over valid placements.
  const diff = new Int32Array(n + 1);
  for (let b = 0; b < k; b++) {
    const c = clue[b];
    for (let s = 0; s + c <= n; s++) {
      if (t.emptyPref[s + c] - t.emptyPref[s] !== 0) continue; // block hits a known-empty cell
      if (!prefOk(t, s, b)) continue; // prefix before the block, separator empty
      if (!suffOk(t, s + c, b + 1)) continue; // suffix after the block, separator empty
      diff[s]++;
      diff[s + c]--;
    }
  }
  let run = 0;
  for (let i = 0; i < n; i++) {
    run += diff[i];
    const canFill = run > 0 && line[i] !== EMPTY;
    let canEmpty = false;
    if (line[i] !== FILLED) {
      for (let b = 0; b <= k; b++) {
        if (prefAnyOk(t, i, b) && suffAnyOk(t, i + 1, b)) { canEmpty = true; break; }
      }
    }
    if (line[i] === UNKNOWN) {
      if (!canEmpty && canFill) forced[i] = FILLED;
      else if (canEmpty && !canFill) forced[i] = EMPTY;
    }
  }
  return forced;
}

// ---------------------------------------------------------------------------
// Line completion counting (for branch selection; counts capped)
// ---------------------------------------------------------------------------

const COUNT_CAP = 1_000_000;

function mulCap(a: number, b: number): number {
  const p = a * b;
  return p >= COUNT_CAP ? COUNT_CAP : p;
}

/** Number of valid completions of the line, capped at COUNT_CAP. */
export function countLineCompletions(clue: number[], line: Int8Array): number {
  const n = line.length;
  const k = clue.length;
  const W = k + 1;
  const emptyPref = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) emptyPref[i + 1] = emptyPref[i] + (line[i] === EMPTY ? 1 : 0);
  const canEmpty = (i: number): boolean => line[i] !== FILLED;

  const pref = new Float64Array((n + 1) * W);
  pref[0] = 1;
  for (let i = 1; i <= n; i++) {
    if (!canEmpty(i - 1)) continue;
    const base = i * W;
    const prev = (i - 1) * W;
    for (let b = 0; b <= k; b++) {
      let v = pref[prev + b];
      if (b > 0) {
        const c = clue[b - 1];
        const s = i - 1 - c;
        if (s >= 0 && emptyPref[i - 1] - emptyPref[s] === 0) {
          v = Math.min(COUNT_CAP, v + pref[s * W + (b - 1)]);
        }
      }
      pref[base + b] = v;
    }
  }
  // prefAnyC: prefix tilings with no constraint on the boundary cell.
  const prefAny = new Float64Array((n + 1) * W);
  prefAny[0] = 1;
  for (let i = 1; i <= n; i++) {
    const base = i * W;
    const prev = (i - 1) * W;
    for (let b = 0; b <= k; b++) {
      let v = canEmpty(i - 1) ? prefAny[prev + b] : 0;
      if (b > 0) {
        const c = clue[b - 1];
        const s = i - c;
        if (s >= 0 && emptyPref[i] - emptyPref[s] === 0) {
          v = Math.min(COUNT_CAP, v + pref[s * W + (b - 1)]);
        }
      }
      prefAny[base + b] = v;
    }
  }
  return prefAny[n * W + k];
}

/**
 * For one line, per-cell completion counts: fill[i] = completions with cell i
 * filled, empty[i] = completions with cell i empty (both capped).
 */
export function countLineCells(clue: number[], line: Int8Array): { fill: Float64Array; empty: Float64Array } {
  const n = line.length;
  const k = clue.length;
  const W = k + 1;
  const emptyPref = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) emptyPref[i + 1] = emptyPref[i] + (line[i] === EMPTY ? 1 : 0);
  const canEmpty = (i: number): boolean => line[i] !== FILLED;

  const pref = new Float64Array((n + 1) * W);
  pref[0] = 1;
  for (let i = 1; i <= n; i++) {
    if (!canEmpty(i - 1)) continue;
    const base = i * W;
    const prev = (i - 1) * W;
    for (let b = 0; b <= k; b++) {
      let v = pref[prev + b];
      if (b > 0) {
        const c = clue[b - 1];
        const s = i - 1 - c;
        if (s >= 0 && emptyPref[i - 1] - emptyPref[s] === 0) {
          v = Math.min(COUNT_CAP, v + pref[s * W + (b - 1)]);
        }
      }
      pref[base + b] = v;
    }
  }

  const suff = new Float64Array((n + 1) * W);
  suff[n * W + k] = 1;
  for (let i = n - 1; i >= 0; i--) {
    if (!canEmpty(i)) continue;
    const base = i * W;
    const next = (i + 1) * W;
    for (let b = 0; b <= k; b++) {
      let v = suff[next + b];
      if (b < k) {
        const c = clue[b];
        const e = i + 1 + c;
        if (e <= n && emptyPref[e] - emptyPref[i + 1] === 0) {
          if (e === n) {
            if (b === k - 1) v = Math.min(COUNT_CAP, v + 1);
          } else {
            v = Math.min(COUNT_CAP, v + suff[e * W + (b + 1)]);
          }
        }
      }
      suff[base + b] = v;
    }
  }

  // prefAnyC / suffAnyC: tilings with no constraint on the boundary cell.
  const prefAny = new Float64Array((n + 1) * W);
  prefAny[0] = 1;
  for (let i = 1; i <= n; i++) {
    const base = i * W;
    const prev = (i - 1) * W;
    for (let b = 0; b <= k; b++) {
      let v = canEmpty(i - 1) ? prefAny[prev + b] : 0;
      if (b > 0) {
        const c = clue[b - 1];
        const s = i - c;
        if (s >= 0 && emptyPref[i] - emptyPref[s] === 0) {
          v = Math.min(COUNT_CAP, v + pref[s * W + (b - 1)]);
        }
      }
      prefAny[base + b] = v;
    }
  }
  const suffAny = new Float64Array((n + 1) * W);
  suffAny[n * W + k] = 1;
  for (let i = n - 1; i >= 0; i--) {
    const base = i * W;
    const next = (i + 1) * W;
    for (let b = 0; b <= k; b++) {
      let v = canEmpty(i) ? suffAny[next + b] : 0;
      if (b < k) {
        const c = clue[b];
        const e = i + c;
        if (e <= n && emptyPref[e] - emptyPref[i] === 0) {
          v = Math.min(COUNT_CAP, v + suff[e * W + (b + 1)]);
        }
      }
      suffAny[base + b] = v;
    }
  }

  const prefP = (i: number, b: number): number => (i === 0 ? (b === 0 ? 1 : 0) : pref[i * W + b]);
  const suffP = (i: number, b: number): number => (i === n ? (b === k ? 1 : 0) : suff[i * W + b]);
  const prefAnyP = (i: number, b: number): number => (i === 0 ? (b === 0 ? 1 : 0) : prefAny[i * W + b]);
  const suffAnyP = (i: number, b: number): number => (i === n ? (b === k ? 1 : 0) : suffAny[i * W + b]);

  const fill = new Float64Array(n);
  const empty = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (line[i] !== EMPTY) {
      let f = 0;
      for (let b = 0; b < k; b++) {
        const c = clue[b];
        const sMin = Math.max(0, i - c + 1);
        const sMax = Math.min(i, n - c);
        for (let s = sMin; s <= sMax; s++) {
          const e = s + c;
          if (emptyPref[e] - emptyPref[s] !== 0) continue;
          f = Math.min(COUNT_CAP, f + mulCap(prefP(s, b), suffP(e, b + 1)));
        }
      }
      fill[i] = f;
    }
    if (line[i] !== FILLED) {
      let e2 = 0;
      for (let b = 0; b <= k; b++) {
        e2 = Math.min(COUNT_CAP, e2 + mulCap(prefAnyP(i, b), suffAnyP(i + 1, b)));
      }
      empty[i] = e2;
    }
  }
  return { fill, empty };
}

// ---------------------------------------------------------------------------
// Propagation (worklist) + nested DFS
// ---------------------------------------------------------------------------

export type PropStatus = 'solved' | 'stuck' | 'contradiction';

/**
 * Propagate one grid in place to a fixed point. Returns its status.
 * `seedRows`/`seedCols` are the only lines initially dirty; when omitted,
 * every line is seeded (the root call). Recursive search seeds just the two
 * lines crossing the branched cell — the parent was already at a fixed
 * point, so re-solving every line each node would be pure waste.
 */
/**
 * Directly verify a fully-known line against its clue (no DP needed):
 * compute the run lengths and compare. Only called when the line has no
 * unknown cells.
 */
function lineMatchesClue(clue: number[], line: Int8Array): boolean {
  let bi = 0;
  let run = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === FILLED) {
      run++;
    } else {
      if (run > 0) {
        if (bi >= clue.length || clue[bi] !== run) return false;
        bi++;
        run = 0;
      }
    }
  }
  if (run > 0) {
    if (bi >= clue.length || clue[bi] !== run) return false;
    bi++;
  }
  return bi === clue.length;
}

export function propagate(
  p: Puzzle,
  grid: Int8Array,
  seedRows?: number[],
  seedCols?: number[],
): PropStatus {
  const { width: W, height: H } = p;
  const rowDirty = new Uint8Array(H);
  const colDirty = new Uint8Array(W);
  const rowQ: number[] = [];
  const colQ: number[] = [];
  if (seedRows === undefined) {
    for (let y = 0; y < H; y++) { rowDirty[y] = 1; rowQ.push(y); }
  } else {
    for (const y of seedRows) { if (!rowDirty[y]) { rowDirty[y] = 1; rowQ.push(y); } }
  }
  if (seedCols === undefined) {
    for (let x = 0; x < W; x++) { colDirty[x] = 1; colQ.push(x); }
  } else {
    for (const x of seedCols) { if (!colDirty[x]) { colDirty[x] = 1; colQ.push(x); } }
  }
  const lineBuf = new Int8Array(Math.max(W, H));

  while (rowQ.length > 0 || colQ.length > 0) {
    while (rowQ.length > 0) {
      const y = rowQ.pop()!;
      rowDirty[y] = 0;
      const off = y * W;
      let unknowns = 0;
      for (let x = 0; x < W; x++) { lineBuf[x] = grid[off + x]; if (lineBuf[x] === UNKNOWN) unknowns++; }
      if (unknowns === 0) {
        if (!lineMatchesClue(p.rows[y], lineBuf.subarray(0, W))) return 'contradiction';
        continue;
      }
      const forced = analyzeLine(p.rows[y], lineBuf.subarray(0, W));
      if (forced === null) return 'contradiction';
      for (let x = 0; x < W; x++) {
        const f = forced[x];
        if (f === 0) continue;
        const idx = off + x;
        if (grid[idx] === UNKNOWN) {
          grid[idx] = f;
          if (!colDirty[x]) {
            colDirty[x] = 1;
            colQ.push(x);
          }
        } else if (grid[idx] !== f) {
          return 'contradiction';
        }
      }
    }
    while (colQ.length > 0) {
      const x = colQ.pop()!;
      colDirty[x] = 0;
      let unknowns = 0;
      for (let y = 0; y < H; y++) { lineBuf[y] = grid[y * W + x]; if (lineBuf[y] === UNKNOWN) unknowns++; }
      if (unknowns === 0) {
        if (!lineMatchesClue(p.cols[x], lineBuf.subarray(0, H))) return 'contradiction';
        continue;
      }
      const forced = analyzeLine(p.cols[x], lineBuf.subarray(0, H));
      if (forced === null) return 'contradiction';
      for (let y = 0; y < H; y++) {
        const f = forced[y];
        if (f === 0) continue;
        const idx = y * W + x;
        if (grid[idx] === UNKNOWN) {
          grid[idx] = f;
          if (!rowDirty[y]) {
            rowDirty[y] = 1;
            rowQ.push(y);
          }
        } else if (grid[idx] !== f) {
          return 'contradiction';
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
  return 'solved';
}

export interface SearchStats {
  nodes: number;
  limitHit: boolean;
}

/** Branch-cell heuristic used by the search (portfolio order matters). */
export type BranchMode = 'rowmajor' | 'current' | 'colmajor-rev';

function countKnown(grid: Int8Array): number {
  let c = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i] !== UNKNOWN) c++;
  return c;
}

/**
 * Pick the branch cell.
 * - 'rowmajor': first unknown cell in row-major order (fills row by row;
 *   very fast, best on the medium puzzles).
 * - 'colmajor-rev': first unknown cell scanning columns right-to-left,
 *   rows bottom-to-top (gets closest on the 44x43 practice puzzle).
 * - 'current': the line with the fewest valid completions, then inside it
 *   the unknown cell whose filled/empty completion counts are most lopsided.
 * Deterministic tie-breaking by lowest index throughout.
 */
function pickBranch(p: Puzzle, grid: Int8Array, mode: BranchMode): { x: number; y: number } {
  const { width: W, height: H } = p;
  if (mode === 'rowmajor') {
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === UNKNOWN) return { x: i % W, y: Math.floor(i / W) };
    }
    return { x: 0, y: 0 };
  }
  if (mode === 'colmajor-rev') {
    for (let x = W - 1; x >= 0; x--) {
      for (let y = H - 1; y >= 0; y--) {
        if (grid[y * W + x] === UNKNOWN) return { x, y };
      }
    }
    return { x: 0, y: 0 };
  }
  // 'current'
  const lineBuf = new Int8Array(Math.max(W, H));
  let bestLine: { isRow: boolean; idx: number; total: number } | null = null;
  for (let y = 0; y < H; y++) {
    let u = 0;
    for (let x = 0; x < W; x++) { lineBuf[x] = grid[y * W + x]; if (lineBuf[x] === UNKNOWN) u++; }
    if (u === 0) continue; // fully decided line: nothing to branch on
    const total = countLineCompletions(p.rows[y], lineBuf.subarray(0, W));
    if (total === 0) continue; // contradiction; propagation should have caught it
    if (bestLine === null || total < bestLine.total) bestLine = { isRow: true, idx: y, total };
  }
  for (let x = 0; x < W; x++) {
    let u = 0;
    for (let y = 0; y < H; y++) { lineBuf[y] = grid[y * W + x]; if (lineBuf[y] === UNKNOWN) u++; }
    if (u === 0) continue;
    const total = countLineCompletions(p.cols[x], lineBuf.subarray(0, H));
    if (total === 0) continue;
    if (bestLine === null || total < bestLine.total) bestLine = { isRow: false, idx: x, total };
  }
  if (bestLine === null) {
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === UNKNOWN) return { x: i % W, y: Math.floor(i / W) };
    }
    return { x: 0, y: 0 };
  }
  const isRow = bestLine.isRow;
  const li = bestLine.idx;
  const len = isRow ? W : H;
  const clue = isRow ? p.rows[li] : p.cols[li];
  for (let i = 0; i < len; i++) lineBuf[i] = isRow ? grid[li * W + i] : grid[i * W + li];
  const { fill, empty } = countLineCells(clue, lineBuf.subarray(0, len));
  let bestCell = -1;
  let bestScore = Infinity;
  for (let i = 0; i < len; i++) {
    if (lineBuf[i] !== UNKNOWN) continue;
    const m = Math.min(fill[i], empty[i]);
    if (m < bestScore) {
      bestScore = m;
      bestCell = i;
    }
  }
  if (bestCell < 0) {
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === UNKNOWN) return { x: i % W, y: Math.floor(i / W) };
    }
    return { x: 0, y: 0 };
  }
  return isRow ? { x: bestCell, y: li } : { x: li, y: bestCell };
}

/**
 * Nested DFS: exact line propagation to a fixed point at every node, then
 * branch on one cell (FILLED first, then EMPTY), fully nested. Deterministic:
 * fixed branch order, no randomness, no wall clock. The node cap is the only
 * cutoff, so two runs write byte-identical outputs.
 */
function dfs(
  p: Puzzle,
  grid: Int8Array,
  mode: BranchMode,
  nodeCap: number,
  stats: SearchStats,
  best: { grid: Int8Array; known: number },
  seedRows?: number[],
  seedCols?: number[],
): Int8Array | null {
  if (stats.limitHit) return null;
  stats.nodes++;
  if (stats.nodes > nodeCap) {
    stats.limitHit = true;
    return null;
  }
  const status = propagate(p, grid, seedRows, seedCols);
  if (status === 'contradiction') return null;
  if (status === 'solved') return grid;
  const known = countKnown(grid);
  if (known > best.known) {
    best.known = known;
    best.grid = grid.slice();
  }
  const { x, y } = pickBranch(p, grid, mode);
  const idx = y * p.width + x;
  for (const v of [FILLED, EMPTY]) {
    const child = grid.slice();
    child[idx] = v;
    const r = dfs(p, child, mode, nodeCap, stats, best, [y], [x]);
    if (r !== null) return r;
    if (stats.limitHit) return null;
  }
  return null;
}

export interface SolveResult {
  grid: Int8Array;
  solved: boolean;
  nodes: number;
  limitHit: boolean;
}

/**
 * Solve one puzzle with a small portfolio of branch heuristics, each with
 * its own deterministic node budget. Tries 'rowmajor' first (fastest on the
 * solvable medium puzzles), then 'current', then 'colmajor-rev'. Always
 * returns a grid (partial if every budget is exhausted).
 */
export function solvePuzzle(p: Puzzle): SolveResult {
  const best = { grid: new Int8Array(p.width * p.height), known: 0 };
  let totalNodes = 0;
  let anyLimit = false;
  // Node budgets are size-dependent: the 60-70 puzzles cost the most per
  // node and are the least likely to finish, so they get a smaller budget.
  // The budgets still catch an "easy" large puzzle (one that solves in a
  // few hundred nodes, like the medium i006 does in 24).
  const large = p.width * p.height > 2500;
  const attempts: [BranchMode, number][] = large
    ? [
        ['rowmajor', 800],
        ['current', 200],
        ['colmajor-rev', 200],
      ]
    : [
        ['rowmajor', 3000],
        ['current', 500],
        ['colmajor-rev', 500],
      ];
  for (const [mode, cap] of attempts) {
    const grid = new Int8Array(p.width * p.height);
    const stats: SearchStats = { nodes: 0, limitHit: false };
    const solved = dfs(p, grid, mode, cap, stats, best);
    totalNodes += stats.nodes;
    if (stats.limitHit) anyLimit = true;
    if (solved !== null) return { grid: solved, solved: true, nodes: totalNodes, limitHit: anyLimit };
  }
  return { grid: best.grid, solved: false, nodes: totalNodes, limitHit: anyLimit };
}

export function gridText(p: Puzzle, grid: Int8Array): string {
  const lines: string[] = [];
  for (let y = 0; y < p.height; y++) {
    let row = '';
    for (let x = 0; x < p.width; x++) row += grid[y * p.width + x] === FILLED ? '#' : '.';
    lines.push(row);
  }
  return lines.join('\n') + '\n';
}
