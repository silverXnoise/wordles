"""Analyse the Wordle word lists and write the data the website uses.

Usage (inside the Docker dev container, or any Python 3.11+ with numpy):

    python analysis/analyze.py            # full run (a few minutes)
    python analysis/analyze.py --quick    # skip the slower strategy simulations

Outputs
-------
site/public/data/words.json      answers, guesses and the answer played each day (history)
site/public/data/analysis.json   statistics for the exploration pages
site/public/data/openers.json    opening-guess scores for every accepted word
site/public/data/strategies.json solver simulations and per-answer difficulty
site/public/data/galaxy.json     3D layout of every valid word
analysis/REPORT.md               a written summary of the findings

The information-theory figures (bits, two-step openers, redundancy, luck in
bits) follow the methods in docs/entropy.md and analysis/information.py.
"""

from __future__ import annotations

import argparse
import json
import math
import time
from collections import Counter, defaultdict
from datetime import timedelta
from itertools import combinations
from pathlib import Path

import numpy as np

import information as info
from solver import Solver, cost_table, fit_cost, summarize
from wordle import ALL_GREEN, EPOCH, N_PATTERNS, ROOT, encode, full_matrix, load_history, load_lists, schedule_followed_until, scheduled_count

OUT = ROOT / "site" / "public" / "data"
ABC = "abcdefghijklmnopqrstuvwxyz"
VOWELS = set("aeiou")
SCRABBLE = dict(zip(ABC, [1, 3, 3, 2, 1, 4, 2, 4, 1, 8, 5, 1, 3, 1, 1, 3, 10, 1, 1, 1, 1, 4, 4, 8, 4, 10]))
ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"]
LEFT = set("qwertasdfgzxcvb")
RIGHT = set("yuiophjklnm")
FAMOUS_OPENERS = [
    "salet", "reast", "crate", "trace", "slate", "crane", "carte", "slant", "soare", "roate",
    "raise", "arise", "stare", "irate", "adieu", "audio", "ouija", "later", "tares", "least",
    "house", "train", "great", "media", "pious", "fuzzy", "mamma", "qajaq", "xylyl", "jazzy",
]
# Benchmarks quoted on the site and in docs/entropy.md. Not computed here.
BENCHMARKS = [
    {"label": "Players worldwide (shared on Twitter)", "mean": 3.919, "kind": "human",
     "source": "WordTips analysis of about 140,000 shared scores, reported by Forbes (M. Gardner, 5 March 2022)"},
    {"label": "Players in Sweden, the best country", "mean": 3.72, "kind": "human",
     "source": "WordTips via Forbes (5 March 2022)"},
    {"label": "Perfect play from SALET (old 2,315-word list)", "mean": 3.421, "kind": "optimal",
     "source": "Bertsimas and Paskov, \"An Exact Solution to Wordle\", Operations Research; also A. Selby (7,920 guesses in total)"},
]
TWO_STEP_CANDIDATES = 50  # openers with the most first-guess bits to look two guesses ahead from


