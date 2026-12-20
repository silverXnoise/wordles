"""Information theory for Wordle: bits, entropy, redundancy and luck.

The ideas here come from the paper "Using information entropy to 'solve'
Wordle" (Cameron Abbasian) and the sources it cites. Each function names the
source it follows; docs/entropy.md explains them in prose.

Every answer is treated as equally likely (the answer list is known), so the
probability of a feedback pattern is simply the share of the remaining
answers that would produce it.

Units are bits (log base 2) throughout, as in the paper. Multiply by ln 2
(about 0.693) to convert to nats.
"""

from __future__ import annotations

import math
from collections import Counter

import numpy as np

from wordle import ALL_GREEN, N_PATTERNS

ABC = "abcdefghijklmnopqrstuvwxyz"
#: The most a single guess can tell you: 243 equally likely colour patterns.
MAX_GUESS_BITS = math.log2(N_PATTERNS)


# --------------------------------------------------------------- the basics
def self_information(p: float) -> float:
    """h(x) = -log2 p(x): the surprise, in bits, of an outcome with probability p.

    The paper's first formula (after Shannon 1948 and Brownlee 2019). A card
    suit guessed right (p = 1/4) is worth 2 bits.
    """
    if not 0 < p <= 1:
        raise ValueError("p must be in (0, 1]")
    return -math.log2(p)


def information_gained(before: int, after: int) -> float:
    """Bits learned when the possible answers shrink from ``before`` to ``after``.

    With equally likely answers the feedback you saw had probability
    after/before, so this is the self-information of that outcome. The paper's
    example: CRANE against HURRY leaves 90 of 2,315 answers, 4.68 bits.
    """
    if after < 1 or before < after:
        raise ValueError("need before >= after >= 1")
    return math.log2(before / after)


def entropy_from_counts(counts) -> float:
    """H = -sum p log2 p over the non-empty groups (the paper's second formula)."""
    c = np.asarray(counts, dtype=np.float64)
    c = c[c > 0]
    if c.size == 0:
        return 0.0
    p = c / c.sum()
    return float(-(p * np.log2(p)).sum())


def bucket_counts(M: np.ndarray, guess_idx, remaining) -> np.ndarray:
    """(G, 243) counts of remaining answers per pattern, for each guess (None: every word)."""
    remaining = np.asarray(remaining)
    sub = M[:, remaining] if guess_idx is None else M[np.ix_(np.asarray(guess_idx), remaining)]
    G = sub.shape[0]
    flat = sub.astype(np.int64) + (np.arange(G, dtype=np.int64) * N_PATTERNS)[:, None]
    return np.bincount(flat.ravel(), minlength=G * N_PATTERNS).reshape(G, N_PATTERNS)


def entropy_rows(counts: np.ndarray) -> np.ndarray:
    """Entropy in bits of each row of a (G, 243) count matrix."""
    n = counts.sum(axis=1, keepdims=True).astype(np.float64)
    p = np.divide(counts, n, out=np.zeros(counts.shape), where=n > 0)
    with np.errstate(divide="ignore", invalid="ignore"):
        return -np.where(p > 0, p * np.log2(p), 0.0).sum(axis=1)


def guess_entropies(M: np.ndarray, remaining, guess_idx=None, chunk: int = 2048) -> np.ndarray:
    """Expected information (bits) of every guess against ``remaining`` answers."""
    if guess_idx is None and M.shape[0] * len(remaining) <= 40_000_000:
        return entropy_rows(bucket_counts(M, None, remaining))
    if guess_idx is None:
        guess_idx = np.arange(M.shape[0])
    guess_idx = np.asarray(guess_idx)
    out = np.empty(len(guess_idx))
    for s in range(0, len(guess_idx), chunk):
        out[s : s + chunk] = entropy_rows(bucket_counts(M, guess_idx[s : s + chunk], remaining))
    return out


