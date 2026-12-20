"""Tests for the feedback rules, run with: python -m pytest analysis"""

import random

import numpy as np
import pytest

from wordle import ORIGINAL_SCHEDULE, hard_mode_ok, load_history, load_lists, pattern_matrix, pattern_to_str, puzzle_date, schedule_followed_until, scheduled_count, score, str_to_pattern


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
    assert len(answers) >= ORIGINAL_SCHEDULE and len(set(answers)) == len(answers)
    assert len(set(guesses)) == len(guesses) and guesses == sorted(guesses)
    assert not set(answers) & set(guesses)
    # the original list keeps its positions; other NYT answers come after it
    assert answers[0] == "cigar" and answers[219] == "knoll" and answers[ORIGINAL_SCHEDULE - 1] == "shave"
    assert scheduled_count(answers) == ORIGINAL_SCHEDULE
    assert all(len(w) == 5 and w.isalpha() and w.islower() for w in answers + guesses)


def test_hard_mode():
    hist = [("crane", str_to_pattern("G-Y--"))]
    assert hard_mode_ok(hist, "cabin")
    assert not hard_mode_ok(hist, "tabby")  # must keep the green C
    assert not hard_mode_ok(hist, "civic")  # must reuse the yellow A
    assert hard_mode_ok(hist, "carny")  # NYT does not ban reusing a yellow in place
    assert np.uint8(242) == score("crane", "crane")


def test_puzzle_date_only_covers_the_original_schedule():
    assert puzzle_date(0).isoformat() == "2021-06-19"
    assert puzzle_date(ORIGINAL_SCHEDULE - 1).isoformat() == "2027-10-14"
    with pytest.raises(ValueError):
        puzzle_date(ORIGINAL_SCHEDULE)


def test_history():
    answers, _ = load_lists()
    played = load_history(answers=answers)
    assert played[0] == "cigar" and played[219] == "knoll"
    assert played[241] == "aroma"  # the NYT's answer the day some players got "agora"
    assert played[1995] == "cress"  # 5 December 2026; one archive wrongly says "knish"
    assert set(played) <= set(answers)
    # every word on the list after the original answers has been played
    assert set(answers[ORIGINAL_SCHEDULE:]) <= set(played)
    # the NYT's editor took over from Wordle #506 (7 November 2022)
    assert schedule_followed_until(played, answers) == 506
