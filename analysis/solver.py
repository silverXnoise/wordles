"""A greedy Wordle solver used to measure strategies and answer difficulty.

At every step it scores every valid word against the answers that are
still possible and plays the best one. The browser's Strategy Lab runs the same
algorithm in JavaScript; this module provides the reference numbers.

Heuristics
----------
``expected``   minimise the expected number of answers left after the guess.
``entropy``    maximise the information (bits) the feedback gives.
``steps``      minimise the estimated number of guesses still needed, using a
               cost curve h(n) for "how many more guesses to finish a group of
               n answers". This is closest to how the NYT WordleBot describes
               itself ("which guess gets you to the answer in the fewest steps").
``information`` 3Blue1Brown's second solver (Sanderson 2022): weigh the chance
               the guess is the answer against the uncertainty it leaves,
               p + (1 - p)·(1 + h(2^(H0 - H1))), where H0 - H1 is the expected
               uncertainty (bits) after the guess. It turns bits back into
               guesses with the same h(n), but only looks at the average
               uncertainty, not at each group, so it is a coarser cousin of
               ``steps``.
"""

from __future__ import annotations

import math

import numpy as np

from wordle import ALL_GREEN, N_PATTERNS, encode



def cost_curve(n, a: float, b: float = 0.0):
    """h(n): expected guesses to solve a set of n equally likely answers.

    h(1) = 1 (just guess it) and h(2) = 1.5 (a coin flip). Larger sets follow
    h(n) = 1 + a*ln(n) + b*ln(n)^2, fitted from the solver's own games, and
    the curve is never allowed to go down as n grows (see :func:`cost_table`).
    """
    n = np.asarray(n, dtype=np.float64)
    out = 1.0 + a * np.log(np.maximum(n, 1)) + b * np.log(np.maximum(n, 1)) ** 2
    out = np.where(n <= 1, 1.0, out)
    out = np.where(n == 2, 1.5, out)
    return out


def cost_continuous(n, a: float, b: float):
    """h(n) for a real-valued n >= 1 (n = 2**bits), joined smoothly to h(1)=1, h(2)=1.5."""
    n = np.maximum(np.asarray(n, dtype=np.float64), 1.0)
    l = np.log(n)
    if b < 0:  # the fitted curve peaks at ln n = -a / 2b; stay flat after that, like cost_table
        l = np.minimum(l, -a / (2 * b))
    big = np.maximum(1.5, 1.0 + a * l + b * l**2)
    return np.where(n < 2, 1.0 + 0.5 * (n - 1.0), big)


def cost_table(n_max: int, a: float, b: float) -> np.ndarray:
    """h(0..n_max) as a lookup table, made non-decreasing."""
    t = cost_curve(np.arange(n_max + 1), a, b)
    t[0] = 0.0
    return np.maximum.accumulate(t)


