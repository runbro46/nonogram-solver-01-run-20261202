// Nonogram solver: exact line solving (DP) to a fixed point, then depth-first
// search branching on whole line placements. Deterministic: fixed orders and a
// fixed work budget (counted in line solves), no clock, no randomness, so two
// runs on the same set write byte-identical answers.
//
// Usage: node main.ts, reading $MAKEFUN_INPUT_DIR (default /input) and writing
// $MAKEFUN_OUTPUT_DIR (default /output). Each instance answers solution.txt:
// '#' filled, '.' empty, one line a row.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// ---------------------------------------------------------------- parsing

function readPuzzle(text) {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  const rows = lines.slice(1, 1 + height).map(clue);
  const cols = lines.slice(1 + height, 1 + height + width).map(clue);
  return { width, height, rows, cols };
}

// ---------------------------------------------------------------- line DP
//
// solveLine(line, clue, out, S): every arrangement of the blocks consistent
// with the line, weighed. Writes the cells every arrangement agrees on into
// out and answers true, or false when no arrangement fits. S is scratch
// (reused tables, sized for the longest line / most blocks of the puzzle).

function makeScratch(maxL, maxK) {
  return {
    fwd: new Uint8Array((maxK + 1) * (maxL + 1)),
    bwd: new Uint8Array((maxK + 1) * (maxL + 2)),
    canEmpty: new Uint8Array(maxL),
    fillMark: new Int32Array(maxL + 1),
    emptyBefore: new Int32Array(maxL + 1),
    filledBefore: new Int32Array(maxL + 1),
  };
}

// fwd/bwd tables for one line; shared by solveLine and placement counting.
function lineTables(line, clue, S) {
  const L = line.length;
  const k = clue.length;
  const { fwd, bwd, emptyBefore, filledBefore } = S;
  emptyBefore[0] = 0;
  filledBefore[0] = 0;
  for (let i = 0; i < L; i++) {
    emptyBefore[i + 1] = emptyBefore[i] + (line[i] === EMPTY ? 1 : 0);
    filledBefore[i + 1] = filledBefore[i] + (line[i] === FILLED ? 1 : 0);
  }
  const noEmpty = (a, b) => emptyBefore[b] - emptyBefore[a] === 0;
  const noFilled = (a, b) => filledBefore[b] - filledBefore[a] === 0;
  const W1 = L + 1;
  for (let i = 0; i <= L; i++) fwd[i] = noFilled(0, i) ? 1 : 0;
  // Boundary cells the recurrences read but never write (scratch is reused,
  // so stale values from an earlier line would leak in): no block fits in
  // zero cells.
  for (let j = 1; j <= k; j++) fwd[j * W1] = 0;
  for (let j = 1; j <= k; j++) {
    const len = clue[j - 1];
    const base = j * W1;
    const prev = (j - 1) * W1;
    for (let i = 1; i <= L; i++) {
      let ok = fwd[base + i - 1] === 1 && line[i - 1] !== FILLED;
      const s = i - len;
      if (!ok && s >= 0 && noEmpty(s, i)) {
        if (j === 1) ok = fwd[s] === 1;
        else ok = s >= 1 && line[s - 1] !== FILLED && fwd[prev + s - 1] === 1;
      }
      fwd[base + i] = ok ? 1 : 0;
    }
  }
  if (fwd[k * W1 + L] !== 1) return null;
  const W2 = L + 2;
  for (let i = 0; i <= L; i++) bwd[k * W2 + i] = noFilled(i, L) ? 1 : 0;
  // Same boundary fix: blocks still left cannot fit in zero cells.
  for (let j = 0; j < k; j++) bwd[j * W2 + L] = 0;
  for (let j = k - 1; j >= 0; j--) {
    const len = clue[j];
    const base = j * W2;
    const next = (j + 1) * W2;
    for (let i = L - 1; i >= 0; i--) {
      let ok = line[i] !== FILLED && bwd[base + i + 1] === 1;
      const e = i + len;
      if (!ok && e <= L && noEmpty(i, e)) {
        if (j === k - 1) ok = bwd[k * W2 + e] === 1;
        else ok = e < L && line[e] !== FILLED && bwd[next + e + 1] === 1;
      }
      bwd[base + i] = ok ? 1 : 0;
    }
  }
  return { L, k, W1, W2, noEmpty, noFilled };
}

