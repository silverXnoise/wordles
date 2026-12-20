// Web Worker: the WordleBot analysis and the Strategy Lab simulations run
// here so the page stays smooth while millions of patterns are scored.

import { consistentGuesses, evaluateGuess, filterRemaining, informationGained, informationScore, luckScore, partition, rankGuesses, skillScore, uncertaintyBits } from '../core/bot.js';
import { ALL_GREEN, costTable, encodeWords, hardModeMask, hardModeViolation, scoreCodes } from '../core/wordle.js';

let words, codes, nA, W, index, cost, openers;
let table = null; // Uint8Array(W * nA) pattern table, built on first simulation
const stateCache = new Map();

function post(type, id, payload) {
  self.postMessage({ type, id, ...payload });
}

async function init({ base }) {
  const [w, o] = await Promise.all([
    fetch(`${base}data/words.json`).then((r) => r.json()),
    fetch(`${base}data/openers.json`).then((r) => r.json()),
  ]);
  words = [...w.answers, ...w.guesses];
  nA = w.answers.length;
  W = words.length;
  codes = encodeWords(words);
  index = new Map(words.map((x, i) => [x, i]));
  openers = o;
  cost = costTable(W, o.costA, o.costB);
  return { nA, W };
}

const range = (n) => Array.from({ length: n }, (_, i) => i);

/**
 * Guesses the bot may pick. With `clues` on, only words that fit every clue
 * so far (no ruled-out letters, greens kept in place, yellows reused
 * elsewhere). Otherwise any accepted word, limited by hard mode if it is on.
 */
function allowedFor(history, hard, clues = false) {
  if (history.length === 0) return range(W);
  if (clues) return consistentGuesses(codes, W, history.map((h) => ({ g: index.get(h.guess), pattern: h.pattern })));
  if (!hard) return range(W);
  const mask = hardModeMask(codes, W, history);
  const out = [];
  for (let i = 0; i < W; i++) if (mask[i]) out.push(i);
  return out;
}

/** Remaining answers and the bot's ranking for a position, cached. */
function state(history, hard, pool, clues = false) {
  const key = `${pool}|${hard ? 1 : 0}|${clues ? 1 : 0}|${history.map((h) => h.guess + h.pattern).join(',')}`;
  if (stateCache.has(key)) return stateCache.get(key);
  let remaining;
  if (history.length === 0) remaining = range(pool === 'all' ? W : nA);
  else {
    const prev = state(history.slice(0, -1), hard, pool, clues);
    const last = history[history.length - 1];
    remaining = filterRemaining(codes, prev.remaining, index.get(last.guess), last.pattern);
  }
  let top;
  if (history.length === 0 && pool === 'answers') {
    // Precomputed by analysis/analyze.py with the same cost curve.
    const order = range(W).sort((a, b) => openers.steps[a] - openers.steps[b] || (a < nA ? -1 : 1));
    top = order.slice(0, 10).map((i) => ({
      index: i,
      steps: openers.steps[i],
      expected: openers.expected[i],
      entropy: openers.entropy[i],
      groups: openers.buckets[i],
      largest: openers.largest[i],
      solve: i < nA ? 1 / nA : 0,
    }));
  } else if (remaining.length === 0) {
    top = [];
  } else {
    let allowed = allowedFor(history, hard, clues);
    // With "any answer" as the pool every fitting word is also a candidate, so
    // the list is never empty; with the answer list it always holds the
    // remaining answers. Fall back to everything just in case.
    if (!allowed.length) allowed = range(W);
    top = rankGuesses(codes, allowed, remaining, cost, 10);
  }
  const s = { remaining, top };
  stateCache.set(key, s);
  if (stateCache.size > 200) stateCache.delete(stateCache.keys().next().value);
  return s;
}

function metricsFor(history, hard, pool, guess, clues) {
  const s = state(history, hard, pool, clues);
  const g = index.get(guess);
  if (g === undefined) return { error: 'Not in the word list' };
  if (s.remaining.length === 0) return { error: 'No possible answers fit these colours' };
  const m = evaluateGuess(codes, g, s.remaining, cost);
  const best = s.top[0];
  return {
    ...m,
    skill: best ? skillScore(m.steps, best.steps) : null,
    best: best ? { word: words[best.index], ...best } : null,
    isCandidate: s.remaining.includes(g),
    hardViolation: hard ? hardModeViolation(history, guess) : null,
    fitsClues: history.every((h) => scoreCodes(codes, index.get(h.guess), g) === h.pattern),
    before: s.remaining.length,
  };
}

function analyze({ history, hard, pool, clues }) {
  const steps = [];
  for (let i = 0; i < history.length; i++) {
    const prior = history.slice(0, i);
    const { guess, pattern } = history[i];
    const s = state(prior, hard, pool, clues);
    const g = index.get(guess);
    const before = s.remaining.length;
    if (before === 0) {
      steps.push({ guess, pattern, before, after: 0, impossible: true });
      continue;
    }
    const m = evaluateGuess(codes, g, s.remaining, cost);
    const groups = partition(codes, g, s.remaining);
    const best = s.top[0];
    const after = filterRemaining(codes, s.remaining, g, pattern).length;
    steps.push({
      guess,
      pattern,
      before,
      after,
      user: m,
      groups: groups.slice(0, 40),
      nGroups: groups.length,
      // Information (bits): what the colours you saw told you, against what
      // the guess was worth on average, and the uncertainty before and after.
      bits: informationGained(before, after),
      bitsBefore: uncertaintyBits(before),
      bitsAfter: uncertaintyBits(after),
      skill: best ? skillScore(m.steps, best.steps) : null,
      luck: luckScore(groups, pattern),
      best: s.top.slice(0, 5).map((t) => ({ word: words[t.index], ...t, isCandidate: s.remaining.includes(t.index) })),
      hardViolation: hard ? hardModeViolation(prior, guess) : null,
      isCandidate: s.remaining.includes(g),
    });
  }
  const now = state(history, hard, pool, clues);
  return {
    steps,
    remaining: now.remaining.slice(0, 500).map((i) => words[i]),
    nRemaining: now.remaining.length,
    suggestions: now.top.map((t) => ({ word: words[t.index], ...t, isCandidate: now.remaining.includes(t.index) })),
  };
}