def log(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def r(x: float, n: int = 4) -> float:
    return round(float(x), n)


# --------------------------------------------------------------------- general
def letter_stats(words: list[str]) -> dict:
    n = len(words)
    occ = Counter("".join(words))
    contain = Counter(ch for w in words for ch in set(w))
    pos = [[0] * 26 for _ in range(5)]
    for w in words:
        for i, ch in enumerate(w):
            pos[i][ord(ch) - 97] += 1
    return {
        "n": n,
        "occurrences": [occ.get(c, 0) for c in ABC],
        "containing": [contain.get(c, 0) for c in ABC],
        "positional": pos,
    }


def cv_pattern(w: str) -> str:
    return "".join("V" if c in VOWELS else "C" for c in w)


def structure_stats(words: list[str]) -> dict:
    n = len(words)
    vowels = Counter(sum(c in VOWELS for c in w) for w in words)
    vowels_y = Counter(sum(c in VOWELS or c == "y" for c in w) for w in words)
    uniq = Counter(len(set(w)) for w in words)
    cv = Counter(cv_pattern(w) for w in words)
    doubles = Counter()
    for w in words:
        for a, b in zip(w, w[1:]):
            if a == b:
                doubles[a + b] += 1
    repeated_letter = Counter()
    for w in words:
        for ch, k in Counter(w).items():
            if k > 1:
                repeated_letter[ch] += 1
    bigrams = Counter(w[i : i + 2] for w in words for i in range(4))
    starts = Counter(w[:2] for w in words)
    ends = Counter(w[-2:] for w in words)
    scrab = [sum(SCRABBLE[c] for c in w) for w in words]
    return {
        "vowels": [vowels.get(k, 0) for k in range(6)],
        "vowelsWithY": [vowels_y.get(k, 0) for k in range(6)],
        "uniqueLetters": [uniq.get(k, 0) for k in range(1, 6)],
        "cvPatterns": [[p, c] for p, c in cv.most_common()],
        "doubles": doubles.most_common(15),
        "adjacentDouble": sum(any(a == b for a, b in zip(w, w[1:])) for w in words),
        "repeatedLetter": repeated_letter.most_common(26),
        "bigrams": bigrams.most_common(30),
        "startBigrams": starts.most_common(15),
        "endBigrams": ends.most_common(15),
        "scrabbleHist": [scrab.count(k) for k in range(max(scrab) + 1)],
        "scrabbleMean": r(np.mean(scrab), 3),
        "n": n,
    }


def suffix_stats(answers: list[str], guesses: list[str]) -> list[dict]:
    tests = [
        ("ends in S (not SS)", lambda w: w.endswith("s") and not w.endswith("ss")),
        ("ends in ES", lambda w: w.endswith("es")),
        ("ends in ED", lambda w: w.endswith("ed")),
        ("ends in ER", lambda w: w.endswith("er")),
        ("ends in Y", lambda w: w.endswith("y")),
        ("ends in E", lambda w: w.endswith("e")),
        ("ends in ING", lambda w: w.endswith("ing")),
        ("ends in LY", lambda w: w.endswith("ly")),
        ("ends in SS", lambda w: w.endswith("ss")),
        ("starts with S", lambda w: w.startswith("s")),
    ]
    out = []
    for label, f in tests:
        a = sum(map(f, answers))
        g = sum(map(f, guesses))
        out.append({"label": label, "answers": a, "guesses": g,
                    "answerShare": r(a / len(answers)), "guessShare": r(g / len(guesses))})
    return out


def cooccurrence(words: list[str]) -> list[list[int]]:
    m = np.zeros((26, 26), dtype=int)
    for w in words:
        s = sorted({ord(c) - 97 for c in w})
        for a in s:
            m[a, a] += 1
        for a, b in combinations(s, 2):
            m[a, b] += 1
            m[b, a] += 1
    return m.tolist()


def tile_odds(answers: list[str]) -> list[list[list[float]]]:
    """For each letter and position: P(green), P(yellow) if guessed there.

    Yellow here means "the letter is in the answer but not at this position"
    (ignoring how repeated letters in your own guess are scored).
    """
    n = len(answers)
    out = []
    for c in ABC:
        row = []
        for i in range(5):
            g = sum(w[i] == c for w in answers)
            y = sum(w[i] != c and c in w for w in answers)
            row.append([r(g / n), r(y / n)])
        out.append(row)
    return out


# ------------------------------------------------------------------ fun facts
def fun_facts(answers: list[str], guesses: list[str]) -> dict:
    allw = set(answers) | set(guesses)
    aset = set(answers)
    anagrams = defaultdict(list)
    for w in sorted(allw):
        anagrams["".join(sorted(w))].append(w)
    ans_anagrams = defaultdict(list)
    for w in sorted(answers):
        ans_anagrams["".join(sorted(w))].append(w)

    def score(w):
        return sum(SCRABBLE[c] for c in w)

    absent_pos = []
    for i in range(5):
        present = {w[i] for w in answers}
        absent_pos.append("".join(c for c in ABC if c not in present))

    triples = [w for w in sorted(allw) if max(Counter(w).values()) >= 3]
    rare = {c: sorted(w for w in answers if c in w) for c in "jqxz"}
    return {
        "palindromesAnswers": sorted(w for w in answers if w == w[::-1]),
        "palindromesAll": sorted(w for w in allw if w == w[::-1]),
        "semordnilaps": sorted({tuple(sorted((w, w[::-1]))) for w in answers if w[::-1] in allw and w != w[::-1]}),
        "semordnilapsBothAnswers": sorted({tuple(sorted((w, w[::-1]))) for w in answers if w[::-1] in aset and w != w[::-1]}),
        "alphabetical": sorted(w for w in answers if list(w) == sorted(w) and len(set(w)) == 5),
        "alphabeticalLoose": sorted(w for w in answers if list(w) == sorted(w)),
        "reverseAlphabetical": sorted(w for w in answers if list(w) == sorted(w, reverse=True) and len(set(w)) == 5),
        "oneRow": {row: sorted(w for w in answers if set(w) <= set(row)) for row in ROWS},
        "oneRowAll": {row: len([w for w in allw if set(w) <= set(row)]) for row in ROWS},
        "leftHand": sorted(w for w in answers if set(w) <= LEFT),
        "rightHand": sorted(w for w in answers if set(w) <= RIGHT),
        "noVowels": sorted(w for w in answers if not set(w) & VOWELS),
        "noVowelsNoY": sorted(w for w in allw if not set(w) & (VOWELS | {"y"})),
        "fourVowels": sorted(w for w in allw if sum(c in VOWELS for c in w) >= 4),
        "fourVowelsAnswers": sorted(w for w in answers if sum(c in VOWELS for c in w) >= 4),
        "triples": triples,
        "triplesAnswers": [w for w in triples if w in aset],
        "topScrabble": sorted(answers, key=lambda w: (-score(w), w))[:12],
        "lowScrabble": sorted(answers, key=lambda w: (score(w), w))[:12],
        "topScrabbleAll": sorted(allw, key=lambda w: (-score(w), w))[:12],
        "scrabble": {w: score(w) for w in sorted(answers, key=lambda w: (-score(w), w))[:12]},
        "rareLetters": rare,
        "absentByPosition": absent_pos,
        "biggestAnagramSets": sorted((v for v in anagrams.values() if len(v) >= 6), key=lambda v: (-len(v), v))[:10],
        "answerAnagramSets": sorted((v for v in ans_anagrams.values() if len(v) >= 3), key=lambda v: (-len(v), v))[:15],
        "answersWithAnagramPartner": sum(len(v) for v in ans_anagrams.values() if len(v) > 1),
        "uniqueLetterAnswers": sum(len(set(w)) == 5 for w in answers),
        "letterInEveryPosition": [c for c in ABC if all(any(w[i] == c for w in answers) for i in range(5))],
        "neverDoubledInAnswers": [c for c in ABC if not any(w.count(c) > 1 for w in answers)],
    }


def answer_likeness(answers: list[str], guesses: list[str]) -> dict:
    """Score words by how 'answer-like' their letters are (positional log-odds)."""
    pos_a = np.ones((5, 26))
    pos_g = np.ones((5, 26))
    for w in answers:
        for i, c in enumerate(w):
            pos_a[i, ord(c) - 97] += 1
    for w in guesses:
        for i, c in enumerate(w):
            pos_g[i, ord(c) - 97] += 1
    la = np.log(pos_a / pos_a.sum(axis=1, keepdims=True))

    def s(w):
        return float(sum(la[i, ord(c) - 97] for i, c in enumerate(w)))

    scored = sorted(guesses, key=s)
    return {
        "leastAnswerLike": scored[:20],
        "mostAnswerLikeGuesses": scored[::-1][:20],
        "mostTypicalAnswers": sorted(answers, key=s)[::-1][:12],
        "leastTypicalAnswers": sorted(answers, key=s)[:12],
    }


# ---------------------------------------------------------------- neighbours
def families(words: list[str], min_size: int = 5) -> list[dict]:
    fam = defaultdict(list)
    for w in words:
        for i in range(5):
            fam[w[:i] + "_" + w[i + 1 :]].append(w)
    out = [{"mask": k, "words": sorted(v)} for k, v in fam.items() if len(v) >= min_size]
    out.sort(key=lambda d: (-len(d["words"]), d["mask"]))
    return out


def neighbour_graph(answers: list[str]) -> dict:
    idx = {w: i for i, w in enumerate(answers)}
    buckets = defaultdict(list)
    for w in answers:
        for i in range(5):
            buckets[w[:i] + "_" + w[i + 1 :]].append(idx[w])
    edges = set()
    for v in buckets.values():
        for a, b in combinations(sorted(v), 2):
            edges.add((a, b))
    deg = [0] * len(answers)
    parent = list(range(len(answers)))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b in edges:
        deg[a] += 1
        deg[b] += 1
        parent[find(a)] = find(b)
    comps = Counter(find(i) for i in range(len(answers)))
    sizes = sorted(comps.values(), reverse=True)
    top = sorted(range(len(answers)), key=lambda i: (-deg[i], answers[i]))[:15]
    return {
        "edges": sorted(edges),
        "degree": deg,
        "isolated": sum(1 for d in deg if d == 0),
        "componentSizes": sizes[:20],
        "components": len(sizes),
        "mostConnected": [[answers[i], deg[i]] for i in top],
    }


# ------------------------------------------------------------------- openers
def opener_table(M: np.ndarray, words: list[str], n_answers: int, solver: Solver) -> dict:
    W = len(words)
    log("scoring every opening guess")
    chunk = 1024
    expected = np.zeros(W)
    entropy = np.zeros(W)
    buckets = np.zeros(W, dtype=int)
    largest = np.zeros(W, dtype=int)
    steps = np.zeros(W)
    table = cost_table(n_answers, solver.cost_a, solver.cost_b)
    for s in range(0, W, chunk):
        sub = M[s : s + chunk]
        G = sub.shape[0]
        flat = sub.astype(np.int64) + (np.arange(G) * N_PATTERNS)[:, None]
        c = np.bincount(flat.ravel(), minlength=G * N_PATTERNS).reshape(G, N_PATTERNS)
        p = c / n_answers
        with np.errstate(divide="ignore", invalid="ignore"):
            entropy[s : s + G] = -np.where(p > 0, p * np.log2(p), 0).sum(axis=1)
        buckets[s : s + G] = (c > 0).sum(axis=1)
        largest[s : s + G] = c.max(axis=1)
        cg = c.astype(float).copy()
        cg[:, ALL_GREEN] = 0
        expected[s : s + G] = (cg**2).sum(axis=1) / n_answers
        steps[s : s + G] = 1 + (cg * table[cg.astype(int)]).sum(axis=1) / n_answers
    return {"expected": expected, "entropy": entropy, "buckets": buckets, "largest": largest, "steps": steps}


def pattern_distribution(M: np.ndarray, gi: int) -> list[list]:
    c = np.bincount(M[gi], minlength=N_PATTERNS)
    return [[int(p), int(c[p])] for p in np.argsort(-c) if c[p] > 0]


def paper_examples(M: np.ndarray, words: list[str], widx: dict, nA: int) -> dict:
    """The worked examples in Abbasian's paper, recomputed on the current lists."""
    from wordle import pattern_to_str, score, str_to_pattern

    out = {}
    if "crane" in widx and "hurry" in widx:
        p = score("crane", "hurry")
        left = int((M[widx["crane"], :nA] == p).sum())
        out["craneHurry"] = {"pattern": pattern_to_str(p), "before": nA, "after": left,
                             "bits": info.information_gained(nA, left), "paper": {"before": 2315, "after": 90, "bits": 4.68}}
    if "crane" in widx:
        p = str_to_pattern("-YYY-")
        grp = np.flatnonzero(M[widx["crane"], :nA] == p)
        if len(grp) > 1:
            h = info.guess_entropies(M, grp)
            best = np.flatnonzero(np.isclose(h, h.max()))
            out["craneRayon"] = {"pattern": "-YYY-", "answers": [words[i] for i in grp], "bestBits": float(h.max()),
                                 "bestWords": [words[i] for i in best[:12]], "nBest": int(len(best)),
                                 "rayonBits": float(h[widx["rayon"]]) if "rayon" in widx else None}
    return out


def rounded(x, n: int = 4):
    """Round floats (including numpy scalars) inside nested data for JSON."""
    if isinstance(x, dict):
        return {k: rounded(v, n) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [rounded(v, n) for v in x]
    if isinstance(x, (float, np.floating)):
        return round(float(x), n)
    if isinstance(x, np.integer):
        return int(x)
    return x


# ---------------------------------------------------------------- the galaxy
def galaxy(words: list[str]) -> list[list[float]]:
    codes = encode(words)
    X = np.zeros((len(words), 5 * 26 + 26), dtype=np.float32)
    for i in range(5):
        X[np.arange(len(words)), i * 26 + codes[:, i]] = 1.0
    for i in range(5):
        X[np.arange(len(words)), 130 + codes[:, i]] = 0.6
    X -= X.mean(axis=0)
    _, _, vt = np.linalg.svd(X, full_matrices=False)
    P = X @ vt[:3].T
    P /= np.abs(P).max(axis=0)
    return np.round(P, 3).tolist()


# ---------------------------------------------------------------------- main
def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true", help="skip the slow strategy simulations")
    args = ap.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    answers, guesses = load_lists()
    words = answers + guesses
    nA = len(answers)
    nS = scheduled_count(answers)
    widx = {w: i for i, w in enumerate(words)}
    log(f"{nA} answers ({nS} on the original list), {len(guesses)} other accepted guesses")

    played = load_history(ROOT, answers)
    editor_from = schedule_followed_until(played, answers)
    aidx = {w: i for i, w in enumerate(answers)}
    history = [aidx[w] for w in played]  # history[n] = answer index of Wordle #n
    log(f"{len(played)} puzzles played so far")
    (OUT / "words.json").write_text(json.dumps({"epoch": EPOCH.isoformat(), "scheduled": nS, "answers": answers, "guesses": guesses, "history": history}, separators=(",", ":")))

    log("building the pattern matrix")
    M = full_matrix()
    solver = Solver(M, words, nA)

    # ---- strategies (also fits the cost curve the bot uses)
    log("fitting the cost curve from a first solver pass")
    res, nodes = solver.play_all(widx["salet"], "expected")
    pts = [(len(R), float((res[R] - d + 1).mean())) for R, d in nodes]
    solver.cost_a, solver.cost_b = fit_cost(pts)
    log(f"h(n) = 1 + {solver.cost_a:.4f} ln n + {solver.cost_b:.4f} ln^2 n")

    ot = opener_table(M, words, nA, solver)
    order_steps = np.argsort(ot["steps"], kind="stable")
    order_entropy = np.argsort(-ot["entropy"], kind="stable")
    order_expected = np.argsort(ot["expected"], kind="stable")
    rank_steps = np.empty(len(words), dtype=int)
    rank_steps[order_steps] = np.arange(1, len(words) + 1)
    rank_entropy = np.empty(len(words), dtype=int)
    rank_entropy[order_entropy] = np.arange(1, len(words) + 1)

    openers = {
        "costA": r(solver.cost_a, 6),
        "costB": r(solver.cost_b, 6),
        "expected": [r(x, 2) for x in ot["expected"]],
        "entropy": [r(x, 3) for x in ot["entropy"]],
        "buckets": ot["buckets"].tolist(),
        "largest": ot["largest"].tolist(),
        "steps": [r(x, 4) for x in ot["steps"]],
    }
    (OUT / "openers.json").write_text(json.dumps(openers, separators=(",", ":")))

    def opener_row(i):
        i = int(i)
        return {"word": words[i], "answer": i < nA, "expected": r(ot["expected"][i], 2), "entropy": r(ot["entropy"][i], 3),
                "buckets": int(ot["buckets"][i]), "largest": int(ot["largest"][i]), "steps": r(ot["steps"][i], 4),
                "rankSteps": int(rank_steps[i]), "rankEntropy": int(rank_entropy[i])}

    ans_order = [i for i in order_steps if i < nA]
    opener_summary = {
        "bestSteps": [opener_row(i) for i in order_steps[:25]],
        "bestEntropy": [opener_row(i) for i in order_entropy[:25]],
        "bestExpected": [opener_row(i) for i in order_expected[:25]],
        "bestAnswers": [opener_row(i) for i in ans_order[:15]],
        "worst": [opener_row(i) for i in order_steps[::-1][:15]],
        "worstAnswers": [opener_row(i) for i in ans_order[::-1][:10]],
        "famous": [opener_row(widx[w]) for w in FAMOUS_OPENERS if w in widx],
        "distributions": {w: pattern_distribution(M, widx[w]) for w in ["salet", "crane", "adieu", "fuzzy"] if w in widx},
    }

    # ---- information theory (docs/entropy.md)
    log("information: lists, paper examples, two-step openers")
    all_answers = np.arange(nA)
    information = info.list_information(answers, guesses)
    information["costInBits"] = info.cost_in_bits(solver.cost_a, solver.cost_b)
    information["benchmarks"] = BENCHMARKS
    information["paperExamples"] = paper_examples(M, words, widx, nA)
    cands = [int(i) for i in order_entropy[: (TWO_STEP_CANDIDATES if not args.quick else 3)]]
    cands += [widx[w] for w in ("salet", "crane", "trace", "adieu") if w in widx and widx[w] not in cands]
    two = []
    for i in cands:
        h1, h2 = info.two_step_entropy(M, i, all_answers)
        two.append({**opener_row(i), "bits1": r(h1, 3), "bits2": r(h2, 3), "total": r(h1 + h2, 3)})
    two.sort(key=lambda d: -d["total"])
    for k, d in enumerate(two, 1):
        d["rankTwoStep"] = k
    opener_summary["bestTwoStep"] = two
    opener_summary["twoStepPool"] = len(cands)

    # Strategy simulations
    sims = []
    plan = [("salet", "steps", False), ("salet", "steps", True)]
    if not args.quick:
        plan += [("salet", "entropy", False), ("salet", "information", False), ("salet", "expected", False)]
        best_entropy_word = words[int(order_entropy[0])]
        for w in ["reast", "crane", "slate", "trace", "crate", "raise", "stare", "adieu", "audio", best_entropy_word]:
            plan.append((w, "steps", False))
        for w in ["crane", "adieu"]:
            plan.append((w, "steps", True))
    seen = set()
    per_answer = {}
    for opener, heur, hard in plan:
        if (opener, heur, hard) in seen:
            continue
        seen.add((opener, heur, hard))
        t = time.time()
        res, _ = solver.play_all(widx[opener], heur, hard)
        s = summarize(res)
        s.update({"opener": opener, "heuristic": heur, "hard": hard, "seconds": r(time.time() - t, 1)})
        worst = np.argsort(-res, kind="stable")[:12]
        s["worst"] = [[answers[i], int(res[i])] for i in worst]
        sims.append(s)
        if opener == "salet" and heur == "steps":
            per_answer["hard" if hard else "normal"] = res.tolist()
        log(f"  {opener:6} {heur:8} {'hard' if hard else 'normal':6} mean {s['mean']:.3f} fails {s['fails']} ({s['seconds']}s)")

    log("information: expected and actual bits per turn")
    information["games"] = info.game_information(solver, widx["salet"], "steps")
    information["games"]["opener"] = "salet"

    diff = np.array(per_answer["normal"])
    diff_h = np.array(per_answer["hard"])
    strategies = {"costA": r(solver.cost_a, 6), "costB": r(solver.cost_b, 6), "simulations": sims, "difficulty": per_answer}
    (OUT / "strategies.json").write_text(json.dumps(strategies, separators=(",", ":")))

    # ---- general analysis
    log("general statistics")
    fam_answers = families(answers, 5)
    fam_all = families(words, 12)
    graph = neighbour_graph(answers)
    analysis = {
        "counts": {"answers": nA, "guesses": len(guesses), "total": len(words),
                   "scheduled": nS, "added": nA - nS,
                   "played": len(played), "playedWords": len(set(played)), "repeats": len(played) - len(set(played)),
                   "firstDate": EPOCH.isoformat(),
                   "lastPlayed": (EPOCH + timedelta(days=len(played) - 1)).isoformat() if played else None,
                   "editorFrom": editor_from, "editorFromDate": (EPOCH + timedelta(days=editor_from)).isoformat()},
        "letters": {"answers": letter_stats(answers), "guesses": letter_stats(guesses)},
        "structure": {"answers": structure_stats(answers), "guesses": structure_stats(guesses)},
        "suffixes": suffix_stats(answers, guesses),
        "cooccurrence": cooccurrence(answers),
        "tileOdds": tile_odds(answers),
        "facts": fun_facts(answers, guesses),
        "likeness": answer_likeness(answers, guesses),
        "families": fam_answers[:40],
        "familiesAll": [{"mask": f["mask"], "size": len(f["words"]), "answers": sum(w in set(answers) for w in f["words"]), "words": f["words"]} for f in fam_all[:12]],
        "graph": graph,
        "openers": opener_summary,
        "information": rounded(information),
        "difficultySummary": {
            "normal": summarize(diff), "hard": summarize(diff_h),
            "hardest": [[answers[i], int(diff[i]), int(diff_h[i])] for i in np.lexsort((-diff_h, -diff))[:20]],
            "hardestHard": [[answers[i], int(diff_h[i])] for i in np.argsort(-diff_h, kind="stable")[:20]],
        },
    }
    (OUT / "analysis.json").write_text(json.dumps(analysis, separators=(",", ":")))

    log("word galaxy layout")
    (OUT / "galaxy.json").write_text(json.dumps(galaxy(words), separators=(",", ":")))

    write_report(analysis, sims, solver.cost_a, solver.cost_b)
    for f in sorted(OUT.glob("*.json")):
        log(f"wrote {f.relative_to(ROOT)} ({f.stat().st_size / 1024:.0f} KB)")


def write_report(a: dict, sims: list[dict], cost_a: float, cost_b: float) -> None:
    la = a["letters"]["answers"]
    lg = a["letters"]["guesses"]
    sa = a["structure"]["answers"]
    f = a["facts"]
    o = a["openers"]
    top_letters = sorted(zip(ABC, la["containing"]), key=lambda t: -t[1])
    plural = next(s for s in a["suffixes"] if s["label"].startswith("ends in S"))
    lines = [
        "# Wordle word lists: findings",
        "",
        "_Generated by `analysis/analyze.py`. Do not edit by hand; rerun the script._",
        "",
        "## The lists",
        "",
        f"- **{a['counts']['answers']:,} answers** (`wordles.json`): the {a['counts']['scheduled']:,} words of the original game's answer list, in its order, "
        f"then {a['counts']['added']:,} words the NYT has used as answers that were not on that list, in the order they were first played.",
        f"- **{a['counts']['guesses']:,} other accepted guesses** (`nonwordles.json`). The two lists never overlap, "
        f"so {a['counts']['total']:,} words are accepted in total.",
        f"- **{a['counts']['played']:,} puzzles played** (`history.json`) from Wordle #0 (*cigar*, {a['counts']['firstDate']}) "
        f"to #{a['counts']['played'] - 1} ({a['counts']['lastPlayed']}), using {a['counts']['playedWords']:,} different words "
        f"({a['counts']['repeats']} answers have been used twice).",
        f"- The answers followed the original list's order, apart from a few words the NYT dropped, through Wordle #{a['counts']['editorFrom'] - 1}. "
        f"From #{a['counts']['editorFrom']} ({a['counts']['editorFromDate']}) the NYT's editor has chosen them.",
        "",
        "## Letters",
        "",
        "- Letters found in the most answers: " + ", ".join(f"**{c.upper()}** ({n})" for c, n in top_letters[:8]) + ".",
        "- Rarest: " + ", ".join(f"{c.upper()} ({n})" for c, n in top_letters[::-1][:5]) + ".",
        f"- {plural['answerShare']:.1%} of answers end in a single S, against {plural['guessShare']:.1%} of the other accepted guesses: plurals were deliberately kept out of the answers.",
        f"- {f['uniqueLetterAnswers']} answers ({f['uniqueLetterAnswers'] / la['n']:.0%}) use five different letters; {sa['adjacentDouble']} have a doubled letter side by side.",
        "- Letters that never appear in a given position of any answer: "
        + "; ".join(f"position {i + 1}: {s.upper() or 'none'}" for i, s in enumerate(f["absentByPosition"])) + ".",
        "",
        "## Openers",
        "",
        f"Scored against all {a['counts']['answers']:,} answers. *Steps* is the estimated number of guesses to solve when starting with the word "
        f"(lower is better), using h(n) = 1 + {cost_a:.3f}·ln(n) {cost_b:+.3f}·ln²(n) (never decreasing) for the guesses still needed once n answers remain.",
        "",
        "| Rank | Word | Steps | Expected answers left | Bits |",
        "|---:|---|---:|---:|---:|",
    ]
    for i, row in enumerate(o["bestSteps"][:10], 1):
        lines.append(f"| {i} | {row['word']} | {row['steps']:.3f} | {row['expected']:.1f} | {row['entropy']:.2f} |")
    lines += ["", "Famous openers: " + ", ".join(f"{row['word']} (#{row['rankSteps']:,})" for row in o["famous"][:16]) + ".", ""]
    inf = a["information"]
    lines += ["## Information", "",
              "Bits, entropy and redundancy as described in `docs/entropy.md`.", "",
              f"- Picking one answer out of {inf['answers']['words']:,} carries {inf['answers']['bits']:.2f} bits; any five letters could carry "
              f"{inf['answers']['maxBits']:.2f}. In Shannon's terms the answer list is {inf['answers']['redundancy']:.0%} redundant "
              f"(all {inf['all']['words']:,} accepted words: {inf['all']['redundancy']:.0%}).",
              f"- A guess can tell you at most {inf['maxGuessBits']:.2f} bits (243 colour patterns). The best first guess by information, "
              f"**{o['bestEntropy'][0]['word']}**, gives {o['bestEntropy'][0]['entropy']:.2f}.",
              "- Each letter of an answer, given the letters before it, carries "
              + ", ".join(f"{b:.2f}" for b in inf["chain"]["answers"]) + " bits (positions 1 to 5).",
              ]
    ex = inf["paperExamples"].get("craneHurry")
    if ex:
        lines.append(f"- The paper's example, CRANE against HURRY ({ex['pattern']}), now leaves {ex['after']} of {ex['before']:,} answers: "
                     f"{ex['bits']:.2f} bits (the paper: 90 of 2,315, 4.68 bits).")
    lines += ["", "Openers ranked by the information you can expect from the first two guesses (3Blue1Brown's two-step entropy), "
              f"from the {o['twoStepPool']} openers with the most first-guess bits:", "",
              "| Rank | Word | 1st guess bits | 2nd guess bits | Total | Steps rank |", "|---:|---|---:|---:|---:|---:|"]
    for row in o["bestTwoStep"][:10]:
        lines.append(f"| {row['rankTwoStep']} | {row['word']} | {row['bits1']:.3f} | {row['bits2']:.3f} | {row['total']:.3f} | #{row['rankSteps']:,} |")
    g1 = inf["games"]["turns"]
    lines += ["", "Bits the bot (opening " + inf["games"]["opener"].upper() + ", fewest steps) learns per turn, averaged over every answer: "
              + ", ".join(f"turn {t['turn']}: {t['expected']:.2f}" for t in g1[:4]) + ".", ""]
    lines += ["## Strategy simulations", "", "A greedy solver played every answer. Guess counts:", "",
              "| Opener | Heuristic | Mode | Average | Worst | Over 6 |", "|---|---|---|---:|---:|---:|"]
    for s in sims:
        lines.append(f"| {s['opener']} | {s['heuristic']} | {'hard' if s['hard'] else 'normal'} | {s['mean']:.3f} | {s['max']} | {s['fails']} |")
    d = a["difficultySummary"]
    lines += ["", "Hardest answers for the solver (normal / hard mode guesses): "
              + ", ".join(f"{w} ({n}/{h})" for w, n, h in d["hardest"][:10]) + ".", ""]
    lines += ["## Traps", "",
              "Groups of answers that differ in only one letter are what sink players, especially in hard mode:", ""]
    for fam in a["families"][:8]:
        lines.append(f"- `{fam['mask'].upper()}`: {', '.join(fam['words'])} ({len(fam['words'])})")
    g = a["graph"]
    lines += ["", f"Linking answers that differ by one letter gives {len(g['edges']):,} links; {g['isolated']} answers have no such neighbour. "
              f"The most connected: " + ", ".join(f"{w} ({k})" for w, k in g["mostConnected"][:6]) + ".", ""]
    lines += ["## Oddities", "",
              f"- Palindromes among answers: {', '.join(f['palindromesAnswers']) or 'none'}.",
              f"- Answers with letters in alphabetical order: {', '.join(f['alphabetical'])}.",
              f"- Answers with no A, E, I, O or U: {', '.join(f['noVowels'])}.",
              f"- Answers with a letter three times: {', '.join(f['triplesAnswers']) or 'none'}.",
              f"- Highest Scrabble score: {', '.join(f'{w} ({s})' for w, s in list(f['scrabble'].items())[:5])}.",
              f"- Biggest anagram set among all accepted words: {', '.join(f['biggestAnagramSets'][0])}.",
              f"- Answers typed on the top keyboard row only: {', '.join(f['oneRow']['qwertyuiop'])}.",
              ""]
    (ROOT / "analysis" / "REPORT.md").write_text("\n".join(lines))
    log("wrote analysis/REPORT.md")


if __name__ == "__main__":
    main()
