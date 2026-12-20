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

## Contributing

From [The New York Times FAQ](https://help.nytimes.com/hc/en-us/articles/360029050872-Word-Games-and-Logic-Puzzles):

> We are updating the word list over time to remove obscure words to keep the puzzle accessible to more people, as well as insensitive or offensive words.

If this package goes out of sync with the word list used by the Times, please [submit a pull request to this repository](https://github.com/stuartpb/wordles/pulls).

If you would like to request a change to the word lists used by Wordle, [contact The New York Times](https://help.nytimes.com/hc/en-us/articles/115015385887-Contact-us).

## License

Lists of common English words, such as those used by Wordle, are commonly considered public domain.

This package is provided without claims of authorship or warranty of any kind. The sources used to keep the lists current are credited in [CREDITS.md](CREDITS.md).

## Data analysis and interactive site (`data-analysis` branch)

This branch adds an analysis of both word lists and a browser-based exploration of it, published at **https://silverXnoise.github.io/wordles/**.

| Path | What it is |
|---|---|
| `analysis/wordle.py` | Feedback rules (including repeated letters), pattern matrices, hard-mode check |
| `analysis/information.py` | Information theory: bits, entropy, two-step openers, redundancy, luck in bits (see `docs/entropy.md`) |
| `analysis/solver.py` | Greedy WordleBot-style solver used for strategies and difficulty |
| `analysis/analyze.py` | Runs every analysis and writes `site/public/data/*.json` |
| `analysis/REPORT.md` | Written summary of the findings (generated) |
| `site/` | The website: `index.html` (12-chapter exploration) and `bot.html` (guess tester and strategy lab), built with Vite, d3 and three.js |
| `docs/entropy.md` | A short report on using information entropy to analyse Wordle, with sources |
| `workspace/` | Jupyter notebooks and Octave/MATLAB scripts that reproduce the site's analyses and charts (see `workspace/README.md`) |
| `Dockerfile`, `compose.yaml` | Development environment with Python, numpy, Node and npm, plus a larger image with JupyterLab and Octave for `workspace/` |
| `.github/workflows/pages.yml` | Builds the site and deploys it to GitHub Pages; reruns the analysis only when `wordles.json`, `nonwordles.json` or the analysis code change (or when run by hand with “Regenerate the analysis data” ticked) |

### Using the Docker environment on Windows

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) with the WSL 2 backend (the default), and start it.
2. Open PowerShell or Windows Terminal in the repository folder, for example `D:\dev\projects\wordles`, on the `data-analysis` branch.
3. Build the image once: `docker compose build`
4. Then use the services:

   ```powershell
   docker compose up site              # live site at http://localhost:5173/wordles/ (Ctrl+C to stop)
   docker compose run --rm analysis    # rerun the analysis and regenerate the site data
   docker compose run --rm test        # Python and JavaScript tests
   docker compose run --rm build       # production build into site\dist
   docker compose up preview           # serve the production build at http://localhost:4173/wordles/
   docker compose run --rm dev         # a bash shell with python, numpy, node and npm
   docker compose up notebooks         # JupyterLab with the workspace notebooks at http://127.0.0.1:8888 (larger image)
   docker compose run --rm octave      # Octave with the workspace scripts (same larger image)
   ```

The repository is mounted into the container, so edits you make in Windows show up immediately; the site server polls for changes because file-change events don't cross from Windows into Linux containers. `node_modules` lives in a Docker volume, so it never collides with anything on the Windows side. If Git converts line endings, `.gitattributes` keeps files as LF.

Without Docker you need Python 3.11+ with numpy, and Node 22: `pip install -r analysis/requirements.txt`, `python analysis/analyze.py`, then `cd site && npm ci && npm run dev`.

### Notes on the data

- `history.json` holds the answer actually played each day, from *cigar* (Wordle #0, 19 June 2021) to the latest puzzle, as `{"YYYY-MM-DD": "word"}`. The answers followed the game's original schedule until the NYT's editor began choosing them with Wordle #506 (7 November 2022). The site's calendar, the bot's Today, Number and Date modes, and the analysis use it. Add each new day's answer to keep them current.
- `wordles.json` keeps its order: the 2,309 words of the original answer list first (`ORIGINAL_SCHEDULE` in `analysis/wordle.py`), then the words the NYT has used as answers that were not on that list, in the order they were first played.
- The bot's numbers approximate the NYT WordleBot; its method (fewest estimated steps, skill and luck) is described on the site's "How it works" tab.

[^stuartpb]: Stuart P. Bentley, [stuartpb/wordles](https://github.com/stuartpb/wordles), the package this repository is forked from.
[^jeremy]: Jeremy K. Galownia, [Wordle-Word-List](https://github.com/JeremyKGalownia/Wordle-Word-List), MIT License: `valid-guesses.json` and `daily_words.json`, read December 20, 2026.
[^ram]: [ramkrishna3245/wordle-answers](https://github.com/ramkrishna3245/wordle-answers), MIT License: `data/wordle-answers.json`, read December 20, 2026.
[^eithan]: [eithan/wordlelist](https://github.com/eithan/wordlelist) (no license stated), used to cross-check answers and dates only.
[^cnqso]: [cnqso/wordle-data](https://github.com/cnqso/wordle-data) (no license stated), used to cross-check answers through Wordle #1860 only.
[^tabatkins]: Tab Atkins Jr., [wordle-list](https://github.com/tabatkins/wordle-list), MIT License: the accepted-guess list taken from the game's source, identical word for word to Wordle-Word-List's `valid-guesses.json`.