function solveLine(line, clue, out, S) {
  const t = lineTables(line, clue, S);
  if (t === null) return false;
  const { L, k, W1, W2 } = t;
  const { fwd, bwd, canEmpty, fillMark } = S;
  canEmpty.fill(0, 0, L);
  fillMark.fill(0, 0, L + 1);
  for (let c = 0; c < L; c++) {
    if (line[c] === FILLED) continue;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W1 + c] === 1 && bwd[j * W2 + c + 1] === 1) {
        canEmpty[c] = 1;
        break;
      }
    }
  }
  for (let j = 0; j < k; j++) {
    const len = clue[j];
    for (let s = 0; s + len <= L; s++) {
      if (!t.noEmpty(s, s + len)) continue;
      const left = j === 0
        ? fwd[s] === 1
        : s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] === 1;
      if (!left) continue;
      const e = s + len;
      const right = j === k - 1
        ? bwd[k * W2 + e] === 1
        : e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      if (!right) continue;
      fillMark[s]++;
      fillMark[e]--;
    }
  }
  let run = 0;
  for (let c = 0; c < L; c++) {
    run += fillMark[c];
    const f = run > 0;
    const e = canEmpty[c] === 1;
    if (!f && !e) return false;
    out[c] = f && e ? UNKNOWN : f ? FILLED : EMPTY;
  }
  return true;
}

// ------------------------------------------------------- placement counting
//
// Count the consistent placements of a line, capped at `cap`. Same tables as
// solveLine; a placement is a full FILLED/EMPTY assignment of the line.

function countPlacements(line, clue, S, cap) {
  const t = lineTables(line, clue, S);
  if (t === null) return 0;
  const { L, k, W1, W2, noEmpty, noFilled } = t;
  const { fwd, bwd } = S;
  let count = 0;
  const rec = (j, pos) => {
    if (count >= cap) return;
    if (j === k) {
      // pos can be L + 1 when the last block ends exactly at the line's
      // end; nothing is left to check then.
      if (pos >= L || noFilled(pos, L)) count++;
      return;
    }
    const len = clue[j];
    for (let s = pos; s + len <= L; s++) {
      if (count >= cap) return;
      if (!noFilled(pos, s)) break;
      if (!noEmpty(s, s + len)) continue;
      const startOk = j === 0
        ? fwd[s] === 1
        : s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] === 1;
      if (!startOk) continue;
      const e = s + len;
      const endOk = j === k - 1
        ? bwd[k * W2 + e] === 1
        : e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      if (!endOk) continue;
      rec(j + 1, e + 1);
    }
  };
  rec(0, 0);
  return count;
}

// Enumerate the consistent placements of a line (at most `cap` of them), each
// as an Int8Array of FILLED/EMPTY, in a fixed order.
function enumPlacements(line, clue, S, cap) {
  const t = lineTables(line, clue, S);
  const out = [];
  if (t === null) return out;
  const { L, k, W1, W2, noEmpty, noFilled } = t;
  const { fwd, bwd } = S;
  const cur = new Int8Array(L).fill(EMPTY);
  const rec = (j, pos) => {
    if (out.length >= cap) return;
    if (j === k) {
      // pos can be L + 1 when the last block ends exactly at the line's
      // end; nothing is left to check then.
      if (pos >= L || noFilled(pos, L)) out.push(cur.slice());
      return;
    }
    const len = clue[j];
    for (let s = pos; s + len <= L; s++) {
      if (out.length >= cap) return;
      if (!noFilled(pos, s)) break;
      if (!noEmpty(s, s + len)) continue;
      const startOk = j === 0
        ? fwd[s] === 1
        : s >= 1 && line[s - 1] !== FILLED && fwd[j * W1 + s - 1] === 1;
      if (!startOk) continue;
      const e = s + len;
      const endOk = j === k - 1
        ? bwd[k * W2 + e] === 1
        : e < L && line[e] !== FILLED && bwd[(j + 1) * W2 + e + 1] === 1;
      if (!endOk) continue;
      for (let c = s; c < e; c++) cur[c] = FILLED;
      rec(j + 1, e + 1);
      for (let c = s; c < e; c++) cur[c] = EMPTY;
    }
  };
  rec(0, 0);
  return out;
}

