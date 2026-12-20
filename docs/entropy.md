# Using information entropy to analyse Wordle

*A short report for this repository, December 2026. It builds on Cameron Abbasian's essay "Using information entropy to 'solve' Wordle"[^abbasian] and the sources it cites, and recomputes every figure on the current word lists: 2,400 answers and 14,855 accepted words. The numbers come from `analysis/information.py` and `analysis/analyze.py`; the website shows them in chapter 8 ("Bits of information"), on the bot's guess cards and in the strategy lab, and `workspace/` reproduces them in Jupyter and Octave.*

## 1. Bits: the information in one outcome

Claude Shannon's measure of information[^shannon] asks how surprising an outcome is. An outcome with probability *p* carries

$$h(x) = -\log_2 p(x) \text{ bits.}$$

Each bit halves the possibilities: guessing a card's suit correctly (*p* = 1/4) is worth 2 bits; a 1-in-8 event is worth 3.[^brownlee] In Wordle every answer is equally likely as far as a player knows, so the probability of a colour pattern is simply the share of remaining answers that would produce it, and the information a guess gave you is

$$\log_2\frac{\text{answers before}}{\text{answers after}}.$$

Abbasian's example: CRANE against HURRY shows only a yellow R. On the old list that left 90 of 2,315 answers, 4.68 bits. On today's list it leaves **94 of 2,400, or 4.67 bits**. The site's guess tester now shows this figure for every guess you play, next to what the guess was worth on average.

Finding one answer among 2,400 takes log₂ 2,400 = **11.23 bits** in total, however you get there. A single guess can produce at most 3⁵ = 243 colour patterns, so it can never tell you more than log₂ 243 = **7.92 bits**.

## 2. Entropy: what a guess is worth before you play it

Knowing the bits after the fact doesn't help you choose. Entropy is the information you can *expect*: the average of −log₂ *p* over every colour pattern the guess could produce, weighted by how likely each is,

$$H = -\sum_x p(x)\log_2 p(x).$$

It is largest when the guess splits the answers into many groups of similar size. Abbasian's second example: after CRANE shows a yellow R, A and N, ten answers remain (*manor, apron, angry, lunar, adorn, randy, nadir, sonar, baron, rayon*). RAYON gives each a different pattern, so it is worth log₂ 10 = **3.32 bits**, the most possible. On today's list 17 other words tie with it, among them *labor, razor, mayor* and *annoy*.

### Best openers by information

| Rank | Opener | Bits | Rank by estimated guesses |
|---:|---|---:|---:|
| 1 | TARSE | 5.953 | 1 |
| 2 | TIARE | 5.926 | 7 |
| 3 | SOARE | 5.888 | 15 |
| 4 | ROATE | 5.882 | 31 |
| 5 | RAISE | 5.878 | 22 |
| 8 | SLATE | 5.850 | 3 |
| 9 | SALET | 5.836 | 6 |
| 14 | TRACE | 5.819 | 4 |
| 41 | CRANE | 5.728 | 14 |
| 3,464 | ADIEU | 4.883 | 7,435 |

*"Rank by estimated guesses" is the site's main ranking: the expected number of guesses to finish when the bot opens with that word (section 4).*

## 3. What has changed since the paper, and two corrections

- **The lists.** The paper used the game's original lists from early 2022 (2,315 answers, 12,972 accepted words).[^cfreshman] This repository now has 2,400 answers (the 2,309 still on the original list plus 91 other words the New York Times has used as answers) and 14,855 accepted words. Every figure here uses the current lists, so they differ slightly from the paper's.
- **SALET is not the highest-entropy opener.** The paper says SALET has the highest information entropy. On today's lists it is ninth (TARSE is first, and CRANE, which the paper puts close behind, is 41st). I couldn't get the paper's own 2,315-word list to recheck its ranking there. SALET's reputation comes from a different measure: it is the opener with the lowest average under *perfect* play, 3.421 guesses on the old list, found by exhaustive search (Alex Selby;[^selby] Bertsimas and Paskov[^bertsimas]). Maximising entropy at every step is a good heuristic, not the optimum.
- **The 3.42 average.** The paper attributes an average of about 3.42 to Jonathan Olson's entropy-based solver.[^olson] I could not read the figure on that page (it is an interactive app), but 3.421 is exactly the optimal average reported by Selby and by Bertsimas and Paskov. A greedy entropy bot does slightly worse: ours averages **3.448** from SALET on the current list (section 4).
- **Human averages.** The paper quotes a global average of 4.016 from Photutorial; that page no longer exists, so I could not check it. Forbes, reporting WordTips' analysis of about 140,000 scores shared on Twitter, gives **3.919** worldwide, **3.72** for Sweden (the best country) and **3.89** for the UK,[^forbes] matching the paper's Sweden and UK figures. Shared scores skew towards good games, so real averages are probably higher.

