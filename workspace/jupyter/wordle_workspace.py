"""Shared set-up for the Wordle notebooks.

The notebooks reuse the project's own analysis code in ``analysis/`` (the same
code that produces the website's data), so every number matches the site.

    from wordle_workspace import *
    answers, guesses, words, nA = lists()
    M = matrix()            # every accepted word against every answer (cached)
    bot = solver()          # the greedy bot, with the site's cost curve
"""

from __future__ import annotations

import json
import sys
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "analysis"))

import numpy as np  # noqa: E402

import information as info  # noqa: E402,F401
import wordle  # noqa: E402
from solver import Solver, cost_table, summarize  # noqa: E402,F401
from wordle import ALL_GREEN, N_PATTERNS, pattern_to_str, score, str_to_pattern  # noqa: E402,F401

ABC = "abcdefghijklmnopqrstuvwxyz"
DATA = ROOT / "site" / "public" / "data"
GREEN, YELLOW, GREY = "#6aaa64", "#c9b458", "#787c7e"


@lru_cache(maxsize=None)
def lists():
    """(answers, guesses, words, nA): words = answers + guesses."""
    answers, guesses = wordle.load_lists()
    return answers, guesses, answers + guesses, len(answers)


@lru_cache(maxsize=None)
def index():
    return {w: i for i, w in enumerate(lists()[2])}


def matrix() -> np.ndarray:
    """Pattern matrix (all words × answers), cached in analysis/.cache."""
    return wordle.full_matrix()


def site_data(name: str) -> dict:
    """One of the JSON files the website reads (analysis, openers, strategies, words, galaxy)."""
    return json.loads((DATA / f"{name}.json").read_text())


@lru_cache(maxsize=None)
def solver() -> Solver:
    """The greedy bot with the cost curve the site uses (fitted by analysis/analyze.py)."""
    _, _, words, nA = lists()
    s = Solver(matrix(), words, nA)
    o = site_data("openers")
    s.cost_a, s.cost_b = o["costA"], o["costB"]
    return s


def tiles_html(word: str, pattern: int | None = None, size: int = 34) -> str:
    """A row of Wordle tiles as HTML, coloured by a pattern number."""
    out = []
    for i, ch in enumerate(word.upper()):
        d = (pattern // 3**i) % 3 if pattern is not None else None
        bg = {0: GREY, 1: YELLOW, 2: GREEN, None: "#3a3a3c"}[d]
        out.append(f'<span style="display:inline-block;width:{size}px;height:{size}px;line-height:{size}px;'
                   f'margin:1px;background:{bg};color:#fff;font:700 {size // 2}px sans-serif;text-align:center">{ch}</span>')
    return "".join(out)


def scores(remaining=None, guesses=None) -> dict:
    """Bits, expected answers left, groups, worst case and steps for guesses."""
    s = solver()
    nA = s.n_answers
    remaining = np.arange(nA) if remaining is None else np.asarray(remaining)
    g = np.arange(len(s.words)) if guesses is None else np.asarray(guesses)
    counts = s.bucket_counts(remaining, g).astype(float)
    n = len(remaining)
    c = counts.copy()
    c[:, ALL_GREEN] = 0
    table = cost_table(nA, s.cost_a, s.cost_b)
    return {
        "entropy": info.entropy_rows(counts),
        "expected": (c**2).sum(axis=1) / n,
        "groups": (counts > 0).sum(axis=1),
        "largest": c.max(axis=1),
        "steps": 1 + (c * table[c.astype(int)]).sum(axis=1) / n,
        "solve": counts[:, ALL_GREEN] / n,
    }