/** How the bot itself would play a given answer. */
function botPath({ answer, hard, pool, opener, clues }) {
  const a = index.get(answer);
  const history = [];
  const path = [];
  for (let turn = 0; turn < 10; turn++) {
    const s = state(history, hard, pool, clues);
    let g;
    if (turn === 0 && opener && index.has(opener)) g = index.get(opener);
    else g = s.top[0]?.index;
    if (g === undefined) break;
    const p = scoreCodes(codes, g, a);
    path.push({ guess: words[g], pattern: p, before: s.remaining.length });
    if (p === ALL_GREEN) break;
    history.push({ guess: words[g], pattern: p });
  }
  return { path };
}

// ------------------------------------------------------------- simulations
function buildTable(id) {
  if (table) return;
  table = new Uint8Array(W * nA);
  let last = performance.now();
  for (let g = 0; g < W; g++) {
    const row = g * nA;
    for (let a = 0; a < nA; a++) table[row + a] = scoreCodes(codes, g, a);
    if (performance.now() - last > 80) {
      post('progress', id, { phase: 'Scoring every guess against every answer', value: g / W });
      last = performance.now();
    }
  }
}

function simulate({ opener, heuristic, hard, clues }, id) {
  buildTable(id);
  const colOf = range(W); // answers are the first nA words, so column = index
  const opts = { table, nCols: nA, colOf };
  const result = new Uint8Array(nA);
  const keyOf = {
    steps: (m) => m.steps,
    entropy: (m) => -m.entropy,
    information: (m, N) => informationScore(m, N, openers.costA, openers.costB),
    expected: (m) => m.expected,
  }[heuristic];
  const all = range(W);
  let done = 0;
  let last = performance.now();
  const t0 = performance.now();

  const choose = (remaining, history) => {
    if (remaining.length <= 2) return remaining[0];
    const allowed = clues || hard ? allowedFor(history, hard, clues) : all;
    const isCand = new Uint8Array(W);
    for (const a of remaining) isCand[a] = 1;
    let best = -1;
    let bestKey = Infinity;
    for (let j = 0; j < allowed.length; j++) {
      const g = allowed[j];
      const key = keyOf(evaluateGuess(codes, g, remaining, cost, opts), remaining.length) - isCand[g] * 1e-9;
      if (key < bestKey) {
        bestKey = key;
        best = g;
      }
    }
    return best;
  };

  const rec = (remaining, g, depth, history, node) => {
    const groups = new Map();
    for (const a of remaining) {
      const p = table[g * nA + a];
      if (!groups.has(p)) groups.set(p, []);
      groups.get(p).push(a);
    }
    const entries = [...groups.entries()].sort((x, y) => y[1].length - x[1].length);
    for (const [p, grp] of entries) {
      if (p === ALL_GREEN) {
        for (const a of grp) result[a] = depth;
        done += grp.length;
        if (node) node.children.push({ pattern: p, size: 1, solved: true });
        continue;
      }
      if (depth >= 12) {
        for (const a of grp) result[a] = depth + 1;
        done += grp.length;
        continue;
      }
      const hist = [...history, { guess: words[g], pattern: p }];
      const next = choose(grp, hist);
      const child = node && depth <= 2 ? { pattern: p, size: grp.length, guess: words[next], children: [] } : null;
      if (child) node.children.push(child);
      rec(grp, next, depth + 1, hist, child);
      if (performance.now() - last > 80) {
        post('progress', id, { phase: 'Playing every answer', value: done / nA });
        last = performance.now();
      }
    }
  };
  const g0 = index.get(opener);
  const tree = { guess: opener, children: [] };
  rec(range(nA), g0, 1, [], tree);
  const dist = new Array(7).fill(0);
  let sum = 0;
  for (let a = 0; a < nA; a++) {
    sum += result[a];
    dist[Math.min(result[a], 7) - 1]++;
  }
  const worst = range(nA)
    .sort((x, y) => result[y] - result[x])
    .slice(0, 15)
    .map((a) => [words[a], result[a]]);
  return {
    opener,
    heuristic,
    hard,
    clues: !!clues,
    mean: sum / nA,
    max: Math.max(...result),
    fails: Array.from(result).filter((x) => x > 6).length,
    distribution: dist,
    worst,
    tree,
    seconds: (performance.now() - t0) / 1000,
    perAnswer: Array.from(result),
  };
}

self.onmessage = async (e) => {
  const { type, id, args } = e.data;
  try {
    let out;
    if (type === 'init') out = await init(args);
    else if (type === 'analyze') out = analyze(args);
    else if (type === 'metrics') out = metricsFor(args.history, args.hard, args.pool, args.guess, args.clues);
    else if (type === 'botPath') out = botPath(args);
    else if (type === 'simulate') out = simulate(args, id);
    else throw new Error(`Unknown request ${type}`);
    post('result', id, { result: out });
  } catch (err) {
    post('error', id, { error: String(err && err.message ? err.message : err) });
  }
};
