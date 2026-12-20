// A WordleBot-style analyser. Pure functions over encoded word lists, so they
// run the same in the Web Worker and in the tests.
//
// How it scores a guess, given the answers that are still possible:
//   * Split the possible answers by the feedback the guess would produce.
//   * steps  = 1 + sum over groups (n/N) * h(n): the estimated number of
//              guesses to finish, counting this one (an all-green group needs
//              no more). Lower is better; the bot plays the lowest.
//   * skill  = 99 * exp(-K * (steps(your guess) - steps(best guess))).
//   * luck   = how your actual feedback compares with the feedback you could
//              have got: 99 if nothing could have left fewer answers.

import { ALL_GREEN, N_PATTERNS, costAt, scoreCodes } from './wordle.js';

export const SKILL_K = 2.2;

const counts = new Int32Array(N_PATTERNS);
const touched = new Int32Array(N_PATTERNS);

/**
 * Metrics for one guess against a set of possible answers.
 * `remaining` holds word indexes (into `codes`) of possible answers.
 * `table`, if given, is a precomputed pattern table: table[g * nCols + col]
 * where col = colOf[answerIndex].
 */
export function evaluateGuess(codes, g, remaining, cost, opts = {}) {
  const N = remaining.length;
  let nt = 0;
  const { table, nCols, colOf } = opts;
  for (let k = 0; k < N; k++) {
    const a = remaining[k];
    const p = table ? table[g * nCols + colOf[a]] : scoreCodes(codes, g, a);
    if (counts[p] === 0) touched[nt++] = p;
    counts[p]++;
  }
  let sq = 0;
  let ent = 0;
  let extra = 0;
  let largest = 0;
  let solve = 0;
  for (let t = 0; t < nt; t++) {
    const p = touched[t];
    const c = counts[p];
    const q = c / N;
    ent -= q * Math.log2(q);
    if (p === ALL_GREEN) solve = c;
    else {
      sq += c * c;
      extra += c * cost[c];
      if (c > largest) largest = c;
    }
    counts[p] = 0;
  }
  return {
    steps: 1 + extra / N,
    expected: sq / N,
    entropy: ent,
    groups: nt,
    largest,
    solve: solve / N,
  };
}

/** Group sizes for a guess: array of [pattern, count], biggest first. */
export function partition(codes, g, remaining) {
  const m = new Map();
  for (const a of remaining) {
    const p = scoreCodes(codes, g, a);
    m.set(p, (m.get(p) || 0) + 1);
  }
  return [...m.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0]);
}

/**
 * Indexes of every word that fits all the clues so far: guessing it would
 * have produced exactly the colours seen. Such a guess reuses every green in
 * place, keeps every yellow (somewhere else) and contains no ruled-out letter.
 * `history` holds {g: word index, pattern}.
 */
export function consistentGuesses(codes, nWords, history) {
  const out = [];
  outer: for (let w = 0; w < nWords; w++) {
    for (const { g, pattern } of history) if (scoreCodes(codes, g, w) !== pattern) continue outer;
    out.push(w);
  }
  return out;
}

export function filterRemaining(codes, remaining, g, pattern) {
  const out = [];
  for (const a of remaining) if (scoreCodes(codes, g, a) === pattern) out.push(a);
  return out;
}

/**
 * Rank every allowed guess. Returns the top `k` as
 * {index, steps, expected, entropy, groups, largest, solve}.
 * Ties go to words that could be the answer.
 */
export function rankGuesses(codes, allowed, remaining, cost, k = 10, opts = {}) {
  const isCand = new Uint8Array(codes.length / 5);
  for (const a of remaining) isCand[a] = 1;
  const top = [];
  let worstTop = Infinity;
  if (remaining.length <= 2) {
    // With one or two answers left, guessing a possible answer is optimal.
    return remaining.slice(0, k).map((i) => ({ index: i, ...evaluateGuess(codes, i, remaining, cost, opts) }));
  }
  for (let j = 0; j < allowed.length; j++) {
    const g = allowed[j];
    const m = evaluateGuess(codes, g, remaining, cost, opts);
    const key = m.steps - isCand[g] * 1e-9;
    if (top.length < k || key < worstTop) {
      top.push({ index: g, key, ...m });
      top.sort((a, b) => a.key - b.key);
      if (top.length > k) top.pop();
      worstTop = top[top.length - 1].key;
    }
  }
  return top;
}

/**
 * Bits learned when the possible answers go from `before` to `after`:
 * log2(before / after), the surprise of the colours you saw (Shannon's
 * self-information; Abbasian's CRANE/HURRY example). Null if nothing is left.
 */
export function informationGained(before, after) {
  if (!(after >= 1) || before < after) return null;
  return Math.log2(before / after);
}

/** Uncertainty in bits when `n` answers are equally likely: log2(n). */
export const uncertaintyBits = (n) => (n >= 1 ? Math.log2(n) : 0);

/**
 * 3Blue1Brown's second solver (Sanderson 2022): the chance the guess is right,
 * plus otherwise one guess and the guesses still needed for the uncertainty
 * it leaves on average: p + (1 - p) * (1 + h(2^(log2 N - entropy))).
 * `m` is evaluateGuess's result over N answers. Lower is better.
 */
export function informationScore(m, N, a, b) {
  const left = Math.max(0, Math.log2(N) - m.entropy);
  return m.solve + (1 - m.solve) * (1 + costAt(2 ** left, a, b));
}

export function skillScore(stepsUser, stepsBest) {
  const d = Math.max(0, stepsUser - stepsBest);
  return Math.max(0, Math.min(99, Math.round(99 * Math.exp(-SKILL_K * d))));
}

/** Luck: share of possible outcomes that would have left more answers. */
export function luckScore(groups, actualPattern) {
  let N = 0;
  let mine = 0;
  for (const [p, c] of groups) {
    N += c;
    if (p === actualPattern) mine = p === ALL_GREEN ? 0 : c;
  }
  if (N <= 1) return null;
  if (actualPattern === ALL_GREEN) return 99;
  let worse = 0;
  let same = 0;
  for (const [p, c] of groups) {
    const size = p === ALL_GREEN ? 0 : c;
    if (size > mine) worse += c;
    else if (size === mine) same += c;
  }
  return Math.max(0, Math.min(99, Math.round((99 * (worse + same / 2)) / N)));
}