## 4. Beyond one guess

Entropy is greedy: it values the next guess only. Two refinements from 3Blue1Brown's videos,[^3b1b] both now in the analysis:

**Looking two guesses ahead.** For an opener, find the best second guess (most bits) for each colour pattern it can produce, and add the bits you can expect from it. The top of the ranking, from the 50 openers with the most first-guess bits:

| Opener | 1st guess | + best 2nd | Total |
|---|---:|---:|---:|
| TARSE | 5.953 | 4.127 | 10.080 |
| SLATE | 5.850 | 4.211 | 10.061 |
| SLANE | 5.764 | 4.285 | 10.049 |
| REAST | 5.869 | 4.175 | 10.044 |
| SALET | 5.836 | 4.202 | 10.038 |
| TRACE | 5.819 | 4.218 | 10.037 |

Two guesses typically recover about 10 of the 11.23 bits. Weaker openers can set up stronger second guesses: SLANE ranks 27th alone but 3rd as a pair, while TIARE (2nd alone) falls to 10th.

**Turning bits into guesses.** Bits are not guesses: you also want the guess to have a chance of being right. 3Blue1Brown's second solver scores a guess as *p* + (1 − *p*)(1 + *f*(*U*)), where *p* is the chance it is the answer, *U* the uncertainty in bits it leaves on average, and *f* an empirical curve for "guesses still needed with *U* bits left". The site's bot already used a sharper version of the same idea: it estimates the guesses needed for every group a guess leaves, with a curve *h*(*n*) = 1 + *a* ln *n* + *b* ln² *n* fitted from its own games. Written in bits (*u* = log₂ *n*), that curve is **h = 1 + 0.458 u − 0.029 u²**, the counterpart of 3Blue1Brown's *f*. The 3Blue1Brown score is now a strategy of its own ("information + chance it's right") in the lab and in `analysis/solver.py`, using the same curve.

Every answer played from SALET, normal mode:

