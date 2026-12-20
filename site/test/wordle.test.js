import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { consistentGuesses, evaluateGuess, filterRemaining, luckScore, partition, rankGuesses, skillScore } from '../src/core/bot.js';
import {
  costTable,
  encodeWords,
  hardModeMask,
  hardModeViolation,
  keyStates,
  patternToString,
  puzzleDate,
  score,
  scoreCodes,
} from '../src/core/wordle.js';

const root = new URL('../../', import.meta.url);
const answers = JSON.parse(readFileSync(new URL('wordles.json', root)));
const guesses = JSON.parse(readFileSync(new URL('nonwordles.json', root)));

describe('feedback', () => {
  it.each([
    ['crane', 'crane', 'GGGGG'],
    ['speed', 'abide', '--Y-Y'],
    ['eerie', 'there', 'Y-Y-G'],
    ['lolly', 'hello', '-YGG-'],
    ['geese', 'eerie', '-GY-G'],
    ['abbey', 'babes', 'YYGG-'],
    ['mamma', 'maxim', 'GGY--'],
    ['fuzzy', 'jazzy', '--GGG'],
  ])('%s against %s is %s', (g, a, want) => {
    expect(patternToString(score(g, a))).toBe(want);
  });

  it('matches the Python matrix on a random sample', () => {
    // A brute-force reference implementation written independently.
    const ref = (g, a) => {
      const res = [0, 0, 0, 0, 0];
      const left = [...a];
      for (let i = 0; i < 5; i++) if (g[i] === a[i]) { res[i] = 2; left[i] = null; }
      for (let i = 0; i < 5; i++) {
        if (res[i]) continue;
        const j = left.indexOf(g[i]);
        if (j >= 0) { res[i] = 1; left[j] = null; }
      }
      return res.reduce((s, t, i) => s + t * 3 ** i, 0);
    };
    const words = [...answers, ...guesses];
    const codes = encodeWords(words);
    let seed = 42;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (let k = 0; k < 20000; k++) {
      const g = rnd(words.length);
      const a = rnd(answers.length);
      expect(scoreCodes(codes, g, a)).toBe(ref(words[g], words[a]));
    }
  });
});

describe('hard mode', () => {
  const hist = [{ guess: 'crane', pattern: 2 + 1 * 9 }]; // C green, A yellow
  it('enforces greens and yellows like the NYT', () => {
    expect(hardModeViolation(hist, 'cabin')).toBeNull();
    expect(hardModeViolation(hist, 'tabby')).toMatch(/1st letter must be C/);
    expect(hardModeViolation(hist, 'civic')).toMatch(/contain A/);
  });
  it('mask agrees with the single-word check', () => {
    const words = [...answers.slice(0, 400), 'cabin', 'tabby', 'civic'];
    const codes = encodeWords(words);
    const mask = hardModeMask(codes, words.length, hist);
    words.forEach((w, i) => expect(Boolean(mask[i])).toBe(hardModeViolation(hist, w) === null));
  });
});

describe('bot', () => {
  const words = [...answers, ...guesses];
  const codes = encodeWords(words);
  const cost = costTable(words.length, 0.65, -0.06);
  const remaining = Array.from({ length: answers.length }, (_, i) => i);

  it('cost table is non-decreasing with h(1)=1, h(2)=1.5', () => {
    expect(cost[1]).toBe(1);
    expect(cost[2]).toBe(1.5);
    for (let n = 2; n < cost.length; n++) expect(cost[n]).toBeGreaterThanOrEqual(cost[n - 1]);
  });

  it('scores a strong opener better than a weak one', () => {
    const salet = evaluateGuess(codes, words.indexOf('salet'), remaining, cost);
    const fuzzy = evaluateGuess(codes, words.indexOf('fuzzy'), remaining, cost);
    expect(salet.steps).toBeLessThan(fuzzy.steps);
    expect(salet.entropy).toBeGreaterThan(5.8);
    expect(salet.groups).toBeGreaterThan(fuzzy.groups);
  });

  it('partition sizes add up', () => {
    const parts = partition(codes, words.indexOf('crane'), remaining);
    expect(parts.reduce((s, [, c]) => s + c, 0)).toBe(answers.length);
  });

  it('ranks guesses and finds the answer when two remain', () => {
    const two = [answers.indexOf('fight'), answers.indexOf('night')];
    const top = rankGuesses(codes, remaining, two, cost, 3);
    expect(two).toContain(top[0].index);
  });

  it('skill and luck stay in range', () => {
    expect(skillScore(3.5, 3.5)).toBe(99);
    expect(skillScore(5, 3.5)).toBeLessThan(10);
    expect(luckScore([[242, 1], [0, 9]], 242)).toBe(99);
    expect(luckScore([[1, 5], [0, 5]], 0)).toBe(50);
  });

  it('maps the schedule to dates', () => {
    expect(puzzleDate('2021-06-19', 0).toISOString().slice(0, 10)).toBe('2021-06-19');
    expect(answers[219]).toBe('knoll');
  });

  it('sticks to the clues when asked: no ruled-out letters, greens and yellows kept', () => {
    for (const [answer, guesses] of [['tight', ['salet']], ['bound', ['crane', 'pilot']], ['knoll', ['crane']], ['eerie', ['geese']]]) {
      const history = guesses.map((g) => ({ g: words.indexOf(g), pattern: score(g, answer) }));
      let rem = remaining;
      for (const h of history) rem = filterRemaining(codes, rem, h.g, h.pattern);
      const allowed = consistentGuesses(codes, words.length, history);
      // Every remaining answer fits the clues, so it is always allowed.
      for (const a of rem) expect(allowed).toContain(a);
      const top = rankGuesses(codes, allowed, rem, cost, 10);
      expect(top.length).toBeGreaterThan(0);
      for (const t of top) {
        const w = words[t.index];
        for (const { g, pattern } of history) {
          const prev = words[g];
          const tiles = [0, 1, 2, 3, 4].map((i) => Math.floor(pattern / 3 ** i) % 3);
          tiles.forEach((s2, i) => {
            if (s2 === 2) expect(w[i]).toBe(prev[i]); // green kept in place
            if (s2 === 1) { expect(w).toContain(prev[i]); expect(w[i]).not.toBe(prev[i]); } // yellow moved
            const usedElsewhere = tiles.some((u, j) => u > 0 && prev[j] === prev[i]);
            if (s2 === 0 && !usedElsewhere) expect(w).not.toContain(prev[i]); // grey letter ruled out
          });
        }
      }
    }
  });
});

