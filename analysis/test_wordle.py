"""Tests for the feedback rules, run with: python -m pytest analysis"""

import random

import numpy as np
import pytest

from wordle import hard_mode_ok, load_lists, pattern_matrix, pattern_to_str, score, str_to_pattern


@pytest.mark.parametrize(
    "guess, answer, expected",
    [
        ("crane", "crane", "GGGGG"),
        ("speed", "abide", "--Y-Y"),  # second E is grey: only one E in the answer
        ("eerie", "there", "Y-Y-G"),  # green E is matched first
        ("lolly", "hello", "-YGG-"),  # first L grey: both answer Ls are used by greens
        ("geese", "eerie", "-GY-G"),
        ("abbey", "babes", "YYGG-"),
        ("mamma", "maxim", "GGY--"),  # only one spare M, so the second extra M is grey
        ("fuzzy", "jazzy", "--GGG"),
        ("fuzzy", "cigar", "-----"),
    ],
)
def test_score(guess, answer, expected):
    assert pattern_to_str(score(guess, answer)) == expected


def test_round_trip():
    for s in ["GGGGG", "-----", "Y-G-Y"]:
        assert pattern_to_str(str_to_pattern(s)) == s


def test_matrix_matches_scalar():
    answers, guesses = load_lists()
    rng = random.Random(7)
    g = rng.sample(answers + guesses, 300) + ["lolly", "eerie", "mamma", "geese"]
    a = rng.sample(answers, 200) + ["hello", "there", "eerie"]
    m = pattern_matrix(g, a)
    for i, gw in enumerate(g):
        for j, aw in enumerate(a):
            assert m[i, j] == score(gw, aw), (gw, aw)


def test_lists():
    answers, guesses = load_lists()
    assert len(answers) == 2309 and len(guesses) == 10638
    assert not set(answers) & set(guesses)
    assert answers[0] == "cigar" and answers[219] == "knoll"
    assert all(len(w) == 5 and w.isalpha() and w.islower() for w in answers + guesses)


def test_hard_mode():
    hist = [("crane", str_to_pattern("G-Y--"))]
    assert hard_mode_ok(hist, "cabin")
    assert not hard_mode_ok(hist, "tabby")  # must keep the green C
    assert not hard_mode_ok(hist, "civic")  # must reuse the yellow A
    assert hard_mode_ok(hist, "carny")  # NYT does not ban reusing a yellow in place
    assert np.uint8(242) == score("crane", "crane")
