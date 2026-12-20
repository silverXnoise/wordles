"""Core Wordle mechanics: word lists, feedback patterns and pattern matrices.

Feedback is encoded the same way everywhere in this project (Python and the
browser): each of the five tiles is a base-3 digit, with tile 0 as the least
significant digit.

    0 = grey (letter not in the answer, or no unused copies left)
    1 = yellow (letter is in the answer, but in another position)
    2 = green (right letter, right position)

So "all green" is 2 + 2*3 + 2*9 + 2*27 + 2*81 = 242, and there are 3**5 = 243
possible patterns.
"""

from __future__ import annotations

import json
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
ALL_GREEN = 242
N_PATTERNS = 243
# The answer at index 0 ("cigar") was the puzzle for Wordle #0 on 19 June 2021.
EPOCH = date(2021, 6, 19)
# wordles.json starts with the game's original answer list: one word a day from
# EPOCH, in schedule order. After it come the words the NYT has used as answers
# that were not on that list, in the order they were first played. The dates the
# answers were actually played are in history.json (see load_history).
ORIGINAL_SCHEDULE = 2309


def load_lists(root: Path = ROOT) -> tuple[list[str], list[str]]:
    """Return (answers, accepted non-answer guesses).

    The first ORIGINAL_SCHEDULE answers are in the original schedule order; any
    after that are NYT answers that were not on the original list, in the order
    they were first played.
    """
    answers = json.loads((root / "wordles.json").read_text())
    guesses = json.loads((root / "nonwordles.json").read_text())
    return answers, guesses


def load_history(root: Path = ROOT, answers: list[str] | None = None) -> list[str]:
    """The answers the NYT actually played, one per day from EPOCH (history.json).

    Item ``i`` is the answer to Wordle #i on EPOCH + i days. The file maps
    ISO dates to answers and must cover every day from EPOCH without gaps.
    """
    path = root / "history.json"
    if not path.exists():
        return []
    raw = json.loads(path.read_text())
    days = sorted(raw)
    for i, d in enumerate(days):
        if d != (EPOCH + timedelta(days=i)).isoformat():
            raise ValueError(f"history.json has a gap or stray date near {d}")
    played = [raw[d] for d in days]
    if answers is not None:
        known = set(answers)
        missing = sorted({w for w in played if w not in known})
        if missing:
            raise ValueError(f"history.json has words missing from wordles.json: {missing}")
    return played


def schedule_followed_until(played: list[str], answers: list[str]) -> int:
    """How many puzzles followed the original list's order.

    The original schedule is followed while each answer is one of the next few
    words on the original list (the NYT dropped a few words, and swapped one on
    9 May 2022). It ends where three answers in a row break that order, which
    is when the NYT's editor started choosing the answers.
    """
    pos = {w: i for i, w in enumerate(answers[:scheduled_count(answers)])}
    prev, breaks = -1, []
    for n, w in enumerate(played):
        p = pos.get(w)
        if p is not None and prev < p <= prev + 3:
            prev, breaks = p, []
            continue
        breaks.append(n)
        if len(breaks) == 3:
            return breaks[0]
    return len(played)


def scheduled_count(answers: list[str]) -> int:
    """How many answers are on the original list (the first part of wordles.json)."""
    return min(ORIGINAL_SCHEDULE, len(answers))


def puzzle_date(index: int) -> date:
    """The date the original schedule set for answer ``index``."""
    if not 0 <= index < ORIGINAL_SCHEDULE:
        raise ValueError(f"answer {index} is not part of the original schedule")
    return EPOCH + timedelta(days=index)


def score(guess: str, answer: str) -> int:
    """Wordle feedback for ``guess`` against ``answer`` as a base-3 integer.

    Repeated letters follow the game's rules: greens are matched first, then
    yellows are given left to right only while unmatched copies of that letter
    remain in the answer. Any further copies are grey.
    """
    result = [0] * 5
    remaining: dict[str, int] = {}
    for i in range(5):
        if guess[i] == answer[i]:
            result[i] = 2
        else:
            remaining[answer[i]] = remaining.get(answer[i], 0) + 1
    for i in range(5):
        if result[i] == 0:
            ch = guess[i]
            if remaining.get(ch, 0) > 0:
                result[i] = 1
                remaining[ch] -= 1
    return sum(v * 3**i for i, v in enumerate(result))


