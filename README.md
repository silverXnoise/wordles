# wordles

This package provides the word list used by [Wordle](https://www.nytimes.com/games/wordle/index.html), from The New York Times, for daily puzzle solutions (wordles.json), as well as words that are accepted but not used as puzzle solutions (nonwordles.json). The original lists were taken directly from the JS file sourced in the page's HTML.[^stuartpb]

Since 2023 the Times' editors have also picked answers that were not on the original list. These are added to the end of `wordles.json` in the order they were first played, so the original words keep their positions. The list is current through Wordle #2010 (*nexus*, December 20, 2026), checked against several independent answer archives.[^jeremy][^ram][^eithan][^cnqso] Answers that the Times has reused since February 2026 are not listed twice.

`nonwordles.json` follows the game's current list of 14,855 accepted guesses.[^jeremy][^tabatkins] See [CREDITS.md](CREDITS.md) for every contributor and source, and for how disagreements between sources were settled.

## Usage

This module exposes the core Wordle word list, in order, as its main root export in both `require` and `import` formats (as well as a named export in the root):

```js
import wordles from "wordles";
/*
// or
const wordles = require("wordles");
*/

console.log(wordles[219]); // knoll
```

It also exports the (alphabetized) list of accepted non-answer words under the "nonwordles" path (as well as a named export in the root):

```js
import { nonwordles } from "wordles";
/*
// or
import nonwordles from "wordles/nonwordles";
// or
const nonwordles = require("wordles/nonwordles");
*/

assert(nonwordles.includes('aight'));
```

Note that the `nonwordles` list **does not include** words that are present in the main `wordles` list. To get a list of all words that Wordle will not reject (both valid solutions and accepted guesses), both lists must be combined:

```js
import { wordles, nonwordles } from "wordles";

const combined = [...wordles, ...nonwordles].sort();
```

## Keeping the lists current

A scheduled GitHub Actions workflow (`.github/workflows/update-history.yml`) runs twice a day. It adds each new day's answer to `history.json` on the `data-analysis` branch, which drives the website's calendar, and redeploys the site. A day is added only when at least two of the archives credited in [CREDITS.md](CREDITS.md) agree on its word, and never ahead of today's date in New York. When the NYT uses a word for the first time that isn't in `wordles.json`, the workflow appends it to `wordles.json` and removes it from `nonwordles.json`, on both `data-analysis` and `main`. If the archives disagree, or the history falls more than three days behind, the run fails so that someone can look. The whole routine is `scripts/daily_update.py`, which the workflow runs and which you can also run by hand from any clone: `python scripts/daily_update.py --dry-run` shows what it would add, and without `--dry-run` it commits and pushes both branches. It works in temporary git worktrees, so your own working copy is never touched. The rules for adding a day are in `scripts/update_history.py`, and both have tests beside them.

## Contributing

From [The New York Times FAQ](https://help.nytimes.com/hc/en-us/articles/360029050872-Word-Games-and-Logic-Puzzles):

> We are updating the word list over time to remove obscure words to keep the puzzle accessible to more people, as well as insensitive or offensive words.

If this package goes out of sync with the word list used by the Times, please [submit a pull request to this repository](https://github.com/stuartpb/wordles/pulls).

If you would like to request a change to the word lists used by Wordle, [contact The New York Times](https://help.nytimes.com/hc/en-us/articles/115015385887-Contact-us).

## License

Lists of common English words, such as those used by Wordle, are commonly considered public domain.

This package is provided without claims of authorship or warranty of any kind. The sources used to keep the lists current are credited in [CREDITS.md](CREDITS.md).

[^stuartpb]: Stuart P. Bentley, [stuartpb/wordles](https://github.com/stuartpb/wordles), the package this repository is forked from.
[^jeremy]: Jeremy K. Galownia, [Wordle-Word-List](https://github.com/JeremyKGalownia/Wordle-Word-List), MIT License: `valid-guesses.json` and `daily_words.json`, read December 20, 2026.
[^ram]: [ramkrishna3245/wordle-answers](https://github.com/ramkrishna3245/wordle-answers), MIT License: `data/wordle-answers.json`, read December 20, 2026.
[^eithan]: [eithan/wordlelist](https://github.com/eithan/wordlelist) (no license stated), used to cross-check answers and dates only.
[^cnqso]: [cnqso/wordle-data](https://github.com/cnqso/wordle-data) (no license stated), used to cross-check answers through Wordle #1860 only.
[^tabatkins]: Tab Atkins Jr., [wordle-list](https://github.com/tabatkins/wordle-list), MIT License: the accepted-guess list taken from the game's source, identical word for word to Wordle-Word-List's `valid-guesses.json`.
