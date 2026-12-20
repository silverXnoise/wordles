"""Tests for the information-theory helpers, run with: python -m pytest analysis"""

import math
import random

import numpy as np
import pytest

import information as info
from solver import cost_continuous, cost_table
from wordle import load_lists, pattern_matrix, score, str_to_pattern


def test_paper_basics():
    # A card suit guessed right (p = 1/4) is 2 bits; 1/8 is 3 bits.
    assert info.self_information(0.25) == pytest.approx(2)
    assert info.self_information(0.125) == pytest.approx(3)
    # The paper: 90 of 2,315 answers left is about 4.68 bits.
    assert info.information_gained(2315, 90) == pytest.approx(4.685, abs=1e-3)
    # Ten equally likely outcomes: log2(10) = 3.32 bits (the RAYON example).
    assert info.entropy_from_counts([1] * 10) == pytest.approx(math.log2(10))
    # Brownlee's fair die and fair coin.
    assert info.entropy_from_counts([1] * 6) == pytest.approx(2.585, abs=1e-3)
    assert info.entropy_from_counts([5, 5]) == pytest.approx(1)
    assert info.entropy_from_counts([7]) == 0
    with pytest.raises(ValueError):
        info.self_information(0)


def test_redundancy_and_chain_rule():
    words = ["cigar", "rebut", "sissy", "humph", "awake", "blush", "focal", "evade", "naval", "serve"]
    r = info.redundancy(len(words))
    assert r["bits"] == pytest.approx(math.log2(10))
    assert r["maxBits"] == pytest.approx(5 * math.log2(26))
    assert r["relative"] + r["redundancy"] == pytest.approx(1)
    # Shannon's chain rule: the conditional entropies add up to log2(n).
    assert sum(info.chain_entropy(words)) == pytest.approx(math.log2(len(words)))
    mi = info.mutual_information(words)
    assert np.allclose(mi, np.array(mi).T)
    assert all(mi[i][j] >= -1e-12 for i in range(5) for j in range(5))


def _naive_two_step(M, first, remaining):
    row = M[first, remaining]
    n = len(remaining)
    h1 = info.entropy_from_counts(np.bincount(row, minlength=243))
    h2 = 0.0
    for pat in np.unique(row):
        grp = remaining[row == pat]
        if pat == 242 or len(grp) < 2:
            continue
        best = max(info.entropy_from_counts(np.bincount(M[g, grp], minlength=243)) for g in range(M.shape[0]))
        h2 += len(grp) / n * best
    return h1, h2


def test_two_step_matches_brute_force():
    answers, guesses = load_lists()
    rng = random.Random(3)
    a = rng.sample(answers, 120)
    g = a + rng.sample(guesses, 180)
    M = pattern_matrix(g, a)
    rem = np.arange(len(a))
    for first in [0, 5, 130]:
        fast = info.two_step_entropy(M, first, rem)
        slow = _naive_two_step(M, first, rem)
        assert fast == pytest.approx(slow, abs=1e-9)


def test_guess_entropies_agrees_with_counts():
    answers, _ = load_lists()
    a = answers[:200]
    g = ["salet", "crane", "fuzzy"]
    M = pattern_matrix(g, a)
    h = info.guess_entropies(M, np.arange(len(a)))
    for i, w in enumerate(g):
        counts = np.bincount([score(w, x) for x in a], minlength=243)
        assert h[i] == pytest.approx(info.entropy_from_counts(counts))


def test_rayon_example():
    # After CRANE shows R, A and N in the wrong places, RAYON tells every
    # remaining answer apart (each pattern is unique), whatever the list.
    answers, _ = load_lists()
    grp = [w for w in answers if score("crane", w) == str_to_pattern("-YYY-")]
    assert "rayon" in grp
    pats = [score("rayon", w) for w in grp]
    assert len(set(pats)) == len(grp)


def test_cost_continuous_joins_the_table():
    a, b = 0.66, -0.06
    t = cost_table(3000, a, b)
    ns = np.arange(1, 3001)
    assert np.allclose(cost_continuous(ns, a, b), t[1:])
    assert cost_continuous(1, a, b) == pytest.approx(1)
    assert cost_continuous(2, a, b) == pytest.approx(1.5)
    xs = np.linspace(1, 50, 400)
    ys = cost_continuous(xs, a, b)
    assert np.all(np.diff(ys) >= -1e-12)
    assert cost_continuous(30, a, b) == pytest.approx(t[30], abs=1e-9)
    bits = info.cost_in_bits(a, b)
    u = math.log2(30)
    assert 1 + bits["linear"] * u + bits["quadratic"] * u * u == pytest.approx(1 + a * math.log(30) + b * math.log(30) ** 2)