describe('keyboard colours', () => {
  it('marks ruled-out letters grey and keeps the best state for each letter', () => {
    const history = ['crane', 'pilot'].map((g) => ({ guess: g, pattern: score(g, 'knoll') }));
    const k = keyStates(history);
    for (const c of 'craepit') expect(k[c]).toBe(0); // eliminated
    expect(k.n).toBe(1);
    expect(k.l).toBe(1);
    expect(k.o).toBe(1);
    expect(k.k).toBeUndefined(); // never guessed
  });
  it('does not mark a letter grey when another copy of it scored', () => {
    // SPEED against ABIDE: the second E is grey, but the first is yellow.
    expect(keyStates([{ guess: 'speed', pattern: score('speed', 'abide') }]).e).toBe(1);
    // A green in a later guess beats an earlier yellow.
    const h = [{ guess: 'tread', pattern: score('tread', 'eerie') }, { guess: 'eerie', pattern: score('eerie', 'eerie') }];
    expect(keyStates(h).e).toBe(2);
  });
});

describe('information (bits)', () => {
  it('measures the bits the colours gave', async () => {
    const { informationGained, uncertaintyBits } = await import('../src/core/bot.js');
    expect(informationGained(2315, 90)).toBeCloseTo(4.685, 3); // the paper's CRANE/HURRY example
    expect(informationGained(8, 1)).toBe(3);
    expect(informationGained(5, 0)).toBeNull();
    expect(uncertaintyBits(1024)).toBe(10);
    expect(uncertaintyBits(0)).toBe(0);
  });

  it('joins the continuous cost curve to h(1) and h(2) and matches the table', async () => {
    const { costAt } = await import('../src/core/wordle.js');
    const t = costTable(100, 0.66, -0.06);
    expect(costAt(1, 0.66, -0.06)).toBe(1);
    expect(costAt(2, 0.66, -0.06)).toBe(1.5);
    expect(costAt(40, 0.66, -0.06)).toBeCloseTo(t[40], 12);
    const big = costTable(3000, 0.66, -0.06);
    for (const n of [250, 400, 1000, 3000]) expect(costAt(n, 0.66, -0.06)).toBeCloseTo(big[n], 5); // the table peaks at an integer n
    let prev = 0;
    for (let n = 1; n <= 100; n += 0.25) {
      const v = costAt(n, 0.66, -0.06);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = v;
    }
  });

  it('scores guesses like 3Blue1Brown: a sure answer costs 1, a useless guess costs more', async () => {
    const { informationScore } = await import('../src/core/bot.js');
    // One answer left and the guess is it: score 1.
    expect(informationScore({ solve: 1, entropy: 0 }, 1, 0.66, -0.06)).toBe(1);
    // Two answers, guessing one of them: half the time 1, else 1 + h(1) = 2.
    expect(informationScore({ solve: 0.5, entropy: 1 }, 2, 0.66, -0.06)).toBeCloseTo(1.5, 12);
    // A guess that tells you nothing about 100 answers is worse than one that splits them.
    const useless = informationScore({ solve: 0, entropy: 0 }, 100, 0.66, -0.06);
    const good = informationScore({ solve: 0.01, entropy: 5 }, 100, 0.66, -0.06);
    expect(useless).toBeGreaterThan(good);
  });
});
