// Core Wordle mechanics, shared by the pages, the Web Worker and the tests.
//
// Feedback patterns are base-3 integers, tile 0 being the least significant
// digit: 0 = grey, 1 = yellow, 2 = green. All green is 242. This matches
// analysis/wordle.py exactly.

export const ALL_GREEN = 242;
export const N_PATTERNS = 243;
export const GREY = 0;
export const YELLOW = 1;
export const GREEN = 2;

/** Encode a list of five-letter words as a flat Uint8Array of letter codes. */
export function encodeWords(words) {
  const codes = new Uint8Array(words.length * 5);
  for (let w = 0; w < words.length; w++) {
    const s = words[w];
    for (let i = 0; i < 5; i++) codes[w * 5 + i] = s.charCodeAt(i) - 97;
  }
  return codes;
}

const scratch = new Int8Array(26);
const digits = new Uint8Array(5);

/**
 * Feedback for word `gi` guessed against word `ai`, both indexes into `codes`.
 * Greens are matched first; yellows are given left to right only while
 * unmatched copies of the letter remain in the answer.
 */
export function scoreCodes(codes, gi, ai) {
  const go = gi * 5;
  const ao = ai * 5;
  for (let i = 0; i < 5; i++) {
    const g = codes[go + i];
    const a = codes[ao + i];
    if (g === a) digits[i] = 2;
    else {
      digits[i] = 0;
      scratch[a]++;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (digits[i] === 0) {
      const g = codes[go + i];
      if (scratch[g] > 0) {
        digits[i] = 1;
        scratch[g]--;
      }
    }
  }
  for (let i = 0; i < 5; i++) scratch[codes[ao + i]] = 0;
  return digits[0] + 3 * digits[1] + 9 * digits[2] + 27 * digits[3] + 81 * digits[4];
}

/** Feedback for two strings. */
export function score(guess, answer) {
  const codes = encodeWords([guess, answer]);
  return scoreCodes(codes, 0, 1);
}

/**
 * Keyboard colours from the guesses so far: for each letter guessed, the best
 * state it has shown (green beats yellow beats grey). A letter that was grey
 * in one spot but yellow or green elsewhere is in the word, so it is not
 * marked as eliminated.
 */
export function keyStates(history) {
  const best = {};
  for (const { guess, pattern } of history) {
    let p = pattern;
    for (let i = 0; i < 5; i++) {
      const s = p % 3;
      p = Math.floor(p / 3);
      const ch = guess[i];
      if (best[ch] === undefined || s > best[ch]) best[ch] = s;
    }
  }
  return best;
}

/** Pattern integer to an array of five tile states. */
export function patternToTiles(p) {
  const out = [];
  for (let i = 0; i < 5; i++) {
    out.push(p % 3);
    p = Math.floor(p / 3);
  }
  return out;
}

export function tilesToPattern(tiles) {
  return tiles.reduce((acc, t, i) => acc + t * 3 ** i, 0);
}

/** "G", "Y", "-" string, handy for tests and labels. */
export function patternToString(p) {
  return patternToTiles(p)
    .map((t) => '-YG'[t])
    .join('');
}

export function patternToEmoji(p, highContrast = false) {
  const set = highContrast ? ['⬛', '🟦', '🟧'] : ['⬛', '🟨', '🟩'];
  return patternToTiles(p)
    .map((t) => set[t])
    .join('');
}

/**
 * NYT hard mode: revealed greens must stay in place and revealed yellow or
 * green letters must be used again (as many times as they were revealed).
 * Greys and yellow positions are not enforced, just like the real game.
 * Returns null when allowed, or a short reason when not.
 */
export function hardModeViolation(history, guess) {
  const ordinal = ['1st', '2nd', '3rd', '4th', '5th'];
  for (const { guess: prev, pattern } of history) {
    const tiles = patternToTiles(pattern);
    const need = {};
    for (let i = 0; i < 5; i++) {
      if (tiles[i] === 2 && guess[i] !== prev[i]) {
        return `${ordinal[i]} letter must be ${prev[i].toUpperCase()}`;
      }
      if (tiles[i] >= 1) need[prev[i]] = (need[prev[i]] || 0) + 1;
    }
    for (const [ch, n] of Object.entries(need)) {
      const have = guess.split('').filter((c) => c === ch).length;
      if (have < n) return `Guess must contain ${ch.toUpperCase()}`;
    }
  }
  return null;
}

/** Boolean mask (Uint8Array over all words) of guesses hard mode allows. */
export function hardModeMask(codes, nWords, history) {
  const mask = new Uint8Array(nWords).fill(1);
  for (const { guess, pattern } of history) {
    const tiles = patternToTiles(pattern);
    const gl = guess.split('').map((c) => c.charCodeAt(0) - 97);
    const need = new Int8Array(26);
    const greens = [];
    for (let i = 0; i < 5; i++) {
      if (tiles[i] === 2) greens.push([i, gl[i]]);
      if (tiles[i] >= 1) need[gl[i]]++;
    }
    const needList = [];
    for (let c = 0; c < 26; c++) if (need[c]) needList.push([c, need[c]]);
    for (let w = 0; w < nWords; w++) {
      if (!mask[w]) continue;
      const o = w * 5;
      let ok = true;
      for (const [i, c] of greens) {
        if (codes[o + i] !== c) {
          ok = false;
          break;
        }
      }
      if (ok) {
        for (const [c, n] of needList) {
          let k = 0;
          for (let i = 0; i < 5; i++) if (codes[o + i] === c) k++;
          if (k < n) {
            ok = false;
            break;
          }
        }
      }
      if (!ok) mask[w] = 0;
    }
  }
  return mask;
}

/**
 * h(n): estimated guesses still needed to solve a group of n equally likely
 * answers, as a non-decreasing lookup table. Fitted by analysis/analyze.py.
 */
export function costTable(nMax, a, b) {
  const t = new Float64Array(nMax + 1);
  let best = 0;
  for (let n = 1; n <= nMax; n++) {
    let v;
    if (n === 1) v = 1;
    else if (n === 2) v = 1.5;
    else {
      const l = Math.log(n);
      v = 1 + a * l + b * l * l;
    }
    best = Math.max(best, v);
    t[n] = best;
  }
  return t;
}

/**
 * h(n) for a real-valued n >= 1, used when n comes from bits (n = 2^bits):
 * h(1) = 1, rising in a straight line to h(2) = 1.5, then the fitted curve
 * (never below 1.5). Matches cost_continuous in analysis/solver.py.
 */
export function costAt(n, a, b) {
  const x = Math.max(1, n);
  if (x < 2) return 1 + 0.5 * (x - 1);
  let l = Math.log(x);
  if (b < 0) l = Math.min(l, -a / (2 * b)); // stay flat after the curve's peak, like costTable
  return Math.max(1.5, 1 + a * l + b * l * l);
}

/** The date of Wordle #index (one puzzle a day from the epoch). */
export function puzzleDate(epochISO, index) {
  const [y, m, d] = epochISO.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + index));
}

export function dateToIndex(epochISO, date) {
  const [y, m, d] = epochISO.split('-').map(Number);
  const e = Date.UTC(y, m - 1, d);
  const t = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((t - e) / 86400000);
}