# ------------------------------------------------------ looking two guesses out
def two_step_entropy(M: np.ndarray, first: int, remaining, guess_idx=None) -> tuple[float, float]:
    """(bits from the first guess, expected bits from the best second guess).

    3Blue1Brown's "two-step" ranking (Sanderson 2022): after ``first``, each
    colour pattern leaves a group of answers; pick the second guess with the
    most information for that group, and weight it by how likely the group is.
    The total is the information you can expect after two guesses.
    """
    remaining = np.asarray(remaining)
    n = len(remaining)
    row = M[first, remaining]
    h1 = entropy_from_counts(np.bincount(row, minlength=N_PATTERNS))
    # Groups that still need work: more than one answer and not solved.
    pats, gid, sizes = np.unique(row, return_inverse=True, return_counts=True)
    open_ = (pats != ALL_GREEN) & (sizes > 1)
    keep = open_[gid]
    rem, gid = remaining[keep], gid[keep]
    _, gid = np.unique(gid, return_inverse=True)  # renumber 0..k-1
    k = int(gid.max()) + 1 if len(gid) else 0
    if k == 0:
        return h1, 0.0
    size_k = np.bincount(gid, minlength=k).astype(np.float64)
    best = np.zeros(k)
    rows = np.arange(M.shape[0]) if guess_idx is None else np.asarray(guess_idx)
    # Entropy of each (guess, group) without touching all 243 patterns:
    # H = log2(n_k) - (1/n_k) * sum over the group's answers of log2(size of the
    # answer's colour group), since each group of size c contributes c*log2(c).
    chunk = max(1, 4_000_000 // (k * N_PATTERNS))
    sub_all = M[:, rem] if guess_idx is None else M[np.ix_(rows, rem)]
    log_size = np.log2(size_k)
    for s in range(0, len(rows), chunk):
        sub = sub_all[s : s + chunk]
        c = sub.shape[0]
        cell = np.arange(c)[:, None] * k + gid[None, :]  # (c, m) index of (guess, group)
        flat = (cell * N_PATTERNS + sub).ravel()
        counts = np.bincount(flat, minlength=c * k * N_PATTERNS)
        w = np.log2(counts[flat])
        tot = np.bincount(cell.ravel(), weights=w, minlength=c * k).reshape(c, k)
        h = log_size[None, :] - tot / size_k[None, :]
        best = np.maximum(best, h.max(axis=0))
    return h1, float((size_k / n * best).sum())


# ------------------------------------------- Shannon: the redundancy of a list
def redundancy(n_words: int, length: int = 5, alphabet: int = 26) -> dict:
    """How much of a five-letter string the word list actually uses.

    Shannon (1948, section 7): relative entropy is the entropy of a source
    divided by the most it could have with the same symbols, and redundancy is
    one minus that. Picking one of ``n_words`` equally likely words carries
    log2(n_words) bits; any five letters could carry 5·log2(26) ≈ 23.5 bits.
    """
    bits = math.log2(n_words)
    max_bits = length * math.log2(alphabet)
    return {"words": n_words, "bits": bits, "maxBits": max_bits,
            "relative": bits / max_bits, "redundancy": 1 - bits / max_bits}


def positional_entropy(words: list[str]) -> list[float]:
    """Entropy (bits) of the letter in each of the five positions."""
    return [entropy_from_counts(list(Counter(w[i] for w in words).values())) for i in range(5)]


def letter_entropy(words: list[str]) -> float:
    """Entropy of a single letter drawn from all the words (Shannon's F1, per list)."""
    return entropy_from_counts(list(Counter("".join(words)).values()))


def chain_entropy(words: list[str]) -> list[float]:
    """H(X1), H(X2 | X1), ..., H(X5 | X1..X4) for a uniformly chosen word.

    The chain rule (Shannon 1948, section 6) says these add up to
    log2(len(words)). Each term is how much the next letter still surprises
    you once you know the letters before it, the word-list version of
    Shannon's F_N.
    """
    out = []
    prev = 0.0
    for k in range(1, 6):
        hk = entropy_from_counts(list(Counter(w[:k] for w in words).values()))
        out.append(hk - prev)
        prev = hk
    return out


def mutual_information(words: list[str]) -> list[list[float]]:
    """5×5 matrix of I(Xi; Xj) in bits between letter positions (diagonal: H(Xi))."""
    H = positional_entropy(words)
    out = [[0.0] * 5 for _ in range(5)]
    for i in range(5):
        out[i][i] = H[i]
        for j in range(i + 1, 5):
            hij = entropy_from_counts(list(Counter(w[i] + w[j] for w in words).values()))
            out[i][j] = out[j][i] = H[i] + H[j] - hij
    return out


def list_information(answers: list[str], guesses: list[str]) -> dict:
    """Everything Shannon-style about the two lists, for the site."""
    everything = answers + guesses
    pos_a = positional_entropy(answers)
    return {
        "answers": redundancy(len(answers)),
        "all": redundancy(len(everything)),
        "letterEntropy": {"answers": letter_entropy(answers), "all": letter_entropy(everything),
                          "uniform": math.log2(26)},
        "positional": {"answers": pos_a, "all": positional_entropy(everything)},
        # If the five letters were independent the word would carry this many bits;
        # the gap to log2(n) is the information shared between positions.
        "independentBits": sum(pos_a),
        "chain": {"answers": chain_entropy(answers), "all": chain_entropy(everything)},
        "mutual": mutual_information(answers),
        "maxGuessBits": MAX_GUESS_BITS,
    }


# ----------------------------------------------- what the bot learns per turn
def game_information(solver, opener: int, heuristic: str = "steps", hard: bool = False,
                     max_turns: int = 8) -> dict:
    """Expected and actual bits on each turn when the solver plays every answer.

    For every answer and turn we record the guess's entropy over the answers
    still possible (what it was expected to tell you) and the information the
    actual colours gave, log2(before/after). Their difference is luck,
    measured in bits. The total actual information for a solved game is
    always log2(number of answers): every game has to learn the same amount.
    """
    nA = solver.n_answers
    exp_sum = np.zeros(max_turns)
    act_sum = np.zeros(max_turns)
    reached = np.zeros(max_turns, dtype=np.int64)
    luck_first = np.zeros(nA)
    left_after = np.zeros((nA, max_turns))  # remaining answers after each turn (0 once solved)

    def rec(remaining, guess, depth, history):
        n = len(remaining)
        row = solver.M[guess, remaining]
        counts = np.bincount(row, minlength=N_PATTERNS)
        h = entropy_from_counts(counts)
        t = depth - 1
        if t < max_turns:
            exp_sum[t] += h * n
            reached[t] += n
        for pat in np.flatnonzero(counts):
            grp = remaining[row == pat]
            got = math.log2(n / len(grp))
            if t < max_turns:
                act_sum[t] += got * len(grp)
                left_after[grp, t] = 0 if pat == ALL_GREEN else len(grp)
            if depth == 1:
                luck_first[grp] = got - h
            if pat == ALL_GREEN or depth >= 12:
                continue
            hist = history + [(guess, int(pat))]
            rec(grp, solver.best_guess(grp, heuristic, hist, hard), depth + 1, hist)

    rec(np.arange(nA), opener, 1, [])
    turns = [{"turn": t + 1, "games": int(reached[t]),
              "expected": exp_sum[t] / reached[t], "actual": act_sum[t] / reached[t]}
             for t in range(max_turns) if reached[t]]
    # Uncertainty left (bits) after each turn, averaged over games still going.
    with np.errstate(divide="ignore"):
        bits_left = np.where(left_after > 0, np.log2(np.maximum(left_after, 1)), 0.0)
    for t, row in enumerate(turns):
        row["bitsLeft"] = float(bits_left[:, t].mean())
    edges = np.arange(-6.0, 6.01, 0.5)
    hist, _ = np.histogram(luck_first, bins=edges)
    return {"turns": turns, "luckFirst": {"edges": edges.tolist(), "counts": hist.tolist(),
                                          "mean": float(luck_first.mean()), "sd": float(luck_first.std())},
            "totalBits": math.log2(nA)}


def cost_in_bits(cost_a: float, cost_b: float) -> dict:
    """The solver's cost curve h(n) re-expressed in bits of uncertainty.

    3Blue1Brown fitted "expected guesses left" against bits of uncertainty
    remaining. Our h(n) = 1 + a·ln n + b·ln² n is the same idea: with
    u = log2 n bits, ln n = u·ln 2, so h = 1 + (a ln 2)·u + (b ln² 2)·u².
    """
    l2 = math.log(2)
    return {"linear": cost_a * l2, "quadratic": cost_b * l2 * l2}