class Solver:
    def __init__(self, matrix: np.ndarray, words: list[str], n_answers: int):
        self.M = matrix  # (n_words, n_answers) uint8, answers are words[:n_answers]
        self.words = words
        self.n_answers = n_answers
        self.codes = encode(words)
        letters = np.arange(26)
        self.letter_counts = (self.codes[:, :, None] == letters).sum(axis=1)  # (W, 26)
        self.cost_a = 0.0
        self.cost_b = 0.0

    # ------------------------------------------------------------------ scoring
    def bucket_counts(self, remaining: np.ndarray, guess_idx: np.ndarray | None = None) -> np.ndarray:
        """(G, 243) counts of remaining answers per feedback pattern."""
        sub = self.M[:, remaining] if guess_idx is None else self.M[np.ix_(guess_idx, remaining)]
        G = sub.shape[0]
        flat = sub.astype(np.int64) + (np.arange(G, dtype=np.int64) * N_PATTERNS)[:, None]
        return np.bincount(flat.ravel(), minlength=G * N_PATTERNS).reshape(G, N_PATTERNS)

    def scores(self, remaining: np.ndarray, heuristic: str, guess_idx: np.ndarray | None = None) -> np.ndarray:
        """Lower is better for every heuristic."""
        counts = self.bucket_counts(remaining, guess_idx).astype(np.float64)
        n = float(len(remaining))
        if heuristic == "expected":
            c = counts.copy()
            c[:, ALL_GREEN] = 0
            return (c**2).sum(axis=1) / n
        if heuristic == "entropy":
            p = counts / n
            with np.errstate(divide="ignore", invalid="ignore"):
                h = -np.nansum(np.where(p > 0, p * np.log2(p), 0.0), axis=1)
            return -h
        if heuristic == "information":
            p = counts / n
            with np.errstate(divide="ignore", invalid="ignore"):
                h1 = -np.where(p > 0, p * np.log2(p), 0.0).sum(axis=1)
            solve = counts[:, ALL_GREEN] / n
            left_bits = np.maximum(np.log2(n) - h1, 0.0)
            return solve + (1.0 - solve) * (1.0 + cost_continuous(2.0**left_bits, self.cost_a, self.cost_b))
        if heuristic == "steps":
            c = counts.copy()
            solved = c[:, ALL_GREEN].copy()
            c[:, ALL_GREEN] = 0
            table = cost_table(self.n_answers, self.cost_a, self.cost_b)
            ci = c.astype(np.int64)
            extra = (c * table[ci]).sum(axis=1) / n
            # 1 for this guess; if it is the answer we are done, otherwise
            # we need ``extra`` more on average.
            return 1.0 + extra
        raise ValueError(heuristic)

    def hard_mode_mask(self, history: list[tuple[int, int]]) -> np.ndarray:
        """Words allowed by NYT hard mode given (guess index, pattern) history."""
        mask = np.ones(len(self.words), dtype=bool)
        for gi, pat in history:
            g = self.codes[gi]
            need = np.zeros(26, dtype=np.int64)
            for i in range(5):
                d = (pat // 3**i) % 3
                if d == 2:
                    mask &= self.codes[:, i] == g[i]
                if d >= 1:
                    need[g[i]] += 1
            mask &= (self.letter_counts >= need).all(axis=1)
        return mask

    def best_guess(self, remaining: np.ndarray, heuristic: str, history=None, hard=False) -> int:
        if len(remaining) == 1:
            return int(remaining[0])
        if len(remaining) == 2:
            return int(remaining[0])
        guess_idx = np.flatnonzero(self.hard_mode_mask(history)) if hard and history else np.arange(len(self.words))
        s = self.scores(remaining, heuristic, guess_idx)
        # Tie-break in favour of words that could be the answer.
        is_cand = np.zeros(len(self.words), dtype=bool)
        is_cand[remaining] = True
        s = s - is_cand[guess_idx] * 1e-9
        if heuristic != "steps":
            # A candidate that is as good as the best non-candidate wins
            # because it might simply be right.
            pass
        return int(guess_idx[int(np.argmin(s))])

    # --------------------------------------------------------------- simulation
    def play_all(self, opener: int, heuristic: str = "steps", hard: bool = False, max_depth: int = 12):
        """Play every answer. Returns array of guess counts per answer index."""
        result = np.zeros(self.n_answers, dtype=np.int64)
        tree_nodes = []

        def rec(remaining: np.ndarray, guess: int, depth: int, history):
            row = self.M[guess, remaining]
            tree_nodes.append((remaining, depth))
            order = np.argsort(row, kind="stable")
            pats, starts = np.unique(row[order], return_index=True)
            groups = np.split(remaining[order], starts[1:])
            for pat, grp in zip(pats, groups):
                if pat == ALL_GREEN:
                    result[grp] = depth
                    continue
                if depth >= max_depth:
                    result[grp] = depth + 1
                    continue
                hist = history + [(guess, int(pat))]
                nxt = self.best_guess(grp, heuristic, hist, hard)
                rec(grp, nxt, depth + 1, hist)

        rec(np.arange(self.n_answers), opener, 1, [])
        return result, tree_nodes


def summarize(counts: np.ndarray) -> dict:
    dist = np.bincount(counts, minlength=8)[1:]
    return {
        "mean": round(float(counts.mean()), 4),
        "max": int(counts.max()),
        "fails": int((counts > 6).sum()),
        "distribution": [int(x) for x in dist[:6]] + [int(dist[6:].sum())],
    }


def fit_cost(sizes_and_extra: list[tuple[int, float]]) -> tuple[float, float]:
    """Least-squares fit of h(n) = 1 + a*ln(n) + b*ln(n)^2 for groups of n >= 3.

    Each solver node contributes the average number of guesses it actually
    took to finish its group of n answers.
    """
    pts = [(n, e) for n, e in sizes_and_extra if n >= 3]
    if len(pts) < 3:
        return 0.6, 0.0
    x = np.log(np.array([p[0] for p in pts], dtype=float))
    y = np.array([p[1] for p in pts]) - 1.0
    A = np.stack([x, x**2], axis=1)
    coef, *_ = np.linalg.lstsq(A, y, rcond=None)
    return float(coef[0]), float(coef[1])


def entropy_bits(counts: np.ndarray, n: int) -> float:
    p = counts[counts > 0] / n
    return float(-(p * np.log2(p)).sum())


__all__ = ["Solver", "summarize", "fit_cost", "cost_curve", "cost_continuous", "cost_table", "entropy_bits", "math"]