// ---------------------------------------------------------------- propagate

function lineClueOf(cells) {
  const out = [];
  let run = 0;
  for (const c of cells) {
    if (c === FILLED) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

function verify(puzzle, grid) {
  const { width: W, height: H, rows, cols } = puzzle;
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  for (let y = 0; y < H; y++) {
    if (!same(lineClueOf(grid.subarray(y * W, (y + 1) * W)), rows[y])) return false;
  }
  for (let x = 0; x < W; x++) {
    if (!same(lineClueOf(Array.from({ length: H }, (_, y) => grid[y * W + x])), cols[x])) return false;
  }
  return true;
}

// Line solving to a fixed point. Returns 'solved' | 'stuck' | 'contradiction'.
// budget.work counts the line solves; hitting budget.limit stops as 'stuck'.
// When `changed` is given, every cell index written is pushed into it (each
// cell is written at most once, so no duplicates).
function propagate(puzzle, grid, S, budget, dirtyRows, dirtyCols, changed) {
  const { width: W, height: H, rows, cols } = puzzle;
  const rowDirty = dirtyRows ?? new Uint8Array(H).fill(1);
  const colDirty = dirtyCols ?? new Uint8Array(W).fill(1);
  const rowBuf = new Int8Array(W);
  const rowOut = new Int8Array(W);
  const colBuf = new Int8Array(H);
  const colOut = new Int8Array(H);
  for (let more = true; more;) {
    more = false;
    for (let y = 0; y < H; y++) {
      if (!rowDirty[y]) continue;
      rowDirty[y] = 0;
      let unknown = 0;
      for (let x = 0; x < W; x++) {
        rowBuf[x] = grid[y * W + x];
        if (rowBuf[x] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      if (++budget.work > budget.limit) return 'stuck';
      if (!solveLine(rowBuf, rows[y], rowOut, S)) return 'contradiction';
      for (let x = 0; x < W; x++) {
        if (rowOut[x] !== rowBuf[x]) {
          grid[y * W + x] = rowOut[x];
          if (changed) changed.push(y * W + x);
          colDirty[x] = 1;
          more = true;
        }
      }
    }
    for (let x = 0; x < W; x++) {
      if (!colDirty[x]) continue;
      colDirty[x] = 0;
      let unknown = 0;
      for (let y = 0; y < H; y++) {
        colBuf[y] = grid[y * W + x];
        if (colBuf[y] === UNKNOWN) unknown++;
      }
      if (unknown === 0) continue;
      if (++budget.work > budget.limit) return 'stuck';
      if (!solveLine(colBuf, cols[x], colOut, S)) return 'contradiction';
      for (let y = 0; y < H; y++) {
        if (colOut[y] !== colBuf[y]) {
          grid[y * W + x] = colOut[y];
          if (changed) changed.push(y * W + x);
          rowDirty[y] = 1;
          more = true;
        }
      }
    }
  }
  for (let i = 0; i < grid.length; i++) if (grid[i] === UNKNOWN) return 'stuck';
  return verify(puzzle, grid) ? 'solved' : 'contradiction';
}

// ------------------------------------------------------------------- search

// The branch line: the row or column with the fewest consistent placements
// (at least 2 after propagation). Ties break by fixed order: rows top to
// bottom, then columns left to right. Returns {isRow, index, count}, or null
// when no line has under 33 placements or the budget ran out.
function pickBranch(puzzle, grid, S, budget) {
  const { width: W, height: H, rows, cols } = puzzle;
  const lineBuf = new Int8Array(Math.max(W, H));
  let best = null;
  let bestCount = 33;
  for (let y = 0; y < H; y++) {
    let unknown = 0;
    for (let x = 0; x < W; x++) {
      lineBuf[x] = grid[y * W + x];
      if (lineBuf[x] === UNKNOWN) unknown++;
    }
    if (unknown === 0) continue;
    if (++budget.work > budget.limit) return null;
    const n = countPlacements(lineBuf.subarray(0, W), rows[y], S, 33);
    if (n >= 2 && n < bestCount) {
      bestCount = n;
      best = { isRow: true, index: y, count: n };
      if (n === 2) return best;
    }
  }
  for (let x = 0; x < W; x++) {
    let unknown = 0;
    for (let y = 0; y < H; y++) {
      lineBuf[y] = grid[y * W + x];
      if (lineBuf[y] === UNKNOWN) unknown++;
    }
    if (unknown === 0) continue;
    if (++budget.work > budget.limit) return null;
    const n = countPlacements(lineBuf.subarray(0, H), cols[x], S, 33);
    if (n >= 2 && n < bestCount) {
      bestCount = n;
      best = { isRow: false, index: x, count: n };
      if (n === 2) return best;
    }
  }
  return best;
}

// The unknown cell to branch on: the first unknown cell of the line with
// the fewest unknown cells (rows first, then columns, in fixed order).
function branchCell(puzzle, grid) {
  const { width: W, height: H } = puzzle;
  let best = -1;
  let bestCount = Infinity;
  for (let y = 0; y < H; y++) {
    let n = 0;
    let first = -1;
    for (let x = 0; x < W; x++) {
      if (grid[y * W + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * W + x;
      }
    }
    if (n > 0 && n < bestCount) {
      bestCount = n;
      best = first;
    }
  }
  for (let x = 0; x < W; x++) {
    let n = 0;
    let first = -1;
    for (let y = 0; y < H; y++) {
      if (grid[y * W + x] === UNKNOWN) {
        n++;
        if (first < 0) first = y * W + x;
      }
    }
    if (n > 0 && n < bestCount) {
      bestCount = n;
      best = first;
    }
  }
  return best;
}

// Probing: line solving, then each unknown cell tried filled and empty; a
// value that contradicts is ruled out (the other value is set, with all its
// consequences), and the cells both trials agree on are set. Repeats until a
// full pass moves nothing. Stops at the work cap `cap` (or the budget limit)
// with 'stuck'. The grid is changed in place. Returns 'solved' | 'stuck' |
// 'contradiction'.
function probe(puzzle, grid, S, budget, cap) {
  const { width: W, height: H } = puzzle;
  const seen = new Uint32Array(grid.length);
  let stamp = 0;
  const trial = (cell, value) => {
    const g = grid.slice();
    g[cell] = value;
    const dr = new Uint8Array(H);
    const dc = new Uint8Array(W);
    dr[(cell / W) | 0] = 1;
    dc[cell % W] = 1;
    const changed = [cell];
    const st = propagate(puzzle, g, S, budget, dr, dc, changed);
    return { grid: g, status: st, changed };
  };
  let st = propagate(puzzle, grid, S, budget);
  if (st !== 'stuck' || budget.work >= cap) return st;
  for (let moved = true; moved;) {
    moved = false;
    for (let cell = 0; cell < grid.length; cell++) {
      if (grid[cell] !== UNKNOWN) continue;
      if (budget.work >= cap) return 'stuck';
      const a = trial(cell, FILLED);
      if (a.status === 'solved') {
        grid.set(a.grid);
        return 'solved';
      }
      if (budget.work >= cap) return 'stuck';
      const b = trial(cell, EMPTY);
      if (b.status === 'solved' && a.status === 'contradiction') {
        grid.set(b.grid);
        return 'solved';
      }
      if (a.status === 'contradiction' && b.status === 'contradiction') {
        return 'contradiction';
      }
      let changed = false;
      if (a.status === 'contradiction') {
        grid.set(b.grid);
        changed = true;
      } else if (b.status === 'contradiction') {
        grid.set(a.grid);
        changed = true;
      } else {
        // Cells both trials agree on: only cells either trial moved can
        // agree (the rest stayed unknown in both). Check the intersection.
        stamp++;
        for (const i of a.changed) seen[i] = stamp;
        for (const i of b.changed) {
          if (seen[i] === stamp && grid[i] === UNKNOWN && a.grid[i] !== UNKNOWN && a.grid[i] === b.grid[i]) {
            grid[i] = a.grid[i];
            changed = true;
          }
        }
        if (changed) {
          const r = propagate(puzzle, grid, S, budget);
          if (r !== 'stuck') return r;
        }
      }
      if (changed) moved = true;
    }
  }
  return 'stuck';
}

function solveOne(puzzle) {
  const { width: W, height: H } = puzzle;
  const maxL = Math.max(W, H);
  const maxK = Math.max(
    ...puzzle.rows.map((r) => r.length),
    ...puzzle.cols.map((c) => c.length),
    1,
  );
  const S = makeScratch(maxL, maxK);
  const cells = W * H;
  // Work budget by size, and probing cap by size. Small grids are solved by
  // placement branching in a few hundred line solves; medium grids are
  // cracked by probing; the big grids resist every technique tried so far,
  // so they get a small budget (enough to answer them in format) and the
  // whole set stays well inside the 60 s wall, even on a slower machine.
  // (One line solve costs ~25 us here, so 100k work is ~2.5 s.)
  const limit = cells < 1000 ? 150000 : cells < 2500 ? 400000 : 100000;
  const probeCap = cells < 1000 ? 0 : cells < 2500 ? 250000 : 30000;
  const budget = { work: 0, limit };
  const grid = new Int8Array(cells);

  const dfs = (g) => {
    if (budget.work > budget.limit) return null;
    const st = propagate(puzzle, g, S, budget);
    if (st === 'solved') return g;
    if (st === 'contradiction' || budget.work > budget.limit) return null;
    // Branch on whole line placements when a line is nearly pinned down;
    // otherwise branch on a single cell.
    const branch = pickBranch(puzzle, g, S, budget);
    if (branch !== null && branch.count <= 16) {
      const { width, height } = puzzle;
      const lineBuf = new Int8Array(Math.max(width, height));
      let placements;
      if (branch.isRow) {
        for (let x = 0; x < width; x++) lineBuf[x] = g[branch.index * width + x];
        placements = enumPlacements(
          lineBuf.subarray(0, width), puzzle.rows[branch.index], S, 256,
        );
        for (const p of placements) {
          const next = g.slice();
          for (let x = 0; x < width; x++) next[branch.index * width + x] = p[x];
          const r = dfs(next);
          if (r !== null) return r;
          if (budget.work > budget.limit) return null;
        }
      } else {
        for (let y = 0; y < height; y++) lineBuf[y] = g[y * width + branch.index];
        placements = enumPlacements(
          lineBuf.subarray(0, height), puzzle.cols[branch.index], S, 256,
        );
        for (const p of placements) {
          const next = g.slice();
          for (let y = 0; y < height; y++) next[y * width + branch.index] = p[y];
          const r = dfs(next);
          if (r !== null) return r;
          if (budget.work > budget.limit) return null;
        }
      }
      return null;
    }
    if (budget.work > budget.limit) return null;
    const cell = branchCell(puzzle, g);
    if (cell < 0) return null;
    for (const v of [FILLED, EMPTY]) {
      const next = g.slice();
      next[cell] = v;
      const r = dfs(next);
      if (r !== null) return r;
      if (budget.work > budget.limit) return null;
    }
    return null;
  };

  // Medium and large grids get probing first: it collapses the puzzles
  // whose solution is nearly pinned down, where plain search would wander.
  if (probeCap > 0) {
    const st = probe(puzzle, grid, S, budget, Math.min(budget.limit, probeCap));
    if (st === 'solved') return grid;
    if (st === 'contradiction') return grid;
  }
  const solved = dfs(grid);
  return solved ?? grid;
}

// --------------------------------------------------------------------- main

function gridText(puzzle, grid) {
  const out = [];
  for (let y = 0; y < puzzle.height; y++) {
    let row = '';
    for (let x = 0; x < puzzle.width; x++) {
      row += grid[y * puzzle.width + x] === FILLED ? '#' : '.';
    }
    out.push(row);
  }
  return out.join('\n') + '\n';
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const puzzle = readPuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const grid = solveOne(puzzle);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), gridText(puzzle, grid));
}