| Strategy | Average guesses | Worst | Solved in 2 | In 5 or 6 |
|---|---:|---:|---:|---:|
| Fewest estimated guesses (the site's bot) | 3.445 | 6 | 98 | 110 |
| Information + chance it's right (3Blue1Brown) | 3.445 | 6 | 96 | 105 |
| Most information (the paper) | 3.448 | 6 | 79 | 57 |
| Smallest expected group | 3.462 | 6 | 81 | 51 |
| Perfect play, old 2,315-word list[^bertsimas] | 3.421 | 5 | | |

The strategies differ by only 0.02 guesses on average, but in character: pure entropy takes fewer risks (fewer five- and six-guess games) and wins in two less often, because it never values a guess for possibly being the answer.

## 5. The entropy of the word lists themselves

Shannon defined the **redundancy** of a source as one minus the ratio of its entropy to the most it could have with the same symbols, and estimated it at about 50% for written English, noting that crosswords are just possible at that level.[^shannon] Applied to Wordle: picking one of 2,400 answers carries 11.23 bits, while five letters could carry 5 log₂ 26 = 23.50. The answer list is **52% redundant**; all 14,855 accepted words together are 41% redundant.

Where the redundancy sits shows up in the chain rule: the bits carried by each letter given the letters before it.

| Position | 1 | 2 | 3 | 4 | 5 | Total |
|---|---:|---:|---:|---:|---:|---:|
| On its own | 4.20 | 3.85 | 4.10 | 4.15 | 3.76 | 20.06 |
| Given the letters before it | 4.20 | 2.90 | 2.57 | 1.28 | 0.29 | 11.23 |

Once you know an answer's first four letters, the fifth carries only 0.29 bits. That is why "?IGHT" traps exist: when only the last letter is unknown, it is often one of several. Neighbouring positions share the most information (positions 4 and 5: 1.12 bits; 1 and 2: 0.95), letters far apart the least (1 and 4: 0.24).

## 6. Luck, measured in bits

The bits a guess actually gives you minus the bits it was expected to give is a natural measure of luck. Averaged over every answer the two are always equal (entropy *is* that average), so luck averages to zero. For SALET the first guess's luck has a spread (standard deviation) of **1.79 bits**: a lucky first guess can save the equivalent of nearly two halvings. The bot, opening with SALET, gets 5.84 of the 11.23 bits from its first guess, 4.18 from its second and most of the remaining 1.2 from its third. The site's luck gauge measures luck by groups rather than bits, but each guess card now shows both.

## 7. Limits

- **Equally likely answers.** All of this assumes every remaining answer is equally likely, which is fair when the answer list is known. 3Blue1Brown also built a version for players who don't know the list, weighting words by how common they are; since the Times now picks answers by hand, such priors may matter again. They are not modelled here.
- **Greedy is not optimal.** Every strategy here looks at most two guesses ahead. Exhaustive search does better (3.421 against 3.445 on comparable lists).
- **Hard mode** restricts which guesses are allowed; entropy still works, but the gap between strategies widens (the site's bot averages 3.533 with seven losses from SALET).

## Where it lives in the code

| What | Where |
|---|---|
| Bits, entropy, two-step entropy, redundancy, chain and mutual information, bits per turn | `analysis/information.py` (tested in `analysis/test_information.py`) |
| The 3Blue1Brown strategy | `analysis/solver.py` (`information`), `site/src/core/bot.js` (`informationScore`) |
| Results on the site | `site/public/data/analysis.json` (`information`, `openers.bestTwoStep`), chapter 8 of the site, the bot's guess cards and summary, the lab |
| Notebooks and Octave scripts | `workspace/` (see its README) |

## Sources

[^abbasian]: Cameron Abbasian, "Using information entropy to 'solve' Wordle" (essay, undated), supplied by the repository owner.
[^shannon]: Claude E. Shannon, "A Mathematical Theory of Communication", *Bell System Technical Journal* 27 (1948); sections 6 (entropy, Theorem 2) and 7 (relative entropy, redundancy of English, the crossword remark). Copy at <https://people.math.harvard.edu/~ctm/home/text/others/shannon/entropy/entropy.pdf>.
[^brownlee]: Jason Brownlee, "A Gentle Introduction to Information Entropy", Machine Learning Mastery (2019, updated 2020): <https://machinelearningmastery.com/what-is-information-entropy/>.
[^cfreshman]: cfreshman, Wordle answer and allowed-guess lists (GitHub gist, 2022): <https://gist.github.com/cfreshman/dec102adb5e60a8299857cbf78f6cf57>.
[^3b1b]: Grant Sanderson (3Blue1Brown), "Solving Wordle using information theory" (6 February 2022) and "Oh, wait, actually the best Wordle opener is not 'crane'…" (13 February 2022): <https://www.3blue1brown.com/lessons/wordle>, <https://www.3blue1brown.com/lessons/wordle-2>, video <https://www.youtube.com/watch?v=v68zYyaEmEA>. The two-step ranking and the "probability plus remaining uncertainty" score follow the methods in the videos and their published simulation code (`_2022/wordle/simulations.py` in 3b1b/videos); no code was copied.
[^selby]: Alex Selby, wordle solver (MIT License): <https://github.com/alex1770/wordle>. SALET's optimal total of 7,920 guesses over 2,315 answers is 3.421 per game.
[^bertsimas]: Dimitris Bertsimas and Alex Paskov, "An Exact Solution to Wordle", *Operations Research* (doi:10.1287/opre.2022.0434); summarised by MIT Sloan, "How an algorithm solves Wordle" (20 September 2022): <https://mitsloan.mit.edu/ideas-made-to-matter/how-algorithm-solves-wordle>.
[^olson]: Jonathan Olson, Wordle solver: <https://jonathanolson.net/wordle-solver/> (an interactive app; its figures could not be read for this report).
[^forbes]: Matt Gardner, "Wordle Stats Reveal 10 Best Countries—And America Misses Out", *Forbes* (5 March 2022), reporting WordTips' analysis of shared scores: <https://www.forbes.com/sites/mattgardner1/2022/03/05/wordle-stats-reveal-10-best-countries-and-america-misses-out/>.

All web sources were read on 20 December 2026.