def pattern_to_str(p: int) -> str:
    """Render a pattern as emoji-free letters: G (green), Y (yellow), - (grey)."""
    out = []
    for _ in range(5):
        out.append("-YG"[p % 3])
        p //= 3
    return "".join(out)


def str_to_pattern(s: str) -> int:
    lookup = {"-": 0, "b": 0, "x": 0, ".": 0, "y": 1, "g": 2}
    return sum(lookup[c.lower()] * 3**i for i, c in enumerate(s))


def encode(words: list[str]) -> np.ndarray:
    """Words as an (n, 5) uint8 array of letter codes 0..25."""
    return (np.frombuffer("".join(words).encode(), dtype=np.uint8).reshape(-1, 5) - 97).astype(np.uint8)


def pattern_matrix(guesses: list[str], answers: list[str]) -> np.ndarray:
    """(len(guesses), len(answers)) uint8 matrix of feedback patterns.

    Vectorised over every guess/answer pair; handles repeated letters exactly
    like :func:`score` (verified in the tests).
    """
    g = encode(guesses)[:, None, :]  # (G, 1, 5)
    a = encode(answers)[None, :, :]  # (1, A, 5)
    G, A = len(guesses), len(answers)
    green = g == a  # (G, A, 5)
    result = np.where(green, 2, 0).astype(np.uint8)
    # Count of each letter in the answer that is not already matched green.
    # Build per-letter "available" counts: shape (G, A, 26) would be too big
    # for the full matrix at once, so process guesses in chunks.
    out = np.empty((G, A), dtype=np.uint8)
    chunk = 512
    letters = np.arange(26, dtype=np.uint8)
    a_onehot = (encode(answers)[:, :, None] == letters).astype(np.int16)  # (A, 5, 26)
    for start in range(0, G, chunk):
        sl = slice(start, start + chunk)
        gr = green[sl]  # (c, A, 5)
        res = result[sl].copy()
        # available[c, a, letter] = copies of letter in answer at non-green spots
        avail = np.einsum("cap,apl->cal", (~gr).astype(np.int16), a_onehot)
        gs = np.broadcast_to(g[sl], gr.shape)  # (c, A, 5)
        for i in range(5):
            not_green = ~gr[:, :, i]
            letter = gs[:, :, i].astype(np.intp)
            have = np.take_along_axis(avail, letter[:, :, None], axis=2)[:, :, 0]
            yellow = not_green & (have > 0)
            res[:, :, i] = np.where(yellow, 1, res[:, :, i])
            # consume one copy where a yellow was given
            np.put_along_axis(avail, letter[:, :, None], (have - yellow)[:, :, None], axis=2)
        weights = np.array([1, 3, 9, 27, 81], dtype=np.uint16)
        out[sl] = (res.astype(np.uint16) * weights).sum(axis=2).astype(np.uint8)
    return out


@lru_cache(maxsize=None)
def _cached_matrix(key: str) -> np.ndarray:  # pragma: no cover - convenience
    cache = ROOT / "analysis" / ".cache"
    cache.mkdir(exist_ok=True)
    path = cache / f"{key}.npy"
    answers, guesses = load_lists()
    allw = answers + guesses
    if path.exists():
        m = np.load(path)
        if m.shape == (len(allw), len(answers)):
            return m
    m = pattern_matrix(allw, answers)
    np.save(path, m)
    return m


def full_matrix() -> np.ndarray:
    """Pattern matrix of every valid word (answers first) against every answer."""
    return _cached_matrix("all_vs_answers")


def partition_stats(row: np.ndarray, weights: np.ndarray | None = None):
    """Bucket sizes for one guess over a set of answers (pattern row)."""
    counts = np.bincount(row, minlength=N_PATTERNS)
    return counts


def consistent(guess: str, pattern: int, word: str) -> bool:
    return score(guess, word) == pattern


def hard_mode_ok(history: list[tuple[str, int]], guess: str) -> bool:
    """NYT hard mode: greens must be reused in place, yellows must be reused.

    The NYT check is weaker than "consistent with every clue": it only requires
    revealed greens to stay put and revealed yellow letters to appear somewhere.
    Greys and yellow positions are not enforced.
    """
    for prev, pat in history:
        digits = [(pat // 3**i) % 3 for i in range(5)]
        need: dict[str, int] = {}
        for i, d in enumerate(digits):
            if d == 2 and guess[i] != prev[i]:
                return False
            if d >= 1:
                need[prev[i]] = need.get(prev[i], 0) + 1
        for ch, n in need.items():
            if guess.count(ch) < n:
                return False
    return True
